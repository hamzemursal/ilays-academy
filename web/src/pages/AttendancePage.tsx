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
  month: string;
  year: { id: string; name: string } | null;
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
    const params = new URLSearchParams({ month, academicYearId: yearForMonth, classId: classForMonth, sectionId: sectionForMonth });
    if (monthQuery.trim()) params.set("q", monthQuery.trim());
    api<MonthlyAbsences>(`/api/v1/attendance/monthly-absences?${params}`)
      .then(setMonthly)
      .catch((caught: unknown) => setError(caught instanceof Error ? caught.message : "Could not load monthly absences."));
  }, [view, adminMode, month, yearForMonth, classForMonth, sectionForMonth, monthQuery]);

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
              <h2 className="text-xl sm:text-2xl font-extrabold text-slate-950">Monthly attendance</h2>
              <p className="text-xs sm:text-sm font-medium text-slate-500">
                Choose the academic year, Class / Form, and one section. Each section shows only its own students.
              </p>
            </div>
          </div>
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

        {/* Filters Card */}
        <div className={`grid gap-3 rounded-3xl border border-slate-200/90 bg-white p-4 sm:p-5 shadow-xs ${controlledMonth ? "md:grid-cols-2" : "md:grid-cols-3 lg:grid-cols-5"}`}>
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
        </div>

        {error ? <p className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-700">{error}</p> : null}

        {monthReady ? (
          <>
            <AttendanceLegend />
            <MonthlyAttendanceTable month={month} students={monthly?.students ?? []} />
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
          className={`flex items-start gap-3 rounded-2xl border p-4 shadow-sm animate-in fade-in-50 duration-200 ${
            notice.kind === "success" ? "border-emerald-200 bg-emerald-50" : "border-red-200 bg-red-50"
          }`}
        >
          <span
            className={`grid h-9 w-9 shrink-0 place-items-center rounded-full text-white ${
              notice.kind === "success" ? "bg-emerald-600" : "bg-red-600"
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
                className={`w-full rounded-xl border bg-white px-3 py-2 text-sm font-semibold text-slate-800 focus:border-blue-500 focus:ring-2 focus:ring-blue-100 transition-all cursor-pointer ${
                  !date ? "border-amber-400 ring-2 ring-amber-100/70" : "border-slate-200"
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
                      className={`h-8 min-w-8 rounded-xl px-2 text-xs font-bold transition-all cursor-pointer ${
                        number === currentPage ? "bg-blue-600 text-white shadow-2xs" : "text-slate-600 hover:bg-slate-100"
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
      className={`flex items-center justify-between rounded-3xl border p-4 text-left transition-all cursor-pointer shadow-xs disabled:cursor-not-allowed disabled:opacity-50 ${
        selected ? "border-blue-600 bg-blue-600 text-white shadow-md ring-2 ring-blue-500/20" : idle
      }`}
    >
      <span className="flex items-center gap-3">
        <span
          className={`grid h-11 w-11 place-items-center rounded-2xl ${
            selected ? "bg-white/20 text-white" : idleTone === "green" ? "bg-emerald-100 text-emerald-700" : "bg-slate-100 text-slate-600"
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
        className={`grid h-6 w-6 place-items-center rounded-full border-2 transition-all ${
          selected ? "border-white bg-white text-blue-600" : "border-slate-300 bg-white"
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

function MonthlyAttendanceTable({ month, students }: { month: string; students: MonthlyAbsences["students"] }) {
  const days = monthDays(month);
  const groups = new Map<string, MonthlyAbsences["students"]>();
  const ordered = [...students].sort(
    (a, b) => a.level.localeCompare(b.level) || a.section.localeCompare(b.section) || a.rollNumber - b.rollNumber || a.name.localeCompare(b.name)
  );

  for (const student of ordered) {
    const key = `${student.level} · Section ${student.section}`;
    groups.set(key, [...(groups.get(key) ?? []), student]);
  }

  if (!ordered.length) {
    return (
      <div className="rounded-3xl border border-dashed border-slate-300 bg-white p-8 text-center text-xs font-medium text-slate-400">
        No students found for this month and section filter.
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {[...groups.entries()].map(([label, rows]) => (
        <section key={label} className="space-y-3">
          <div className="flex items-center gap-2">
            <span className="grid h-6 w-6 place-items-center rounded-lg bg-blue-50 text-blue-600 font-bold text-xs">
              <Layers className="h-3.5 w-3.5" />
            </span>
            <h3 className="text-sm font-bold text-slate-900">{label}</h3>
          </div>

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
                <div className="mt-3 grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {days.map((day) => (
                    <div
                      key={day.date}
                      className={`rounded-xl border p-2 ${day.holiday ? "border-slate-200 bg-slate-100/70" : "border-slate-200 bg-white"}`}
                    >
                      <p className="text-[11px] font-bold text-slate-700">
                        {day.day} {day.weekday}
                      </p>
                      <div className="mt-1 flex items-center justify-between text-[11px] text-slate-500 font-semibold">
                        <span>M</span>
                        <MarkBadge status={recordedStatus(student.days, day.date, "MORNING", day.holiday)} />
                      </div>
                      <div className="flex items-center justify-between text-[11px] text-slate-500 font-semibold">
                        <span>A</span>
                        <MarkBadge status={recordedStatus(student.days, day.date, "AFTERNOON", day.holiday)} />
                      </div>
                    </div>
                  ))}
                </div>
              </article>
            ))}
          </div>

          {/* Desktop Table View */}
          <div className="hidden overflow-x-auto rounded-3xl border border-slate-200/90 bg-white shadow-xs md:block">
            <table className="w-full min-w-max border-separate border-spacing-0 text-left text-xs">
              <thead>
                <tr>
                  <th
                    rowSpan={2}
                    className="sticky left-0 z-20 min-w-24 border-b border-r border-slate-200 bg-white p-2 text-left"
                  >
                    <div className="rounded-xl border border-slate-200 bg-slate-50/90 py-2 px-2 text-center shadow-2xs">
                      <span className="font-extrabold text-[11px] uppercase tracking-wider text-slate-700">Roll No</span>
                    </div>
                  </th>
                  <th
                    rowSpan={2}
                    className="sticky left-24 z-20 min-w-48 border-b border-r border-slate-200 bg-white p-2 text-left"
                  >
                    <div className="rounded-xl border border-slate-200 bg-slate-50/90 py-2 px-3 text-left shadow-2xs">
                      <span className="font-extrabold text-[11px] uppercase tracking-wider text-slate-700">Student Name</span>
                    </div>
                  </th>
                  {days.map((day) => (
                    <th
                      key={day.date}
                      colSpan={2}
                      className="border-b border-l border-slate-200/80 p-1 text-center bg-slate-50/40"
                    >
                      <div
                        className={`rounded-xl py-1.5 px-1 transition-all ${
                          day.holiday
                            ? "border border-slate-200 bg-slate-100/90 text-slate-500"
                            : "border border-blue-200/80 bg-gradient-to-b from-blue-50/90 to-white shadow-2xs"
                        }`}
                      >
                        <span className={`block font-black text-xs leading-tight ${day.holiday ? "text-slate-500" : "text-slate-900"}`}>
                          {day.day}
                        </span>
                        <span
                          className={`block text-[9px] font-bold uppercase tracking-tight ${
                            day.holiday ? "text-slate-400" : "text-blue-600"
                          }`}
                        >
                          {day.weekday}
                        </span>
                      </div>
                    </th>
                  ))}
                </tr>
                <tr>
                  {days.map((day) => (
                    <Fragment key={`${day.date}-sessions`}>
                      <th
                        className={`border-b border-l border-slate-200/80 px-1 py-1 text-center ${
                          day.holiday ? "bg-slate-100/70" : "bg-white"
                        }`}
                      >
                        <span className="inline-block px-1 rounded font-mono text-[10px] font-extrabold text-slate-500 bg-slate-100/80">
                          M
                        </span>
                      </th>
                      <th
                        className={`border-b border-slate-200/80 px-1 py-1 text-center ${
                          day.holiday ? "bg-slate-100/70" : "bg-white"
                        }`}
                      >
                        <span className="inline-block px-1 rounded font-mono text-[10px] font-extrabold text-slate-500 bg-slate-100/80">
                          A
                        </span>
                      </th>
                    </Fragment>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((student) => (
                  <tr key={student.enrollmentId} className="hover:bg-blue-50/20 transition-colors">
                    <td className="sticky left-0 z-10 border-b border-r border-slate-100 bg-white px-3 py-2.5 font-bold text-slate-700">
                      <span className="text-xs font-bold text-slate-600 bg-slate-100 px-2 py-0.5 rounded-lg">
                        #{String(student.rollNumber).padStart(2, "0")}
                      </span>
                    </td>
                    <td className="sticky left-24 z-10 border-b border-r border-slate-100 bg-white px-3 py-2.5">
                      <div className="flex items-center gap-2">
                        <span className="grid h-7 w-7 place-items-center rounded-full bg-blue-100 text-blue-700 font-bold text-xs shrink-0">
                          {student.name.charAt(0).toUpperCase()}
                        </span>
                        <div>
                          <p className="font-bold text-slate-950 text-xs leading-snug">{student.name}</p>
                          <p className="font-mono text-[10px] text-blue-700 font-semibold">{student.permanentId}</p>
                        </div>
                      </div>
                    </td>
                    {days.map((day) => (
                      <Fragment key={day.date}>
                        <td
                          className={`border-b border-l border-slate-100 p-1 text-center ${
                            day.holiday ? "bg-slate-100/50" : "bg-white"
                          }`}
                        >
                          <MarkBadge status={recordedStatus(student.days, day.date, "MORNING", day.holiday)} />
                        </td>
                        <td
                          className={`border-b border-slate-100 p-1 text-center ${
                            day.holiday ? "bg-slate-100/50" : "bg-white"
                          }`}
                        >
                          <MarkBadge status={recordedStatus(student.days, day.date, "AFTERNOON", day.holiday)} />
                        </td>
                      </Fragment>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ))}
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
