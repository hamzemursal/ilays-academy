import { Prisma } from "@prisma/client";
import { levelLabel } from "./levels.js";
import { prisma } from "./prisma.js";

export type AnalyticsPeriod = "MONTHLY" | "QUARTERLY" | "YEARLY";

export type AnalyticsFilterParams = {
  schoolId?: string;
  academicYearId?: string;
  academicYearName?: string;
  period?: AnalyticsPeriod;
  startDate?: Date;
  endDate?: Date;
};

const PAYMENT_METHODS = ["CASH", "ZAAD", "EDAHAB", "SAHAL", "BANK_TRANSFER", "OTHER"] as const;
const MONTH_ORDER: Record<string, number> = {
  JANUARY: 1,
  FEBRUARY: 2,
  MARCH: 3,
  APRIL: 4,
  MAY: 5,
  JUNE: 6,
  JULY: 7,
  AUGUST: 8,
  SEPTEMBER: 9,
  OCTOBER: 10,
  NOVEMBER: 11,
  DECEMBER: 12,
};

function monthNumberToShort(num: number): string {
  const names = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  return names[num - 1] ?? `M${num}`;
}

function normalizePaymentMethod(method: string | null | undefined): (typeof PAYMENT_METHODS)[number] {
  const upper = String(method || "CASH").trim().toUpperCase();
  if (upper === "CASH") return "CASH";
  if (upper === "ZAAD") return "ZAAD";
  if (upper === "EDAHAB") return "EDAHAB";
  if (upper === "SAHAL") return "SAHAL";
  if (upper === "BANK" || upper === "BANK_TRANSFER") return "BANK_TRANSFER";
  return "OTHER";
}

function feeAmountCents(fee: { amountCents: number; amount: number }): number {
  return fee.amountCents > 0 ? fee.amountCents : Math.round((fee.amount || 0) * 100);
}

function feeDiscountCents(fee: { discountCents: number; discountAmount: number }): number {
  return fee.discountCents > 0 ? fee.discountCents : Math.round((fee.discountAmount || 0) * 100);
}

function feePaidCents(fee: { paidCents: number; paidAmount: number }): number {
  return fee.paidCents > 0 ? fee.paidCents : Math.round((fee.paidAmount || 0) * 100);
}

function periodBucketKey(year: number, monthNum: number, period: AnalyticsPeriod): { key: string; label: string; sortKey: number } {
  if (period === "YEARLY") {
    return { key: `${year}`, label: `${year}`, sortKey: year };
  }
  if (period === "QUARTERLY") {
    const q = Math.floor((monthNum - 1) / 3) + 1;
    return { key: `${year}-Q${q}`, label: `Q${q} ${year}`, sortKey: year * 10 + q };
  }
  return {
    key: `${year}-${String(monthNum).padStart(2, "0")}`,
    label: `${monthNumberToShort(monthNum)} ${year}`,
    sortKey: year * 100 + monthNum,
  };
}

function pct(part: number, total: number): number {
  if (!total || total <= 0) return 0;
  return Math.round((part / total) * 1000) / 10;
}

/**
 * Computes authoritative financial analytics from StudentFee, PaymentAllocation, Payment,
 * FeeApprovalRequest, and PaymentReversalRequest records.
 * Strictly respects collectionOwnerSchoolId, excludes CANCELLED obligations, and separates WAIVED.
 */
