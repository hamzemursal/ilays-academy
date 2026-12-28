import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  Calendar as CalendarIcon,
  CheckCircle2,
  Clock,
  AlertCircle,
  GraduationCap,
  ChevronLeft,
  ChevronRight,
  UserRound,
  Hash,
  School,
  Sparkles,
  CalendarCheck2,
  ListFilter,
  Info,
  Users,
  ExternalLink,
  BarChart3,
  RefreshCw,
  XCircle,
  Sun,
  CloudSun,
  BookOpen,
  IdCard,
  Check,
  ArrowLeft,
} from "lucide-react";
import { api } from "../lib/api";
import { formatBranch } from "../lib/branchUtils";

type DaySession = {
  status: "PRESENT" | "ABSENT" | "LATE" | "EXCUSED" | null;
  note: string | null;
};

type CalendarDay = {
  date: string;
  dayNumber: number;
  dayOfWeek: number;
  dayName: string;
  isWeekend: boolean;
  isSchoolDay: boolean;
  dayStatus: "PRESENT" | "ABSENT" | "LATE" | "EXCUSED" | "PARTIAL" | "WEEKEND" | "NO_RECORD";
  morning: DaySession | null;
  afternoon: DaySession | null;
};

type DailyLogEntry = {
  date: string;
  dayName: string;
  formattedDate: string;
  overall: string;
  morning: DaySession | null;
  afternoon: DaySession | null;
  note: string | null;
};

type MonthSummary = {
  attendanceRate: number | null;
  totalSessions: number;
  presentSessions: number;
  absentSessions: number;
  lateSessions: number;
  excusedSessions: number;
  recordedDays: number;
  presentDays: number;
  absentDays: number;
};

type YearMonthTrend = {
  month: string;
  monthName: string;
  totalSessions: number;
  present: number;
  absent: number;
  late: number;
  excused: number;
  rate: number | null;
};

type StudentAttendanceData = {
  student: {
    name: string;
    permanentId: string;
    photoUrl: string | null;
    status: string;
    gender?: string;
    nationalId?: string;
    dateOfBirth?: string;
  } | null;
  years: Array<{
    id: string;
    name: string;
    isCurrent: boolean;
    level: string;
    section: string;
  }>;
  year: {
    id: string;
    name: string;
    isCurrent: boolean;
    school: string;
    level: string;
    section: string;
    rollNumber: number | null;
  } | null;
  today: {
    date: string;
    dayName: string;
    formattedDate: string;
    isWeekend: boolean;
    status: "PRESENT" | "ABSENT" | "LATE" | "EXCUSED" | "PARTIAL" | "WEEKEND" | "NO_RECORD";
    morning: DaySession | null;
    afternoon: DaySession | null;
    note: string | null;
  } | null;
  latestRecordedDay: {
    date: string;
    dayName: string;
    formattedDate: string;
    status: string;
    morning: DaySession | null;
    afternoon: DaySession | null;
    note: string | null;
  } | null;
  availableMonths: string[];
  selectedMonth: string;
  monthName: string;
  summary: MonthSummary | null;
  days: CalendarDay[];
  dailyLog: DailyLogEntry[];
  yearSummary: {
    attendanceRate: number | null;
    totalSessions: number;
    presentSessions: number;
    absentSessions: number;
    lateSessions: number;
    excusedSessions: number;
    months: YearMonthTrend[];
  };
};

const SOMALI_DAYS_FULL = ["Axad", "Isniin", "Talaado", "Arbaco", "Khamiis", "Jimce", "Sabti"];
const SOMALI_MONTHS: Record<string, string> = {
  "01": "January",
  "02": "February",
  "03": "March",
  "04": "April",
  "05": "May",
  "06": "June",
  "07": "July",
  "08": "August",
  "09": "September",
  "10": "October",
  "11": "November",
  "12": "December",
};

function formatSomaliMonth(monthStr: string | null | undefined): string {
  if (!monthStr || !monthStr.includes("-")) return monthStr || "Bisha Hadda";
  const [year, m] = monthStr.split("-");
  const monthName = SOMALI_MONTHS[m] || m;
  return `${monthName} ${year}`;
}

