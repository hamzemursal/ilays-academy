import { Router } from "express";
import { z } from "zod";
import { writeAudit } from "../lib/audit.js";
import { prisma } from "../lib/prisma.js";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { HttpError } from "../middleware/error.js";

export const reconciliationRouter = Router();

reconciliationRouter.get(
  "/reconciliation/batches",
  requireAuth,
  requireRole("SUPER_ADMIN", "SCHOOL_ADMIN", "ACCOUNTANT"),
  async (req, res, next) => {
    try {
      const user = await prisma.user.findUnique({
        where: { id: req.authUser!.id },
        include: { school: { select: { organizationId: true } } },
      });
      if (!user) throw new HttpError(401, "Unauthorized");
      const organizationId =
        user.school?.organizationId ??
        (await prisma.organization.findFirst({ select: { id: true } }))?.id;
      if (!organizationId) throw new HttpError(400, "Organization context missing.");

      let isCentral = user.role === "SUPER_ADMIN";
      if (user.role === "ACCOUNTANT") {
        const acct = await prisma.accountant.findFirst({
          where: { userId: user.id, status: "ACTIVE" },
          include: { branches: { where: { status: "ACTIVE" }, select: { id: true } } },
        });
        isCentral = !user.schoolId && (acct?.branches.length ?? 0) === 0;
      }

      const batches = await prisma.reconciliationBatch.findMany({
        where: {
          organizationId,
          ...(!isCentral && user.schoolId ? { schoolId: user.schoolId } : {}),
        },
        include: { items: true },
        orderBy: { createdAt: "desc" },
        take: 100,
      });

      res.json(batches);
    } catch (error) {
      next(error);
    }
  }
);

reconciliationRouter.post(
  "/reconciliation/batches",
  requireAuth,
  requireRole("SCHOOL_ADMIN", "ACCOUNTANT"),
  async (req, res, next) => {
    try {
      const user = await prisma.user.findUnique({
        where: { id: req.authUser!.id },
        include: { school: { select: { organizationId: true } } },
      });
      if (!user || !user.schoolId || !user.school) throw new HttpError(403, "Branch context is required.");
      const organizationId = user.school.organizationId;

      const body = z.object({
        periodStart: z.string().min(4),
        periodEnd: z.string().min(4),
        paymentMethod: z.string().trim().max(40).optional().nullable(),
        claimedTotalCents: z.number().int().min(0),
        notes: z.string().max(500).optional(),
      }).safeParse(req.body);

      if (!body.success) throw new HttpError(400, "Valid period dates and claimed total are required.");

      const start = new Date(body.data.periodStart);
      const end = new Date(body.data.periodEnd);
      if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end < start) {
        throw new HttpError(400, "Invalid reconciliation date range.");
      }

      const allocations = await prisma.paymentAllocation.findMany({
        where: {
          organizationId,
          schoolId: user.schoolId,
          isVoided: false,
          createdAt: { gte: start, lte: end },
          ...(body.data.paymentMethod ? { paymentMethod: body.data.paymentMethod } : {}),
        },
      });

      const systemTotalCents = allocations.reduce((sum, a) => sum + a.amountCents, 0);
      const varianceCents = body.data.claimedTotalCents - systemTotalCents;

      const batch = await prisma.reconciliationBatch.create({
        data: {
          organizationId,
          schoolId: user.schoolId,
          periodStart: start,
          periodEnd: end,
          paymentMethod: body.data.paymentMethod ?? null,
          systemTotalCents,
          claimedTotalCents: body.data.claimedTotalCents,
          varianceCents,
          status: varianceCents === 0 ? "SUBMITTED" : "DISCREPANCY",
          submittedByUserId: user.id,
          notes: body.data.notes ?? null,
          items: {
            create: allocations.map((a) => ({
              paymentId: a.paymentId,
              externalRef: a.transactionRef,
              systemCents: a.amountCents,
              externalCents: a.amountCents,
              varianceCents: 0,
              status: "MATCHED",
            })),
          },
        },
        include: { items: true },
      });

      await writeAudit({
        schoolId: user.schoolId,
        actorUserId: user.id,
        action: "RECONCILIATION_SUBMITTED",
        entityType: "ReconciliationBatch",
        entityId: batch.id,
        summary: `Submitted reconciliation batch: system=$${(systemTotalCents / 100).toFixed(2)}, claimed=$${(body.data.claimedTotalCents / 100).toFixed(2)}, variance=$${(varianceCents / 100).toFixed(2)}`,
      });

      res.status(201).json(batch);
    } catch (error) {
      next(error);
    }
  }
);

reconciliationRouter.post(
  "/reconciliation/batches/:id/verify",
  requireAuth,
  requireRole("SUPER_ADMIN", "ACCOUNTANT"),
  async (req, res, next) => {
    try {
      const user = await prisma.user.findUnique({
        where: { id: req.authUser!.id },
        include: { school: { select: { organizationId: true } } },
      });
      if (!user) throw new HttpError(401, "Unauthorized");
      const organizationId =
        user.school?.organizationId ??
        (await prisma.organization.findFirst({ select: { id: true } }))?.id;
      if (!organizationId) throw new HttpError(400, "Organization context missing.");

      if (user.role === "ACCOUNTANT") {
        const acct = await prisma.accountant.findFirst({
          where: { userId: user.id, status: "ACTIVE" },
          include: { branches: { where: { status: "ACTIVE" }, select: { id: true } } },
        });
        const isCentral = !user.schoolId && (acct?.branches.length ?? 0) === 0;
        if (!isCentral) {
          throw new HttpError(403, "Only Central Accountant or Super Admin can verify reconciliation batches.");
        }
      }

      const batch = await prisma.reconciliationBatch.findFirst({
        where: { id: String(req.params.id), organizationId },
      });
      if (!batch) throw new HttpError(404, "Reconciliation batch not found.");

      const body = z.object({
        status: z.enum(["VERIFIED", "DISCREPANCY"]),
        notes: z.string().max(500).optional(),
      }).safeParse(req.body ?? { status: "VERIFIED" });

      if (!body.success) throw new HttpError(400, "Invalid verification payload.");

      const updated = await prisma.reconciliationBatch.update({
        where: { id: batch.id },
        data: {
          status: body.data.status,
          verifiedByUserId: user.id,
          notes: body.data.notes ?? batch.notes,
        },
        include: { items: true },
      });

      res.json(updated);
    } catch (error) {
      next(error);
    }
  }
);

