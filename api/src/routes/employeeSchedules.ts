import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { HttpError } from "../middleware/error.js";
import { assertAdminBranchAccess } from "../lib/branchAuthorization.js";
import { getLinkedEmployeeId } from "../middleware/assignmentAuth.js";
import type { EmployeeAttendanceStatus, ResponsibilityEnum } from "@prisma/client";

export const employeeSchedulesRouter = Router();

const DAYS_OF_WEEK = ["SAT", "SUN", "MON", "TUE", "WED", "THU", "FRI"] as const;

function timeToMinutes(timeStr: string): number {
  const parts = timeStr.trim().split(":");
  const hours = parseInt(parts[0] || "0", 10);
  const minutes = parseInt(parts[1] || "0", 10);
  return hours * 60 + minutes;
}

function parseDays(daysStr?: string | null): string[] {
  if (!daysStr) return [];
  return daysStr
    .split(",")
    .map((d) => d.trim().toUpperCase())
    .filter((d) => (DAYS_OF_WEEK as readonly string[]).includes(d));
}

function getDayOfWeekCode(date: Date): string {
  const dayIndex = date.getDay(); // 0 is Sunday, 1 is Monday...
  const map: Record<number, string> = {
    0: "SUN",
    1: "MON",
    2: "TUE",
    3: "WED",
    4: "THU",
    5: "FRI",
    6: "SAT",
  };
  return map[dayIndex] || "MON";
}

// ============================================================================
// 1. BRANCH JOB TIMES / SHIFTS
// ============================================================================

const jobTimeSchema = z.object({
  title: z.string().trim().min(2, "Shift title is required").max(100),
  daysOfWeek: z.string().trim().min(3, "Days of week required (e.g. SAT,SUN,MON,TUE,WED)"),
  startTime: z.string().trim().regex(/^\d{2}:\d{2}$/, "Start time must be HH:MM"),
  endTime: z.string().trim().regex(/^\d{2}:\d{2}$/, "End time must be HH:MM"),
  breakStartTime: z.string().trim().regex(/^\d{2}:\d{2}$/, "Break start must be HH:MM").optional().nullable(),
  breakEndTime: z.string().trim().regex(/^\d{2}:\d{2}$/, "Break end must be HH:MM").optional().nullable(),
  responsibility: z.enum(["ATTENDANCE", "FINANCE", "ACCOUNTING", "GUARD", "RECEPTIONIST"]).optional().nullable(),
  description: z.string().trim().optional().nullable(),
});

/**
 * List all job times / shifts for a branch
 */
employeeSchedulesRouter.get(
  "/branches/:schoolId/job-times",
  requireAuth,
  async (req, res, next) => {
    try {
      const schoolId = String(req.params.schoolId);
      // Validate access if admin
      if (req.authUser!.role === "SCHOOL_ADMIN") {
        await assertAdminBranchAccess(req.authUser!.id, schoolId);
      }

      const jobTimes = await prisma.branchJobTime.findMany({
        where: { schoolId },
        orderBy: [{ isActive: "desc" }, { startTime: "asc" }],
      });

      res.json(jobTimes);
    } catch (error) {
      next(error);
    }
  }
);

/**
 * Create a job time / shift for a branch
 */
employeeSchedulesRouter.post(
  "/branches/:schoolId/job-times",
  requireAuth,
  requireRole("SUPER_ADMIN", "SCHOOL_ADMIN"),
  async (req, res, next) => {
    try {
      const schoolId = String(req.params.schoolId);
      await assertAdminBranchAccess(req.authUser!.id, schoolId);

      const parsed = jobTimeSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new HttpError(400, parsed.error.errors.map((e) => e.message).join(", "));
      }

      const { title, daysOfWeek, startTime, endTime, breakStartTime, breakEndTime, responsibility, description } =
        parsed.data;

      // Validate times
      if (timeToMinutes(startTime) >= timeToMinutes(endTime)) {
        throw new HttpError(400, "Shift start time must be before end time.");
      }
      if (breakStartTime && breakEndTime) {
        if (timeToMinutes(breakStartTime) >= timeToMinutes(breakEndTime)) {
          throw new HttpError(400, "Break start time must be before break end time.");
        }
      }

      const created = await prisma.branchJobTime.create({
        data: {
          schoolId,
          title,
          daysOfWeek,
          startTime,
          endTime,
          breakStartTime: breakStartTime || null,
          breakEndTime: breakEndTime || null,
          responsibility: (responsibility as ResponsibilityEnum) || null,
          description: description || null,
          isActive: true,
        },
      });

      res.status(201).json(created);
    } catch (error) {
      next(error);
    }
  }
);

