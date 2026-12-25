import { Prisma } from "@prisma/client";
import { Router } from "express";
import multer from "multer";
import { z } from "zod";
import { levelLabel } from "../lib/levels.js";
import { prisma } from "../lib/prisma.js";
import { issueSetPasswordLink, syncLoginEmail } from "../lib/accountLink.js";
import { assertPhotoSize, detectImage, storeUserPhoto } from "../lib/photos.js";
import { newRefreshToken } from "../lib/tokens.js";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { HttpError } from "../middleware/error.js";
import { writeAudit } from "../lib/audit.js";

const teacherPhotoUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
});

const teacherSchema = z.object({
  firstName: z.string().trim().min(2),
  lastName: z.string().trim().min(2),
  email: z.string().email(),
  phone: z.string().trim().min(5),
  qualification: z.string().trim().max(120).optional().nullable(),
  nationalId: z.string().trim().max(40).optional().nullable(),
  address: z.string().trim().max(240).optional().nullable(),
  schoolId: z.string().optional().nullable(),
  assignment: z.object({
    sectionId: z.string().min(1),
    subjectIds: z.array(z.string().min(1)).min(1),
  }).optional(),
});

const assignmentSchema = z.object({
  teacherId: z.string().min(1),
  sectionId: z.string().min(1),
  subjectId: z.string().min(1).optional(),
  subjectIds: z.array(z.string().min(1)).optional(),
}).refine((value) => Boolean(value.subjectId) || Boolean(value.subjectIds?.length), {
  message: "Choose a subject assigned to this section.",
});

const updateTeacherSchema = z.object({
  firstName: z.string().trim().min(2).max(80),
  lastName: z.string().trim().min(2).max(80),
  email: z.string().email(),
  phone: z.string().trim().min(5).max(30),
  qualification: z.string().trim().max(120).optional().nullable(),
  dateOfBirth: z.string().date().nullable().optional(),
  address: z.string().trim().max(240).nullable().optional(),
  nationalId: z.string().trim().max(40).nullable().optional(),
});

async function schoolOfAdmin(userId: string) {
  const user = await prisma.user.findUnique({ where: { id: userId }, include: { school: true } });
  if (user?.role === "SUPER_ADMIN") {
    if (user.school?.isActive) return user.school;
    const school = await prisma.school.findFirst({ where: { isActive: true }, orderBy: { createdAt: "asc" } });
    if (!school) throw new HttpError(404, "No active school found.");
    return school;
  }
  if (!user?.school?.isActive) throw new HttpError(403, "You are not allowed to access this record.");
  return user.school;
}

function teacherAtSchool(schoolId: string) {
  return {
    OR: [
      { schools: { some: { schoolId } } },
      { assignments: { some: { schoolId } } },
      { user: { schoolId } },
    ],
  };
}

async function nextValue(tx: Prisma.TransactionClient, key: string) {
  const rows = await tx.$queryRaw<Array<{ value: number }>>`
    INSERT INTO "IdSequence" ("id", "value") VALUES (${key}, 1)
    ON CONFLICT ("id") DO UPDATE SET "value" = "IdSequence"."value" + 1
    RETURNING "value"
  `;
  return rows[0].value;
}

export const teachersRouter = Router();
teachersRouter.use("/teachers", requireAuth, requireRole("SCHOOL_ADMIN", "SUPER_ADMIN"));
teachersRouter.use("/teacher-assignments", requireAuth, requireRole("SCHOOL_ADMIN", "SUPER_ADMIN"));
teachersRouter.use("/teacher-placement", requireAuth, requireRole("SCHOOL_ADMIN", "SUPER_ADMIN"));

