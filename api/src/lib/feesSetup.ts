import { Prisma, StudentFeeArrangementType } from "@prisma/client";
import { feeTypeToRevenueCode, methodToAssetAccountCode, postJournalEntry } from "./ledger.js";
import { prisma } from "./prisma.js";

export const ACADEMIC_MONTHS = [
  "JULY",
  "AUGUST",
  "SEPTEMBER",
  "OCTOBER",
  "NOVEMBER",
  "DECEMBER",
  "JANUARY",
  "FEBRUARY",
  "MARCH",
  "APRIL",
  "MAY",
  "JUNE",
] as const;

export type AcademicMonthKey = (typeof ACADEMIC_MONTHS)[number];

const MONTH_NAME_TO_INDEX: Record<AcademicMonthKey, number> = {
  JANUARY: 0,
  FEBRUARY: 1,
  MARCH: 2,
  APRIL: 3,
  MAY: 4,
  JUNE: 5,
  JULY: 6,
  AUGUST: 7,
  SEPTEMBER: 8,
  OCTOBER: 9,
  NOVEMBER: 10,
  DECEMBER: 11,
};

const MONTH_DISPLAY: Record<AcademicMonthKey, string> = {
  JULY: "July",
  AUGUST: "August",
  SEPTEMBER: "September",
  OCTOBER: "October",
  NOVEMBER: "November",
  DECEMBER: "December",
  JANUARY: "January",
  FEBRUARY: "February",
  MARCH: "March",
  APRIL: "April",
  MAY: "May",
  JUNE: "June",
};

export interface BillingSlot {
  monthKey: AcademicMonthKey;
  billingMonthLabel: string;
  dueDate: Date;
  baseAmount: number;
  discountAmount: number;
  effectiveAmount: number;
  precedenceSource: "STUDENT_ARRANGEMENT" | "SECTION_OVERRIDE" | "CLASS_DEFAULT";
  arrangementType?: StudentFeeArrangementType;
}

export interface ClassStructureInput {
  monthlyFee: number;
  admissionFee?: number;
  examFee?: number;
  chargeableMonths: string[];
  chargeAdmissionMonth: boolean;
  dueDayOfMonth: number;
}

export interface SectionOverrideInput {
  monthlyFee?: number | null;
  admissionFee?: number | null;
  examFee?: number | null;
  chargeableMonths?: string[];
  useCustomMonths?: boolean;
  chargeAdmissionMonth?: boolean | null;
}

export interface StudentArrangementInput {
  arrangementType: StudentFeeArrangementType;
  discountPercent?: number | null;
  discountAmount?: number | null;
  specialMonthlyFee?: number | null;
  respectNonChargeableMonths?: boolean;
  effectiveFrom: Date;
  effectiveTo?: Date | null;
  isActive: boolean;
}

export function resolveEffectiveBaseFee(
  classStructure: ClassStructureInput,
  sectionOverride?: SectionOverrideInput | null,
) {
  const monthlyFee =
    sectionOverride?.monthlyFee !== null && sectionOverride?.monthlyFee !== undefined
      ? sectionOverride.monthlyFee
      : classStructure.monthlyFee;

  const admissionFee =
    sectionOverride?.admissionFee !== null && sectionOverride?.admissionFee !== undefined
      ? sectionOverride.admissionFee
      : (classStructure.admissionFee ?? 0);

  const examFee =
    sectionOverride?.examFee !== null && sectionOverride?.examFee !== undefined
      ? sectionOverride.examFee
      : (classStructure.examFee ?? 0);

  const chargeableMonths =
    sectionOverride?.useCustomMonths && sectionOverride.chargeableMonths && sectionOverride.chargeableMonths.length > 0
      ? sectionOverride.chargeableMonths
      : classStructure.chargeableMonths;

  const chargeAdmissionMonth =
    sectionOverride?.chargeAdmissionMonth !== null && sectionOverride?.chargeAdmissionMonth !== undefined
      ? sectionOverride.chargeAdmissionMonth
      : classStructure.chargeAdmissionMonth;

  return {
    monthlyFee,
    admissionFee,
    examFee,
    chargeableMonths,
    chargeAdmissionMonth,
    dueDayOfMonth: classStructure.dueDayOfMonth,
    source: sectionOverride ? ("SECTION_OVERRIDE" as const) : ("CLASS_DEFAULT" as const),
  };
}

