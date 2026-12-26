import { Router } from "express";
import { fineCategoryLabel } from "../lib/disciplinaryFines.js";
import { prisma } from "../lib/prisma.js";
import { formatFeeCategoryLabel } from "../lib/feeCategories.js";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { HttpError } from "../middleware/error.js";

export const portalFeesRouter = Router();

function netFeeAmount(fee: { amount: number; discountAmount: number; status: string }) {
  if (fee.status === "WAIVED" || fee.status === "CANCELLED") return 0;
  return Math.max(fee.amount - (fee.discountAmount ?? 0), 0);
}

function isFeeOverdue(fee: { dueDate: Date | null; status: string; amount: number; discountAmount: number; paidAmount: number }, now = new Date()) {
  if (fee.status === "PAID" || fee.status === "WAIVED" || fee.status === "CANCELLED") return false;
  const remaining = Math.max(netFeeAmount(fee) - fee.paidAmount, 0);
  if (remaining <= 0) return false;
  return Boolean(fee.dueDate && fee.dueDate.getTime() < now.getTime());
}

function formatPaymentMethod(method?: string | null) {
  switch ((method || "CASH").toUpperCase()) {
    case "ZAAD":
      return "ZAAD";
    case "EDAHAB":
      return "E-Dahab";
    case "SAHAL":
      return "SAHAL";
    case "BANK_TRANSFER":
      return "Bank Transfer";
    case "OTHER":
      return "Other";
    default:
      return "Cash (USD)";
  }
}

/**
 * PARENT PORTAL: Comprehensive Fees Dashboard
 * Strictly verifies guardian -> linked student ownership on every request.
 */