teachersRouter.get("/teacher-placement", async (req, res, next) => {
  try {
    const isSuperAdmin = req.authUser?.role === "SUPER_ADMIN" || req.authUser?.actingFromSuperAdmin;
    const requestedSchoolId = String(req.query.schoolId ?? "").trim();
    const school = await schoolOfAdmin(req.authUser!.id);
    const targetSchoolId = (isSuperAdmin && requestedSchoolId) ? requestedSchoolId : school.id;
    const years = await prisma.academicYear.findMany({
      where: { schoolId: targetSchoolId },
      orderBy: { startDate: "desc" },
      include: {
        classes: {
          orderBy: { level: "asc" },
          include: {
            subjects: { include: { subject: true } },
            sections: {
              orderBy: { name: "asc" },
              include: {
                _count: { select: { enrollments: { where: { status: "ACTIVE" } } } },
                subjects: { include: { subject: true } },
              },
            },
          },
        },
      },
    });
    const sectionIds = years.flatMap((year) => year.classes.flatMap((item) => item.sections.map((section) => section.id)));
    const assignments = await prisma.teacherAssignment.findMany({
      where: { sectionId: { in: sectionIds } },
      select: { sectionId: true, subjectId: true },
    });
    res.json(
      years.map((year) => ({
        id: year.id,
        name: year.name,
        isCurrent: year.isCurrent,
        classes: year.classes.map((item) => ({
          id: item.id,
          label: levelLabel(item.level),
          band: item.level.startsWith("CLASS_") ? "Primary" : "Secondary",
          subjects: item.subjects
            .filter((row) => row.subject.isActive)
            .map((row) => ({ id: row.subject.id, name: row.subject.name, code: row.subject.code })),
          sections: item.sections.map((section) => ({
            id: section.id,
            name: section.name,
            studentCount: section._count.enrollments,
            subjects: section.subjects
              .filter((row) => row.subject.isActive)
              .map((row) => ({ id: row.subject.id, name: row.subject.name, code: row.subject.code })),
            assignedSubjectIds: assignments
              .filter((assignment) => assignment.sectionId === section.id)
              .map((assignment) => assignment.subjectId),
          })),
        })),
      })),
    );
  } catch (error) {
    next(error);
  }
});

teachersRouter.get("/teachers/registry-search", async (req, res, next) => {
  try {
    const school = await schoolOfAdmin(req.authUser!.id);
    const q = String(req.query.q ?? "").trim();
    if (q.length < 2) {
      res.json([]);
      return;
    }

    const teachers = await prisma.teacher.findMany({
      where: {
        organizationId: school.organizationId,
        isActive: true,
        OR: [
          { publicId: { contains: q, mode: "insensitive" } },
          { phone: { contains: q, mode: "insensitive" } },
          { nationalId: { contains: q, mode: "insensitive" } },
          {
            user: {
              OR: [
                { firstName: { contains: q, mode: "insensitive" } },
                { lastName: { contains: q, mode: "insensitive" } },
                { email: { contains: q, mode: "insensitive" } },
              ],
            },
          },
        ],
      },
      take: 15,
      include: {
        user: { select: { firstName: true, lastName: true, email: true, photoUrl: true } },
        schools: { select: { schoolId: true, status: true } },
      },
    });

    res.json(
      teachers.map((t) => {
        const link = t.schools.find((s) => s.schoolId === school.id);
        const isAssignedHere = Boolean(link && link.status === "ACTIVE");
        return {
          id: t.id,
          publicId: t.publicId,
          firstName: t.user.firstName,
          lastName: t.user.lastName,
          name: `${t.user.firstName} ${t.user.lastName}`,
          phone: t.phone,
          email: t.user.email,
          qualification: t.qualification,
          photoUrl: t.user.photoUrl,
          globalStatus: "ACTIVE",
          isAlreadyAssigned: isAssignedHere,
          schoolStatus: link?.status ?? null,
        };
      }),
    );
  } catch (error) {
    next(error);
  }
});

const assignExistingTeacherSchema = z.object({
  teacherId: z.string().min(1),
  sectionId: z.string().optional(),
  subjectIds: z.array(z.string().min(1)).optional(),
});

teachersRouter.post("/teachers/assign-existing", async (req, res, next) => {
  try {
    const school = await schoolOfAdmin(req.authUser!.id);
    const body = assignExistingTeacherSchema.safeParse(req.body);
    if (!body.success) throw new HttpError(400, "Teacher ID is required.");

    const teacher = await prisma.teacher.findFirst({
      where: { id: body.data.teacherId, organizationId: school.organizationId },
      include: { user: true },
    });
    if (!teacher) throw new HttpError(404, "Teacher was not found in the Global Registry.");
    if (!teacher.isActive) {
      throw new HttpError(400, "Cannot assign a teacher whose Global Status is INACTIVE.");
    }

    let assignmentSection: Prisma.SectionGetPayload<{
      include: { classGroup: true; subjects: true };
    }> | null = null;

    if (body.data.sectionId && body.data.subjectIds?.length) {
      assignmentSection = await prisma.section.findFirst({
        where: { id: body.data.sectionId, classGroup: { schoolId: school.id } },
        include: { classGroup: true, subjects: true },
      });
      if (!assignmentSection) throw new HttpError(400, "Choose a section from this school.");
    }

    await prisma.$transaction(async (tx) => {
      await tx.teacherSchool.upsert({
        where: { teacherId_schoolId: { teacherId: teacher.id, schoolId: school.id } },
        update: {
          status: "ACTIVE",
          deactivatedAt: null,
          deactivatedByUserId: null,
          deactivationReason: null,
        },
        create: {
          teacherId: teacher.id,
          schoolId: school.id,
          status: "ACTIVE",
        },
      });

      if (assignmentSection && body.data.subjectIds?.length) {
        await tx.teacherAssignment.createMany({
          data: body.data.subjectIds.map((subjectId) => ({
            teacherId: teacher.id,
            schoolId: school.id,
            academicYearId: assignmentSection!.classGroup.academicYearId,
            sectionId: assignmentSection!.id,
            subjectId,
          })),
          skipDuplicates: true,
        });
      }
    });

    await writeAudit({
      schoolId: school.id,
      actorUserId: req.authUser!.id,
      action: "TEACHER_CROSS_SCHOOL_ASSIGN",
      entityType: "Teacher",
      entityId: teacher.id,
      summary: `Assigned existing teacher ${teacher.user.firstName} ${teacher.user.lastName} (${teacher.publicId}) to ${school.name}`,
    });

    res.status(200).json({
      ok: true,
      id: teacher.id,
      publicId: teacher.publicId,
      name: `${teacher.user.firstName} ${teacher.user.lastName}`,
    });
  } catch (error) {
    next(error);
  }
});

