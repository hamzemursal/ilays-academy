import { createReadStream } from "node:fs";
import { access } from "node:fs/promises";
import { Router } from "express";
import multer from "multer";
import { z } from "zod";
import { writeAudit } from "../lib/audit.js";
import { absoluteStoragePath, assertUploadSize, detectFile, storeEmployeeDocumentFile } from "../lib/files.js";
import { prisma } from "../lib/prisma.js";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { HttpError } from "../middleware/error.js";
import { assertAdminBranchAccess } from "../lib/branchAuthorization.js";
import { getLinkedEmployeeId } from "../middleware/assignmentAuth.js";
import type { EmployeeDocumentKind, EmployeeDocumentStatus, EmployeeLeaveStatus, EmployeeLeaveType, EmployeeEvaluationStatus } from "@prisma/client";

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024, files: 1 },
});

export const employeeOperationsRouter = Router();

/**
 * Resolve Employee record from ID, staffMember ID, or employeeCode
 */
async function resolveEmployeeRecord(identifier: string) {
  let employee = await prisma.employee.findUnique({
    where: { id: identifier },
    include: { organization: true },
  });
  if (employee) return employee;

  employee = await prisma.employee.findFirst({
    where: { employeeCode: identifier },
    include: { organization: true },
  });
  if (employee) return employee;

  const staff = await prisma.staffMember.findUnique({
    where: { id: identifier },
    include: { employee: { include: { organization: true } } },
  });
  if (staff?.employee) return staff.employee;

  return null;
}

/**
 * Verify employee access for admin:
 * Super Admin: always allowed.
 * School Admin: allowed if employee has employment or assignment in the admin's branch.
 */
async function assertAdminEmployeeAccess(adminUserId: string, employeeId: string, targetSchoolId?: string | null) {
  const admin = await prisma.user.findUnique({ where: { id: adminUserId } });
  if (!admin) throw new HttpError(401, "Authentication required.");

  if (admin.role === "SUPER_ADMIN") return;

  if (admin.role === "SCHOOL_ADMIN") {
    // Check if targetSchoolId belongs to admin
    const adminRecord = await prisma.schoolAdmin.findFirst({
      where: { userId: adminUserId, status: "ACTIVE" },
      include: { branches: { where: { status: "ACTIVE" } } },
    });
    if (!adminRecord) throw new HttpError(403, "No active admin assignment.");
    const authorizedBranchIds = adminRecord.branches.map((b) => b.schoolId);

    // If a target branch was provided, verify admin has access to it
    if (targetSchoolId && !authorizedBranchIds.includes(targetSchoolId)) {
      throw new HttpError(403, "School Admin is restricted to their assigned branch.");
    }

    // Verify employee has employment or assignment in at least one of admin's authorized branches
    const hasBranchLink = await prisma.employee.findFirst({
      where: {
        id: employeeId,
        OR: [
          { staffMembers: { some: { schoolId: { in: authorizedBranchIds } } } },
          { assignments: { some: { schoolId: { in: authorizedBranchIds }, status: "ACTIVE" } } },
          { teachers: { some: { schools: { some: { schoolId: { in: authorizedBranchIds }, status: "ACTIVE" } } } } },
        ],
      },
    });

    if (!hasBranchLink) {
      throw new HttpError(403, "Employee does not belong to your authorized branch.");
    }
    return;
  }

  throw new HttpError(403, "Admin authorization required.");
}

// ============================================================================
// 1. EMPLOYEE DOCUMENT MANAGEMENT
// ============================================================================

const employeeDocKindSchema = z.enum([
  "CV_RESUME",
  "NATIONAL_ID",
  "PASSPORT",
  "ACADEMIC_DEGREE",
  "TEACHING_LICENSE",
  "CONTRACT_AGREEMENT",
  "POLICE_CLEARANCE",
  "RECOMMENDATION_LETTER",
  "MEDICAL_CERTIFICATE",
  "OTHER",
]);

/**
 * List documents for an employee
 */
