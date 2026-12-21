import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  Activity,
  AlertCircle,
  BookOpen,
  Calendar,
  CheckCircle2,
  Clock,
  Filter,
  GraduationCap,
  Layers,
  RefreshCw,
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

export type BranchAnalyticsResponse = {
  scope: "BRANCH";
  schoolId: string;
  filters: {
    academicYearId: string | null;
    period: "MONTHLY" | "QUARTERLY" | "YEARLY";
  };
  filterOptions: {
    academicYears: Array<{ id: string; name: string; isCurrent: boolean }>;
  };
  summary: {
    students: { total: number; active: number; inactive: number; activePct: number; inactivePct: number };
    academic: { classesCount: number; sectionsCount: number };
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
    byClass: Array<{ classId: string; className: string; expectedUsd: number; collectedUsd: number; outstandingUsd: number; collectionRate: number }>;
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
    enrollmentTrends: Array<{ label: string; count: number }>;
    transfersIn: number;
    transfersOut: number;
    byClass: Array<{ classId: string; className: string; count: number }>;
    bySection: Array<{ sectionId: string; label: string; count: number }>;
  };
  pendingActions: {
    discountRequests: Array<{ id: string; requestType: string; status: string; reason: string; createdAt: string }>;
    freeEducationRequests: Array<{ id: string; requestType: string; status: string; reason: string; createdAt: string }>;
  };
  recentActivity: Array<{ id: string; action: string; summary: string; createdAt: string }>;
};

export type BranchBaseSummary = {
  school: { id?: string; name: string; code: string; type: string };
  academicYear?: string;
  students: number;
  activeEnrollments: number;
  newAdmissionsThisYear?: number;
  teachers: number;
  staff: number;
  parents: number;
  exams: number;
  attendanceRate?: number | null;
  attendanceToday?: { present: number; absent: number; late: number; onLeave: number; total: number };
  pendingTransfers: number;
};

