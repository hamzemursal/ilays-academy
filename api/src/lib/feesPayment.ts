import { type Prisma } from "@prisma/client";
import { HttpError } from "../middleware/error.js";
import { methodToAssetAccountCode, postJournalEntry } from "./ledger.js";

export interface PaymentAllocationInput {
  paymentMethod: "CASH" | "ZAAD" | "EDAHAB" | "SAHAL" | "BANK_TRANSFER" | "OTHER";
  amountCents: number;
  transactionRef?: string | null;
}

export interface RecordInvoicePaymentInput {
  feeId: string;
  school: { id: string; code: string; organizationId: string };
  actorUserId: string;
  allocations: PaymentAllocationInput[];
  note?: string;
  idempotencyKey?: string;
}

async function nextReceiptSeq(tx: Prisma.TransactionClient, schoolId: string): Promise<number> {
  const rows = await tx.$queryRaw<Array<{ value: number }>>`
    INSERT INTO "IdSequence" ("id", "value") VALUES (${`receipt:${schoolId}`}, 1)
    ON CONFLICT ("id") DO UPDATE SET "value" = "IdSequence"."value" + 1
    RETURNING "value"
  `;
  return rows[0].value;
}

export function resolveInvoiceStatus(
  netDueCents: number,
  paidCents: number,
  waived: boolean,
): "UNPAID" | "PARTIALLY_PAID" | "PAID" | "WAIVED" {
  if (waived) return "WAIVED";
  if (paidCents <= 0) return "UNPAID";
  if (paidCents >= netDueCents) return "PAID";
  return "PARTIALLY_PAID";
}

/**
 * Authoritative shared payment recording helper used by both `POST /fees/:id/payments`
 * and `POST /students` (first-month tuition payment).
 * Enforces row-level locking, branch collection ownership, `0 < amount <= remaining`,
 * idempotency replay, official `RCP-...` receipt, PaymentAllocation, and balanced JournalEntry.
 */