reconciliationRouter.post(
  "/reconciliation/batches/import",
  requireAuth,
  requireRole("SUPER_ADMIN", "ACCOUNTANT"),
  async (req, res, next) => {
    try {
      const user = await prisma.user.findUnique({
        where: { id: req.authUser!.id },
        include: { school: { select: { organizationId: true } } },
      });
      if (!user) throw new HttpError(401, "Unauthorized");
      const organizationId =
        user.school?.organizationId ??
        (await prisma.organization.findFirst({ select: { id: true } }))?.id;
      if (!organizationId) throw new HttpError(400, "Organization context missing.");

      const body = z.object({
        schoolId: z.string().min(1).optional(),
        periodStart: z.string().min(4),
        periodEnd: z.string().min(4),
        paymentMethod: z.string().trim().max(40).optional().nullable(),
        notes: z.string().max(500).optional(),
        rows: z.array(
          z.object({
            externalRef: z.string().trim().min(1).max(120),
            amountCents: z.number().int().positive(),
            date: z.string().optional(),
          })
        ).min(1).max(500),
      }).safeParse(req.body);
      if (!body.success) throw new HttpError(400, "Valid period dates and statement rows are required.");

      const targetSchoolId = body.data.schoolId || user.schoolId;
      if (!targetSchoolId) throw new HttpError(400, "Branch schoolId is required.");

      const start = new Date(body.data.periodStart);
      const end = new Date(body.data.periodEnd);
      const allocations = await prisma.paymentAllocation.findMany({
        where: {
          organizationId,
          schoolId: targetSchoolId,
          isVoided: false,
          createdAt: { gte: start, lte: end },
          ...(body.data.paymentMethod ? { paymentMethod: body.data.paymentMethod } : {}),
        },
      });

      const refMap = new Map<string, typeof allocations>();
      for (const a of allocations) {
        if (!a.transactionRef) continue;
        const key = a.transactionRef.trim().toLowerCase();
        const list = refMap.get(key) ?? [];
        list.push(a);
        refMap.set(key, list);
      }

      const items: Array<{
        paymentId: string | null;
        externalRef: string;
        systemCents: number;
        externalCents: number;
        varianceCents: number;
        status: string;
        note: string | null;
      }> = [];

      const seenRefs = new Set<string>();
      const matchedAllocIds = new Set<string>();

      for (const row of body.data.rows) {
        const key = row.externalRef.trim().toLowerCase();
        if (seenRefs.has(key)) {
          items.push({
            paymentId: null,
            externalRef: row.externalRef,
            systemCents: 0,
            externalCents: row.amountCents,
            varianceCents: row.amountCents,
            status: "DUPLICATE_REF",
            note: "Duplicate reference in imported statement",
          });
          continue;
        }
        seenRefs.add(key);

        const hits = refMap.get(key) ?? [];
        if (hits.length === 0) {
          items.push({
            paymentId: null,
            externalRef: row.externalRef,
            systemCents: 0,
            externalCents: row.amountCents,
            varianceCents: row.amountCents,
            status: "UNMATCHED_EXTERNAL",
            note: "Present in statement but missing in EMP",
          });
        } else {
          const match = hits[0];
          matchedAllocIds.add(match.id);
          const variance = row.amountCents - match.amountCents;
          items.push({
            paymentId: match.paymentId,
            externalRef: row.externalRef,
            systemCents: match.amountCents,
            externalCents: row.amountCents,
            varianceCents: variance,
            status: variance === 0 ? "MATCHED" : "AMOUNT_DISCREPANCY",
            note: variance === 0 ? null : `Variance of $${(variance / 100).toFixed(2)}`,
          });
        }
      }

      for (const a of allocations) {
        if (!matchedAllocIds.has(a.id)) {
          items.push({
            paymentId: a.paymentId,
            externalRef: a.transactionRef ?? a.id,
            systemCents: a.amountCents,
            externalCents: 0,
            varianceCents: -a.amountCents,
            status: "MISSING_IN_STATEMENT",
            note: "Recorded in EMP but not in imported statement",
          });
        }
      }

      const systemTotalCents = allocations.reduce((s, a) => s + a.amountCents, 0);
      const claimedTotalCents = body.data.rows.reduce((s, r) => s + r.amountCents, 0);
      const varianceCents = claimedTotalCents - systemTotalCents;
      const hasIssues = items.some((i) => i.status !== "MATCHED");

      const batch = await prisma.reconciliationBatch.create({
        data: {
          organizationId,
          schoolId: targetSchoolId,
          periodStart: start,
          periodEnd: end,
          paymentMethod: body.data.paymentMethod ?? null,
          systemTotalCents,
          claimedTotalCents,
          varianceCents,
          status: hasIssues ? "DISCREPANCY" : "SUBMITTED",
          submittedByUserId: user.id,
          notes: body.data.notes ?? "CSV statement import",
          items: { create: items },
        },
        include: { items: true },
      });

      res.status(201).json(batch);
    } catch (error) {
      next(error);
    }
  }
);