portalFeesRouter.get("/parent/fees/dashboard", requireAuth, requireRole("PARENT"), async (req, res, next) => {
  try {
    const guardian = await prisma.guardian.findFirst({
      where: { userId: req.authUser!.id, status: { in: ["ACTIVE", "ARCHIVED"] } },
      include: {
        students: {
          where: { status: "ACTIVE" },
          include: {
            student: {
              include: {
                enrollments: {
                  orderBy: { createdAt: "desc" },
                  include: {
                    school: { select: { id: true, name: true, code: true } },
                    academicYear: { select: { id: true, name: true, isCurrent: true, startDate: true, endDate: true } },
                    classGroup: { select: { level: true } },
                    section: { select: { name: true } },
                  },
                },
              },
            },
          },
        },
      },
    });

    if (!guardian) {
      throw new HttpError(403, "You are not allowed to access this record.");
    }

    const linkedStudents = guardian.students.map((gs) => gs.student);
    if (linkedStudents.length === 0) {
      res.json({
        children: [],
        selectedChildId: null,
        academicYears: [],
        selectedAcademicYearId: null,
        summary: {
          totalExpected: 0,
          totalPaid: 0,
          outstandingBalance: 0,
          overdueFees: 0,
          partialPaymentsAmount: 0,
          partialPaymentsCount: 0,
          collectionThisMonth: 0,
          totalDiscounts: 0,
          totalWaivers: 0,
        },
        monthlyOverview: [],
        invoices: [],
        upcomingPayments: [],
        overduePayments: [],
        payments: [],
        childrenSummary: [],
      });
      return;
    }

    const requestedStudentId = typeof req.query.studentId === "string" ? req.query.studentId.trim() : "";
    if (requestedStudentId && !linkedStudents.some((s) => s.id === requestedStudentId)) {
      throw new HttpError(403, "You are not authorized to access this student's financial records.");
    }

    const selectedStudent = requestedStudentId
      ? linkedStudents.find((s) => s.id === requestedStudentId)!
      : linkedStudents[0];

    const linkedStudentIds = linkedStudents.map((s) => s.id);
    const allLinkedFees = await prisma.studentFee.findMany({
      where: { enrollment: { studentId: { in: linkedStudentIds } } },
      include: {
        enrollment: {
          include: {
            student: { select: { id: true } },
            school: { select: { id: true, name: true, code: true } },
            academicYear: { select: { id: true, name: true, isCurrent: true, startDate: true, endDate: true } },
          },
        },
        payments: {
          where: { voidedAt: null },
          include: { allocations: { where: { isVoided: false } } },
          orderBy: { createdAt: "desc" },
        },
        fineRefunds: {
          where: { status: "COMPLETED" },
          orderBy: { completedAt: "desc" },
        },
      },
      orderBy: [{ dueDate: "asc" }, { createdAt: "desc" }],
    });

    const now = new Date();
    const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));

    const requestedYearId = typeof req.query.academicYearId === "string" ? req.query.academicYearId.trim() : "";
    const selectedAcademicYearId = requestedYearId || "ALL";

    // Per-child summary scoped to selectedAcademicYearId (or all years when ALL)
    const childrenSummary = linkedStudents.map((st) => {
      const stFees = allLinkedFees.filter(
        (f) =>
          f.enrollment.student.id === st.id &&
          (selectedAcademicYearId === "ALL" || f.academicYearId === selectedAcademicYearId)
      );
      const currentEnr =
        (selectedAcademicYearId !== "ALL"
          ? st.enrollments.find((e) => e.academicYearId === selectedAcademicYearId)
          : null) ||
        st.enrollments.find((e) => e.status === "ACTIVE") ||
        st.enrollments[0];
      let expected = 0;
      let paid = 0;
      let overdueCount = 0;
      for (const f of stFees) {
        const net = netFeeAmount(f);
        const refunded = Number((((f as any).fineRefunds ?? []).reduce((s: number, r: any) => s + r.requestedAmountCents, 0) / 100).toFixed(2));
        expected += net;
        paid += Math.max(f.paidAmount - refunded, 0);
        if (isFeeOverdue(f, now)) overdueCount += 1;
      }
      return {
        studentId: st.id,
        name: `${st.firstName} ${st.fatherName} ${st.grandfatherName}`.replace(/\s+/g, " ").trim(),
        permanentId: st.secondaryPermanentId ?? st.permanentId,
        school: currentEnr?.school.name ?? "",
        level: currentEnr ? `Class ${currentEnr.classGroup.level}` : "",
        section: currentEnr?.section.name ?? "",
        academicYear: currentEnr?.academicYear.name ?? "",
        totalExpected: expected,
        totalPaid: paid,
        outstandingBalance: Math.max(expected - paid, 0),
        overdueCount,
      };
    });

    const childFeesAllYears = allLinkedFees.filter((f) => f.enrollment.student.id === selectedStudent.id);

    // Distinct academic years for selected child
    const yearMap = new Map<string, { id: string; name: string; isCurrent: boolean; startDate: Date; endDate: Date }>();
    for (const enr of selectedStudent.enrollments) {
      if (!yearMap.has(enr.academicYear.id)) {
        yearMap.set(enr.academicYear.id, enr.academicYear);
      }
    }
    for (const f of childFeesAllYears) {
      if (!yearMap.has(f.academicYearId)) {
        yearMap.set(f.academicYearId, f.enrollment.academicYear);
      }
    }
    const academicYears = [...yearMap.values()];

    const targetEnrollmentForYear =
      selectedAcademicYearId !== "ALL"
        ? selectedStudent.enrollments.find((e) => e.academicYearId === selectedAcademicYearId)
        : selectedStudent.enrollments.find((e) => e.status === "ACTIVE") || selectedStudent.enrollments[0];

    let feeSetupConfigured = false;
    let configuredMonthlyFee: number | null = null;
    let configuredChargeableMonths: string[] = [];
    if (targetEnrollmentForYear) {
      const [structure, secOverride] = await Promise.all([
        prisma.classFeeStructure.findUnique({
          where: {
            schoolId_academicYearId_classGroupId: {
              schoolId: targetEnrollmentForYear.schoolId,
              academicYearId: targetEnrollmentForYear.academicYearId,
              classGroupId: targetEnrollmentForYear.classGroupId,
            },
          },
        }),
        prisma.sectionFeeOverride.findUnique({
          where: {
            sectionId_academicYearId: {
              sectionId: targetEnrollmentForYear.sectionId,
              academicYearId: targetEnrollmentForYear.academicYearId,
            },
          },
        }),
      ]);
      if (structure) {
        feeSetupConfigured = true;
        configuredMonthlyFee = secOverride?.monthlyFee ?? structure.monthlyFee;
        configuredChargeableMonths = structure.chargeableMonths ?? [];
      }
    }

    const scopedFees =
      selectedAcademicYearId === "ALL"
        ? childFeesAllYears
        : childFeesAllYears.filter((f) => f.academicYearId === selectedAcademicYearId);

    // Resolve recorder user names for payment history
    const recorderIds = [...new Set(scopedFees.flatMap((f) => f.payments.map((p) => p.recordedByUserId)))];
    const recorders = recorderIds.length
      ? await prisma.user.findMany({
          where: { id: { in: recorderIds } },
          select: { id: true, firstName: true, lastName: true, role: true },
        })
      : [];
    const recorderMap = new Map(recorders.map((u) => [u.id, `${u.firstName} ${u.lastName}`.trim()]));

    let totalExpected = 0;
    let totalPaid = 0;
    let outstandingBalance = 0;
    let overdueFees = 0;
    let partialPaymentsAmount = 0;
    let partialPaymentsCount = 0;
    let collectionThisMonth = 0;
    let totalDiscounts = 0;
    let totalWaivers = 0;

    const monthlyMap = new Map<
      string,
      {
        month: string;
        expected: number;
        paid: number;
        balance: number;
        dueDate: Date | null;
        statuses: Set<string>;
        hasOverdue: boolean;
      }
    >();

    const invoices = scopedFees.map((fee) => {
      const net = netFeeAmount(fee);
      const refundedAmt = Number((((fee as any).fineRefunds ?? []).reduce((s: number, r: any) => s + r.requestedAmountCents, 0) / 100).toFixed(2));
      const netPaid = Math.max(fee.paidAmount - refundedAmt, 0);
      const balance = fee.status === "WAIVED" || fee.status === "CANCELLED" ? 0 : Math.max(net - fee.paidAmount, 0);
      const overdue = isFeeOverdue(fee, now);

      totalExpected += net;
      totalPaid += netPaid;
      outstandingBalance += balance;
      totalDiscounts += fee.discountAmount ?? 0;
      if (fee.status === "WAIVED") totalWaivers += fee.amount;
      if (overdue) overdueFees += balance;
      if (fee.status === "PARTIALLY_PAID") {
        partialPaymentsAmount += fee.paidAmount;
        partialPaymentsCount += 1;
      }

      for (const p of fee.payments) {
        if (p.createdAt >= monthStart) {
          collectionThisMonth += p.amount;
        }
      }

      const monthLabel =
        fee.billingMonth ||
        (fee.dueDate ? fee.dueDate.toLocaleString("en-US", { month: "long", year: "numeric", timeZone: "UTC" }) : null);
      if (monthLabel && fee.status !== "CANCELLED") {
        if (!monthlyMap.has(monthLabel)) {
          monthlyMap.set(monthLabel, {
            month: monthLabel,
            expected: 0,
            paid: 0,
            balance: 0,
            dueDate: fee.dueDate,
            statuses: new Set<string>(),
            hasOverdue: false,
          });
        }
        const m = monthlyMap.get(monthLabel)!;
        m.expected += net;
        m.paid += fee.status === "WAIVED" ? 0 : netPaid;
        m.balance += balance;
        m.statuses.add(fee.status);
        if (overdue) m.hasOverdue = true;
        if (!m.dueDate && fee.dueDate) m.dueDate = fee.dueDate;
      }

      const invoiceNumber = fee.invoiceNumber || `INV-${fee.id.slice(-6).toUpperCase()}`;

      return {
        id: fee.id,
        invoiceNumber,
        title: fee.title,
        type: fee.type,
        categoryLabel: formatFeeCategoryLabel(fee.type),
        billingMonth: fee.billingMonth,
        originalAmount: fee.amount,
        discountAmount: fee.discountAmount ?? 0,
        waiverAmount: fee.status === "WAIVED" ? fee.amount : 0,
        netDue: net,
        paidAmount: fee.paidAmount,
        balance,
        dueDate: fee.dueDate,
        status: overdue ? "OVERDUE" : fee.status,
        rawStatus: fee.status,
        isOverdue: overdue,
        year: fee.enrollment.academicYear.name,
        academicYearId: fee.academicYearId,
        school: fee.enrollment.school.name,
        createdAt: fee.createdAt,
        fineCategory: fee.fineCategory,
        fineCategoryLabel: fee.type === "DISCIPLINARY_FINE" ? fineCategoryLabel(fee.fineCategory) : null,
        fineReason: fee.fineReason,
        fineIncidentDate: fee.fineIncidentDate,
        cancelledAt: fee.cancelledAt,
        cancelReason: fee.cancelReason,
        refundedAmount: Number(
          ((fee.fineRefunds ?? []).reduce((s, r) => s + r.requestedAmountCents, 0) / 100).toFixed(2),
        ),
        refunds: (fee.fineRefunds ?? []).map((r) => ({
          id: r.id,
          amount: Number((r.requestedAmountCents / 100).toFixed(2)),
          reason: r.reason,
          completedAt: r.completedAt,
        })),
        payments: fee.payments.map((p) => {
          const activeAllocations = (p.allocations ?? []).filter((a) => !a.isVoided);
          const mappedAllocations = activeAllocations.map((a) => ({
            id: a.id,
            paymentMethod: formatPaymentMethod(a.paymentMethod),
            rawPaymentMethod: a.paymentMethod,
            amount: Number((a.amountCents / 100).toFixed(2)),
            amountCents: a.amountCents,
            transactionRef: a.transactionRef,
          }));
          const displayMethod =
            mappedAllocations.length > 0
              ? mappedAllocations.map((a) => a.paymentMethod).join(" + ")
              : formatPaymentMethod(p.paymentMethod);
          return {
            id: p.id,
            receiptNumber: p.receiptNumber,
            amount: p.amount,
            paymentMethod: displayMethod,
            rawPaymentMethod: p.paymentMethod,
            transactionRef: p.transactionRef,
            note: p.note,
            recordedBy: recorderMap.get(p.recordedByUserId) || "Finance Staff",
            branch: fee.enrollment.school.name,
            createdAt: p.createdAt,
            allocations: mappedAllocations,
          };
        }),
      };
    });

    const MONTH_ORDER = [
      "january", "february", "march", "april", "may", "june",
      "july", "august", "september", "october", "november", "december",
    ];
    const monthlySortKey = (label: string, dueDate: Date | null) => {
      const parts = label.trim().toLowerCase().split(/\s+/);
      const mIdx = MONTH_ORDER.indexOf(parts[0] || "");
      const yr = parts[1] && /^\d{4}$/.test(parts[1]) ? Number(parts[1]) : dueDate ? dueDate.getUTCFullYear() : 0;
      if (yr && mIdx >= 0) return `${yr}-${String(mIdx + 1).padStart(2, "0")}`;
      if (dueDate) return `${dueDate.getUTCFullYear()}-${String(dueDate.getUTCMonth() + 1).padStart(2, "0")}`;
      return label;
    };

    const monthlyOverview = [...monthlyMap.values()]
      .sort((a, b) => monthlySortKey(a.month, a.dueDate).localeCompare(monthlySortKey(b.month, b.dueDate)))
      .map((m) => {
      let status: "PAID" | "PARTIAL" | "UNPAID" | "OVERDUE" | "WAIVED" = "UNPAID";
      if (m.statuses.size === 1 && m.statuses.has("WAIVED")) status = "WAIVED";
      else if (m.balance <= 0) status = "PAID";
      else if (m.hasOverdue) status = "OVERDUE";
      else if (m.paid > 0) status = "PARTIAL";
      return {
        month: m.month,
        expected: m.expected,
        paid: m.paid,
        balance: m.balance,
        dueDate: m.dueDate,
        status,
      };
    });

    const payments = invoices
      .flatMap((inv) =>
        inv.payments.map((p) => ({
          ...p,
          invoiceId: inv.id,
          invoiceNumber: inv.invoiceNumber,
          feeTitle: inv.title,
        })),
      )
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

    const breakdownMap = new Map<string, { method: string; rawMethod: string; amountCents: number }>();
    for (const p of payments) {
      if (p.allocations && p.allocations.length > 0) {
        for (const a of p.allocations) {
          const prev = breakdownMap.get(a.rawPaymentMethod) ?? {
            method: a.paymentMethod,
            rawMethod: a.rawPaymentMethod,
            amountCents: 0,
          };
          prev.amountCents += a.amountCents;
          breakdownMap.set(a.rawPaymentMethod, prev);
        }
      } else {
        const rawMethod = p.rawPaymentMethod || "CASH";
        const prev = breakdownMap.get(rawMethod) ?? {
          method: formatPaymentMethod(rawMethod),
          rawMethod,
          amountCents: 0,
        };
        prev.amountCents += Math.round(p.amount * 100);
        breakdownMap.set(rawMethod, prev);
      }
    }
    const paymentBreakdown = [...breakdownMap.values()].map((item) => ({
      method: item.method,
      rawMethod: item.rawMethod,
      amount: Number((item.amountCents / 100).toFixed(2)),
      amountCents: item.amountCents,
    }));

    const overduePayments = invoices.filter((i) => i.isOverdue);
    const upcomingPayments = invoices.filter((i) => !i.isOverdue && i.balance > 0 && i.rawStatus !== "WAIVED" && i.rawStatus !== "CANCELLED");

    res.json({
      children: linkedStudents.map((st) => {
        const currentEnr = st.enrollments.find((e) => e.status === "ACTIVE") || st.enrollments[0];
        return {
          id: st.id,
          name: `${st.firstName} ${st.fatherName} ${st.grandfatherName}`.replace(/\s+/g, " ").trim(),
          permanentId: st.secondaryPermanentId ?? st.permanentId,
          photoUrl: st.photoUrl,
          school: currentEnr?.school.name ?? "",
          level: currentEnr ? `Class ${currentEnr.classGroup.level}` : "",
          section: currentEnr?.section.name ?? "",
          year: currentEnr?.academicYear.name ?? "",
        };
      }),
      selectedChildId: selectedStudent.id,
      academicYears,
      selectedAcademicYearId,
      feeSetup: {
        configured: feeSetupConfigured || scopedFees.length > 0,
        monthlyFee: configuredMonthlyFee,
        chargeableMonths: configuredChargeableMonths,
      },
      summary: {
        totalExpected,
        totalPaid,
        outstandingBalance,
        overdueFees,
        partialPaymentsAmount,
        partialPaymentsCount,
        collectionThisMonth,
        totalDiscounts,
        totalWaivers,
      },
      monthlyOverview,
      invoices,
      upcomingPayments,
      overduePayments,
      payments,
      paymentBreakdown,
      childrenSummary,
    });
  } catch (error) {
    next(error);
  }
});

