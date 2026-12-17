import type { Prisma, PrismaClient } from '@prisma/client';
import { HttpError } from '../middleware/error.js';

export type PrismaTx = Prisma.TransactionClient | PrismaClient;

export const STANDARD_BRANCH_ACCOUNTS = [
  { code: '1010', name: 'Cash on Hand (USD)', type: 'ASSET' },
  { code: '1020', name: 'Mobile Money - ZAAD', type: 'ASSET' },
  { code: '1021', name: 'Mobile Money - E-Dahab', type: 'ASSET' },
  { code: '1022', name: 'Mobile Money - SAHAL', type: 'ASSET' },
  { code: '1030', name: 'Bank Transfer Clearing', type: 'ASSET' },
  { code: '1100', name: 'Accounts Receivable - Student Fees', type: 'ASSET' },
  { code: '1190', name: 'Inter-Branch Clearing Receivable', type: 'ASSET' },
  { code: '2190', name: 'Inter-Branch Clearing Payable', type: 'LIABILITY' },
  { code: '4010', name: 'Tuition Fee Revenue', type: 'REVENUE' },
  { code: '4020', name: 'Admission Fee Revenue', type: 'REVENUE' },
  { code: '4030', name: 'Examination Fee Revenue', type: 'REVENUE' },
  { code: '4040', name: 'Other Fee Revenue', type: 'REVENUE' },
  { code: '4910', name: 'Fee Discounts & Waivers', type: 'EXPENSE' },
  { code: '4920', name: 'Free Education Scholarship', type: 'EXPENSE' },
] as const;

export function methodToAssetAccountCode(method: string): string {
  const m = String(method || '').trim().toUpperCase();
  if (m === 'ZAAD') return '1020';
  if (m === 'E_DAHAB' || m === 'E-DAHAB' || m === 'EDAHAB') return '1021';
  if (m === 'SAHAL') return '1022';
  if (m === 'BANK_TRANSFER' || m === 'BANK') return '1030';
  return '1010';
}

export function feeTypeToRevenueCode(type: string): string {
  const t = String(type || '').trim().toUpperCase();
  if (t === 'TUITION') return '4010';
  if (t === 'ADMISSION') return '4020';
  if (t === 'EXAM') return '4030';
  return '4040';
}

export async function ensureBranchChartOfAccounts(
  tx: PrismaTx,
  organizationId: string,
  schoolId: string
): Promise<Map<string, string>> {
  const existing = await tx.ledgerAccount.findMany({
    where: { organizationId, schoolId },
    select: { id: true, code: true },
  });
  const map = new Map<string, string>(existing.map((a) => [a.code, a.id]));

  const missing = STANDARD_BRANCH_ACCOUNTS.filter((a) => !map.has(a.code));
  for (const acct of missing) {
    try {
      const created = await tx.ledgerAccount.create({
        data: {
          organizationId,
          schoolId,
          code: acct.code,
          name: acct.name,
          type: acct.type,
        },
        select: { id: true, code: true },
      });
      map.set(created.code, created.id);
    } catch {
      const refetched = await tx.ledgerAccount.findFirst({
        where: { organizationId, schoolId, code: acct.code },
        select: { id: true, code: true },
      });
      if (refetched) map.set(refetched.code, refetched.id);
    }
  }

  return map;
}

export interface JournalLineInput {
  accountCode: string;
  debitCents?: number;
  creditCents?: number;
  memo?: string;
}

export async function postJournalEntry(
  tx: PrismaTx,
  params: {
    organizationId: string;
    schoolId: string;
    sourceType: string;
    sourceId: string;
    description: string;
    postedByUserId: string;
    lines: JournalLineInput[];
  }
) {
  const { organizationId, schoolId, sourceType, sourceId, description, postedByUserId, lines } = params;

  const existing = await tx.journalEntry.findUnique({
    where: {
      sourceType_sourceId_schoolId: {
        sourceType,
        sourceId,
        schoolId,
      },
    },
    include: { lines: true },
  });
  if (existing) return existing;

  if (!lines.length) {
    throw new HttpError(400, 'Journal entry must contain at least one line');
  }

  let totalDebit = 0;
  let totalCredit = 0;
  for (const line of lines) {
    const d = Math.trunc(line.debitCents ?? 0);
    const c = Math.trunc(line.creditCents ?? 0);
    if (d < 0 || c < 0 || (d === 0 && c === 0) || (d > 0 && c > 0)) {
      throw new HttpError(400, `Invalid journal line amounts for account ${line.accountCode}`);
    }
    totalDebit += d;
    totalCredit += c;
  }

  if (totalDebit <= 0 || totalDebit !== totalCredit) {
    throw new HttpError(
      400,
      `Unbalanced journal entry: debit=${totalDebit} cents, credit=${totalCredit} cents`
    );
  }

  const acctMap = await ensureBranchChartOfAccounts(tx, organizationId, schoolId);
  const entryNumber = `JE-${Date.now().toString(36).toUpperCase()}-${Math.random()
    .toString(36)
    .slice(2, 7)
    .toUpperCase()}`;

  return tx.journalEntry.create({
    data: {
      organizationId,
      schoolId,
      entryNumber,
      sourceType,
      sourceId,
      description,
      status: 'POSTED',
      postedByUserId,
      lines: {
        create: lines.map((l) => {
          const accountId = acctMap.get(l.accountCode);
          if (!accountId) {
            throw new HttpError(500, `Missing ledger account code ${l.accountCode}`);
          }
          return {
            accountId,
            debitCents: Math.trunc(l.debitCents ?? 0),
            creditCents: Math.trunc(l.creditCents ?? 0),
            memo: l.memo ?? null,
          };
        }),
      },
    },
    include: { lines: true },
  });
}

export async function reverseJournalEntry(
  tx: PrismaTx,
  params: {
    originalEntryId: string;
    reversedByUserId: string;
    reason: string;
    sourceType: string;
    sourceId: string;
  }
) {
  const original = await tx.journalEntry.findUnique({
    where: { id: params.originalEntryId },
    include: { lines: { include: { account: true } } },
  });
  if (!original) {
    throw new HttpError(404, 'Original journal entry not found');
  }
  if (original.status === 'REVERSED') {
    throw new HttpError(409, 'Journal entry has already been reversed');
  }

  const entryNumber = `JE-REV-${Date.now().toString(36).toUpperCase()}-${Math.random()
    .toString(36)
    .slice(2, 6)
    .toUpperCase()}`;

  const reversal = await tx.journalEntry.create({
    data: {
      organizationId: original.organizationId,
      schoolId: original.schoolId,
      entryNumber,
      sourceType: params.sourceType,
      sourceId: params.sourceId,
      description: `Reversal of ${original.entryNumber}: ${params.reason}`,
      status: 'POSTED',
      reversedEntryId: original.id,
      postedByUserId: params.reversedByUserId,
      lines: {
        create: original.lines.map((l) => ({
          accountId: l.accountId,
          debitCents: l.creditCents,
          creditCents: l.debitCents,
          memo: `Reversal: ${l.memo ?? original.description}`,
        })),
      },
    },
    include: { lines: true },
  });

  await tx.journalEntry.update({
    where: { id: original.id },
    data: { status: 'REVERSED' },
  });

  return reversal;
}
