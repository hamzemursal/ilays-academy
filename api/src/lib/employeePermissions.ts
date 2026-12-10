import { Request, Response, NextFunction } from "express";
import { ResponsibilityEnum } from "@prisma/client";
import { prisma } from "./prisma.js";
import { HttpError } from "../middleware/error.js";
import { assertAdminBranchAccess } from "./branchAuthorization.js";
import { getLinkedEmployeeId } from "../middleware/assignmentAuth.js";

export type EmployeePermission =
  | "attendance:read"
  | "attendance:write"
  | "visitors:read"
  | "visitors:write"
  | "reception:read"
  | "office:read"
  | "records:read"
  | "documents:read"
  | "announcements:read"
  | "finance:read"
  | "finance:write"
  | "accounting:read"
  | "accounting:write"
  | "fees:read"
  | "fees:collect"
  | "fees:write"
  | "receipts:write"
  | "cashier:reconcile"
  | "security:read"
  | "gate:read"
  | "facility:cleaning";

const POSITION_PERMISSIONS: Record<string, EmployeePermission[]> = {
  "attendance officer": ["attendance:read", "attendance:write"],
  receptionist: ["visitors:read", "visitors:write", "reception:read"],
  "office assistant": ["office:read"],
  "records clerk": ["records:read", "documents:read"],
  secretary: ["office:read", "announcements:read"],
  accountant: ["finance:read", "finance:write", "accounting:read", "accounting:write", "fees:read", "fees:write", "fees:collect", "receipts:write"],
  "fees collection officer": ["fees:read", "fees:collect", "receipts:write"],
  cashier: ["fees:read", "fees:collect", "cashier:reconcile", "receipts:write"],
  "finance assistant": ["finance:read", "fees:read"],
  "security guard": ["security:read", "visitors:read", "visitors:write"],
  gatekeeper: ["gate:read", "visitors:read", "visitors:write"],
  cleaner: ["facility:cleaning"],
};

const RESPONSIBILITY_FALLBACK_PERMISSIONS: Record<ResponsibilityEnum, EmployeePermission[]> = {
  ATTENDANCE: ["attendance:read", "attendance:write"],
  ADMINISTRATION: ["office:read"],
  FINANCE: ["fees:read", "fees:collect", "receipts:write"],
  ACCOUNTING: ["finance:read", "finance:write", "accounting:read", "accounting:write", "fees:read", "fees:write"],
  GUARD: ["security:read", "visitors:read", "visitors:write"],
  RECEPTIONIST: ["visitors:read", "visitors:write", "reception:read"],
  CLEANING: ["facility:cleaning"],
};

export function permissionsForAssignment(positionName: string | null | undefined, responsibility: ResponsibilityEnum): EmployeePermission[] {
  if (positionName) {
    const mapped = POSITION_PERMISSIONS[positionName.trim().toLowerCase()];
    if (mapped) return mapped;
  }
  return RESPONSIBILITY_FALLBACK_PERMISSIONS[responsibility] ?? [];
}

/**
 * Computes effective permissions for an employee at a specific branch.
 * Inactive employees or inactive assignments yield zero permissions.
 */
export async function getEmployeeBranchPermissions(employeeId: string, schoolId: string): Promise<EmployeePermission[]> {
  const employee = await prisma.employee.findUnique({
    where: { id: employeeId },
    select: { status: true },
  });
  if (!employee || employee.status !== "ACTIVE") {
    return [];
  }

  const assignments = await prisma.employeeAssignment.findMany({
    where: {
      employeeId,
      schoolId,
      status: "ACTIVE",
    },
    include: {
      jobPosition: { select: { name: true } },
    },
  });

  const perms = new Set<EmployeePermission>();
  for (const a of assignments) {
    for (const p of permissionsForAssignment(a.jobPosition?.name, a.responsibility)) {
      perms.add(p);
    }
  }
  return [...perms];
}

export function requireEmployeePermission(
  requiredPermission: EmployeePermission,
  getSchoolId?: (req: Request) => string | undefined,
) {
  return async (req: Request, _res: Response, next: NextFunction) => {
    try {
      if (!req.authUser) {
        throw new HttpError(401, "Authentication is required.");
      }

      if (req.authUser.role === "SUPER_ADMIN") {
        return next();
      }

      const schoolId =
        (getSchoolId ? getSchoolId(req) : undefined) ||
        (req.query.schoolId as string) ||
        (req.body?.schoolId as string) ||
        (req.params?.schoolId as string) ||
        req.authUser.schoolId;

      if (!schoolId) {
        throw new HttpError(400, "Branch context (schoolId) is required.");
      }

      if (req.authUser.role === "SCHOOL_ADMIN") {
        await assertAdminBranchAccess(req.authUser.id, schoolId);
        return next();
      }

      const employeeId = await getLinkedEmployeeId(req.authUser.id);
      if (!employeeId) {
        throw new HttpError(403, "No employee identity linked to this account.");
      }

      const perms = await getEmployeeBranchPermissions(employeeId, schoolId);
      if (!perms.includes(requiredPermission)) {
        throw new HttpError(
          403,
          `Missing authorized permission (${requiredPermission}) for this branch.`,
        );
      }

      next();
    } catch (error) {
      next(error);
    }
  };
}
