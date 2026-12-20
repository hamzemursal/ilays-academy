import { Prisma } from "@prisma/client";
import { Router } from "express";
import multer from "multer";
import { z } from "zod";
import { createReadStream } from "node:fs";
import path from "node:path";
import { prisma } from "../lib/prisma.js";
import { issueSetPasswordLink, syncLoginEmail } from "../lib/accountLink.js";
import { newRefreshToken } from "../lib/tokens.js";
import { assertPhotoSize, detectImage, storeStaffPhoto, storeUserPhoto, staffPhotoPath } from "../lib/photos.js";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { HttpError } from "../middleware/error.js";
import { writeAudit } from "../lib/audit.js";

const staffPhotoUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
});

const staffSchema = z.object({
  firstName: z.string().trim().min(2),
  lastName: z.string().trim().min(2),
  phone: z.string().trim().min(5),
  positionId: z.string().optional().nullable(),
  designation: z.string().trim().max(120).optional().nullable().or(z.literal("")),
  description: z.string().trim().max(1000).optional().nullable(),
  role: z.literal("STAFF").optional().default("STAFF"),
  createLogin: z.boolean().optional().default(false),
  email: z.string().email().optional().or(z.literal("")),
  joinedAt: z.string().optional(),
  dateOfBirth: z.string().optional().nullable(),
  gender: z.string().optional().nullable(),
  address: z.string().optional().nullable(),
  schoolId: z.string().optional().nullable(),
});

const staffUpdateSchema = z.object({
  firstName: z.string().trim().min(2).max(80),
  lastName: z.string().trim().min(2).max(80),
  phone: z.string().trim().min(5).max(30),
  positionId: z.string().optional().nullable(),
  designation: z.string().trim().max(120).optional().nullable().or(z.literal("")),
  description: z.string().trim().max(1000).optional().nullable(),
  joinedAt: z.string().optional().nullable(),
  email: z.string().email().optional().or(z.literal("")),
  dateOfBirth: z.string().optional().nullable(),
  gender: z.string().optional().nullable(),
  address: z.string().optional().nullable(),
  schoolId: z.string().optional().nullable(),
});

