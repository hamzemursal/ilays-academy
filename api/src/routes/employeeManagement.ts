import { Prisma } from "@prisma/client";
import { Router } from "express";
import multer from "multer";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { writeAudit } from "../lib/audit.js";
import { newRefreshToken } from "../lib/tokens.js";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { HttpError } from "../middleware/error.js";
import { issueSetPasswordLink } from "../lib/accountLink.js";
import { assertPhotoSize, detectImage, storeUserPhoto } from "../lib/photos.js";

export const employeeManagementRouter = Router();

const accountantPhotoUpload = multer({ limits: { fileSize: 5 * 1024 * 1024 } });

async function getAdminSchool(userId: string, targetSchoolId?: string) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: {
      school: true,
      schoolAdmin: {
        include: {
          branches: {
            where: { status: "ACTIVE" },
            include: { school: true },
          },
        },
      },
    },
  });
  if (user?.role === "SUPER_ADMIN") {
    if (targetSchoolId) {
      const target = await prisma.school.findUnique({ where: { id: targetSchoolId } });
      if (target?.isActive) return target;
    }
    if (user.school?.isActive) return user.school;
    const school = await prisma.school.findFirst({ where: { isActive: true }, orderBy: { createdAt: "asc" } });
    if (!school) throw new HttpError(404, "No active school found.");
    return school;
  }
  if (user?.school?.isActive) return user.school;
  if (user?.schoolAdmin?.branches?.[0]?.school?.isActive) {
    return user.schoolAdmin.branches[0].school;
  }
  throw new HttpError(403, "You are not allowed to access this school campus.");
}

// Sequence generation helper for ADM-XXXXX and ACC-XXXXX
async function nextValue(tx: Prisma.TransactionClient, key: string) {
  const rows = await tx.$queryRaw<Array<{ value: number }>>`
    INSERT INTO "IdSequence" ("id", "value") VALUES (${key}, 1)
    ON CONFLICT ("id") DO UPDATE SET "value" = "IdSequence"."value" + 1
    RETURNING "value"
  `;
  return rows[0].value;
}

export async function nextAdminPublicId(tx: Prisma.TransactionClient, orgId: string): Promise<string> {
  while (true) {
    const seq = await nextValue(tx, `admin:${orgId}`);
    const candidate = `ADM-${String(seq).padStart(5, "0")}`;
    const exists = await tx.schoolAdmin.findUnique({ where: { publicId: candidate } });
    if (!exists) return candidate;
  }
}

async function nextAccountantPublicId(tx: Prisma.TransactionClient, orgId: string): Promise<string> {
  while (true) {
    const seq = await nextValue(tx, `accountant:${orgId}`);
    const candidate = `ACC-${String(seq).padStart(5, "0")}`;
    const exists = await tx.accountant.findUnique({ where: { publicId: candidate } });
    if (!exists) return candidate;
  }
}

async function nextTeacherPublicId(tx: Prisma.TransactionClient, orgId: string): Promise<string> {
  while (true) {
    const seq = await nextValue(tx, `teacher:${orgId}`);
    const candidate = `TCH-${String(seq).padStart(5, "0")}`;
    const exists = await tx.teacher.findUnique({ where: { publicId: candidate } });
    if (!exists) return candidate;
  }
}

async function nextStaffPublicId(tx: Prisma.TransactionClient, orgId: string): Promise<string> {
  while (true) {
    const seq = await nextValue(tx, `staff:${orgId}`);
    const candidate = `STF-${String(seq).padStart(5, "0")}`;
    const exists = await tx.staffMember.findUnique({ where: { publicId: candidate } });
    if (!exists) return candidate;
  }
}

export async function nextEmployeeCode(tx: Prisma.TransactionClient, orgId: string): Promise<string> {
  while (true) {
    const seq = await nextValue(tx, `employee:${orgId}`);
    const candidate = `EMP-${String(seq).padStart(5, "0")}`;
    const exists = await tx.employee.findUnique({ where: { employeeCode: candidate } });
    if (!exists) return candidate;
  }
}

async function getOrgId(req?: any) {
  if (req?.authUser) {
    const user = await prisma.user.findUnique({
      where: { id: req.authUser.id },
      include: { school: { select: { organizationId: true } } },
    });
    if (user?.school?.organizationId) return user.school.organizationId;
  }
  const orgDemo = await prisma.organization.findUnique({ where: { id: "org-demo" } });
  if (orgDemo) return orgDemo.id;
  const ilaysOrg = await prisma.organization.findFirst({
    where: { name: { contains: "Ilays", mode: "insensitive" } },
    select: { id: true },
  });
  if (ilaysOrg) return ilaysOrg.id;
  const org = await prisma.organization.findFirst({
    orderBy: { schools: { _count: "desc" } },
    select: { id: true },
  });
  if (!org) throw new HttpError(404, "Organization not found.");
  return org.id;
}

// ============================================================================
// 1. GLOBAL EMPLOYEE DIRECTORY & PROFILES (REAL HUMAN PERSON)
// ============================================================================

const employeeCreateSchema = z.object({
  firstName: z.string().trim().min(2).max(80),
  middleName: z.string().trim().max(80).optional().nullable(),
  lastName: z.string().trim().min(2).max(80),
  phone: z.string().trim().min(5).max(30),
  email: z.string().email().optional().or(z.literal("")),
  nationalId: z.string().trim().max(50).optional().nullable(),
  gender: z.enum(["MALE", "FEMALE"]).optional().nullable(),
  dateOfBirth: z.string().optional().nullable(),
  address: z.string().trim().max(250).optional().nullable(),
});

const employeeUpdateSchema = employeeCreateSchema.partial();

// List all global employees
employeeManagementRouter.get(
  "/superadmin/employees",
  requireAuth,
  requireRole("SUPER_ADMIN"),
  async (req, res, next) => {
    try {
      const q = String(req.query.q || "").trim();
      const status = String(req.query.status || "").toUpperCase();

      const employees = await prisma.employee.findMany({
        where: {
          ...(status === "ACTIVE" ? { status: "ACTIVE" } : status === "DISABLED" ? { status: "DISABLED" } : {}),
          ...(q
            ? {
                OR: [
                  { employeeCode: { contains: q, mode: "insensitive" } },
                  { firstName: { contains: q, mode: "insensitive" } },
                  { lastName: { contains: q, mode: "insensitive" } },
                  { phone: { contains: q, mode: "insensitive" } },
                  { email: { contains: q, mode: "insensitive" } },
                  { nationalId: { contains: q, mode: "insensitive" } },
                ],
              }
            : {}),
        },
        include: {
          schoolAdmins: {
            include: {
              branches: { include: { school: { select: { id: true, name: true, code: true } } } },
              user: { select: { email: true, status: true } },
            },
          },
          teachers: {
            include: {
              schools: { include: { school: { select: { id: true, name: true, code: true } } } },
              user: { select: { email: true, status: true } },
            },
          },
          accountants: {
            include: {
              branches: { include: { school: { select: { id: true, name: true, code: true } } } },
              user: { select: { email: true, status: true } },
            },
          },
          staffMembers: {
            include: {
              employments: {
                include: {
                  school: { select: { id: true, name: true, code: true } },
                  position: { select: { name: true, category: { select: { name: true } } } },
                },
              },
              user: { select: { email: true, status: true } },
            },
          },
          salaryContracts: {
            where: { status: "ACTIVE" },
            select: { id: true, baseSalary: true, currency: true, jobType: true, schoolId: true },
          },
          assignments: {
            include: {
              school: { select: { id: true, name: true, code: true } },
              department: { select: { id: true, name: true } },
              jobPosition: { select: { id: true, name: true, permissionScope: true } },
            },
            orderBy: [{ status: "asc" }, { assignedAt: "desc" }],
          },
        },
        orderBy: { createdAt: "desc" },
      });

      res.json(
        employees.map((emp) => {
          const jobs: Array<{
            id: string;
            type: "ADMIN" | "TEACHER" | "ACCOUNTANT" | "STAFF";
            publicId: string;
            title: string;
            email: string;
            status: string;
            branches: Array<{ id: string; name: string }>;
          }> = [];

          emp.schoolAdmins.forEach((a) => {
            jobs.push({
              id: a.id,
              type: "ADMIN",
              publicId: a.publicId,
              title: "School Admin",
              email: a.user.email,
              status: a.status,
              branches: a.branches.filter((b) => b.status === "ACTIVE").map((b) => ({ id: b.school.id, name: b.school.name })),
            });
          });

          emp.teachers.forEach((t) => {
            jobs.push({
              id: t.id,
              type: "TEACHER",
              publicId: t.publicId,
              title: "Teacher",
              email: t.user.email,
              status: t.isActive ? "ACTIVE" : "INACTIVE",
              branches: t.schools.filter((s) => s.status === "ACTIVE").map((s) => ({ id: s.school.id, name: s.school.name })),
            });
          });

          emp.accountants.forEach((acc) => {
            jobs.push({
              id: acc.id,
              type: "ACCOUNTANT",
              publicId: acc.publicId,
              title: "Accountant",
              email: acc.user.email,
              status: acc.status,
              branches: acc.branches.filter((b) => b.status === "ACTIVE").map((b) => ({ id: b.school.id, name: b.school.name })),
            });
          });

          emp.staffMembers.forEach((s) => {
            const firstEmp = s.employments.find((e) => e.status === "ACTIVE") || s.employments[0];
            const title = firstEmp?.position?.name || s.designation || "Staff Member";
            jobs.push({
              id: s.id,
              type: "STAFF",
              publicId: s.publicId,
              title,
              email: s.user?.email || s.email || "",
              status: s.isActive ? "ACTIVE" : "INACTIVE",
              branches: s.employments.filter((e) => e.status === "ACTIVE").map((e) => ({ id: e.school.id, name: e.school.name })),
            });
          });

          return {
            id: emp.id,
            employeeCode: emp.employeeCode,
            name: `${emp.firstName} ${emp.middleName ? emp.middleName + " " : ""}${emp.lastName}`.trim(),
            firstName: emp.firstName,
            middleName: emp.middleName,
            lastName: emp.lastName,
            phone: emp.phone,
            email: emp.email,
            nationalId: emp.nationalId,
            gender: emp.gender,
            dateOfBirth: emp.dateOfBirth,
            status: emp.status,
            jobsCount: jobs.length,
            jobs,
            assignments: emp.assignments,
            activeContractsCount: emp.salaryContracts.length,
            createdAt: emp.createdAt,
          };
        })
      );
    } catch (error) {
      next(error);
    }
  }
);

// Get single employee details with all job identities, salaries, and payroll
employeeManagementRouter.get(
  "/superadmin/employees/:id",
  requireAuth,
  requireRole("SUPER_ADMIN"),
  async (req, res, next) => {
    try {
      const id = String(req.params.id);
      const emp = await prisma.employee.findUnique({
        where: { id },
        include: {
          schoolAdmins: {
            include: {
              branches: { include: { school: true } },
              user: true,
            },
          },
          teachers: {
            include: {
              schools: { include: { school: true } },
              assignments: true,
              user: true,
            },
          },
          accountants: {
            include: {
              branches: { include: { school: true } },
              user: true,
            },
          },
          staffMembers: {
            include: {
              employments: {
                include: {
                  school: true,
                  position: { include: { category: true } },
                },
              },
              user: true,
            },
          },
          salaryContracts: {
            include: {
              school: { select: { id: true, name: true, code: true } },
              payrollRecords: { orderBy: { period: "desc" }, take: 12 },
            },
            orderBy: { createdAt: "desc" },
          },
        },
      });

      if (!emp) throw new HttpError(404, "Employee profile not found.");

      res.json(emp);
    } catch (error) {
      next(error);
    }
  }
);

// Create new Global Employee
employeeManagementRouter.post(
  "/superadmin/employees",
  requireAuth,
  requireRole("SUPER_ADMIN"),
  async (req, res, next) => {
    try {
      const orgId = await getOrgId();
      const body = employeeCreateSchema.safeParse(req.body);
      if (!body.success) throw new HttpError(400, "Valid personal details are required.");

      const created = await prisma.$transaction(async (tx) => {
        const empCode = await nextEmployeeCode(tx, orgId);
        return tx.employee.create({
          data: {
            employeeCode: empCode,
            organizationId: orgId,
            firstName: body.data.firstName,
            middleName: body.data.middleName || null,
            lastName: body.data.lastName,
            phone: body.data.phone,
            email: body.data.email || null,
            nationalId: body.data.nationalId || null,
            gender: body.data.gender || null,
            dateOfBirth: body.data.dateOfBirth ? new Date(body.data.dateOfBirth) : null,
            address: body.data.address || null,
            status: "ACTIVE",
          },
        });
      });

      await writeAudit({
        schoolId: "ORGANIZATION_WIDE",
        actorUserId: req.authUser!.id,
        action: "EMPLOYEE_CREATE",
        entityType: "Employee",
        entityId: created.id,
        summary: `Created Global Employee profile for ${created.firstName} ${created.lastName} (${created.phone})`,
      });

      res.status(201).json(created);
    } catch (error) {
      next(error);
    }
  }
);

