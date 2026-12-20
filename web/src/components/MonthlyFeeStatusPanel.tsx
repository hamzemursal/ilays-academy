import { useEffect, useMemo, useState } from "react";
import { AlertCircle, Calendar, CheckCircle2, ChevronLeft, ChevronRight, RefreshCw, Search, Users } from "lucide-react";
import { api } from "../lib/api";

type HierarchyYear = {
  id: string;
  name: string;
  isCurrent: boolean;
  classes: Array<{
    id: string;
    level: number;
    label: string;
    sections: Array<{ id: string; name: string }>;
  }>;
};

type MonthlyStatusItem = {
  studentId: string;
  enrollmentId: string;
  enrollmentStatus: string;
  studentStatus: string;
  studentName: string;
  permanentId: string;
  rollNumber: number;
  classLabel: string;
  sectionName: string;
  monthlyTuitionCents: number;
  amountPaidCents: number;
  outstandingBalanceCents: number;
  paymentStatus: "PAID" | "PARTIALLY_PAID" | "UNPAID" | "WAIVED" | "FREE_EDUCATION" | "NOT_CHARGED" | "NOT_YET_DUE";
  invoiceId: string | null;
  invoiceNumber: string | null;
};

type MonthlyStatusResponse = {
  academicYear: { id: string; name: string };
  month: string;
  isMonthChargeable: boolean;
  classLabel: string;
  sectionName: string;
  statusCounts: Record<string, number>;
  total: number;
  page: number;
  pageSize: number;
  items: MonthlyStatusItem[];
};

const MONTHS = [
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
];