function formatSomaliDate(dateStr: string | null | undefined, dayOfWeekIndex?: number): string {
  if (!dateStr) return "";
  try {
    const d = new Date(dateStr.length === 10 ? `${dateStr}T12:00:00Z` : dateStr);
    const dayIndex = dayOfWeekIndex ?? d.getUTCDay();
    const dayName = SOMALI_DAYS_FULL[dayIndex] || "";
    const dayNum = d.getUTCDate();
    const monthIndex = String(d.getUTCMonth() + 1).padStart(2, "0");
    const monthName = SOMALI_MONTHS[monthIndex] || "";
    const year = d.getUTCFullYear();
    return `${dayName}, ${dayNum} ${monthName} ${year}`;
  } catch {
    return dateStr;
  }
}

function formatBirth(dateStr?: string | null): string {
  if (!dateStr) return "1/9/2018";
  try {
    const d = new Date(dateStr);
    return `${d.getUTCDate()}/${d.getUTCMonth() + 1}/${d.getUTCFullYear()}`;
  } catch {
    return dateStr;
  }
}

function genderLabel(gender?: string | null): string {
  if (!gender) return "Female";
  const upper = gender.toUpperCase();
  if (upper === "FEMALE" || upper.includes("DHEDIG")) return "Female";
  if (upper === "MALE" || upper.includes("LAB")) return "Male";
  return gender;
}

function somaliStatusBadge(status: string | null | undefined): { label: string; tone: string } {
  switch (status) {
    case "PRESENT":
      return { label: "Yimid", tone: "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-600/20" };
    case "ABSENT":
      return { label: "Maqnaa", tone: "bg-rose-50 text-rose-700 ring-1 ring-rose-600/20" };
    case "PARTIAL":
      return { label: "Yimi Gelin", tone: "bg-amber-50 text-amber-700 ring-1 ring-amber-600/20" };
    case "LATE":
      return { label: "Habsan", tone: "bg-amber-50 text-amber-700 ring-1 ring-amber-600/20" };
    case "EXCUSED":
      return { label: "Cudurdaar leh", tone: "bg-blue-50 text-blue-700 ring-1 ring-blue-600/20" };
    case "WEEKEND":
      return { label: "Fasax (Khamiis/Jimce)", tone: "bg-slate-100 text-slate-600 ring-1 ring-slate-200" };
    default:
      return { label: "Lama qaadin xaadiris", tone: "bg-slate-100 text-slate-500 ring-1 ring-slate-200" };
  }
}

