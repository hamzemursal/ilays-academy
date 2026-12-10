import { Prisma, ResponsibilityEnum } from "@prisma/client";
import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { HttpError } from "../middleware/error.js";
import { assertAdminBranchAccess } from "../lib/branchAuthorization.js";
import { writeAudit } from "../lib/audit.js";
import { issueSetPasswordLink } from "../lib/accountLink.js";
import { nextEmployeeCode } from "./employeeManagement.js";
import { ensureEmployeeTaxonomy, resolveApprovedPosition } from "../lib/employeeTaxonomy.js";

export const unifiedEmployeesRouter = Router();

async function getAuthorizedBranchIds(userId: string): Promise<string[]> {
  const adminLinks = await prisma.adminSchool.findMany({
    where: { admin: { userId }, status: "ACTIVE" },
    select: { schoolId: true },
  });
  const ids = adminLinks.map((l) => l.schoolId);
  if (ids.length > 0) return ids;
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { schoolId: true } });
  return user?.schoolId ? [user.schoolId] : [];
}

async function resolveOrgId(userId: string): Promise<string> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: { school: { select: { organizationId: true } } },
  });
  if (user?.school?.organizationId) return user.school.organizationId;
  const org =
    (await prisma.organization.findUnique({ where: { id: "org-demo" } })) ||
    (await prisma.organization.findFirst({ where: { name: { contains: "Ilays", mode: "insensitive" } } })) ||
    (await prisma.organization.findFirst());
  if (!org) throw new HttpError(404, "Organization not found.");
  return org.id;
}

function buildEmployeeScopeWhere(
  isSuperAdmin: boolean,
  allowedBranchIds: string[],
): Prisma.EmployeeWhereInput {
  // Keep Teachers and School Admins separate from unified non-teaching Employees
  const base: Prisma.EmployeeWhereInput = {
    teachers: { none: {} },
    schoolAdmins: { none: {} },
  };
  if (isSuperAdmin) return base;
  return {
    ...base,
    OR: [
      { assignments: { some: { schoolId: { in: allowedBranchIds } } } },
      { staffMembers: { some: { schoolId: { in: allowedBranchIds } } } },
      { accountants: { some: { branches: { some: { schoolId: { in: allowedBranchIds } } } } } },
    ],
  };
}

// 1. Summary KPIs (real backend counts)
unifiedEmployeesRouter.get(
  "/employees/summary",
  requireAuth,
  requireRole("SUPER_ADMIN", "SCHOOL_ADMIN"),
  async (req, res, next) => {
    try {
      const isSuperAdmin = req.authUser!.role === "SUPER_ADMIN";
      const allowedBranchIds = isSuperAdmin ? [] : await getAuthorizedBranchIds(req.authUser!.id);
      if (!isSuperAdmin && allowedBranchIds.length === 0) {
        res.json({
          totalEmployees: 0,
          activeEmployees: 0,
          inactiveEmployees: 0,
          activeAssignments: 0,
          branchesWithEmployees: 0,
        });
        return;
      }

      const scopeWhere = buildEmployeeScopeWhere(isSuperAdmin, allowedBranchIds);
      const assignmentScope: Prisma.EmployeeAssignmentWhereInput = {
        status: "ACTIVE",
        employee: { teachers: { none: {} }, schoolAdmins: { none: {} } },
        ...(isSuperAdmin ? {} : { schoolId: { in: allowedBranchIds } }),
      };

      const [totalEmployees, activeEmployees, inactiveEmployees, activeAssignments, distinctBranches] =
        await Promise.all([
          prisma.employee.count({ where: scopeWhere }),
          prisma.employee.count({ where: { ...scopeWhere, status: "ACTIVE" } }),
          prisma.employee.count({ where: { ...scopeWhere, status: "DISABLED" } }),
          prisma.employeeAssignment.count({ where: assignmentScope }),
          prisma.employeeAssignment.groupBy({
            by: ["schoolId"],
            where: assignmentScope,
          }),
        ]);

      res.json({
        totalEmployees,
        activeEmployees,
        inactiveEmployees,
        activeAssignments,
        branchesWithEmployees: distinctBranches.length,
      });
    } catch (error) {
      next(error);
    }
  },
);