const staffSalarySchema = z.object({
  baseSalary: z.number().positive("Base salary must be positive"),
  currency: z.string().default("USD"),
  payFrequency: z.string().default("MONTHLY"),
  startDate: z.string().min(1, "Start date is required"),
  endDate: z.string().optional().nullable(),
  notes: z.string().max(500).optional().nullable(),
  schoolId: z.string().optional().nullable(),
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

async function nextValue(tx: Prisma.TransactionClient, key: string) {
  const rows = await tx.$queryRaw<Array<{ value: number }>>`
    INSERT INTO "IdSequence" ("id", "value") VALUES (${key}, 1)
    ON CONFLICT ("id") DO UPDATE SET "value" = "IdSequence"."value" + 1
    RETURNING "value"
  `;
  return rows[0].value;
}

export const staffRouter = Router();
staffRouter.use("/staff", requireAuth, requireRole("SCHOOL_ADMIN", "SUPER_ADMIN"));

// ==========================================
// 1. GLOBAL STAFF REGISTRY SEARCH
// ==========================================
staffRouter.get("/staff/registry-search", async (req, res, next) => {
  try {
    const school = await schoolOfAdmin(req.authUser!.id);
    const q = String(req.query.q ?? "").trim();
    if (q.length < 2) {
      res.json([]);
      return;
    }

    const staffList = await prisma.staffMember.findMany({
      where: {
        organizationId: school.organizationId,
        isActive: true,
        OR: [
          { publicId: { contains: q, mode: "insensitive" } },
          { phone: { contains: q, mode: "insensitive" } },
          { firstName: { contains: q, mode: "insensitive" } },
          { lastName: { contains: q, mode: "insensitive" } },
          { email: { contains: q, mode: "insensitive" } },
          { designation: { contains: q, mode: "insensitive" } },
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
        user: { select: { firstName: true, lastName: true, email: true, photoUrl: true, role: true } },
        employments: {
          select: { schoolId: true, status: true, designation: true },
        },
      },
    });

    res.json(
      staffList.map((s) => {
        const link = s.employments.find((e) => e.schoolId === school.id);
        const isEmployedHere = Boolean(link && link.status === "ACTIVE");
        const name = s.user ? `${s.user.firstName} ${s.user.lastName}` : `${s.firstName ?? ""} ${s.lastName ?? ""}`.trim() || s.publicId;

        return {
          id: s.id,
          publicId: s.publicId,
          name,
          firstName: s.user?.firstName ?? s.firstName ?? "",
          lastName: s.user?.lastName ?? s.lastName ?? "",
          phone: s.phone,
          email: s.user?.email ?? s.email ?? null,
          designation: s.designation,
          photoUrl: staffPhotoPath(s.id, s.photoUrl, s.photoStorageKey) || (s.user?.photoUrl ?? null),
          hasLogin: Boolean(s.userId),
          globalStatus: "ACTIVE",
          isAlreadyAssigned: isEmployedHere,
          schoolStatus: link?.status ?? null,
        };
      }),
    );
  } catch (error) {
    next(error);
  }
});

// ==========================================
// 2. CROSS-SCHOOL STAFF ASSIGNMENT
// ==========================================
const assignExistingStaffSchema = z.object({
  staffMemberId: z.string().min(1),
  positionId: z.string().optional().nullable(),
  designation: z.string().optional().nullable(),
  joinedAt: z.string().optional(),
  schoolId: z.string().optional().nullable(),
});

staffRouter.post("/staff/assign-existing", async (req, res, next) => {
  try {
    const isSuperAdmin = req.authUser?.role === "SUPER_ADMIN" || Boolean((req.authUser as any)?.actingFromSuperAdmin);
    const adminSchool = await schoolOfAdmin(req.authUser!.id);
    const body = assignExistingStaffSchema.safeParse(req.body);
    if (!body.success) throw new HttpError(400, "Staff Member ID is required.");

    let targetSchool = adminSchool;
    if (isSuperAdmin && body.data.schoolId) {
      const specifiedSchool = await prisma.school.findUnique({ where: { id: body.data.schoolId } });
      if (specifiedSchool) targetSchool = specifiedSchool;
    } else if (!isSuperAdmin && body.data.schoolId && body.data.schoolId !== adminSchool.id) {
      throw new HttpError(403, "School Admins can only assign staff within their authorized branch.");
    }

    const targetOrgId = targetSchool?.organizationId || adminSchool.organizationId;
    const staff = await prisma.staffMember.findFirst({
      where: { id: body.data.staffMemberId, organizationId: targetOrgId },
      include: { user: true },
    });
    if (!staff) throw new HttpError(404, "Staff member was not found in the Global Registry.");
    if (!staff.isActive) {
      throw new HttpError(400, "Cannot assign a staff member whose Global Status is INACTIVE.");
    }

    let positionTitle = body.data.designation?.trim() || null;
    if (!positionTitle && body.data.positionId) {
      const pos = await prisma.jobPosition.findUnique({ where: { id: body.data.positionId } });
      if (pos) positionTitle = pos.name;
    }
    if (!positionTitle) positionTitle = staff.designation || null;

    const employment = await prisma.staffEmployment.upsert({
      where: {
        staffMemberId_schoolId: {
          staffMemberId: staff.id,
          schoolId: targetSchool.id,
        },
      },
      update: {
        positionId: body.data.positionId || undefined,
        designation: positionTitle,
        status: "ACTIVE",
        joinedAt: body.data.joinedAt ? new Date(body.data.joinedAt) : undefined,
        deactivatedAt: null,
        deactivatedByUserId: null,
        deactivationReason: null,
      },
      create: {
        staffMemberId: staff.id,
        schoolId: targetSchool.id,
        positionId: body.data.positionId || undefined,
        designation: positionTitle,
        status: "ACTIVE",
        joinedAt: body.data.joinedAt ? new Date(body.data.joinedAt) : new Date(),
      },
    });

    await writeAudit({
      schoolId: targetSchool.id,
      actorUserId: req.authUser!.id,
      action: "STAFF_CROSS_SCHOOL_ASSIGN",
      entityType: "StaffMember",
      entityId: staff.id,
      summary: `Assigned existing staff member ${staff.publicId} (${positionTitle}) to ${targetSchool.name}`,
    });

    res.status(200).json({
      ok: true,
      id: staff.id,
      publicId: staff.publicId,
      employmentId: employment.id,
    });
  } catch (error) {
    next(error);
  }
});

// ==========================================
// 3. LIST STAFF MEMBERS AT CURRENT SCHOOL
// ==========================================
staffRouter.get("/staff", async (req, res, next) => {
  try {
    const school = await schoolOfAdmin(req.authUser!.id);
    const [rows, admins, accountants] = await Promise.all([
      prisma.staffMember.findMany({
        where: {
          organizationId: school.organizationId,
          OR: [
            { schoolId: school.id },
            { employments: { some: { schoolId: school.id } } },
          ],
        },
        include: {
          employee: { select: { employeeCode: true } },
          user: { select: { firstName: true, lastName: true, email: true, status: true, role: true, photoUrl: true } },
          employments: {
            where: { schoolId: school.id },
            include: {
              position: {
                include: { category: true },
              },
            },
          },
        },
        orderBy: { publicId: "asc" },
      }),
      prisma.schoolAdmin.findMany({
        where: {
          organizationId: school.organizationId,
          status: "ACTIVE",
          branches: { some: { schoolId: school.id, status: "ACTIVE" } },
        },
        include: {
          user: { select: { id: true, firstName: true, lastName: true, email: true, status: true, role: true, photoUrl: true, phone: true } },
          employee: { select: { employeeCode: true, phone: true } },
        },
      }),
      prisma.accountant.findMany({
        where: {
          organizationId: school.organizationId,
          status: "ACTIVE",
          branches: { some: { schoolId: school.id, status: "ACTIVE" } },
        },
        include: {
          user: { select: { id: true, firstName: true, lastName: true, email: true, status: true, role: true, photoUrl: true, phone: true } },
          employee: { select: { employeeCode: true, phone: true } },
        },
      }),
    ]);

    const staffMapped = rows.map((row) => {
      const emp = row.employments[0];
      const isEmployed = emp ? emp.status === "ACTIVE" : row.isActive;
      const name = row.user ? `${row.user.firstName} ${row.user.lastName}` : `${row.firstName ?? ""} ${row.lastName ?? ""}`.trim() || row.publicId;
      const designation = emp?.designation ?? emp?.position?.name ?? row.designation ?? "Not Assigned";

      return {
        id: row.id,
        publicId: row.employee?.employeeCode || row.publicId,
        legacyPublicId: row.publicId,
        name,
        firstName: row.user?.firstName ?? row.firstName ?? "",
        lastName: row.user?.lastName ?? row.lastName ?? "",
        email: row.user?.email ?? row.email ?? null,
        phone: row.phone,
        designation,
        categoryName: emp?.position?.category?.name ?? "General Support",
        positionId: emp?.positionId ?? null,
        role: row.user?.role ?? "STAFF",
        hasLogin: Boolean(row.userId),
        photoUrl: staffPhotoPath(row.id, row.photoUrl, row.photoStorageKey) || (row.user?.photoUrl ?? null),
        status: row.user?.status ?? (row.isActive ? "ACTIVE" : "DISABLED"),
        joinedAt: emp?.joinedAt ?? row.joinedAt,
        isActive: isEmployed,
        schoolStatus: emp?.status ?? (row.isActive ? "ACTIVE" : "INACTIVE"),
        globalActive: row.isActive,
        employeeId: row.employeeId,
        isExecutive: false,
      };
    });

    const adminMapped = admins.map((admin) => ({
      id: admin.id,
      publicId: admin.employee?.employeeCode || admin.publicId,
      legacyPublicId: admin.publicId,
      name: `${admin.user.firstName} ${admin.user.lastName}`.trim(),
      firstName: admin.user.firstName,
      lastName: admin.user.lastName,
      email: admin.user.email,
      phone: admin.user.phone || admin.employee?.phone || "",
      designation: "School Administrator",
      categoryName: "Administration & Leadership",
      positionId: null,
      role: "SCHOOL_ADMIN",
      hasLogin: true,
      photoUrl: admin.user.photoUrl ?? null,
      status: admin.user.status,
      joinedAt: admin.joinedAt,
      isActive: admin.status === "ACTIVE",
      schoolStatus: "ACTIVE",
      globalActive: admin.status === "ACTIVE",
      employeeId: admin.employeeId,
      isExecutive: true,
    }));

    const accountantMapped = accountants.map((acc) => ({
      id: acc.id,
      publicId: acc.employee?.employeeCode || acc.publicId,
      legacyPublicId: acc.publicId,
      name: `${acc.user.firstName} ${acc.user.lastName}`.trim(),
      firstName: acc.user.firstName,
      lastName: acc.user.lastName,
      email: acc.user.email,
      phone: acc.user.phone || acc.employee?.phone || "",
      designation: "Accountant / Finance Officer",
      categoryName: "Finance & Accounts",
      positionId: null,
      role: "ACCOUNTANT",
      hasLogin: true,
      photoUrl: acc.user.photoUrl ?? null,
      status: acc.user.status,
      joinedAt: acc.createdAt,
      isActive: acc.status === "ACTIVE",
      schoolStatus: "ACTIVE",
      globalActive: acc.status === "ACTIVE",
      employeeId: acc.employeeId,
      isExecutive: true,
    }));

    res.json([...adminMapped, ...accountantMapped, ...staffMapped]);
  } catch (error) {
    next(error);
  }
});

// ==========================================
// 4. CREATE NEW STAFF MEMBER (With or without login)
// ==========================================
staffRouter.post("/staff", async (req, res, next) => {
  try {
    const isSuperAdmin = req.authUser?.role === "SUPER_ADMIN" || Boolean((req.authUser as any)?.actingFromSuperAdmin);
    let targetSchool: any = null;
    let assignToBranch = true;

    const body = staffSchema.safeParse(req.body);
    if (!body.success) {
      throw new HttpError(400, "First name, last name, and phone are required.");
    }

    if (isSuperAdmin) {
      if (body.data.schoolId && body.data.schoolId !== "NONE") {
        targetSchool = await prisma.school.findUnique({ where: { id: body.data.schoolId } });
        if (!targetSchool) throw new HttpError(404, "Specified branch was not found.");
      } else if (body.data.schoolId === "NONE" || body.data.schoolId === null) {
        assignToBranch = false;
        targetSchool = await prisma.school.findFirst({ where: { isActive: true }, orderBy: { createdAt: "asc" } });
        if (!targetSchool) throw new HttpError(404, "No active organization school found.");
      } else {
        targetSchool = await schoolOfAdmin(req.authUser!.id);
      }
    } else {
      const adminSchool = await schoolOfAdmin(req.authUser!.id);
      if (body.data.schoolId && body.data.schoolId !== adminSchool.id) {
        throw new HttpError(403, "School Admins can only register employees in their authorized branch.");
      }
      targetSchool = adminSchool;
    }

    let positionTitle = body.data.designation?.trim() || null;
    if (!positionTitle && body.data.positionId) {
      const pos = await prisma.jobPosition.findUnique({ where: { id: body.data.positionId } });
      if (pos) positionTitle = pos.name;
    }

    const requiresLogin = body.data.createLogin;
    const email = body.data.email?.toLowerCase().trim();

    if (requiresLogin) {
      if (!email) throw new HttpError(400, "Email is required to create a staff login account.");
      const existing = await prisma.user.findUnique({ where: { email }, include: { staffMember: true, teacher: true } });
      if (existing?.staffMember) throw new HttpError(409, "This email already belongs to a staff member.");
      if (existing?.teacher) throw new HttpError(409, "This email already belongs to a teacher.");
      if (existing) throw new HttpError(409, "This email is already used by another account.");
    }

    const invite = newRefreshToken();

    const staff = await prisma.$transaction(async (tx) => {
      const sequence = await nextValue(tx, `staff:${targetSchool.organizationId}`);
      let userId: string | null = null;

      if (requiresLogin && email) {
        const user = await tx.user.create({
          data: {
            email,
            role: "STAFF",
            status: "INVITED",
            firstName: body.data.firstName,
            lastName: body.data.lastName,
            schoolId: targetSchool.id,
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
        userId = user.id;
      }

      // Unified Employee identity generation (EMP-XXXXX)
      const empSeq = await nextValue(tx, `employee:${targetSchool.organizationId}`);
      const employeeCode = `EMP-${String(empSeq).padStart(5, "0")}`;
      const globalEmployee = await tx.employee.create({
        data: {
          employeeCode,
          organizationId: targetSchool.organizationId,
          firstName: body.data.firstName,
          lastName: body.data.lastName,
          phone: body.data.phone,
          email: email || null,
          status: "ACTIVE",
        },
      });

      const created = await tx.staffMember.create({
        data: {
          organizationId: targetSchool.organizationId,
          schoolId: targetSchool.id,
          employeeId: globalEmployee.id,
          userId,
          publicId: `STF-${String(sequence).padStart(5, "0")}`,
          firstName: body.data.firstName,
          lastName: body.data.lastName,
          email: email || null,
          phone: body.data.phone,
          designation: positionTitle,
          joinedAt: body.data.joinedAt ? new Date(body.data.joinedAt) : new Date(),
          isActive: true,
        },
      });

      if (assignToBranch) {
        await tx.staffEmployment.create({
          data: {
            staffMemberId: created.id,
            schoolId: targetSchool.id,
            positionId: body.data.positionId || null,
            designation: positionTitle,
            status: "ACTIVE",
            joinedAt: body.data.joinedAt ? new Date(body.data.joinedAt) : new Date(),
          },
        });
      }

      return { ...created, employeeCode: globalEmployee.employeeCode };
    });

    const posSummary = positionTitle ? `as ${positionTitle}` : "(Unassigned Position)";
    const branchSummary = assignToBranch ? `at branch ${targetSchool.name}` : "in central registry only";

    await writeAudit({
      schoolId: targetSchool.id,
      actorUserId: req.authUser!.id,
      action: "STAFF_CREATE",
      entityType: "StaffMember",
      entityId: staff.id,
      summary: `Created staff member ${staff.firstName} ${staff.lastName} (${staff.publicId} / ${staff.employeeCode}) ${posSummary} ${branchSummary}${requiresLogin ? " with login" : " without login"}`,
    });

    res.status(201).json({
      id: staff.id,
      publicId: staff.publicId,
      employeeCode: staff.employeeCode,
      hasLogin: requiresLogin,
      setPasswordPath: requiresLogin ? `/set-password/${invite.token}` : null,
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      next(new HttpError(409, "This staff email or ID is already in use."));
      return;
    }
    next(error);
  }
});

// ==========================================
// 5. GET STAFF MEMBER DETAILS
// ==========================================
staffRouter.get("/staff/:id", async (req, res, next) => {
  try {
    const isSuperAdmin = req.authUser?.role === "SUPER_ADMIN" || Boolean((req.authUser as any)?.actingFromSuperAdmin);
    const school = await schoolOfAdmin(req.authUser!.id);
    const targetId = String(req.params.id);

    // 1. Try finding StaffMember directly by id, publicId, employeeId, or userId
    let row = await prisma.staffMember.findFirst({
      where: isSuperAdmin
        ? {
          OR: [
            { id: targetId },
            { publicId: targetId },
            { employeeId: targetId },
            { userId: targetId },
          ],
        }
        : {
          organizationId: school.organizationId,
          AND: [
            {
              OR: [
                { id: targetId },
                { publicId: targetId },
                { employeeId: targetId },
                { userId: targetId },
              ],
            },
            {
              OR: [
                { schoolId: school.id },
                { employments: { some: { schoolId: school.id } } },
              ],
            },
          ],
        },
      include: {
        employee: { select: { employeeCode: true } },
        user: { select: { firstName: true, lastName: true, email: true, status: true, role: true, passwordHash: true, photoUrl: true } },
        school: { select: { id: true, name: true, code: true } },
        employments: {
          include: {
            school: { select: { id: true, name: true, code: true } },
            position: { include: { category: true } },
          },
          orderBy: { createdAt: "asc" },
        },
      },
    });

    // 2. If not found, check if targetId belongs to an Employee, Teacher, or SchoolAdmin and provide intelligent redirect
    if (!row) {
      // Check if targetId is an Employee
      const emp = await prisma.employee.findFirst({
        where: {
          OR: [{ id: targetId }, { employeeCode: targetId }],
        },
        include: {
          staffMembers: {
            include: {
              employee: { select: { employeeCode: true } },
              user: { select: { firstName: true, lastName: true, email: true, status: true, role: true, passwordHash: true, photoUrl: true } },
              school: { select: { id: true, name: true, code: true } },
              employments: {
                include: {
                  school: { select: { id: true, name: true, code: true } },
                  position: { include: { category: true } },
                },
                orderBy: { createdAt: "asc" },
              },
            },
          },
          teachers: { select: { id: true } },
          schoolAdmins: { select: { id: true } },
        },
      });

      if (emp?.staffMembers?.[0]) {
        row = emp.staffMembers[0];
      } else if (emp?.teachers?.[0]) {
        res.json({ redirectUrl: `/school/teachers/${emp.teachers[0].id}`, isTeacher: true });
        return;
      } else if (emp?.schoolAdmins?.[0]) {
        res.json({ redirectUrl: `/superadmin/admins/${emp.schoolAdmins[0].id}`, isAdmin: true });
        return;
      } else {
        // Check if targetId belongs directly to a Teacher
        const teacher = await prisma.teacher.findFirst({
          where: { OR: [{ id: targetId }, { publicId: targetId }, { userId: targetId }] },
          select: { id: true },
        });
        if (teacher) {
          res.json({ redirectUrl: `/school/teachers/${teacher.id}`, isTeacher: true });
          return;
        }

        // Check if targetId belongs directly to a School Admin
        const admin = await prisma.schoolAdmin.findFirst({
          where: { OR: [{ id: targetId }, { publicId: targetId }, { userId: targetId }] },
          select: { id: true },
        });
        if (admin) {
          res.json({ redirectUrl: `/superadmin/admins/${admin.id}`, isAdmin: true });
          return;
        }
      }
    }

    if (!row) throw new HttpError(404, "Staff member was not found.");

    // Determine primary/relevant employment
    const primaryEmp = isSuperAdmin
      ? row.employments[0]
      : row.employments.find((e) => e.schoolId === school.id) || row.employments[0];
    const designation = primaryEmp?.designation ?? primaryEmp?.position?.name ?? row.designation ?? "Not Assigned";
    const name = row.user ? `${row.user.firstName} ${row.user.lastName}` : `${row.firstName ?? ""} ${row.lastName ?? ""}`.trim() || row.publicId;

    // Fetch salary contracts
    // Super Admin: sees all contracts across all branches
    // School Admin: sees ONLY contracts allocated for their school
    const salaryContracts = await prisma.salaryContract.findMany({
      where: {
        organizationId: school.organizationId,
        ...(isSuperAdmin ? {} : { schoolId: school.id }),
        OR: [
          { staffMemberId: row.id },
          { jobIdentityId: row.publicId },
          ...(row.employeeId ? [{ employeeId: row.employeeId }] : []),
        ],
      },
      include: {
        school: { select: { id: true, name: true, code: true } },
      },
      orderBy: { createdAt: "desc" },
    });

    const activeSalaryContract = salaryContracts.find((c) => c.status === "ACTIVE") || salaryContracts[0] || null;
    const totalMonthlySalary = isSuperAdmin
      ? salaryContracts.filter((c) => c.status === "ACTIVE").reduce((sum, c) => sum + c.baseSalary, 0)
      : (activeSalaryContract?.baseSalary ?? 0);

    // Fetch audit events (history of role changes, duties, and status updates)
    const auditLogs = await prisma.auditEvent.findMany({
      where: {
        entityId: row.id,
        ...(isSuperAdmin ? {} : { schoolId: school.id }),
      },
      orderBy: { createdAt: "desc" },
      take: 25,
    });

    // Employments list
    const visibleEmployments = (isSuperAdmin ? row.employments : row.employments.filter((e) => e.schoolId === school.id)).map((e) => ({
      id: e.id,
      schoolId: e.schoolId,
      schoolName: e.school.name,
      schoolCode: e.school.code,
      positionId: e.positionId,
      designation: e.designation ?? e.position?.name ?? "Not Assigned",
      categoryName: e.position?.category?.name ?? null,
      status: e.status,
      joinedAt: e.joinedAt,
      deactivatedAt: e.deactivatedAt,
      deactivationReason: e.deactivationReason,
    }));

    // Past duties / history
    const pastDuties = auditLogs.map((log) => ({
      id: log.id,
      action: log.action,
      summary: log.summary,
      createdAt: log.createdAt,
      schoolId: log.schoolId,
    }));

    res.json({
      id: row.id,
      publicId: row.employee?.employeeCode || row.publicId,
      legacyPublicId: row.publicId,
      firstName: row.user?.firstName ?? row.firstName ?? "",
      lastName: row.user?.lastName ?? row.lastName ?? "",
      name,
      email: row.user?.email ?? row.email ?? null,
      phone: row.phone,
      designation,
      description: row.description,
      positionId: primaryEmp?.positionId ?? null,
      categoryName: primaryEmp?.position?.category?.name ?? null,
      role: row.user?.role ?? "STAFF",
      status: row.user?.status ?? (row.isActive ? "ACTIVE" : "DISABLED"),
      hasLogin: Boolean(row.userId && row.user?.passwordHash),
      hasUserAccount: Boolean(row.userId),
      photoUrl: staffPhotoPath(row.id, row.photoUrl, row.photoStorageKey) || (row.user?.photoUrl ?? null),
      createdAt: row.createdAt,
      joinedAt: primaryEmp?.joinedAt ?? row.joinedAt,
      dateOfBirth: row.dateOfBirth,
      gender: row.gender,
      address: row.address,
      isActive: primaryEmp ? primaryEmp.status === "ACTIVE" : row.isActive,
      schoolStatus: primaryEmp?.status ?? (row.isActive ? "ACTIVE" : "INACTIVE"),
      globalActive: row.isActive,
      school: { id: school.id, name: school.name },
      isSuperAdmin,
      employments: visibleEmployments,
      salaryContracts: salaryContracts.map((c) => ({
        id: c.id,
        schoolId: c.school.id,
        schoolName: c.school.name,
        baseSalary: c.baseSalary,
        currency: c.currency,
        payFrequency: c.payFrequency,
        status: c.status,
        startDate: c.startDate,
        endDate: c.endDate,
        notes: c.notes,
        createdAt: c.createdAt,
      })),
      currentSalary: activeSalaryContract ? {
        id: activeSalaryContract.id,
        baseSalary: activeSalaryContract.baseSalary,
        currency: activeSalaryContract.currency,
        payFrequency: activeSalaryContract.payFrequency,
        status: activeSalaryContract.status,
        startDate: activeSalaryContract.startDate,
        notes: activeSalaryContract.notes,
      } : null,
      totalMonthlySalary,
      pastDuties,
      employeeId: row.employeeId,
    });
  } catch (error) {
    next(error);
  }
});

// ==========================================
// 6. UPDATE STAFF DETAILS
// ==========================================
staffRouter.patch("/staff/:id", async (req, res, next) => {
  try {
    const isSuperAdmin = req.authUser?.role === "SUPER_ADMIN" || Boolean((req.authUser as any)?.actingFromSuperAdmin);
    const school = await schoolOfAdmin(req.authUser!.id);
    const body = staffUpdateSchema.safeParse(req.body);
    if (!body.success) throw new HttpError(400, "Enter valid staff details.");

    const targetId = String(req.params.id);
    const row = await prisma.staffMember.findFirst({
      where: isSuperAdmin
        ? {
          OR: [
            { id: targetId },
            { publicId: targetId },
            { employeeId: targetId },
            { userId: targetId },
          ],
        }
        : {
          id: targetId,
          organizationId: school.organizationId,
          OR: [
            { schoolId: school.id },
            { employments: { some: { schoolId: school.id } } },
          ],
        },
      include: {
        employments: {
          where: isSuperAdmin ? undefined : { schoolId: school.id },
          include: { position: true },
        },
      },
    });
    if (!row) throw new HttpError(404, "Staff member was not found.");

    const currentEmp = row.employments[0];
    let positionTitle = body.data.designation !== undefined
      ? (body.data.designation ? body.data.designation.trim() : null)
      : undefined;

    if (positionTitle === undefined && body.data.positionId) {
      const pos = await prisma.jobPosition.findUnique({ where: { id: body.data.positionId } });
      if (pos) positionTitle = pos.name;
    }

    if (!isSuperAdmin && body.data.schoolId && body.data.schoolId !== school.id) {
      throw new HttpError(403, "School Admins cannot modify staff employment in another branch.");
    }

    await prisma.$transaction(async (tx) => {
      if (row.userId && body.data.email) {
        await tx.user.update({
          where: { id: row.userId },
          data: {
            firstName: body.data.firstName,
            lastName: body.data.lastName,
            email: await syncLoginEmail(row.userId, body.data.email),
          },
        });
      }

      const dob = body.data.dateOfBirth ? new Date(body.data.dateOfBirth) : body.data.dateOfBirth === null ? null : undefined;
      const joinedAt = body.data.joinedAt ? new Date(body.data.joinedAt) : undefined;

      await tx.staffMember.update({
        where: { id: row.id },
        data: {
          firstName: body.data.firstName,
          lastName: body.data.lastName,
          email: body.data.email || undefined,
          phone: body.data.phone,
          designation: positionTitle || undefined,
          description: body.data.description !== undefined ? body.data.description : undefined,
          dateOfBirth: dob,
          gender: body.data.gender !== undefined ? body.data.gender : undefined,
          address: body.data.address !== undefined ? body.data.address : undefined,
          joinedAt: joinedAt || undefined,
        },
      });

      if (row.employeeId) {
        const normalizedGender =
          body.data.gender === "MALE" || body.data.gender === "FEMALE" ? body.data.gender : undefined;
        await tx.employee.update({
          where: { id: row.employeeId },
          data: {
            firstName: body.data.firstName,
            lastName: body.data.lastName,
            email: body.data.email || undefined,
            phone: body.data.phone,
            dateOfBirth: dob,
            gender: body.data.gender === null || body.data.gender === "" ? null : normalizedGender,
            address: body.data.address !== undefined ? body.data.address : undefined,
          },
        });
      }

      const targetSchoolId = (isSuperAdmin && body.data.schoolId) || row.schoolId || school.id;
      await tx.staffEmployment.upsert({
        where: { staffMemberId_schoolId: { staffMemberId: row.id, schoolId: targetSchoolId } },
        update: {
          positionId: body.data.positionId !== undefined ? (body.data.positionId || null) : undefined,
          designation: positionTitle !== undefined ? positionTitle : undefined,
          joinedAt: joinedAt || undefined,
        },
        create: {
          staffMemberId: row.id,
          schoolId: targetSchoolId,
          positionId: body.data.positionId || null,
          designation: positionTitle !== undefined ? positionTitle : null,
          joinedAt: joinedAt || new Date(),
          status: "ACTIVE",
        },
      });
    });

    // If position changed, record historical duty audit
    if (positionTitle && positionTitle !== (currentEmp?.position?.name ?? currentEmp?.designation)) {
      const auditSchoolId = (isSuperAdmin && body.data.schoolId) || row.schoolId || school.id;
      await writeAudit({
        schoolId: auditSchoolId,
        actorUserId: req.authUser!.id,
        action: "STAFF_POSITION_CHANGE",
        entityType: "StaffMember",
        entityId: row.id,
        summary: `Changed position to "${positionTitle}" at ${school.name} (Previous: "${currentEmp?.position?.name ?? currentEmp?.designation ?? 'None'}")`,
      });
    }

    res.json({ ok: true });
  } catch (error) {
    next(error);
  }
});

// ==========================================
// 6.1 ALLOCATE / UPDATE STAFF SALARY CONTRACT
// ==========================================
staffRouter.post("/staff/:id/salary", async (req, res, next) => {
  try {
    const isSuperAdmin = req.authUser?.role === "SUPER_ADMIN" || Boolean((req.authUser as any)?.actingFromSuperAdmin);
    const school = await schoolOfAdmin(req.authUser!.id);
    const body = staffSalarySchema.safeParse(req.body);
    if (!body.success) throw new HttpError(400, "Valid salary parameters (baseSalary > 0, startDate) are required.");

    const staff = await prisma.staffMember.findFirst({
      where: {
        id: String(req.params.id),
        organizationId: school.organizationId,
        ...(isSuperAdmin
          ? {}
          : {
            OR: [
              { schoolId: school.id },
              { employments: { some: { schoolId: school.id } } },
            ],
          }),
      },
      include: { school: true },
    });
    if (!staff) throw new HttpError(404, "Staff member was not found.");

    const targetSchoolId = (isSuperAdmin && body.data.schoolId) ? body.data.schoolId : school.id;
    const targetSchool = await prisma.school.findUnique({ where: { id: targetSchoolId } });
    if (!targetSchool) throw new HttpError(404, "School branch was not found.");

    // Ensure staff member is linked to an Employee record
    let employeeId = staff.employeeId;
    if (!employeeId) {
      let existingEmp = await prisma.employee.findFirst({
        where: { organizationId: school.organizationId, phone: staff.phone },
      });
      if (!existingEmp) {
        existingEmp = await prisma.employee.create({
          data: {
            organizationId: school.organizationId,
            firstName: staff.firstName || "Staff",
            lastName: staff.lastName || staff.publicId,
            phone: staff.phone,
            email: staff.email || null,
            status: "ACTIVE",
          },
        });
      }
      await prisma.staffMember.update({
        where: { id: staff.id },
        data: { employeeId: existingEmp.id },
      });
      employeeId = existingEmp.id;
    }

    const { baseSalary, currency, payFrequency, startDate, endDate, notes } = body.data;

    // Check if an existing contract exists for this staff at this branch
    const existingContract = await prisma.salaryContract.findFirst({
      where: {
        schoolId: targetSchoolId,
        jobType: "STAFF",
        OR: [
          { staffMemberId: staff.id },
          { jobIdentityId: staff.publicId },
          { employeeId },
        ],
      },
    });

    let contract;
    if (existingContract) {
      contract = await prisma.salaryContract.update({
        where: { id: existingContract.id },
        data: {
          baseSalary,
          currency,
          payFrequency,
          startDate: new Date(startDate),
          endDate: endDate ? new Date(endDate) : null,
          notes: notes || null,
          status: "ACTIVE",
          staffMemberId: staff.id,
          employeeId,
        },
      });
    } else {
      contract = await prisma.salaryContract.create({
        data: {
          organizationId: school.organizationId,
          employeeId,
          jobType: "STAFF",
          jobIdentityId: staff.publicId,
          schoolId: targetSchoolId,
          staffMemberId: staff.id,
          baseSalary,
          currency,
          payFrequency,
          startDate: new Date(startDate),
          endDate: endDate ? new Date(endDate) : null,
          notes: notes || null,
          status: "ACTIVE",
        },
      });
    }

    await writeAudit({
      schoolId: targetSchoolId,
      actorUserId: req.authUser!.id,
      action: "STAFF_SALARY_ALLOCATED",
      entityType: "StaffMember",
      entityId: staff.id,
      summary: `Allocated $${baseSalary} ${currency}/${payFrequency} salary contract for staff member ${staff.publicId} at ${targetSchool.name}`,
    });

    res.json({
      ok: true,
      contract: {
        id: contract.id,
        baseSalary: contract.baseSalary,
        currency: contract.currency,
        payFrequency: contract.payFrequency,
        status: contract.status,
        startDate: contract.startDate,
        endDate: contract.endDate,
        notes: contract.notes,
      },
    });
  } catch (error) {
    next(error);
  }
});

staffRouter.post("/staff/:id/photo", staffPhotoUpload.single("file"), async (req, res, next) => {
  try {
    const school = await schoolOfAdmin(req.authUser!.id);
    const staff = await prisma.staffMember.findFirst({
      where: {
        id: String(req.params.id),
        organizationId: school.organizationId,
        OR: [
          { schoolId: school.id },
          { employments: { some: { schoolId: school.id } } },
        ],
      },
      include: { user: true },
    });
    if (!staff) throw new HttpError(404, "Staff member was not found.");
    if (!req.file?.buffer) throw new HttpError(400, "Choose a JPEG, PNG, or WEBP photo.");
    assertPhotoSize(req.file.size);
    const detected = detectImage(req.file.buffer);
    if (!detected) throw new HttpError(400, "Only JPEG, PNG, and WEBP photos are allowed.");

    const stored = await storeStaffPhoto(staff.id, req.file.buffer, detected.extension);

    await prisma.$transaction(async (tx) => {
      await tx.staffMember.update({
        where: { id: staff.id },
        data: {
          photoUrl: stored.photoUrl,
          photoStorageKey: stored.photoStorageKey,
        },
      });

      if (staff.userId) {
        await tx.user.update({
          where: { id: staff.userId },
          data: {
            photoUrl: stored.photoUrl,
            photoStorageKey: stored.photoStorageKey,
          },
        });
      }
    });

    await writeAudit({
      actorUserId: req.authUser!.id,
      schoolId: school.id,
      action: "STAFF_PHOTO_UPDATED",
      entityType: "StaffMember",
      entityId: staff.id,
      summary: `Updated profile photo for staff member ${staff.firstName} ${staff.lastName} (${staff.publicId})`,
    });

    res.json({ ok: true, photoUrl: stored.photoUrl });
  } catch (error) {
    next(error);
  }
});

staffRouter.delete("/staff/:id/photo", async (req, res, next) => {
  try {
    const school = await schoolOfAdmin(req.authUser!.id);
    const staff = await prisma.staffMember.findFirst({
      where: {
        id: String(req.params.id),
        organizationId: school.organizationId,
        OR: [
          { schoolId: school.id },
          { employments: { some: { schoolId: school.id } } },
        ],
      },
    });
    if (!staff) throw new HttpError(404, "Staff member was not found.");

    await prisma.$transaction(async (tx) => {
      await tx.staffMember.update({
        where: { id: staff.id },
        data: { photoUrl: null, photoStorageKey: null },
      });
      if (staff.userId) {
        await tx.user.update({
          where: { id: staff.userId },
          data: { photoUrl: null, photoStorageKey: null },
        });
      }
    });

    await writeAudit({
      actorUserId: req.authUser!.id,
      schoolId: school.id,
      action: "STAFF_PHOTO_DELETED",
      entityType: "StaffMember",
      entityId: staff.id,
      summary: `Removed profile photo for staff member ${staff.firstName} ${staff.lastName} (${staff.publicId})`,
    });

    res.json({ ok: true });
  } catch (error) {
    next(error);
  }
});

staffRouter.get("/staff/:id/photo-raw", async (req, res, next) => {
  try {
    const staff = await prisma.staffMember.findUnique({
      where: { id: String(req.params.id) },
      select: { photoStorageKey: true },
    });
    if (!staff?.photoStorageKey) throw new HttpError(404, "Photo not found.");

    const filePath = path.join(process.cwd(), "storage", staff.photoStorageKey);
    const stream = createReadStream(filePath);
    stream.on("error", () => res.status(404).end());
    stream.pipe(res);
  } catch (error) {
    next(error);
  }
});

// ==========================================
// 7. INVITE / RESET LOGIN ACCESS
// ==========================================
const handleStaffAccess = async (req: any, res: any, next: any) => {
  try {
    const school = await schoolOfAdmin(req.authUser!.id);
    const row = await prisma.staffMember.findFirst({
      where: {
        id: String(req.params.id),
        organizationId: school.organizationId,
        OR: [
          { schoolId: school.id },
          { employments: { some: { schoolId: school.id } } },
        ],
      },
      include: { user: true },
    });
    if (!row) throw new HttpError(404, "Staff member was not found.");

    let userId = row.userId;

    if (!userId) {
      const email = String(req.body?.email ?? row.email ?? "").trim().toLowerCase();
      if (!email) {
        throw new HttpError(400, "An email address is required to create a login account for this staff member.");
      }
      const existing = await prisma.user.findUnique({ where: { email } });
      if (existing) throw new HttpError(409, "This email is already in use by another user account.");

      const newUser = await prisma.user.create({
        data: {
          email,
          role: "STAFF",
          status: "INVITED",
          firstName: row.firstName || row.publicId,
          lastName: row.lastName || "Staff",
          schoolId: school.id,
          isDemo: false,
        },
      });
      await prisma.staffMember.update({
        where: { id: row.id },
        data: { userId: newUser.id, email },
      });
      userId = newUser.id;
    }

    const setPasswordPath = await issueSetPasswordLink(userId);
    res.json({ kind: row.user?.passwordHash ? "reset" : "invite", setPasswordPath });
  } catch (error) {
    next(error);
  }
};

staffRouter.post("/staff/:id/access", handleStaffAccess);
staffRouter.post("/staff/:id/invite", handleStaffAccess);

// ==========================================
// 8. SCHOOL-LEVEL DEACTIVATION & TOGGLE
// ==========================================
staffRouter.post("/staff/:id/school-deactivate", async (req, res, next) => {
  try {
    const school = await schoolOfAdmin(req.authUser!.id);
    const reason = String(req.body?.reason ?? "").trim();
    const staff = await prisma.staffMember.findFirst({
      where: {
        id: String(req.params.id),
        organizationId: school.organizationId,
        OR: [{ schoolId: school.id }, { employments: { some: { schoolId: school.id } } }],
      },
    });
    if (!staff) throw new HttpError(404, "Staff member was not found.");

    await prisma.staffEmployment.upsert({
      where: { staffMemberId_schoolId: { staffMemberId: staff.id, schoolId: school.id } },
      update: {
        status: "INACTIVE",
        deactivatedAt: new Date(),
        deactivatedByUserId: req.authUser!.id,
        deactivationReason: reason || "Deactivated by School Admin",
      },
      create: {
        staffMemberId: staff.id,
        schoolId: school.id,
        status: "INACTIVE",
        deactivatedAt: new Date(),
        deactivatedByUserId: req.authUser!.id,
        deactivationReason: reason || "Deactivated by School Admin",
      },
    });

    await writeAudit({
      schoolId: school.id,
      actorUserId: req.authUser!.id,
      action: "STAFF_SCHOOL_DEACTIVATE",
      entityType: "StaffMember",
      entityId: staff.id,
      summary: `School Admin deactivated staff member ${staff.publicId} at ${school.name}. Global identity remained ACTIVE.`,
    });

    res.json({ ok: true, message: "Staff member was deactivated for this school only." });
  } catch (error) {
    next(error);
  }
});

staffRouter.post("/staff/:id/toggle-status", async (req, res, next) => {
  try {
    const school = await schoolOfAdmin(req.authUser!.id);
    const staff = await prisma.staffMember.findFirst({
      where: {
        id: String(req.params.id),
        organizationId: school.organizationId,
        OR: [{ schoolId: school.id }, { employments: { some: { schoolId: school.id } } }],
      },
      include: {
        employments: { where: { schoolId: school.id } },
        user: true,
      },
    });
    if (!staff) throw new HttpError(404, "Staff member was not found.");

    const isSuperAdmin = req.authUser?.role === "SUPER_ADMIN" || req.authUser?.actingFromSuperAdmin;
    const isActingInSchool = Boolean((req.authUser as any)?.actingFromSuperAdmin) || Boolean(req.authUser?.schoolId);
    const requestedScope = String(req.body?.scope ?? "SCHOOL_ONLY");

    if (isSuperAdmin && !isActingInSchool && requestedScope === "ALL_ORGANIZATION") {
      const nextActive = !staff.isActive;
      await prisma.$transaction([
        prisma.staffMember.update({ where: { id: staff.id }, data: { isActive: nextActive } }),
        ...(staff.userId ? [prisma.user.update({ where: { id: staff.userId }, data: { status: nextActive ? "ACTIVE" : "DISABLED" } })] : []),
        prisma.staffEmployment.updateMany({
          where: { staffMemberId: staff.id },
          data: { status: nextActive ? "ACTIVE" : "INACTIVE" },
        }),
      ]);
      await writeAudit({
        actorUserId: req.authUser!.id,
        action: nextActive ? "STAFF_GLOBAL_ACTIVATE" : "STAFF_GLOBAL_DEACTIVATE",
        entityType: "StaffMember",
        entityId: staff.id,
        summary: `Super Admin ${nextActive ? "globally activated" : "globally deactivated"} staff member ${staff.publicId}`,
      });
      res.json({ ok: true, isActive: nextActive, isGlobal: true });
      return;
    }

    if (!staff.isActive) {
      throw new HttpError(400, "Cannot activate a staff member who is globally deactivated by Super Admin.");
    }

    const currentEmployment = staff.employments[0];
    const isCurrentlyActive = currentEmployment ? currentEmployment.status === "ACTIVE" : staff.isActive;
    const nextStatus = isCurrentlyActive ? "INACTIVE" : "ACTIVE";

    await prisma.staffEmployment.upsert({
      where: { staffMemberId_schoolId: { staffMemberId: staff.id, schoolId: school.id } },
      update: {
        status: nextStatus,
        deactivatedAt: nextStatus === "INACTIVE" ? new Date() : null,
        deactivatedByUserId: nextStatus === "INACTIVE" ? req.authUser!.id : null,
      },
      create: {
        staffMemberId: staff.id,
        schoolId: school.id,
        status: nextStatus,
        deactivatedAt: nextStatus === "INACTIVE" ? new Date() : null,
        deactivatedByUserId: nextStatus === "INACTIVE" ? req.authUser!.id : null,
      },
    });

    await writeAudit({
      schoolId: school.id,
      actorUserId: req.authUser!.id,
      action: nextStatus === "ACTIVE" ? "STAFF_SCHOOL_ACTIVATE" : "STAFF_SCHOOL_DEACTIVATE",
      entityType: "StaffMember",
      entityId: staff.id,
      summary: `School Admin set status to ${nextStatus} for staff member ${staff.publicId} at ${school.name}`,
    });

    res.json({ ok: true, isActive: nextStatus === "ACTIVE", isGlobal: false, status: nextStatus });
  } catch (error) {
    next(error);
  }
});

// ==========================================
// 9. DELETE STAFF MEMBER (School scope vs Org scope)
// ==========================================
staffRouter.delete("/staff/:id", async (req, res, next) => {
  try {
    const school = await schoolOfAdmin(req.authUser!.id);
    const staff = await prisma.staffMember.findFirst({
      where: {
        id: String(req.params.id),
        organizationId: school.organizationId,
        OR: [{ schoolId: school.id }, { employments: { some: { schoolId: school.id } } }],
      },
      include: {
        employments: true,
        user: true,
      },
    });
    if (!staff) throw new HttpError(404, "Staff member was not found.");

    const isSuperAdmin = req.authUser?.role === "SUPER_ADMIN" || req.authUser?.actingFromSuperAdmin;
    const isActingInSchool = Boolean((req.authUser as any)?.actingFromSuperAdmin) || Boolean(req.authUser?.schoolId);
    const requestedScope = (req.body?.scope || req.query?.scope || "SCHOOL_ONLY") as string;
    const isOrgWide = isSuperAdmin && !isActingInSchool && requestedScope === "ALL_ORGANIZATION";

    const otherEmployments = staff.employments.filter((e) => e.schoolId !== school.id);
    const hasOtherSchools = otherEmployments.length > 0 || (staff.schoolId !== school.id);

    if (!isOrgWide && hasOtherSchools) {
      await prisma.staffEmployment.deleteMany({
        where: { staffMemberId: staff.id, schoolId: school.id },
      });
      res.json({
        ok: true,
        removedFromSchool: true,
        message: `Staff member ${staff.publicId} was removed from this school. Other school memberships were preserved.`,
      });
      return;
    }

    await prisma.$transaction(async (tx) => {
      await tx.staffEmployment.deleteMany({ where: { staffMemberId: staff.id } });
      if (staff.userId) {
        await tx.inviteToken.deleteMany({ where: { userId: staff.userId } });
      }
      await tx.staffMember.delete({ where: { id: staff.id } });
      if (staff.userId) {
        await tx.user.delete({ where: { id: staff.userId } });
      }
    });

    res.json({ ok: true, deletedCompletely: true, message: `Staff member was deleted.` });
  } catch (error) {
    next(error);
  }
});

// ==========================================
// 10. STAFF PORTAL: MY PROFILE & DASHBOARD
// ==========================================

const updateMyStaffProfileSchema = z.object({
  phone: z.string().trim().min(5).max(30).optional(),
  dateOfBirth: z.string().optional().nullable(),
  gender: z.string().optional().nullable(),
  address: z.string().trim().max(200).optional().nullable(),
});

staffRouter.get("/staff-portal/my-profile", requireAuth, requireRole("STAFF", "ACCOUNTANT"), async (req, res, next) => {
  try {
    const user = await prisma.user.findUnique({
      where: { id: req.authUser!.id },
      include: {
        school: {
          select: {
            id: true,
            name: true,
            organization: { select: { id: true, name: true } },
          },
        },
        staffMember: {
          include: {
            employee: true,
            employments: {
              include: {
                school: { select: { id: true, name: true } },
                position: { include: { category: true } },
              },
            },
          },
        },
        accountant: {
          include: {
            organization: { select: { id: true, name: true } },
            employee: true,
            branches: {
              include: { school: { select: { id: true, name: true, code: true } } },
            },
          },
        },
      },
    });

    if (!user) throw new HttpError(404, "User not found.");

    // Handle ACCOUNTANT role
    if (user.role === "ACCOUNTANT" && user.accountant) {
      const acc = user.accountant;
      const primaryBranch = acc.branches[0];
      const orgId = user.school?.organization?.id ?? acc.organizationId ?? acc.organization?.id;
      const orgName = user.school?.organization?.name ?? acc.organization?.name ?? "Ilays Academy";

      const activeSalary = orgId
        ? await prisma.salaryContract.findFirst({
          where: {
            organizationId: orgId,
            status: "ACTIVE",
            OR: [
              { jobIdentityId: acc.publicId },
              ...(acc.employeeId ? [{ employeeId: acc.employeeId }] : []),
            ],
          },
          select: {
            baseSalary: true,
            currency: true,
            payFrequency: true,
            startDate: true,
          },
        })
        : null;

      return res.json({
        id: acc.id,
        publicId: acc.publicId,
        employeeId: acc.employeeId,
        employeeCode: acc.employee?.employeeCode ?? null,
        firstName: user.firstName,
        lastName: user.lastName,
        name: `${user.firstName} ${user.lastName}`,
        email: user.email,
        phone: acc.phone || user.phone || "",
        photoUrl: user.photoUrl ?? null,
        createdAt: acc.createdAt,
        joinedAt: primaryBranch?.assignedAt ?? acc.createdAt,
        dateOfBirth: acc.employee?.dateOfBirth ?? null,
        gender: acc.employee?.gender ?? null,
        address: acc.employee?.address ?? null,
        nationalId: acc.employee?.nationalId ?? null,
        qualification: acc.qualification ?? null,
        designation: "Accountant",
        description: acc.description || "Institutional Financial Officer",
        categoryName: "Finance & Accounting",
        positionName: "Accountant",
        positionDescription: "Manages student tuition fees, invoices, receipts, and branch finances.",
        school: user.school ? { id: user.school.id, name: user.school.name } : primaryBranch ? { id: primaryBranch.school.id, name: primaryBranch.school.name } : null,
        organizationName: orgName,
        schoolStatus: acc.status === "ACTIVE" ? "ACTIVE" : "INACTIVE",
        globalStatus: acc.status === "ACTIVE" ? "ACTIVE" : "INACTIVE",
        accountStatus: user.status,
        salary: activeSalary || null,
        employments: acc.branches.map((b) => ({
          id: b.id,
          schoolId: b.schoolId,
          schoolName: b.school.name,
          designation: "Accountant",
          category: "Finance",
          status: b.status,
          joinedAt: b.assignedAt,
        })),
        assignments: acc.branches.map((b) => ({
          id: b.id,
          responsibility: "FINANCE",
          schoolId: b.schoolId,
          schoolName: b.school.name,
          schoolCode: b.school.code,
          assignedAt: b.assignedAt,
          allClasses: true,
          assignedClassIds: [],
        })),
      });
    }

    const staff = user.staffMember;
    if (!staff) throw new HttpError(404, "Staff profile was not found.");

    const primaryEmp = staff.employments.find((e) => e.schoolId === user.schoolId) || staff.employments[0];
    const designation = primaryEmp?.position?.name ?? primaryEmp?.designation ?? staff.designation ?? "Staff Member";
    const categoryName = primaryEmp?.position?.category?.name ?? null;

    const activeSalary = await prisma.salaryContract.findFirst({
      where: {
        organizationId: user.school?.organization?.id,
        status: "ACTIVE",
        OR: [
          { staffMemberId: staff.id },
          { jobIdentityId: staff.publicId },
          ...(staff.employeeId ? [{ employeeId: staff.employeeId }] : []),
        ],
      },
      select: {
        baseSalary: true,
        currency: true,
        payFrequency: true,
        startDate: true,
      },
    });

    // Retrieve active branch responsibilities assigned to this employee
    const activeAssignments = staff.employeeId
      ? await prisma.employeeAssignment.findMany({
        where: {
          employeeId: staff.employeeId,
          status: "ACTIVE",
        },
        include: {
          school: { select: { id: true, name: true, code: true } },
        },
        orderBy: { assignedAt: "desc" },
      })
      : [];

    res.json({
      id: staff.id,
      publicId: staff.publicId,
      employeeId: staff.employeeId,
      employeeCode: staff.employee?.employeeCode ?? null,
      firstName: user.firstName,
      lastName: user.lastName,
      name: `${user.firstName} ${user.lastName}`,
      email: user.email,
      phone: staff.phone || user.phone || "",
      photoUrl: staffPhotoPath(staff.id, staff.photoUrl, staff.photoStorageKey) || (user.photoUrl ?? null),
      createdAt: staff.createdAt,
      joinedAt: primaryEmp?.joinedAt ?? staff.joinedAt,
      dateOfBirth: staff.dateOfBirth,
      gender: staff.gender,
      address: staff.address,
      designation,
      description: staff.description,
      categoryName,
      positionName: primaryEmp?.position?.name ?? staff.designation ?? "Staff Member",
      positionDescription: primaryEmp?.position?.description ?? null,
      school: user.school ? { id: user.school.id, name: user.school.name } : null,
      organizationName: user.school?.organization?.name ?? "Education Organization",
      schoolStatus: primaryEmp?.status ?? (staff.isActive ? "ACTIVE" : "INACTIVE"),
      globalStatus: staff.isActive ? "ACTIVE" : "INACTIVE",
      accountStatus: user.status,
      salary: activeSalary || null,
      employments: staff.employments.map((e) => ({
        id: e.id,
        schoolId: e.schoolId,
        schoolName: e.school.name,
        designation: e.position?.name ?? e.designation,
        category: e.position?.category?.name ?? null,
        status: e.status,
        joinedAt: e.joinedAt,
      })),
      assignments: activeAssignments.map((a) => ({
        id: a.id,
        responsibility: a.responsibility,
        schoolId: a.schoolId,
        schoolName: a.school.name,
        schoolCode: a.school.code,
        assignedAt: a.assignedAt,
        allClasses: a.allClasses,
        assignedClassIds: a.assignedClassIds,
      })),
    });
  } catch (error) {
    next(error);
  }
});

staffRouter.patch("/staff-portal/my-profile", requireAuth, requireRole("STAFF", "ACCOUNTANT"), async (req, res, next) => {
  try {
    const body = updateMyStaffProfileSchema.safeParse(req.body);
    if (!body.success) throw new HttpError(400, "Enter valid profile details.");

    const user = await prisma.user.findUnique({
      where: { id: req.authUser!.id },
      include: { staffMember: true, accountant: true },
    });
    if (!user) throw new HttpError(404, "User not found.");

    const dob = body.data.dateOfBirth ? new Date(body.data.dateOfBirth) : body.data.dateOfBirth === null ? null : undefined;

    // Handle ACCOUNTANT update
    if (user.role === "ACCOUNTANT" && user.accountant) {
      const acc = user.accountant;
      await prisma.$transaction(async (tx) => {
        if (body.data.phone !== undefined) {
          await tx.user.update({
            where: { id: user.id },
            data: { phone: body.data.phone },
          });
          await tx.accountant.update({
            where: { id: acc.id },
            data: { phone: body.data.phone },
          });
        }
        if (acc.employeeId && (dob !== undefined || body.data.gender !== undefined || body.data.address !== undefined)) {
          await tx.employee.update({
            where: { id: acc.employeeId },
            data: {
              ...(dob !== undefined ? { dateOfBirth: dob } : {}),
              ...(body.data.gender !== undefined ? { gender: body.data.gender as any } : {}),
              ...(body.data.address !== undefined ? { address: body.data.address } : {}),
            },
          });
        }
      });
      return res.json({ ok: true, message: "Profile updated successfully." });
    }

    if (!user.staffMember) throw new HttpError(404, "Staff profile not found.");

    await prisma.$transaction(async (tx) => {
      if (body.data.phone !== undefined) {
        await tx.user.update({
          where: { id: user.id },
          data: { phone: body.data.phone },
        });
      }

      await tx.staffMember.update({
        where: { id: user.staffMember!.id },
        data: {
          phone: body.data.phone !== undefined ? body.data.phone : undefined,
          dateOfBirth: dob,
          gender: body.data.gender !== undefined ? body.data.gender : undefined,
          address: body.data.address !== undefined ? body.data.address : undefined,
        },
      });
    });

    res.json({ ok: true, message: "Profile updated successfully." });
  } catch (error) {
    next(error);
  }
});

staffRouter.post(
  "/staff-portal/my-profile/photo",
  requireAuth,
  requireRole("STAFF", "ACCOUNTANT"),
  staffPhotoUpload.single("file"),
  async (req, res, next) => {
    try {
      const user = await prisma.user.findUnique({
        where: { id: req.authUser!.id },
        include: { staffMember: true, accountant: true },
      });
      if (!user) throw new HttpError(404, "User not found.");
      if (!user.staffMember && !user.accountant) throw new HttpError(404, "Profile was not found.");
      if (!req.file?.buffer) throw new HttpError(400, "Choose a JPEG, PNG, or WEBP photo.");
      assertPhotoSize(req.file.size);
      const detected = detectImage(req.file.buffer);
      if (!detected) throw new HttpError(400, "Only JPEG, PNG, and WEBP photos are allowed.");

      const entityId = user.staffMember?.id || user.accountant?.id || user.id;
      const stored = await storeStaffPhoto(entityId, req.file.buffer, detected.extension);

      await prisma.$transaction(async (tx) => {
        if (user.staffMember) {
          await tx.staffMember.update({
            where: { id: user.staffMember.id },
            data: {
              photoUrl: stored.photoUrl,
              photoStorageKey: stored.photoStorageKey,
            },
          });
        }

        await tx.user.update({
          where: { id: user.id },
          data: {
            photoUrl: stored.photoUrl,
            photoStorageKey: stored.photoStorageKey,
          },
        });

        if (user.accountant?.employeeId) {
          await tx.employee.update({
            where: { id: user.accountant.employeeId },
            data: {
              photoUrl: stored.photoUrl,
              photoStorageKey: stored.photoStorageKey,
            },
          });
        }
      });

      res.json({ ok: true, photoUrl: stored.photoUrl });
    } catch (error) {
      next(error);
    }
  },
);

staffRouter.delete(
  "/staff-portal/my-profile/photo",
  requireAuth,
  requireRole("STAFF", "ACCOUNTANT"),
  async (req, res, next) => {
    try {
      const user = await prisma.user.findUnique({
        where: { id: req.authUser!.id },
        include: { staffMember: true, accountant: true },
      });
      if (!user) throw new HttpError(404, "User not found.");
      if (!user.staffMember && !user.accountant) throw new HttpError(404, "Profile was not found.");

      await prisma.$transaction(async (tx) => {
        if (user.staffMember) {
          await tx.staffMember.update({
            where: { id: user.staffMember.id },
            data: { photoUrl: null, photoStorageKey: null },
          });
        }

        await tx.user.update({
          where: { id: user.id },
          data: { photoUrl: null, photoStorageKey: null },
        });

        if (user.accountant?.employeeId) {
          await tx.employee.update({
            where: { id: user.accountant.employeeId },
            data: { photoUrl: null, photoStorageKey: null },
          });
        }
      });

      res.json({ ok: true });
    } catch (error) {
      next(error);
    }
  },
);