// Link existing job identity to an Employee profile (enforcing strict role exclusivity)
employeeManagementRouter.post(
  "/superadmin/employees/:id/link-job",
  requireAuth,
  requireRole("SUPER_ADMIN"),
  async (req, res, next) => {
    try {
      const employeeId = String(req.params.id);
      const schema = z.object({
        jobType: z.enum(["ADMIN", "TEACHER", "ACCOUNTANT", "STAFF"]),
        jobIdentityId: z.string().min(1),
      });
      const body = schema.safeParse(req.body);
      if (!body.success) throw new HttpError(400, "Valid job type and identity ID are required.");

      const emp = await prisma.employee.findUnique({
        where: { id: employeeId },
        include: {
          schoolAdmins: true,
          teachers: true,
          accountants: true,
          staffMembers: true,
        },
      });
      if (!emp) throw new HttpError(404, "Employee not found.");

      const { jobType, jobIdentityId } = body.data;

      // STRICT ROLE EXCLUSIVITY RULE:
      // "techer looma assign garayn karo admin ama shaqo kale"
      // A person represents ONE distinct job category.
      const hasAdmin = emp.schoolAdmins.length > 0;
      const hasTeacher = emp.teachers.length > 0;
      const hasAccountant = emp.accountants.length > 0;
      const hasStaff = emp.staffMembers.length > 0;

      if (hasTeacher && jobType !== "TEACHER") {
        throw new HttpError(400, "A Teacher cannot be assigned as School Admin or another job category. Teacher identity is strictly independent.");
      }
      if (hasAdmin && jobType !== "ADMIN") {
        throw new HttpError(400, "A School Admin cannot be assigned as Teacher or another job category.");
      }
      if (hasAccountant && jobType !== "ACCOUNTANT") {
        throw new HttpError(400, "An Accountant cannot be assigned as Teacher or School Admin.");
      }
      if (hasStaff && jobType !== "STAFF") {
        throw new HttpError(400, "A Staff member cannot be assigned as Teacher or School Admin.");
      }

      if (jobType === "ADMIN") {
        if (hasAdmin) throw new HttpError(400, "This employee already has an active School Admin profile.");
        const record = await prisma.schoolAdmin.findFirst({
          where: { OR: [{ id: jobIdentityId }, { publicId: jobIdentityId }, { userId: jobIdentityId }] },
        });
        if (!record) throw new HttpError(404, "Selected School Admin identity was not found.");
        await prisma.schoolAdmin.update({
          where: { id: record.id },
          data: { employeeId },
        });
      } else if (jobType === "TEACHER") {
        if (hasTeacher) throw new HttpError(400, "This employee already has an active Teacher profile.");
        const record = await prisma.teacher.findFirst({
          where: { OR: [{ id: jobIdentityId }, { publicId: jobIdentityId }, { userId: jobIdentityId }] },
        });
        if (!record) throw new HttpError(404, "Selected Teacher identity was not found.");
        await prisma.teacher.update({
          where: { id: record.id },
          data: { employeeId },
        });
      } else if (jobType === "ACCOUNTANT") {
        if (hasAccountant) throw new HttpError(400, "This employee already has an active Accountant profile.");
        const record = await prisma.accountant.findFirst({
          where: { OR: [{ id: jobIdentityId }, { publicId: jobIdentityId }, { userId: jobIdentityId }] },
        });
        if (!record) throw new HttpError(404, "Selected Accountant identity was not found.");
        await prisma.accountant.update({
          where: { id: record.id },
          data: { employeeId },
        });
      } else if (jobType === "STAFF") {
        if (hasStaff) throw new HttpError(400, "This employee already has an active Staff profile.");
        const record = await prisma.staffMember.findFirst({
          where: { OR: [{ id: jobIdentityId }, { publicId: jobIdentityId }, { userId: jobIdentityId }] },
        });
        if (!record) throw new HttpError(404, "Selected Staff member identity was not found.");
        await prisma.staffMember.update({
          where: { id: record.id },
          data: { employeeId },
        });
      }

      await writeAudit({
        schoolId: "ORGANIZATION_WIDE",
        actorUserId: req.authUser!.id,
        action: "EMPLOYEE_JOB_LINK",
        entityType: "Employee",
        entityId: employeeId,
        summary: `Linked ${jobType} job (${jobIdentityId}) to Employee ${emp.firstName} ${emp.lastName}`,
      });

      res.json({ ok: true });
    } catch (error) {
      next(error);
    }
  }
);

// Assign branches to Teacher (appears immediately in that school's teacher list)
employeeManagementRouter.post(
  "/superadmin/teachers/assign-branches",
  requireAuth,
  requireRole("SUPER_ADMIN"),
  async (req, res, next) => {
    try {
      const schema = z.object({
        teacherId: z.string().min(1),
        schoolIds: z.array(z.string().min(1)),
      });
      const body = schema.safeParse(req.body);
      if (!body.success) throw new HttpError(400, "Teacher ID and school IDs are required.");

      const { teacherId, schoolIds } = body.data;
      const teacher = await prisma.teacher.findUnique({
        where: { id: teacherId },
        include: { user: true, schools: true },
      });
      if (!teacher) throw new HttpError(404, "Teacher not found.");

      const schools = await prisma.school.findMany({
        where: { id: { in: schoolIds } },
      });
      if (schools.length !== schoolIds.length) {
        throw new HttpError(400, "One or more selected school branches could not be found.");
      }

      await prisma.$transaction(async (tx) => {
        // Activate/create TeacherSchool for selected schools
        for (const sId of schoolIds) {
          await tx.teacherSchool.upsert({
            where: { teacherId_schoolId: { teacherId: teacher.id, schoolId: sId } },
            update: { status: "ACTIVE", deactivatedAt: null, deactivatedByUserId: null },
            create: { teacherId: teacher.id, schoolId: sId, status: "ACTIVE" },
          });
        }

        // Deactivate unselected schools
        await tx.teacherSchool.updateMany({
          where: { teacherId: teacher.id, schoolId: { notIn: schoolIds } },
          data: { status: "INACTIVE", deactivatedAt: new Date(), deactivatedByUserId: req.authUser!.id },
        });

        if (schoolIds.length > 0) {
          await tx.user.update({
            where: { id: teacher.userId },
            data: { schoolId: schoolIds[0] },
          });
        }
      });

      await writeAudit({
        schoolId: schoolIds[0] || "ORGANIZATION_WIDE",
        actorUserId: req.authUser!.id,
        action: "TEACHER_BRANCHES_ASSIGNED",
        entityType: "Teacher",
        entityId: teacher.id,
        summary: `Assigned Teacher ${teacher.publicId} (${teacher.user.firstName} ${teacher.user.lastName}) to ${schoolIds.length} branch(es): ${schools.map((s) => s.name).join(", ")}`,
      });

      res.json({ ok: true, assignedBranchesCount: schoolIds.length });
    } catch (error) {
      next(error);
    }
  }
);

// Assign branches to Staff (appears immediately in that school's staff list)
employeeManagementRouter.post(
  "/superadmin/staff/assign-branches",
  requireAuth,
  requireRole("SUPER_ADMIN"),
  async (req, res, next) => {
    try {
      const schema = z.object({
        staffMemberId: z.string().min(1),
        schoolIds: z.array(z.string().min(1)),
      });
      const body = schema.safeParse(req.body);
      if (!body.success) throw new HttpError(400, "Staff member ID and school IDs are required.");

      const { staffMemberId, schoolIds } = body.data;
      const staff = await prisma.staffMember.findUnique({
        where: { id: staffMemberId },
        include: { user: true, employments: true },
      });
      if (!staff) throw new HttpError(404, "Staff member not found.");

      const schools = await prisma.school.findMany({
        where: { id: { in: schoolIds } },
      });
      if (schools.length !== schoolIds.length) {
        throw new HttpError(400, "One or more selected school branches could not be found.");
      }

      await prisma.$transaction(async (tx) => {
        for (const sId of schoolIds) {
          await tx.staffEmployment.upsert({
            where: { staffMemberId_schoolId: { staffMemberId: staff.id, schoolId: sId } },
            update: { status: "ACTIVE", deactivatedAt: null, deactivatedByUserId: null },
            create: { staffMemberId: staff.id, schoolId: sId, status: "ACTIVE", designation: staff.designation || "Staff Member" },
          });
        }

        await tx.staffEmployment.updateMany({
          where: { staffMemberId: staff.id, schoolId: { notIn: schoolIds } },
          data: { status: "INACTIVE", deactivatedAt: new Date(), deactivatedByUserId: req.authUser!.id },
        });

        if (schoolIds.length > 0) {
          await tx.staffMember.update({
            where: { id: staff.id },
            data: { schoolId: schoolIds[0] },
          });
          if (staff.userId) {
            await tx.user.update({
              where: { id: staff.userId },
              data: { schoolId: schoolIds[0] },
            });
          }
        }
      });

      await writeAudit({
        schoolId: schoolIds[0] || "ORGANIZATION_WIDE",
        actorUserId: req.authUser!.id,
        action: "STAFF_BRANCHES_ASSIGNED",
        entityType: "StaffMember",
        entityId: staff.id,
        summary: `Assigned Staff ${staff.publicId} (${staff.firstName} ${staff.lastName}) to ${schoolIds.length} branch(es): ${schools.map((s) => s.name).join(", ")}`,
      });

      res.json({ ok: true, assignedBranchesCount: schoolIds.length });
    } catch (error) {
      next(error);
    }
  }
);

// Unified branch assignment for Employee profile (automatically handles Admin 1:1, Teacher multi, Staff multi, Accountant multi)
employeeManagementRouter.post(
  "/superadmin/employees/:id/assign-branches",
  requireAuth,
  requireRole("SUPER_ADMIN"),
  async (req, res, next) => {
    try {
      const employeeId = String(req.params.id);
      const schema = z.object({
        schoolIds: z.array(z.string().min(1)).min(1),
      });
      const body = schema.safeParse(req.body);
      if (!body.success) throw new HttpError(400, "Fadlan dooro ugu yaraan hal laamood (Select at least one branch).");

      const emp = await prisma.employee.findUnique({
        where: { id: employeeId },
        include: {
          schoolAdmins: { include: { branches: true } },
          teachers: { include: { schools: true } },
          accountants: { include: { branches: true } },
          staffMembers: { include: { employments: true } },
        },
      });
      if (!emp) throw new HttpError(404, "Employee not found.");

      const { schoolIds } = body.data;

      // 1. If Admin: Enforce strict 1:1 rule
      if (emp.schoolAdmins.length > 0) {
        const admin = emp.schoolAdmins[0];
        const targetSchoolId = schoolIds[0];

        const otherActive = await prisma.adminSchool.findFirst({
          where: {
            schoolId: targetSchoolId,
            status: "ACTIVE",
            adminId: { not: admin.id },
          },
          include: { admin: true, school: true },
        });
        if (otherActive) {
          throw new HttpError(
            400,
            `Campus "${otherActive.school.name}" is already actively managed by Admin ${otherActive.admin.publicId}. Under the Strict 1:1 rule, each branch campus can have at most one active School Admin.`
          );
        }

        await prisma.$transaction(async (tx) => {
          await tx.adminSchool.updateMany({
            where: { adminId: admin.id, status: "ACTIVE" },
            data: { status: "INACTIVE", deactivatedAt: new Date(), deactivatedByUserId: req.authUser!.id },
          });

          const existingAssoc = await tx.adminSchool.findFirst({
            where: { adminId: admin.id, schoolId: targetSchoolId },
          });
          if (existingAssoc) {
            await tx.adminSchool.update({
              where: { id: existingAssoc.id },
              data: { status: "ACTIVE", deactivatedAt: null, deactivatedByUserId: null, assignedAt: new Date(), assignedByUserId: req.authUser!.id },
            });
          } else {
            await tx.adminSchool.create({
              data: { adminId: admin.id, schoolId: targetSchoolId, status: "ACTIVE", assignedByUserId: req.authUser!.id },
            });
          }

          await tx.schoolAdmin.update({
            where: { id: admin.id },
            data: { status: "ACTIVE" },
          });

          await tx.user.update({
            where: { id: admin.userId },
            data: { schoolId: targetSchoolId },
          });
        });

        res.json({ ok: true, jobType: "ADMIN", assignedBranchesCount: 1 });
        return;
      }

      // 2. If Teacher: Multi-branch support
      if (emp.teachers.length > 0) {
        const teacher = emp.teachers[0];
        await prisma.$transaction(async (tx) => {
          for (const sId of schoolIds) {
            await tx.teacherSchool.upsert({
              where: { teacherId_schoolId: { teacherId: teacher.id, schoolId: sId } },
              update: { status: "ACTIVE", deactivatedAt: null },
              create: { teacherId: teacher.id, schoolId: sId, status: "ACTIVE" },
            });
          }
          await tx.teacherSchool.updateMany({
            where: { teacherId: teacher.id, schoolId: { notIn: schoolIds } },
            data: { status: "INACTIVE", deactivatedAt: new Date(), deactivatedByUserId: req.authUser!.id },
          });
          if (schoolIds.length > 0) {
            await tx.user.update({
              where: { id: teacher.userId },
              data: { schoolId: schoolIds[0] },
            });
          }
        });

        res.json({ ok: true, jobType: "TEACHER", assignedBranchesCount: schoolIds.length });
        return;
      }

      // 3. If Staff: Multi-branch support
      if (emp.staffMembers.length > 0) {
        const staff = emp.staffMembers[0];
        await prisma.$transaction(async (tx) => {
          for (const sId of schoolIds) {
            await tx.staffEmployment.upsert({
              where: { staffMemberId_schoolId: { staffMemberId: staff.id, schoolId: sId } },
              update: { status: "ACTIVE", deactivatedAt: null },
              create: { staffMemberId: staff.id, schoolId: sId, status: "ACTIVE", designation: staff.designation || "Staff Member" },
            });
          }
          await tx.staffEmployment.updateMany({
            where: { staffMemberId: staff.id, schoolId: { notIn: schoolIds } },
            data: { status: "INACTIVE", deactivatedAt: new Date(), deactivatedByUserId: req.authUser!.id },
          });
          if (schoolIds.length > 0) {
            await tx.staffMember.update({
              where: { id: staff.id },
              data: { schoolId: schoolIds[0] },
            });
            if (staff.userId) {
              await tx.user.update({
                where: { id: staff.userId },
                data: { schoolId: schoolIds[0] },
              });
            }
          }
        });

        res.json({ ok: true, jobType: "STAFF", assignedBranchesCount: schoolIds.length });
        return;
      }

      // 4. If Accountant: Multi-branch support
      if (emp.accountants.length > 0) {
        const acc = emp.accountants[0];
        await prisma.$transaction(async (tx) => {
          for (const sId of schoolIds) {
            await tx.accountantSchool.upsert({
              where: { accountantId_schoolId: { accountantId: acc.id, schoolId: sId } },
              update: { status: "ACTIVE", deactivatedAt: null },
              create: { accountantId: acc.id, schoolId: sId, status: "ACTIVE" },
            });
          }
          await tx.accountantSchool.updateMany({
            where: { accountantId: acc.id, schoolId: { notIn: schoolIds } },
            data: { status: "INACTIVE", deactivatedAt: new Date(), deactivatedByUserId: req.authUser!.id },
          });
          if (schoolIds.length > 0) {
            await tx.user.update({
              where: { id: acc.userId },
              data: { schoolId: schoolIds[0] },
            });
          }
        });

        res.json({ ok: true, jobType: "ACCOUNTANT", assignedBranchesCount: schoolIds.length });
        return;
      }

      throw new HttpError(400, "This employee does not have a linked job role yet. Please assign a role and branch campus first.");
    } catch (error) {
      next(error);
    }
  }
);

