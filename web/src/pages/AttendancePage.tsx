import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  Check,
  Moon,
  Search,
  Send,
  Sun,
  Users,
  X,
  ClipboardCheck,
  CalendarDays,
  CalendarRange,
  FileSpreadsheet,
  CheckCircle2,
  Clock,
  ShieldAlert,
  GraduationCap,
  Layers,
  Calendar,
  School,
  FileText,
  ChevronLeft,
  ChevronRight,
  Info,
  Pencil,
} from "lucide-react";
import { api } from "../lib/api";

type Options = {
  schools: Array<{
    id: string;
    name: string;
    year: { id: string; name: string };
    classes: Array<{ id: string; label: string; sections: Array<{ id: string; name: string; students: number }> }>;
    years?: Array<{
      id: string;
      name: string;
      isCurrent: boolean;
      classes: Array<{ id: string; label: string; sections: Array<{ id: string; name: string; students: number }> }>;
    }>;
  }>;
};

type DayStatus = {
  year: string;
  level: string;
  section: string;
  currentYear: boolean;
  students: number;
  morning: { recorded: boolean; complete: boolean; marked: number };
  afternoon: { recorded: boolean; complete: boolean; marked: number };
};

type Sheet = {
  year: string;
  level: string;
  section: string;
  currentYear: boolean;
  students: number;
  morningRecorded: boolean;
  afternoonRecorded: boolean;
  rows: Array<{
    enrollmentId: string;
    number: number;
    rollNumber: number;
    permanentId: string;
    photoUrl: string | null;
    student: string;
    status: "PRESENT" | "ABSENT" | "LATE" | "EXCUSED" | null;
    note: string;
  }>;
};

type MonthlyAbsences = {
  period?: "week" | "month" | "year" | string;
  month: string;
  year: { id: string; name: string } | null;
  range?: { start: string; end: string } | null;
  classes: Array<{
    classId: string;
    label: string;
    sections: Array<{
      sectionId: string;
      section: string;
      students: number;
      days: Array<{ date: string; session: string; absent: number; late: number; excused: number }>;
    }>;
  }>;
  students: Array<{
    enrollmentId: string;
    sectionId: string;
    permanentId: string;
    rollNumber: number;
    name: string;
    level: string;
    section: string;
    summary?: {
      present: number;
      absent: number;
      late: number;
      excused: number;
      total: number;
      rate: number | null;
    };
    days: Array<{ date: string; session: string; status: string; note: string }>;
  }>;
};

const statuses = [
  { value: "PRESENT", label: "Present", color: "#16A34A" },
  { value: "ABSENT", label: "Absent", color: "#DC2626" },
  { value: "LATE", label: "Late", color: "#D97706" },
  { value: "EXCUSED", label: "Excused", color: "#7C3AED" },
] as const;

function draftKey(sectionId: string, date: string, session: string) {
  return `emp_attendance_draft:${sectionId}:${date}:${session}`;
}