export async function recordInvoicePayment(
  tx: Prisma.TransactionClient,
  input: RecordInvoicePaymentInput,
) {
  const normalizedAllocations = input.allocations.map((a) => ({
    paymentMethod: a.paymentMethod,
    amountCents: Math.trunc(a.amountCents),
    transactionRef: a.transactionRef?.trim() || null,
  }));

  if (normalizedAllocations.length === 0) {
    throw new HttpError(400, "At least one payment allocation is required.");
  }
  for (const alloc of normalizedAllocations) {
    if (!Number.isInteger(alloc.amountCents) || alloc.amountCents <= 0) {
      throw new HttpError(400, "Payment amount must be greater than zero.");
    }
  }

  const totalPaymentCents = normalizedAllocations.reduce((sum, a) => sum + a.amountCents, 0);
  if (totalPaymentCents <= 0) {
    throw new HttpError(400, "Payment amount must be greater than zero.");
  }

  const cleanIdempotencyKey = input.idempotencyKey?.trim() || undefined;
  if (cleanIdempotencyKey) {
    const replay = await tx.payment.findUnique({
      where: {
        organizationId_idempotencyKey: {
          organizationId: input.school.organizationId,
          idempotencyKey: cleanIdempotencyKey,
        },
      },
      include: { allocations: true },
    });
    if (replay) {
      return { payment: replay, idempotentReplay: true, totalPaymentCents };
    }
  }

  const locked = await tx.$queryRaw<Array<{
    id: string;
    schoolId: string;
    originSchoolId: string | null;
    collectionOwnerSchoolId: string | null;
    amount: number;
    discountAmount: number;
    paidAmount: number;
    amountCents: number;
    discountCents: number;
    paidCents: number;
    status: string;
    invoiceNumber: string | null;
  }>>`
    SELECT "id", "schoolId", "originSchoolId", "collectionOwnerSchoolId",
           "amount", "discountAmount", "paidAmount",
           "amountCents", "discountCents", "paidCents", "status", "invoiceNumber"
    FROM "StudentFee"
    WHERE "id" = ${input.feeId}
    FOR UPDATE
  `;

  const fee = locked[0];
  if (!fee) throw new HttpError(404, "Fee was not found.");

  const ownerSchoolId = fee.collectionOwnerSchoolId ?? fee.schoolId;
  if (ownerSchoolId !== input.school.id) {
    throw new HttpError(403, "Collection ownership for this invoice belongs to another branch.");
  }
  if (fee.status === "WAIVED") {
    throw new HttpError(400, "A waived fee cannot receive payments.");
  }
  if (fee.status === "CANCELLED") {
    throw new HttpError(400, "A cancelled fee cannot receive payments.");
  }

  const amountCents = fee.amountCents > 0 ? fee.amountCents : fee.amount * 100;
  const discountCents = fee.discountCents > 0 ? fee.discountCents : fee.discountAmount * 100;
  const currentPaidCents = fee.paidCents > 0 ? fee.paidCents : fee.paidAmount * 100;
  const netDueCents = Math.max(amountCents - discountCents, 0);
  const balanceCents = Math.max(netDueCents - currentPaidCents, 0);

  if (totalPaymentCents > balanceCents) {
    throw new HttpError(
      409,
      `Payment (${(totalPaymentCents / 100).toFixed(2)}) exceeds remaining balance (${(balanceCents / 100).toFixed(2)}).`,
    );
  }

  const sequence = await nextReceiptSeq(tx, input.school.id);
  const receiptNumber = `RCP-${input.school.code}-${String(sequence).padStart(5, "0")}`;
  const primaryMethod =
    normalizedAllocations.length > 1 ? "MIXED" : normalizedAllocations[0].paymentMethod;
  const primaryRef =
    normalizedAllocations.length === 1 ? normalizedAllocations[0].transactionRef : null;

  const created = await tx.payment.create({
    data: {
      organizationId: input.school.organizationId,
      studentFeeId: fee.id,
      amount: Math.round(totalPaymentCents / 100),
      amountCents: totalPaymentCents,
      idempotencyKey: cleanIdempotencyKey || null,
      receiptNumber,
      paymentMethod: primaryMethod,
      transactionRef: primaryRef,
      note: input.note,
      recordedByUserId: input.actorUserId,
      allocations: {
        create: normalizedAllocations.map((a) => ({
          organizationId: input.school.organizationId,
          schoolId: input.school.id,
          paymentMethod: a.paymentMethod,
          amountCents: a.amountCents,
          transactionRef: a.transactionRef,
        })),
      },
    },
    include: { allocations: true },
  });

  const newPaidCents = currentPaidCents + totalPaymentCents;
  const newPaidAmount = Math.round(newPaidCents / 100);
  const newStatus = resolveInvoiceStatus(netDueCents, newPaidCents, false);

  await tx.studentFee.update({
    where: { id: fee.id },
    data: {
      paidCents: newPaidCents,
      paidAmount: newPaidAmount,
      status: newStatus,
    },
  });

  const debitLines = normalizedAllocations.map((a) => ({
    accountCode: methodToAssetAccountCode(a.paymentMethod),
    debitCents: a.amountCents,
    memo: `${receiptNumber} (${a.paymentMethod}${a.transactionRef ? ` #${a.transactionRef}` : ""})`,
  }));

  await postJournalEntry(tx, {
    organizationId: input.school.organizationId,
    schoolId: input.school.id,
    sourceType: "PAYMENT",
    sourceId: created.id,
    description: `Payment ${receiptNumber} for ${fee.invoiceNumber || fee.id}`,
    postedByUserId: input.actorUserId,
    lines: [
      ...debitLines,
      {
        accountCode: "1100",
        creditCents: totalPaymentCents,
        memo: `AR settlement ${fee.invoiceNumber || fee.id}`,
      },
    ],
  });

  return { payment: created, idempotentReplay: false, totalPaymentCents };
}