// One-step: Assign Role & Branch to an unassigned Employee
employeeManagementRouter.post(
  "/superadmin/employees/:id/assign-role-and-branches",
  requireAuth,
  requireRole("SUPER_ADMIN"),
  async (req, res, next) => {
    try {
      const employeeId = String(req.params.id);
      const schema = z.object({
        jobType: z.enum(["ADMIN", "TEACHER", "ACCOUNTANT", "STAFF"]),
        schoolIds: z.array(z.string().min(1)).min(1),
        designation: z.string().optional().nullable(),
      });
      const body = schema.safeParse(req.body);
      if (!body.success) throw new HttpError(400, "Please select a job role and at least one branch campus.");

      const emp = await prisma.employee.findUnique({
        where: { id: employeeId },
        include: {
          schoolAdmins: true,
          teachers: true,
          accountants: true,
          staffMembers: true,
        },
      });
      if (!emp) throw new HttpError(404, "Employee not found.");

      const { jobType, schoolIds, designation } = body.data;

      // Role Exclusivity Check
      const hasAdmin = emp.schoolAdmins.length > 0;
      const hasTeacher = emp.teachers.length > 0;
      const hasAccountant = emp.accountants.length > 0;
      const hasStaff = emp.staffMembers.length > 0;

      if ((hasAdmin || hasTeacher || hasAccountant || hasStaff)) {
        throw new HttpError(400, "This employee already has a linked job identity. A teacher or employee cannot hold multiple conflicting job roles.");
      }

      // Check schools
      const schools = await prisma.school.findMany({
        where: { id: { in: schoolIds } },
      });
      if (schools.length !== schoolIds.length) {
        throw new HttpError(400, "One or more selected school branches could not be found.");
      }

      const defaultOrgId = await getOrgId(req);
      const orgId = schools[0]?.organizationId || defaultOrgId;

      let generatedPublicId = "";

      if (jobType === "TEACHER") {
        await prisma.$transaction(async (tx) => {
          const publicId = await nextTeacherPublicId(tx, orgId);
          generatedPublicId = publicId;

          const emailCandidate = (emp.email?.trim() || `${publicId.toLowerCase()}@ilays.school`).toLowerCase();
          let user = await tx.user.findUnique({ where: { email: emailCandidate } });
          if (!user) {
            user = await tx.user.create({
              data: {
                schoolId: schoolIds[0],
                role: "TEACHER",
                firstName: emp.firstName,
                lastName: emp.lastName,
                email: emailCandidate,
                phone: emp.phone,
                status: "INVITED",
              },
            });
          }

          const teacher = await tx.teacher.create({
            data: {
              organizationId: orgId,
              userId: user.id,
              publicId,
              phone: emp.phone,
              employeeId: emp.id,
              isActive: true,
            },
          });

          for (const sId of schoolIds) {
            await tx.teacherSchool.create({
              data: { teacherId: teacher.id, schoolId: sId, status: "ACTIVE" },
            });
          }
        });
      } else if (jobType === "STAFF") {
        await prisma.$transaction(async (tx) => {
          const publicId = await nextStaffPublicId(tx, orgId);
          generatedPublicId = publicId;

          const staff = await tx.staffMember.create({
            data: {
              organizationId: orgId,
              schoolId: schoolIds[0],
              publicId,
              firstName: emp.firstName,
              lastName: emp.lastName,
              phone: emp.phone,
              email: emp.email || null,
              designation: designation?.trim() || "Staff Member",
              employeeId: emp.id,
              isActive: true,
            },
          });

          for (const sId of schoolIds) {
            await tx.staffEmployment.create({
              data: {
                staffMemberId: staff.id,
                schoolId: sId,
                status: "ACTIVE",
                designation: designation?.trim() || "Staff Member",
              },
            });
          }
        });
      } else if (jobType === "ACCOUNTANT") {
        await prisma.$transaction(async (tx) => {
          const publicId = await nextAccountantPublicId(tx, orgId);
          generatedPublicId = publicId;

          const emailCandidate = (emp.email?.trim() || `${publicId.toLowerCase()}@ilays.school`).toLowerCase();
          let user = await tx.user.findUnique({ where: { email: emailCandidate } });
          if (!user) {
            user = await tx.user.create({
              data: {
                schoolId: schoolIds[0],
                role: "ACCOUNTANT",
                firstName: emp.firstName,
                lastName: emp.lastName,
                email: emailCandidate,
                phone: emp.phone,
                status: "INVITED",
              },
            });
          }

          const accountant = await tx.accountant.create({
            data: {
              organizationId: orgId,
              userId: user.id,
              publicId,
              phone: emp.phone,
              employeeId: emp.id,
              status: "ACTIVE",
            },
          });

          for (const sId of schoolIds) {
            await tx.accountantSchool.create({
              data: { accountantId: accountant.id, schoolId: sId, status: "ACTIVE" },
            });
          }
        });
      } else if (jobType === "ADMIN") {
        // Enforce Strict 1:1 rule
        const targetSchoolId = schoolIds[0];
        const existingAdmin = await prisma.adminSchool.findFirst({
          where: { schoolId: targetSchoolId, status: "ACTIVE" },
          include: { admin: true, school: true },
        });
        if (existingAdmin) {
          throw new HttpError(
            400,
            `Campus "${existingAdmin.school.name}" is already actively managed by Admin ${existingAdmin.admin.publicId}. Under the Strict 1:1 rule, each branch campus can have at most one active School Admin.`
          );
        }

        await prisma.$transaction(async (tx) => {
          const publicId = await nextAdminPublicId(tx, orgId);
          generatedPublicId = publicId;

          const emailCandidate = (emp.email?.trim() || `${publicId.toLowerCase()}@ilays.school`).toLowerCase();
          let user = await tx.user.findUnique({ where: { email: emailCandidate } });
          if (!user) {
            user = await tx.user.create({
              data: {
                schoolId: targetSchoolId,
                role: "SCHOOL_ADMIN",
                firstName: emp.firstName,
                lastName: emp.lastName,
                email: emailCandidate,
                phone: emp.phone,
                status: "INVITED",
              },
            });
          }

          const admin = await tx.schoolAdmin.create({
            data: {
              organizationId: orgId,
              userId: user.id,
              publicId,
              employeeId: emp.id,
              status: "ACTIVE",
            },
          });

          await tx.adminSchool.create({
            data: {
              adminId: admin.id,
              schoolId: targetSchoolId,
              status: "ACTIVE",
              assignedByUserId: req.authUser!.id,
            },
          });
        });
      }

      await writeAudit({
        schoolId: schoolIds[0] || "ORGANIZATION_WIDE",
        actorUserId: req.authUser!.id,
        action: "EMPLOYEE_ROLE_AND_BRANCH_ASSIGNED",
        entityType: "Employee",
        entityId: emp.id,
        summary: `Assigned role ${jobType} (${generatedPublicId}) and ${schoolIds.length} branch(es) to Employee ${emp.firstName} ${emp.lastName}`,
      });

      res.status(201).json({ ok: true, jobType, publicId: generatedPublicId, branchesCount: schoolIds.length });
    } catch (error) {
      next(error);
    }
  }
);

// ============================================================================
// 2. SCHOOL ADMIN MANAGEMENT (ADM-XXXXX, MULTI-BRANCH, REPLACE WORKFLOW)
// ============================================================================

const createAdminSchema = z.object({
  firstName: z.string().trim().min(2).max(80),
  middleName: z.string().trim().max(80).optional().nullable(),
  lastName: z.string().trim().min(2).max(80),
  email: z.string().email(),
  phone: z.string().trim().min(5).max(30),
  dateOfBirth: z.string().optional().nullable(),
  nationalId: z.string().trim().max(50).optional().nullable(),
  address: z.string().trim().max(250).optional().nullable(),
  appointmentDate: z.string().optional().nullable(),
  joinedAt: z.string().optional().nullable(),
  photoUrl: z.string().optional().nullable(),
  description: z.string().trim().max(1000).optional().nullable(),
  schoolId: z.string().optional().nullable(),
  schoolIds: z.array(z.string().min(1)).optional().default([]),
  employeeId: z.string().optional().nullable(),
});

function computeAdminLifecycle(admin: {
  status: string;
  closedAt: Date | null;
  user: { status: string; passwordHash?: string | null };
  branches: Array<{ status: string }>;
}) {
  if (admin.status === "DISABLED" || admin.user.status === "DISABLED") {
    return "SUSPENDED";
  }
  if (admin.closedAt) {
    return "TERMINATED";
  }
  const hasActiveBranch = admin.branches.some((b) => b.status === "ACTIVE");
  if (!hasActiveBranch) {
    return "UNASSIGNED";
  }
  if (admin.user.status === "INVITED" || !admin.user.passwordHash) {
    return "INVITATION_PENDING";
  }
  return "ACTIVE";
}

// List all school admins
employeeManagementRouter.get(
  "/superadmin/admins",
  requireAuth,
  requireRole("SUPER_ADMIN"),
  async (req, res, next) => {
    try {
      const q = String(req.query.q || "").trim().toLowerCase();
      const statusFilter = String(req.query.status || "").toUpperCase();

      const admins = await prisma.schoolAdmin.findMany({
        include: {
          user: true,
          employee: true,
          branches: {
            include: { school: { select: { id: true, publicId: true, name: true, code: true } } },
            orderBy: { assignedAt: "desc" },
          },
        },
        orderBy: { publicId: "asc" },
      });

      const mapped = admins.map((a) => {
        const lifecycleStatus = computeAdminLifecycle(a);
        const activeBranchRecord = a.branches.find((b) => b.status === "ACTIVE") || null;

        return {
          id: a.id,
          publicId: a.publicId,
          userId: a.userId,
          employeeId: a.employeeId,
          firstName: a.user.firstName,
          middleName: a.employee?.middleName || null,
          lastName: a.user.lastName,
          name: `${a.user.firstName} ${a.user.lastName}`,
          email: a.user.email,
          phone: a.user.phone,
          photoUrl: a.user.photoUrl || a.employee?.photoUrl || null,
          dateOfBirth: a.employee?.dateOfBirth || null,
          nationalId: a.employee?.nationalId || null,
          address: a.employee?.address || null,
          joinedAt: a.joinedAt,
          appointmentDate: a.appointmentDate,
          description: a.description || null,
          status: a.status,
          userStatus: a.user.status,
          lifecycleStatus,
          closedAt: a.closedAt,
          closedReason: a.closedReason,
          currentBranch: activeBranchRecord
            ? {
                schoolId: activeBranchRecord.school.id,
                schoolPublicId: activeBranchRecord.school.publicId,
                schoolName: activeBranchRecord.school.name,
                code: activeBranchRecord.school.code,
                assignedAt: activeBranchRecord.assignedAt,
                status: activeBranchRecord.status,
              }
            : null,
          branches: a.branches
            .filter((b) => b.status === "ACTIVE")
            .map((b) => ({
              schoolId: b.school.id,
              schoolPublicId: b.school.publicId,
              schoolName: b.school.name,
              code: b.school.code,
              assignedAt: b.assignedAt,
              status: b.status,
            })),
          branchesCount: a.branches.filter((b) => b.status === "ACTIVE").length,
          createdAt: a.createdAt,
        };
      });

      const filtered = mapped.filter((a) => {
        if (statusFilter && statusFilter !== "ALL") {
          if (a.lifecycleStatus !== statusFilter) return false;
        }
        if (q) {
          const text = `${a.name} ${a.publicId} ${a.email} ${a.phone || ""} ${a.currentBranch?.schoolName || ""} ${a.currentBranch?.schoolPublicId || ""}`.toLowerCase();
          return text.includes(q);
        }
        return true;
      });

      res.json(filtered);
    } catch (error) {
      next(error);
    }
  }
);

// Get Eligible Unassigned School Admins (for Branch assignment dropdowns)
employeeManagementRouter.get(
  "/superadmin/admins/eligible",
  requireAuth,
  requireRole("SUPER_ADMIN"),
  async (_req, res, next) => {
    try {
      const admins = await prisma.schoolAdmin.findMany({
        where: {
          status: "ACTIVE",
          closedAt: null,
          user: { status: { not: "DISABLED" } },
        },
        include: {
          user: true,
          employee: true,
          branches: { where: { status: "ACTIVE" } },
        },
        orderBy: { publicId: "asc" },
      });

      // Filter to strictly those with 0 active branches
      const eligible = admins
        .filter((a) => a.branches.length === 0)
        .map((a) => ({
          id: a.id,
          publicId: a.publicId,
          name: `${a.user.firstName} ${a.user.lastName}`,
          email: a.user.email,
          phone: a.user.phone,
          photoUrl: a.user.photoUrl || a.employee?.photoUrl || null,
          joinedAt: a.joinedAt,
          appointmentDate: a.appointmentDate,
        }));

      res.json(eligible);
    } catch (error) {
      next(error);
    }
  }
);

