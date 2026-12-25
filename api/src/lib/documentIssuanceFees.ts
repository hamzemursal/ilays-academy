import { prisma } from "./prisma.js";
import { writeAudit } from "./audit.js";
import { getBranchDocumentIssuanceFeeConfig } from "./documentIssuanceFeeConfig.js";
import { postJournalEntry } from "./ledger.js";
import { HttpError } from "../middleware/error.js";

export type DocumentIssuanceSummary = {
  configuredAmountCents: number;
  currency: string;
  issuanceFee: {
    feeId: string | null;
    invoiceNumber: string | null;
    amountCents: number;
    discountCents: number;
    paidCents: number;
    outstandingCents: number;
    status: "NO_FEE" | "UNPAID" | "PARTIALLY_PAID" | "PAID" | "WAIVED";
    receiptNumbers: string[];
    createdAt: string | null;
  };
  exitFee: {
    feeId: string | null;
    invoiceNumber: string | null;
    amountCents: number;
    paidCents: number;
    outstandingCents: number;
    status: string | null;
    receiptNumbers: string[];
  } | null;
  combinedOutstandingCents: number;
};

function isDocumentIssuanceSnapshot(snapshot: unknown): boolean {
  if (!snapshot || typeof snapshot !== "object") return false;
  return (snapshot as { kind?: string }).kind === "DOCUMENT_ISSUANCE_FEE";
}

function resolveAmounts(fee: {
  amount: number;
  amountCents: number;
  discountAmount: number;
  discountCents: number;
  paidAmount: number;
  paidCents: number;
  status: string;
}) {
  const gross = fee.amountCents > 0 ? fee.amountCents : fee.amount * 100;
  const disc = fee.discountCents > 0 ? fee.discountCents : fee.discountAmount * 100;
  const paid = fee.paidCents > 0 ? fee.paidCents : fee.paidAmount * 100;
  const net = fee.status === "WAIVED" ? 0 : Math.max(gross - disc, 0);
  const outstanding = Math.max(net - paid, 0);
  return { gross, disc, paid, outstanding };
}

/**
 * Load the shared Official Document Issuance Fee summary (and separate External Transfer Exit Fee if any)
 * for a student within a branch.
 */
export async function getStudentDocumentFinancialSummary(
  schoolId: string,
  studentId: string,
): Promise<DocumentIssuanceSummary> {
  const [config, studentFees] = await Promise.all([
    getBranchDocumentIssuanceFeeConfig(schoolId),
    prisma.studentFee.findMany({
      where: {
        schoolId,
        cancelledAt: null,
        enrollment: { studentId, schoolId },
        type: { in: ["OTHER", "EXTERNAL_TRANSFER"] },
      },
      orderBy: { createdAt: "desc" },
      include: {
        payments: {
          where: { voidedAt: null },
          orderBy: { createdAt: "asc" },
          select: { receiptNumber: true },
        },
      },
    }),
  ]);

  const issuanceFees = studentFees.filter((f) => f.type === "OTHER" && isDocumentIssuanceSnapshot(f.feeConfigSnapshot));
  const latestIssuance = issuanceFees[0] ?? null;
  const exitFeeRow = studentFees.find((f) => f.type === "EXTERNAL_TRANSFER") ?? null;

  let issuanceFee: DocumentIssuanceSummary["issuanceFee"];
  if (latestIssuance) {
    const a = resolveAmounts(latestIssuance);
    issuanceFee = {
      feeId: latestIssuance.id,
      invoiceNumber: latestIssuance.invoiceNumber,
      amountCents: a.gross,
      discountCents: a.disc,
      paidCents: a.paid,
      outstandingCents: a.outstanding,
      status: (latestIssuance.status as "UNPAID" | "PARTIALLY_PAID" | "PAID" | "WAIVED") || "UNPAID",
      receiptNumbers: latestIssuance.payments.map((p) => p.receiptNumber),
      createdAt: latestIssuance.createdAt.toISOString(),
    };
  } else {
    issuanceFee = {
      feeId: null,
      invoiceNumber: null,
      amountCents: config.amountCents,
      discountCents: 0,
      paidCents: 0,
      outstandingCents: 0,
      status: "NO_FEE",
      receiptNumbers: [],
      createdAt: null,
    };
  }

  let exitFee: DocumentIssuanceSummary["exitFee"] = null;
  if (exitFeeRow) {
    const a = resolveAmounts(exitFeeRow);
    exitFee = {
      feeId: exitFeeRow.id,
      invoiceNumber: exitFeeRow.invoiceNumber,
      amountCents: a.gross,
      paidCents: a.paid,
      outstandingCents: a.outstanding,
      status: exitFeeRow.status,
      receiptNumbers: exitFeeRow.payments.map((p) => p.receiptNumber),
    };
  }

  return {
    configuredAmountCents: config.amountCents,
    currency: config.currency,
    issuanceFee,
    exitFee,
    combinedOutstandingCents: issuanceFee.outstandingCents + (exitFee?.outstandingCents ?? 0),
  };
}