// 2. Unified Employee Directory (filtered, searchable, paginated, branch-isolated)
unifiedEmployeesRouter.get(
  "/employees",
  requireAuth,
  requireRole("SUPER_ADMIN", "SCHOOL_ADMIN"),
  async (req, res, next) => {
    try {
      const isSuperAdmin = req.authUser!.role === "SUPER_ADMIN";
      const allowedBranchIds = isSuperAdmin ? [] : await getAuthorizedBranchIds(req.authUser!.id);

      const q = String(req.query.q || "").trim();
      const status = String(req.query.status || "ALL").toUpperCase();
      const departmentId = String(req.query.departmentId || "").trim();
      const jobPositionId = String(req.query.jobPositionId || "").trim();
      const schoolId = String(req.query.schoolId || "").trim();
      const page = Math.max(1, Number(req.query.page || 1));
      const pageSize = Math.min(50, Math.max(5, Number(req.query.pageSize || 12)));

      if (!isSuperAdmin && schoolId && !allowedBranchIds.includes(schoolId)) {
        throw new HttpError(403, "You are not authorized to filter by another branch.");
      }

      if (!isSuperAdmin && allowedBranchIds.length === 0) {
        res.json({ items: [], total: 0, page, pageSize, totalPages: 1 });
        return;
      }

      const assignmentFilter: Prisma.EmployeeAssignmentWhereInput = {
        status: "ACTIVE",
        ...(isSuperAdmin ? {} : { schoolId: { in: allowedBranchIds } }),
        ...(schoolId ? { schoolId } : {}),
        ...(departmentId ? { departmentId } : {}),
        ...(jobPositionId ? { jobPositionId } : {}),
      };

      const hasAssignmentFilter = Boolean(schoolId || departmentId || jobPositionId);

      const where: Prisma.EmployeeWhereInput = {
        ...buildEmployeeScopeWhere(isSuperAdmin, allowedBranchIds),
        ...(status === "ACTIVE" ? { status: "ACTIVE" } : status === "DISABLED" || status === "INACTIVE" ? { status: "DISABLED" } : {}),
        ...(hasAssignmentFilter ? { assignments: { some: assignmentFilter } } : {}),
        ...(q
          ? {
              OR: [
                { employeeCode: { contains: q, mode: "insensitive" } },
                { firstName: { contains: q, mode: "insensitive" } },
                { middleName: { contains: q, mode: "insensitive" } },
                { lastName: { contains: q, mode: "insensitive" } },
                { phone: { contains: q, mode: "insensitive" } },
                { email: { contains: q, mode: "insensitive" } },
              ],
            }
          : {}),
      };

      const [total, rows] = await Promise.all([
        prisma.employee.count({ where }),
        prisma.employee.findMany({
          where,
          include: {
            assignments: {
              where: isSuperAdmin ? {} : { schoolId: { in: allowedBranchIds } },
              include: {
                school: { select: { id: true, name: true, code: true } },
                department: { select: { id: true, name: true } },
                jobPosition: { select: { id: true, name: true, permissionScope: true } },
              },
              orderBy: [{ status: "asc" }, { assignedAt: "desc" }],
            },
          },
          orderBy: { createdAt: "desc" },
          skip: (page - 1) * pageSize,
          take: pageSize,
        }),
      ]);

      const items = rows.map((emp) => {
        const activeAssignments = emp.assignments.filter((a) => a.status === "ACTIVE");
        const branchMap = new Map<string, { id: string; name: string; code: string | null }>();
        for (const a of activeAssignments) {
          if (a.school && !branchMap.has(a.school.id)) {
            branchMap.set(a.school.id, a.school);
          }
        }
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
          photoUrl: emp.photoUrl,
          status: emp.status,
          activeAssignmentsCount: activeAssignments.length,
          historicalAssignmentsCount: emp.assignments.length - activeAssignments.length,
          activeAssignments: activeAssignments.map((a) => ({
            id: a.id,
            schoolId: a.schoolId,
            schoolName: a.school?.name || "",
            departmentId: a.departmentId,
            departmentName: a.department?.name || null,
            jobPositionId: a.jobPositionId,
            jobPositionName: a.jobPosition?.name || a.responsibility,
            responsibility: a.responsibility,
            status: a.status,
            assignedAt: a.assignedAt,
          })),
          assignedBranches: [...branchMap.values()],
          createdAt: emp.createdAt,
        };
      });

      res.json({
        items,
        total,
        page,
        pageSize,
        totalPages: Math.max(1, Math.ceil(total / pageSize)),
      });
    } catch (error) {
      next(error);
    }
  },
);