// Create new School Admin (ADM-XXXXX)
employeeManagementRouter.post(
  "/superadmin/admins",
  requireAuth,
  requireRole("SUPER_ADMIN"),
  async (req, res, next) => {
    try {
      const orgId = await getOrgId();
      const body = createAdminSchema.safeParse(req.body);
      if (!body.success) throw new HttpError(400, "Valid admin details are required.");

      const email = body.data.email.toLowerCase().trim();
      const existingUser = await prisma.user.findUnique({ where: { email } });
      if (existingUser) {
        throw new HttpError(409, "This email is already in use by another account.");
      }

      // Check single schoolId (or first from schoolIds)
      const targetSchoolId = body.data.schoolId?.trim() || (body.data.schoolIds && body.data.schoolIds.length > 0 ? body.data.schoolIds[0] : null);
      let setPasswordPath: string | null = null;

      const created = await prisma.$transaction(async (tx) => {
        if (targetSchoolId) {
          const school = await tx.school.findUnique({ where: { id: targetSchoolId } });
          if (!school) throw new HttpError(404, "Target branch not found.");
          const activeBranchAdmin = await tx.adminSchool.findFirst({
            where: { schoolId: targetSchoolId, status: "ACTIVE" },
          });
          if (activeBranchAdmin) {
            throw new HttpError(400, "The selected branch already has an active School Admin.");
          }
        }

        const publicId = await nextAdminPublicId(tx, orgId);

        let employeeId = body.data.employeeId;
        if (employeeId) {
          const existingEmp = await tx.employee.findFirst({
            where: { id: employeeId, organizationId: orgId },
          });
          if (!existingEmp) throw new HttpError(404, "Selected Global Employee profile not found.");
        } else {
          const emp = await tx.employee.create({
            data: {
              organizationId: orgId,
              firstName: body.data.firstName,
              middleName: body.data.middleName || null,
              lastName: body.data.lastName,
              phone: body.data.phone,
              email,
              dateOfBirth: body.data.dateOfBirth ? new Date(body.data.dateOfBirth) : null,
              nationalId: body.data.nationalId || null,
              address: body.data.address || null,
              photoUrl: body.data.photoUrl || null,
              status: "ACTIVE",
            },
          });
          employeeId = emp.id;
        }

        const user = await tx.user.create({
          data: {
            email,
            role: "SCHOOL_ADMIN",
            status: "INVITED",
            firstName: body.data.firstName,
            lastName: `${body.data.middleName ? body.data.middleName + " " : ""}${body.data.lastName}`.trim(),
            phone: body.data.phone,
            photoUrl: body.data.photoUrl || null,
            schoolId: targetSchoolId,
            isDemo: false,
          },
        });

        const admin = await tx.schoolAdmin.create({
          data: {
            publicId,
            userId: user.id,
            organizationId: orgId,
            employeeId,
            status: "ACTIVE",
            description: body.data.description || null,
            joinedAt: body.data.joinedAt ? new Date(body.data.joinedAt) : new Date(),
            appointmentDate: body.data.appointmentDate ? new Date(body.data.appointmentDate) : null,
          },
        });

        if (targetSchoolId) {
          await tx.adminSchool.create({
            data: {
              adminId: admin.id,
              schoolId: targetSchoolId,
              status: "ACTIVE",
              assignedAt: new Date(),
              assignedByUserId: req.authUser!.id,
            },
          });
        }

        return { admin, user };
      });

      if (targetSchoolId) {
        setPasswordPath = await issueSetPasswordLink(created.user.id);
      }

      await writeAudit({
        schoolId: targetSchoolId || "ORGANIZATION_WIDE",
        actorUserId: req.authUser!.id,
        action: "SCHOOL_ADMIN_CREATE",
        entityType: "SchoolAdmin",
        entityId: created.admin.id,
        summary: targetSchoolId
          ? `Created School Admin ${created.admin.publicId} (${created.user.email}) assigned to branch ${targetSchoolId}`
          : `Created School Admin account ${created.admin.publicId} (${created.user.email}) in UNASSIGNED state`,
      });

      res.status(201).json({
        id: created.admin.id,
        publicId: created.admin.publicId,
        email: created.user.email,
        name: `${created.user.firstName} ${created.user.lastName}`,
        lifecycleStatus: targetSchoolId ? "INVITATION_PENDING" : "UNASSIGNED",
        setPasswordPath,
      });
    } catch (error) {
      next(error);
    }
  }
);

// Assign existing School Admin to another branch (Select Existing Admin)
employeeManagementRouter.post(
  "/superadmin/admins/assign-existing",
  requireAuth,
  requireRole("SUPER_ADMIN"),
  async (req, res, next) => {
    try {
      const schema = z.object({
        adminId: z.string().min(1),
        schoolId: z.string().optional(),
        schoolIds: z.array(z.string()).optional(),
      });
      const body = schema.safeParse(req.body);
      const targetSchoolIds = body.success
        ? (body.data.schoolIds && body.data.schoolIds.length > 0
            ? body.data.schoolIds
            : body.data.schoolId
            ? [body.data.schoolId]
            : [])
        : [];
      if (!body.success || targetSchoolIds.length === 0) {
        throw new HttpError(400, "Admin ID and at least one School ID are required.");
      }

      const admin = await prisma.schoolAdmin.findUnique({
        where: { id: body.data.adminId },
        include: { user: true, branches: { where: { status: "ACTIVE" } } },
      });
      if (!admin) throw new HttpError(404, "School Admin not found.");
      if (admin.branches.length > 0) {
        throw new HttpError(400, `Admin ${admin.publicId} is already actively assigned to another branch.`);
      }

      const sId = targetSchoolIds[0];
      const activeBranchAdmin = await prisma.adminSchool.findFirst({
        where: { schoolId: sId, status: "ACTIVE" },
      });
      if (activeBranchAdmin) {
        throw new HttpError(400, "The selected branch already has an active School Admin.");
      }

      await prisma.adminSchool.create({
        data: {
          adminId: admin.id,
          schoolId: sId,
          status: "ACTIVE",
          assignedAt: new Date(),
          assignedByUserId: req.authUser!.id,
        },
      });

      await prisma.user.update({
        where: { id: admin.userId },
        data: { schoolId: sId },
      });

      await writeAudit({
        schoolId: targetSchoolIds[0],
        actorUserId: req.authUser!.id,
        action: "SCHOOL_ADMIN_ASSIGN_BRANCH",
        entityType: "SchoolAdmin",
        entityId: admin.id,
        summary: `Assigned School Admin ${admin.publicId} (${admin.user.email}) to branch(es): ${targetSchoolIds.join(", ")}`,
      });

      const updated = await prisma.schoolAdmin.findUnique({
        where: { id: admin.id },
        include: { branches: { include: { school: true } } },
      });

      const setPasswordPath = await issueSetPasswordLink(admin.userId);

      res.json({
        ok: true,
        admin: updated,
        email: admin.user.email,
        name: `${admin.user.firstName} ${admin.user.lastName}`,
        publicId: admin.publicId,
        setPasswordPath,
      });
    } catch (error) {
      next(error);
    }
  }
);