/**
 * Update a job time / shift
 */
employeeSchedulesRouter.patch(
  "/branches/:schoolId/job-times/:id",
  requireAuth,
  requireRole("SUPER_ADMIN", "SCHOOL_ADMIN"),
  async (req, res, next) => {
    try {
      const schoolId = String(req.params.schoolId);
      const id = String(req.params.id);
      await assertAdminBranchAccess(req.authUser!.id, schoolId);

      const existing = await prisma.branchJobTime.findFirst({
        where: { id, schoolId },
      });
      if (!existing) throw new HttpError(404, "Shift not found for this branch.");

      const updated = await prisma.branchJobTime.update({
        where: { id },
        data: {
          ...(req.body.title !== undefined ? { title: String(req.body.title).trim() } : {}),
          ...(req.body.daysOfWeek !== undefined ? { daysOfWeek: String(req.body.daysOfWeek).trim() } : {}),
          ...(req.body.startTime !== undefined ? { startTime: String(req.body.startTime).trim() } : {}),
          ...(req.body.endTime !== undefined ? { endTime: String(req.body.endTime).trim() } : {}),
          ...(req.body.breakStartTime !== undefined ? { breakStartTime: req.body.breakStartTime || null } : {}),
          ...(req.body.breakEndTime !== undefined ? { breakEndTime: req.body.breakEndTime || null } : {}),
          ...(req.body.responsibility !== undefined ? { responsibility: req.body.responsibility || null } : {}),
          ...(req.body.description !== undefined ? { description: req.body.description || null } : {}),
          ...(req.body.isActive !== undefined ? { isActive: Boolean(req.body.isActive) } : {}),
        },
      });

      res.json(updated);
    } catch (error) {
      next(error);
    }
  }
);

/**
 * Delete / deactivate a job time / shift
 */
employeeSchedulesRouter.delete(
  "/branches/:schoolId/job-times/:id",
  requireAuth,
  requireRole("SUPER_ADMIN", "SCHOOL_ADMIN"),
  async (req, res, next) => {
    try {
      const schoolId = String(req.params.schoolId);
      const id = String(req.params.id);
      await assertAdminBranchAccess(req.authUser!.id, schoolId);

      const existing = await prisma.branchJobTime.findFirst({
        where: { id, schoolId },
        include: { schedules: { where: { isActive: true } } },
      });
      if (!existing) throw new HttpError(404, "Shift not found.");

      if (existing.schedules.length > 0) {
        // Soft deactivate if assigned to active schedules
        await prisma.branchJobTime.update({
          where: { id },
          data: { isActive: false },
        });
        res.json({ message: "Shift deactivated because active schedules reference it.", deactivated: true });
        return;
      }

      await prisma.branchJobTime.delete({ where: { id } });
      res.json({ message: "Shift removed successfully." });
    } catch (error) {
      next(error);
    }
  }
);

// ============================================================================
// 2. EMPLOYEE SCHEDULES & CONFLICT VALIDATION ENGINE
// ============================================================================

const createScheduleSchema = z.object({
  employeeId: z.string().min(1, "Employee is required"),
  jobTimeId: z.string().min(1, "Shift is required"),
  assignmentId: z.string().optional().nullable(),
  daysOfWeek: z.string().trim().optional().nullable(),
  effectiveFrom: z.string().optional().nullable(),
  effectiveTo: z.string().optional().nullable(),
  notes: z.string().trim().optional().nullable(),
});

/**
 * Helper: Resolve Employee ID (accepts Employee.id, StaffMember.id, or Employee.employeeCode)
 */
async function resolveEmployee(identifier: string) {
  let employee = await prisma.employee.findUnique({ where: { id: identifier } });
  if (employee) return employee;

  employee = await prisma.employee.findFirst({ where: { employeeCode: identifier } });
  if (employee) return employee;

  const staff = await prisma.staffMember.findUnique({
    where: { id: identifier },
    include: { employee: true },
  });
  if (staff?.employee) return staff.employee;

  return null;
}