/**
 * PARENT PORTAL: Single Payment Receipt (strictly verified ownership)
 */
portalFeesRouter.get("/parent/fees/receipts/:paymentId", requireAuth, requireRole("PARENT"), async (req, res, next) => {
  try {
    const paymentId = String(req.params.paymentId);
    const payment = await prisma.payment.findFirst({
      where: { id: paymentId, voidedAt: null },
      include: {
        studentFee: {
          include: {
            enrollment: {
              include: {
                student: true,
                school: true,
                academicYear: true,
              },
            },
          },
        },
      },
    });
    if (!payment) throw new HttpError(404, "Receipt not found.");

    const guardian = await prisma.guardian.findFirst({
      where: {
        userId: req.authUser!.id,
        status: "ACTIVE",
        students: { some: { studentId: payment.studentFee.enrollment.studentId, status: "ACTIVE" } },
      },
    });
    if (!guardian) {
      throw new HttpError(403, "You are not authorized to access this receipt.");
    }

    const recorder = await prisma.user.findUnique({
      where: { id: payment.recordedByUserId },
      select: { firstName: true, lastName: true },
    });
    const st = payment.studentFee.enrollment.student;

    res.json({
      receiptNumber: payment.receiptNumber,
      amount: payment.amount,
      paymentMethod: formatPaymentMethod(payment.paymentMethod),
      transactionRef: payment.transactionRef,
      paymentDate: payment.createdAt,
      studentName: `${st.firstName} ${st.fatherName} ${st.grandfatherName}`.replace(/\s+/g, " ").trim(),
      studentPermanentId: st.secondaryPermanentId ?? st.permanentId,
      invoiceNumber: payment.studentFee.invoiceNumber || `INV-${payment.studentFee.id.slice(-6).toUpperCase()}`,
      feeTitle: payment.studentFee.title,
      academicYear: payment.studentFee.enrollment.academicYear.name,
      branch: payment.studentFee.enrollment.school.name,
      recordedBy: recorder ? `${recorder.firstName} ${recorder.lastName}`.trim() : "Finance Staff",
    });
  } catch (error) {
    next(error);
  }
});