employeeOperationsRouter.get(
  "/employees/:employeeId/documents",
  requireAuth,
  async (req, res, next) => {
    try {
      const employee = await resolveEmployeeRecord(String(req.params.employeeId));
      if (!employee) throw new HttpError(404, "Employee record not found.");

      // Check access: Admin or the employee themselves
      const userEmployeeId = await getLinkedEmployeeId(req.authUser!.id);
      if (req.authUser!.role !== "SUPER_ADMIN" && req.authUser!.role !== "SCHOOL_ADMIN") {
        if (!userEmployeeId || userEmployeeId !== employee.id) {
          throw new HttpError(403, "You can only view your own documents.");
        }
      } else if (req.authUser!.role === "SCHOOL_ADMIN") {
        await assertAdminEmployeeAccess(req.authUser!.id, employee.id);
      }

      const docs = await prisma.employeeDocument.findMany({
        where: {
          employeeId: employee.id,
          archivedAt: null,
        },
        include: {
          school: { select: { id: true, name: true, code: true } },
        },
        orderBy: { createdAt: "desc" },
      });

      res.json(docs);
    } catch (error) {
      next(error);
    }
  }
);

/**
 * Upload an employee document
 */
employeeOperationsRouter.post(
  "/employees/:employeeId/documents",
  requireAuth,
  upload.single("file"),
  async (req, res, next) => {
    try {
      const employee = await resolveEmployeeRecord(String(req.params.employeeId));
      if (!employee) throw new HttpError(404, "Employee record not found.");

      const userEmployeeId = await getLinkedEmployeeId(req.authUser!.id);
      const isSelf = userEmployeeId === employee.id;

      if (!isSelf && req.authUser!.role !== "SUPER_ADMIN" && req.authUser!.role !== "SCHOOL_ADMIN") {
        throw new HttpError(403, "Not authorized to upload documents for this employee.");
      }
      if (req.authUser!.role === "SCHOOL_ADMIN" && !isSelf) {
        await assertAdminEmployeeAccess(req.authUser!.id, employee.id);
      }

      const kindParsed = employeeDocKindSchema.safeParse(req.body.kind);
      const titleParsed = z.string().trim().min(2).max(150).safeParse(req.body.title || req.file?.originalname || "Document");
      if (!kindParsed.success || !titleParsed.success) {
        throw new HttpError(400, "Valid document kind and title are required.");
      }
      if (!req.file?.buffer) {
        throw new HttpError(400, "Choose a valid document file (PDF, JPEG, PNG, WEBP).");
      }

      assertUploadSize(req.file.size);
      const detected = detectFile(req.file.buffer);
      if (!detected) {
        throw new HttpError(400, "Only PDF, JPEG, PNG, and WEBP files are allowed.");
      }

      const schoolId = req.body.schoolId || req.authUser!.schoolId || null;
      const storageKey = await storeEmployeeDocumentFile(
        employee.organizationId,
        employee.id,
        req.file.buffer,
        detected.extension
      );

      const doc = await prisma.employeeDocument.create({
        data: {
          employeeId: employee.id,
          organizationId: employee.organizationId,
          schoolId,
          kind: kindParsed.data as EmployeeDocumentKind,
          title: titleParsed.data,
          originalName: req.file.originalname || `document.${detected.extension}`,
          storageKey,
          mimeType: detected.mimeType,
          sizeBytes: req.file.size,
          status: "PENDING",
          uploadedByUserId: req.authUser!.id,
        },
      });

      await writeAudit({
        schoolId: schoolId || undefined,
        actorUserId: req.authUser!.id,
        action: "EMPLOYEE_DOCUMENT_UPLOAD",
        entityType: "EmployeeDocument",
        entityId: doc.id,
        summary: `Uploaded document "${doc.title}" for employee ${employee.employeeCode || employee.id}`,
      });

      res.status(201).json(doc);
    } catch (error) {
      next(error);
    }
  }
);

/**
 * Download / view employee document file
 */