/**
 * Helper: Detect conflicting work schedules for the same employee across ALL branches
 */
async function assertNoScheduleConflict(
  employeeId: string,
  newDays: string[],
  newStartMinutes: number,
  newEndMinutes: number,
  excludeScheduleId?: string
) {
  const activeSchedules = await prisma.employeeSchedule.findMany({
    where: {
      employeeId,
      isActive: true,
      ...(excludeScheduleId ? { id: { not: excludeScheduleId } } : {}),
      OR: [{ effectiveTo: null }, { effectiveTo: { gte: new Date() } }],
    },
    include: {
      jobTime: true,
      school: { select: { id: true, name: true, code: true } },
    },
  });

  for (const schedule of activeSchedules) {
    const existingDays = parseDays(schedule.daysOfWeek || schedule.jobTime.daysOfWeek);
    const existingStart = timeToMinutes(schedule.jobTime.startTime);
    const existingEnd = timeToMinutes(schedule.jobTime.endTime);

    const overlappingDays = newDays.filter((d) => existingDays.includes(d));

    for (const day of overlappingDays) {
      // Overlap condition: max(startA, startB) < min(endA, endB)
      if (Math.max(newStartMinutes, existingStart) < Math.min(newEndMinutes, existingEnd)) {
        throw new HttpError(
          400,
          `Schedule conflict: Employee is already scheduled at ${schedule.school.name} on ${day} (${schedule.jobTime.startTime} - ${schedule.jobTime.endTime}).`
        );
      }
    }
  }
}

/**
 * List employee schedules for a branch
 */
employeeSchedulesRouter.get(
  "/branches/:schoolId/schedules",
  requireAuth,
  requireRole("SUPER_ADMIN", "SCHOOL_ADMIN"),
  async (req, res, next) => {
    try {
      const schoolId = String(req.params.schoolId);
      await assertAdminBranchAccess(req.authUser!.id, schoolId);

      const employeeId = req.query.employeeId ? String(req.query.employeeId) : undefined;
      const responsibility = req.query.responsibility ? String(req.query.responsibility) : undefined;
      const activeOnly = req.query.activeOnly !== "false";

      const schedules = await prisma.employeeSchedule.findMany({
        where: {
          schoolId,
          ...(employeeId ? { employeeId } : {}),
          ...(activeOnly ? { isActive: true } : {}),
          ...(responsibility
            ? {
                OR: [
                  { jobTime: { responsibility: responsibility as ResponsibilityEnum } },
                  { assignment: { responsibility: responsibility as ResponsibilityEnum } },
                ],
              }
            : {}),
        },
        include: {
          employee: {
            select: {
              id: true,
              employeeCode: true,
              firstName: true,
              lastName: true,
              phone: true,
              email: true,
              photoUrl: true,
            },
          },
          jobTime: true,
          assignment: {
            select: {
              id: true,
              responsibility: true,
              status: true,
              allClasses: true,
            },
          },
        },
        orderBy: [{ isActive: "desc" }, { createdAt: "desc" }],
      });

      res.json(schedules);
    } catch (error) {
      next(error);
    }
  }
);

/**
 * Create a new employee schedule assignment in a branch
 */
