import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  Activity,
  AlertCircle,
  ArrowRight,
  Building2,
  Calendar,
  CheckCircle2,
  Clock,
  CreditCard,
  Filter,
  GraduationCap,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  TrendingUp,
  UserCheck,
  Users,
  Wallet,
} from "lucide-react";
import { api } from "../lib/api";
import { AcademicExcellencePanel } from "./AcademicExcellencePanel";
import {
  EnrollmentLineChart,
  FinancialTrendsBarChart,
  HorizontalComparisonBars,
  PaymentMethodsDonut,
  fmtMoney,
  type TrendPoint,
} from "./DashboardAnalyticsCharts";

export type SuperAdminAnalyticsResponse = {
  scope: "ORGANIZATION";
  filters: {
    academicYearName: string | null;
    branchId: string | null;
    period: "MONTHLY" | "QUARTERLY" | "YEARLY";
  };
  filterOptions: {
    academicYears: string[];
    branches: Array<{ id: string; name: string; code: string; isActive: boolean }>;
  };
  summary: {
    students: { total: number; active: number; inactive: number; activePct: number; inactivePct: number };
    branches: { total: number; active: number; inactive: number; activePct: number };
    teachersAndStaff: {
      totalTeachers: number;
      activeTeachers: number;
      inactiveTeachers: number;
      totalEmployees: number;
      activeStaff: number;
    };
    parents: { total: number; linked: number; linkedPct: number };
  };
  financial: {
    totals: {
      expectedUsd: number;
      collectedUsd: number;
      outstandingUsd: number;
      waivedUsd: number;
      reversedUsd: number;
      cancelledCount: number;
      collectionRate: number;
    };
    trends: TrendPoint[];
    paymentMethods: Array<{ method: string; amountUsd: number; count: number; percentage: number }>;
    discountsAndFreeEducation: {
      approvedDiscountsCount: number;
      approvedDiscountsUsd: number;
      approvedFreeEducationCount: number;
      pendingRequests: number;
    };
    reversals: {
      totalRequests: number;
      approvedCount: number;
      pendingCount: number;
      approvedUsd: number;
    };
  };
  studentAnalytics: {
    enrollmentGrowth: Array<{ label: string; count: number }>;
    transfersCount: number;
    alumniCount: number;
    distributionByBranch: Array<{ schoolId: string; schoolName: string; activeStudents: number }>;
  };
  branchAnalytics: Array<{
    schoolId: string;
    schoolName: string;
    schoolCode: string;
    isActive: boolean;
    activeStudents: number;
    expectedUsd: number;
    collectedUsd: number;
    outstandingUsd: number;
    collectionRate: number;
  }>;
  staffAndPayroll: {
    salariesPaidUsd: number;
    salariesPendingUsd: number;
    trends: Array<{ period: string; paidUsd: number; pendingUsd: number }>;
  };
  pendingActions: {
    discountRequests: Array<{ id: string; requestType: string; status: string; reason: string; schoolName: string; createdAt: string }>;
    freeEducationRequests: Array<{ id: string; requestType: string; status: string; reason: string; schoolName: string; createdAt: string }>;
    reversalRequests: Array<{ id: string; status: string; amountUsd: number; reason: string; schoolName: string; createdAt: string }>;
  };
  recentActivity: Array<{ id: string; action: string; summary: string; schoolName: string; createdAt: string }>;
};