teachersRouter.post("/teachers/:id/school-deactivate", async (req, res, next) => {
  try {
    const isSuperAdmin = req.authUser?.role === "SUPER_ADMIN" || req.authUser?.actingFromSuperAdmin;
    const school = await schoolOfAdmin(req.authUser!.id);
    const reason = String(req.body?.reason ?? "").trim();
    const teacher = await prisma.teacher.findFirst({
      where: {
        id: String(req.params.id),
        ...(isSuperAdmin ? {} : { organizationId: school.organizationId, ...teacherAtSchool(school.id) }),
      },
      include: { user: true },
    });
    if (!teacher) throw new HttpError(404, "Teacher was not found.");

    await prisma.$transaction(async (tx) => {
      await tx.teacherSchool.upsert({
        where: { teacherId_schoolId: { teacherId: teacher.id, schoolId: school.id } },
        update: {
          status: "INACTIVE",
          deactivatedAt: new Date(),
          deactivatedByUserId: req.authUser!.id,
          deactivationReason: reason || "Deactivated by School Admin",
        },
        create: {
          teacherId: teacher.id,
          schoolId: school.id,
          status: "INACTIVE",
          deactivatedAt: new Date(),
          deactivatedByUserId: req.authUser!.id,
          deactivationReason: reason || "Deactivated by School Admin",
        },
      });

      await tx.teacherAssignment.deleteMany({
        where: { teacherId: teacher.id, schoolId: school.id },
      });
    });

    await writeAudit({
      schoolId: school.id,
      actorUserId: req.authUser!.id,
      action: "TEACHER_SCHOOL_DEACTIVATE",
      entityType: "Teacher",
      entityId: teacher.id,
      summary: `School Admin deactivated teacher ${teacher.user.firstName} ${teacher.user.lastName} at ${school.name}. Global status remained ACTIVE.`,
    });

    res.json({
      ok: true,
      message: `Teacher ${teacher.user.firstName} ${teacher.user.lastName} was deactivated for this school only.`,
    });
  } catch (error) {
    next(error);
  }
});

teachersRouter.get("/teachers", async (req, res, next) => {
  try {
    const school = await schoolOfAdmin(req.authUser!.id);
    const teachers = await prisma.teacher.findMany({
      where: {
        organizationId: school.organizationId,
        ...teacherAtSchool(school.id),
      },
      include: {
        user: { select: { firstName: true, lastName: true, email: true, status: true, schoolId: true, photoUrl: true } },
        assignments: { where: { schoolId: school.id } },
        schools: { include: { school: { select: { id: true, name: true } } } },
      },
      orderBy: { publicId: "asc" },
    });
    const sectionIds = teachers.flatMap((teacher) => teacher.assignments.map((item) => item.sectionId));
    const sections = await prisma.section.findMany({
      where: { id: { in: sectionIds } },
      include: { classGroup: { include: { academicYear: true } } },
    });
    const subjects = await prisma.subject.findMany({
      where: { id: { in: teachers.flatMap((teacher) => teacher.assignments.map((item) => item.subjectId)) } },
    });
    res.json(
      teachers.map((teacher) => ({
        id: teacher.id,
        publicId: teacher.publicId,
        phone: teacher.phone,
        qualification: teacher.qualification,
        photoUrl: teacher.user.photoUrl,
        name: `${teacher.user.firstName} ${teacher.user.lastName}`,
        firstName: teacher.user.firstName,
        lastName: teacher.user.lastName,
        email: teacher.user.email,
        status: teacher.user.status,
        isActive: teacher.isActive,
        schools: teacher.schools.map((link) => ({ id: link.school.id, name: link.school.name })),
        assignmentCount: teacher.assignments.length,
        assignments: teacher.assignments.map((item) => {
          const section = sections.find((row) => row.id === item.sectionId);
          const subject = subjects.find((row) => row.id === item.subjectId);
          return {
            id: item.id,
            academicYearId: item.academicYearId || section?.classGroup.academicYear.id || "",
            year: section?.classGroup.academicYear.name ?? "",
            level: section ? levelLabel(section.classGroup.level) : "",
            section: section?.name ?? "",
            subject: subject?.name ?? "",
          };
        }),
      })),
    );
  } catch (error) {
    next(error);
  }
});