employeeSchedulesRouter.post(
  "/branches/:schoolId/schedules",
  requireAuth,
  requireRole("SUPER_ADMIN", "SCHOOL_ADMIN"),
  async (req, res, next) => {
    try {
      const schoolId = String(req.params.schoolId);
      await assertAdminBranchAccess(req.authUser!.id, schoolId);

      const parsed = createScheduleSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new HttpError(400, parsed.error.errors.map((e) => e.message).join(", "));
      }

      const { employeeId, jobTimeId, assignmentId, daysOfWeek, effectiveFrom, effectiveTo, notes } = parsed.data;

      const employee = await resolveEmployee(employeeId);
      if (!employee) throw new HttpError(404, "Employee record not found.");

      const jobTime = await prisma.branchJobTime.findFirst({
        where: { id: jobTimeId, schoolId, isActive: true },
      });
      if (!jobTime) throw new HttpError(404, "Valid active shift not found for this branch.");

      // If assignmentId provided, verify it belongs to this employee and branch
      if (assignmentId) {
        const assignment = await prisma.employeeAssignment.findFirst({
          where: { id: assignmentId, employeeId: employee.id, schoolId, status: "ACTIVE" },
        });
        if (!assignment) {
          throw new HttpError(400, "Specified responsibility assignment is not active for this employee at this branch.");
        }
      }

      // Determine scheduled days
      const targetDays = parseDays(daysOfWeek || jobTime.daysOfWeek);
      if (targetDays.length === 0) {
        throw new HttpError(400, "At least one scheduled working day is required.");
      }

      const startMinutes = timeToMinutes(jobTime.startTime);
      const endMinutes = timeToMinutes(jobTime.endTime);

      // Validate scheduling conflicts across all branches
      await assertNoScheduleConflict(employee.id, targetDays, startMinutes, endMinutes);

      const schedule = await prisma.employeeSchedule.create({
        data: {
          employeeId: employee.id,
          schoolId,
          jobTimeId: jobTime.id,
          assignmentId: assignmentId || null,
          daysOfWeek: daysOfWeek || null,
          effectiveFrom: effectiveFrom ? new Date(effectiveFrom) : new Date(),
          effectiveTo: effectiveTo ? new Date(effectiveTo) : null,
          isActive: true,
          notes: notes || null,
        },
        include: {
          employee: {
            select: { id: true, employeeCode: true, firstName: true, lastName: true },
          },
          jobTime: true,
          assignment: true,
          school: { select: { id: true, name: true, code: true } },
        },
      });

      res.status(201).json(schedule);
    } catch (error) {
      next(error);
    }
  }
);

/**
 * Edit / Deactivate employee schedule
 */
employeeSchedulesRouter.patch(
  "/branches/:schoolId/schedules/:id",
  requireAuth,
  requireRole("SUPER_ADMIN", "SCHOOL_ADMIN"),
  async (req, res, next) => {
    try {
      const schoolId = String(req.params.schoolId);
      const id = String(req.params.id);
      await assertAdminBranchAccess(req.authUser!.id, schoolId);

      const existing = await prisma.employeeSchedule.findFirst({
        where: { id, schoolId },
        include: { jobTime: true },
      });
      if (!existing) throw new HttpError(404, "Schedule record not found.");

      const newDays = req.body.daysOfWeek !== undefined ? parseDays(req.body.daysOfWeek) : parseDays(existing.daysOfWeek || existing.jobTime.daysOfWeek);
      const isActive = req.body.isActive !== undefined ? Boolean(req.body.isActive) : existing.isActive;

      // Re-verify conflicts if active and days were updated
      if (isActive && req.body.daysOfWeek) {
        const startMinutes = timeToMinutes(existing.jobTime.startTime);
        const endMinutes = timeToMinutes(existing.jobTime.endTime);
        await assertNoScheduleConflict(existing.employeeId, newDays, startMinutes, endMinutes, existing.id);
      }

      const updated = await prisma.employeeSchedule.update({
        where: { id },
        data: {
          ...(req.body.daysOfWeek !== undefined ? { daysOfWeek: req.body.daysOfWeek || null } : {}),
          ...(req.body.notes !== undefined ? { notes: req.body.notes || null } : {}),
          ...(req.body.effectiveTo !== undefined ? { effectiveTo: req.body.effectiveTo ? new Date(req.body.effectiveTo) : null } : {}),
          ...(req.body.isActive !== undefined ? { isActive: Boolean(req.body.isActive) } : {}),
        },
        include: {
          employee: { select: { id: true, employeeCode: true, firstName: true, lastName: true } },
          jobTime: true,
        },
      });

      res.json(updated);
    } catch (error) {
      next(error);
    }
  }
);

/**
 * Delete schedule (deactivates)
 */
employeeSchedulesRouter.delete(
  "/branches/:schoolId/schedules/:id",
  requireAuth,
  requireRole("SUPER_ADMIN", "SCHOOL_ADMIN"),
  async (req, res, next) => {
    try {
      const schoolId = String(req.params.schoolId);
      const id = String(req.params.id);
      await assertAdminBranchAccess(req.authUser!.id, schoolId);

      const existing = await prisma.employeeSchedule.findFirst({
        where: { id, schoolId },
      });
      if (!existing) throw new HttpError(404, "Schedule not found.");

      await prisma.employeeSchedule.update({
        where: { id },
        data: { isActive: false, effectiveTo: new Date() },
      });

      res.json({ message: "Schedule deactivated successfully." });
    } catch (error) {
      next(error);
    }
  }
);

