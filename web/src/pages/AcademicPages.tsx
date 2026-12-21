import { useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ClassFeeOverviewCard, SectionFeeOverviewPanel } from "../components/ClassSectionFeeWidgets";
import { AcademicExcellencePanel } from "../components/AcademicExcellencePanel";
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronRight,
  GraduationCap,
  Layers,
  Plus,
  School,
  Search,
  Sparkles,
  Users,
  AlertCircle,
  Eye,
  UserCheck,
  IdCard,
  Hash,
  X,
  UserRound,
  Mail,
  Phone,
  Edit2,
  Pencil,
  Save,
  Trash2,
  Calendar,
  MoreVertical,
  Archive,
  Clock,
  FileText,
  Printer,
  Award,
  BarChart3,
  Wallet,
} from "lucide-react";
import { api } from "../lib/api";
import { Avatar, DataTable } from "../components/PeopleList";
import { ConfirmModal } from "../components/ConfirmModal";

type YearCard = {
  id: string;
  name: string;
  startDate: string;
  endDate: string;
  isCurrent: boolean;
  classes: Array<{ id: string; sections: unknown[]; subjects: unknown[] }>;
};

type Level = { code: string; label: string };
type Subject = { id: string; name: string; code: string };
type YearDetail = {
  id: string;
  name: string;
  startDate: string;
  endDate: string;
  isCurrent?: boolean;
  levels: Level[];
  classes: Array<{
    id: string;
    level: string;
    label: string;
    band: string;
    sectionCount: number;
    studentCount: number;
    sections: Array<{ id: string; name: string; studentCount: number }>;
    subjects: Array<{ subject: Subject }>;
  }>;
};

type ClassDetail = {
  id: string;
  level: string;
  label: string;
  band: string;
  academicYear: { id: string; name: string };
  subjects: Subject[];
  sections: Array<{ id: string; name: string; studentCount: number }>;
};

type StudentResultRecord = {
  studentId: string;
  enrollmentId: string;
  permanentId: string;
  name: string;
  rollNumber: number;
  enrollmentStatus: string;
  parent: string | null;
  parentPhone?: string | null;
  term1: {
    average: number | null;
    status: string;
    obtained: number;
    possible: number;
    subjects: Array<{
      subjectId?: string;
      name: string;
      maxMarks: number;
      marks: number | null;
      percentage: number | null;
      published: boolean;
      absent: boolean;
      pending: boolean;
    }>;
  };
  term2: {
    average: number | null;
    status: string;
    obtained: number;
    possible: number;
    subjects: Array<{
      subjectId?: string;
      name: string;
      maxMarks: number;
      marks: number | null;
      percentage: number | null;
      published: boolean;
      absent: boolean;
      pending: boolean;
    }>;
  };
  overall: {
    average: number | null;
    status: string;
    obtained: number;
    possible: number;
  };
  outcome: string;
};

type SectionDetail = {
  id: string;
  name: string;
  label: string;
  classLabel: string;
  classGroupId: string;
  academicYear: { id: string; name: string; isCurrent?: boolean };
  isHistorical?: boolean;
  readOnly?: boolean;
  annualAverage?: number | null;
  totals: {
    students: number;
    activeStudents?: number;
    transferredOutStudents?: number;
    totalHistorical?: number;
    teachers: number;
    subjects: number;
    attendanceRate?: number | null;
    annualAverage?: number | null;
  };
  studentResults?: StudentResultRecord[];
  students: Array<{
    id: string;
    enrollmentId?: string;
    permanentId: string;
    name: string;
    gender: string;
    photoUrl: string | null;
    rollNumber: number;
    studentNumber: string;
    parent: string | null;
    parentPhone?: string | null;
    enrollmentStatus?: string;
    status?: string;
    isExternalTransfer?: boolean;
    externalTransfer?: {
      transferDate: string | null;
      destinationSchoolName: string | null;
      certificateNumber: string;
    } | null;
    term1Average?: number | null;
    term2Average?: number | null;
    annualAverage?: number | null;
    outcome?: string;
  }>;
  teachers: Array<{
    id: string;
    publicId: string;
    name: string;
    phone: string;
    email: string;
    subjects: string[];
  }>;
  subjects: Array<{
    id: string;
    name: string;
    code: string;
    maxMarks?: number;
    inTerm1?: boolean;
    inTerm2?: boolean;
    termsScope?: "BOTH_TERMS" | "TERM_1_ONLY" | "TERM_2_ONLY" | "NONE";
    teacher: { id: string; publicId: string; name: string; phone: string } | null;
  }>;
  availableSubjects: Subject[];
  examinations?: Array<{
    id: string;
    term: string;
    name: string;
    generalMax: number;
    isPublished: boolean;
    subjectCount: number;
    average: number | null;
    subjects: Array<{
      id: string;
      name: string;
      code: string;
      maxMarks: number;
      minMarks: number;
      status: string;
      publishedCount: number;
    }>;
  }>;
  attendance?: {
    totalRecords: number;
    presentCount: number;
    absentCount: number;
    lateCount: number;
    excusedCount: number;
    rate: number | null;
    recentSessions: Array<{
      id: string;
      date: string;
      session: string;
      status: string;
      studentName: string;
      rollNumber: number;
    }>;
  };
  timetable?: {
    days: string[];
    periods: Array<{ number: number; time: string; isBreak?: boolean; label?: string }>;
    schedule: Array<{
      day: string;
      period: number;
      time: string;
      isBreak?: boolean;
      subject: string;
      subjectCode: string;
      teacher: string | null;
      room: string;
    }>;
  };
  documents?: Array<{
    id: string;
    title: string;
    kind: string;
    originalName: string;
    sizeBytes: number;
    studentName: string;
    createdAt: string;
  }>;
};

const blue = "#2563eb";

function formatDate(value: string) {
  return new Date(value).toLocaleDateString("en-US", { month: "numeric", day: "numeric", year: "numeric" });
}

function CalendarIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-5 w-5" style={{ color: blue }}>
      <rect x="3" y="4" width="18" height="18" rx="2" />
      <path strokeLinecap="round" d="M16 2v4M8 2v4M3 10h18" />
    </svg>
  );
}

function GradCapIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-5 w-5" style={{ color: blue }}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M22 10 12 5 2 10l10 5 10-5Z" />
      <path strokeLinecap="round" strokeLinejoin="round" d="M6 12v5c2 2 4 3 6 3s4-1 6-3v-5" />
    </svg>
  );
}

function StackIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-4 w-4" style={{ color: blue }}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M12 2 2 7l10 5 10-5-10-5Z" />
      <path strokeLinecap="round" strokeLinejoin="round" d="m2 12 10 5 10-5M2 17l10 5 10-5" />
    </svg>
  );
}

function Steps({ current }: { current: 1 | 2 | 3 | 4 }) {
  const steps = ["Academic year", "Class / Form", "Section", "Student list"];
  return (
    <ol className="flex flex-wrap items-center gap-2 text-sm">
      {steps.map((label, index) => {
        const number = index + 1;
        const active = number === current;
        const done = number < current;
        return (
          <li key={label} className="flex items-center gap-2">
            <span className={`rounded-full px-3 py-1 font-medium ${active ? "bg-blue-600 text-white" : done ? "bg-blue-50 text-blue-700" : "bg-slate-100 text-slate-500"}`}>
              {number}. {label}
            </span>
            {number < steps.length ? <span className="text-slate-300">→</span> : null}
          </li>
        );
      })}
    </ol>
  );
}

function sectionCount(year: YearCard) {
  return year.classes.reduce((sum, item) => sum + (item.sections?.length ?? 0), 0);
}