teachersRouter.get("/teachers/:id", async (req, res, next) => {
  try {
    const isSuperAdmin = req.authUser?.role === "SUPER_ADMIN" || Boolean(req.authUser?.actingFromSuperAdmin);
    const school = await schoolOfAdmin(req.authUser!.id);
    const teacher = await prisma.teacher.findFirst({
      where: {
        id: String(req.params.id),
        organizationId: school.organizationId,
      },
      include: {
        user: { select: { firstName: true, lastName: true, email: true, status: true, passwordHash: true, photoUrl: true } },
        assignments: { orderBy: { createdAt: "desc" } },
        schools: { include: { school: { select: { id: true, name: true } } } },
      },
    });
    if (!teacher) throw new HttpError(404, "Teacher was not found.");

    const scopeAllBranches = isSuperAdmin && String(req.query.allBranches ?? "") === "true";
    const sectionIds = teacher.assignments.map((assignment) => assignment.sectionId);
    const subjectIds = teacher.assignments.map((assignment) => assignment.subjectId);
    const sections = await prisma.section.findMany({
      where: { id: { in: sectionIds }, ...(scopeAllBranches ? {} : { classGroup: { schoolId: school.id } }) },
      include: { classGroup: { include: { academicYear: true } } },
    });
    const subjects = await prisma.subject.findMany({
      where: { id: { in: subjectIds }, ...(scopeAllBranches ? {} : { schoolId: school.id }) },
    });
    const classGroupIds = sections.map((section) => section.classGroupId);
    const examSubjects = await prisma.examSubject.findMany({
      where: {
        classGroupId: { in: classGroupIds },
        subjectId: { in: subjectIds },
        ...(scopeAllBranches ? {} : { exam: { schoolId: school.id } }),
      },
      include: {
        exam: true,
        results: {
          where: { enrollment: { sectionId: { in: sectionIds } } },
          select: { state: true, enrollment: { select: { sectionId: true } } },
        },
      },
    });

    res.json({
      id: teacher.id,
      publicId: teacher.publicId,
      photoUrl: teacher.user.photoUrl,
      firstName: teacher.user.firstName,
      lastName: teacher.user.lastName,
      name: `${teacher.user.firstName} ${teacher.user.lastName}`,
      email: teacher.user.email,
      phone: teacher.phone,
      qualification: teacher.qualification,
      status: teacher.user.status,
      hasLogin: Boolean(teacher.user.passwordHash),
      isActive: teacher.isActive,
      schools: teacher.schools.map((link) => ({ id: link.school.id, name: link.school.name })),
      createdAt: teacher.createdAt,
      nationalId: teacher.nationalId,
      address: teacher.address,
      dateOfBirth: teacher.dateOfBirth,
      assignments: teacher.assignments.map((assignment) => {
        const section = sections.find((item) => item.id === assignment.sectionId);
        const subject = subjects.find((item) => item.id === assignment.subjectId);
        const termStatus = (term: "TERM_1" | "TERM_2") => {
          const examSubject = examSubjects.find(
            (item) =>
              item.classGroupId === section?.classGroupId &&
              item.subjectId === assignment.subjectId &&
              item.exam.term === term,
          );
          return examSubject?.results.some(
            (result) => result.enrollment.sectionId === assignment.sectionId && result.state === "PUBLISHED",
          )
            ? "PUBLISHED"
            : "NOT_PUBLISHED";
        };
        return {
          id: assignment.id,
          sectionId: assignment.sectionId,
          classGroupId: section?.classGroupId ?? "",
          academicYearId: assignment.academicYearId,
          year: section?.classGroup.academicYear.name ?? "",
          school: school.name,
          isCurrentYear: section?.classGroup.academicYear.isCurrent ?? false,
          level: section ? levelLabel(section.classGroup.level) : "",
          section: section?.name ?? "",
          subject: subject?.name ?? "",
          status: "ACTIVE",
          term1: termStatus("TERM_1"),
          term2: termStatus("TERM_2"),
        };
      }),
    });
  } catch (error) {
    next(error);
  }
});