export function AttendancePage({
  adminMode = false,
  initialView = "take",
  lockView = false,
  filterYearId,
  filterClassId,
  filterSectionId,
}: {
  adminMode?: boolean;
  initialView?: "take" | "month";
  lockView?: boolean;
  filterYearId?: string;
  filterClassId?: string;
  filterSectionId?: string;
}) {
  const [options, setOptions] = useState<Options | null>(null);
  const [schoolId, setSchoolId] = useState("");
  const [classId, setClassId] = useState("");
  const [sectionId, setSectionId] = useState("");
  const [date, setDate] = useState("");
  const [session, setSession] = useState<"MORNING" | "AFTERNOON" | "">("");
  const [dayStatus, setDayStatus] = useState<DayStatus | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [editing, setEditing] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [rows, setRows] = useState<Sheet["rows"]>([]);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState("");
  const [notice, setNotice] = useState<{ kind: "success" | "error"; title: string; message: string } | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);
  const [loadedKey, setLoadedKey] = useState("");
  const [studentQuery, setStudentQuery] = useState("");
  const [page, setPage] = useState(1);
  const [draftClosed, setDraftClosed] = useState(false);
  const [view, setView] = useState<"take" | "month">(initialView);
  const [month, setMonth] = useState(new Date().toISOString().slice(0, 7));
  const [monthYearId, setMonthYearId] = useState("");
  const [monthClassId, setMonthClassId] = useState("");
  const [monthSectionId, setMonthSectionId] = useState("");
  const [monthQuery, setMonthQuery] = useState("");
  const [reportPeriod, setReportPeriod] = useState<"week" | "month" | "year">("month");
  const [reportLayout, setReportLayout] = useState<"summary" | "matrix">("matrix");
  const [reportStatusFilter, setReportStatusFilter] = useState<"ALL" | "ABSENT" | "PERFECT" | "NO_DATA">("ALL");
  const [reportSort, setReportSort] = useState<"ROLL" | "HIGHEST" | "ABSENCES">("ROLL");
  const [expandedStudentId, setExpandedStudentId] = useState<string | null>(null);
  const controlledMonth = filterYearId !== undefined;
  const yearForMonth = controlledMonth ? filterYearId : monthYearId;
  const classForMonth = controlledMonth ? filterClassId ?? "" : monthClassId;
  const sectionForMonth = controlledMonth ? filterSectionId ?? "" : monthSectionId;
  const [monthly, setMonthly] = useState<MonthlyAbsences | null>(null);

  useEffect(() => {
    api<Options>("/api/v1/attendance/options")
      .then((data) => {
        setOptions(data);
        setSchoolId(data.schools[0]?.id ?? "");
      })
      .catch((caught: unknown) => setError(caught instanceof Error ? caught.message : "Could not load attendance."));
  }, []);

  const school = options?.schools.find((item) => item.id === schoolId) ?? options?.schools[0];
  const classGroup = school?.classes.find((item) => item.id === classId);
  const section = classGroup?.sections.find((item) => item.id === sectionId);
  const setupReady = Boolean(classId && sectionId && date);

  useEffect(() => {
    if (!setupReady || !sectionId) {
      setDayStatus(null);
      return;
    }
    api<DayStatus>(`/api/v1/attendance/day-status?sectionId=${sectionId}&date=${date}`)
      .then(setDayStatus)
      .catch((caught: unknown) => setError(caught instanceof Error ? caught.message : "Could not load session status."));
  }, [setupReady, sectionId, date]);

  useEffect(() => {
    if (!sectionId || !date) {
      setSheet(null);
      setRows([]);
      return;
    }
    const selectionKey = `${sectionId}:${date}:${session}`;
    const sessionQuery = session ? `&session=${session}` : "";
    api<Sheet>(`/api/v1/attendance-sheet?sectionId=${sectionId}&date=${date}${sessionQuery}`)
      .then((data) => {
        if (session) {
          const draftRaw = localStorage.getItem(draftKey(sectionId, date, session));
          if (draftRaw) {
            try {
              const draft = JSON.parse(draftRaw) as Sheet["rows"];
              if (Array.isArray(draft) && draft.length) {
                setSheet(data);
                setRows(draft);
                setEditing(true);
                setDirty(true);
                setLoadedKey(selectionKey);
                setSaved("Draft restored on this device.");
                return;
              }
            } catch {
              /* ignore bad draft */
            }
          }
        }
        const hasSaved = Boolean(session) && data.rows.some((row) => row.status);
        setSheet(data);
        setRows(data.rows);
        setEditing(!hasSaved);
        setDirty(false);
        setLoadedKey(selectionKey);
      })
      .catch((caught: unknown) => setError(caught instanceof Error ? caught.message : "Could not load the sheet."));
  }, [sectionId, date, session, reloadKey]);

  useEffect(() => {
    if (view !== "month" || !adminMode) return;
    if (!yearForMonth || !classForMonth || !sectionForMonth) {
      setMonthly(null);
      return;
    }
    const params = new URLSearchParams({
      period: reportPeriod,
      month,
      academicYearId: yearForMonth,
      classId: classForMonth,
      sectionId: sectionForMonth,
    });
    if (monthQuery.trim()) params.set("q", monthQuery.trim());
    api<MonthlyAbsences>(`/api/v1/attendance/monthly-absences?${params}`)
      .then(setMonthly)
      .catch((caught: unknown) => setError(caught instanceof Error ? caught.message : "Could not load attendance report."));
  }, [view, adminMode, reportPeriod, month, yearForMonth, classForMonth, sectionForMonth, monthQuery, reloadKey]);

  useEffect(() => {
    setNotice(null);
    setDraftClosed(false);
  }, [sectionId, date, session]);

  useEffect(() => {
    setPage(1);
  }, [studentQuery, sectionId, date, session]);

  useEffect(() => {
    if (notice?.kind !== "success") return;
    const timer = window.setTimeout(() => setNotice(null), 4500);
    return () => window.clearTimeout(timer);
  }, [notice]);

  useEffect(() => {
    if (!dirty) return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [dirty]);

  const counts = useMemo(
    () => ({
      present: rows.filter((row) => row.status === "PRESENT").length,
      absent: rows.filter((row) => row.status === "ABSENT").length,
      late: rows.filter((row) => row.status === "LATE").length,
      excused: rows.filter((row) => row.status === "EXCUSED").length,
    }),
    [rows]
  );

  const visibleRows = rows.filter((row) =>
    `${row.student} ${row.permanentId} ${row.rollNumber}`.toLowerCase().includes(studentQuery.trim().toLowerCase())
  );
  const pageSize = 10;
  const pageCount = Math.max(1, Math.ceil(visibleRows.length / pageSize));
  const currentPage = Math.min(page, pageCount);
  const pageStart = (currentPage - 1) * pageSize;
  const pagedRows = visibleRows.slice(pageStart, pageStart + pageSize);
  const pageNumbers = Array.from({ length: pageCount }, (_, index) => index + 1).filter(
    (number) => pageCount <= 7 || number === 1 || number === pageCount || Math.abs(number - currentPage) <= 1
  );
  const totalStudents = sheet?.students ?? rows.length;
  const locked = Boolean(session) && !editing;
  const canMark = Boolean(session) && !locked && !submitting;
  const selectionReady = loadedKey === `${sectionId}:${date}:${session}`;
  const submitted = selectionReady && Boolean(session) && !editing && !dirty && rows.some((row) => row.status);
  const showActions = Boolean(session && sheet?.currentYear && selectionReady && !submitted && !draftClosed && rows.length > 0);

  function markDirty(next: Sheet["rows"]) {
    setRows(next);
    setDirty(true);
    setSaved("");
  }

  function setStatus(enrollmentId: string, status: Sheet["rows"][number]["status"]) {
    if (!canMark) return;
    markDirty(
      rows.map((row) =>
        row.enrollmentId === enrollmentId
          ? { ...row, status, note: status === "ABSENT" || status === "EXCUSED" ? row.note : "" }
          : row
      )
    );
  }

  function setNote(enrollmentId: string, note: string) {
    if (!canMark) return;
    markDirty(rows.map((row) => (row.enrollmentId === enrollmentId ? { ...row, note } : row)));
  }

  function markAllPresent() {
    if (!canMark) return;
    markDirty(rows.map((row) => ({ ...row, status: "PRESENT", note: "" })));
  }

  function clearAll() {
    if (!canMark) return;
    markDirty(rows.map((row) => ({ ...row, status: null, note: "" })));
  }

  function cancel() {
    if (sectionId && session) localStorage.removeItem(draftKey(sectionId, date, session));
    setDirty(false);
    setSaved("");
    setReloadKey((current) => current + 1);
  }

  function saveDraft() {
    if (!sectionId || !session) return;
    try {
      localStorage.setItem(draftKey(sectionId, date, session), JSON.stringify(rows));
    } catch {
      setNotice({ kind: "error", title: "Draft was not saved", message: "The draft could not be saved on this device." });
      return;
    }
    setDirty(false);
    setEditing(false);
    setDraftClosed(true);
    setSaved("");
    setNotice({
      kind: "success",
      title: "Draft saved successfully!",
      message: "The attendance draft has been saved on this device.",
    });
  }

  async function submit() {
    if (submittingRef.current || submitted) return;
    submittingRef.current = true;
    setSubmitting(true);
    setSaved("");
    const marked = rows.filter((row) => row.status);
    if (!marked.length) {
      submittingRef.current = false;
      setSubmitting(false);
      setNotice({ kind: "error", title: "Attendance was not submitted", message: "Mark at least one student before submitting." });
      return;
    }
    try {
      await api("/api/v1/attendance-sheet", {
        method: "PUT",
        body: JSON.stringify({
          sectionId,
          date,
          session,
          rows: marked.map((row) => ({ enrollmentId: row.enrollmentId, status: row.status, note: row.note })),
        }),
      });
    } catch (caught) {
      setNotice({
        kind: "error",
        title: "Attendance was not submitted",
        message: caught instanceof Error ? caught.message : "Could not submit attendance.",
      });
      return;
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
    if (sectionId && session) localStorage.removeItem(draftKey(sectionId, date, session));
    setDirty(false);
    setEditing(false);
    setNotice({
      kind: "success",
      title: "Attendance submitted successfully!",
      message: "The attendance session has been recorded successfully.",
    });
    try {
      const data = await api<Sheet>(`/api/v1/attendance-sheet?sectionId=${sectionId}&date=${date}&session=${session}`);
      setSheet(data);
      setRows(data.rows);
      const status = await api<DayStatus>(`/api/v1/attendance/day-status?sectionId=${sectionId}&date=${date}`);
      setDayStatus(status);
    } catch {
      /* The save already succeeded. Keep the submitted marks on screen. */
    }
  }

  function sessionHint(value: "MORNING" | "AFTERNOON") {
    const info = value === "MORNING" ? dayStatus?.morning : dayStatus?.afternoon;
    if (!info) return "Choose class and section first";
    if (info.complete) return `Submitted · ${info.marked}/${dayStatus?.students ?? info.marked}`;
    if (info.recorded) return `Partial · ${info.marked}/${dayStatus?.students ?? 0}`;
    return "Not recorded";
  }

  /* =========================================================================
     VIEW: MONTHLY REPORT (Admin)
     ========================================================================= */
  if (view === "month" && adminMode) {
    const monthYears = school?.years ?? [];
    const monthYear = monthYears.find((item) => item.id === yearForMonth);
    const monthClasses = monthYear?.classes ?? [];
    const monthSections = monthClasses.find((item) => item.id === classForMonth)?.sections ?? [];
    const monthReady = Boolean(yearForMonth && classForMonth && sectionForMonth);

    return (
      <div className="space-y-5">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="grid h-11 w-11 place-items-center rounded-2xl bg-blue-50 text-blue-600 ring-1 ring-blue-100">
              <FileSpreadsheet className="h-6 w-6" />
            </span>
            <div>
              <h2 className="text-xl sm:text-2xl font-extrabold text-slate-950">Attendance Reports</h2>
              <p className="text-xs sm:text-sm font-medium text-slate-500">
                Review attendance for the last 7 days, a specific month, or the full academic year.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {/* Period Switcher */}
            <div className="inline-flex rounded-xl border border-slate-200 bg-slate-100/80 p-1">
              {(
                [
                  { id: "week", label: "Last 7 Days" },
                  { id: "month", label: "Monthly" },
                  { id: "year", label: "Full Year" },
                ] as const
              ).map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => {
                    setReportPeriod(p.id);
                    setReportLayout(p.id === "year" ? "summary" : "matrix");
                  }}
                  className={`rounded-lg px-3 py-1.5 text-xs font-bold transition cursor-pointer ${reportPeriod === p.id
                    ? "bg-white text-blue-700 shadow-2xs"
                    : "text-slate-600 hover:text-slate-900"
                    }`}
                >
                  {p.label}
                </button>
              ))}
            </div>

            {reportPeriod !== "year" && (
              <div className="inline-flex rounded-xl border border-slate-200 bg-slate-100/80 p-1">
                <button
                  type="button"
                  onClick={() => setReportLayout("summary")}
                  className={`rounded-lg px-2.5 py-1.5 text-xs font-bold transition cursor-pointer ${reportLayout === "summary" ? "bg-white text-slate-900 shadow-2xs" : "text-slate-600"
                    }`}
                >
                  Summary
                </button>
                <button
                  type="button"
                  onClick={() => setReportLayout("matrix")}
                  className={`rounded-lg px-2.5 py-1.5 text-xs font-bold transition cursor-pointer ${reportLayout === "matrix" ? "bg-white text-slate-900 shadow-2xs" : "text-slate-600"
                    }`}
                >
                  Matrix
                </button>
              </div>
            )}

            {lockView ? null : (
              <button
                type="button"
                className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs sm:text-sm font-bold text-slate-700 hover:bg-slate-50 transition-colors shadow-2xs cursor-pointer"
                onClick={() => setView("take")}
              >
                <ClipboardCheck className="h-4 w-4 text-blue-600" />
                Take attendance
              </button>
            )}
          </div>
        </div>

        {/* Filters Card */}
        <div className={`grid gap-3 rounded-3xl border border-slate-200/90 bg-white p-4 sm:p-5 shadow-xs ${controlledMonth ? (reportPeriod === "month" ? "md:grid-cols-2 lg:grid-cols-4" : "md:grid-cols-3") : reportPeriod === "month" ? "md:grid-cols-3 lg:grid-cols-6" : "md:grid-cols-2 lg:grid-cols-5"}`}>
          {controlledMonth ? null : (
            <>
              <label className="text-xs font-bold text-slate-600">
                <span className="flex items-center gap-1.5 mb-1.5">
                  <CalendarDays className="h-3.5 w-3.5 text-blue-600" />
                  Academic year
                </span>
                <select
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-800 focus:border-blue-500 focus:ring-2 focus:ring-blue-100 transition-all cursor-pointer"
                  value={monthYearId}
                  onChange={(event) => { setMonthYearId(event.target.value); setMonthClassId(""); setMonthSectionId(""); }}
                >
                  <option value="">Choose year</option>
                  {monthYears.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
                </select>
              </label>

              <label className="text-xs font-bold text-slate-600">
                <span className="flex items-center gap-1.5 mb-1.5">
                  <GraduationCap className="h-3.5 w-3.5 text-blue-600" />
                  Class / Form
                </span>
                <select
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-800 focus:border-blue-500 focus:ring-2 focus:ring-blue-100 transition-all cursor-pointer disabled:bg-slate-50 disabled:text-slate-400"
                  value={monthClassId}
                  disabled={!monthYearId}
                  onChange={(event) => { setMonthClassId(event.target.value); setMonthSectionId(""); }}
                >
                  <option value="">Choose class</option>
                  {monthClasses.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
                </select>
              </label>

              <label className="text-xs font-bold text-slate-600">
                <span className="flex items-center gap-1.5 mb-1.5">
                  <Layers className="h-3.5 w-3.5 text-blue-600" />
                  Section
                </span>
                <select
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-800 focus:border-blue-500 focus:ring-2 focus:ring-blue-100 transition-all cursor-pointer disabled:bg-slate-50 disabled:text-slate-400"
                  value={monthSectionId}
                  disabled={!monthClassId}
                  onChange={(event) => setMonthSectionId(event.target.value)}
                >
                  <option value="">Choose section</option>
                  {monthSections.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
                </select>
              </label>
            </>
          )}

          {reportPeriod === "month" && (
            <label className="text-xs font-bold text-slate-600">
              <span className="flex items-center gap-1.5 mb-1.5">
                <Calendar className="h-3.5 w-3.5 text-blue-600" />
                Month
              </span>
              <input
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-800 focus:border-blue-500 focus:ring-2 focus:ring-blue-100 transition-all cursor-pointer"
                type="month"
                value={month}
                onChange={(event) => setMonth(event.target.value)}
              />
            </label>
          )}

          <label className="text-xs font-bold text-slate-600">
            <span className="flex items-center gap-1.5 mb-1.5">
              <Search className="h-3.5 w-3.5 text-blue-600" />
              Search student
            </span>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                className="w-full rounded-xl border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm font-medium focus:border-blue-500 focus:ring-2 focus:ring-blue-100 transition-all disabled:bg-slate-50 disabled:text-slate-400"
                placeholder="Name or student ID..."
                value={monthQuery}
                onChange={(event) => setMonthQuery(event.target.value)}
                disabled={!monthReady}
              />
            </div>
          </label>

          <label className="text-xs font-bold text-slate-600">
            <span className="block mb-1.5">Filter by Status</span>
            <select
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-800 focus:border-blue-500 focus:ring-2 focus:ring-blue-100 transition-all cursor-pointer disabled:bg-slate-50 disabled:text-slate-400"
              value={reportStatusFilter}
              disabled={!monthReady}
              onChange={(event) => setReportStatusFilter(event.target.value as "ALL" | "ABSENT" | "PERFECT" | "NO_DATA")}
            >
              <option value="ALL">All Students</option>
              <option value="PERFECT">100% Attendance</option>
              <option value="ABSENT">Has Absences</option>
              <option value="NO_DATA">No Records</option>
            </select>
          </label>

          <label className="text-xs font-bold text-slate-600">
            <span className="block mb-1.5">Sort Students</span>
            <select
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-800 focus:border-blue-500 focus:ring-2 focus:ring-blue-100 transition-all cursor-pointer disabled:bg-slate-50 disabled:text-slate-400"
              value={reportSort}
              disabled={!monthReady}
              onChange={(event) => setReportSort(event.target.value as "ROLL" | "HIGHEST" | "ABSENCES")}
            >
              <option value="ROLL">Roll Number</option>
              <option value="HIGHEST">Highest Attendance</option>
              <option value="ABSENCES">Most Absences</option>
            </select>
          </label>
        </div>

        {error ? <p className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-700">{error}</p> : null}

        {monthReady ? (
          <>
            {monthly?.range ? (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-blue-100 bg-blue-50/60 px-4 py-2.5 text-xs font-semibold text-blue-900">
                <span>
                  Showing{" "}
                  <strong>
                    {reportPeriod === "week"
                      ? "Last 7 Days"
                      : reportPeriod === "year"
                        ? `Full Year (${monthly.year?.name || ""})`
                        : month}
                  </strong>
                  : {monthly.range.start} to {monthly.range.end}
                </span>
                <span className="text-blue-700">{(monthly.students ?? []).length} students</span>
              </div>
            ) : null}

            {monthly && (monthly.students ?? []).length > 0 && (monthly.students ?? []).every((s) => s.days.length === 0) && reportPeriod !== "year" ? (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50/80 px-4 py-3 text-xs text-amber-900">
                <div>
                  <span className="font-bold">No attendance recorded in this {reportPeriod === "week" ? "7-day window" : `month (${month})`}.</span>{" "}
                  <span className="text-amber-800">Try another month or view the full academic year.</span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setReportPeriod("year");
                    setReportLayout("summary");
                  }}
                  className="rounded-xl bg-amber-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-amber-700 transition cursor-pointer"
                >
                  View Full Year
                </button>
              </div>
            ) : null}

            {reportLayout === "summary" || reportPeriod === "year" ? (
              <AttendanceSummaryReport
                students={monthly?.students ?? []}
                statusFilter={reportStatusFilter}
                sortBy={reportSort}
                expandedStudentId={expandedStudentId}
                onToggleExpand={(id) => setExpandedStudentId((cur) => (cur === id ? null : id))}
              />
            ) : (
              <>
                <AttendanceLegend />
                <MonthlyAttendanceTable
                  month={month}
                  yearName={monthly?.year?.name || monthYear?.name || ""}
                  period={reportPeriod}
                  range={monthly?.range ?? null}
                  students={monthly?.students ?? []}
                  statusFilter={reportStatusFilter}
                  sortBy={reportSort}
                  onMonthChange={setMonth}
                  onRecordSaved={() => setReloadKey((k) => k + 1)}
                />
              </>
            )}
          </>
        ) : (
          <div className="rounded-3xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center shadow-xs">
            <div className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-blue-50 text-blue-600 mb-3">
              <FileSpreadsheet className="h-6 w-6" />
            </div>
            <p className="text-base font-bold text-slate-800">Select Section to View Monthly Report</p>
            <p className="mt-1 text-sm text-slate-500 max-w-md mx-auto">
              Choose the academic year, Class / Form, and Section to see this section's monthly attendance matrix.
            </p>
          </div>
        )}
      </div>
    );
  }

  /* =========================================================================
     VIEW: TAKE ATTENDANCE
     ========================================================================= */
  return (
    <div className="mx-auto w-full space-y-5">
      {notice ? (
        <div
          role="status"
          className={`flex items-start gap-3 rounded-2xl border p-4 shadow-sm animate-in fade-in-50 duration-200 ${notice.kind === "success" ? "border-emerald-200 bg-emerald-50" : "border-red-200 bg-red-50"
            }`}
        >
          <span
            className={`grid h-9 w-9 shrink-0 place-items-center rounded-full text-white ${notice.kind === "success" ? "bg-emerald-600" : "bg-red-600"
              }`}
          >
            {notice.kind === "success" ? <Check className="h-5 w-5 stroke-[3]" /> : <X className="h-5 w-5 stroke-[3]" />}
          </span>
          <div className="min-w-0">
            <span className={`block text-sm font-bold ${notice.kind === "success" ? "text-emerald-950" : "text-red-950"}`}>
              {notice.title}
            </span>
            <span className={`block text-xs font-medium ${notice.kind === "success" ? "text-emerald-800" : "text-red-800"}`}>
              {notice.message}
            </span>
          </div>
        </div>
      ) : null}

      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="grid h-11 w-11 place-items-center rounded-2xl bg-blue-50 text-blue-600 ring-1 ring-blue-100">
            <ClipboardCheck className="h-6 w-6" />
          </span>
          <div>
            <h2 className="text-xl sm:text-2xl font-extrabold text-slate-950">Take attendance</h2>
            <p className="text-xs sm:text-sm font-medium text-slate-500">
              Select class, section, and session to record attendance.
            </p>
          </div>
        </div>

        {adminMode && !lockView ? (
          <button
            type="button"
            className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs sm:text-sm font-bold text-slate-700 hover:bg-slate-50 transition-colors shadow-2xs cursor-pointer"
            onClick={() => setView("month")}
          >
            <FileSpreadsheet className="h-4 w-4 text-blue-600" />
            Monthly report
          </button>
        ) : null}
      </div>

      {/* Filter and Selection Section */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-stretch">
        <div className="grid flex-1 gap-3 rounded-3xl border border-slate-200/90 bg-white p-4 sm:p-5 shadow-xs sm:grid-cols-2 lg:grid-cols-4">
          {options && options.schools.length > 1 ? (
            <Field label="School" icon={School}>
              <select
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-800 focus:border-blue-500 focus:ring-2 focus:ring-blue-100 transition-all cursor-pointer"
                value={school?.id ?? ""}
                onChange={(event) => {
                  setSchoolId(event.target.value);
                  setClassId("");
                  setSectionId("");
                  setSession("");
                }}
              >
                {options.schools.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
              </select>
            </Field>
          ) : null}

          <Field label="Academic year" icon={CalendarDays}>
            <input
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-semibold text-slate-700"
              value={school?.year.name ?? "No current year"}
              readOnly
            />
          </Field>

          <Field label="Class / Form" icon={GraduationCap}>
            <select
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-800 focus:border-blue-500 focus:ring-2 focus:ring-blue-100 transition-all cursor-pointer"
              value={classId}
              onChange={(event) => {
                setClassId(event.target.value);
                setSectionId("");
                setSession("");
              }}
            >
              <option value="">Choose class</option>
              {school?.classes.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
            </select>
          </Field>

          <Field label="Section" icon={Layers}>
            <select
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-800 focus:border-blue-500 focus:ring-2 focus:ring-blue-100 transition-all cursor-pointer disabled:bg-slate-50 disabled:text-slate-400"
              value={sectionId}
              disabled={!classId}
              onChange={(event) => {
                setSectionId(event.target.value);
                setSession("");
              }}
            >
              <option value="">Choose section</option>
              {classGroup?.sections.map((item) => <option key={item.id} value={item.id}>Section {item.name}</option>)}
            </select>
          </Field>

          <Field label="Date" icon={Calendar}>
            <div className="flex items-center gap-1.5">
              <input
                className={`w-full rounded-xl border bg-white px-3 py-2 text-sm font-semibold text-slate-800 focus:border-blue-500 focus:ring-2 focus:ring-blue-100 transition-all cursor-pointer ${!date ? "border-amber-400 ring-2 ring-amber-100/70" : "border-slate-200"
                  }`}
                type="date"
                value={date}
                onChange={(event) => {
                  setDate(event.target.value);
                  setSession("");
                }}
              />
              <button
                type="button"
                onClick={() => {
                  setDate(new Date().toISOString().slice(0, 10));
                  setSession("");
                }}
                className="shrink-0 rounded-xl border border-blue-200 bg-blue-50 px-2.5 py-2 text-xs font-bold text-blue-700 hover:bg-blue-100 transition cursor-pointer"
                title="Select today's date"
              >
                Today
              </button>
            </div>
          </Field>
        </div>

        <div className="hidden md:block lg:w-60 lg:shrink-0">
          <TotalStudentsCard count={totalStudents} />
        </div>
      </div>

      {/* Session Selection / Empty State */}
      {setupReady ? (
        sheet ? (
          totalStudents === 0 ? (
            <div className="rounded-3xl border border-slate-200/90 bg-white p-10 text-center max-w-xl mx-auto shadow-xs">
              <div className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-slate-100 text-slate-500 mb-3.5">
                <Users className="h-7 w-7" />
              </div>
              <h3 className="text-base font-bold text-slate-900">No Students in This Section</h3>
              <p className="mt-1 text-xs text-slate-500 max-w-sm mx-auto">
                There are currently no active students enrolled in {classGroup?.label || "this class"}{" "}
                {section ? `— Section ${section.name}` : ""}.
              </p>
            </div>
          ) : (
            <>
              <div className="grid gap-3 sm:grid-cols-2 lg:max-w-3xl">
                <SessionCard
                  value="MORNING"
                  label="Morning session"
                  hint={sessionHint("MORNING")}
                  selected={session === "MORNING"}
                  idleTone="green"
                  onSelect={() => setSession("MORNING")}
                />
                <SessionCard
                  value="AFTERNOON"
                  label="Afternoon session"
                  hint={sessionHint("AFTERNOON")}
                  selected={session === "AFTERNOON"}
                  idleTone="white"
                  onSelect={() => setSession("AFTERNOON")}
                />
              </div>

              {!session ? (
                <div className="rounded-2xl border border-blue-200/80 bg-blue-50/70 p-4 text-xs font-semibold text-blue-800 flex items-center gap-2">
                  <Info className="h-4 w-4 shrink-0 text-blue-600" />
                  The student list is ready. Please choose either Morning or Afternoon session before marking attendance.
                </div>
              ) : null}

              <div className="md:hidden">
                <TotalStudentsCard count={totalStudents} />
              </div>
            </>
          )
        ) : (
          <div className="rounded-2xl border border-slate-200/80 bg-white p-6 text-center text-xs text-slate-500">
            Loading section attendance...
          </div>
        )
      ) : !adminMode && options && (!school || !school.classes || school.classes.length === 0) ? (
        <div className="rounded-2xl border border-amber-200/80 bg-amber-50/60 p-6 text-center">
          <div className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-amber-100 text-amber-700">
            <GraduationCap className="h-6 w-6" />
          </div>
          <h3 className="mt-3 text-base font-bold text-slate-900">No Attendance Classes Assigned</h3>
          <p className="mt-1 text-sm text-slate-600 max-w-md mx-auto">
            You do not have any assigned classes to take attendance for. Please contact your school administrator to configure your assigned classes.
          </p>
        </div>
      ) : (
        <div className="rounded-2xl border border-amber-200/80 bg-amber-50/70 p-4 text-xs font-semibold text-amber-800 flex items-center gap-2">
          <Info className="h-4 w-4 shrink-0 text-amber-600" />
          Choose Class / Form, Section, and Date first. Then Morning or Afternoon session will appear.
        </div>
      )}

      {/* Student List Section */}
      {setupReady && sheet && totalStudents > 0 ? (
        <section className={`space-y-4 ${showActions ? "pb-28 md:pb-0" : ""}`}>
          {/* Mobile Student Cards View */}
          <div className="space-y-3 md:hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 pb-3">
              <div>
                <h3 className="text-base font-bold text-slate-950">Student Attendance</h3>
                <p className="text-xs font-semibold text-slate-500">
                  {sheet.level} · Section {sheet.section}
                  {session ? ` · ${session === "MORNING" ? "Morning Session" : "Afternoon Session"}` : ""}
                </p>
              </div>
              <div className="flex gap-2">
                {locked ? (
                  <button
                    type="button"
                    className="rounded-xl border border-blue-200 bg-white px-3 py-1.5 text-xs font-bold text-blue-700 shadow-2xs"
                    onClick={() => { setDraftClosed(false); setEditing(true); }}
                  >
                    Edit
                  </button>
                ) : null}
                <button
                  type="button"
                  disabled={!canMark}
                  className="rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-700 disabled:opacity-50 shadow-2xs"
                  onClick={markAllPresent}
                >
                  All present
                </button>
              </div>
            </div>

            <SearchField value={studentQuery} onChange={setStudentQuery} />

            {visibleRows.map((row) => (
              <article key={row.enrollmentId} className="relative overflow-visible rounded-3xl border border-slate-200/90 bg-white p-4 shadow-xs">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <span className="grid h-9 w-9 place-items-center rounded-full bg-blue-100 text-blue-700 font-bold text-xs shrink-0">
                      {row.student.charAt(0).toUpperCase()}
                    </span>
                    <div>
                      <p className="text-sm font-bold text-slate-950">{row.student}</p>
                      <p className="font-mono text-xs font-semibold text-blue-700">{row.permanentId}</p>
                    </div>
                  </div>
                  <span className="shrink-0 rounded-xl bg-slate-100 px-2.5 py-1 text-xs font-bold text-slate-700">
                    Roll #{String(row.rollNumber).padStart(2, "0")}
                  </span>
                </div>

                <div className={`mt-4 grid grid-cols-4 gap-2 ${canMark ? "" : "pointer-events-none"} ${session ? "" : "opacity-50"}`}>
                  {statuses.map((item) => (
                    <div key={item.value} className="flex flex-col items-center gap-1.5">
                      <StatusMark
                        active={row.status === item.value}
                        color={item.color}
                        disabled={!canMark}
                        size="lg"
                        onSelect={() => setStatus(row.enrollmentId, item.value)}
                      />
                      <span className="text-[11px] font-bold" style={{ color: row.status === item.value ? item.color : "#94a3b8" }}>
                        {item.label}
                      </span>
                    </div>
                  ))}
                </div>

                <ReasonField row={row} canMark={canMark} onChange={(value) => setNote(row.enrollmentId, value)} />
              </article>
            ))}

            {!visibleRows.length ? (
              <p className="rounded-3xl border border-dashed border-slate-200 p-8 text-center text-xs font-medium text-slate-400">
                No students found in this section.
              </p>
            ) : null}
          </div>

          {/* Desktop Student Table View */}
          <div className="hidden overflow-hidden rounded-3xl border border-slate-200/90 bg-white shadow-xs md:block">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
              <div>
                <h3 className="text-base font-bold text-slate-950">Student Attendance</h3>
                <p className="text-xs font-semibold text-slate-500">
                  {sheet.level} · Section {sheet.section}
                  {session ? ` · ${session === "MORNING" ? "Morning Session" : "Afternoon Session"}` : ""}
                </p>
              </div>

              <div className="flex min-w-0 flex-1 items-center justify-end gap-3">
                <div className="w-full max-w-xs">
                  <SearchField value={studentQuery} onChange={setStudentQuery} placeholder="Search name, ID, or roll..." />
                </div>
                {locked ? (
                  <button
                    type="button"
                    className="inline-flex items-center gap-1.5 rounded-xl border border-blue-200 bg-white px-3.5 py-2 text-xs font-bold text-blue-700 hover:bg-blue-50 transition-colors shadow-2xs cursor-pointer"
                    onClick={() => { setDraftClosed(false); setEditing(true); }}
                  >
                    Edit
                  </button>
                ) : null}
                <button
                  type="button"
                  disabled={!canMark}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50 px-3.5 py-2 text-xs font-bold text-emerald-700 hover:bg-emerald-100 transition-colors disabled:opacity-50 shadow-2xs cursor-pointer"
                  onClick={markAllPresent}
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  All present
                </button>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full min-w-[920px] text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-100 bg-slate-50/80 text-[11px] font-bold uppercase tracking-wider text-slate-500 whitespace-nowrap">
                    <th className="px-4 py-3.5 whitespace-nowrap">#</th>
                    <th className="px-3 py-3.5 whitespace-nowrap">Student ID</th>
                    <th className="px-4 py-3.5 whitespace-nowrap">Student Name</th>
                    <th className="px-3 py-3.5 whitespace-nowrap">Roll No</th>
                    {statuses.map((item) => (
                      <th key={item.value} className="px-3 py-3.5 text-center font-bold whitespace-nowrap" style={{ color: item.color }}>
                        {item.label}
                      </th>
                    ))}
                    <th className="px-4 py-3.5 whitespace-nowrap">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {pagedRows.map((row, index) => {
                    const chosen = statuses.find((item) => item.value === row.status);
                    return (
                      <tr key={row.enrollmentId} className="hover:bg-blue-50/30 transition-colors">
                        <td className="px-4 py-3.5 font-mono text-xs text-slate-400 whitespace-nowrap">{pageStart + index + 1}</td>
                        <td className="px-3 py-3.5 whitespace-nowrap">
                          <span className="font-mono text-xs font-bold text-blue-700 bg-blue-50 px-2 py-0.5 rounded-lg border border-blue-100">
                            {row.permanentId}
                          </span>
                        </td>
                        <td className="px-4 py-3.5 whitespace-nowrap">
                          <div className="flex items-center gap-2.5">
                            <span className="grid h-8 w-8 place-items-center rounded-full bg-blue-100 text-blue-700 font-bold text-xs shrink-0">
                              {row.student.charAt(0).toUpperCase()}
                            </span>
                            <div>
                              <p className="font-bold text-slate-950">{row.student}</p>
                              <ReasonField row={row} canMark={canMark} onChange={(value) => setNote(row.enrollmentId, value)} />
                            </div>
                          </div>
                        </td>
                        <td className="px-3 py-3.5 whitespace-nowrap">
                          <span className="text-xs font-bold text-slate-600 bg-slate-100 px-2 py-0.5 rounded-lg">
                            #{String(row.rollNumber).padStart(2, "0")}
                          </span>
                        </td>
                        {statuses.map((item) => (
                          <td
                            key={item.value}
                            className={`px-3 py-3.5 text-center ${canMark ? "" : "pointer-events-none"} ${session ? "" : "opacity-50"}`}
                          >
                            <StatusMark
                              active={row.status === item.value}
                              color={item.color}
                              disabled={!canMark}
                              size="sm"
                              onSelect={() => setStatus(row.enrollmentId, item.value)}
                            />
                          </td>
                        ))}
                        <td className="px-4 py-3.5 font-bold text-xs">
                          {chosen ? (
                            <span
                              className="inline-flex items-center gap-1 rounded-xl px-2.5 py-1 text-xs font-bold"
                              style={{
                                color: chosen.color,
                                backgroundColor:
                                  chosen.value === "PRESENT"
                                    ? "#F0FDF4"
                                    : chosen.value === "ABSENT"
                                      ? "#FEF2F2"
                                      : chosen.value === "LATE"
                                        ? "#FFFBEB"
                                        : "#F5F3FF",
                              }}
                            >
                              {chosen.label}
                            </span>
                          ) : (
                            <span className="text-slate-400 font-semibold">—</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {!visibleRows.length ? (
              <p className="p-8 text-center text-xs font-medium text-slate-400">No students found in this section.</p>
            ) : null}

            {rows.length > 0 ? (
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 px-5 py-3 text-sm">
                <p className="text-xs font-medium text-slate-500">
                  Showing <strong className="text-slate-900">{visibleRows.length ? pageStart + 1 : 0}</strong> to{" "}
                  <strong className="text-slate-900">{Math.min(pageStart + pageSize, visibleRows.length)}</strong> of{" "}
                  <strong className="text-slate-900">{visibleRows.length}</strong> students
                </p>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    disabled={currentPage <= 1}
                    className="grid h-8 w-8 place-items-center rounded-xl border border-slate-200 text-slate-600 disabled:opacity-40 hover:bg-slate-50 transition-colors cursor-pointer"
                    onClick={() => setPage(currentPage - 1)}
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  {pageNumbers.map((number) => (
                    <button
                      key={number}
                      type="button"
                      className={`h-8 min-w-8 rounded-xl px-2 text-xs font-bold transition-all cursor-pointer ${number === currentPage ? "bg-blue-600 text-white shadow-2xs" : "text-slate-600 hover:bg-slate-100"
                        }`}
                      onClick={() => setPage(number)}
                    >
                      {number}
                    </button>
                  ))}
                  <button
                    type="button"
                    disabled={currentPage >= pageCount}
                    className="grid h-8 w-8 place-items-center rounded-xl border border-slate-200 text-slate-600 disabled:opacity-40 hover:bg-slate-50 transition-colors cursor-pointer"
                    onClick={() => setPage(currentPage + 1)}
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ) : null}

            {showActions ? (
              <div className="flex justify-end items-center gap-2 border-t border-slate-100 px-5 py-3.5 bg-slate-50/50">
                <button
                  type="button"
                  disabled={submitting}
                  className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs sm:text-sm font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50 transition-colors shadow-2xs cursor-pointer"
                  onClick={cancel}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={!canMark}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs sm:text-sm font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50 transition-colors shadow-2xs cursor-pointer"
                  onClick={saveDraft}
                >
                  <FileText className="h-3.5 w-3.5" />
                  Draft
                </button>
                <button
                  type="button"
                  disabled={!canMark || submitting}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-blue-600 px-5 py-2 text-xs sm:text-sm font-bold text-white hover:bg-blue-700 disabled:opacity-50 shadow-sm transition-all cursor-pointer"
                  onClick={() => void submit()}
                >
                  {submitting ? (
                    "Submitting..."
                  ) : (
                    <>
                      <Send className="h-3.5 w-3.5" />
                      Submit
                    </>
                  )}
                </button>
              </div>
            ) : null}
          </div>

          {showActions ? (
            <div className="fixed inset-x-0 bottom-0 z-20 border-t border-slate-200 bg-white/95 px-4 py-3 backdrop-blur md:hidden shadow-lg">
              <div className="mx-auto grid w-full max-w-3xl grid-cols-3 gap-2">
                <button
                  type="button"
                  disabled={submitting}
                  className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 disabled:opacity-50"
                  onClick={cancel}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={!canMark}
                  className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 disabled:opacity-50"
                  onClick={saveDraft}
                >
                  Draft
                </button>
                <button
                  type="button"
                  disabled={!canMark || submitting}
                  className="inline-flex items-center justify-center gap-1 rounded-xl bg-blue-600 px-3 py-2 text-xs font-bold text-white disabled:opacity-50 shadow-sm"
                  onClick={() => void submit()}
                >
                  {submitting ? "Submitting..." : <><Send className="h-3.5 w-3.5" />Submit</>}
                </button>
              </div>
            </div>
          ) : null}
        </section>
      ) : null}

      {saved ? <p className="text-xs font-bold text-blue-700 bg-blue-50 p-3 rounded-xl border border-blue-100">{saved}</p> : null}
      {error ? <p className="text-xs font-bold text-red-600 bg-red-50 p-3 rounded-xl border border-red-100">{error}</p> : null}
    </div>
  );
}

function SessionCard({
  label,
  hint,
  selected,
  idleTone,
  disabled,
  onSelect,
}: {
  value: "MORNING" | "AFTERNOON";
  label: string;
  hint: string;
  selected: boolean;
  idleTone: "green" | "white";
  disabled?: boolean;
  onSelect: () => void;
}) {
  const idle =
    idleTone === "green"
      ? "border-emerald-200/90 bg-emerald-50/40 text-emerald-950 hover:bg-emerald-50/80"
      : "border-slate-200 bg-white text-slate-900 hover:bg-slate-50";

  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onSelect}
      className={`flex items-center justify-between rounded-3xl border p-4 text-left transition-all cursor-pointer shadow-xs disabled:cursor-not-allowed disabled:opacity-50 ${selected ? "border-blue-600 bg-blue-600 text-white shadow-md ring-2 ring-blue-500/20" : idle
        }`}
    >
      <span className="flex items-center gap-3">
        <span
          className={`grid h-11 w-11 place-items-center rounded-2xl ${selected ? "bg-white/20 text-white" : idleTone === "green" ? "bg-emerald-100 text-emerald-700" : "bg-slate-100 text-slate-600"
            }`}
        >
          {idleTone === "green" ? <Sun className="h-5 w-5" /> : <Moon className="h-5 w-5" />}
        </span>
        <div>
          <span className="block text-sm font-extrabold">{label}</span>
          <span className={`text-xs font-semibold ${selected ? "text-blue-100" : "text-slate-500"}`}>{hint}</span>
        </div>
      </span>
      <span
        className={`grid h-6 w-6 place-items-center rounded-full border-2 transition-all ${selected ? "border-white bg-white text-blue-600" : "border-slate-300 bg-white"
          }`}
      >
        {selected ? <Check className="h-3.5 w-3.5 stroke-[3]" /> : null}
      </span>
    </button>
  );
}

function Field({
  label,
  icon: Icon,
  children,
}: {
  label: string;
  icon?: React.ComponentType<{ className?: string }>;
  children: ReactNode;
}) {
  return (
    <label className="block text-xs font-bold text-slate-600">
      <span className="flex items-center gap-1.5 mb-1.5">
        {Icon ? <Icon className="h-3.5 w-3.5 text-blue-600" /> : null}
        {label}
      </span>
      <div className="mt-1">{children}</div>
    </label>
  );
}

function TotalStudentsCard({ count }: { count: number }) {
  return (
    <div className="flex h-full items-center gap-3.5 rounded-3xl border border-slate-200/90 bg-white p-4 shadow-xs">
      <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-blue-50 text-blue-600 ring-1 ring-blue-100">
        <Users className="h-6 w-6" />
      </span>
      <div className="min-w-0">
        <span className="block text-xs font-semibold text-slate-500">Total Students</span>
        <span className="block text-2xl font-extrabold leading-none text-slate-950 mt-0.5">{count}</span>
      </div>
    </div>
  );
}

function SearchField({
  value,
  onChange,
  placeholder = "Search name, ID, or roll...",
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
}) {
  return (
    <div className="relative flex items-center">
      <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
      <input
        className="w-full rounded-xl border border-slate-200 bg-white py-2 pl-9 pr-3 text-xs sm:text-sm font-medium focus:border-blue-500 focus:ring-2 focus:ring-blue-100 transition-all outline-none"
        placeholder={placeholder}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
    </div>
  );
}

function StatusMark({
  active,
  color,
  disabled,
  size,
  onSelect,
}: {
  active: boolean;
  color: string;
  disabled: boolean;
  size: "sm" | "lg";
  onSelect: () => void;
}) {
  const box = size === "lg" ? "h-10 w-10" : "h-7 w-7";
  const icon = size === "lg" ? "h-4 w-4" : "h-3 w-3";

  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onSelect}
      className="inline-grid place-items-center cursor-pointer disabled:cursor-not-allowed group transition-transform active:scale-95"
    >
      <span
        className={`relative z-10 grid shrink-0 place-items-center rounded-full border-2 transition-all ${box}`}
        style={
          active
            ? { backgroundColor: color, borderColor: color, boxShadow: `0 2px 8px ${color}40` }
            : { backgroundColor: "#ffffff", borderColor: `${color}55` }
        }
      >
        {active ? <Check className={`pointer-events-none text-white ${icon} stroke-[3]`} aria-hidden /> : null}
      </span>
    </button>
  );
}

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;

function monthDays(month: string) {
  const [year, mon] = month.split("-").map(Number);
  if (!year || !mon) return [];
  const total = new Date(Date.UTC(year, mon, 0)).getUTCDate();
  return Array.from({ length: total }, (_, index) => {
    const date = `${month}-${String(index + 1).padStart(2, "0")}`;
    const weekday = new Date(`${date}T00:00:00.000Z`).getUTCDay();
    return { date, day: index + 1, weekday: WEEKDAYS[weekday] ?? "", holiday: weekday === 4 || weekday === 5 };
  });
}

function recordedStatus(days: MonthlyAbsences["students"][number]["days"], date: string, session: "MORNING" | "AFTERNOON", holiday: boolean) {
  const match = days.find((item) => item.date === date && item.session === session)?.status;
  if (match) return match;
  if (holiday) return "HOLIDAY";
  return null;
}

function MarkBadge({ status }: { status: string | null }) {
  if (status === "PRESENT") {
    return (
      <span
        title="Present"
        className="inline-flex h-6 w-6 items-center justify-center rounded-lg bg-emerald-100 text-xs font-black text-emerald-800 ring-1 ring-emerald-600/30 shadow-2xs"
      >
        P
      </span>
    );
  }
  if (status === "ABSENT") {
    return (
      <span
        title="Absent"
        className="inline-flex h-6 w-6 items-center justify-center rounded-lg bg-rose-100 text-xs font-black text-rose-800 ring-1 ring-rose-600/30 shadow-2xs"
      >
        A
      </span>
    );
  }
  if (status === "LATE") {
    return (
      <span
        title="Late"
        className="inline-flex h-6 w-6 items-center justify-center rounded-lg bg-amber-100 text-xs font-black text-amber-800 ring-1 ring-amber-600/30 shadow-2xs"
      >
        L
      </span>
    );
  }
  if (status === "EXCUSED") {
    return (
      <span
        title="Excused"
        className="inline-flex h-6 w-6 items-center justify-center rounded-lg bg-violet-100 text-xs font-black text-violet-800 ring-1 ring-violet-600/30 shadow-2xs"
      >
        E
      </span>
    );
  }
  if (status === "HOLIDAY") {
    return <span className="text-xs font-bold text-slate-400">–</span>;
  }
  return <span className="text-xs font-bold text-slate-300">–</span>;
}

function AttendanceLegend() {
  return (
    <div className="rounded-3xl border border-slate-200/90 bg-white p-4 sm:p-5 text-xs shadow-xs flex flex-wrap items-center justify-between gap-4">
      <div className="flex flex-wrap items-center gap-3 sm:gap-4">
        <span className="inline-flex items-center gap-1.5 font-bold text-slate-800">
          <span className="inline-flex h-6 w-6 items-center justify-center rounded-lg bg-emerald-100 text-xs font-black text-emerald-800 ring-1 ring-emerald-600/30 shadow-2xs">
            P
          </span>
          Present
        </span>
        <span className="inline-flex items-center gap-1.5 font-bold text-slate-800">
          <span className="inline-flex h-6 w-6 items-center justify-center rounded-lg bg-rose-100 text-xs font-black text-rose-800 ring-1 ring-rose-600/30 shadow-2xs">
            A
          </span>
          Absent
        </span>
        <span className="inline-flex items-center gap-1.5 font-bold text-slate-800">
          <span className="inline-flex h-6 w-6 items-center justify-center rounded-lg bg-amber-100 text-xs font-black text-amber-800 ring-1 ring-amber-600/30 shadow-2xs">
            L
          </span>
          Late
        </span>
        <span className="inline-flex items-center gap-1.5 font-bold text-slate-800">
          <span className="inline-flex h-6 w-6 items-center justify-center rounded-lg bg-violet-100 text-xs font-black text-violet-800 ring-1 ring-violet-600/30 shadow-2xs">
            E
          </span>
          Excused
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-4 text-xs font-medium text-slate-600">
        <span className="inline-flex items-center gap-1.5">
          <span className="rounded-lg bg-slate-100 px-2 py-0.5 font-bold text-slate-600 border border-slate-200">
            –
          </span>
          Holiday (Thursday / Friday)
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="rounded-lg bg-white px-2 py-0.5 font-bold text-slate-400 border border-slate-200">
            –
          </span>
          Not Recorded
        </span>
      </div>
    </div>
  );
}

function AttendanceSummaryReport({
  students,
  statusFilter,
  sortBy,
  expandedStudentId,
  onToggleExpand,
}: {
  students: MonthlyAbsences["students"];
  statusFilter: "ALL" | "ABSENT" | "PERFECT" | "NO_DATA";
  sortBy: "ROLL" | "HIGHEST" | "ABSENCES";
  expandedStudentId: string | null;
  onToggleExpand: (id: string) => void;
}) {
  if (!students.length) {
    return (
      <div className="rounded-3xl border border-dashed border-slate-300 bg-white p-8 text-center text-xs font-medium text-slate-400">
        No students found for this period and section filter.
      </div>
    );
  }

  const getSummary = (s: MonthlyAbsences["students"][number]) => {
    const base = s.summary ?? {
      present: s.days.filter((d) => d.status === "PRESENT").length,
      absent: s.days.filter((d) => d.status === "ABSENT").length,
      late: s.days.filter((d) => d.status === "LATE").length,
      excused: s.days.filter((d) => d.status === "EXCUSED").length,
      total: s.days.length,
      rate: null,
    };
    const rate =
      base.rate ??
      (base.total > 0 ? Math.round(((base.present + base.late * 0.5 + base.excused) / base.total) * 100) : null);
    return { ...base, rate };
  };

  const badgeTone = (status: string) => {
    switch (status) {
      case "PRESENT":
        return "bg-emerald-50 text-emerald-700 border-emerald-200";
      case "ABSENT":
        return "bg-rose-50 text-rose-700 border-rose-200";
      case "LATE":
        return "bg-amber-50 text-amber-700 border-amber-200";
      case "EXCUSED":
        return "bg-violet-50 text-violet-700 border-violet-200";
      default:
        return "bg-slate-50 text-slate-600 border-slate-200";
    }
  };

  const shortStatus = (status: string) => {
    if (status === "PRESENT") return "P";
    if (status === "ABSENT") return "A";
    if (status === "LATE") return "L";
    if (status === "EXCUSED") return "E";
    return "-";
  };

  const groupDaysByDate = (days: MonthlyAbsences["students"][number]["days"]) => {
    const map = new Map<string, { morning?: string; afternoon?: string }>();
    for (const d of days) {
      const cur = map.get(d.date) ?? {};
      if (d.session === "MORNING") cur.morning = d.status;
      else cur.afternoon = d.status;
      map.set(d.date, cur);
    }
    return [...map.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  };

  // Strictly separate by Class + Section so sections are never mixed
  const groups = new Map<string, MonthlyAbsences["students"]>();
  for (const s of students) {
    const key = `${s.level} · Section ${s.section}`;
    groups.set(key, [...(groups.get(key) ?? []), s]);
  }

  return (
    <div className="space-y-6">
      {[...groups.entries()].map(([sectionLabel, sectionStudents]) => {
        const totals = sectionStudents.reduce(
          (acc, s) => {
            const sum = getSummary(s);
            acc.present += sum.present;
            acc.absent += sum.absent;
            acc.late += sum.late;
            acc.excused += sum.excused;
            acc.total += sum.total;
            return acc;
          },
          { present: 0, absent: 0, late: 0, excused: 0, total: 0 },
        );

        const avgRate =
          totals.total > 0
            ? Math.round(((totals.present + totals.late * 0.5 + totals.excused) / totals.total) * 100)
            : null;

        // Top attendance students in this section (with at least 1 recorded session)
        const rankedWithData = sectionStudents
          .map((s) => ({ student: s, sum: getSummary(s) }))
          .filter((item) => item.sum.total > 0 && item.sum.rate !== null)
          .sort((a, b) => (b.sum.rate ?? 0) - (a.sum.rate ?? 0) || b.sum.present - a.sum.present);
        const topRate = rankedWithData[0]?.sum.rate ?? null;
        const topStudents =
          topRate !== null
            ? rankedWithData.filter((item) => item.sum.rate === topRate).slice(0, 3)
            : [];

        const filtered = sectionStudents.filter((s) => {
          const sum = getSummary(s);
          if (statusFilter === "PERFECT") return sum.total > 0 && sum.rate === 100;
          if (statusFilter === "ABSENT") return sum.absent > 0;
          if (statusFilter === "NO_DATA") return sum.total === 0;
          return true;
        });

        const ordered = [...filtered].sort((a, b) => {
          const sa = getSummary(a);
          const sb = getSummary(b);
          if (sortBy === "HIGHEST") {
            return (sb.rate ?? -1) - (sa.rate ?? -1) || sb.present - sa.present || a.rollNumber - b.rollNumber;
          }
          if (sortBy === "ABSENCES") {
            return sb.absent - sa.absent || (sa.rate ?? 101) - (sb.rate ?? 101) || a.rollNumber - b.rollNumber;
          }
          return a.rollNumber - b.rollNumber || a.name.localeCompare(b.name);
        });

        return (
          <section key={sectionLabel} className="space-y-4">
            {/* Section Title */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="grid h-7 w-7 place-items-center rounded-xl bg-blue-600 text-white shadow-2xs">
                  <Layers className="h-3.5 w-3.5" />
                </span>
                <h3 className="text-sm sm:text-base font-extrabold text-slate-900">{sectionLabel}</h3>
                <span className="rounded-lg bg-slate-100 px-2 py-0.5 text-[11px] font-bold text-slate-600">
                  {sectionStudents.length} students
                </span>
              </div>
            </div>

            {/* KPI Strip + Top Attendance Spotlight */}
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
              <div className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-2xs">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Students</span>
                <p className="mt-1 text-xl font-black text-slate-900">{sectionStudents.length}</p>
              </div>
              <div className="rounded-2xl border border-blue-200/80 bg-blue-50/40 p-3.5 shadow-2xs">
                <span className="text-[11px] font-bold uppercase tracking-wider text-blue-700">Attendance Rate</span>
                <p className="mt-1 text-xl font-black text-blue-900">{avgRate !== null ? `${avgRate}%` : "—"}</p>
              </div>
              <div className="rounded-2xl border border-emerald-200/80 bg-emerald-50/40 p-3.5 shadow-2xs">
                <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-700">Present</span>
                <p className="mt-1 text-xl font-black text-emerald-800">{totals.present}</p>
              </div>
              <div className="rounded-2xl border border-rose-200/80 bg-rose-50/40 p-3.5 shadow-2xs">
                <span className="text-[11px] font-bold uppercase tracking-wider text-rose-700">Absent</span>
                <p className="mt-1 text-xl font-black text-rose-800">{totals.absent}</p>
              </div>
              <div className="col-span-2 sm:col-span-1 rounded-2xl border border-amber-200/80 bg-amber-50/40 p-3.5 shadow-2xs">
                <span className="text-[11px] font-bold uppercase tracking-wider text-amber-700">Late / Excused</span>
                <p className="mt-1 text-xl font-black text-amber-800">
                  {totals.late} / {totals.excused}
                </p>
              </div>
            </div>

            {topStudents.length > 0 && (
              <div className="rounded-2xl border border-emerald-200/90 bg-gradient-to-r from-emerald-50/80 via-teal-50/40 to-white p-3.5 shadow-2xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="grid h-7 w-7 place-items-center rounded-xl bg-emerald-600 text-white text-xs font-black">
                      ★
                    </span>
                    <div>
                      <p className="text-xs font-extrabold text-emerald-950 uppercase tracking-wide">
                        Top Attendance in {sectionLabel}
                      </p>
                      <p className="text-[11px] text-emerald-800">
                        Highest attendance rate in this period ({topRate}%)
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {topStudents.map(({ student, sum }) => (
                      <div
                        key={student.enrollmentId}
                        className="inline-flex items-center gap-2 rounded-xl border border-emerald-200 bg-white px-3 py-1.5 text-xs shadow-2xs"
                      >
                        <span className="font-bold text-slate-900">{student.name}</span>
                        <span className="rounded-md bg-emerald-100 px-1.5 py-0.5 text-[10px] font-black text-emerald-800">
                          {sum.rate}% ({sum.present}P)
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {ordered.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-6 text-center text-xs font-medium text-slate-400">
                No students match the selected status filter.
              </div>
            ) : (
              <>
                {/* Mobile Cards */}
                <div className="space-y-3 md:hidden">
                  {ordered.map((student) => {
                    const sum = getSummary(student);
                    const isOpen = expandedStudentId === student.enrollmentId;
                    const groupedDays = groupDaysByDate(student.days);

                    return (
                      <div key={student.enrollmentId} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs space-y-3">
                        <button
                          type="button"
                          onClick={() => onToggleExpand(student.enrollmentId)}
                          className="w-full text-left flex items-start justify-between gap-2 cursor-pointer"
                        >
                          <div className="min-w-0">
                            <p className="font-bold text-slate-900 truncate">{student.name}</p>
                            <p className="font-mono text-[11px] font-semibold text-blue-700">
                              Roll #{String(student.rollNumber).padStart(2, "0")} · {student.permanentId}
                            </p>
                          </div>
                          <span className="shrink-0 rounded-lg bg-blue-50 border border-blue-200 px-2.5 py-1 text-xs font-black text-blue-800">
                            {sum.rate !== null ? `${sum.rate}%` : "No data"}
                          </span>
                        </button>

                        <div className="grid grid-cols-4 gap-1.5 text-center text-[11px]">
                          <div className="rounded-lg bg-emerald-50 py-1.5 font-bold text-emerald-800">P: {sum.present}</div>
                          <div className="rounded-lg bg-rose-50 py-1.5 font-bold text-rose-800">A: {sum.absent}</div>
                          <div className="rounded-lg bg-amber-50 py-1.5 font-bold text-amber-800">L: {sum.late}</div>
                          <div className="rounded-lg bg-violet-50 py-1.5 font-bold text-violet-800">E: {sum.excused}</div>
                        </div>

                        {groupedDays.length > 0 && (
                          <div className="flex flex-wrap gap-1.5">
                            {groupedDays.slice(0, 8).map(([dt, sess]) => (
                              <span
                                key={dt}
                                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-semibold text-slate-700"
                              >
                                <span>{dt.slice(5)}</span>
                                <span className="font-black text-slate-900">
                                  {shortStatus(sess.morning || "")}/{shortStatus(sess.afternoon || "")}
                                </span>
                              </span>
                            ))}
                            {groupedDays.length > 8 && (
                              <span className="text-[10px] font-bold text-blue-600 self-center">
                                +{groupedDays.length - 8} more
                              </span>
                            )}
                          </div>
                        )}

                        {isOpen && (
                          <div className="border-t border-slate-100 pt-2.5 space-y-1.5">
                            {student.days.length === 0 ? (
                              <p className="text-xs text-slate-400">No attendance recorded in this period.</p>
                            ) : (
                              student.days.map((d, idx) => (
                                <div key={idx} className="flex items-center justify-between gap-2 text-xs rounded-lg bg-slate-50 px-2.5 py-1.5">
                                  <span className="font-semibold text-slate-700">
                                    {d.date} · {d.session === "MORNING" ? "Morning" : "Afternoon"}
                                  </span>
                                  <span className={`rounded-md border px-2 py-0.5 text-[10px] font-bold ${badgeTone(d.status)}`}>
                                    {d.status}
                                  </span>
                                </div>
                              ))
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                {/* Desktop Responsive Table */}
                <div className="hidden md:block overflow-hidden rounded-3xl border border-slate-200/90 bg-white shadow-xs">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-slate-200 bg-slate-50/90 text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
                      <tr>
                        <th className="px-4 py-3">Roll</th>
                        <th className="px-4 py-3">Student</th>
                        <th className="px-4 py-3">Recorded Days</th>
                        <th className="px-3 py-3 text-center text-emerald-700">P</th>
                        <th className="px-3 py-3 text-center text-rose-700">A</th>
                        <th className="px-3 py-3 text-center text-amber-700">L</th>
                        <th className="px-3 py-3 text-center text-violet-700">E</th>
                        <th className="px-4 py-3">Rate</th>
                        <th className="px-4 py-3 text-right">Details</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {ordered.map((student) => {
                        const sum = getSummary(student);
                        const isOpen = expandedStudentId === student.enrollmentId;
                        const groupedDays = groupDaysByDate(student.days);

                        return (
                          <Fragment key={student.enrollmentId}>
                            <tr className="hover:bg-blue-50/30 transition-colors">
                              <td className="px-4 py-3 align-top">
                                <span className="rounded-lg bg-slate-100 px-2 py-0.5 font-mono text-xs font-bold text-slate-700">
                                  #{String(student.rollNumber).padStart(2, "0")}
                                </span>
                              </td>
                              <td className="px-4 py-3 align-top">
                                <div className="font-bold text-slate-900">{student.name}</div>
                                <div className="font-mono text-[10px] font-semibold text-blue-700">{student.permanentId}</div>
                              </td>
                              <td className="px-4 py-3 align-top max-w-[280px]">
                                {groupedDays.length === 0 ? (
                                  <span className="text-[11px] text-slate-400">No records</span>
                                ) : (
                                  <div className="flex flex-wrap gap-1">
                                    {groupedDays.slice(0, 6).map(([dt, sess]) => {
                                      const hasAbsent = sess.morning === "ABSENT" || sess.afternoon === "ABSENT";
                                      return (
                                        <span
                                          key={dt}
                                          className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[10px] font-semibold ${hasAbsent
                                            ? "border-rose-200 bg-rose-50 text-rose-800"
                                            : "border-emerald-200 bg-emerald-50 text-emerald-800"
                                            }`}
                                          title={`${dt}: Morning ${sess.morning || "-"}, Afternoon ${sess.afternoon || "-"}`}
                                        >
                                          <span>{dt.slice(5)}</span>
                                          <span className="font-black">
                                            {shortStatus(sess.morning || "")}/{shortStatus(sess.afternoon || "")}
                                          </span>
                                        </span>
                                      );
                                    })}
                                    {groupedDays.length > 6 && (
                                      <span className="text-[10px] font-bold text-blue-600 self-center">
                                        +{groupedDays.length - 6}
                                      </span>
                                    )}
                                  </div>
                                )}
                              </td>
                              <td className="px-3 py-3 text-center font-extrabold text-emerald-700 align-top">{sum.present}</td>
                              <td className="px-3 py-3 text-center font-extrabold text-rose-700 align-top">{sum.absent}</td>
                              <td className="px-3 py-3 text-center font-extrabold text-amber-700 align-top">{sum.late}</td>
                              <td className="px-3 py-3 text-center font-extrabold text-violet-700 align-top">{sum.excused}</td>
                              <td className="px-4 py-3 min-w-[130px] align-top">
                                {sum.rate !== null ? (
                                  <div className="flex items-center gap-2">
                                    <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-100">
                                      <div
                                        className={`h-full rounded-full ${sum.rate >= 85 ? "bg-emerald-500" : sum.rate >= 70 ? "bg-amber-500" : "bg-rose-500"
                                          }`}
                                        style={{ width: `${sum.rate}%` }}
                                      />
                                    </div>
                                    <span className="font-black text-slate-800 w-9 text-right">{sum.rate}%</span>
                                  </div>
                                ) : (
                                  <span className="text-slate-400">—</span>
                                )}
                              </td>
                              <td className="px-4 py-3 text-right align-top">
                                <button
                                  type="button"
                                  onClick={() => onToggleExpand(student.enrollmentId)}
                                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
                                >
                                  {isOpen ? "Hide" : `View (${student.days.length})`}
                                </button>
                              </td>
                            </tr>
                            {isOpen && (
                              <tr className="bg-slate-50/70">
                                <td colSpan={9} className="px-4 py-3">
                                  {student.days.length === 0 ? (
                                    <p className="text-xs text-slate-400">No attendance recorded for this student in this period.</p>
                                  ) : (
                                    <div className="flex flex-wrap gap-2">
                                      {student.days.map((d, idx) => (
                                        <div
                                          key={idx}
                                          className={`inline-flex items-center gap-2 rounded-xl border px-3 py-1.5 text-xs ${badgeTone(d.status)}`}
                                        >
                                          <span className="font-bold">{d.date}</span>
                                          <span className="text-[10px] opacity-80">
                                            {d.session === "MORNING" ? "M" : "A"}
                                          </span>
                                          <span className="font-black">{d.status}</span>
                                          {d.note ? <span className="italic opacity-80">({d.note})</span> : null}
                                        </div>
                                      ))}
                                    </div>
                                  )}
                                </td>
                              </tr>
                            )}
                          </Fragment>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </section>
        );
      })}
    </div>
  );
}

function rangeDays(startStr: string, endStr: string) {
  const start = new Date(`${startStr}T00:00:00.000Z`);
  const end = new Date(`${endStr}T00:00:00.000Z`);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return [];
  const out: Array<{ date: string; day: number; weekday: string; holiday: boolean }> = [];
  for (let cur = new Date(start); cur <= end && out.length < 35; cur.setUTCDate(cur.getUTCDate() + 1)) {
    const date = cur.toISOString().slice(0, 10);
    const weekday = cur.getUTCDay();
    out.push({ date, day: cur.getUTCDate(), weekday: WEEKDAYS[weekday] ?? "", holiday: weekday === 4 || weekday === 5 });
  }
  return out;
}

function MonthlyAttendanceTable({
  month,
  yearName = "",
  period = "month",
  range = null,
  students,
  statusFilter = "ALL",
  sortBy = "ROLL",
  onMonthChange,
  onRecordSaved,
}: {
  month: string;
  yearName?: string;
  period?: "week" | "month" | "year";
  range?: { start: string; end: string } | null;
  students: MonthlyAbsences["students"];
  statusFilter?: "ALL" | "ABSENT" | "PERFECT" | "NO_DATA";
  sortBy?: "ROLL" | "HIGHEST" | "ABSENCES";
  onMonthChange?: (nextMonth: string) => void;
  onRecordSaved?: () => void;
}) {
  const [editCell, setEditCell] = useState<{
    enrollmentId: string;
    studentName: string;
    permanentId: string;
    date: string;
    session: "MORNING" | "AFTERNOON";
    status: "PRESENT" | "ABSENT" | "LATE" | "EXCUSED";
    wasRecorded: boolean;
    note: string;
  } | null>(null);
  const [editBusy, setEditBusy] = useState(false);
  const [editError, setEditError] = useState("");
  const [editMode, setEditMode] = useState(false);
  const todayStr = new Date().toISOString().slice(0, 10);
  const days = period === "week" && range ? rangeDays(range.start, range.end) : monthDays(month);
  const groups = new Map<string, MonthlyAbsences["students"]>();

  for (const student of students) {
    const key = `${student.level} · Section ${student.section}`;
    groups.set(key, [...(groups.get(key) ?? []), student]);
  }

  if (!students.length) {
    return (
      <div className="rounded-3xl border border-dashed border-slate-300 bg-white p-8 text-center text-xs font-medium text-slate-400">
        No students found for this period and section filter.
      </div>
    );
  }

  const getRate = (s: MonthlyAbsences["students"][number]) => {
    const present = s.summary?.present ?? s.days.filter((d) => d.status === "PRESENT").length;
    const absent = s.summary?.absent ?? s.days.filter((d) => d.status === "ABSENT").length;
    const late = s.summary?.late ?? s.days.filter((d) => d.status === "LATE").length;
    const excused = s.summary?.excused ?? s.days.filter((d) => d.status === "EXCUSED").length;
    const total = s.summary?.total ?? s.days.length;
    const rate =
      s.summary?.rate ??
      (total > 0 ? Math.round(((present + late * 0.5 + excused) / total) * 100) : null);
    return { present, absent, late, excused, total, rate };
  };

  return (
    <div className="space-y-6">
      {[...groups.entries()].map(([label, sectionStudents]) => {
        const ranked = sectionStudents
          .map((s) => ({ student: s, sum: getRate(s) }))
          .filter((item) => item.sum.total > 0 && item.sum.rate !== null)
          .sort((a, b) => (b.sum.rate ?? 0) - (a.sum.rate ?? 0) || b.sum.present - a.sum.present);
        const topRate = ranked[0]?.sum.rate ?? null;
        const topStudents = topRate !== null ? ranked.filter((i) => i.sum.rate === topRate).slice(0, 3) : [];

        const filtered = sectionStudents.filter((s) => {
          const sum = getRate(s);
          if (statusFilter === "PERFECT") return sum.total > 0 && sum.rate === 100;
          if (statusFilter === "ABSENT") return sum.absent > 0;
          if (statusFilter === "NO_DATA") return sum.total === 0;
          return true;
        });

        const rows = [...filtered].sort((a, b) => {
          const sa = getRate(a);
          const sb = getRate(b);
          if (sortBy === "HIGHEST") return (sb.rate ?? -1) - (sa.rate ?? -1) || sb.present - sa.present || a.rollNumber - b.rollNumber;
          if (sortBy === "ABSENCES") return sb.absent - sa.absent || (sa.rate ?? 101) - (sb.rate ?? 101) || a.rollNumber - b.rollNumber;
          return a.rollNumber - b.rollNumber || a.name.localeCompare(b.name);
        });

        return (
          <section key={label} className="space-y-3">
            {/* Blue Header Banner */}
            <div className="rounded-2xl bg-gradient-to-r from-blue-700 via-blue-600 to-indigo-700 p-4 sm:p-5 text-white shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-white/15 backdrop-blur-xs">
                    <GraduationCap className="h-6 w-6 text-white" />
                  </div>
                  <div>
                    <p className="text-[11px] font-bold uppercase tracking-wider text-blue-100">
                      {yearName ? `Academic Year ${yearName} · ` : ""}
                      {label}
                    </p>
                    <h3 className="text-base sm:text-lg font-extrabold tracking-tight">
                      {period === "week" ? "Last 7 Days Attendance" : `${month} – Monthly Attendance`}
                    </h3>
                    <p className="text-[11px] text-blue-100/90">
                      {editMode
                        ? "Edit Mode active — click any P, A, L, E, or – cell to update"
                        : "Read-only view — click Edit Attendance to modify records"}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="inline-flex items-center gap-2 rounded-xl bg-white px-3 py-1.5 text-xs font-bold text-slate-800 shadow-2xs">
                    <span>{sectionStudents.length} Students</span>
                    {period === "month" && onMonthChange ? (
                      <>
                        <span className="text-slate-300">|</span>
                        <input
                          type="month"
                          value={month}
                          onChange={(e) => onMonthChange(e.target.value)}
                          className="bg-transparent text-xs font-bold text-blue-700 outline-none cursor-pointer"
                        />
                      </>
                    ) : null}
                  </div>
                  <button
                    type="button"
                    onClick={() => setEditMode((v) => !v)}
                    className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold transition cursor-pointer print:hidden ${editMode
                      ? "border-amber-300 bg-amber-400 text-slate-950 shadow-sm"
                      : "border-white/25 bg-white/15 text-white hover:bg-white/25"
                      }`}
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    <span>{editMode ? "Done Editing" : "Edit Attendance"}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-white/15 hover:bg-white/25 border border-white/25 px-3 py-1.5 text-xs font-bold text-white transition cursor-pointer print:hidden"
                  >
                    <FileSpreadsheet className="h-3.5 w-3.5" />
                    <span>Export PDF</span>
                  </button>
                </div>
              </div>
            </div>

            {topStudents.length > 0 && (
              <div className="rounded-2xl border border-emerald-200/90 bg-gradient-to-r from-emerald-50/80 via-teal-50/40 to-white p-3.5 shadow-2xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="grid h-7 w-7 place-items-center rounded-xl bg-emerald-600 text-white text-xs font-black">
                      ★
                    </span>
                    <div>
                      <p className="text-xs font-extrabold text-emerald-950 uppercase tracking-wide">
                        Top Attendance in {label}
                      </p>
                      <p className="text-[11px] text-emerald-800">Highest attendance rate ({topRate}%)</p>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {topStudents.map(({ student, sum }) => (
                      <div
                        key={student.enrollmentId}
                        className="inline-flex items-center gap-2 rounded-xl border border-emerald-200 bg-white px-3 py-1.5 text-xs shadow-2xs"
                      >
                        <span className="font-bold text-slate-900">{student.name}</span>
                        <span className="rounded-md bg-emerald-100 px-1.5 py-0.5 text-[10px] font-black text-emerald-800">
                          {sum.rate}% ({sum.present}P)
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* Mobile Card View */}
            <div className="space-y-3 md:hidden">
              {rows.map((student) => (
                <article key={student.enrollmentId} className="rounded-3xl border border-slate-200/90 bg-white p-4 shadow-xs">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="font-bold text-slate-950">{student.name}</p>
                      <p className="font-mono text-xs text-blue-700 font-semibold">{student.permanentId}</p>
                    </div>
                    <span className="shrink-0 rounded-xl bg-slate-100 px-2.5 py-1 text-xs font-bold text-slate-700">
                      Roll #{String(student.rollNumber).padStart(2, "0")}
                    </span>
                  </div>
                  <div className="mt-3 grid grid-cols-3 sm:grid-cols-4 gap-2">
                    {days.map((day) => {
                      const isFuture = day.date > todayStr;
                      const mRec = student.days.find((d) => d.date === day.date && d.session === "MORNING");
                      const aRec = student.days.find((d) => d.date === day.date && d.session === "AFTERNOON");
                      const pillLetter = (st?: string) =>
                        st === "PRESENT"
                          ? "P"
                          : st === "ABSENT"
                            ? "A"
                            : st === "LATE"
                              ? "L"
                              : st === "EXCUSED"
                                ? "E"
                                : "–";
                      const pillTone = (st?: string) =>
                        st === "PRESENT"
                          ? "bg-emerald-100 text-emerald-800 border-emerald-200"
                          : st === "ABSENT"
                            ? "bg-rose-100 text-rose-800 border-rose-200"
                            : st === "LATE"
                              ? "bg-amber-100 text-amber-800 border-amber-200"
                              : st === "EXCUSED"
                                ? "bg-violet-100 text-violet-800 border-violet-200"
                                : "bg-slate-100 text-slate-400 border-slate-200";
                      return (
                        <div
                          key={day.date}
                          className={`rounded-xl border p-1.5 text-center ${day.holiday ? "border-slate-200 bg-slate-50" : "border-slate-200 bg-white"}`}
                        >
                          <p className="text-[10px] font-bold text-slate-700 mb-1">
                            {day.day} {day.weekday}
                          </p>
                          <div className="flex flex-col gap-1">
                            <button
                              type="button"
                              disabled={!editMode || isFuture}
                              onClick={() => {
                                if (!editMode || isFuture) return;
                                setEditError("");
                                setEditCell({
                                  enrollmentId: student.enrollmentId,
                                  studentName: student.name,
                                  permanentId: student.permanentId,
                                  date: day.date,
                                  session: "MORNING",
                                  status: (mRec?.status as "PRESENT" | "ABSENT" | "LATE" | "EXCUSED") || "PRESENT",
                                  wasRecorded: Boolean(mRec?.status),
                                  note: mRec?.note || "",
                                });
                              }}
                              title={isFuture ? "Future date — attendance not taken yet" : `${student.name} · ${day.date} AM: ${mRec?.status || "Not Recorded"}${mRec?.note ? ` (${mRec.note})` : ""}`}
                              className={`w-8 rounded-md border py-0.5 text-[10px] font-black transition ${isFuture ? "opacity-45 cursor-not-allowed" : editMode ? "cursor-pointer ring-1 ring-blue-300/60" : "cursor-default"} ${pillTone(mRec?.status)}`}
                            >
                              {pillLetter(mRec?.status)}
                            </button>
                            <button
                              type="button"
                              disabled={!editMode || isFuture}
                              onClick={() => {
                                if (!editMode || isFuture) return;
                                setEditError("");
                                setEditCell({
                                  enrollmentId: student.enrollmentId,
                                  studentName: student.name,
                                  permanentId: student.permanentId,
                                  date: day.date,
                                  session: "AFTERNOON",
                                  status: (aRec?.status as "PRESENT" | "ABSENT" | "LATE" | "EXCUSED") || "PRESENT",
                                  wasRecorded: Boolean(aRec?.status),
                                  note: aRec?.note || "",
                                });
                              }}
                              title={isFuture ? "Future date — attendance not taken yet" : `${student.name} · ${day.date} PM: ${aRec?.status || "Not Recorded"}${aRec?.note ? ` (${aRec.note})` : ""}`}
                              className={`w-8 rounded-md border py-0.5 text-[10px] font-black transition ${isFuture ? "opacity-45 cursor-not-allowed" : editMode ? "cursor-pointer ring-1 ring-blue-300/60" : "cursor-default"} ${pillTone(aRec?.status)}`}
                            >
                              {pillLetter(aRec?.status)}
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </article>
              ))}
            </div>

            {/* Desktop 1-Column-Per-Day Stacked AM/PM Table */}
            <div className="hidden overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-xs md:block">
              <table className="w-full min-w-max border-collapse text-left text-xs">
                <thead>
                  <tr className="bg-blue-800 text-white">
                    <th className="sticky left-0 z-20 min-w-[76px] border-r border-blue-700 bg-blue-800 px-3 py-2.5 text-[11px] font-extrabold uppercase tracking-wider">
                      ID
                    </th>
                    <th className="sticky left-[76px] z-20 min-w-[170px] border-r border-blue-700 bg-blue-800 px-3 py-2.5 text-[11px] font-extrabold uppercase tracking-wider">
                      Student Name
                    </th>
                    {days.map((day) => (
                      <th
                        key={day.date}
                        className={`min-w-[40px] border-l border-blue-700/70 px-1 py-2 text-center ${day.holiday ? "bg-blue-900/70" : "bg-blue-800"
                          }`}
                      >
                        <span className="block text-xs font-black leading-tight">{day.day}</span>
                        <span className="block text-[9px] font-semibold uppercase text-blue-200">{day.weekday}</span>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {rows.map((student) => (
                    <tr key={student.enrollmentId} className="hover:bg-blue-50/25 transition-colors">
                      <td className="sticky left-0 z-10 border-r border-slate-200 bg-white px-2.5 py-2 font-mono text-[11px] font-bold text-blue-700">
                        <span className="rounded-md bg-blue-50 px-1.5 py-0.5">
                          #{String(student.rollNumber).padStart(2, "0")}
                        </span>
                      </td>
                      <td className="sticky left-[76px] z-10 border-r border-slate-200 bg-white px-3 py-2">
                        <p className="font-bold text-slate-900 text-xs leading-snug truncate max-w-[165px]" title={student.name}>
                          {student.name}
                        </p>
                        <p className="font-mono text-[10px] text-slate-400">{student.permanentId}</p>
                      </td>
                      {days.map((day) => {
                        const mRec = student.days.find((d) => d.date === day.date && d.session === "MORNING");
                        const aRec = student.days.find((d) => d.date === day.date && d.session === "AFTERNOON");
                        const pillLetter = (st?: string) =>
                          st === "PRESENT"
                            ? "P"
                            : st === "ABSENT"
                              ? "A"
                              : st === "LATE"
                                ? "L"
                                : st === "EXCUSED"
                                  ? "E"
                                  : "–";
                        const pillTone = (st?: string) =>
                          st === "PRESENT"
                            ? "bg-emerald-100 text-emerald-800 border-emerald-200 hover:bg-emerald-200"
                            : st === "ABSENT"
                              ? "bg-rose-100 text-rose-800 border-rose-200 hover:bg-rose-200"
                              : st === "LATE"
                                ? "bg-amber-100 text-amber-800 border-amber-200 hover:bg-amber-200"
                                : st === "EXCUSED"
                                  ? "bg-violet-100 text-violet-800 border-violet-200 hover:bg-violet-200"
                                  : "bg-slate-100/80 text-slate-400 border-slate-200/70 hover:bg-slate-200/70";
                        return (
                          <td
                            key={day.date}
                            className={`border-l border-slate-100 px-1 py-1.5 text-center ${day.holiday ? "bg-slate-50/70" : "bg-white"
                              }`}
                          >
                            <div className="flex flex-col items-center gap-1">
                              <button
                                type="button"
                                disabled={!editMode || day.date > todayStr}
                                onClick={() => {
                                  if (!editMode || day.date > todayStr) return;
                                  setEditError("");
                                  setEditCell({
                                    enrollmentId: student.enrollmentId,
                                    studentName: student.name,
                                    permanentId: student.permanentId,
                                    date: day.date,
                                    session: "MORNING",
                                    status: (mRec?.status as "PRESENT" | "ABSENT" | "LATE" | "EXCUSED") || "PRESENT",
                                    wasRecorded: Boolean(mRec?.status),
                                    note: mRec?.note || "",
                                  });
                                }}
                                title={day.date > todayStr ? "Future date — attendance not taken yet" : `${student.name} · ${day.date} AM: ${mRec?.status || "Not Recorded"}${mRec?.note ? ` (${mRec.note})` : ""}`}
                                className={`w-8 rounded-md border py-0.5 text-[10px] font-black transition ${day.date > todayStr ? "opacity-45 cursor-not-allowed" : editMode ? "cursor-pointer ring-1 ring-blue-300/60" : "cursor-default"} ${pillTone(mRec?.status)}`}
                              >
                                {pillLetter(mRec?.status)}
                              </button>
                              <button
                                type="button"
                                disabled={!editMode || day.date > todayStr}
                                onClick={() => {
                                  if (!editMode || day.date > todayStr) return;
                                  setEditError("");
                                  setEditCell({
                                    enrollmentId: student.enrollmentId,
                                    studentName: student.name,
                                    permanentId: student.permanentId,
                                    date: day.date,
                                    session: "AFTERNOON",
                                    status: (aRec?.status as "PRESENT" | "ABSENT" | "LATE" | "EXCUSED") || "PRESENT",
                                    wasRecorded: Boolean(aRec?.status),
                                    note: aRec?.note || "",
                                  });
                                }}
                                title={day.date > todayStr ? "Future date — attendance not taken yet" : `${student.name} · ${day.date} PM: ${aRec?.status || "Not Recorded"}${aRec?.note ? ` (${aRec.note})` : ""}`}
                                className={`w-8 rounded-md border py-0.5 text-[10px] font-black transition ${day.date > todayStr ? "opacity-45 cursor-not-allowed" : editMode ? "cursor-pointer ring-1 ring-blue-300/60" : "cursor-default"} ${pillTone(aRec?.status)}`}
                              >
                                {pillLetter(aRec?.status)}
                              </button>
                            </div>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Bottom Summary KPI Cards */}
            {(() => {
              const totalSlots = sectionStudents.length * days.length * 2;
              const presentCount = sectionStudents.reduce((a, s) => a + s.days.filter((d) => d.status === "PRESENT").length, 0);
              const lateCount = sectionStudents.reduce((a, s) => a + s.days.filter((d) => d.status === "LATE").length, 0);
              const absentCount = sectionStudents.reduce((a, s) => a + s.days.filter((d) => d.status === "ABSENT").length, 0);
              const excusedCount = sectionStudents.reduce((a, s) => a + s.days.filter((d) => d.status === "EXCUSED").length, 0);
              const recordedCount = presentCount + lateCount + absentCount + excusedCount;
              const notMarked = Math.max(0, totalSlots - recordedCount);
              const pct = (n: number) => (recordedCount > 0 ? `${((n / recordedCount) * 100).toFixed(1)}%` : "0%");
              return (
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
                  <div className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-2xs">
                    <span className="text-[11px] font-bold text-slate-500">Total Students</span>
                    <p className="mt-1 text-xl font-black text-slate-900">{sectionStudents.length}</p>
                  </div>
                  <div className="rounded-2xl border border-emerald-200 bg-white p-3.5 shadow-2xs">
                    <span className="text-[11px] font-bold text-emerald-700">Present Sessions</span>
                    <p className="mt-1 text-xl font-black text-emerald-700">
                      {presentCount} <span className="text-xs font-bold">({pct(presentCount)})</span>
                    </p>
                  </div>
                  <div className="rounded-2xl border border-amber-200 bg-white p-3.5 shadow-2xs">
                    <span className="text-[11px] font-bold text-amber-700">Late Sessions</span>
                    <p className="mt-1 text-xl font-black text-amber-600">
                      {lateCount} <span className="text-xs font-bold">({pct(lateCount)})</span>
                    </p>
                  </div>
                  <div className="rounded-2xl border border-rose-200 bg-white p-3.5 shadow-2xs">
                    <span className="text-[11px] font-bold text-rose-700">Absent / Excused</span>
                    <p className="mt-1 text-xl font-black text-rose-600">
                      {absentCount + excusedCount} <span className="text-xs font-bold">({pct(absentCount + excusedCount)})</span>
                    </p>
                  </div>
                  <div className="col-span-2 sm:col-span-1 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-2xs">
                    <span className="text-[11px] font-bold text-slate-500">Not Marked</span>
                    <p className="mt-1 text-xl font-black text-slate-700">{notMarked}</p>
                  </div>
                </div>
              );
            })()}
          </section>
        );
      })}

      {/* Click-to-Edit Single Attendance Modal */}
      {editCell && (
        <div
          className="fixed inset-0 z-50 grid place-items-center bg-slate-950/55 p-4 backdrop-blur-[2px]"
          onClick={() => !editBusy && setEditCell(null)}
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={async (e) => {
              e.preventDefault();
              setEditBusy(true);
              setEditError("");
              try {
                await api("/api/v1/attendance/record", {
                  method: "PATCH",
                  body: JSON.stringify({
                    enrollmentId: editCell.enrollmentId,
                    date: editCell.date,
                    session: editCell.session,
                    status: editCell.status,
                    note: editCell.note.trim() || null,
                  }),
                });
                setEditCell(null);
                onRecordSaved?.();
              } catch (caught) {
                setEditError(caught instanceof Error ? caught.message : "Could not update attendance.");
              } finally {
                setEditBusy(false);
              }
            }}
            className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl space-y-4"
          >
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-base font-extrabold text-slate-900">Edit Student Attendance</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {editCell.studentName} ({editCell.permanentId}) · {editCell.date} ·{" "}
                  <strong>{editCell.session === "MORNING" ? "AM (Morning)" : "PM (Afternoon)"}</strong>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditCell(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {!editCell.wasRecorded && (
              <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800">
                Attendance was not recorded yet for this session. Select a status below to record it.
              </div>
            )}

            {editError && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-800">
                {editError}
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
                  onClick={() => setEditCell((c) => (c ? { ...c, status: opt.value } : c))}
                  className={`rounded-xl border px-3 py-2.5 text-xs font-bold transition cursor-pointer ${editCell.status === opt.value
                    ? `${opt.cls} ring-2 ring-blue-500`
                    : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                    }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <label className="block text-xs font-semibold text-slate-700">
              Note / Reason (Optional)
              <input
                type="text"
                maxLength={200}
                value={editCell.note}
                onChange={(e) => setEditCell((c) => (c ? { ...c, note: e.target.value } : c))}
                placeholder="Optional reason or note..."
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs text-slate-900 outline-none focus:border-blue-500"
              />
            </label>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setEditCell(null)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={editBusy}
                className="rounded-xl bg-blue-600 px-4 py-2 text-xs font-bold text-white hover:bg-blue-700 disabled:opacity-60 cursor-pointer"
              >
                {editBusy ? "Saving..." : "Save Changes"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

function ReasonField({
  row,
  canMark,
  onChange,
}: {
  row: Sheet["rows"][number];
  canMark: boolean;
  onChange: (value: string) => void;
}) {
  if (row.status !== "ABSENT" && row.status !== "EXCUSED") return null;
  if (canMark) {
    return (
      <div className="mt-1.5">
        <input
          className="w-full rounded-lg border border-slate-200 bg-slate-50/70 px-2.5 py-1 text-xs font-normal text-slate-800 focus:bg-white focus:border-blue-500 focus:ring-1 focus:ring-blue-100 outline-none transition-all"
          maxLength={200}
          placeholder={row.status === "ABSENT" ? "Absent reason (optional)..." : "Excuse reason (optional)..."}
          value={row.note}
          onChange={(event) => onChange(event.target.value)}
        />
      </div>
    );
  }
  return row.note ? <p className="mt-1 text-xs font-medium text-slate-500 italic">Reason: {row.note}</p> : null;
}
