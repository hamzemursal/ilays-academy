import { useEffect, useState, Fragment, type ReactNode } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { StudentFinancialProfilePanel } from "../components/ClassSectionFeeWidgets";
import { NewStudentRegistrationForm } from "../components/NewStudentRegistrationForm";
import {
  ArrowLeft,
  ArrowLeftRight,
  BadgeCheck,
  BookOpen,
  CalendarDays,
  Camera,
  ClipboardList,
  Download,
  Eye,
  GraduationCap,
  Hash,
  Mail,
  IdCard,
  Info,
  Pencil,
  Phone,
  Plus,
  Search,
  Trash2,
  Upload,
  UserRound,
  Users,
  X,
  Sparkles,
  CheckCircle2,
  AlertCircle,
  KeyRound,
  ShieldCheck,
  Award,
  FileText,
  Wallet,
  CalendarCheck,
  History,
  LayoutDashboard,
  ChevronRight,
  ChevronDown,
  Filter,
  LayoutGrid,
  List,
  Home,
  Cake,
  Layers,
  Building2,
  Check,
  ExternalLink,
  ListOrdered,
  TrendingUp,
  ShieldAlert,
  Clock,
  XCircle,
  Sun,
  Moon,
  FileSpreadsheet,
  FileDown,
} from "lucide-react";
import * as XLSX from "xlsx";
import { api } from "../lib/api";
import { PasswordLinkDialog, passwordLinkUrl } from "../components/PasswordLinkDialog";
import { Avatar, DataTable, FeeBadge, initials, avatarTone } from "../components/PeopleList";
import { RoleAvatarIcon, ImageViewerModal } from "../components/AdminAvatar";
import { ConfirmModal } from "../components/ConfirmModal";
import { formatBranch } from "../lib/branchUtils";

type TermSnapshot = {
  average: number | null;
  status: string;
  obtained: number;
  possible: number;
  source?: "SCHOOL" | "EXTERNAL";
  originSchool?: string | null;
  gradeOrClass?: string | null;
  notProvided?: boolean;
  subjects: Array<{ name: string; marks: number | null; maxMarks: number; pending: boolean; absent: boolean }>;
};

function averageText(value: number | null) {
  return value == null ? "—" : `${value}%`;
}

function outcomeTone(code: string) {
  if (code === "RETAINED") return "bg-amber-50 text-amber-800";
  if (code === "PASSED") return "bg-emerald-50 text-emerald-800";
  if (code === "TRANSFERRED") return "bg-blue-50 text-blue-700";
  return "bg-slate-100 text-slate-700";
}

function statusCaption(status?: string) {
  if (status === "final") return "Final";
  if (status === "provisional") return "Provisional";
  return "Not available";
}

function AverageCard({ label, value, status, tone }: { label: string; value: number | null; status?: string; tone: string }) {
  const caption = status === "final" ? "Final" : status === "provisional" ? "Provisional" : value == null ? "Not available" : "";
  return (
    <article className={`min-w-0 rounded-xl border px-3 py-3 shadow-sm xl:px-4 ${tone}`}>
      <p className="text-[13px] font-medium">{label}</p>
      <p className="mt-1 text-[22px] font-bold leading-none xl:text-2xl">{value == null ? "—" : `${value}%`}</p>
      {caption ? <p className="mt-1 text-xs font-medium opacity-80">{caption}</p> : null}
    </article>
  );
}

function studentAge(dateOfBirth: string) {
  const born = new Date(dateOfBirth);
  if (Number.isNaN(born.getTime())) return "—";
  const today = new Date();
  let age = today.getFullYear() - born.getFullYear();
  const month = today.getMonth() - born.getMonth();
  if (month < 0 || (month === 0 && today.getDate() < born.getDate())) age -= 1;
  return age >= 0 ? `${age}` : "—";
}

function formatBirthAndAge(dateOfBirth: string) {
  const born = new Date(dateOfBirth);
  if (Number.isNaN(born.getTime())) return dateOfBirth;
  const formatted = born.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
  const age = studentAge(dateOfBirth);
  return `${formatted} (${age} years)`;
}

function MetaChip({ icon, label }: { icon: ReactNode; label: string }) {
  return (
    <span className="inline-flex h-7 max-w-full items-center gap-1.5 rounded-lg bg-slate-50 px-2.5 text-[13px] text-slate-700">
      <span className="text-blue-600">{icon}</span>
      <span className="truncate">{label}</span>
    </span>
  );
}

function ProfileField({ label, value, wide, tone }: { label: string; value: string; wide?: boolean; tone?: "blue" }) {
  return (
    <div className={`min-w-0 rounded-lg px-2.5 py-2 ${wide ? "col-span-2 xl:col-span-4" : ""} ${tone === "blue" ? "bg-blue-50 ring-1 ring-blue-100" : "bg-slate-50"}`}>
      <dt className={`text-[11px] leading-4 ${tone === "blue" ? "text-blue-700" : "text-slate-500"}`}>{label}</dt>
      <dd className={`mt-0.5 break-words text-[13px] font-semibold leading-5 ${tone === "blue" ? "text-blue-950" : "text-slate-900"}`}>{value}</dd>
    </div>
  );
}

type Placement = {
  id: string;
  name: string;
  isCurrent?: boolean;
  startDate?: string;
  endDate?: string;
  classes: Array<{ id: string; label: string; sections: Array<{ id: string; name: string }> }>;
};

type StudentRow = {
  id: string;
  permanentId: string;
  name: string;
  gender: string;
  status: string;
  enrollmentStatus?: string;
  listStatus?: "ACTIVE" | "RETAINED" | "TRANSFERRED" | "INACTIVE";
  photoUrl: string | null;
  level: string;
  levelCode?: string;
  classGroupId?: string | null;
  sectionId?: string | null;
  section: string;
  year: string;
  rollNumber: number | null;
  parent: string | null;
  parentEmail?: string | null;
  parentPhone: string | null;
  feeBalance: number;
  feeStatus: string;
  previousSchool?: string | null;
  previousClass?: string | null;
  leavingYear?: string | null;
};

type GuardianHit = { id: string; publicId: string; firstName: string; lastName: string; phone: string; email: string | null };

type StudentListResponse = {
  total: number;
  male: number;
  female: number;
  students: StudentRow[];
};

type YearOption = {
  id: string;
  name: string;
  isCurrent?: boolean;
  classes: Array<{ id: string; level: string; sections: Array<{ id: string; name: string }> }>;
};

type ListFilters = { yearId: string; classId: string; sectionId: string; status: string };

const listStatusTone: Record<string, string> = {
  ACTIVE: "bg-emerald-50 text-emerald-700",
  RETAINED: "bg-orange-50 text-orange-700",
  TRANSFERRED: "bg-amber-50 text-amber-700",
  INACTIVE: "bg-slate-100 text-slate-600",
};

const listStatusLabel: Record<string, string> = {
  ACTIVE: "Active",
  RETAINED: "Retained",
  TRANSFERRED: "Transferred",
  INACTIVE: "Inactive",
};

function StudentStatusBadge({ status }: { status: string }) {
  return (
    <span className={`inline-flex rounded-full px-2.5 py-1 text-sm font-semibold ${listStatusTone[status] ?? "bg-slate-100 text-slate-600"}`}>
      {listStatusLabel[status] ?? status}
    </span>
  );
}

function getLevelRank(levelCode?: string, levelLabel?: string): number {
  const code = (levelCode || "").toUpperCase();
  const label = (levelLabel || "").toUpperCase();

  const mClass = code.match(/CLASS_(\d+)/) || label.match(/CLASS\s*(\d+)/);
  if (mClass) return parseInt(mClass[1], 10);

  const mGrade = code.match(/GRADE_(\d+)/) || label.match(/GRADE\s*(\d+)/);
  if (mGrade) return parseInt(mGrade[1], 10);

  const mForm = code.match(/FORM_(\d+)/) || label.match(/FORM\s*(\d+)/);
  if (mForm) return 100 + parseInt(mForm[1], 10);

  if (code.includes("KINDERGARTEN") || label.includes("KG") || label.includes("KINDERGARTEN")) return 0;

  return 500;
}