teachersRouter.patch("/teachers/:id", async (req, res, next) => {
  try {
    const isSuperAdmin = req.authUser?.role === "SUPER_ADMIN" || req.authUser?.actingFromSuperAdmin;
    const school = await schoolOfAdmin(req.authUser!.id);
    const body = updateTeacherSchema.safeParse(req.body);
    if (!body.success) throw new HttpError(400, "Enter valid teacher details.");
    const teacher = await prisma.teacher.findFirst({
      where: {
        id: String(req.params.id),
        organizationId: school.organizationId,
      },
    });
    if (!teacher) throw new HttpError(404, "Teacher was not found.");
    const nationalId = body.data.nationalId?.trim() || null;
    if (nationalId) {
      const taken = await prisma.teacher.findFirst({ where: { nationalId, NOT: { id: teacher.id } }, select: { id: true } });
      if (taken) throw new HttpError(409, "This NIRA is already registered.");
    }
    const [, updated] = await prisma.$transaction([
      prisma.user.update({
        where: { id: teacher.userId },
        data: { firstName: body.data.firstName, lastName: body.data.lastName, email: await syncLoginEmail(teacher.userId, body.data.email) },
      }),
      prisma.teacher.update({
        where: { id: teacher.id },
        data: {
          phone: body.data.phone,
          qualification: body.data.qualification,
          dateOfBirth: body.data.dateOfBirth === undefined ? undefined : body.data.dateOfBirth ? new Date(body.data.dateOfBirth) : null,
          address: body.data.address === undefined ? undefined : body.data.address || null,
          nationalId: body.data.nationalId === undefined ? undefined : nationalId,
        },
      }),
    ]);
    res.json(updated);
  } catch (error) {
    next(error);
  }
});

