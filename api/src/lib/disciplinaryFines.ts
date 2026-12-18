import type { DisciplinaryFineCategory, Prisma } from "@prisma/client";
import { writeAudit } from "./audit.js";
import { postJournalEntry } from "./ledger.js";
import { emitNotifications, resolveStudentAndParentUsers } from "./notifications.js";
import { prisma } from "./prisma.js";
import { HttpError } from "../middleware/error.js";

export const DISCIPLINARY_FINE_CATEGORY_LABELS: Record<DisciplinaryFineCategory, string> = {
  REPEATED_UNIFORM_VIOLATION: "Repeated Uniform Violation",
  REPEATED_LATENESS: "Repeated Lateness",
  UNEXCUSED_ABSENCE: "Unexcused Absence",
  REPEATED_ABSENCE: "Repeated Absence",
  OTHER: "Other",
};

export function fineCategoryLabel(category: DisciplinaryFineCategory | null | undefined): string {
  if (!category) return "Disciplinary Fine";
  return DISCIPLINARY_FINE_CATEGORY_LABELS[category] ?? "Disciplinary Fine";
}

async function nextSeq(tx: Prisma.TransactionClient, key: string) {
  const rows = await tx.$queryRaw<Array<{ value: number }>>`
    INSERT INTO "IdSequence" ("id", "value") VALUES (${key}, 1)
    ON CONFLICT ("id") DO UPDATE SET "value" = "IdSequence"."value" + 1
    RETURNING "value"
  `;
  return rows[0].value;
}

