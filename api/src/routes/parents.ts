import { createReadStream } from "node:fs";
import { access } from "node:fs/promises";
import { Prisma } from "@prisma/client";
import { Router } from "express";
import multer from "multer";
import { z } from "zod";
import { absoluteStoragePath } from "../lib/files.js";
import { assertPhotoSize, detectImage, guardianPhotoPath, storeGuardianPhoto, studentPhotoPath } from "../lib/photos.js";
import { applyExternalTerm1ToExamination, loadExaminations, type PublishedMark } from "../lib/examAverages.js";
import { levelLabel } from "../lib/levels.js";
import { prisma } from "../lib/prisma.js";
import { issueSetPasswordLink, syncLoginEmail } from "../lib/accountLink.js";
import { newRefreshToken } from "../lib/tokens.js";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { HttpError } from "../middleware/error.js";
import { buildStudentAttendancePayload } from "../lib/studentAttendance.js";
import { writeAudit } from "../lib/audit.js";
import { syncGuardianLifecycle, syncGuardiansOfStudent, reconcileAllGuardians } from "../lib/guardianLifecycle.js";
import { formatApiBranch, serializeBranchContact } from "../lib/branchUtils.js";

export const parentsRouter = Router();

const parentPhotoUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 2 * 1024 * 1024, files: 1 },
});

const createParentSchema = z.object({
  firstName: z.string().trim().min(2).max(80),
  lastName: z.string().trim().min(2).max(80),
  phone: z.string().trim().max(30).optional().or(z.literal("")),
  email: z.string().email().optional().or(z.literal("")),
  dateOfBirth: z.string().date().optional().or(z.literal("")),
  nationalId: z.string().trim().max(50).optional().or(z.literal("")),
});

const updateParentSchema = createParentSchema.partial().refine((value) => Object.keys(value).length > 0);

function parentVisibleAtSchool(schoolId: string) {
  return {
    OR: [
      { registeredSchoolId: schoolId },
      { schools: { some: { schoolId } } },
      { students: { some: { student: { enrollments: { some: { schoolId } } } } } },
      { students: { some: { student: { alumniRecords: { some: { schoolId } } } } } },
    ],
  };
}

async function schoolOfAdmin(userId: string) {
  const user = await prisma.user.findUnique({ where: { id: userId }, include: { school: true } });
  if (user?.role === "SUPER_ADMIN") {
    if (user.school?.isActive) return { ...user.school, isSuperAdmin: true };
    const school = await prisma.school.findFirst({ where: { isActive: true }, orderBy: { createdAt: "asc" } });
    if (!school) throw new HttpError(404, "No active school found.");
    return { ...school, isSuperAdmin: true };
  }
  if (!user?.school?.isActive) throw new HttpError(403, "You are not allowed to access this record.");
  return { ...user.school, isSuperAdmin: false };
}

async function resolveSuperAdminContext(userId: string) {
  const user = await prisma.user.findUnique({ where: { id: userId }, include: { school: true } });
  if (user?.role === "SUPER_ADMIN") {
    if (user.school?.isActive) {
      return { organizationId: user.school.organizationId, schoolId: user.school.id, school: user.school, isSuperAdmin: true };
    }
    const school = await prisma.school.findFirst({ where: { isActive: true }, orderBy: { createdAt: "asc" } });
    if (school) {
      return { organizationId: school.organizationId, schoolId: school.id, school, isSuperAdmin: true };
    }
    const org = await prisma.organization.findFirst({ orderBy: { createdAt: "asc" } });
    if (!org) throw new HttpError(404, "Organization was not found.");
    return { organizationId: org.id, schoolId: null as string | null, school: null, isSuperAdmin: true };
  }
  if (!user?.school?.isActive) throw new HttpError(403, "You are not allowed to access this record.");
  return { organizationId: user.school.organizationId, schoolId: user.school.id, school: user.school, isSuperAdmin: false };
}

async function nextParentNumber(tx: Prisma.TransactionClient, organizationId: string) {
  const rows = await tx.$queryRaw<Array<{ value: number }>>`
    INSERT INTO "IdSequence" ("id", "value") VALUES (${`guardian:${organizationId}`}, 1)
    ON CONFLICT ("id") DO UPDATE SET "value" = "IdSequence"."value" + 1
    RETURNING "value"
  `;
  return rows[0].value;
}

parentsRouter.post("/parents", requireAuth, requireRole("SCHOOL_ADMIN", "SUPER_ADMIN"), async (req, res, next) => {
  try {
    const adminCtx = await resolveSuperAdminContext(req.authUser!.id);
    const body = createParentSchema.safeParse(req.body);
    if (!body.success) throw new HttpError(400, "Parent first name and last name are required.");
    const isSuperAdmin = req.authUser?.role === "SUPER_ADMIN" || Boolean((req.authUser as any)?.actingFromSuperAdmin) || adminCtx.isSuperAdmin;
    const targetSchoolId = (req.body?.schoolId && req.body.schoolId !== "NONE" && req.body.schoolId !== "")
      ? String(req.body.schoolId)
      : (isSuperAdmin ? null : adminCtx.schoolId);
    const created = await prisma.$transaction(async (tx) => {
      const sequence = await nextParentNumber(tx, adminCtx.organizationId);
      const guardian = await tx.guardian.create({
        data: {
          organizationId: adminCtx.organizationId,
          registeredSchoolId: targetSchoolId,
          publicId: `PAR-${String(sequence).padStart(5, "0")}`,
          firstName: body.data.firstName,
          lastName: body.data.lastName,
          phone: body.data.phone?.trim() || "",
          email: body.data.email || null,
          dateOfBirth: body.data.dateOfBirth ? new Date(body.data.dateOfBirth) : null,
          nationalId: body.data.nationalId?.trim() || null,
        },
      });
      if (targetSchoolId) {
        await tx.guardianSchool.create({
          data: {
            guardianId: guardian.id,
            schoolId: targetSchoolId,
            status: "ACTIVE",
          },
        });
      }
      return guardian;
    });
    res.status(201).json(created);
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      next(new HttpError(409, "That email or national ID is already registered."));
      return;
    }
    next(error);
  }
});

// GLOBAL IDENTITY REGISTRY SEARCH FOR PARENTS
parentsRouter.get("/parents/registry-search", requireAuth, requireRole("SCHOOL_ADMIN", "SUPER_ADMIN"), async (req, res, next) => {
  try {
    const adminSchool = await schoolOfAdmin(req.authUser!.id);
    const q = String(req.query.q || "").trim();
    if (!q || q.length < 2) {
      res.json([]);
      return;
    }

    const schoolId = adminSchool.id;
    const organizationId = adminSchool.organizationId;

    // Strict Rule: ONLY persons with Global Status = ACTIVE can be searched for new assignment/linking!
    const matches = await prisma.guardian.findMany({
      where: {
        organizationId,
        status: "ACTIVE",
        OR: [
          { firstName: { contains: q, mode: "insensitive" } },
          { lastName: { contains: q, mode: "insensitive" } },
          { phone: { contains: q, mode: "insensitive" } },
          { publicId: { contains: q, mode: "insensitive" } },
          { nationalId: { contains: q, mode: "insensitive" } },
          { email: { contains: q, mode: "insensitive" } },
        ],
      },
      include: {
        schools: {
          where: { schoolId },
        },
        students: {
          where: {
            student: {
              enrollments: {
                some: { schoolId },
              },
            },
          },
          include: {
            student: {
              select: {
                id: true,
                firstName: true,
                fatherName: true,
                grandfatherName: true,
                permanentId: true,
              },
            },
          },
        },
      },
      take: 20,
    });

    // Sanitized minimal response: NEVER expose other schools' private records, fees, attendance!
    const results = matches.map((g) => {
      const schoolRel = g.schools[0];
      const isAlreadyLinked = (schoolRel && schoolRel.status === "ACTIVE") || g.students.length > 0;
      return {
        id: g.id,
        publicId: g.publicId,
        firstName: g.firstName,
        lastName: g.lastName,
        fullName: `${g.firstName} ${g.lastName}`,
        phone: g.phone || null,
        email: g.email || null,
        nationalId: g.nationalId || null,
        isAlreadyLinked,
        schoolStatus: schoolRel ? schoolRel.status : (isAlreadyLinked ? "ACTIVE" : "NONE"),
        linkedStudentsAtThisSchool: g.students.map((sg) => ({
          studentId: sg.student.id,
          name: `${sg.student.firstName} ${sg.student.fatherName} ${sg.student.grandfatherName}`,
          relationship: sg.relationship,
        })),
      };
    });

    res.json(results);
  } catch (error) {
    next(error);
  }
});

// LINK EXISTING PARENT FROM GLOBAL REGISTRY TO A STUDENT AT THIS SCHOOL
const linkExistingParentSchema = z.object({
  guardianId: z.string().min(1),
  studentId: z.string().min(1),
  relationship: z.string().default("Guardian"),
  isPrimary: z.boolean().optional().default(false),
});