export function SuperAdminCommandCenter() {
  const [data, setData] = useState<SuperAdminAnalyticsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [academicYear, setAcademicYear] = useState("");
  const [branchId, setBranchId] = useState("");
  const [period, setPeriod] = useState<"MONTHLY" | "QUARTERLY" | "YEARLY">("MONTHLY");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");

  const loadAnalytics = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const qs = new URLSearchParams({ period });
      if (academicYear) qs.set("academicYear", academicYear);
      if (branchId) qs.set("branchId", branchId);
      if (startDate) qs.set("startDate", startDate);
      if (endDate) qs.set("endDate", endDate);
      const res = await api<SuperAdminAnalyticsResponse>(`/api/v1/dashboard/superadmin/analytics?${qs.toString()}`);
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load organization analytics.");
    } finally {
      setLoading(false);
    }
  }, [academicYear, branchId, period, startDate, endDate]);

  useEffect(() => {
    void loadAnalytics();
  }, [loadAnalytics]);

  const resetFilters = () => {
    setAcademicYear("");
    setBranchId("");
    setPeriod("MONTHLY");
    setStartDate("");
    setEndDate("");
  };

  const maxBranchStudents = Math.max(1, ...(data?.studentAnalytics.distributionByBranch.map((b) => b.activeStudents) ?? [1]));
  const maxBranchCollected = Math.max(1, ...(data?.branchAnalytics.map((b) => b.expectedUsd) ?? [1]));
  const maxPayroll = Math.max(
    1,
    ...(data?.staffAndPayroll.trends.map((t) => Math.max(t.paidUsd, t.pendingUsd)) ?? [1]),
  );

  return (
    <div className="space-y-6">
      {/* Header & Global Filters */}
      <section className="rounded-3xl border border-slate-200/80 bg-white p-5 sm:p-6 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-1.5 rounded-full bg-blue-50 border border-blue-200/80 px-3 py-0.5 text-[11px] font-bold text-blue-700">
              <Building2 className="h-3.5 w-3.5" />
              ILAYS ACADEMY · ORGANIZATION COMMAND CENTER
            </div>
            <h1 className="mt-2 text-xl sm:text-2xl font-black tracking-tight text-slate-950">
              Executive Overview &amp; Network Analytics
            </h1>
            <p className="mt-0.5 text-xs sm:text-sm text-slate-500">
              Consolidated student, financial, branch, and payroll performance across all authorized campuses.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Link
              to="/superadmin/dashboard?tab=schools"
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 transition"
            >
              <Building2 className="h-3.5 w-3.5 text-blue-600" />
              Manage Schools / Branches
            </Link>
            <button
              type="button"
              onClick={() => void loadAnalytics()}
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-blue-500 transition shadow-xs cursor-pointer disabled:opacity-60"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
              Refresh
            </button>
          </div>
        </div>

        {/* Analytics Filters */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5 pt-3 border-t border-slate-100">
          <div>
            <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">
              Academic Year
            </label>
            <select
              value={academicYear}
              onChange={(e) => setAcademicYear(e.target.value)}
              className="h-9 w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 text-xs font-semibold text-slate-800 outline-none focus:border-blue-500"
            >
              <option value="">All Academic Years</option>
              {(data?.filterOptions.academicYears ?? []).map((yr) => (
                <option key={yr} value={yr}>
                  {yr}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">
              Branch Scope
            </label>
            <select
              value={branchId}
              onChange={(e) => setBranchId(e.target.value)}
              className="h-9 w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 text-xs font-semibold text-slate-800 outline-none focus:border-blue-500"
            >
              <option value="">All Branches</option>
              {(data?.filterOptions.branches ?? []).map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name} ({b.code})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">
              Aggregation
            </label>
            <select
              value={period}
              onChange={(e) => setPeriod(e.target.value as "MONTHLY" | "QUARTERLY" | "YEARLY")}
              className="h-9 w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 text-xs font-semibold text-slate-800 outline-none focus:border-blue-500"
            >
              <option value="MONTHLY">Monthly</option>
              <option value="QUARTERLY">Quarterly</option>
              <option value="YEARLY">Yearly</option>
            </select>
          </div>
          <div>
            <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">
              From Date
            </label>
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="h-9 w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 text-xs font-semibold text-slate-800 outline-none focus:border-blue-500"
            />
          </div>
          <div>
            <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">
              To Date
            </label>
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="h-9 w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 text-xs font-semibold text-slate-800 outline-none focus:border-blue-500"
            />
          </div>
          <div className="flex items-end">
            <button
              type="button"
              onClick={resetFilters}
              className="h-9 w-full inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
            >
              <Filter className="h-3.5 w-3.5" />
              Reset Filters
            </button>
          </div>
        </div>
      </section>

      {error && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-xs font-semibold text-rose-700 flex items-center gap-2">
          <AlertCircle className="h-4 w-4 shrink-0" />
          {error}
        </div>
      )}

      {loading && !data ? (
        <div className="rounded-3xl border border-slate-200 bg-white p-12 text-center text-sm text-slate-400">
          Loading organization-wide analytics...
        </div>
      ) : data ? (
        <>
          {/* A. Organization Summary KPI Cards */}
          <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            {/* Students Card */}
            <div className="rounded-2xl border border-blue-200/80 bg-white p-5 shadow-2xs space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-blue-700">Students</span>
                <span className="grid h-9 w-9 place-items-center rounded-xl bg-blue-50 text-blue-600">
                  <GraduationCap className="h-5 w-5" />
                </span>
              </div>
              <div className="text-3xl font-black text-slate-950">{data.summary.students.total.toLocaleString()}</div>
              <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden flex">
                <div className="bg-blue-600 h-full" style={{ width: `${data.summary.students.activePct}%` }} />
              </div>
              <div className="flex items-center justify-between text-xs text-slate-600">
                <span>Active: <strong className="text-emerald-700">{data.summary.students.active}</strong> ({data.summary.students.activePct}%)</span>
                <span>Inactive: <strong className="text-slate-700">{data.summary.students.inactive}</strong> ({data.summary.students.inactivePct}%)</span>
              </div>
            </div>

            {/* Branches Card */}
            <div className="rounded-2xl border border-teal-200/80 bg-white p-5 shadow-2xs space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#0F766E]">Branches</span>
                <span className="grid h-9 w-9 place-items-center rounded-xl bg-teal-50 text-[#0F766E]">
                  <Building2 className="h-5 w-5" />
                </span>
              </div>
              <div className="text-3xl font-black text-slate-950">{data.summary.branches.total.toLocaleString()}</div>
              <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden flex">
                <div className="bg-[#0F766E] h-full" style={{ width: `${data.summary.branches.activePct}%` }} />
              </div>
              <div className="flex items-center justify-between text-xs text-slate-600">
                <span>Active: <strong className="text-[#0F766E]">{data.summary.branches.active}</strong> ({data.summary.branches.activePct}%)</span>
                <span>Inactive: <strong className="text-slate-700">{data.summary.branches.inactive}</strong></span>
              </div>
            </div>

            {/* Teachers & Staff Card */}
            <div className="rounded-2xl border border-indigo-200/80 bg-white p-5 shadow-2xs space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-indigo-700">Teachers &amp; Staff</span>
                <span className="grid h-9 w-9 place-items-center rounded-xl bg-indigo-50 text-indigo-600">
                  <UserCheck className="h-5 w-5" />
                </span>
              </div>
              <div className="text-3xl font-black text-slate-950">
                {data.summary.teachersAndStaff.totalTeachers.toLocaleString()}
                <span className="ml-1.5 text-xs font-bold text-slate-400">Teachers</span>
              </div>
              <div className="flex items-center justify-between text-xs text-slate-600 pt-1 border-t border-slate-100">
                <span>Active Teachers: <strong className="text-emerald-700">{data.summary.teachersAndStaff.activeTeachers}</strong></span>
                <span>Inactive: <strong>{data.summary.teachersAndStaff.inactiveTeachers}</strong></span>
              </div>
              <div className="flex items-center justify-between text-xs text-slate-600">
                <span>Total Employees: <strong>{data.summary.teachersAndStaff.totalEmployees}</strong></span>
                <span>Active Staff: <strong>{data.summary.teachersAndStaff.activeStaff}</strong></span>
              </div>
            </div>

            {/* Parents Card */}
            <div className="rounded-2xl border border-amber-200/80 bg-white p-5 shadow-2xs space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-amber-700">Parents</span>
                <span className="grid h-9 w-9 place-items-center rounded-xl bg-amber-50 text-amber-600">
                  <Users className="h-5 w-5" />
                </span>
              </div>
              <div className="text-3xl font-black text-slate-950">{data.summary.parents.total.toLocaleString()}</div>
              <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden flex">
                <div className="bg-amber-500 h-full" style={{ width: `${data.summary.parents.linkedPct}%` }} />
              </div>
              <div className="flex items-center justify-between text-xs text-slate-600">
                <span>Linked Accounts: <strong className="text-amber-700">{data.summary.parents.linked}</strong></span>
                <span>{data.summary.parents.linkedPct}% linked</span>
              </div>
            </div>
          </section>

          {/* B. Organization Financial Analytics */}
          <section className="rounded-3xl border border-slate-200/80 bg-white p-5 sm:p-6 shadow-xs space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base sm:text-lg font-black text-slate-950 flex items-center gap-2">
                  <Wallet className="h-5 w-5 text-[#0F766E]" />
                  Organization Financial Analytics
                </h2>
                <p className="text-xs text-slate-500">
                  Authoritative fee obligations, collections, payment methods, waivers, and reversals.
                </p>
              </div>
              <div className="inline-flex items-center gap-2 rounded-full bg-emerald-50 border border-emerald-200 px-3 py-1 text-xs font-bold text-emerald-700">
                Collection Rate: {data.financial.totals.collectionRate}%
              </div>
            </div>

            {/* Financial Totals Strip */}
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
              <div className="rounded-2xl border border-blue-100 bg-blue-50/50 p-3.5">
                <div className="text-[10px] font-bold uppercase text-blue-700">Total Expected</div>
                <div className="mt-1 text-lg font-black text-slate-950">{fmtMoney(data.financial.totals.expectedUsd)}</div>
              </div>
              <div className="rounded-2xl border border-teal-100 bg-teal-50/50 p-3.5">
                <div className="text-[10px] font-bold uppercase text-[#0F766E]">Total Collected</div>
                <div className="mt-1 text-lg font-black text-[#0F766E]">{fmtMoney(data.financial.totals.collectedUsd)}</div>
              </div>
              <div className="rounded-2xl border border-rose-100 bg-rose-50/50 p-3.5">
                <div className="text-[10px] font-bold uppercase text-rose-700">Total Outstanding</div>
                <div className="mt-1 text-lg font-black text-rose-700">{fmtMoney(data.financial.totals.outstandingUsd)}</div>
              </div>
              <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3.5">
                <div className="text-[10px] font-bold uppercase text-slate-500">Waived</div>
                <div className="mt-1 text-lg font-black text-slate-800">{fmtMoney(data.financial.totals.waivedUsd)}</div>
              </div>
              <div className="rounded-2xl border border-amber-200/80 bg-amber-50/50 p-3.5">
                <div className="text-[10px] font-bold uppercase text-amber-800">Reversed</div>
                <div className="mt-1 text-lg font-black text-amber-800">{fmtMoney(data.financial.totals.reversedUsd)}</div>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              <div className="lg:col-span-7 rounded-2xl border border-slate-200/80 p-4">
                <h3 className="text-xs font-black uppercase tracking-wider text-slate-600 mb-3">
                  Fee Collection Trends ({data.filters.period})
                </h3>
                <FinancialTrendsBarChart data={data.financial.trends} />
              </div>
              <div className="lg:col-span-5 rounded-2xl border border-slate-200/80 p-4">
                <h3 className="text-xs font-black uppercase tracking-wider text-slate-600 mb-3">
                  Payment Methods Distribution
                </h3>
                <PaymentMethodsDonut methods={data.financial.paymentMethods} />
              </div>
            </div>

            {/* Discounts, Free Education & Reversals Summary */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="rounded-2xl border border-slate-200/80 bg-slate-50/50 p-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="text-xs font-black uppercase tracking-wider text-slate-500">
                    Fee Discounts &amp; Free Education
                  </div>
                  <div className="mt-1 text-xs text-slate-600">
                    Approved Discounts: <strong>{data.financial.discountsAndFreeEducation.approvedDiscountsCount}</strong> ·
                    Free Education: <strong>{data.financial.discountsAndFreeEducation.approvedFreeEducationCount}</strong>
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-sm font-black text-amber-700">
                    {data.financial.discountsAndFreeEducation.pendingRequests} Pending
                  </div>
                  <div className="text-[11px] text-slate-500">
                    {fmtMoney(data.financial.discountsAndFreeEducation.approvedDiscountsUsd)} discounted
                  </div>
                </div>
              </div>

              <div className="rounded-2xl border border-slate-200/80 bg-slate-50/50 p-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="text-xs font-black uppercase tracking-wider text-slate-500">
                    Payment Reversal Analytics
                  </div>
                  <div className="mt-1 text-xs text-slate-600">
                    Total Requests: <strong>{data.financial.reversals.totalRequests}</strong> ·
                    Approved: <strong>{data.financial.reversals.approvedCount}</strong>
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-sm font-black text-rose-700">
                    {data.financial.reversals.pendingCount} Pending
                  </div>
                  <div className="text-[11px] text-slate-500">
                    {fmtMoney(data.financial.reversals.approvedUsd)} reversed
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* C & D. Student Analytics & Branch Analytics Comparison */}
          <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className="lg:col-span-5 rounded-3xl border border-slate-200/80 bg-white p-5 shadow-xs space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-sm sm:text-base font-black text-slate-950 flex items-center gap-2">
                  <TrendingUp className="h-4 w-4 text-blue-600" />
                  Student Enrollment Growth
                </h2>
                <div className="text-[11px] font-semibold text-slate-500">
                  Transfers: <strong>{data.studentAnalytics.transfersCount}</strong> · Alumni:{" "}
                  <strong>{data.studentAnalytics.alumniCount}</strong>
                </div>
              </div>
              <EnrollmentLineChart data={data.studentAnalytics.enrollmentGrowth} />
              <div className="pt-2 border-t border-slate-100">
                <h3 className="text-xs font-bold text-slate-700 mb-2.5">Active Students by Branch</h3>
                <HorizontalComparisonBars
                  rows={data.studentAnalytics.distributionByBranch.map((b) => ({
                    id: b.schoolId,
                    label: b.schoolName,
                    valueText: `${b.activeStudents} students`,
                    pct: (b.activeStudents / maxBranchStudents) * 100,
                    tone: "blue",
                  }))}
                />
              </div>
            </div>

            <div className="lg:col-span-7 rounded-3xl border border-slate-200/80 bg-white p-5 shadow-xs space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-sm sm:text-base font-black text-slate-950 flex items-center gap-2">
                  <CreditCard className="h-4 w-4 text-[#0F766E]" />
                  Branch Financial Comparison
                </h2>
                <Link
                  to="/superadmin/dashboard?tab=schools"
                  className="text-xs font-bold text-blue-600 hover:underline inline-flex items-center gap-1"
                >
                  Open Branches Directory <ArrowRight className="h-3 w-3" />
                </Link>
              </div>
              <HorizontalComparisonBars
                rows={data.branchAnalytics.map((b) => ({
                  id: b.schoolId,
                  label: `${b.schoolName} (${b.schoolCode})`,
                  sublabel: `Expected ${fmtMoney(b.expectedUsd)} · Outstanding ${fmtMoney(b.outstandingUsd)}`,
                  valueText: `${fmtMoney(b.collectedUsd)} (${b.collectionRate}%)`,
                  pct: (b.collectedUsd / maxBranchCollected) * 100,
                  tone: b.collectionRate >= 70 ? "teal" : b.collectionRate >= 40 ? "amber" : "rose",
                }))}
              />
            </div>
          </section>

          {/* Academic Excellence & Top Achievers (Organization Level) */}
          <AcademicExcellencePanel scope="ORGANIZATION" />

          {/* E. Staff & Payroll Analytics */}
          <section className="rounded-3xl border border-slate-200/80 bg-white p-5 shadow-xs space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-sm sm:text-base font-black text-slate-950 flex items-center gap-2">
                <Calendar className="h-4 w-4 text-indigo-600" />
                Staff &amp; Payroll Analytics
              </h2>
              <div className="flex flex-wrap items-center gap-4 text-xs">
                <span>
                  Salaries Paid: <strong className="text-emerald-700">{fmtMoney(data.staffAndPayroll.salariesPaidUsd)}</strong>
                </span>
                <span>
                  Pending Salaries: <strong className="text-amber-700">{fmtMoney(data.staffAndPayroll.salariesPendingUsd)}</strong>
                </span>
              </div>
            </div>
            <HorizontalComparisonBars
              emptyText="No payroll records found for the selected filter."
              rows={data.staffAndPayroll.trends.map((t) => ({
                id: t.period,
                label: `Period ${t.period}`,
                sublabel: `Pending: ${fmtMoney(t.pendingUsd)}`,
                valueText: `Paid ${fmtMoney(t.paidUsd)}`,
                pct: (t.paidUsd / maxPayroll) * 100,
                tone: "blue",
              }))}
            />
          </section>

          {/* F. Pending Actions & Recent Organization Activity */}
          <section className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="rounded-3xl border border-slate-200/80 bg-white p-5 shadow-xs space-y-3">
              <h2 className="text-sm sm:text-base font-black text-slate-950 flex items-center gap-2">
                <ShieldAlert className="h-4 w-4 text-amber-600" />
                Pending Actions
              </h2>
              {data.pendingActions.discountRequests.length === 0 &&
              data.pendingActions.freeEducationRequests.length === 0 &&
              data.pendingActions.reversalRequests.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50/60 p-6 text-center text-xs text-slate-400">
                  <CheckCircle2 className="h-5 w-5 mx-auto mb-1 text-emerald-500" />
                  All approval and reversal queues are clear.
                </div>
              ) : (
                <div className="space-y-2">
                  {data.pendingActions.freeEducationRequests.map((r) => (
                    <div key={r.id} className="rounded-xl border border-amber-200/80 bg-amber-50/40 px-3.5 py-2.5 text-xs">
                      <div className="flex items-center justify-between font-bold text-slate-900">
                        <span>Free Education Request · {r.schoolName}</span>
                        <span className="text-[10px] text-amber-800">{r.status.replace(/_/g, " ")}</span>
                      </div>
                      <p className="text-slate-600 mt-0.5 truncate">{r.reason}</p>
                    </div>
                  ))}
                  {data.pendingActions.discountRequests.map((r) => (
                    <div key={r.id} className="rounded-xl border border-blue-200/80 bg-blue-50/40 px-3.5 py-2.5 text-xs">
                      <div className="flex items-center justify-between font-bold text-slate-900">
                        <span>{r.requestType.replace(/_/g, " ")} · {r.schoolName}</span>
                        <span className="text-[10px] text-blue-800">{r.status.replace(/_/g, " ")}</span>
                      </div>
                      <p className="text-slate-600 mt-0.5 truncate">{r.reason}</p>
                    </div>
                  ))}
                  {data.pendingActions.reversalRequests.map((r) => (
                    <div key={r.id} className="rounded-xl border border-rose-200/80 bg-rose-50/40 px-3.5 py-2.5 text-xs">
                      <div className="flex items-center justify-between font-bold text-slate-900">
                        <span className="inline-flex items-center gap-1">
                          <RotateCcw className="h-3 w-3 text-rose-600" />
                          Reversal ({fmtMoney(r.amountUsd)}) · {r.schoolName}
                        </span>
                        <span className="text-[10px] text-rose-800">{r.status.replace(/_/g, " ")}</span>
                      </div>
                      <p className="text-slate-600 mt-0.5 truncate">{r.reason}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="rounded-3xl border border-slate-200/80 bg-white p-5 shadow-xs space-y-3">
              <h2 className="text-sm sm:text-base font-black text-slate-950 flex items-center gap-2">
                <Activity className="h-4 w-4 text-blue-600" />
                Recent Organization Activity
              </h2>
              {data.recentActivity.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50/60 p-6 text-center text-xs text-slate-400">
                  No recent audit activity recorded.
                </div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {data.recentActivity.map((ev) => (
                    <div key={ev.id} className="py-2.5 flex items-start justify-between gap-3 text-xs">
                      <div className="min-w-0">
                        <div className="font-bold text-slate-900 truncate">{ev.summary}</div>
                        <div className="text-[11px] text-slate-500">
                          {ev.schoolName} · {ev.action.replace(/_/g, " ")}
                        </div>
                      </div>
                      <span className="shrink-0 inline-flex items-center gap-1 text-[10px] text-slate-400">
                        <Clock className="h-3 w-3" />
                        {new Date(ev.createdAt).toLocaleDateString()}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>
        </>
      ) : null}
    </div>
  );
}