function usd(cents: number) {
  return `$${((cents ?? 0) / 100).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function statusBadge(status: MonthlyStatusItem["paymentStatus"]) {
  switch (status) {
    case "PAID":
      return { label: "PAID", cls: "bg-emerald-50 text-emerald-700 border-emerald-200" };
    case "PARTIALLY_PAID":
      return { label: "PARTIALLY PAID", cls: "bg-amber-50 text-amber-700 border-amber-200" };
    case "UNPAID":
      return { label: "UNPAID", cls: "bg-rose-50 text-rose-700 border-rose-200" };
    case "WAIVED":
      return { label: "WAIVED", cls: "bg-indigo-50 text-indigo-700 border-indigo-200" };
    case "FREE_EDUCATION":
      return { label: "FREE EDUCATION", cls: "bg-violet-50 text-violet-700 border-violet-200" };
    case "NOT_YET_DUE":
      return { label: "NOT YET DUE", cls: "bg-sky-50 text-sky-700 border-sky-200" };
    case "NOT_CHARGED":
    default:
      return { label: "NOT CHARGED", cls: "bg-slate-100 text-slate-600 border-slate-200" };
  }
}

export function MonthlyFeeStatusPanel({
  onOpenStudent,
  schoolId,
}: {
  onOpenStudent?: (studentId: string, academicYearId: string) => void;
  schoolId?: string;
}) {
  const [years, setYears] = useState<HierarchyYear[]>([]);
  const [academicYearId, setAcademicYearId] = useState("");
  const [month, setMonth] = useState("SEPTEMBER");
  const [classGroupId, setClassGroupId] = useState("");
  const [sectionId, setSectionId] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [data, setData] = useState<MonthlyStatusResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const hq = schoolId ? `?schoolId=${encodeURIComponent(schoolId)}` : "";
    api<{ academicYears: HierarchyYear[] }>(`/api/v1/fees/collection/hierarchy${hq}`)
      .then((res) => {
        setYears(res.academicYears);
        const cur = res.academicYears.find((y) => y.isCurrent) ?? res.academicYears[0];
        if (cur) {
          setAcademicYearId(cur.id);
          const firstClass = cur.classes[0];
          if (firstClass) {
            setClassGroupId(firstClass.id);
            if (firstClass.sections[0]) setSectionId(firstClass.sections[0].id);
          }
        }
      })
      .catch((e) => setError(e instanceof Error ? e.message : "Failed to load academic hierarchy."));
  }, [schoolId]);

  const selectedYear = useMemo(() => years.find((y) => y.id === academicYearId) ?? null, [years, academicYearId]);
  const selectedClass = useMemo(() => selectedYear?.classes.find((c) => c.id === classGroupId) ?? null, [selectedYear, classGroupId]);

  useEffect(() => {
    if (!academicYearId || !month || !classGroupId || !sectionId) return;
    setLoading(true);
    setError("");
    const qs = new URLSearchParams({
      academicYearId,
      month,
      classGroupId,
      sectionId,
      status: statusFilter,
      page: String(page),
      pageSize: "25",
      ...(schoolId ? { schoolId } : {}),
      ...(search.trim() ? { search: search.trim() } : {}),
    });
    api<MonthlyStatusResponse>(`/api/v1/fees/monthly-status?${qs.toString()}`)
      .then(setData)
      .catch((e) => setError(e instanceof Error ? e.message : "Failed to load monthly status."))
      .finally(() => setLoading(false));
  }, [academicYearId, month, classGroupId, sectionId, statusFilter, search, page, schoolId]);

  const totalPages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;

  return (
    <div className="space-y-5">
      <div className="rounded-3xl border border-slate-200/80 bg-white p-5 sm:p-6 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-teal-50 px-3 py-1 text-xs font-bold text-[#0F766E]">
              <Calendar className="h-3.5 w-3.5" /> Monthly Student Fee Status
            </span>
            <h2 className="mt-1.5 text-lg font-extrabold text-slate-900">Section Monthly Payment Tracker</h2>
            <p className="text-xs text-slate-500">
              Filter by Academic Year, Month, Class, and Section to inspect paid, partially paid, unpaid, waived, and exempted students.
            </p>
          </div>
          {data && (
            <span className={`rounded-full border px-3 py-1 text-xs font-bold ${data.isMonthChargeable ? "bg-emerald-50 text-emerald-700 border-emerald-200" : "bg-slate-100 text-slate-600 border-slate-200"}`}>
              {data.month}: {data.isMonthChargeable ? "Chargeable Month" : "Non-Chargeable / Not Configured"}
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <label className="text-xs font-bold text-slate-600">
            1. Academic Year
            <select
              value={academicYearId}
              onChange={(e) => {
                const nextYear = years.find((y) => y.id === e.target.value);
                setAcademicYearId(e.target.value);
                const fc = nextYear?.classes[0];
                setClassGroupId(fc?.id ?? "");
                setSectionId(fc?.sections[0]?.id ?? "");
                setPage(1);
              }}
              className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-800 outline-none focus:border-[#0F766E]"
            >
              {years.map((y) => (
                <option key={y.id} value={y.id}>{y.name}{y.isCurrent ? " (Current)" : ""}</option>
              ))}
            </select>
          </label>

          <label className="text-xs font-bold text-slate-600">
            2. Month
            <select
              value={month}
              onChange={(e) => { setMonth(e.target.value); setPage(1); }}
              className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-800 outline-none focus:border-[#0F766E]"
            >
              {MONTHS.map((m) => (
                <option key={m} value={m}>{m}</option>
              ))}
            </select>
          </label>

          <label className="text-xs font-bold text-slate-600">
            3. Class
            <select
              value={classGroupId}
              onChange={(e) => {
                const fc = selectedYear?.classes.find((c) => c.id === e.target.value);
                setClassGroupId(e.target.value);
                setSectionId(fc?.sections[0]?.id ?? "");
                setPage(1);
              }}
              className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-800 outline-none focus:border-[#0F766E]"
            >
              {(selectedYear?.classes ?? []).map((c) => (
                <option key={c.id} value={c.id}>{c.label}</option>
              ))}
            </select>
          </label>

          <label className="text-xs font-bold text-slate-600">
            4. Section
            <select
              value={sectionId}
              onChange={(e) => { setSectionId(e.target.value); setPage(1); }}
              className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-800 outline-none focus:border-[#0F766E]"
            >
              {(selectedClass?.sections ?? []).map((s) => (
                <option key={s.id} value={s.id}>Section {s.name}</option>
              ))}
            </select>
          </label>

          <label className="text-xs font-bold text-slate-600">
            Status Filter
            <select
              value={statusFilter}
              onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }}
              className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-800 outline-none focus:border-[#0F766E]"
            >
              <option value="ALL">All Statuses</option>
              <option value="PAID">Paid</option>
              <option value="PARTIALLY_PAID">Partially Paid</option>
              <option value="UNPAID">Unpaid</option>
              <option value="WAIVED">Waived</option>
              <option value="FREE_EDUCATION">Free Education</option>
              <option value="NOT_CHARGED">Not Charged</option>
              <option value="NOT_YET_DUE">Not Yet Due</option>
            </select>
          </label>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="relative flex-1 min-w-[220px] max-w-md">
            <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => { setSearch(e.target.value); setPage(1); }}
              placeholder="Search student name or Permanent ID..."
              className="w-full rounded-xl border border-slate-200 pl-9 pr-3 py-2 text-xs outline-none focus:border-[#0F766E]"
            />
          </div>
          {data && (
            <div className="flex flex-wrap gap-1.5 text-[11px] font-bold">
              <span className="rounded-lg bg-emerald-50 text-emerald-700 px-2.5 py-1">Paid: {data.statusCounts.PAID ?? 0}</span>
              <span className="rounded-lg bg-amber-50 text-amber-700 px-2.5 py-1">Partial: {data.statusCounts.PARTIALLY_PAID ?? 0}</span>
              <span className="rounded-lg bg-rose-50 text-rose-700 px-2.5 py-1">Unpaid: {data.statusCounts.UNPAID ?? 0}</span>
              <span className="rounded-lg bg-indigo-50 text-indigo-700 px-2.5 py-1">Waived/Free: {(data.statusCounts.WAIVED ?? 0) + (data.statusCounts.FREE_EDUCATION ?? 0)}</span>
              <span className="rounded-lg bg-slate-100 text-slate-600 px-2.5 py-1">Not Charged: {data.statusCounts.NOT_CHARGED ?? 0}</span>
            </div>
          )}
        </div>
      </div>

      {error && (
        <div className="flex items-center gap-2 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-800">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <div className="rounded-3xl border border-slate-200/80 bg-white shadow-xs overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between">
          <span className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
            <Users className="h-4 w-4 text-[#0F766E]" />
            {data ? `${data.classLabel} · Section ${data.sectionName} · ${data.month} (${data.total} students)` : "Student Monthly Fee List"}
          </span>
          {loading && <RefreshCw className="h-4 w-4 animate-spin text-[#0F766E]" />}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-[11px] font-bold uppercase text-slate-500 border-b border-slate-100">
              <tr>
                <th className="px-4 py-3">Roll #</th>
                <th className="px-4 py-3">Student Name</th>
                <th className="px-4 py-3">Permanent ID</th>
                <th className="px-4 py-3">Class &amp; Section</th>
                <th className="px-4 py-3 text-right">Monthly Tuition</th>
                <th className="px-4 py-3 text-right">Amount Paid</th>
                <th className="px-4 py-3 text-right">Outstanding</th>
                <th className="px-4 py-3 text-center">Payment Status</th>
                {onOpenStudent && <th className="px-4 py-3 text-right">Action</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {!loading && (!data || data.items.length === 0) ? (
                <tr>
                  <td colSpan={onOpenStudent ? 9 : 8} className="px-4 py-8 text-center text-slate-400">
                    No students match the selected Academic Year, Month, Class, and Section filters.
                  </td>
                </tr>
              ) : (
                (data?.items ?? []).map((row) => {
                  const badge = statusBadge(row.paymentStatus);
                  return (
                    <tr key={row.enrollmentId} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3 font-mono text-slate-500">#{row.rollNumber}</td>
                      <td className="px-4 py-3">
                        <div className="font-bold text-slate-900">{row.studentName}</div>
                        {row.enrollmentStatus !== "ACTIVE" && (
                          <span className="inline-block mt-0.5 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-600">
                            {row.enrollmentStatus}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 font-mono text-slate-600">{row.permanentId}</td>
                      <td className="px-4 py-3 text-slate-600">{row.classLabel} · Sec {row.sectionName}</td>
                      <td className="px-4 py-3 text-right font-semibold text-slate-800">{usd(row.monthlyTuitionCents)}</td>
                      <td className="px-4 py-3 text-right font-bold text-emerald-700">{usd(row.amountPaidCents)}</td>
                      <td className={`px-4 py-3 text-right font-bold ${row.outstandingBalanceCents > 0 ? "text-rose-600" : "text-slate-700"}`}>
                        {usd(row.outstandingBalanceCents)}
                      </td>
                      <td className="px-4 py-3 text-center">
                        <span className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10px] font-extrabold ${badge.cls}`}>
                          {row.paymentStatus === "PAID" && <CheckCircle2 className="h-3 w-3" />}
                          {badge.label}
                        </span>
                      </td>
                      {onOpenStudent && (
                        <td className="px-4 py-3 text-right">
                          <button
                            type="button"
                            onClick={() => onOpenStudent(row.studentId, academicYearId)}
                            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-bold text-[#0F766E] hover:bg-teal-50 cursor-pointer"
                          >
                            View Profile
                          </button>
                        </td>
                      )}
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {data && totalPages > 1 && (
          <div className="px-5 py-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-600">
            <span>Page {page} of {totalPages}</span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 font-semibold disabled:opacity-40 cursor-pointer"
              >
                <ChevronLeft className="h-3.5 w-3.5" /> Prev
              </button>
              <button
                type="button"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 font-semibold disabled:opacity-40 cursor-pointer"
              >
                Next <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