// ============================================================================
// 3. ATTENDANCE & SHIFT INTEGRATION
// ============================================================================

/**
 * Helper to compute attendance metrics given scheduled jobTime and actual times
 */
export function calculateAttendanceMetrics(
  date: Date,
  jobTime: { startTime: string; endTime: string; breakStartTime?: string | null; breakEndTime?: string | null },
  checkIn?: Date | null,
  checkOut?: Date | null,
  requestedStatus?: EmployeeAttendanceStatus
) {
  const dateStr = date.toISOString().slice(0, 10);
  const shiftStart = new Date(`${dateStr}T${jobTime.startTime}:00.000Z`);
  const shiftEnd = new Date(`${dateStr}T${jobTime.endTime}:00.000Z`);

  let lateMinutes = 0;
  let earlyMinutes = 0;
  let workedMinutes = 0;

  if (checkIn) {
    const diff = Math.floor((checkIn.getTime() - shiftStart.getTime()) / 60000);
    if (diff > 5) lateMinutes = diff;
  }

  if (checkOut) {
    const diff = Math.floor((shiftEnd.getTime() - checkOut.getTime()) / 60000);
    if (diff > 5) earlyMinutes = diff;
  }

  if (checkIn && checkOut) {
    let duration = Math.max(0, Math.floor((checkOut.getTime() - checkIn.getTime()) / 60000));
    // Deduct break if break times defined
    if (jobTime.breakStartTime && jobTime.breakEndTime) {
      const breakMinutes = Math.max(0, timeToMinutes(jobTime.breakEndTime) - timeToMinutes(jobTime.breakStartTime));
      if (duration > breakMinutes) duration -= breakMinutes;
    }
    workedMinutes = duration;
  }

  let finalStatus: EmployeeAttendanceStatus = requestedStatus || "PRESENT";

  if (!requestedStatus) {
    if (!checkIn && !checkOut) {
      finalStatus = "ABSENT";
    } else if (!checkIn && checkOut) {
      finalStatus = "MISSED_CHECK_IN";
    } else if (checkIn && !checkOut) {
      // If checkIn was late
      finalStatus = lateMinutes > 5 ? "LATE" : "PRESENT";
    } else {
      if (lateMinutes > 5) {
        finalStatus = "LATE";
      } else if (earlyMinutes > 5) {
        finalStatus = "EARLY_DEPARTURE";
      } else {
        finalStatus = "PRESENT";
      }
    }
  }

  return { lateMinutes, earlyMinutes, workedMinutes, finalStatus };
}

/**
 * Record or update Employee Attendance at a branch
 */