/**
 * Resolves the exact list of chargeable monthly invoices for a student enrollment
 * using the 3-tier precedence:
 *   1. Approved StudentFeeArrangement (effective for that month)
 *   2. SectionFeeOverride (if present)
 *   3. ClassFeeStructure (Class default)
 * Non-chargeable months are always respected independently of the fee amount.
 */
export function resolveBillingScheduleForEnrollment(
  classStructure: ClassStructureInput,
  academicYear: { startDate: Date; endDate: Date },
  admittedOn: Date,
  sectionOverride?: SectionOverrideInput | null,
  arrangements: StudentArrangementInput[] = [],
): BillingSlot[] {
  const effectiveBase = resolveEffectiveBaseFee(classStructure, sectionOverride);
  const chargeableSet = new Set(effectiveBase.chargeableMonths.map((m) => m.toUpperCase()));
  const startYear = academicYear.startDate.getUTCFullYear();
  const startMonth = academicYear.startDate.getUTCMonth();

  const admissionMonthStart = Date.UTC(admittedOn.getUTCFullYear(), admittedOn.getUTCMonth(), 1);
  const endMonthStart = Date.UTC(academicYear.endDate.getUTCFullYear(), academicYear.endDate.getUTCMonth(), 1);
  const dueDay = Math.min(28, Math.max(1, effectiveBase.dueDayOfMonth || 5));

  const activeArrangements = arrangements.filter((a) => a.isActive);
  const slots: BillingSlot[] = [];

  for (let offset = 0; offset < 12; offset += 1) {
    const slotDate = new Date(Date.UTC(startYear, startMonth + offset, 1));
    const calendarYear = slotDate.getUTCFullYear();
    const calendarMonth = slotDate.getUTCMonth();

    const monthEntry = (Object.entries(MONTH_NAME_TO_INDEX).find(([, idx]) => idx === calendarMonth)?.[0] ||
      "JULY") as AcademicMonthKey;

    // Non-chargeable months must be respected independently of fee amount/arrangement
    if (!chargeableSet.has(monthEntry)) continue;

    const slotMonthStart = Date.UTC(calendarYear, calendarMonth, 1);
    if (slotMonthStart < admissionMonthStart) continue;
    if (slotMonthStart === admissionMonthStart && !effectiveBase.chargeAdmissionMonth) continue;
    if (slotMonthStart > endMonthStart) continue;

    const dueDate = new Date(Date.UTC(calendarYear, calendarMonth, dueDay));
    const slotEndOfMonth = new Date(Date.UTC(calendarYear, calendarMonth + 1, 0, 23, 59, 59));

    // Check if an approved StudentFeeArrangement applies to this billing month
    const matchingArr = activeArrangements.find((arr) => {
      const fromOk = arr.effectiveFrom.getTime() <= slotEndOfMonth.getTime();
      const toOk = !arr.effectiveTo || arr.effectiveTo.getTime() >= slotMonthStart;
      return fromOk && toOk;
    });

    let baseAmount = effectiveBase.monthlyFee;
    let discountAmount = 0;
    let effectiveAmount = effectiveBase.monthlyFee;
    let precedenceSource: BillingSlot["precedenceSource"] =
      sectionOverride &&
      ((sectionOverride.monthlyFee !== null && sectionOverride.monthlyFee !== undefined) ||
        sectionOverride.useCustomMonths ||
        (sectionOverride.chargeAdmissionMonth !== null && sectionOverride.chargeAdmissionMonth !== undefined))
        ? "SECTION_OVERRIDE"
        : "CLASS_DEFAULT";
    let arrangementType: StudentFeeArrangementType | undefined;

    if (matchingArr) {
      precedenceSource = "STUDENT_ARRANGEMENT";
      arrangementType = matchingArr.arrangementType;
      if (
        matchingArr.arrangementType === "FREE_EDUCATION" ||
        matchingArr.arrangementType === "TEMP_FREE" ||
        matchingArr.arrangementType === "WAIVER"
      ) {
        discountAmount = baseAmount;
        effectiveAmount = 0;
      } else if (matchingArr.arrangementType === "PARTIAL_DISCOUNT") {
        if (matchingArr.discountPercent && matchingArr.discountPercent > 0) {
          discountAmount = Math.min(baseAmount, Math.round((baseAmount * matchingArr.discountPercent) / 100));
        } else {
          discountAmount = Math.min(baseAmount, Math.max(0, matchingArr.discountAmount || 0));
        }
        effectiveAmount = Math.max(baseAmount - discountAmount, 0);
      } else if (matchingArr.arrangementType === "SPECIAL_FEE") {
        baseAmount = Math.max(0, matchingArr.specialMonthlyFee ?? baseAmount);
        discountAmount = 0;
        effectiveAmount = baseAmount;
      }
    }

    slots.push({
      monthKey: monthEntry,
      billingMonthLabel: `${MONTH_DISPLAY[monthEntry]} ${calendarYear}`,
      dueDate,
      baseAmount,
      discountAmount,
      effectiveAmount,
      precedenceSource,
      arrangementType,
    });
  }

  return slots;
}