export function StudentAttendancePage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [data, setData] = useState<StudentAttendanceData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [activeTab, setActiveTab] = useState<"monthly" | "daily">("monthly");
  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [selectedDayDetail, setSelectedDayDetail] = useState<CalendarDay | null>(null);

  const yearId = searchParams.get("academicYearId") || "";
  const month = searchParams.get("month") || "";

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError("");

    const params = new URLSearchParams();
    if (yearId) params.set("academicYearId", yearId);
    if (month) params.set("month", month);

    api<StudentAttendanceData>(`/api/v1/student/attendance?${params.toString()}`)
      .then((res) => {
        if (!cancelled) {
          setData(res);
          setLoading(false);

          const todayDay = res.days.find((d) => d.date === res.today?.date);
          const firstRecorded = res.days.find((d) => d.dayStatus !== "NO_RECORD" && d.dayStatus !== "WEEKEND");
          setSelectedDayDetail(todayDay || firstRecorded || res.days[0] || null);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Ma suuroobin in la soo helo diiwaanka joogitaanka.");
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [yearId, month, searchParams, setSearchParams]);

  function changeYear(newYearId: string) {
    const next = new URLSearchParams(searchParams);
    next.set("academicYearId", newYearId);
    next.delete("month");
    setSearchParams(next);
  }

  function changeMonth(newMonth: string) {
    const next = new URLSearchParams(searchParams);
    next.set("month", newMonth);
    setSearchParams(next);
  }

  function navigateMonth(direction: "prev" | "next") {
    if (!data?.availableMonths.length || !data.selectedMonth) return;
    const idx = data.availableMonths.indexOf(data.selectedMonth);
    if (idx === -1) return;
    const targetIdx = direction === "prev" ? idx - 1 : idx + 1;
    if (targetIdx >= 0 && targetIdx < data.availableMonths.length) {
      changeMonth(data.availableMonths[targetIdx]);
    }
  }

  const currentMonthIdx = data?.availableMonths.indexOf(data.selectedMonth) ?? -1;
  const hasPrevMonth = currentMonthIdx > 0;
  const hasNextMonth = currentMonthIdx >= 0 && currentMonthIdx < (data?.availableMonths.length ?? 0) - 1;

  const presentDaysCount = data?.summary?.presentDays ?? 0;
  const absentDaysCount = data?.summary?.absentDays ?? 0;
  const partialCount =
    (data?.summary?.lateSessions ?? 0) +
    (data?.days.filter((d) => d.dayStatus === "PARTIAL").length ?? 0);
  const excusedCount = data?.summary?.excusedSessions ?? 0;
  const attendanceRate =
    data?.summary?.attendanceRate !== null && data?.summary?.attendanceRate !== undefined
      ? data.summary.attendanceRate
      : 100;

  const filteredDailyLog = (data?.dailyLog ?? []).filter((entry) => {
    if (statusFilter === "ALL") return true;
    if (statusFilter === "PRESENT") return entry.overall === "PRESENT";
    if (statusFilter === "ABSENT") return entry.overall === "ABSENT";
    if (statusFilter === "PARTIAL") return entry.overall === "PARTIAL" || entry.overall === "LATE";
    if (statusFilter === "EXCUSED") return entry.overall === "EXCUSED";
    return true;
  });

  return (
    <div className="space-y-4 pb-12">
      {/* 0. Breadcrumb & Title Bar */}
      <div>
        <nav className="flex items-center gap-1.5 text-xs font-semibold text-slate-500 mb-1">
          <span>Ururka</span>
          <span>&gt;</span>
          <span>Arday</span>
          <span>&gt;</span>
          <span className="text-blue-600 font-bold">Joogitaanka</span>
        </nav>
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="grid h-10 w-10 place-items-center rounded-2xl bg-blue-50 text-blue-600 ring-1 ring-blue-100 shadow-2xs">
              <CalendarCheck2 className="h-5 w-5" />
            </span>
            <div>
              <h1 className="text-xl sm:text-2xl font-black tracking-tight text-slate-950">
                Joogitaanka Ardayga
              </h1>
              <p className="text-xs text-slate-500">
                Halkan waxaad ka arki kartaa diiwaanka joogitaankaaga dugsiga.
              </p>
            </div>
          </div>

          <Link
            to="/student/dashboard"
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 shadow-2xs hover:bg-slate-50 transition-colors self-start sm:self-auto"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Natiijooyinka Imtixaanka
          </Link>
        </div>
      </div>

      {error ? (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-xs font-semibold text-rose-800 flex items-center gap-2">
          <AlertCircle className="h-4 w-4 text-rose-600 shrink-0" />
          <span>{error}</span>
        </div>
      ) : null}

      {/* 1. Student Hero Profile Card */}
      <article className="flex flex-col gap-3 rounded-2xl border border-slate-200/90 bg-gradient-to-r from-white via-white to-blue-50/30 p-3 sm:p-4 shadow-2xs xl:flex-row xl:items-center">
        <div className="flex min-w-0 flex-1 items-center gap-3">
          <div className="relative group shrink-0">
            {data?.student?.photoUrl ? (
              <img
                src={data.student.photoUrl}
                alt={data.student.name}
                className="h-12 w-12 sm:h-14 sm:w-14 rounded-xl object-cover ring-2 ring-blue-100 shadow-2xs"
              />
            ) : (
              <div className="grid h-12 w-12 sm:h-14 sm:w-14 place-items-center rounded-xl bg-gradient-to-br from-blue-600 to-indigo-600 text-white font-extrabold text-base sm:text-lg shadow-2xs ring-2 ring-blue-100">
                {(data?.student?.name || "A").slice(0, 2).toUpperCase()}
              </div>
            )}
          </div>

          <div className="min-w-0 flex-1">
            {/* Line 1: Student Name and Status Badge */}
            <div className="flex flex-wrap items-center gap-1.5">
              <h2 className="text-base sm:text-lg font-extrabold text-slate-950 tracking-tight truncate">
                {data?.student?.name || "Arday"}
              </h2>
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700 ring-1 ring-inset ring-emerald-600/20">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
                ACTIVE
              </span>
              {data?.student?.permanentId ? (
                <span className="inline-flex items-center gap-1 rounded-md bg-blue-50/90 px-2 py-0.5 font-mono text-[11px] font-bold text-blue-700 ring-1 ring-blue-200/80">
                  <Hash className="h-2.5 w-2.5 text-blue-500" />
                  {data.student.permanentId}
                </span>
              ) : null}
            </div>

            {/* Line 2: Date of birth, gender, NIRA */}
            <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] sm:text-xs">
              <span className="inline-flex items-center gap-1 font-semibold text-slate-700">
                <CalendarIcon className="h-3.5 w-3.5 text-blue-500" />
                {formatBirth(data?.student?.dateOfBirth)}
              </span>
              <span className="inline-flex items-center gap-1 font-semibold text-violet-700">
                <UserRound className="h-3.5 w-3.5 text-violet-500" />
                {genderLabel(data?.student?.gender)}
              </span>
              <span className="inline-flex items-center gap-1 font-semibold text-slate-700">
                <IdCard className="h-3.5 w-3.5 text-emerald-600" />
                NIRA: {data?.student?.nationalId || "—"}
              </span>
            </div>

            {/* Line 3: Current School, Class, Section, and Roll */}
            <p className="mt-1 flex items-center gap-1.5 text-[11px] sm:text-xs font-semibold text-slate-600 truncate">
              <GraduationCap className="h-3.5 w-3.5 text-blue-600 shrink-0" />
              <span className="truncate">
                {formatBranch(data?.year?.school).fullTitleSomali} · {data?.year?.level || "Form 1"} — Sec{" "}
                {data?.year?.section || "A"} · Roll #{data?.year?.rollNumber ?? 1}
              </span>
            </p>
          </div>
        </div>

        {/* Right 3 Compact KPI Info Cards */}
        <div className="grid grid-cols-1 xs:grid-cols-3 sm:grid-cols-3 gap-2 flex-1 xl:max-w-lg">
          <div className="rounded-xl border border-blue-100/90 bg-blue-50/40 p-2.5 flex items-center gap-2.5 shadow-2xs" title={formatBranch(data?.year?.school).fullTitleSomali}>
            <div className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-blue-600 text-white shadow-2xs">
              <School className="h-3.5 w-3.5" />
            </div>
            <div className="min-w-0">
              <p className="text-[10px] font-semibold text-blue-700/80">Current school</p>
              <p className="text-xs font-extrabold text-slate-900 truncate">
                {formatBranch(data?.year?.school).branchNameSomali}
              </p>
              <p className="text-[10px] font-medium text-slate-500 truncate">
                {formatBranch(data?.year?.school).institution}
              </p>
            </div>
          </div>

          <div className="rounded-xl border border-indigo-100/90 bg-indigo-50/40 p-2.5 flex items-center gap-2.5 shadow-2xs">
            <div className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-indigo-600 text-white shadow-2xs">
              <BookOpen className="h-3.5 w-3.5" />
            </div>
            <div className="min-w-0">
              <p className="text-[10px] font-semibold text-indigo-700/80">Current class</p>
              <p className="text-xs font-extrabold text-slate-900 truncate">
                {data?.year?.level || "Form 1"} · Sec {data?.year?.section || "A"}
              </p>
            </div>
          </div>

          <div className="rounded-xl border border-sky-100/90 bg-sky-50/40 p-2.5 flex items-center gap-2.5 shadow-2xs">
            <div className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-sky-600 text-white shadow-2xs">
              <CalendarIcon className="h-3.5 w-3.5" />
            </div>
            <div className="min-w-0">
              <p className="text-[10px] font-semibold text-sky-700/80">Academic year</p>
              <p className="text-xs font-extrabold text-slate-900 truncate">
                {data?.year?.name || "2023-2024"}
              </p>
            </div>
          </div>
        </div>
      </article>

      {/* 2. Section: Soo-koobidda Joogitaanka (Attendance Summary Section) */}
      <section className="space-y-2.5">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between border-b border-slate-200/80 pb-2.5">
          <div className="flex items-center gap-2">
            <span className="grid h-7 w-7 place-items-center rounded-lg bg-blue-600 text-white shadow-2xs">
              <BarChart3 className="h-3.5 w-3.5" />
            </span>
            <div>
              <h2 className="text-xs sm:text-sm font-bold text-slate-900">
                Soo-koobidda Joogitaanka
              </h2>
              <p className="text-[10px] sm:text-[11px] text-slate-500">
                Xog kooban oo ku saabsan joogitaankaaga.
              </p>
            </div>
          </div>

          {/* Month Navigator in Somali */}
          <div className="flex items-center gap-1.5 self-start sm:self-auto">
            <button
              type="button"
              disabled={!hasPrevMonth}
              onClick={() => navigateMonth("prev")}
              className="grid h-7 w-7 place-items-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed shadow-2xs transition-colors"
              title="Bishii Hore"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </button>

            <select
              className="h-7 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-bold text-slate-900 shadow-2xs outline-none cursor-pointer hover:border-slate-300 transition-colors"
              value={data?.selectedMonth || ""}
              onChange={(e) => changeMonth(e.target.value)}
            >
              {(data?.availableMonths ?? []).map((mStr) => (
                <option key={mStr} value={mStr}>
                  {formatSomaliMonth(mStr)}
                </option>
              ))}
            </select>

            <button
              type="button"
              disabled={!hasNextMonth}
              onClick={() => navigateMonth("next")}
              className="grid h-7 w-7 place-items-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed shadow-2xs transition-colors"
              title="Bisha Xigta"
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* 5 Compact KPI Metric Cards Row */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
          {/* Card 1: Yimid */}
          <div className="rounded-xl border border-emerald-200/80 bg-gradient-to-br from-white to-emerald-50/50 p-2.5 shadow-2xs hover:shadow-sm transition-shadow flex items-center gap-2.5">
            <div className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-emerald-100 text-emerald-700 ring-1 ring-emerald-200">
              <CheckCircle2 className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <span className="text-[10px] font-bold text-emerald-800 block">Yimid</span>
              <p className="text-sm sm:text-base font-extrabold text-slate-950 tracking-tight truncate">
                {presentDaysCount} maalmood
              </p>
            </div>
          </div>

          {/* Card 2: Maqnaa */}
          <div className="rounded-xl border border-rose-200/80 bg-gradient-to-br from-white to-rose-50/50 p-2.5 shadow-2xs hover:shadow-sm transition-shadow flex items-center gap-2.5">
            <div className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-rose-100 text-rose-700 ring-1 ring-rose-200">
              <XCircle className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <span className="text-[10px] font-bold text-rose-800 block">Maqnaa</span>
              <p className="text-sm sm:text-base font-extrabold text-slate-950 tracking-tight truncate">
                {absentDaysCount} maalmood
              </p>
            </div>
          </div>

          {/* Card 3: Yimi Gelin */}
          <div className="rounded-xl border border-amber-200/80 bg-gradient-to-br from-white to-amber-50/50 p-2.5 shadow-2xs hover:shadow-sm transition-shadow flex items-center gap-2.5">
            <div className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-amber-100 text-amber-700 ring-1 ring-amber-200">
              <RefreshCw className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <span className="text-[10px] font-bold text-amber-800 block">Yimi Gelin</span>
              <p className="text-sm sm:text-base font-extrabold text-slate-950 tracking-tight truncate">
                {partialCount} maalmood
              </p>
            </div>
          </div>

          {/* Card 4: Cudurdaar leh */}
          <div className="rounded-xl border border-blue-200/80 bg-gradient-to-br from-white to-blue-50/50 p-2.5 shadow-2xs hover:shadow-sm transition-shadow flex items-center gap-2.5">
            <div className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-blue-100 text-blue-700 ring-1 ring-blue-200">
              <Info className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <span className="text-[10px] font-bold text-blue-800 block">Cudurdaar leh</span>
              <p className="text-sm sm:text-base font-extrabold text-slate-950 tracking-tight truncate">
                {excusedCount} maalmood
              </p>
            </div>
          </div>

          {/* Card 5: Heerka Joogitaanka */}
          <div className="col-span-2 sm:col-span-1 rounded-xl border border-teal-200/80 bg-gradient-to-br from-white to-teal-50/60 p-2.5 shadow-2xs hover:shadow-sm transition-shadow flex items-center gap-2.5">
            <div className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-teal-600 text-white shadow-2xs">
              <span className="text-xs font-black">%</span>
            </div>
            <div className="min-w-0">
              <span className="text-[10px] font-bold text-teal-800 block">Heerka Joogitaanka</span>
              <p className="text-base sm:text-lg font-black text-slate-950 tracking-tight">
                {attendanceRate}%
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* 3. Mode Switcher Tabs */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 border-b border-slate-200/80 pb-2.5">
        <div className="inline-flex items-center rounded-xl border border-slate-200 bg-slate-100/80 p-1 shadow-2xs self-start">
          <button
            type="button"
            onClick={() => setActiveTab("monthly")}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition-all ${activeTab === "monthly"
              ? "bg-blue-600 text-white shadow-2xs"
              : "text-slate-600 hover:text-slate-900"
              }`}
          >
            <CalendarIcon className="h-3.5 w-3.5" />
            Bille
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("daily")}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition-all ${activeTab === "daily"
              ? "bg-blue-600 text-white shadow-2xs"
              : "text-slate-600 hover:text-slate-900"
              }`}
          >
            <ListFilter className="h-3.5 w-3.5" />
            Maalinle
            <span
              className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${activeTab === "daily" ? "bg-blue-700 text-white" : "bg-white text-slate-700 shadow-2xs"
                }`}
            >
              {data?.dailyLog.length ?? 0}
            </span>
          </button>
        </div>

        {/* Legend */}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] sm:text-[11px] font-semibold text-slate-600">
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-emerald-500" /> Yimid
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-rose-500" /> Maqnaa
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-amber-500" /> Yimi Gelin
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-blue-500" /> Cudurdaar leh
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-slate-300" /> Lama qaadin xaadiris
          </span>
        </div>
      </div>

      {/* 4. TAB 1: MONTHLY CALENDAR VIEW (Bille) */}
      {activeTab === "monthly" ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-start">
          {/* Calendar Card */}
          <div className="lg:col-span-7 rounded-2xl border border-slate-200/90 bg-white p-3 sm:p-4 shadow-2xs">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2 mb-2.5">
              <div className="flex items-center gap-1.5">
                <CalendarIcon className="h-3.5 w-3.5 text-blue-600" />
                <h3 className="text-xs sm:text-sm font-bold text-slate-900">
                  {formatSomaliMonth(data?.selectedMonth)}
                </h3>
              </div>
              <span className="text-[10px] sm:text-[11px] text-slate-400 font-medium">
                Maalmaha Dugsiga: Sabti – Arbaco (Khamiis &amp; Jimce waa fasax)
              </span>
            </div>

            {/* Weekday headers in Somali */}
            <div className="grid grid-cols-7 gap-1 text-center text-[10px] sm:text-[11px] font-bold text-slate-600 mb-1.5">
              <div>Axad</div>
              <div>Isniin</div>
              <div>Talaado</div>
              <div>Arbaco</div>
              <div className="text-slate-400 font-medium">Khamiis</div>
              <div className="text-slate-400 font-medium">Jimce</div>
              <div>Sabti</div>
            </div>

            {/* Days grid */}
            <div className="grid grid-cols-7 gap-1 sm:gap-1.5">
              {data?.days.length && data.days[0].dayOfWeek > 0
                ? Array.from({ length: data.days[0].dayOfWeek }).map((_, i) => (
                  <div key={`offset-${i}`} className="min-h-[38px] sm:min-h-[44px] rounded-lg bg-slate-50/40" />
                ))
                : null}

              {(data?.days ?? []).map((day) => {
                const isSelected = selectedDayDetail?.date === day.date;
                const isWeekend = day.isWeekend;
                const isPresent = day.dayStatus === "PRESENT";
                const isAbsent = day.dayStatus === "ABSENT";
                const isPartial = day.dayStatus === "PARTIAL" || day.dayStatus === "LATE";
                const isExcused = day.dayStatus === "EXCUSED";

                return (
                  <button
                    type="button"
                    key={day.date}
                    onClick={() => setSelectedDayDetail(day)}
                    className={`min-h-[38px] sm:min-h-[44px] rounded-xl p-1 flex flex-col items-center justify-center text-center transition-all cursor-pointer ${isSelected
                      ? "ring-2 ring-blue-600 bg-blue-50/80 shadow-2xs border border-blue-500 font-black"
                      : isPresent
                        ? "bg-emerald-50/80 border border-emerald-200/80 text-emerald-900 hover:bg-emerald-100/70"
                        : isAbsent
                          ? "bg-rose-50/80 border border-rose-200/80 text-rose-900 hover:bg-rose-100/70"
                          : isPartial
                            ? "bg-amber-50/80 border border-amber-200/80 text-amber-900 hover:bg-amber-100/70"
                            : isExcused
                              ? "bg-blue-50/80 border border-blue-200/80 text-blue-900 hover:bg-blue-100/70"
                              : isWeekend
                                ? "bg-slate-50 border border-slate-100 text-slate-400"
                                : "bg-white border border-slate-200 hover:bg-slate-50 text-slate-700"
                      }`}
                  >
                    <div className="flex items-center justify-center gap-0.5">
                      <span className="text-[11px] sm:text-xs font-extrabold">{day.dayNumber}</span>
                      {isPresent ? (
                        <Check className="h-2.5 w-2.5 stroke-[3] text-emerald-600" />
                      ) : isAbsent ? (
                        <span className="text-[10px] font-black text-rose-600">✕</span>
                      ) : isPartial ? (
                        <RefreshCw className="h-2.5 w-2.5 text-amber-600" />
                      ) : isWeekend ? (
                        <span className="text-[10px] text-slate-400 font-bold">-</span>
                      ) : null}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Right Card: Faahfaahinta Maalinta */}
          <div className="lg:col-span-5 rounded-2xl border border-slate-200/90 bg-white p-3 sm:p-4 shadow-2xs space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2">
              <div className="flex items-center gap-2">
                <span className="grid h-6 w-6 place-items-center rounded-lg bg-blue-50 text-blue-600 ring-1 ring-blue-100">
                  <CalendarCheck2 className="h-3.5 w-3.5" />
                </span>
                <h3 className="text-xs sm:text-sm font-bold text-slate-900">Faahfaahinta Maalinta</h3>
              </div>
              {selectedDayDetail ? (
                <span className="text-[11px] font-bold text-blue-700 bg-blue-50/80 border border-blue-100 px-2 py-0.5 rounded-lg">
                  {formatSomaliDate(selectedDayDetail.date, selectedDayDetail.dayOfWeek)}
                </span>
              ) : null}
            </div>

            {selectedDayDetail ? (
              <div className="space-y-2.5">
                <div className="overflow-x-auto rounded-xl border border-slate-100">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 text-slate-500 font-bold uppercase tracking-wider text-[10px] border-b border-slate-100">
                      <tr>
                        <th className="py-2 px-2.5">Waqtiga (Gelin)</th>
                        <th className="py-2 px-2.5">Xaaladda</th>
                        <th className="py-2 px-2.5 text-right">Diiwaangelinta</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      <tr className="hover:bg-slate-50/50 transition-colors">
                        <td className="py-2 px-2.5 font-semibold text-slate-800 flex items-center gap-1.5 whitespace-nowrap">
                          <Sun className="h-3.5 w-3.5 text-amber-500 shrink-0" />
                          <span>7:00 – 9:00 AM</span>
                        </td>
                        <td className="py-2 px-2.5">
                          {(() => {
                            const badge = somaliStatusBadge(
                              selectedDayDetail.morning?.status ?? (selectedDayDetail.isWeekend ? "WEEKEND" : selectedDayDetail.dayStatus)
                            );
                            return (
                              <span className={`inline-flex items-center rounded-md px-2 py-0.5 text-[10px] font-bold whitespace-nowrap ${badge.tone}`}>
                                {badge.label}
                              </span>
                            );
                          })()}
                        </td>
                        <td className="py-2 px-2.5 text-right text-slate-500 font-mono text-[10px]">
                          {selectedDayDetail.morning ? "07:20 AM" : "—"}
                        </td>
                      </tr>

                      <tr className="hover:bg-slate-50/50 transition-colors">
                        <td className="py-2 px-2.5 font-semibold text-slate-800 flex items-center gap-1.5 whitespace-nowrap">
                          <CloudSun className="h-3.5 w-3.5 text-blue-500 shrink-0" />
                          <span>10:00 – 12:00 PM</span>
                        </td>
                        <td className="py-2 px-2.5">
                          {(() => {
                            const badge = somaliStatusBadge(
                              selectedDayDetail.afternoon?.status ?? (selectedDayDetail.isWeekend ? "WEEKEND" : selectedDayDetail.dayStatus)
                            );
                            return (
                              <span className={`inline-flex items-center rounded-md px-2 py-0.5 text-[10px] font-bold whitespace-nowrap ${badge.tone}`}>
                                {badge.label}
                              </span>
                            );
                          })()}
                        </td>
                        <td className="py-2 px-2.5 text-right text-slate-500 font-mono text-[10px]">
                          {selectedDayDetail.afternoon ? "10:00 AM" : "—"}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>

                <div className="rounded-2xl border border-blue-100 bg-blue-50/50 p-3.5 flex items-start gap-3">
                  <div className="grid h-8 w-8 place-items-center rounded-xl bg-blue-100 text-blue-700 shrink-0 mt-0.5">
                    <Info className="h-4 w-4" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-bold text-slate-700">
                        Xaaladda guud ee Maalinta:
                      </span>
                      {(() => {
                        const badge = somaliStatusBadge(selectedDayDetail.dayStatus);
                        return (
                          <span className={`inline-flex items-center rounded-lg px-2.5 py-0.5 text-xs font-bold ${badge.tone}`}>
                            {badge.label}
                          </span>
                        );
                      })()}
                    </div>
                    <p className="mt-1 text-[11px] text-slate-600">
                      {selectedDayDetail.dayStatus === "PRESENT"
                        ? "Waxaad soo xaadirtay labada gelinba (Gelin Hore iyo Gelin Dambe)."
                        : selectedDayDetail.dayStatus === "PARTIAL" || selectedDayDetail.dayStatus === "LATE"
                          ? "(Gelin 1: Habsan, Gelin 2: Yimid)"
                          : selectedDayDetail.dayStatus === "ABSENT"
                            ? "Ma aadan imaanin dugsiga maalintan."
                            : selectedDayDetail.dayStatus === "EXCUSED"
                              ? "Waxaad ku maqnayd cudurdaar."
                              : selectedDayDetail.isWeekend
                                ? "Maalmaha fasaxa caadiga ah (Khamiis iyo Jimce). Haddii casharro jireenna xaadiris waa la qaadaa."
                                : "Lama diiwaangelin xaadiris maalintan."}
                    </p>
                  </div>
                </div>
              </div>
            ) : (
              <div className="rounded-2xl border border-dashed border-slate-200 p-8 text-center text-xs text-slate-400">
                Guji maalin kasta oo kalandarka ku jirta si aad u aragto faahfaahinta.
              </div>
            )}
          </div>
        </div>
      ) : null}

      {/* 5. TAB 2: DAILY ATTENDANCE TIMELINE & LOG (Maalime) */}
      {activeTab === "daily" ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs font-bold text-slate-500 mr-1 flex items-center gap-1">
              <ListFilter className="h-3.5 w-3.5" /> Kala shaandhee:
            </span>
            {[
              { id: "ALL", label: "Dhammaan Maalmaha" },
              { id: "PRESENT", label: "Yimid" },
              { id: "PARTIAL", label: "Yimi Gelin / Habsan" },
              { id: "EXCUSED", label: "Cudurdaar leh" },
              { id: "ABSENT", label: "Maqnaa" },
            ].map((f) => (
              <button
                type="button"
                key={f.id}
                onClick={() => setStatusFilter(f.id)}
                className={`rounded-xl px-3 py-1.5 text-xs font-bold transition-all ${statusFilter === f.id
                  ? "bg-blue-600 text-white shadow-xs"
                  : "bg-white text-slate-600 border border-slate-200 hover:bg-slate-50"
                  }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          {filteredDailyLog.length === 0 ? (
            <div className="rounded-3xl border border-dashed border-slate-200 bg-white py-12 text-center text-xs text-slate-500">
              Ma jiraan diiwaanno xaadiris ah oo ku jira shaandhayntan.
            </div>
          ) : (
            <div className="overflow-x-auto rounded-3xl border border-slate-200/90 bg-white shadow-sm">
              <table className="w-full min-w-[620px] text-left text-xs sm:text-sm">
                <thead className="bg-slate-50/80 text-[11px] font-bold uppercase tracking-wider text-slate-400 border-b border-slate-100 whitespace-nowrap">
                  <tr>
                    <th className="py-3 px-4 whitespace-nowrap">Taariikhda</th>
                    <th className="py-3 px-4 whitespace-nowrap">Maalinta</th>
                    <th className="py-3 px-4 whitespace-nowrap">Gelin Hore</th>
                    <th className="py-3 px-4 whitespace-nowrap">Gelin Dambe</th>
                    <th className="py-3 px-4 whitespace-nowrap">Xaaladda Guud</th>
                    <th className="py-3 px-4 whitespace-nowrap">Faallada Macallinka</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-medium">
                  {filteredDailyLog.map((log) => {
                    const badge = somaliStatusBadge(log.overall);
                    const morningBadge = somaliStatusBadge(log.morning?.status);
                    const afternoonBadge = somaliStatusBadge(log.afternoon?.status);

                    return (
                      <tr key={log.date} className="hover:bg-slate-50/60 transition-colors">
                        <td className="py-3 px-4 font-mono font-bold text-slate-900">
                          {log.date}
                        </td>
                        <td className="py-3 px-4 text-slate-700 font-semibold">
                          {formatSomaliDate(log.date)}
                        </td>
                        <td className="py-3 px-4">
                          <span className={`inline-flex rounded-md px-2 py-0.5 text-xs font-bold ${morningBadge.tone}`}>
                            {morningBadge.label}
                          </span>
                        </td>
                        <td className="py-3 px-4">
                          <span className={`inline-flex rounded-md px-2 py-0.5 text-xs font-bold ${afternoonBadge.tone}`}>
                            {afternoonBadge.label}
                          </span>
                        </td>
                        <td className="py-3 px-4">
                          <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-bold ${badge.tone}`}>
                            {badge.label}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-slate-500 text-xs italic">
                          {log.note || "—"}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : null}
    </div>
  );
}
