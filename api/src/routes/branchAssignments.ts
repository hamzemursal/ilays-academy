import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { HttpError } from "../middleware/error.js";
import { assertAdminBranchAccess } from "../lib/branchAuthorization.js";
import { writeAudit } from "../lib/audit.js";
import { nextEmployeeCode } from "./employeeManagement.js";
import { resolveApprovedPosition } from "../lib/employeeTaxonomy.js";

export const branchAssignmentRouter = Router();

const assignResponsibilitySchema = z.object({
  employeeId: z.string().min(1, "Employee ID is required"),
  schoolId: z.string().min(1, "Branch/School ID is required"),
  departmentId: z.string().optional().nullable(),
  jobPositionId: z.string().optional().nullable(),
  positionIds: z.array(z.string().min(1)).optional(),
  responsibility: z.enum(["ATTENDANCE", "ADMINISTRATION", "FINANCE", "ACCOUNTING", "GUARD", "RECEPTIONIST", "CLEANING"]).optional(),
  allClasses: z.boolean().default(true),
  assignedClassIds: z.array(z.string()).default([]),
});

/**
 * 1. Assign responsibility to Employee in a specific Branch
 * Super Admin or School Admin (authorized for this branch) can assign.
 */
branchAssignmentRouter.post(
  "/branch-assignments",
  requireAuth,
  requireRole("SUPER_ADMIN", "SCHOOL_ADMIN"),
  async (req, res, next) => {
    try {
      const parsed = assignResponsibilitySchema.safeParse(req.body);
      if (!parsed.success) {
        throw new HttpError(400, parsed.error.errors.map((e) => e.message).join(", "));
      }

      const { employeeId, schoolId, departmentId, jobPositionId, positionIds, responsibility, allClasses, assignedClassIds } = parsed.data;

      // Enforce Branch Isolation: School Admin must belong to this branch
      if (req.authUser!.role === "SCHOOL_ADMIN") {
        await assertAdminBranchAccess(req.authUser!.id, schoolId);
      }

      // Verify or auto-link Employee
      let resolvedEmployeeId = employeeId;
      let employee = await prisma.employee.findUnique({
        where: { id: employeeId },
      });

      // If employeeId passed is actually a staffMemberId or employee is missing, resolve via StaffMember
      if (!employee) {
        const staff = await prisma.staffMember.findUnique({
          where: { id: employeeId },
        });
        if (staff) {
          if (staff.employeeId) {
            resolvedEmployeeId = staff.employeeId;
            employee = await prisma.employee.findUnique({ where: { id: staff.employeeId } });
          } else {
            let existingEmp = await prisma.employee.findFirst({
              where: { organizationId: staff.organizationId, phone: staff.phone },
            });
            if (!existingEmp) {
              const empCode = await nextEmployeeCode(prisma, staff.organizationId);
              existingEmp = await prisma.employee.create({
                data: {
                  employeeCode: empCode,
                  organizationId: staff.organizationId,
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
            resolvedEmployeeId = existingEmp.id;
            employee = existingEmp;
          }
        }
      }

      if (!employee) {
        throw new HttpError(404, "Employee profile not found.");
      }

      if (employee.status !== "ACTIVE") {
        throw new HttpError(400, "Cannot assign an inactive employee. Reactivate the employee first.");
      }

      // Ensure employee has a permanent EMP-XXXXX code
      if (!employee.employeeCode) {
        const empCode = await nextEmployeeCode(prisma, employee.organizationId);
        employee = await prisma.employee.update({
          where: { id: employee.id },
          data: { employeeCode: empCode },
        });
      }

      // Verify Branch exists
      const school = await prisma.school.findUnique({
        where: { id: schoolId },
      });
      if (!school) {
        throw new HttpError(404, "Branch/School not found.");
      }

      // Attendance validation:
      if (!allClasses && assignedClassIds.length > 0) {
        const validClasses = await prisma.classGroup.findMany({
          where: {
            id: { in: assignedClassIds },
            schoolId: schoolId,
          },
          select: { id: true },
        });
        if (validClasses.length !== assignedClassIds.length) {
          throw new HttpError(400, "All assigned classes must belong to the selected branch.");
        }
      }

      // Resolve one or multiple job positions (or legacy responsibility)
      const requestedPosIds = positionIds && positionIds.length > 0
        ? [...new Set(positionIds)]
        : jobPositionId
          ? [jobPositionId]
          : [];

      const createdAssignments = [];

      if (requestedPosIds.length > 0) {
        const positions = await prisma.jobPosition.findMany({
          where: { id: { in: requestedPosIds }, isActive: true },
          include: { category: true },
        });
        if (positions.length !== requestedPosIds.length) {
          throw new HttpError(400, "One or more selected job positions are invalid or inactive.");
        }

        for (const pos of positions) {
          if (departmentId && pos.categoryId !== departmentId) {
            throw new HttpError(400, `Job position ${pos.name} does not belong to the selected department.`);
          }
          const resolvedMeta = resolveApprovedPosition(pos.name);
          const resolvedResp = responsibility || resolvedMeta?.position.responsibility || "ADMINISTRATION";

          const dup = await prisma.employeeAssignment.findFirst({
            where: {
              employeeId: resolvedEmployeeId,
              schoolId,
              jobPositionId: pos.id,
              status: "ACTIVE",
            },
          });
          if (dup) {
            throw new HttpError(409, `Employee already holds an ACTIVE ${pos.name} assignment at ${school.name}.`);
          }

          const assignment = await prisma.employeeAssignment.create({
            data: {
              employeeId: resolvedEmployeeId,
              schoolId,
              departmentId: pos.categoryId,
              jobPositionId: pos.id,
              responsibility: resolvedResp,
              status: "ACTIVE",
              assignedByUserId: req.authUser!.id,
              originalEmployeeCode: employee.employeeCode || employee.id,
              allClasses: resolvedResp === "ATTENDANCE" ? allClasses : true,
              assignedClassIds: resolvedResp === "ATTENDANCE" && !allClasses ? assignedClassIds : [],
            },
            include: {
              school: { select: { id: true, name: true, code: true } },
              department: { select: { id: true, name: true } },
              jobPosition: { select: { id: true, name: true, permissionScope: true } },
              employee: { select: { id: true, employeeCode: true, firstName: true, lastName: true, email: true, phone: true } },
            },
          });
          createdAssignments.push(assignment);

          await writeAudit({
            schoolId,
            actorUserId: req.authUser!.id,
            action: "ASSIGNMENT_CREATE",
            entityType: "EmployeeAssignment",
            entityId: assignment.id,
            summary: `Assigned ${pos.name} (${pos.category.name}) to ${employee.firstName} ${employee.lastName} (${employee.employeeCode || employee.id}) at ${school.name}`,
          });
        }

        res.status(201).json(requestedPosIds.length === 1 && !positionIds ? createdAssignments[0] : { assignments: createdAssignments });
        return;
      }

      if (!responsibility) {
        throw new HttpError(400, "Either jobPositionId/positionIds or responsibility is required.");
      }

      // Check if an ACTIVE assignment already exists for this (employee, branch, responsibility)
      const existingActive = await prisma.employeeAssignment.findFirst({
        where: {
          employeeId: resolvedEmployeeId,
          schoolId,
          responsibility,
          status: "ACTIVE",
        },
      });

      if (existingActive) {
        throw new HttpError(
          409,
          `This employee already has an ACTIVE assignment for ${responsibility} at ${school.name}.`
        );
      }

      const assignment = await prisma.employeeAssignment.create({
        data: {
          employeeId: resolvedEmployeeId,
          schoolId,
          departmentId: departmentId || null,
          responsibility,
          status: "ACTIVE",
          assignedByUserId: req.authUser!.id,
          originalEmployeeCode: employee.employeeCode || employee.id,
          allClasses: responsibility === "ATTENDANCE" ? allClasses : true,
          assignedClassIds: responsibility === "ATTENDANCE" && !allClasses ? assignedClassIds : [],
        },
        include: {
          school: { select: { id: true, name: true, code: true } },
          department: { select: { id: true, name: true } },
          jobPosition: { select: { id: true, name: true, permissionScope: true } },
          employee: { select: { id: true, employeeCode: true, firstName: true, lastName: true, email: true, phone: true } },
        },
      });

      // Central audit logging
      await writeAudit({
        schoolId,
        actorUserId: req.authUser!.id,
        action: "ASSIGNMENT_CREATE",
        entityType: "EmployeeAssignment",
        entityId: assignment.id,
        summary: `Assigned ${responsibility} responsibility to employee ${employee.firstName} ${employee.lastName} (${employee.employeeCode || resolvedEmployeeId}) at branch ${school.name}`,
      });

      res.status(201).json(assignment);
    } catch (error) {
      next(error);
    }
  }
);

/**
 * 2. Revoke / Deactivate a Branch Assignment
 * Preserves historical records by setting status = INACTIVE and deactivatedAt = now()
 */
branchAssignmentRouter.delete(
  "/branch-assignments/:id",
  requireAuth,
  requireRole("SUPER_ADMIN", "SCHOOL_ADMIN"),
  async (req, res, next) => {
    try {
      const assignmentId = String(req.params.id);

      const assignment = await prisma.employeeAssignment.findUnique({
        where: { id: assignmentId },
      });
      if (!assignment) {
        throw new HttpError(404, "Assignment not found.");
      }

      // Branch isolation for School Admin
      if (req.authUser!.role === "SCHOOL_ADMIN") {
        await assertAdminBranchAccess(req.authUser!.id, assignment.schoolId);
      }

      // Soft revoke: preserve history! Never deactivates the employee itself.
      const reason = typeof req.body?.reason === "string" && req.body.reason.trim()
        ? req.body.reason.trim()
        : "Assignment ended by administrator";
      const updated = await prisma.employeeAssignment.update({
        where: { id: assignmentId },
        data: {
          status: "INACTIVE",
          deactivatedAt: new Date(),
          endedByUserId: req.authUser!.id,
          endReason: reason,
        },
      });

      // Central audit logging
      await writeAudit({
        schoolId: assignment.schoolId,
        actorUserId: req.authUser!.id,
        action: "ASSIGNMENT_REVOKE",
        entityType: "EmployeeAssignment",
        entityId: assignment.id,
        summary: `Ended ${assignment.responsibility} assignment for employee ${assignment.originalEmployeeCode} (${reason})`,
      });

      res.json({ success: true, message: "Assignment ended successfully.", assignment: updated });
    } catch (error) {
      next(error);
    }
  }
);

/**
 * 2b. Change Job Position on an Active Assignment (preserves history by closing old and creating new)
 */
branchAssignmentRouter.patch(
  "/branch-assignments/:id/position",
  requireAuth,
  requireRole("SUPER_ADMIN", "SCHOOL_ADMIN"),
  async (req, res, next) => {
    try {
      const assignmentId = String(req.params.id);
      const schema = z.object({
        jobPositionId: z.string().min(1),
        reason: z.string().trim().max(250).optional(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) throw new HttpError(400, "Valid jobPositionId is required.");

      const existing = await prisma.employeeAssignment.findUnique({
        where: { id: assignmentId },
        include: { jobPosition: true, employee: true, school: true },
      });
      if (!existing) throw new HttpError(404, "Assignment not found.");
      if (existing.status !== "ACTIVE") {
        throw new HttpError(400, "Only active assignments can change job positions.");
      }

      if (req.authUser!.role === "SCHOOL_ADMIN") {
        await assertAdminBranchAccess(req.authUser!.id, existing.schoolId);
      }

      const newPos = await prisma.jobPosition.findUnique({
        where: { id: parsed.data.jobPositionId },
        include: { category: true },
      });
      if (!newPos || !newPos.isActive) {
        throw new HttpError(400, "Selected job position is invalid or inactive.");
      }

      const resolvedResp = resolveApprovedPosition(newPos.name)?.position.responsibility || existing.responsibility;
      const reason = parsed.data.reason || `Position changed from ${existing.jobPosition?.name || existing.responsibility} to ${newPos.name}`;

      const nextAssignment = await prisma.$transaction(async (tx) => {
        const created = await tx.employeeAssignment.create({
          data: {
            employeeId: existing.employeeId,
            schoolId: existing.schoolId,
            departmentId: newPos.categoryId,
            jobPositionId: newPos.id,
            responsibility: resolvedResp,
            status: "ACTIVE",
            assignedByUserId: req.authUser!.id,
            originalEmployeeCode: existing.originalEmployeeCode,
            allClasses: resolvedResp === "ATTENDANCE" ? existing.allClasses : true,
            assignedClassIds: resolvedResp === "ATTENDANCE" ? existing.assignedClassIds : [],
          },
          include: {
            school: { select: { id: true, name: true, code: true } },
            department: { select: { id: true, name: true } },
            jobPosition: { select: { id: true, name: true, permissionScope: true } },
          },
        });

        await tx.employeeAssignment.update({
          where: { id: existing.id },
          data: {
            status: "INACTIVE",
            deactivatedAt: new Date(),
            endedByUserId: req.authUser!.id,
            endReason: reason,
            replacedByAssignmentId: created.id,
          },
        });

        return created;
      });

      await writeAudit({
        schoolId: existing.schoolId,
        actorUserId: req.authUser!.id,
        action: "ASSIGNMENT_POSITION_CHANGE",
        entityType: "EmployeeAssignment",
        entityId: nextAssignment.id,
        summary: `${reason} for ${existing.originalEmployeeCode} at ${existing.school.name}`,
      });

      res.json({ ok: true, previousAssignmentId: existing.id, assignment: nextAssignment });
    } catch (error) {
      next(error);
    }
  }
);

/**
 * 3. List Assignments for a Branch (with School Admin isolation)
 */
branchAssignmentRouter.get(
  "/branches/:schoolId/assignments",
  requireAuth,
  requireRole("SUPER_ADMIN", "SCHOOL_ADMIN"),
  async (req, res, next) => {
    try {
      const schoolId = String(req.params.schoolId);

      if (req.authUser!.role === "SCHOOL_ADMIN") {
        await assertAdminBranchAccess(req.authUser!.id, schoolId);
      }

      const assignments = await prisma.employeeAssignment.findMany({
        where: { schoolId },
        include: {
          employee: {
            select: {
              id: true,
              employeeCode: true,
              firstName: true,
              lastName: true,
              email: true,
              phone: true,
            },
          },
          department: { select: { id: true, name: true } },
          jobPosition: { select: { id: true, name: true, permissionScope: true } },
          school: {
            select: {
              id: true,
              name: true,
              code: true,
            },
          },
        },
        orderBy: [{ status: "asc" }, { assignedAt: "desc" }],
      });

      res.json(assignments);
    } catch (error) {
      next(error);
    }
  }
);

/**
 * 3b. List Classes belonging to a Branch (for Attendance Scope selector)
 */
branchAssignmentRouter.get(
  "/branches/:schoolId/classes",
  requireAuth,
  requireRole("SUPER_ADMIN", "SCHOOL_ADMIN"),
  async (req, res, next) => {
    try {
      const schoolId = String(req.params.schoolId);

      if (req.authUser!.role === "SCHOOL_ADMIN") {
        await assertAdminBranchAccess(req.authUser!.id, schoolId);
      }

      const classes = await prisma.classGroup.findMany({
        where: { schoolId },
        select: {
          id: true,
          level: true,
          academicYear: {
            select: { id: true, name: true, isCurrent: true },
          },
          sections: {
            select: { id: true, name: true },
          },
        },
        orderBy: [{ academicYear: { isCurrent: "desc" } }, { level: "asc" }],
      });

      res.json(classes);
    } catch (error) {
      next(error);
    }
  }
);

/**
 * 4. List an Employee's Assignments across all branches (Super Admin, School Admin, or Employee themselves)
 */
branchAssignmentRouter.get(
  "/employees/:employeeId/assignments",
  requireAuth,
  async (req, res, next) => {
    try {
      const employeeId = String(req.params.employeeId);

      // Verify authorization: Super Admin, or School Admin (filtered to their school), or the employee themself
      const user = req.authUser!;

      let schoolFilter = {};
      if (user.role === "SCHOOL_ADMIN") {
        const adminAssoc = await prisma.adminSchool.findMany({
          where: { admin: { userId: user.id }, status: "ACTIVE" },
          select: { schoolId: true },
        });
        const allowedSchoolIds = adminAssoc.map((a) => a.schoolId);
        schoolFilter = { schoolId: { in: allowedSchoolIds } };
      } else if (user.role !== "SUPER_ADMIN") {
        // Staff/Teacher/Accountant requesting their own assignments
        const staff = await prisma.staffMember.findFirst({
          where: { userId: user.id },
          select: { employeeId: true },
        });
        const teacher = await prisma.teacher.findFirst({
          where: { userId: user.id },
          select: { employeeId: true },
        });
        const accountant = await prisma.accountant.findFirst({
          where: { userId: user.id },
          select: { employeeId: true },
        });

        const myEmployeeId = staff?.employeeId || teacher?.employeeId || accountant?.employeeId;
        if (!myEmployeeId || myEmployeeId !== employeeId) {
          throw new HttpError(403, "You can only view your own assignments.");
        }
      }

      const assignments = await prisma.employeeAssignment.findMany({
        where: {
          employeeId,
          ...schoolFilter,
        },
        include: {
          school: { select: { id: true, name: true, code: true } },
        },
        orderBy: [{ status: "asc" }, { assignedAt: "desc" }],
      });

      res.json(assignments);
    } catch (error) {
      next(error);
    }
  }
);

/**
 * 5. Permanent Employee Deletion (Super Admin only)
 * Archives Employee identity into DeletedEmployeeArchive.
 * Sets employeeId to NULL in EmployeeAssignment (ON DELETE SET NULL) while preserving
 * assignment history, originalEmployeeCode, timestamps, and transactional records.
 */
branchAssignmentRouter.delete(
  "/superadmin/employees/:id/permanent",
  requireAuth,
  requireRole("SUPER_ADMIN"),
  async (req, res, next) => {
    try {
      const employeeId = String(req.params.id);
      const reason = String(req.body.reason || "Permanent deletion by Super Admin");

      const employee = await prisma.employee.findUnique({
        where: { id: employeeId },
      });
      if (!employee) {
        throw new HttpError(404, "Employee not found.");
      }

      await prisma.$transaction(async (tx) => {
        // 1. Archive identity
        await tx.deletedEmployeeArchive.create({
          data: {
            employeeCode: employee.id,
            employeeId: employee.id,
            firstName: employee.firstName,
            lastName: employee.lastName,
            email: employee.email,
            phone: employee.phone,
            deletedByUserId: req.authUser!.id,
            reason,
          },
        });

        // 2. Set employeeId to null in EmployeeAssignment (retaining originalEmployeeCode & assignment history)
        await tx.employeeAssignment.updateMany({
          where: { employeeId },
          data: {
            employeeId: null,
            status: "INACTIVE",
            deactivatedAt: new Date(),
          },
        });

        // 3. Nullify employeeId link in linked profiles without deleting them
        await tx.staffMember.updateMany({
          where: { employeeId },
          data: { employeeId: null },
        });
        await tx.teacher.updateMany({
          where: { employeeId },
          data: { employeeId: null },
        });
        await tx.schoolAdmin.updateMany({
          where: { employeeId },
          data: { employeeId: null },
        });
        await tx.accountant.updateMany({
          where: { employeeId },
          data: { employeeId: null },
        });

        // 4. Delete the Employee master record
        await tx.employee.delete({
          where: { id: employeeId },
        });
      });

      res.json({
        success: true,
        message: "Employee archived and permanently removed without cascade data loss.",
      });
    } catch (error) {
      next(error);
    }
  }
);