export function AcademicYearsPage() {
  const [years, setYears] = useState<YearCard[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [name, setName] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [error, setError] = useState("");
  const [formError, setFormError] = useState("");
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [tab, setTab] = useState<"years" | "subjects" | "exams">("years");

  // Edit Academic Year State
  const [editYear, setEditYear] = useState<YearCard | null>(null);
  const [editForm, setEditForm] = useState({ name: "", startDate: "", endDate: "", isCurrent: false });

  // Delete Academic Year State
  const [deleteYear, setDeleteYear] = useState<YearCard | null>(null);

  async function load() {
    const [yearData, subjectList] = await Promise.all([
      api<{ years: YearCard[] }>("/api/v1/academic-years"),
      api<Subject[]>("/api/v1/subjects"),
    ]);
    setYears(yearData.years);
    setSubjects(subjectList);
  }

  useEffect(() => {
    load()
      .catch((caught: unknown) => setError(caught instanceof Error ? caught.message : "Could not load academic years."))
      .finally(() => setLoading(false));
  }, []);

  function closeModal() {
    setOpen(false);
    setFormError("");
    setName("");
    setStartDate("");
    setEndDate("");
  }

  async function createYear(event: React.FormEvent) {
    event.preventDefault();
    setFormError("");
    setSaving(true);
    try {
      await api("/api/v1/academic-years", {
        method: "POST",
        body: JSON.stringify({ name, startDate, endDate, isCurrent: years.length === 0 }),
      });
      closeModal();
      await load();
    } catch (caught) {
      setFormError(caught instanceof Error ? caught.message : "Could not create the academic year.");
    } finally {
      setSaving(false);
    }
  }

  async function saveEditYear(event: React.FormEvent) {
    event.preventDefault();
    if (!editYear) return;
    setFormError("");
    setSaving(true);
    try {
      await api(`/api/v1/academic-years/${editYear.id}`, {
        method: "PATCH",
        body: JSON.stringify(editForm),
      });
      setEditYear(null);
      await load();
    } catch (caught) {
      const msg = caught instanceof Error ? caught.message : "Could not update the academic year.";
      setFormError(msg);
      if (msg.toLowerCase().includes("not found")) {
        void load();
      }
    } finally {
      setSaving(false);
    }
  }

  async function confirmDeleteYear() {
    if (!deleteYear) return;
    await api(`/api/v1/academic-years/${deleteYear.id}`, { method: "DELETE" });
    setDeleteYear(null);
    await load();
  }

  async function makeCurrent(id: string) {
    await api(`/api/v1/academic-years/${id}/current`, { method: "POST" });
    await load();
  }

  return (
    <div className="space-y-6">
      {/* Top Header Card */}
      <div className="rounded-3xl border border-slate-100 bg-white p-6 sm:p-7 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2.5">
              <span className="grid h-10 w-10 place-items-center rounded-2xl bg-blue-50 text-blue-600">
                <School className="h-5 w-5" />
              </span>
              <div>
                <h1 className="text-2xl font-bold tracking-tight text-slate-900">Academic Years & Structure</h1>
                <p className="text-xs text-slate-500">Configure academic calendar terms, grade levels, and classes.</p>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              className="inline-flex items-center gap-2 rounded-2xl bg-blue-600 px-4 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-blue-500 transition"
              onClick={() => { setOpen(true); setFormError(""); }}
            >
              <Plus className="h-4 w-4" />
              <span>Create Academic Year</span>
            </button>
          </div>
        </div>
      </div>

      {/* Navigation Tabs */}
      <div className="flex items-center gap-2 border-b border-slate-200/80 pb-2">
        <button
          type="button"
          onClick={() => setTab("years")}
          className={`inline-flex items-center gap-2 rounded-2xl px-4 py-2.5 text-xs font-bold transition ${tab === "years"
            ? "bg-blue-600 text-white shadow-sm"
            : "bg-white text-slate-600 hover:bg-slate-50 border border-slate-200/80"
            }`}
        >
          <CalendarDays className="h-3.5 w-3.5" />
          <span>Academic Years</span>
          <span className={`rounded-full px-2 py-0.5 text-[10px] ${tab === "years" ? "bg-white/20 text-white" : "bg-slate-100 text-slate-700"}`}>
            {years.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setTab("subjects")}
          className={`inline-flex items-center gap-2 rounded-2xl px-4 py-2.5 text-xs font-bold transition ${tab === "subjects"
            ? "bg-blue-600 text-white shadow-sm"
            : "bg-white text-slate-600 hover:bg-slate-50 border border-slate-200/80"
            }`}
        >
          <BookOpen className="h-3.5 w-3.5" />
          <span>Curriculum Subjects</span>
          <span className={`rounded-full px-2 py-0.5 text-[10px] ${tab === "subjects" ? "bg-white/20 text-white" : "bg-slate-100 text-slate-700"}`}>
            {subjects.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setTab("exams")}
          className={`inline-flex items-center gap-2 rounded-2xl px-4 py-2.5 text-xs font-bold transition ${tab === "exams"
            ? "bg-blue-600 text-white shadow-sm"
            : "bg-white text-slate-600 hover:bg-slate-50 border border-slate-200/80"
            }`}
        >
          <GraduationCap className="h-3.5 w-3.5" />
          <span>Exams Setup</span>
        </button>
      </div>

      {error ? (
        <div className="flex items-center gap-2 rounded-2xl bg-rose-50 border border-rose-200 p-4 text-sm font-medium text-rose-700">
          <AlertCircle className="h-5 w-5 shrink-0" />
          {error}
        </div>
      ) : null}

      {/* Tab: Academic Years */}
      {tab === "years" && !loading ? (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-3">
            {years.map((year) => (
              <div
                key={year.id}
                className={`group relative flex flex-col justify-between rounded-2xl border p-4 sm:p-5 shadow-xs transition-all duration-200 hover:shadow-md hover:-translate-y-0.5 ${year.isCurrent
                  ? "border-emerald-300 bg-gradient-to-b from-emerald-50/40 via-white to-white ring-1 ring-emerald-500/15"
                  : "border-slate-200/90 bg-white hover:border-blue-300"
                  }`}
              >
                <div className="space-y-3.5">
                  {/* Card Header: Session Badge & Actions */}
                  <div className="flex items-center justify-between gap-2">
                    {year.isCurrent ? (
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100/80 px-2.5 py-0.5 text-xs font-bold text-emerald-800 ring-1 ring-emerald-300/60 shadow-2xs">
                        <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
                        Current Year
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-600">
                        <Clock className="h-3 w-3 text-slate-400" />
                        Previous Year
                      </span>
                    )}

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setFormError("");
                          setEditYear(year);
                          setEditForm({
                            name: year.name,
                            startDate: year.startDate.slice(0, 10),
                            endDate: year.endDate.slice(0, 10),
                            isCurrent: year.isCurrent,
                          });
                        }}
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-blue-50 hover:text-blue-600 transition"
                        title="Edit Academic Year"
                      >
                        <Edit2 className="h-3.5 w-3.5" />
                      </button>

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setDeleteYear(year);
                        }}
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 transition"
                        title="Delete Academic Year"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Title & Date Range */}
                  <Link to={`/school/academic-years/${year.id}`} className="group/link block">
                    <div className="flex items-center gap-3">
                      <div
                        className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl transition group-hover/link:scale-105 ${year.isCurrent
                          ? "bg-gradient-to-br from-emerald-500 to-teal-600 text-white shadow-sm"
                          : "bg-gradient-to-br from-blue-50 to-indigo-50 text-blue-600 ring-1 ring-blue-100/60"
                          }`}
                      >
                        <CalendarDays className="h-5 w-5" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <h3 className="text-base font-bold text-slate-900 group-hover/link:text-blue-600 transition truncate">
                          {year.name}
                        </h3>
                        <p className="mt-0.5 text-xs text-slate-500 font-medium flex items-center gap-1.5">
                          <Calendar className="h-3 w-3 text-slate-400" />
                          <span>{formatDate(year.startDate)} – {formatDate(year.endDate)}</span>
                        </p>
                      </div>
                    </div>
                  </Link>

                  {/* Stats Chips */}
                  <div className="grid grid-cols-2 gap-2 text-xs font-semibold text-slate-700">
                    <div className="flex items-center gap-2 rounded-xl bg-slate-50/90 px-3 py-2 border border-slate-100">
                      <School className="h-3.5 w-3.5 text-blue-600 shrink-0" />
                      <span>{year.classes.length} {year.classes.length === 1 ? "Class" : "Classes"}</span>
                    </div>
                    <div className="flex items-center gap-2 rounded-xl bg-slate-50/90 px-3 py-2 border border-slate-100">
                      <Layers className="h-3.5 w-3.5 text-indigo-600 shrink-0" />
                      <span>{sectionCount(year)} {sectionCount(year) === 1 ? "Section" : "Sections"}</span>
                    </div>
                  </div>
                </div>

                {/* Card Footer */}
                <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between">
                  <Link
                    to={`/school/academic-years/${year.id}`}
                    className="inline-flex items-center gap-1.5 text-xs font-bold text-blue-600 hover:text-blue-700 group-hover:translate-x-0.5 transition"
                  >
                    <span>Manage Classes</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>

                  {!year.isCurrent ? (
                    <button
                      type="button"
                      onClick={() => void makeCurrent(year.id)}
                      className="rounded-lg px-2.5 py-1 text-xs font-semibold text-slate-500 hover:text-blue-600 hover:bg-blue-50 transition border border-transparent hover:border-blue-100"
                    >
                      Set as Current
                    </button>
                  ) : (
                    <span className="text-[11px] font-bold text-emerald-700 flex items-center gap-1">
                      <Check className="h-3.5 w-3.5" /> Active
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>

          {!years.length && (
            <div className="rounded-3xl border border-dashed border-slate-200 bg-white py-12 text-center text-slate-400">
              <CalendarDays className="mx-auto h-8 w-8 text-slate-300" />
              <p className="mt-2 text-sm font-semibold text-slate-600">No academic years added yet.</p>
              <p className="text-xs text-slate-400 mt-0.5">Click "Create Academic Year" above to start.</p>
            </div>
          )}
        </>
      ) : null}

      {/* Tab: Subjects */}
      {tab === "subjects" && !loading ? (
        <div className="space-y-4">
          <div className="flex justify-end">
            <Link to="/school/subjects" className="rounded-2xl bg-blue-600 px-4 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-blue-500">
              Manage Subjects
            </Link>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
            {subjects.map((subject) => (
              <div key={subject.id} className="rounded-2xl border border-slate-100 bg-white p-4 shadow-sm">
                <div className="font-bold text-slate-900 text-sm">{subject.name}</div>
                <div className="font-mono text-xs text-slate-400 mt-0.5">{subject.code}</div>
              </div>
            ))}
            {!subjects.length ? <p className="text-slate-500">No subjects yet.</p> : null}
          </div>
        </div>
      ) : null}

      {/* Tab: Exams */}
      {tab === "exams" && !loading ? (
        <div className="rounded-3xl border border-slate-100 bg-white p-6 shadow-sm space-y-3">
          <h2 className="text-lg font-bold text-slate-900">Exams & Assessment Setup</h2>
          <p className="text-sm text-slate-500">Open exams module to create examination terms, subjects, and publish marks.</p>
          <Link to="/school/exams" className="inline-flex rounded-2xl bg-blue-600 px-4 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-blue-500">
            Open Exams Module →
          </Link>
        </div>
      ) : null}

      {/* Create Academic Year Modal */}
      {open ? (
        <div className="fixed inset-0 z-50 grid place-items-center bg-slate-900/40 backdrop-blur-sm p-4" onClick={closeModal}>
          <form
            onSubmit={createYear}
            className="w-full max-w-lg rounded-3xl bg-white p-6 sm:p-7 shadow-xl space-y-4"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <div>
                <h3 className="text-lg font-bold text-slate-900">Create Academic Year</h3>
                <p className="text-xs text-slate-500">Add a new academic session for this school.</p>
              </div>
              <button type="button" onClick={closeModal} className="text-slate-400 hover:text-slate-600">
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-4">
              <label className="block text-xs font-bold text-slate-700">
                Academic Year Name *
                <input
                  className="mt-1.5 w-full rounded-2xl border border-slate-200 bg-slate-50/50 px-3.5 py-2.5 text-sm font-semibold text-slate-900 focus:bg-white focus:border-blue-500 focus:outline-none"
                  placeholder="e.g. 2026-2027"
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  required
                />
              </label>

              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block text-xs font-bold text-slate-700">
                  Start Date *
                  <input
                    className="mt-1.5 w-full rounded-2xl border border-slate-200 bg-slate-50/50 px-3.5 py-2.5 text-sm font-semibold text-slate-900 focus:bg-white focus:border-blue-500 focus:outline-none"
                    type="date"
                    value={startDate}
                    onChange={(event) => setStartDate(event.target.value)}
                    required
                  />
                </label>
                <label className="block text-xs font-bold text-slate-700">
                  End Date *
                  <input
                    className="mt-1.5 w-full rounded-2xl border border-slate-200 bg-slate-50/50 px-3.5 py-2.5 text-sm font-semibold text-slate-900 focus:bg-white focus:border-blue-500 focus:outline-none"
                    type="date"
                    value={endDate}
                    onChange={(event) => setEndDate(event.target.value)}
                    required
                  />
                </label>
              </div>
            </div>

            {formError ? <p className="text-xs font-semibold text-rose-600">{formError}</p> : null}

            <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
              <button
                type="button"
                className="rounded-2xl border border-slate-200 px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                onClick={closeModal}
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="rounded-2xl bg-blue-600 px-5 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-blue-500 disabled:opacity-50"
              >
                {saving ? "Creating..." : "Create Academic Year"}
              </button>
            </div>
          </form>
        </div>
      ) : null}

      {/* Edit Academic Year Modal */}
      {editYear ? (
        <div className="fixed inset-0 z-50 grid place-items-center bg-slate-900/40 backdrop-blur-sm p-4" onClick={() => setEditYear(null)}>
          <form
            onSubmit={saveEditYear}
            className="w-full max-w-lg rounded-3xl bg-white p-6 sm:p-7 shadow-xl space-y-4"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <div>
                <h3 className="text-lg font-bold text-slate-900">Edit Academic Year</h3>
                <p className="text-xs text-slate-500">Update calendar period and active status.</p>
              </div>
              <button type="button" onClick={() => setEditYear(null)} className="text-slate-400 hover:text-slate-600">
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-4">
              <label className="block text-xs font-bold text-slate-700">
                Academic Year Name *
                <input
                  className="mt-1.5 w-full rounded-2xl border border-slate-200 bg-slate-50/50 px-3.5 py-2.5 text-sm font-semibold text-slate-900 focus:bg-white focus:border-blue-500 focus:outline-none"
                  value={editForm.name}
                  onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
                  required
                />
              </label>

              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block text-xs font-bold text-slate-700">
                  Start Date *
                  <input
                    className="mt-1.5 w-full rounded-2xl border border-slate-200 bg-slate-50/50 px-3.5 py-2.5 text-sm font-semibold text-slate-900 focus:bg-white focus:border-blue-500 focus:outline-none"
                    type="date"
                    value={editForm.startDate}
                    onChange={(e) => setEditForm({ ...editForm, startDate: e.target.value })}
                    required
                  />
                </label>
                <label className="block text-xs font-bold text-slate-700">
                  End Date *
                  <input
                    className="mt-1.5 w-full rounded-2xl border border-slate-200 bg-slate-50/50 px-3.5 py-2.5 text-sm font-semibold text-slate-900 focus:bg-white focus:border-blue-500 focus:outline-none"
                    type="date"
                    value={editForm.endDate}
                    onChange={(e) => setEditForm({ ...editForm, endDate: e.target.value })}
                    required
                  />
                </label>
              </div>

              <label className="flex items-center gap-2 cursor-pointer pt-1">
                <input
                  type="checkbox"
                  className="rounded accent-blue-600"
                  checked={editForm.isCurrent}
                  onChange={(e) => setEditForm({ ...editForm, isCurrent: e.target.checked })}
                />
                <span className="text-xs font-semibold text-slate-700">Set as Current Active Academic Year</span>
              </label>
            </div>

            {formError ? <p className="text-xs font-semibold text-rose-600">{formError}</p> : null}

            <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
              <button
                type="button"
                className="rounded-2xl border border-slate-200 px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                onClick={() => setEditYear(null)}
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="rounded-2xl bg-blue-600 px-5 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-blue-500 disabled:opacity-50"
              >
                {saving ? "Saving..." : "Save Changes"}
              </button>
            </div>
          </form>
        </div>
      ) : null}

      {/* Delete Academic Year Confirmation Modal */}
      <ConfirmModal
        isOpen={Boolean(deleteYear)}
        onClose={() => setDeleteYear(null)}
        onConfirm={confirmDeleteYear}
        title="Delete Academic Year"
        targetName={deleteYear?.name}
        targetType="Academic Year"
        description={`Deleting academic year (${deleteYear?.name}) will permanently remove all associated classes, sections, student enrollments, exam records, and teacher assignments. This action cannot be undone.`}
        confirmText="Yes, Delete Academic Year"
        cancelText="Cancel"
        isDestructive={true}
        requireKeyword="DELETE"
      />
    </div>
  );
}

export function AcademicYearPage() {
  const { academicYearId } = useParams();
  const [year, setYear] = useState<YearDetail | null>(null);
  const [level, setLevel] = useState("");
  const [showCreate, setShowCreate] = useState(false);
  const [error, setError] = useState("");

  async function load() {
    const detail = await api<YearDetail>(`/api/v1/academic-years/${academicYearId}`);
    setYear(detail);
    const taken = new Set(detail.classes.map((item) => item.level));
    const open = detail.levels.filter((item) => !taken.has(item.code));
    setLevel((current) => (open.some((item) => item.code === current) ? current : open[0]?.code ?? ""));
  }

  useEffect(() => {
    load().catch((caught: unknown) => setError(caught instanceof Error ? caught.message : "Could not load this year."));
  }, [academicYearId]);

  async function addClass(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    try {
      await api(`/api/v1/academic-years/${academicYearId}/classes`, {
        method: "POST",
        body: JSON.stringify({ level }),
      });
      setShowCreate(false);
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not add the class.");
    }
  }

  const remainingLevels = (year?.levels ?? []).filter((item) => !year?.classes.some((group) => group.level === item.code));

  const bands = useMemo(() => {
    const groups = new Map<string, YearDetail["classes"]>();
    for (const item of year?.classes ?? []) {
      const list = groups.get(item.band) ?? [];
      list.push(item);
      groups.set(item.band, list);
    }
    return [...groups.entries()];
  }, [year]);

  if (!year && !error) return <p className="text-slate-500">Loading year...</p>;

  return (
    <div className="space-y-6">
      {/* Top Header Card */}
      <div className="rounded-3xl border border-slate-100 bg-white p-6 sm:p-7 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <Link
              to="/school/academic-years"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-blue-600 transition mb-2"
            >
              <ArrowLeft className="h-3.5 w-3.5" /> Back to Academic Years
            </Link>
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-blue-50 px-2.5 py-0.5 text-xs font-semibold text-blue-600">
                <GraduationCap className="h-3.5 w-3.5" />
                Classes & Forms
              </span>
              {year?.isCurrent && (
                <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-bold text-emerald-600">
                  Current Year
                </span>
              )}
            </div>
            <h2 className="mt-2 text-2xl sm:text-3xl font-black tracking-tight text-slate-900">
              Classes & Forms · {year?.name}
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              Select a class or form to manage its sections, enrollments, and teacher assignments.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Link
              to="/school/exams"
              className="inline-flex items-center gap-2 rounded-xl border border-slate-200/90 bg-white px-4 py-2.5 text-xs font-bold text-slate-700 shadow-2xs hover:bg-slate-50 transition"
            >
              <Award className="h-4 w-4 text-blue-600" />
              <span>Exams Setup</span>
            </Link>
            <button
              type="button"
              disabled={!remainingLevels.length}
              className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-5 py-2.5 text-xs font-bold text-white shadow-2xs hover:bg-blue-500 disabled:opacity-50 transition"
              onClick={() => setShowCreate((current) => !current)}
            >
              <Plus className="h-4 w-4" />
              {showCreate ? "Close Form" : "Create Class / Form"}
            </button>
          </div>
        </div>

        {/* 4 Clean Metric Cards */}
        <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4 border-t border-slate-100 pt-5">
          <div className="rounded-2xl border border-slate-200/80 bg-slate-50/50 p-3.5 sm:p-4 hover:bg-white hover:shadow-xs transition">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-500">Total Classes</span>
              <span className="grid h-8 w-8 place-items-center rounded-xl bg-blue-50 text-blue-600 ring-1 ring-blue-100/60">
                <GraduationCap className="h-4 w-4" />
              </span>
            </div>
            <div className="mt-2 text-2xl font-bold tracking-tight text-slate-900">{year?.classes.length ?? 0}</div>
          </div>

          <div className="rounded-2xl border border-slate-200/80 bg-slate-50/50 p-3.5 sm:p-4 hover:bg-white hover:shadow-xs transition">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-500">Total Sections</span>
              <span className="grid h-8 w-8 place-items-center rounded-xl bg-purple-50 text-purple-600 ring-1 ring-purple-100/60">
                <Layers className="h-4 w-4" />
              </span>
            </div>
            <div className="mt-2 text-2xl font-bold tracking-tight text-purple-700">
              {(year?.classes ?? []).reduce((sum, item) => sum + item.sectionCount, 0)}
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200/80 bg-slate-50/50 p-3.5 sm:p-4 hover:bg-white hover:shadow-xs transition">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-500">Enrolled Students</span>
              <span className="grid h-8 w-8 place-items-center rounded-xl bg-emerald-50 text-emerald-600 ring-1 ring-emerald-100/60">
                <Users className="h-4 w-4" />
              </span>
            </div>
            <div className="mt-2 text-2xl font-bold tracking-tight text-emerald-700">
              {(year?.classes ?? []).reduce((sum, item) => sum + (item.studentCount || 0), 0)}
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200/80 bg-slate-50/50 p-3.5 sm:p-4 hover:bg-white hover:shadow-xs transition">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-500">Available Levels</span>
              <span className="grid h-8 w-8 place-items-center rounded-xl bg-amber-50 text-amber-600 ring-1 ring-amber-100/60">
                <BookOpen className="h-4 w-4" />
              </span>
            </div>
            <div className="mt-2 text-2xl font-bold tracking-tight text-amber-700">{remainingLevels.length}</div>
          </div>
        </div>
      </div>

      {/* Create Class Form */}
      {showCreate && remainingLevels.length ? (
        <form onSubmit={addClass} className="rounded-3xl border border-blue-100 bg-white p-6 shadow-sm animate-in fade-in duration-200">
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <Plus className="h-4 w-4 text-blue-600" /> Create New Class / Form
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">Select a curriculum level to activate for this academic year.</p>

          <div className="mt-4 flex flex-wrap items-center gap-3">
            <label className="text-xs font-semibold text-slate-700 min-w-[260px] flex-1">
              Class / Form Level *
              <select
                className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3.5 py-2.5 text-sm font-medium text-slate-900 focus:bg-white focus:border-blue-500 focus:outline-none"
                value={level}
                onChange={(event) => setLevel(event.target.value)}
              >
                {remainingLevels.map((item) => (
                  <option key={item.code} value={item.code}>
                    {item.label}
                  </option>
                ))}
              </select>
            </label>

            <div className="flex items-center gap-2 self-end">
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                className="rounded-xl border border-slate-200 px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-xl bg-blue-600 px-5 py-2.5 text-xs font-semibold text-white shadow-sm hover:bg-blue-500"
              >
                Create Class
              </button>
            </div>
          </div>
        </form>
      ) : null}

      {error ? (
        <div className="flex items-center gap-2 rounded-2xl bg-rose-50 border border-rose-200 p-4 text-sm font-medium text-rose-700">
          <AlertCircle className="h-5 w-5 shrink-0" />
          {error}
        </div>
      ) : null}

      {/* Classes by Band */}
      <div className="space-y-6">
        {bands.map(([band, classes]) => (
          <div key={band} className="rounded-3xl border border-slate-100 bg-white p-6 shadow-sm">
            <div className="flex items-center justify-between mb-5">
              <div className="flex items-center gap-2.5">
                <span className="grid h-8 w-8 place-items-center rounded-xl bg-blue-50 text-blue-600">
                  <School className="h-4 w-4" />
                </span>
                <h3 className="text-base font-bold text-slate-900">{band} Classes</h3>
              </div>
              <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-600">
                {classes.length} {classes.length === 1 ? "Class" : "Classes"}
              </span>
            </div>

            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {classes.map((item) => (
                <Link
                  key={item.id}
                  to={`/school/classes/${item.id}`}
                  className="group flex flex-col justify-between rounded-2xl border border-slate-200/90 bg-white p-4 sm:p-5 shadow-xs hover:border-blue-300 hover:shadow-md hover:-translate-y-0.5 transition-all duration-200"
                >
                  <div className="space-y-3.5">
                    {/* Header: Class Badge, Name & Sections Count */}
                    <div className="flex items-start justify-between gap-2.5">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-blue-600 to-indigo-600 text-white font-extrabold text-sm shadow-sm group-hover:scale-105 transition">
                          {item.label.split(" ")[0]?.[0] || "C"}
                          {item.label.split(" ")[1] ?? ""}
                        </div>
                        <div className="min-w-0">
                          <h4 className="text-base font-bold text-slate-900 group-hover:text-blue-600 transition truncate">
                            {item.label}
                          </h4>
                          <p className="text-xs text-slate-400 font-medium">{band} Curriculum</p>
                        </div>
                      </div>
                      <span className="shrink-0 rounded-full bg-blue-50 px-2.5 py-0.5 text-xs font-bold text-blue-700 ring-1 ring-blue-100">
                        {item.sectionCount} {item.sectionCount === 1 ? "Section" : "Sections"}
                      </span>
                    </div>

                    {/* Stats Chips */}
                    <div className="grid grid-cols-2 gap-2 text-xs font-semibold">
                      <div className="flex items-center gap-1.5 rounded-xl bg-slate-50 px-2.5 py-1.5 text-slate-700 border border-slate-100">
                        <Users className="h-3.5 w-3.5 text-blue-600 shrink-0" />
                        <span>{item.studentCount || 0} Students</span>
                      </div>
                      <div className="flex items-center gap-1.5 rounded-xl bg-slate-50 px-2.5 py-1.5 text-slate-700 border border-slate-100">
                        <BookOpen className="h-3.5 w-3.5 text-indigo-600 shrink-0" />
                        <span>{item.subjects?.length ?? 0} Subjects</span>
                      </div>
                    </div>
                  </div>

                  {/* Footer */}
                  <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-xs font-bold text-blue-600 group-hover:translate-x-0.5 transition">
                    <span>Manage Sections</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </div>
                </Link>
              ))}
            </div>
          </div>
        ))}

        {!bands.length && (
          <div className="rounded-3xl border border-dashed border-slate-200 bg-white py-12 text-center text-slate-400">
            <GraduationCap className="mx-auto h-8 w-8 text-slate-300" />
            <p className="mt-2 text-sm font-semibold text-slate-600">No classes created for this academic year yet.</p>
            <p className="text-xs text-slate-400 mt-0.5">Click the "Create Class / Form" button above to get started.</p>
          </div>
        )}
      </div>
    </div>
  );
}

export function ClassGroupPage() {
  const { classGroupId } = useParams();
  const [data, setData] = useState<ClassDetail | null>(null);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [selectedSubjectIds, setSelectedSubjectIds] = useState<string[]>([]);
  const [newSubject, setNewSubject] = useState("");
  const [error, setError] = useState("");
  const [sectionName, setSectionName] = useState("");
  const [showAdd, setShowAdd] = useState(false);
  const [showSubjects, setShowSubjects] = useState(false);
  const [sectionTermsScope, setSectionTermsScope] = useState<"BOTH_TERMS" | "TERM_1_ONLY" | "TERM_2_ONLY">("BOTH_TERMS");
  const [editSection, setEditSection] = useState<{ id: string; name: string } | null>(null);
  const [deleteSection, setDeleteSection] = useState<{ id: string; name: string } | null>(null);
  const [editSectionName, setEditSectionName] = useState("");
  const [editSubjectIds, setEditSubjectIds] = useState<string[]>([]);
  const [savingSection, setSavingSection] = useState(false);

  async function load() {
    const [detail, subjectList] = await Promise.all([
      api<ClassDetail>(`/api/v1/class-groups/${classGroupId}`),
      api<Subject[]>("/api/v1/subjects"),
    ]);
    setData(detail);
    setSubjects(subjectList);
  }

  useEffect(() => {
    load().catch((caught: unknown) => setError(caught instanceof Error ? caught.message : "Could not load class."));
  }, [classGroupId]);

  async function handleUpdateSection(e: React.FormEvent) {
    e.preventDefault();
    if (!editSection) return;
    setSavingSection(true);
    setError("");
    try {
      await api(`/api/v1/sections/${editSection.id}`, {
        method: "PATCH",
        body: JSON.stringify({ name: editSectionName, subjectIds: editSubjectIds }),
      });
      setEditSection(null);
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not update section.");
    } finally {
      setSavingSection(false);
    }
  }

  async function handleDeleteSection() {
    if (!deleteSection) return;
    setError("");
    try {
      await api(`/api/v1/sections/${deleteSection.id}`, { method: "DELETE" });
      setDeleteSection(null);
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not delete section.");
    }
  }

  async function addSection(event: React.FormEvent) {
    event.preventDefault();
    if (!data) return;
    setError("");
    try {
      await api(`/api/v1/class-groups/${data.id}/sections`, {
        method: "POST",
        body: JSON.stringify({
          name: sectionName,
          subjectIds: selectedSubjectIds,
          termsScope: sectionTermsScope,
        }),
      });
      setSectionName("");
      setSelectedSubjectIds([]);
      setNewSubject("");
      setShowSubjects(false);
      setShowAdd(false);
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not add section.");
    }
  }

  async function createSubject() {
    const name = newSubject.trim();
    if (name.length < 2) {
      setError("Enter a subject name.");
      return;
    }
    setError("");
    try {
      const created = await api<Subject>("/api/v1/subjects", { method: "POST", body: JSON.stringify({ name }) });
      setSubjects((current) => [...current, created].sort((a, b) => a.name.localeCompare(b.name)));
      setSelectedSubjectIds((current) => current.includes(created.id) ? current : [...current, created.id]);
      setNewSubject("");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not create the subject.");
    }
  }

  if (error && !data) return <p className="text-red-600">{error}</p>;
  if (!data) return <p className="text-slate-500">Loading class...</p>;

  const totalStudents = data.sections.reduce((sum, s) => sum + s.studentCount, 0);

  return (
    <div className="space-y-6">
      {/* Header Card */}
      <div className="rounded-3xl border border-slate-100 bg-white p-6 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-2">
            <Link
              to={`/school/academic-years/${data.academicYear.id}`}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-blue-600 transition"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Back to {data.academicYear.name} Classes</span>
            </Link>
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="text-2xl font-bold tracking-tight text-slate-900">
                Class {data.label} · Sections
              </h1>
              <span className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-2.5 py-0.5 text-xs font-semibold text-blue-700">
                <School className="h-3 w-3" />
                {data.academicYear.name}
              </span>
              {data.band ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-600">
                  {data.band}
                </span>
              ) : null}
            </div>
            <p className="text-sm text-slate-500">
              Manage sections, curriculum subjects, and student cohorts for {data.label}.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Link
              to="/school/exams"
              className="inline-flex items-center gap-1.5 rounded-2xl border border-slate-200/90 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 shadow-2xs hover:bg-slate-50 transition"
            >
              <Award className="h-4 w-4 text-blue-600" />
              <span>Exams Setup</span>
            </Link>
            <button
              type="button"
              onClick={() => setShowAdd((current) => !current)}
              className="inline-flex items-center gap-2 rounded-2xl bg-blue-600 px-4 py-2.5 text-xs font-bold text-white shadow-2xs hover:bg-blue-500 transition"
            >
              <Plus className="h-4 w-4" />
              <span>Add Section</span>
            </button>
          </div>
        </div>

        {/* 3 Metrics Cards */}
        <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-3 border-t border-slate-100 pt-5">
          <div className="rounded-2xl border border-slate-200/80 bg-slate-50/50 p-3.5 sm:p-4 hover:bg-white hover:shadow-xs transition">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-500">Active Sections</span>
              <span className="grid h-8 w-8 place-items-center rounded-xl bg-blue-50 text-blue-600 ring-1 ring-blue-100/60">
                <Layers className="h-4 w-4" />
              </span>
            </div>
            <div className="mt-2 text-2xl font-bold tracking-tight text-slate-900">{data.sections.length}</div>
          </div>

          <div className="rounded-2xl border border-slate-200/80 bg-slate-50/50 p-3.5 sm:p-4 hover:bg-white hover:shadow-xs transition">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-500">Enrolled Students</span>
              <span className="grid h-8 w-8 place-items-center rounded-xl bg-emerald-50 text-emerald-600 ring-1 ring-emerald-100/60">
                <Users className="h-4 w-4" />
              </span>
            </div>
            <div className="mt-2 text-2xl font-bold tracking-tight text-emerald-700">{totalStudents}</div>
          </div>

          <div className="rounded-2xl border border-slate-200/80 bg-slate-50/50 p-3.5 sm:p-4 hover:bg-white hover:shadow-xs transition">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-500">Assigned Subjects</span>
              <span className="grid h-8 w-8 place-items-center rounded-xl bg-purple-50 text-purple-600 ring-1 ring-purple-100/60">
                <BookOpen className="h-4 w-4" />
              </span>
            </div>
            <div className="mt-2 text-2xl font-bold tracking-tight text-purple-700">{data.subjects.length}</div>
          </div>
        </div>
      </div>

      {/* Automatic Class Fee Overview */}
      <ClassFeeOverviewCard classGroupId={data.id} />

      {/* Add Section Form Modal/Card */}
      {showAdd ? (
        <form
          onSubmit={addSection}
          className="rounded-3xl border border-blue-200/80 bg-white p-6 shadow-sm space-y-4"
        >
          <div className="flex items-center justify-between pb-3 border-b border-slate-100">
            <div className="flex items-center gap-2.5">
              <span className="grid h-8 w-8 place-items-center rounded-xl bg-blue-50 text-blue-600">
                <Plus className="h-4 w-4" />
              </span>
              <div>
                <h3 className="text-base font-bold text-slate-900">Add New Section to {data.label}</h3>
                <p className="text-xs text-slate-500">Specify section identifier and assign subjects</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setShowAdd(false)}
              className="text-slate-400 hover:text-slate-600"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block text-sm font-semibold text-slate-700">
              Section Name / Letter
              <input
                className="mt-1.5 block w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3.5 py-2.5 text-sm font-semibold text-slate-900 focus:bg-white focus:border-blue-500 focus:outline-none"
                placeholder="e.g. A, B, Green, or North"
                value={sectionName}
                onChange={(event) => setSectionName(event.target.value)}
                required
              />
            </label>
            <div className="flex items-end">
              <button
                type="button"
                onClick={() => setShowSubjects((current) => !current)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
              >
                <BookOpen className="h-3.5 w-3.5 text-slate-500" />
                {showSubjects ? "Hide Subject Assignment" : `Assign Subjects (${selectedSubjectIds.length} selected)`}
              </button>
            </div>
          </div>

          {showSubjects ? (
            <div className="rounded-2xl border border-slate-100 bg-slate-50/60 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <p className="text-xs font-bold uppercase tracking-wider text-slate-600">Select Subjects to Include</p>
                {selectedSubjectIds.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setSelectedSubjectIds([])}
                    className="text-xs font-semibold text-rose-600 hover:underline"
                  >
                    Clear selection
                  </button>
                )}
              </div>

              {/* Term Selection */}
              <div className="rounded-xl border border-blue-100 bg-blue-50/40 p-2.5">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-600 block mb-1.5">
                  Assign to Term:
                </span>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => setSectionTermsScope("BOTH_TERMS")}
                    className={`px-3 py-1.5 rounded-xl border text-xs font-semibold transition ${sectionTermsScope === "BOTH_TERMS"
                      ? "border-emerald-500 bg-white text-emerald-900 ring-1 ring-emerald-500 shadow-xs"
                      : "border-slate-200 bg-white/70 text-slate-700 hover:bg-white"
                      }`}
                  >
                    Both Terms
                  </button>
                  <button
                    type="button"
                    onClick={() => setSectionTermsScope("TERM_1_ONLY")}
                    className={`px-3 py-1.5 rounded-xl border text-xs font-semibold transition ${sectionTermsScope === "TERM_1_ONLY"
                      ? "border-sky-500 bg-white text-sky-900 ring-1 ring-sky-500 shadow-xs"
                      : "border-slate-200 bg-white/70 text-slate-700 hover:bg-white"
                      }`}
                  >
                    Term 1 Only
                  </button>
                  <button
                    type="button"
                    onClick={() => setSectionTermsScope("TERM_2_ONLY")}
                    className={`px-3 py-1.5 rounded-xl border text-xs font-semibold transition ${sectionTermsScope === "TERM_2_ONLY"
                      ? "border-purple-500 bg-white text-purple-900 ring-1 ring-purple-500 shadow-xs"
                      : "border-slate-200 bg-white/70 text-slate-700 hover:bg-white"
                      }`}
                  >
                    Term 2 Only
                  </button>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                {subjects.map((subject) => {
                  const isChecked = selectedSubjectIds.includes(subject.id);
                  return (
                    <label
                      key={subject.id}
                      className={`inline-flex items-center gap-2 cursor-pointer rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${isChecked
                        ? "border-blue-500 bg-blue-50 text-blue-700 shadow-sm"
                        : "border-slate-200 bg-white text-slate-700 hover:border-slate-300"
                        }`}
                    >
                      <input
                        type="checkbox"
                        className="rounded accent-blue-600"
                        checked={isChecked}
                        onChange={() =>
                          setSelectedSubjectIds((curr) =>
                            curr.includes(subject.id) ? curr.filter((id) => id !== subject.id) : [...curr, subject.id]
                          )
                        }
                      />
                      <span>{subject.name}</span>
                    </label>
                  );
                })}
              </div>

              <div className="pt-2 flex flex-wrap items-center gap-2">
                <input
                  className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-800 placeholder-slate-400 focus:border-blue-500 focus:outline-none"
                  placeholder="Or create new subject..."
                  value={newSubject}
                  onChange={(e) => setNewSubject(e.target.value)}
                />
                <button
                  type="button"
                  onClick={() => void createSubject()}
                  className="rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
                >
                  + Add & Assign
                </button>
              </div>
            </div>
          ) : null}

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setShowAdd(false)}
              className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded-xl bg-blue-600 px-5 py-2 text-xs font-semibold text-white shadow-sm hover:bg-blue-500"
            >
              Save Section
            </button>
          </div>
        </form>
      ) : null}

      {error ? (
        <div className="flex items-center gap-2 rounded-2xl bg-rose-50 border border-rose-200 p-4 text-sm font-medium text-rose-700">
          <AlertCircle className="h-5 w-5 shrink-0" />
          {error}
        </div>
      ) : null}

      {/* Sections Grid */}
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="grid h-7 w-7 place-items-center rounded-lg bg-blue-50 text-blue-600">
              <Layers className="h-3.5 w-3.5" />
            </span>
            <h2 className="text-base font-bold text-slate-900">Sections in {data.label}</h2>
          </div>
          <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-600">
            {data.sections.length} {data.sections.length === 1 ? "Section" : "Sections"}
          </span>
        </div>

        {data.sections.length ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {data.sections.map((section) => (
              <div
                key={section.id}
                className="group flex flex-col justify-between rounded-2xl border border-slate-200/90 bg-white p-4 sm:p-5 shadow-xs hover:border-blue-300 hover:shadow-md hover:-translate-y-0.5 transition-all duration-200"
              >
                <div className="space-y-3.5">
                  {/* Header: Section Letter Avatar, Name, Class & Actions */}
                  <div className="flex items-start justify-between gap-2.5">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-blue-600 to-indigo-600 text-white font-extrabold text-base shadow-sm group-hover:scale-105 transition">
                        {section.name}
                      </div>
                      <div className="min-w-0">
                        <Link to={`/school/sections/${section.id}`} className="block group-hover:text-blue-600 transition">
                          <h3 className="text-base font-bold text-slate-900 truncate">
                            Section {section.name}
                          </h3>
                          <p className="text-xs text-slate-400 font-medium">Class {data.label}</p>
                        </Link>
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        title="Edit Section"
                        onClick={() => {
                          setEditSection({ id: section.id, name: section.name });
                          setEditSectionName(section.name);
                          setEditSubjectIds([]);
                        }}
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-blue-50 hover:text-blue-600 transition"
                      >
                        <Edit2 className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        title="Delete Section"
                        onClick={() => {
                          setDeleteSection({ id: section.id, name: section.name });
                        }}
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 transition"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Stats Chips */}
                  <div className="grid grid-cols-2 gap-2 text-xs font-semibold">
                    <div className="flex items-center gap-1.5 rounded-xl bg-slate-50 px-2.5 py-1.5 text-slate-700 border border-slate-100">
                      <Users className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                      <span>{section.studentCount} {section.studentCount === 1 ? "Student" : "Students"}</span>
                    </div>
                    <div className="flex items-center gap-1.5 rounded-xl bg-slate-50 px-2.5 py-1.5 text-slate-700 border border-slate-100">
                      <BookOpen className="h-3.5 w-3.5 text-blue-600 shrink-0" />
                      <span>{data.subjects.length} Subjects</span>
                    </div>
                  </div>
                </div>

                {/* Footer */}
                <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-xs font-bold text-blue-600">
                  <Link
                    to={`/school/sections/${section.id}`}
                    className="inline-flex items-center gap-1.5 group-hover:translate-x-0.5 transition"
                  >
                    <span>Open Section Roster</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="rounded-3xl border border-dashed border-slate-200 bg-white py-12 text-center text-slate-400">
            <Layers className="mx-auto h-8 w-8 text-slate-300" />
            <p className="mt-2 text-sm font-semibold text-slate-600">No sections created for this class yet.</p>
            <p className="text-xs text-slate-400 mt-0.5">Click "Add Section" above to add Section A, B, etc.</p>
          </div>
        )}
      </div>

      {/* Edit Section Modal */}
      {editSection ? (
        <div className="fixed inset-0 z-50 grid place-items-center bg-slate-900/40 backdrop-blur-sm p-4" onClick={() => setEditSection(null)}>
          <form
            onSubmit={handleUpdateSection}
            className="w-full max-w-lg rounded-3xl bg-white p-6 sm:p-7 shadow-xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <div>
                <h3 className="text-lg font-bold text-slate-900">Edit Section {editSection.name}</h3>
                <p className="text-xs text-slate-500">Update section name or curriculum subjects</p>
              </div>
              <button type="button" onClick={() => setEditSection(null)} className="text-slate-400 hover:text-slate-600">
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-4">
              <label className="block text-xs font-bold text-slate-700">
                Section Name / Letter *
                <input
                  className="mt-1.5 w-full rounded-2xl border border-slate-200 bg-slate-50/50 px-3.5 py-2.5 text-sm font-semibold text-slate-900 focus:bg-white focus:border-blue-500 focus:outline-none"
                  value={editSectionName}
                  onChange={(e) => setEditSectionName(e.target.value)}
                  placeholder="e.g. A, B, East, West..."
                  required
                />
              </label>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-2">
                  Update Assigned Subjects (optional)
                </label>
                <div className="max-h-40 overflow-y-auto rounded-2xl border border-slate-100 bg-slate-50/50 p-2.5 flex flex-wrap gap-1.5">
                  {subjects.map((sub) => {
                    const active = editSubjectIds.includes(sub.id);
                    return (
                      <button
                        key={sub.id}
                        type="button"
                        onClick={() =>
                          setEditSubjectIds((curr) =>
                            curr.includes(sub.id) ? curr.filter((id) => id !== sub.id) : [...curr, sub.id]
                          )
                        }
                        className={`rounded-xl px-2.5 py-1 text-xs font-semibold transition ${active
                          ? "bg-blue-600 text-white shadow-sm"
                          : "bg-white text-slate-700 border border-slate-200 hover:border-slate-300"
                          }`}
                      >
                        {sub.name}
                      </button>
                    );
                  })}
                  {!subjects.length && <p className="text-xs text-slate-400 p-1">No subjects available.</p>}
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
              <button
                type="button"
                className="rounded-2xl border border-slate-200 px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                onClick={() => setEditSection(null)}
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingSection}
                className="rounded-2xl bg-blue-600 px-5 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-blue-500 disabled:opacity-50"
              >
                {savingSection ? "Saving..." : "Save Changes"}
              </button>
            </div>
          </form>
        </div>
      ) : null}

      {/* Delete Section ConfirmModal */}
      <ConfirmModal
        isOpen={Boolean(deleteSection)}
        onClose={() => setDeleteSection(null)}
        onConfirm={handleDeleteSection}
        title="Delete Section"
        targetName={`Section ${deleteSection?.name}`}
        targetType="Class Section"
        description={`Deleting Section ${deleteSection?.name} will permanently remove all student enrollments, attendance records, teacher assignments, and exam results in this section. This action cannot be undone.`}
        confirmText="Yes, Delete Section"
        cancelText="Cancel"
        isDestructive={true}
        requireKeyword="DELETE"
      />
    </div>
  );
}

export function SectionPage() {
  const { sectionId } = useParams();
  const [data, setData] = useState<SectionDetail | null>(null);
  const [error, setError] = useState("");
  const [tab, setTab] = useState<"students" | "fees" | "teachers" | "subjects" | "exams" | "achievers" | "attendance" | "timetable">("students");
  const [studentSearch, setStudentSearch] = useState("");
  const [studentStatusFilter, setStudentStatusFilter] = useState<"ACTIVE" | "TRANSFERRED_OUT" | "ALL">("ACTIVE");
  const [showSubjectAssign, setShowSubjectAssign] = useState(false);
  const [selectedSubjectIds, setSelectedSubjectIds] = useState<string[]>([]);
  const [assignTermsScope, setAssignTermsScope] = useState<"BOTH_TERMS" | "TERM_1_ONLY" | "TERM_2_ONLY">("BOTH_TERMS");
  const [subjectMaxMarksMap, setSubjectMaxMarksMap] = useState<Record<string, number>>({});
  const [subjectTermsScopeMap, setSubjectTermsScopeMap] = useState<Record<string, "BOTH_TERMS" | "TERM_1_ONLY" | "TERM_2_ONLY">>({});
  const [updatingSubjectTermId, setUpdatingSubjectTermId] = useState<string | null>(null);
  const [updatingSubjectMaxId, setUpdatingSubjectMaxId] = useState<string | null>(null);
  const [deletingSubjectId, setDeletingSubjectId] = useState<string | null>(null);
  const [subjectToRemove, setSubjectToRemove] = useState<{ id: string; name: string; code: string } | null>(null);
  const [savingSubjects, setSavingSubjects] = useState(false);
  const [teachers, setTeachers] = useState<Array<{ id: string; name: string; publicId: string }>>([]);
  const [teacherMode, setTeacherMode] = useState<"existing" | "new">("existing");
  const [teacherId, setTeacherId] = useState("");
  const [teacherSubjectIds, setTeacherSubjectIds] = useState<string[]>([]);
  const [newTeacher, setNewTeacher] = useState({ firstName: "", lastName: "", email: "", phone: "", qualification: "" });
  const [savingTeacher, setSavingTeacher] = useState(false);
  const [selectedStudentForMarks, setSelectedStudentForMarks] = useState<StudentResultRecord | null>(null);
  const [resultsSearch, setResultsSearch] = useState("");
  const [broadsheetTerm, setBroadsheetTerm] = useState<"TERM_1" | "TERM_2">("TERM_1");
  const [isEditingMatrix, setIsEditingMatrix] = useState(false);
  const [matrixValues, setMatrixValues] = useState<Record<string, Record<string, { marks: number | null; isAbsent: boolean }>>>({});
  const [matrixSaving, setMatrixSaving] = useState(false);
  const [matrixSuccess, setMatrixSuccess] = useState("");
  const [matrixError, setMatrixError] = useState("");
  const [editingMarksStudent, setEditingMarksStudent] = useState<StudentResultRecord | null>(null);
  const [editingTerm, setEditingTerm] = useState<"TERM_1" | "TERM_2">("TERM_1");
  const [editValues, setEditValues] = useState<Record<string, { marks: number | null; isAbsent: boolean }>>({});
  const [savingMarks, setSavingMarks] = useState(false);
  const [marksError, setMarksError] = useState("");
  const [marksSuccess, setMarksSuccess] = useState("");

  const matrixSubjects = useMemo(() => {
    if (!data) return [];
    const list: Array<{ id: string; name: string; code?: string; maxMarks: number }> = [];
    const seen = new Set<string>();
    const sectionCurriculumIds = new Set((data.subjects ?? []).map((s) => s.id));

    const exam = (data.examinations ?? []).find((e) => e.term === broadsheetTerm);
    if (exam && exam.subjects) {
      for (const sub of exam.subjects) {
        if (!seen.has(sub.id) && sectionCurriculumIds.has(sub.id)) {
          seen.add(sub.id);
          list.push({ id: sub.id, name: sub.name, code: sub.code, maxMarks: sub.maxMarks || 100 });
        }
      }
    }

    for (const res of data.studentResults ?? []) {
      const termSubList = broadsheetTerm === "TERM_1" ? res.term1.subjects : res.term2.subjects;
      for (const s of termSubList) {
        if (s.subjectId && !seen.has(s.subjectId) && sectionCurriculumIds.has(s.subjectId)) {
          seen.add(s.subjectId);
          list.push({ id: s.subjectId, name: s.name, maxMarks: s.maxMarks || 100 });
        }
      }
    }

    for (const sub of data.subjects ?? []) {
      const isTermMatch = broadsheetTerm === "TERM_1" ? sub.inTerm1 !== false : sub.inTerm2 !== false;
      if (isTermMatch && !seen.has(sub.id)) {
        seen.add(sub.id);
        list.push({ id: sub.id, name: sub.name, code: sub.code, maxMarks: 100 });
      }
    }

    return list;
  }, [data, broadsheetTerm]);

  function startMatrixEdit(termToEdit: "TERM_1" | "TERM_2" = broadsheetTerm) {
    if (!data?.studentResults) return;
    setMatrixError("");
    setMatrixSuccess("");
    const initial: Record<string, Record<string, { marks: number | null; isAbsent: boolean }>> = {};
    for (const res of data.studentResults) {
      const termObj = termToEdit === "TERM_1" ? res.term1 : res.term2;
      initial[res.enrollmentId] = {};
      for (const s of termObj.subjects) {
        if (s.subjectId) {
          initial[res.enrollmentId][s.subjectId] = { marks: s.marks, isAbsent: s.absent };
        }
      }
      for (const sub of matrixSubjects) {
        if (!initial[res.enrollmentId][sub.id]) {
          initial[res.enrollmentId][sub.id] = { marks: null, isAbsent: false };
        }
      }
    }
    setMatrixValues(initial);
    setIsEditingMatrix(true);
  }

  function handleMatrixCellChange(enrollmentId: string, subjectId: string, rawVal: string, maxMarks = 100, subjectName = "subject") {
    const cap = Math.min(100, Math.max(1, maxMarks || 100));
    if (rawVal.trim() === "") {
      setMatrixError("");
      setMatrixValues((prev) => ({
        ...prev,
        [enrollmentId]: { ...(prev[enrollmentId] || {}), [subjectId]: { marks: null, isAbsent: false } },
      }));
      return;
    }
    const parsed = parseFloat(rawVal);
    if (isNaN(parsed) || parsed < 0 || parsed > cap) {
      setMatrixError(`Marks for ${subjectName} must be between 0 and ${cap}.`);
      return;
    }
    const rounded = Math.round(parsed * 100) / 100;
    setMatrixError("");
    setMatrixValues((prev) => ({
      ...prev,
      [enrollmentId]: { ...(prev[enrollmentId] || {}), [subjectId]: { marks: rounded, isAbsent: false } },
    }));
  }

  async function handleSaveMatrix() {
    if (!data || !sectionId) return;
    const maxBySubId = new Map(matrixSubjects.map((s) => [s.id, { max: Math.min(100, Math.max(1, s.maxMarks || 100)), name: s.name }]));
    for (const subMap of Object.values(matrixValues)) {
      for (const [subjectId, val] of Object.entries(subMap)) {
        if (!val.isAbsent && val.marks !== null) {
          const info = maxBySubId.get(subjectId);
          const cap = info?.max ?? 100;
          if (val.marks < 0 || val.marks > cap) {
            setMatrixError(`Marks for ${info?.name ?? "subject"} must be between 0 and ${cap}.`);
            return;
          }
        }
      }
    }
    setMatrixSaving(true);
    setMatrixError("");
    setMatrixSuccess("");
    try {
      const records = Object.entries(matrixValues).map(([enrollmentId, subMap]) => ({
        enrollmentId,
        marks: Object.entries(subMap).map(([subjectId, val]) => ({
          subjectId,
          marks: val.isAbsent ? null : val.marks,
          isAbsent: Boolean(val.isAbsent),
        })),
      }));

      await api(`/api/v1/sections/${sectionId}/bulk-student-marks`, {
        method: "POST",
        body: JSON.stringify({
          term: broadsheetTerm,
          records,
        }),
      });

      setMatrixSuccess(`Successfully updated all marks for ${broadsheetTerm === "TERM_1" ? "Term 1" : "Term 2"}!`);
      setIsEditingMatrix(false);
      await loadSection();
    } catch (caught) {
      setMatrixError(caught instanceof Error ? caught.message : "Failed to save marks.");
    } finally {
      setMatrixSaving(false);
    }
  }

  function cancelMatrixEdit() {
    setIsEditingMatrix(false);
    setMatrixValues({});
    setMatrixError("");
  }

  function startEditingMarks(student: StudentResultRecord, term: "TERM_1" | "TERM_2") {
    setEditingMarksStudent(student);
    setEditingTerm(term);
    setMarksError("");
    setMarksSuccess("");
    const termObj = term === "TERM_1" ? student.term1 : student.term2;
    const initial: Record<string, { marks: number | null; isAbsent: boolean }> = {};
    for (const s of termObj.subjects) {
      if (s.subjectId) {
        initial[s.subjectId] = { marks: s.marks, isAbsent: s.absent };
      }
    }
    setEditValues(initial);
  }

  async function handleSaveMarks() {
    if (!editingMarksStudent) return;
    const termObj = editingTerm === "TERM_1" ? editingMarksStudent.term1 : editingMarksStudent.term2;
    for (const s of termObj.subjects) {
      if (!s.subjectId) continue;
      const val = editValues[s.subjectId];
      const isAbsent = Boolean(val?.isAbsent);
      const m = isAbsent ? null : (val?.marks !== undefined ? val.marks : s.marks);
      const cap = Math.min(100, Math.max(1, s.maxMarks || 100));
      if (!isAbsent && m !== null && (m < 0 || m > cap)) {
        setMarksError(`Marks for ${s.name} must be between 0 and ${cap}.`);
        return;
      }
    }
    setSavingMarks(true);
    setMarksError("");
    setMarksSuccess("");
    try {
      const rows = termObj.subjects
        .filter((s) => s.subjectId)
        .map((s) => {
          const val = editValues[s.subjectId!];
          const isAbsent = Boolean(val?.isAbsent);
          return {
            subjectId: s.subjectId!,
            marks: isAbsent ? null : (val?.marks !== undefined ? val.marks : s.marks),
            isAbsent,
          };
        });

      await api(`/api/v1/sections/${sectionId}/student-marks`, {
        method: "POST",
        body: JSON.stringify({
          enrollmentId: editingMarksStudent.enrollmentId,
          term: editingTerm,
          marks: rows,
        }),
      });

      setMarksSuccess(`Successfully saved ${editingTerm === "TERM_1" ? "Term 1" : "Term 2"} marks!`);
      const updated = await api<SectionDetail>(`/api/v1/sections/${sectionId}`);
      setData(updated);
      const refreshedStudent = updated.studentResults?.find(
        (s) => s.enrollmentId === editingMarksStudent.enrollmentId
      );
      if (refreshedStudent) {
        setSelectedStudentForMarks(refreshedStudent);
        setEditingMarksStudent(null);
      }
    } catch (caught) {
      setMarksError(caught instanceof Error ? caught.message : "Failed to update marks.");
    } finally {
      setSavingMarks(false);
    }
  }

  async function loadSection(syncDefaultFilter = false) {
    const section = await api<SectionDetail>(`/api/v1/sections/${sectionId}`);
    setData(section);
    if (syncDefaultFilter) {
      setStudentStatusFilter(section.isHistorical ? "ALL" : "ACTIVE");
    }
    setTeacherSubjectIds((current) => current.filter((id) => section.subjects.some((subject) => subject.id === id)));
    try {
      const teacherRows = await api<Array<{ id: string; name: string; publicId: string }>>("/api/v1/teachers");
      setTeachers(teacherRows);
      if (!teacherRows.length) setTeacherMode("new");
      setTeacherId((current) => current || teacherRows[0]?.id || "");
    } catch (caught) {
      setTeachers([]);
      setTeacherMode("new");
      setError(caught instanceof Error ? caught.message : "Could not load teachers.");
    }
  }

  useEffect(() => {
    loadSection(true)
      .catch((caught: unknown) => setError(caught instanceof Error ? caught.message : "Could not load section."));
  }, [sectionId]);

  async function assignTeacher(event: React.FormEvent) {
    event.preventDefault();
    if (!teacherSubjectIds.length) {
      setError("Choose a subject assigned to this section.");
      return;
    }
    setSavingTeacher(true);
    setError("");
    try {
      if (teacherMode === "new") {
        await api("/api/v1/teachers", {
          method: "POST",
          body: JSON.stringify({ ...newTeacher, assignment: { sectionId, subjectIds: teacherSubjectIds } }),
        });
        setNewTeacher({ firstName: "", lastName: "", email: "", phone: "", qualification: "" });
      } else {
        await api("/api/v1/teacher-assignments", {
          method: "POST",
          body: JSON.stringify({ teacherId, sectionId, subjectIds: teacherSubjectIds }),
        });
      }
      setTeacherSubjectIds([]);
      await loadSection();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not assign the teacher.");
    } finally {
      setSavingTeacher(false);
    }
  }

  async function assignSubjects(event: React.FormEvent) {
    event.preventDefault();
    if (!selectedSubjectIds.length) {
      setError("Choose at least one subject.");
      return;
    }
    setSavingSubjects(true);
    setError("");
    try {
      const perSubjectMax: Record<string, number> = {};
      const perSubjectTerms: Record<string, "BOTH_TERMS" | "TERM_1_ONLY" | "TERM_2_ONLY"> = {};
      for (const id of selectedSubjectIds) {
        perSubjectMax[id] = Math.min(100, Math.max(1, subjectMaxMarksMap[id] ?? 100));
        perSubjectTerms[id] = subjectTermsScopeMap[id] ?? assignTermsScope;
      }
      await api(`/api/v1/sections/${sectionId}/subjects`, {
        method: "POST",
        body: JSON.stringify({
          subjectIds: selectedSubjectIds,
          termsScope: assignTermsScope,
          subjectMaxMarks: perSubjectMax,
          subjectTermsScope: perSubjectTerms,
        }),
      });
      setSelectedSubjectIds([]);
      setSubjectMaxMarksMap({});
      setSubjectTermsScopeMap({});
      setShowSubjectAssign(false);
      await loadSection();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not assign subjects.");
    } finally {
      setSavingSubjects(false);
    }
  }

  async function updateSubjectTerms(subjectId: string, termsScope: "BOTH_TERMS" | "TERM_1_ONLY" | "TERM_2_ONLY") {
    if (!sectionId) return;
    setUpdatingSubjectTermId(subjectId);
    setError("");
    try {
      await api(`/api/v1/sections/${sectionId}/subjects/${subjectId}/terms`, {
        method: "PUT",
        body: JSON.stringify({ termsScope }),
      });
      await loadSection();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not update subject term assignment.");
    } finally {
      setUpdatingSubjectTermId(null);
    }
  }

  async function updateSubjectMaxMarks(subjectId: string, maxMarks: number) {
    if (!sectionId) return;
    const bounded = Math.min(100, Math.max(1, Math.round(maxMarks)));
    setUpdatingSubjectMaxId(subjectId);
    setError("");
    try {
      await api(`/api/v1/sections/${sectionId}/subjects/${subjectId}`, {
        method: "PATCH",
        body: JSON.stringify({ maxMarks: bounded }),
      });
      await loadSection();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not update subject max marks.");
    } finally {
      setUpdatingSubjectMaxId(null);
    }
  }

  async function removeSubjectFromSection(subjectId: string) {
    if (!sectionId) return;
    setDeletingSubjectId(subjectId);
    setError("");
    try {
      await api(`/api/v1/sections/${sectionId}/subjects/${subjectId}`, {
        method: "DELETE",
      });
      await loadSection();
      setSubjectToRemove(null);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not remove subject from section.");
    } finally {
      setDeletingSubjectId(null);
    }
  }

  if (error && !data) return <p className="text-red-600">{error}</p>;
  if (!data) return <p className="text-slate-500">Loading section...</p>;

  return (
    <div className="space-y-4">
      {/* Historical Archive Banner */}
      {data.isHistorical && (
        <div className="rounded-xl border border-amber-200/80 bg-amber-50/70 p-3 sm:p-4 shadow-2xs">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="grid h-8 w-8 place-items-center rounded-lg bg-amber-100 text-amber-700 shrink-0">
                <Archive className="h-4 w-4" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-xs sm:text-sm font-bold text-amber-950">
                    Archived Academic Year Record ({data.academicYear.name})
                  </h3>
                  <span className="rounded-md bg-amber-200/80 px-2 py-0.5 text-[10px] font-black uppercase tracking-wider text-amber-900">
                    Read-Only Archive
                  </span>
                </div>
                <p className="text-[11px] sm:text-xs text-amber-800 mt-0.5 leading-relaxed">
                  Historical archive for {data.label}. All records, enrollments, and marks belong strictly to {data.academicYear.name}.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300/80 bg-white px-3 py-1.5 text-xs font-semibold text-amber-900 shadow-2xs hover:bg-amber-100/50 transition active:scale-95"
            >
              <Printer className="h-3.5 w-3.5" />
              <span>Print Section Summary</span>
            </button>
          </div>
        </div>
      )}

      {/* Header Card */}
      <div className="rounded-xl border border-slate-200/80 bg-white p-4 sm:p-5 shadow-xs">
        <div className="space-y-2.5">
          <Link
            to={`/school/classes/${data.classGroupId}`}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-blue-600 transition"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Back to {data.classLabel} Sections</span>
          </Link>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900">
                  {data.classLabel} · Section {data.name}
                </h1>
                <span className="inline-flex items-center gap-1 rounded-md bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-blue-700 border border-blue-100">
                  <School className="h-3 w-3" />
                  {data.academicYear.name}
                </span>
                <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700">
                  Section {data.name}
                </span>
                {data.isHistorical && (
                  <span className="rounded-md bg-amber-100 text-amber-800 px-2 py-0.5 text-[11px] font-bold border border-amber-200">
                    Archived View
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-500">
                Complete academic records, roster, curriculum, timetable, and examinations for Section {data.name}.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Link
                to={`/school/exams?yearId=${data.academicYear.id}&sectionId=${data.id}`}
                className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-bold text-white shadow-2xs hover:bg-blue-500 transition"
              >
                <Award className="h-4 w-4" />
                <span>Exams Setup</span>
              </Link>
              <Link
                to={`/school/results?yearId=${data.academicYear.id}&classGroupId=${data.classGroupId}&sectionId=${data.id}`}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200/90 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 shadow-2xs hover:bg-slate-50 transition"
              >
                <FileText className="h-4 w-4 text-blue-600" />
                <span>Results Board</span>
              </Link>
            </div>
          </div>
        </div>

        {/* Metric Cards */}
        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          <div className="flex items-center gap-3 rounded-2xl border border-emerald-200/70 bg-linear-to-br from-emerald-50/80 to-white p-3 sm:p-3.5 shadow-sm shadow-emerald-100/50">
            <div className="grid h-9 w-9 place-items-center rounded-xl bg-emerald-100/90 text-emerald-700 shrink-0">
              <Users className="h-4 w-4" />
            </div>
            <div>
              <div className="text-lg sm:text-xl font-extrabold tracking-tight text-slate-900">
                {data.isHistorical ? (data.totals.totalHistorical ?? data.totals.students) : (data.totals.activeStudents ?? data.totals.students)}
              </div>
              <div className="text-[10px] sm:text-[11px] font-semibold text-slate-500">
                {data.isHistorical ? "Historical Students" : "Enrolled Students"}
                {(data.totals.transferredOutStudents ?? 0) > 0 && (
                  <span className="ml-1 text-amber-700 font-bold">
                    · {data.totals.transferredOutStudents} transferred out
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3 rounded-2xl border border-blue-200/70 bg-linear-to-br from-blue-50/80 to-white p-3 sm:p-3.5 shadow-sm shadow-blue-100/50">
            <div className="grid h-9 w-9 place-items-center rounded-xl bg-blue-100/90 text-blue-700 shrink-0">
              <GraduationCap className="h-4 w-4" />
            </div>
            <div>
              <div className="text-lg sm:text-xl font-extrabold tracking-tight text-slate-900">{data.totals.teachers}</div>
              <div className="text-[10px] sm:text-[11px] font-semibold text-slate-500">Faculty Members</div>
            </div>
          </div>

          <div className="flex items-center gap-3 rounded-2xl border border-purple-200/70 bg-linear-to-br from-purple-50/80 to-white p-3 sm:p-3.5 shadow-sm shadow-purple-100/50">
            <div className="grid h-9 w-9 place-items-center rounded-xl bg-purple-100/90 text-purple-700 shrink-0">
              <BookOpen className="h-4 w-4" />
            </div>
            <div>
              <div className="text-lg sm:text-xl font-extrabold tracking-tight text-slate-900">{data.totals.subjects}</div>
              <div className="text-[10px] sm:text-[11px] font-semibold text-slate-500">Curriculum Subjects</div>
            </div>
          </div>

          <div className="flex items-center gap-3 rounded-2xl border border-amber-200/70 bg-linear-to-br from-amber-50/80 to-white p-3 sm:p-3.5 shadow-sm shadow-amber-100/50">
            <div className="grid h-9 w-9 place-items-center rounded-xl bg-amber-100/90 text-amber-700 shrink-0">
              <Calendar className="h-4 w-4" />
            </div>
            <div>
              <div className="text-lg sm:text-xl font-extrabold tracking-tight text-slate-900">
                {data.totals.attendanceRate != null ? `${data.totals.attendanceRate}%` : "—"}
              </div>
              <div className="text-[10px] sm:text-[11px] font-semibold text-slate-500">Attendance Rate</div>
            </div>
          </div>

          <div className="flex items-center gap-3 rounded-2xl border border-rose-200/70 bg-linear-to-br from-rose-50/80 to-white p-3 sm:p-3.5 shadow-sm shadow-rose-100/50">
            <div className="grid h-9 w-9 place-items-center rounded-xl bg-rose-100/90 text-rose-700 shrink-0">
              <Award className="h-4 w-4" />
            </div>
            <div>
              <div className="text-lg sm:text-xl font-extrabold tracking-tight text-slate-900">
                {data.totals.annualAverage != null ? `${data.totals.annualAverage}%` : "—"}
              </div>
              <div className="text-[10px] sm:text-[11px] font-semibold text-slate-500">Annual Average</div>
            </div>
          </div>
        </div>
      </div>

      {/* Navigation Tabs */}
      <div className="rounded-2xl border border-slate-200/80 bg-white/95 p-1.5 shadow-sm shadow-slate-200/70 flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={() => setTab("students")}
          className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition cursor-pointer ${tab === "students"
            ? "bg-blue-600 text-white shadow-xs"
            : "text-slate-600 hover:bg-slate-100/80 hover:text-slate-900"
            }`}
        >
          <Users className="h-3.5 w-3.5" />
          <span>Students</span>
          <span
            className={`rounded-full px-1.5 py-0.2 text-[10px] font-bold ${tab === "students" ? "bg-white/20 text-white" : "bg-slate-100 text-slate-700"
              }`}
          >
            {data.isHistorical ? (data.totals.totalHistorical ?? data.totals.students) : (data.totals.activeStudents ?? data.totals.students)}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setTab("fees")}
          className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition cursor-pointer ${tab === "fees"
            ? "bg-[#0F766E] text-white shadow-xs"
            : "text-slate-600 hover:bg-teal-50/70 hover:text-[#0F766E]"
            }`}
        >
          <Wallet className="h-3.5 w-3.5" />
          <span>Fees & Payments</span>
        </button>

        <button
          type="button"
          onClick={() => setTab("subjects")}
          className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition cursor-pointer ${tab === "subjects"
            ? "bg-blue-600 text-white shadow-xs"
            : "text-slate-600 hover:bg-slate-100/80 hover:text-slate-900"
            }`}
        >
          <BookOpen className="h-3.5 w-3.5" />
          <span>Subjects</span>
          <span
            className={`rounded-full px-1.5 py-0.2 text-[10px] font-bold ${tab === "subjects" ? "bg-white/20 text-white" : "bg-slate-100 text-slate-700"
              }`}
          >
            {data.totals.subjects}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setTab("teachers")}
          className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition cursor-pointer ${tab === "teachers"
            ? "bg-blue-600 text-white shadow-xs"
            : "text-slate-600 hover:bg-slate-100/80 hover:text-slate-900"
            }`}
        >
          <GraduationCap className="h-3.5 w-3.5" />
          <span>Faculty</span>
          <span
            className={`rounded-full px-1.5 py-0.2 text-[10px] font-bold ${tab === "teachers" ? "bg-white/20 text-white" : "bg-slate-100 text-slate-700"
              }`}
          >
            {data.totals.teachers}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setTab("exams")}
          className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition cursor-pointer ${tab === "exams"
            ? "bg-blue-600 text-white shadow-xs"
            : "text-slate-600 hover:bg-slate-100/80 hover:text-slate-900"
            }`}
        >
          <Award className="h-3.5 w-3.5" />
          <span>Exams & Results</span>
          <span
            className={`rounded-full px-1.5 py-0.2 text-[10px] font-bold ${tab === "exams" ? "bg-white/20 text-white" : "bg-slate-100 text-slate-700"
              }`}
          >
            {data.examinations?.length ?? 0}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setTab("achievers")}
          className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition cursor-pointer ${tab === "achievers"
            ? "bg-[#0F766E] text-white shadow-xs"
            : "text-slate-600 hover:bg-slate-100/80 hover:text-slate-900"
            }`}
        >
          <Award className="h-3.5 w-3.5" />
          <span>Top Achievers</span>
        </button>

        <button
          type="button"
          onClick={() => setTab("attendance")}
          className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition cursor-pointer ${tab === "attendance"
            ? "bg-blue-600 text-white shadow-xs"
            : "text-slate-600 hover:bg-slate-100/80 hover:text-slate-900"
            }`}
        >
          <Calendar className="h-3.5 w-3.5" />
          <span>Attendance</span>
        </button>

        <button
          type="button"
          onClick={() => setTab("timetable")}
          className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition cursor-pointer ${tab === "timetable"
            ? "bg-blue-600 text-white shadow-xs"
            : "text-slate-600 hover:bg-slate-100/80 hover:text-slate-900"
            }`}
        >
          <Clock className="h-3.5 w-3.5" />
          <span>Timetable</span>
        </button>
      </div>

      {/* Tab: Fees & Payments */}
      {tab === "fees" ? (
        <SectionFeeOverviewPanel sectionId={data.id} />
      ) : null}

      {error ? (
        <div className="flex items-center gap-2 rounded-2xl bg-rose-50 border border-rose-200 p-4 text-sm font-medium text-rose-700">
          <AlertCircle className="h-5 w-5 shrink-0" />
          {error}
        </div>
      ) : null}

      {/* Tab 1: Students */}
      {tab === "students" ? (() => {
        const sq = studentSearch.trim().toLowerCase();
        const activeRosterCount =
          data.totals.activeStudents ??
          data.students.filter((st) => st.enrollmentStatus === "ACTIVE" && !st.isExternalTransfer).length;
        const transferredOutCount =
          data.totals.transferredOutStudents ??
          data.students.filter((st) => Boolean(st.isExternalTransfer || (st.enrollmentStatus === "TRANSFERRED" && st.externalTransfer))).length;
        const totalHistoricalCount = data.totals.totalHistorical ?? data.students.length;

        const statusFilteredRoster = data.students.filter((st) => {
          if (studentStatusFilter === "ACTIVE") {
            return st.enrollmentStatus === "ACTIVE" && !st.isExternalTransfer;
          }
          if (studentStatusFilter === "TRANSFERRED_OUT") {
            return Boolean(st.isExternalTransfer || (st.enrollmentStatus === "TRANSFERRED" && st.externalTransfer));
          }
          return true;
        });

        const filteredRoster = statusFilteredRoster.filter((st) => {
          if (!sq) return true;
          const hay = `${st.name} ${st.permanentId} ${st.rollNumber} ${st.parent ?? ""} ${st.externalTransfer?.destinationSchoolName ?? ""}`.toLowerCase();
          return hay.includes(sq);
        });
        return (
          <div className="space-y-4">
            <div className="rounded-2xl border border-slate-200/80 bg-white shadow-xs overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm sm:text-base font-bold text-slate-900">Enrolled Students</h2>
                  <p className="text-[11px] text-slate-500">
                    {studentStatusFilter === "ACTIVE"
                      ? `Active roster for Section ${data.name}`
                      : studentStatusFilter === "TRANSFERRED_OUT"
                        ? `Externally transferred students from Section ${data.name}`
                        : `All active and historical students for Section ${data.name}`}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2.5 flex-1 sm:flex-initial justify-end">
                  <div className="inline-flex items-center rounded-xl border border-slate-200 bg-slate-50/80 p-0.5">
                    <button
                      type="button"
                      onClick={() => setStudentStatusFilter("ACTIVE")}
                      className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition ${studentStatusFilter === "ACTIVE"
                        ? "bg-white text-blue-700 shadow-2xs border border-slate-200/80"
                        : "text-slate-600 hover:text-slate-900"
                        }`}
                    >
                      Active ({activeRosterCount})
                    </button>
                    <button
                      type="button"
                      onClick={() => setStudentStatusFilter("TRANSFERRED_OUT")}
                      className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition ${studentStatusFilter === "TRANSFERRED_OUT"
                        ? "bg-white text-amber-800 shadow-2xs border border-amber-200"
                        : "text-slate-600 hover:text-slate-900"
                        }`}
                    >
                      Transferred Out ({transferredOutCount})
                    </button>
                    <button
                      type="button"
                      onClick={() => setStudentStatusFilter("ALL")}
                      className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition ${studentStatusFilter === "ALL"
                        ? "bg-white text-slate-900 shadow-2xs border border-slate-200/80"
                        : "text-slate-600 hover:text-slate-900"
                        }`}
                    >
                      All Students ({totalHistoricalCount})
                    </button>
                  </div>
                  <div className="relative flex-1 sm:w-64">
                    <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={studentSearch}
                      onChange={(e) => setStudentSearch(e.target.value)}
                      placeholder="Search student, ID, roll, or parent..."
                      className="w-full rounded-xl border border-slate-200 bg-slate-50/70 pl-8 pr-3 py-1.5 text-xs text-slate-800 outline-none focus:bg-white focus:border-blue-500"
                    />
                  </div>
                  <span className="rounded-md bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-600 shrink-0">
                    {filteredRoster.length} / {statusFilteredRoster.length}
                  </span>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-100 bg-slate-50/75 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                      <th className="py-2.5 px-4">Student</th>
                      <th className="py-2.5 px-3">Student ID</th>
                      <th className="py-2.5 px-3">Roll No</th>
                      <th className="py-2.5 px-3">Parent / Guardian</th>
                      <th className="py-2.5 px-3 text-center">T1 Avg</th>
                      <th className="py-2.5 px-3 text-center">T2 Avg</th>
                      <th className="py-2.5 px-3 text-center">Annual</th>
                      <th className="py-2.5 px-3">Status</th>
                      <th className="py-2.5 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {filteredRoster.length === 0 ? (
                      <tr>
                        <td colSpan={9} className="py-8 text-center text-xs text-slate-400">
                          {sq
                            ? `No students match "${studentSearch}".`
                            : studentStatusFilter === "TRANSFERRED_OUT"
                              ? "No externally transferred students in this section."
                              : studentStatusFilter === "ACTIVE"
                                ? "No active enrolled students in this section."
                                : "No students found in this section."}
                        </td>
                      </tr>
                    ) : filteredRoster.map((student) => {
                      const isTopT1 = student.term1Average != null && student.term1Average >= 90;
                      const isTopT2 = student.term2Average != null && student.term2Average >= 90;
                      const isTopAnnual = student.annualAverage != null && student.annualAverage >= 90;
                      const isTopStudent = isTopAnnual || (student.annualAverage == null && (isTopT1 || isTopT2));

                      return (
                        <tr key={student.id} className={`transition ${isTopStudent ? "bg-amber-50/40 hover:bg-amber-50/70" : "hover:bg-slate-50/60"}`}>
                          <td className="py-2.5 px-4">
                            <div className="flex items-center gap-2.5">
                              <Avatar name={student.name} seed={student.permanentId} photoUrl={student.photoUrl} role="STUDENT" />
                              <div>
                                <div className="flex items-center gap-2">
                                  <Link
                                    to={`/school/students/${student.id}${data.isHistorical ? `?yearId=${data.academicYear.id}` : ""}`}
                                    className="font-bold text-slate-900 hover:text-blue-600 transition text-xs sm:text-sm"
                                  >
                                    {student.name}
                                  </Link>
                                  {isTopStudent && (
                                    <span className="inline-flex items-center gap-0.5 rounded-md bg-amber-100 text-amber-900 border border-amber-300 px-1.5 py-0.2 text-[10px] font-black uppercase tracking-wider">
                                      🏆 Top Achiever
                                    </span>
                                  )}
                                </div>
                                <div className="text-[11px] text-slate-400 capitalize">{student.gender || "Student"}</div>
                              </div>
                            </div>
                          </td>
                          <td className="py-2.5 px-3">
                            <span className="inline-block rounded-md bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-semibold text-slate-700">
                              {student.permanentId}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 font-semibold text-slate-800 text-xs">
                            {student.rollNumber ?? "—"}
                          </td>
                          <td className="py-2.5 px-3 text-slate-600 text-xs">
                            {student.parent || "—"}
                          </td>
                          <td className="py-2.5 px-3 text-xs font-semibold text-center">
                            {isTopT1 ? (
                              <span className="inline-flex items-center gap-1 rounded-md bg-amber-100 text-amber-900 border border-amber-300 px-2 py-0.5 text-xs font-black shadow-2xs">
                                <span>🏆</span>
                                <span>{student.term1Average}%</span>
                              </span>
                            ) : student.term1Average != null ? (
                              <span className="text-slate-800 font-bold">{student.term1Average}%</span>
                            ) : (
                              <span className="text-slate-400">—</span>
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-xs font-semibold text-center">
                            {isTopT2 ? (
                              <span className="inline-flex items-center gap-1 rounded-md bg-amber-100 text-amber-900 border border-amber-300 px-2 py-0.5 text-xs font-black shadow-2xs">
                                <span>🏆</span>
                                <span>{student.term2Average}%</span>
                              </span>
                            ) : student.term2Average != null ? (
                              <span className="text-slate-800 font-bold">{student.term2Average}%</span>
                            ) : (
                              <span className="text-slate-400">—</span>
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-center">
                            {isTopAnnual ? (
                              <span className="inline-flex items-center gap-1 rounded-md bg-emerald-100 text-emerald-950 border border-emerald-400 px-2.5 py-0.5 text-xs font-black shadow-2xs ring-1 ring-emerald-300">
                                <span>👑</span>
                                <span>{student.annualAverage}%</span>
                              </span>
                            ) : student.annualAverage != null ? (
                              <span
                                className={`inline-block rounded-md px-2 py-0.5 text-[11px] font-bold ${student.annualAverage >= 50
                                  ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                                  : "bg-rose-50 text-rose-700 border border-rose-200"
                                  }`}
                              >
                                {student.annualAverage}%
                              </span>
                            ) : (
                              <span className="text-slate-400 text-xs">—</span>
                            )}
                          </td>
                          <td className="py-2.5 px-3">
                            {student.isExternalTransfer || (student.enrollmentStatus === "TRANSFERRED" && student.externalTransfer) ? (
                              <div className="space-y-0.5">
                                <span className="inline-flex items-center rounded-md px-2 py-0.5 text-[11px] font-bold bg-amber-50 text-amber-800 border border-amber-200">
                                  TRANSFERRED OUT
                                </span>
                                {student.externalTransfer?.transferDate && (
                                  <div className="text-[10px] text-slate-500">
                                    Date: {new Date(student.externalTransfer.transferDate).toLocaleDateString()}
                                  </div>
                                )}
                                {student.externalTransfer?.destinationSchoolName && (
                                  <div className="text-[10px] text-slate-500 truncate max-w-[180px]" title={student.externalTransfer.destinationSchoolName}>
                                    To: {student.externalTransfer.destinationSchoolName}
                                  </div>
                                )}
                              </div>
                            ) : (
                              <span
                                className={`inline-flex items-center rounded-md px-2 py-0.5 text-[11px] font-bold ${student.enrollmentStatus === "PROMOTED"
                                  ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                                  : student.enrollmentStatus === "ALUMNI"
                                    ? "bg-purple-50 text-purple-700 border border-purple-200"
                                    : student.enrollmentStatus === "RETAINED"
                                      ? "bg-amber-50 text-amber-700 border border-amber-200"
                                      : student.enrollmentStatus === "TRANSFERRED"
                                        ? "bg-sky-50 text-sky-700 border border-sky-200"
                                        : "bg-blue-50 text-blue-700 border border-blue-200"
                                  }`}
                              >
                                {student.enrollmentStatus || "ACTIVE"}
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 px-4 text-right">
                            <Link
                              to={`/school/students/${student.id}${data.isHistorical ? `?yearId=${data.academicYear.id}` : ""}`}
                              className="inline-flex items-center gap-1 rounded-lg bg-slate-50 border border-slate-200/80 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-blue-50 hover:text-blue-600 hover:border-blue-200 transition shadow-2xs"
                            >
                              <Eye className="h-3 w-3" />
                              <span>View</span>
                            </Link>
                          </td>
                        </tr>
                      );
                    })}
                    {!data.students.length && (
                      <tr>
                        <td colSpan={9} className="py-12 text-center text-slate-400">
                          <Users className="mx-auto h-8 w-8 text-slate-300" />
                          <p className="mt-2 text-sm font-semibold text-slate-600">No students enrolled in this section yet.</p>
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        );
      })() : null}

      {/* Tab 2: Teachers */}
      {tab === "teachers" ? (
        <div className="space-y-6">
          {/* Assign Teacher Card */}
          <form onSubmit={assignTeacher} className="rounded-3xl border border-slate-100 bg-white p-6 shadow-sm space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
              <div>
                <h2 className="text-base font-bold text-slate-900">Assign Section Teacher</h2>
                <p className="text-xs text-slate-500">Link an instructor to specific subjects taught in Section {data.name}</p>
              </div>
              <div className="flex rounded-xl bg-slate-100 p-1 text-xs font-bold">
                <button
                  type="button"
                  className={`rounded-lg px-3 py-1.5 transition ${teacherMode === "existing" ? "bg-white text-blue-600 shadow-sm" : "text-slate-600"}`}
                  onClick={() => setTeacherMode("existing")}
                >
                  Saved Teacher
                </button>
                <button
                  type="button"
                  className={`rounded-lg px-3 py-1.5 transition ${teacherMode === "new" ? "bg-white text-blue-600 shadow-sm" : "text-slate-600"}`}
                  onClick={() => setTeacherMode("new")}
                >
                  New Teacher
                </button>
              </div>
            </div>

            {teacherMode === "existing" ? (
              <label className="block text-sm font-semibold text-slate-700 md:max-w-md">
                Select Instructor
                <select
                  className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3.5 py-2.5 text-sm font-medium text-slate-900 focus:bg-white focus:border-blue-500 focus:outline-none"
                  value={teacherId}
                  onChange={(event) => setTeacherId(event.target.value)}
                >
                  {teachers.map((teacher) => (
                    <option key={teacher.id} value={teacher.id}>
                      {teacher.name} · {teacher.publicId}
                    </option>
                  ))}
                </select>
              </label>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2">
                <input
                  className="rounded-xl border border-slate-200 bg-slate-50/50 px-3.5 py-2.5 text-sm focus:bg-white focus:border-blue-500 focus:outline-none"
                  placeholder="First name"
                  value={newTeacher.firstName}
                  onChange={(event) => setNewTeacher({ ...newTeacher, firstName: event.target.value })}
                  required
                />
                <input
                  className="rounded-xl border border-slate-200 bg-slate-50/50 px-3.5 py-2.5 text-sm focus:bg-white focus:border-blue-500 focus:outline-none"
                  placeholder="Last name"
                  value={newTeacher.lastName}
                  onChange={(event) => setNewTeacher({ ...newTeacher, lastName: event.target.value })}
                  required
                />
                <input
                  className="rounded-xl border border-slate-200 bg-slate-50/50 px-3.5 py-2.5 text-sm focus:bg-white focus:border-blue-500 focus:outline-none"
                  placeholder="Email address"
                  type="email"
                  value={newTeacher.email}
                  onChange={(event) => setNewTeacher({ ...newTeacher, email: event.target.value })}
                  required
                />
                <input
                  className="rounded-xl border border-slate-200 bg-slate-50/50 px-3.5 py-2.5 text-sm focus:bg-white focus:border-blue-500 focus:outline-none"
                  placeholder="Phone number"
                  value={newTeacher.phone}
                  onChange={(event) => setNewTeacher({ ...newTeacher, phone: event.target.value })}
                  required
                />
                <input
                  className="rounded-xl border border-slate-200 bg-slate-50/50 px-3.5 py-2.5 text-sm focus:bg-white focus:border-blue-500 focus:outline-none sm:col-span-2"
                  placeholder="Academic Qualification (e.g. B.Ed, M.Sc Mathematics)"
                  value={newTeacher.qualification}
                  onChange={(event) => setNewTeacher({ ...newTeacher, qualification: event.target.value })}
                  required
                />
              </div>
            )}

            <div className="pt-2">
              <p className="text-xs font-bold uppercase tracking-wider text-slate-600 mb-2">
                Assign to Section Subjects
              </p>
              <div className="grid gap-2 sm:grid-cols-2 md:grid-cols-3">
                {data.subjects.map((subject) => {
                  const selected = teacherSubjectIds.includes(subject.id);
                  return (
                    <label
                      key={subject.id}
                      className={`flex items-center gap-3 rounded-xl border p-3 cursor-pointer transition ${selected
                        ? "border-blue-500 bg-blue-50 text-blue-700 shadow-sm"
                        : "border-slate-200 bg-white text-slate-700 hover:border-slate-300"
                        }`}
                    >
                      <input
                        type="checkbox"
                        className="rounded accent-blue-600"
                        checked={selected}
                        onChange={() =>
                          setTeacherSubjectIds((curr) =>
                            selected ? curr.filter((id) => id !== subject.id) : [...curr, subject.id]
                          )
                        }
                      />
                      <div className="min-w-0 flex-1">
                        <span className="block text-sm font-semibold truncate">{subject.name}</span>
                        {subject.teacher ? (
                          <span className="text-[11px] text-slate-400">Current: {subject.teacher.name}</span>
                        ) : (
                          <span className="text-[11px] text-emerald-600 font-medium">Unassigned</span>
                        )}
                      </div>
                    </label>
                  );
                })}
              </div>
              {!data.subjects.length ? (
                <p className="text-xs text-amber-600 mt-2">No subjects assigned to this section yet. Assign subjects in the Subjects tab first.</p>
              ) : null}
            </div>

            <div className="pt-2 flex justify-end">
              <button
                disabled={savingTeacher || !teacherSubjectIds.length}
                className="rounded-2xl bg-blue-600 px-5 py-2.5 text-xs font-semibold text-white shadow-sm hover:bg-blue-500 disabled:opacity-50 transition"
              >
                {savingTeacher ? "Saving..." : "Assign Teacher"}
              </button>
            </div>
          </form>

          {/* Teacher Roster */}
          <div className="rounded-2xl border border-slate-200/80 bg-white shadow-xs overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-100">
              <h2 className="text-sm sm:text-base font-bold text-slate-900">Assigned Faculty</h2>
              <p className="text-[11px] text-slate-500">Teachers instructing Section {data.name}</p>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-100 bg-slate-50/75 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    <th className="py-2.5 px-4">Faculty Member</th>
                    <th className="py-2.5 px-3">Staff ID</th>
                    <th className="py-2.5 px-3">Contact</th>
                    <th className="py-2.5 px-4">Assigned Subjects</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs sm:text-sm">
                  {data.teachers.map((teacher) => (
                    <tr key={teacher.id} className="hover:bg-slate-50/60 transition">
                      <td className="py-2.5 px-4">
                        <Link
                          to={`/school/teachers/${teacher.id}`}
                          className="font-bold text-slate-900 hover:text-blue-600 transition"
                        >
                          {teacher.name}
                        </Link>
                      </td>
                      <td className="py-2.5 px-3">
                        <span className="inline-block rounded-md bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-semibold text-slate-700">
                          {teacher.publicId}
                        </span>
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="text-slate-800 text-xs font-semibold">{teacher.phone}</div>
                        <div className="text-slate-400 text-[11px]">{teacher.email}</div>
                      </td>
                      <td className="py-2.5 px-4">
                        <div className="flex flex-wrap gap-1">
                          {teacher.subjects.map((subj) => (
                            <span key={subj} className="rounded-md bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-blue-700 border border-blue-100">
                              {subj}
                            </span>
                          ))}
                          {!teacher.subjects.length && <span className="text-xs text-slate-400">—</span>}
                        </div>
                      </td>
                    </tr>
                  ))}
                  {!data.teachers.length && (
                    <tr>
                      <td colSpan={4} className="py-12 text-center text-slate-400">
                        <GraduationCap className="mx-auto h-8 w-8 text-slate-300" />
                        <p className="mt-2 text-sm font-semibold text-slate-600">No teachers assigned to this section yet.</p>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : null}

      {/* Tab 3: Subjects */}
      {tab === "subjects" ? (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-slate-900">Section Curriculum Subjects</h2>
              <p className="text-xs text-slate-500">Subjects taught in Section {data.name}</p>
            </div>
            <button
              type="button"
              disabled={!data.availableSubjects.length}
              className="inline-flex items-center gap-1.5 rounded-2xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-blue-500 disabled:cursor-not-allowed disabled:opacity-50 transition"
              onClick={() => {
                setShowSubjectAssign((current) => !current);
                setError("");
              }}
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Assign Subjects</span>
            </button>
          </div>

          {showSubjectAssign ? (
            <form onSubmit={assignSubjects} className="rounded-3xl border border-blue-200/80 bg-white p-6 shadow-sm space-y-4">
              <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">Add Subjects to Section {data.name}</h3>
                  <p className="text-xs text-slate-500">Select curriculum subjects and assign their applicable terms</p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setShowSubjectAssign(false);
                    setSelectedSubjectIds([]);
                  }}
                  className="text-slate-400 hover:text-slate-600"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {/* Term Selection */}
              <div className="rounded-2xl border border-blue-100 bg-blue-50/50 p-3.5 space-y-2">
                <label className="text-xs font-bold text-slate-700 block">
                  Assign to Term:
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => setAssignTermsScope("BOTH_TERMS")}
                    className={`p-2.5 rounded-xl border text-left transition font-semibold text-xs flex items-center justify-between ${assignTermsScope === "BOTH_TERMS"
                      ? "border-emerald-500 bg-white text-emerald-950 ring-1 ring-emerald-500 shadow-xs"
                      : "border-slate-200 bg-white/70 hover:bg-white text-slate-700"
                      }`}
                  >
                    <div className="flex items-center gap-2">
                      <span className="h-2 w-2 rounded-full bg-emerald-500" />
                      <span>Both Terms (Term 1 & Term 2)</span>
                    </div>
                    {assignTermsScope === "BOTH_TERMS" && <Check className="h-3.5 w-3.5 text-emerald-600 shrink-0" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => setAssignTermsScope("TERM_1_ONLY")}
                    className={`p-2.5 rounded-xl border text-left transition font-semibold text-xs flex items-center justify-between ${assignTermsScope === "TERM_1_ONLY"
                      ? "border-sky-500 bg-white text-sky-950 ring-1 ring-sky-500 shadow-xs"
                      : "border-slate-200 bg-white/70 hover:bg-white text-slate-700"
                      }`}
                  >
                    <div className="flex items-center gap-2">
                      <span className="h-2 w-2 rounded-full bg-sky-500" />
                      <span>Term 1 Only</span>
                    </div>
                    {assignTermsScope === "TERM_1_ONLY" && <Check className="h-3.5 w-3.5 text-sky-600 shrink-0" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => setAssignTermsScope("TERM_2_ONLY")}
                    className={`p-2.5 rounded-xl border text-left transition font-semibold text-xs flex items-center justify-between ${assignTermsScope === "TERM_2_ONLY"
                      ? "border-purple-500 bg-white text-purple-950 ring-1 ring-purple-500 shadow-xs"
                      : "border-slate-200 bg-white/70 hover:bg-white text-slate-700"
                      }`}
                  >
                    <div className="flex items-center gap-2">
                      <span className="h-2 w-2 rounded-full bg-purple-500" />
                      <span>Term 2 Only</span>
                    </div>
                    {assignTermsScope === "TERM_2_ONLY" && <Check className="h-3.5 w-3.5 text-purple-600 shrink-0" />}
                  </button>
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {data.availableSubjects.map((subject) => {
                  const selected = selectedSubjectIds.includes(subject.id);
                  const subjMax = subjectMaxMarksMap[subject.id] ?? 100;
                  const subjPass = Math.round(subjMax / 2);
                  return (
                    <div
                      key={subject.id}
                      className={`rounded-2xl border p-3 transition ${selected
                        ? "border-blue-500 bg-blue-50/40 shadow-sm ring-1 ring-blue-500"
                        : "border-slate-200 bg-white hover:border-slate-300"
                        }`}
                    >
                      <label className="flex cursor-pointer items-center gap-3">
                        <input
                          type="checkbox"
                          className="rounded accent-blue-600"
                          checked={selected}
                          onChange={() =>
                            setSelectedSubjectIds((curr) =>
                              selected ? curr.filter((id) => id !== subject.id) : [...curr, subject.id]
                            )
                          }
                        />
                        <div className="min-w-0 flex-1">
                          <span className="block text-sm font-bold text-slate-900 truncate">{subject.name}</span>
                          <span className="font-mono text-[11px] text-slate-400">{subject.code}</span>
                        </div>
                      </label>

                      {selected ? (
                        <div className="mt-2.5 pt-2 border-t border-blue-200/70 space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[10px] font-semibold text-slate-600">
                              Max / Pass: <strong className="text-blue-700">{subjMax} / {subjPass}</strong>
                            </span>
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => setSubjectMaxMarksMap((m) => ({ ...m, [subject.id]: 100 }))}
                                className={`rounded px-1.5 py-0.5 text-[10px] font-bold border cursor-pointer ${subjMax === 100 ? "bg-blue-600 text-white border-blue-600" : "bg-white text-slate-700 border-slate-200"}`}
                              >
                                100
                              </button>
                              <button
                                type="button"
                                onClick={() => setSubjectMaxMarksMap((m) => ({ ...m, [subject.id]: 50 }))}
                                className={`rounded px-1.5 py-0.5 text-[10px] font-bold border cursor-pointer ${subjMax === 50 ? "bg-blue-600 text-white border-blue-600" : "bg-white text-slate-700 border-slate-200"}`}
                              >
                                50
                              </button>
                              <input
                                type="number"
                                min={1}
                                max={100}
                                value={subjMax}
                                onChange={(e) =>
                                  setSubjectMaxMarksMap((m) => ({
                                    ...m,
                                    [subject.id]: Math.min(100, Math.max(1, Number(e.target.value) || 100)),
                                  }))
                                }
                                className="w-12 rounded border border-slate-200 bg-white px-1 py-0.5 text-[11px] font-bold text-slate-900 text-center outline-none focus:border-blue-500"
                                title="Custom max marks (1-100)"
                              />
                            </div>
                          </div>

                          <div className="flex items-center justify-between gap-1.5">
                            <span className="text-[10px] font-semibold text-slate-600">Term:</span>
                            <div className="flex items-center gap-1">
                              {(["BOTH_TERMS", "TERM_1_ONLY", "TERM_2_ONLY"] as const).map((sc) => {
                                const cur = subjectTermsScopeMap[subject.id] ?? assignTermsScope;
                                const label = sc === "BOTH_TERMS" ? "Both" : sc === "TERM_1_ONLY" ? "Term 1" : "Term 2";
                                return (
                                  <button
                                    key={sc}
                                    type="button"
                                    onClick={() => setSubjectTermsScopeMap((m) => ({ ...m, [subject.id]: sc }))}
                                    className={`rounded px-1.5 py-0.5 text-[10px] font-bold border cursor-pointer ${cur === sc ? "bg-indigo-600 text-white border-indigo-600" : "bg-white text-slate-700 border-slate-200"}`}
                                  >
                                    {label}
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  onClick={() => {
                    setShowSubjectAssign(false);
                    setSelectedSubjectIds([]);
                  }}
                >
                  Cancel
                </button>
                <button
                  disabled={savingSubjects || !selectedSubjectIds.length}
                  className="rounded-xl bg-blue-600 px-5 py-2 text-xs font-semibold text-white shadow-sm hover:bg-blue-500 disabled:opacity-50"
                >
                  {savingSubjects ? "Assigning..." : `Assign ${selectedSubjectIds.length || ""} Subject${selectedSubjectIds.length === 1 ? "" : "s"}`}
                </button>
              </div>
            </form>
          ) : null}

          {/* Subjects Table */}
          <div className="rounded-2xl border border-slate-200/80 bg-white shadow-xs overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-100 bg-slate-50/75 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    <th className="py-2.5 px-4">Code</th>
                    <th className="py-2.5 px-3">Subject Name</th>
                    <th className="py-2.5 px-3">Max Marks</th>
                    <th className="py-2.5 px-3">Term 1</th>
                    <th className="py-2.5 px-3">Term 2</th>
                    <th className="py-2.5 px-3">Term Assignment</th>
                    <th className="py-2.5 px-4">Assigned Instructor</th>
                    {!data.readOnly && <th className="py-2.5 px-3 text-right">Actions</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs sm:text-sm">
                  {data.subjects.map((subject) => {
                    const currentScope =
                      subject.termsScope && subject.termsScope !== "NONE"
                        ? subject.termsScope
                        : subject.inTerm1 && subject.inTerm2
                          ? "BOTH_TERMS"
                          : subject.inTerm1
                            ? "TERM_1_ONLY"
                            : subject.inTerm2
                              ? "TERM_2_ONLY"
                              : "BOTH_TERMS";
                    const isUpdating = updatingSubjectTermId === subject.id;
                    const isDeleting = deletingSubjectId === subject.id;

                    return (
                      <tr key={subject.id} className="hover:bg-slate-50/60 transition">
                        <td className="py-2.5 px-4">
                          <span className="inline-block rounded-md bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-semibold text-slate-700">
                            {subject.code}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 font-bold text-slate-900">
                          {subject.name}
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="flex items-center gap-1.5">
                            <select
                              disabled={data.readOnly || updatingSubjectMaxId === subject.id}
                              value={subject.maxMarks ?? 100}
                              onChange={(e) => void updateSubjectMaxMarks(subject.id, Number(e.target.value))}
                              className="rounded-lg border border-blue-200 bg-blue-50/50 px-2 py-1 text-xs font-bold text-blue-800 hover:border-blue-400 focus:outline-none focus:ring-1 focus:ring-blue-500 cursor-pointer disabled:opacity-50"
                              title="Subject maximum marks (100 default, or 50)"
                            >
                              <option value={100}>100</option>
                              <option value={50}>50</option>
                              {![100, 50].includes(subject.maxMarks ?? 100) ? (
                                <option value={subject.maxMarks}>{subject.maxMarks}</option>
                              ) : null}
                            </select>
                            <span className="text-[10px] font-semibold text-slate-500 whitespace-nowrap">
                              Pass: {Math.round((subject.maxMarks ?? 100) / 2)}
                            </span>
                          </div>
                        </td>
                        <td className="py-2.5 px-3">
                          {subject.inTerm1 ? (
                            <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 px-2 py-0.5 text-[11px] font-bold text-emerald-700 border border-emerald-100">
                              <CheckCircle2 className="h-3 w-3" /> Term 1
                            </span>
                          ) : (
                            <span className="text-xs text-slate-400">—</span>
                          )}
                        </td>
                        <td className="py-2.5 px-3">
                          {subject.inTerm2 ? (
                            <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 px-2 py-0.5 text-[11px] font-bold text-emerald-700 border border-emerald-100">
                              <CheckCircle2 className="h-3 w-3" /> Term 2
                            </span>
                          ) : (
                            <span className="text-xs text-slate-400">—</span>
                          )}
                        </td>
                        <td className="py-2.5 px-3">
                          <select
                            disabled={data.readOnly || isUpdating}
                            value={currentScope}
                            onChange={(e) =>
                              void updateSubjectTerms(
                                subject.id,
                                e.target.value as "BOTH_TERMS" | "TERM_1_ONLY" | "TERM_2_ONLY"
                              )
                            }
                            className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs font-semibold text-slate-700 hover:border-blue-400 focus:outline-none focus:ring-1 focus:ring-blue-500 cursor-pointer disabled:opacity-50"
                          >
                            <option value="BOTH_TERMS">Both Terms</option>
                            <option value="TERM_1_ONLY">Term 1 Only</option>
                            <option value="TERM_2_ONLY">Term 2 Only</option>
                          </select>
                        </td>
                        <td className="py-2.5 px-4">
                          {subject.teacher ? (
                            <div className="flex items-center gap-2">
                              <span className="grid h-6 w-6 place-items-center rounded-md bg-blue-50 text-blue-600 text-xs font-bold">
                                {subject.teacher.name[0]}
                              </span>
                              <div>
                                <span className="text-xs font-bold text-slate-900">{subject.teacher.name}</span>
                                <span className="block font-mono text-[10px] text-slate-400">{subject.teacher.publicId}</span>
                              </div>
                            </div>
                          ) : (
                            <span className="inline-flex items-center rounded-md bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-700 border border-amber-100">
                              Unassigned
                            </span>
                          )}
                        </td>
                        {!data.readOnly && (
                          <td className="py-2.5 px-3 text-right">
                            <button
                              type="button"
                              disabled={isDeleting}
                              onClick={() => setSubjectToRemove({ id: subject.id, name: subject.name, code: subject.code })}
                              className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition disabled:opacity-50"
                              title="Remove subject from section"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </td>
                        )}
                      </tr>
                    );
                  })}
                  {!data.subjects.length && (
                    <tr>
                      <td colSpan={7} className="py-12 text-center text-slate-400">
                        <BookOpen className="mx-auto h-8 w-8 text-slate-300" />
                        <p className="mt-2 text-sm font-semibold text-slate-600">No subjects assigned to this section yet.</p>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : null}

      {/* Tab: Section Top Achievers */}
      {tab === "achievers" && sectionId ? (
        <AcademicExcellencePanel scope="SECTION" sectionId={sectionId} />
      ) : null}

      {/* Tab 4: Exams & Results */}
      {tab === "exams" ? (() => {
        const topAchievers = (data.studentResults ?? []).filter((r) => {
          const score = r.overall.average ?? r.term1.average ?? r.term2.average ?? 0;
          return score >= 90;
        });

        return (
          <div className="space-y-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="rounded-2xl border border-amber-200/80 bg-linear-to-br from-amber-50/90 to-white p-3.5 sm:p-4 shadow-sm shadow-amber-100/60">
                <span className="text-[11px] font-bold uppercase tracking-wider text-amber-800 flex items-center gap-1.5">
                  <span>🏆</span> Top Achievers (90%+ Honors)
                </span>
                <div className="mt-1.5 flex items-baseline gap-2">
                  {topAchievers.length > 0 ? (
                    <>
                      <span className="text-base sm:text-lg font-black text-amber-950">
                        {topAchievers.length === 1 ? topAchievers[0].name : `${topAchievers.length} Students`}
                      </span>
                      <span className="rounded-md bg-amber-200/90 px-2 py-0.5 text-xs font-black text-amber-950 border border-amber-300">
                        {topAchievers.length === 1
                          ? `${topAchievers[0].overall.average ?? topAchievers[0].term1.average}%`
                          : "90%+ Distinction"}
                      </span>
                    </>
                  ) : (
                    <span className="text-sm font-bold text-slate-500">No 90%+ achievers yet</span>
                  )}
                </div>
                <p className="mt-0.5 text-[11px] text-amber-700 font-medium">
                  {topAchievers.length > 0
                    ? `Students with 90% or above in Section ${data.name}`
                    : `Requires 90% or above in Section ${data.name}`}
                </p>
              </div>

              <div className="rounded-2xl border border-blue-200/70 bg-linear-to-br from-blue-50/75 to-white p-3.5 sm:p-4 shadow-sm shadow-blue-100/50">
                <span className="text-[11px] font-bold uppercase tracking-wider text-blue-700">Enrolled Students</span>
                <div className="mt-1.5 text-lg sm:text-xl font-extrabold text-blue-700">
                  {data.isHistorical ? (data.totals.totalHistorical ?? data.totals.students) : data.totals.students} Students
                </div>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  {data.isHistorical ? `Historical roster for Section ${data.name}` : `Active roster for Section ${data.name}`}
                </p>
              </div>

              <div className="rounded-2xl border border-purple-200/70 bg-linear-to-br from-purple-50/75 to-white p-3.5 sm:p-4 shadow-sm shadow-purple-100/50">
                <span className="text-[11px] font-bold uppercase tracking-wider text-purple-700">Curriculum Subjects</span>
                <div className="mt-1.5 text-lg sm:text-xl font-extrabold text-purple-700">
                  {data.totals.subjects} Subjects
                </div>
                <p className="mt-0.5 text-[11px] text-slate-500">Evaluated in this section</p>
              </div>
            </div>

            {/* Section Student Academic Results Broadsheet */}
            <div className="rounded-2xl border border-slate-200/80 bg-white shadow-sm shadow-slate-200/60 overflow-hidden">
              <div className="px-4 py-3.5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3 bg-slate-50/50">
                <div className="space-y-1">
                  <div className="flex items-center gap-2.5">
                    <h3 className="text-sm sm:text-base font-bold text-slate-900">Student Academic Results & Broadsheet</h3>
                    <span className="rounded-full bg-blue-50 border border-blue-200 px-2.5 py-0.5 text-[11px] font-bold text-blue-700">
                      {broadsheetTerm === "TERM_1" ? "Term 1 Ledger" : "Term 2 Ledger"}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500">
                    Single-page ledger with student marks for every curriculum subject in Section {data.name}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <Link
                    to={`/school/exams?yearId=${data.academicYear.id}&sectionId=${data.id}`}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition shadow-2xs"
                  >
                    <Award className="h-3.5 w-3.5 text-blue-600" />
                    <span>Exam Setup</span>
                  </Link>
                  {/* Term Switcher */}
                  <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5 text-xs font-semibold">
                    <button
                      type="button"
                      onClick={() => {
                        if (isEditingMatrix) cancelMatrixEdit();
                        setBroadsheetTerm("TERM_1");
                      }}
                      className={`rounded-md px-3 py-1 transition ${broadsheetTerm === "TERM_1"
                        ? "bg-white text-blue-700 font-bold shadow-2xs"
                        : "text-slate-600 hover:text-slate-900"
                        }`}
                    >
                      Term 1
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (isEditingMatrix) cancelMatrixEdit();
                        setBroadsheetTerm("TERM_2");
                      }}
                      className={`rounded-md px-3 py-1 transition ${broadsheetTerm === "TERM_2"
                        ? "bg-white text-blue-700 font-bold shadow-2xs"
                        : "text-slate-600 hover:text-slate-900"
                        }`}
                    >
                      Term 2
                    </button>
                  </div>

                  <input
                    type="text"
                    placeholder="Search student or roll #..."
                    value={resultsSearch}
                    onChange={(e) => setResultsSearch(e.target.value)}
                    className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-1 focus:ring-blue-500"
                  />

                  {!isEditingMatrix ? (
                    <>
                      {!data.readOnly && (
                        <button
                          type="button"
                          onClick={() => startMatrixEdit()}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white px-3 py-1 text-xs font-bold shadow-2xs transition"
                        >
                          <Pencil className="h-3 w-3" />
                          <span>Edit Marks</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => window.print()}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50 shadow-2xs"
                      >
                        <Printer className="h-3 w-3" />
                        <span>Print</span>
                      </button>
                    </>
                  ) : (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={handleSaveMatrix}
                        disabled={matrixSaving}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white px-3 py-1 text-xs font-bold shadow-2xs transition"
                      >
                        {matrixSaving ? (
                          <span className="inline-block h-3 w-3 animate-spin rounded-full border-2 border-white border-t-transparent" />
                        ) : (
                          <Save className="h-3 w-3" />
                        )}
                        <span>{matrixSaving ? "Saving..." : "Save All Marks"}</span>
                      </button>
                      <button
                        type="button"
                        onClick={cancelMatrixEdit}
                        disabled={matrixSaving}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 px-2.5 py-1 text-xs font-semibold shadow-2xs transition"
                      >
                        <X className="h-3 w-3" />
                        <span>Cancel</span>
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {matrixSuccess && (
                <div className="px-4 py-2 bg-emerald-50 border-b border-emerald-100 flex items-center gap-2 text-xs text-emerald-800 font-semibold">
                  <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                  <span>{matrixSuccess}</span>
                </div>
              )}

              {matrixError && (
                <div className="px-4 py-2 bg-rose-50 border-b border-rose-100 flex items-center gap-2 text-xs text-rose-800 font-semibold">
                  <AlertCircle className="h-4 w-4 text-rose-600 shrink-0" />
                  <span>{matrixError}</span>
                </div>
              )}

              {isEditingMatrix && (
                <div className="px-4 py-2 bg-blue-50/80 border-b border-blue-100 flex items-center justify-between gap-2 text-xs text-blue-900 font-medium">
                  <span className="flex items-center gap-1.5">
                    <span>✏️</span>
                    <span>
                      <strong>Inline Edit Mode Active:</strong> You can edit marks for all students and subjects directly on this page. Averages and honors update automatically as you type.
                    </span>
                  </span>
                  <span className="text-[11px] text-blue-700 font-bold shrink-0">
                    Press Tab to navigate cells
                  </span>
                </div>
              )}

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs sm:text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/90 text-[11px] font-bold uppercase tracking-wider text-slate-600">
                      <th className="py-2.5 px-3 w-12 text-center">Roll #</th>
                      <th className="py-2.5 px-4 min-w-[180px]">Student</th>

                      {/* Dynamic Columns for Every Subject */}
                      {matrixSubjects.map((sub) => (
                        <th
                          key={sub.id}
                          className="py-2.5 px-3 text-center border-l border-slate-200/60 min-w-[95px] bg-slate-50/60"
                        >
                          <div className="font-extrabold text-slate-800 capitalize truncate max-w-[120px]" title={sub.name}>
                            {sub.name}
                          </div>
                          <div className="text-[10px] text-slate-400 font-medium lowercase">
                            max: {sub.maxMarks}
                          </div>
                        </th>
                      ))}

                      <th className="py-2.5 px-3 text-center border-l border-slate-200/80 min-w-[85px] bg-slate-100/60">
                        Total
                      </th>
                      <th className="py-2.5 px-3 text-center min-w-[90px] bg-slate-100/60">
                        {broadsheetTerm === "TERM_1" ? "Term 1 Avg" : "Term 2 Avg"}
                      </th>
                      <th className="py-2.5 px-3 text-center min-w-[85px]">
                        Annual Avg
                      </th>
                      <th className="py-2.5 px-3 text-center min-w-[80px]">
                        Outcome
                      </th>
                      <th className="py-2.5 px-4 text-right min-w-[110px]">
                        Details
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {(data.studentResults ?? []).filter((r) =>
                      resultsSearch
                        ? r.name.toLowerCase().includes(resultsSearch.toLowerCase()) ||
                        String(r.rollNumber).includes(resultsSearch) ||
                        r.permanentId.toLowerCase().includes(resultsSearch.toLowerCase())
                        : true
                    ).map((res) => {
                      const termObj = broadsheetTerm === "TERM_1" ? res.term1 : res.term2;

                      // If in edit mode, compute live totals and average dynamically
                      let displayObtained = termObj.obtained;
                      let displayPossible = termObj.possible;
                      let displayAvg = termObj.average;

                      if (isEditingMatrix) {
                        let liveObtained = 0;
                        let livePossible = 0;
                        for (const sub of matrixSubjects) {
                          const cell = matrixValues[res.enrollmentId]?.[sub.id];
                          const m = cell?.marks;
                          if (m !== null && m !== undefined && !cell?.isAbsent) {
                            liveObtained += m;
                            livePossible += sub.maxMarks;
                          }
                        }
                        displayObtained = Number(liveObtained.toFixed(2));
                        displayPossible = livePossible;
                        displayAvg = livePossible > 0 ? Number(((liveObtained / livePossible) * 100).toFixed(2)) : null;
                      }

                      const isTopTerm = displayAvg != null && displayAvg >= 90;
                      const isTopAnnual = res.overall.average != null && res.overall.average >= 90;
                      const isTopAchiever = isTopTerm || isTopAnnual;

                      return (
                        <tr
                          key={res.enrollmentId}
                          className={`transition ${isTopAchiever ? "bg-amber-50/40 hover:bg-amber-50/70" : "hover:bg-slate-50/60"
                            }`}
                        >
                          <td className="py-2.5 px-3 text-center font-bold text-slate-800 font-mono">
                            {res.rollNumber ?? "—"}
                          </td>
                          <td className="py-2.5 px-4">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <Link
                                to={`/school/students/${res.studentId}${data.isHistorical ? `?yearId=${data.academicYear.id}` : ""}`}
                                className="font-bold text-slate-900 hover:text-blue-600 transition"
                              >
                                {res.name}
                              </Link>
                              {isTopAchiever && (
                                <span className="inline-flex items-center gap-0.5 rounded-md bg-amber-100 text-amber-950 border border-amber-300 px-1.5 py-0.2 text-[10px] font-black uppercase tracking-wider">
                                  🏆 Top Achiever
                                </span>
                              )}
                            </div>
                            <div className="flex items-center gap-2 mt-0.5">
                              <span className="font-mono text-[10px] text-slate-500 bg-slate-100 px-1 py-0.2 rounded">
                                {res.permanentId}
                              </span>
                              {res.parent && (
                                <span className="text-[10px] text-slate-400 truncate max-w-[120px]">
                                  {res.parent}
                                </span>
                              )}
                            </div>
                          </td>

                          {/* Dynamic Subject Mark Cells */}
                          {matrixSubjects.map((sub) => {
                            if (isEditingMatrix) {
                              const cell = matrixValues[res.enrollmentId]?.[sub.id];
                              const markVal = cell?.marks;

                              return (
                                <td
                                  key={sub.id}
                                  className="py-2 px-2 text-center border-l border-slate-100 bg-blue-50/10"
                                >
                                  <input
                                    type="number"
                                    min="0"
                                    max={Math.min(100, sub.maxMarks || 100)}
                                    step="0.5"
                                    value={markVal !== null && markVal !== undefined ? markVal : ""}
                                    placeholder="—"
                                    onChange={(e) => handleMatrixCellChange(res.enrollmentId, sub.id, e.target.value, sub.maxMarks, sub.name)}
                                    className="w-16 sm:w-20 rounded-md border border-slate-300 bg-white px-2 py-1 text-center font-bold text-slate-900 shadow-2xs focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 text-xs sm:text-sm"
                                  />
                                </td>
                              );
                            }

                            // View Mode Cell
                            const sRecord = termObj.subjects.find((s) => s.subjectId === sub.id || s.name.toLowerCase() === sub.name.toLowerCase());
                            const mark = sRecord?.marks;
                            const isAbsent = sRecord?.absent;

                            return (
                              <td
                                key={sub.id}
                                className="py-2.5 px-3 text-center border-l border-slate-100 font-semibold"
                              >
                                {isAbsent ? (
                                  <span className="inline-block rounded-md bg-rose-100 text-rose-800 border border-rose-200 px-1.5 py-0.5 text-[10px] font-black">
                                    ABS
                                  </span>
                                ) : mark !== null && mark !== undefined ? (
                                  <span
                                    className={`inline-block font-bold text-xs sm:text-sm px-2 py-0.5 rounded-md ${mark >= 90
                                      ? "bg-amber-100 text-amber-950 font-black border border-amber-300 shadow-2xs"
                                      : mark < 50
                                        ? "bg-rose-50 text-rose-700 border border-rose-200 font-bold"
                                        : "text-slate-800"
                                      }`}
                                  >
                                    {mark}
                                  </span>
                                ) : (
                                  <span className="text-slate-300 font-bold">—</span>
                                )}
                              </td>
                            );
                          })}

                          {/* Total Marks */}
                          <td className="py-2.5 px-3 text-center font-bold text-slate-700 border-l border-slate-100 bg-slate-50/40">
                            {displayPossible > 0 ? (
                              <span>
                                {displayObtained} <span className="text-[10px] text-slate-400 font-normal">/ {displayPossible}</span>
                              </span>
                            ) : (
                              <span className="text-slate-400">—</span>
                            )}
                          </td>

                          {/* Term Average */}
                          <td className="py-2.5 px-3 text-center font-semibold bg-slate-50/40">
                            {isTopTerm ? (
                              <span className="inline-flex items-center gap-1 rounded-md bg-amber-100 text-amber-950 border border-amber-300 px-2 py-0.5 text-xs font-black shadow-2xs">
                                <span>🏆</span>
                                <span>{displayAvg}%</span>
                              </span>
                            ) : displayAvg != null ? (
                              <span className="text-slate-800 font-bold">{displayAvg}%</span>
                            ) : (
                              <span className="text-slate-400">—</span>
                            )}
                          </td>

                          {/* Annual Average */}
                          <td className="py-2.5 px-3 text-center font-semibold">
                            {isTopAnnual ? (
                              <span className="inline-flex items-center gap-1 rounded-md bg-emerald-100 text-emerald-950 border border-emerald-400 px-2 py-0.5 text-xs font-black shadow-2xs">
                                <span>👑</span>
                                <span>{res.overall.average}%</span>
                              </span>
                            ) : res.overall.average != null ? (
                              <span
                                className={`inline-block rounded-md px-2 py-0.5 text-xs font-black ${res.overall.average >= 50
                                  ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                                  : "bg-rose-50 text-rose-700 border border-rose-200"
                                  }`}
                              >
                                {res.overall.average}%
                              </span>
                            ) : (
                              <span className="text-slate-400">—</span>
                            )}
                          </td>

                          {/* Outcome */}
                          <td className="py-2.5 px-3 text-center">
                            <span
                              className={`inline-block rounded-md px-2 py-0.5 text-[10px] font-bold ${res.outcome === "Passed"
                                ? "bg-emerald-50 text-emerald-700 border border-emerald-100"
                                : res.outcome === "Retained"
                                  ? "bg-amber-50 text-amber-700 border border-amber-100"
                                  : "bg-slate-100 text-slate-600"
                                }`}
                            >
                              {res.outcome}
                            </span>
                          </td>

                          {/* Detailed Marks Modal */}
                          <td className="py-2.5 px-4 text-right">
                            <button
                              type="button"
                              onClick={() => setSelectedStudentForMarks(res)}
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-200/80 bg-white px-2 py-1 text-xs font-semibold text-slate-700 hover:bg-blue-50 hover:text-blue-700 hover:border-blue-200 transition shadow-2xs"
                              title="View individual evaluation breakdown"
                            >
                              <Eye className="h-3 w-3 text-slate-500" />
                              <span>Details</span>
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                    {(!data.studentResults || data.studentResults.length === 0) && (
                      <tr>
                        <td colSpan={matrixSubjects.length + 6} className="py-8 text-center text-slate-400">
                          No student results found for this section.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="space-y-3">
              {(data.examinations ?? []).map((exam) => (
                <div key={exam.id} className="rounded-2xl border border-slate-200/80 bg-white shadow-sm shadow-slate-200/60 overflow-hidden">
                  <div className="px-4 py-3.5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2.5 bg-linear-to-r from-slate-50 to-blue-50/40">
                    <div className="flex items-center gap-2.5">
                      <span className="grid h-8 w-8 place-items-center rounded-lg bg-blue-100 text-blue-700 font-black text-xs">
                        {exam.term === "TERM_1" ? "T1" : "T2"}
                      </span>
                      <div>
                        <h3 className="text-sm sm:text-base font-bold text-slate-900">{exam.name}</h3>
                        <p className="text-[11px] text-slate-500">
                          Max: {exam.generalMax} Marks · {exam.subjectCount} Subjects Evaluated
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <span
                        className={`inline-flex items-center rounded-md px-2 py-0.5 text-[11px] font-bold ${exam.isPublished
                          ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                          : "bg-amber-50 text-amber-700 border border-amber-200"
                          }`}
                      >
                        {exam.isPublished ? "Published" : "Draft / Pending"}
                      </span>
                    </div>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs sm:text-sm">
                      <thead>
                        <tr className="border-b border-slate-100 bg-slate-50/75 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                          <th className="py-2.5 px-4">Code</th>
                          <th className="py-2.5 px-3">Subject</th>
                          <th className="py-2.5 px-3">Max Marks</th>
                          <th className="py-2.5 px-3">Pass Mark</th>
                          <th className="py-2.5 px-4 text-right">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {exam.subjects.map((sub) => (
                          <tr key={sub.id} className="hover:bg-slate-50/60 transition">
                            <td className="py-2.5 px-4 font-mono text-[11px] font-bold text-slate-700">{sub.code}</td>
                            <td className="py-2.5 px-3 font-bold text-slate-900">{sub.name}</td>
                            <td className="py-2.5 px-3 text-slate-700 font-semibold">{sub.maxMarks}</td>
                            <td className="py-2.5 px-3 text-slate-500">{sub.minMarks}</td>
                            <td className="py-2.5 px-4 text-right">
                              <span
                                className={`inline-block rounded-md px-2 py-0.5 text-[10px] font-bold ${sub.status === "ACTIVE" ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-500"
                                  }`}
                              >
                                {sub.status}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              ))}
              {!data.examinations?.length && (
                <div className="rounded-2xl border border-slate-200/80 bg-white p-8 text-center text-slate-400 shadow-2xs">
                  <Award className="mx-auto h-8 w-8 text-slate-300" />
                  <p className="mt-2 text-sm font-semibold text-slate-600">No examination records found for this section.</p>
                </div>
              )}
            </div>
          </div>
        );
      })() : null}

      {/* Tab 5: Attendance Archive */}
      {tab === "attendance" ? (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            <div className="rounded-xl border border-slate-200/80 bg-white p-3 sm:p-3.5 shadow-2xs">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">Attendance Rate</span>
              <div className="mt-1 text-lg sm:text-xl font-extrabold text-emerald-600">
                {data.attendance?.rate != null ? `${data.attendance.rate}%` : "—"}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200/80 bg-white p-3 sm:p-3.5 shadow-2xs">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">Present Sessions</span>
              <div className="mt-1 text-lg sm:text-xl font-extrabold text-blue-600">{data.attendance?.presentCount ?? 0}</div>
            </div>
            <div className="rounded-xl border border-slate-200/80 bg-white p-3 sm:p-3.5 shadow-2xs">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">Late Arrivals</span>
              <div className="mt-1 text-lg sm:text-xl font-extrabold text-amber-600">{data.attendance?.lateCount ?? 0}</div>
            </div>
            <div className="rounded-xl border border-slate-200/80 bg-white p-3 sm:p-3.5 shadow-2xs">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">Absences / Excused</span>
              <div className="mt-1 text-lg sm:text-xl font-extrabold text-rose-600">
                {(data.attendance?.absentCount ?? 0) + (data.attendance?.excusedCount ?? 0)}
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200/80 bg-white shadow-xs overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
              <div>
                <h3 className="text-sm sm:text-base font-bold text-slate-900">Attendance Log Archive</h3>
                <p className="text-[11px] text-slate-500">Historical morning and afternoon attendance sessions (Read-only)</p>
              </div>
              <span className="rounded-md bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-600">
                {data.attendance?.totalRecords ?? 0} Total Records
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs sm:text-sm">
                <thead>
                  <tr className="border-b border-slate-100 bg-slate-50/75 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    <th className="py-2.5 px-4">Date</th>
                    <th className="py-2.5 px-3">Session</th>
                    <th className="py-2.5 px-3">Student</th>
                    <th className="py-2.5 px-3">Roll No</th>
                    <th className="py-2.5 px-4 text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(data.attendance?.recentSessions ?? []).map((sess) => (
                    <tr key={sess.id} className="hover:bg-slate-50/60 transition">
                      <td className="py-2.5 px-4 font-semibold text-slate-900">{sess.date}</td>
                      <td className="py-2.5 px-3">
                        <span className="inline-block rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700">
                          {sess.session}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 font-bold text-slate-800">{sess.studentName}</td>
                      <td className="py-2.5 px-3 text-slate-600 font-mono">{sess.rollNumber ?? "—"}</td>
                      <td className="py-2.5 px-4 text-right">
                        <span
                          className={`inline-block rounded-md px-2 py-0.5 text-[10px] font-bold ${sess.status === "PRESENT"
                            ? "bg-emerald-50 text-emerald-700 border border-emerald-100"
                            : sess.status === "LATE"
                              ? "bg-amber-50 text-amber-700 border border-amber-100"
                              : sess.status === "EXCUSED"
                                ? "bg-blue-50 text-blue-700 border border-blue-100"
                                : "bg-rose-50 text-rose-700 border border-rose-100"
                            }`}
                        >
                          {sess.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                  {!data.attendance?.recentSessions?.length && (
                    <tr>
                      <td colSpan={5} className="py-12 text-center text-slate-400">
                        <Calendar className="mx-auto h-8 w-8 text-slate-300" />
                        <p className="mt-2 text-sm font-semibold text-slate-600">No attendance sessions recorded for this section.</p>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : null}

      {/* Tab 6: Timetable & Schedule */}
      {tab === "timetable" ? (
        <div className="space-y-4">
          <div className="rounded-2xl border border-slate-200/80 bg-white p-4 sm:p-5 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-2.5 pb-3 border-b border-slate-100">
              <div>
                <h3 className="text-sm sm:text-base font-bold text-slate-900">Weekly Timetable Schedule</h3>
                <p className="text-[11px] text-slate-500">Periods, Bell times, Subjects, and Assigned Rooms for Section {data.name}</p>
              </div>
              <span className="rounded-md bg-blue-50 border border-blue-100 px-2.5 py-0.5 text-xs font-bold text-blue-700">
                Room {data.name} · {data.academicYear.name}
              </span>
            </div>

            <div className="mt-3.5 overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-bold uppercase text-slate-600">
                    <th className="py-2.5 px-3 border-r border-slate-200/80 w-28">Period / Time</th>
                    {data.timetable?.days.map((day) => (
                      <th key={day} className="py-2.5 px-3 border-r border-slate-200/80 font-bold text-center">
                        {day}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {data.timetable?.periods.map((p) => {
                    if (p.isBreak) {
                      return (
                        <tr key="break" className="bg-amber-50/60 font-semibold text-amber-900">
                          <td className="py-2 px-3 font-mono text-[11px] border-r border-slate-200/80 bg-amber-100/40">
                            {p.time}
                          </td>
                          <td colSpan={data.timetable?.days.length ?? 6} className="py-2 px-3 text-center text-xs font-bold tracking-wide">
                            🥪 {p.label} ({p.time})
                          </td>
                        </tr>
                      );
                    }
                    return (
                      <tr key={p.number} className="hover:bg-slate-50/50 transition">
                        <td className="py-2.5 px-3 font-semibold border-r border-slate-200/80 bg-slate-50/30">
                          <div className="font-bold text-slate-900">Period {p.number}</div>
                          <div className="font-mono text-[10px] text-slate-400">{p.time}</div>
                        </td>
                        {data.timetable?.days.map((day) => {
                          const slot = data.timetable?.schedule.find((s) => s.day === day && s.period === p.number);
                          return (
                            <td key={day} className="p-1.5 border-r border-slate-200/80 align-top">
                              {slot ? (
                                <div className="rounded-lg border border-slate-200/80 bg-white p-2 shadow-2xs">
                                  <span className="block font-bold text-slate-900 text-xs">{slot.subject}</span>
                                  <span className="block text-[11px] font-medium text-blue-600 mt-0.5">{slot.teacher}</span>
                                  <span className="block text-[10px] text-slate-400 mt-0.5">{slot.room}</span>
                                </div>
                              ) : (
                                <span className="text-slate-300 block text-center py-2">—</span>
                              )}
                            </td>
                          );
                        })}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : null}

      {/* Student Marks Breakdown Modal */}
      {selectedStudentForMarks ? (
        <div
          className="fixed inset-0 z-50 grid place-items-center bg-slate-900/40 backdrop-blur-xs p-4"
          onClick={() => setSelectedStudentForMarks(null)}
        >
          <div
            className="w-full max-w-2xl rounded-2xl bg-white p-5 sm:p-6 shadow-xl space-y-4 max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-3">
                <div className="grid h-10 w-10 place-items-center rounded-xl bg-blue-100 text-blue-700 font-bold text-sm">
                  {selectedStudentForMarks.rollNumber ?? "#"}
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900">{selectedStudentForMarks.name}</h3>
                  <div className="flex items-center gap-2 text-xs text-slate-500">
                    <span className="font-mono bg-slate-100 px-1.5 py-0.2 rounded text-[11px]">
                      {selectedStudentForMarks.permanentId}
                    </span>
                    <span>·</span>
                    <span>Roll #{selectedStudentForMarks.rollNumber ?? "—"}</span>
                    <span>·</span>
                    <span className={`font-bold ${selectedStudentForMarks.outcome === "Passed" ? "text-emerald-600" : "text-amber-600"
                      }`}>
                      {selectedStudentForMarks.outcome}
                    </span>
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedStudentForMarks(null)}
                className="text-slate-400 hover:text-slate-600 p-1 rounded-lg"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Status alerts */}
            {marksSuccess && (
              <div className="flex items-center gap-2 rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-2 text-xs font-semibold text-emerald-800">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                <span>{marksSuccess}</span>
              </div>
            )}
            {marksError && (
              <div className="flex items-center gap-2 rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-xs font-semibold text-rose-700">
                <AlertCircle className="h-4 w-4 shrink-0 text-rose-600" />
                <span>{marksError}</span>
              </div>
            )}

            {/* Averages Summary */}
            <div className="grid grid-cols-3 gap-2.5">
              <div className="rounded-xl border border-slate-200/80 bg-slate-50/60 p-3 text-center">
                <span className="text-[10px] font-bold uppercase text-slate-400">Term 1 Avg</span>
                <div className="text-base font-extrabold text-blue-600 mt-0.5">
                  {selectedStudentForMarks.term1.average != null ? `${selectedStudentForMarks.term1.average}%` : "—"}
                </div>
                <span className="text-[10px] text-slate-400 capitalize">{selectedStudentForMarks.term1.status}</span>
              </div>
              <div className="rounded-xl border border-slate-200/80 bg-slate-50/60 p-3 text-center">
                <span className="text-[10px] font-bold uppercase text-slate-400">Term 2 Avg</span>
                <div className="text-base font-extrabold text-purple-600 mt-0.5">
                  {selectedStudentForMarks.term2.average != null ? `${selectedStudentForMarks.term2.average}%` : "—"}
                </div>
                <span className="text-[10px] text-slate-400 capitalize">{selectedStudentForMarks.term2.status}</span>
              </div>
              <div className="rounded-xl border border-slate-200/80 bg-slate-50/60 p-3 text-center">
                <span className="text-[10px] font-bold uppercase text-slate-400">Annual Avg</span>
                <div className="text-base font-extrabold text-emerald-600 mt-0.5">
                  {selectedStudentForMarks.overall.average != null ? `${selectedStudentForMarks.overall.average}%` : "—"}
                </div>
                <span className="text-[10px] text-slate-400 capitalize">{selectedStudentForMarks.overall.status}</span>
              </div>
            </div>

            {/* Term 1 Subject Breakdown */}
            <div className="rounded-xl border border-slate-200/80 overflow-hidden">
              <div className="bg-blue-50/70 px-3.5 py-2 border-b border-blue-100 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-blue-900">Term 1 Subject Marks</span>
                  <span className="text-[11px] font-semibold text-blue-700">
                    Total: {selectedStudentForMarks.term1.obtained} / {selectedStudentForMarks.term1.possible}
                  </span>
                </div>
                {editingMarksStudent?.enrollmentId === selectedStudentForMarks.enrollmentId && editingTerm === "TERM_1" ? (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={savingMarks}
                      onClick={handleSaveMarks}
                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-bold text-white shadow-2xs hover:bg-emerald-500 disabled:opacity-50"
                    >
                      <CheckCircle2 className="h-3 w-3" />
                      <span>{savingMarks ? "Saving..." : "Save Term 1"}</span>
                    </button>
                    <button
                      type="button"
                      disabled={savingMarks}
                      onClick={() => setEditingMarksStudent(null)}
                      className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => startEditingMarks(selectedStudentForMarks, "TERM_1")}
                    className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-white px-2.5 py-1 text-xs font-bold text-blue-700 hover:bg-blue-50 shadow-2xs transition"
                  >
                    <Pencil className="h-3 w-3" />
                    <span>Edit Term 1 Marks</span>
                  </button>
                )}
              </div>
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-100 bg-slate-50 text-[10px] uppercase font-bold text-slate-500">
                    <th className="py-2 px-3">Subject</th>
                    <th className="py-2 px-3 text-center">Max Marks</th>
                    <th className="py-2 px-3 text-center">Marks Obtained</th>
                    <th className="py-2 px-3 text-center">Percentage</th>
                    <th className="py-2 px-3 text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {selectedStudentForMarks.term1.subjects.map((sub, i) => {
                    const isEditing = editingMarksStudent?.enrollmentId === selectedStudentForMarks.enrollmentId && editingTerm === "TERM_1";
                    const itemVal = sub.subjectId ? editValues[sub.subjectId] : undefined;
                    const isAbsent = Boolean(itemVal ? itemVal.isAbsent : sub.absent);
                    const currentMarks = itemVal ? itemVal.marks : sub.marks;
                    const pct = isAbsent ? 0 : currentMarks != null && sub.maxMarks > 0 ? Math.round((currentMarks / sub.maxMarks) * 1000) / 10 : null;

                    return (
                      <tr key={i} className="hover:bg-slate-50/50">
                        <td className="py-2 px-3 font-semibold text-slate-900">{sub.name}</td>
                        <td className="py-2 px-3 text-center text-slate-600 font-mono">{sub.maxMarks}</td>
                        <td className="py-2 px-3 text-center">
                          {isEditing && sub.subjectId ? (
                            <div className="flex items-center justify-center gap-2">
                              <input
                                type="number"
                                min="0"
                                max={Math.min(100, sub.maxMarks || 100)}
                                disabled={isAbsent}
                                value={isAbsent ? "" : currentMarks ?? ""}
                                onChange={(e) => {
                                  const cap = Math.min(100, Math.max(1, sub.maxMarks || 100));
                                  const val = e.target.value === "" ? null : Number(e.target.value);
                                  if (val !== null && (isNaN(val) || val < 0 || val > cap)) {
                                    setMarksError(`Marks for ${sub.name} must be between 0 and ${cap}.`);
                                    return;
                                  }
                                  setMarksError("");
                                  setEditValues((prev) => ({
                                    ...prev,
                                    [sub.subjectId!]: {
                                      marks: val,
                                      isAbsent: Boolean(prev[sub.subjectId!]?.isAbsent),
                                    },
                                  }));
                                }}
                                className="w-16 rounded-md border border-slate-300 px-2 py-1 text-center font-bold text-slate-900 text-xs focus:border-blue-500 focus:outline-none disabled:bg-slate-100 disabled:text-slate-400"
                                placeholder="0"
                              />
                              <label className="flex items-center gap-1 text-[10px] font-semibold text-slate-600 cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={isAbsent}
                                  onChange={(e) => {
                                    setEditValues((prev) => ({
                                      ...prev,
                                      [sub.subjectId!]: {
                                        marks: e.target.checked ? null : (prev[sub.subjectId!]?.marks ?? sub.marks ?? 0),
                                        isAbsent: e.target.checked,
                                      },
                                    }));
                                  }}
                                  className="rounded accent-rose-600 h-3 w-3"
                                />
                                <span>Absent</span>
                              </label>
                            </div>
                          ) : (
                            <span className="font-bold text-slate-900">
                              {sub.absent ? "Absent" : sub.marks != null ? sub.marks : "—"}
                            </span>
                          )}
                        </td>
                        <td className="py-2 px-3 text-center font-semibold text-blue-700">
                          {isEditing ? (pct != null ? `${pct}%` : "—") : (sub.percentage != null ? `${sub.percentage}%` : "—")}
                        </td>
                        <td className="py-2 px-3 text-right">
                          <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${sub.published ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-700"
                            }`}>
                            {sub.published ? "Published" : "Pending"}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                  {!selectedStudentForMarks.term1.subjects.length && (
                    <tr>
                      <td colSpan={5} className="py-4 text-center text-slate-400 text-xs">
                        No Term 1 subject marks recorded.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            {/* Term 2 Subject Breakdown */}
            <div className="rounded-xl border border-slate-200/80 overflow-hidden">
              <div className="bg-purple-50/70 px-3.5 py-2 border-b border-purple-100 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-purple-900">Term 2 Subject Marks</span>
                  <span className="text-[11px] font-semibold text-purple-700">
                    Total: {selectedStudentForMarks.term2.obtained} / {selectedStudentForMarks.term2.possible}
                  </span>
                </div>
                {editingMarksStudent?.enrollmentId === selectedStudentForMarks.enrollmentId && editingTerm === "TERM_2" ? (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={savingMarks}
                      onClick={handleSaveMarks}
                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-bold text-white shadow-2xs hover:bg-emerald-500 disabled:opacity-50"
                    >
                      <CheckCircle2 className="h-3 w-3" />
                      <span>{savingMarks ? "Saving..." : "Save Term 2"}</span>
                    </button>
                    <button
                      type="button"
                      disabled={savingMarks}
                      onClick={() => setEditingMarksStudent(null)}
                      className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => startEditingMarks(selectedStudentForMarks, "TERM_2")}
                    className="inline-flex items-center gap-1 rounded-lg border border-purple-200 bg-white px-2.5 py-1 text-xs font-bold text-purple-700 hover:bg-purple-50 shadow-2xs transition"
                  >
                    <Pencil className="h-3 w-3" />
                    <span>Edit Term 2 Marks</span>
                  </button>
                )}
              </div>
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-100 bg-slate-50 text-[10px] uppercase font-bold text-slate-500">
                    <th className="py-2 px-3">Subject</th>
                    <th className="py-2 px-3 text-center">Max Marks</th>
                    <th className="py-2 px-3 text-center">Marks Obtained</th>
                    <th className="py-2 px-3 text-center">Percentage</th>
                    <th className="py-2 px-3 text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {selectedStudentForMarks.term2.subjects.map((sub, i) => {
                    const isEditing = editingMarksStudent?.enrollmentId === selectedStudentForMarks.enrollmentId && editingTerm === "TERM_2";
                    const itemVal = sub.subjectId ? editValues[sub.subjectId] : undefined;
                    const isAbsent = Boolean(itemVal ? itemVal.isAbsent : sub.absent);
                    const currentMarks = itemVal ? itemVal.marks : sub.marks;
                    const pct = isAbsent ? 0 : currentMarks != null && sub.maxMarks > 0 ? Math.round((currentMarks / sub.maxMarks) * 1000) / 10 : null;

                    return (
                      <tr key={i} className="hover:bg-slate-50/50">
                        <td className="py-2 px-3 font-semibold text-slate-900">{sub.name}</td>
                        <td className="py-2 px-3 text-center text-slate-600 font-mono">{sub.maxMarks}</td>
                        <td className="py-2 px-3 text-center">
                          {isEditing && sub.subjectId ? (
                            <div className="flex items-center justify-center gap-2">
                              <input
                                type="number"
                                min="0"
                                max={Math.min(100, sub.maxMarks || 100)}
                                disabled={isAbsent}
                                value={isAbsent ? "" : currentMarks ?? ""}
                                onChange={(e) => {
                                  const cap = Math.min(100, Math.max(1, sub.maxMarks || 100));
                                  const val = e.target.value === "" ? null : Number(e.target.value);
                                  if (val !== null && (isNaN(val) || val < 0 || val > cap)) {
                                    setMarksError(`Marks for ${sub.name} must be between 0 and ${cap}.`);
                                    return;
                                  }
                                  setMarksError("");
                                  setEditValues((prev) => ({
                                    ...prev,
                                    [sub.subjectId!]: {
                                      marks: val,
                                      isAbsent: Boolean(prev[sub.subjectId!]?.isAbsent),
                                    },
                                  }));
                                }}
                                className="w-16 rounded-md border border-slate-300 px-2 py-1 text-center font-bold text-slate-900 text-xs focus:border-blue-500 focus:outline-none disabled:bg-slate-100 disabled:text-slate-400"
                                placeholder="0"
                              />
                              <label className="flex items-center gap-1 text-[10px] font-semibold text-slate-600 cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={isAbsent}
                                  onChange={(e) => {
                                    setEditValues((prev) => ({
                                      ...prev,
                                      [sub.subjectId!]: {
                                        marks: e.target.checked ? null : (prev[sub.subjectId!]?.marks ?? sub.marks ?? 0),
                                        isAbsent: e.target.checked,
                                      },
                                    }));
                                  }}
                                  className="rounded accent-rose-600 h-3 w-3"
                                />
                                <span>Absent</span>
                              </label>
                            </div>
                          ) : (
                            <span className="font-bold text-slate-900">
                              {sub.absent ? "Absent" : sub.marks != null ? sub.marks : "—"}
                            </span>
                          )}
                        </td>
                        <td className="py-2 px-3 text-center font-semibold text-purple-700">
                          {isEditing ? (pct != null ? `${pct}%` : "—") : (sub.percentage != null ? `${sub.percentage}%` : "—")}
                        </td>
                        <td className="py-2 px-3 text-right">
                          <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${sub.published ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-700"
                            }`}>
                            {sub.published ? "Published" : "Pending"}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                  {!selectedStudentForMarks.term2.subjects.length && (
                    <tr>
                      <td colSpan={5} className="py-4 text-center text-slate-400 text-xs">
                        No Term 2 subject marks recorded.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            <div className="flex items-center justify-between pt-2 border-t border-slate-100">
              <Link
                to={`/school/students/${selectedStudentForMarks.studentId}${data.isHistorical ? `?yearId=${data.academicYear.id}` : ""}`}
                className="inline-flex items-center gap-1.5 text-xs font-bold text-blue-600 hover:text-blue-700"
              >
                <span>Open Full Student Profile</span>
                <ChevronRight className="h-3.5 w-3.5" />
              </Link>
              <button
                type="button"
                onClick={() => setSelectedStudentForMarks(null)}
                className="rounded-xl border border-slate-200 px-4 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {/* Subject Removal Confirmation Warning Modal */}
      <ConfirmModal
        isOpen={Boolean(subjectToRemove)}
        onClose={() => setSubjectToRemove(null)}
        onConfirm={async () => {
          if (!subjectToRemove) return;
          await removeSubjectFromSection(subjectToRemove.id);
        }}
        title="Ma hubtaa inaad maaddadan ka saarto qaybtan?"
        description={`Haddii aad maaddadan (${subjectToRemove?.name ?? ""}) ka saarto qaybtan (${data.name}):
• Manhajka: Maaddada waxaa laga saari doonaa manhajka rasmiga ah ee section-kan.
• Gelinta Natiijooyinka: Laguma arki doono meelaha buundooyinka laga galinayo (Marks Entry).
• Boortallada Ardayda & Waalidiinta: Uma soo bixi doonto ardayda iyo waalidiinta natiijooyinkooda.
• Xogta Buundooyinka: Buundooyinkii hore ee ardayda section-kan loogu qoray maaddadan waa la masixi doonaa si aysan u saamaynin celceliska guud.`}
        targetName={subjectToRemove ? `${subjectToRemove.name} (${subjectToRemove.code})` : undefined}
        targetType="Section Curriculum Subject"
        confirmText="Haa, Ka Saar Maaddada"
        cancelText="Ka Noqo (Cancel)"
        isDestructive={true}
        isLoading={Boolean(deletingSubjectId)}
      />
    </div>
  );
}

const subjectPastels = ["bg-emerald-50", "bg-rose-50", "bg-pink-50", "bg-amber-50", "bg-violet-50", "bg-sky-50"];

function pastelFor(id: string) {
  let hash = 0;
  for (let index = 0; index < id.length; index += 1) hash = (hash + id.charCodeAt(index) * (index + 1)) % subjectPastels.length;
  return subjectPastels[hash];
}

export function SubjectsPage() {
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [query, setQuery] = useState("");
  const [name, setName] = useState("");
  const [editing, setEditing] = useState<Subject | null>(null);
  const [editName, setEditName] = useState("");
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  async function load() {
    setSubjects(await api<Subject[]>("/api/v1/subjects"));
  }

  useEffect(() => {
    load().catch((caught: unknown) => setError(caught instanceof Error ? caught.message : "Could not load subjects."));
  }, []);

  async function createSubject(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    setMessage("");
    try {
      await api("/api/v1/subjects", { method: "POST", body: JSON.stringify({ name }) });
      setName("");
      setAdding(false);
      setMessage("Subject saved. Assign it from a section.");
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not create the subject.");
    }
  }

  async function saveEdit(event: React.FormEvent) {
    event.preventDefault();
    if (!editing) return;
    setError("");
    setMessage("");
    try {
      await api(`/api/v1/subjects/${editing.id}`, { method: "PATCH", body: JSON.stringify({ name: editName }) });
      setEditing(null);
      setMessage("Subject updated.");
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not update the subject.");
    }
  }

  const visible = subjects.filter((subject) => `${subject.name} ${subject.code}`.toLowerCase().includes(query.trim().toLowerCase()));

  return (
    <div className="space-y-6">
      {/* Header Card */}
      <div className="rounded-3xl border border-slate-100 bg-white p-6 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <span className="grid h-8 w-8 place-items-center rounded-xl bg-purple-50 text-purple-600">
                <BookOpen className="h-4 w-4" />
              </span>
              <h1 className="text-2xl font-bold tracking-tight text-slate-900">Curriculum Subjects</h1>
            </div>
            <p className="text-sm text-slate-500">
              Manage school-wide subjects and assign them to classes and sections.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                className="w-64 rounded-2xl border border-slate-200 bg-slate-50/50 pl-10 pr-4 py-2.5 text-xs font-semibold text-slate-800 placeholder-slate-400 focus:bg-white focus:border-blue-500 focus:outline-none transition"
                placeholder="Search subjects or code..."
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
            </div>
            <button
              type="button"
              className="inline-flex items-center gap-2 rounded-2xl bg-blue-600 px-4 py-2.5 text-xs font-semibold text-white shadow-sm hover:bg-blue-500 transition"
              onClick={() => {
                setAdding(true);
                setName("");
                setError("");
              }}
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Add Subject</span>
            </button>
          </div>
        </div>
      </div>

      {message ? (
        <div className="flex items-center gap-2 rounded-2xl bg-emerald-50 border border-emerald-200 p-4 text-xs font-semibold text-emerald-800">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
          <span>{message}</span>
        </div>
      ) : null}

      {error ? (
        <div className="flex items-center gap-2 rounded-2xl bg-rose-50 border border-rose-200 p-4 text-xs font-semibold text-rose-700">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      ) : null}

      <div className="grid gap-3.5 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
        {visible.map((subject) => (
          <button
            key={subject.id}
            type="button"
            className="group flex flex-col justify-between rounded-2xl border border-slate-200/80 bg-white p-4 sm:p-5 text-left shadow-xs hover:border-blue-300 hover:shadow-md transition-all"
            onClick={() => {
              setEditing(subject);
              setEditName(subject.name);
              setError("");
            }}
          >
            <div>
              <div className="flex items-start justify-between">
                <span className="inline-block rounded-lg bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-bold text-slate-600">
                  {subject.code}
                </span>
                <span className="text-slate-300 group-hover:text-blue-600 transition">
                  <ArrowRight className="h-3.5 w-3.5" />
                </span>
              </div>
              <h3 className="mt-3 text-sm font-bold text-slate-900 group-hover:text-blue-600 transition">
                {subject.name}
              </h3>
            </div>
            <div className="mt-4 pt-2 border-t border-slate-100 flex items-center justify-between text-[11px] font-semibold text-slate-400">
              <span>Click to edit</span>
            </div>
          </button>
        ))}
      </div>

      {!visible.length ? (
        <div className="rounded-3xl border border-dashed border-slate-200 bg-white py-12 text-center text-slate-400">
          <BookOpen className="mx-auto h-8 w-8 text-slate-300" />
          <p className="mt-2 text-sm font-semibold text-slate-600">
            {subjects.length ? "No subjects match your search." : "No subjects added yet."}
          </p>
          <p className="text-xs text-slate-400 mt-0.5">Click "Add Subject" above to add your first course.</p>
        </div>
      ) : null}

      {adding ? (
        <div className="fixed inset-0 z-50 grid place-items-center bg-slate-900/40 backdrop-blur-sm p-4" onClick={() => setAdding(false)}>
          <form
            className="w-full max-w-md rounded-3xl bg-white p-6 shadow-xl space-y-4"
            onSubmit={createSubject}
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <div>
                <h2 className="text-base font-bold text-slate-900">Add New Subject</h2>
                <p className="text-xs text-slate-500">Create a curriculum subject</p>
              </div>
              <button
                type="button"
                onClick={() => setAdding(false)}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <input
              className="w-full rounded-2xl border border-slate-200 bg-slate-50/50 px-3.5 py-2.5 text-sm font-semibold text-slate-900 focus:bg-white focus:border-blue-500 focus:outline-none"
              placeholder="Subject name, e.g. Biology or History"
              value={name}
              onChange={(event) => setName(event.target.value)}
              required
              autoFocus
            />
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                onClick={() => setAdding(false)}
              >
                Cancel
              </button>
              <button className="rounded-xl bg-blue-600 px-5 py-2 text-xs font-semibold text-white shadow-sm hover:bg-blue-500">
                Save Subject
              </button>
            </div>
          </form>
        </div>
      ) : null}

      {editing ? (
        <div className="fixed inset-0 z-50 grid place-items-center bg-slate-900/40 backdrop-blur-sm p-4" onClick={() => setEditing(null)}>
          <form
            className="w-full max-w-md rounded-3xl bg-white p-6 shadow-xl space-y-4"
            onSubmit={saveEdit}
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <div>
                <h2 className="text-base font-bold text-slate-900">Edit Subject</h2>
                <p className="font-mono text-xs text-slate-400">{editing.code}</p>
              </div>
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <input
              className="w-full rounded-2xl border border-slate-200 bg-slate-50/50 px-3.5 py-2.5 text-sm font-semibold text-slate-900 focus:bg-white focus:border-blue-500 focus:outline-none"
              value={editName}
              onChange={(event) => setEditName(event.target.value)}
              required
              autoFocus
            />
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                onClick={() => setEditing(null)}
              >
                Cancel
              </button>
              <button className="rounded-xl bg-blue-600 px-5 py-2 text-xs font-semibold text-white shadow-sm hover:bg-blue-500">
                Update Subject
              </button>
            </div>
          </form>
        </div>
      ) : null}
    </div>
  );
}