parentsRouter.post("/parents/link-student", requireAuth, requireRole("SCHOOL_ADMIN", "SUPER_ADMIN"), async (req, res, next) => {
  try {
    const adminSchool = await schoolOfAdmin(req.authUser!.id);
    const isSuperAdmin = req.authUser?.role === "SUPER_ADMIN" || Boolean((req.authUser as any)?.actingFromSuperAdmin) || adminSchool.isSuperAdmin;
    const body = linkExistingParentSchema.safeParse(req.body);
    if (!body.success) throw new HttpError(400, "guardianId and studentId are required.");

    const { guardianId, studentId, relationship, isPrimary } = body.data;

    // Verify parent exists in org and is globally ACTIVE
    const guardian = await prisma.guardian.findFirst({
      where: { id: guardianId, organizationId: adminSchool.organizationId },
    });
    if (!guardian) throw new HttpError(404, "Parent not found in global registry.");
    if (guardian.status !== "ACTIVE") {
      throw new HttpError(400, "This parent is globally INACTIVE and cannot be linked to new students.");
    }

    // Verify student belongs to this org (or this school if not super admin)
    const student = await prisma.student.findFirst({
      where: {
        id: studentId,
        organizationId: adminSchool.organizationId,
        ...(isSuperAdmin ? {} : { enrollments: { some: { schoolId: adminSchool.id } } }),
      },
      include: {
        enrollments: { orderBy: { createdAt: "desc" }, take: 1, select: { schoolId: true } },
      },
    });
    if (!student) throw new HttpError(404, "Student not found.");
    const targetSchoolId = student.enrollments[0]?.schoolId || adminSchool.id;

    await prisma.$transaction(async (tx) => {
      // Upsert GuardianSchool relationship
      await tx.guardianSchool.upsert({
        where: { guardianId_schoolId: { guardianId, schoolId: targetSchoolId } },
        create: {
          guardianId,
          schoolId: targetSchoolId,
          status: "ACTIVE",
        },
        update: {
          status: "ACTIVE",
          deactivatedAt: null,
          deactivatedByUserId: null,
          deactivationReason: null,
        },
      });

      // Link to student
      await tx.studentGuardian.upsert({
        where: { studentId_guardianId: { studentId, guardianId } },
        create: {
          studentId,
          guardianId,
          relationship: relationship || "Guardian",
          status: "ACTIVE",
        },
        update: {
          relationship: relationship || "Guardian",
          status: "ACTIVE",
        },
      });
    });

    await syncGuardianLifecycle(prisma, guardian.id, { actorUserId: req.authUser!.id });

    await writeAudit({
      schoolId: targetSchoolId,
      actorUserId: req.authUser!.id,
      action: "PARENT_CROSS_SCHOOL_LINKED",
      entityType: "Guardian",
      entityId: guardian.id,
      summary: `Linked existing parent ${guardian.firstName} ${guardian.lastName} (${guardian.publicId}) to student ${student.firstName} ${student.fatherName}`,
    });

    res.status(201).json({
      ok: true,
      message: `Parent successfully linked to student.`,
      guardian: {
        id: guardian.id,
        publicId: guardian.publicId,
        name: `${guardian.firstName} ${guardian.lastName}`,
      },
    });
  } catch (error) {
    next(error);
  }
});

// SCHOOL-LEVEL PARENT DEACTIVATION
parentsRouter.post("/parents/:id/school-deactivate", requireAuth, requireRole("SCHOOL_ADMIN", "SUPER_ADMIN"), async (req, res, next) => {
  try {
    const adminSchool = await schoolOfAdmin(req.authUser!.id);
    const guardianId = String(req.params.id);
    const reason = String(req.body?.reason || "Deactivated at this school by Admin");
    const targetSchoolId = (req.body?.schoolId && adminSchool.isSuperAdmin) ? String(req.body.schoolId) : adminSchool.id;

    const guardian = await prisma.guardian.findFirst({
      where: { id: guardianId, organizationId: adminSchool.organizationId },
    });
    if (!guardian) throw new HttpError(404, "Parent not found.");

    await prisma.guardianSchool.upsert({
      where: { guardianId_schoolId: { guardianId, schoolId: targetSchoolId } },
      create: {
        guardianId,
        schoolId: targetSchoolId,
        status: "INACTIVE",
        deactivatedAt: new Date(),
        deactivatedByUserId: req.authUser!.id,
        deactivationReason: reason,
      },
      update: {
        status: "INACTIVE",
        deactivatedAt: new Date(),
        deactivatedByUserId: req.authUser!.id,
        deactivationReason: reason,
      },
    });

    // Deactivate student links for this school's students
    const thisSchoolStudents = await prisma.student.findMany({
      where: {
        enrollments: { some: { schoolId: targetSchoolId } },
        guardians: { some: { guardianId } },
      },
      select: { id: true },
    });

    if (thisSchoolStudents.length > 0) {
      await prisma.studentGuardian.updateMany({
        where: {
          guardianId,
          studentId: { in: thisSchoolStudents.map((s) => s.id) },
        },
        data: { status: "INACTIVE" },
      });
    }

    await writeAudit({
      schoolId: targetSchoolId,
      actorUserId: req.authUser!.id,
      action: "PARENT_SCHOOL_DEACTIVATED",
      entityType: "Guardian",
      entityId: guardian.id,
      summary: `Parent ${guardian.firstName} ${guardian.lastName} deactivated at school. Reason: ${reason}`,
    });

    res.json({
      ok: true,
      message: `Parent was deactivated for this school. Other school relationships and global identity remain active.`,
      schoolStatus: "INACTIVE",
      globalStatus: guardian.status,
    });
  } catch (error) {
    next(error);
  }
});

// SCHOOL-LEVEL PARENT REACTIVATION
parentsRouter.post("/parents/:id/school-reactivate", requireAuth, requireRole("SCHOOL_ADMIN", "SUPER_ADMIN"), async (req, res, next) => {
  try {
    const adminSchool = await schoolOfAdmin(req.authUser!.id);
    const guardianId = String(req.params.id);
    const targetSchoolId = (req.body?.schoolId && adminSchool.isSuperAdmin) ? String(req.body.schoolId) : adminSchool.id;

    const guardian = await prisma.guardian.findFirst({
      where: { id: guardianId, organizationId: adminSchool.organizationId },
    });
    if (!guardian) throw new HttpError(404, "Parent not found.");

    if (guardian.status !== "ACTIVE") {
      throw new HttpError(400, "Cannot activate school relationship because parent is globally INACTIVE.");
    }

    await prisma.guardianSchool.upsert({
      where: { guardianId_schoolId: { guardianId, schoolId: targetSchoolId } },
      create: {
        guardianId,
        schoolId: targetSchoolId,
        status: "ACTIVE",
      },
      update: {
        status: "ACTIVE",
        deactivatedAt: null,
        deactivatedByUserId: null,
        deactivationReason: null,
      },
    });

    const thisSchoolStudents = await prisma.student.findMany({
      where: {
        enrollments: { some: { schoolId: targetSchoolId } },
        guardians: { some: { guardianId } },
      },
      select: { id: true },
    });

    if (thisSchoolStudents.length > 0) {
      await prisma.studentGuardian.updateMany({
        where: {
          guardianId,
          studentId: { in: thisSchoolStudents.map((s) => s.id) },
        },
        data: { status: "ACTIVE" },
      });
    }

    await writeAudit({
      schoolId: targetSchoolId,
      actorUserId: req.authUser!.id,
      action: "PARENT_SCHOOL_REACTIVATED",
      entityType: "Guardian",
      entityId: guardian.id,
      summary: `Parent ${guardian.firstName} ${guardian.lastName} reactivated at school.`,
    });

    res.json({
      ok: true,
      message: `Parent relationship reactivated for this school.`,
      schoolStatus: "ACTIVE",
      globalStatus: guardian.status,
    });
  } catch (error) {
    next(error);
  }
});

parentsRouter.get("/parents/:id/photo", requireAuth, requireRole("SCHOOL_ADMIN", "SUPER_ADMIN"), async (req, res, next) => {
  try {
    const adminSchool = await schoolOfAdmin(req.authUser!.id);
    const isSuperAdmin = req.authUser?.role === "SUPER_ADMIN" || Boolean((req.authUser as any)?.actingFromSuperAdmin) || adminSchool.isSuperAdmin;
    const guardian = await prisma.guardian.findFirst({
      where: {
        id: String(req.params.id),
        organizationId: adminSchool.organizationId,
        ...(isSuperAdmin ? {} : parentVisibleAtSchool(adminSchool.id)),
      },
    });
    if (!guardian) throw new HttpError(404, "Parent was not found.");
    if (guardian.photoUrl) {
      res.redirect(guardian.photoUrl);
      return;
    }
    if (!guardian.photoStorageKey || !guardian.photoMimeType) throw new HttpError(404, "No photo uploaded.");
    const absolute = absoluteStoragePath(guardian.photoStorageKey);
    await access(absolute);
    res.setHeader("Content-Type", guardian.photoMimeType);
    res.setHeader("Cache-Control", "private, max-age=3600");
    createReadStream(absolute).pipe(res);
  } catch (error) {
    next(error);
  }
});