const registerEmployeeSchema = z.object({
  firstName: z.string().trim().min(2).max(80),
  middleName: z.string().trim().max(80).optional().nullable(),
  lastName: z.string().trim().min(2).max(80),
  phone: z.string().trim().min(5).max(30),
  email: z.string().email().optional().or(z.literal("")).nullable(),
  nationalId: z.string().trim().max(50).optional().nullable(),
  gender: z.enum(["MALE", "FEMALE"]).optional().nullable(),
  dateOfBirth: z.string().optional().nullable(),
  address: z.string().trim().max(250).optional().nullable(),
  schoolId: z.string().optional().nullable(),
  positionIds: z.array(z.string().min(1)).optional(),
  createLogin: z.boolean().optional(),
});

// 3. Unified Employee Registration (single EMP-XXXXX identity, optional branch & multi-position)
unifiedEmployeesRouter.post(
  "/employees",
  requireAuth,
  requireRole("SUPER_ADMIN", "SCHOOL_ADMIN"),
  async (req, res, next) => {
    try {
      const parsed = registerEmployeeSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new HttpError(400, "Valid employee personal details are required.");
      }

      const data = parsed.data;
      const isSuperAdmin = req.authUser!.role === "SUPER_ADMIN";
      const orgId = await resolveOrgId(req.authUser!.id);
      await ensureEmployeeTaxonomy(orgId);

      const targetSchoolId = data.schoolId?.trim() || null;
      if (!isSuperAdmin) {
        const allowed = await getAuthorizedBranchIds(req.authUser!.id);
        if (targetSchoolId) {
          await assertAdminBranchAccess(req.authUser!.id, targetSchoolId);
        } else if (allowed.length === 0) {
          throw new HttpError(403, "No authorized branch found for your account.");
        }
      }

      if (data.nationalId?.trim()) {
        const dupNat = await prisma.employee.findUnique({ where: { nationalId: data.nationalId.trim() } });
        if (dupNat) {
          throw new HttpError(409, "An employee with this National ID already exists.");
        }
      }

      const normalizedEmail = data.email?.trim().toLowerCase() || null;
      if (data.createLogin) {
        if (!normalizedEmail) {
          throw new HttpError(400, "Email is required to create portal login access.");
        }
        const existingUser = await prisma.user.findUnique({ where: { email: normalizedEmail } });
        if (existingUser) {
          throw new HttpError(409, "This email is already in use by another account.");
        }
      }

      const posIds = data.positionIds?.length ? [...new Set(data.positionIds)] : [];
      if (posIds.length > 0 && !targetSchoolId) {
        throw new HttpError(400, "Please select a branch when assigning initial job positions.");
      }

      const positions = posIds.length
        ? await prisma.jobPosition.findMany({
            where: { id: { in: posIds }, isActive: true },
            include: { category: true },
          })
        : [];
      if (positions.length !== posIds.length) {
        throw new HttpError(400, "One or more selected job positions are invalid.");
      }

      const result = await prisma.$transaction(async (tx) => {
        const employeeCode = await nextEmployeeCode(tx, orgId);
        const dob = data.dateOfBirth ? new Date(data.dateOfBirth) : null;

        const employee = await tx.employee.create({
          data: {
            employeeCode,
            organizationId: orgId,
            firstName: data.firstName,
            middleName: data.middleName?.trim() || null,
            lastName: data.lastName,
            phone: data.phone,
            email: normalizedEmail,
            nationalId: data.nationalId?.trim() || null,
            gender: data.gender || null,
            dateOfBirth: dob && !Number.isNaN(dob.getTime()) ? dob : null,
            address: data.address?.trim() || null,
            status: "ACTIVE",
          },
        });

        const assignments = [];
        for (const pos of positions) {
          const resp: ResponsibilityEnum =
            resolveApprovedPosition(pos.name)?.position.responsibility || "ADMINISTRATION";
          const createdAssignment = await tx.employeeAssignment.create({
            data: {
              employeeId: employee.id,
              schoolId: targetSchoolId!,
              departmentId: pos.categoryId,
              jobPositionId: pos.id,
              responsibility: resp,
              status: "ACTIVE",
              assignedByUserId: req.authUser!.id,
              originalEmployeeCode: employeeCode,
              allClasses: true,
              assignedClassIds: [],
            },
          });
          assignments.push(createdAssignment);
        }

        let createdUserId: string | null = null;
        if (data.createLogin && normalizedEmail) {
          const hasFinanceRole = positions.some((p) => p.category.name === "Accounting & Finance");
          const user = await tx.user.create({
            data: {
              email: normalizedEmail,
              role: hasFinanceRole ? "ACCOUNTANT" : "STAFF",
              status: "INVITED",
              firstName: data.firstName,
              lastName: `${data.middleName ? data.middleName + " " : ""}${data.lastName}`.trim(),
              phone: data.phone,
              schoolId: targetSchoolId,
              isDemo: false,
            },
          });
          createdUserId = user.id;
        }

        return { employee, assignments, createdUserId };
      });

      const setPasswordPath = result.createdUserId ? await issueSetPasswordLink(result.createdUserId) : null;

      await writeAudit({
        schoolId: targetSchoolId || "ORGANIZATION_WIDE",
        actorUserId: req.authUser!.id,
        action: "EMPLOYEE_CREATE",
        entityType: "Employee",
        entityId: result.employee.id,
        summary: `Registered Employee ${result.employee.firstName} ${result.employee.lastName} (${result.employee.employeeCode}) with ${result.assignments.length} initial assignment(s)`,
      });

      res.status(201).json({
        id: result.employee.id,
        employeeCode: result.employee.employeeCode,
        assignmentsCount: result.assignments.length,
        setPasswordPath,
      });
    } catch (error) {
      next(error);
    }
  },
);