async function computeFinancialAnalytics(params: {
  schoolIds?: string[];
  academicYearIds?: string[];
  period: AnalyticsPeriod;
  startDate?: Date;
  endDate?: Date;
}) {
  const { schoolIds, academicYearIds, period, startDate, endDate } = params;

  const feeWhere: Prisma.StudentFeeWhereInput = {
    ...(schoolIds && schoolIds.length > 0
      ? {
          OR: [
            { collectionOwnerSchoolId: { in: schoolIds } },
            { collectionOwnerSchoolId: null, schoolId: { in: schoolIds } },
          ],
        }
      : {}),
    ...(academicYearIds && academicYearIds.length > 0 ? { academicYearId: { in: academicYearIds } } : {}),
    ...(startDate || endDate
      ? {
          createdAt: {
            ...(startDate ? { gte: startDate } : {}),
            ...(endDate ? { lte: endDate } : {}),
          },
        }
      : {}),
  };

  const [fees, allocations, payments, approvalRequests, reversalRequests] = await Promise.all([
    prisma.studentFee.findMany({
      where: feeWhere,
      select: {
        id: true,
        schoolId: true,
        collectionOwnerSchoolId: true,
        status: true,
        type: true,
        amount: true,
        amountCents: true,
        discountAmount: true,
        discountCents: true,
        paidAmount: true,
        paidCents: true,
        billingMonth: true,
        createdAt: true,
        enrollment: {
          select: {
            classGroup: { select: { id: true, level: true } },
            section: { select: { id: true, name: true } },
          },
        },
      },
    }),
    prisma.paymentAllocation.findMany({
      where: {
        isVoided: false,
        ...(schoolIds && schoolIds.length > 0 ? { schoolId: { in: schoolIds } } : {}),
        ...(startDate || endDate
          ? {
              createdAt: {
                ...(startDate ? { gte: startDate } : {}),
                ...(endDate ? { lte: endDate } : {}),
              },
            }
          : {}),
        ...(academicYearIds && academicYearIds.length > 0
          ? { payment: { studentFee: { academicYearId: { in: academicYearIds } } } }
          : {}),
      },
      select: {
        paymentId: true,
        paymentMethod: true,
        amountCents: true,
        reversedCents: true,
      },
    }),
    prisma.payment.findMany({
      where: {
        voidedAt: null,
        ...(schoolIds && schoolIds.length > 0
          ? {
              studentFee: {
                OR: [
                  { collectionOwnerSchoolId: { in: schoolIds } },
                  { collectionOwnerSchoolId: null, schoolId: { in: schoolIds } },
                ],
              },
            }
          : {}),
        ...(academicYearIds && academicYearIds.length > 0
          ? { studentFee: { academicYearId: { in: academicYearIds } } }
          : {}),
        ...(startDate || endDate
          ? {
              createdAt: {
                ...(startDate ? { gte: startDate } : {}),
                ...(endDate ? { lte: endDate } : {}),
              },
            }
          : {}),
      },
      select: {
        id: true,
        paymentMethod: true,
        amount: true,
        amountCents: true,
      },
    }),
    prisma.feeApprovalRequest.findMany({
      where: {
        ...(schoolIds && schoolIds.length > 0 ? { schoolId: { in: schoolIds } } : {}),
        ...(startDate || endDate
          ? {
              createdAt: {
                ...(startDate ? { gte: startDate } : {}),
                ...(endDate ? { lte: endDate } : {}),
              },
            }
          : {}),
      },
      select: {
        status: true,
        requestType: true,
        requestedAmountCents: true,
      },
    }),
    prisma.paymentReversalRequest.findMany({
      where: {
        ...(schoolIds && schoolIds.length > 0 ? { schoolId: { in: schoolIds } } : {}),
        ...(startDate || endDate
          ? {
              createdAt: {
                ...(startDate ? { gte: startDate } : {}),
                ...(endDate ? { lte: endDate } : {}),
              },
            }
          : {}),
      },
      select: {
        status: true,
        requestedAmountCents: true,
      },
    }),
  ]);

  let expectedCents = 0;
  let collectedCents = 0;
  let outstandingCents = 0;
  let waivedCents = 0;
  let cancelledCount = 0;

  const trendMap = new Map<
    string,
    { label: string; sortKey: number; expectedCents: number; collectedCents: number; outstandingCents: number }
  >();
  const byBranchMap = new Map<
    string,
    { expectedCents: number; collectedCents: number; outstandingCents: number; waivedCents: number }
  >();
  const byClassMap = new Map<
    string,
    { classId: string; className: string; expectedCents: number; collectedCents: number; outstandingCents: number }
  >();

  for (const fee of fees) {
    if (fee.status === "CANCELLED") {
      cancelledCount += 1;
      continue;
    }

    const ownerSchoolId = fee.collectionOwnerSchoolId ?? fee.schoolId;
    const gross = feeAmountCents(fee);
    const discount = feeDiscountCents(fee);
    const paid = feePaidCents(fee);

    const branchEntry = byBranchMap.get(ownerSchoolId) ?? {
      expectedCents: 0,
      collectedCents: 0,
      outstandingCents: 0,
      waivedCents: 0,
    };

    if (fee.status === "WAIVED") {
      waivedCents += gross;
      branchEntry.waivedCents += gross;
      byBranchMap.set(ownerSchoolId, branchEntry);
      continue;
    }

    const netExpected = Math.max(gross - discount, 0);
    const remaining = Math.max(netExpected - paid, 0);

    expectedCents += netExpected;
    collectedCents += paid;
    outstandingCents += remaining;

    branchEntry.expectedCents += netExpected;
    branchEntry.collectedCents += paid;
    branchEntry.outstandingCents += remaining;
    byBranchMap.set(ownerSchoolId, branchEntry);

    const cls = fee.enrollment?.classGroup;
    if (cls) {
      const clsEntry = byClassMap.get(cls.id) ?? {
        classId: cls.id,
        className: levelLabel(cls.level),
        expectedCents: 0,
        collectedCents: 0,
        outstandingCents: 0,
      };
      clsEntry.expectedCents += netExpected;
      clsEntry.collectedCents += paid;
      clsEntry.outstandingCents += remaining;
      byClassMap.set(cls.id, clsEntry);
    }

    const year = fee.createdAt.getFullYear();
    const monthNum = fee.billingMonth
      ? (MONTH_ORDER[fee.billingMonth.toUpperCase()] ?? fee.createdAt.getMonth() + 1)
      : fee.createdAt.getMonth() + 1;
    const bucket = periodBucketKey(year, monthNum, period);
    const existing = trendMap.get(bucket.key) ?? {
      label: bucket.label,
      sortKey: bucket.sortKey,
      expectedCents: 0,
      collectedCents: 0,
      outstandingCents: 0,
    };
    existing.expectedCents += netExpected;
    existing.collectedCents += paid;
    existing.outstandingCents += remaining;
    trendMap.set(bucket.key, existing);
  }

  // Payment methods distribution (prefer PaymentAllocation net of reversals; fallback to Payment for unallocated legacy payments)
  const methodTotals = new Map<(typeof PAYMENT_METHODS)[number], { amountCents: number; count: number }>();
  for (const m of PAYMENT_METHODS) methodTotals.set(m, { amountCents: 0, count: 0 });

  const allocatedPaymentIds = new Set<string>();
  for (const alloc of allocations) {
    allocatedPaymentIds.add(alloc.paymentId);
    const net = Math.max(alloc.amountCents - alloc.reversedCents, 0);
    const m = normalizePaymentMethod(alloc.paymentMethod);
    const cur = methodTotals.get(m)!;
    cur.amountCents += net;
    cur.count += 1;
  }
  for (const p of payments) {
    if (allocatedPaymentIds.has(p.id)) continue;
    const amt = p.amountCents > 0 ? p.amountCents : Math.round((p.amount || 0) * 100);
    const m = normalizePaymentMethod(p.paymentMethod);
    const cur = methodTotals.get(m)!;
    cur.amountCents += amt;
    cur.count += 1;
  }

  const totalMethodCents = [...methodTotals.values()].reduce((s, r) => s + r.amountCents, 0);
  const paymentMethods = PAYMENT_METHODS.map((method) => {
    const row = methodTotals.get(method)!;
    return {
      method,
      amountUsd: Math.round(row.amountCents) / 100,
      count: row.count,
      percentage: pct(row.amountCents, totalMethodCents),
    };
  });

  // Discounts & Free Education summary
  let approvedDiscountsCount = 0;
  let approvedDiscountsUsd = 0;
  let approvedFreeEducationCount = 0;
  let pendingApprovalRequests = 0;
  for (const req of approvalRequests) {
    if (req.status.startsWith("PENDING_")) {
      pendingApprovalRequests += 1;
    } else if (req.status === "APPROVED") {
      if (req.requestType === "FREE_EDUCATION") {
        approvedFreeEducationCount += 1;
      } else {
        approvedDiscountsCount += 1;
        approvedDiscountsUsd += Math.round((req.requestedAmountCents ?? 0)) / 100;
      }
    }
  }

  // Reversal summary
  let reversalTotal = 0;
  let reversalApproved = 0;
  let reversalPending = 0;
  let reversalApprovedUsd = 0;
  for (const rev of reversalRequests) {
    reversalTotal += 1;
    if (rev.status === "POSTED") {
      reversalApproved += 1;
      reversalApprovedUsd += Math.round(rev.requestedAmountCents) / 100;
    } else if (rev.status.startsWith("PENDING_")) {
      reversalPending += 1;
    }
  }

  const trends = [...trendMap.values()]
    .sort((a, b) => a.sortKey - b.sortKey)
    .slice(-12)
    .map((t) => ({
      label: t.label,
      expectedUsd: Math.round(t.expectedCents) / 100,
      collectedUsd: Math.round(t.collectedCents) / 100,
      outstandingUsd: Math.round(t.outstandingCents) / 100,
      collectionRate: pct(t.collectedCents, t.expectedCents),
    }));

  const byClass = [...byClassMap.values()]
    .sort((a, b) => b.expectedCents - a.expectedCents)
    .map((c) => ({
      classId: c.classId,
      className: c.className,
      expectedUsd: Math.round(c.expectedCents) / 100,
      collectedUsd: Math.round(c.collectedCents) / 100,
      outstandingUsd: Math.round(c.outstandingCents) / 100,
      collectionRate: pct(c.collectedCents, c.expectedCents),
    }));

  return {
    totals: {
      expectedUsd: Math.round(expectedCents) / 100,
      collectedUsd: Math.round(collectedCents) / 100,
      outstandingUsd: Math.round(outstandingCents) / 100,
      waivedUsd: Math.round(waivedCents) / 100,
      reversedUsd: reversalApprovedUsd,
      cancelledCount,
      collectionRate: pct(collectedCents, expectedCents),
    },
    trends,
    paymentMethods,
    byBranchMap,
    byClass,
    discountsAndFreeEducation: {
      approvedDiscountsCount,
      approvedDiscountsUsd,
      approvedFreeEducationCount,
      pendingRequests: pendingApprovalRequests,
    },
    reversals: {
      totalRequests: reversalTotal,
      approvedCount: reversalApproved,
      pendingCount: reversalPending,
      approvedUsd: reversalApprovedUsd,
    },
  };
}

