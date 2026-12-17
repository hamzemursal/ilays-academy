import { Router } from "express";
import { ensureBranchChartOfAccounts } from "../lib/ledger.js";
import { prisma } from "../lib/prisma.js";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { HttpError } from "../middleware/error.js";

export const ledgerRouter = Router();

async function resolveLedgerScope(userId: string, requestedSchoolId?: string) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: { school: true },
  });
  if (!user) throw new HttpError(401, "Unauthorized");

  const organizationId =
    user.school?.organizationId ??
    (await prisma.organization.findFirst({ select: { id: true } }))?.id;
  if (!organizationId) throw new HttpError(400, "Organization context missing.");

  if (user.role === "SUPER_ADMIN") {
    return {
      organizationId,
      schoolId: requestedSchoolId || user.schoolId || undefined,
      isGlobal: true,
    };
  }

  if (user.role === "ACCOUNTANT") {
    const accountant = await prisma.accountant.findFirst({
      where: { userId, status: "ACTIVE" },
      include: { branches: { where: { status: "ACTIVE" } } },
    });
    const isCentral = !user.schoolId && (accountant?.branches.length ?? 0) === 0;
    if (isCentral) {
      return {
        organizationId,
        schoolId: requestedSchoolId || undefined,
        isGlobal: true,
      };
    }
    const allowedIds = new Set<string>([
      ...(user.schoolId ? [user.schoolId] : []),
      ...(accountant?.branches.map((b) => b.schoolId) ?? []),
    ]);
    const targetSchoolId = requestedSchoolId || user.schoolId;
    if (!targetSchoolId || !allowedIds.has(targetSchoolId)) {
      throw new HttpError(403, "You are not authorized to view this branch ledger.");
    }
    return { organizationId, schoolId: targetSchoolId, isGlobal: false };
  }

  if (!user.schoolId || (requestedSchoolId && requestedSchoolId !== user.schoolId)) {
    throw new HttpError(403, "You can only view your own branch ledger.");
  }
  return { organizationId, schoolId: user.schoolId, isGlobal: false };
}

ledgerRouter.get(
  "/ledger/accounts",
  requireAuth,
  requireRole("SUPER_ADMIN", "SCHOOL_ADMIN", "ACCOUNTANT"),
  async (req, res, next) => {
    try {
      const requestedSchoolId = req.query.schoolId ? String(req.query.schoolId) : undefined;
      const scope = await resolveLedgerScope(req.authUser!.id, requestedSchoolId);
      if (scope.schoolId) {
        await ensureBranchChartOfAccounts(prisma, scope.organizationId, scope.schoolId);
      }
      const accounts = await prisma.ledgerAccount.findMany({
        where: {
          organizationId: scope.organizationId,
          ...(scope.schoolId ? { schoolId: scope.schoolId } : {}),
        },
        orderBy: [{ schoolId: "asc" }, { code: "asc" }],
      });
      res.json(accounts);
    } catch (error) {
      next(error);
    }
  }
);

ledgerRouter.get(
  "/ledger/entries",
  requireAuth,
  requireRole("SUPER_ADMIN", "SCHOOL_ADMIN", "ACCOUNTANT"),
  async (req, res, next) => {
    try {
      const requestedSchoolId = req.query.schoolId ? String(req.query.schoolId) : undefined;
      const sourceType = req.query.sourceType ? String(req.query.sourceType) : undefined;
      const status = req.query.status ? String(req.query.status) : undefined;
      const limit = Math.min(Math.max(Number(req.query.limit || 50), 1), 200);
      const scope = await resolveLedgerScope(req.authUser!.id, requestedSchoolId);

      const entries = await prisma.journalEntry.findMany({
        where: {
          organizationId: scope.organizationId,
          ...(scope.schoolId ? { schoolId: scope.schoolId } : {}),
          ...(sourceType ? { sourceType } : {}),
          ...(status ? { status: status as any } : {}),
        },
        include: {
          lines: {
            include: {
              account: { select: { code: true, name: true, type: true } },
            },
          },
        },
        orderBy: { postedAt: "desc" },
        take: limit,
      });

      res.json(entries);
    } catch (error) {
      next(error);
    }
  }
);

ledgerRouter.get(
  "/ledger/trial-balance",
  requireAuth,
  requireRole("SUPER_ADMIN", "SCHOOL_ADMIN", "ACCOUNTANT"),
  async (req, res, next) => {
    try {
      const requestedSchoolId = req.query.schoolId ? String(req.query.schoolId) : undefined;
      const scope = await resolveLedgerScope(req.authUser!.id, requestedSchoolId);

      const accounts = await prisma.ledgerAccount.findMany({
        where: {
          organizationId: scope.organizationId,
          ...(scope.schoolId ? { schoolId: scope.schoolId } : {}),
        },
        include: {
          lines: {
            include: {
              entry: { select: { status: true } },
            },
          },
        },
        orderBy: { code: "asc" },
      });

      let totalDebitCents = 0;
      let totalCreditCents = 0;

      const rows = accounts.map((acct) => {
        let debitCents = 0;
        let creditCents = 0;
        for (const l of acct.lines) {
          debitCents += l.debitCents;
          creditCents += l.creditCents;
        }
        totalDebitCents += debitCents;
        totalCreditCents += creditCents;
        return {
          accountId: acct.id,
          schoolId: acct.schoolId,
          code: acct.code,
          name: acct.name,
          type: acct.type,
          debitCents,
          creditCents,
          netCents: debitCents - creditCents,
        };
      });

      res.json({
        schoolId: scope.schoolId ?? null,
        totalDebitCents,
        totalCreditCents,
        isBalanced: totalDebitCents === totalCreditCents,
        rows,
      });
    } catch (error) {
      next(error);
    }
  }
);