export function BranchCommandDashboard({ baseData }: { baseData: BranchBaseSummary }) {
  const [analytics, setAnalytics] = useState<BranchAnalyticsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [academicYearId, setAcademicYearId] = useState("");
  const [period, setPeriod] = useState<"MONTHLY" | "QUARTERLY" | "YEARLY">("MONTHLY");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");

  const loadAnalytics = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const qs = new URLSearchParams({ period });
      if (academicYearId) qs.set("academicYearId", academicYearId);
      if (startDate) qs.set("startDate", startDate);
      if (endDate) qs.set("endDate", endDate);
      const res = await api<BranchAnalyticsResponse>(`/api/v1/dashboard/school/analytics?${qs.toString()}`);
      setAnalytics(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load branch analytics.");
    } finally {
      setLoading(false);
    }
  }, [academicYearId, period, startDate, endDate]);

  useEffect(() => {
    void loadAnalytics();
  }, [loadAnalytics]);

  const resetFilters = () => {
    setAcademicYearId("");
    setPeriod("MONTHLY");
    setStartDate("");
    setEndDate("");
  };

  const studentsTotal = analytics?.summary.students.total ?? baseData.students;
  const studentsActive = analytics?.summary.students.active ?? baseData.activeEnrollments;
  const studentsInactive = analytics?.summary.students.inactive ?? Math.max(studentsTotal - studentsActive, 0);
  const activePct = analytics?.summary.students.activePct ?? (studentsTotal > 0 ? Math.round((studentsActive / studentsTotal) * 1000) / 10 : 0);
  const inactivePct = analytics?.summary.students.inactivePct ?? (studentsTotal > 0 ? Math.round((studentsInactive / studentsTotal) * 1000) / 10 : 0);

  const maxClassCount = Math.max(1, ...(analytics?.studentAnalytics.byClass.map((c) => c.count) ?? [1]));
  const maxClassFee = Math.max(1, ...(analytics?.financial.byClass.map((c) => c.expectedUsd) ?? [1]));

  return (
    <div className="space-y-6">
      {/* Header & Branch Filters */}
      <section className="rounded-3xl border border-slate-200/80 bg-white p-5 sm:p-6 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-1.5 rounded-full bg-teal-50 border border-teal-200/80 px-3 py-0.5 text-[11px] font-bold text-[#0F766E]">
              <Layers className="h-3.5 w-3.5" />
              {baseData.school.name} ({baseData.school.code}) · {baseData.academicYear}
            </div>
            <h1 className="mt-2 text-xl sm:text-2xl font-black tracking-tight text-slate-950">
              Branch Overview &amp; Campus Analytics
            </h1>
            <p className="mt-0.5 text-xs sm:text-sm text-slate-500">
              Live enrollment, academic, and financial performance scoped exclusively to {baseData.school.name}.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Link
              to="/school/students/new"
              className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-blue-500 transition shadow-xs"
            >
              + New Student
            </Link>
            <Link
              to="/school/fees"
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#0F766E] px-3.5 py-2 text-xs font-bold text-white hover:bg-teal-700 transition shadow-xs"
            >
              <Wallet className="h-3.5 w-3.5" />
              Collect Fees
            </Link>
            <button
              type="button"
              onClick={() => void loadAnalytics()}
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 transition cursor-pointer"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
              Refresh
            </button>
          </div>
        </div>

        {/* Branch-only Filters (No branch switcher) */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5 pt-3 border-t border-slate-100">
          <div>
            <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">
              Academic Year
            </label>
            <select
              value={academicYearId}
              onChange={(e) => setAcademicYearId(e.target.value)}
              className="h-9 w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 text-xs font-semibold text-slate-800 outline-none focus:border-blue-500"
            >
              <option value="">All Academic Years</option>
              {(analytics?.filterOptions.academicYears ?? []).map((yr) => (
                <option key={yr.id} value={yr.id}>
                  {yr.name}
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

      {/* A. Branch Summary Cards */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-4">
        <div className="rounded-2xl border border-blue-200/80 bg-white p-4 shadow-2xs space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-blue-700">Students</span>
            <GraduationCap className="h-4 w-4 text-blue-600" />
          </div>
          <div className="text-2xl font-black text-slate-950">{studentsTotal}</div>
          <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
            <div className="bg-blue-600 h-full" style={{ width: `${activePct}%` }} />
          </div>
          <div className="text-[11px] text-slate-600 flex justify-between">
            <span>Active: <strong className="text-emerald-700">{studentsActive}</strong> ({activePct}%)</span>
            <span>Inactive: <strong>{studentsInactive}</strong> ({inactivePct}%)</span>
          </div>
          <div className="text-[11px] text-slate-500">New Admissions: <strong>{baseData.newAdmissionsThisYear}</strong></div>
        </div>

        <div className="rounded-2xl border border-indigo-200/80 bg-white p-4 shadow-2xs space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-indigo-700">Academic</span>
            <BookOpen className="h-4 w-4 text-indigo-600" />
          </div>
          <div className="text-2xl font-black text-slate-950">{analytics?.summary.academic.classesCount ?? 0}</div>
          <div className="text-xs text-slate-600">
            Classes · <strong>{analytics?.summary.academic.sectionsCount ?? 0}</strong> Sections
          </div>
          <div className="text-[11px] text-slate-500">
            Exams Scheduled: <strong>{baseData.exams}</strong>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-600">Teachers &amp; Staff</span>
            <UserCheck className="h-4 w-4 text-slate-600" />
          </div>
          <div className="text-2xl font-black text-slate-950">{baseData.teachers}</div>
          <div className="text-xs text-slate-600">Active Teachers</div>
          <div className="text-[11px] text-slate-500">
            Active Staff: <strong>{baseData.staff}</strong>
          </div>
        </div>

        <div className="rounded-2xl border border-amber-200/80 bg-white p-4 shadow-2xs space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-amber-700">Parents</span>
            <Users className="h-4 w-4 text-amber-600" />
          </div>
          <div className="text-2xl font-black text-slate-950">{baseData.parents}</div>
          <div className="text-xs text-slate-600">Linked to branch students</div>
          <div className="text-[11px] text-slate-500">
            Attendance Rate: <strong>{baseData.attendanceRate !== null ? `${baseData.attendanceRate}%` : "—"}</strong>
          </div>
        </div>

        <div className="rounded-2xl border border-teal-200/80 bg-white p-4 shadow-2xs space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#0F766E]">Branch Fees</span>
            <Wallet className="h-4 w-4 text-[#0F766E]" />
          </div>
          <div className="text-2xl font-black text-[#0F766E]">
            {fmtMoney(analytics?.financial.totals.collectedUsd ?? 0)}
          </div>
          <div className="text-[11px] text-slate-600 flex justify-between">
            <span>Expected: <strong>{fmtMoney(analytics?.financial.totals.expectedUsd ?? 0)}</strong></span>
            <span>Rate: <strong>{analytics?.financial.totals.collectionRate ?? 0}%</strong></span>
          </div>
          <div className="text-[11px] text-rose-600 font-semibold">
            Outstanding: {fmtMoney(analytics?.financial.totals.outstandingUsd ?? 0)}
          </div>
        </div>
      </section>

      {analytics && (
        <>
          {/* B. Branch Financial Analytics */}
          <section className="rounded-3xl border border-slate-200/80 bg-white p-5 sm:p-6 shadow-xs space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-black text-slate-950 flex items-center gap-2">
                <Wallet className="h-5 w-5 text-[#0F766E]" />
                Branch Financial Analytics
              </h2>
              <span className="text-xs font-bold text-[#0F766E]">
                Waived: {fmtMoney(analytics.financial.totals.waivedUsd)} · Reversed: {fmtMoney(analytics.financial.totals.reversedUsd)}
              </span>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              <div className="lg:col-span-7 rounded-2xl border border-slate-200/80 p-4">
                <h3 className="text-xs font-black uppercase tracking-wider text-slate-600 mb-3">
                  Monthly Fee Collection ({analytics.filters.period})
                </h3>
                <FinancialTrendsBarChart data={analytics.financial.trends} />
              </div>
              <div className="lg:col-span-5 rounded-2xl border border-slate-200/80 p-4">
                <h3 className="text-xs font-black uppercase tracking-wider text-slate-600 mb-3">
                  Payment Methods Distribution
                </h3>
                <PaymentMethodsDonut methods={analytics.financial.paymentMethods} />
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              <div className="rounded-2xl border border-slate-200/80 p-4">
                <h3 className="text-xs font-black uppercase tracking-wider text-slate-600 mb-3">
                  Fee Collection by Class
                </h3>
                <HorizontalComparisonBars
                  rows={analytics.financial.byClass.map((c) => ({
                    id: c.classId,
                    label: c.className,
                    sublabel: `Expected ${fmtMoney(c.expectedUsd)} · Outstanding ${fmtMoney(c.outstandingUsd)}`,
                    valueText: `${fmtMoney(c.collectedUsd)} (${c.collectionRate}%)`,
                    pct: (c.collectedUsd / maxClassFee) * 100,
                    tone: c.collectionRate >= 70 ? "teal" : "amber",
                  }))}
                />
              </div>

              <div className="space-y-3">
                <div className="rounded-2xl border border-slate-200/80 bg-slate-50/50 p-4 flex items-center justify-between">
                  <div>
                    <div className="text-xs font-black uppercase tracking-wider text-slate-500">
                      Discounts &amp; Free Education
                    </div>
                    <div className="mt-1 text-xs text-slate-600">
                      Approved Discounts: <strong>{analytics.financial.discountsAndFreeEducation.approvedDiscountsCount}</strong> ·
                      Free Education: <strong>{analytics.financial.discountsAndFreeEducation.approvedFreeEducationCount}</strong>
                    </div>
                  </div>
                  <div className="text-right text-xs font-bold text-amber-700">
                    {analytics.financial.discountsAndFreeEducation.pendingRequests} Pending
                  </div>
                </div>
                <div className="rounded-2xl border border-slate-200/80 bg-slate-50/50 p-4 flex items-center justify-between">
                  <div>
                    <div className="text-xs font-black uppercase tracking-wider text-slate-500">
                      Payment Reversals
                    </div>
                    <div className="mt-1 text-xs text-slate-600">
                      Requests: <strong>{analytics.financial.reversals.totalRequests}</strong> ·
                      Approved: <strong>{analytics.financial.reversals.approvedCount}</strong>
                    </div>
                  </div>
                  <div className="text-right text-xs font-bold text-rose-700">
                    {analytics.financial.reversals.pendingCount} Pending
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* C & D. Branch Student & Academic Analytics */}
          <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className="lg:col-span-6 rounded-3xl border border-slate-200/80 bg-white p-5 shadow-xs space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-sm sm:text-base font-black text-slate-950 flex items-center gap-2">
                  <TrendingUp className="h-4 w-4 text-blue-600" />
                  Branch Enrollment Trends
                </h2>
                <div className="text-xs text-slate-500">
                  Transfers In: <strong>{analytics.studentAnalytics.transfersIn}</strong> · Out:{" "}
                  <strong>{analytics.studentAnalytics.transfersOut}</strong>
                </div>
              </div>
              <EnrollmentLineChart data={analytics.studentAnalytics.enrollmentTrends} />
            </div>

            <div className="lg:col-span-6 rounded-3xl border border-slate-200/80 bg-white p-5 shadow-xs space-y-4">
              <h2 className="text-sm sm:text-base font-black text-slate-950 flex items-center gap-2">
                <Calendar className="h-4 w-4 text-[#0F766E]" />
                Student Distribution by Class
              </h2>
              <HorizontalComparisonBars
                rows={analytics.studentAnalytics.byClass.map((c) => ({
                  id: c.classId,
                  label: c.className,
                  valueText: `${c.count} students`,
                  pct: (c.count / maxClassCount) * 100,
                  tone: "blue",
                }))}
              />
            </div>
          </section>

          {/* Academic Excellence & Top Achievers (Branch Level) */}
          <AcademicExcellencePanel scope="BRANCH" />

          {/* E. Branch Pending Actions & Recent Activity */}
          <section className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="rounded-3xl border border-slate-200/80 bg-white p-5 shadow-xs space-y-3">
              <h2 className="text-sm sm:text-base font-black text-slate-950 flex items-center gap-2">
                <ShieldAlert className="h-4 w-4 text-amber-600" />
                Branch Pending Actions ({baseData.pendingTransfers} Transfers)
              </h2>
              {analytics.pendingActions.discountRequests.length === 0 &&
              analytics.pendingActions.freeEducationRequests.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50/60 p-6 text-center text-xs text-slate-400">
                  <CheckCircle2 className="h-5 w-5 mx-auto mb-1 text-emerald-500" />
                  No pending branch discount or free-education requests.
                </div>
              ) : (
                <div className="space-y-2">
                  {[...analytics.pendingActions.freeEducationRequests, ...analytics.pendingActions.discountRequests].map((r) => (
                    <div key={r.id} className="rounded-xl border border-amber-200/80 bg-amber-50/40 px-3.5 py-2.5 text-xs">
                      <div className="flex items-center justify-between font-bold text-slate-900">
                        <span>{r.requestType.replace(/_/g, " ")}</span>
                        <span className="text-[10px] text-amber-800">{r.status.replace(/_/g, " ")}</span>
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
                Recent Branch Activity
              </h2>
              {analytics.recentActivity.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50/60 p-6 text-center text-xs text-slate-400">
                  No recent branch activity recorded.
                </div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {analytics.recentActivity.map((ev) => (
                    <div key={ev.id} className="py-2.5 flex items-start justify-between gap-3 text-xs">
                      <div className="min-w-0">
                        <div className="font-bold text-slate-900 truncate">{ev.summary}</div>
                        <div className="text-[11px] text-slate-500">{ev.action.replace(/_/g, " ")}</div>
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
      )}
    </div>
  );
}