export async function issueDisciplinaryFine(params: {
  organizationId: string;
  schoolId: string;
  schoolCode: string;
  actorUserId: string;
  enrollmentId: string;
  fineCategory: DisciplinaryFineCategory;
  title?: string | null;
  reason: string;
  amountCents: number;
  incidentDate?: Date | null;
  dueDate?: Date | null;
  conductReportId?: string | null;
  decisionReason?: string | null;
}) {
  const trimmedReason = params.reason.trim();
  if (params.fineCategory === "OTHER" && trimmedReason.length < 5) {
    throw new HttpError(400, "Description is mandatory when Fine Category is Other (min 5 characters).");
  }
  if (trimmedReason.length < 3) {
    throw new HttpError(400, "A fine description / reason (min 3 characters) is required.");
  }
  if (!Number.isInteger(params.amountCents) || params.amountCents <= 0) {
    throw new HttpError(400, "Fine amount must be a positive integer in cents.");
  }

  const enrollment = await prisma.enrollment.findFirst({
    where: { id: params.enrollmentId, schoolId: params.schoolId },
    include: {
      student: { select: { id: true, permanentId: true, firstName: true, fatherName: true } },
    },
  });
  if (!enrollment) {
    throw new HttpError(404, "Student enrollment not found in your branch.");
  }

  const categoryLabel = fineCategoryLabel(params.fineCategory);
  const customTitle = params.title?.trim();
  const displayTitle = customTitle
    ? `${categoryLabel}: ${customTitle}`
    : `${categoryLabel} — ${trimmedReason.slice(0, 80)}`;

  const fine = await prisma.$transaction(async (tx) => {
    if (params.conductReportId) {
      const report = await tx.conductReport.findFirst({
        where: { id: params.conductReportId, schoolId: params.schoolId },
        select: { id: true, studentId: true, reportNumber: true },
      });
      if (!report) {
        throw new HttpError(404, "Linked conduct report not found in your branch.");
      }
      if (report.studentId !== enrollment.studentId) {
        throw new HttpError(400, "Linked conduct report does not belong to the selected student.");
      }
      const existingFine = await tx.studentFee.findUnique({
        where: { conductReportId: report.id },
        select: { id: true, invoiceNumber: true },
      });
      if (existingFine) {
        throw new HttpError(
          409,
          `A disciplinary fine (${existingFine.invoiceNumber ?? existingFine.id}) has already been issued for conduct report ${report.reportNumber}.`,
        );
      }
    }

    const seq = await nextSeq(tx, `invoice:${params.schoolId}`);
    const invoiceNumber = `INV-${params.schoolCode}-${String(seq).padStart(5, "0")}`;

    const created = await tx.studentFee.create({
      data: {
        organizationId: params.organizationId,
        schoolId: params.schoolId,
        originSchoolId: params.schoolId,
        collectionOwnerSchoolId: params.schoolId,
        enrollmentId: enrollment.id,
        academicYearId: enrollment.academicYearId,
        invoiceNumber,
        type: "DISCIPLINARY_FINE",
        title: displayTitle,
        fineCategory: params.fineCategory,
        fineReason: trimmedReason,
        fineIncidentDate: params.incidentDate ?? null,
        conductReportId: params.conductReportId ?? null,
        amount: Math.round(params.amountCents / 100),
        amountCents: params.amountCents,
        dueDate: params.dueDate ?? null,
        status: "UNPAID",
      },
    });

    await postJournalEntry(tx, {
      organizationId: params.organizationId,
      schoolId: params.schoolId,
      sourceType: "INVOICE",
      sourceId: created.id,
      description: `Disciplinary Fine ${invoiceNumber} (${categoryLabel}): ${trimmedReason}`,
      postedByUserId: params.actorUserId,
      lines: [
        { accountCode: "1100", debitCents: params.amountCents, memo: invoiceNumber },
        { accountCode: "4040", creditCents: params.amountCents, memo: categoryLabel },
      ],
    });

    if (params.conductReportId) {
      const existingReport = await tx.conductReport.findUnique({
        where: { id: params.conductReportId },
        select: { status: true },
      });
      await tx.conductReport.update({
        where: { id: params.conductReportId },
        data: {
          adminDecision: "ISSUE_FINE",
          decisionReason: params.decisionReason?.trim() || trimmedReason,
          decidedByUserId: params.actorUserId,
          decidedAt: new Date(),
          status: "RESOLVED",
          resolvedAt: new Date(),
        },
      });
      await tx.conductAction.create({
        data: {
          reportId: params.conductReportId,
          actorUserId: params.actorUserId,
          actionType: "FINE_ISSUED",
          previousStatus: existingReport?.status ?? null,
          newStatus: "RESOLVED",
          comment: `Disciplinary fine ${invoiceNumber} (${categoryLabel}, $${(params.amountCents / 100).toFixed(2)}) issued.`,
          isInternalOnly: true,
        },
      });
    }

    return created;
  });

  await writeAudit({
    schoolId: params.schoolId,
    actorUserId: params.actorUserId,
    action: "DISCIPLINARY_FINE_CREATED",
    entityType: "StudentFee",
    entityId: fine.id,
    summary: `Issued disciplinary fine ${fine.invoiceNumber} (${categoryLabel}, $${(params.amountCents / 100).toFixed(2)}) for ${enrollment.student.permanentId}: ${trimmedReason}`,
  });

  // Notify relevant Student & Parent(s) safely (never expose ConductReport sensitive details)
  const { studentUserIds, parentUserIds } = await resolveStudentAndParentUsers(enrollment.student.id);
  const amountText = `$${(params.amountCents / 100).toFixed(2)}`;
  const studentName = `${enrollment.student.firstName} ${enrollment.student.fatherName}`.trim();

  await Promise.all([
    emitNotifications({
      organizationId: params.organizationId,
      schoolId: params.schoolId,
      recipientUserIds: parentUserIds,
      eventType: "FINE_ISSUED",
      title: `Disciplinary Fine Issued (${amountText})`,
      body: `${studentName}: ${categoryLabel} — ${trimmedReason}`,
      actionUrl: `/parent/fees?fineId=${fine.id}`,
      entityType: "StudentFee",
      entityId: fine.id,
      idempotencyPrefix: `fine-issued:${fine.id}`,
      metadata: {
        fineId: fine.id,
        invoiceNumber: fine.invoiceNumber,
        category: params.fineCategory,
        amountCents: params.amountCents,
      },
    }),
    emitNotifications({
      organizationId: params.organizationId,
      schoolId: params.schoolId,
      recipientUserIds: studentUserIds,
      eventType: "FINE_ISSUED",
      title: `Disciplinary Fine Issued (${amountText})`,
      body: `${categoryLabel} — ${trimmedReason}`,
      actionUrl: `/student/fees?fineId=${fine.id}`,
      entityType: "StudentFee",
      entityId: fine.id,
      idempotencyPrefix: `fine-issued:${fine.id}`,
      metadata: {
        fineId: fine.id,
        invoiceNumber: fine.invoiceNumber,
        category: params.fineCategory,
        amountCents: params.amountCents,
      },
    }),
  ]);

  return fine;
}