export async function getSuperAdminAnalytics(filters: AnalyticsFilterParams) {
  const period: AnalyticsPeriod = filters.period ?? "MONTHLY";

  const allSchools = await prisma.school.findMany({
    orderBy: { name: "asc" },
    select: { id: true, name: true, code: true, isActive: true, organizationId: true },
  });

  const scopedSchools = filters.schoolId
    ? allSchools.filter((s) => s.id === filters.schoolId)
    : allSchools;
  const scopedSchoolIds = scopedSchools.map((s) => s.id);

  // Resolve academicYearIds if academicYearName filter is provided
  let academicYearIds: string[] | undefined;
  const allYearNamesRaw = await prisma.academicYear.findMany({
    where: scopedSchoolIds.length > 0 ? { schoolId: { in: scopedSchoolIds } } : undefined,
    select: { id: true, name: true, isCurrent: true, startDate: true },
    orderBy: { startDate: "desc" },
  });
  const academicYearOptions = Array.from(new Set(allYearNamesRaw.map((y) => y.name)));
  if (filters.academicYearName) {
    academicYearIds = allYearNamesRaw.filter((y) => y.name === filters.academicYearName).map((y) => y.id);
  }

  const [
    financial,
    studentsList,
    enrollments,
    teachersList,
    employeesCount,
    staffActiveCount,
    parentsCount,
    linkedParentsCount,
    transfersCount,
    alumniCount,
    payrollRecords,
    pendingApprovalRows,
    pendingReversalRows,
    recentAuditEvents,
  ] = await Promise.all([
    computeFinancialAnalytics({
      schoolIds: filters.schoolId ? scopedSchoolIds : undefined,
      academicYearIds,
      period,
      startDate: filters.startDate,
      endDate: filters.endDate,
    }),
    prisma.student.findMany({
      where: filters.schoolId
        ? { enrollments: { some: { schoolId: { in: scopedSchoolIds } } } }
        : undefined,
      select: { id: true, status: true, createdAt: true },
    }),
    prisma.enrollment.findMany({
      where: {
        ...(filters.schoolId ? { schoolId: { in: scopedSchoolIds } } : {}),
        ...(academicYearIds ? { academicYearId: { in: academicYearIds } } : {}),
      },
      select: {
        id: true,
        studentId: true,
        schoolId: true,
        status: true,
        createdAt: true,
        academicYear: { select: { name: true, startDate: true } },
      },
    }),
    prisma.teacher.findMany({
      where: filters.schoolId
        ? {
            OR: [
              { schools: { some: { schoolId: { in: scopedSchoolIds }, status: "ACTIVE" } } },
              { user: { schoolId: { in: scopedSchoolIds } } },
            ],
          }
        : undefined,
      select: { id: true, isActive: true },
    }),
    prisma.employee.count(),
    prisma.staffMember.count({
      where: {
        isActive: true,
        ...(filters.schoolId
          ? { OR: [{ schoolId: { in: scopedSchoolIds } }, { employments: { some: { schoolId: { in: scopedSchoolIds }, status: "ACTIVE" } } }] }
          : {}),
      },
    }),
    prisma.guardian.count(),
    prisma.guardian.count({ where: { students: { some: { status: "ACTIVE" } } } }),
    prisma.transferRequest.count({
      where: filters.schoolId
        ? { OR: [{ fromSchoolId: { in: scopedSchoolIds } }, { toSchoolId: { in: scopedSchoolIds } }] }
        : undefined,
    }),
    prisma.alumniRecord.count({
      where: filters.schoolId ? { schoolId: { in: scopedSchoolIds } } : undefined,
    }),
    prisma.payrollRecord.findMany({
      where: {
        ...(filters.schoolId ? { schoolId: { in: scopedSchoolIds } } : {}),
        ...(filters.startDate || filters.endDate
          ? {
              createdAt: {
                ...(filters.startDate ? { gte: filters.startDate } : {}),
                ...(filters.endDate ? { lte: filters.endDate } : {}),
              },
            }
          : {}),
      },
      select: { period: true, netAmount: true, status: true },
    }),
    prisma.feeApprovalRequest.findMany({
      where: {
        status: { in: ["PENDING_SCHOOL_ADMIN", "PENDING_CENTRAL_ACCOUNTANT", "PENDING_SUPER_ADMIN"] },
        ...(filters.schoolId ? { schoolId: { in: scopedSchoolIds } } : {}),
      },
      orderBy: { createdAt: "desc" },
      take: 6,
      select: { id: true, requestType: true, status: true, reason: true, createdAt: true, schoolId: true },
    }),
    prisma.paymentReversalRequest.findMany({
      where: {
        status: { in: ["PENDING_SCHOOL_ADMIN", "PENDING_CENTRAL_ACCOUNTANT"] },
        ...(filters.schoolId ? { schoolId: { in: scopedSchoolIds } } : {}),
      },
      orderBy: { createdAt: "desc" },
      take: 6,
      select: { id: true, status: true, requestedAmountCents: true, reason: true, createdAt: true, schoolId: true },
    }),
    prisma.auditEvent.findMany({
      where: filters.schoolId ? { schoolId: { in: scopedSchoolIds } } : undefined,
      orderBy: { createdAt: "desc" },
      take: 8,
      select: { id: true, action: true, summary: true, createdAt: true, schoolId: true },
    }),
  ]);

  const totalStudents = studentsList.length;
  const activeStudents = studentsList.filter((s) => s.status === "ACTIVE").length;
  const inactiveStudents = Math.max(totalStudents - activeStudents, 0);

  const totalBranches = allSchools.length;
  const activeBranches = allSchools.filter((s) => s.isActive).length;
  const inactiveBranches = Math.max(totalBranches - activeBranches, 0);

  const totalTeachers = teachersList.length;
  const activeTeachers = teachersList.filter((t) => t.isActive).length;
  const inactiveTeachers = Math.max(totalTeachers - activeTeachers, 0);

  // Enrollment growth by academic year
  const growthMap = new Map<string, { name: string; startDate: number; count: number }>();
  const activeStudentsByBranch = new Map<string, number>();
  for (const enr of enrollments) {
    const cur = growthMap.get(enr.academicYear.name) ?? {
      name: enr.academicYear.name,
      startDate: enr.academicYear.startDate.getTime(),
      count: 0,
    };
    cur.count += 1;
    growthMap.set(enr.academicYear.name, cur);

    if (enr.status === "ACTIVE") {
      activeStudentsByBranch.set(enr.schoolId, (activeStudentsByBranch.get(enr.schoolId) ?? 0) + 1);
    }
  }

  const enrollmentGrowth = [...growthMap.values()]
    .sort((a, b) => a.startDate - b.startDate)
    .slice(-6)
    .map((g) => ({ label: g.name, count: g.count }));

  // Branch comparison
  const schoolNameMap = new Map(allSchools.map((s) => [s.id, s.name]));
  const branchComparison = scopedSchools.map((s) => {
    const fin = financial.byBranchMap.get(s.id) ?? {
      expectedCents: 0,
      collectedCents: 0,
      outstandingCents: 0,
      waivedCents: 0,
    };
    return {
      schoolId: s.id,
      schoolName: s.name,
      schoolCode: s.code,
      isActive: s.isActive,
      activeStudents: activeStudentsByBranch.get(s.id) ?? 0,
      expectedUsd: Math.round(fin.expectedCents) / 100,
      collectedUsd: Math.round(fin.collectedCents) / 100,
      outstandingUsd: Math.round(fin.outstandingCents) / 100,
      collectionRate: pct(fin.collectedCents, fin.expectedCents),
    };
  });

  // Payroll analytics
  let salariesPaidUsd = 0;
  let salariesPendingUsd = 0;
  const payrollByPeriod = new Map<string, { period: string; paidUsd: number; pendingUsd: number }>();
  for (const pr of payrollRecords) {
    const row = payrollByPeriod.get(pr.period) ?? { period: pr.period, paidUsd: 0, pendingUsd: 0 };
    if (pr.status === "PAID") {
      salariesPaidUsd += pr.netAmount;
      row.paidUsd += pr.netAmount;
    } else {
      salariesPendingUsd += pr.netAmount;
      row.pendingUsd += pr.netAmount;
    }
    payrollByPeriod.set(pr.period, row);
  }

  const payrollTrends = [...payrollByPeriod.values()]
    .sort((a, b) => a.period.localeCompare(b.period))
    .slice(-8);

  return {
    scope: "ORGANIZATION",
    filters: {
      academicYearName: filters.academicYearName ?? null,
      branchId: filters.schoolId ?? null,
      period,
    },
    filterOptions: {
      academicYears: academicYearOptions,
      branches: allSchools.map((s) => ({ id: s.id, name: s.name, code: s.code, isActive: s.isActive })),
    },
    summary: {
      students: {
        total: totalStudents,
        active: activeStudents,
        inactive: inactiveStudents,
        activePct: pct(activeStudents, totalStudents),
        inactivePct: pct(inactiveStudents, totalStudents),
      },
      branches: {
        total: totalBranches,
        active: activeBranches,
        inactive: inactiveBranches,
        activePct: pct(activeBranches, totalBranches),
      },
      teachersAndStaff: {
        totalTeachers,
        activeTeachers,
        inactiveTeachers,
        totalEmployees: Math.max(employeesCount, staffActiveCount),
        activeStaff: staffActiveCount,
      },
      parents: {
        total: parentsCount,
        linked: linkedParentsCount,
        linkedPct: pct(linkedParentsCount, parentsCount),
      },
    },
    financial: {
      totals: financial.totals,
      trends: financial.trends,
      paymentMethods: financial.paymentMethods,
      discountsAndFreeEducation: financial.discountsAndFreeEducation,
      reversals: financial.reversals,
    },
    studentAnalytics: {
      enrollmentGrowth,
      transfersCount,
      alumniCount,
      distributionByBranch: branchComparison.map((b) => ({
        schoolId: b.schoolId,
        schoolName: b.schoolName,
        activeStudents: b.activeStudents,
      })),
    },
    branchAnalytics: branchComparison,
    staffAndPayroll: {
      salariesPaidUsd: Math.round(salariesPaidUsd * 100) / 100,
      salariesPendingUsd: Math.round(salariesPendingUsd * 100) / 100,
      trends: payrollTrends,
    },
    pendingActions: {
      discountRequests: pendingApprovalRows
        .filter((r) => r.requestType !== "FREE_EDUCATION")
        .map((r) => ({ ...r, schoolName: schoolNameMap.get(r.schoolId) ?? "" })),
      freeEducationRequests: pendingApprovalRows
        .filter((r) => r.requestType === "FREE_EDUCATION")
        .map((r) => ({ ...r, schoolName: schoolNameMap.get(r.schoolId) ?? "" })),
      reversalRequests: pendingReversalRows.map((r) => ({
        ...r,
        amountUsd: Math.round(r.requestedAmountCents) / 100,
        schoolName: schoolNameMap.get(r.schoolId) ?? "",
      })),
    },
    recentActivity: recentAuditEvents.map((ev) => ({
      id: ev.id,
      action: ev.action,
      summary: ev.summary,
      schoolName: ev.schoolId ? (schoolNameMap.get(ev.schoolId) ?? "") : "Organization",
      createdAt: ev.createdAt.toISOString(),
    })),
  };
}

