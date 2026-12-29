import { useEffect, useState, type ReactNode } from "react";
import {
  X,
  Users,
  CheckCircle2,
  XCircle,
  Clock,
  ShieldAlert,
  BarChart3,
  TrendingUp,
  Calendar,
  CalendarDays,
  Filter,
  Search,
  ChevronLeft,
  ChevronRight,
  Eye,
  Sun,
  CloudSun,
  School,
  GraduationCap,
  Layers,
  CalendarRange,
  ClipboardCheck,
  FileSpreadsheet,
  Check,
  History,
  FileText,
} from "lucide-react";
import { api } from "../lib/api";
import { AttendancePage } from "./AttendancePage";

type Dashboard = {
  school: { id: string; name: string };
  filters: { from: string; to: string; academicYearId: string; classId: string; sectionId: string };
  years: Array<{ id: string; name: string; isCurrent: boolean; startDate?: string; endDate?: string }>;
  classes: Array<{ id: string; label: string; sections: Array<{ id: string; name: string }> }>;
  summary: {
    students: number;
    present: number;
    absent: number;
    late: number;
    excused: number;
    recorded: number;
    presentPercent: number;
    absentPercent: number;
    latePercent: number;
    excusedPercent: number;
  };
  trend: Array<{ date: string; present: number; absent: number; late: number; excused: number }>;
  reasons: Array<{ label: string; value: number }>;
  page: number;
  pages: number;
  students: StudentRow[];
  pageRows: StudentRow[];
};

type StudentRow = {
  enrollmentId: string;
  sectionId: string;
  permanentId: string;
  rollNumber: number;
  name: string;
  level: string;
  section: string;
  present: number;
  absent: number;
  late: number;
  excused: number;
  recorded: number;
  percent: number | null;
  status: string;
  reason: string;
};

type Excused = {
  id: string;
  date: string;
  session: string;
  status: string;
  note: string;
  createdAt: string;
  updatedAt: string;
  student: string;
  permanentId: string;
  level: string;
  section: string;
  teacher: string;
};

type DayRow = {
  enrollmentId: string;
  permanentId: string;
  rollNumber: number;
  student: string;
  status: string | null;
  note: string;
};

const attendanceTabs = ["Take attendance", "Students", "Daily Records"] as const;
const reportTabs = ["Monthly report"] as const;
type AttendanceTab = (typeof attendanceTabs)[number] | (typeof reportTabs)[number] | "Excused Students";