parentsRouter.post("/parents/:id/photo", requireAuth, requireRole("SCHOOL_ADMIN", "SUPER_ADMIN"), parentPhotoUpload.single("file"), async (req, res, next) => {
  try {
    const adminSchool = await schoolOfAdmin(req.authUser!.id);
    const isSuperAdmin = req.authUser?.role === "SUPER_ADMIN" || Boolean((req.authUser as any)?.actingFromSuperAdmin) || adminSchool.isSuperAdmin;
    if (!req.file?.buffer) throw new HttpError(400, "Choose a JPEG, PNG, or WEBP photo.");
    if (req.file.size > 2 * 1024 * 1024) throw new HttpError(400, "Photo must be 2 MB or smaller.");
    assertPhotoSize(req.file.size);
    const detected = detectImage(req.file.buffer);
    if (!detected) throw new HttpError(400, "Only JPEG, PNG, and WEBP photos are allowed.");
    const guardian = await prisma.guardian.findFirst({
      where: {
        id: String(req.params.id),
        organizationId: adminSchool.organizationId,
        ...(isSuperAdmin ? {} : parentVisibleAtSchool(adminSchool.id)),
      },
    });
    if (!guardian) throw new HttpError(404, "Parent was not found.");
    const stored = await storeGuardianPhoto(guardian.registeredSchoolId || adminSchool.id, guardian.id, req.file.buffer, detected.extension);
    const updated = await prisma.guardian.update({
      where: { id: guardian.id },
      data: {
        photoUrl: stored.photoUrl,
        photoPublicId: stored.photoPublicId,
        photoStorageKey: stored.photoStorageKey,
        photoMimeType: detected.mimeType,
      },
    });
    res.json({ ok: true, photoUrl: guardianPhotoPath(updated.id, updated.photoUrl, updated.photoStorageKey) });
  } catch (error) {
    next(error);
  }
});

parentsRouter.delete("/parents/:id/photo", requireAuth, requireRole("SCHOOL_ADMIN", "SUPER_ADMIN"), async (req, res, next) => {
  try {
    const adminSchool = await schoolOfAdmin(req.authUser!.id);
    const isSuperAdmin = req.authUser?.role === "SUPER_ADMIN" || Boolean((req.authUser as any)?.actingFromSuperAdmin) || adminSchool.isSuperAdmin;
    const guardian = await prisma.guardian.findFirst({
      where: {
        id: String(req.params.id),
        organizationId: adminSchool.organizationId,
        ...(isSuperAdmin ? {} : parentVisibleAtSchool(adminSchool.id)),
      },
    });
    if (!guardian) throw new HttpError(404, "Parent was not found.");
    await prisma.guardian.update({
      where: { id: guardian.id },
      data: {
        photoUrl: null,
        photoPublicId: null,
        photoStorageKey: null,
        photoMimeType: null,
      },
    });
    res.json({ ok: true });
  } catch (error) {
    next(error);
  }
});

parentsRouter.get("/parents", requireAuth, requireRole("SCHOOL_ADMIN", "SUPER_ADMIN"), async (req, res, next) => {
  try {
    const adminCtx = await resolveSuperAdminContext(req.authUser!.id);
    const isSuperAdmin = req.authUser?.role === "SUPER_ADMIN" || Boolean((req.authUser as any)?.actingFromSuperAdmin) || adminCtx.isSuperAdmin;
    const filterStatus = String(req.query.status ?? "").toUpperCase();
    const schoolIdFilter = req.query.schoolId ? String(req.query.schoolId) : null;

    const whereCondition: Prisma.GuardianWhereInput = {
      organizationId: adminCtx.organizationId,
      ...(filterStatus === "ACTIVE" || filterStatus === "ARCHIVED" ? { status: filterStatus } : {}),
      ...(isSuperAdmin
        ? (schoolIdFilter ? parentVisibleAtSchool(schoolIdFilter) : {})
        : parentVisibleAtSchool(adminCtx.schoolId!)),
    };

    const guardians = await prisma.guardian.findMany({
      where: whereCondition,
      include: {
        registeredSchool: { select: { id: true, name: true, code: true } },
        schools: { include: { school: { select: { id: true, name: true, code: true } } } },
        user: { select: { email: true, status: true } },
        students: {
          include: {
            student: {
              select: {
                id: true,
                status: true,
                permanentId: true,
                secondaryPermanentId: true,
                firstName: true,
                fatherName: true,
                grandfatherName: true,
                photoUrl: true,
                photoStorageKey: true,
                enrollments: {
                  orderBy: { createdAt: "desc" },
                  take: 1,
                  include: { classGroup: true, section: true, school: { select: { id: true, name: true, code: true } } },
                },
              },
            },
          },
        },
      },
      orderBy: [{ firstName: "asc" }, { lastName: "asc" }],
    });

    res.json(
      guardians.map((guardian) => {
        const branchLink = adminCtx.schoolId ? guardian.schools.find((gs) => gs.schoolId === adminCtx.schoolId) : undefined;
        const branchStatus = branchLink?.status ?? "ACTIVE";
        const scopedStudents = isSuperAdmin
          ? guardian.students
          : guardian.students.filter((st) =>
              st.student.enrollments.some((enr) => enr.schoolId === adminCtx.schoolId),
            );

        const schoolsMap = new Map<string, { id: string; name: string; code: string }>();
        if (isSuperAdmin) {
          guardian.schools.forEach((gs) => {
            if (gs.school) schoolsMap.set(gs.school.id, { id: gs.school.id, name: gs.school.name, code: gs.school.code });
          });
          if (guardian.registeredSchool && !schoolsMap.has(guardian.registeredSchool.id)) {
            schoolsMap.set(guardian.registeredSchool.id, {
              id: guardian.registeredSchool.id,
              name: guardian.registeredSchool.name,
              code: guardian.registeredSchool.code,
            });
          }
          guardian.students.forEach((st) => {
            const sc = st.student.enrollments[0]?.school;
            if (sc && !schoolsMap.has(sc.id)) {
              schoolsMap.set(sc.id, { id: sc.id, name: sc.name, code: sc.code });
            }
          });
        } else if (adminCtx.school) {
          schoolsMap.set(adminCtx.school.id, { id: adminCtx.school.id, name: adminCtx.school.name, code: adminCtx.school.code });
        }

        const activeChildren = scopedStudents.filter((s) => s.student.status === "ACTIVE");
        const alumniChildren = scopedStudents.filter((s) => s.student.status === "ALUMNI");
        const rawPortalStatus = guardian.user?.status ?? "NONE";
        const effectivePortalStatus =
          !isSuperAdmin && rawPortalStatus === "ACTIVE" && branchStatus !== "ACTIVE"
            ? "DISABLED"
            : rawPortalStatus;

        return {
          id: guardian.id,
          publicId: guardian.publicId,
          firstName: guardian.firstName,
          lastName: guardian.lastName,
          name: `${guardian.firstName} ${guardian.lastName}`,
          phone: guardian.phone,
          email: guardian.email ?? guardian.user?.email ?? null,
          nationalId: guardian.nationalId || null,
          dateOfBirth: guardian.dateOfBirth?.toISOString() ?? null,
          photoUrl: guardianPhotoPath(guardian.id, guardian.photoUrl, guardian.photoStorageKey),
          portalStatus: effectivePortalStatus,
          status: !isSuperAdmin && branchStatus !== "ACTIVE" ? branchStatus : guardian.status,
          globalStatus: guardian.status,
          schoolStatus: branchStatus,
          archivedAt: guardian.archivedAt?.toISOString() ?? null,
          archiveReason: guardian.archiveReason,
          childrenCount: scopedStudents.length,
          activeChildrenCount: activeChildren.length,
          alumniChildrenCount: alumniChildren.length,
          schools: Array.from(schoolsMap.values()),
          children: scopedStudents.map((link) => {
            const enrollment = isSuperAdmin
              ? link.student.enrollments[0]
              : (link.student.enrollments.find((enr) => enr.schoolId === adminCtx.schoolId) ?? link.student.enrollments[0]);
            return {
              id: link.student.id,
              permanentId: link.student.secondaryPermanentId ?? link.student.permanentId,
              name: `${link.student.firstName} ${link.student.fatherName} ${link.student.grandfatherName}`,
              relationship: link.relationship,
              relationshipStatus: link.status,
              studentStatus: link.student.status,
              isAlumni: link.student.status === "ALUMNI",
              school: enrollment?.school?.name ?? "No enrollment yet",
              schoolId: enrollment?.school?.id,
              level: enrollment?.classGroup?.level ? levelLabel(enrollment.classGroup.level) : "",
              section: enrollment?.section?.name ?? "",
            };
          }),
        };
      }),
    );
  } catch (error) {
    next(error);
  }
});