employeeOperationsRouter.get(
  "/employees/:employeeId/documents/:id/file",
  requireAuth,
  async (req, res, next) => {
    try {
      const doc = await prisma.employeeDocument.findUnique({
        where: { id: String(req.params.id) },
      });
      if (!doc || doc.archivedAt) throw new HttpError(404, "Document not found.");

      const userEmployeeId = await getLinkedEmployeeId(req.authUser!.id);
      if (req.authUser!.role !== "SUPER_ADMIN" && req.authUser!.role !== "SCHOOL_ADMIN") {
        if (!userEmployeeId || userEmployeeId !== doc.employeeId) {
          throw new HttpError(403, "You can only view your own documents.");
        }
      } else if (req.authUser!.role === "SCHOOL_ADMIN") {
        await assertAdminEmployeeAccess(req.authUser!.id, doc.employeeId, doc.schoolId);
      }

      const absolute = absoluteStoragePath(doc.storageKey);
      await access(absolute);
      res.setHeader("Content-Type", doc.mimeType);
      res.setHeader("Content-Disposition", `inline; filename="${doc.originalName.replaceAll('"', "")}"`);
      res.setHeader("Cache-Control", "private, no-store");
      createReadStream(absolute).pipe(res);
    } catch (error) {
      next(error);
    }
  }
);

/**
 * Verify or Reject employee document (Admins only)
 */
