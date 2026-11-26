import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { requireAuth } from "../middleware/auth.js";
import { HttpError } from "../middleware/error.js";
import { getLinkedEmployeeId } from "../middleware/assignmentAuth.js";

export const visitorsRouter = Router();

/**
 * Authorization helper:
 * Verifies that the user has permission to manage visitors at target schoolId.
 * Allowed:
 *  - Super Admin (global or scoped)
 *  - School Admin (assigned to this school)
 *  - Staff with active GUARD or RECEPTIONIST assignment at this school
 */
async function assertVisitorStaffAccess(
  userId: string,
  userRole: string,
  userSchoolId: string | null,
  targetSchoolId: string,
  allowedResponsibilities: Array<"GUARD" | "RECEPTIONIST"> = ["GUARD", "RECEPTIONIST"]
) {
  if (userRole === "SUPER_ADMIN") return;

  if (userRole === "SCHOOL_ADMIN") {
    const adminAssoc = await prisma.adminSchool.findFirst({
      where: { admin: { userId }, schoolId: targetSchoolId, status: "ACTIVE" },
    });
    if (adminAssoc || userSchoolId === targetSchoolId) return;
    throw new HttpError(403, "School Admin is restricted to their assigned branch.");
  }

  // Employee / Staff
  const employeeId = await getLinkedEmployeeId(userId);
  if (!employeeId) {
    throw new HttpError(403, "No employee record linked to account.");
  }

  const activeAssignment = await prisma.employeeAssignment.findFirst({
    where: {
      employeeId,
      schoolId: targetSchoolId,
      responsibility: { in: allowedResponsibilities },
      status: "ACTIVE",
    },
  });

  if (!activeAssignment) {
    throw new HttpError(
      403,
      `You do not have an active ${allowedResponsibilities.join(" or ")} assignment at this branch.`
    );
  }
}

const createVisitorSchema = z.object({
  schoolId: z.string().min(1, "Branch is required"),
  visitorName: z.string().trim().min(2, "Visitor name is required"),
  phone: z.string().trim().min(5, "Contact phone is required"),
  nationalId: z.string().trim().optional().nullable(),
  purpose: z.string().trim().min(2, "Purpose of visit is required"),
  hostPersonName: z.string().trim().optional().nullable(),
  hostPersonId: z.string().optional().nullable(),
  status: z.enum(["EXPECTED", "CHECKED_IN"]).default("CHECKED_IN"),
  expectedAt: z.string().optional().nullable(),
  notes: z.string().trim().optional().nullable(),
});

/**
 * 1. Register a new visitor or expected visitor
 */
visitorsRouter.post("/visitors", requireAuth, async (req, res, next) => {
  try {
    const body = createVisitorSchema.safeParse(req.body);
    if (!body.success) {
      throw new HttpError(400, body.error.errors.map((e) => e.message).join(", "));
    }

    const { schoolId, visitorName, phone, nationalId, purpose, hostPersonName, hostPersonId, status, expectedAt, notes } = body.data;

    await assertVisitorStaffAccess(req.authUser!.id, req.authUser!.role, req.authUser!.schoolId, schoolId);

    const isCheckInNow = status === "CHECKED_IN";
    const now = new Date();

    const record = await prisma.visitorLog.create({
      data: {
        schoolId,
        visitorName,
        phone,
        nationalId: nationalId || null,
        purpose,
        hostPersonName: hostPersonName || null,
        hostPersonId: hostPersonId || null,
        status,
        expectedAt: expectedAt ? new Date(expectedAt) : null,
        checkInAt: isCheckInNow ? now : null,
        guardInUserId: isCheckInNow ? req.authUser!.id : null,
        notes: notes || null,
      },
      include: {
        school: { select: { id: true, name: true, code: true } },
      },
    });

    res.status(201).json(record);
  } catch (error) {
    next(error);
  }
});

/**
 * 2. List / Search visitor logs for a Branch
 */