// 4. Employee 8-Section Profile (Super Admin global, School Admin strictly branch-isolated)
unifiedEmployeesRouter.get(
  "/employees/:id/profile",
  requireAuth,
  requireRole("SUPER_ADMIN", "SCHOOL_ADMIN"),
  async (req, res, next) => {
    try {
      const id = String(req.params.id);
      const isSuperAdmin = req.authUser!.role === "SUPER_ADMIN";
      const allowedBranchIds = isSuperAdmin ? [] : await getAuthorizedBranchIds(req.authUser!.id);

      const emp = await prisma.employee.findUnique({
        where: { id },
        include: {
          assignments: {
            include: {
              school: { select: { id: true, name: true, code: true, address: true } },
              department: { select: { id: true, name: true, description: true } },
              jobPosition: { select: { id: true, name: true, description: true, permissionScope: true } },
            },
            orderBy: [{ status: "asc" }, { assignedAt: "desc" }],
          },
          staffMembers: {
            include: {
              school: { select: { id: true, name: true } },
              employments: { include: { school: true, position: { include: { category: true } } } },
            },
          },
          accountants: {
            include: { branches: { include: { school: true } } },
          },
          salaryContracts: {
            include: { school: { select: { id: true, name: true } } },
            orderBy: { createdAt: "desc" },
          },
        },
      });

      if (!emp) throw new HttpError(404, "Employee not found.");

      if (!isSuperAdmin) {
        const hasBranchAccess =
          emp.assignments.some((a) => allowedBranchIds.includes(a.schoolId)) ||
          emp.staffMembers.some((s) => allowedBranchIds.includes(s.schoolId)) ||
          emp.accountants.some((acc) => acc.branches.some((b) => allowedBranchIds.includes(b.schoolId)));
        if (!hasBranchAccess) {
          throw new HttpError(403, "You are not authorized to view an employee outside your branch.");
        }
      }

      const scopedAssignments = isSuperAdmin
        ? emp.assignments
        : emp.assignments.filter((a) => allowedBranchIds.includes(a.schoolId));

      const currentAssignments = scopedAssignments.filter((a) => a.status === "ACTIVE");
      const branchMap = new Map<string, { id: string; name: string; code: string | null; address: string | null }>();
      const deptMap = new Map<string, { departmentId: string | null; departmentName: string; positions: string[] }>();

      for (const a of currentAssignments) {
        if (a.school && !branchMap.has(a.school.id)) {
          branchMap.set(a.school.id, a.school);
        }
        const deptName = a.department?.name || "General";
        const key = a.departmentId || deptName;
        if (!deptMap.has(key)) {
          deptMap.set(key, { departmentId: a.departmentId, departmentName: deptName, positions: [] });
        }
        const posName = a.jobPosition?.name || a.responsibility;
        const entry = deptMap.get(key)!;
        if (!entry.positions.includes(posName)) entry.positions.push(posName);
      }

      const entityIds = [emp.id, ...scopedAssignments.map((a) => a.id)];
      const rawAuditEvents = await prisma.auditEvent.findMany({
        where: {
          entityId: { in: entityIds },
          ...(isSuperAdmin ? {} : { schoolId: { in: allowedBranchIds } }),
        },
        orderBy: { createdAt: "desc" },
        take: 40,
      });
      const actorIds = [...new Set(rawAuditEvents.map((e) => e.actorUserId).filter(Boolean))];
      const actors = actorIds.length
        ? await prisma.user.findMany({
            where: { id: { in: actorIds } },
            select: { id: true, firstName: true, lastName: true, email: true, role: true },
          })
        : [];
      const actorMap = new Map(actors.map((u) => [u.id, u]));
      const auditHistory = rawAuditEvents.map((ev) => ({
        ...ev,
        actor: actorMap.get(ev.actorUserId) || null,
      }));

      const scopedContracts = isSuperAdmin
        ? emp.salaryContracts
        : emp.salaryContracts.filter((c) => allowedBranchIds.includes(c.schoolId));

      res.json({
        personalInfo: {
          id: emp.id,
          firstName: emp.firstName,
          middleName: emp.middleName,
          lastName: emp.lastName,
          name: `${emp.firstName} ${emp.middleName ? emp.middleName + " " : ""}${emp.lastName}`.trim(),
          phone: emp.phone,
          email: emp.email,
          nationalId: emp.nationalId,
          gender: emp.gender,
          dateOfBirth: emp.dateOfBirth,
          address: emp.address,
          photoUrl: emp.photoUrl,
        },
        identityAndStatus: {
          employeeCode: emp.employeeCode,
          status: emp.status,
          deactivatedAt: emp.deactivatedAt,
          deactivationReason: emp.deactivationReason,
          createdAt: emp.createdAt,
        },
        currentAssignments,
        assignedBranches: [...branchMap.values()],
        departmentsAndPositions: [...deptMap.values()],
        assignmentHistory: scopedAssignments,
        employmentHistory: {
          contracts: scopedContracts,
          legacyRecordsCount:
            (isSuperAdmin ? emp.staffMembers.length : emp.staffMembers.filter((s) => allowedBranchIds.includes(s.schoolId)).length) +
            (isSuperAdmin ? emp.accountants.length : emp.accountants.filter((acc) => acc.branches.some((b) => allowedBranchIds.includes(b.schoolId))).length),
        },
        auditHistory,
      });
    } catch (error) {
      next(error);
    }
  },
);