employeeSchedulesRouter.post(
  "/branches/:schoolId/employee-attendance",
  requireAuth,
  requireRole("SUPER_ADMIN", "SCHOOL_ADMIN"),
  async (req, res, next) => {
    try {
      const schoolId = String(req.params.schoolId);
      await assertAdminBranchAccess(req.authUser!.id, schoolId);

      const schema = z.object({
        employeeId: z.string().min(1, "Employee is required"),
        date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Date must be YYYY-MM-DD"),
        checkInTime: z.string().optional().nullable(),
        checkOutTime: z.string().optional().nullable(),
        status: z.enum(["PRESENT", "ABSENT", "LATE", "EARLY_DEPARTURE", "MISSED_CHECK_IN", "MISSED_CHECK_OUT"]).optional(),
        notes: z.string().trim().optional().nullable(),
      });

      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        throw new HttpError(400, parsed.error.errors.map((e) => e.message).join(", "));
      }

      const { employeeId, date: dateStr, checkInTime, checkOutTime, status: reqStatus, notes } = parsed.data;

      const employee = await resolveEmployee(employeeId);
      if (!employee) throw new HttpError(404, "Employee record not found.");

      const targetDate = new Date(`${dateStr}T00:00:00.000Z`);
      const dayCode = getDayOfWeekCode(targetDate);

      // Find active schedule for this day
      const activeSchedule = await prisma.employeeSchedule.findFirst({
        where: {
          employeeId: employee.id,
          schoolId,
          isActive: true,
          effectiveFrom: { lte: targetDate },
          OR: [{ effectiveTo: null }, { effectiveTo: { gte: targetDate } }],
        },
        include: { jobTime: true },
      });

      const checkInDate = checkInTime ? new Date(checkInTime) : null;
      const checkOutDate = checkOutTime ? new Date(checkOutTime) : null;

      let lateMinutes = 0;
      let earlyMinutes = 0;
      let workedMinutes = 0;
      let finalStatus: EmployeeAttendanceStatus = (reqStatus as EmployeeAttendanceStatus) || "PRESENT";

      if (activeSchedule) {
        const metrics = calculateAttendanceMetrics(
          targetDate,
          activeSchedule.jobTime,
          checkInDate,
          checkOutDate,
          reqStatus as EmployeeAttendanceStatus
        );
        lateMinutes = metrics.lateMinutes;
        earlyMinutes = metrics.earlyMinutes;
        workedMinutes = metrics.workedMinutes;
        finalStatus = metrics.finalStatus;
      } else if (!reqStatus) {
        finalStatus = checkInDate ? "PRESENT" : "ABSENT";
      }

      const record = await prisma.employeeAttendance.upsert({
        where: {
          employeeId_schoolId_date: {
            employeeId: employee.id,
            schoolId,
            date: targetDate,
          },
        },
        create: {
          employeeId: employee.id,
          schoolId,
          scheduleId: activeSchedule?.id || null,
          date: targetDate,
          status: finalStatus,
          checkInTime: checkInDate,
          checkOutTime: checkOutDate,
          lateMinutes,
          earlyMinutes,
          workedMinutes,
          notes: notes || null,
          recordedByUserId: req.authUser!.id,
        },
        update: {
          scheduleId: activeSchedule?.id || undefined,
          status: finalStatus,
          checkInTime: checkInDate !== undefined ? checkInDate : undefined,
          checkOutTime: checkOutDate !== undefined ? checkOutDate : undefined,
          lateMinutes,
          earlyMinutes,
          workedMinutes,
          notes: notes !== undefined ? notes || null : undefined,
          recordedByUserId: req.authUser!.id,
        },
        include: {
          employee: { select: { id: true, employeeCode: true, firstName: true, lastName: true } },
          schedule: { include: { jobTime: true } },
        },
      });

      res.status(201).json(record);
    } catch (error) {
      next(error);
    }
  }
);

/**
 * List Employee Attendance records for a branch
 */
employeeSchedulesRouter.get(
  "/branches/:schoolId/employee-attendance",
  requireAuth,
  requireRole("SUPER_ADMIN", "SCHOOL_ADMIN"),
  async (req, res, next) => {
    try {
      const schoolId = String(req.params.schoolId);
      await assertAdminBranchAccess(req.authUser!.id, schoolId);

      const dateStr = req.query.date ? String(req.query.date) : undefined;
      const employeeId = req.query.employeeId ? String(req.query.employeeId) : undefined;
      const status = req.query.status ? String(req.query.status) : undefined;

      const records = await prisma.employeeAttendance.findMany({
        where: {
          schoolId,
          ...(dateStr ? { date: new Date(`${dateStr}T00:00:00.000Z`) } : {}),
          ...(employeeId ? { employeeId } : {}),
          ...(status && status !== "ALL" ? { status: status as EmployeeAttendanceStatus } : {}),
        },
        include: {
          employee: {
            select: { id: true, employeeCode: true, firstName: true, lastName: true, phone: true },
          },
          schedule: {
            include: { jobTime: true },
          },
        },
        orderBy: [{ date: "desc" }, { createdAt: "desc" }],
      });

      res.json(records);
    } catch (error) {
      next(error);
    }
  }
);

// ============================================================================
// 4. STAFF PORTAL: MY SCHEDULE & DUTY CLOCK
// ============================================================================

/**
 * Staff view their active duty schedules
 */
employeeSchedulesRouter.get("/staff-portal/my-schedule", requireAuth, async (req, res, next) => {
  try {
    const employeeId = await getLinkedEmployeeId(req.authUser!.id);
    if (!employeeId) throw new HttpError(404, "No linked employee record found.");

    const schedules = await prisma.employeeSchedule.findMany({
      where: {
        employeeId,
        isActive: true,
      },
      include: {
        school: { select: { id: true, name: true, code: true } },
        jobTime: true,
        assignment: { select: { id: true, responsibility: true, status: true } },
      },
      orderBy: { createdAt: "desc" },
    });

    res.json(schedules);
  } catch (error) {
    next(error);
  }
});

