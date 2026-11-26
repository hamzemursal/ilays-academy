import { Request, Response, NextFunction } from "express";
import { HttpError } from "./error.js";
import { prisma } from "../lib/prisma.js";
import { ResponsibilityEnum, EmployeeAssignment } from "@prisma/client";

declare global {
  namespace Express {
    interface Request {
      employeeAssignment?: EmployeeAssignment;
    }
  }
}

/**
 * Helper to extract employeeId linked to a user account
 */
export async function getLinkedEmployeeId(userId: string): Promise<string | null> {
  const staff = await prisma.staffMember.findFirst({
    where: { userId },
    select: { employeeId: true },
  });
  if (staff?.employeeId) return staff.employeeId;

  const teacher = await prisma.teacher.findFirst({
    where: { userId },
    select: { employeeId: true },
  });
  if (teacher?.employeeId) return teacher.employeeId;

  const accountant = await prisma.accountant.findFirst({
    where: { userId },
    select: { employeeId: true },
  });
  if (accountant?.employeeId) return accountant.employeeId;

  const admin = await prisma.schoolAdmin.findFirst({
    where: { userId },
    select: { employeeId: true },
  });
  return admin?.employeeId || null;
}

/**
 * Middleware: requireActiveAssignment
 * Verifies that the authenticated user has an ACTIVE assignment for a specific responsibility in a given branch.
 * Super Admin retains full global bypass.
 * School Admin retains full authority within their assigned branch.
 * For STAFF / others, validates active EmployeeAssignment for that specific responsibility and branch.
 */
export function requireActiveAssignment(
  responsibility: ResponsibilityEnum,
  getSchoolId?: (req: Request) => string | undefined
) {
  return async (req: Request, _res: Response, next: NextFunction) => {
    try {
      if (!req.authUser) {
        throw new HttpError(401, "Authentication is required.");
      }

      // 1. Super Admin has global oversight
      if (req.authUser.role === "SUPER_ADMIN") {
        return next();
      }

      // Determine target school ID
      const schoolId =
        (getSchoolId ? getSchoolId(req) : undefined) ||
        (req.query.schoolId as string) ||
        (req.body?.schoolId as string) ||
        (req.params?.schoolId as string) ||
        req.authUser.schoolId;

      if (!schoolId) {
        throw new HttpError(400, "Branch context (schoolId) is required.");
      }

      // 2. School Admin has authority over their own assigned branch
      if (req.authUser.role === "SCHOOL_ADMIN") {
        const adminAssoc = await prisma.adminSchool.findFirst({
          where: {
            admin: { userId: req.authUser.id },
            schoolId,
            status: "ACTIVE",
          },
        });
        if (adminAssoc || req.authUser.schoolId === schoolId) {
          return next();
        }
        throw new HttpError(403, "School Admin is restricted to their own assigned branch.");
      }

      // 3. For Staff, Teacher, Accountant, or other employees: check active EmployeeAssignment
      const employeeId = await getLinkedEmployeeId(req.authUser.id);
      if (!employeeId) {
        throw new HttpError(403, `No employee identity linked to this account.`);
      }

      const activeAssignment = await prisma.employeeAssignment.findFirst({
        where: {
          employeeId,
          schoolId,
          responsibility,
          status: "ACTIVE",
        },
      });

      if (!activeAssignment) {
        throw new HttpError(
          403,
          `You do not have an active assignment for ${responsibility} at this branch.`
        );
      }

      req.employeeAssignment = activeAssignment;
      next();
    } catch (error) {
      next(error);
    }
  };
}

/**
 * Validate that an employee with an ATTENDANCE assignment has access to a specific class group or section.
 * - Super Admin & School Admin: authorized for the whole school.
 * - Teacher: authorized for their assigned sections.
 * - Employee with ATTENDANCE assignment:
 *     - If allClasses = true: authorized for all classes in that branch.
 *     - If allClasses = false: authorized ONLY if classGroupId is in assignedClassIds.
 */
export async function assertAttendanceClassScope(
  req: Request,
  schoolId: string,
  classGroupId: string
): Promise<void> {
  const user = req.authUser!;
  if (user.role === "SUPER_ADMIN") return;

  if (user.role === "SCHOOL_ADMIN") {
    const adminAssoc = await prisma.adminSchool.findFirst({
      where: {
        admin: { userId: user.id },
        schoolId,
        status: "ACTIVE",
      },
    });
    if (!adminAssoc && user.schoolId !== schoolId) {
      throw new HttpError(403, "School Admin is not authorized for this branch.");
    }
    return;
  }

  if (user.role === "TEACHER") {
    // Teacher section authorization handled separately in section lookup
    return;
  }

  // Employee / Staff scope enforcement
  const employeeId = await getLinkedEmployeeId(user.id);
  if (!employeeId) {
    throw new HttpError(403, "No employee record linked to account.");
  }

  const assignment = await prisma.employeeAssignment.findFirst({
    where: {
      employeeId,
      schoolId,
      responsibility: "ATTENDANCE",
      status: "ACTIVE",
    },
  });

  if (!assignment) {
    throw new HttpError(403, "You do not have an active ATTENDANCE assignment at this branch.");
  }

  if (!assignment.allClasses) {
    if (!assignment.assignedClassIds || !assignment.assignedClassIds.includes(classGroupId)) {
      throw new HttpError(
        403,
        "You are not authorized to view or record attendance for this specific class."
      );
    }
  }
}