async function nextSeq(tx: Prisma.TransactionClient, key: string) {
  const rows = await tx.$queryRaw<Array<{ value: number }>>`
    INSERT INTO "IdSequence" ("id", "value") VALUES (${key}, 1)
    ON CONFLICT ("id") DO UPDATE SET "value" = "IdSequence"."value" + 1
    RETURNING "value"
  `;
  return rows[0].value;
}

/**
 * Generates missing monthly TUITION invoices for an enrollment using the 3-tier precedence
 * without altering any existing historical invoices or payments.
 */
export async function generateMonthlyInvoicesForEnrollment(
  tx: Prisma.TransactionClient,
  input: {
    enrollmentId: string;
    targetBillingMonth?: string;
    includeAnnualExam?: boolean;
    includeAdmissionFee?: boolean;
    admissionFeeDecision?: "UNPAID" | "PAID_NOW" | "WAIVED";
    admissionPaymentMethod?: string;
    admissionTransactionRef?: string;
    actorUserId?: string;
  },
) {
  const enrollment = await tx.enrollment.findUnique({
    where: { id: input.enrollmentId },
    include: {
      student: { select: { admissionDate: true } },
      school: { select: { id: true, code: true, organizationId: true } },
      academicYear: true,
      fees: { select: { billingMonth: true, type: true } },
      feeArrangements: { where: { isActive: true }, orderBy: { createdAt: "desc" } },
    },
  });
  if (!enrollment) return [];

  const [structure, sectionOverride, crossBranchFees] = await Promise.all([
    tx.classFeeStructure.findUnique({
      where: {
        schoolId_academicYearId_classGroupId: {
          schoolId: enrollment.schoolId,
          academicYearId: enrollment.academicYearId,
          classGroupId: enrollment.classGroupId,
        },
      },
    }),
    tx.sectionFeeOverride.findUnique({
      where: {
        sectionId_academicYearId: {
          sectionId: enrollment.sectionId,
          academicYearId: enrollment.academicYearId,
        },
      },
    }),
    // Cross-branch dedup: never re-bill a month already billed/paid for the same student & year name
    tx.studentFee.findMany({
      where: {
        enrollment: {
          studentId: enrollment.studentId,
          academicYear: { name: enrollment.academicYear.name },
        },
        billingMonth: { not: null },
      },
      select: { billingMonth: true },
    }),
  ]);
  if (!structure) return [];

  const existingMonths = new Set(
    [
      ...enrollment.fees.map((f) => (f.billingMonth || "").trim().toLowerCase()),
      ...crossBranchFees.map((f) => (f.billingMonth || "").trim().toLowerCase()),
    ].filter(Boolean),
  );
  const enrollmentStart = enrollment.enrollmentStartDate ?? enrollment.admittedOn;
  const studentAdm = enrollment.student?.admissionDate ?? null;
  const effectiveStartDate =
    studentAdm && studentAdm.getTime() > enrollmentStart.getTime() ? studentAdm : enrollmentStart;

  const schedule = resolveBillingScheduleForEnrollment(
    structure,
    enrollment.academicYear,
    effectiveStartDate,
    sectionOverride,
    enrollment.feeArrangements,
  );

  const created = [];
  for (const slot of schedule) {
    if (
      input.targetBillingMonth &&
      slot.billingMonthLabel.toLowerCase() !== input.targetBillingMonth.trim().toLowerCase()
    ) {
      continue;
    }
    if (existingMonths.has(slot.billingMonthLabel.toLowerCase())) {
      continue;
    }
    const seq = await nextSeq(tx, `invoice:${enrollment.schoolId}`);
    const invoiceNumber = `INV-${enrollment.school.code}-${String(seq).padStart(5, "0")}`;
    const isWaivedOrFree =
      slot.arrangementType === "FREE_EDUCATION" ||
      slot.arrangementType === "TEMP_FREE" ||
      slot.arrangementType === "WAIVER";
    const amountCents = slot.baseAmount * 100;
    const discountCents = slot.discountAmount * 100;
    const netCents = Math.max(amountCents - discountCents, 0);

    const fee = await tx.studentFee.create({
      data: {
        organizationId: enrollment.school.organizationId,
        schoolId: enrollment.schoolId,
        originSchoolId: enrollment.schoolId,
        collectionOwnerSchoolId: enrollment.schoolId,
        enrollmentId: enrollment.id,
        academicYearId: enrollment.academicYearId,
        invoiceNumber,
        type: "TUITION",
        title: `${slot.billingMonthLabel} Tuition`,
        billingMonth: slot.billingMonthLabel,
        amount: slot.baseAmount,
        discountAmount: slot.discountAmount,
        amountCents,
        discountCents,
        dueDate: slot.dueDate,
        status: isWaivedOrFree || slot.effectiveAmount === 0 ? "WAIVED" : "UNPAID",
      },
    });
    if (netCents > 0 && fee.status !== "WAIVED") {
      await postJournalEntry(tx, {
        organizationId: enrollment.school.organizationId,
        schoolId: enrollment.schoolId,
        sourceType: "INVOICE",
        sourceId: fee.id,
        description: `Auto-billed ${fee.title} (${invoiceNumber})`,
        postedByUserId: input.actorUserId ?? "SYSTEM_BILLING",
        lines: [
          { accountCode: "1100", debitCents: netCents, memo: invoiceNumber },
          { accountCode: feeTypeToRevenueCode("TUITION"), creditCents: netCents, memo: fee.title },
        ],
      });
    }
    created.push(fee);
  }

  // Annual Examination Fee (once per Academic Year)
  const effectiveExamFee = sectionOverride?.examFee ?? structure.examFee ?? 0;
  const hasExamInvoice = enrollment.fees.some((f) => f.type === "EXAM");
  if (input.includeAnnualExam && effectiveExamFee > 0 && !hasExamInvoice) {
    const seq = await nextSeq(tx, `invoice:${enrollment.schoolId}`);
    const invoiceNumber = `INV-${enrollment.school.code}-${String(seq).padStart(5, "0")}`;
    const examAmountCents = effectiveExamFee * 100;
    const examFee = await tx.studentFee.create({
      data: {
        organizationId: enrollment.school.organizationId,
        schoolId: enrollment.schoolId,
        originSchoolId: enrollment.schoolId,
        collectionOwnerSchoolId: enrollment.schoolId,
        enrollmentId: enrollment.id,
        academicYearId: enrollment.academicYearId,
        invoiceNumber,
        type: "EXAM",
        title: `${enrollment.academicYear.name} Annual Examination Fee`,
        billingMonth: null,
        amount: effectiveExamFee,
        discountAmount: 0,
        amountCents: examAmountCents,
        discountCents: 0,
        dueDate: enrollment.academicYear.startDate,
        status: "UNPAID",
      },
    });
    await postJournalEntry(tx, {
      organizationId: enrollment.school.organizationId,
      schoolId: enrollment.schoolId,
      sourceType: "INVOICE",
      sourceId: examFee.id,
      description: `Annual Exam Fee (${invoiceNumber})`,
      postedByUserId: input.actorUserId ?? "SYSTEM_BILLING",
      lines: [
        { accountCode: "1100", debitCents: examAmountCents, memo: invoiceNumber },
        { accountCode: feeTypeToRevenueCode("EXAM"), creditCents: examAmountCents, memo: examFee.title },
      ],
    });
    created.push(examFee);
  }

  // Admission / Registration Fee (strictly ONE-TIME per studentId across all enrollments & transfers)
  const effectiveAdmissionFee = sectionOverride?.admissionFee ?? structure.admissionFee ?? 0;
  const hasAdmissionAcrossStudent = await tx.studentFee.findFirst({
    where: {
      enrollment: { studentId: enrollment.studentId },
      type: "REGISTRATION",
    },
    select: { id: true },
  });
  if (input.includeAdmissionFee && effectiveAdmissionFee > 0 && !hasAdmissionAcrossStudent) {
    const seq = await nextSeq(tx, `invoice:${enrollment.schoolId}`);
    const invoiceNumber = `INV-${enrollment.school.code}-${String(seq).padStart(5, "0")}`;
    const admAmountCents = effectiveAdmissionFee * 100;
    const isFreeStudent = enrollment.feeArrangements.some((a) => a.arrangementType === "FREE_EDUCATION");
    const decision = isFreeStudent ? "WAIVED" : input.admissionFeeDecision ?? "UNPAID";
    const isWaived = decision === "WAIVED";
    const isPaidNow = decision === "PAID_NOW";

    const admFee = await tx.studentFee.create({
      data: {
        organizationId: enrollment.school.organizationId,
        schoolId: enrollment.schoolId,
        originSchoolId: enrollment.schoolId,
        collectionOwnerSchoolId: enrollment.schoolId,
        enrollmentId: enrollment.id,
        academicYearId: enrollment.academicYearId,
        invoiceNumber,
        type: "REGISTRATION",
        title: `${enrollment.academicYear.name} Admission Fee`,
        billingMonth: null,
        amount: effectiveAdmissionFee,
        discountAmount: isWaived ? effectiveAdmissionFee : 0,
        paidAmount: isPaidNow ? effectiveAdmissionFee : 0,
        amountCents: admAmountCents,
        discountCents: isWaived ? admAmountCents : 0,
        paidCents: isPaidNow ? admAmountCents : 0,
        dueDate: enrollment.admittedOn ?? enrollment.academicYear.startDate,
        status: isWaived ? "WAIVED" : isPaidNow ? "PAID" : "UNPAID",
      },
    });

    if (!isWaived) {
      await postJournalEntry(tx, {
        organizationId: enrollment.school.organizationId,
        schoolId: enrollment.schoolId,
        sourceType: "INVOICE",
        sourceId: admFee.id,
        description: `Admission Fee (${invoiceNumber})`,
        postedByUserId: input.actorUserId ?? "SYSTEM_BILLING",
        lines: [
          { accountCode: "1100", debitCents: admAmountCents, memo: invoiceNumber },
          { accountCode: feeTypeToRevenueCode("ADMISSION"), creditCents: admAmountCents, memo: admFee.title },
        ],
      });

      if (isPaidNow) {
        const rcpSeq = await nextSeq(tx, `receipt:${enrollment.schoolId}`);
        const receiptNumber = `RCP-${enrollment.school.code}-${String(rcpSeq).padStart(5, "0")}`;
        const method = input.admissionPaymentMethod || "CASH";
        const ref = input.admissionTransactionRef?.trim() || null;
        const admPayment = await tx.payment.create({
          data: {
            organizationId: enrollment.school.organizationId,
            studentFeeId: admFee.id,
            amount: effectiveAdmissionFee,
            amountCents: admAmountCents,
            receiptNumber,
            paymentMethod: method,
            transactionRef: ref,
            note: "Collected at student admission",
            recordedByUserId: input.actorUserId ?? "SYSTEM_BILLING",
            allocations: {
              create: {
                organizationId: enrollment.school.organizationId,
                schoolId: enrollment.schoolId,
                paymentMethod: method,
                amountCents: admAmountCents,
                transactionRef: ref,
              },
            },
          },
        });
        await postJournalEntry(tx, {
          organizationId: enrollment.school.organizationId,
          schoolId: enrollment.schoolId,
          sourceType: "PAYMENT",
          sourceId: admPayment.id,
          description: `Admission Fee Payment ${receiptNumber}`,
          postedByUserId: input.actorUserId ?? "SYSTEM_BILLING",
          lines: [
            { accountCode: methodToAssetAccountCode(method), debitCents: admAmountCents, memo: receiptNumber },
            { accountCode: "1100", creditCents: admAmountCents, memo: invoiceNumber },
          ],
        });
      }
    }
    created.push(admFee);
  }

  return created;
}

export async function ensureDefaultMonthlyBillingForEnrollment(enrollmentId: string) {
  return prisma.$transaction((tx) => generateMonthlyInvoicesForEnrollment(tx, { enrollmentId }));
}