export function StudentsPage() {
  const [rows, setRows] = useState<StudentRow[]>([]);
  const [years, setYears] = useState<YearOption[]>([]);
  const [levelLabels, setLevelLabels] = useState<Record<string, string>>({});
  const [draft, setDraft] = useState<ListFilters>({ yearId: "", classId: "ALL", sectionId: "ALL", status: "ALL" });
  const [applied, setApplied] = useState<ListFilters>({ yearId: "", classId: "ALL", sectionId: "ALL", status: "ALL" });
  const [error, setError] = useState("");
  const [admissionDateEdited, setAdmissionDateEdited] = useState(false);
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const [photoPreview, setPhotoPreview] = useState<{ url: string; name: string } | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [importing, setImporting] = useState(false);
  const [importReport, setImportReport] = useState<{ accepted: number; rejected: number; skipped: Array<{ row: number; name: string; reason: string }>; students: Array<{ row: number; name: string; studentId: string; rollNumber: number; academicYearId: string }> } | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<StudentRow | null>(null);
  const [toggleTarget, setToggleTarget] = useState<StudentRow | null>(null);
  const [filterExpanded, setFilterExpanded] = useState(false);
  const [mobileView, setMobileView] = useState<"cards" | "table">("cards");

  async function handleConfirmToggleStudent() {
    if (!toggleTarget) return;
    try {
      await api(`/api/v1/students/${toggleTarget.id}/toggle-status`, { method: "POST" });
      setToggleTarget(null);
      setReloadKey((k) => k + 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error updating student status");
    }
  }

  async function handleConfirmDeleteStudent() {
    if (!deleteTarget) return;
    try {
      await api(`/api/v1/students/${deleteTarget.id}`, { method: "DELETE" });
      setDeleteTarget(null);
      setReloadKey((k) => k + 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error deleting student");
    }
  }

  useEffect(() => {
    api<{ years: YearOption[]; levels: Array<{ code: string; label: string }> }>("/api/v1/academic-years")
      .then((data) => {
        setYears(data.years);
        setLevelLabels(Object.fromEntries(data.levels.map((level) => [level.code, level.label])));
        const current = data.years.find((year) => year.isCurrent) ?? data.years[0];
        const next = { yearId: current?.id ?? "", classId: "ALL", sectionId: "ALL", status: "ALL" };
        setDraft(next);
        setApplied(next);
      })
      .catch((caught: unknown) => setError(caught instanceof Error ? caught.message : "Could not load years."));
  }, []);

  useEffect(() => {
    if (!applied.yearId) return;
    let active = true;
    setRows([]);
    api<StudentListResponse>(`/api/v1/students?academicYearId=${encodeURIComponent(applied.yearId)}`)
      .then((data) => {
        if (active) setRows(data.students);
      })
      .catch((caught: unknown) => {
        if (active) setError(caught instanceof Error ? caught.message : "Could not load students.");
      });
    return () => {
      active = false;
    };
  }, [applied.yearId, reloadKey]);

  const draftYear = years.find((year) => year.id === draft.yearId);
  const classOptions = draftYear?.classes ?? [];
  const sectionOptions = classOptions.find((item) => item.id === draft.classId)?.sections ?? [];
  const scoped = rows.filter((row) => {
    if (applied.classId !== "ALL" && row.classGroupId !== applied.classId) return false;
    if (applied.sectionId !== "ALL" && row.sectionId !== applied.sectionId) return false;
    if (applied.status !== "ALL" && (row.listStatus ?? "ACTIVE") !== applied.status) return false;
    if ((row.listStatus as any) === "ALUMNI" || row.status === "ALUMNI" || row.enrollmentStatus === "ALUMNI") return false;
    return true;
  });
  const filtered = scoped
    .filter((row) => {
      const hay = `${row.name} ${row.permanentId} ${row.parent ?? ""} ${row.parentEmail ?? ""} ${row.parentPhone ?? ""}`.toLowerCase();
      return !q.trim() || hay.includes(q.trim().toLowerCase());
    })
    .sort((a, b) => {
      const rankA = getLevelRank(a.levelCode, a.level);
      const rankB = getLevelRank(b.levelCode, b.level);
      if (rankA !== rankB) return rankA - rankB;

      const secDiff = (a.section || "").localeCompare(b.section || "", undefined, { numeric: true, sensitivity: "base" });
      if (secDiff !== 0) return secDiff;

      const rollA = a.rollNumber ?? 999999;
      const rollB = b.rollNumber ?? 999999;
      if (rollA !== rollB) return rollA - rollB;

      return a.name.localeCompare(b.name);
    });
  const pageCount = Math.max(1, Math.ceil(filtered.length / 10));
  const currentPage = Math.min(page, pageCount);
  const visible = filtered.slice((currentPage - 1) * 10, currentPage * 10);
  const count = (status: string) => scoped.filter((row) => (row.listStatus ?? "ACTIVE") === status).length;
  const summaryCards = [
    { label: "Total students", value: scoped.length, icon: <Users className="h-4 w-4" />, tone: "bg-blue-50 text-blue-600" },
    { label: "Active", value: count("ACTIVE"), icon: <BadgeCheck className="h-4 w-4" />, tone: "bg-emerald-50 text-emerald-600" },
    { label: "Retained", value: count("RETAINED"), icon: <ClipboardList className="h-4 w-4" />, tone: "bg-orange-50 text-orange-600" },
    { label: "Transferred", value: count("TRANSFERRED"), icon: <ArrowLeftRight className="h-4 w-4" />, tone: "bg-amber-50 text-amber-600" },
    { label: "Inactive", value: count("INACTIVE"), icon: <UserRound className="h-4 w-4" />, tone: "bg-slate-100 text-slate-500" },
  ];
  const appliedYear = years.find((year) => year.id === applied.yearId);
  const appliedClass = appliedYear?.classes.find((item) => item.id === applied.classId);
  const appliedSection = appliedClass?.sections.find((item) => item.id === applied.sectionId);

  function resetFilters() {
    const current = years.find((year) => year.isCurrent) ?? years[0];
    const next = { yearId: current?.id ?? "", classId: "ALL", sectionId: "ALL", status: "ALL" };
    setDraft(next);
    setApplied(next);
    setQ("");
    setPage(1);
  }

  async function downloadSheet(kind: "export" | "template") {
    setError("");
    const sessionKey = sessionStorage.getItem("emp_session") ?? "";
    const params = new URLSearchParams();
    if (kind === "export") {
      if (!applied.yearId) return;
      params.set("academicYearId", applied.yearId);
      if (applied.classId !== "ALL") params.set("classGroupId", applied.classId);
      if (applied.sectionId !== "ALL") params.set("sectionId", applied.sectionId);
    }
    const response = await fetch(kind === "export" ? `/api/v1/students/export?${params}` : "/api/v1/students/import-template", {
      credentials: "include",
      headers: sessionKey ? { "X-Session-Key": sessionKey } : undefined,
    });
    if (!response.ok) {
      const body = (await response.json().catch(() => null)) as { message?: string } | null;
      setError(body?.message ?? "Could not download the file.");
      return;
    }
    const blob = await response.blob();
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = kind === "export" ? "students.xlsx" : "student-import-template.xlsx";
    link.click();
    URL.revokeObjectURL(url);
  }

  async function importSheet(file: File) {
    setImporting(true);
    setError("");
    setImportReport(null);
    try {
      const body = new FormData();
      body.append("file", file);
      if (applied.yearId) body.append("academicYearId", applied.yearId);
      const sessionKey = sessionStorage.getItem("emp_session") ?? "";
      const response = await fetch("/api/v1/students/import", {
        method: "POST",
        credentials: "include",
        headers: sessionKey ? { "X-Session-Key": sessionKey } : undefined,
        body,
      });
      const payload = (await response.json().catch(() => null)) as { message?: string; accepted?: number; rejected?: number; created?: number; skipped?: Array<{ row: number; name: string; reason: string }>; students?: Array<{ row: number; name: string; studentId: string; rollNumber: number; academicYearId: string }> } | null;
      if (!response.ok || !payload || !payload.skipped) {
        throw new Error(payload?.message ?? "Could not import students.");
      }
      const accepted = payload.accepted ?? payload.created ?? 0;
      const rejected = payload.rejected ?? payload.skipped.length;
      const students = payload.students ?? [];
      setImportReport({ accepted, rejected, skipped: payload.skipped, students });
      const placedYear = students.find((student) => student.academicYearId)?.academicYearId;
      if (placedYear) {
        const next = { yearId: placedYear, classId: "ALL", sectionId: "ALL", status: "ALL" };
        setDraft(next);
        setApplied(next);
        setPage(1);
      }
      setReloadKey((current) => current + 1);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not import students.");
    } finally {
      setImporting(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">Student list</h2>
          <p className="mt-0.5 text-xs sm:text-sm text-slate-500">Students and their parents in {appliedYear?.name ?? "the selected year"}.</p>
        </div>
        <div className="grid grid-cols-2 sm:flex sm:flex-wrap gap-2 w-full sm:w-auto">
          <button type="button" className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-3 sm:px-4 py-2.5 text-xs sm:text-sm font-semibold text-slate-700 hover:bg-slate-50 shadow-2xs" onClick={() => downloadSheet("template")}>
            <Download className="h-4 w-4 shrink-0 text-slate-400" />
            <span>Template</span>
          </button>
          <button type="button" className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-3 sm:px-4 py-2.5 text-xs sm:text-sm font-semibold text-slate-700 hover:bg-slate-50 shadow-2xs" onClick={() => downloadSheet("export")}>
            <Download className="h-4 w-4 shrink-0 text-slate-400" />
            <span>Export</span>
          </button>
          <label className={`inline-flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-blue-200 bg-white px-3 sm:px-4 py-2.5 text-xs sm:text-sm font-semibold text-blue-700 hover:bg-blue-50 shadow-2xs ${importing ? "pointer-events-none opacity-60" : ""}`}>
            <Upload className="h-4 w-4 shrink-0 text-blue-600" />
            <span>{importing ? "Importing..." : "Import"}</span>
            <input className="hidden" type="file" accept=".xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv" onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (file) void importSheet(file);
            }} />
          </label>
          <Link className="inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-3 sm:px-4 py-2.5 text-xs sm:text-sm font-semibold text-white shadow-xs hover:bg-blue-500" to="/school/students/new">
            <Plus className="h-4 w-4 shrink-0" />
            <span>Add student</span>
          </Link>
        </div>
      </div>

      {/* Responsive Summary KPI Cards */}
      <div className="flex gap-2.5 overflow-x-auto pb-1 scrollbar-none sm:grid sm:grid-cols-3 lg:grid-cols-5">
        {summaryCards.map((card, idx) => (
          <article key={card.label} className={`flex items-center gap-2.5 rounded-xl border border-slate-200/80 bg-white p-3 shadow-xs shrink-0 min-w-[135px] sm:min-w-0 ${idx === 4 ? "sm:col-span-3 lg:col-span-1" : ""}`}>
            <div className={`grid h-8 w-8 shrink-0 place-items-center rounded-lg ${card.tone}`}>{card.icon}</div>
            <div className="min-w-0">
              <p className="text-lg font-bold leading-5 text-slate-950">{card.value}</p>
              <p className="truncate text-[11px] font-medium text-slate-500">{card.label}</p>
            </div>
          </article>
        ))}
      </div>

      {/* Mobile Filter Toggle */}
      <div className="md:hidden">
        <button
          type="button"
          onClick={() => setFilterExpanded((prev) => !prev)}
          className="flex w-full items-center justify-between rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-bold text-slate-700 shadow-2xs"
        >
          <div className="flex items-center gap-2 truncate">
            <Filter className="h-4 w-4 text-blue-600 shrink-0" />
            <span className="truncate">Filters & Class Scope</span>
            <span className="rounded-full bg-blue-50 px-2 py-0.5 text-[10px] font-bold text-blue-700 shrink-0">
              {appliedYear?.name || "Active"}
            </span>
          </div>
          <ChevronDown className={`h-4 w-4 text-slate-400 shrink-0 transition-transform ${filterExpanded ? "rotate-180" : ""}`} />
        </button>
      </div>

      {/* Filter Panel (Collapsible on mobile, always grid on desktop) */}
      <div className={`${filterExpanded ? "grid" : "hidden md:grid"} grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-[1fr_1fr_1fr_1fr_auto_auto] gap-2.5 rounded-2xl border border-slate-200 bg-white p-3 shadow-xs`}>
        <label className="relative">
          <CalendarDays className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-blue-600" />
          <select
            className="h-10 w-full appearance-none rounded-xl border border-slate-200 bg-slate-50/70 py-2 pl-10 pr-3 text-xs sm:text-sm text-slate-700 font-medium focus:bg-white focus:border-blue-600"
            value={draft.yearId}
            onChange={(event) => {
              const next = { yearId: event.target.value, classId: "ALL", sectionId: "ALL", status: draft.status };
              setDraft(next);
              setApplied(next);
              setPage(1);
            }}
          >
            {years.map((year) => <option key={year.id} value={year.id}>{year.name}{year.isCurrent ? " (Current)" : ""}</option>)}
          </select>
        </label>
        <label className="relative">
          <GraduationCap className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-blue-600" />
          <select
            className="h-10 w-full appearance-none rounded-xl border border-slate-200 bg-slate-50/70 py-2 pl-10 pr-3 text-xs sm:text-sm text-slate-700 font-medium focus:bg-white focus:border-blue-600"
            value={draft.classId}
            onChange={(event) => {
              const next = { ...draft, classId: event.target.value, sectionId: "ALL" };
              setDraft(next);
              setApplied(next);
              setPage(1);
            }}
          >
            <option value="ALL">All classes</option>
            {classOptions.map((item) => <option key={item.id} value={item.id}>{levelLabels[item.level] ?? item.level}</option>)}
          </select>
        </label>
        <label className="relative">
          <BookOpen className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-blue-600" />
          <select
            className="h-10 w-full appearance-none rounded-xl border border-slate-200 bg-slate-50/70 py-2 pl-10 pr-3 text-xs sm:text-sm text-slate-700 font-medium focus:bg-white focus:border-blue-600"
            value={draft.sectionId}
            disabled={draft.classId === "ALL"}
            onChange={(event) => {
              const next = { ...draft, sectionId: event.target.value };
              setDraft(next);
              setApplied(next);
              setPage(1);
            }}
          >
            <option value="ALL">All sections</option>
            {sectionOptions.map((item) => <option key={item.id} value={item.id}>Section {item.name}</option>)}
          </select>
        </label>
        <label className="relative">
          <ClipboardList className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-blue-600" />
          <select
            className="h-10 w-full appearance-none rounded-xl border border-slate-200 bg-slate-50/70 py-2 pl-10 pr-3 text-xs sm:text-sm text-slate-700 font-medium focus:bg-white focus:border-blue-600"
            value={draft.status}
            onChange={(event) => {
              const next = { ...draft, status: event.target.value };
              setDraft(next);
              setApplied(next);
              setPage(1);
            }}
          >
            <option value="ALL">All students</option>
            <option value="ACTIVE">Active</option>
            <option value="RETAINED">Retained</option>
            <option value="TRANSFERRED">Transferred</option>
            <option value="INACTIVE">Inactive</option>
          </select>
        </label>
        <div className="grid grid-cols-2 gap-2 sm:col-span-2 xl:col-span-2 xl:flex xl:items-center">
          <button type="button" className="h-10 w-full xl:w-auto rounded-xl bg-blue-600 px-4 text-xs sm:text-sm font-semibold text-white hover:bg-blue-500 shadow-xs" onClick={() => { setApplied(draft); setPage(1); setFilterExpanded(false); }}>Apply filter</button>
          <button type="button" className="h-10 w-full xl:w-auto rounded-xl border border-slate-200 px-4 text-xs sm:text-sm font-semibold text-slate-600 hover:bg-slate-50" onClick={resetFilters}>Clear</button>
        </div>
      </div>
      {years.find((y) => y.id === applied.yearId && !y.isCurrent) ? (
        <div className="flex items-center gap-2.5 rounded-2xl border border-amber-200 bg-amber-50/80 px-4 py-3 text-xs sm:text-sm text-amber-900 shadow-xs">
          <CalendarDays className="h-5 w-5 text-amber-600 shrink-0" />
          <div>
            <span className="font-bold">Viewing Historical Directory: Academic Year {years.find((y) => y.id === applied.yearId)?.name}</span>
            <span className="ml-2 text-xs text-amber-700">Displaying historical cohorts and outcomes.</span>
          </div>
        </div>
      ) : null}
      {error ? <p className="text-red-600 text-sm">{error}</p> : null}
      {importReport ? (
        <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="font-semibold text-slate-900">Import result</h3>
              <p className="mt-1 text-xs text-slate-500">Student ID and Roll no. assigned automatically where empty.</p>
            </div>
            <button type="button" className="grid h-8 w-8 place-items-center rounded-lg text-slate-500 hover:bg-slate-100" onClick={() => setImportReport(null)} aria-label="Close import result"><X className="h-4 w-4" /></button>
          </div>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <article className="rounded-xl bg-emerald-50 px-3 py-3">
              <p className="text-2xl font-bold text-emerald-700">{importReport.accepted}</p>
              <p className="text-xs font-semibold text-emerald-800">Accepted</p>
            </article>
            <article className="rounded-xl bg-rose-50 px-3 py-3">
              <p className="text-2xl font-bold text-rose-700">{importReport.rejected}</p>
              <p className="text-xs font-semibold text-rose-800">Rejected</p>
            </article>
          </div>
          {importReport.students.length ? (
            <ul className="mt-3 max-h-48 space-y-1 overflow-auto text-xs text-emerald-800">
              {importReport.students.map((item) => <li key={`${item.row}-${item.studentId}`}>Row {item.row}: {item.name}. ID {item.studentId}. Roll {item.rollNumber}</li>)}
            </ul>
          ) : null}
          {importReport.skipped.length ? (
            <ul className="mt-3 max-h-48 space-y-1 overflow-auto text-xs text-rose-700">
              {importReport.skipped.map((item) => <li key={`${item.row}-${item.name}`}>Row {item.row}: {item.name}. {item.reason}</li>)}
            </ul>
          ) : null}
        </section>
      ) : null}

      {/* Directory Section */}
      <section className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 px-4 py-3">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="font-bold text-sm sm:text-base text-slate-900">Students ({filtered.length})</h3>
              <p className="text-xs text-slate-500">{appliedClass ? (levelLabels[appliedClass.level] ?? appliedClass.level) : "All classes"}{appliedSection ? ` · Section ${appliedSection.name}` : ""}</p>
            </div>
            {/* Mobile View Toggle */}
            <div className="flex items-center gap-1 bg-slate-100 p-0.5 rounded-lg sm:hidden">
              <button
                type="button"
                onClick={() => setMobileView("cards")}
                className={`p-1.5 rounded-md text-xs font-semibold ${mobileView === "cards" ? "bg-white text-blue-600 shadow-2xs" : "text-slate-500"}`}
                title="Card View"
              >
                <LayoutGrid className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setMobileView("table")}
                className={`p-1.5 rounded-md text-xs font-semibold ${mobileView === "table" ? "bg-white text-blue-600 shadow-2xs" : "text-slate-500"}`}
                title="Table View"
              >
                <List className="h-4 w-4" />
              </button>
            </div>
          </div>
          <label className="flex w-full sm:w-72 items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3">
            <Search className="h-4 w-4 text-slate-400 shrink-0" />
            <input className="w-full bg-transparent py-2 text-xs sm:text-sm outline-none" placeholder="Search name, ID, parent..." value={q} onChange={(event) => { setQ(event.target.value); setPage(1); }} />
          </label>
        </div>

        {/* Mobile Cards View (< sm) */}
        {mobileView === "cards" ? (
          <div className="divide-y divide-slate-100 sm:hidden">
            {visible.map((row, idx) => {
              const prev = idx > 0 ? visible[idx - 1] : null;
              const showGroupHeader = (applied.classId === "ALL" || applied.sectionId === "ALL") && (!prev || prev.level !== row.level || prev.section !== row.section);
              const groupCount = filtered.filter((s) => s.level === row.level && s.section === row.section).length;
              return (
                <div key={row.id}>
                  {showGroupHeader && (
                    <div className="flex items-center justify-between bg-slate-100/90 px-3.5 py-2 text-xs font-bold text-slate-800 border-y border-slate-200/80">
                      <div className="flex items-center gap-2">
                        <GraduationCap className="h-4 w-4 text-blue-600" />
                        <span>{row.level} — Section {row.section}</span>
                      </div>
                      <span className="rounded-full bg-white px-2 py-0.5 text-[11px] font-semibold text-blue-700 shadow-2xs border border-slate-200/60">
                        {groupCount} {groupCount === 1 ? "student" : "students"}
                      </span>
                    </div>
                  )}
                  <div className="p-3.5 space-y-2.5">
                    <div className="flex items-start justify-between gap-2.5">
                      <div className="flex items-center gap-3 min-w-0">
                        <Avatar name={row.name} seed={row.permanentId} photoUrl={row.photoUrl} role="STUDENT" size="md" />
                        <div className="min-w-0">
                          <Link to={`/school/students/${row.id}${applied.yearId ? `?yearId=${encodeURIComponent(applied.yearId)}` : ""}`} className="font-bold text-sm text-slate-900 truncate block hover:text-blue-600">
                            {row.name}
                          </Link>
                          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 font-mono mt-0.5">
                            <span>{row.permanentId}</span>
                            {row.rollNumber ? <span>· Roll #{row.rollNumber}</span> : null}
                            {row.previousSchool && (
                              <span className="inline-flex items-center gap-1 rounded-md bg-indigo-50 border border-indigo-200/70 px-2 py-0.5 text-[10px] font-bold text-indigo-700 font-sans">
                                <ArrowLeftRight className="h-3 w-3 text-indigo-500" /> Transferred from {row.previousSchool}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                      <StudentStatusBadge status={row.listStatus ?? "ACTIVE"} />
                    </div>

                    <div className="grid grid-cols-2 gap-2 text-xs bg-slate-50/70 p-2.5 rounded-xl border border-slate-100">
                      <div>
                        <span className="text-slate-400 block text-[10px] uppercase font-bold">Class & Section</span>
                        <span className="font-semibold text-slate-700">{row.level} - Sec {row.section}</span>
                      </div>
                      <div>
                        <span className="text-slate-400 block text-[10px] uppercase font-bold">Parent / Contact</span>
                        <span className="font-semibold text-slate-700 truncate block">{row.parent || row.parentPhone || "—"}</span>
                      </div>
                    </div>

                    <div className="flex items-center justify-between pt-1">
                      <Link
                        to={`/school/students/${row.id}${applied.yearId ? `?yearId=${encodeURIComponent(applied.yearId)}` : ""}`}
                        className="inline-flex items-center gap-1.5 text-xs font-bold text-blue-600 hover:text-blue-700"
                      >
                        <Eye className="h-3.5 w-3.5" /> View Profile
                      </Link>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setToggleTarget(row)}
                          className={`p-1.5 rounded-lg text-xs font-semibold transition ${(row.listStatus ?? "ACTIVE") === "ACTIVE" ? "text-amber-600 hover:bg-amber-50" : "text-emerald-600 hover:bg-emerald-50"
                            }`}
                          title={(row.listStatus ?? "ACTIVE") === "ACTIVE" ? "Deactivate Student" : "Activate Student"}
                        >
                          <ShieldAlert className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(row)}
                          className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50"
                          title="Delete Student"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
            {!filtered.length ? <p className="px-4 py-10 text-center text-xs text-slate-500">No students match these filters.</p> : null}
          </div>
        ) : null}

        {/* Standard Data Table (Visible on sm+ and when table view selected on mobile) */}
        <div className={`overflow-x-auto ${mobileView === "cards" ? "hidden sm:block" : "block"}`}>
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50/80 text-xs font-semibold text-slate-500 uppercase tracking-wider border-b border-slate-100">
              <tr>
                {["Profile", "Student ID", "Roll", "Name", "Class", "Sec", "Parent / Contact", "Status", "Actions"].map((heading) => (
                  <th key={heading} className="px-3 py-3 font-semibold whitespace-nowrap">{heading}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {visible.map((row, idx) => {
                const prev = idx > 0 ? visible[idx - 1] : null;
                const showGroupHeader = (applied.classId === "ALL" || applied.sectionId === "ALL") && (!prev || prev.level !== row.level || prev.section !== row.section);
                const groupCount = filtered.filter((s) => s.level === row.level && s.section === row.section).length;
                return (
                  <Fragment key={row.id}>
                    {showGroupHeader && (
                      <tr className="bg-slate-100/80 border-y border-slate-200">
                        <td colSpan={9} className="px-3 py-2">
                          <div className="flex items-center justify-between">
                            <div className="flex items-center gap-2">
                              <GraduationCap className="h-4 w-4 text-blue-600" />
                              <span className="font-bold text-xs text-slate-800 uppercase tracking-wide">
                                {row.level} — Section {row.section}
                              </span>
                            </div>
                            <span className="rounded-full bg-white px-2.5 py-0.5 text-[11px] font-semibold text-blue-700 shadow-2xs border border-slate-200/60">
                              {groupCount} {groupCount === 1 ? "student" : "students"}
                            </span>
                          </div>
                        </td>
                      </tr>
                    )}
                    <tr className="border-t border-slate-100 hover:bg-slate-50/70 transition-colors">
                      <td className="px-3 py-3 whitespace-nowrap">
                        {row.photoUrl ? (
                          <button type="button" className="rounded-full ring-2 ring-transparent transition hover:ring-blue-200" title="View photo" onClick={() => setPhotoPreview({ url: row.photoUrl!, name: row.name })}>
                            <Avatar name={row.name} seed={row.permanentId} photoUrl={row.photoUrl} role="STUDENT" size="sm" />
                          </button>
                        ) : (
                          <Avatar name={row.name} seed={row.permanentId} role="STUDENT" size="sm" />
                        )}
                      </td>
                      <td className="px-3 py-3 font-mono text-xs font-semibold text-slate-600 whitespace-nowrap">{row.permanentId}</td>
                      <td className="px-3 py-3 text-slate-600 whitespace-nowrap">{row.rollNumber ?? "—"}</td>
                      <td className="px-3 py-3 font-semibold text-slate-900">
                        <div className="flex flex-wrap items-center gap-1.5 max-w-[200px]">
                          <span className="truncate">{row.name}</span>
                          {row.previousSchool && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 border border-indigo-200/80 px-2 py-0.5 text-[10px] font-bold text-indigo-700" title={`Transferred from ${row.previousSchool}`}>
                              <ArrowLeftRight className="h-3 w-3 text-indigo-500" /> From {row.previousSchool}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-3 py-3 text-slate-700 whitespace-nowrap">{row.level}</td>
                      <td className="px-3 py-3 text-slate-700 whitespace-nowrap">{row.section}</td>
                      <td className="px-3 py-3">
                        <p className="font-medium text-slate-800 truncate max-w-[170px]">{row.parent ?? "—"}</p>
                        <p className="text-xs text-slate-500 truncate max-w-[170px]">{row.parentPhone || row.parentEmail || "—"}</p>
                      </td>
                      <td className="px-3 py-3 whitespace-nowrap"><StudentStatusBadge status={row.listStatus ?? "ACTIVE"} /></td>
                      <td className="px-3 py-3 whitespace-nowrap">
                        <div className="flex items-center gap-1.5">
                          <Link className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:text-blue-700" to={`/school/students/${row.id}${applied.yearId ? `?yearId=${encodeURIComponent(applied.yearId)}` : ""}`}>
                            <Eye className="h-3.5 w-3.5" /> View
                          </Link>
                          <button
                            type="button"
                            onClick={() => setToggleTarget(row)}
                            className={`p-1.5 rounded-lg text-xs font-semibold transition ${(row.listStatus ?? "ACTIVE") === "ACTIVE"
                              ? "text-amber-600 hover:bg-amber-50"
                              : "text-emerald-600 hover:bg-emerald-50"
                              }`}
                            title={(row.listStatus ?? "ACTIVE") === "ACTIVE" ? "Deactivate Student" : "Activate Student"}
                          >
                            <ShieldAlert className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(row)}
                            className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 hover:text-rose-700 transition"
                            title="Delete Student"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  </Fragment>
                );
              })}
            </tbody>
          </table>
          {!filtered.length ? <p className="px-4 py-10 text-center text-sm text-slate-500">No students match these filters.</p> : null}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 px-4 py-3 text-sm text-slate-500">
          <span>{filtered.length ? `Showing ${(currentPage - 1) * 10 + 1} to ${Math.min(currentPage * 10, filtered.length)} of ${filtered.length} students` : "Showing 0 students"}</span>
          <div className="flex items-center gap-1">
            <span className="mr-2 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-600">10 per page</span>
            <button type="button" className="grid h-8 w-8 place-items-center rounded-lg border border-slate-200 disabled:opacity-40" disabled={currentPage <= 1} onClick={() => setPage(currentPage - 1)} aria-label="Previous page">‹</button>
            {listPages(currentPage, pageCount).map((item, index) => (
              item === "…" ? (
                <span key={`gap-${index}`} className="px-1 text-slate-400">…</span>
              ) : (
                <button key={item} type="button" className={`grid h-8 min-w-8 place-items-center rounded-lg px-2 text-sm font-semibold ${item === currentPage ? "bg-blue-600 text-white" : "border border-slate-200 text-slate-600 hover:bg-slate-50"}`} onClick={() => setPage(item)}>{item}</button>
              )
            ))}
            <button type="button" className="grid h-8 w-8 place-items-center rounded-lg border border-slate-200 disabled:opacity-40" disabled={currentPage >= pageCount} onClick={() => setPage(currentPage + 1)} aria-label="Next page">›</button>
          </div>
        </div>
      </section>
      {photoPreview ? (
        <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/70 p-4" onClick={() => setPhotoPreview(null)}>
          <div className="w-full max-w-xl overflow-hidden rounded-3xl bg-white shadow-2xl" onClick={(event) => event.stopPropagation()}>
            <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
              <p className="font-semibold text-slate-900">{photoPreview.name}</p>
              <button type="button" className="grid h-8 w-8 place-items-center rounded-lg text-slate-500 hover:bg-slate-100" onClick={() => setPhotoPreview(null)} aria-label="Close photo"><X className="h-5 w-5" /></button>
            </div>
            <img src={photoPreview.url} alt={photoPreview.name} className="max-h-[75vh] w-full bg-slate-100 object-contain" />
          </div>
        </div>
      ) : null}
      {/* Toggle Student Status ConfirmModal */}
      <ConfirmModal
        isOpen={Boolean(toggleTarget)}
        onClose={() => setToggleTarget(null)}
        onConfirm={handleConfirmToggleStudent}
        title={(toggleTarget?.listStatus ?? "ACTIVE") === "ACTIVE" ? "Deactivate Student" : "Activate Student"}
        targetName={toggleTarget?.name}
        targetType="Student / Arday"
        description={
          (toggleTarget?.listStatus ?? "ACTIVE") === "ACTIVE"
            ? `Are you sure you want to deactivate ${toggleTarget?.name}? The student status will become Inactive.`
            : `Are you sure you want to activate ${toggleTarget?.name}?`
        }
        confirmText={(toggleTarget?.listStatus ?? "ACTIVE") === "ACTIVE" ? "Deactivate Student" : "Activate"}
        cancelText="Cancel"
        isDestructive={(toggleTarget?.listStatus ?? "ACTIVE") === "ACTIVE"}
      />

      {/* Delete Student ConfirmModal */}
      <ConfirmModal
        isOpen={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDeleteStudent}
        title="Delete Student"
        targetName={deleteTarget?.name}
        targetType="Student"
        description={`Are you sure you want to permanently delete student (${deleteTarget?.name})? All enrollment history, attendance records, and exam results will be permanently removed. This action cannot be undone.`}
        confirmText="Yes, Delete Student"
        cancelText="Cancel"
        isDestructive={true}
        requireKeyword="DELETE"
      />
    </div>
  );
}

function listPages(current: number, total: number) {
  if (total <= 7) return Array.from({ length: total }, (_, index) => index + 1);
  const items: Array<number | "…"> = [1];
  const start = Math.max(2, current - 1);
  const end = Math.min(total - 1, current + 1);
  if (start > 2) items.push("…");
  for (let page = start; page <= end; page += 1) items.push(page);
  if (end < total - 1) items.push("…");
  items.push(total);
  return items;
}

function FormCard({
  icon,
  title,
  subtitle,
  extra,
  children,
}: {
  icon: ReactNode;
  title: string;
  subtitle: string;
  extra?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="mb-5 flex items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-blue-50 text-blue-600">{icon}</div>
          <div>
            <h2 className="font-semibold text-slate-900">{title}</h2>
            <p className="text-sm text-slate-500">{subtitle}</p>
          </div>
        </div>
        {extra}
      </div>
      {children}
    </section>
  );
}

const inputClass = "mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-800 outline-none placeholder:text-slate-400 focus:border-blue-400";

export function NewStudentPage() {
  return <NewStudentRegistrationForm />;
}

type Profile = {
  id: string;
  permanentId: string;
  secondaryPermanentId: string | null;
  firstName: string;
  fatherName: string;
  grandfatherName: string;
  motherName?: string | null;
  gender: string;
  dateOfBirth: string;
  admissionDate?: string | null;
  phone: string | null;
  nationalId: string | null;
  nationality?: string | null;
  placeOfBirth?: string | null;
  address?: string | null;
  emergencyContactName?: string | null;
  emergencyContactPhone?: string | null;
  previousSchool: { id: string; name: string; code: string } | null;
  previousSchoolName?: string | null;
  previousClass: string | null;
  leavingYear: string | null;
  transferCertificateNo: string | null;
  staffNotes: string | null;
  status: string;
  school?: { id: string; name: string };
  portalStatus: string;
  hasLogin: boolean;
  email: string | null;
  photoUrl: string | null;
  guardians: Array<{
    relationship: string;
    guardian: {
      id: string;
      publicId: string;
      firstName: string;
      lastName: string;
      phone: string;
      email: string | null;
      nationalId: string | null;
      dateOfBirth?: string | null;
      photoUrl?: string | null;
      user: { email: string; status: string } | null;
    };
  }>;
  attendanceStats: {
    present: number;
    absent: number;
    late: number;
    excused: number;
    total: number;
    rate: number | null;
  };
  averages: { term1: number | null; term2: number | null; combined: number | null; term1Status?: string; term2Status?: string; combinedStatus?: string; year?: string | null; level?: string | null; section?: string | null; outcome?: string | null };
  placement: { enrollmentId: string; year: string; sectionId: string; sections: Array<{ id: string; label: string }> } | null;
  fees: Array<{
    id: string;
    title: string;
    type: string;
    amount: number;
    discountAmount?: number;
    paidAmount: number;
    balance: number;
    status: string;
    year: string;
    payments: Array<{ receiptNumber: string; amount: number }>;
  }>;
  feeSummary?: {
    totalExpected: number;
    totalPaid: number;
    outstandingBalance: number;
  };
  transfers: Array<{ id: string; status: string; note: string | null; createdAt: string }>;
  alumniRecords: Array<{ fromLevel: string; schoolName: string; reason: string; createdAt: string }>;
  externalExamRecords?: Array<{
    id: string;
    subject: string;
    marksObtained: number;
    originalMarks?: number | null;
    maxMarks: number | null;
    term?: "TERM_1" | "TERM_2";
    gradeOrClass: string | null;
    examYear: string | null;
    originSchool: string | null;
    source?: string;
    isVerified: boolean;
    verifiedAt: string | null;
    notes: string | null;
    createdByName?: string | null;
    updatedByName?: string | null;
    updatedAt?: string;
    createdAt: string;
    revisions?: Array<{
      id: string;
      previousMarks: number;
      newMarks: number;
      reason: string;
      editedByName: string;
      createdAt: string;
    }>;
  }>;
  timeline: Array<{ at: string; type: string; label: string }>;
  currentEnrollment?: Profile["enrollments"][number] | null;
  previousEnrollments?: Profile["enrollments"];
  enrollments: Array<{
    id: string;
    schoolId?: string;
    schoolName: string;
    schoolCode?: string;
    isCurrentSchool?: boolean;
    status: string;
    externalTransfer?: {
      id: string;
      certificateNumber: string;
      destinationSchoolName: string | null;
      reason: string | null;
      status: string;
      confirmedAt: string | null;
    } | null;
    outcome?: { code: string; label: string; detail: string };
    promotionDecision?: {
      outcome: string;
      isSpecialDecision?: boolean;
      evaluationBasis?: string | null;
      decisionReason?: string | null;
      authorizedByName?: string | null;
      decidedAt?: string | null;
    } | null;
    examination?: {
      term1: TermSnapshot;
      term2: TermSnapshot;
      overall: { average: number | null; status: string; obtained: number; possible: number; evaluationBasis?: "FULL_YEAR" | "TERM_2_ONLY" };
    } | null;
    level: string;
    rollNumber: number;
    studentNumber: string;
    academicYear: { id?: string; name: string; isCurrent?: boolean };
    section: { id: string; name: string };
    subjects: Array<{
      id: string;
      name: string;
      teacher: string | null;
      result: string;
      terms: Array<{ term: string; result: string }>;
    }>;
    attendance: Array<{ date: string; session: string; status: string }>;
  }>;
};

const tabs = ["Profile", "Attendance", "Subjects", "Results", "Fees", "Conduct", "Documents", "Timeline"] as const;

type DocRow = {
  id: string;
  kind: string;
  title: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  status: string;
  rejectReason: string | null;
};

type AssignableTeacher = {
  id: string;
  publicId: string;
  name: string;
  isActive: boolean;
  status: string;
};

export function StudentProfilePage() {
  const { studentId } = useParams();
  const [searchParams] = useSearchParams();
  const requestedYearId = searchParams.get("yearId");
  const navigate = useNavigate();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [docs, setDocs] = useState<DocRow[]>([]);
  const [docKind, setDocKind] = useState("BIRTH_CERTIFICATE");
  const [docTitle, setDocTitle] = useState("");
  const [docFile, setDocFile] = useState<File | null>(null);
  const [tab, setTab] = useState<(typeof tabs)[number]>("Profile");
  const [selectedAcademicYearId, setSelectedAcademicYearId] = useState<string>(requestedYearId || "ALL");
  const [showLinkGuardian, setShowLinkGuardian] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [passwordLink, setPasswordLink] = useState<{ url: string; email?: string } | null>(null);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteBusy, setInviteBusy] = useState(false);
  const [inviteError, setInviteError] = useState("");
  const [photoBusy, setPhotoBusy] = useState(false);
  const [viewImage, setViewImage] = useState<string | null>(null);
  const [placementSection, setPlacementSection] = useState("");
  const [moveClass, setMoveClass] = useState("");
  const [moveOpen, setMoveOpen] = useState(false);
  const [movingStudent, setMovingStudent] = useState(false);
  const [assignableTeachers, setAssignableTeachers] = useState<AssignableTeacher[]>([]);
  const [assignTarget, setAssignTarget] = useState<{ sectionId: string; subjectId: string; subjectName: string } | null>(null);
  const [assignTeacherId, setAssignTeacherId] = useState("");
  const [assigningTeacher, setAssigningTeacher] = useState(false);
  const [editing, setEditing] = useState(false);
  const [editBusy, setEditBusy] = useState(false);
  const [transferClassOpen, setTransferClassOpen] = useState(false);
  const [linkParentOpen, setLinkParentOpen] = useState(false);
  const [linkParentBusy, setLinkParentBusy] = useState(false);
  const [docPreview, setDocPreview] = useState<DocRow | null>(null);
  const [docRejectTarget, setDocRejectTarget] = useState<DocRow | null>(null);
  const [docRejectReason, setDocRejectReason] = useState("Unclear scan");
  const [docArchiveTarget, setDocArchiveTarget] = useState<DocRow | null>(null);
  const [docArchiveReason, setDocArchiveReason] = useState("Superseded");
  const [docActionBusy, setDocActionBusy] = useState(false);
  const [previousSchools, setPreviousSchools] = useState<Array<{ id: string; name: string; code: string }>>([]);
  const [attendanceYearFilter, setAttendanceYearFilter] = useState<string>("ALL");
  const [attendanceMonthFilter, setAttendanceMonthFilter] = useState<string>("ALL");
  const [editForm, setEditForm] = useState({
    firstName: "",
    fatherName: "",
    grandfatherName: "",
    motherName: "",
    phone: "",
    nationalId: "",
    nationality: "",
    placeOfBirth: "",
    address: "",
    emergencyContactName: "",
    emergencyContactPhone: "",
    gender: "MALE",
    dateOfBirth: "",
    admissionDate: "",
    notes: "",
    previousClass: "",
    leavingYear: "",
    transferCertificateNo: "",
    previousSchoolId: "",
    previousSchoolName: "",
    email: "",
  });
  const [guardianQuery, setGuardianQuery] = useState("");
  const [guardianHits, setGuardianHits] = useState<Array<{ id: string; publicId: string; firstName: string; lastName: string; phone: string; email: string | null; portalStatus?: string; photoUrl?: string | null }>>([]);
  const [conductReports, setConductReports] = useState<Array<{
    id: string;
    reportNumber: string;
    category: string;
    severity: string;
    isPositive: boolean;
    title: string;
    description: string;
    incidentDate: string;
    status: string;
    classLabel: string;
    sectionName: string;
    academicYear: string;
    isParentVisible: boolean;
    isStudentVisible: boolean;
    fine?: { id: string; invoiceNumber: string; fineCategoryLabel: string; amountUsd: number; paidUsd: number; status: string } | null;
  }>>([]);
  const [conductLoading, setConductLoading] = useState(false);
  const [isManagingGuardians, setIsManagingGuardians] = useState(false);
  const [parentAssignMode, setParentAssignMode] = useState<"search" | "new">("search");
  const [relationship, setRelationship] = useState("GUARDIAN");

  useEffect(() => {
    if (!profile?.id) return;
    setConductLoading(true);
    api<{ reports: typeof conductReports }>(`/api/v1/school/conduct/reports?studentId=${encodeURIComponent(profile.id)}`)
      .then((res) => setConductReports(res.reports || []))
      .catch(() => setConductReports([]))
      .finally(() => setConductLoading(false));
  }, [profile?.id]);

  useEffect(() => {
    if (!showLinkGuardian && !isManagingGuardians && !linkParentOpen) return;
    const q = guardianQuery.trim();
    if (q.length < 2) {
      setGuardianHits([]);
      return;
    }
    const timer = setTimeout(() => {
      api<typeof guardianHits>(`/api/v1/guardians?q=${encodeURIComponent(q)}`)
        .then((res) => setGuardianHits(res || []))
        .catch(() => setGuardianHits([]));
    }, 250);
    return () => clearTimeout(timer);
  }, [guardianQuery, showLinkGuardian, isManagingGuardians, linkParentOpen]);
  const [newGuardian, setNewGuardian] = useState({ firstName: "", lastName: "", phone: "", email: "", dateOfBirth: "", nationalId: "" });
  const [parentPhoto, setParentPhoto] = useState<File | null>(null);
  const [parentPhotoPreview, setParentPhotoPreview] = useState("");
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [toggleOpen, setToggleOpen] = useState(false);
  const [moreActionsOpen, setMoreActionsOpen] = useState(false);

  // External Term 1 Academic Records UI State
  type ExtRowInput = { subject: string; marksObtained: string; maxMarks: string; notes: string };
  type ExtExcelPreviewRow = {
    rowNumber: number;
    subject: string;
    marksObtained: number;
    maxMarks: number;
    notes: string;
    error: string | null;
  };
  const [extModalOpen, setExtModalOpen] = useState(false);
  const [extMode, setExtMode] = useState<"manual" | "excel">("manual");
  const [extOriginSchool, setExtOriginSchool] = useState("");
  const [extGradeOrClass, setExtGradeOrClass] = useState("");
  const [extExamYear, setExtExamYear] = useState("");
  const [extTerm, setExtTerm] = useState<"TERM_1" | "TERM_2">("TERM_1");
  const [extVerified, setExtVerified] = useState(true);
  const [extRows, setExtRows] = useState<ExtRowInput[]>([{ subject: "", marksObtained: "", maxMarks: "100", notes: "" }]);
  const [extPreviewRows, setExtPreviewRows] = useState<ExtExcelPreviewRow[]>([]);
  const [extFileName, setExtFileName] = useState("");
  const [extBusy, setExtBusy] = useState(false);
  const [extError, setExtError] = useState("");
  const [extEditTarget, setExtEditTarget] = useState<NonNullable<Profile["externalExamRecords"]>[number] | null>(null);
  const [extEditMarks, setExtEditMarks] = useState("");
  const [extEditMaxMarks, setExtEditMaxMarks] = useState("100");
  const [extEditReason, setExtEditReason] = useState("");
  const [extEditNotes, setExtEditNotes] = useState("");
  const [extHistoryTarget, setExtHistoryTarget] = useState<NonNullable<Profile["externalExamRecords"]>[number] | null>(null);
  const [extVerifyBusyId, setExtVerifyBusyId] = useState<string | null>(null);

  async function handleConfirmToggleProfile() {
    if (!profile) return;
    setError("");
    try {
      const res = await api<{ ok: boolean; status: string }>(`/api/v1/students/${profile.id}/toggle-status`, { method: "POST" });
      setMessage(`Student status changed to ${res.status}.`);
      setToggleOpen(false);
      await loadProfile();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not toggle status.");
    }
  }

  async function handleConfirmDeleteProfile() {
    if (!profile) return;
    setError("");
    try {
      await api(`/api/v1/students/${profile.id}`, { method: "DELETE" });
      navigate("/school/students");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not delete student.");
    }
  }

  async function loadProfile() {
    if (!studentId) return;
    const data = await api<Profile>(`/api/v1/students/${studentId}`);
    setProfile(data);
    setEditForm({
      firstName: data.firstName,
      fatherName: data.fatherName,
      grandfatherName: data.grandfatherName,
      motherName: data.motherName ?? "",
      phone: data.phone ?? "",
      nationalId: data.nationalId ?? "",
      nationality: data.nationality ?? "",
      placeOfBirth: data.placeOfBirth ?? "",
      address: data.address ?? "",
      emergencyContactName: data.emergencyContactName ?? "",
      emergencyContactPhone: data.emergencyContactPhone ?? "",
      gender: data.gender,
      dateOfBirth: data.dateOfBirth.slice(0, 10),
      admissionDate: data.admissionDate ? data.admissionDate.slice(0, 10) : "",
      notes: data.staffNotes ?? "",
      previousClass: data.previousClass ?? "",
      leavingYear: data.leavingYear ?? "",
      transferCertificateNo: data.transferCertificateNo ?? "",
      previousSchoolId: data.previousSchool?.id ?? "",
      previousSchoolName: data.previousSchoolName ?? "",
      email: data.email ?? "",
    });
  }

  async function loadDocs() {
    if (!studentId) return;
    setDocs(await api<DocRow[]>(`/api/v1/students/${studentId}/documents`));
  }

  useEffect(() => {
    loadProfile().catch((caught: unknown) => setError(caught instanceof Error ? caught.message : "Could not load the student."));
    loadDocs().catch(() => undefined);
    api<Array<{ id: string; name: string; code: string }>>("/api/v1/previous-schools").then(setPreviousSchools).catch(() => setPreviousSchools([]));
  }, [studentId]);

  async function uploadPhoto(file: File | null) {
    if (!file || !studentId) return;
    setPhotoBusy(true);
    setError("");
    try {
      const body = new FormData();
      body.append("file", file);
      const response = await fetch(`/api/v1/students/${studentId}/photo`, {
        method: "POST",
        credentials: "include",
        body,
      });
      if (!response.ok) {
        const payload = (await response.json().catch(() => null)) as { message?: string } | null;
        throw new Error(payload?.message ?? "Photo upload failed.");
      }
      setMessage("Photo updated.");
      await loadProfile();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Photo upload failed.");
    } finally {
      setPhotoBusy(false);
    }
  }

  async function openTeacherAssignment(sectionId: string, subjectId: string, subjectName: string) {
    setError("");
    try {
      const teachers = assignableTeachers.length
        ? assignableTeachers
        : await api<AssignableTeacher[]>("/api/v1/teachers");
      const available = teachers.filter((teacher) => teacher.isActive);
      setAssignableTeachers(teachers);
      setAssignTeacherId(available[0]?.id ?? "");
      setAssignTarget({ sectionId, subjectId, subjectName });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not load teachers.");
    }
  }

  async function assignTeacher(event: React.FormEvent) {
    event.preventDefault();
    if (!assignTarget || !assignTeacherId) return;
    setAssigningTeacher(true);
    setError("");
    try {
      await api("/api/v1/teacher-assignments", {
        method: "POST",
        body: JSON.stringify({
          teacherId: assignTeacherId,
          sectionId: assignTarget.sectionId,
          subjectId: assignTarget.subjectId,
        }),
      });
      setAssignTarget(null);
      setMessage("Teacher assigned successfully.");
      await loadProfile();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not assign the teacher.");
    } finally {
      setAssigningTeacher(false);
    }
  }

  async function issueStudentLink(email?: string) {
    if (!studentId) return;
    setInviteBusy(true);
    setInviteError("");
    setError("");
    try {
      const result = await api<{ setPasswordPath: string }>(`/api/v1/students/${studentId}/access`, {
        method: "POST",
        body: JSON.stringify({ email: email || undefined }),
      });
      setInviteOpen(false);
      setPasswordLink({ url: passwordLinkUrl(result.setPasswordPath), email: email || profile?.email || undefined });
      await loadProfile();
    } catch (caught) {
      const text = caught instanceof Error ? caught.message : "Could not create the password link.";
      setInviteError(text);
      setError(text);
    } finally {
      setInviteBusy(false);
    }
  }

  function openAddExternalModal(initialMode: "manual" | "excel" = "manual") {
    const defaultOrigin =
      profile?.previousSchoolName ||
      profile?.previousSchool?.name ||
      profile?.externalExamRecords?.[0]?.originSchool ||
      "";
    setExtMode(initialMode);
    setExtOriginSchool(defaultOrigin);
    setExtGradeOrClass(profile?.previousClass || profile?.externalExamRecords?.[0]?.gradeOrClass || "");
    setExtExamYear(profile?.leavingYear || current?.academicYear.name || "");
    setExtTerm("TERM_1");
    setExtVerified(true);
    setExtRows([{ subject: "", marksObtained: "", maxMarks: "100", notes: "" }]);
    setExtPreviewRows([]);
    setExtFileName("");
    setExtError("");
    setExtModalOpen(true);
  }

  function downloadExternalTemplate() {
    const sampleRows = [
      { Subject: "Somali", "Marks Obtained": 75, "Max Marks": 100, Notes: "Previous school Term 1" },
      { Subject: "Mathematics", "Marks Obtained": 80, "Max Marks": 100, Notes: "" },
    ];
    const ws = XLSX.utils.json_to_sheet(sampleRows);
    ws["!cols"] = [{ wch: 24 }, { wch: 16 }, { wch: 14 }, { wch: 28 }];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "External_Term1_Marks");
    XLSX.writeFile(wb, `external-term1-template-${profile?.permanentId || "student"}.xlsx`);
  }

  async function handleExternalExcelUpload(file: File | null) {
    if (!file) return;
    setExtError("");
    setExtFileName(file.name);
    try {
      const buffer = await file.arrayBuffer();
      const workbook = XLSX.read(buffer, { type: "array" });
      const firstSheet = workbook.SheetNames[0];
      if (!firstSheet) {
        setExtError("The uploaded file has no worksheets.");
        setExtPreviewRows([]);
        return;
      }
      const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(workbook.Sheets[firstSheet], { defval: "" });
      if (rawRows.length === 0) {
        setExtError("The uploaded file has no data rows.");
        setExtPreviewRows([]);
        return;
      }

      const existingKeys = new Set(
        (profile?.externalExamRecords ?? [])
          .filter((r) => (r.term ?? "TERM_1") === extTerm)
          .map((r) => r.subject.trim().toLowerCase())
      );
      const seenInFile = new Set<string>();

      const parsed: ExtExcelPreviewRow[] = rawRows.map((row, idx) => {
        const normalized: Record<string, unknown> = {};
        for (const [k, v] of Object.entries(row)) {
          normalized[k.trim().toLowerCase().replace(/[^a-z0-9]/g, "")] = v;
        }
        const subject = String(
          normalized.subject ?? normalized.subjectname ?? normalized.name ?? ""
        ).trim();
        const rawMarks = normalized.marksobtained ?? normalized.marks ?? normalized.score ?? normalized.mark ?? "";
        const rawMax = normalized.maxmarks ?? normalized.max ?? normalized.total ?? 100;
        const notes = String(normalized.notes ?? normalized.remark ?? normalized.remarks ?? "").trim();

        const marksObtained = Number(rawMarks);
        const maxMarks = rawMax === "" || rawMax === null ? 100 : Number(rawMax);
        const subjectKey = subject.toLowerCase();

        let rowError: string | null = null;
        if (!subject || subject.length < 2) {
          rowError = "Subject name is required (min 2 chars).";
        } else if (rawMarks === "" || Number.isNaN(marksObtained) || marksObtained < 0) {
          rowError = "Marks Obtained must be 0 or higher.";
        } else if (Number.isNaN(maxMarks) || maxMarks <= 0) {
          rowError = "Max Marks must be greater than 0.";
        } else if (marksObtained > maxMarks) {
          rowError = `Marks (${marksObtained}) exceed Max Marks (${maxMarks}).`;
        } else if (seenInFile.has(subjectKey)) {
          rowError = `Duplicate subject "${subject}" inside this file.`;
        } else if (existingKeys.has(subjectKey)) {
          rowError = `"${subject}" already exists in this student's external ${extTerm === "TERM_1" ? "Term 1" : "Term 2"} records.`;
        }

        if (subjectKey) seenInFile.add(subjectKey);

        return {
          rowNumber: idx + 2,
          subject,
          marksObtained: Number.isNaN(marksObtained) ? 0 : marksObtained,
          maxMarks: Number.isNaN(maxMarks) ? 100 : maxMarks,
          notes,
          error: rowError,
        };
      });

      setExtPreviewRows(parsed);
    } catch {
      setExtError("Could not parse the uploaded Excel/CSV file. Please use the downloadable template.");
      setExtPreviewRows([]);
    }
  }

  async function submitManualExternalMarks(event: React.FormEvent) {
    event.preventDefault();
    if (!studentId) return;
    setExtError("");

    const origin = extOriginSchool.trim();
    if (origin.length < 2) {
      setExtError("Previous school name is required.");
      return;
    }
    const cleanRows = extRows.map((r) => ({
      subject: r.subject.trim(),
      marksObtained: Number(r.marksObtained),
      maxMarks: Number(r.maxMarks || "100"),
      notes: r.notes.trim(),
    }));
    if (cleanRows.length === 0 || cleanRows.some((r) => !r.subject || r.subject.length < 2)) {
      setExtError("Every row must have a subject name (at least 2 characters).");
      return;
    }
    for (const r of cleanRows) {
      if (Number.isNaN(r.marksObtained) || r.marksObtained < 0 || Number.isNaN(r.maxMarks) || r.maxMarks <= 0 || r.marksObtained > r.maxMarks) {
        setExtError(`Invalid marks for "${r.subject}". Ensure 0 <= marks <= max marks.`);
        return;
      }
    }
    const keys = cleanRows.map((r) => r.subject.toLowerCase());
    if (new Set(keys).size !== keys.length) {
      setExtError("Remove duplicate subject names before saving.");
      return;
    }

    setExtBusy(true);
    try {
      for (const row of cleanRows) {
        await api(`/api/v1/students/${studentId}/external-marks`, {
          method: "POST",
          body: JSON.stringify({
            originSchool: origin,
            subject: row.subject,
            marksObtained: row.marksObtained,
            maxMarks: row.maxMarks,
            term: extTerm,
            gradeOrClass: extGradeOrClass.trim() || undefined,
            examYear: extExamYear.trim() || undefined,
            isVerified: extVerified,
            notes: row.notes || undefined,
          }),
        });
      }
      setExtModalOpen(false);
      setMessage(`Saved ${cleanRows.length} external ${extTerm === "TERM_1" ? "Term 1" : "Term 2"} subject mark${cleanRows.length === 1 ? "" : "s"}.`);
      await loadProfile();
    } catch (caught) {
      setExtError(caught instanceof Error ? caught.message : "Could not save external marks.");
    } finally {
      setExtBusy(false);
    }
  }

  async function submitExcelExternalMarks() {
    if (!studentId) return;
    setExtError("");
    const origin = extOriginSchool.trim();
    if (origin.length < 2) {
      setExtError("Previous school name is required before importing.");
      return;
    }
    if (extPreviewRows.length === 0) {
      setExtError("Upload an Excel or CSV file first.");
      return;
    }
    if (extPreviewRows.some((r) => r.error)) {
      setExtError("Fix or remove invalid/duplicate rows in the preview before importing.");
      return;
    }

    setExtBusy(true);
    try {
      await api(`/api/v1/students/${studentId}/external-marks/import`, {
        method: "POST",
        body: JSON.stringify({
          originSchool: origin,
          term: extTerm,
          gradeOrClass: extGradeOrClass.trim() || undefined,
          examYear: extExamYear.trim() || undefined,
          isVerified: extVerified,
          rows: extPreviewRows.map((r) => ({
            subject: r.subject,
            marksObtained: r.marksObtained,
            maxMarks: r.maxMarks,
            notes: r.notes || undefined,
          })),
        }),
      });
      setExtModalOpen(false);
      setMessage(`Imported ${extPreviewRows.length} external subject marks from Excel.`);
      await loadProfile();
    } catch (caught) {
      setExtError(caught instanceof Error ? caught.message : "Excel import failed.");
    } finally {
      setExtBusy(false);
    }
  }

  async function submitEditExternalMark(event: React.FormEvent) {
    event.preventDefault();
    if (!studentId || !extEditTarget) return;
    setExtError("");
    const marksNum = Number(extEditMarks);
    const maxNum = Number(extEditMaxMarks || "100");
    if (Number.isNaN(marksNum) || marksNum < 0 || Number.isNaN(maxNum) || maxNum <= 0 || marksNum > maxNum) {
      setExtError("Marks must be between 0 and Max Marks.");
      return;
    }
    if (extEditReason.trim().length < 3) {
      setExtError("Please provide a clear reason for editing this external mark (at least 3 characters).");
      return;
    }
    setExtBusy(true);
    try {
      await api(`/api/v1/students/${studentId}/external-marks/${extEditTarget.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          marksObtained: marksNum,
          maxMarks: maxNum,
          reason: extEditReason.trim(),
          notes: extEditNotes.trim() || undefined,
        }),
      });
      setExtEditTarget(null);
      setMessage(`Updated "${extEditTarget.subject}" marks with audit trail.`);
      await loadProfile();
    } catch (caught) {
      setExtError(caught instanceof Error ? caught.message : "Could not update external mark.");
    } finally {
      setExtBusy(false);
    }
  }

  async function toggleExternalMarkVerify(rec: NonNullable<Profile["externalExamRecords"]>[number]) {
    if (!studentId) return;
    setExtVerifyBusyId(rec.id);
    setError("");
    try {
      await api(`/api/v1/students/${studentId}/external-marks/${rec.id}/verify`, {
        method: "PATCH",
        body: JSON.stringify({ isVerified: !rec.isVerified }),
      });
      await loadProfile();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not update verification status.");
    } finally {
      setExtVerifyBusyId(null);
    }
  }

  if (error && !profile) return <p className="text-red-600">{error}</p>;
  if (!profile) return <p className="text-slate-500">Loading student...</p>;
  const current = profile.enrollments.find((item) => item.status === "ACTIVE") ?? null;
  const selectedHistorical = requestedYearId
    ? profile.enrollments.find((item) => item.academicYear.id === requestedYearId || item.academicYear.name === requestedYearId)
    : (profile.enrollments.find((item) => item.status !== "ACTIVE") ?? null);
  const displayEnrollment = current ?? selectedHistorical ?? profile.enrollments[0];
  const age = studentAge(profile.dateOfBirth);
  const fullName = `${profile.firstName} ${profile.fatherName} ${profile.grandfatherName}`;

  const iconSm = "h-4 w-4";

  return (
    <div className="w-full min-w-0 space-y-4">
      {/* 1. CLEAN ELEVATED WHITE HERO CARD */}
      <div className="rounded-2xl border-2 border-slate-200/90 bg-white p-4 sm:p-6 shadow-sm">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4 sm:gap-5">
            {/* AVATAR WITH STUDENT ROLE ICON & QUICK PHOTO UPLOAD */}
            <div className="relative shrink-0 group">
              {profile.photoUrl ? (
                <button
                  type="button"
                  onClick={() => setViewImage(profile.photoUrl)}
                  className="block h-16 w-16 sm:h-20 sm:w-20 rounded-2xl overflow-hidden ring-4 ring-blue-50 shadow-md border-2 border-white cursor-pointer hover:opacity-90 transition text-left"
                  title="Click to view photo in full resolution"
                >
                  <img
                    src={profile.photoUrl}
                    alt={fullName}
                    className="h-full w-full object-cover"
                  />
                </button>
              ) : (
                <div className="h-16 w-16 sm:h-20 sm:w-20 rounded-2xl overflow-hidden shadow-md ring-4 ring-blue-50 border-2 border-white">
                  <RoleAvatarIcon role="STUDENT" className="h-full w-full" />
                </div>
              )}

              {/* View/Zoom eye icon for photo */}
              {profile.photoUrl && (
                <button
                  type="button"
                  onClick={() => setViewImage(profile.photoUrl)}
                  className="absolute -bottom-1 -left-1 grid h-5 w-5 place-items-center rounded-full bg-slate-900 text-white shadow-xs hover:bg-blue-600 transition cursor-pointer"
                  title="View full image"
                >
                  <Eye className="h-3 w-3" />
                </button>
              )}

              {/* ACTIVE STATUS DOT */}
              <span
                className={`absolute -bottom-1 -right-1 block h-4 w-4 rounded-full border-2 border-white shadow-xs ${profile.status === "ACTIVE"
                  ? "bg-emerald-500"
                  : profile.status === "ALUMNI"
                    ? "bg-indigo-500"
                    : "bg-rose-500"
                  }`}
                title={`Status: ${profile.status}`}
              />

              {/* QUICK PHOTO UPLOAD HOVER BUTTON */}
              <label
                className="absolute inset-0 flex cursor-pointer items-center justify-center rounded-2xl bg-black/60 opacity-0 backdrop-blur-xs transition-opacity duration-200 group-hover:opacity-100"
                title="Change student photo"
              >
                <Camera className="h-5 w-5 text-white" />
                <input
                  className="hidden"
                  type="file"
                  accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
                  disabled={photoBusy}
                  onChange={(event) => {
                    void uploadPhoto(event.target.files?.[0] ?? null);
                    event.currentTarget.value = "";
                  }}
                />
              </label>
            </div>

            {/* DETAILS & TITLE */}
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-xs font-bold text-blue-700 bg-blue-50 px-2.5 py-1 rounded-lg border border-blue-200 shadow-2xs">
                  {profile.permanentId}
                </span>
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-bold shadow-2xs ${profile.status === "ACTIVE"
                    ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                    : profile.status === "ALUMNI"
                      ? "bg-indigo-50 text-indigo-700 border border-indigo-200"
                      : "bg-rose-50 text-rose-700 border border-rose-200"
                    }`}
                >
                  {profile.status === "ALUMNI" ? (
                    <GraduationCap className="h-3.5 w-3.5 text-indigo-600" />
                  ) : (
                    <span className="h-1.5 w-1.5 rounded-full bg-current animate-pulse" />
                  )}
                  {profile.status === "ACTIVE"
                    ? "Active"
                    : profile.status === "ALUMNI"
                      ? "Alumni / Graduated"
                      : profile.status}
                </span>
                {current && (
                  <span className="rounded-lg bg-slate-100 text-slate-700 border border-slate-200 px-2.5 py-0.5 text-xs font-bold">
                    {current.level} · Sec {current.section.name} · #{current.rollNumber}
                  </span>
                )}
              </div>

              <h1 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight">
                {fullName}
              </h1>

              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500 font-medium">
                <span className="inline-flex items-center gap-1.5">
                  <CalendarDays className="h-4 w-4 text-slate-400" />
                  {formatBirthAndAge(profile.dateOfBirth)}
                </span>
                <span className="text-slate-300">|</span>
                <span className="inline-flex items-center gap-1.5">
                  <UserRound className="h-4 w-4 text-slate-400" />
                  {profile.gender === "MALE" ? "Male" : "Female"}
                </span>
                <span className="text-slate-300">|</span>
                <span className="inline-flex items-center gap-1.5" title={formatBranch(profile.school?.name).fullTitleSomali}>
                  <Building2 className="h-4 w-4 text-blue-600" />
                  <span className="font-semibold text-slate-700">{formatBranch(profile.school?.name).branchNameSomali}</span> ({formatBranch(profile.school?.name).institution})
                </span>
              </div>
            </div>
          </div>

          {/* ACTION BUTTONS (Compact, Responsive, Clean) */}
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                setError("");
                setMessage("");
                setEditing(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-bold text-slate-700 shadow-2xs hover:bg-slate-50 transition cursor-pointer"
            >
              <Pencil className="h-3.5 w-3.5 text-slate-500" />
              <span>Edit Profile</span>
            </button>

            {profile.placement && current ? (
              <button
                type="button"
                onClick={() => {
                  setError("");
                  setMessage("");
                  setMoveClass("");
                  setPlacementSection("");
                  setTransferClassOpen(true);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl border border-teal-200 bg-teal-50 px-2.5 py-1.5 text-[11px] font-bold text-teal-800 shadow-2xs hover:bg-teal-100 transition cursor-pointer"
              >
                <ArrowLeftRight className="h-3.5 w-3.5 text-teal-700" />
                <span>Transfer Class</span>
              </button>
            ) : null}

            <button
              type="button"
              onClick={() => {
                setError("");
                setMessage("");
                setParentAssignMode("search");
                setGuardianQuery("");
                setGuardianHits([]);
                setLinkParentOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-2.5 py-1.5 text-[11px] font-bold text-blue-700 shadow-2xs hover:bg-blue-100 transition cursor-pointer"
            >
              <Users className="h-3.5 w-3.5 text-blue-600" />
              <span>Link Parent</span>
            </button>

            <button
              type="button"
              disabled={inviteBusy}
              onClick={() => {
                setError("");
                setMessage("");
                if (profile.email) {
                  void issueStudentLink(profile.email);
                  return;
                }
                setInviteEmail(editForm.email || "");
                setInviteError("");
                setInviteOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-2.5 py-1.5 text-[11px] font-bold text-white shadow-2xs hover:bg-blue-500 disabled:opacity-60 transition cursor-pointer"
            >
              <KeyRound className="h-3.5 w-3.5" />
              <span>
                {inviteBusy
                  ? "Generating..."
                  : profile.hasLogin
                    ? "Reset Password"
                    : "Grant Portal Access"}
              </span>
            </button>

            {/* Desktop Extra Action Buttons */}
            <div className="hidden lg:flex items-center gap-1.5">
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-bold text-slate-700 shadow-2xs hover:bg-slate-50 transition">
                <Upload className="h-3.5 w-3.5 text-slate-500" />
                <span>{photoBusy ? "Uploading..." : "Upload Photo"}</span>
                <input
                  className="hidden"
                  type="file"
                  accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
                  disabled={photoBusy}
                  onChange={(event) => {
                    void uploadPhoto(event.target.files?.[0] ?? null);
                    event.currentTarget.value = "";
                  }}
                />
              </label>

              {/* Deactivate / Activate Student Button */}
              <button
                type="button"
                onClick={() => setToggleOpen(true)}
                className={`inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-[11px] font-bold shadow-2xs transition cursor-pointer ${profile.status === "ACTIVE"
                  ? "border border-amber-200 bg-amber-50 text-amber-700 hover:bg-amber-100"
                  : "border border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                  }`}
                title={profile.status === "ACTIVE" ? "Deactivate Student" : "Activate Student"}
              >
                <ShieldAlert className="h-3.5 w-3.5" />
                <span>{profile.status === "ACTIVE" ? "Deactivate" : "Activate"}</span>
              </button>

              {/* Delete Student Button */}
              <button
                type="button"
                onClick={() => setDeleteOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-[11px] font-bold text-rose-700 shadow-2xs hover:bg-rose-100 transition cursor-pointer"
                title="Permanently Delete Student"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Delete</span>
              </button>
            </div>

            {/* Compact More Actions Dropdown (< lg) */}
            <div className="relative lg:hidden">
              <button
                type="button"
                onClick={() => setMoreActionsOpen((prev) => !prev)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 shadow-2xs hover:bg-slate-50 cursor-pointer"
              >
                <span>More</span>
                <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
              </button>
              {moreActionsOpen && (
                <div className="absolute right-0 top-full mt-1.5 w-48 rounded-2xl border border-slate-200 bg-white p-2 shadow-xl z-30 animate-in fade-in zoom-in-95">
                  <label className="flex w-full cursor-pointer items-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50">
                    <Upload className="h-3.5 w-3.5 text-slate-500" />
                    <span>Upload Photo</span>
                    <input
                      className="hidden"
                      type="file"
                      accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
                      disabled={photoBusy}
                      onChange={(event) => {
                        void uploadPhoto(event.target.files?.[0] ?? null);
                        event.currentTarget.value = "";
                        setMoreActionsOpen(false);
                      }}
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setMoreActionsOpen(false);
                      setToggleOpen(true);
                    }}
                    className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold text-amber-700 hover:bg-amber-50"
                  >
                    <ShieldAlert className="h-3.5 w-3.5 text-amber-600" />
                    <span>{profile.status === "ACTIVE" ? "Deactivate Student" : "Activate Student"}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMoreActionsOpen(false);
                      setDeleteOpen(true);
                    }}
                    className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold text-rose-600 hover:bg-rose-50 border-t border-slate-100 mt-1"
                  >
                    <Trash2 className="h-3.5 w-3.5 text-rose-500" />
                    <span>Delete Student</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* 2. 4 COMPACT ELEVATED METRIC CARDS */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {/* Attendance Rate */}
        <div className="flex items-center gap-3 rounded-xl border border-emerald-200/80 bg-white p-3 sm:p-3.5 shadow-2xs hover:border-emerald-300 transition">
          <div className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-emerald-50 text-emerald-600 border border-emerald-100">
            <TrendingUp className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Attendance Rate</p>
            <p className="text-lg sm:text-xl font-black text-slate-900">
              {profile.attendanceStats.rate == null ? "—" : `${profile.attendanceStats.rate}%`}
            </p>
            <p className="text-[11px] font-medium text-slate-500 truncate">
              {profile.attendanceStats.total > 0
                ? `${profile.attendanceStats.present} of ${profile.attendanceStats.total} sessions`
                : "No sessions recorded"}
            </p>
          </div>
        </div>

        {/* Academic Average */}
        <div className="flex items-center gap-3 rounded-xl border border-purple-200/80 bg-white p-3 sm:p-3.5 shadow-2xs hover:border-purple-300 transition">
          <div className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-purple-50 text-purple-600 border border-purple-100">
            <GraduationCap className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Academic Average</p>
            <p className="text-lg sm:text-xl font-black text-slate-900">
              {averageText(profile.averages?.combined ?? profile.averages?.term2 ?? null)}
            </p>
            <p className="text-[11px] font-semibold text-purple-600 capitalize truncate">
              {profile.averages?.combinedStatus || profile.averages?.term2Status || "Good standing"}
            </p>
          </div>
        </div>

        {/* Fee Balance (Unified with StudentFinancialProfilePanel) */}
        {(() => {
          const unifiedBalance =
            profile.feeSummary?.outstandingBalance ??
            profile.fees
              .filter((f) => f.status !== "CANCELLED" && f.status !== "WAIVED")
              .reduce((sum, fee) => sum + fee.balance, 0);
          return (
            <div className="flex items-center gap-3 rounded-xl border border-rose-200/80 bg-white p-3 sm:p-3.5 shadow-2xs hover:border-rose-300 transition">
              <div className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-rose-50 text-rose-600 border border-rose-100">
                <Wallet className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Fee Balance</p>
                <p className="text-lg sm:text-xl font-black text-slate-900">
                  ${unifiedBalance}
                </p>
                <p className="text-[11px] font-medium text-slate-500 truncate">
                  {unifiedBalance > 0 ? "Pending collection" : "Fully settled"}
                </p>
              </div>
            </div>
          );
        })()}

        {/* Current Placement */}
        <div className="flex items-center gap-3 rounded-xl border border-blue-200/80 bg-white p-3 sm:p-3.5 shadow-2xs hover:border-blue-300 transition">
          <div className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-blue-50 text-blue-600 border border-blue-100">
            <BookOpen className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <p className="text-[10px] font-bold uppercase tracking-wider text-blue-600">Current Placement</p>
            <p className="text-sm font-bold text-slate-900 truncate">
              {current ? `${current.level} - Sec ${current.section.name}` : "Not Enrolled"}
            </p>
            <p className="text-[11px] font-medium text-slate-500 truncate">
              {current ? `Yr ${current.academicYear.name} · #${current.rollNumber}` : "No active placement"}
            </p>
          </div>
        </div>
      </div>

      {selectedHistorical && selectedHistorical.id !== current?.id ? (
        <div className="rounded-xl border border-indigo-200/90 bg-gradient-to-r from-indigo-50/70 to-blue-50/70 p-3 sm:p-3.5 text-xs text-indigo-950 shadow-2xs flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5">
            <span className="grid h-8 w-8 place-items-center rounded-lg bg-indigo-100 text-indigo-700">
              <CalendarDays className="h-4 w-4" />
            </span>
            <div>
              <p className="font-bold text-xs sm:text-sm">Historical Record: Academic Year {selectedHistorical.academicYear.name}</p>
              <p className="text-[11px] text-indigo-700 mt-0.5">
                {selectedHistorical.schoolName} · {selectedHistorical.level} - Section {selectedHistorical.section.name} · Roll #{selectedHistorical.rollNumber} · Status: <span className="font-bold">{selectedHistorical.status}</span>
              </p>
            </div>
          </div>
          <span className="rounded-full bg-white px-2.5 py-0.5 text-xs font-bold text-indigo-900 border border-indigo-200 shadow-2xs">
            Outcome: {selectedHistorical.outcome?.label ?? selectedHistorical.status}
          </span>
        </div>
      ) : null}

      {message ? (
        <div className="flex items-center justify-between gap-2 rounded-2xl bg-emerald-50 border border-emerald-200 p-4 text-sm font-medium text-emerald-800">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600" />
            {message}
          </div>
          <button type="button" onClick={() => setMessage("")} className="text-emerald-600 hover:text-emerald-800">
            <X className="h-4 w-4" />
          </button>
        </div>
      ) : null}

      {error ? (
        <div className="flex items-center justify-between gap-2 rounded-2xl bg-rose-50 border border-rose-200 p-4 text-sm font-medium text-rose-700">
          <div className="flex items-center gap-2">
            <AlertCircle className="h-5 w-5 shrink-0" />
            {error}
          </div>
          <button type="button" onClick={() => setError("")} className="text-rose-600 hover:text-rose-800">
            <X className="h-4 w-4" />
          </button>
        </div>
      ) : null}

      {/* 3. TABS NAVIGATION (Compact Pill Tabs, Responsive Touch Scroll) */}
      <div className="flex flex-wrap items-center gap-1.5 rounded-2xl border border-slate-200/80 bg-white p-1.5 shadow-2xs">
        {[
          { id: "Profile", label: "Profile", icon: UserRound },
          { id: "Attendance", label: "Attendance", icon: CalendarCheck },
          { id: "Subjects", label: "Subjects", icon: BookOpen },
          { id: "Results", label: "Results", icon: Award },
          { id: "Fees", label: "Fees", icon: Wallet },
          { id: "Conduct", label: "Conduct", icon: ShieldAlert },
          { id: "Documents", label: "Documents", icon: FileText },
          { id: "Timeline", label: "Timeline", icon: History },
        ].map((item) => {
          const ItemIcon = item.icon;
          const isActive = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold transition cursor-pointer ${isActive
                ? "bg-blue-600 text-white shadow-xs"
                : "text-slate-600 hover:bg-blue-50 hover:text-blue-700"
                }`}
              onClick={() => setTab(item.id as (typeof tabs)[number])}
            >
              <ItemIcon className="h-3.5 w-3.5" />
              <span>{item.label}</span>
              {item.id === "Conduct" && conductReports.length > 0 && (
                <span className={`rounded-full px-1.5 py-0.2 text-[10px] font-extrabold ${isActive ? "bg-white/20 text-white" : "bg-blue-100 text-blue-700"}`}>
                  {conductReports.length}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* TAB CONTENT: CONDUCT (ENGLISH) */}
      {tab === "Conduct" && (
        <div className="rounded-2xl border border-slate-200/90 bg-white p-4 sm:p-5 shadow-2xs space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div>
              <h3 className="text-base font-extrabold text-slate-900">Conduct &amp; Welfare History</h3>
              <p className="text-xs text-slate-500">Official conduct notices, merits, and linked disciplinary fines for {fullName}.</p>
            </div>
            <Link
              to="/school/conduct"
              className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 px-3 py-1.5 text-xs font-bold text-white transition"
            >
              Open Conduct Center
            </Link>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div className="rounded-xl border border-blue-200 bg-blue-50/70 p-3">
              <span className="text-[10px] font-bold uppercase text-blue-700">Total Reports</span>
              <p className="text-lg font-black text-blue-950 mt-0.5">{conductReports.length}</p>
            </div>
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3">
              <span className="text-[10px] font-bold uppercase text-emerald-700">Positive Merits</span>
              <p className="text-lg font-black text-emerald-900 mt-0.5">{conductReports.filter((r) => r.isPositive).length}</p>
            </div>
            <div className="rounded-xl border border-rose-200 bg-rose-50/70 p-3">
              <span className="text-[10px] font-bold uppercase text-rose-700">Incidents</span>
              <p className="text-lg font-black text-rose-900 mt-0.5">{conductReports.filter((r) => !r.isPositive).length}</p>
            </div>
            <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3">
              <span className="text-[10px] font-bold uppercase text-amber-800">Linked Fines</span>
              <p className="text-lg font-black text-amber-950 mt-0.5">
                ${conductReports.reduce((sum, r) => sum + (r.fine?.amountUsd ?? 0), 0).toLocaleString("en-US")}
              </p>
            </div>
          </div>

          {conductLoading ? (
            <div className="py-8 text-center text-xs text-slate-500">Loading conduct records...</div>
          ) : conductReports.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 p-8 text-center text-xs text-slate-500">
              No conduct or merit reports recorded for this student yet.
            </div>
          ) : (
            <div className="space-y-3">
              {conductReports.map((r) => (
                <div
                  key={r.id}
                  className={`rounded-xl border p-4 space-y-2.5 ${r.isPositive ? "border-emerald-200 bg-emerald-50/20" : "border-slate-200 bg-slate-50/40"
                    }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold">
                        <span className="rounded-md bg-white border border-slate-200 px-2 py-0.5 font-mono text-slate-700">
                          {r.reportNumber}
                        </span>
                        <span className={`rounded-md px-2 py-0.5 ${r.isPositive ? "bg-emerald-100 text-emerald-800" : "bg-blue-100 text-blue-800"}`}>
                          {r.category.replace(/_/g, " ")}
                        </span>
                        <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-indigo-700">
                          {r.status.replace(/_/g, " ")}
                        </span>
                      </div>
                      <h4 className="text-sm sm:text-base font-extrabold text-slate-900">{r.title}</h4>
                      <p className="text-xs text-slate-500">
                        {r.academicYear} · {r.classLabel} (Section {r.sectionName}) · {new Date(r.incidentDate).toLocaleDateString()}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-1.5 text-[10px] font-bold">
                      <span className={`rounded-full px-2.5 py-0.5 border ${r.isParentVisible ? "bg-emerald-50 text-emerald-700 border-emerald-200" : "bg-slate-100 text-slate-500 border-slate-200"}`}>
                        {r.isParentVisible ? "Parent Visible" : "Parent Hidden"}
                      </span>
                      <span className={`rounded-full px-2.5 py-0.5 border ${r.isStudentVisible ? "bg-blue-50 text-blue-700 border-blue-200" : "bg-slate-100 text-slate-500 border-slate-200"}`}>
                        {r.isStudentVisible ? "Student Visible" : "Student Hidden"}
                      </span>
                    </div>
                  </div>
                  <p className="text-xs text-slate-700 leading-relaxed bg-white rounded-lg p-3 border border-slate-200/70">
                    {r.description}
                  </p>
                  {r.fine && (
                    <div className="rounded-lg border border-amber-200 bg-amber-50/70 px-3 py-2 text-xs flex flex-wrap items-center justify-between gap-2">
                      <span className="font-bold text-amber-900">
                        Disciplinary Fine ({r.fine.fineCategoryLabel}) · {r.fine.invoiceNumber}
                      </span>
                      <span className="font-extrabold text-slate-900">
                        Amount: ${r.fine.amountUsd} · Paid: ${r.fine.paidUsd} · Status: {r.fine.status}
                      </span>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB CONTENT: PROFILE (STUDENT INFO & PARENT / GUARDIAN) */}
      {tab === "Profile" && (
        <div className="space-y-4">
          {/* 1. ACADEMIC & ENROLLMENT INFORMATION CARD */}
          <div className="rounded-2xl border border-slate-200/80 bg-white p-4 sm:p-5 shadow-xs">
            <div className="flex items-center justify-between mb-3.5 pb-2.5 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <div className="grid h-7 w-7 place-items-center rounded-lg bg-blue-50 text-blue-600">
                  <GraduationCap className="h-4 w-4" />
                </div>
                <h3 className="text-sm sm:text-base font-bold text-slate-900">Academic & Placement Information</h3>
              </div>
              <span className="rounded-full bg-blue-50 px-2.5 py-0.5 text-xs font-semibold text-blue-700 border border-blue-100">
                {current ? current.academicYear.name : "Not Enrolled"}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              <div className="flex items-center gap-2.5">
                <div className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-blue-50 text-blue-600">
                  <Users className="h-4 w-4" />
                </div>
                <div>
                  <span className="block text-[11px] font-medium text-slate-400">Class / Level</span>
                  <span className="block font-bold text-slate-900 text-xs sm:text-sm">{current?.level || "—"}</span>
                </div>
              </div>

              <div className="flex items-center gap-2.5">
                <div className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-blue-50 text-blue-600">
                  <Layers className="h-4 w-4" />
                </div>
                <div>
                  <span className="block text-[11px] font-medium text-slate-400">Section</span>
                  <span className="block font-bold text-slate-900 text-xs sm:text-sm">{current ? current.section.name : "—"}</span>
                </div>
              </div>

              <div className="flex items-center gap-2.5">
                <div className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-blue-50 text-blue-600">
                  <ListOrdered className="h-4 w-4" />
                </div>
                <div>
                  <span className="block text-[11px] font-medium text-slate-400">Roll Number</span>
                  <span className="block font-bold text-slate-900 text-xs sm:text-sm">{current ? `#${current.rollNumber}` : displayEnrollment ? `#${displayEnrollment.rollNumber}` : "—"}</span>
                </div>
              </div>

              <div className="flex items-center gap-2.5">
                <div className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-blue-50 text-blue-600">
                  <IdCard className="h-4 w-4" />
                </div>
                <div>
                  <span className="block text-[11px] font-medium text-slate-400">Permanent ID</span>
                  <span className="block font-bold text-slate-900 text-xs font-mono">{profile.permanentId}</span>
                </div>
              </div>

              <div className="flex items-center gap-2.5">
                <div className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-blue-50 text-blue-600">
                  <Hash className="h-4 w-4" />
                </div>
                <div>
                  <span className="block text-[11px] font-medium text-slate-400">Student Number</span>
                  <span className="block font-bold text-slate-900 text-xs font-mono">{current?.studentNumber || displayEnrollment?.studentNumber || "—"}</span>
                </div>
              </div>

              <div className="flex items-center gap-2.5">
                <div className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-blue-50 text-blue-600">
                  <CalendarDays className="h-4 w-4" />
                </div>
                <div>
                  <span className="block text-[11px] font-medium text-slate-400">Academic Year</span>
                  <span className="block font-bold text-slate-900 text-xs sm:text-sm">{current?.academicYear.name || "—"}</span>
                </div>
              </div>
            </div>
          </div>

          {/* 2. PERSONAL & CONTACT DETAILS CARD */}
          <div className="rounded-2xl border border-slate-200/80 bg-white p-4 sm:p-5 shadow-xs">
            <div className="flex items-center justify-between mb-3.5 pb-2.5 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <div className="grid h-7 w-7 place-items-center rounded-lg bg-blue-50 text-blue-600">
                  <UserRound className="h-4 w-4" />
                </div>
                <h3 className="text-sm sm:text-base font-bold text-slate-900">Personal & Contact Information</h3>
              </div>
              <button
                type="button"
                onClick={() => {
                  setError("");
                  setMessage("");
                  setEditing(true);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition"
              >
                <Pencil className="h-3 w-3 text-slate-500" />
                Edit
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              <div className="flex items-center gap-2.5">
                <div className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-blue-50 text-blue-600">
                  <UserRound className="h-4 w-4" />
                </div>
                <div>
                  <span className="block text-[11px] font-medium text-slate-400">Full Name</span>
                  <span className="block font-bold text-slate-900 text-xs sm:text-sm">{profile.firstName} {profile.fatherName} {profile.grandfatherName}</span>
                </div>
              </div>

              <div className="flex items-center gap-2.5">
                <div className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-blue-50 text-blue-600">
                  <Cake className="h-4 w-4" />
                </div>
                <div>
                  <span className="block text-[11px] font-medium text-slate-400">Date of Birth & Age</span>
                  <span className="block font-bold text-slate-900 text-xs sm:text-sm">{formatBirthAndAge(profile.dateOfBirth)}</span>
                </div>
              </div>

              <div className="flex items-center gap-2.5">
                <div className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-blue-50 text-blue-600">
                  <UserRound className="h-4 w-4" />
                </div>
                <div>
                  <span className="block text-[11px] font-medium text-slate-400">Gender</span>
                  <span className="block font-bold text-slate-900 text-xs sm:text-sm">{profile.gender === "MALE" ? "Male" : "Female"}</span>
                </div>
              </div>

              <div className="flex items-center gap-2.5">
                <div className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-blue-50 text-blue-600">
                  <Phone className="h-4 w-4" />
                </div>
                <div>
                  <span className="block text-[11px] font-medium text-slate-400">Contact Phone</span>
                  <span className="block font-bold text-slate-900 text-xs sm:text-sm">{profile.phone || "—"}</span>
                </div>
              </div>

              <div className="flex items-center gap-2.5">
                <div className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-blue-50 text-blue-600">
                  <FileText className="h-4 w-4" />
                </div>
                <div>
                  <span className="block text-[11px] font-medium text-slate-400">National ID / NIRA</span>
                  <span className="block font-bold text-slate-900 text-xs sm:text-sm font-mono">{profile.nationalId || "—"}</span>
                </div>
              </div>

              <div className="flex items-center gap-2.5">
                <div className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-blue-50 text-blue-600">
                  <Building2 className="h-4 w-4" />
                </div>
                <div>
                  <span className="block text-[11px] font-medium text-slate-400">Previous School</span>
                  <span className="block font-bold text-slate-900 text-xs sm:text-sm truncate max-w-[150px]" title={profile.previousSchool?.name || profile.previousSchoolName || "None"}>
                    {profile.previousSchool?.name || profile.previousSchoolName || "None recorded"}
                  </span>
                </div>
              </div>
            </div>

            <div className="mt-4 pt-4 border-t border-slate-100 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <div className="rounded-xl border border-slate-100 bg-slate-50/70 px-3 py-2.5">
                <span className="block text-[11px] font-semibold uppercase tracking-wider text-slate-400">Father&apos;s Full Name</span>
                <span className="mt-0.5 block text-xs sm:text-sm font-bold text-slate-900">
                  {`${profile.fatherName} ${profile.grandfatherName}`.trim() || "Not recorded"}
                </span>
              </div>
              <div className="rounded-xl border border-slate-100 bg-slate-50/70 px-3 py-2.5">
                <span className="block text-[11px] font-semibold uppercase tracking-wider text-slate-400">Mother&apos;s Full Name</span>
                <span className="mt-0.5 block text-xs sm:text-sm font-bold text-slate-900">{profile.motherName || "Not recorded"}</span>
              </div>
              <div className="rounded-xl border border-slate-100 bg-slate-50/70 px-3 py-2.5">
                <span className="block text-[11px] font-semibold uppercase tracking-wider text-slate-400">Other Responsible / Emergency Contact</span>
                <span className="mt-0.5 block text-xs sm:text-sm font-bold text-slate-900">
                  {profile.emergencyContactName
                    ? `${profile.emergencyContactName}${profile.emergencyContactPhone ? ` (${profile.emergencyContactPhone})` : ""}`
                    : "None recorded"}
                </span>
              </div>
              <div className="rounded-xl border border-slate-100 bg-slate-50/70 px-3 py-2.5">
                <span className="block text-[11px] font-semibold uppercase tracking-wider text-slate-400">Nationality</span>
                <span className="mt-0.5 block text-xs sm:text-sm font-bold text-slate-900">{profile.nationality || "—"}</span>
              </div>
              <div className="rounded-xl border border-slate-100 bg-slate-50/70 px-3 py-2.5">
                <span className="block text-[11px] font-semibold uppercase tracking-wider text-slate-400">Place of Birth</span>
                <span className="mt-0.5 block text-xs sm:text-sm font-bold text-slate-900">{profile.placeOfBirth || "—"}</span>
              </div>
              <div className="rounded-xl border border-slate-100 bg-slate-50/70 px-3 py-2.5">
                <span className="block text-[11px] font-semibold uppercase tracking-wider text-slate-400">Residential Address</span>
                <span className="mt-0.5 block text-xs sm:text-sm font-bold text-slate-900">{profile.address || "—"}</span>
              </div>
            </div>
          </div>

          {/* TRANSFER PROFILE NOTICE IF TRANSFERRED */}
          {(profile.previousSchool || profile.previousSchoolName) && (
            <div className="rounded-2xl border border-indigo-200/80 bg-gradient-to-r from-indigo-50/80 to-blue-50/50 p-4 shadow-xs">
              <div className="flex items-start gap-3">
                <div className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-indigo-600 text-white shadow-xs">
                  <ArrowLeftRight className="h-5 w-5" />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-extrabold text-sm text-indigo-950">
                      {profile.previousSchool ? "Campus Transfer Profile" : "External Transfer Profile"}
                    </span>
                    <span className="rounded-full bg-indigo-100/90 border border-indigo-200 px-2 py-0.5 text-[11px] font-bold text-indigo-800">
                      Transferred from {profile.previousSchool?.name || profile.previousSchoolName}
                    </span>
                    {profile.previousClass && (
                      <span className="text-xs font-semibold text-indigo-700">· {profile.previousClass}</span>
                    )}
                    {profile.leavingYear && (
                      <span className="text-xs text-indigo-600">({profile.leavingYear})</span>
                    )}
                  </div>
                  <p className="mt-1 text-xs text-indigo-800 leading-relaxed">
                    Student transferred mid-year from <strong>{profile.previousSchool?.name || profile.previousSchoolName}</strong>. Previous term marks (Term 1) are preserved independently in external academic records.
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* 3. PORTAL ACCOUNT & STATUS CARD */}
          <div className="rounded-2xl border border-slate-200/80 bg-white p-4 sm:p-5 shadow-xs">
            <div className="flex items-center justify-between mb-3.5 pb-2.5 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <div className="grid h-7 w-7 place-items-center rounded-lg bg-blue-50 text-blue-600">
                  <KeyRound className="h-4 w-4" />
                </div>
                <h3 className="text-sm sm:text-base font-bold text-slate-900">Portal Account & Access Status</h3>
              </div>
              <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${profile.status === "ACTIVE" ? "bg-emerald-50 text-emerald-700 border border-emerald-100" : "bg-slate-100 text-slate-600"
                }`}>
                Student: {profile.status}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              <div className="flex items-center gap-2.5">
                <div className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-blue-50 text-blue-600">
                  <Mail className="h-4 w-4" />
                </div>
                <div>
                  <span className="block text-[11px] font-medium text-slate-400">Portal Email</span>
                  <span className="block font-bold text-slate-900 text-xs sm:text-sm truncate max-w-[160px]" title={profile.email || "No email yet"}>
                    {profile.email || "No email assigned"}
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-2.5">
                <div className={`grid h-8 w-8 shrink-0 place-items-center rounded-lg ${profile.portalStatus === "ACTIVE"
                  ? "bg-emerald-50 text-emerald-600"
                  : profile.portalStatus === "INVITED"
                    ? "bg-blue-50 text-blue-600"
                    : "bg-slate-100 text-slate-500"
                  }`}>
                  <KeyRound className="h-4 w-4" />
                </div>
                <div>
                  <span className="block text-[11px] font-medium text-slate-400">Portal Login Status</span>
                  <span className={`block font-bold text-xs sm:text-sm ${profile.portalStatus === "ACTIVE"
                    ? "text-emerald-700"
                    : profile.portalStatus === "INVITED"
                      ? "text-blue-700"
                      : "text-slate-500"
                    }`}>
                    {profile.portalStatus === "ACTIVE"
                      ? "Active Login"
                      : profile.portalStatus === "INVITED"
                        ? "Invite Sent"
                        : "Not Activated"}
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-2.5">
                <div className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-emerald-50 text-emerald-600">
                  <CheckCircle2 className="h-4 w-4" />
                </div>
                <div>
                  <span className="block text-[11px] font-medium text-slate-400">Enrollment Status</span>
                  <span className="block font-bold text-slate-900 text-xs sm:text-sm">
                    {current?.status ?? profile.status}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* PARENT / GUARDIAN CARD - SOFT UI REDESIGN */}
          <div className="rounded-2xl border border-slate-200/90 bg-white p-4 sm:p-5 shadow-xs">
            {/* Header */}
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2.5">
                <div className="grid h-8 w-8 place-items-center rounded-xl bg-blue-50 text-blue-600 border border-blue-100/80 shrink-0">
                  <Users className="h-4 w-4" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-sm sm:text-base font-bold text-slate-900">
                      Parent / Guardian Information
                    </h3>
                    <span className="rounded-full bg-blue-50 border border-blue-200/70 px-2 py-0.5 text-[10px] font-bold text-blue-700">
                      {profile.guardians.length} {profile.guardians.length === 1 ? "Linked" : "Linked"}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-400">
                    Linked guardians who receive attendance SMS, portal access, and fee statements.
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setIsManagingGuardians((prev) => {
                      const next = !prev;
                      if (!next) setShowLinkGuardian(false);
                      return next;
                    });
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold shadow-2xs transition active:scale-[0.98] cursor-pointer ${isManagingGuardians
                    ? "bg-blue-600 text-white hover:bg-blue-500 shadow-xs"
                    : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                    }`}
                >
                  <Pencil className="h-3 w-3" />
                  <span>{isManagingGuardians ? "✓ Done Managing" : "Manage Guardian"}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setShowLinkGuardian((prev) => !prev)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50/70 px-3 py-1.5 text-xs font-semibold text-blue-700 shadow-2xs hover:bg-blue-100 transition active:scale-[0.98] cursor-pointer"
                >
                  <Plus className="h-3 w-3" />
                  <span>{showLinkGuardian ? "Close Search" : "Link Parent"}</span>
                </button>
              </div>
            </div>

            {/* Active Edit Mode Banner */}
            {isManagingGuardians && (
              <div className="mt-3 flex items-center justify-between rounded-xl bg-blue-50/80 border border-blue-200/90 px-3.5 py-2.5 text-xs text-blue-800 animate-in fade-in">
                <div className="flex items-center gap-2">
                  <span className="flex h-2 w-2 rounded-full bg-blue-600 animate-pulse shrink-0" />
                  <span>
                    <strong>Edit Mode Active:</strong> You can update parent relationships, unlink guardians, or search and attach new parents below.
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setIsManagingGuardians(false);
                    setShowLinkGuardian(false);
                  }}
                  className="rounded-lg bg-white px-2.5 py-1 text-[11px] font-bold text-blue-700 border border-blue-200 shadow-2xs hover:bg-blue-50 cursor-pointer"
                >
                  Done
                </button>
              </div>
            )}

            {/* Linked Parents List */}
            {profile.guardians.length > 0 ? (
              <div className="mt-3.5 space-y-3">
                {profile.guardians.map((link) => {
                  const parentTargetUrl = window.location.pathname.startsWith("/superadmin")
                    ? `/superadmin/parents/${link.guardian.id}`
                    : `/school/parents/${link.guardian.id}`;

                  return (
                    <div
                      key={link.guardian.publicId}
                      className="rounded-2xl border border-slate-200/80 bg-white p-3.5 sm:p-4 shadow-2xs hover:border-slate-300 transition"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        {/* Left: Clickable Avatar + Name + Badges */}
                        <div className="flex items-start sm:items-center gap-3 min-w-0">
                          {/* Clickable Avatar */}
                          <Link
                            to={parentTargetUrl}
                            title={`View ${link.guardian.firstName} ${link.guardian.lastName}'s profile`}
                            className="relative group shrink-0 cursor-pointer"
                          >
                            {link.guardian.photoUrl ? (
                              <img
                                src={link.guardian.photoUrl}
                                alt={`${link.guardian.firstName} ${link.guardian.lastName}`}
                                className="h-11 w-11 rounded-2xl object-cover ring-2 ring-slate-100 group-hover:ring-2 group-hover:ring-blue-500 shadow-xs transition"
                              />
                            ) : (
                              <div className="h-11 w-11 rounded-2xl overflow-hidden shadow-xs border border-slate-200 group-hover:ring-2 group-hover:ring-blue-500 transition">
                                <RoleAvatarIcon role="PARENT" className="h-full w-full" />
                              </div>
                            )}
                          </Link>

                          {/* Clickable Name & Sub-details */}
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <Link
                                to={parentTargetUrl}
                                className="font-bold text-slate-900 text-sm hover:text-blue-600 hover:underline inline-flex items-center gap-1 group transition cursor-pointer"
                              >
                                <span>{link.guardian.firstName} {link.guardian.lastName}</span>
                                <ExternalLink className="h-3 w-3 text-slate-400 group-hover:text-blue-600 opacity-60 transition" />
                              </Link>

                              <span className="rounded-lg bg-blue-50 px-2 py-0.5 text-[10px] font-bold text-blue-700 border border-blue-200/70">
                                {link.relationship}
                              </span>

                              <span className="font-mono text-[10px] font-semibold text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded-md">
                                {link.guardian.publicId}
                              </span>
                            </div>

                            {/* Contact chips row */}
                            <div className="mt-1 flex flex-wrap items-center gap-3 text-xs text-slate-600">
                              {link.guardian.phone ? (
                                <a
                                  href={`tel:${link.guardian.phone}`}
                                  className="inline-flex items-center gap-1 hover:text-blue-600 transition"
                                >
                                  <Phone className="h-3 w-3 text-slate-400" />
                                  <span>{link.guardian.phone}</span>
                                </a>
                              ) : (
                                <span className="inline-flex items-center gap-1 text-slate-400">
                                  <Phone className="h-3 w-3" /> No phone
                                </span>
                              )}

                              {link.guardian.email ? (
                                <a
                                  href={`mailto:${link.guardian.email}`}
                                  className="inline-flex items-center gap-1 hover:text-blue-600 transition truncate max-w-[200px]"
                                >
                                  <Mail className="h-3 w-3 text-slate-400" />
                                  <span className="truncate">{link.guardian.email}</span>
                                </a>
                              ) : null}
                            </div>
                          </div>
                        </div>

                        {/* Right: Actions */}
                        <div className="flex items-center gap-2 self-end sm:self-center shrink-0">
                          {isManagingGuardians ? (
                            <>
                              <select
                                className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 shadow-2xs hover:border-blue-400 transition focus:outline-none"
                                value={["FATHER", "MOTHER", "GUARDIAN"].includes(link.relationship.toUpperCase()) ? link.relationship.toUpperCase() : "GUARDIAN"}
                                onChange={async (event) => {
                                  setError("");
                                  try {
                                    await api(`/api/v1/students/${profile.id}/guardians/${link.guardian.id}`, {
                                      method: "PATCH",
                                      body: JSON.stringify({ relationship: event.target.value }),
                                    });
                                    await loadProfile();
                                    setMessage("Guardian relationship updated.");
                                  } catch (caught) {
                                    setError(caught instanceof Error ? caught.message : "Could not update relationship.");
                                  }
                                }}
                              >
                                <option value="FATHER">Father</option>
                                <option value="MOTHER">Mother</option>
                                <option value="GUARDIAN">Guardian</option>
                              </select>

                              <button
                                type="button"
                                className="inline-flex items-center gap-1 rounded-xl border border-rose-200 bg-rose-50/70 px-2.5 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100 transition shadow-2xs cursor-pointer"
                                title="Unlink guardian"
                                onClick={async () => {
                                  if (!window.confirm(`Are you sure you want to unlink ${link.guardian.firstName} ${link.guardian.lastName} from this student?`)) return;
                                  setError("");
                                  try {
                                    await api(`/api/v1/students/${profile.id}/guardians/${link.guardian.id}`, { method: "DELETE" });
                                    setMessage("Parent unlinked.");
                                    await loadProfile();
                                  } catch (caught) {
                                    setError(caught instanceof Error ? caught.message : "Could not unlink the parent.");
                                  }
                                }}
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                                <span>Unlink</span>
                              </button>
                            </>
                          ) : (
                            <Link
                              to={parentTargetUrl}
                              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50/80 px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-2xs hover:bg-blue-50 hover:border-blue-200 hover:text-blue-700 transition cursor-pointer"
                            >
                              <span>View Parent Profile</span>
                              <ExternalLink className="h-3 w-3" />
                            </Link>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              !showLinkGuardian && (
                <div className="mt-3.5 rounded-2xl border border-dashed border-slate-200 p-8 text-center text-slate-400 bg-slate-50/40">
                  <Users className="mx-auto h-8 w-8 text-slate-300" />
                  <p className="mt-2 text-sm font-semibold text-slate-600">No parent or guardian linked yet</p>
                  <p className="text-xs text-slate-400 mt-0.5">Link a registered parent to enable portal access, notices, and payment tracing.</p>
                  <button
                    type="button"
                    onClick={() => setShowLinkGuardian(true)}
                    className="mt-4 inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white shadow-2xs hover:bg-blue-500 transition cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Link Parent / Guardian
                  </button>
                </div>
              )
            )}

            {/* EXPANDABLE SOFT UI LINK PARENT FORM */}
            {showLinkGuardian && (
              <div className="mt-4 rounded-2xl border border-blue-200/80 bg-blue-50/30 p-4 sm:p-5 animate-in fade-in duration-200 shadow-2xs">
                <div className="flex items-center justify-between mb-3 pb-2 border-b border-blue-100">
                  <div className="flex items-center gap-2">
                    <Search className="h-4 w-4 text-blue-600" />
                    <h4 className="text-xs sm:text-sm font-bold text-slate-900">
                      Search & Link Parent Record
                    </h4>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowLinkGuardian(false)}
                    className="text-xs font-semibold text-slate-400 hover:text-slate-600 cursor-pointer"
                  >
                    ✕ Close
                  </button>
                </div>

                <div className="space-y-3">
                  {/* Relationship selector chips */}
                  <div>
                    <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider block mb-1.5">
                      Relationship to Student
                    </span>
                    <div className="flex flex-wrap gap-2">
                      {[
                        { value: "FATHER", label: "Father" },
                        { value: "MOTHER", label: "Mother" },
                        { value: "GUARDIAN", label: "Legal Guardian" },
                      ].map((rel) => (
                        <button
                          key={rel.value}
                          type="button"
                          onClick={() => setRelationship(rel.value)}
                          className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold transition shadow-2xs cursor-pointer ${relationship === rel.value
                            ? "bg-blue-600 text-white shadow-xs"
                            : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                            }`}
                        >
                          {relationship === rel.value && <Check className="h-3.5 w-3.5" />}
                          <span>{rel.label}</span>
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Search Input with Debounced Lookup */}
                  <div className="relative">
                    <Search className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                    <input
                      className="w-full rounded-xl border border-slate-200 bg-white py-2 pl-10 pr-9 text-xs sm:text-sm text-slate-800 placeholder:text-slate-400 shadow-2xs focus:border-blue-500 focus:outline-none transition"
                      placeholder="Type name, phone, email, or parent ID (e.g. PAR-00017)..."
                      value={guardianQuery}
                      onChange={(event) => setGuardianQuery(event.target.value)}
                    />
                    {guardianQuery && (
                      <button
                        type="button"
                        onClick={() => {
                          setGuardianQuery("");
                          setGuardianHits([]);
                        }}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Instant Search Hits */}
                {guardianHits.length > 0 && (
                  <div className="mt-3.5 space-y-2 border-t border-blue-100 pt-3">
                    <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider block">
                      Matching Parents ({guardianHits.length}):
                    </span>
                    {guardianHits.map((hit) => (
                      <div
                        key={hit.id}
                        className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3 hover:bg-slate-50 transition shadow-2xs"
                      >
                        <div className="flex items-center gap-3">
                          <div className="h-9 w-9 rounded-xl overflow-hidden shadow-xs border border-slate-200 shrink-0">
                            {hit.photoUrl ? (
                              <img src={hit.photoUrl} alt="" className="h-full w-full object-cover" />
                            ) : (
                              <RoleAvatarIcon role="PARENT" className="h-full w-full" />
                            )}
                          </div>
                          <div>
                            <div className="flex items-center gap-2">
                              <p className="font-bold text-slate-900 text-sm">
                                {hit.firstName} {hit.lastName}
                              </p>
                              <span className="font-mono text-[10px] font-semibold text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded-md">
                                {hit.publicId}
                              </span>
                            </div>
                            <p className="text-xs text-slate-400 mt-0.5">
                              {hit.phone || "No phone"} {hit.email ? `· ${hit.email}` : ""}
                            </p>
                          </div>
                        </div>

                        <button
                          type="button"
                          className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-1.5 text-xs font-semibold text-white shadow-2xs hover:bg-blue-500 transition cursor-pointer"
                          onClick={async () => {
                            setError("");
                            try {
                              await api(`/api/v1/students/${profile.id}/guardians`, {
                                method: "POST",
                                body: JSON.stringify({ guardianId: hit.id, relationship }),
                              });
                              setMessage(`Linked ${hit.firstName} ${hit.lastName} as ${relationship}.`);
                              setGuardianHits([]);
                              setGuardianQuery("");
                              setShowLinkGuardian(false);
                              await loadProfile();
                            } catch (caught) {
                              setError(caught instanceof Error ? caught.message : "Could not link the parent.");
                            }
                          }}
                        >
                          <Check className="h-3.5 w-3.5" />
                          <span>Link to Student</span>
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* CURRENT ENROLLMENT VS. PREVIOUS SCHOOL HISTORY */}
          <div className="rounded-3xl border border-slate-100 bg-white p-6 shadow-sm space-y-5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="grid h-8 w-8 place-items-center rounded-xl bg-indigo-50 text-indigo-600">
                  <History className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900">Current School & Previous Enrollment History</h3>
                  <p className="text-xs text-slate-500">Current active placement displayed separately from preserved historical enrollments</p>
                </div>
              </div>
            </div>

            <div className="grid gap-4 md:grid-cols-2">
              {/* Current Active School & Enrollment */}
              <div className="rounded-2xl border border-emerald-200 bg-emerald-50/40 p-4 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-700">
                    Current School & Enrollment
                  </span>
                  <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[10px] font-extrabold text-emerald-800">
                    {profile.currentEnrollment ? "ACTIVE" : profile.status}
                  </span>
                </div>
                {profile.currentEnrollment ? (
                  <div className="text-xs text-slate-800 space-y-1">
                    <p className="text-sm font-extrabold text-slate-900" title={formatBranch(profile.currentEnrollment.schoolName).fullTitleSomali}>
                      {formatBranch(profile.currentEnrollment.schoolName).fullTitleSomali}
                    </p>
                    <p className="font-semibold text-slate-700">
                      {profile.currentEnrollment.academicYear.name} · {profile.currentEnrollment.level} · Section {profile.currentEnrollment.section.name}
                    </p>
                    <p className="text-slate-500 font-mono text-[11px]">
                      Student #{profile.currentEnrollment.studentNumber} · Roll #{profile.currentEnrollment.rollNumber}
                    </p>
                  </div>
                ) : (
                  <p className="text-xs text-slate-500">
                    No active enrollment currently. Student status is <strong>{profile.status}</strong>.
                  </p>
                )}
              </div>

              {/* Previous School / Historical Enrollments */}
              <div className="rounded-2xl border border-slate-200 bg-slate-50/60 p-4 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    Previous School History
                  </span>
                  <span className="rounded-full bg-slate-200 px-2.5 py-0.5 text-[10px] font-bold text-slate-700">
                    {(profile.previousEnrollments ?? profile.enrollments.filter((e) => e.status !== "ACTIVE")).length} Historical Record(s)
                  </span>
                </div>
                {(profile.previousEnrollments ?? profile.enrollments.filter((e) => e.status !== "ACTIVE")).length > 0 ? (
                  <div className="space-y-2 max-h-40 overflow-y-auto pr-1">
                    {(profile.previousEnrollments ?? profile.enrollments.filter((e) => e.status !== "ACTIVE")).map((hist) => (
                      <div key={hist.id} className="rounded-xl bg-white p-2.5 border border-slate-200/80 text-xs flex items-center justify-between gap-2">
                        <div>
                          <p className="font-bold text-slate-900" title={formatBranch(hist.schoolName).fullTitleSomali}>
                            {formatBranch(hist.schoolName).fullTitleSomali}
                          </p>
                          <p className="text-[11px] text-slate-500">
                            {hist.academicYear.name} · {hist.level} · Sec {hist.section.name}
                          </p>
                        </div>
                        <div className="text-right">
                          <span className="inline-block rounded bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-700">
                            {hist.status}
                          </span>
                          {hist.externalTransfer?.certificateNumber ? (
                            <p className="font-mono text-[10px] text-amber-700 mt-0.5">
                              TC #{hist.externalTransfer.certificateNumber}
                            </p>
                          ) : null}
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (profile.previousSchool || profile.previousSchoolName) ? (
                  <div className="text-xs text-slate-700">
                    <p className="font-bold">{profile.previousSchool?.name || profile.previousSchoolName}</p>
                    <p className="text-[11px] text-slate-500">
                      {profile.previousClass || "Previous class"} {profile.leavingYear ? `· ${profile.leavingYear}` : ""}
                    </p>
                  </div>
                ) : (
                  <p className="text-xs text-slate-400">No previous school or historical transfer records.</p>
                )}
              </div>
            </div>
          </div>

          {/* MOVE STUDENT WITHIN SCHOOL */}
          {profile.placement && current ? (
            <div className="rounded-3xl border border-slate-100 bg-white p-6 shadow-sm">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h3 className="text-base font-bold text-slate-900">Move within this school</h3>
                  <p className="mt-0.5 text-xs text-slate-500">
                    Currently enrolled in {current.level} · Section {current.section.name}.
                  </p>
                </div>
                <span className="rounded-full bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-700">
                  {profile.school?.name} · {profile.placement.year}
                </span>
              </div>
              <div className="mt-4 grid grid-cols-1 items-end gap-3 md:grid-cols-[1fr_1fr_auto]">
                <label className="text-xs font-semibold text-slate-700">
                  Class / Form
                  <select
                    className="mt-1 h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm"
                    value={moveClass}
                    onChange={(event) => {
                      setMoveClass(event.target.value);
                      setPlacementSection("");
                    }}
                  >
                    <option value="">Select class</option>
                    {[
                      ...new Set(
                        profile.placement.sections
                          .filter((section) => section.id !== profile.placement?.sectionId)
                          .map((section) => section.label.split(" · Section ")[0])
                      ),
                    ].map((label) => (
                      <option key={label} value={label}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="text-xs font-semibold text-slate-700">
                  Section
                  <select
                    className="mt-1 h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm"
                    value={placementSection}
                    onChange={(event) => setPlacementSection(event.target.value)}
                    disabled={!moveClass}
                  >
                    <option value="">Select section</option>
                    {profile.placement.sections
                      .filter(
                        (section) =>
                          section.id !== profile.placement?.sectionId &&
                          section.label.startsWith(`${moveClass} · Section `)
                      )
                      .map((section) => (
                        <option key={section.id} value={section.id}>
                          {section.label.split(" · Section ")[1] ?? section.label}
                        </option>
                      ))}
                  </select>
                </label>
                <button
                  type="button"
                  className="h-10 rounded-xl bg-blue-600 px-5 text-xs font-semibold text-white shadow-sm hover:bg-blue-500 disabled:opacity-40"
                  disabled={!placementSection || placementSection === profile.placement.sectionId}
                  onClick={() => setMoveOpen(true)}
                >
                  Move student
                </button>
              </div>
            </div>
          ) : null}
        </div>
      )}

      {(tab === "Subjects" || tab === "Results") ? (
        <div className="space-y-6">
          {/* EXTERNAL ACADEMIC RECORDS — PREVIOUS SCHOOL TERM 1 */}
          <section className="overflow-hidden rounded-2xl border border-indigo-200/90 bg-gradient-to-br from-indigo-50/70 via-white to-blue-50/40 shadow-xs">
            <div className="flex flex-col gap-3 border-b border-indigo-100/80 bg-indigo-50/50 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-start gap-3">
                <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-indigo-600 text-white shadow-xs">
                  <GraduationCap className="h-5 w-5" />
                </div>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-base font-bold text-indigo-950">
                      External Academic Records — Previous School Term 1
                    </h3>
                    {profile.externalExamRecords && profile.externalExamRecords.length > 0 && (
                      <span className="rounded-full bg-indigo-100 px-2.5 py-0.5 font-mono text-[11px] font-bold text-indigo-900 ring-1 ring-indigo-200">
                        {profile.externalExamRecords.length} Subject{profile.externalExamRecords.length === 1 ? "" : "s"}
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 text-xs text-slate-600">
                    Student-specific previous school subjects and marks. Strictly isolated from school classes, sections, and other students.
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => openAddExternalModal("excel")}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-white px-3 py-2 text-xs font-semibold text-indigo-700 shadow-2xs transition hover:bg-indigo-50 cursor-pointer"
                >
                  <FileSpreadsheet className="h-3.5 w-3.5" />
                  Excel Import
                </button>
                <button
                  type="button"
                  onClick={() => openAddExternalModal("manual")}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-indigo-500 cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add External Term 1 Marks
                </button>
              </div>
            </div>

            {profile.externalExamRecords && profile.externalExamRecords.length > 0 ? (
              <div className="overflow-x-auto bg-white">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-100 bg-slate-50/70 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                    <tr>
                      <th className="px-5 py-3">Subject</th>
                      <th className="px-3 py-3">Marks</th>
                      <th className="px-3 py-3">Score</th>
                      <th className="px-4 py-3">Previous School</th>
                      <th className="px-3 py-3">Term / Year</th>
                      <th className="px-3 py-3">Source</th>
                      <th className="px-3 py-3">Status</th>
                      <th className="px-5 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-slate-800">
                    {profile.externalExamRecords.map((rec) => {
                      const max = rec.maxMarks ?? 100;
                      const pct = max > 0 ? Math.round((rec.marksObtained / max) * 100) : null;
                      const wasEdited = rec.originalMarks !== null && rec.originalMarks !== undefined && rec.originalMarks !== rec.marksObtained;
                      const revCount = rec.revisions?.length ?? 0;
                      return (
                        <tr key={rec.id} className="transition hover:bg-indigo-50/25">
                          <td className="px-5 py-3">
                            <div className="font-bold text-slate-900">{rec.subject}</div>
                            {rec.notes && <p className="mt-0.5 text-[11px] text-slate-500 line-clamp-1">{rec.notes}</p>}
                          </td>
                          <td className="px-3 py-3">
                            <div className="font-mono font-bold text-indigo-700">
                              {rec.marksObtained} <span className="font-normal text-slate-400">/ {max}</span>
                            </div>
                            {wasEdited && (
                              <div className="text-[10px] font-medium text-amber-700">
                                Original: {rec.originalMarks}
                              </div>
                            )}
                          </td>
                          <td className="px-3 py-3">
                            <span className="inline-flex rounded-lg bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-semibold text-slate-700">
                              {pct !== null ? `${pct}%` : "—"}
                            </span>
                          </td>
                          <td className="px-4 py-3">
                            <div className="font-medium text-slate-800">{rec.originSchool || "External School"}</div>
                            {rec.gradeOrClass && <div className="text-[11px] text-slate-500">{rec.gradeOrClass}</div>}
                          </td>
                          <td className="px-3 py-3">
                            <span className="inline-flex rounded-md bg-indigo-50 px-2 py-0.5 text-[10px] font-bold text-indigo-700">
                              {rec.term === "TERM_2" ? "Term 2" : "Term 1"}
                            </span>
                            {rec.examYear && <div className="mt-0.5 text-[11px] text-slate-500">{rec.examYear}</div>}
                          </td>
                          <td className="px-3 py-3">
                            <span className="inline-flex rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                              {rec.source === "EXCEL_IMPORT" ? "Excel" : rec.source === "TRANSFER_RECORD" ? "Transfer" : "Manual"}
                            </span>
                          </td>
                          <td className="px-3 py-3">
                            <button
                              type="button"
                              disabled={extVerifyBusyId === rec.id}
                              onClick={() => toggleExternalMarkVerify(rec)}
                              title="Click to toggle verification status"
                              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase transition cursor-pointer ${rec.isVerified
                                ? "bg-emerald-100 text-emerald-800 hover:bg-emerald-200"
                                : "bg-amber-100 text-amber-800 hover:bg-amber-200"
                                }`}
                            >
                              {rec.isVerified ? <CheckCircle2 className="h-3 w-3" /> : <Clock className="h-3 w-3" />}
                              {rec.isVerified ? "Verified" : "Unverified"}
                            </button>
                          </td>
                          <td className="px-5 py-3 text-right">
                            <div className="inline-flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => {
                                  setExtEditTarget(rec);
                                  setExtEditMarks(String(rec.marksObtained));
                                  setExtEditMaxMarks(String(rec.maxMarks ?? 100));
                                  setExtEditReason("");
                                  setExtEditNotes(rec.notes ?? "");
                                  setExtError("");
                                }}
                                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:border-indigo-300 hover:text-indigo-700 cursor-pointer"
                              >
                                <Pencil className="h-3 w-3" />
                                Edit
                              </button>
                              {revCount > 0 && (
                                <button
                                  type="button"
                                  onClick={() => setExtHistoryTarget(rec)}
                                  className="inline-flex items-center gap-1 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-800 hover:bg-amber-100 cursor-pointer"
                                  title="View edit revision history"
                                >
                                  <History className="h-3 w-3" />
                                  {revCount}
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="flex flex-col items-center justify-center bg-white/80 px-6 py-8 text-center">
                <p className="text-sm font-semibold text-slate-700">No external previous-school Term 1 records yet</p>
                <p className="mt-1 max-w-md text-xs text-slate-500">
                  If this student transferred from a school outside EMP with Term 1 subjects and marks, add them manually or import via Excel without affecting class subjects.
                </p>
              </div>
            )}
          </section>
          {/* ACADEMIC YEAR SELECTOR (Single Year vs All Years) */}
          {profile.enrollments.length > 0 && (
            <section className="rounded-2xl border border-slate-200/90 bg-white p-3.5 shadow-2xs">
              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Academic Year Filter</p>
                  <p className="text-xs text-slate-600 mt-0.5">
                    Select a specific academic year to inspect its subjects and Term 1 / Term 2 results, or view all years together.
                  </p>
                </div>
                <span className="rounded-full bg-blue-50 px-2.5 py-0.5 text-[11px] font-bold text-blue-700 border border-blue-100">
                  {profile.enrollments.length} {profile.enrollments.length === 1 ? "Academic Year" : "Academic Years"}
                </span>
              </div>
              <div className="mt-3 flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => setSelectedAcademicYearId("ALL")}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold transition cursor-pointer ${selectedAcademicYearId === "ALL"
                    ? "bg-[#1d4ed8] text-white shadow-xs"
                    : "border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
                    }`}
                >
                  <span>All Years</span>
                  <span className={`rounded-full px-1.5 py-0.2 text-[10px] ${selectedAcademicYearId === "ALL" ? "bg-white/20 text-white" : "bg-white text-slate-600"}`}>
                    {profile.enrollments.length}
                  </span>
                </button>
                {profile.enrollments.map((enr) => {
                  const yearKey = enr.academicYear.id || enr.academicYear.name;
                  const isSel = selectedAcademicYearId === yearKey;
                  return (
                    <button
                      key={enr.id}
                      type="button"
                      onClick={() => setSelectedAcademicYearId(yearKey)}
                      className={`inline-flex items-center gap-2 rounded-xl px-3 py-1.5 text-xs font-bold transition cursor-pointer ${isSel
                        ? "bg-[#1d4ed8] text-white shadow-xs"
                        : "border border-slate-200 bg-white text-slate-800 hover:border-blue-300 hover:bg-blue-50/50"
                        }`}
                    >
                      <span>{enr.academicYear.name}</span>
                      <span
                        className={`rounded-md px-2 py-0.5 text-[11px] font-extrabold ${isSel
                          ? "bg-white/20 text-white"
                          : "bg-blue-50 text-blue-700 border border-blue-100"
                          }`}
                      >
                        {enr.level} · Sec {enr.section.name}
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>
          )}

          {profile.enrollments
            .filter((enrollment) => selectedAcademicYearId === "ALL" || (enrollment.academicYear.id || enrollment.academicYear.name) === selectedAcademicYearId)
            .map((enrollment) => {
              const exam = enrollment.examination;
              const markNames = [...new Set([...(exam?.term1.subjects ?? []), ...(exam?.term2.subjects ?? [])].map((subject) => subject.name))].sort((left, right) => left.localeCompare(right));
              const outcome = enrollment.outcome ?? { code: enrollment.status, label: enrollment.status, detail: "" };
              return (
                <div key={enrollment.id} className="space-y-3">
                  <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-base font-extrabold text-slate-950">{enrollment.academicYear.name}</h3>
                        <span className="rounded-lg bg-blue-50 border border-blue-200/80 px-2.5 py-0.5 text-xs font-extrabold text-blue-800">
                          {enrollment.level} · Section {enrollment.section.name}
                        </span>
                        <span className="text-xs text-slate-500">{enrollment.schoolName}{outcome.detail ? ` — ${outcome.detail}` : ""}</span>
                      </div>
                    </div>
                    <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                      <article className="rounded-xl border border-blue-100 bg-blue-50/80 px-3 py-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-[10px] font-bold uppercase tracking-wider text-blue-700">
                            {exam?.term1.source === "EXTERNAL" ? "Term 1 (Previous School)" : "Term 1 Average"}
                          </p>
                          {exam?.term1.source === "EXTERNAL" ? (
                            <span className="rounded bg-indigo-100 px-1.5 py-0.5 text-[9px] font-bold text-indigo-800">External</span>
                          ) : null}
                        </div>
                        <p className="mt-1 text-lg font-black leading-none text-slate-950">
                          {exam?.term1.notProvided ? "Not Provided" : averageText(exam?.term1.average ?? null)}
                        </p>
                        <p className="mt-1 text-[11px] text-slate-500">
                          {exam?.term1.notProvided
                            ? "No Term 1 marks recorded"
                            : exam && exam.term1.possible > 0
                              ? `${exam.term1.obtained} / ${exam.term1.possible} · ${exam.term1.source === "EXTERNAL" ? (exam.term1.originSchool ?? "Previous School") : statusCaption(exam.term1.status)}`
                              : statusCaption(exam?.term1.status)}
                        </p>
                      </article>
                      <article className="rounded-xl border border-violet-100 bg-violet-50/80 px-3 py-2.5">
                        <p className="text-[10px] font-bold uppercase tracking-wider text-violet-700">Term 2 Average</p>
                        <p className="mt-1 text-lg font-black leading-none text-slate-950">{averageText(exam?.term2.average ?? null)}</p>
                        <p className="mt-1 text-[11px] text-slate-500">{exam && exam.term2.possible > 0 ? `${exam.term2.obtained} / ${exam.term2.possible} · ${statusCaption(exam.term2.status)}` : statusCaption(exam?.term2.status)}</p>
                      </article>
                      <article className="rounded-xl border border-emerald-100 bg-emerald-50/80 px-3 py-2.5">
                        <p className="text-[10px] font-bold uppercase tracking-wider text-emerald-700">
                          {exam?.overall.evaluationBasis === "TERM_2_ONLY" ? "Evaluation basis" : "Year Average"}
                        </p>
                        <p className="mt-1 text-lg font-black leading-none text-slate-950">
                          {exam?.overall.evaluationBasis === "TERM_2_ONLY"
                            ? "Term 2 Only"
                            : averageText(
                              exam?.overall.average ?? (
                                exam?.term1.average != null && exam?.term2.average != null && !exam?.term1.notProvided
                                  ? Math.round(((exam.term1.average + exam.term2.average) / 2) * 100) / 100
                                  : null
                              )
                            )}
                        </p>
                        <p className="mt-1 text-[11px] text-slate-500">
                          {exam?.overall.evaluationBasis === "TERM_2_ONLY"
                            ? "No Term 1 marks recorded"
                            : exam && exam.overall.possible > 0
                              ? `${exam.overall.obtained} / ${exam.overall.possible} · ${statusCaption(exam.overall.status)}`
                              : statusCaption(exam?.overall.status)}
                        </p>
                      </article>
                    </div>
                    {enrollment.promotionDecision?.isSpecialDecision ? (
                      <div className="mt-2.5 rounded-xl border border-indigo-200 bg-indigo-50/70 px-3 py-2 text-xs text-indigo-950">
                        <p className="font-bold">Promoted — Special Approval (Term 2 Only)</p>
                        {enrollment.promotionDecision.decisionReason ? (
                          <p className="mt-0.5 text-[11px]">Reason: {enrollment.promotionDecision.decisionReason}{enrollment.promotionDecision.authorizedByName ? ` · Approved by ${enrollment.promotionDecision.authorizedByName}` : ""}</p>
                        ) : null}
                      </div>
                    ) : null}
                  </section>
                  <div className="grid gap-3 xl:grid-cols-2">
                    <article className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xs">
                      <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-4 py-3">
                        <div className="flex items-center gap-2.5">
                          <span className="grid h-8 w-8 place-items-center rounded-lg bg-blue-50 text-blue-600"><BookOpen className="h-4 w-4" /></span>
                          <div>
                            <h3 className="text-sm font-bold text-slate-950">Subjects &amp; Teachers</h3>
                            <p className="text-[11px] text-slate-500">{enrollment.academicYear.name} ({enrollment.level} {enrollment.section.name})</p>
                          </div>
                        </div>
                        <span className="shrink-0 rounded-full bg-blue-50 px-2.5 py-0.5 text-[11px] font-bold text-blue-600">{enrollment.subjects.length} subjects</span>
                      </div>
                      <div className="overflow-x-auto">
                        <table className="min-w-full text-left text-xs">
                          <thead className="bg-slate-50 text-[10px] uppercase tracking-wider text-slate-400">
                            <tr><th className="px-4 py-2.5">#</th><th className="px-3 py-2.5">Subject</th><th className="px-3 py-2.5">Teacher</th><th className="px-3 py-2.5">Actions</th></tr>
                          </thead>
                          <tbody>
                            {enrollment.subjects.map((subject, index) => (
                              <tr key={subject.id} className="border-t border-slate-100 hover:bg-slate-50/60">
                                <td className="px-4 py-2.5 text-slate-400">{index + 1}</td>
                                <td className="px-3 py-2.5 font-semibold text-slate-900">{subject.name}</td>
                                <td className="px-3 py-2.5">
                                  {subject.teacher
                                    ? <span className="rounded-lg bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700">{subject.teacher}</span>
                                    : <span className="rounded-lg bg-slate-100 px-2 py-0.5 text-[11px] text-slate-500">No teacher assigned</span>}
                                </td>
                                <td className="px-3 py-2.5">
                                  {!subject.teacher ? (
                                    <button
                                      type="button"
                                      className="inline-flex items-center gap-1 rounded-lg bg-blue-50 px-2.5 py-1 text-[11px] font-semibold text-blue-600 hover:bg-blue-100"
                                      onClick={() => void openTeacherAssignment(enrollment.section.id, subject.id, subject.name)}
                                    >
                                      <Pencil className="h-3 w-3" /> Assign
                                    </button>
                                  ) : <span className="text-[11px] text-slate-400">Assigned</span>}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                        {!enrollment.subjects.length ? <p className="px-4 py-6 text-xs text-slate-500">No subjects assigned to this section.</p> : null}
                      </div>
                    </article>

                    <article className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xs">
                      <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-4 py-3">
                        <div className="flex items-center gap-2.5">
                          <span className="grid h-8 w-8 place-items-center rounded-lg bg-blue-50 text-blue-600"><ClipboardList className="h-4 w-4" /></span>
                          <div>
                            <h3 className="text-sm font-bold text-slate-950">Exams &amp; Term Status</h3>
                            <p className="text-[11px] text-slate-500">Term 1 &amp; Term 2 subject results</p>
                          </div>
                        </div>
                        <span className="shrink-0 rounded-full bg-blue-50 px-2.5 py-0.5 text-[11px] font-bold text-blue-600">2 terms</span>
                      </div>
                      <div className="overflow-x-auto">
                        <table className="min-w-full text-left text-xs">
                          <thead className="bg-slate-50 text-[10px] uppercase tracking-wider text-slate-400">
                            <tr><th className="px-4 py-2.5">#</th><th className="px-3 py-2.5">Subject</th><th className="px-3 py-2.5">Term 1</th><th className="px-3 py-2.5">Term 2</th></tr>
                          </thead>
                          <tbody>
                            {(markNames.length ? markNames : enrollment.subjects.map((subject) => subject.name)).map((name, index) => {
                              const subject = enrollment.subjects.find((item) => item.name === name);
                              const termMark = (term: "term1" | "term2") => exam?.[term].subjects.find((item) => item.name === name);
                              return (
                                <tr key={name} className="border-t border-slate-100 hover:bg-slate-50/60">
                                  <td className="px-4 py-2.5 text-slate-400">{index + 1}</td>
                                  <td className="px-3 py-2.5 font-semibold text-slate-900">{name}</td>
                                  {(["term1", "term2"] as const).map((termCode) => {
                                    const fromExam = termMark(termCode);
                                    const stored = subject?.terms.find((item) => item.term === (termCode === "term1" ? "TERM_1" : "TERM_2"));
                                    const pending = fromExam ? fromExam.pending : !stored || stored.result === "Not published yet";
                                    const absent = Boolean(fromExam?.absent);
                                    const label = fromExam ? (fromExam.absent ? "Absent" : fromExam.pending ? "Not published" : fromExam.marks == null ? "—" : String(fromExam.marks)) : pending ? "Not published" : stored?.result;
                                    return (
                                      <td key={termCode} className="px-3 py-2.5">
                                        <span className={`inline-flex items-center gap-1.5 rounded-lg px-2 py-0.5 text-[11px] font-medium ${pending || absent ? "bg-amber-50 text-amber-700" : "bg-emerald-50 text-emerald-700"}`}>
                                          <span className={`h-1.5 w-1.5 rounded-full ${pending || absent ? "bg-amber-400" : "bg-emerald-500"}`} />
                                          {label}
                                        </span>
                                      </td>
                                    );
                                  })}
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                        {!markNames.length && !enrollment.subjects.length ? <p className="px-4 py-6 text-xs text-slate-500">No exam subjects available.</p> : null}
                      </div>
                    </article>
                  </div>
                </div>
              );
            })}
        </div>
      ) : null}

      {tab === "Attendance" ? (() => {
        const yearOptions = Array.from(
          new Map(profile.enrollments.map((e) => [e.academicYear.id, e.academicYear.name])).entries(),
        );
        const yearFilteredEnrollments = profile.enrollments.filter(
          (e) => attendanceYearFilter === "ALL" || e.academicYear.id === attendanceYearFilter,
        );
        const monthOptions = Array.from(
          new Set(
            yearFilteredEnrollments.flatMap((e) =>
              (e.attendance ?? []).map((a) => a.date.slice(0, 7)),
            ),
          ),
        ).sort((a, b) => b.localeCompare(a));

        const filteredRecords = yearFilteredEnrollments.flatMap((e) =>
          (e.attendance ?? []).filter(
            (a) => attendanceMonthFilter === "ALL" || a.date.slice(0, 7) === attendanceMonthFilter,
          ),
        );
        const stats = {
          present: filteredRecords.filter((r) => r.status === "PRESENT").length,
          absent: filteredRecords.filter((r) => r.status === "ABSENT").length,
          late: filteredRecords.filter((r) => r.status === "LATE").length,
          excused: filteredRecords.filter((r) => r.status === "EXCUSED").length,
        };

        return (
        <div className="space-y-6">
          {/* Year & Month Filters */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs">
            <div>
              <h3 className="text-sm font-extrabold text-slate-900">Attendance History (All Years &amp; Months)</h3>
              <p className="text-xs text-slate-500">Filter by academic year (including previous years) or select a specific month.</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={attendanceYearFilter}
                onChange={(e) => {
                  setAttendanceYearFilter(e.target.value);
                  setAttendanceMonthFilter("ALL");
                }}
                className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-800 outline-none focus:border-blue-500 cursor-pointer"
              >
                <option value="ALL">All Academic Years</option>
                {yearOptions.map(([id, name]) => (
                  <option key={id} value={id}>{name}</option>
                ))}
              </select>
              <select
                value={attendanceMonthFilter}
                onChange={(e) => setAttendanceMonthFilter(e.target.value)}
                className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-800 outline-none focus:border-blue-500 cursor-pointer"
              >
                <option value="ALL">All Months</option>
                {monthOptions.map((m) => (
                  <option key={m} value={m}>{m}</option>
                ))}
              </select>
            </div>
          </div>

          {/* 4 Soft UI Metric Stat Badges */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-4">
            {/* Present */}
            <div className="flex items-center gap-3.5 rounded-2xl border-2 border-emerald-100 bg-gradient-to-br from-emerald-50/70 to-white p-4 shadow-2xs">
              <div className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-emerald-500 text-white shadow-sm shadow-emerald-500/20">
                <CheckCircle2 className="h-6 w-6" />
              </div>
              <div className="min-w-0">
                <span className="block text-[11px] font-bold uppercase tracking-wider text-emerald-800">Present</span>
                <span className="block text-2xl font-black text-emerald-950 mt-0.5">{stats.present}</span>
                <span className="block text-[11px] font-medium text-emerald-700">Attended sessions</span>
              </div>
            </div>

            {/* Absent */}
            <div className="flex items-center gap-3.5 rounded-2xl border-2 border-rose-100 bg-gradient-to-br from-rose-50/70 to-white p-4 shadow-2xs">
              <div className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-rose-500 text-white shadow-sm shadow-rose-500/20">
                <XCircle className="h-6 w-6" />
              </div>
              <div className="min-w-0">
                <span className="block text-[11px] font-bold uppercase tracking-wider text-rose-800">Absent</span>
                <span className="block text-2xl font-black text-rose-950 mt-0.5">{stats.absent}</span>
                <span className="block text-[11px] font-medium text-rose-700">Missed sessions</span>
              </div>
            </div>

            {/* Late */}
            <div className="flex items-center gap-3.5 rounded-2xl border-2 border-amber-100 bg-gradient-to-br from-amber-50/70 to-white p-4 shadow-2xs">
              <div className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-amber-500 text-white shadow-sm shadow-amber-500/20">
                <Clock className="h-6 w-6" />
              </div>
              <div className="min-w-0">
                <span className="block text-[11px] font-bold uppercase tracking-wider text-amber-800">Late</span>
                <span className="block text-2xl font-black text-amber-950 mt-0.5">{stats.late}</span>
                <span className="block text-[11px] font-medium text-amber-700">Tardy arrivals</span>
              </div>
            </div>

            {/* Excused */}
            <div className="flex items-center gap-3.5 rounded-2xl border-2 border-sky-100 bg-gradient-to-br from-sky-50/70 to-white p-4 shadow-2xs">
              <div className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-sky-500 text-white shadow-sm shadow-sky-500/20">
                <ShieldCheck className="h-6 w-6" />
              </div>
              <div className="min-w-0">
                <span className="block text-[11px] font-bold uppercase tracking-wider text-sky-800">Excused</span>
                <span className="block text-2xl font-black text-sky-950 mt-0.5">{stats.excused}</span>
                <span className="block text-[11px] font-medium text-sky-700">Approved leaves</span>
              </div>
            </div>
          </div>

          {/* Attendance History By Academic Enrollment */}
          <div className="space-y-4">
            {yearFilteredEnrollments.map((enrollment) => {
              const visibleAttendance = (enrollment.attendance ?? []).filter(
                (a) => attendanceMonthFilter === "ALL" || a.date.slice(0, 7) === attendanceMonthFilter,
              );
              const hasRecords = visibleAttendance.length > 0;
              return (
                <div key={enrollment.id} className="rounded-2xl border border-slate-200/90 bg-white p-4 sm:p-5 shadow-xs overflow-hidden">
                  {/* Enrollment Banner Header */}
                  <div className="flex flex-wrap items-center justify-between gap-3 pb-3.5 border-b border-slate-100">
                    <div className="flex items-center gap-2.5">
                      <div className="grid h-9 w-9 place-items-center rounded-xl bg-blue-50 text-blue-600 border border-blue-100">
                        <Building2 className="h-4.5 w-4.5" />
                      </div>
                      <div>
                        <h4 className="text-sm sm:text-base font-bold text-slate-900 leading-tight">
                          {enrollment.schoolName}
                        </h4>
                        <p className="text-xs text-slate-500 mt-0.5">
                          Academic Year <span className="font-semibold text-slate-700">{enrollment.academicYear.name}</span> · Level: <span className="font-semibold text-blue-600">{enrollment.level}</span>
                        </p>
                      </div>
                    </div>
                    <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700 border border-slate-200">
                      {visibleAttendance.length} {visibleAttendance.length === 1 ? "Session Record" : "Session Records"}
                    </span>
                  </div>

                  {/* Attendance Log Items */}
                  {hasRecords ? (
                    <div className="mt-3.5 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                      {visibleAttendance.map((row, idx) => {
                        const isPresent = row.status === "PRESENT";
                        const isAbsent = row.status === "ABSENT";
                        const isLate = row.status === "LATE";
                        const isExcused = row.status === "EXCUSED";

                        const statusConfig = isPresent
                          ? { badge: "bg-emerald-50 text-emerald-700 border-emerald-200", icon: CheckCircle2, text: "Present" }
                          : isAbsent
                            ? { badge: "bg-rose-50 text-rose-700 border-rose-200", icon: XCircle, text: "Absent" }
                            : isLate
                              ? { badge: "bg-amber-50 text-amber-700 border-amber-200", icon: Clock, text: "Late" }
                              : { badge: "bg-sky-50 text-sky-700 border-sky-200", icon: ShieldCheck, text: isExcused ? "Excused" : row.status };

                        const StatusIcon = statusConfig.icon;
                        const isMorning = row.session?.toUpperCase().includes("MORNING");

                        return (
                          <div
                            key={`${row.date}-${row.session}-${idx}`}
                            className="flex items-center justify-between gap-2.5 rounded-xl border border-slate-100 bg-slate-50/70 p-3 hover:bg-white hover:border-slate-200 hover:shadow-2xs transition"
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <div className={`grid h-8 w-8 shrink-0 place-items-center rounded-lg ${isMorning ? "bg-amber-50 text-amber-600" : "bg-indigo-50 text-indigo-600"}`} title={row.session}>
                                {isMorning ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
                              </div>
                              <div className="min-w-0">
                                <p className="text-xs font-bold text-slate-900 truncate">
                                  {row.date.slice(0, 10)}
                                </p>
                                <p className="text-[11px] font-medium text-slate-500 capitalize">
                                  {row.session.toLowerCase()} session
                                </p>
                              </div>
                            </div>

                            <span className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-bold ${statusConfig.badge}`}>
                              <StatusIcon className="h-3 w-3" />
                              <span>{statusConfig.text}</span>
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="mt-4 rounded-xl border border-dashed border-slate-200 bg-slate-50/50 p-6 text-center">
                      <CalendarCheck className="mx-auto h-7 w-7 text-slate-300" />
                      <p className="mt-1.5 text-xs font-semibold text-slate-600">No attendance records logged</p>
                      <p className="text-[11px] text-slate-400">Attendance sessions will appear here once marked by teachers or school admins.</p>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
        );
      })() : null}

      {tab === "Fees" ? (
        <div className="space-y-4">
          <StudentFinancialProfilePanel studentId={profile.id} />
          {profile.fees.length ? (
            <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
              {profile.fees.map((fee) => {
                const isPaid = fee.status === "PAID";
                const isPartial = fee.status === "PARTIAL";
                return (
                  <div key={fee.id} className="rounded-2xl border border-slate-200/90 bg-white p-4 sm:p-5 shadow-xs flex flex-col justify-between hover:border-slate-300 hover:shadow-2xs transition">
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <span className="text-[10px] font-bold uppercase tracking-wider text-blue-600 bg-blue-50 px-2 py-0.5 rounded-md border border-blue-100">
                            {fee.type || "Tuition Fee"}
                          </span>
                          <h4 className="mt-1 text-sm sm:text-base font-bold text-slate-900">{fee.title}</h4>
                          <p className="text-xs text-slate-500">Academic Year {fee.year}</p>
                        </div>
                        <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-bold border ${isPaid
                          ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                          : isPartial
                            ? "bg-amber-50 text-amber-700 border-amber-200"
                            : "bg-rose-50 text-rose-700 border-rose-200"
                          }`}>
                          {fee.status}
                        </span>
                      </div>

                      <div className="mt-4 grid grid-cols-3 gap-2 rounded-xl bg-slate-50 p-2.5 text-center border border-slate-100">
                        <div>
                          <p className="text-[10px] text-slate-400 font-medium">Billed</p>
                          <p className="text-xs sm:text-sm font-bold text-slate-800">${fee.amount}</p>
                        </div>
                        <div>
                          <p className="text-[10px] text-emerald-600 font-medium">Paid</p>
                          <p className="text-xs sm:text-sm font-bold text-emerald-700">${fee.paidAmount}</p>
                        </div>
                        <div>
                          <p className="text-[10px] text-rose-600 font-medium">Balance</p>
                          <p className="text-xs sm:text-sm font-bold text-rose-700">${fee.balance}</p>
                        </div>
                      </div>
                    </div>

                    {fee.payments.length > 0 ? (
                      <div className="mt-3.5 pt-3 border-t border-slate-100 space-y-1.5">
                        <p className="text-[11px] font-bold text-slate-600">Payment Receipts ({fee.payments.length}):</p>
                        {fee.payments.map((payment) => (
                          <div key={payment.receiptNumber} className="flex items-center justify-between text-xs text-slate-600 bg-slate-50/80 px-2.5 py-1 rounded-lg">
                            <span className="font-mono text-[11px] font-medium text-slate-500">#{payment.receiptNumber}</span>
                            <span className="font-bold text-emerald-700">+${payment.amount}</span>
                          </div>
                        ))}
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="rounded-2xl border border-dashed border-slate-200 bg-white p-8 text-center text-slate-400">
              <Wallet className="mx-auto h-8 w-8 text-slate-300" />
              <p className="mt-2 text-sm font-semibold text-slate-600">No fee records found</p>
              <p className="text-xs text-slate-400">All tuition and school fees for this student will be listed here.</p>
            </div>
          )}
        </div>
      ) : null}

      {tab === "Documents" ? (() => {
        const docKindLabels: Record<string, string> = {
          BIRTH_CERTIFICATE: "Birth Certificate",
          NATIONAL_ID: "National ID / NIRA",
          TRANSFER_CERTIFICATE: "Transfer Certificate",
          PREVIOUS_SCHOOL: "Previous School Record",
          EDUCATION_CERTIFICATE: "Education Certificate",
          PASSPORT: "Passport",
          OTHER: "Other Document",
        };
        return (
          <div className="space-y-4">
            <form
              className="grid gap-3 rounded-2xl border border-slate-200/90 bg-white p-5 text-slate-800 shadow-xs md:grid-cols-[200px_1fr_1fr_auto] md:items-end"
              onSubmit={async (event) => {
                event.preventDefault();
                if (!docFile || !studentId) return;
                setError("");
                try {
                  const body = new FormData();
                  body.append("file", docFile);
                  body.append("kind", docKind);
                  body.append("title", docTitle || docFile.name);
                  const sessionKey = sessionStorage.getItem("emp_session") ?? "";
                  const response = await fetch(`/api/v1/students/${studentId}/documents`, {
                    method: "POST",
                    credentials: "include",
                    headers: sessionKey ? { "X-Session-Key": sessionKey } : undefined,
                    body,
                  });
                  if (!response.ok) {
                    const payload = (await response.json().catch(() => null)) as { message?: string } | null;
                    throw new Error(payload?.message ?? "Upload failed.");
                  }
                  setDocTitle("");
                  setDocFile(null);
                  setMessage("Document uploaded.");
                  await loadDocs();
                } catch (caught) {
                  setError(caught instanceof Error ? caught.message : "Upload failed.");
                }
              }}
            >
              <label className="text-xs font-semibold text-slate-700">
                Category
                <select className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2.5 text-sm text-slate-800" value={docKind} onChange={(event) => setDocKind(event.target.value)}>
                  {Object.entries(docKindLabels).map(([k, label]) => (
                    <option key={k} value={k}>{label}</option>
                  ))}
                </select>
              </label>
              <label className="text-xs font-semibold text-slate-700">
                Document Title
                <input className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2.5 text-sm text-slate-800" placeholder="e.g. Birth Certificate Scan" value={docTitle} onChange={(event) => setDocTitle(event.target.value)} />
              </label>
              <label className="text-xs font-semibold text-slate-700">
                File (PDF, JPG, PNG, WEBP · Max 10MB)
                <input className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-xs text-slate-800" type="file" accept=".pdf,.png,.jpg,.jpeg,.webp" onChange={(event) => setDocFile(event.target.files?.[0] ?? null)} required />
              </label>
              <button className="inline-flex h-[42px] items-center justify-center gap-1.5 rounded-xl bg-blue-600 px-4 text-xs font-bold text-white hover:bg-blue-500 cursor-pointer">
                <Upload className="h-3.5 w-3.5" /> Upload
              </button>
            </form>

            {docs.length ? (
              <div className="grid gap-3 md:grid-cols-2">
                {docs.map((doc) => {
                  const statusClass =
                    doc.status === "VERIFIED"
                      ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                      : doc.status === "REJECTED"
                        ? "bg-rose-50 text-rose-700 border-rose-200"
                        : doc.status === "ARCHIVED"
                          ? "bg-slate-100 text-slate-600 border-slate-200"
                          : "bg-amber-50 text-amber-800 border-amber-200";
                  return (
                    <article key={doc.id} className="rounded-2xl border border-slate-200/90 bg-white p-4 sm:p-5 text-slate-800 shadow-2xs space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <span className="inline-flex rounded-md bg-blue-50 px-2 py-0.5 text-[10px] font-bold text-blue-700 border border-blue-100">
                            {docKindLabels[doc.kind] ?? doc.kind}
                          </span>
                          <h4 className="mt-1 truncate text-sm font-bold text-slate-900">{doc.title}</h4>
                          <p className="text-xs text-slate-500 truncate">{doc.originalName} · {Math.max(1, Math.round(doc.sizeBytes / 1024))} KB</p>
                        </div>
                        <span className={`shrink-0 rounded-full border px-2.5 py-0.5 text-[10px] font-bold ${statusClass}`}>
                          {doc.status}
                        </span>
                      </div>
                      {doc.rejectReason ? (
                        <p className="rounded-xl bg-rose-50 px-3 py-2 text-xs text-rose-700 border border-rose-100">
                          <strong>Rejection Reason:</strong> {doc.rejectReason}
                        </p>
                      ) : null}
                      <div className="flex flex-wrap gap-2 pt-1 border-t border-slate-100">
                        <button
                          type="button"
                          onClick={() => setDocPreview(doc)}
                          className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                        >
                          <Eye className="h-3.5 w-3.5 text-blue-600" /> Preview
                        </button>
                        <a
                          className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                          href={`/api/v1/documents/${doc.id}/download`}
                        >
                          <Download className="h-3.5 w-3.5 text-slate-500" /> Download
                        </a>
                        {doc.status !== "VERIFIED" ? (
                          <button
                            type="button"
                            className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500 cursor-pointer"
                            onClick={() =>
                              api(`/api/v1/documents/${doc.id}/verify`, { method: "POST" })
                                .then(() => {
                                  setMessage("Document verified.");
                                  return loadDocs();
                                })
                                .catch((caught: unknown) => setError(caught instanceof Error ? caught.message : "Verify failed."))
                            }
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" /> Verify
                          </button>
                        ) : null}
                        {doc.status !== "REJECTED" ? (
                          <button
                            type="button"
                            className="inline-flex items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100 cursor-pointer"
                            onClick={() => {
                              setDocRejectReason("Unclear scan");
                              setDocRejectTarget(doc);
                            }}
                          >
                            <XCircle className="h-3.5 w-3.5" /> Reject
                          </button>
                        ) : null}
                        <button
                          type="button"
                          className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-100 cursor-pointer"
                          onClick={() => {
                            setDocArchiveReason("Superseded");
                            setDocArchiveTarget(doc);
                          }}
                        >
                          Archive
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
            ) : (
              <div className="rounded-2xl border border-dashed border-slate-200 bg-white p-8 text-center text-slate-400">
                <FileText className="mx-auto h-8 w-8 text-slate-300" />
                <p className="mt-2 text-sm font-semibold text-slate-600">No documents uploaded yet</p>
                <p className="text-xs text-slate-400">Upload birth certificates, IDs, or transfer documents above.</p>
              </div>
            )}
          </div>
        );
      })() : null}

      {tab === "Timeline" ? (
        <div className="space-y-3">
          {profile.timeline.map((event, index) => (
            <article key={`${event.type}-${event.at}-${index}`} className="rounded-xl border border-slate-200 bg-white p-4 text-slate-800 shadow-sm">
              <p className="text-sm text-slate-500">{new Date(event.at).toLocaleString()} · {event.type}</p>
              <p className="mt-1">{event.label}</p>
            </article>
          ))}
          {profile.transfers.map((transfer) => (
            <article key={transfer.id} className="flex items-start gap-3 rounded-xl border border-slate-200 bg-white p-4 text-slate-800 shadow-sm">
              <ArrowLeftRight className="mt-0.5 h-4 w-4 text-blue-600" />
              <div>
                <p className="font-medium">Transfer · {transfer.status}</p>
                {transfer.note ? <p className="text-sm text-slate-500">{transfer.note}</p> : null}
              </div>
            </article>
          ))}
          {!profile.timeline.length ? <p className="text-slate-500">No timeline events yet.</p> : null}
        </div>
      ) : null}

      {assignTarget ? (
        <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/40 p-4">
          <form onSubmit={assignTeacher} className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
            <h3 className="text-lg font-semibold text-slate-950">Assign Teacher</h3>
            <p className="mt-1 text-sm text-slate-500">Choose a teacher for {assignTarget.subjectName}.</p>
            <label className="mt-5 block text-sm font-medium text-slate-700">
              Teacher
              <select className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5" value={assignTeacherId} onChange={(event) => setAssignTeacherId(event.target.value)}>
                {assignableTeachers.filter((teacher) => teacher.isActive).map((teacher) => (
                  <option key={teacher.id} value={teacher.id}>{teacher.publicId} · {teacher.name}</option>
                ))}
              </select>
            </label>
            {!assignableTeachers.some((teacher) => teacher.isActive) ? (
              <p className="mt-3 rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-700">No active teachers are available.</p>
            ) : null}
            <div className="mt-6 flex justify-end gap-2">
              <button type="button" className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700" onClick={() => setAssignTarget(null)}>Cancel</button>
              <button disabled={!assignTeacherId || assigningTeacher} className="rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">
                {assigningTeacher ? "Assigning..." : "Assign Teacher"}
              </button>
            </div>
          </form>
        </div>
      ) : null}
      {/* Expanded Edit Student Profile Modal */}
      {editing ? (
        <div
          className="fixed inset-0 z-50 grid place-items-center bg-slate-900/60 backdrop-blur-sm p-4 overflow-y-auto"
          onClick={() => !editBusy && setEditing(false)}
        >
          <form
            className="w-full max-w-3xl rounded-3xl bg-white p-6 sm:p-7 shadow-2xl border border-slate-100 my-8"
            onClick={(event) => event.stopPropagation()}
            onSubmit={(event) => {
              event.preventDefault();
              if (editForm.admissionDate && editForm.dateOfBirth && editForm.admissionDate < editForm.dateOfBirth) {
                setError("Admission date cannot be earlier than date of birth.");
                return;
              }
              setError("");
              setMessage("");
              setEditBusy(true);
              api(`/api/v1/students/${studentId}`, { method: "PATCH", body: JSON.stringify(editForm) })
                .then(() => {
                  setEditing(false);
                  setMessage("Student details updated.");
                  return loadProfile();
                })
                .catch((caught: unknown) =>
                  setError(caught instanceof Error ? caught.message : "Could not update the student.")
                )
                .finally(() => setEditBusy(false));
            }}
          >
            <div className="flex items-start justify-between gap-4 border-b border-slate-100 pb-4">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-xl font-bold text-slate-900">Edit Student Profile</h3>
                  <span className="rounded-lg bg-blue-50 border border-blue-200 px-2.5 py-0.5 font-mono text-xs font-bold text-blue-700">
                    {profile.permanentId} (Read-Only)
                  </span>
                </div>
                <p className="mt-1 text-xs text-slate-500">
                  Update identity, demographics, emergency contacts, previous school info, and staff notes.
                </p>
              </div>
              <button
                type="button"
                disabled={editBusy}
                onClick={() => setEditing(false)}
                className="rounded-xl p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-5 space-y-5 max-h-[65vh] overflow-y-auto pr-1">
              {/* Group 1: Identity */}
              <div className="rounded-2xl border border-slate-200/80 bg-slate-50/40 p-4 space-y-3">
                <p className="text-xs font-bold uppercase tracking-wider text-blue-700">1. Identity & Demographics</p>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <label className="text-xs font-semibold text-slate-700">
                    First Name *
                    <input
                      className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none"
                      value={editForm.firstName}
                      onChange={(event) => setEditForm({ ...editForm, firstName: event.target.value })}
                      required
                    />
                  </label>
                  <label className="text-xs font-semibold text-slate-700">
                    Father Name *
                    <input
                      className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none"
                      value={editForm.fatherName}
                      onChange={(event) => setEditForm({ ...editForm, fatherName: event.target.value })}
                      required
                    />
                  </label>
                  <label className="text-xs font-semibold text-slate-700">
                    Grandfather Name *
                    <input
                      className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none"
                      value={editForm.grandfatherName}
                      onChange={(event) => setEditForm({ ...editForm, grandfatherName: event.target.value })}
                      required
                    />
                  </label>
                  <label className="text-xs font-semibold text-slate-700">
                    Mother&apos;s Name <span className="font-normal text-slate-400">(Optional)</span>
                    <input
                      className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none"
                      placeholder="Enter mother's full name"
                      value={editForm.motherName}
                      onChange={(event) => setEditForm({ ...editForm, motherName: event.target.value })}
                    />
                  </label>
                  <label className="text-xs font-semibold text-slate-700">
                    Gender *
                    <select
                      className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none"
                      value={editForm.gender}
                      onChange={(event) => setEditForm({ ...editForm, gender: event.target.value })}
                    >
                      <option value="MALE">Male</option>
                      <option value="FEMALE">Female</option>
                    </select>
                  </label>
                  <label className="text-xs font-semibold text-slate-700">
                    Date of Birth *
                    <input
                      className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none"
                      type="date"
                      value={editForm.dateOfBirth}
                      onChange={(event) => setEditForm({ ...editForm, dateOfBirth: event.target.value })}
                      required
                    />
                  </label>
                  <label className="text-xs font-semibold text-slate-700">
                    Admission Date
                    <input
                      className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none"
                      type="date"
                      value={editForm.admissionDate}
                      onChange={(event) => setEditForm({ ...editForm, admissionDate: event.target.value })}
                    />
                  </label>
                  <label className="text-xs font-semibold text-slate-700">
                    National ID / NIRA
                    <input
                      className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none"
                      value={editForm.nationalId}
                      onChange={(event) => setEditForm({ ...editForm, nationalId: event.target.value })}
                    />
                  </label>
                  <label className="text-xs font-semibold text-slate-700">
                    Nationality
                    <input
                      className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none"
                      value={editForm.nationality}
                      onChange={(event) => setEditForm({ ...editForm, nationality: event.target.value })}
                      placeholder="e.g. Somali"
                    />
                  </label>
                </div>
              </div>

              {/* Group 2: Contact & Address */}
              <div className="rounded-2xl border border-slate-200/80 bg-slate-50/40 p-4 space-y-3">
                <p className="text-xs font-bold uppercase tracking-wider text-blue-700">2. Contact & Address</p>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <label className="text-xs font-semibold text-slate-700">
                    Phone Number
                    <input
                      className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none"
                      value={editForm.phone}
                      onChange={(event) => setEditForm({ ...editForm, phone: event.target.value })}
                      placeholder="+252..."
                    />
                  </label>
                  <label className="text-xs font-semibold text-slate-700">
                    Portal Login Email
                    <input
                      className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none"
                      type="email"
                      placeholder="student@example.com"
                      value={editForm.email}
                      onChange={(event) => setEditForm({ ...editForm, email: event.target.value })}
                    />
                  </label>
                  <label className="text-xs font-semibold text-slate-700 sm:col-span-2">
                    Home Address
                    <input
                      className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none"
                      value={editForm.address}
                      onChange={(event) => setEditForm({ ...editForm, address: event.target.value })}
                      placeholder="District / neighborhood"
                    />
                  </label>
                </div>
              </div>

              {/* Group 3: Admission & Previous School */}
              <div className="rounded-2xl border border-slate-200/80 bg-slate-50/40 p-4 space-y-3">
                <p className="text-xs font-bold uppercase tracking-wider text-blue-700">3. Admission & Previous School</p>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <label className="text-xs font-semibold text-slate-700">
                    External Previous School Name
                    <input
                      className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none"
                      placeholder="e.g. Al-Noor Academy"
                      value={editForm.previousSchoolName}
                      onChange={(event) => setEditForm({ ...editForm, previousSchoolName: event.target.value })}
                    />
                  </label>
                  <label className="text-xs font-semibold text-slate-700">
                    Previous Class / Form
                    <input
                      className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none"
                      value={editForm.previousClass}
                      onChange={(event) => setEditForm({ ...editForm, previousClass: event.target.value })}
                    />
                  </label>
                  <label className="text-xs font-semibold text-slate-700">
                    Leaving Year
                    <input
                      className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none"
                      value={editForm.leavingYear}
                      onChange={(event) => setEditForm({ ...editForm, leavingYear: event.target.value })}
                    />
                  </label>
                  <label className="text-xs font-semibold text-slate-700">
                    Transfer Certificate Number
                    <input
                      className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none"
                      value={editForm.transferCertificateNo}
                      onChange={(event) => setEditForm({ ...editForm, transferCertificateNo: event.target.value })}
                    />
                  </label>
                </div>
              </div>

              {/* Group 4: Staff Notes */}
              <div className="rounded-2xl border border-slate-200/80 bg-slate-50/40 p-4">
                <label className="block text-xs font-bold uppercase tracking-wider text-blue-700">
                  4. Staff Notes
                  <textarea
                    className="mt-2 min-h-20 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-normal text-slate-900 focus:border-blue-500 focus:outline-none"
                    maxLength={500}
                    value={editForm.notes}
                    onChange={(event) => setEditForm({ ...editForm, notes: event.target.value })}
                    placeholder="Internal administrative notes..."
                  />
                </label>
              </div>
            </div>

            <div className="mt-6 flex flex-wrap items-center justify-end gap-2.5 border-t border-slate-100 pt-4">
              <button
                type="button"
                disabled={editBusy}
                className="rounded-xl border border-slate-200 px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                onClick={() => setEditing(false)}
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={inviteBusy || editBusy}
                className="inline-flex items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-4 py-2.5 text-xs font-semibold text-blue-700 hover:bg-blue-100 disabled:opacity-60"
                onClick={() => {
                  const nextEmail = editForm.email.trim();
                  if (!nextEmail) {
                    setError("Enter a student login email first to generate a portal link.");
                    return;
                  }
                  setError("");
                  setMessage("");
                  setEditBusy(true);
                  api(`/api/v1/students/${studentId}`, { method: "PATCH", body: JSON.stringify(editForm) })
                    .then(async () => {
                      setEditing(false);
                      await issueStudentLink(nextEmail);
                    })
                    .catch((caught: unknown) =>
                      setError(caught instanceof Error ? caught.message : "Could not update the student.")
                    )
                    .finally(() => setEditBusy(false));
                }}
              >
                <KeyRound className="h-3.5 w-3.5" />
                {inviteBusy ? "Generating..." : "Save & Get Portal Link"}
              </button>
              <button
                type="submit"
                disabled={editBusy}
                className="rounded-xl bg-blue-600 px-5 py-2.5 text-xs font-semibold text-white shadow-sm hover:bg-blue-500 disabled:opacity-60 cursor-pointer"
              >
                {editBusy ? "Saving..." : "Save Changes"}
              </button>
            </div>
          </form>
        </div>
      ) : null}

      {/* Direct Quick Action Modal: Transfer to Other Class */}
      {transferClassOpen && profile.placement && current ? (
        <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/55 backdrop-blur-xs p-4" onClick={() => !movingStudent && setTransferClassOpen(false)}>
          <div className="w-full max-w-lg rounded-3xl bg-white p-6 shadow-2xl border border-slate-100 space-y-4" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-lg font-bold text-slate-950">Transfer to Other Class</h3>
                <p className="text-xs text-slate-500">
                  {profile.permanentId} · Currently in {current.level} · Section {current.section.name} ({profile.placement.year})
                </p>
              </div>
              <button type="button" onClick={() => setTransferClassOpen(false)} className="rounded-xl p-1 text-slate-400 hover:bg-slate-100">
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="text-xs font-semibold text-slate-700">
                Destination Class / Form
                <select
                  className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm"
                  value={moveClass}
                  onChange={(e) => {
                    setMoveClass(e.target.value);
                    setPlacementSection("");
                  }}
                >
                  <option value="">Select class</option>
                  {[
                    ...new Set(
                      profile.placement.sections
                        .filter((section) => section.id !== profile.placement?.sectionId)
                        .map((section) => section.label.split(" · Section ")[0]),
                    ),
                  ].map((label) => (
                    <option key={label} value={label}>{label}</option>
                  ))}
                </select>
              </label>
              <label className="text-xs font-semibold text-slate-700">
                Destination Section
                <select
                  className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm"
                  value={placementSection}
                  onChange={(e) => setPlacementSection(e.target.value)}
                  disabled={!moveClass}
                >
                  <option value="">Select section</option>
                  {profile.placement.sections
                    .filter((s) => s.id !== profile.placement?.sectionId && s.label.startsWith(`${moveClass} · Section `))
                    .map((s) => (
                      <option key={s.id} value={s.id}>{s.label.split(" · Section ")[1] ?? s.label}</option>
                    ))}
                </select>
              </label>
            </div>
            <p className="rounded-xl bg-teal-50 border border-teal-200 px-3.5 py-2.5 text-xs text-teal-900">
              Permanent Student ID ({profile.permanentId}), historical enrollments, and existing financial records remain preserved.
            </p>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <button type="button" className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700" onClick={() => setTransferClassOpen(false)}>
                Cancel
              </button>
              <button
                type="button"
                disabled={!placementSection || movingStudent}
                onClick={async () => {
                  if (!placementSection) return;
                  setMovingStudent(true);
                  setError("");
                  try {
                    await api(`/api/v1/students/${profile.id}/placement`, {
                      method: "POST",
                      body: JSON.stringify({ sectionId: placementSection }),
                    });
                    setTransferClassOpen(false);
                    setMessage("Student transferred to the selected class/section.");
                    await loadProfile();
                  } catch (caught) {
                    setError(caught instanceof Error ? caught.message : "Could not transfer student.");
                  } finally {
                    setMovingStudent(false);
                  }
                }}
                className="rounded-xl bg-teal-700 px-4 py-2 text-xs font-bold text-white hover:bg-teal-600 disabled:opacity-50 cursor-pointer"
              >
                {movingStudent ? "Transferring..." : "Confirm Class Transfer"}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {/* Direct Quick Action Modal: Link Parent (Search Existing OR Create New) */}
      {linkParentOpen ? (
        <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/55 backdrop-blur-xs p-4 overflow-y-auto" onClick={() => !linkParentBusy && setLinkParentOpen(false)}>
          <div className="w-full max-w-xl rounded-3xl bg-white p-6 shadow-2xl border border-slate-100 space-y-4 my-8" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-lg font-bold text-slate-950">Link Parent / Guardian</h3>
                <p className="text-xs text-slate-500">Search an existing parent or create and link a new guardian to {fullName}.</p>
              </div>
              <button type="button" onClick={() => setLinkParentOpen(false)} className="rounded-xl p-1 text-slate-400 hover:bg-slate-100">
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setParentAssignMode("search")}
                className={`flex-1 rounded-xl border py-2 text-xs font-bold cursor-pointer ${parentAssignMode === "search" ? "border-blue-500 bg-blue-50 text-blue-700" : "border-slate-200 text-slate-600"}`}
              >
                Search Existing Parent
              </button>
              <button
                type="button"
                onClick={() => setParentAssignMode("new")}
                className={`flex-1 rounded-xl border py-2 text-xs font-bold cursor-pointer ${parentAssignMode === "new" ? "border-blue-500 bg-blue-50 text-blue-700" : "border-slate-200 text-slate-600"}`}
              >
                Create New Parent
              </button>
            </div>

            <label className="block text-xs font-semibold text-slate-700">
              Relationship to Student
              <select
                className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
                value={relationship}
                onChange={(e) => setRelationship(e.target.value)}
              >
                <option value="FATHER">Father</option>
                <option value="MOTHER">Mother</option>
                <option value="GUARDIAN">Guardian</option>
              </select>
            </label>

            {parentAssignMode === "search" ? (
              <div className="space-y-3">
                <input
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm"
                  placeholder="Type parent name, phone, email, or PAR-ID..."
                  value={guardianQuery}
                  onChange={(e) => setGuardianQuery(e.target.value)}
                />
                {guardianHits.length > 0 && (
                  <div className="max-h-56 overflow-y-auto divide-y divide-slate-100 rounded-xl border border-slate-200">
                    {guardianHits.map((hit) => (
                      <div key={hit.id} className="flex items-center justify-between gap-2 px-3.5 py-2.5">
                        <div className="min-w-0">
                          <p className="text-sm font-bold text-slate-900">{hit.firstName} {hit.lastName}</p>
                          <p className="text-xs text-slate-500">{hit.publicId} · {hit.phone}</p>
                        </div>
                        <button
                          type="button"
                          disabled={linkParentBusy}
                          onClick={async () => {
                            setLinkParentBusy(true);
                            setError("");
                            try {
                              await api(`/api/v1/students/${profile.id}/guardians`, {
                                method: "POST",
                                body: JSON.stringify({ guardianId: hit.id, relationship }),
                              });
                              setLinkParentOpen(false);
                              setMessage(`Linked ${hit.firstName} ${hit.lastName} as ${relationship}.`);
                              await loadProfile();
                            } catch (caught) {
                              setError(caught instanceof Error ? caught.message : "Could not link parent.");
                            } finally {
                              setLinkParentBusy(false);
                            }
                          }}
                          className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-500 cursor-pointer"
                        >
                          Link
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <form
                className="space-y-3"
                onSubmit={async (e) => {
                  e.preventDefault();
                  setLinkParentBusy(true);
                  setError("");
                  try {
                    await api(`/api/v1/students/${profile.id}/guardians`, {
                      method: "POST",
                      body: JSON.stringify({
                        firstName: newGuardian.firstName.trim(),
                        lastName: newGuardian.lastName.trim(),
                        phone: newGuardian.phone.trim(),
                        email: newGuardian.email.trim(),
                        nationalId: newGuardian.nationalId.trim(),
                        relationship,
                      }),
                    });
                    setNewGuardian({ firstName: "", lastName: "", phone: "", email: "", dateOfBirth: "", nationalId: "" });
                    setLinkParentOpen(false);
                    setMessage("New parent created and linked.");
                    await loadProfile();
                  } catch (caught) {
                    setError(caught instanceof Error ? caught.message : "Could not create and link parent.");
                  } finally {
                    setLinkParentBusy(false);
                  }
                }}
              >
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="text-xs font-semibold text-slate-700">
                    First Name *
                    <input className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" value={newGuardian.firstName} onChange={(e) => setNewGuardian({ ...newGuardian, firstName: e.target.value })} required />
                  </label>
                  <label className="text-xs font-semibold text-slate-700">
                    Last Name *
                    <input className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" value={newGuardian.lastName} onChange={(e) => setNewGuardian({ ...newGuardian, lastName: e.target.value })} required />
                  </label>
                  <label className="text-xs font-semibold text-slate-700">
                    Phone (optional)
                    <input className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" value={newGuardian.phone} onChange={(e) => setNewGuardian({ ...newGuardian, phone: e.target.value })} />
                  </label>
                  <label className="text-xs font-semibold text-slate-700">
                    Email (optional)
                    <input className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" type="email" value={newGuardian.email} onChange={(e) => setNewGuardian({ ...newGuardian, email: e.target.value })} />
                  </label>
                </div>
                <div className="flex justify-end gap-2 pt-2">
                  <button type="button" onClick={() => setLinkParentOpen(false)} className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700">Cancel</button>
                  <button type="submit" disabled={linkParentBusy} className="rounded-xl bg-blue-600 px-4 py-2 text-xs font-bold text-white hover:bg-blue-500 disabled:opacity-50 cursor-pointer">
                    {linkParentBusy ? "Linking..." : "Create & Link Parent"}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      ) : null}

      {/* Document Inline Preview Modal */}
      {docPreview ? (
        <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/75 p-4" onClick={() => setDocPreview(null)}>
          <div className="w-full max-w-4xl rounded-3xl bg-white p-5 shadow-2xl space-y-3" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-base font-bold text-slate-900">{docPreview.title}</h3>
                <p className="text-xs text-slate-500">{docPreview.originalName}</p>
              </div>
              <button type="button" onClick={() => setDocPreview(null)} className="rounded-xl p-1.5 text-slate-400 hover:bg-slate-100">
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="max-h-[75vh] overflow-auto rounded-2xl bg-slate-100 p-2 text-center">
              {docPreview.mimeType.startsWith("image/") ? (
                <img src={`/api/v1/documents/${docPreview.id}/preview`} alt={docPreview.title} className="mx-auto max-h-[70vh] rounded-xl object-contain" />
              ) : (
                <iframe src={`/api/v1/documents/${docPreview.id}/preview`} title={docPreview.title} className="h-[70vh] w-full rounded-xl bg-white" />
              )}
            </div>
          </div>
        </div>
      ) : null}

      {/* Document Reject Reason Modal */}
      {docRejectTarget ? (
        <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/60 p-4" onClick={() => !docActionBusy && setDocRejectTarget(null)}>
          <form
            className="w-full max-w-md rounded-3xl bg-white p-6 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
            onSubmit={async (e) => {
              e.preventDefault();
              if (docRejectReason.trim().length < 3) return;
              setDocActionBusy(true);
              try {
                await api(`/api/v1/documents/${docRejectTarget.id}/reject`, {
                  method: "POST",
                  body: JSON.stringify({ reason: docRejectReason.trim() }),
                });
                setDocRejectTarget(null);
                setMessage("Document rejected.");
                await loadDocs();
              } catch (caught) {
                setError(caught instanceof Error ? caught.message : "Reject failed.");
              } finally {
                setDocActionBusy(false);
              }
            }}
          >
            <h3 className="text-lg font-bold text-slate-900">Reject Document</h3>
            <p className="text-xs text-slate-500">Provide a clear reason for rejecting <strong>{docRejectTarget.title}</strong>.</p>
            <input
              className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm"
              value={docRejectReason}
              onChange={(e) => setDocRejectReason(e.target.value)}
              minLength={3}
              required
            />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setDocRejectTarget(null)} className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700">Cancel</button>
              <button type="submit" disabled={docActionBusy} className="rounded-xl bg-rose-600 px-4 py-2 text-xs font-bold text-white hover:bg-rose-500 disabled:opacity-50">
                {docActionBusy ? "Rejecting..." : "Confirm Reject"}
              </button>
            </div>
          </form>
        </div>
      ) : null}

      {/* Document Archive Reason Modal */}
      {docArchiveTarget ? (
        <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/60 p-4" onClick={() => !docActionBusy && setDocArchiveTarget(null)}>
          <form
            className="w-full max-w-md rounded-3xl bg-white p-6 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
            onSubmit={async (e) => {
              e.preventDefault();
              if (docArchiveReason.trim().length < 3) return;
              setDocActionBusy(true);
              try {
                await api(`/api/v1/documents/${docArchiveTarget.id}/archive`, {
                  method: "POST",
                  body: JSON.stringify({ reason: docArchiveReason.trim() }),
                });
                setDocArchiveTarget(null);
                setMessage("Document archived.");
                await loadDocs();
              } catch (caught) {
                setError(caught instanceof Error ? caught.message : "Archive failed.");
              } finally {
                setDocActionBusy(false);
              }
            }}
          >
            <h3 className="text-lg font-bold text-slate-900">Archive Document</h3>
            <p className="text-xs text-slate-500">Provide an archive reason for <strong>{docArchiveTarget.title}</strong>.</p>
            <input
              className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm"
              value={docArchiveReason}
              onChange={(e) => setDocArchiveReason(e.target.value)}
              minLength={3}
              required
            />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setDocArchiveTarget(null)} className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700">Cancel</button>
              <button type="submit" disabled={docActionBusy} className="rounded-xl bg-slate-800 px-4 py-2 text-xs font-bold text-white hover:bg-slate-700 disabled:opacity-50">
                {docActionBusy ? "Archiving..." : "Confirm Archive"}
              </button>
            </div>
          </form>
        </div>
      ) : null}

      {/* Invite / Enter Student Email Modal */}
      {inviteOpen ? (
        <div
          className="fixed inset-0 z-50 grid place-items-center bg-slate-950/55 p-4"
          onClick={() => {
            if (!inviteBusy) setInviteOpen(false);
          }}
        >
          <form
            className="w-full max-w-md rounded-3xl bg-white p-6 shadow-2xl"
            onClick={(event) => event.stopPropagation()}
            onSubmit={(event) => {
              event.preventDefault();
              void issueStudentLink(inviteEmail.trim());
            }}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-blue-50 text-blue-600">
                  <Mail className="h-5 w-5" />
                </div>
                <div>
                  <p className="text-xs font-bold uppercase tracking-wide text-blue-600">Student Portal</p>
                  <h3 className="mt-0.5 text-xl font-bold text-slate-950">Grant Student Portal Access</h3>
                </div>
              </div>
              <button
                type="button"
                className="rounded-full p-1 text-slate-400 hover:bg-slate-100"
                onClick={() => setInviteOpen(false)}
                aria-label="Close"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <p className="mt-4 text-sm leading-6 text-slate-600">
              Enter an email address for this student so they can sign in to the Student Portal. A one-time password setup link will be generated next.
            </p>
            <label className="mt-4 block text-sm font-medium text-slate-700">
              Student Login Email
              <input
                className="mt-1.5 w-full rounded-xl border border-slate-200 px-3 py-2.5 outline-none focus:border-blue-500"
                type="email"
                required
                placeholder="student@example.com"
                value={inviteEmail}
                onChange={(event) => setInviteEmail(event.target.value)}
              />
            </label>
            {inviteError ? <p className="mt-3 rounded-xl bg-red-50 px-3 py-2 text-sm text-red-600">{inviteError}</p> : null}
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-700"
                onClick={() => setInviteOpen(false)}
                disabled={inviteBusy}
              >
                Cancel
              </button>
              <button
                className="rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-60"
                disabled={inviteBusy}
              >
                {inviteBusy ? "Saving..." : "Save email and create link"}
              </button>
            </div>
          </form>
        </div>
      ) : null}

      {/* One-time Password Link Dialog */}
      {passwordLink ? (
        <PasswordLinkDialog
          url={passwordLink.url}
          email={passwordLink.email}
          onClose={() => setPasswordLink(null)}
        />
      ) : null}

      {/* Move Student Confirmation Modal */}
      {moveOpen && profile.placement ? (
        <div
          className="fixed inset-0 z-50 grid place-items-center bg-slate-950/55 p-4"
          onClick={() => {
            if (!movingStudent) setMoveOpen(false);
          }}
        >
          <section
            className="w-full max-w-md rounded-3xl bg-white p-6 shadow-2xl"
            onClick={(event) => event.stopPropagation()}
          >
            <h3 className="text-lg font-bold text-slate-950">Confirm section move</h3>
            <p className="mt-2 text-sm text-slate-600">
              Move <span className="font-semibold text-slate-900">{fullName}</span> to{" "}
              <span className="font-semibold text-slate-900">
                {profile.placement.sections.find((s) => s.id === placementSection)?.label ?? "the selected section"}
              </span>
              ?
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700"
                disabled={movingStudent}
                onClick={() => setMoveOpen(false)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-60"
                disabled={movingStudent}
                onClick={() => {
                  setMovingStudent(true);
                  setError("");
                  api(`/api/v1/students/${studentId}/placement`, {
                    method: "POST",
                    body: JSON.stringify({ sectionId: placementSection }),
                  })
                    .then(() => {
                      setMoveOpen(false);
                      setPlacementSection("");
                      setMessage("Student moved.");
                      return loadProfile();
                    })
                    .catch((caught: unknown) =>
                      setError(caught instanceof Error ? caught.message : "Could not move the student.")
                    )
                    .finally(() => setMovingStudent(false));
                }}
              >
                {movingStudent ? "Moving…" : "Move student"}
              </button>
            </div>
          </section>
        </div>
      ) : null}

      {/* Toggle Student Status ConfirmModal */}
      <ConfirmModal
        isOpen={toggleOpen}
        onClose={() => setToggleOpen(false)}
        onConfirm={handleConfirmToggleProfile}
        title={profile.status === "ACTIVE" ? "Deactivate Student" : "Activate Student"}
        targetName={`${profile.firstName} ${profile.fatherName}`}
        targetType="Student"
        description={
          profile.status === "ACTIVE"
            ? `Are you sure you want to deactivate student ${profile.firstName} ${profile.fatherName}?`
            : `Are you sure you want to activate student ${profile.firstName} ${profile.fatherName}?`
        }
        confirmText={profile.status === "ACTIVE" ? "Deactivate Student" : "Activate"}
        cancelText="Cancel"
        isDestructive={profile.status === "ACTIVE"}
      />

      {/* Delete Student ConfirmModal */}
      <ConfirmModal
        isOpen={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        onConfirm={handleConfirmDeleteProfile}
        title="Delete Student"
        targetName={`${profile.firstName} ${profile.fatherName}`}
        targetType="Student"
        description={`Are you sure you want to permanently delete student (${profile.firstName} ${profile.fatherName})? All enrollment history, attendance records, and exam results will be permanently removed. This action cannot be undone.`}
        confirmText="Yes, Delete Student"
        cancelText="Cancel"
        isDestructive={true}
        requireKeyword="DELETE"
      />

      {/* ADD EXTERNAL TERM 1 MARKS MODAL (MANUAL + EXCEL IMPORT) */}
      {extModalOpen ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-950/55 p-4 backdrop-blur-xs"
          onClick={() => !extBusy && setExtModalOpen(false)}
        >
          <div
            className="my-8 w-full max-w-3xl overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-2xl"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4 border-b border-slate-100 bg-gradient-to-r from-indigo-50/80 to-white px-6 py-5">
              <div>
                <h3 className="text-lg font-bold text-slate-900">Add External Term 1 Marks</h3>
                <p className="mt-0.5 text-xs text-slate-600">
                  For <strong>{fullName}</strong> ({profile.permanentId}). Saved strictly to this student&apos;s external record.
                </p>
              </div>
              <button
                type="button"
                disabled={extBusy}
                onClick={() => setExtModalOpen(false)}
                className="rounded-xl p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-5 p-6">
              {/* MODE TABS */}
              <div className="inline-flex rounded-xl bg-slate-100 p-1">
                <button
                  type="button"
                  onClick={() => { setExtMode("manual"); setExtError(""); }}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-1.5 text-xs font-bold transition cursor-pointer ${extMode === "manual" ? "bg-white text-indigo-700 shadow-2xs" : "text-slate-600 hover:text-slate-900"
                    }`}
                >
                  <Plus className="h-3.5 w-3.5" />
                  Manual Entry
                </button>
                <button
                  type="button"
                  onClick={() => { setExtMode("excel"); setExtError(""); }}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-1.5 text-xs font-bold transition cursor-pointer ${extMode === "excel" ? "bg-white text-indigo-700 shadow-2xs" : "text-slate-600 hover:text-slate-900"
                    }`}
                >
                  <FileSpreadsheet className="h-3.5 w-3.5" />
                  Excel Import
                </button>
              </div>

              {/* SHARED PREVIOUS SCHOOL METADATA */}
              <div className="grid grid-cols-1 gap-3 rounded-2xl border border-slate-200/80 bg-slate-50/60 p-4 sm:grid-cols-2 md:grid-cols-4">
                <label className="text-xs font-semibold text-slate-700 sm:col-span-2">
                  Previous School Name *
                  <input
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
                    placeholder="e.g. Al-Noor Secondary School"
                    value={extOriginSchool}
                    onChange={(e) => setExtOriginSchool(e.target.value)}
                    required
                  />
                </label>
                <label className="text-xs font-semibold text-slate-700">
                  Previous Class
                  <input
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
                    placeholder="e.g. Class 5"
                    value={extGradeOrClass}
                    onChange={(e) => setExtGradeOrClass(e.target.value)}
                  />
                </label>
                <label className="text-xs font-semibold text-slate-700">
                  Academic Year
                  <input
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
                    placeholder="e.g. 2025-2026"
                    value={extExamYear}
                    onChange={(e) => setExtExamYear(e.target.value)}
                  />
                </label>
                <label className="text-xs font-semibold text-slate-700">
                  Term
                  <select
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
                    value={extTerm}
                    onChange={(e) => setExtTerm(e.target.value as "TERM_1" | "TERM_2")}
                  >
                    <option value="TERM_1">Term 1</option>
                    <option value="TERM_2">Term 2</option>
                  </select>
                </label>
                <label className="flex items-center gap-2 self-end pb-2 text-xs font-semibold text-slate-700 sm:col-span-3">
                  <input
                    type="checkbox"
                    checked={extVerified}
                    onChange={(e) => setExtVerified(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                  />
                  Mark official transcript as Verified
                </label>
              </div>

              {extMode === "manual" ? (
                <form onSubmit={submitManualExternalMarks} className="space-y-4">
                  {(profile.externalExamRecords?.length ?? 0) > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
                      <span className="font-semibold">Existing external subjects:</span>
                      {profile.externalExamRecords?.map((r) => (
                        <span key={r.id} className="rounded-full bg-slate-100 px-2 py-0.5 font-medium text-slate-700">
                          {r.subject} ({r.marksObtained}/{r.maxMarks ?? 100})
                        </span>
                      ))}
                    </div>
                  )}

                  <div className="space-y-2.5 max-h-72 overflow-y-auto pr-1">
                    {extRows.map((row, idx) => (
                      <div key={idx} className="grid grid-cols-1 gap-2 rounded-xl border border-slate-200 bg-white p-3 sm:grid-cols-12 sm:items-end">
                        <label className="text-[11px] font-semibold text-slate-600 sm:col-span-4">
                          Subject Name *
                          <input
                            className="mt-1 w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
                            placeholder="e.g. Somali"
                            value={row.subject}
                            onChange={(e) => {
                              const next = [...extRows];
                              next[idx] = { ...next[idx], subject: e.target.value };
                              setExtRows(next);
                            }}
                            required
                          />
                        </label>
                        <label className="text-[11px] font-semibold text-slate-600 sm:col-span-2">
                          Marks *
                          <input
                            type="number"
                            step="any"
                            min="0"
                            className="mt-1 w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-sm font-mono text-slate-900 focus:border-indigo-500 focus:outline-none"
                            placeholder="75"
                            value={row.marksObtained}
                            onChange={(e) => {
                              const next = [...extRows];
                              next[idx] = { ...next[idx], marksObtained: e.target.value };
                              setExtRows(next);
                            }}
                            required
                          />
                        </label>
                        <label className="text-[11px] font-semibold text-slate-600 sm:col-span-2">
                          Max Marks
                          <input
                            type="number"
                            step="any"
                            min="1"
                            className="mt-1 w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-sm font-mono text-slate-900 focus:border-indigo-500 focus:outline-none"
                            value={row.maxMarks}
                            onChange={(e) => {
                              const next = [...extRows];
                              next[idx] = { ...next[idx], maxMarks: e.target.value };
                              setExtRows(next);
                            }}
                          />
                        </label>
                        <label className="text-[11px] font-semibold text-slate-600 sm:col-span-3">
                          Notes (optional)
                          <input
                            className="mt-1 w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
                            placeholder="Optional"
                            value={row.notes}
                            onChange={(e) => {
                              const next = [...extRows];
                              next[idx] = { ...next[idx], notes: e.target.value };
                              setExtRows(next);
                            }}
                          />
                        </label>
                        <div className="flex justify-end sm:col-span-1">
                          {extRows.length > 1 && (
                            <button
                              type="button"
                              onClick={() => setExtRows(extRows.filter((_, i) => i !== idx))}
                              className="rounded-lg p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                              title="Remove row"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>

                  <button
                    type="button"
                    onClick={() => setExtRows([...extRows, { subject: "", marksObtained: "", maxMarks: "100", notes: "" }])}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-dashed border-indigo-300 bg-indigo-50/40 px-3.5 py-2 text-xs font-semibold text-indigo-700 hover:bg-indigo-50 cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add another subject row
                  </button>

                  {extError ? <p className="rounded-xl bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">{extError}</p> : null}

                  <div className="flex items-center justify-end gap-2.5 border-t border-slate-100 pt-4">
                    <button
                      type="button"
                      disabled={extBusy}
                      onClick={() => setExtModalOpen(false)}
                      className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={extBusy}
                      className="rounded-xl bg-indigo-600 px-5 py-2 text-xs font-semibold text-white shadow-sm hover:bg-indigo-500 disabled:opacity-60 cursor-pointer"
                    >
                      {extBusy ? "Saving..." : `Save ${extRows.length} Subject${extRows.length === 1 ? "" : "s"}`}
                    </button>
                  </div>
                </form>
              ) : (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-dashed border-indigo-200 bg-indigo-50/30 p-4">
                    <div>
                      <p className="text-xs font-bold text-slate-800">Step 1: Download template &amp; upload completed file</p>
                      <p className="mt-0.5 text-[11px] text-slate-500">
                        Accepts `.xlsx`, `.xls`, or `.csv` with columns: Subject, Marks Obtained, Max Marks, Notes.
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={downloadExternalTemplate}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                      >
                        <FileDown className="h-3.5 w-3.5" />
                        Download Template
                      </button>
                      <label className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-500 cursor-pointer">
                        <Upload className="h-3.5 w-3.5" />
                        {extFileName ? "Change File" : "Choose Excel / CSV"}
                        <input
                          type="file"
                          accept=".xlsx,.xls,.csv"
                          className="hidden"
                          onChange={(e) => handleExternalExcelUpload(e.target.files?.[0] ?? null)}
                        />
                      </label>
                    </div>
                  </div>

                  {extPreviewRows.length > 0 && (
                    <div className="space-y-2">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-bold text-slate-800">
                          Preview ({extFileName}) — {extPreviewRows.filter((r) => !r.error).length}/{extPreviewRows.length} valid
                        </span>
                        {extPreviewRows.some((r) => r.error) && (
                          <span className="font-semibold text-rose-600">Fix highlighted errors before importing</span>
                        )}
                      </div>
                      <div className="max-h-60 overflow-auto rounded-xl border border-slate-200">
                        <table className="w-full text-left text-xs">
                          <thead className="sticky top-0 bg-slate-50 text-[10px] font-bold uppercase text-slate-500 border-b border-slate-200">
                            <tr>
                              <th className="px-3 py-2">Row</th>
                              <th className="px-3 py-2">Subject</th>
                              <th className="px-3 py-2">Marks</th>
                              <th className="px-3 py-2">Validation</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {extPreviewRows.map((row) => (
                              <tr key={row.rowNumber} className={row.error ? "bg-rose-50/60" : "bg-white"}>
                                <td className="px-3 py-2 font-mono text-slate-500">#{row.rowNumber}</td>
                                <td className="px-3 py-2 font-semibold text-slate-900">{row.subject || "—"}</td>
                                <td className="px-3 py-2 font-mono text-slate-700">{row.marksObtained} / {row.maxMarks}</td>
                                <td className="px-3 py-2">
                                  {row.error ? (
                                    <span className="inline-flex items-center gap-1 font-semibold text-rose-700">
                                      <AlertCircle className="h-3.5 w-3.5" />
                                      {row.error}
                                    </span>
                                  ) : (
                                    <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                                      <CheckCircle2 className="h-3.5 w-3.5" />
                                      Ready
                                    </span>
                                  )}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}

                  {extError ? <p className="rounded-xl bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">{extError}</p> : null}

                  <div className="flex items-center justify-end gap-2.5 border-t border-slate-100 pt-4">
                    <button
                      type="button"
                      disabled={extBusy}
                      onClick={() => setExtModalOpen(false)}
                      className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={extBusy || extPreviewRows.length === 0 || extPreviewRows.some((r) => Boolean(r.error))}
                      onClick={submitExcelExternalMarks}
                      className="rounded-xl bg-indigo-600 px-5 py-2 text-xs font-semibold text-white shadow-sm hover:bg-indigo-500 disabled:opacity-50 cursor-pointer"
                    >
                      {extBusy ? "Importing..." : `Confirm & Import (${extPreviewRows.length})`}
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      ) : null}

      {/* EDIT EXTERNAL MARK MODAL (PRESERVES ORIGINAL & RECORDS REASON) */}
      {extEditTarget ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-xs"
          onClick={() => !extBusy && setExtEditTarget(null)}
        >
          <form
            className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
            onSubmit={submitEditExternalMark}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-slate-900">Edit External Mark — {extEditTarget.subject}</h3>
                <p className="mt-0.5 text-xs text-slate-500">
                  Original transferred score ({extEditTarget.originalMarks ?? extEditTarget.marksObtained}/{extEditTarget.maxMarks ?? 100}) is permanently preserved.
                </p>
              </div>
              <button type="button" onClick={() => setExtEditTarget(null)} className="rounded-lg p-1 text-slate-400 hover:bg-slate-100">
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <label className="text-xs font-semibold text-slate-700">
                New Marks Obtained *
                <input
                  type="number"
                  step="any"
                  min="0"
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-mono text-slate-900 focus:border-indigo-500 focus:outline-none"
                  value={extEditMarks}
                  onChange={(e) => setExtEditMarks(e.target.value)}
                  required
                />
              </label>
              <label className="text-xs font-semibold text-slate-700">
                Max Marks *
                <input
                  type="number"
                  step="any"
                  min="1"
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-mono text-slate-900 focus:border-indigo-500 focus:outline-none"
                  value={extEditMaxMarks}
                  onChange={(e) => setExtEditMaxMarks(e.target.value)}
                  required
                />
              </label>
            </div>

            <label className="block text-xs font-semibold text-slate-700">
              Reason for Change *
              <textarea
                className="mt-1 min-h-20 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
                placeholder="Explain why this previous-school mark is being corrected (recorded in audit log)..."
                value={extEditReason}
                onChange={(e) => setExtEditReason(e.target.value)}
                required
              />
            </label>

            <label className="block text-xs font-semibold text-slate-700">
              Notes (optional)
              <input
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
                value={extEditNotes}
                onChange={(e) => setExtEditNotes(e.target.value)}
              />
            </label>

            {extError ? <p className="rounded-xl bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">{extError}</p> : null}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={extBusy}
                onClick={() => setExtEditTarget(null)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={extBusy}
                className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-60 cursor-pointer"
              >
                {extBusy ? "Saving..." : "Save Correction"}
              </button>
            </div>
          </form>
        </div>
      ) : null}

      {/* EXTERNAL MARK REVISION HISTORY MODAL */}
      {extHistoryTarget ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-xs"
          onClick={() => setExtHistoryTarget(null)}
        >
          <div
            className="w-full max-w-lg rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-slate-900">Revision History — {extHistoryTarget.subject}</h3>
                <p className="mt-0.5 text-xs text-slate-500">
                  Original mark: <strong>{extHistoryTarget.originalMarks ?? extHistoryTarget.marksObtained}</strong> / {extHistoryTarget.maxMarks ?? 100}
                  {extHistoryTarget.createdByName ? ` · Entered by ${extHistoryTarget.createdByName}` : ""}
                </p>
              </div>
              <button type="button" onClick={() => setExtHistoryTarget(null)} className="rounded-lg p-1 text-slate-400 hover:bg-slate-100">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="max-h-72 space-y-2.5 overflow-y-auto pr-1">
              {(extHistoryTarget.revisions ?? []).map((rev) => (
                <div key={rev.id} className="rounded-xl border border-slate-200 bg-slate-50/60 p-3 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono font-bold text-slate-900">
                      {rev.previousMarks} → <span className="text-indigo-700">{rev.newMarks}</span>
                    </span>
                    <span className="text-[11px] text-slate-500">{new Date(rev.createdAt).toLocaleString()}</span>
                  </div>
                  <p className="mt-1 text-slate-700">{rev.reason}</p>
                  <p className="mt-1 text-[11px] font-medium text-slate-500">Edited by {rev.editedByName}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      ) : null}

      {/* FULL PHOTO LIGHTBOX VIEWER */}
      <ImageViewerModal
        isOpen={Boolean(viewImage)}
        src={viewImage}
        title={fullName}
        subtitle={profile.permanentId}
        onClose={() => setViewImage(null)}
      />
    </div >
  );
}