parentsRouter.get("/parents/:id", requireAuth, requireRole("SCHOOL_ADMIN", "SUPER_ADMIN"), async (req, res, next) => {
  try {
    const adminSchool = await schoolOfAdmin(req.authUser!.id);
    const isSuperAdmin = req.authUser?.role === "SUPER_ADMIN" || Boolean((req.authUser as any)?.actingFromSuperAdmin) || adminSchool.isSuperAdmin;
    const guardian = await prisma.guardian.findFirst({
      where: {
        id: String(req.params.id),
        organizationId: adminSchool.organizationId,
        ...(isSuperAdmin ? {} : parentVisibleAtSchool(adminSchool.id)),
      },
      include: {
        registeredSchool: { select: { id: true, name: true, code: true } },
        schools: { include: { school: { select: { id: true, name: true, code: true } } } },
        user: { select: { email: true, status: true } },
        students: {
          include: {
            student: {
              include: {
                enrollments: {
                  orderBy: { createdAt: "desc" },
                  include: {
                    school: { select: { id: true, name: true, code: true } },
                    academicYear: true,
                    classGroup: true,
                    section: true,
                    fees: {
                      include: { payments: { where: { voidedAt: null } } },
                    },
                  },
                },
              },
            },
          },
        },
      },
    });
    if (!guardian) throw new HttpError(404, "Parent was not found.");
    const branchLink = guardian.schools.find((gs) => gs.schoolId === adminSchool.id);
    const branchStatus = branchLink?.status ?? "ACTIVE";
    const schoolsMap = new Map<string, { id: string; name: string; code: string }>();
    if (isSuperAdmin) {
      guardian.schools.forEach((gs) => {
        if (gs.school) schoolsMap.set(gs.school.id, { id: gs.school.id, name: gs.school.name, code: gs.school.code });
      });
      if (guardian.registeredSchool && !schoolsMap.has(guardian.registeredSchool.id)) {
        schoolsMap.set(guardian.registeredSchool.id, {
          id: guardian.registeredSchool.id,
          name: guardian.registeredSchool.name,
          code: guardian.registeredSchool.code,
        });
      }
    } else {
      schoolsMap.set(adminSchool.id, { id: adminSchool.id, name: adminSchool.name, code: adminSchool.code });
    }
    const allFees: Array<{
      id: string;
      studentId: string;
      studentName: string;
      title: string;
      type: string;
      amount: number;
      paidAmount: number;
      balance: number;
      status: string;
      year: string;
      school: string;
    }> = [];

    const scopedStudentLinks = isSuperAdmin
      ? guardian.students
      : guardian.students.filter((link) =>
          link.student.enrollments.some((enr) => enr.schoolId === adminSchool.id),
        );

    const children = scopedStudentLinks
      .map((link) => {
        const enrollment = isSuperAdmin
          ? link.student.enrollments[0]
          : link.student.enrollments.find((enr) => enr.schoolId === adminSchool.id);
        if (isSuperAdmin && enrollment?.school && !schoolsMap.has(enrollment.school.id)) {
          schoolsMap.set(enrollment.school.id, { id: enrollment.school.id, name: enrollment.school.name, code: enrollment.school.code });
        }
        const invoiced = enrollment?.fees.reduce((sum, fee) => sum + fee.amount, 0) ?? 0;
        const paid = enrollment?.fees.reduce((sum, fee) => sum + fee.paidAmount, 0) ?? 0;
        const childName = `${link.student.firstName} ${link.student.fatherName} ${link.student.grandfatherName}`;

        if (enrollment?.fees) {
          enrollment.fees.forEach((f) => {
            allFees.push({
              id: f.id,
              studentId: link.student.id,
              studentName: childName,
              title: f.title,
              type: f.type,
              amount: f.amount,
              paidAmount: f.paidAmount,
              balance: Math.max(0, f.amount - f.paidAmount),
              status: f.status,
              year: enrollment.academicYear?.name ?? "",
              school: enrollment.school?.name ?? "",
            });
          });
        }

        return {
          id: link.student.id,
          permanentId: link.student.secondaryPermanentId ?? link.student.permanentId,
          name: childName,
          photoUrl: studentPhotoPath(link.student.id, link.student.photoUrl, link.student.photoStorageKey),
          gender: link.student.gender,
          status: link.student.status,
          isAlumni: link.student.status === "ALUMNI",
          relationship: link.relationship,
          relationshipStatus: link.status,
          school: enrollment?.school?.name ?? "No enrollment yet",
          schoolId: enrollment?.school?.id,
          year: enrollment?.academicYear?.name ?? "",
          level: enrollment?.classGroup?.level ? levelLabel(enrollment.classGroup.level) : "",
          section: enrollment?.section?.name ?? "",
          rollNumber: enrollment?.rollNumber ?? 0,
          invoiced,
          paid,
          balance: Math.max(0, invoiced - paid),
        };
      });
    const rawPortalStatus = guardian.user?.status ?? "NONE";
    const effectivePortalStatus =
      !isSuperAdmin && rawPortalStatus === "ACTIVE" && branchStatus !== "ACTIVE"
        ? "DISABLED"
        : rawPortalStatus;
    res.json({
      id: guardian.id,
      publicId: guardian.publicId,
      status: !isSuperAdmin && branchStatus !== "ACTIVE" ? branchStatus : guardian.status,
      globalStatus: guardian.status,
      schoolStatus: branchStatus,
      archivedAt: guardian.archivedAt?.toISOString() ?? null,
      archiveReason: guardian.archiveReason,
      firstName: guardian.firstName,
      lastName: guardian.lastName,
      name: `${guardian.firstName} ${guardian.lastName}`,
      phone: guardian.phone,
      email: guardian.email ?? guardian.user?.email ?? null,
      dateOfBirth: guardian.dateOfBirth,
      nationalId: guardian.nationalId,
      photoUrl: guardianPhotoPath(guardian.id, guardian.photoUrl, guardian.photoStorageKey),
      portalStatus: effectivePortalStatus,
      createdAt: guardian.createdAt,
      childrenCount: children.length,
      activeChildrenCount: children.filter((c) => c.status === "ACTIVE").length,
      alumniChildrenCount: children.filter((c) => c.status === "ALUMNI").length,
      schools: Array.from(schoolsMap.values()),
      finances: {
        invoiced: children.reduce((sum, child) => sum + child.invoiced, 0),
        paid: children.reduce((sum, child) => sum + child.paid, 0),
        balance: children.reduce((sum, child) => sum + child.balance, 0),
      },
      feeBreakdown: allFees,
      children,
    });
  } catch (error) {
    next(error);
  }
});

parentsRouter.patch("/parents/:id", requireAuth, requireRole("SCHOOL_ADMIN", "SUPER_ADMIN"), async (req, res, next) => {
  try {
    const adminSchool = await schoolOfAdmin(req.authUser!.id);
    const isSuperAdmin = req.authUser?.role === "SUPER_ADMIN" || Boolean((req.authUser as any)?.actingFromSuperAdmin) || adminSchool.isSuperAdmin;
    const body = updateParentSchema.safeParse(req.body);
    if (!body.success) throw new HttpError(400, "Enter valid parent details.");
    const guardian = await prisma.guardian.findFirst({
      where: {
        id: String(req.params.id),
        organizationId: adminSchool.organizationId,
        ...(isSuperAdmin ? {} : parentVisibleAtSchool(adminSchool.id)),
      },
    });
    if (!guardian) throw new HttpError(404, "Parent was not found.");
    const { dateOfBirth, email, nationalId, ...rest } = body.data;
    let savedEmail: string | null | undefined = email;
    if (email !== undefined) {
      if (guardian.userId) {
        if (!email) throw new HttpError(400, "This parent signs in with an email. Enter the new login email.");
        savedEmail = await syncLoginEmail(guardian.userId, email);
      } else {
        savedEmail = email ? email.trim().toLowerCase() : null;
      }
    }
    let updatedSchoolId = guardian.registeredSchoolId;
    if (req.body?.schoolId !== undefined && isSuperAdmin) {
      if (!req.body.schoolId || req.body.schoolId === "NONE") {
        updatedSchoolId = null;
      } else {
        updatedSchoolId = String(req.body.schoolId);
      }
    }
    const updated = await prisma.guardian.update({
      where: { id: guardian.id },
      data: {
        ...rest,
        registeredSchoolId: updatedSchoolId,
        ...(email !== undefined ? { email: savedEmail || null } : {}),
        ...(nationalId !== undefined ? { nationalId: nationalId === "" ? null : nationalId } : {}),
        ...(dateOfBirth !== undefined ? { dateOfBirth: dateOfBirth ? new Date(dateOfBirth) : null } : {}),
        ...(req.body?.status && (req.body.status === "ACTIVE" || req.body.status === "ARCHIVED") ? { status: req.body.status } : {}),
      },
    });

    if (req.body?.schoolId !== undefined && isSuperAdmin) {
      if (updatedSchoolId) {
        await prisma.guardianSchool.upsert({
          where: { guardianId_schoolId: { guardianId: guardian.id, schoolId: updatedSchoolId } },
          create: { guardianId: guardian.id, schoolId: updatedSchoolId, status: "ACTIVE" },
          update: { status: "ACTIVE" },
        });
      } else {
        const studentSchoolIds = (await prisma.studentGuardian.findMany({
          where: { guardianId: guardian.id },
          include: { student: { include: { enrollments: { select: { schoolId: true } } } } },
        })).flatMap((sg) => sg.student.enrollments.map((e) => e.schoolId));

        await prisma.guardianSchool.deleteMany({
          where: {
            guardianId: guardian.id,
            schoolId: { notIn: studentSchoolIds },
          },
        });
      }
    }
    res.json(updated);
  } catch (error) {
    next(error);
  }
});