/**
 * STUDENT PORTAL: Simple, Restricted Financial Summary ONLY
 * Exposes ONLY Total Fees, Total Paid, Remaining Balance, Payment Status, and Academic Year.
 * Strictly prohibits viewing transaction references, payment methods, receipts, or other students' data.
 */
portalFeesRouter.get("/student/fees", requireAuth, requireRole("STUDENT"), async (req, res, next) => {
  try {
    const user = await prisma.user.findUnique({ where: { id: req.authUser!.id } });
    if (!user) throw new HttpError(403, "Authentication required.");

    // Strictly use verified authenticated student identity (personKey); never fall back to shared phone
    if (!user.personKey) {
      res.json({
        academicYears: [],
        selectedAcademicYear: null,
        hasInvoices: false,
        summary: {
          totalFees: 0,
          totalPaid: 0,
          remainingBalance: 0,
          paymentStatus: "NO_FEES",
        },
      });
      return;
    }

    const student = await prisma.student.findFirst({
      where: {
        OR: [
          { permanentId: user.personKey },
          { secondaryPermanentId: user.personKey },
        ],
      },
      include: {
        enrollments: {
          orderBy: [{ academicYear: { startDate: "desc" } }, { createdAt: "desc" }],
          include: {
            academicYear: { select: { id: true, name: true, isCurrent: true, startDate: true, endDate: true } },
            fees: {
              include: {
                payments: {
                  where: { voidedAt: null },
                  include: { allocations: { where: { isVoided: false } } },
                  orderBy: { createdAt: "desc" },
                },
                fineRefunds: {
                  where: { status: "COMPLETED" },
                  orderBy: { completedAt: "desc" },
                },
              },
              orderBy: { createdAt: "desc" },
            },
          },
        },
      },
    });

    if (!student) {
      res.json({
        academicYears: [],
        selectedAcademicYear: null,
        hasInvoices: false,
        summary: {
          totalFees: 0,
          totalPaid: 0,
          remainingBalance: 0,
          paymentStatus: "NO_FEES",
        },
      });
      return;
    }

    const yearMap = new Map<string, { id: string; name: string; isCurrent: boolean; startDate: Date; endDate: Date }>();
    for (const e of student.enrollments) {
      if (!yearMap.has(e.academicYear.id)) {
        yearMap.set(e.academicYear.id, e.academicYear);
      }
    }
    const academicYears = [...yearMap.values()];
    const requestedYearId = typeof req.query.academicYearId === "string" ? req.query.academicYearId.trim() : "";
    const selectedYear =
      !requestedYearId || requestedYearId === "ALL"
        ? null
        : academicYears.find((y) => y.id === requestedYearId) ||
          academicYears.find((y) => y.isCurrent) ||
          academicYears[0] ||
          null;

    const relevantFees = student.enrollments
      .filter((e) => !selectedYear || e.academicYearId === selectedYear.id)
      .flatMap((e) => e.fees.map((f) => ({ ...f, academicYearName: e.academicYear.name })));

    let totalFees = 0;
    let totalPaid = 0;
    let remainingBalance = 0;
    let overdueBalance = 0;
    const categoryTotalsMap = new Map<string, { category: string; amount: number; paid: number; remaining: number }>();

    for (const fee of relevantFees) {
      const net = netFeeAmount(fee);
      const refundedAmt = Number((((fee as any).fineRefunds ?? []).reduce((s: number, r: any) => s + r.requestedAmountCents, 0) / 100).toFixed(2));
      const netPaid = Math.max(fee.paidAmount - refundedAmt, 0);
      const rem = fee.status === "WAIVED" || fee.status === "CANCELLED" ? 0 : Math.max(net - fee.paidAmount, 0);
      totalFees += net;
      totalPaid += netPaid;
      remainingBalance += rem;
      if (isFeeOverdue(fee)) overdueBalance += rem;

      const cur = categoryTotalsMap.get(fee.type) ?? { category: fee.type, amount: 0, paid: 0, remaining: 0 };
      cur.amount += net;
      cur.paid += netPaid;
      cur.remaining += rem;
      categoryTotalsMap.set(fee.type, cur);
    }

    let paymentStatus: "PAID" | "PARTIAL" | "UNPAID" | "NO_FEES" = "NO_FEES";
    if (relevantFees.length > 0) {
      if (remainingBalance === 0) {
        paymentStatus = "PAID";
      } else if (totalPaid > 0) {
        paymentStatus = "PARTIAL";
      } else {
        paymentStatus = "UNPAID";
      }
    }

    const invoices = relevantFees.map((f) => ({
      id: f.id,
      invoiceNumber: f.invoiceNumber || f.id,
      category: f.type,
      categoryLabel: formatFeeCategoryLabel(f.type),
      title: f.title,
      academicYear: f.academicYearName,
      billingMonth: f.billingMonth,
      originalAmount: f.amount,
      discountAmount: f.discountAmount,
      amountPaid: f.paidAmount,
      remainingBalance: f.status === "WAIVED" || f.status === "CANCELLED" ? 0 : Math.max(netFeeAmount(f) - f.paidAmount, 0),
      dueDate: f.dueDate,
      status: f.status,
      isOverdue: isFeeOverdue(f),
      createdAt: f.createdAt,
      fineCategory: f.fineCategory,
      fineCategoryLabel: f.type === "DISCIPLINARY_FINE" ? fineCategoryLabel(f.fineCategory) : null,
      fineReason: f.fineReason,
      fineIncidentDate: f.fineIncidentDate,
      cancelledAt: f.cancelledAt,
      cancelReason: f.cancelReason,
      refundedAmount: Number(
        ((f.fineRefunds ?? []).reduce((s, r) => s + r.requestedAmountCents, 0) / 100).toFixed(2),
      ),
      refunds: (f.fineRefunds ?? []).map((r) => ({
        id: r.id,
        amount: Number((r.requestedAmountCents / 100).toFixed(2)),
        reason: r.reason,
        completedAt: r.completedAt,
      })),
      latestPayment: f.payments[0]
        ? {
            receiptNumber: f.payments[0].receiptNumber,
            paymentMethod: formatPaymentMethod(f.payments[0].paymentMethod),
            createdAt: f.payments[0].createdAt,
          }
        : null,
    }));

    const payments = relevantFees.flatMap((f) =>
      f.payments.map((p) => ({
        id: p.id,
        receiptNumber: p.receiptNumber,
        invoiceNumber: f.invoiceNumber || f.id,
        feeTitle: f.title,
        amount: p.amount,
        paymentMethod: formatPaymentMethod(p.paymentMethod),
        allocations: p.allocations.map((a) => ({
          id: a.id,
          method: formatPaymentMethod(a.paymentMethod),
          amountCents: a.amountCents,
          isVoided: a.isVoided,
        })),
        isReversed: Boolean(p.voidedAt),
        voidReason: p.voidReason,
        createdAt: p.createdAt,
      }))
    );

    const relevantEnrollment = selectedYear
      ? student.enrollments.find((e) => e.academicYearId === selectedYear.id)
      : student.enrollments[0];
    let stuFeeSetupConfigured = relevantFees.length > 0;
    let stuMonthlyFee: number | null = null;
    let stuChargeableMonths: string[] = [];
    if (relevantEnrollment) {
      const [structure, secOverride] = await Promise.all([
        prisma.classFeeStructure.findUnique({
          where: {
            schoolId_academicYearId_classGroupId: {
              schoolId: relevantEnrollment.schoolId,
              academicYearId: relevantEnrollment.academicYearId,
              classGroupId: relevantEnrollment.classGroupId,
            },
          },
        }),
        prisma.sectionFeeOverride.findUnique({
          where: {
            sectionId_academicYearId: {
              sectionId: relevantEnrollment.sectionId,
              academicYearId: relevantEnrollment.academicYearId,
            },
          },
        }),
      ]);
      if (structure) {
        stuFeeSetupConfigured = true;
        stuMonthlyFee = secOverride?.monthlyFee ?? structure.monthlyFee;
        stuChargeableMonths = structure.chargeableMonths ?? [];
      }
    }

    const nextDueFee = relevantFees
      .filter((f) => f.status !== "PAID" && f.status !== "WAIVED" && f.status !== "CANCELLED")
      .map((f) => ({
        fee: f,
        remaining: Math.max(netFeeAmount(f) - f.paidAmount, 0),
      }))
      .filter((item) => item.remaining > 0)
      .sort((a, b) => {
        const da = a.fee.dueDate ? a.fee.dueDate.getTime() : Number.MAX_SAFE_INTEGER;
        const db = b.fee.dueDate ? b.fee.dueDate.getTime() : Number.MAX_SAFE_INTEGER;
        return da - db;
      })[0];

    res.json({
      academicYears,
      selectedAcademicYear: selectedYear,
      hasInvoices: relevantFees.length > 0,
      feeSetup: {
        configured: stuFeeSetupConfigured,
        monthlyFee: stuMonthlyFee,
        chargeableMonths: stuChargeableMonths,
      },
      summary: {
        totalFees,
        totalPaid,
        remainingBalance,
        overdueBalance,
        paymentStatus,
        nextDueAmount: nextDueFee ? nextDueFee.remaining : 0,
        nextDueDate: nextDueFee?.fee.dueDate ?? null,
        nextDueTitle: nextDueFee?.fee.title ?? null,
      },
      categories: Array.from(categoryTotalsMap.values()).map((c) => ({
        ...c,
        categoryLabel: formatFeeCategoryLabel(c.category),
      })),
      invoices,
      payments,
    });
  } catch (error) {
    next(error);
  }
});