visitorsRouter.get("/visitors", requireAuth, async (req, res, next) => {
  try {
    const schoolId = String(req.query.schoolId || req.authUser!.schoolId || "");
    if (!schoolId) throw new HttpError(400, "Branch context (schoolId) is required.");

    await assertVisitorStaffAccess(req.authUser!.id, req.authUser!.role, req.authUser!.schoolId, schoolId);

    const q = String(req.query.q || "").trim();
    const status = String(req.query.status || "").toUpperCase();
    const date = String(req.query.date || ""); // YYYY-MM-DD

    let dateFilter = {};
    if (date && /^\d{4}-\d{2}-\d{2}$/.test(date)) {
      const start = new Date(`${date}T00:00:00.000Z`);
      const end = new Date(`${date}T23:59:59.999Z`);
      dateFilter = {
        OR: [
          { checkInAt: { gte: start, lte: end } },
          { expectedAt: { gte: start, lte: end } },
          { createdAt: { gte: start, lte: end } },
        ],
      };
    }

    const visitors = await prisma.visitorLog.findMany({
      where: {
        schoolId,
        ...(status && status !== "ALL" ? { status: status as any } : {}),
        ...dateFilter,
        ...(q
          ? {
              OR: [
                { visitorName: { contains: q, mode: "insensitive" } },
                { phone: { contains: q, mode: "insensitive" } },
                { purpose: { contains: q, mode: "insensitive" } },
                { hostPersonName: { contains: q, mode: "insensitive" } },
              ],
            }
          : {}),
      },
      orderBy: [{ checkInAt: "desc" }, { createdAt: "desc" }],
      take: 100,
    });

    res.json(visitors);
  } catch (error) {
    next(error);
  }
});

/**
 * 3. Check-In an expected visitor
 */
visitorsRouter.post("/visitors/:id/check-in", requireAuth, async (req, res, next) => {
  try {
    const id = String(req.params.id);
    const existing = await prisma.visitorLog.findUnique({ where: { id } });
    if (!existing) throw new HttpError(404, "Visitor record not found.");

    await assertVisitorStaffAccess(req.authUser!.id, req.authUser!.role, req.authUser!.schoolId, existing.schoolId);

    if (existing.status === "CHECKED_IN") {
      throw new HttpError(400, "Visitor is already checked in.");
    }
    if (existing.status === "CHECKED_OUT") {
      throw new HttpError(400, "Visitor has already checked out.");
    }

    const updated = await prisma.visitorLog.update({
      where: { id },
      data: {
        status: "CHECKED_IN",
        checkInAt: new Date(),
        guardInUserId: req.authUser!.id,
      },
    });

    res.json({ ok: true, visitor: updated });
  } catch (error) {
    next(error);
  }
});

/**
 * 4. Check-Out a visitor
 */
visitorsRouter.post("/visitors/:id/check-out", requireAuth, async (req, res, next) => {
  try {
    const id = String(req.params.id);
    const existing = await prisma.visitorLog.findUnique({ where: { id } });
    if (!existing) throw new HttpError(404, "Visitor record not found.");

    await assertVisitorStaffAccess(req.authUser!.id, req.authUser!.role, req.authUser!.schoolId, existing.schoolId);

    if (existing.status === "CHECKED_OUT") {
      throw new HttpError(400, "Visitor is already checked out.");
    }

    const updated = await prisma.visitorLog.update({
      where: { id },
      data: {
        status: "CHECKED_OUT",
        checkOutAt: new Date(),
        guardOutUserId: req.authUser!.id,
      },
    });

    res.json({ ok: true, visitor: updated });
  } catch (error) {
    next(error);
  }
});

/**
 * 5. Cancel an expected visitor/appointment
 */
visitorsRouter.post("/visitors/:id/cancel", requireAuth, async (req, res, next) => {
  try {
    const id = String(req.params.id);
    const existing = await prisma.visitorLog.findUnique({ where: { id } });
    if (!existing) throw new HttpError(404, "Visitor record not found.");

    await assertVisitorStaffAccess(req.authUser!.id, req.authUser!.role, req.authUser!.schoolId, existing.schoolId);

    if (existing.status === "CHECKED_OUT") {
      throw new HttpError(400, "Cannot cancel a visit that is already checked out.");
    }

    const updated = await prisma.visitorLog.update({
      where: { id },
      data: {
        status: "CANCELLED",
      },
    });

    res.json({ ok: true, visitor: updated });
  } catch (error) {
    next(error);
  }
});