parentsRouter.post("/guardians/:id/invite", requireAuth, requireRole("SCHOOL_ADMIN", "SUPER_ADMIN"), async (req, res, next) => {
  try {
    const adminSchool = await schoolOfAdmin(req.authUser!.id);
    const isSuperAdmin = req.authUser?.role === "SUPER_ADMIN" || Boolean((req.authUser as any)?.actingFromSuperAdmin) || adminSchool.isSuperAdmin;
    const guardian = await prisma.guardian.findFirst({
      where: {
        id: String(req.params.id),
        organizationId: adminSchool.organizationId,
        ...(isSuperAdmin ? {} : parentVisibleAtSchool(adminSchool.id)),
      },
    });
    if (!guardian) throw new HttpError(404, "Guardian was not found.");
    if (guardian.userId) {
      const requested = z.string().email().safeParse(req.body?.email);
      if (requested.success) {
        const next = await syncLoginEmail(guardian.userId, requested.data);
        if (guardian.email?.toLowerCase() !== next) {
          await prisma.guardian.update({ where: { id: guardian.id }, data: { email: next } });
        }
      }
      const setPasswordPath = await issueSetPasswordLink(guardian.userId);
      res.json({ id: guardian.id, publicId: guardian.publicId, setPasswordPath });
      return;
    }
    const email = z.string().email().safeParse(req.body?.email ?? guardian.email);
    if (!email.success) throw new HttpError(400, "A parent email is required for the portal.");
    const existing = await prisma.user.findUnique({ where: { email: email.data.toLowerCase() } });
    if (existing) throw new HttpError(409, "This email is already used by another account.");
    const invite = newRefreshToken();
    const created = await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          email: email.data.toLowerCase(),
          role: "PARENT",
          status: "INVITED",
          firstName: guardian.firstName,
          lastName: guardian.lastName,
          isDemo: false,
        },
      });
      await tx.inviteToken.create({
        data: {
          userId: user.id,
          tokenHash: invite.tokenHash,
          expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
        },
      });
      return tx.guardian.update({
        where: { id: guardian.id },
        data: { userId: user.id, email: email.data.toLowerCase() },
      });
    });
    res.status(201).json({
      id: created.id,
      publicId: created.publicId,
      setPasswordPath: `/set-password/${invite.token}`,
    });
  } catch (error) {
    next(error);
  }
});

parentsRouter.post("/parents/:id/access", requireAuth, requireRole("SCHOOL_ADMIN", "SUPER_ADMIN"), async (req, res, next) => {
  try {
    const adminSchool = await schoolOfAdmin(req.authUser!.id);
    const isSuperAdmin = req.authUser?.role === "SUPER_ADMIN" || Boolean((req.authUser as any)?.actingFromSuperAdmin) || adminSchool.isSuperAdmin;
    const guardian = await prisma.guardian.findFirst({
      where: {
        id: String(req.params.id),
        organizationId: adminSchool.organizationId,
        ...(isSuperAdmin ? {} : parentVisibleAtSchool(adminSchool.id)),
      },
      include: { user: { select: { id: true, passwordHash: true } } },
    });
    if (!guardian?.userId) throw new HttpError(409, "Invite this parent before resetting a password.");
    const setPasswordPath = await issueSetPasswordLink(guardian.userId);
    res.json({ kind: guardian.user?.passwordHash ? "reset" : "invite", setPasswordPath });
  } catch (error) {
    next(error);
  }
});

parentsRouter.get("/student-search", requireAuth, requireRole("SCHOOL_ADMIN", "SUPER_ADMIN"), async (req, res, next) => {
  try {
    const adminSchool = await schoolOfAdmin(req.authUser!.id);
    const isSuperAdmin = req.authUser?.role === "SUPER_ADMIN" || Boolean((req.authUser as any)?.actingFromSuperAdmin) || adminSchool.isSuperAdmin;
    const q = String(req.query.q ?? "").trim();
    if (q.length < 2) {
      res.json([]);
      return;
    }
    const schoolIdFilter = req.query.schoolId ? String(req.query.schoolId) : null;
    const students = await prisma.student.findMany({
      where: {
        organizationId: adminSchool.organizationId,
        ...(isSuperAdmin
          ? (schoolIdFilter ? { enrollments: { some: { schoolId: schoolIdFilter } } } : {})
          : { enrollments: { some: { schoolId: adminSchool.id } } }),
        OR: [
          { permanentId: { contains: q, mode: "insensitive" } },
          { firstName: { contains: q, mode: "insensitive" } },
          { fatherName: { contains: q, mode: "insensitive" } },
          { grandfatherName: { contains: q, mode: "insensitive" } },
          { phone: { contains: q } },
          { nationalId: { contains: q, mode: "insensitive" } },
          { enrollments: { some: { studentNumber: { contains: q, mode: "insensitive" } } } },
        ],
      },
      take: 12,
      include: {
        enrollments: {
          orderBy: { createdAt: "desc" },
          take: 1,
          include: { school: { select: { name: true } }, classGroup: true, section: true },
        },
      },
    });
    res.json(students.map((student) => {
      const enrollment = student.enrollments[0];
      return {
        id: student.id,
        permanentId: student.permanentId,
        name: `${student.firstName} ${student.fatherName} ${student.grandfatherName}`,
        status: student.status,
        school: enrollment?.school.name ?? adminSchool.name,
        level: enrollment ? levelLabel(enrollment.classGroup.level) : "",
        section: enrollment?.section.name ?? "",
        studentNumber: enrollment?.studentNumber ?? "",
        photoUrl: studentPhotoPath(student.id, student.photoUrl, student.photoStorageKey),
      };
    }));
  } catch (error) {
    next(error);
  }
});

parentsRouter.post("/parents/:id/children", requireAuth, requireRole("SCHOOL_ADMIN", "SUPER_ADMIN"), async (req, res, next) => {
  try {
    const adminSchool = await schoolOfAdmin(req.authUser!.id);
    const isSuperAdmin = req.authUser?.role === "SUPER_ADMIN" || Boolean((req.authUser as any)?.actingFromSuperAdmin) || adminSchool.isSuperAdmin;
    const body = z.object({
      studentId: z.string().min(1),
      relationship: z.enum(["FATHER", "MOTHER", "GUARDIAN"]),
    }).safeParse(req.body);
    if (!body.success) throw new HttpError(400, "Choose a student and a relationship.");
    const guardian = await prisma.guardian.findFirst({
      where: {
        id: String(req.params.id),
        organizationId: adminSchool.organizationId,
        ...(isSuperAdmin ? {} : parentVisibleAtSchool(adminSchool.id)),
      },
    });
    if (!guardian) throw new HttpError(404, "Parent was not found.");
    const student = await prisma.student.findFirst({
      where: {
        id: body.data.studentId,
        organizationId: adminSchool.organizationId,
        ...(isSuperAdmin ? {} : { enrollments: { some: { schoolId: adminSchool.id } } }),
      },
      include: {
        enrollments: { orderBy: { createdAt: "desc" }, take: 1, select: { schoolId: true } },
      },
    });
    if (!student) throw new HttpError(404, "Student was not found.");
    const targetSchoolId = student.enrollments[0]?.schoolId || adminSchool.id;

    await prisma.$transaction(async (tx) => {
      await tx.guardianSchool.upsert({
        where: { guardianId_schoolId: { guardianId: guardian.id, schoolId: targetSchoolId } },
        create: { guardianId: guardian.id, schoolId: targetSchoolId, status: "ACTIVE" },
        update: { status: "ACTIVE" },
      });
      await tx.studentGuardian.upsert({
        where: { studentId_guardianId: { studentId: student.id, guardianId: guardian.id } },
        update: { relationship: body.data.relationship },
        create: { studentId: student.id, guardianId: guardian.id, relationship: body.data.relationship },
      });
    });
    // Auto-sync parent lifecycle when child is linked
    await syncGuardianLifecycle(prisma, guardian.id, { actorUserId: req.authUser!.id });
    res.status(201).json({ ok: true });
  } catch (error) {
    next(error);
  }
});