teachersRouter.post("/teachers", async (req, res, next) => {
  try {
    const isSuperAdmin = req.authUser?.role === "SUPER_ADMIN" || Boolean((req.authUser as any)?.actingFromSuperAdmin);
    const body = teacherSchema.safeParse(req.body);
    if (!body.success) throw new HttpError(400, "Teacher name, email, and phone are required.");

    let school: Awaited<ReturnType<typeof schoolOfAdmin>> | null = null;
    let organizationId = "";
    if (isSuperAdmin) {
      if (body.data.schoolId) {
        const explicitSchool = await prisma.school.findUnique({ where: { id: body.data.schoolId } });
        if (!explicitSchool) throw new HttpError(404, "Selected branch was not found.");
        school = explicitSchool;
        organizationId = explicitSchool.organizationId;
      } else {
        const org = await prisma.organization.findFirst({ orderBy: { createdAt: "asc" } });
        if (!org) throw new HttpError(404, "Organization was not found.");
        organizationId = org.id;
      }
    } else {
      school = await schoolOfAdmin(req.authUser!.id);
      organizationId = school.organizationId;
    }

    const email = body.data.email.toLowerCase();
    const existing = await prisma.user.findUnique({ where: { email }, include: { teacher: true } });
    if (existing?.teacher) {
      if (existing.teacher.organizationId !== organizationId) {
        throw new HttpError(409, "This email already belongs to a teacher outside this organization.");
      }
      if (school) {
        await prisma.teacherSchool.upsert({
          where: { teacherId_schoolId: { teacherId: existing.teacher.id, schoolId: school.id } },
          update: {},
          create: { teacherId: existing.teacher.id, schoolId: school.id },
        });
      }
      res.status(200).json({ id: existing.teacher.id, publicId: existing.teacher.publicId, linked: true });
      return;
    }
    if (existing) throw new HttpError(409, "This email is already used by another account.");
    let assignmentSection: Prisma.SectionGetPayload<{
      include: { classGroup: true; subjects: true };
    }> | null = null;
    if (body.data.assignment) {
      if (!school) throw new HttpError(400, "Choose a branch before assigning a section.");
      assignmentSection = await prisma.section.findFirst({
        where: { id: body.data.assignment.sectionId, classGroup: { schoolId: school.id } },
        include: { classGroup: true, subjects: true },
      });
      if (!assignmentSection) throw new HttpError(400, "Choose a section from this school.");
      const allowedSubjectIds = new Set(assignmentSection.subjects.map((row) => row.subjectId));
      if (body.data.assignment.subjectIds.some((subjectId) => !allowedSubjectIds.has(subjectId))) {
        throw new HttpError(400, "Choose subjects assigned to the selected section.");
      }
      const alreadyAssigned = await prisma.teacherAssignment.findFirst({
        where: {
          sectionId: assignmentSection.id,
          subjectId: { in: body.data.assignment.subjectIds },
        },
      });
      if (alreadyAssigned) throw new HttpError(409, "One of these subjects already has a teacher in this section.");
    }
    const invite = newRefreshToken();
    const teacher = await prisma.$transaction(async (tx) => {
      let publicId = "";
      for (let attempt = 0; attempt < 25; attempt += 1) {
        const sequence = await nextValue(tx, `teacher:${organizationId}`);
        const candidate = `TCH-${String(sequence).padStart(5, "0")}`;
        const exists = await tx.teacher.findUnique({
          where: { publicId: candidate },
          select: { id: true },
        });
        if (!exists) {
          publicId = candidate;
          break;
        }
      }
      if (!publicId) {
        throw new HttpError(500, "Could not allocate a unique teacher ID.");
      }
      const user = await tx.user.create({
        data: {
          email,
          role: "TEACHER",
          status: "INVITED",
          firstName: body.data.firstName,
          lastName: body.data.lastName,
          schoolId: school ? school.id : null,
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
      const created = await tx.teacher.create({
        data: {
          organizationId,
          userId: user.id,
          publicId,
          phone: body.data.phone,
          qualification: body.data.qualification?.trim() || null,
          nationalId: body.data.nationalId?.trim() || null,
          address: body.data.address?.trim() || null,
          ...(school ? { schools: { create: { schoolId: school.id } } } : {}),
        },
      });
      if (body.data.assignment && assignmentSection && school) {
        await tx.teacherAssignment.createMany({
          data: body.data.assignment.subjectIds.map((subjectId) => ({
            teacherId: created.id,
            schoolId: school.id,
            academicYearId: assignmentSection!.classGroup.academicYearId,
            sectionId: assignmentSection!.id,
            subjectId,
          })),
        });
      }
      return created;
    });
    res.status(201).json({
      id: teacher.id,
      publicId: teacher.publicId,
      setPasswordPath: `/set-password/${invite.token}`,
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      const target = error.meta?.target;
      const targetList = Array.isArray(target) ? target.map(String) : target ? [String(target)] : [];
      if (targetList.some((field) => field.includes("email"))) {
        next(new HttpError(409, "This email is already used by another account."));
        return;
      }
      if (targetList.some((field) => field.includes("sectionId") || field.includes("subjectId"))) {
        next(new HttpError(409, "One of these subjects already has a teacher in this section."));
        return;
      }
      next(
        new HttpError(
          409,
          `Duplicate teacher record (${targetList.length ? targetList.join(", ") : "unique constraint"}).`,
        ),
      );
      return;
    }
    next(error);
  }
});

teachersRouter.post("/teacher-assignments", async (req, res, next) => {
  try {
    const isSuperAdmin = req.authUser?.role === "SUPER_ADMIN" || req.authUser?.actingFromSuperAdmin;
    const school = await schoolOfAdmin(req.authUser!.id);
    const body = assignmentSchema.safeParse(req.body);
    if (!body.success) throw new HttpError(400, "Choose a teacher, section, and subject.");
    const teacher = await prisma.teacher.findFirst({
      where: {
        id: body.data.teacherId,
        isActive: true,
        ...(isSuperAdmin ? {} : { organizationId: school.organizationId }),
      },
    });
    if (!teacher) throw new HttpError(404, "Teacher was not found.");
    const section = await prisma.section.findFirst({
      where: { id: body.data.sectionId },
      include: { classGroup: true, subjects: true },
    });
    if (!section) throw new HttpError(400, "Choose a section from this school.");
    const targetSchoolId = section.classGroup.schoolId;
    const subjectIds = [...new Set(body.data.subjectIds ?? (body.data.subjectId ? [body.data.subjectId] : []))];
    const allowed = new Set(section.subjects.map((row) => row.subjectId));
    if (subjectIds.some((subjectId) => !allowed.has(subjectId))) {
      throw new HttpError(400, "Choose subjects assigned to this section.");
    }
    const assignment = await prisma.$transaction(async (tx) => {
      await tx.teacherSchool.upsert({
        where: { teacherId_schoolId: { teacherId: teacher.id, schoolId: targetSchoolId } },
        update: {},
        create: { teacherId: teacher.id, schoolId: targetSchoolId },
      });
      return tx.teacherAssignment.createMany({
        data: subjectIds.map((subjectId) => ({
          teacherId: teacher.id,
          schoolId: targetSchoolId,
          academicYearId: section.classGroup.academicYearId,
          sectionId: section.id,
          subjectId,
        })),
      });
    });
    res.status(201).json(assignment);
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      next(new HttpError(409, "This section already has a teacher for that subject."));
      return;
    }
    next(error);
  }
});

teachersRouter.delete("/teacher-assignments/:id", async (req, res, next) => {
  try {
    const isSuperAdmin = req.authUser?.role === "SUPER_ADMIN" || req.authUser?.actingFromSuperAdmin;
    const school = await schoolOfAdmin(req.authUser!.id);
    const assignment = await prisma.teacherAssignment.findFirst({
      where: {
        id: String(req.params.id),
        ...(isSuperAdmin ? { school: { organizationId: school.organizationId } } : { schoolId: school.id }),
      },
    });
    if (!assignment) throw new HttpError(404, "Assignment was not found.");
    await prisma.teacherAssignment.delete({ where: { id: assignment.id } });
    res.json({ ok: true });
  } catch (error) {
    next(error);
  }
});

teachersRouter.post("/teachers/:id/access", async (req, res, next) => {
  try {
    const school = await schoolOfAdmin(req.authUser!.id);
    const teacher = await prisma.teacher.findFirst({
      where: {
        id: String(req.params.id),
        organizationId: school.organizationId,
      },
      include: { user: { select: { id: true, passwordHash: true } } },
    });
    if (!teacher) throw new HttpError(404, "Teacher was not found.");
    const setPasswordPath = await issueSetPasswordLink(teacher.user.id);
    res.json({ kind: teacher.user.passwordHash ? "reset" : "invite", setPasswordPath });
  } catch (error) {
    next(error);
  }
});

teachersRouter.post("/teachers/:id/toggle-status", async (req, res, next) => {
  try {
    const isSuperAdmin = req.authUser?.role === "SUPER_ADMIN" || req.authUser?.actingFromSuperAdmin;
    const isActingInSchool = Boolean((req.authUser as any)?.actingFromSuperAdmin) || Boolean(req.authUser?.schoolId);
    const school = await schoolOfAdmin(req.authUser!.id);
    const teacher = await prisma.teacher.findFirst({
      where: {
        id: String(req.params.id),
        organizationId: school.organizationId,
      },
      include: { user: true, schools: { where: { schoolId: school.id } } },
    });
    if (!teacher) throw new HttpError(404, "Teacher was not found.");

    const requestedScope = String(req.body?.scope ?? "SCHOOL_ONLY");

    // Strictly protect multi-branch teachers: when acting inside a specific school, never affect other schools
    if (isSuperAdmin && !isActingInSchool && requestedScope === "ALL_ORGANIZATION") {
      // Global deactivation
      const nextActive = !teacher.isActive;
      await prisma.$transaction([
        prisma.teacher.update({ where: { id: teacher.id }, data: { isActive: nextActive } }),
        prisma.user.update({ where: { id: teacher.userId }, data: { status: nextActive ? "ACTIVE" : "DISABLED" } }),
        prisma.teacherSchool.updateMany({
          where: { teacherId: teacher.id },
          data: { status: nextActive ? "ACTIVE" : "INACTIVE" },
        }),
      ]);
      await writeAudit({
        actorUserId: req.authUser!.id,
        action: nextActive ? "TEACHER_GLOBAL_ACTIVATE" : "TEACHER_GLOBAL_DEACTIVATE",
        entityType: "Teacher",
        entityId: teacher.id,
        summary: `Super Admin ${nextActive ? "globally activated" : "globally deactivated"} teacher ${teacher.user.firstName} ${teacher.user.lastName}`,
      });
      res.json({ ok: true, isActive: nextActive, isGlobal: true });
      return;
    }

    // School-level deactivation / reactivation
    if (!teacher.isActive) {
      throw new HttpError(400, "Cannot activate a teacher who is globally deactivated by Super Admin.");
    }

    const currentLink = teacher.schools[0];
    const isCurrentlyActive = currentLink ? currentLink.status === "ACTIVE" : true;
    const nextStatus = isCurrentlyActive ? "INACTIVE" : "ACTIVE";

    await prisma.$transaction(async (tx) => {
      await tx.teacherSchool.upsert({
        where: { teacherId_schoolId: { teacherId: teacher.id, schoolId: school.id } },
        update: {
          status: nextStatus,
          deactivatedAt: nextStatus === "INACTIVE" ? new Date() : null,
          deactivatedByUserId: nextStatus === "INACTIVE" ? req.authUser!.id : null,
        },
        create: {
          teacherId: teacher.id,
          schoolId: school.id,
          status: nextStatus,
          deactivatedAt: nextStatus === "INACTIVE" ? new Date() : null,
          deactivatedByUserId: nextStatus === "INACTIVE" ? req.authUser!.id : null,
        },
      });

      if (nextStatus === "INACTIVE") {
        await tx.teacherAssignment.deleteMany({
          where: { teacherId: teacher.id, schoolId: school.id },
        });
      }
    });

    await writeAudit({
      schoolId: school.id,
      actorUserId: req.authUser!.id,
      action: nextStatus === "ACTIVE" ? "TEACHER_SCHOOL_ACTIVATE" : "TEACHER_SCHOOL_DEACTIVATE",
      entityType: "Teacher",
      entityId: teacher.id,
      summary: `School Admin set status to ${nextStatus} for teacher ${teacher.user.firstName} ${teacher.user.lastName} at ${school.name}`,
    });

    res.json({ ok: true, isActive: nextStatus === "ACTIVE", isGlobal: false, status: nextStatus });
  } catch (error) {
    next(error);
  }
});

teachersRouter.post("/teachers/:id/photo", teacherPhotoUpload.single("file"), async (req, res, next) => {
  try {
    const school = await schoolOfAdmin(req.authUser!.id);
    const teacher = await prisma.teacher.findFirst({
      where: {
        id: String(req.params.id),
        organizationId: school.organizationId,
      },
      include: { user: true },
    });
    if (!teacher) throw new HttpError(404, "Teacher was not found.");
    if (!req.file?.buffer) throw new HttpError(400, "Choose a JPEG, PNG, or WEBP photo.");
    assertPhotoSize(req.file.size);
    const detected = detectImage(req.file.buffer);
    if (!detected) throw new HttpError(400, "Only JPEG, PNG, and WEBP photos are allowed.");

    const stored = await storeUserPhoto(teacher.userId, req.file.buffer, detected.extension);
    const updated = await prisma.user.update({
      where: { id: teacher.userId },
      data: {
        photoUrl: stored.photoUrl,
        photoStorageKey: stored.photoStorageKey,
      },
      select: { id: true, photoUrl: true },
    });
    res.json({ ok: true, photoUrl: updated.photoUrl });
  } catch (error) {
    next(error);
  }
});

teachersRouter.delete("/teachers/:id/photo", async (req, res, next) => {
  try {
    const school = await schoolOfAdmin(req.authUser!.id);
    const teacher = await prisma.teacher.findFirst({
      where: {
        id: String(req.params.id),
        organizationId: school.organizationId,
      },
    });
    if (!teacher) throw new HttpError(404, "Teacher was not found.");
    await prisma.user.update({
      where: { id: teacher.userId },
      data: { photoUrl: null, photoStorageKey: null },
    });
    res.json({ ok: true });
  } catch (error) {
    next(error);
  }
});

teachersRouter.delete("/teachers/:id", async (req, res, next) => {
  try {
    const isSuperAdmin = req.authUser?.role === "SUPER_ADMIN" || req.authUser?.actingFromSuperAdmin;
    const isActingInSchool = Boolean((req.authUser as any)?.actingFromSuperAdmin) || Boolean(req.authUser?.schoolId);
    const school = await schoolOfAdmin(req.authUser!.id);
    const teacher = await prisma.teacher.findFirst({
      where: {
        id: String(req.params.id),
        organizationId: school.organizationId,
      },
      include: {
        schools: true,
        assignments: true,
        user: true,
      },
    });
    if (!teacher) throw new HttpError(404, "Teacher was not found.");

    const requestedScope = (req.body?.scope || req.query?.scope || "SCHOOL_ONLY") as string;
    const isOrgWide = isSuperAdmin && !isActingInSchool && requestedScope === "ALL_ORGANIZATION";

    const otherSchools = teacher.schools.filter((ts) => ts.schoolId !== school.id);
    const hasOtherSchools = otherSchools.length > 0;

    if (!isOrgWide && hasOtherSchools) {
      await prisma.$transaction(async (tx) => {
        await tx.teacherAssignment.deleteMany({
          where: { teacherId: teacher.id, schoolId: school.id },
        });
        await tx.teacherSchool.deleteMany({
          where: { teacherId: teacher.id, schoolId: school.id },
        });
      });
      res.json({
        ok: true,
        removedFromSchool: true,
        message: `Teacher ${teacher.user.firstName} ${teacher.user.lastName} was removed from this school. Other school memberships were preserved.`,
      });
      return;
    }

    await prisma.$transaction(async (tx) => {
      await tx.teacherAssignment.deleteMany({ where: { teacherId: teacher.id } });
      await tx.teacherSchool.deleteMany({ where: { teacherId: teacher.id } });
      await tx.inviteToken.deleteMany({ where: { userId: teacher.userId } });
      await tx.teacher.delete({ where: { id: teacher.id } });
      await tx.user.delete({ where: { id: teacher.userId } });
    });

    res.json({
      ok: true,
      deletedCompletely: true,
      message: `Teacher ${teacher.user.firstName} ${teacher.user.lastName} was deleted.`,
    });
  } catch (error) {
    next(error);
  }
});