employeeOperationsRouter.patch(
  "/employees/:employeeId/documents/:id/verify",
  requireAuth,
  requireRole("SUPER_ADMIN", "SCHOOL_ADMIN"),
  async (req, res, next) => {
    try {
      const doc = await prisma.employeeDocument.findUnique({
        where: { id: String(req.params.id) },
      });
      if (!doc || doc.archivedAt) throw new HttpError(404, "Document not found.");

      if (req.authUser!.role === "SCHOOL_ADMIN") {
        await assertAdminEmployeeAccess(req.authUser!.id, doc.employeeId, doc.schoolId);
      }

      const schema = z.object({
        status: z.enum(["VERIFIED", "REJECTED"]),
        rejectReason: z.string().trim().optional().nullable(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) throw new HttpError(400, "Valid verification status (VERIFIED or REJECTED) is required.");

      const isVerified = parsed.data.status === "VERIFIED";

      const updated = await prisma.employeeDocument.update({
        where: { id: doc.id },
        data: {
          status: parsed.data.status,
          rejectReason: isVerified ? null : parsed.data.rejectReason || "Verification failed",
          verifiedAt: isVerified ? new Date() : null,
          verifiedByUserId: req.authUser!.id,
        },
      });

      await writeAudit({
        schoolId: doc.schoolId || undefined,
        actorUserId: req.authUser!.id,
        action: isVerified ? "EMPLOYEE_DOCUMENT_VERIFY" : "EMPLOYEE_DOCUMENT_REJECT",
        entityType: "EmployeeDocument",
        entityId: updated.id,
        summary: `${isVerified ? "Verified" : "Rejected"} employee document "${updated.title}"`,
      });

      res.json(updated);
    } catch (error) {
      next(error);
    }
  }
);

/**
 * Archive employee document
 */
employeeOperationsRouter.delete(
  "/employees/:employeeId/documents/:id",
  requireAuth,
  async (req, res, next) => {
    try {
      const doc = await prisma.employeeDocument.findUnique({
        where: { id: String(req.params.id) },
      });
      if (!doc) throw new HttpError(404, "Document not found.");

      const userEmployeeId = await getLinkedEmployeeId(req.authUser!.id);
      const isOwner = userEmployeeId === doc.employeeId;

      if (!isOwner && req.authUser!.role !== "SUPER_ADMIN" && req.authUser!.role !== "SCHOOL_ADMIN") {
        throw new HttpError(403, "Not authorized to delete this document.");
      }
      if (req.authUser!.role === "SCHOOL_ADMIN" && !isOwner) {
        await assertAdminEmployeeAccess(req.authUser!.id, doc.employeeId, doc.schoolId);
      }

      const archived = await prisma.employeeDocument.update({
        where: { id: doc.id },
        data: {
          status: "ARCHIVED",
          archivedAt: new Date(),
          archiveReason: req.body?.reason ? String(req.body.reason).trim() : "Archived by user",
        },
      });

      res.json({ message: "Document archived successfully.", id: archived.id });
    } catch (error) {
      next(error);
    }
  }
);

// ============================================================================
// 2. EMPLOYEE LEAVE MANAGEMENT
// ============================================================================

const leaveSchema = z.object({
  employeeId: z.string().min(1, "Employee is required"),
  schoolId: z.string().min(1, "Branch context is required"),
  leaveType: z.enum(["ANNUAL", "SICK", "MATERNITY", "PATERNITY", "UNPAID", "EMERGENCY", "STUDY", "COMPASSIONATE"]),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Start date must be YYYY-MM-DD"),
  endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "End date must be YYYY-MM-DD"),
  reason: z.string().trim().min(3, "Reason is required"),
});

/**
 * List leaves for a branch
 */
employeeOperationsRouter.get(
  "/branches/:schoolId/leaves",
  requireAuth,
  requireRole("SUPER_ADMIN", "SCHOOL_ADMIN"),
  async (req, res, next) => {
    try {
      const schoolId = String(req.params.schoolId);
      await assertAdminBranchAccess(req.authUser!.id, schoolId);

      const status = req.query.status ? String(req.query.status) : undefined;
      const employeeId = req.query.employeeId ? String(req.query.employeeId) : undefined;
      const leaveType = req.query.leaveType ? String(req.query.leaveType) : undefined;

      const leaves = await prisma.employeeLeave.findMany({
        where: {
          schoolId,
          ...(status && status !== "ALL" ? { status: status as EmployeeLeaveStatus } : {}),
          ...(employeeId ? { employeeId } : {}),
          ...(leaveType && leaveType !== "ALL" ? { leaveType: leaveType as EmployeeLeaveType } : {}),
        },
        include: {
          employee: {
            select: { id: true, employeeCode: true, firstName: true, lastName: true, phone: true },
          },
        },
        orderBy: [{ createdAt: "desc" }],
      });

      res.json(leaves);
    } catch (error) {
      next(error);
    }
  }
);

/**
 * Submit leave request
 */
employeeOperationsRouter.post(
  "/branches/:schoolId/leaves",
  requireAuth,
  async (req, res, next) => {
    try {
      const parsed = leaveSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new HttpError(400, parsed.error.errors.map((e) => e.message).join(", "));
      }

      const { employeeId, schoolId, leaveType, startDate, endDate, reason } = parsed.data;

      const employee = await resolveEmployeeRecord(employeeId);
      if (!employee) throw new HttpError(404, "Employee record not found.");

      const userEmployeeId = await getLinkedEmployeeId(req.authUser!.id);
      const isSelf = userEmployeeId === employee.id;

      if (!isSelf) {
        if (req.authUser!.role !== "SUPER_ADMIN" && req.authUser!.role !== "SCHOOL_ADMIN") {
          throw new HttpError(403, "Not authorized to submit leave on behalf of this employee.");
        }
        await assertAdminBranchAccess(req.authUser!.id, schoolId);
      }

      const start = new Date(`${startDate}T00:00:00.000Z`);
      const end = new Date(`${endDate}T00:00:00.000Z`);
      if (end < start) {
        throw new HttpError(400, "Leave end date cannot be earlier than start date.");
      }

      const diffMs = end.getTime() - start.getTime();
      const daysCount = Math.floor(diffMs / (1000 * 60 * 60 * 24)) + 1;

      const leave = await prisma.employeeLeave.create({
        data: {
          employeeId: employee.id,
          schoolId,
          leaveType,
          startDate: start,
          endDate: end,
          daysCount,
          reason,
          status: "PENDING",
          submittedByUserId: req.authUser!.id,
        },
        include: {
          employee: { select: { id: true, employeeCode: true, firstName: true, lastName: true } },
          school: { select: { id: true, name: true, code: true } },
        },
      });

      await writeAudit({
        schoolId,
        actorUserId: req.authUser!.id,
        action: "EMPLOYEE_LEAVE_SUBMIT",
        entityType: "EmployeeLeave",
        entityId: leave.id,
        summary: `Submitted ${leaveType} leave request (${daysCount} days) for employee ${employee.employeeCode || employee.id}`,
      });

      res.status(201).json(leave);
    } catch (error) {
      next(error);
    }
  }
);