parentsRouter.post("/parents/:id/archive", requireAuth, requireRole("SCHOOL_ADMIN", "SUPER_ADMIN"), async (req, res, next) => {
  try {
    const adminSchool = await schoolOfAdmin(req.authUser!.id);
    const reason = String(req.body?.reason || "Manually archived by Admin");
    const guardian = await prisma.guardian.findFirst({
      where: { id: String(req.params.id), organizationId: adminSchool.organizationId },
    });
    if (!guardian) throw new HttpError(404, "Parent was not found.");
    const updated = await prisma.guardian.update({
      where: { id: guardian.id },
      data: { status: "ARCHIVED", archivedAt: new Date(), archiveReason: reason },
    });
    await writeAudit({
      schoolId: adminSchool.id,
      actorUserId: req.authUser!.id,
      action: "GUARDIAN_MANUAL_ARCHIVED",
      entityType: "Guardian",
      entityId: guardian.id,
      summary: `Guardian ${guardian.firstName} ${guardian.lastName} (${guardian.publicId}) manually archived. Reason: ${reason}`,
    });
    res.json({ ok: true, status: updated.status, archivedAt: updated.archivedAt, archiveReason: updated.archiveReason });
  } catch (error) {
    next(error);
  }
});

parentsRouter.post("/parents/:id/reactivate", requireAuth, requireRole("SCHOOL_ADMIN", "SUPER_ADMIN"), async (req, res, next) => {
  try {
    const adminSchool = await schoolOfAdmin(req.authUser!.id);
    const reason = String(req.body?.reason || "Manually reactivated by Admin");
    const guardian = await prisma.guardian.findFirst({
      where: { id: String(req.params.id), organizationId: adminSchool.organizationId },
    });
    if (!guardian) throw new HttpError(404, "Parent was not found.");
    const updated = await prisma.guardian.update({
      where: { id: guardian.id },
      data: { status: "ACTIVE", archivedAt: null, archiveReason: null },
    });
    await writeAudit({
      schoolId: adminSchool.id,
      actorUserId: req.authUser!.id,
      action: "GUARDIAN_MANUAL_REACTIVATED",
      entityType: "Guardian",
      entityId: guardian.id,
      summary: `Guardian ${guardian.firstName} ${guardian.lastName} (${guardian.publicId}) manually reactivated. Reason: ${reason}`,
    });
    res.json({ ok: true, status: updated.status });
  } catch (error) {
    next(error);
  }
});

parentsRouter.post("/parents/reconcile", requireAuth, requireRole("SCHOOL_ADMIN", "SUPER_ADMIN"), async (req, res, next) => {
  try {
    const adminSchool = await schoolOfAdmin(req.authUser!.id);
    const result = await reconcileAllGuardians(adminSchool.organizationId, req.authUser!.id);
    res.json({ ok: true, ...result });
  } catch (error) {
    next(error);
  }
});

parentsRouter.post("/parents/:id/toggle-status", requireAuth, requireRole("SCHOOL_ADMIN", "SUPER_ADMIN"), async (req, res, next) => {
  try {
    const adminSchool = await schoolOfAdmin(req.authUser!.id);
    const isSuperAdmin = req.authUser?.role === "SUPER_ADMIN" || Boolean((req.authUser as any)?.actingFromSuperAdmin) || adminSchool.isSuperAdmin;
    const guardian = await prisma.guardian.findFirst({
      where: {
        id: String(req.params.id),
        organizationId: adminSchool.organizationId,
        ...(isSuperAdmin ? {} : parentVisibleAtSchool(adminSchool.id)),
      },
      include: {
        user: true,
        schools: true,
        students: {
          include: {
            student: {
              include: { enrollments: { select: { schoolId: true, status: true } } },
            },
          },
        },
      },
    });
    if (!guardian) throw new HttpError(404, "Parent was not found.");

    if (!guardian.userId || !guardian.user) {
      throw new HttpError(400, "This parent does not have a portal login account yet.");
    }

    if (isSuperAdmin) {
      const newStatus = guardian.user.status === "ACTIVE" ? "DISABLED" : "ACTIVE";
      await prisma.user.update({
        where: { id: guardian.userId },
        data: { status: newStatus },
      });
      res.json({ ok: true, status: newStatus });
      return;
    }

    // Branch-scoped deactivation/reactivation: only affects adminSchool.id
    const currentBranchLink = guardian.schools.find((gs) => gs.schoolId === adminSchool.id);
    const currentBranchStatus = currentBranchLink?.status ?? "ACTIVE";
    const nextBranchStatus = currentBranchStatus === "ACTIVE" ? "INACTIVE" : "ACTIVE";

    await prisma.guardianSchool.upsert({
      where: { guardianId_schoolId: { guardianId: guardian.id, schoolId: adminSchool.id } },
      update: { status: nextBranchStatus },
      create: { guardianId: guardian.id, schoolId: adminSchool.id, status: nextBranchStatus },
    });

    // Determine whether this parent is still active at any OTHER branch
    const otherSchoolIds = new Set<string>();
    guardian.schools.forEach((gs) => {
      if (gs.schoolId !== adminSchool.id && gs.status === "ACTIVE") otherSchoolIds.add(gs.schoolId);
    });
    guardian.students.forEach((sg) => {
      sg.student.enrollments.forEach((enr) => {
        if (enr.schoolId !== adminSchool.id && enr.status === "ACTIVE") {
          const link = guardian.schools.find((gs) => gs.schoolId === enr.schoolId);
          if (!link || link.status === "ACTIVE") otherSchoolIds.add(enr.schoolId);
        }
      });
    });

    // Only disable the global User if NO other branch keeps this parent active
    if (nextBranchStatus === "ACTIVE" && guardian.user.status !== "ACTIVE") {
      await prisma.user.update({ where: { id: guardian.userId }, data: { status: "ACTIVE" } });
    } else if (nextBranchStatus === "INACTIVE" && otherSchoolIds.size === 0) {
      await prisma.user.update({ where: { id: guardian.userId }, data: { status: "DISABLED" } });
    }

    await writeAudit({
      schoolId: adminSchool.id,
      actorUserId: req.authUser!.id,
      action: nextBranchStatus === "INACTIVE" ? "GUARDIAN_SCHOOL_DEACTIVATED" : "GUARDIAN_SCHOOL_REACTIVATED",
      entityType: "Guardian",
      entityId: guardian.id,
      summary: `Set parent ${guardian.firstName} ${guardian.lastName} (${guardian.publicId}) status to ${nextBranchStatus} at ${adminSchool.name}. Other branches unaffected.`,
    });

    res.json({
      ok: true,
      status: nextBranchStatus === "ACTIVE" ? "ACTIVE" : "DISABLED",
      schoolStatus: nextBranchStatus,
    });
  } catch (error) {
    next(error);
  }
});

parentsRouter.delete("/parents/:id", requireAuth, requireRole("SCHOOL_ADMIN", "SUPER_ADMIN"), async (req, res, next) => {
  try {
    const adminSchool = await schoolOfAdmin(req.authUser!.id);
    const isSuperAdmin = req.authUser?.role === "SUPER_ADMIN" || Boolean((req.authUser as any)?.actingFromSuperAdmin) || adminSchool.isSuperAdmin;
    const guardian = await prisma.guardian.findFirst({
      where: {
        id: String(req.params.id),
        organizationId: adminSchool.organizationId,
        ...(isSuperAdmin ? {} : parentVisibleAtSchool(adminSchool.id)),
      },
      include: {
        students: {
          include: {
            student: {
              include: {
                enrollments: { select: { schoolId: true } },
              },
            },
          },
        },
      },
    });
    if (!guardian) throw new HttpError(404, "Parent was not found.");

    const requestedScope = (req.body?.scope || req.query?.scope || "SCHOOL_ONLY") as string;
    const isOrgWide = isSuperAdmin && requestedScope === "ALL_ORGANIZATION";

    const thisSchoolStudentIds = guardian.students
      .filter((sg) => sg.student.enrollments.some((enr) => enr.schoolId === adminSchool.id))
      .map((sg) => sg.studentId);

    const otherSchoolStudents = guardian.students.filter(
      (sg) => !sg.student.enrollments.some((enr) => enr.schoolId === adminSchool.id)
    );

    if (!isOrgWide && otherSchoolStudents.length > 0 && !isSuperAdmin) {
      await prisma.$transaction(async (tx) => {
        if (thisSchoolStudentIds.length > 0) {
          await tx.studentGuardian.deleteMany({
            where: { guardianId: guardian.id, studentId: { in: thisSchoolStudentIds } },
          });
        }
      });
      res.json({
        ok: true,
        removedFromSchool: true,
        message: `Parent ${guardian.firstName} ${guardian.lastName} was unlinked from this school's students. Other school relationships were preserved.`,
      });
      return;
    }

    await prisma.$transaction(async (tx) => {
      await tx.studentGuardian.deleteMany({ where: { guardianId: guardian.id } });
      if (guardian.userId) {
        await tx.inviteToken.deleteMany({ where: { userId: guardian.userId } });
        await tx.guardian.update({ where: { id: guardian.id }, data: { userId: null } });
        await tx.user.deleteMany({ where: { id: guardian.userId, role: "PARENT" } });
      }
      await tx.guardianSchool.deleteMany({ where: { guardianId: guardian.id } });
      await tx.guardian.delete({ where: { id: guardian.id } });
    });

    res.json({
      ok: true,
      deletedCompletely: true,
      message: `Parent ${guardian.firstName} ${guardian.lastName} was deleted.`,
    });
  } catch (error) {
    next(error);
  }
});

