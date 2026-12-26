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

export type IssuanceFeeAdjustMode = "FULL_FEE" | "PARTIAL_WAIVER" | "FULL_WAIVER" | "CUSTOM_FEE";

/**
 * Adjust or waive the student's active Official Document Issuance Fee invoice
 * (Full Fee, Partial Waiver, Full Waiver, or Custom Fee) with balanced JournalEntry & AuditEvent.
 */
export async function adjustDocumentIssuanceFee(params: {
  schoolId: string;
  studentId: string;
  actorUserId: string;
  mode: IssuanceFeeAdjustMode;
  discountCents?: number;
  customAmountCents?: number;
  reason?: string;
}) {
  const cleanReason = (params.reason || "").trim();
  if (params.mode !== "FULL_FEE" && cleanReason.length < 5) {
    throw new HttpError(400, "A clear reason (at least 5 characters) is required for waivers or custom fees.");
  }

  const config = await getBranchDocumentIssuanceFeeConfig(params.schoolId);

  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`docfee:${params.schoolId}:${params.studentId}`}))`;

    const candidates = await tx.studentFee.findMany({
      where: {
        schoolId: params.schoolId,
        cancelledAt: null,
        type: "OTHER",
        enrollment: { studentId: params.studentId, schoolId: params.schoolId },
      },
      orderBy: { createdAt: "desc" },
    });
    const fee = candidates.find((f) => isDocumentIssuanceSnapshot(f.feeConfigSnapshot));
    if (!fee) {
      throw new HttpError(404, "No Document Issuance Fee invoice exists yet for this student.");
    }

    const oldGrossCents = fee.amountCents > 0 ? fee.amountCents : fee.amount * 100;
    const oldDiscCents = fee.discountCents > 0 ? fee.discountCents : fee.discountAmount * 100;
    const paidCents = fee.paidCents > 0 ? fee.paidCents : fee.paidAmount * 100;
    const oldNetCents = fee.status === "WAIVED" ? 0 : Math.max(oldGrossCents - oldDiscCents, 0);

    if (fee.status === "PAID" && paidCents > 0) {
      throw new HttpError(409, "This Document Issuance Fee invoice is already paid and cannot be waived or altered.");
    }

    let nextGrossCents = oldGrossCents;
    let nextDiscCents = 0;
    let nextStatus: "UNPAID" | "PARTIALLY_PAID" | "PAID" | "WAIVED" = "UNPAID";

    if (params.mode === "FULL_WAIVER") {
      if (paidCents > 0) {
        throw new HttpError(400, "Cannot apply a Full Waiver after a partial payment has been recorded. Use Partial Waiver instead.");
      }
      nextDiscCents = nextGrossCents;
      nextStatus = "WAIVED";
    } else if (params.mode === "PARTIAL_WAIVER") {
      const disc = Math.round(params.discountCents ?? 0);
      if (!Number.isFinite(disc) || disc <= 0 || disc >= nextGrossCents) {
        throw new HttpError(400, "Partial waiver discount must be greater than $0.00 and less than the invoice amount.");
      }
      if (nextGrossCents - disc < paidCents) {
        throw new HttpError(400, "Waiver cannot reduce the net fee below the amount already paid.");
      }
      nextDiscCents = disc;
      const nextNet = nextGrossCents - nextDiscCents;
      nextStatus = paidCents >= nextNet ? "PAID" : paidCents > 0 ? "PARTIALLY_PAID" : "UNPAID";
    } else if (params.mode === "CUSTOM_FEE") {
      const custom = Math.round(params.customAmountCents ?? 0);
      if (!Number.isFinite(custom) || custom <= 0) {
        throw new HttpError(400, "Custom fee amount must be greater than $0.00.");
      }
      if (custom < paidCents) {
        throw new HttpError(400, "Custom fee cannot be less than the amount already paid.");
      }
      nextGrossCents = custom;
      nextDiscCents = 0;
      nextStatus = paidCents >= custom ? "PAID" : paidCents > 0 ? "PARTIALLY_PAID" : "UNPAID";
    } else {
      nextGrossCents = config.amountCents > 0 ? config.amountCents : oldGrossCents;
      nextDiscCents = 0;
      if (nextGrossCents < paidCents) {
        throw new HttpError(400, "Standard fee cannot be less than the amount already paid.");
      }
      nextStatus = paidCents >= nextGrossCents ? "PAID" : paidCents > 0 ? "PARTIALLY_PAID" : "UNPAID";
    }

    const nextNetCents = nextStatus === "WAIVED" ? 0 : Math.max(nextGrossCents - nextDiscCents, 0);
    const prevSnapshot =
      fee.feeConfigSnapshot && typeof fee.feeConfigSnapshot === "object"
        ? (fee.feeConfigSnapshot as Record<string, unknown>)
        : {};
    const updated = await tx.studentFee.update({
      where: { id: fee.id },
      data: {
        amount: Math.round(nextGrossCents / 100),
        amountCents: nextGrossCents,
        discountAmount: Math.round(nextDiscCents / 100),
        discountCents: nextDiscCents,
        status: nextStatus,
        feeConfigSnapshot: {
          ...prevSnapshot,
          kind: "DOCUMENT_ISSUANCE_FEE",
          adjustmentMode: params.mode,
          adjustmentReason: cleanReason || null,
          adjustedAt: new Date().toISOString(),
        },
      },
    });

    const deltaCents = nextNetCents - oldNetCents;
    if (deltaCents !== 0) {
      const absDelta = Math.abs(deltaCents);
      const orgId =
        fee.organizationId ??
        (await tx.school.findUnique({ where: { id: fee.schoolId }, select: { organizationId: true } }))?.organizationId ??
        "";
      await postJournalEntry(tx, {
        organizationId: orgId,
        schoolId: fee.schoolId,
        sourceType: "FEE_ADJUSTMENT",
        sourceId: fee.id,
        description: `Document Issuance Fee ${params.mode} (${fee.invoiceNumber || fee.id})`,
        postedByUserId: params.actorUserId,
        lines:
          deltaCents < 0
            ? [
                { accountCode: "4040", debitCents: absDelta, memo: `Document Issuance Adjustment (${params.mode})` },
                { accountCode: "1100", creditCents: absDelta, memo: `AR Document Issuance ${fee.invoiceNumber || fee.id}` },
              ]
            : [
                { accountCode: "1100", debitCents: absDelta, memo: `AR Document Issuance ${fee.invoiceNumber || fee.id}` },
                { accountCode: "4040", creditCents: absDelta, memo: `Document Issuance Adjustment (${params.mode})` },
              ],
      });
    }

    await writeAudit({
      schoolId: fee.schoolId,
      actorUserId: params.actorUserId,
      action: "DOCUMENT_ISSUANCE_FEE_ADJUSTED",
      entityType: "StudentFee",
      entityId: fee.id,
      summary: `Adjusted Document Issuance Fee ${fee.invoiceNumber || fee.id} (${params.mode}): old net=$${(oldNetCents / 100).toFixed(2)}, new net=$${(nextNetCents / 100).toFixed(2)}${cleanReason ? ` — Reason: ${cleanReason}` : ""}.`,
    });

    return updated;
  });
}