export function SchoolAttendanceDashboard() {
  const [data, setData] = useState<Dashboard | null>(null);
  const [yearId, setYearId] = useState("");
  const [classId, setClassId] = useState("");
  const [sectionId, setSectionId] = useState("");
  const [month, setMonth] = useState(new Date().toISOString().slice(0, 7));
  const [periodMode, setPeriodMode] = useState<"month" | "week" | "year" | "custom">("month");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("ALL");
  const [page, setPage] = useState(1);
  const [tab, setTab] = useState<AttendanceTab>("Take attendance");
  const [session, setSession] = useState<"MORNING" | "AFTERNOON">("MORNING");
  const [dailyDate, setDailyDate] = useState(new Date().toISOString().slice(0, 10));
  const [daily, setDaily] = useState<DayRow[]>([]);
  const [excused, setExcused] = useState<Excused[]>([]);
  const [history, setHistory] = useState<Array<{ date: string; session: string; status: string; note: string }>>([]);
  const [historyName, setHistoryName] = useState("");
  const [correctTarget, setCorrectTarget] = useState<Excused | null>(null);
  const [correctStatus, setCorrectStatus] = useState<"PRESENT" | "ABSENT" | "LATE" | "EXCUSED">("EXCUSED");
  const [correctNote, setCorrectNote] = useState("");
  const [correctBusy, setCorrectBusy] = useState(false);
  const [correctError, setCorrectError] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  const query = new URLSearchParams({
    academicYearId: yearId,
    classId,
    sectionId,
    month,
    from,
    to,
    q,
    status,
    page: String(page),
  });

  useEffect(() => {
    setLoading(true);
    api<Dashboard>(`/api/v1/attendance/dashboard?${query.toString()}`)
      .then((next) => {
        setData(next);
        if (!yearId) setYearId(next.filters.academicYearId);
        if (!from) setFrom(next.filters.from);
        if (!to) setTo(next.filters.to);
      })
      .catch((caught: unknown) => setError(caught instanceof Error ? caught.message : "Could not load attendance."))
      .finally(() => setLoading(false));
  }, [yearId, classId, sectionId, month, from, to, q, status, page]);

  useEffect(() => {
    if (tab !== "Daily Records" || !sectionId || !dailyDate) return;
    api<{ rows: DayRow[] }>(`/api/v1/attendance-sheet?sectionId=${sectionId}&date=${dailyDate}&session=${session}`)
      .then((sheet) => setDaily(sheet.rows))
      .catch((caught: unknown) => setError(caught instanceof Error ? caught.message : "Could not load the day."));
  }, [tab, sectionId, dailyDate, session]);

  const showExcused = Boolean(sectionId && (data?.summary.excused ?? 0) > 0);

  useEffect(() => {
    if (tab === "Excused Students" && !showExcused) setTab("Take attendance");
  }, [tab, showExcused]);

  useEffect(() => {
    if (tab !== "Excused Students" || !sectionId) return;
    const params = new URLSearchParams({ from: data?.filters.from ?? from, to: data?.filters.to ?? to, sectionId });
    api<Excused[]>(`/api/v1/attendance/excused?${params.toString()}`)
      .then(setExcused)
      .catch((caught: unknown) => setError(caught instanceof Error ? caught.message : "Could not load excused students."));
  }, [tab, sectionId, data?.filters.from, data?.filters.to]);

  const selectedClass = data?.classes.find((item) => item.id === classId);

  function correct(row: Excused) {
    setCorrectTarget(row);
    setCorrectStatus((row.status as "PRESENT" | "ABSENT" | "LATE" | "EXCUSED") || "EXCUSED");
    setCorrectNote(row.note || "");
    setCorrectError("");
  }

  async function saveCorrection(e: React.FormEvent) {
    e.preventDefault();
    if (!correctTarget) return;
    setCorrectBusy(true);
    setCorrectError("");
    try {
      await api(`/api/v1/attendance-records/${correctTarget.id}`, {
        method: "PATCH",
        body: JSON.stringify({ status: correctStatus, note: correctStatus === "EXCUSED" ? correctNote.trim() : "" }),
      });
      const params = new URLSearchParams({ from: data?.filters.from ?? from, to: data?.filters.to ?? to, sectionId });
      setExcused(await api<Excused[]>(`/api/v1/attendance/excused?${params.toString()}`));
      setCorrectTarget(null);
    } catch (caught) {
      setCorrectError(caught instanceof Error ? caught.message : "Could not update attendance.");
    } finally {
      setCorrectBusy(false);
    }
  }

  async function viewHistory(row: StudentRow) {
    const rows = await api<Array<{ days: Array<{ date: string; session: string; status: string; note: string }> }>>(`/api/v1/attendance-month?sectionId=${row.sectionId}&month=${month || data?.filters.from.slice(0, 7)}&enrollmentId=${row.enrollmentId}`);
    setHistoryName(row.name);
    setHistory(rows[0]?.days ?? []);
  }

  return (
    <div className="space-y-6">
      {/* 1. Global Filter Bar */}
      <div className="rounded-3xl border border-slate-200/90 bg-white p-4 sm:p-5 shadow-xs">
        {/* Academic filters */}
        <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
          <label className="text-xs font-bold text-slate-600 min-w-0">
            <span className="flex items-center gap-1.5 mb-1.5">
              <School className="h-3.5 w-3.5 text-blue-600" />
              School
            </span>
            <input
              className="w-full min-w-0 rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-sm font-semibold text-slate-800"
              value={data?.school.name ?? ""}
              readOnly
            />
          </label>

          <label className="text-xs font-bold text-slate-600 min-w-0">
            <span className="flex items-center gap-1.5 mb-1.5">
              <GraduationCap className="h-3.5 w-3.5 text-blue-600" />
              Class / Form
            </span>
            <select
              className="w-full min-w-0 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-800 focus:border-blue-500 focus:ring-2 focus:ring-blue-100 transition-all cursor-pointer"
              value={classId}
              onChange={(event) => { setClassId(event.target.value); setSectionId(""); setPage(1); }}
            >
              <option value="">Choose class</option>
              {data?.classes.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
            </select>
          </label>

          <label className="text-xs font-bold text-slate-600 min-w-0">
            <span className="flex items-center gap-1.5 mb-1.5">
              <Layers className="h-3.5 w-3.5 text-blue-600" />
              Section
            </span>
            <select
              className="w-full min-w-0 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-800 focus:border-blue-500 focus:ring-2 focus:ring-blue-100 transition-all cursor-pointer disabled:bg-slate-50 disabled:text-slate-400"
              value={sectionId}
              disabled={!classId}
              onChange={(event) => { setSectionId(event.target.value); setPage(1); }}
            >
              <option value="">Choose section</option>
              {selectedClass?.sections.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
            </select>
          </label>

          <label className="text-xs font-bold text-slate-600 min-w-0">
            <span className="flex items-center gap-1.5 mb-1.5">
              <CalendarDays className="h-3.5 w-3.5 text-blue-600" />
              Academic Year
            </span>
            <select
              className="w-full min-w-0 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-800 focus:border-blue-500 focus:ring-2 focus:ring-blue-100 transition-all cursor-pointer"
              value={yearId}
              onChange={(event) => { setYearId(event.target.value); setClassId(""); setSectionId(""); setPage(1); }}
            >
              {data?.years.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
            </select>
          </label>
        </div>

        {/* Period & Date filters (shown for Students, Daily Records, and Reports) */}
        {tab !== "Take attendance" && (
          <div className="flex flex-col gap-3 border-t border-slate-100 pt-3.5 mt-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 text-xs font-bold text-slate-600">
                <CalendarRange className="h-3.5 w-3.5 text-blue-600" />
                Period Filter
              </span>
              <div className="inline-flex flex-wrap rounded-xl border border-slate-200 bg-slate-100/80 p-1">
                {(
                  [
                    { id: "month", label: "Monthly" },
                    { id: "week", label: "Last 7 Days" },
                    { id: "year", label: "Full Year" },
                    { id: "custom", label: "Custom Range" },
                  ] as const
                ).map((mode) => (
                  <button
                    key={mode.id}
                    type="button"
                    onClick={() => {
                      setPeriodMode(mode.id);
                      setPage(1);
                      const now = new Date();
                      const today = now.toISOString().slice(0, 10);
                      if (mode.id === "month") {
                        const m = month || now.toISOString().slice(0, 7);
                        setMonth(m);
                        setFrom("");
                        setTo("");
                      } else if (mode.id === "week") {
                        const start = new Date(now.getTime() - 6 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
                        setMonth("");
                        setFrom(start);
                        setTo(today);
                      } else if (mode.id === "year") {
                        const yr = data?.years.find((y) => y.id === yearId);
                        if (yr?.startDate && yr?.endDate) {
                          setMonth("");
                          setFrom(yr.startDate.slice(0, 10));
                          setTo(yr.endDate.slice(0, 10));
                        }
                      }
                    }}
                    className={`rounded-lg px-3 py-1.5 text-xs font-bold transition cursor-pointer ${
                      periodMode === mode.id
                        ? "bg-white text-blue-700 shadow-2xs"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    {mode.label}
                  </button>
                ))}
              </div>
            </div>

            {periodMode === "month" && (
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                <label className="text-xs font-bold text-slate-600 min-w-0">
                  <span className="flex items-center gap-1.5 mb-1.5">
                    <Calendar className="h-3.5 w-3.5 text-blue-600" />
                    Select Month
                  </span>
                  <input
                    className="w-full min-w-0 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-800 focus:border-blue-500 focus:ring-2 focus:ring-blue-100 transition-all cursor-pointer"
                    type="month"
                    value={month}
                    onChange={(event) => {
                      setMonth(event.target.value);
                      setFrom("");
                      setTo("");
                      setPage(1);
                    }}
                  />
                </label>
              </div>
            )}

            {periodMode === "custom" && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-xl">
                <label className="text-xs font-bold text-slate-600">
                  <span className="block mb-1.5">From Date</span>
                  <input
                    className="w-full min-w-0 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs sm:text-sm font-semibold text-slate-800 focus:border-blue-500 focus:ring-2 focus:ring-blue-100 transition-all cursor-pointer"
                    type="date"
                    value={from}
                    onChange={(event) => {
                      setFrom(event.target.value);
                      setMonth("");
                      setPage(1);
                    }}
                  />
                </label>
                <label className="text-xs font-bold text-slate-600">
                  <span className="block mb-1.5">To Date</span>
                  <input
                    className="w-full min-w-0 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs sm:text-sm font-semibold text-slate-800 focus:border-blue-500 focus:ring-2 focus:ring-blue-100 transition-all cursor-pointer"
                    type="date"
                    value={to}
                    onChange={(event) => {
                      setTo(event.target.value);
                      setMonth("");
                      setPage(1);
                    }}
                  />
                </label>
              </div>
            )}

            {(periodMode === "week" || periodMode === "year") && (
              <div className="rounded-xl bg-blue-50/70 border border-blue-100 px-3.5 py-2 text-xs font-semibold text-blue-900">
                Active Range: <strong>{from || data?.filters.from}</strong> to <strong>{to || data?.filters.to}</strong>
              </div>
            )}
          </div>
        )}
      </div>

      {loading ? (
        <div className="flex items-center gap-2 p-3 text-sm text-slate-500 font-medium">
          <span className="h-4 w-4 animate-spin rounded-full border-2 border-blue-600 border-t-transparent" />
          Loading attendance data...
        </div>
      ) : null}
      {error ? <p className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-700">{error}</p> : null}

      {data ? (
        <>
          {/* 2. Overview Stats & Charts (When Section is Selected) */}
          {tab !== "Take attendance" && sectionId ? (
            <section className="space-y-4">
              {/* Stat Cards */}
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
                <Card
                  label="Total Students"
                  value={data.summary.students}
                  detail="Enrolled in the filter"
                  tone="text-slate-900"
                  icon={Users}
                  badgeTone="bg-blue-50 text-blue-600 ring-1 ring-blue-100"
                  borderTone="border-slate-200/90"
                />
                <Card
                  label="Present"
                  value={data.summary.present}
                  detail={`${data.summary.presentPercent}% of recorded`}
                  tone="text-emerald-700"
                  icon={CheckCircle2}
                  badgeTone="bg-emerald-50 text-emerald-600 ring-1 ring-emerald-100"
                  borderTone="border-emerald-200/70"
                />
                <Card
                  label="Absent"
                  value={data.summary.absent}
                  detail={`${data.summary.absentPercent}% of recorded`}
                  tone="text-rose-700"
                  icon={XCircle}
                  badgeTone="bg-rose-50 text-rose-600 ring-1 ring-rose-100"
                  borderTone="border-rose-200/70"
                />
                <Card
                  label="Late"
                  value={data.summary.late}
                  detail={`${data.summary.latePercent}% of recorded`}
                  tone="text-amber-700"
                  icon={Clock}
                  badgeTone="bg-amber-50 text-amber-600 ring-1 ring-amber-100"
                  borderTone="border-amber-200/70"
                />
                <Card
                  label="Excused"
                  value={data.summary.excused}
                  detail={`${data.summary.excusedPercent}% of recorded`}
                  tone="text-violet-700"
                  icon={ShieldAlert}
                  badgeTone="bg-violet-50 text-violet-600 ring-1 ring-violet-100"
                  borderTone="border-violet-200/70"
                />
              </div>

              {/* Analytics Charts */}
              <div className="grid gap-4 lg:grid-cols-3">
                <Chart title="Attendance trend" icon={TrendingUp}>
                  {data.trend.length ? (
                    data.trend.map((row) => {
                      const total = row.present + row.absent + row.late + row.excused;
                      const peak = Math.max(1, ...data.trend.map((item) => item.present + item.absent + item.late + item.excused));
                      return (
                        <div key={row.date} className="flex items-center gap-2.5 text-xs">
                          <span className="w-12 shrink-0 font-mono text-slate-500 font-semibold">{row.date.slice(5)}</span>
                          <span className="h-2.5 min-w-0 flex-1 overflow-hidden rounded-full bg-slate-100">
                            <span
                              className="block h-2.5 rounded-full bg-emerald-500 transition-all duration-300"
                              style={{ width: `${(total / peak) * 100}%` }}
                            />
                          </span>
                          <span className="w-8 shrink-0 text-right font-bold text-slate-700">{total}</span>
                        </div>
                      );
                    })
                  ) : (
                    <Empty />
                  )}
                </Chart>

                <Chart title="Attendance distribution" icon={BarChart3}>
                  <Bar label="Present" value={data.summary.present} total={data.summary.recorded} color="bg-emerald-500" />
                  <Bar label="Absent" value={data.summary.absent} total={data.summary.recorded} color="bg-rose-500" />
                  <Bar label="Late" value={data.summary.late} total={data.summary.recorded} color="bg-amber-500" />
                  <Bar label="Excused" value={data.summary.excused} total={data.summary.recorded} color="bg-violet-500" />
                  {!data.summary.recorded ? <Empty /> : null}
                </Chart>

                <Chart title="Excused reasons" icon={ShieldAlert}>
                  {data.reasons.length ? (
                    data.reasons.map((row) => (
                      <Bar key={row.label} label={row.label} value={row.value} total={data.summary.excused || 1} color="bg-violet-500" />
                    ))
                  ) : (
                    <Empty />
                  )}
                </Chart>
              </div>
            </section>
          ) : tab !== "Take attendance" ? (
            <div className="rounded-3xl border border-dashed border-slate-300 bg-white px-6 py-10 text-center shadow-xs">
              <div className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-blue-50 text-blue-600 mb-3">
                <Layers className="h-6 w-6" />
              </div>
              <p className="text-base font-bold text-slate-800">Select Class and Section</p>
              <p className="mt-1 text-sm text-slate-500 max-w-md mx-auto">
                Choose the academic year, Class / Form, and Section from the top filter bar. Each section shows its own attendance records.
              </p>
            </div>
          ) : null}

          {/* 3. Modern Segmented Tab Bar */}
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-slate-200/90 pb-3">
            <div className="inline-flex flex-wrap items-center rounded-2xl border border-slate-200 bg-slate-100/80 p-1 shadow-2xs">
              {attendanceTabs.map((item) => {
                const active = tab === item;
                return (
                  <button
                    key={item}
                    type="button"
                    className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs sm:text-sm font-bold transition-all cursor-pointer ${
                      active
                        ? "bg-blue-600 text-white shadow-sm"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                    onClick={() => setTab(item)}
                  >
                    {item === "Take attendance" ? <ClipboardCheck className="h-4 w-4" /> : null}
                    {item === "Students" ? <Users className="h-4 w-4" /> : null}
                    {item === "Daily Records" ? <CalendarDays className="h-4 w-4" /> : null}
                    {item}
                    {item === "Daily Records" && sectionId && daily.length > 0 ? (
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          active ? "bg-blue-700 text-white" : "bg-white text-slate-700 shadow-2xs"
                        }`}
                      >
                        {daily.length}
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </div>

            <div className="inline-flex flex-wrap items-center rounded-2xl border border-slate-200 bg-slate-100/80 p-1 shadow-2xs">
              {reportTabs.map((item) => {
                const active = tab === item;
                return (
                  <button
                    key={item}
                    type="button"
                    className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs sm:text-sm font-bold transition-all cursor-pointer ${
                      active
                        ? "bg-blue-600 text-white shadow-sm"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                    onClick={() => setTab(item)}
                  >
                    <FileSpreadsheet className="h-4 w-4" />
                    {item}
                  </button>
                );
              })}
              {showExcused ? (
                <button
                  type="button"
                  className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs sm:text-sm font-bold transition-all cursor-pointer ${
                    tab === "Excused Students"
                      ? "bg-violet-600 text-white shadow-sm"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                  onClick={() => setTab("Excused Students")}
                >
                  <ShieldAlert className="h-4 w-4" />
                  Excused Students
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                      tab === "Excused Students" ? "bg-violet-700 text-white" : "bg-white text-violet-700 shadow-2xs"
                    }`}
                  >
                    {data?.summary.excused ?? excused.length}
                  </span>
                </button>
              ) : null}
            </div>
          </div>

          {/* TAB 1: Take attendance */}
          {tab === "Take attendance" ? <AttendancePage adminMode lockView /> : null}

          {/* TAB 4: Monthly report */}
          {tab === "Monthly report" ? (
            <AttendancePage adminMode lockView initialView="month" filterYearId={yearId} filterClassId={classId} filterSectionId={sectionId} />
          ) : null}

          {/* TAB 2: Students List & Analysis */}
          {tab === "Students" && sectionId ? (
            <div className="rounded-3xl border border-slate-200/90 bg-white shadow-xs overflow-hidden">
              {/* Filter controls */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 p-4">
                <div className="flex flex-wrap items-center gap-3 flex-1">
                  <div className="relative min-w-[240px] flex-1 max-w-sm">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input
                      className="w-full rounded-xl border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm font-medium focus:border-blue-500 focus:ring-2 focus:ring-blue-100 transition-all"
                      placeholder="Search name, ID, or roll..."
                      value={q}
                      onChange={(event) => { setQ(event.target.value); setPage(1); }}
                    />
                  </div>

                  <div className="relative">
                    <select
                      className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-700 focus:border-blue-500 focus:ring-2 focus:ring-blue-100 transition-all cursor-pointer"
                      value={status}
                      onChange={(event) => { setStatus(event.target.value); setPage(1); }}
                    >
                      <option value="ALL">All statuses</option>
                      <option value="Good">Good (High)</option>
                      <option value="Fair">Fair (Medium)</option>
                      <option value="Low">Low (Action needed)</option>
                      <option value="No records">No records</option>
                    </select>
                  </div>
                </div>

                <span className="text-xs font-bold text-slate-500 bg-slate-100 px-3 py-1.5 rounded-xl">
                  {data.students.length} students enrolled
                </span>
              </div>

              {/* Desktop Students Table */}
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-100 bg-slate-50/80 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                      <th className="px-4 py-3">Roll</th>
                      <th className="px-3 py-3">Student</th>
                      <th className="px-3 py-3">Class / Sec</th>
                      <th className="px-2 py-3 text-center text-emerald-700">P</th>
                      <th className="px-2 py-3 text-center text-rose-700">A</th>
                      <th className="px-2 py-3 text-center text-amber-700">L</th>
                      <th className="px-2 py-3 text-center text-violet-700">E</th>
                      <th className="px-3 py-3 text-center">Rate</th>
                      <th className="px-3 py-3">Status</th>
                      <th className="px-4 py-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.pageRows.map((row) => (
                      <tr key={row.enrollmentId} className="hover:bg-blue-50/30 transition-colors">
                        <td className="px-4 py-3">
                          <span className="text-xs font-bold text-slate-700 bg-slate-100 px-2 py-0.5 rounded-lg">
                            #{String(row.rollNumber).padStart(2, "0")}
                          </span>
                        </td>
                        <td className="px-3 py-3">
                          <div className="flex items-center gap-2.5">
                            <span className="grid h-8 w-8 place-items-center rounded-full bg-blue-100 text-blue-700 font-bold text-xs shrink-0">
                              {row.name.charAt(0).toUpperCase()}
                            </span>
                            <div className="min-w-0">
                              <span className="block font-bold text-slate-900 truncate max-w-[180px]">{row.name}</span>
                              <span className="font-mono text-[10px] font-bold text-blue-700">
                                {row.permanentId}
                              </span>
                            </div>
                          </div>
                        </td>
                        <td className="px-3 py-3 text-xs font-medium text-slate-600 whitespace-nowrap">
                          {row.level} · {row.section}
                        </td>
                        <td className="px-2 py-3 text-center">
                          <span className="inline-flex items-center justify-center min-w-[26px] h-6 rounded-md bg-emerald-50 px-1.5 text-xs font-extrabold text-emerald-700 ring-1 ring-emerald-600/20">
                            {row.present}
                          </span>
                        </td>
                        <td className="px-2 py-3 text-center">
                          <span className="inline-flex items-center justify-center min-w-[26px] h-6 rounded-md bg-rose-50 px-1.5 text-xs font-extrabold text-rose-700 ring-1 ring-rose-600/20">
                            {row.absent}
                          </span>
                        </td>
                        <td className="px-2 py-3 text-center">
                          <span className="inline-flex items-center justify-center min-w-[26px] h-6 rounded-md bg-amber-50 px-1.5 text-xs font-extrabold text-amber-700 ring-1 ring-amber-600/20">
                            {row.late}
                          </span>
                        </td>
                        <td className="px-2 py-3 text-center">
                          <span className="inline-flex items-center justify-center min-w-[26px] h-6 rounded-md bg-violet-50 px-1.5 text-xs font-extrabold text-violet-700 ring-1 ring-violet-600/20">
                            {row.excused}
                          </span>
                        </td>
                        <td className="px-3 py-3 text-center">
                          <span
                            className={`inline-block font-extrabold text-xs px-2 py-0.5 rounded-lg ${
                              row.percent != null && row.percent >= 80
                                ? "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-600/20"
                                : row.percent != null && row.percent >= 60
                                  ? "bg-amber-50 text-amber-700 ring-1 ring-amber-600/20"
                                  : "bg-slate-100 text-slate-700"
                            }`}
                          >
                            {row.percent == null ? "—" : `${row.percent}%`}
                          </span>
                        </td>
                        <td className="px-3 py-3">
                          <RatePill status={row.status} />
                        </td>
                        <td className="px-4 py-3 text-right">
                          <button
                            type="button"
                            className="inline-flex items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50/60 px-3 py-1.5 text-xs font-bold text-blue-700 hover:bg-blue-100 transition-colors cursor-pointer"
                            onClick={() => void viewHistory(row)}
                          >
                            <Eye className="h-3.5 w-3.5" />
                            View
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {!data.pageRows.length ? <Empty /> : null}

              {/* Pagination */}
              <div className="flex items-center justify-between border-t border-slate-100 px-4 py-3 text-sm">
                <span className="text-xs font-medium text-slate-500">
                  Page <strong className="text-slate-900">{data.page}</strong> of <strong className="text-slate-900">{data.pages}</strong>
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    className="inline-flex items-center gap-1 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-bold text-slate-700 disabled:opacity-40 hover:bg-slate-50 transition-colors cursor-pointer"
                    disabled={page <= 1}
                    onClick={() => setPage((current) => current - 1)}
                  >
                    <ChevronLeft className="h-3.5 w-3.5" />
                    Previous
                  </button>
                  <button
                    type="button"
                    className="inline-flex items-center gap-1 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-bold text-slate-700 disabled:opacity-40 hover:bg-slate-50 transition-colors cursor-pointer"
                    disabled={page >= data.pages}
                    onClick={() => setPage((current) => current + 1)}
                  >
                    Next
                    <ChevronRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </div>
          ) : null}

          {/* TAB 3: Daily Records */}
          {tab === "Daily Records" && !sectionId ? (
            <div className="rounded-3xl border border-dashed border-slate-300 bg-white px-6 py-10 text-center shadow-xs">
              <div className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-blue-50 text-blue-600 mb-3">
                <CalendarDays className="h-6 w-6" />
              </div>
              <p className="text-base font-bold text-slate-800">Select Section for Daily Records</p>
              <p className="mt-1 text-sm text-slate-500 max-w-md mx-auto">
                Choose one section from the top filters to view and inspect that day's attendance records.
              </p>
            </div>
          ) : null}

          {tab === "Daily Records" && sectionId ? (
            <div className="rounded-3xl border border-slate-200/90 bg-white shadow-xs overflow-hidden">
              {/* Header with Title and Session Switcher */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
                <div className="flex items-center gap-3">
                  <span className="grid h-10 w-10 place-items-center rounded-2xl bg-blue-50 text-blue-600 ring-1 ring-blue-100">
                    <CalendarDays className="h-5 w-5" />
                  </span>
                  <div>
                    <h3 className="text-base font-bold text-slate-950">Daily records</h3>
                    <p className="text-xs font-semibold text-slate-500">
                      {formatDay(dailyDate)} · <span className="text-blue-600">{sessionLabel(session)} Session</span>
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="date"
                    value={dailyDate}
                    max={new Date().toISOString().slice(0, 10)}
                    onChange={(e) => setDailyDate(e.target.value)}
                    className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-800 outline-none focus:border-blue-500 cursor-pointer"
                  />
                  <div className="inline-flex items-center rounded-2xl border border-slate-200 bg-slate-100/80 p-1 shadow-2xs">
                  <button
                    type="button"
                    className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs sm:text-sm font-bold transition-all cursor-pointer ${
                      session === "MORNING"
                        ? "bg-white text-slate-950 shadow-sm"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                    onClick={() => setSession("MORNING")}
                  >
                    <Sun className="h-4 w-4 text-amber-500" />
                    Morning
                  </button>
                  <button
                    type="button"
                    className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs sm:text-sm font-bold transition-all cursor-pointer ${
                      session === "AFTERNOON"
                        ? "bg-white text-slate-950 shadow-sm"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                    onClick={() => setSession("AFTERNOON")}
                  >
                    <CloudSun className="h-4 w-4 text-blue-500" />
                    Afternoon
                  </button>
                </div>
                </div>
              </div>

              {/* Mobile cards view */}
              <div className="space-y-3 p-4 md:hidden">
                {daily.map((row) => (
                  <article key={row.enrollmentId} className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-xs">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="font-bold text-slate-950">{row.student}</p>
                        <p className="font-mono text-xs text-blue-700 font-semibold">{row.permanentId}</p>
                      </div>
                      <span className="rounded-xl bg-slate-100 px-2.5 py-1 text-xs font-bold text-slate-700">
                        Roll #{String(row.rollNumber).padStart(2, "0")}
                      </span>
                    </div>
                    <div className="mt-3 flex items-center justify-between gap-3 border-t border-slate-100 pt-3">
                      <MarkPill status={row.status} />
                      <p className="text-xs text-slate-500 italic">{row.note || "No notes"}</p>
                    </div>
                  </article>
                ))}
              </div>

              {/* Desktop table view */}
              <div className="hidden overflow-x-auto md:block">
                <table className="w-full min-w-[760px] text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-100 bg-slate-50/80 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                      <th className="px-4 py-3.5">#</th>
                      <th className="px-4 py-3.5">Student ID</th>
                      <th className="px-4 py-3.5">Student Name</th>
                      <th className="px-4 py-3.5">Roll No</th>
                      <th className="px-4 py-3.5">Status</th>
                      <th className="px-4 py-3.5">Note</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {daily.map((row, index) => (
                      <tr key={row.enrollmentId} className="hover:bg-blue-50/30 transition-colors">
                        <td className="px-4 py-3.5 font-mono text-xs text-slate-400">{index + 1}</td>
                        <td className="px-4 py-3.5">
                          <span className="font-mono text-xs font-bold text-blue-700 bg-blue-50 px-2 py-0.5 rounded-lg border border-blue-100">
                            {row.permanentId}
                          </span>
                        </td>
                        <td className="px-4 py-3.5">
                          <div className="flex items-center gap-2.5">
                            <span className="grid h-8 w-8 place-items-center rounded-full bg-blue-100 text-blue-700 font-bold text-xs shrink-0">
                              {row.student.charAt(0).toUpperCase()}
                            </span>
                            <span className="font-bold text-slate-900">{row.student}</span>
                          </div>
                        </td>
                        <td className="px-4 py-3.5">
                          <span className="text-xs font-bold text-slate-600 bg-slate-100 px-2 py-0.5 rounded-lg">
                            #{String(row.rollNumber).padStart(2, "0")}
                          </span>
                        </td>
                        <td className="px-4 py-3.5">
                          <MarkPill status={row.status} />
                        </td>
                        <td className="px-4 py-3.5 text-xs text-slate-500">
                          {row.note || "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {!daily.length ? <Empty /> : null}
            </div>
          ) : null}

          {/* TAB: Excused Students */}
          {tab === "Excused Students" && showExcused ? (
            <div className="rounded-3xl border border-slate-200/90 bg-white shadow-xs overflow-hidden">
              <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
                <div className="flex items-center gap-3">
                  <span className="grid h-10 w-10 place-items-center rounded-2xl bg-violet-50 text-violet-600 ring-1 ring-violet-100">
                    <ShieldAlert className="h-5 w-5" />
                  </span>
                  <div>
                    <h3 className="text-base font-bold text-slate-950">Excused Students</h3>
                    <p className="text-xs font-semibold text-slate-500">Official absence excuses recorded for this section</p>
                  </div>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full min-w-[900px] text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-100 bg-slate-50/80 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                      <th className="px-4 py-3.5">Student</th>
                      <th className="px-3 py-3.5">ID</th>
                      <th className="px-3 py-3.5">Class / Section</th>
                      <th className="px-3 py-3.5">Date</th>
                      <th className="px-3 py-3.5">Session</th>
                      <th className="px-3 py-3.5">Reason</th>
                      <th className="px-3 py-3.5">Recorded By</th>
                      <th className="px-3 py-3.5">Created</th>
                      <th className="px-4 py-3.5 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {excused.map((row) => (
                      <tr key={row.id} className="hover:bg-violet-50/20 transition-colors">
                        <td className="px-4 py-3.5 font-bold text-slate-950">{row.student}</td>
                        <td className="px-3 py-3.5">
                          <span className="font-mono text-xs font-bold text-blue-700 bg-blue-50 px-2 py-0.5 rounded-lg border border-blue-100">
                            {row.permanentId}
                          </span>
                        </td>
                        <td className="px-3 py-3.5 text-xs font-medium text-slate-600">{row.level} · {row.section}</td>
                        <td className="px-3 py-3.5 font-semibold text-slate-800 text-xs">{formatDay(row.date)}</td>
                        <td className="px-3 py-3.5">
                          <span className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-700">
                            {sessionLabel(row.session)}
                          </span>
                        </td>
                        <td className="px-3 py-3.5 text-xs font-medium text-slate-700">{row.note || "—"}</td>
                        <td className="px-3 py-3.5 text-xs font-medium text-slate-600">{row.teacher}</td>
                        <td className="px-3 py-3.5 text-xs text-slate-400">{new Date(row.createdAt).toLocaleDateString()}</td>
                        <td className="px-4 py-3.5 text-right">
                          <button
                            type="button"
                            className="inline-flex items-center rounded-xl border border-blue-200 bg-blue-50/70 px-3 py-1.5 text-xs font-bold text-blue-700 hover:bg-blue-100 transition-colors cursor-pointer"
                            onClick={() => void correct(row)}
                          >
                            Correct
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {!excused.length ? <Empty /> : null}
            </div>
          ) : null}
        </>
      ) : null}

      {/* 4. Student Attendance History Modal */}
      {historyName ? (
        <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/40 backdrop-blur-xs p-4" onClick={() => setHistoryName("")}>
          <div className="flex max-h-[85vh] w-full max-w-lg flex-col overflow-hidden rounded-3xl bg-white shadow-2xl border border-slate-200 animate-in fade-in-50 duration-200" onClick={(event) => event.stopPropagation()}>
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 bg-gradient-to-r from-blue-50/50 to-white px-6 py-5">
              <div className="flex items-center gap-3">
                <span className="grid h-10 w-10 place-items-center rounded-2xl bg-blue-600 text-white shadow-sm">
                  <History className="h-5 w-5" />
                </span>
                <div>
                  <p className="text-xs font-bold uppercase tracking-wider text-blue-600">Attendance history</p>
                  <h3 className="text-lg font-extrabold text-slate-950">{historyName}</h3>
                </div>
              </div>
              <button
                type="button"
                className="grid h-8 w-8 place-items-center rounded-full text-slate-400 hover:bg-slate-100 hover:text-slate-600 transition-colors cursor-pointer"
                aria-label="Close"
                onClick={() => setHistoryName("")}
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-2.5 overflow-auto p-6 max-h-[60vh]">
              {history.map((row) => (
                <div
                  key={`${row.date}-${row.session}`}
                  className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white p-3.5 shadow-xs hover:border-blue-200 transition-all"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-slate-950">{formatDay(row.date)}</p>
                    <p className="text-xs font-medium text-slate-500">
                      {sessionLabel(row.session)} session{row.note ? ` · ${row.note}` : ""}
                    </p>
                  </div>
                  <MarkPill status={row.status} />
                </div>
              ))}
              {!history.length ? (
                <div className="py-10 text-center text-sm font-medium text-slate-400">
                  No recorded sessions for this student in this month.
                </div>
              ) : null}
            </div>

            <div className="border-t border-slate-100 bg-slate-50 px-6 py-3 text-right">
              <button
                type="button"
                className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer shadow-2xs"
                onClick={() => setHistoryName("")}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {/* Modern Correct Excused Attendance Modal */}
      {correctTarget ? (
        <div
          className="fixed inset-0 z-50 grid place-items-center bg-slate-950/55 p-4 backdrop-blur-[2px]"
          onClick={() => !correctBusy && setCorrectTarget(null)}
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={saveCorrection}
            className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl space-y-4"
          >
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-base font-extrabold text-slate-950">Correct Attendance Status</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {correctTarget.student} ({correctTarget.permanentId}) · {formatDay(correctTarget.date)} ·{" "}
                  <strong>{sessionLabel(correctTarget.session)}</strong>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCorrectTarget(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {correctError && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-800">
                {correctError}
              </div>
            )}

            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  { value: "PRESENT", label: "Present (P)", cls: "border-emerald-300 bg-emerald-50 text-emerald-800" },
                  { value: "ABSENT", label: "Absent (A)", cls: "border-rose-300 bg-rose-50 text-rose-800" },
                  { value: "LATE", label: "Late (L)", cls: "border-amber-300 bg-amber-50 text-amber-800" },
                  { value: "EXCUSED", label: "Excused (E)", cls: "border-violet-300 bg-violet-50 text-violet-800" },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setCorrectStatus(opt.value)}
                  className={`rounded-xl border px-3 py-2.5 text-xs font-bold transition cursor-pointer ${
                    correctStatus === opt.value
                      ? `${opt.cls} ring-2 ring-blue-500`
                      : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {correctStatus === "EXCUSED" && (
              <label className="block text-xs font-semibold text-slate-700">
                Excuse Reason (Optional)
                <input
                  type="text"
                  maxLength={200}
                  value={correctNote}
                  onChange={(e) => setCorrectNote(e.target.value)}
                  placeholder="Enter excuse reason..."
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs text-slate-900 outline-none focus:border-blue-500"
                />
              </label>
            )}

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setCorrectTarget(null)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={correctBusy}
                className="rounded-xl bg-blue-600 px-4 py-2 text-xs font-bold text-white hover:bg-blue-700 disabled:opacity-60 cursor-pointer"
              >
                {correctBusy ? "Saving..." : "Save Changes"}
              </button>
            </div>
          </form>
        </div>
      ) : null}
    </div>
  );
}

function formatDay(value: string) {
  const date = new Date(`${value.slice(0, 10)}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}

function sessionLabel(value: string) {
  if (value === "MORNING") return "Morning";
  if (value === "AFTERNOON") return "Afternoon";
  return value;
}

function MarkPill({ status }: { status: string | null }) {
  if (status === "PRESENT") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-50 px-2.5 py-1 text-xs font-bold text-emerald-700 ring-1 ring-emerald-600/20">
        <Check className="h-3 w-3 stroke-[3]" />
        Present
      </span>
    );
  }
  if (status === "ABSENT") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-xl bg-rose-50 px-2.5 py-1 text-xs font-bold text-rose-700 ring-1 ring-rose-600/20">
        <span className="text-[10px] font-black">✕</span>
        Absent
      </span>
    );
  }
  if (status === "LATE") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-xl bg-amber-50 px-2.5 py-1 text-xs font-bold text-amber-700 ring-1 ring-amber-600/20">
        <Clock className="h-3 w-3" />
        Late
      </span>
    );
  }
  if (status === "EXCUSED") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-xl bg-violet-50 px-2.5 py-1 text-xs font-bold text-violet-700 ring-1 ring-violet-600/20">
        <ShieldAlert className="h-3 w-3" />
        Excused
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 rounded-xl bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-500 ring-1 ring-slate-200">
      <span className="text-xs">–</span>
      Not recorded
    </span>
  );
}

function RatePill({ status }: { status: string }) {
  if (status === "Good") {
    return (
      <span className="inline-flex items-center gap-1 rounded-xl bg-emerald-50 px-2.5 py-1 text-xs font-bold text-emerald-700 ring-1 ring-emerald-600/20">
        <CheckCircle2 className="h-3 w-3" />
        Good
      </span>
    );
  }
  if (status === "Fair") {
    return (
      <span className="inline-flex items-center gap-1 rounded-xl bg-amber-50 px-2.5 py-1 text-xs font-bold text-amber-700 ring-1 ring-amber-600/20">
        <Clock className="h-3 w-3" />
        Fair
      </span>
    );
  }
  if (status === "Low") {
    return (
      <span className="inline-flex items-center gap-1 rounded-xl bg-rose-50 px-2.5 py-1 text-xs font-bold text-rose-700 ring-1 ring-rose-600/20">
        <XCircle className="h-3 w-3" />
        Low
      </span>
    );
  }
  return (
    <span className="inline-flex items-center rounded-xl bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-500 ring-1 ring-slate-200">
      {status}
    </span>
  );
}

function Card({
  label,
  value,
  detail,
  tone,
  icon: Icon,
  badgeTone,
  borderTone,
}: {
  label: string;
  value: number;
  detail: string;
  tone: string;
  icon: React.ComponentType<{ className?: string }>;
  badgeTone: string;
  borderTone: string;
}) {
  return (
    <article className={`rounded-2xl border ${borderTone} bg-white p-4 sm:p-5 shadow-xs transition-all hover:shadow-sm`}>
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold text-slate-500">{label}</span>
        <span className={`grid h-8 w-8 place-items-center rounded-xl ${badgeTone}`}>
          <Icon className="h-4 w-4" />
        </span>
      </div>
      <div className="mt-3">
        <p className={`text-2xl sm:text-3xl font-extrabold tracking-tight ${tone}`}>{value}</p>
        <p className="mt-0.5 text-xs font-medium text-slate-400">{detail}</p>
      </div>
    </article>
  );
}

function Chart({ title, icon: Icon, children }: { title: string; icon: React.ComponentType<{ className?: string }>; children: ReactNode }) {
  return (
    <article className="rounded-2xl border border-slate-200/90 bg-white p-4 sm:p-5 shadow-xs">
      <div className="flex items-center gap-2 border-b border-slate-100 pb-3 mb-3">
        <span className="grid h-7 w-7 place-items-center rounded-lg bg-blue-50 text-blue-600">
          <Icon className="h-4 w-4" />
        </span>
        <h3 className="text-sm font-bold text-slate-900">{title}</h3>
      </div>
      <div className="space-y-2.5">{children}</div>
    </article>
  );
}

function Bar({ label, value, total, color }: { label: string; value: number; total: number; color: string }) {
  const percent = total ? Math.round((value / total) * 100) : 0;
  return (
    <div>
      <div className="flex justify-between text-xs font-medium text-slate-600">
        <span>{label}</span>
        <span className="font-semibold text-slate-900">
          {value} <span className="text-slate-400 font-normal">({percent}%)</span>
        </span>
      </div>
      <div className="mt-1 h-2 rounded-full bg-slate-100 overflow-hidden">
        <div className={`h-2 rounded-full ${color} transition-all duration-300`} style={{ width: `${percent}%` }} />
      </div>
    </div>
  );
}

function Empty() {
  return (
    <div className="p-6 text-center text-xs font-medium text-slate-400">
      No recorded attendance for these filters.
    </div>
  );
}
