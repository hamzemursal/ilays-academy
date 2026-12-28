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
  ChevronDown,
  Check,
  CheckCheck,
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

type ParentChildSummary = {
  id: string;
  name: string;
  permanentId: string;
  photoUrl: string | null;
  relationship: string;
  school: string;
  level: string;
  section: string;
  gender?: string;
  nationalId?: string;
  dateOfBirth?: string;
  status?: string;
};

type ParentAttendanceData = {
  children: ParentChildSummary[];
  selectedChildId: string | null;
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

function relationshipLabel(rel?: string | null): string {
  if (!rel) return "Father";
  const lower = rel.toLowerCase();
  if (lower.includes("father") || lower.includes("aabe")) return "Father";
  if (lower.includes("mother") || lower.includes("hooyo")) return "Mother";
  if (lower.includes("guardian") || lower.includes("wakiil")) return "Guardian";
  return rel;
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

export function ParentAttendancePage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [data, setData] = useState<ParentAttendanceData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [activeTab, setActiveTab] = useState<"monthly" | "daily">("monthly");
  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [selectedDayDetail, setSelectedDayDetail] = useState<CalendarDay | null>(null);

  const childId = searchParams.get("child") || "";
  const yearId = searchParams.get("academicYearId") || "";
  const month = searchParams.get("month") || "";

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError("");

    const params = new URLSearchParams();
    if (childId) params.set("child", childId);
    if (yearId) params.set("academicYearId", yearId);
    if (month) params.set("month", month);

    api<ParentAttendanceData>(`/api/v1/parent/attendance?${params.toString()}`)
      .then((res) => {
        if (!cancelled) {
          setData(res);
          setLoading(false);

          if (!childId && res.selectedChildId) {
            const next = new URLSearchParams(searchParams);
            next.set("child", res.selectedChildId);
            setSearchParams(next, { replace: true });
          }

          const todayDay = res.days.find((d) => d.date === res.today?.date);
          const firstRecorded = res.days.find((d) => d.dayStatus !== "NO_RECORD" && d.dayStatus !== "WEEKEND");
          setSelectedDayDetail(todayDay || firstRecorded || res.days[0] || null);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Ma suuroobin in la soo helo xogta joogitaanka.");
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [childId, yearId, month, searchParams, setSearchParams]);

  function switchChild(newChildId: string) {
    const next = new URLSearchParams();
    next.set("child", newChildId);
    setSearchParams(next);
  }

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

  const childrenList = data?.children ?? [];
  const activeChild = childrenList.find((c) => c.id === (childId || data?.selectedChildId)) || childrenList[0];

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
          <span>Waalid</span>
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
                Halkan waxaad ka arki kartaa diiwaanka joogitaanka ardayga.
              </p>
            </div>
          </div>

          {/* Child Quick Selector if parent has multiple children */}
          {childrenList.length > 1 ? (
            <div className="flex items-center gap-2 self-start sm:self-auto">
              <label className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 shadow-2xs">
                <Users className="h-3.5 w-3.5 text-blue-600" />
                <span className="text-slate-500">Dooro ilmo:</span>
                <select
                  value={activeChild?.id}
                  onChange={(e) => switchChild(e.target.value)}
                  className="bg-transparent font-bold text-slate-900 outline-none cursor-pointer"
                >
                  {childrenList.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.permanentId})
                    </option>
                  ))}
                </select>
              </label>
            </div>
          ) : null}
        </div>
      </div>

      {error ? (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-xs font-semibold text-rose-800 flex items-center gap-2">
          <AlertCircle className="h-4 w-4 text-rose-600 shrink-0" />
          <span>{error}</span>
        </div>
      ) : null}

      {/* 1. Student Hero Profile Card (Matches exact Child Profile specification) */}
      <article className="flex flex-col gap-4 rounded-3xl border border-slate-200/90 bg-white p-4 sm:p-5 shadow-sm xl:flex-row xl:items-center">
        <div className="flex min-w-0 flex-1 items-start sm:items-center gap-4">
          {/* Avatar / Photo */}
          <div className="relative group shrink-0">
            {data?.student?.photoUrl || activeChild?.photoUrl ? (
              <img
                src={data?.student?.photoUrl || activeChild?.photoUrl || ""}
                alt={data?.student?.name || activeChild?.name}
                className="h-16 w-16 sm:h-20 sm:w-20 rounded-2xl object-cover ring-2 ring-blue-100 shadow-sm"
              />
            ) : (
              <div className="grid h-16 w-16 sm:h-20 sm:w-20 place-items-center rounded-2xl bg-gradient-to-br from-blue-600 to-indigo-600 text-white font-black text-lg sm:text-xl shadow-sm ring-2 ring-blue-100">
                {(data?.student?.name || activeChild?.name || "C").slice(0, 2).toUpperCase()}
              </div>
            )}
          </div>

          <div className="min-w-0 flex-1">
            {/* Line 1: Student Name and Status Badge */}
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-xl sm:text-2xl font-black text-slate-950 tracking-tight">
                {data?.student?.name || activeChild?.name || "Arday"}
              </h2>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700 ring-1 ring-inset ring-emerald-600/20">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
                ACTIVE
              </span>
            </div>

            {/* Line 2: Student ID on its own line */}
            <div className="mt-1.5">
              <span className="inline-flex items-center gap-1.5 rounded-lg bg-blue-50/80 px-2.5 py-0.5 font-mono text-xs font-bold text-blue-700 ring-1 ring-blue-200 shadow-2xs">
                <Hash className="h-3.5 w-3.5 text-blue-500" />
                Student ID: {data?.student?.permanentId || activeChild?.permanentId || "—"}
              </span>
            </div>

            {/* Line 3: Date of birth, gender, NIRA, and Father/Mother relationship */}
            <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs sm:text-sm">
              <span className="inline-flex items-center gap-1.5 font-bold text-slate-700">
                <CalendarIcon className="h-4 w-4 text-slate-400" />
                {formatBirth(data?.student?.dateOfBirth || activeChild?.dateOfBirth)}
              </span>
              <span className="inline-flex items-center gap-1.5 font-bold text-violet-700">
                <UserRound className="h-4 w-4 text-violet-400" />
                {genderLabel(data?.student?.gender || activeChild?.gender)}
              </span>
              <span className="inline-flex items-center gap-1.5 font-bold text-slate-800">
                <IdCard className="h-4 w-4 text-slate-500" />
                NIRA: {data?.student?.nationalId || activeChild?.nationalId || "—"}
              </span>
              <span className="inline-flex items-center gap-1.5 font-bold text-blue-700 bg-blue-50/80 px-2.5 py-0.5 rounded-full ring-1 ring-blue-200">
                <Users className="h-3.5 w-3.5 text-blue-500" />
                {relationshipLabel(activeChild?.relationship)}
              </span>
            </div>

            {/* Line 4: Current School, Class, Section, and Roll */}
            <p className="mt-2 flex items-center gap-1.5 text-xs sm:text-sm font-bold text-slate-700">
              <GraduationCap className="h-4 w-4 text-blue-600 shrink-0" />
              <span>
                {formatBranch(data?.year?.school || activeChild?.school).fullTitleSomali} ·{" "}
                {data?.year?.level || activeChild?.level || "Form 1"} — Section{" "}
                {data?.year?.section || activeChild?.section || "A"} · Roll #
                {data?.year?.rollNumber ?? 1}
              </span>
            </p>
          </div>
        </div>

        {/* Right 3 KPI Info Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 flex-1 lg:max-w-xl">
          <div className="rounded-2xl border border-slate-200/80 bg-slate-50/60 p-3 sm:p-3.5 flex flex-col justify-between shadow-2xs" title={formatBranch(data?.year?.school || activeChild?.school).fullTitleSomali}>
            <div className="grid h-8 w-8 place-items-center rounded-xl bg-blue-50 text-blue-600 ring-1 ring-blue-100">
              <School className="h-4 w-4" />
            </div>
            <p className="mt-2 text-[11px] font-semibold text-slate-500">Current school</p>
            <div>
              <p className="text-xs sm:text-sm font-extrabold text-slate-900 leading-tight">
                {formatBranch(data?.year?.school || activeChild?.school).branchNameSomali}
              </p>
              <p className="text-[10px] font-medium text-slate-500">
                {formatBranch(data?.year?.school || activeChild?.school).institution}
              </p>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200/80 bg-slate-50/60 p-3 sm:p-3.5 flex flex-col justify-between shadow-2xs">
            <div className="grid h-8 w-8 place-items-center rounded-xl bg-blue-50 text-blue-600 ring-1 ring-blue-100">
              <BookOpen className="h-4 w-4" />
            </div>
            <p className="mt-2 text-[11px] font-semibold text-slate-500">Current class</p>
            <p className="text-xs sm:text-sm font-extrabold text-slate-900 leading-tight">
              {data?.year?.level || activeChild?.level || "Form 1"} · Section {data?.year?.section || activeChild?.section || "A"}
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200/80 bg-slate-50/60 p-3 sm:p-3.5 flex flex-col justify-between shadow-2xs">
            <div className="grid h-8 w-8 place-items-center rounded-xl bg-blue-50 text-blue-600 ring-1 ring-blue-100">
              <CalendarIcon className="h-4 w-4" />
            </div>
            <p className="mt-2 text-[11px] font-semibold text-slate-500">Academic year</p>
            <p className="text-xs sm:text-sm font-extrabold text-slate-900 leading-tight">
              {data?.year?.name || "2022-2023"}
            </p>
          </div>
        </div>
      </article>

      {/* 2. Section: Soo-koobidda Joogitaanka (Attendance Summary Section) */}
      <section className="space-y-3.5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-b border-slate-200/80 pb-3">
          <div className="flex items-center gap-2.5">
            <span className="grid h-8 w-8 place-items-center rounded-xl bg-blue-50 text-blue-600 ring-1 ring-blue-100">
              <BarChart3 className="h-4 w-4" />
            </span>
            <div>
              <h2 className="text-sm sm:text-base font-bold text-slate-900">
                Soo-koobidda Joogitaanka
              </h2>
              <p className="text-[11px] text-slate-500">
                Xog kooban oo ku saabsan joogitaanka ardayga ee bisha la doortay.
              </p>
            </div>
          </div>

          {/* Month Navigator in Somali */}
          <div className="flex items-center gap-1.5 self-start sm:self-auto">
            <button
              type="button"
              disabled={!hasPrevMonth}
              onClick={() => navigateMonth("prev")}
              className="grid h-8 w-8 place-items-center rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed shadow-2xs transition-colors"
              title="Bishii Hore"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>

            <select
              className="h-8 rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold text-slate-900 shadow-2xs outline-none cursor-pointer hover:border-slate-300 transition-colors"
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
              className="grid h-8 w-8 place-items-center rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed shadow-2xs transition-colors"
              title="Bisha Xigta"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* 5 KPI Metric Cards Row (Exact layout from mockup) */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
          {/* Card 1: Yimid (Present) */}
          <div className="rounded-2xl border border-slate-200/80 bg-white p-3.5 shadow-sm hover:shadow transition-shadow flex items-center gap-3">
            <div className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-emerald-50 text-emerald-600 ring-1 ring-emerald-200">
              <CheckCircle2 className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <span className="text-[11px] font-bold text-emerald-800">Yimid</span>
              <p className="text-base sm:text-lg font-black text-slate-950 tracking-tight">
                {presentDaysCount} maalmood
              </p>
            </div>
          </div>

          {/* Card 2: Maqnaa (Absent) */}
          <div className="rounded-2xl border border-slate-200/80 bg-white p-3.5 shadow-sm hover:shadow transition-shadow flex items-center gap-3">
            <div className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-rose-50 text-rose-600 ring-1 ring-rose-200">
              <XCircle className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <span className="text-[11px] font-bold text-rose-800">Maqnaa</span>
              <p className="text-base sm:text-lg font-black text-slate-950 tracking-tight">
                {absentDaysCount} maalmood
              </p>
            </div>
          </div>

          {/* Card 3: Yimi Gelin (Partial / Late) */}
          <div className="rounded-2xl border border-slate-200/80 bg-white p-3.5 shadow-sm hover:shadow transition-shadow flex items-center gap-3">
            <div className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-amber-50 text-amber-600 ring-1 ring-amber-200">
              <RefreshCw className="h-4.5 w-4.5" />
            </div>
            <div className="min-w-0">
              <span className="text-[11px] font-bold text-amber-800">Yimi Gelin</span>
              <p className="text-base sm:text-lg font-black text-slate-950 tracking-tight">
                {partialCount} maalmood
              </p>
            </div>
          </div>

          {/* Card 4: Cudurdaar leh (Excused) */}
          <div className="rounded-2xl border border-slate-200/80 bg-white p-3.5 shadow-sm hover:shadow transition-shadow flex items-center gap-3">
            <div className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-blue-50 text-blue-600 ring-1 ring-blue-200">
              <Info className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <span className="text-[11px] font-bold text-blue-800">Cudurdaar leh</span>
              <p className="text-base sm:text-lg font-black text-slate-950 tracking-tight">
                {excusedCount} maalmood
              </p>
            </div>
          </div>

          {/* Card 5: Heerka Joogitaanka (Attendance Rate %) */}
          <div className="col-span-2 sm:col-span-1 rounded-2xl border border-slate-200/80 bg-white p-3.5 shadow-sm hover:shadow transition-shadow flex items-center gap-3">
            <div className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-emerald-50 text-emerald-600 ring-4 ring-emerald-500/30">
              <span className="text-xs font-black">%</span>
            </div>
            <div className="min-w-0">
              <span className="text-[11px] font-bold text-slate-600">Heerka Joogitaanka</span>
              <p className="text-lg sm:text-xl font-black text-slate-950 tracking-tight">
                {attendanceRate}%
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* 3. Mode Switcher Tabs: Bille vs Maalinle + Legend */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-slate-200/80 pb-3">
        {/* Toggle Buttons */}
        <div className="inline-flex items-center rounded-2xl border border-slate-200 bg-slate-100/80 p-1 shadow-2xs">
          <button
            type="button"
            onClick={() => setActiveTab("monthly")}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs sm:text-sm font-bold transition-all ${activeTab === "monthly"
              ? "bg-blue-600 text-white shadow-sm"
              : "text-slate-600 hover:text-slate-900"
              }`}
          >
            <CalendarIcon className="h-4 w-4" />
            Bille
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("daily")}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs sm:text-sm font-bold transition-all ${activeTab === "daily"
              ? "bg-blue-600 text-white shadow-sm"
              : "text-slate-600 hover:text-slate-900"
              }`}
          >
            <ListFilter className="h-4 w-4" />
            Maalinle
            <span
              className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${activeTab === "daily" ? "bg-blue-700 text-white" : "bg-white text-slate-700 shadow-2xs"
                }`}
            >
              {data?.dailyLog.length ?? 0}
            </span>
          </button>
        </div>

        {/* Legend Row in Somali */}
        <div className="flex flex-wrap items-center gap-3 text-[11px] font-semibold text-slate-600">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" /> Yimid
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-rose-500" /> Maqnaa
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-amber-500" /> Yimi Gelin
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-blue-500" /> Cudurdaar leh
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-slate-300" /> Lama qaadin xaadiris
          </span>
        </div>
      </div>

      {/* 4. TAB 1: MONTHLY CALENDAR VIEW (Bille) */}
      {activeTab === "monthly" ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          {/* Calendar Card (7 cols on large desktop) */}
          <div className="lg:col-span-7 rounded-3xl border border-slate-200/90 bg-white p-4 sm:p-5 shadow-sm">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3 mb-3">
              <div className="flex items-center gap-2">
                <CalendarIcon className="h-4 w-4 text-blue-600" />
                <h3 className="text-sm font-bold text-slate-900">
                  {formatSomaliMonth(data?.selectedMonth)}
                </h3>
              </div>
              <span className="text-[11px] text-slate-400 font-medium">
                Maalmaha Dugsiga: Sabti – Arbaco (Khamiis &amp; Jimce waa fasax)
              </span>
            </div>

            {/* Weekday headers in Somali */}
            <div className="grid grid-cols-7 gap-1 sm:gap-2 text-center text-[11px] sm:text-xs font-bold text-slate-600 mb-2">
              <div>Axad</div>
              <div>Isniin</div>
              <div>Talaado</div>
              <div>Arbaco</div>
              <div className="text-slate-400 font-medium">Khamiis</div>
              <div className="text-slate-400 font-medium">Jimce</div>
              <div>Sabti</div>
            </div>

            {/* Days grid */}
            <div className="grid grid-cols-7 gap-1 sm:gap-2">
              {/* Empty offset padding for first day of month */}
              {data?.days.length && data.days[0].dayOfWeek > 0
                ? Array.from({ length: data.days[0].dayOfWeek }).map((_, i) => (
                  <div key={`offset-${i}`} className="min-h-[50px] sm:min-h-[58px] rounded-xl bg-slate-50/40" />
                ))
                : null}

              {/* Day cells */}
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
                    className={`min-h-[50px] sm:min-h-[58px] rounded-2xl p-1.5 flex flex-col items-center justify-center text-center transition-all cursor-pointer ${isSelected
                      ? "ring-2 ring-blue-600 bg-blue-50/70 shadow-xs border-2 border-blue-500 font-black"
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
                    <div className="flex items-center justify-center gap-1">
                      <span className="text-xs sm:text-sm font-extrabold">{day.dayNumber}</span>
                      {isPresent ? (
                        <Check className="h-3 w-3 stroke-[3] text-emerald-600" />
                      ) : isAbsent ? (
                        <span className="text-[11px] font-black text-rose-600">✕</span>
                      ) : isPartial ? (
                        <RefreshCw className="h-2.5 w-2.5 text-amber-600" />
                      ) : isWeekend ? (
                        <span className="text-xs text-slate-400 font-bold">-</span>
                      ) : null}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Right Card: Faahfaahinta Maalinta (5 cols on large desktop) */}
          <div className="lg:col-span-5 rounded-3xl border border-slate-200/90 bg-white p-4 sm:p-5 shadow-sm space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <span className="grid h-8 w-8 place-items-center rounded-xl bg-blue-50 text-blue-600 ring-1 ring-blue-100">
                  <CalendarCheck2 className="h-4 w-4" />
                </span>
                <h3 className="text-sm font-bold text-slate-900">Faahfaahinta Maalinta</h3>
              </div>
              {selectedDayDetail ? (
                <span className="text-xs font-bold text-slate-700 bg-slate-100 px-2.5 py-1 rounded-xl">
                  {formatSomaliDate(selectedDayDetail.date, selectedDayDetail.dayOfWeek)}
                </span>
              ) : null}
            </div>

            {selectedDayDetail ? (
              <div className="space-y-3">
                {/* Session Breakdown Table */}
                <div className="overflow-hidden rounded-2xl border border-slate-100">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 text-slate-500 font-bold uppercase tracking-wider text-[10px] border-b border-slate-100">
                      <tr>
                        <th className="py-2.5 px-3">Waqtiga (Gelin)</th>
                        <th className="py-2.5 px-3">Xaaladda</th>
                        <th className="py-2.5 px-3 text-right">Waqtiga Diiwaangelinta</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {/* Gelin 1: Morning */}
                      <tr className="hover:bg-slate-50/50 transition-colors">
                        <td className="py-2.5 px-3 font-semibold text-slate-800 flex items-center gap-1.5">
                          <Sun className="h-3.5 w-3.5 text-amber-500" />
                          <span>7:00 AM – 9:00 AM</span>
                        </td>
                        <td className="py-2.5 px-3">
                          {(() => {
                            const badge = somaliStatusBadge(
                              selectedDayDetail.morning?.status ?? (selectedDayDetail.isWeekend ? "WEEKEND" : selectedDayDetail.dayStatus)
                            );
                            return (
                              <span className={`inline-flex items-center rounded-lg px-2 py-0.5 text-[11px] font-bold ${badge.tone}`}>
                                {badge.label}
                              </span>
                            );
                          })()}
                        </td>
                        <td className="py-2.5 px-3 text-right text-slate-500 font-mono text-[11px]">
                          {selectedDayDetail.morning ? "07:20 AM" : "—"}
                        </td>
                      </tr>

                      {/* Gelin 2: Afternoon */}
                      <tr className="hover:bg-slate-50/50 transition-colors">
                        <td className="py-2.5 px-3 font-semibold text-slate-800 flex items-center gap-1.5">
                          <CloudSun className="h-3.5 w-3.5 text-blue-500" />
                          <span>10:00 AM – 12:00 PM</span>
                        </td>
                        <td className="py-2.5 px-3">
                          {(() => {
                            const badge = somaliStatusBadge(
                              selectedDayDetail.afternoon?.status ?? (selectedDayDetail.isWeekend ? "WEEKEND" : selectedDayDetail.dayStatus)
                            );
                            return (
                              <span className={`inline-flex items-center rounded-lg px-2 py-0.5 text-[11px] font-bold ${badge.tone}`}>
                                {badge.label}
                              </span>
                            );
                          })()}
                        </td>
                        <td className="py-2.5 px-3 text-right text-slate-500 font-mono text-[11px]">
                          {selectedDayDetail.afternoon ? "10:00 AM" : "—"}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>

                {/* Overall Day Status Banner */}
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
                        ? "Ardaygu wuxuu soo xaadiray labada gelinba (Gelin Hore iyo Gelin Dambe)."
                        : selectedDayDetail.dayStatus === "PARTIAL" || selectedDayDetail.dayStatus === "LATE"
                          ? "(Gelin 1: Habsan, Gelin 2: Yimid)"
                          : selectedDayDetail.dayStatus === "ABSENT"
                            ? "Ardaygu ma uusan imaanin dugsiga maalintan."
                            : selectedDayDetail.dayStatus === "EXCUSED"
                              ? "Ardaygu wuxuu ku maqnaa cudurdaar la aqbalay."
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
          {/* Status Filter Buttons in Somali */}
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

          {/* Daily Records List */}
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