/**
 * Review leave request (Approve or Reject)
 */
employeeOperationsRouter.patch(
  "/branches/:schoolId/leaves/:id/review",
  requireAuth,
  requireRole("SUPER_ADMIN", "SCHOOL_ADMIN"),
  async (req, res, next) => {
    try {
      const schoolId = String(req.params.schoolId);
      const id = String(req.params.id);
      await assertAdminBranchAccess(req.authUser!.id, schoolId);

      const leave = await prisma.employeeLeave.findFirst({
        where: { id, schoolId },
      });
      if (!leave) throw new HttpError(404, "Leave record not found.");

      const schema = z.object({
        status: z.enum(["APPROVED", "REJECTED"]),
        reviewNotes: z.string().trim().optional().nullable(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) throw new HttpError(400, "Valid status (APPROVED or REJECTED) is required.");

      const updated = await prisma.employeeLeave.update({
        where: { id },
        data: {
          status: parsed.data.status,
          reviewNotes: parsed.data.reviewNotes || null,
          reviewedAt: new Date(),
          reviewedByUserId: req.authUser!.id,
        },
        include: {
          employee: { select: { id: true, employeeCode: true, firstName: true, lastName: true } },
        },
      });

      await writeAudit({
        schoolId,
        actorUserId: req.authUser!.id,
        action: `EMPLOYEE_LEAVE_${parsed.data.status}`,
        entityType: "EmployeeLeave",
        entityId: updated.id,
        summary: `${parsed.data.status} leave request for ${updated.employee.firstName} ${updated.employee.lastName}`,
      });

      res.json(updated);
    } catch (error) {
      next(error);
    }
  }
);

// ============================================================================
// 3. EMPLOYEE PERFORMANCE & APPRAISAL MANAGEMENT
// ============================================================================

const evaluationSchema = z.object({
  employeeId: z.string().min(1, "Employee is required"),
  schoolId: z.string().min(1, "Branch is required"),
  period: z.string().trim().min(2, "Evaluation period is required (e.g. 2025-2026 Term 1)"),
  rating: z.number().int().min(1).max(5, "Rating must be between 1 and 5"),
  strengths: z.string().trim().optional().nullable(),
  areasForImprovement: z.string().trim().optional().nullable(),
  goals: z.string().trim().optional().nullable(),
  recommendations: z.string().trim().optional().nullable(),
});

/**
 * List evaluations for a branch or employee
 */
employeeOperationsRouter.get(
  "/branches/:schoolId/evaluations",
  requireAuth,
  requireRole("SUPER_ADMIN", "SCHOOL_ADMIN"),
  async (req, res, next) => {
    try {
      const schoolId = String(req.params.schoolId);
      await assertAdminBranchAccess(req.authUser!.id, schoolId);

      const employeeId = req.query.employeeId ? String(req.query.employeeId) : undefined;

      const evaluations = await prisma.employeeEvaluation.findMany({
        where: {
          schoolId,
          ...(employeeId ? { employeeId } : {}),
        },
        include: {
          employee: {
            select: { id: true, employeeCode: true, firstName: true, lastName: true },
          },
        },
        orderBy: { createdAt: "desc" },
      });

      res.json(evaluations);
    } catch (error) {
      next(error);
    }
  }
);

/**
 * Create performance appraisal
 */
employeeOperationsRouter.post(
  "/branches/:schoolId/evaluations",
  requireAuth,
  requireRole("SUPER_ADMIN", "SCHOOL_ADMIN"),
  async (req, res, next) => {
    try {
      const schoolId = String(req.params.schoolId);
      await assertAdminBranchAccess(req.authUser!.id, schoolId);

      const parsed = evaluationSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new HttpError(400, parsed.error.errors.map((e) => e.message).join(", "));
      }

      const { employeeId, period, rating, strengths, areasForImprovement, goals, recommendations } = parsed.data;

      const employee = await resolveEmployeeRecord(employeeId);
      if (!employee) throw new HttpError(404, "Employee record not found.");

      const evaluation = await prisma.employeeEvaluation.create({
        data: {
          employeeId: employee.id,
          schoolId,
          period,
          rating,
          strengths: strengths || null,
          areasForImprovement: areasForImprovement || null,
          goals: goals || null,
          recommendations: recommendations || null,
          status: "SUBMITTED",
          evaluatedByUserId: req.authUser!.id,
        },
        include: {
          employee: { select: { id: true, employeeCode: true, firstName: true, lastName: true } },
        },
      });

      await writeAudit({
        schoolId,
        actorUserId: req.authUser!.id,
        action: "EMPLOYEE_EVALUATION_CREATE",
        entityType: "EmployeeEvaluation",
        entityId: evaluation.id,
        summary: `Created performance appraisal for ${evaluation.employee.firstName} ${evaluation.employee.lastName} (Score: ${rating}/5)`,
      });

      res.status(201).json(evaluation);
    } catch (error) {
      next(error);
    }
  }
);

/**
 * Acknowledge evaluation (by employee)
 */
employeeOperationsRouter.patch(
  "/employees/:employeeId/evaluations/:id/acknowledge",
  requireAuth,
  async (req, res, next) => {
    try {
      const employee = await resolveEmployeeRecord(String(req.params.employeeId));
      if (!employee) throw new HttpError(404, "Employee not found.");

      const userEmployeeId = await getLinkedEmployeeId(req.authUser!.id);
      if (userEmployeeId !== employee.id) {
        throw new HttpError(403, "You can only acknowledge your own evaluation.");
      }

      const id = String(req.params.id);
      const evalRecord = await prisma.employeeEvaluation.findFirst({
        where: { id, employeeId: employee.id },
      });
      if (!evalRecord) throw new HttpError(404, "Evaluation not found.");

      const updated = await prisma.employeeEvaluation.update({
        where: { id },
        data: {
          status: "ACKNOWLEDGED",
          acknowledgedAt: new Date(),
        },
      });

      res.json(updated);
    } catch (error) {
      next(error);
    }
  }
);

// ============================================================================
// 4. EMPLOYEE REPORTS & ANALYTICS
// ============================================================================

/**
 * Helper to compute branch workforce analytics
 */
async function computeBranchEmployeeAnalytics(schoolId: string) {
  const [staffCount, teachersCount, adminsCount, assignments, schedules, attendancesToday, activeLeaves] = await Promise.all([
    prisma.staffEmployment.count({ where: { schoolId, status: "ACTIVE" } }),
    prisma.teacherSchool.count({ where: { schoolId, status: "ACTIVE" } }),
    prisma.adminSchool.count({ where: { schoolId, status: "ACTIVE" } }),
    prisma.employeeAssignment.findMany({
      where: { schoolId, status: "ACTIVE" },
      select: { responsibility: true },
    }),
    prisma.employeeSchedule.count({ where: { schoolId, isActive: true } }),
    prisma.employeeAttendance.findMany({
      where: {
        schoolId,
        date: new Date(new Date().toISOString().slice(0, 10)),
      },
      select: { status: true, lateMinutes: true, workedMinutes: true },
    }),
    prisma.employeeLeave.count({
      where: {
        schoolId,
        status: "APPROVED",
        startDate: { lte: new Date() },
        endDate: { gte: new Date() },
      },
    }),
  ]);

  const totalActiveEmployees = staffCount + teachersCount + adminsCount;

  const responsibilityCounts: Record<string, number> = {
    ATTENDANCE: 0,
    FINANCE: 0,
    ACCOUNTING: 0,
    GUARD: 0,
    RECEPTIONIST: 0,
  };
  for (const a of assignments) {
    if (responsibilityCounts[a.responsibility] !== undefined) {
      responsibilityCounts[a.responsibility]++;
    }
  }

  const attendanceBreakdown = {
    present: attendancesToday.filter((a) => a.status === "PRESENT").length,
    late: attendancesToday.filter((a) => a.status === "LATE").length,
    earlyDeparture: attendancesToday.filter((a) => a.status === "EARLY_DEPARTURE").length,
    absent: attendancesToday.filter((a) => a.status === "ABSENT").length,
    totalMarked: attendancesToday.length,
  };

  return {
    schoolId,
    workforce: {
      totalActiveEmployees,
      staff: staffCount,
      teachers: teachersCount,
      administrators: adminsCount,
    },
    responsibilities: responsibilityCounts,
    scheduling: {
      activeSchedulesCount: schedules,
      scheduledCoverageRate: totalActiveEmployees > 0 ? Math.round((schedules / totalActiveEmployees) * 100) : 0,
    },
    attendanceToday: attendanceBreakdown,
    leaves: {
      currentlyOnLeave: activeLeaves,
    },
  };
}

/**
 * Branch-level Employee Analytics and Workforce Metrics
 */
employeeOperationsRouter.get(
  "/branches/:schoolId/employee-analytics",
  requireAuth,
  requireRole("SUPER_ADMIN", "SCHOOL_ADMIN"),
  async (req, res, next) => {
    try {
      const schoolId = String(req.params.schoolId);
      await assertAdminBranchAccess(req.authUser!.id, schoolId);
      const data = await computeBranchEmployeeAnalytics(schoolId);
      res.json(data);
    } catch (error) {
      next(error);
    }
  }
);

/**
 * General Reports route for employee analytics
 */
employeeOperationsRouter.get(
  "/reports/employee-analytics",
  requireAuth,
  requireRole("SUPER_ADMIN", "SCHOOL_ADMIN"),
  async (req, res, next) => {
    try {
      let schoolId = req.query.schoolId ? String(req.query.schoolId) : req.authUser!.schoolId;
      if (!schoolId && req.authUser!.role === "SCHOOL_ADMIN") {
        const authorized = await assertAdminBranchAccess(req.authUser!.id);
        schoolId = authorized.id;
      }
      if (!schoolId) {
        const firstSchool = await prisma.school.findFirst({ where: { isActive: true } });
        schoolId = firstSchool?.id || null;
      }
      if (!schoolId) throw new HttpError(400, "Branch context is required.");

      const data = await computeBranchEmployeeAnalytics(schoolId);
      res.json(data);
    } catch (error) {
      next(error);
    }
  }
);

// ============================================================================
// 5. STAFF PORTAL SELF-SERVICE ENDPOINTS
// ============================================================================

/**
 * Staff Portal: View own documents
 */
employeeOperationsRouter.get("/staff-portal/my-documents", requireAuth, async (req, res, next) => {
  try {
    const employeeId = await getLinkedEmployeeId(req.authUser!.id);
    if (!employeeId) throw new HttpError(404, "No linked employee record found.");

    const docs = await prisma.employeeDocument.findMany({
      where: { employeeId, archivedAt: null },
      orderBy: { createdAt: "desc" },
    });
    res.json(docs);
  } catch (error) {
    next(error);
  }
});

/**
 * Staff Portal: View own leave history
 */
employeeOperationsRouter.get("/staff-portal/my-leaves", requireAuth, async (req, res, next) => {
  try {
    const employeeId = await getLinkedEmployeeId(req.authUser!.id);
    if (!employeeId) throw new HttpError(404, "No linked employee record found.");

    const leaves = await prisma.employeeLeave.findMany({
      where: { employeeId },
      include: { school: { select: { id: true, name: true, code: true } } },
      orderBy: { createdAt: "desc" },
    });
    res.json(leaves);
  } catch (error) {
    next(error);
  }
});

/**
 * Staff Portal: View own evaluations
 */
employeeOperationsRouter.get("/staff-portal/my-evaluations", requireAuth, async (req, res, next) => {
  try {
    const employeeId = await getLinkedEmployeeId(req.authUser!.id);
    if (!employeeId) throw new HttpError(404, "No linked employee record found.");

    const evals = await prisma.employeeEvaluation.findMany({
      where: { employeeId },
      include: { school: { select: { id: true, name: true, code: true } } },
      orderBy: { createdAt: "desc" },
    });
    res.json(evals);
  } catch (error) {
    next(error);
  }
});