async function createIssuanceInvoiceTx(params: {
  schoolId: string;
  studentId: string;
  actorUserId: string;
  allowOnlyIfNoneExists: boolean;
}) {
  const config = await getBranchDocumentIssuanceFeeConfig(params.schoolId);
  if (config.amountCents <= 0) {
    if (!params.allowOnlyIfNoneExists) {
      throw new HttpError(400, "Official Document Issuance Fee is currently $0.00 in Fees Setup.");
    }
    return null;
  }

  const [school, enrollment] = await Promise.all([
    prisma.school.findUnique({ where: { id: params.schoolId }, select: { id: true, code: true, organizationId: true } }),
    prisma.enrollment.findFirst({
      where: { schoolId: params.schoolId, studentId: params.studentId },
      orderBy: { academicYear: { startDate: "desc" } },
      select: { id: true, academicYearId: true, student: { select: { firstName: true, fatherName: true, permanentId: true } } },
    }),
  ]);
  if (!school || !enrollment) {
    throw new HttpError(404, "Student enrollment was not found in this branch.");
  }

  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`docfee:${params.schoolId}:${params.studentId}`}))`;

    const existing = await tx.studentFee.findMany({
      where: {
        schoolId: params.schoolId,
        cancelledAt: null,
        type: "OTHER",
        enrollment: { studentId: params.studentId, schoolId: params.schoolId },
      },
      select: { id: true, status: true, feeConfigSnapshot: true },
    });
    const issuanceRows = existing.filter((f) => isDocumentIssuanceSnapshot(f.feeConfigSnapshot));

    if (params.allowOnlyIfNoneExists && issuanceRows.length > 0) {
      return null;
    }
    if (!params.allowOnlyIfNoneExists) {
      const openUnpaid = issuanceRows.find((r) => r.status === "UNPAID" || r.status === "PARTIALLY_PAID");
      if (openUnpaid) {
        throw new HttpError(409, "An unpaid Document Issuance Fee invoice already exists for this student.");
      }
    }

    const seqRows = await tx.$queryRaw<Array<{ value: number }>>`
      INSERT INTO "IdSequence" ("id", "value") VALUES (${`invoice:docfee:${school.id}`}, 1)
      ON CONFLICT ("id") DO UPDATE SET "value" = "IdSequence"."value" + 1
      RETURNING "value"
    `;
    const seqNum = seqRows[0]?.value ?? 1;
    const invoiceNumber = `DOCFEE-${school.code.toUpperCase()}-${String(seqNum).padStart(5, "0")}`;
    const cycle = issuanceRows.length + 1;

    const fee = await tx.studentFee.create({
      data: {
        organizationId: school.organizationId,
        schoolId: school.id,
        originSchoolId: school.id,
        collectionOwnerSchoolId: school.id,
        enrollmentId: enrollment.id,
        academicYearId: enrollment.academicYearId,
        type: "OTHER",
        title: `Official Document Issuance Fee${cycle > 1 ? ` (Request #${cycle})` : ""}`,
        amount: Math.round(config.amountCents / 100),
        amountCents: config.amountCents,
        discountAmount: 0,
        discountCents: 0,
        paidAmount: 0,
        paidCents: 0,
        status: "UNPAID",
        dueDate: new Date(),
        invoiceNumber,
        feeConfigSnapshot: {
          kind: "DOCUMENT_ISSUANCE_FEE",
          schoolId: school.id,
          studentId: params.studentId,
          cycle,
          configuredAmountCents: config.amountCents,
        },
      },
    });

    await postJournalEntry(tx, {
      organizationId: school.organizationId,
      schoolId: school.id,
      sourceType: "FEE_INVOICE",
      sourceId: fee.id,
      description: `Official Document Issuance Fee (${invoiceNumber})`,
      postedByUserId: params.actorUserId,
      lines: [
        { accountCode: "1100", debitCents: config.amountCents, memo: `AR Document Issuance ${invoiceNumber}` },
        { accountCode: "4040", creditCents: config.amountCents, memo: `Document Issuance Revenue ${invoiceNumber}` },
      ],
    });

    await writeAudit({
      schoolId: school.id,
      actorUserId: params.actorUserId,
      action: "DOCUMENT_ISSUANCE_FEE_INVOICED",
      entityType: "StudentFee",
      entityId: fee.id,
      summary: `Created Official Document Issuance Fee ${invoiceNumber} ($${(config.amountCents / 100).toFixed(2)}) for ${enrollment.student.firstName} ${enrollment.student.fatherName} (${enrollment.student.permanentId}).`,
    });

    return fee;
  });
}

/** Create the initial Document Issuance Fee invoice once on first draft creation (no-op if one already exists). */
export async function ensureInitialDocumentIssuanceFee(
  schoolId: string,
  studentId: string,
  actorUserId: string,
) {
  return createIssuanceInvoiceTx({ schoolId, studentId, actorUserId, allowOnlyIfNoneExists: true });
}

/** Explicitly start a new billable Document Issuance Fee request (School Admin action). */
export async function createNewBillableDocumentRequest(
  schoolId: string,
  studentId: string,
  actorUserId: string,
) {
  return createIssuanceInvoiceTx({ schoolId, studentId, actorUserId, allowOnlyIfNoneExists: false });
}