export async function getBranchAnalytics(schoolId: string, filters: Omit<AnalyticsFilterParams, "schoolId">) {
  const period: AnalyticsPeriod = filters.period ?? "MONTHLY";

  const academicYears = await prisma.academicYear.findMany({
    where: { schoolId },
    orderBy: { startDate: "desc" },
    select: { id: true, name: true, isCurrent: true, startDate: true },
  });

  const targetYearIds = filters.academicYearId ? [filters.academicYearId] : undefined;

  const [
    financial,
    branchEnrollments,
    transfersIn,
    transfersOut,
    classes,
    sections,
    pendingApprovals,
    recentAuditEvents,
  ] = await Promise.all([
    computeFinancialAnalytics({
      schoolIds: [schoolId],
      academicYearIds: targetYearIds,
      period,
      startDate: filters.startDate,
      endDate: filters.endDate,
    }),
    prisma.enrollment.findMany({
      where: {
        schoolId,
        ...(targetYearIds ? { academicYearId: { in: targetYearIds } } : {}),
      },
      select: {
        id: true,
        studentId: true,
        status: true,
        classGroupId: true,
        sectionId: true,
        student: { select: { status: true } },
        classGroup: { select: { id: true, level: true } },
        section: { select: { id: true, name: true } },
        academicYear: { select: { name: true, startDate: true } },
      },
    }),
    prisma.transferRequest.count({ where: { toSchoolId: schoolId, status: "APPROVED" } }),
    prisma.externalTransfer.count({ where: { schoolId, status: "CONFIRMED" } }),
    prisma.classGroup.findMany({
      where: { schoolId, ...(targetYearIds ? { academicYearId: { in: targetYearIds } } : {}) },
      select: { id: true, level: true },
    }),
    prisma.section.findMany({
      where: { classGroup: { schoolId, ...(targetYearIds ? { academicYearId: { in: targetYearIds } } : {}) } },
      select: { id: true, name: true, classGroup: { select: { level: true } } },
    }),
    prisma.feeApprovalRequest.findMany({
      where: {
        schoolId,
        status: { in: ["PENDING_SCHOOL_ADMIN", "PENDING_CENTRAL_ACCOUNTANT", "PENDING_SUPER_ADMIN"] },
      },
      orderBy: { createdAt: "desc" },
      take: 6,
      select: { id: true, requestType: true, status: true, reason: true, createdAt: true },
    }),
    prisma.auditEvent.findMany({
      where: { schoolId },
      orderBy: { createdAt: "desc" },
      take: 8,
      select: { id: true, action: true, summary: true, createdAt: true },
    }),
  ]);

  const uniqueStudents = new Map<string, string>();
  const byClassMap = new Map<string, { classId: string; className: string; count: number }>();
  const bySectionMap = new Map<string, { sectionId: string; label: string; count: number }>();
  const trendMap = new Map<string, { name: string; startDate: number; count: number }>();

  for (const enr of branchEnrollments) {
    uniqueStudents.set(enr.studentId, enr.status === "ACTIVE" && enr.student.status === "ACTIVE" ? "ACTIVE" : "INACTIVE");
    if (enr.status === "ACTIVE") {
      const cName = levelLabel(enr.classGroup.level);
      const c = byClassMap.get(enr.classGroupId) ?? { classId: enr.classGroupId, className: cName, count: 0 };
      c.count += 1;
      byClassMap.set(enr.classGroupId, c);

      const s = bySectionMap.get(enr.sectionId) ?? {
        sectionId: enr.sectionId,
        label: `${cName} - Sec ${enr.section.name}`,
        count: 0,
      };
      s.count += 1;
      bySectionMap.set(enr.sectionId, s);
    }
    const y = trendMap.get(enr.academicYear.name) ?? {
      name: enr.academicYear.name,
      startDate: enr.academicYear.startDate.getTime(),
      count: 0,
    };
    y.count += 1;
    trendMap.set(enr.academicYear.name, y);
  }

  const totalStudents = uniqueStudents.size;
  const activeStudents = [...uniqueStudents.values()].filter((v) => v === "ACTIVE").length;
  const inactiveStudents = Math.max(totalStudents - activeStudents, 0);

  return {
    scope: "BRANCH",
    schoolId,
    filters: {
      academicYearId: filters.academicYearId ?? null,
      period,
    },
    filterOptions: {
      academicYears: academicYears.map((y) => ({ id: y.id, name: y.name, isCurrent: y.isCurrent })),
    },
    summary: {
      students: {
        total: totalStudents,
        active: activeStudents,
        inactive: inactiveStudents,
        activePct: pct(activeStudents, totalStudents),
        inactivePct: pct(inactiveStudents, totalStudents),
      },
      academic: {
        classesCount: classes.length,
        sectionsCount: sections.length,
      },
    },
    financial: {
      totals: financial.totals,
      trends: financial.trends,
      paymentMethods: financial.paymentMethods,
      byClass: financial.byClass,
      discountsAndFreeEducation: financial.discountsAndFreeEducation,
      reversals: financial.reversals,
    },
    studentAnalytics: {
      enrollmentTrends: [...trendMap.values()].sort((a, b) => a.startDate - b.startDate).map((t) => ({ label: t.name, count: t.count })),
      transfersIn,
      transfersOut,
      byClass: [...byClassMap.values()].sort((a, b) => b.count - a.count),
      bySection: [...bySectionMap.values()].sort((a, b) => b.count - a.count),
    },
    pendingActions: {
      discountRequests: pendingApprovals.filter((r) => r.requestType !== "FREE_EDUCATION"),
      freeEducationRequests: pendingApprovals.filter((r) => r.requestType === "FREE_EDUCATION"),
    },
    recentActivity: recentAuditEvents.map((ev) => ({
      id: ev.id,
      action: ev.action,
      summary: ev.summary,
      createdAt: ev.createdAt.toISOString(),
    })),
  };
}