/**
 * Staff clock in for today's shift
 */
employeeSchedulesRouter.post("/staff-portal/clock-in", requireAuth, async (req, res, next) => {
  try {
    const employeeId = await getLinkedEmployeeId(req.authUser!.id);
    if (!employeeId) throw new HttpError(404, "No linked employee record found.");

    const schoolId = String(req.body.schoolId || req.authUser!.schoolId || "");
    if (!schoolId) throw new HttpError(400, "Branch context is required.");

    const now = new Date();
    const todayStr = now.toISOString().slice(0, 10);
    const targetDate = new Date(`${todayStr}T00:00:00.000Z`);

    const activeSchedule = await prisma.employeeSchedule.findFirst({
      where: {
        employeeId,
        schoolId,
        isActive: true,
      },
      include: { jobTime: true },
    });

    let lateMinutes = 0;
    let finalStatus: EmployeeAttendanceStatus = "PRESENT";

    if (activeSchedule) {
      const shiftStart = new Date(`${todayStr}T${activeSchedule.jobTime.startTime}:00.000Z`);
      const diff = Math.floor((now.getTime() - shiftStart.getTime()) / 60000);
      if (diff > 5) {
        lateMinutes = diff;
        finalStatus = "LATE";
      }
    }

    const attendance = await prisma.employeeAttendance.upsert({
      where: {
        employeeId_schoolId_date: {
          employeeId,
          schoolId,
          date: targetDate,
        },
      },
      create: {
        employeeId,
        schoolId,
        scheduleId: activeSchedule?.id || null,
        date: targetDate,
        status: finalStatus,
        checkInTime: now,
        lateMinutes,
        recordedByUserId: req.authUser!.id,
      },
      update: {
        checkInTime: now,
        status: finalStatus,
        lateMinutes,
      },
    });

    res.json({ ok: true, attendance });
  } catch (error) {
    next(error);
  }
});

/**
 * Staff clock out of today's shift
 */
employeeSchedulesRouter.post("/staff-portal/clock-out", requireAuth, async (req, res, next) => {
  try {
    const employeeId = await getLinkedEmployeeId(req.authUser!.id);
    if (!employeeId) throw new HttpError(404, "No linked employee record found.");

    const schoolId = String(req.body.schoolId || req.authUser!.schoolId || "");
    if (!schoolId) throw new HttpError(400, "Branch context is required.");

    const now = new Date();
    const todayStr = now.toISOString().slice(0, 10);
    const targetDate = new Date(`${todayStr}T00:00:00.000Z`);

    const existing = await prisma.employeeAttendance.findUnique({
      where: {
        employeeId_schoolId_date: {
          employeeId,
          schoolId,
          date: targetDate,
        },
      },
      include: { schedule: { include: { jobTime: true } } },
    });

    const activeSchedule =
      existing?.schedule ||
      (await prisma.employeeSchedule.findFirst({
        where: { employeeId, schoolId, isActive: true },
        include: { jobTime: true },
      }));

    let earlyMinutes = 0;
    let workedMinutes = 0;
    let finalStatus: EmployeeAttendanceStatus = existing?.status || "PRESENT";

    if (activeSchedule) {
      const metrics = calculateAttendanceMetrics(
        targetDate,
        activeSchedule.jobTime,
        existing?.checkInTime,
        now,
        existing?.status === "LATE" ? "LATE" : undefined
      );
      earlyMinutes = metrics.earlyMinutes;
      workedMinutes = metrics.workedMinutes;
      finalStatus = metrics.finalStatus;
    }

    const attendance = await prisma.employeeAttendance.upsert({
      where: {
        employeeId_schoolId_date: {
          employeeId,
          schoolId,
          date: targetDate,
        },
      },
      create: {
        employeeId,
        schoolId,
        scheduleId: activeSchedule?.id || null,
        date: targetDate,
        status: existing?.checkInTime ? finalStatus : "MISSED_CHECK_IN",
        checkOutTime: now,
        earlyMinutes,
        workedMinutes,
        recordedByUserId: req.authUser!.id,
      },
      update: {
        checkOutTime: now,
        earlyMinutes,
        workedMinutes,
        status: finalStatus,
      },
    });

    res.json({ ok: true, attendance });
  } catch (error) {
    next(error);
  }
});
