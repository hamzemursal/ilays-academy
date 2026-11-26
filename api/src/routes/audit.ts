import { Router } from "express";
import { prisma } from "../lib/prisma.js";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { HttpError } from "../middleware/error.js";
import { assertAdminBranchAccess } from "../lib/branchAuthorization.js";

export const auditRouter = Router();

async function handleAuditQuery(
  schoolId: string | null,
  filters: { action?: string; entityType?: string; date?: string; limit?: number }
) {
  let dateFilter = {};
  if (filters.date && /^\d{4}-\d{2}-\d{2}$/.test(filters.date)) {
    const start = new Date(`${filters.date}T00:00:00.000Z`);
    const end = new Date(`${filters.date}T23:59:59.999Z`);
    dateFilter = { createdAt: { gte: start, lte: end } };
  }

  const rows = await prisma.auditEvent.findMany({
    where: {
      ...(schoolId ? { schoolId } : {}),
      ...(filters.action ? { action: filters.action } : {}),
      ...(filters.entityType ? { entityType: filters.entityType } : {}),
      ...dateFilter,
    },
    orderBy: { createdAt: "desc" },
    take: filters.limit || 250,
  });

  const actorIds = [...new Set(rows.map((row) => row.actorUserId))];
  const actors = await prisma.user.findMany({
    where: { id: { in: actorIds } },
    select: { id: true, firstName: true, lastName: true, email: true, photoUrl: true, role: true },
  });

  return rows.map((row) => {
    const actor = actors.find((item) => item.id === row.actorUserId);
    return {
      id: row.id,
      action: row.action,
      entityType: row.entityType,
      entityId: row.entityId,
      summary: row.summary,
      createdAt: row.createdAt,
      actor: actor
        ? `${actor.firstName} ${actor.lastName}`.trim()
        : row.actorUserId.startsWith("cmv")
        ? "School Administrator"
        : row.actorUserId,
      actorEmail: actor?.email ?? "",
      actorRole: actor?.role ?? "SCHOOL_ADMIN",
      actorPhotoUrl: actor?.photoUrl ?? null,
    };
  });
}

/**
 * 1. Legacy /audit endpoint (retains full compatibility)
 */
auditRouter.get("/audit", requireAuth, requireRole("SCHOOL_ADMIN", "SUPER_ADMIN"), async (req, res, next) => {
  try {
    let schoolId: string | null = null;
    if (req.authUser!.role === "SCHOOL_ADMIN") {
      const authorized = await assertAdminBranchAccess(req.authUser!.id);
      schoolId = authorized.id;
    } else if (req.query.schoolId) {
      schoolId = String(req.query.schoolId);
    }

    const action = req.query.action ? String(req.query.action) : undefined;
    const entityType = req.query.entityType ? String(req.query.entityType) : undefined;
    const date = req.query.date ? String(req.query.date) : undefined;

    const results = await handleAuditQuery(schoolId, { action, entityType, date });
    res.json(results);
  } catch (error) {
    next(error);
  }
});

/**
 * 2. Scoped branch audit endpoint
 */
auditRouter.get("/branches/:schoolId/audit", requireAuth, requireRole("SCHOOL_ADMIN", "SUPER_ADMIN"), async (req, res, next) => {
  try {
    const schoolId = String(req.params.schoolId);
    await assertAdminBranchAccess(req.authUser!.id, schoolId);

    const action = req.query.action ? String(req.query.action) : undefined;
    const entityType = req.query.entityType ? String(req.query.entityType) : undefined;
    const date = req.query.date ? String(req.query.date) : undefined;

    const results = await handleAuditQuery(schoolId, { action, entityType, date });
    res.json(results);
  } catch (error) {
    next(error);
  }
});