parentsRouter.get("/parent/children", requireAuth, requireRole("PARENT"), async (req, res, next) => {
  try {
    const guardian = await prisma.guardian.findFirst({
      where: { userId: req.authUser!.id },
      include: {
        students: {
          include: {
            student: {
              include: {
                externalTransfers: {
                  where: { status: "CONFIRMED" },
                  orderBy: { confirmedAt: "desc" },
                  take: 1,
                },
                enrollments: {
                  orderBy: { createdAt: "desc" },
                  include: {
                    school: { include: { organization: true } },
                    academicYear: true,
                    section: true,
                    classGroup: true,
                    attendance: { select: { status: true } },
                    results: { where: { state: "PUBLISHED" }, select: { id: true } },
                  },
                },
              },
            },
          },
        },
      },
    });
    if (!guardian) throw new HttpError(403, "You are not allowed to access this record.");
    res.json(
      guardian.students.map((link) => {
        const activeEnrollment = link.student.enrollments.find((item) => item.status === "ACTIVE");
        const hasActiveEnrollment = Boolean(activeEnrollment);
        const current = activeEnrollment ?? link.student.enrollments[0];
        const totalAttendance = current?.attendance.length ?? 0;
        const presentAttendance = current?.attendance.filter((a) => a.status === "PRESENT" || a.status === "LATE").length ?? 0;
        const attendanceRate = totalAttendance > 0 ? Math.round((presentAttendance / totalAttendance) * 100) : null;
        const publishedExamsCount = current?.results.length ?? 0;
        const graduationYear = link.student.status === "ALUMNI" ? (current?.academicYear.name.slice(0, 4) || "2024") : null;
        const latestTransfer = link.student.externalTransfers?.[0] ?? null;
        const hasHistoricalTransfer =
          link.student.enrollments.some((e) => e.status === "TRANSFERRED") || Boolean(latestTransfer);
        const isTransferred = !hasActiveEnrollment && (link.student.status === "WITHDRAWN" || current?.status === "TRANSFERRED" || hasHistoricalTransfer);
        const isReenrolled = hasActiveEnrollment && link.student.status === "ACTIVE" && hasHistoricalTransfer;
        const branchInfo = formatApiBranch(current?.school.name, current?.school.organization?.name);

        return {
          id: link.student.id,
          permanentId: link.student.secondaryPermanentId ?? link.student.permanentId,
          name: `${link.student.firstName} ${link.student.fatherName} ${link.student.grandfatherName}`.replace(/\s+/g, " ").trim(),
          photoUrl: link.student.photoUrl,
          dateOfBirth: link.student.dateOfBirth,
          relationship: link.relationship,
          relationshipStatus: link.status,
          guardianStatus: guardian.status,
          archivedAt: guardian.archivedAt?.toISOString() ?? null,
          archiveReason: guardian.archiveReason,
          status: isTransferred ? "TRANSFERRED" : (hasActiveEnrollment && link.student.status === "ACTIVE" ? "ACTIVE" : link.student.status),
          isTransferred,
          isReenrolled,
          destinationSchool: latestTransfer?.destinationSchoolName ?? null,
          certificateNumber: latestTransfer?.certificateNumber ?? null,
          transferredAt: latestTransfer?.confirmedAt ?? null,
          school: current?.school.name ?? "",
          branchName: branchInfo.branchName,
          branchNameSomali: branchInfo.branchNameSomali,
          institutionName: branchInfo.institutionName,
          schoolDisplayName: branchInfo.fullTitleSomali,
          year: current?.academicYear.name ?? "",
          level: current ? levelLabel(current.classGroup.level) : "",
          section: current?.section.name ?? "",
          rollNumber: current?.rollNumber ?? null,
          attendanceRate,
          totalAttendanceSessions: totalAttendance,
          publishedExamsCount,
          graduationYear,
        };
      }),
    );
  } catch (error) {
    next(error);
  }
});

parentsRouter.get("/parent/children/:studentId/fees", requireAuth, requireRole("PARENT"), async (req, res, next) => {
  try {
    const guardian = await prisma.guardian.findFirst({
      where: {
        userId: req.authUser!.id,
        students: { some: { studentId: String(req.params.studentId) } },
      },
    });
    if (!guardian) throw new HttpError(403, "You are not allowed to access this record.");
    const fees = await prisma.studentFee.findMany({
      where: { enrollment: { studentId: String(req.params.studentId) } },
      include: {
        enrollment: { include: { academicYear: true, school: true } },
        payments: { where: { voidedAt: null }, orderBy: { createdAt: "desc" } },
      },
      orderBy: { createdAt: "desc" },
    });
    res.json(fees.map((fee) => ({
      id: fee.id,
      title: fee.title,
      type: fee.type,
      amount: fee.amount,
      paidAmount: fee.paidAmount,
      balance: Math.max(fee.amount - fee.paidAmount, 0),
      status: fee.status,
      year: fee.enrollment.academicYear.name,
      school: fee.enrollment.school.name,
      payments: fee.payments.map((payment) => ({
        receiptNumber: payment.receiptNumber,
        amount: payment.amount,
        createdAt: payment.createdAt,
      })),
    })));
  } catch (error) {
    next(error);
  }
});

function isSchoolHoliday(date: Date) {
  const weekday = date.getUTCDay();
  return weekday === 4 || weekday === 5 || weekday === 6;
}

parentsRouter.get("/parent/attendance", requireAuth, requireRole("PARENT"), async (req, res, next) => {
  try {
    const guardian = await prisma.guardian.findFirst({
      where: { userId: req.authUser!.id },
      include: {
        students: {
          include: {
            student: {
              include: {
                enrollments: {
                  orderBy: { createdAt: "desc" },
                  include: { school: true, classGroup: true, section: true },
                },
              },
            },
          },
        },
      },
    });
    if (!guardian) throw new HttpError(403, "You are not allowed to access this record.");

    const children = guardian.students.map((gs) => {
      const current = gs.student.enrollments.find((e) => e.status === "ACTIVE") ?? gs.student.enrollments[0];
      return {
        id: gs.student.id,
        name: `${gs.student.firstName} ${gs.student.fatherName} ${gs.student.grandfatherName}`.replace(/\s+/g, " ").trim(),
        permanentId: gs.student.secondaryPermanentId ?? gs.student.permanentId,
        photoUrl: gs.student.photoUrl,
        relationship: gs.relationship,
        school: current?.school.name ?? "",
        level: current ? levelLabel(current.classGroup.level) : "",
        section: current?.section.name ?? "",
      };
    });

    const requestedChildId = typeof req.query.child === "string" && req.query.child ? req.query.child : (children[0]?.id ?? "");

    if (!requestedChildId) {
      res.json({
        children: [],
        selectedChildId: null,
        student: null,
        years: [],
        year: null,
        today: null,
        latestRecordedDay: null,
        availableMonths: [],
        selectedMonth: "",
        monthName: "",
        summary: null,
        days: [],
        dailyLog: [],
        yearSummary: { attendanceRate: null, totalSessions: 0, presentSessions: 0, absentSessions: 0, lateSessions: 0, excusedSessions: 0, months: [] },
      });
      return;
    }

    const payload = await buildStudentAttendancePayload({
      studentId: requestedChildId,
      academicYearId: typeof req.query.academicYearId === "string" ? req.query.academicYearId : undefined,
      month: typeof req.query.month === "string" ? req.query.month : undefined,
    });

    res.json({
      ...payload,
      children,
      selectedChildId: requestedChildId,
    });
  } catch (error) {
    next(error);
  }
});