// GENERATE SHAREABLE INVITE / PASSWORD LINK FOR SCHOOL ADMIN
employeeManagementRouter.post(
  "/superadmin/admins/:id/invite-link",
  requireAuth,
  requireRole("SUPER_ADMIN"),
  async (req, res, next) => {
    try {
      const adminId = String(req.params.id);
      const admin = await prisma.schoolAdmin.findUnique({
        where: { id: adminId },
        include: { user: true, branches: { where: { status: "ACTIVE" } } },
      });
      if (!admin) throw new HttpError(404, "School Admin not found.");
      if (admin.branches.length === 0) {
        throw new HttpError(400, "Assign a branch to this School Admin before issuing a portal link.");
      }
      await prisma.refreshToken.updateMany({
        where: { userId: admin.userId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      const setPasswordPath = await issueSetPasswordLink(admin.userId);
      res.json({
        email: admin.user.email,
        name: `${admin.user.firstName} ${admin.user.lastName}`,
        publicId: admin.publicId,
        setPasswordPath,
      });
    } catch (err) {
      next(err);
    }
  }
);

// REPLACE SCHOOL ADMIN WORKFLOW
employeeManagementRouter.post(
  "/superadmin/schools/:schoolId/admins/replace",
  requireAuth,
  requireRole("SUPER_ADMIN"),
  async (req, res, next) => {
    try {
      const schoolId = String(req.params.schoolId);
      const schema = z.object({
        formerAdminId: z.string().min(1),
        closeReason: z.string().trim().min(3),
        newAdmin: createAdminSchema.omit({ schoolIds: true }),
      });
      const body = schema.safeParse(req.body);
      if (!body.success) throw new HttpError(400, "Former admin ID, close reason, and new admin details are required.");

      const school = await prisma.school.findUnique({ where: { id: schoolId } });
      if (!school) throw new HttpError(404, "Branch not found.");

      const former = await prisma.schoolAdmin.findUnique({
        where: { id: body.data.formerAdminId },
        include: { user: true, branches: true },
      });
      if (!former) throw new HttpError(404, "Former School Admin not found.");

      const orgId = school.organizationId;
      const newEmail = body.data.newAdmin.email.toLowerCase().trim();
      if (await prisma.user.findUnique({ where: { email: newEmail } })) {
        throw new HttpError(409, "New admin email is already in use by another account.");
      }

      const invite = newRefreshToken();

      const result = await prisma.$transaction(async (tx) => {
        // 1. Close former admin's assignment to this branch
        await tx.adminSchool.updateMany({
          where: { adminId: former.id, schoolId },
          data: {
            status: "INACTIVE",
            deactivatedAt: new Date(),
            deactivationReason: body.data.closeReason,
            deactivatedByUserId: req.authUser!.id,
          },
        });

        // If former admin has no other active branches, deactivate admin account status
        const otherActiveBranches = await tx.adminSchool.count({
          where: { adminId: former.id, schoolId: { not: schoolId }, status: "ACTIVE" },
        });
        if (otherActiveBranches === 0) {
          await tx.schoolAdmin.update({
            where: { id: former.id },
            data: {
              status: "DISABLED",
              closedAt: new Date(),
              closedReason: body.data.closeReason,
            },
          });
          await tx.user.update({
            where: { id: former.userId },
            data: { status: "DISABLED" },
          });
        }

        // 2. Create replacement Admin with new ADM-XXXXX
        const publicId = await nextAdminPublicId(tx, orgId);

        let employeeId = body.data.newAdmin.employeeId;
        if (!employeeId) {
          const emp = await tx.employee.create({
            data: {
              organizationId: orgId,
              firstName: body.data.newAdmin.firstName,
              middleName: body.data.newAdmin.middleName || null,
              lastName: body.data.newAdmin.lastName,
              phone: body.data.newAdmin.phone,
              email: newEmail,
              status: "ACTIVE",
            },
          });
          employeeId = emp.id;
        }

        const newUser = await tx.user.create({
          data: {
            email: newEmail,
            role: "SCHOOL_ADMIN",
            status: "INVITED",
            firstName: body.data.newAdmin.firstName,
            lastName: `${body.data.newAdmin.middleName ? body.data.newAdmin.middleName + " " : ""}${body.data.newAdmin.lastName}`.trim(),
            phone: body.data.newAdmin.phone,
            schoolId,
            isDemo: false,
          },
        });

        await tx.inviteToken.create({
          data: {
            userId: newUser.id,
            tokenHash: invite.tokenHash,
            expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
          },
        });

        const newAdminRecord = await tx.schoolAdmin.create({
          data: {
            publicId,
            userId: newUser.id,
            organizationId: orgId,
            employeeId,
            status: "ACTIVE",
          },
        });

        await tx.adminSchool.create({
          data: {
            adminId: newAdminRecord.id,
            schoolId,
            status: "ACTIVE",
          },
        });

        return { newAdminRecord, newUser, inviteToken: invite.token };
      });

      await writeAudit({
        schoolId,
        actorUserId: req.authUser!.id,
        action: "SCHOOL_ADMIN_REPLACE",
        entityType: "SchoolAdmin",
        entityId: result.newAdminRecord.id,
        summary: `Replaced Admin ${former.publicId} with ${result.newAdminRecord.publicId} (${newEmail}) at ${school.name}. Reason: ${body.data.closeReason}`,
      });

      res.status(201).json({
        ok: true,
        formerAdminId: former.id,
        newAdminId: result.newAdminRecord.id,
        newAdminPublicId: result.newAdminRecord.publicId,
        newAdminEmail: result.newUser.email,
        setPasswordPath: `/set-password/${result.inviteToken}`,
      });
    } catch (error) {
      next(error);
    }
  }
);

// View Single School Admin Profile with Details, Assignments, and Audit History
employeeManagementRouter.get(
  "/superadmin/admins/:id",
  requireAuth,
  requireRole("SUPER_ADMIN"),
  async (req, res, next) => {
    try {
      const id = String(req.params.id);
      const admin = await prisma.schoolAdmin.findUnique({
        where: { id },
        include: {
          user: true,
          employee: true,
          branches: {
            include: {
              school: { select: { id: true, publicId: true, name: true, code: true, type: true, address: true } },
              assignedBy: { select: { id: true, firstName: true, lastName: true, email: true } },
              deactivatedBy: { select: { id: true, firstName: true, lastName: true, email: true } },
            },
            orderBy: { assignedAt: "desc" },
          },
          salaryContracts: {
            where: { status: "ACTIVE" },
            include: { school: true },
          },
        },
      });
      if (!admin) throw new HttpError(404, "School Admin not found.");

      const lifecycleStatus = computeAdminLifecycle(admin);
      const activeBranch = admin.branches.find((b) => b.status === "ACTIVE") || null;

      const audits = await prisma.auditEvent.findMany({
        where: {
          OR: [
            { entityId: admin.id },
            { entityId: admin.userId },
            { summary: { contains: admin.publicId } },
          ],
        },
        orderBy: { createdAt: "desc" },
        take: 50,
      });

      res.json({
        admin: {
          ...admin,
          lifecycleStatus,
          currentBranch: activeBranch
            ? {
                schoolId: activeBranch.school.id,
                schoolPublicId: activeBranch.school.publicId,
                schoolName: activeBranch.school.name,
                code: activeBranch.school.code,
                assignedAt: activeBranch.assignedAt,
                status: activeBranch.status,
              }
            : null,
        },
        audits,
      });
    } catch (error) {
      next(error);
    }
  }
);

// Terminate School Admin
employeeManagementRouter.post(
  "/superadmin/admins/:id/terminate",
  requireAuth,
  requireRole("SUPER_ADMIN"),
  async (req, res, next) => {
    try {
      const id = String(req.params.id);
      const body = z.object({ reason: z.string().trim().min(3).max(500) }).safeParse(req.body);
      if (!body.success) throw new HttpError(400, "A valid termination reason is required.");

      const admin = await prisma.schoolAdmin.findUnique({
        where: { id },
        include: { user: true, branches: { where: { status: "ACTIVE" } } },
      });
      if (!admin) throw new HttpError(404, "School Admin not found.");

      await prisma.$transaction(async (tx) => {
        // Close all active branch assignments
        await tx.adminSchool.updateMany({
          where: { adminId: admin.id, status: "ACTIVE" },
          data: {
            status: "TERMINATED",
            deactivatedAt: new Date(),
            deactivatedByUserId: req.authUser!.id,
            deactivationReason: body.data.reason,
          },
        });

        // Deactivate Admin and User
        await tx.schoolAdmin.update({
          where: { id: admin.id },
          data: {
            status: "DISABLED",
            closedAt: new Date(),
            closedReason: body.data.reason,
          },
        });

        await tx.user.update({
          where: { id: admin.userId },
          data: {
            status: "DISABLED",
            schoolId: null,
          },
        });

        // Revoke active refresh tokens
        await tx.refreshToken.deleteMany({ where: { userId: admin.userId } });
      });

      await writeAudit({
        schoolId: "ORGANIZATION_WIDE",
        actorUserId: req.authUser!.id,
        action: "SCHOOL_ADMIN_TERMINATE",
        entityType: "SchoolAdmin",
        entityId: admin.id,
        summary: `Terminated School Admin ${admin.publicId} (${admin.user.email}): ${body.data.reason}`,
      });

      res.json({ ok: true });
    } catch (error) {
      next(error);
    }
  }
);

// Edit Permitted School Admin Information & Assigned Branch
employeeManagementRouter.patch(
  "/superadmin/admins/:id",
  requireAuth,
  requireRole("SUPER_ADMIN"),
  async (req, res, next) => {
    try {
      const id = String(req.params.id);
      const schema = z.object({
        firstName: z.string().trim().min(2).max(80).optional(),
        middleName: z.string().trim().max(80).optional().nullable(),
        lastName: z.string().trim().min(2).max(80).optional(),
        phone: z.string().trim().min(5).max(30).optional(),
        dateOfBirth: z.string().optional().nullable(),
        nationalId: z.string().trim().max(50).optional().nullable(),
        address: z.string().trim().max(250).optional().nullable(),
        photoUrl: z.string().optional().nullable(),
        description: z.string().trim().max(1000).optional().nullable(),
        status: z.enum(["ACTIVE", "DISABLED"]).optional(),
        schoolId: z.string().optional().nullable(),
      });
      const body = schema.safeParse(req.body);
      if (!body.success) throw new HttpError(400, "Valid update details are required.");

      const admin = await prisma.schoolAdmin.findUnique({
        where: { id },
        include: {
          user: true,
          employee: true,
          branches: { where: { status: "ACTIVE" } },
        },
      });
      if (!admin) throw new HttpError(404, "School Admin not found.");

      await prisma.$transaction(async (tx) => {
        // 1. Update Status & Description if provided
        if (body.data.status || body.data.description !== undefined) {
          await tx.schoolAdmin.update({
            where: { id },
            data: {
              ...(body.data.status ? { status: body.data.status } : {}),
              ...(body.data.description !== undefined ? { description: body.data.description } : {}),
            },
          });
          if (body.data.status) {
            await tx.user.update({
              where: { id: admin.userId },
              data: { status: body.data.status },
            });
          }
        }

        // 2. Update User basic names and phone
        if (
          body.data.firstName ||
          body.data.lastName ||
          body.data.phone ||
          body.data.photoUrl !== undefined
        ) {
          await tx.user.update({
            where: { id: admin.userId },
            data: {
              ...(body.data.firstName ? { firstName: body.data.firstName } : {}),
              ...(body.data.lastName ? { lastName: body.data.lastName } : {}),
              ...(body.data.phone ? { phone: body.data.phone } : {}),
              ...(body.data.photoUrl !== undefined ? { photoUrl: body.data.photoUrl } : {}),
            },
          });
        }

        // 3. Update or create Employee personal records (DOB, NIRA/National ID, Address, Middle Name)
        if (admin.employeeId) {
          await tx.employee.update({
            where: { id: admin.employeeId },
            data: {
              ...(body.data.firstName ? { firstName: body.data.firstName } : {}),
              ...(body.data.middleName !== undefined ? { middleName: body.data.middleName } : {}),
              ...(body.data.lastName ? { lastName: body.data.lastName } : {}),
              ...(body.data.phone ? { phone: body.data.phone } : {}),
              ...(body.data.dateOfBirth !== undefined
                ? { dateOfBirth: body.data.dateOfBirth ? new Date(body.data.dateOfBirth) : null }
                : {}),
              ...(body.data.nationalId !== undefined ? { nationalId: body.data.nationalId } : {}),
              ...(body.data.address !== undefined ? { address: body.data.address } : {}),
              ...(body.data.photoUrl !== undefined ? { photoUrl: body.data.photoUrl } : {}),
            },
          });
        } else if (
          body.data.dateOfBirth ||
          body.data.nationalId ||
          body.data.address ||
          body.data.middleName
        ) {
          const orgId = await getOrgId();
          const newEmp = await tx.employee.create({
            data: {
              organizationId: orgId,
              firstName: body.data.firstName || admin.user.firstName,
              middleName: body.data.middleName || null,
              lastName: body.data.lastName || admin.user.lastName,
              phone: body.data.phone || admin.user.phone || "",
              email: admin.user.email,
              dateOfBirth: body.data.dateOfBirth ? new Date(body.data.dateOfBirth) : null,
              nationalId: body.data.nationalId || null,
              address: body.data.address || null,
              photoUrl: body.data.photoUrl || admin.user.photoUrl || null,
              status: "ACTIVE",
            },
          });
          await tx.schoolAdmin.update({
            where: { id: admin.id },
            data: { employeeId: newEmp.id },
          });
        }

        // 4. Update Branch Assignment (Strict 1-Admin-to-1-Branch Rule)
        if (body.data.schoolId !== undefined) {
          const targetSchoolId = body.data.schoolId?.trim() || null;
          const currentActiveBranch = admin.branches[0] || null;

          if (targetSchoolId !== (currentActiveBranch?.schoolId || null)) {
            // Close existing active branch assignment if any
            if (currentActiveBranch) {
              await tx.adminSchool.update({
                where: { id: currentActiveBranch.id },
                data: {
                  status: "INACTIVE",
                  deactivatedAt: new Date(),
                  deactivatedByUserId: req.authUser!.id,
                  deactivationReason: targetSchoolId
                    ? "Branch re-assigned by Super Admin"
                    : "Unassigned from branch by Super Admin",
                },
              });
            }

            if (targetSchoolId) {
              // Verify target branch exists
              const targetSchool = await tx.school.findUnique({ where: { id: targetSchoolId } });
              if (!targetSchool) throw new HttpError(404, "Target branch not found.");

              // Verify target branch has no other active admin
              const otherAdmin = await tx.adminSchool.findFirst({
                where: { schoolId: targetSchoolId, status: "ACTIVE", adminId: { not: admin.id } },
              });
              if (otherAdmin) {
                throw new HttpError(400, "The selected branch already has an active School Admin.");
              }

              // Create new assignment
              await tx.adminSchool.create({
                data: {
                  adminId: admin.id,
                  schoolId: targetSchoolId,
                  status: "ACTIVE",
                  assignedByUserId: req.authUser!.id,
                },
              });

              await tx.user.update({
                where: { id: admin.userId },
                data: { schoolId: targetSchoolId },
              });
            } else {
              // Unassigned
              await tx.user.update({
                where: { id: admin.userId },
                data: { schoolId: null },
              });
            }
          }
        }
      });

      await writeAudit({
        schoolId: "ORGANIZATION_WIDE",
        actorUserId: req.authUser!.id,
        action: "SCHOOL_ADMIN_UPDATE",
        entityType: "SchoolAdmin",
        entityId: admin.id,
        summary: `Updated School Admin ${admin.publicId} details and branch configuration`,
      });

      res.json({ ok: true });
    } catch (error) {
      next(error);
    }
  }
);

// Remove / Deactivate a specific Branch Assignment from School Admin
employeeManagementRouter.post(
  "/superadmin/admins/:adminId/branches/:schoolId/remove",
  requireAuth,
  requireRole("SUPER_ADMIN"),
  async (req, res, next) => {
    try {
      const adminId = String(req.params.adminId);
      const schoolId = String(req.params.schoolId);
      const { reason } = req.body || {};

      const admin = await prisma.schoolAdmin.findUnique({
        where: { id: adminId },
        include: { user: true, branches: true },
      });
      if (!admin) throw new HttpError(404, "School Admin not found.");

      const assignment = await prisma.adminSchool.findFirst({
        where: { adminId, schoolId, status: "ACTIVE" },
      });
      if (!assignment) throw new HttpError(404, "Active branch assignment not found.");

      await prisma.adminSchool.update({
        where: { id: assignment.id },
        data: {
          status: "INACTIVE",
          deactivatedAt: new Date(),
          deactivationReason: reason || "Branch assignment removed by Super Admin",
          deactivatedByUserId: req.authUser!.id,
        },
      });

      const remainingActive = await prisma.adminSchool.findFirst({
        where: { adminId, status: "ACTIVE" },
        orderBy: { assignedAt: "desc" },
      });
      await prisma.user.update({
        where: { id: admin.userId },
        data: { schoolId: remainingActive?.schoolId ?? null },
      });
      if (!remainingActive) {
        await prisma.refreshToken.updateMany({
          where: { userId: admin.userId, revokedAt: null },
          data: { revokedAt: new Date() },
        });
        await prisma.inviteToken.updateMany({
          where: { userId: admin.userId, usedAt: null },
          data: { usedAt: new Date() },
        });
      }

      await writeAudit({
        schoolId,
        actorUserId: req.authUser!.id,
        action: "ADMIN_BRANCH_REMOVE",
        entityType: "AdminSchool",
        entityId: assignment.id,
        summary: `Removed Admin ${admin.publicId} (${admin.user.email}) assignment from branch ${schoolId}. Reason: ${reason || "Removed by Super Admin"}`,
      });

      res.json({ ok: true });
    } catch (error) {
      next(error);
    }
  }
);

// School Admin: List active assigned branches
employeeManagementRouter.get(
  "/school/my-branches",
  requireAuth,
  requireRole("SCHOOL_ADMIN", "SUPER_ADMIN"),
  async (req, res, next) => {
    try {
      if (req.authUser!.role === "SUPER_ADMIN") {
        const schools = await prisma.school.findMany({
          where: { isActive: true },
          select: { id: true, name: true, code: true, type: true },
          orderBy: { name: "asc" },
        });
        res.json(schools);
        return;
      }

      const adminRecord = await prisma.schoolAdmin.findFirst({
        where: { userId: req.authUser!.id },
        include: {
          branches: {
            where: { status: "ACTIVE", school: { isActive: true } },
            include: { school: { select: { id: true, name: true, code: true, type: true } } },
          },
        },
      });

      const branches = adminRecord ? adminRecord.branches.map((b) => b.school) : [];
      res.json(branches);
    } catch (error) {
      next(error);
    }
  }
);

// School Admin: Switch active branch context
employeeManagementRouter.post(
  "/school/switch-branch",
  requireAuth,
  requireRole("SCHOOL_ADMIN", "SUPER_ADMIN", "ACCOUNTANT"),
  async (req, res, next) => {
    try {
      const schema = z.object({ schoolId: z.string().min(1) });
      const body = schema.safeParse(req.body);
      if (!body.success) throw new HttpError(400, "Valid schoolId is required.");

      const targetSchool = await prisma.school.findUnique({
        where: { id: body.data.schoolId },
        select: { id: true, name: true, code: true, type: true, isActive: true },
      });
      if (!targetSchool || !targetSchool.isActive) {
        throw new HttpError(404, "Branch not found or inactive.");
      }

      if (req.authUser!.role === "SUPER_ADMIN") {
        await prisma.user.update({
          where: { id: req.authUser!.id },
          data: { schoolId: targetSchool.id },
        });
        res.json({ ok: true, activeBranch: targetSchool });
        return;
      }

      if (req.authUser!.role === "ACCOUNTANT") {
        const accountantRecord = await prisma.accountant.findFirst({
          where: { userId: req.authUser!.id },
          include: {
            branches: {
              where: { schoolId: targetSchool.id, status: "ACTIVE" },
            },
          },
        });

        if (!accountantRecord || accountantRecord.branches.length === 0) {
          throw new HttpError(403, "You are not authorized to access this branch.");
        }

        await prisma.user.update({
          where: { id: req.authUser!.id },
          data: { schoolId: targetSchool.id },
        });

        res.json({ ok: true, activeBranch: targetSchool });
        return;
      }

      // Verify School Admin is assigned to this branch
      const adminRecord = await prisma.schoolAdmin.findFirst({
        where: { userId: req.authUser!.id },
        include: {
          branches: {
            where: { schoolId: targetSchool.id, status: "ACTIVE" },
          },
        },
      });

      if (!adminRecord || adminRecord.branches.length === 0) {
        throw new HttpError(403, "You are not authorized to access this branch.");
      }

      await prisma.user.update({
        where: { id: req.authUser!.id },
        data: { schoolId: targetSchool.id },
      });

      res.json({ ok: true, activeBranch: targetSchool });
    } catch (error) {
      next(error);
    }
  }
);

// ============================================================================
// 3. ACCOUNTANT MANAGEMENT (ACC-XXXXX, MULTI-BRANCH, INDEPENDENT PORTAL)
// ============================================================================

const createAccountantSchema = z.object({
  firstName: z.string().trim().min(2).max(80),
  middleName: z.string().trim().max(80).optional().nullable(),
  lastName: z.string().trim().min(2).max(80),
  email: z.string().email(),
  phone: z.string().trim().min(5).max(30),
  schoolIds: z.array(z.string().min(1)).optional().default([]),
  employeeId: z.string().optional().nullable(),
  dateOfBirth: z.string().optional().nullable(),
  nationalId: z.string().trim().max(50).optional().nullable(),
  qualification: z.string().trim().max(120).optional().nullable(),
  description: z.string().trim().max(500).optional().nullable(),
  photoUrl: z.string().optional().nullable(),
});

// List all accountants
employeeManagementRouter.get(
  "/superadmin/accountants",
  requireAuth,
  requireRole("SUPER_ADMIN", "SCHOOL_ADMIN"),
  async (req, res, next) => {
    try {
      const q = String(req.query.q || "").trim();
      const status = String(req.query.status || "").toUpperCase();

      const accountants = await prisma.accountant.findMany({
        where: {
          ...(status ? { status: status as any } : {}),
          ...(q
            ? {
                OR: [
                  { publicId: { contains: q, mode: "insensitive" } },
                  { user: { firstName: { contains: q, mode: "insensitive" } } },
                  { user: { lastName: { contains: q, mode: "insensitive" } } },
                  { user: { email: { contains: q, mode: "insensitive" } } },
                  { phone: { contains: q, mode: "insensitive" } },
                ],
              }
            : {}),
        },
        include: {
          user: true,
          employee: true,
          branches: {
            include: { school: { select: { id: true, name: true, code: true } } },
          },
        },
        orderBy: { publicId: "asc" },
      });

      res.json(
        accountants.map((acc) => ({
          id: acc.id,
          publicId: acc.publicId,
          userId: acc.userId,
          employeeId: acc.employeeId,
          firstName: acc.user.firstName,
          lastName: acc.user.lastName,
          name: `${acc.user.firstName} ${acc.user.lastName}`,
          email: acc.user.email,
          phone: acc.phone,
          photoUrl: acc.user.photoUrl ?? null,
          qualification: acc.qualification,
          description: acc.description,
          dateOfBirth: acc.employee?.dateOfBirth ?? null,
          nationalId: acc.employee?.nationalId ?? null,
          status: acc.status,
          userStatus: acc.user.status,
          branches: acc.branches.map((b) => ({
            schoolId: b.school.id,
            schoolName: b.school.name,
            code: b.school.code,
            status: b.status,
            assignedAt: b.assignedAt,
          })),
          createdAt: acc.createdAt,
        }))
      );
    } catch (error) {
      next(error);
    }
  }
);

// Create new Accountant (ACC-XXXXX)
employeeManagementRouter.post(
  "/superadmin/accountants",
  requireAuth,
  requireRole("SUPER_ADMIN"),
  async (req, res, next) => {
    try {
      const orgId = await getOrgId();
      const body = createAccountantSchema.safeParse(req.body);
      if (!body.success) throw new HttpError(400, "Valid accountant details are required.");

      const email = body.data.email.toLowerCase().trim();
      if (await prisma.user.findUnique({ where: { email } })) {
        throw new HttpError(409, "This email is already in use by another account.");
      }

      const invite = newRefreshToken();
      const schoolIds = body.data.schoolIds || [];
      const primarySchoolId = schoolIds.length > 0 ? schoolIds[0] : null;

      const created = await prisma.$transaction(async (tx) => {
        const publicId = await nextAccountantPublicId(tx, orgId);

        const dob = body.data.dateOfBirth ? new Date(body.data.dateOfBirth) : null;

        let employeeId = body.data.employeeId;
        if (employeeId) {
          const existingEmp = await tx.employee.findFirst({
            where: { id: employeeId, organizationId: orgId },
          });
          if (!existingEmp) throw new HttpError(404, "Selected Global Employee profile not found.");
        } else {
          const empCode = await nextEmployeeCode(tx, orgId);
          const emp = await tx.employee.create({
            data: {
              employeeCode: empCode,
              organizationId: orgId,
              firstName: body.data.firstName,
              middleName: body.data.middleName || null,
              lastName: body.data.lastName,
              phone: body.data.phone,
              email,
              dateOfBirth: dob && !Number.isNaN(dob.getTime()) ? dob : null,
              nationalId: body.data.nationalId?.trim() || null,
              photoUrl: body.data.photoUrl || null,
              status: "ACTIVE",
            },
          });
          employeeId = emp.id;
        }

        const user = await tx.user.create({
          data: {
            email,
            role: "ACCOUNTANT",
            status: "INVITED",
            firstName: body.data.firstName,
            lastName: `${body.data.middleName ? body.data.middleName + " " : ""}${body.data.lastName}`.trim(),
            phone: body.data.phone,
            photoUrl: body.data.photoUrl || null,
            schoolId: primarySchoolId,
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

        const accountant = await tx.accountant.create({
          data: {
            publicId,
            userId: user.id,
            organizationId: orgId,
            employeeId,
            phone: body.data.phone,
            qualification: body.data.qualification?.trim() || null,
            description: body.data.description?.trim() || null,
            status: "ACTIVE",
          },
        });

        for (const sId of schoolIds) {
          await tx.accountantSchool.create({
            data: {
              accountantId: accountant.id,
              schoolId: sId,
              status: "ACTIVE",
            },
          });
        }

        return { accountant, user, inviteToken: invite.token };
      });

      if (primarySchoolId) {
        await writeAudit({
          schoolId: primarySchoolId,
          actorUserId: req.authUser!.id,
          action: "ACCOUNTANT_CREATE",
          entityType: "Accountant",
          entityId: created.accountant.id,
          summary: `Created Accountant ${created.accountant.publicId} (${created.user.email}) for ${schoolIds.length} branches`,
        });
      }

      res.status(201).json({
        id: created.accountant.id,
        publicId: created.accountant.publicId,
        email: created.user.email,
        setPasswordPath: `/set-password/${created.inviteToken}`,
      });
    } catch (error) {
      next(error);
    }
  }
);

// Get full details / profile of an Accountant
employeeManagementRouter.get(
  "/superadmin/accountants/:id",
  requireAuth,
  requireRole("SUPER_ADMIN", "SCHOOL_ADMIN"),
  async (req, res, next) => {
    try {
      const accountantId = String(req.params.id);
      const acc = await prisma.accountant.findUnique({
        where: { id: accountantId },
        include: {
          user: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
              email: true,
              phone: true,
              photoUrl: true,
              status: true,
              schoolId: true,
              createdAt: true,
            },
          },
          employee: {
            select: {
              id: true,
              employeeCode: true,
              phone: true,
              email: true,
              dateOfBirth: true,
              nationalId: true,
              address: true,
              status: true,
            },
          },
          branches: {
            include: {
              school: {
                select: { id: true, name: true, code: true, type: true, address: true, isActive: true },
              },
            },
            orderBy: { assignedAt: "asc" },
          },
        },
      });

      if (!acc) throw new HttpError(404, "Accountant not found.");

      res.json({
        id: acc.id,
        publicId: acc.publicId,
        userId: acc.userId,
        employeeId: acc.employeeId,
        name: `${acc.user.firstName} ${acc.user.lastName}`.trim(),
        firstName: acc.user.firstName,
        lastName: acc.user.lastName,
        email: acc.user.email,
        phone: acc.phone || acc.user.phone,
        photoUrl: acc.user.photoUrl,
        qualification: acc.qualification,
        description: acc.description,
        dateOfBirth: acc.employee?.dateOfBirth ?? null,
        nationalId: acc.employee?.nationalId ?? null,
        address: acc.employee?.address ?? null,
        status: acc.status,
        userStatus: acc.user.status,
        createdAt: acc.createdAt,
        employee: acc.employee,
        branches: acc.branches.map((b) => ({
          id: b.id,
          schoolId: b.school.id,
          schoolName: b.school.name,
          code: b.school.code,
          address: b.school.address,
          status: b.status,
          assignedAt: b.assignedAt,
        })),
      });
    } catch (error) {
      next(error);
    }
  }
);

// Update Accountant details and assigned branches
employeeManagementRouter.patch(
  "/superadmin/accountants/:id",
  requireAuth,
  requireRole("SUPER_ADMIN"),
  async (req, res, next) => {
    try {
      const accountantId = String(req.params.id);
      const schema = z.object({
        firstName: z.string().trim().min(2).max(80).optional(),
        lastName: z.string().trim().min(2).max(80).optional(),
        phone: z.string().trim().min(5).max(30).optional(),
        email: z.string().email().optional(),
        schoolIds: z.array(z.string()).optional(),
      });

      const body = schema.safeParse(req.body);
      if (!body.success) throw new HttpError(400, "Invalid update payload.");

      const acc = await prisma.accountant.findUnique({
        where: { id: accountantId },
        include: { user: true, branches: true },
      });
      if (!acc) throw new HttpError(404, "Accountant not found.");

      const updated = await prisma.$transaction(async (tx) => {
        const userData: any = {};
        if (body.data.firstName) userData.firstName = body.data.firstName;
        if (body.data.lastName) userData.lastName = body.data.lastName;
        if (body.data.phone) {
          userData.phone = body.data.phone;
          await tx.accountant.update({ where: { id: acc.id }, data: { phone: body.data.phone } });
        }
        if (body.data.email && body.data.email !== acc.user.email) {
          const email = body.data.email.toLowerCase().trim();
          const exist = await tx.user.findUnique({ where: { email } });
          if (exist && exist.id !== acc.userId) throw new HttpError(409, "Email is already taken.");
          userData.email = email;
        }

        if (body.data.schoolIds !== undefined) {
          const currentSchoolIds = acc.branches.map((b) => b.schoolId);
          const targetSchoolIds = body.data.schoolIds;

          const toRemove = currentSchoolIds.filter((sId) => !targetSchoolIds.includes(sId));
          if (toRemove.length > 0) {
            await tx.accountantSchool.deleteMany({
              where: { accountantId: acc.id, schoolId: { in: toRemove } },
            });
          }

          const toAdd = targetSchoolIds.filter((sId) => !currentSchoolIds.includes(sId));
          for (const sId of toAdd) {
            await tx.accountantSchool.create({
              data: {
                accountantId: acc.id,
                schoolId: sId,
                status: "ACTIVE",
              },
            });
          }

          userData.schoolId = targetSchoolIds.length > 0 ? targetSchoolIds[0] : null;
        }

        if (Object.keys(userData).length > 0) {
          await tx.user.update({
            where: { id: acc.userId },
            data: userData,
          });
        }

        return tx.accountant.findUnique({
          where: { id: acc.id },
          include: {
            user: true,
            branches: { include: { school: true } },
          },
        });
      });

      res.json({ ok: true, accountant: updated });
    } catch (error) {
      next(error);
    }
  }
);

// Assign existing Accountant to another branch
employeeManagementRouter.post(
  "/accountants/assign-existing",
  requireAuth,
  requireRole("SUPER_ADMIN", "SCHOOL_ADMIN"),
  async (req, res, next) => {
    try {
      const schema = z.object({
        accountantId: z.string().min(1),
        schoolId: z.string().optional(),
        schoolIds: z.array(z.string()).optional(),
      });
      const body = schema.safeParse(req.body);
      const targetSchoolIds = body.success
        ? (body.data.schoolIds && body.data.schoolIds.length > 0
            ? body.data.schoolIds
            : body.data.schoolId
            ? [body.data.schoolId]
            : [])
        : [];
      if (!body.success || targetSchoolIds.length === 0) {
        throw new HttpError(400, "Accountant ID and at least one School ID are required.");
      }

      const acc = await prisma.accountant.findUnique({
        where: { id: body.data.accountantId },
        include: { user: true, branches: true },
      });
      if (!acc) throw new HttpError(404, "Accountant not found.");

      for (const sId of targetSchoolIds) {
        await prisma.accountantSchool.upsert({
          where: { accountantId_schoolId: { accountantId: acc.id, schoolId: sId } },
          update: { status: "ACTIVE", deactivatedAt: null, deactivationReason: null },
          create: { accountantId: acc.id, schoolId: sId, status: "ACTIVE" },
        });
      }

      const updated = await prisma.accountant.findUnique({
        where: { id: acc.id },
        include: { branches: { include: { school: true } } },
      });

      res.json({ ok: true, accountant: updated });
    } catch (error) {
      next(error);
    }
  }
);

// Re-invite Accountant / Reissue Password Link
employeeManagementRouter.post(
  "/superadmin/accountants/:id/reinvite",
  requireAuth,
  requireRole("SUPER_ADMIN"),
  async (req, res, next) => {
    try {
      const accountantId = String(req.params.id);
      const accountant = await prisma.accountant.findUnique({
        where: { id: accountantId },
        include: { user: true },
      });
      if (!accountant) throw new HttpError(404, "Accountant not found.");

      const invite = newRefreshToken();
      await prisma.$transaction([
        prisma.inviteToken.deleteMany({ where: { userId: accountant.userId } }),
        prisma.inviteToken.create({
          data: {
            userId: accountant.userId,
            tokenHash: invite.tokenHash,
            expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
          },
        }),
      ]);

      res.json({
        ok: true,
        email: accountant.user.email,
        setPasswordPath: `/set-password/${invite.token}`,
      });
    } catch (error) {
      next(error);
    }
  }
);

// Toggle Accountant Status (ACTIVE / DISABLED)
employeeManagementRouter.patch(
  "/superadmin/accountants/:id/status",
  requireAuth,
  requireRole("SUPER_ADMIN"),
  async (req, res, next) => {
    try {
      const schema = z.object({
        status: z.enum(["ACTIVE", "DISABLED"]),
        reason: z.string().optional(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) throw new HttpError(400, "Invalid status.");

      const accountantId = String(req.params.id);
      const accountant = await prisma.accountant.findUnique({
        where: { id: accountantId },
      });
      if (!accountant) throw new HttpError(404, "Accountant not found.");

      const updated = await prisma.$transaction(async (tx) => {
        const acc = await tx.accountant.update({
          where: { id: accountant.id },
          data: {
            status: parsed.data.status,
            deactivatedAt: parsed.data.status === "DISABLED" ? new Date() : null,
            deactivationReason: parsed.data.status === "DISABLED" ? parsed.data.reason || null : null,
          },
        });
        await tx.user.update({
          where: { id: accountant.userId },
          data: {
            status: parsed.data.status === "ACTIVE" ? "ACTIVE" : "DISABLED",
          },
        });
        return acc;
      });

      res.json({ ok: true, accountant: updated });
    } catch (error) {
      next(error);
    }
  }
);

// ============================================================================
// 4. SALARY CONTRACTS (INDEPENDENT PER JOB IDENTITY)
// ============================================================================

const createSalaryContractSchema = z.object({
  employeeId: z.string().min(1),
  jobType: z.enum(["ADMIN", "TEACHER", "ACCOUNTANT", "STAFF"]),
  jobIdentityId: z.string().min(1),
  schoolId: z.string().min(1),
  baseSalary: z.number().positive(),
  currency: z.string().default("USD"),
  payFrequency: z.string().default("MONTHLY"),
  startDate: z.string().min(1),
  endDate: z.string().optional().nullable(),
  notes: z.string().max(500).optional().nullable(),
});

// List salary contracts
employeeManagementRouter.get(
  "/superadmin/salaries/contracts",
  requireAuth,
  requireRole("SUPER_ADMIN"),
  async (req, res, next) => {
    try {
      const { employeeId, schoolId, jobType, status } = req.query;

      const contracts = await prisma.salaryContract.findMany({
        where: {
          ...(employeeId ? { employeeId: String(employeeId) } : {}),
          ...(schoolId ? { schoolId: String(schoolId) } : {}),
          ...(jobType ? { jobType: String(jobType) as any } : {}),
          ...(status ? { status: String(status) as any } : {}),
        },
        include: {
          employee: { select: { firstName: true, lastName: true, phone: true } },
          school: { select: { id: true, name: true, code: true } },
          _count: { select: { payrollRecords: true } },
        },
        orderBy: { createdAt: "desc" },
      });

      res.json(
        contracts.map((c) => ({
          id: c.id,
          employeeId: c.employeeId,
          employeeName: `${c.employee.firstName} ${c.employee.lastName}`,
          employeePhone: c.employee.phone,
          jobType: c.jobType,
          jobIdentityId: c.jobIdentityId,
          schoolId: c.school.id,
          schoolName: c.school.name,
          baseSalary: c.baseSalary,
          currency: c.currency,
          payFrequency: c.payFrequency,
          startDate: c.startDate,
          endDate: c.endDate,
          status: c.status,
          notes: c.notes,
          payrollCount: c._count.payrollRecords,
          createdAt: c.createdAt,
        }))
      );
    } catch (error) {
      next(error);
    }
  }
);

// Create salary contract
employeeManagementRouter.post(
  "/superadmin/salaries/contracts",
  requireAuth,
  requireRole("SUPER_ADMIN"),
  async (req, res, next) => {
    try {
      const orgId = await getOrgId();
      const body = createSalaryContractSchema.safeParse(req.body);
      if (!body.success) throw new HttpError(400, "Valid salary contract parameters are required.");

      const { employeeId, jobType, jobIdentityId, schoolId, baseSalary, currency, payFrequency, startDate, endDate, notes } = body.data;

      // Link correct relational foreign key based on jobType
      let schoolAdminId: string | null = null;
      let teacherId: string | null = null;
      let accountantId: string | null = null;
      let staffMemberId: string | null = null;

      if (jobType === "ADMIN") schoolAdminId = jobIdentityId;
      else if (jobType === "TEACHER") teacherId = jobIdentityId;
      else if (jobType === "ACCOUNTANT") accountantId = jobIdentityId;
      else if (jobType === "STAFF") staffMemberId = jobIdentityId;

      const created = await prisma.salaryContract.create({
        data: {
          organizationId: orgId,
          employeeId,
          jobType,
          jobIdentityId,
          schoolId,
          schoolAdminId,
          teacherId,
          accountantId,
          staffMemberId,
          baseSalary,
          currency,
          payFrequency,
          startDate: new Date(startDate),
          endDate: endDate ? new Date(endDate) : null,
          notes: notes || null,
          status: "ACTIVE",
        },
      });

      await writeAudit({
        schoolId,
        actorUserId: req.authUser!.id,
        action: "SALARY_CONTRACT_CREATE",
        entityType: "SalaryContract",
        entityId: created.id,
        summary: `Created ${jobType} salary contract ($${baseSalary} ${currency}/${payFrequency}) for Employee ${employeeId}`,
      });

      res.status(201).json(created);
    } catch (error) {
      next(error);
    }
  }
);

// ============================================================================
// 5. PAYROLL RECORDS (INDIVIDUAL PERIODIC PAYMENTS)
// ============================================================================

// List payroll records
employeeManagementRouter.get(
  "/superadmin/payroll",
  requireAuth,
  requireRole("SUPER_ADMIN"),
  async (req, res, next) => {
    try {
      const { period, schoolId, jobType, status } = req.query;

      const records = await prisma.payrollRecord.findMany({
        where: {
          ...(period ? { period: String(period) } : {}),
          ...(schoolId ? { schoolId: String(schoolId) } : {}),
          ...(jobType ? { jobType: String(jobType) as any } : {}),
          ...(status ? { status: String(status) as any } : {}),
        },
        include: {
          contract: {
            include: {
              employee: { select: { firstName: true, lastName: true, phone: true } },
            },
          },
          school: { select: { id: true, name: true, code: true } },
        },
        orderBy: [{ period: "desc" }, { createdAt: "desc" }],
      });

      res.json(
        records.map((r) => ({
          id: r.id,
          salaryContractId: r.salaryContractId,
          period: r.period,
          jobType: r.jobType,
          jobIdentityId: r.jobIdentityId,
          employeeName: `${r.contract.employee.firstName} ${r.contract.employee.lastName}`,
          schoolId: r.school.id,
          schoolName: r.school.name,
          baseAmount: r.baseAmount,
          allowances: r.allowances,
          deductions: r.deductions,
          netAmount: r.netAmount,
          currency: r.currency,
          status: r.status,
          paymentMethod: r.paymentMethod,
          paymentReference: r.paymentReference,
          paidAt: r.paidAt,
          notes: r.notes,
        }))
      );
    } catch (error) {
      next(error);
    }
  }
);

// Generate payroll records for a period from active contracts
employeeManagementRouter.post(
  "/superadmin/payroll/generate",
  requireAuth,
  requireRole("SUPER_ADMIN"),
  async (req, res, next) => {
    try {
      const schema = z.object({
        period: z.string().regex(/^\d{4}-\d{2}$/, "Period must be YYYY-MM format, e.g. 2026-11"),
        schoolId: z.string().optional(),
      });
      const body = schema.safeParse(req.body);
      if (!body.success) throw new HttpError(400, "Period in YYYY-MM format is required.");

      const { period, schoolId } = body.data;

      const activeContracts = await prisma.salaryContract.findMany({
        where: {
          status: "ACTIVE",
          ...(schoolId ? { schoolId } : {}),
        },
      });

      let generated = 0;
      for (const contract of activeContracts) {
        const existing = await prisma.payrollRecord.findUnique({
          where: { salaryContractId_period: { salaryContractId: contract.id, period } },
        });
        if (!existing) {
          await prisma.payrollRecord.create({
            data: {
              salaryContractId: contract.id,
              period,
              jobType: contract.jobType,
              jobIdentityId: contract.jobIdentityId,
              schoolId: contract.schoolId,
              baseAmount: contract.baseSalary,
              allowances: 0,
              deductions: 0,
              netAmount: contract.baseSalary,
              currency: contract.currency,
              status: "DRAFT",
            },
          });
          generated++;
        }
      }

      await writeAudit({
        schoolId: schoolId || "ORGANIZATION_WIDE",
        actorUserId: req.authUser!.id,
        action: "PAYROLL_GENERATE",
        entityType: "PayrollRecord",
        entityId: period,
        summary: `Generated ${generated} draft payroll records for period ${period}`,
      });

      res.json({ ok: true, period, generatedCount: generated });
    } catch (error) {
      next(error);
    }
  }
);

// Mark payroll record as PAID
employeeManagementRouter.post(
  "/superadmin/payroll/:id/pay",
  requireAuth,
  requireRole("SUPER_ADMIN"),
  async (req, res, next) => {
    try {
      const id = String(req.params.id);
      const schema = z.object({
        paymentMethod: z.enum(["CASH", "BANK_TRANSFER", "ZAAD", "EDHAAH"]),
        paymentReference: z.string().trim().max(100).optional().nullable(),
        notes: z.string().trim().max(500).optional().nullable(),
      });
      const body = schema.safeParse(req.body);
      if (!body.success) throw new HttpError(400, "Valid payment method is required.");

      const updated = await prisma.payrollRecord.update({
        where: { id },
        data: {
          status: "PAID",
          paymentMethod: body.data.paymentMethod,
          paymentReference: body.data.paymentReference || null,
          notes: body.data.notes || null,
          paidAt: new Date(),
          approvedByUserId: req.authUser!.id,
        },
      });

      await writeAudit({
        schoolId: updated.schoolId,
        actorUserId: req.authUser!.id,
        action: "PAYROLL_PAY",
        entityType: "PayrollRecord",
        entityId: updated.id,
        summary: `Paid payroll record ${updated.id} ($${updated.netAmount} ${updated.currency}) via ${updated.paymentMethod}`,
      });

      res.json(updated);
    } catch (error) {
      next(error);
    }
  }
);

// ============================================================================
// 6. BRANCH JOB TIMES (BRANCH-LEVEL WORK SCHEDULES)
// ============================================================================

employeeManagementRouter.get(
  "/schools/:schoolId/job-times",
  requireAuth,
  async (req, res, next) => {
    try {
      const schoolId = String(req.params.schoolId);
      const schedules = await prisma.branchJobTime.findMany({
        where: { schoolId },
        orderBy: { createdAt: "asc" },
      });
      res.json(schedules);
    } catch (error) {
      next(error);
    }
  }
);

employeeManagementRouter.post(
  "/superadmin/schools/:schoolId/job-times",
  requireAuth,
  requireRole("SUPER_ADMIN"),
  async (req, res, next) => {
    try {
      const schoolId = String(req.params.schoolId);
      const schema = z.object({
        title: z.string().trim().min(2).max(100),
        daysOfWeek: z.string().trim().min(3),
        startTime: z.string().trim().regex(/^\d{2}:\d{2}$/, "Format must be HH:MM"),
        endTime: z.string().trim().regex(/^\d{2}:\d{2}$/, "Format must be HH:MM"),
      });
      const body = schema.safeParse(req.body);
      if (!body.success) throw new HttpError(400, "Valid shift details (title, days, start time, end time) are required.");

      const created = await prisma.branchJobTime.create({
        data: {
          schoolId,
          title: body.data.title,
          daysOfWeek: body.data.daysOfWeek,
          startTime: body.data.startTime,
          endTime: body.data.endTime,
          isActive: true,
        },
      });

      await writeAudit({
        schoolId,
        actorUserId: req.authUser!.id,
        action: "BRANCH_JOB_TIME_CREATE",
        entityType: "BranchJobTime",
        entityId: created.id,
        summary: `Created Branch Job Time "${created.title}" (${created.startTime} - ${created.endTime})`,
      });

      res.status(201).json(created);
    } catch (error) {
      next(error);
    }
  }
);

// ============================================================================
// SCHOOL ADMIN ACCOUNTANT MANAGEMENT MODULE
// ============================================================================

// List accountants assigned to the current school campus
employeeManagementRouter.get(
  "/school/accountants",
  requireAuth,
  requireRole("SCHOOL_ADMIN", "SUPER_ADMIN"),
  async (req, res, next) => {
    try {
      const requestedSchoolId = typeof req.query.schoolId === "string" ? req.query.schoolId.trim() : undefined;
      const adminSchool = await getAdminSchool(req.authUser!.id, requestedSchoolId);

      const accountants = await prisma.accountant.findMany({
        where: {
          branches: {
            some: {
              schoolId: adminSchool.id,
              status: "ACTIVE",
            },
          },
        },
        include: {
          user: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
              email: true,
              phone: true,
              photoUrl: true,
              status: true,
              createdAt: true,
            },
          },
          employee: {
            select: {
              id: true,
              employeeCode: true,
              phone: true,
              email: true,
              dateOfBirth: true,
              nationalId: true,
              address: true,
              status: true,
            },
          },
          branches: {
            where: {
              schoolId: adminSchool.id,
              status: "ACTIVE",
            },
            include: {
              school: {
                select: { id: true, name: true, code: true, type: true, address: true },
              },
            },
          },
        },
        orderBy: { createdAt: "desc" },
      });

      res.json(
        accountants.map((acc) => ({
          id: acc.id,
          publicId: acc.publicId,
          userId: acc.userId,
          employeeId: acc.employeeId,
          name: `${acc.user.firstName} ${acc.user.lastName}`.trim(),
          firstName: acc.user.firstName,
          lastName: acc.user.lastName,
          email: acc.user.email,
          phone: acc.phone || acc.user.phone || acc.employee?.phone || "",
          photoUrl: acc.user.photoUrl,
          qualification: acc.qualification,
          description: acc.description,
          dateOfBirth: acc.employee?.dateOfBirth ?? null,
          nationalId: acc.employee?.nationalId ?? null,
          address: acc.employee?.address ?? null,
          status: acc.status,
          userStatus: acc.user.status,
          createdAt: acc.createdAt,
          // CRITICAL PRIVACY BOUNDARY: School Admin ONLY sees their own branch!
          branches: acc.branches.map((b) => ({
            id: b.id,
            schoolId: b.school.id,
            schoolName: b.school.name,
            code: b.school.code,
            address: b.school.address,
            status: b.status,
            assignedAt: b.assignedAt,
          })),
        }))
      );
    } catch (error) {
      next(error);
    }
  }
);

const schoolCreateAccountantSchema = z.object({
  firstName: z.string().trim().min(2).max(80),
  middleName: z.string().trim().max(80).optional().nullable(),
  lastName: z.string().trim().min(2).max(80),
  email: z.string().email(),
  phone: z.string().trim().min(5).max(30),
  dateOfBirth: z.string().optional().nullable(),
  nationalId: z.string().trim().max(50).optional().nullable(),
  qualification: z.string().trim().max(120).optional().nullable(),
  description: z.string().trim().max(500).optional().nullable(),
  photoUrl: z.string().optional().nullable(),
});

// School Admin creates a new Accountant for their campus
employeeManagementRouter.post(
  "/school/accountants",
  requireAuth,
  requireRole("SCHOOL_ADMIN", "SUPER_ADMIN"),
  async (req, res, next) => {
    try {
      const requestedSchoolId = typeof req.query.schoolId === "string" ? req.query.schoolId.trim() : undefined;
      const adminSchool = await getAdminSchool(req.authUser!.id, requestedSchoolId);
      const orgId = adminSchool.organizationId;
      const body = schoolCreateAccountantSchema.safeParse(req.body);
      if (!body.success) throw new HttpError(400, "Valid accountant details are required.");

      const email = body.data.email.toLowerCase().trim();
      if (await prisma.user.findUnique({ where: { email } })) {
        throw new HttpError(409, "This email is already in use by another account.");
      }

      const nationalId = body.data.nationalId?.trim() || null;
      if (nationalId) {
        const existingNationalId = await prisma.employee.findFirst({
          where: { nationalId, organizationId: orgId },
          select: { id: true },
        });
        if (existingNationalId) {
          throw new HttpError(409, "This National ID / NIRA is already registered.");
        }
      }

      const invite = newRefreshToken();
      const dob = body.data.dateOfBirth ? new Date(body.data.dateOfBirth) : null;

      const created = await prisma.$transaction(async (tx) => {
        const publicId = await nextAccountantPublicId(tx, orgId);

        const emp = await tx.employee.create({
          data: {
            organizationId: orgId,
            firstName: body.data.firstName,
            middleName: body.data.middleName || null,
            lastName: body.data.lastName,
            phone: body.data.phone,
            email,
            dateOfBirth: dob && !Number.isNaN(dob.getTime()) ? dob : null,
            nationalId,
            photoUrl: body.data.photoUrl || null,
            status: "ACTIVE",
          },
        });

        const user = await tx.user.create({
          data: {
            email,
            role: "ACCOUNTANT",
            status: "INVITED",
            firstName: body.data.firstName,
            lastName: `${body.data.middleName ? body.data.middleName + " " : ""}${body.data.lastName}`.trim(),
            phone: body.data.phone,
            photoUrl: body.data.photoUrl || null,
            schoolId: adminSchool.id,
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

        const accountant = await tx.accountant.create({
          data: {
            publicId,
            userId: user.id,
            organizationId: orgId,
            employeeId: emp.id,
            phone: body.data.phone,
            qualification: body.data.qualification?.trim() || null,
            description: body.data.description?.trim() || null,
            status: "ACTIVE",
          },
        });

        await tx.accountantSchool.create({
          data: {
            accountantId: accountant.id,
            schoolId: adminSchool.id,
            status: "ACTIVE",
          },
        });

        return { accountant, user, inviteToken: invite.token };
      });

      await writeAudit({
        schoolId: adminSchool.id,
        actorUserId: req.authUser!.id,
        action: "ACCOUNTANT_CREATE_CAMPUS",
        entityType: "Accountant",
        entityId: created.accountant.id,
        summary: `School Admin created Accountant ${created.accountant.publicId} (${created.user.email}) for branch ${adminSchool.name}`,
      });

      res.status(201).json({
        ok: true,
        id: created.accountant.id,
        publicId: created.accountant.publicId,
        email: created.user.email,
        setPasswordPath: `/set-password/${created.inviteToken}`,
      });
    } catch (error) {
      next(error);
    }
  }
);

// Re-issue portal invite for School Accountant
employeeManagementRouter.post(
  "/school/accountants/:id/reinvite",
  requireAuth,
  requireRole("SCHOOL_ADMIN", "SUPER_ADMIN"),
  async (req, res, next) => {
    try {
      const requestedSchoolId = typeof req.query.schoolId === "string" ? req.query.schoolId.trim() : undefined;
      const adminSchool = await getAdminSchool(req.authUser!.id, requestedSchoolId);
      const accountantId = String(req.params.id);

      const accountant = await prisma.accountant.findFirst({
        where: {
          id: accountantId,
          branches: { some: { schoolId: adminSchool.id, status: "ACTIVE" } },
        },
        include: { user: true },
      });
      if (!accountant) throw new HttpError(404, "Accountant not found at this school campus.");

      const invite = newRefreshToken();
      await prisma.$transaction([
        prisma.inviteToken.deleteMany({ where: { userId: accountant.userId } }),
        prisma.inviteToken.create({
          data: {
            userId: accountant.userId,
            tokenHash: invite.tokenHash,
            expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
          },
        }),
      ]);

      res.json({
        ok: true,
        email: accountant.user.email,
        setPasswordPath: `/set-password/${invite.token}`,
      });
    } catch (error) {
      next(error);
    }
  }
);

// Update Accountant details (scoped to campus)
employeeManagementRouter.patch(
  "/school/accountants/:id",
  requireAuth,
  requireRole("SCHOOL_ADMIN", "SUPER_ADMIN"),
  async (req, res, next) => {
    try {
      const requestedSchoolId = typeof req.query.schoolId === "string" ? req.query.schoolId.trim() : undefined;
      const adminSchool = await getAdminSchool(req.authUser!.id, requestedSchoolId);
      const accountantId = String(req.params.id);

      const acc = await prisma.accountant.findFirst({
        where: {
          id: accountantId,
          branches: { some: { schoolId: adminSchool.id, status: "ACTIVE" } },
        },
        include: { user: true, employee: true },
      });
      if (!acc) throw new HttpError(404, "Accountant not found at this school campus.");

      const schema = z.object({
        firstName: z.string().trim().min(2).max(80).optional(),
        middleName: z.string().trim().max(80).optional().nullable(),
        lastName: z.string().trim().min(2).max(80).optional(),
        phone: z.string().trim().min(5).max(30).optional(),
        dateOfBirth: z.string().optional().nullable(),
        nationalId: z.string().trim().max(50).optional().nullable(),
        qualification: z.string().trim().max(120).optional().nullable(),
        description: z.string().trim().max(500).optional().nullable(),
        photoUrl: z.string().optional().nullable(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) throw new HttpError(400, "Valid accountant details required.");

      const dob = parsed.data.dateOfBirth ? new Date(parsed.data.dateOfBirth) : null;

      await prisma.$transaction(async (tx) => {
        // Update Accountant model
        await tx.accountant.update({
          where: { id: acc.id },
          data: {
            phone: parsed.data.phone ?? undefined,
            qualification: parsed.data.qualification !== undefined ? parsed.data.qualification : undefined,
            description: parsed.data.description !== undefined ? parsed.data.description : undefined,
          },
        });

        // Update User model
        const userUpdates: any = {};
        if (parsed.data.firstName) userUpdates.firstName = parsed.data.firstName;
        if (parsed.data.lastName) {
          userUpdates.lastName = `${parsed.data.middleName ? parsed.data.middleName + " " : ""}${parsed.data.lastName}`.trim();
        }
        if (parsed.data.phone) userUpdates.phone = parsed.data.phone;
        if (parsed.data.photoUrl !== undefined) userUpdates.photoUrl = parsed.data.photoUrl;

        if (Object.keys(userUpdates).length > 0) {
          await tx.user.update({
            where: { id: acc.userId },
            data: userUpdates,
          });
        }

        // Update Employee model
        if (acc.employeeId) {
          const empUpdates: any = {};
          if (parsed.data.firstName) empUpdates.firstName = parsed.data.firstName;
          if (parsed.data.middleName !== undefined) empUpdates.middleName = parsed.data.middleName;
          if (parsed.data.lastName) empUpdates.lastName = parsed.data.lastName;
          if (parsed.data.phone) empUpdates.phone = parsed.data.phone;
          if (parsed.data.nationalId !== undefined) empUpdates.nationalId = parsed.data.nationalId;
          if (parsed.data.dateOfBirth !== undefined) {
            empUpdates.dateOfBirth = dob && !Number.isNaN(dob.getTime()) ? dob : null;
          }
          if (parsed.data.photoUrl !== undefined) empUpdates.photoUrl = parsed.data.photoUrl;

          if (Object.keys(empUpdates).length > 0) {
            await tx.employee.update({
              where: { id: acc.employeeId },
              data: empUpdates,
            });
          }
        }
      });

      res.json({ ok: true });
    } catch (error) {
      next(error);
    }
  }
);

// Upload Accountant photo
employeeManagementRouter.post(
  "/school/accountants/:id/photo",
  requireAuth,
  requireRole("SCHOOL_ADMIN", "SUPER_ADMIN"),
  accountantPhotoUpload.single("file"),
  async (req, res, next) => {
    try {
      const requestedSchoolId = typeof req.query.schoolId === "string" ? req.query.schoolId.trim() : undefined;
      const adminSchool = await getAdminSchool(req.authUser!.id, requestedSchoolId);
      const accountantId = String(req.params.id);

      const acc = await prisma.accountant.findFirst({
        where: {
          id: accountantId,
          branches: { some: { schoolId: adminSchool.id, status: "ACTIVE" } },
        },
        include: { user: true, employee: true },
      });
      if (!acc) throw new HttpError(404, "Accountant not found at this school.");
      if (!req.file?.buffer) throw new HttpError(400, "Choose a JPEG, PNG, or WEBP photo.");

      assertPhotoSize(req.file.size);
      const detected = detectImage(req.file.buffer);
      if (!detected) throw new HttpError(400, "Only JPEG, PNG, and WEBP photos are allowed.");

      const stored = await storeUserPhoto(acc.userId, req.file.buffer, detected.extension);

      await prisma.$transaction([
        prisma.user.update({
          where: { id: acc.userId },
          data: { photoUrl: stored.photoUrl, photoStorageKey: stored.photoStorageKey },
        }),
        ...(acc.employeeId
          ? [
              prisma.employee.update({
                where: { id: acc.employeeId },
                data: { photoUrl: stored.photoUrl, photoStorageKey: stored.photoStorageKey },
              }),
            ]
          : []),
      ]);

      res.json({ ok: true, photoUrl: stored.photoUrl });
    } catch (error) {
      next(error);
    }
  }
);

// Remove Accountant from campus branch
employeeManagementRouter.delete(
  "/school/accountants/:id/remove-branch",
  requireAuth,
  requireRole("SCHOOL_ADMIN", "SUPER_ADMIN"),
  async (req, res, next) => {
    try {
      const requestedSchoolId = typeof req.query.schoolId === "string" ? req.query.schoolId.trim() : undefined;
      const adminSchool = await getAdminSchool(req.authUser!.id, requestedSchoolId);
      const accountantId = String(req.params.id);

      const branchLink = await prisma.accountantSchool.findFirst({
        where: {
          accountantId,
          schoolId: adminSchool.id,
          status: "ACTIVE",
        },
        include: {
          accountant: {
            include: {
              user: true,
              branches: { where: { status: "ACTIVE" } },
            },
          },
        },
      });
      if (!branchLink) throw new HttpError(404, "Accountant assignment not found at this school.");

      const otherBranches = branchLink.accountant.branches.filter((b) => b.schoolId !== adminSchool.id);
      if (req.authUser!.role === "SCHOOL_ADMIN" && otherBranches.length === 0) {
        throw new HttpError(403, "Only Super Admin can remove an accountant's last branch or manage Central Accountants.");
      }

      await prisma.$transaction(async (tx) => {
        await tx.accountantSchool.update({
          where: { id: branchLink.id },
          data: {
            status: "INACTIVE",
            deactivatedAt: new Date(),
            deactivatedByUserId: req.authUser!.id,
            deactivationReason: "Removed by School Admin from campus",
          },
        });

        // If the user's primary schoolId was this school, reassign to another active branch or null
        const otherBranches = branchLink.accountant.branches.filter((b) => b.schoolId !== adminSchool.id);
        if (branchLink.accountant.user.schoolId === adminSchool.id) {
          await tx.user.update({
            where: { id: branchLink.accountant.userId },
            data: {
              schoolId: otherBranches.length > 0 ? otherBranches[0].schoolId : null,
            },
          });
        }
      });

      await writeAudit({
        schoolId: adminSchool.id,
        actorUserId: req.authUser!.id,
        action: "ACCOUNTANT_REMOVE_CAMPUS",
        entityType: "Accountant",
        entityId: accountantId,
        summary: `School Admin removed Accountant ${branchLink.accountant.publicId} from campus ${adminSchool.name}`,
      });

      res.json({ ok: true });
    } catch (error) {
      next(error);
    }
  }
);