// 5. Edit Employee Personal Profile
unifiedEmployeesRouter.patch(
  "/employees/:id",
  requireAuth,
  requireRole("SUPER_ADMIN", "SCHOOL_ADMIN"),
  async (req, res, next) => {
    try {
      const id = String(req.params.id);
      const schema = z.object({
        firstName: z.string().trim().min(2).max(80).optional(),
        middleName: z.string().trim().max(80).optional().nullable(),
        lastName: z.string().trim().min(2).max(80).optional(),
        phone: z.string().trim().min(5).max(30).optional(),
        email: z.string().email().optional().or(z.literal("")).nullable(),
        nationalId: z.string().trim().max(50).optional().nullable(),
        gender: z.enum(["MALE", "FEMALE"]).optional().nullable(),
        dateOfBirth: z.string().optional().nullable(),
        address: z.string().trim().max(250).optional().nullable(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) throw new HttpError(400, "Valid employee update fields are required.");

      const existing = await prisma.employee.findUnique({
        where: { id },
        include: { assignments: { where: { status: "ACTIVE" } } },
      });
      if (!existing) throw new HttpError(404, "Employee not found.");

      const isSuperAdmin = req.authUser!.role === "SUPER_ADMIN";
      if (!isSuperAdmin) {
        const allowed = await getAuthorizedBranchIds(req.authUser!.id);
        const hasOtherBranch = existing.assignments.some((a) => !allowed.includes(a.schoolId));
        const hasMyBranch = existing.assignments.some((a) => allowed.includes(a.schoolId));
        if (!hasMyBranch || hasOtherBranch) {
          throw new HttpError(403, "Only Super Admin can edit personal details of multi-branch employees.");
        }
      }

      const d = parsed.data;
      const updated = await prisma.employee.update({
        where: { id },
        data: {
          ...(d.firstName !== undefined ? { firstName: d.firstName } : {}),
          ...(d.middleName !== undefined ? { middleName: d.middleName || null } : {}),
          ...(d.lastName !== undefined ? { lastName: d.lastName } : {}),
          ...(d.phone !== undefined ? { phone: d.phone } : {}),
          ...(d.email !== undefined ? { email: d.email ? d.email.toLowerCase() : null } : {}),
          ...(d.nationalId !== undefined ? { nationalId: d.nationalId || null } : {}),
          ...(d.gender !== undefined ? { gender: d.gender } : {}),
          ...(d.dateOfBirth !== undefined ? { dateOfBirth: d.dateOfBirth ? new Date(d.dateOfBirth) : null } : {}),
          ...(d.address !== undefined ? { address: d.address || null } : {}),
        },
      });

      await writeAudit({
        schoolId: existing.assignments[0]?.schoolId || "ORGANIZATION_WIDE",
        actorUserId: req.authUser!.id,
        action: "EMPLOYEE_UPDATE",
        entityType: "Employee",
        entityId: updated.id,
        summary: `Updated profile for Employee ${updated.firstName} ${updated.lastName} (${updated.employeeCode || updated.id})`,
      });

      res.json(updated);
    } catch (error) {
      next(error);
    }
  },
);

// 6. Deactivate Entire Employee (distinct from ending a single branch assignment)
unifiedEmployeesRouter.post(
  "/employees/:id/deactivate",
  requireAuth,
  requireRole("SUPER_ADMIN", "SCHOOL_ADMIN"),
  async (req, res, next) => {
    try {
      const id = String(req.params.id);
      const reason =
        typeof req.body?.reason === "string" && req.body.reason.trim()
          ? req.body.reason.trim()
          : "Employee deactivated by administrator";

      const emp = await prisma.employee.findUnique({
        where: { id },
        include: {
          assignments: { where: { status: "ACTIVE" } },
          staffMembers: { select: { userId: true } },
          accountants: { select: { userId: true } },
        },
      });
      if (!emp) throw new HttpError(404, "Employee not found.");

      const isSuperAdmin = req.authUser!.role === "SUPER_ADMIN";
      if (!isSuperAdmin) {
        const allowed = await getAuthorizedBranchIds(req.authUser!.id);
        const worksInOtherBranch = emp.assignments.some((a) => !allowed.includes(a.schoolId));
        if (worksInOtherBranch) {
          throw new HttpError(403, "Cannot deactivate a multi-branch employee from a single branch. End only your branch assignment instead.");
        }
      }

      const now = new Date();
      const userIds = [
        ...emp.staffMembers.map((s) => s.userId).filter((u): u is string => Boolean(u)),
        ...emp.accountants.map((a) => a.userId),
      ];
      if (emp.email) {
        const emailUser = await prisma.user.findUnique({ where: { email: emp.email.toLowerCase() }, select: { id: true } });
        if (emailUser && !userIds.includes(emailUser.id)) userIds.push(emailUser.id);
      }

      await prisma.$transaction(async (tx) => {
        await tx.employee.update({
          where: { id },
          data: {
            status: "DISABLED",
            deactivatedAt: now,
            deactivatedByUserId: req.authUser!.id,
            deactivationReason: reason,
          },
        });

        await tx.employeeAssignment.updateMany({
          where: { employeeId: id, status: "ACTIVE" },
          data: {
            status: "INACTIVE",
            deactivatedAt: now,
            endedByUserId: req.authUser!.id,
            endReason: `Employee deactivated: ${reason}`,
          },
        });

        if (userIds.length > 0) {
          await tx.user.updateMany({
            where: { id: { in: userIds } },
            data: { status: "DISABLED" },
          });
          await tx.refreshToken.updateMany({
            where: { userId: { in: userIds }, revokedAt: null },
            data: { revokedAt: now },
          });
        }
      });

      await writeAudit({
        schoolId: emp.assignments[0]?.schoolId || "ORGANIZATION_WIDE",
        actorUserId: req.authUser!.id,
        action: "EMPLOYEE_DEACTIVATE",
        entityType: "Employee",
        entityId: emp.id,
        summary: `Deactivated Employee ${emp.firstName} ${emp.lastName} (${emp.employeeCode || emp.id}): ${reason}`,
      });

      res.json({ ok: true, status: "DISABLED", employeeCode: emp.employeeCode });
    } catch (error) {
      next(error);
    }
  },
);

// 7. Reactivate Employee (preserves original EMP-XXXXX ID)
unifiedEmployeesRouter.post(
  "/employees/:id/reactivate",
  requireAuth,
  requireRole("SUPER_ADMIN", "SCHOOL_ADMIN"),
  async (req, res, next) => {
    try {
      const id = String(req.params.id);
      const emp = await prisma.employee.findUnique({
        where: { id },
        include: {
          assignments: { select: { schoolId: true } },
          staffMembers: { select: { userId: true } },
          accountants: { select: { userId: true } },
        },
      });
      if (!emp) throw new HttpError(404, "Employee not found.");

      const isSuperAdmin = req.authUser!.role === "SUPER_ADMIN";
      if (!isSuperAdmin) {
        const allowed = await getAuthorizedBranchIds(req.authUser!.id);
        const hasMyBranch = emp.assignments.some((a) => allowed.includes(a.schoolId));
        if (!hasMyBranch) {
          throw new HttpError(403, "You are not authorized to reactivate this employee.");
        }
      }

      const userIds = [
        ...emp.staffMembers.map((s) => s.userId).filter((u): u is string => Boolean(u)),
        ...emp.accountants.map((a) => a.userId),
      ];
      if (emp.email) {
        const emailUser = await prisma.user.findUnique({ where: { email: emp.email.toLowerCase() }, select: { id: true } });
        if (emailUser && !userIds.includes(emailUser.id)) userIds.push(emailUser.id);
      }

      await prisma.$transaction(async (tx) => {
        await tx.employee.update({
          where: { id },
          data: {
            status: "ACTIVE",
            deactivatedAt: null,
            deactivatedByUserId: null,
            deactivationReason: null,
          },
        });
        if (userIds.length > 0) {
          await tx.user.updateMany({
            where: { id: { in: userIds }, status: "DISABLED" },
            data: { status: "ACTIVE" },
          });
        }
      });

      await writeAudit({
        schoolId: emp.assignments[0]?.schoolId || "ORGANIZATION_WIDE",
        actorUserId: req.authUser!.id,
        action: "EMPLOYEE_REACTIVATE",
        entityType: "Employee",
        entityId: emp.id,
        summary: `Reactivated Employee ${emp.firstName} ${emp.lastName} preserving ID ${emp.employeeCode || emp.id}`,
      });

      res.json({ ok: true, status: "ACTIVE", employeeCode: emp.employeeCode });
    } catch (error) {
      next(error);
    }
  },
);