parentsRouter.get("/parent/children/:studentId/attendance", requireAuth, requireRole("PARENT"), async (req, res, next) => {
  try {
    const studentId = String(req.params.studentId);
    const guardian = await prisma.guardian.findFirst({
      where: { userId: req.authUser!.id, students: { some: { studentId } } },
      include: {
        students: {
          include: {
            student: {
              include: {
                enrollments: {
                  orderBy: { createdAt: "desc" },
                  include: { school: true, classGroup: true, section: true },
                },
              },
            },
          },
        },
      },
    });
    if (!guardian) throw new HttpError(403, "You are not allowed to access this record.");

    const children = guardian.students.map((gs) => {
      const current = gs.student.enrollments.find((e) => e.status === "ACTIVE") ?? gs.student.enrollments[0];
      return {
        id: gs.student.id,
        name: `${gs.student.firstName} ${gs.student.fatherName} ${gs.student.grandfatherName}`.replace(/\s+/g, " ").trim(),
        permanentId: gs.student.secondaryPermanentId ?? gs.student.permanentId,
        photoUrl: gs.student.photoUrl,
        relationship: gs.relationship,
        school: current?.school.name ?? "",
        level: current ? levelLabel(current.classGroup.level) : "",
        section: current?.section.name ?? "",
      };
    });

    const payload = await buildStudentAttendancePayload({
      studentId,
      academicYearId: typeof req.query.academicYearId === "string" ? req.query.academicYearId : undefined,
      month: typeof req.query.month === "string" ? req.query.month : undefined,
    });

    res.json({
      ...payload,
      children,
      selectedChildId: studentId,
    });
  } catch (error) {
    next(error);
  }
});

parentsRouter.get("/parent/children/:studentId", requireAuth, requireRole("PARENT"), async (req, res, next) => {
  try {
    const guardian = await prisma.guardian.findFirst({
      where: {
        userId: req.authUser!.id,
        students: { some: { studentId: String(req.params.studentId) } },
      },
    });
    if (!guardian) throw new HttpError(403, "You are not allowed to access this record.");
    const student = await prisma.student.findUnique({
      where: { id: String(req.params.studentId) },
      include: {
        externalTransfers: {
          where: { status: "CONFIRMED" },
          orderBy: { confirmedAt: "desc" },
          take: 1,
        },
        externalExamRecords: {
          orderBy: { createdAt: "asc" },
        },
        enrollments: {
          orderBy: { createdAt: "desc" },
          include: {
            school: {
              include: {
                organization: true,
                adminSchools: {
                  where: { status: "ACTIVE" },
                  take: 1,
                  include: {
                    admin: {
                      include: {
                        user: { select: { email: true, phone: true } },
                        employee: { select: { phone: true } },
                      },
                    },
                  },
                },
              },
            },
            academicYear: true,
            section: { include: { subjects: { include: { subject: true } } } },
            classGroup: { include: { subjects: { include: { subject: true } } } },
            attendance: { orderBy: { date: "desc" }, take: 20 },
            results: {
              where: { state: "PUBLISHED", examSubject: { status: { not: "REMOVED" } } },
              include: { examSubject: { include: { exam: true, } } },
            },
          },
        },
      },
    });
    if (!student) throw new HttpError(404, "Student was not found.");
    const names = new Map<string, string>();
    for (const enrollment of student.enrollments) {
      for (const row of enrollment.section.subjects) names.set(row.subjectId, row.subject.name);
      for (const row of enrollment.classGroup.subjects) names.set(row.subjectId, row.subject.name);
    }
    const published: PublishedMark[] = student.enrollments.flatMap((enrollment) => {
      const hasExplicit = enrollment.section.subjects.length > 0;
      const currentSectionSubjectIds = hasExplicit ? new Set(enrollment.section.subjects.map((row) => row.subjectId)) : null;
      return enrollment.results
        .filter((result) => !currentSectionSubjectIds || currentSectionSubjectIds.has(result.examSubject.subjectId))
        .map((result) => ({
          enrollmentId: enrollment.id,
          examSubjectId: result.examSubjectId,
          marks: result.isAbsent ? null : result.marks,
          isAbsent: result.isAbsent,
        }));
    });
    const rawExaminations = await loadExaminations(prisma, student.enrollments.map((enrollment) => ({
      id: enrollment.id,
      academicYearId: enrollment.academicYearId,
      classGroupId: enrollment.classGroupId,
      sectionId: enrollment.sectionId,
      sectionSubjectIds: enrollment.section.subjects.map((row) => row.subjectId),
    })), published, names);
    const enrollmentIds = student.enrollments.map((e) => e.id);
    const promotionDecisions = enrollmentIds.length
      ? await prisma.promotionDecision.findMany({ where: { enrollmentId: { in: enrollmentIds } } })
      : [];
    const decisionByEnrollmentId = new Map(promotionDecisions.map((d) => [d.enrollmentId, d]));
    const isExternalTransferStudent = Boolean(
      student.previousSchoolName || (student.externalExamRecords?.length ?? 0) > 0,
    );
    const primaryEnrollmentId = student.enrollments.find((item) => item.status === "ACTIVE")?.id ?? student.enrollments[0]?.id ?? null;
    const examinations = new Map(
      student.enrollments.map((enrollment) => {
        const baseExam = rawExaminations.get(enrollment.id)!;
        const matchingExt = (student.externalExamRecords ?? []).filter(
          (rec) =>
            rec.enrollmentId === enrollment.id ||
            rec.academicYearId === enrollment.academicYearId ||
            (!rec.enrollmentId && !rec.academicYearId && enrollment.id === primaryEnrollmentId),
        );
        return [
          enrollment.id,
          applyExternalTerm1ToExamination(baseExam, matchingExt, isExternalTransferStudent),
        ];
      }),
    );

    const activeEnrollment = student.enrollments.find((item) => item.status === "ACTIVE");
    const hasActiveEnrollment = Boolean(activeEnrollment);
    const latestTransfer = student.externalTransfers?.[0] ?? null;
    const hasHistoricalTransfer =
      student.enrollments.some((e) => e.status === "TRANSFERRED") || Boolean(latestTransfer);
    const isTransferred = !hasActiveEnrollment && (student.status === "WITHDRAWN" || hasHistoricalTransfer);
    const isReenrolled = hasActiveEnrollment && student.status === "ACTIVE" && hasHistoricalTransfer;
    const reenrollmentMessage = isReenrolled
      ? "Your re-enrollment has been approved. You can now access your current academic information and previous academic records."
      : null;

    const alumniEnrollment =
      !activeEnrollment && !isTransferred
        ? student.enrollments.find((item) => item.status === "ALUMNI")
        : undefined;
    const contactEnrollment = activeEnrollment ?? alumniEnrollment ?? null;

    res.json({
      id: student.id,
      permanentId: student.secondaryPermanentId ?? student.permanentId,
      name: `${student.firstName} ${student.fatherName} ${student.grandfatherName}`,
      photoUrl: student.photoUrl,
      dateOfBirth: student.dateOfBirth,
      gender: student.gender,
      nationalId: student.nationalId,
      status: isTransferred ? "TRANSFERRED" : (hasActiveEnrollment && student.status === "ACTIVE" ? "ACTIVE" : student.status),
      isTransferred,
      isReenrolled,
      reenrollmentMessage,
      branchContact: contactEnrollment ? serializeBranchContact(contactEnrollment.school) : null,
      externalAcademicRecords: (student.externalExamRecords ?? []).map((rec) => ({
        id: rec.id,
        originSchool: rec.originSchool ?? student.previousSchoolName ?? "Previous School",
        gradeOrClass: rec.gradeOrClass ?? student.previousClass ?? "",
        examYear: rec.examYear ?? student.leavingYear ?? "",
        term: rec.term ?? "TERM_1",
        subject: rec.subject,
        marksObtained: rec.marksObtained,
        maxMarks: rec.maxMarks ?? 100,
        isVerified: rec.isVerified,
      })),
      transferDetails: latestTransfer
        ? {
            destinationSchool: latestTransfer.destinationSchoolName ?? null,
            certificateNumber: latestTransfer.certificateNumber,
            transferredAt: latestTransfer.confirmedAt,
            reason: latestTransfer.reason,
          }
        : null,
      enrollments: student.enrollments.map((enrollment) => {
        const branchInfo = formatApiBranch(enrollment.school.name, enrollment.school.organization?.name);
        return {
          id: enrollment.id,
          status: enrollment.status,
          school: enrollment.school.name,
          branchName: branchInfo.branchName,
          branchNameSomali: branchInfo.branchNameSomali,
          institutionName: branchInfo.institutionName,
          schoolDisplayName: branchInfo.fullTitleSomali,
          year: enrollment.academicYear.name,
          level: levelLabel(enrollment.classGroup.level),
          section: enrollment.section.name,
          rollNumber: enrollment.rollNumber,
          promotionDecision: decisionByEnrollmentId.get(enrollment.id) ?? null,
          examination: examinations.get(enrollment.id) ?? null,
          attendance: enrollment.attendance.map((row) => ({
            date: row.date,
            session: row.session,
            status: row.status,
          })),
        };
      }),
    });
  } catch (error) {
    next(error);
  }
});
