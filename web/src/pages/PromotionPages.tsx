import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { Link, useParams, useLocation } from "react-router-dom";
import { RoleAvatarIcon } from "../components/AdminAvatar";
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Award,
  BookOpen,
  Check,
  CheckCheck,
  CheckCircle2,
  ChevronRight,
  Clock,
  Download,
  ExternalLink,
  Filter,
  GraduationCap,
  Info,
  Loader2,
  MoreHorizontal,
  Pencil,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  User,
  UserCheck,
  Users,
  X,
  Building2,
  Camera,
  DollarSign,
  KeyRound,
  Mail,
  Phone,
  Trash2,
  UserPlus,
  Eye,
  School,
} from "lucide-react";
import { api } from "../lib/api";
import { ImageViewerModal } from "../components/AdminAvatar";
import { PasswordLinkDialog } from "../components/PasswordLinkDialog";

type SchoolType = "PRIMARY_ONLY" | "SECONDARY_ONLY" | "PRIMARY_AND_SECONDARY";

type YearOption = {
  id: string;
  name: string;
  startDate: string;
  isCurrent: boolean;
  classes: Array<{ id: string; level: string; label: string; sections: Array<{ id: string; name: string }> }>;
};

type SectionChoice = { id: string; name: string };

type PromotionRow = {
  enrollmentId: string;
  studentId: string;
  permanentId: string;
  name: string;
  gender: string;
  levelLabel: string;
  section: string;
  term1Average?: number | null;
  term2Average: number | null;
  annualAverage?: number | null;
  term1Source?: "EXTERNAL" | "SCHOOL";
  evaluationBasis?: "FULL_YEAR" | "TERM_2_ONLY";
  requiresSpecialDecision?: boolean;
  status: "PASS" | "FAIL" | "REVIEW" | "GRADUATION" | "PENDING";
  enrollmentStatus?: "ACTIVE" | "PROMOTED" | "RETAINED" | "ALUMNI" | string;
  recommended: "PROMOTE" | "RETAIN" | "ALUMNI" | null;
  blocked: boolean;
  blockReason: string | null;
  remarks: string;
  destinationLabel: string | null;
  promoteLabel: string | null;
  repeatLabel: string;
  promoteSections: SectionChoice[];
  repeatSections: SectionChoice[];
  selected: boolean;
  action: "PROMOTE" | "RETAIN" | "ALUMNI" | "";
  targetSectionId: string;
  decisionReason?: string;
};

type SectionPayload = {
  ready: boolean;
  blockers: string[];
  scope: { schoolName: string; fromYear: string; toYear: string; levelLabel: string; section: string };
  counts: { total: number; promote: number; repeat: number; alumni: number; pending: number };
  rows: Omit<PromotionRow, "selected" | "action" | "targetSectionId">[];
};

const inputCls = "rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 outline-none transition-all focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100";

const statusLabel: Record<PromotionRow["status"], string> = {
  PASS: "Passed (Eligible)",
  FAIL: "Failed (Repeat)",
  REVIEW: "Review Required",
  GRADUATION: "Eligible for Completion",
  PENDING: "Results Not Yet Published",
};

const statusBadge = (status: PromotionRow["status"]) => {
  switch (status) {
    case "PASS":
      return <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-bold text-emerald-700 border border-emerald-200"><Check className="h-3 w-3" /> Passed</span>;
    case "FAIL":
      return <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 px-2.5 py-0.5 text-xs font-bold text-rose-700 border border-rose-200"><AlertCircle className="h-3 w-3" /> Failed</span>;
    case "REVIEW":
      return <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-bold text-amber-700 border border-amber-200"><AlertTriangle className="h-3 w-3" /> Review Required</span>;
    case "GRADUATION":
      return <span className="inline-flex items-center gap-1 rounded-full bg-purple-50 px-2.5 py-0.5 text-xs font-bold text-purple-700 border border-purple-200"><GraduationCap className="h-3 w-3" /> Alumni Eligible</span>;
    default:
      return <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-600 border border-slate-200"><Clock className="h-3 w-3" /> Results Pending</span>;
  }
};

function percent(value?: number | null) {
  if (value == null) return "—";
  return Number.isInteger(value) ? `${value}%` : `${value.toFixed(1)}%`;
}

function defaultAction(row: SectionPayload["rows"][number]): PromotionRow["action"] {
  return row.blocked ? "" : row.recommended ?? "";
}

type FilterKey = "ALL" | "PROMOTE" | "RETAIN" | "ALUMNI" | "REVIEW" | "BLOCKED";

function defaultSection(row: SectionPayload["rows"][number], action: PromotionRow["action"]) {
  const list = action === "PROMOTE" ? row.promoteSections : action === "RETAIN" ? row.repeatSections : [];
  return list[0]?.id ?? "";
}

function canPromote(row: Pick<PromotionRow, "blocked" | "status" | "promoteLabel" | "promoteSections">) {
  return !row.blocked && row.status !== "FAIL" && row.status !== "GRADUATION" && Boolean(row.promoteLabel) && row.promoteSections.length > 0;
}

function canAlumni(row: Pick<PromotionRow, "blocked" | "status" | "levelLabel">) {
  return !row.blocked && row.status !== "FAIL" && (row.levelLabel === "Class 8" || row.levelLabel === "Form 4");
}

function sectionsFor(row: PromotionRow) {
  if (row.action === "PROMOTE") return row.promoteSections;
  if (row.action === "RETAIN") return row.repeatSections;
  return [];
}

function destinationText(row: PromotionRow) {
  if (row.action === "ALUMNI") return "Graduate to Alumni";
  const sectionName = sectionsFor(row).find((item) => item.id === row.targetSectionId)?.name ?? "—";
  if (row.action === "RETAIN") return `Repeat ${row.repeatLabel || row.levelLabel} · Section ${sectionName}`;
  if (row.action === "PROMOTE") return `Promote to ${row.promoteLabel ?? "Next Class"} · Section ${sectionName}`;
  return "Review Required";
}

function destinationPlace(row: PromotionRow, year: string) {
  if (row.action === "ALUMNI") return { label: "Alumni", detail: `Graduates from ${row.levelLabel} · ${year}`, tone: "bg-purple-50 text-purple-700 border border-purple-200" };
  const sectionName = sectionsFor(row).find((item) => item.id === row.targetSectionId)?.name ?? "—";
  if (row.action === "RETAIN") return { label: `Repeat ${row.repeatLabel || row.levelLabel}`, detail: `Section ${sectionName} · ${year}`, tone: "bg-amber-50 text-amber-800 border border-amber-200" };
  if (row.action === "PROMOTE") return { label: `Promote to ${row.promoteLabel ?? "Next Class"}`, detail: `Section ${sectionName} · ${year}`, tone: "bg-emerald-50 text-emerald-800 border border-emerald-200" };
  return { label: "—", detail: "No outcome chosen", tone: "bg-slate-100 text-slate-600" };
}

function assignmentProblem(row: PromotionRow) {
  if (!row.selected) return null;
  if (row.blocked) return row.blockReason || "Results are not ready.";
  if (!row.action) return "Choose an outcome.";
  if (row.action === "ALUMNI") return null;
  const sections = sectionsFor(row);
  if (!sections.length) return "The destination class is not configured in the next academic year.";
  if (!sections.some((item) => item.id === row.targetSectionId)) return "Choose a destination section.";
  return null;
}

function share(count: number, total: number) {
  if (!total) return "0% of total";
  const value = (count / total) * 100;
  return `${Number.isInteger(value) ? value : value.toFixed(1)}% of total`;
}

function startsAfter(year: YearOption, other: YearOption) {
  return new Date(year.startDate).getTime() > new Date(other.startDate).getTime();
}

function initialYears(years: YearOption[]) {
  if (!years.length) return { source: undefined, destination: undefined };
  // Prioritize active/current year, or the latest year
  const current = years.find((year) => year.isCurrent) ?? years[0];
  const ordered = [...years].sort((a, b) => new Date(a.startDate).getTime() - new Date(b.startDate).getTime());
  const destination = ordered.find((year) => startsAfter(year, current));
  return { source: current, destination };
}

export function PromotionPage() {
  const [years, setYears] = useState<YearOption[]>([]);
  const [schoolType, setSchoolType] = useState<SchoolType>("SECONDARY_ONLY");
  const [schoolName, setSchoolName] = useState("");
  const [stage, setStage] = useState<"ALL" | "PRIMARY" | "SECONDARY">("ALL");

  const [fromYearId, setFromYearId] = useState("");
  const [toYearId, setToYearId] = useState("");
  const [classId, setClassId] = useState("");
  const [sectionId, setSectionId] = useState("");

  const [payload, setPayload] = useState<SectionPayload | null>(null);
  const [rows, setRows] = useState<PromotionRow[]>([]);
  const [filter, setFilter] = useState<FilterKey>("ALL");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(15);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [successModal, setSuccessModal] = useState<{
    isOpen: boolean;
    promoted: number;
    repeated: number;
    alumni: number;
  } | null>(null);

  const [bulkOutcome, setBulkOutcome] = useState<"" | PromotionRow["action"]>("");
  const [bulkSectionId, setBulkSectionId] = useState("");
  const requestRef = useRef(0);

  // Load school options on mount
  useEffect(() => {
    api<{ schoolName: string; schoolType: SchoolType; years: YearOption[] }>("/api/v1/promotion/options")
      .then((data) => {
        setSchoolName(data.schoolName);
        setSchoolType(data.schoolType);
        setYears(data.years);

        const { source, destination } = initialYears(data.years);
        if (source) {
          setFromYearId(source.id);
          setToYearId(destination?.id ?? "");
          const initialClass = source.classes[0];
          setClassId(initialClass?.id ?? "");
          setSectionId(initialClass?.sections[0]?.id ?? "");
        }
      })
      .catch((caught: unknown) => setError(caught instanceof Error ? caught.message : "Could not load academic years."));
  }, []);

  const fromYear = years.find((year) => year.id === fromYearId);
  const toYear = years.find((year) => year.id === toYearId);

  // Filter available classes strictly based on School Type & Stage
  const availableClasses = useMemo(() => {
    const list = fromYear?.classes ?? [];
    if (schoolType === "PRIMARY_ONLY") return list.filter((c) => c.level.startsWith("CLASS"));
    if (schoolType === "SECONDARY_ONLY") return list.filter((c) => c.level.startsWith("FORM"));
    if (stage === "PRIMARY") return list.filter((c) => c.level.startsWith("CLASS"));
    if (stage === "SECONDARY") return list.filter((c) => c.level.startsWith("FORM"));
    return list;
  }, [fromYear, schoolType, stage]);

  // Keep classId valid when availableClasses changes
  useEffect(() => {
    if (availableClasses.length > 0 && (!classId || !availableClasses.some((c) => c.id === classId))) {
      const first = availableClasses[0];
      setClassId(first.id);
      setSectionId(first.sections[0]?.id ?? "");
    }
  }, [availableClasses, classId]);

  const selectedClass = availableClasses.find((item) => item.id === classId);
  const terminalClass = selectedClass?.label === "Class 8" || selectedClass?.label === "Form 4";
  const laterYears = fromYear ? years.filter((year) => startsAfter(year, fromYear)) : [];
  const destinationInvalid = Boolean(fromYear && toYear && !startsAfter(toYear, fromYear));
  const destinationMissing = !terminalClass && (!toYearId || destinationInvalid);

  // Load section students payload
  useEffect(() => {
    const request = ++requestRef.current;
    if (!fromYearId || !sectionId) {
      setPayload(null);
      setRows([]);
      setLoading(false);
      return;
    }

    const destinationReady = Boolean(toYearId && fromYearId !== toYearId && fromYear && toYear && startsAfter(toYear, fromYear));
    if (!terminalClass && !destinationReady) {
      setPayload(null);
      setRows([]);
      setLoading(false);
      return;
    }

    const controller = new AbortController();
    setLoading(true);
    setError("");
    setPreviewOpen(false);
    setConfirmOpen(false);

    api<SectionPayload>(`/api/v1/promotion/section?fromYearId=${fromYearId}&sectionId=${sectionId}${destinationReady ? `&toYearId=${toYearId}` : ""}`, { signal: controller.signal })
      .then((data) => {
        if (request !== requestRef.current) return;
        setPayload(data);
        setRows(data.rows.map((row) => {
          const action = defaultAction(row);
          return {
            ...row,
            selected: !row.blocked && Boolean(action),
            action,
            targetSectionId: defaultSection(row, action),
          };
        }));
        setPage(1);
      })
      .catch((caught: unknown) => {
        if (request !== requestRef.current) return;
        if (caught instanceof DOMException && caught.name === "AbortError") return;
        setPayload(null);
        setRows([]);
        setError(caught instanceof Error ? caught.message : "Could not load students for this section.");
      })
      .finally(() => {
        if (request === requestRef.current) setLoading(false);
      });

    return () => controller.abort();
  }, [fromYearId, toYearId, sectionId, reloadKey, years, terminalClass]);

  function chooseYear(id: string) {
    const year = years.find((item) => item.id === id);
    if (!year) return;
    setFromYearId(id);
    setToYearId((current) => {
      const destination = years.find((item) => item.id === current);
      if (!destination || !startsAfter(destination, year)) {
        const next = years.filter((y) => startsAfter(y, year)).sort((a, b) => new Date(a.startDate).getTime() - new Date(b.startDate).getTime())[0];
        return next?.id ?? "";
      }
      return current;
    });
    setClassId(year.classes[0]?.id ?? "");
    setSectionId(year.classes[0]?.sections[0]?.id ?? "");
    setQuery("");
  }

  function updateRow(id: string, patch: Partial<PromotionRow>) {
    setRows((current) => current.map((row) => (row.enrollmentId === id ? { ...row, ...patch } : row)));
  }

  // Filter and search
  const visible = rows.filter((row) => {
    const matchesFilter = filter === "ALL"
      || (filter === "REVIEW" && row.status === "REVIEW")
      || (filter === "BLOCKED" && row.blocked)
      || (filter !== "REVIEW" && filter !== "BLOCKED" && row.action === filter);
    const needle = query.trim().toLowerCase();
    return matchesFilter && (!needle || `${row.name} ${row.permanentId}`.toLowerCase().includes(needle));
  });

  const pageCount = Math.max(1, Math.ceil(visible.length / pageSize));
  const safePage = Math.min(page, pageCount);
  const pageRows = visible.slice((safePage - 1) * pageSize, safePage * pageSize);
  const chosen = rows.filter((row) => row.selected && !assignmentProblem(row));

  const summary = useMemo(() => {
    const isAlumniRow = (r: PromotionRow) => r.action === "ALUMNI" || r.enrollmentStatus === "ALUMNI" || (r.blockReason?.includes("Alumni") ?? false);
    const isPromotedRow = (r: PromotionRow) => r.action === "PROMOTE" || r.enrollmentStatus === "PROMOTED" || (r.blockReason?.includes("promoted") ?? false);
    const isRetainedRow = (r: PromotionRow) => r.action === "RETAIN" || r.enrollmentStatus === "RETAINED" || (r.blockReason?.includes("retained") ?? false);

    return {
      total: rows.length,
      promote: rows.filter((r) => isPromotedRow(r)).length,
      repeat: rows.filter((r) => isRetainedRow(r)).length,
      alumni: rows.filter((r) => isAlumniRow(r)).length,
      review: rows.filter((r) => r.status === "REVIEW").length,
      blocked: rows.filter((r) => r.blocked && !isAlumniRow(r) && !isPromotedRow(r) && !isRetainedRow(r)).length,
    };
  }, [rows]);

  const allProcessed = rows.length > 0 && rows.every(
    (r) => r.enrollmentStatus === "ALUMNI" || r.enrollmentStatus === "PROMOTED" || r.enrollmentStatus === "RETAINED" || (r.blockReason?.includes("Already") ?? false)
  );
  const unprocessedRemaining = rows.filter(
    (r) => (!r.enrollmentStatus || r.enrollmentStatus === "ACTIVE") && !r.blocked && !r.selected
  ).length;

  const problems = chosen.length === 0 || rows.some((row) => row.selected && assignmentProblem(row));
  const selectedRows = rows.filter((row) => row.selected);

  const sharedSections = selectedRows.reduce<SectionChoice[] | null>((list, row) => {
    const sections = sectionsFor(row);
    if (!sections.length) return [];
    if (!list) return sections;
    return list.filter((item) => sections.some((section) => section.id === item.id));
  }, null) ?? [];

  // Bulk actions
  function handlePromoteAllPassing() {
    setRows((current) => current.map((row) => {
      if (row.blocked || !canPromote(row)) return row;
      return {
        ...row,
        selected: true,
        action: "PROMOTE",
        targetSectionId: defaultSection(row, "PROMOTE"),
      };
    }));
  }

  function handleRepeatAllFailing() {
    setRows((current) => current.map((row) => {
      if (row.blocked || row.status !== "FAIL") return row;
      return {
        ...row,
        selected: true,
        action: "RETAIN",
        targetSectionId: defaultSection(row, "RETAIN"),
      };
    }));
  }

  function handleGraduateAllEligible() {
    setRows((current) => current.map((row) => {
      if (row.blocked || !canAlumni(row)) return row;
      return {
        ...row,
        selected: true,
        action: "ALUMNI",
        targetSectionId: "",
      };
    }));
  }

  function applyBulkOutcome() {
    if (!bulkOutcome) return;
    setRows((current) => current.map((row) => {
      if (!row.selected || row.blocked) return row;
      if (bulkOutcome === "PROMOTE" && !canPromote(row)) return row;
      if (bulkOutcome === "ALUMNI" && !canAlumni(row)) return row;
      return { ...row, action: bulkOutcome, targetSectionId: defaultSection(row, bulkOutcome) };
    }));
    setBulkOutcome("");
  }

  function applyBulkSection() {
    if (!bulkSectionId) return;
    setRows((current) => current.map((row) => {
      if (!row.selected || !sectionsFor(row).some((section) => section.id === bulkSectionId)) return row;
      return { ...row, targetSectionId: bulkSectionId };
    }));
    setBulkSectionId("");
  }

  function exportList() {
    const header = ["Student ID", "Student Name", "Gender", "Current Class", "Current Section", "Term 1 Average", "Term 2 Average", "Annual Average", "Result Status", "Next Class / Action", "Next Section", "Remarks"];
    const lines = [header, ...visible.map((row) => [
      row.permanentId,
      row.name,
      row.gender,
      row.levelLabel,
      row.section,
      percent(row.term1Average),
      percent(row.term2Average),
      percent(row.annualAverage ?? row.term2Average ?? row.term1Average),
      statusLabel[row.status],
      row.action ? destinationText(row) : "Review Required",
      sectionsFor(row).find((section) => section.id === row.targetSectionId)?.name ?? "",
      row.blockReason || row.remarks,
    ].map((value) => `"${value.replace(/"/g, '""')}"`).join(","))];
    const currentSectionName = selectedClass?.sections.find((s) => s.id === sectionId)?.name ?? "all";
    const url = URL.createObjectURL(new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `promotion-${selectedClass?.label ?? "class"}-sec_${currentSectionName}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  async function confirmPromotion() {
    setError("");
    setPending(true);
    try {
      const result = await api<{ promoted: number; repeated: number; alumni: number }>("/api/v1/promotions", {
        method: "POST",
        body: JSON.stringify({
          fromYearId,
          ...(chosen.some((row) => row.action !== "ALUMNI") ? { toYearId } : {}),
          sectionId,
          decisions: chosen.map((row) => ({
            enrollmentId: row.enrollmentId,
            action: row.action,
            targetSectionId: row.action === "ALUMNI" ? undefined : row.targetSectionId,
            ...(row.evaluationBasis === "TERM_2_ONLY"
              ? { isSpecialDecision: true, decisionReason: row.decisionReason?.trim() || "" }
              : {}),
          })),
        }),
      });
      const excluded = rows.length - chosen.length;
      setPreviewOpen(false);
      setConfirmOpen(false);
      setSuccessModal({
        isOpen: true,
        promoted: result.promoted,
        repeated: result.repeated,
        alumni: result.alumni,
      });
      setMessage(`Successfully processed promotion: ${result.promoted} promoted, ${result.repeated} repeating, ${result.alumni} graduated to alumni.${excluded ? ` (${excluded} students remained unchanged).` : ""}`);
      setReloadKey((current) => current + 1);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Promotion failed.");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="space-y-5 pb-16">
      {/* 1. EXECUTIVE HEADER */}
      <section className="relative overflow-hidden rounded-3xl border border-[#163B5C]/20 bg-gradient-to-br from-[#0F2942] via-[#163B5C] to-[#0F766E] p-5 sm:p-7 text-white shadow-md">
        <div className="pointer-events-none absolute -right-12 -top-12 h-48 w-48 rounded-full bg-white/10 blur-2xl" />
        <div className="pointer-events-none absolute -bottom-16 left-1/3 h-40 w-40 rounded-full bg-emerald-400/15 blur-2xl" />
        <div className="relative flex flex-col justify-between gap-5 lg:flex-row lg:items-center">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-amber-300 border border-white/20 backdrop-blur-xs">
                <GraduationCap className="h-3.5 w-3.5 text-amber-300" /> Academic Transition Hub
              </span>
              {/* School Type Indicator Badge */}
              <span className="rounded-full bg-emerald-400/20 px-3 py-1 text-[11px] font-semibold text-emerald-100 border border-emerald-300/30">
                {schoolType === "PRIMARY_ONLY" ? "Primary School · Classes 1–8" :
                  schoolType === "SECONDARY_ONLY" ? "Secondary School · Forms 1–4" :
                    "Combined Primary & Secondary School"}
              </span>
            </div>
            <h1 className="text-2xl font-black tracking-tight text-white sm:text-3xl">
              Student Academic Promotion
            </h1>
            <p className="text-xs sm:text-sm text-slate-200 max-w-2xl leading-relaxed">
              Advance passing students to the next level, assign repeat sections for students needing retention, and graduate completion classes to Alumni based on Term 2 examination performance.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <Link
              to="/school/promotion/history"
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/25 bg-white/10 px-4 py-2.5 text-xs font-bold text-white hover:bg-white/20 backdrop-blur-xs transition"
            >
              <Clock className="h-4 w-4 text-slate-200" /> Promotion History
            </Link>
            <Link
              to="/school/alumni"
              className="inline-flex items-center gap-1.5 rounded-xl bg-white px-4 py-2.5 text-xs font-bold text-[#0F2942] hover:bg-slate-100 shadow-sm transition"
            >
              <Award className="h-4 w-4 text-purple-600" /> Alumni Directory
            </Link>
          </div>
        </div>
      </section>

      {/* FEEDBACK BANNERS */}
      {message && (
        <div className="flex items-center justify-between rounded-2xl border border-emerald-200 bg-emerald-50 px-5 py-4 text-emerald-900 shadow-sm animate-in fade-in">
          <div className="flex items-center gap-3">
            <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0" />
            <p className="text-sm font-semibold">{message}</p>
          </div>
          <button type="button" onClick={() => setMessage("")} className="text-emerald-700 hover:text-emerald-950 p-1"><X className="h-4 w-4" /></button>
        </div>
      )}
      {error && (
        <div className="flex items-center justify-between rounded-2xl border border-rose-200 bg-rose-50 px-5 py-4 text-rose-900 shadow-sm animate-in fade-in">
          <div className="flex items-center gap-3">
            <AlertCircle className="h-5 w-5 text-rose-600 shrink-0" />
            <p className="text-sm font-semibold">{error}</p>
          </div>
          <button type="button" onClick={() => setError("")} className="text-rose-700 hover:text-rose-950 p-1"><X className="h-4 w-4" /></button>
        </div>
      )}

      {/* 2. COMBINED SCHOOL STAGE TABS (If PRIMARY_AND_SECONDARY) */}
      {schoolType === "PRIMARY_AND_SECONDARY" && (
        <div className="flex items-center gap-2 border-b border-slate-200 pb-3">
          <span className="text-xs font-bold uppercase tracking-wider text-slate-500 mr-1">School Stage:</span>
          <button
            type="button"
            onClick={() => setStage("ALL")}
            className={`rounded-xl px-3.5 py-1.5 text-xs font-bold transition-all ${stage === "ALL" ? "bg-slate-900 text-white shadow-sm" : "bg-white text-slate-600 hover:bg-slate-100 border border-slate-200"
              }`}
          >
            All Classes
          </button>
          <button
            type="button"
            onClick={() => setStage("PRIMARY")}
            className={`rounded-xl px-3.5 py-1.5 text-xs font-bold transition-all ${stage === "PRIMARY" ? "bg-blue-600 text-white shadow-sm" : "bg-white text-slate-600 hover:bg-slate-100 border border-slate-200"
              }`}
          >
            Primary Stage (Classes 1–8)
          </button>
          <button
            type="button"
            onClick={() => setStage("SECONDARY")}
            className={`rounded-xl px-3.5 py-1.5 text-xs font-bold transition-all ${stage === "SECONDARY" ? "bg-indigo-600 text-white shadow-sm" : "bg-white text-slate-600 hover:bg-slate-100 border border-slate-200"
              }`}
          >
            Secondary Stage (Forms 1–4)
          </button>
        </div>
      )}

      {/* 3. PROMOTION SETUP CONTROLS (Responsive Soft UI Cards) */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <label className="rounded-2xl border border-blue-200/80 bg-gradient-to-br from-blue-50/70 via-white to-white p-3.5 shadow-2xs block">
          <span className="text-[11px] font-bold uppercase tracking-wider text-blue-700 block">
            1. Source Academic Year (From)
          </span>
          <span className="relative mt-2 block">
            <select
              className={`${inputCls} w-full font-semibold pr-20 bg-white`}
              value={fromYearId}
              onChange={(e) => chooseYear(e.target.value)}
            >
              {years.map((year) => (
                <option key={year.id} value={year.id}>
                  {year.name} {year.isCurrent ? "★ Active" : ""}
                </option>
              ))}
            </select>
            {fromYear?.isCurrent && (
              <span className="pointer-events-none absolute right-8 top-1/2 -translate-y-1/2 rounded-md bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700 border border-emerald-200">
                Active
              </span>
            )}
          </span>
        </label>

        <label className="rounded-2xl border border-indigo-200/80 bg-gradient-to-br from-indigo-50/70 via-white to-white p-3.5 shadow-2xs block">
          <span className="text-[11px] font-bold uppercase tracking-wider text-indigo-700 block">
            2. Class / Form
          </span>
          <select
            className={`${inputCls} mt-2 w-full font-semibold bg-white`}
            value={classId}
            onChange={(e) => {
              setClassId(e.target.value);
              const nextClass = availableClasses.find((item) => item.id === e.target.value);
              setSectionId(nextClass?.sections[0]?.id ?? "");
              setQuery("");
            }}
          >
            {schoolType === "PRIMARY_AND_SECONDARY" && stage === "ALL" ? (
              <>
                <optgroup label="Primary Stage (Classes 1–8)">
                  {availableClasses.filter((c) => c.level.startsWith("CLASS")).map((item) => (
                    <option key={item.id} value={item.id}>{item.label}</option>
                  ))}
                </optgroup>
                <optgroup label="Secondary Stage (Forms 1–4)">
                  {availableClasses.filter((c) => c.level.startsWith("FORM")).map((item) => (
                    <option key={item.id} value={item.id}>{item.label}</option>
                  ))}
                </optgroup>
              </>
            ) : (
              availableClasses.map((item) => (
                <option key={item.id} value={item.id}>{item.label}</option>
              ))
            )}
            {!availableClasses.length && <option value="">No classes in selected stage</option>}
          </select>
        </label>

        <label className="rounded-2xl border border-teal-200/80 bg-gradient-to-br from-teal-50/70 via-white to-white p-3.5 shadow-2xs block">
          <span className="text-[11px] font-bold uppercase tracking-wider text-teal-700 block">
            3. Section
          </span>
          <select
            className={`${inputCls} mt-2 w-full font-semibold bg-white`}
            value={sectionId}
            onChange={(e) => {
              setSectionId(e.target.value);
              setQuery("");
            }}
          >
            {(selectedClass?.sections ?? []).map((section) => (
              <option key={section.id} value={section.id}>Section {section.name}</option>
            ))}
            {!selectedClass?.sections.length && <option value="">No section</option>}
          </select>
        </label>

        <label className="rounded-2xl border border-purple-200/80 bg-gradient-to-br from-purple-50/70 via-white to-white p-3.5 shadow-2xs block">
          <span className="text-[11px] font-bold uppercase tracking-wider text-purple-700 block">
            4. Destination Academic Year (To)
          </span>
          <select
            className={`${inputCls} mt-2 w-full font-semibold bg-white`}
            value={toYearId}
            onChange={(e) => setToYearId(e.target.value)}
          >
            <option value="">
              {terminalClass ? "Not needed for Alumni graduation" : laterYears.length ? "Choose Destination Year" : "No upcoming year created"}
            </option>
            {laterYears.map((year) => (
              <option key={year.id} value={year.id}>
                {year.name} {year.isCurrent ? "(Current)" : "(Upcoming)"}
              </option>
            ))}
          </select>
        </label>
      </div>

      {/* VALIDATION & BLOCKER ADVICE */}
      {destinationMissing && !terminalClass && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-2xl border border-amber-200/90 bg-gradient-to-r from-amber-50 via-orange-50/50 to-white p-4 sm:p-5 shadow-2xs">
          <div className="flex items-start gap-3.5">
            <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-amber-100 text-amber-700 border border-amber-200">
              <AlertTriangle className="h-5 w-5" />
            </div>
            <div className="space-y-1">
              <p className="text-sm font-bold text-amber-950">Upcoming Academic Year Required</p>
              <p className="text-xs text-amber-800 leading-relaxed max-w-2xl">
                {laterYears.length === 0
                  ? `"${fromYear?.name}" is currently the latest year in the system. To advance students to the next class, please create the upcoming academic year first.`
                  : "Please select the destination academic year in dropdown #4 above to load available sections."}
              </p>
            </div>
          </div>
          <Link
            to="/school/academic-years"
            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 px-4 py-2.5 text-xs font-bold text-white shadow-sm shrink-0 transition"
          >
            <span>Configure Academic Years</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      )}

      {payload && payload.blockers.length > 0 && (
        <div className="flex items-start gap-3 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-900">
          <AlertCircle className="h-5 w-5 text-rose-600 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p className="font-bold">Promotion Prerequisites Not Met</p>
            <ul className="list-disc list-inside text-xs text-rose-800 space-y-0.5">
              {payload.blockers.map((b, idx) => <li key={idx}>{b}</li>)}
            </ul>
          </div>
        </div>
      )}

      {loading && (
        <div className="grid place-items-center py-16">
          <div className="flex flex-col items-center gap-2">
            <Loader2 className="h-8 w-8 animate-spin text-blue-600" />
            <p className="text-xs font-bold text-slate-600">Loading student enrollment and Term 2 examination data...</p>
          </div>
        </div>
      )}

      {!loading && payload && (
        <>
          {/* 4. EXECUTIVE METRIC KPI CARDS */}
          <div className="grid gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
            <article className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-500">Total Enrolled</span>
                <span className="grid h-8 w-8 place-items-center rounded-xl bg-slate-100 text-slate-700"><Users className="h-4 w-4" /></span>
              </div>
              <p className="mt-2 text-3xl font-black text-slate-900">{summary.total}</p>
              <p className="text-xs text-slate-400 mt-1">{payload.scope.levelLabel} · Section {payload.scope.section}</p>
            </article>

            <article className="rounded-2xl border border-emerald-100 bg-emerald-50/70 p-4 shadow-sm">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-emerald-800">To Be Promoted</span>
                <span className="grid h-8 w-8 place-items-center rounded-xl bg-emerald-100 text-emerald-800"><Check className="h-4 w-4" /></span>
              </div>
              <p className="mt-2 text-3xl font-black text-emerald-950">{summary.promote}</p>
              <p className="text-xs text-emerald-700 font-semibold mt-1">{share(summary.promote, summary.total)}</p>
            </article>

            <article className="rounded-2xl border border-amber-100 bg-amber-50/70 p-4 shadow-sm">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-amber-800">To Repeat (Retain)</span>
                <span className="grid h-8 w-8 place-items-center rounded-xl bg-amber-100 text-amber-800"><RotateCcw className="h-4 w-4" /></span>
              </div>
              <p className="mt-2 text-3xl font-black text-amber-950">{summary.repeat}</p>
              <p className="text-xs text-amber-700 font-semibold mt-1">{share(summary.repeat, summary.total)}</p>
            </article>

            <article className="rounded-2xl border border-purple-100 bg-purple-50/70 p-4 shadow-sm">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-purple-800">Alumni Graduation</span>
                <span className="grid h-8 w-8 place-items-center rounded-xl bg-purple-100 text-purple-800"><GraduationCap className="h-4 w-4" /></span>
              </div>
              <p className="mt-2 text-3xl font-black text-purple-950">{summary.alumni}</p>
              <p className="text-xs text-purple-700 font-semibold mt-1">{share(summary.alumni, summary.total)}</p>
            </article>
          </div>

          {/* 5. INTERACTIVE FILTER TABS & BULK ACTION TOOLBAR */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-1.5">
                {([
                  ["ALL", `All Students (${summary.total})`],
                  ["PROMOTE", `To Promote (${summary.promote})`],
                  ["RETAIN", `To Repeat (${summary.repeat})`],
                  ["ALUMNI", `To Alumni (${summary.alumni})`],
                  ["REVIEW", `Review Required (${summary.review})`],
                  ["BLOCKED", `Blocked (${summary.blocked})`],
                ] as Array<[FilterKey, string]>).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => { setFilter(key); setPage(1); }}
                    className={`rounded-xl px-3.5 py-1.5 text-xs font-bold transition-all ${filter === key
                      ? "bg-blue-600 text-white shadow-sm"
                      : "bg-white text-slate-600 hover:bg-slate-100 border border-slate-200"
                      }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <div className="relative w-full sm:w-64">
                <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                <input
                  type="text"
                  placeholder="Search student or ID..."
                  value={query}
                  onChange={(e) => { setQuery(e.target.value); setPage(1); }}
                  className="w-full rounded-xl border border-slate-200 bg-white pl-9 pr-3 py-1.5 text-xs text-slate-800 outline-none focus:border-blue-500 shadow-sm"
                />
              </div>
            </div>

            {/* QUICK 1-CLICK BULK ACTIONS */}
            <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-slate-200 bg-slate-50/70 p-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-bold text-slate-500 uppercase tracking-wider mr-1">Quick Actions:</span>
                <button
                  type="button"
                  onClick={handlePromoteAllPassing}
                  className="inline-flex items-center gap-1 rounded-xl bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-800 border border-emerald-200 hover:bg-emerald-100 transition-colors shadow-sm"
                >
                  <CheckCheck className="h-3.5 w-3.5 text-emerald-600" /> Promote All Passing (≥50%)
                </button>
                <button
                  type="button"
                  onClick={handleRepeatAllFailing}
                  className="inline-flex items-center gap-1 rounded-xl bg-amber-50 px-3 py-1.5 text-xs font-bold text-amber-800 border border-amber-200 hover:bg-amber-100 transition-colors shadow-sm"
                >
                  <RotateCcw className="h-3.5 w-3.5 text-amber-600" /> Repeat All Failing (&lt;50%)
                </button>
                {terminalClass && (
                  <button
                    type="button"
                    onClick={handleGraduateAllEligible}
                    className="inline-flex items-center gap-1 rounded-xl bg-purple-50 px-3 py-1.5 text-xs font-bold text-purple-800 border border-purple-200 hover:bg-purple-100 transition-colors shadow-sm"
                  >
                    <GraduationCap className="h-3.5 w-3.5 text-purple-600" /> Graduate All Eligible
                  </button>
                )}
              </div>

              {selectedRows.length > 0 && (
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-blue-700 bg-blue-50 px-2.5 py-1 rounded-lg border border-blue-200">
                    {selectedRows.length} Selected
                  </span>
                  <select
                    className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700"
                    value={bulkSectionId}
                    onChange={(e) => setBulkSectionId(e.target.value)}
                    disabled={!sharedSections.length}
                  >
                    <option value="">{sharedSections.length ? "Mass-Assign Section" : "No shared section"}</option>
                    {sharedSections.map((s) => (
                      <option key={s.id} value={s.id}>Assign Section {s.name}</option>
                    ))}
                  </select>
                  {bulkSectionId && (
                    <button
                      type="button"
                      onClick={applyBulkSection}
                      className="rounded-lg bg-blue-600 px-2.5 py-1 text-xs font-bold text-white hover:bg-blue-500"
                    >
                      Apply
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setRows((cur) => cur.map((r) => ({ ...r, selected: false })))}
                    className="text-xs font-semibold text-slate-500 hover:text-slate-800 p-1"
                  >
                    Deselect
                  </button>
                </div>
              )}
            </div>
          </div>

          {allProcessed && (
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50/80 p-4 text-xs font-semibold text-emerald-900 flex items-center gap-2.5 shadow-2xs">
              <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
              <span>All students in this section have completed their academic transition (Graduated to Alumni / Promoted). No further promotion decisions are required.</span>
            </div>
          )}

          {/* 6. UPGRADED STUDENT PROMOTION TABLE */}
          <div className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[1000px] text-left text-sm">
                <thead className="bg-slate-50 text-xs font-bold uppercase tracking-wider text-slate-600 border-b border-slate-200 whitespace-nowrap">
                  <tr>
                    <th className="px-4 py-3.5 w-10">
                      <input
                        type="checkbox"
                        checked={pageRows.length > 0 && pageRows.every((r) => r.selected)}
                        onChange={(e) => {
                          const checked = e.target.checked;
                          const ids = new Set(pageRows.map((r) => r.enrollmentId));
                          setRows((cur) => cur.map((r) => (ids.has(r.enrollmentId) && !r.blocked ? { ...r, selected: checked } : r)));
                        }}
                        className="h-4 w-4 rounded accent-blue-600"
                      />
                    </th>
                    <th className="px-3 py-3.5 w-12">#</th>
                    <th className="px-4 py-3.5 min-w-[200px]">Student Details</th>
                    <th className="px-3 py-3.5">Gender</th>
                    <th className="px-3 py-3.5">Current Class</th>
                    <th className="px-3 py-3.5 text-center">Term 1</th>
                    <th className="px-3 py-3.5 text-center">Term 2</th>
                    <th className="px-3 py-3.5 text-center">Annual Avg</th>
                    <th className="px-4 py-3.5 text-center">Result Status</th>
                    <th className="px-4 py-3.5 min-w-[220px]">Promotion Decision (Admin)</th>
                    <th className="px-3 py-3.5 min-w-[130px]">Target Section</th>
                    <th className="px-4 py-3.5 min-w-[180px]">Remarks / Note</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {pageRows.map((row, index) => {
                    const sections = sectionsFor(row);
                    const isPassing = (row.annualAverage ?? row.term2Average ?? row.term1Average) != null && (row.annualAverage ?? row.term2Average ?? row.term1Average)! >= 50;

                    return (
                      <tr key={row.enrollmentId} className="hover:bg-slate-50/60 transition-colors">
                        <td className="px-4 py-3.5">
                          <input
                            type="checkbox"
                            checked={row.selected}
                            disabled={row.blocked || !row.action}
                            onChange={(e) => updateRow(row.enrollmentId, { selected: e.target.checked })}
                            className="h-4 w-4 rounded accent-blue-600"
                          />
                        </td>
                        <td className="px-3 py-3.5 text-xs font-bold text-slate-400">
                          {(safePage - 1) * pageSize + index + 1}
                        </td>
                        <td className="px-4 py-3.5">
                          <div className="flex items-center gap-2.5">
                            <span className="grid h-8 w-8 place-items-center rounded-xl bg-slate-100 text-xs font-bold text-slate-700">
                              {row.name.slice(0, 2).toUpperCase()}
                            </span>
                            <div>
                              <Link to={`/school/students/${row.studentId}`} className="font-bold text-slate-900 hover:text-blue-600 hover:underline">
                                {row.name}
                              </Link>
                              <p className="text-[11px] font-mono text-slate-500">ID: {row.permanentId}</p>
                            </div>
                          </div>
                        </td>
                        <td className="px-3 py-3.5 text-xs font-semibold text-slate-600">
                          {row.gender}
                        </td>
                        <td className="px-3 py-3.5 text-xs font-semibold text-slate-700">
                          {row.levelLabel} · Sec {row.section}
                        </td>
                        <td className="px-3 py-3.5 text-center font-bold text-xs text-slate-700">
                          {row.term1Average != null ? (
                            <div className="inline-flex flex-col items-center">
                              <span>{percent(row.term1Average)}</span>
                              {row.term1Source === "EXTERNAL" && (
                                <span className="mt-0.5 rounded bg-indigo-50 px-1.5 py-0.2 text-[9px] font-bold text-indigo-700">External</span>
                              )}
                            </div>
                          ) : (
                            <span className="text-slate-400 font-normal italic">
                              {row.evaluationBasis === "TERM_2_ONLY" ? "Not Provided" : "—"}
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-3.5 text-center font-bold text-xs text-slate-700">
                          {row.term2Average != null ? percent(row.term2Average) : <span className="text-slate-400 font-normal italic">—</span>}
                        </td>
                        <td className="px-3 py-3.5 text-center">
                          {row.evaluationBasis === "TERM_2_ONLY" ? (
                            <span className="inline-flex rounded-full bg-indigo-50 px-2.5 py-0.5 text-[10px] font-bold text-indigo-700 border border-indigo-200">
                              Term 2 Only
                            </span>
                          ) : (row.annualAverage ?? row.term2Average ?? row.term1Average) != null ? (
                            <span className={`inline-block font-extrabold text-sm ${isPassing ? "text-emerald-700" : "text-rose-600"}`}>
                              {percent(row.annualAverage ?? row.term2Average ?? row.term1Average)}
                            </span>
                          ) : (
                            <span className="text-xs italic text-slate-400">No marks</span>
                          )}
                        </td>
                        <td className="px-4 py-3.5 text-center">
                          {statusBadge(row.status)}
                        </td>

                        {/* DECISION SELECTOR (ADMIN AUTHORITY) */}
                        <td className="px-4 py-3.5">
                          {row.enrollmentStatus === "ALUMNI" || (row.blockReason?.includes("Alumni") ?? false) ? (
                            <span className="inline-flex items-center gap-1.5 rounded-full bg-purple-50 px-3 py-1 text-xs font-bold text-purple-700 border border-purple-200">
                              <Award className="h-3.5 w-3.5 text-purple-600" />
                              <span>Graduated to Alumni</span>
                            </span>
                          ) : row.enrollmentStatus === "PROMOTED" || (row.blockReason?.includes("promoted") ?? false) ? (
                            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-700 border border-emerald-200">
                              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                              <span>Promoted</span>
                            </span>
                          ) : row.enrollmentStatus === "RETAINED" || (row.blockReason?.includes("retained") ?? false) ? (
                            <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-3 py-1 text-xs font-bold text-amber-700 border border-amber-200">
                              <span>Retained</span>
                            </span>
                          ) : (
                            <>
                              <select
                                disabled={row.blocked}
                                value={row.action}
                                onChange={(e) => {
                                  const action = e.target.value as PromotionRow["action"];
                                  updateRow(row.enrollmentId, {
                                    action,
                                    targetSectionId: defaultSection(row, action),
                                    selected: Boolean(action),
                                  });
                                }}
                                className={`w-full rounded-xl border px-3 py-1.5 text-xs font-bold transition-all ${row.action === "PROMOTE" ? "border-emerald-300 bg-emerald-50 text-emerald-800" :
                                  row.action === "RETAIN" ? "border-amber-300 bg-amber-50 text-amber-800" :
                                    row.action === "ALUMNI" ? "border-purple-300 bg-purple-50 text-purple-800" :
                                      "border-slate-200 bg-white text-slate-700"
                                  }`}
                              >
                                <option value="">Choose Outcome</option>
                                {canPromote(row) && (
                                  <option value="PROMOTE">Promote to {row.promoteLabel}</option>
                                )}
                                {!row.blocked && (
                                  <option value="RETAIN">Repeat {row.repeatLabel || row.levelLabel}</option>
                                )}
                                {canAlumni(row) && (
                                  <option value="ALUMNI">Graduate to Alumni</option>
                                )}
                              </select>
                              {row.evaluationBasis === "TERM_2_ONLY" && (row.action === "PROMOTE" || row.action === "ALUMNI") ? (
                                <input
                                  type="text"
                                  placeholder="Special Approval reason (required)..."
                                  value={row.decisionReason ?? ""}
                                  onChange={(e) => updateRow(row.enrollmentId, { decisionReason: e.target.value })}
                                  className="mt-1.5 w-full rounded-lg border border-indigo-200 bg-indigo-50/40 px-2.5 py-1 text-[11px] text-slate-800 placeholder:text-indigo-400 focus:border-indigo-500 focus:outline-none"
                                />
                              ) : null}
                            </>
                          )}
                        </td>

                        {/* TARGET SECTION SELECTOR */}
                        <td className="px-3 py-3.5">
                          {row.enrollmentStatus === "ALUMNI" || (row.blockReason?.includes("Alumni") ?? false) ? (
                            <span className="text-xs font-semibold text-purple-600">Alumni Directory</span>
                          ) : row.enrollmentStatus === "PROMOTED" || (row.blockReason?.includes("promoted") ?? false) ? (
                            <span className="text-xs font-semibold text-emerald-700">{row.destinationLabel || "Next Year"}</span>
                          ) : row.action === "ALUMNI" ? (
                            <span className="text-xs font-semibold text-purple-600">Alumni (N/A)</span>
                          ) : !row.action ? (
                            <span className="text-xs text-slate-400">—</span>
                          ) : sections.length > 0 ? (
                            <select
                              value={row.targetSectionId}
                              onChange={(e) => updateRow(row.enrollmentId, { targetSectionId: e.target.value })}
                              className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-800"
                            >
                              {sections.map((s) => (
                                <option key={s.id} value={s.id}>Section {s.name}</option>
                              ))}
                            </select>
                          ) : (
                            <span className="text-xs text-amber-700 font-semibold">No section in next year</span>
                          )}
                        </td>

                        {/* REMARKS */}
                        <td className="px-4 py-3.5 text-xs text-slate-500">
                          {row.enrollmentStatus === "ALUMNI" || (row.blockReason?.includes("Alumni") ?? false) ? (
                            <span className="text-purple-700 font-semibold inline-flex items-center gap-1">
                              <Check className="h-3 w-3" /> Graduated as Alumni
                            </span>
                          ) : row.enrollmentStatus === "PROMOTED" || (row.blockReason?.includes("promoted") ?? false) ? (
                            <span className="text-emerald-700 font-semibold inline-flex items-center gap-1">
                              <Check className="h-3 w-3" /> Promoted Successfully
                            </span>
                          ) : row.blocked ? (
                            <span className="text-rose-600 font-semibold">{row.blockReason}</span>
                          ) : row.status === "PASS" ? (
                            <span className="text-emerald-700 font-medium">
                              {row.term1Average != null && row.term2Average != null
                                ? "Eligible based on 2 terms"
                                : row.term1Average != null
                                  ? "Eligible based on Term 1 score"
                                  : "Eligible based on Term 2 score"}
                            </span>
                          ) : (
                            <span>{row.remarks || "—"}</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}

                  {!visible.length && (
                    <tr>
                      <td colSpan={10} className="px-4 py-12 text-center text-slate-500">
                        {rows.length === 0 ? "No students are enrolled in this section." : "No students match the selected filter."}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            {/* PAGINATION BAR */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 px-5 py-3 text-xs text-slate-500">
              <span>
                {visible.length > 0
                  ? `Showing ${(safePage - 1) * pageSize + 1}–${Math.min(safePage * pageSize, visible.length)} of ${visible.length} students`
                  : "Showing 0 students"}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={safePage <= 1}
                  onClick={() => setPage(safePage - 1)}
                  className="rounded-lg border border-slate-200 px-3 py-1 font-semibold disabled:opacity-40 hover:bg-slate-50"
                >
                  Previous
                </button>
                <span className="font-bold text-slate-700">{safePage} / {pageCount}</span>
                <button
                  type="button"
                  disabled={safePage >= pageCount}
                  onClick={() => setPage(safePage + 1)}
                  className="rounded-lg border border-slate-200 px-3 py-1 font-semibold disabled:opacity-40 hover:bg-slate-50"
                >
                  Next
                </button>
                <select
                  className="rounded-lg border border-slate-200 bg-white px-2 py-1 font-semibold text-slate-700"
                  value={pageSize}
                  onChange={(e) => { setPageSize(Number(e.target.value)); setPage(1); }}
                >
                  {[10, 15, 25, 50].map((s) => <option key={s} value={s}>{s} / page</option>)}
                </select>
              </div>
            </div>
          </div>

          {/* 7. BOTTOM ACTION EXECUTION BAR */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="text-xs text-slate-600">
              {allProcessed ? (
                <span className="text-emerald-700 font-semibold inline-flex items-center gap-1.5">
                  <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                  All students in this section have completed their academic transition.
                </span>
              ) : (
                <>
                  <strong className="text-slate-900">{chosen.length}</strong> students ready for execution.
                  {unprocessedRemaining > 0 && (
                    <span className="text-slate-400 ml-1">({unprocessedRemaining} students remain in current class)</span>
                  )}
                </>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                disabled={!visible.length}
                onClick={exportList}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50 shadow-sm"
              >
                <Download className="h-3.5 w-3.5" /> Export Promotion List
              </button>
              <button
                type="button"
                disabled={problems || pending || loading || !chosen.length}
                onClick={() => setConfirmOpen(true)}
                className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-6 py-2.5 text-sm font-bold text-white hover:bg-blue-500 shadow-md shadow-blue-600/25 disabled:opacity-50 transition-all"
              >
                <CheckCheck className="h-4 w-4" /> Review & Execute Promotion ({chosen.length})
              </button>
            </div>
          </div>
        </>
      )}

      {/* CONFIRMATION EXECUTION MODAL */}
      {confirmOpen && payload && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/60 p-4 backdrop-blur-sm animate-in fade-in">
          <section className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-3xl bg-white shadow-2xl border border-slate-200">
            <header className="flex items-start justify-between gap-3 border-b border-slate-100 px-6 py-5">
              <div className="flex items-start gap-3">
                <span className="grid h-11 w-11 place-items-center rounded-2xl bg-blue-50 text-blue-700 border border-blue-200">
                  <GraduationCap className="h-6 w-6 text-blue-600" />
                </span>
                <div>
                  <h3 className="text-lg font-extrabold text-slate-900">Execute Academic Promotion</h3>
                  <p className="text-xs text-slate-500">
                    {payload.scope.schoolName} · {payload.scope.levelLabel} Section {payload.scope.section} ({payload.scope.fromYear} → {toYear?.name ?? "Alumni"})
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setConfirmOpen(false)}
                className="rounded-xl p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </header>

            <div className="overflow-y-auto px-6 py-5 space-y-4">
              <p className="text-sm text-slate-600 leading-relaxed">
                You are about to advance <strong>{chosen.length} students</strong>. Their new enrollments will be created in the selected destination sections, and completion records will be archived in Promotion History.
              </p>

              <div className="grid gap-3 sm:grid-cols-3">
                <div className="rounded-2xl border border-emerald-100 bg-emerald-50 p-4">
                  <p className="text-xs font-bold uppercase text-emerald-800">Advancing / Promoted</p>
                  <p className="text-2xl font-black text-emerald-950 mt-1">{chosen.filter((r) => r.action === "PROMOTE").length}</p>
                </div>
                <div className="rounded-2xl border border-amber-100 bg-amber-50 p-4">
                  <p className="text-xs font-bold uppercase text-amber-800">Repeating Class</p>
                  <p className="text-2xl font-black text-amber-950 mt-1">{chosen.filter((r) => r.action === "RETAIN").length}</p>
                </div>
                <div className="rounded-2xl border border-purple-100 bg-purple-50 p-4">
                  <p className="text-xs font-bold uppercase text-purple-800">Graduating to Alumni</p>
                  <p className="text-2xl font-black text-purple-950 mt-1">{chosen.filter((r) => r.action === "ALUMNI").length}</p>
                </div>
              </div>

              <div className="overflow-hidden rounded-2xl border border-slate-200">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 uppercase tracking-wider text-slate-500 font-bold border-b border-slate-200">
                    <tr>
                      <th className="px-3 py-2.5">#</th>
                      <th className="px-3 py-2.5">Student</th>
                      <th className="px-3 py-2.5">Current Class</th>
                      <th className="px-3 py-2.5">Outcome Action</th>
                      <th className="px-3 py-2.5">Destination</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {chosen.map((r, i) => {
                      const place = destinationPlace(r, toYear?.name ?? fromYear?.name ?? "Year");
                      return (
                        <tr key={r.enrollmentId} className="hover:bg-slate-50/50">
                          <td className="px-3 py-2 text-slate-400 font-bold">{i + 1}</td>
                          <td className="px-3 py-2 font-bold text-slate-900">{r.name}</td>
                          <td className="px-3 py-2 text-slate-600">{r.levelLabel} · Sec {r.section}</td>
                          <td className="px-3 py-2">
                            <span className={`rounded-full px-2 py-0.5 font-bold ${place.tone}`}>{place.label}</span>
                          </td>
                          <td className="px-3 py-2 text-slate-600">{place.detail}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 px-6 py-4 bg-slate-50">
              <p className="text-xs text-slate-500">Review carefully. This writes permanent promotion decisions to the database.</p>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmOpen(false)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-bold text-slate-700 hover:bg-white"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={pending || !chosen.length}
                  onClick={() => void confirmPromotion()}
                  className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-5 py-2 text-sm font-bold text-white hover:bg-blue-500 shadow-md shadow-blue-600/25 disabled:opacity-50"
                >
                  {pending ? "Executing Promotion..." : "Confirm & Execute Promotion"}
                </button>
              </div>
            </footer>
          </section>
        </div>
      )}

      {/* 9. PROMOTION SUCCESS CONFIRMATION MODAL */}
      {successModal && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/60 p-4 backdrop-blur-xs animate-in fade-in">
          <div className="w-full max-w-md rounded-3xl bg-white p-6 shadow-xl border border-slate-200 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="grid h-12 w-12 place-items-center rounded-2xl bg-emerald-50 text-emerald-600 border border-emerald-100">
                  <CheckCircle2 className="h-6 w-6 text-emerald-600" />
                </div>
                <div>
                  <h3 className="font-bold text-slate-900 text-lg">Promotion Completed</h3>
                  <p className="text-xs text-slate-500">Student academic transition processed successfully</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSuccessModal(null)}
                className="rounded-xl p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 transition cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="grid grid-cols-3 gap-2 rounded-2xl bg-slate-50 p-3.5 border border-slate-100 text-center">
              <div className="p-2">
                <span className="text-[11px] text-slate-500 font-medium block">Promoted</span>
                <span className="text-lg font-black text-emerald-700">{successModal.promoted}</span>
              </div>
              <div className="p-2 border-x border-slate-200">
                <span className="text-[11px] text-slate-500 font-medium block">Alumni</span>
                <span className="text-lg font-black text-purple-700">{successModal.alumni}</span>
              </div>
              <div className="p-2">
                <span className="text-[11px] text-slate-500 font-medium block">Retained</span>
                <span className="text-lg font-black text-amber-700">{successModal.repeated}</span>
              </div>
            </div>

            <p className="text-xs text-slate-600 text-center">
              New enrollments and alumni completion records have been updated in the database.
            </p>

            <button
              type="button"
              onClick={() => setSuccessModal(null)}
              className="w-full rounded-xl bg-slate-900 hover:bg-slate-800 text-white py-2.5 text-xs font-bold transition shadow-xs cursor-pointer"
            >
              Done
            </button>
          </div>
        </div>
      )}
    </div>
  );
}


function Metric({ label, value, detail, tone }: { label: string; value: number; detail: string; tone: string }) {
  return (
    <article className={`rounded-2xl border border-slate-200 p-4 shadow-sm ${tone}`}>
      <p className="text-xs font-medium uppercase tracking-wide">{label}</p>
      <p className="mt-2 text-3xl font-semibold">{value}</p>
      {detail ? <p className="mt-1 text-xs">{detail}</p> : null}
    </article>
  );
}

type HistoryRow = {
  id: string;
  permanentId: string;
  name: string;
  fromYear: string;
  fromClass: string;
  toYear: string;
  toClass: string;
  outcome: string;
  status: string;
  processedBy: string;
  processedAt: string;
};

export function PromotionHistoryPage() {
  const [rows, setRows] = useState<HistoryRow[]>([]);
  const [query, setQuery] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    api<HistoryRow[]>(`/api/v1/promotions/history?q=${encodeURIComponent(query)}`)
      .then(setRows)
      .catch((caught: unknown) => setError(caught instanceof Error ? caught.message : "Could not load history."));
  }, [query]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-semibold text-slate-950">Promotion History</h2>
          <p className="mt-1 text-sm text-slate-500">Completed section promotions. These records are not overwritten.</p>
        </div>
        <Link to="/school/promotion" className="text-sm font-medium text-blue-700">Back to promotion</Link>
      </div>
      <input className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm sm:max-w-xs" placeholder="Search student or outcome" value={query} onChange={(event) => setQuery(event.target.value)} />
      <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
        <table className="w-full min-w-[860px] text-left text-sm">
          <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
            <tr>{["Student", "From", "To", "Outcome", "Status", "Processed by", "Date"].map((heading) => <th key={heading} className="px-3 py-3 font-medium">{heading}</th>)}</tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id} className="border-t border-slate-100">
                <td className="px-3 py-3"><span className="block font-medium text-slate-900">{row.name}</span><span className="text-xs text-slate-500">{row.permanentId}</span></td>
                <td className="px-3 py-3">{row.fromClass}<span className="block text-xs text-slate-500">{row.fromYear}</span></td>
                <td className="px-3 py-3">{row.toClass}<span className="block text-xs text-slate-500">{row.toYear}</span></td>
                <td className="px-3 py-3">{row.outcome}</td>
                <td className="px-3 py-3">{row.status}</td>
                <td className="px-3 py-3">{row.processedBy}</td>
                <td className="px-3 py-3">{new Date(row.processedAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {!rows.length ? <p className="px-4 py-8 text-center text-sm text-slate-500">No promotion history yet.</p> : null}
      </div>
      {error ? <p className="text-sm text-rose-600">{error}</p> : null}
    </div>
  );
}

type AlumniRow = {
  id: string;
  studentId: string;
  permanentId: string;
  secondaryPermanentId: string | null;
  name: string;
  gender: string;
  schoolName: string;
  stage: string;
  fromLevel: string;
  sectionName: string;
  yearName: string;
  term1Average: number | null;
  term2Average: number | null;
  combinedAverage: number | null;
  status: string;
  transferStatus: string;
  transferSchool: string | null;
  transferDate: string | null;
  transferReason: string | null;
  photoUrl: string | null;
  rollNumber: number | null;
  reason: string;
  completedAt: string;
  nextStage: string | null;
};

type AcademicHistoryRow = {
  id: string;
  yearName: string;
  schoolName: string;
  sameSchool: boolean;
  open: boolean;
  stage: string;
  level: string;
  section: string;
  status: string;
  startedOn: string | null;
  completedOn: string | null;
  attendance: { present: number; absent: number; late: number; excused: number; total: number } | null;
};

type AlumniProfile = {
  studentId: string;
  permanentId: string;
  secondaryPermanentId: string | null;
  viewer: "source" | "destination" | "home";
  caseStatus: string;
  continuation: string;
  name: string;
  firstName: string;
  fatherName: string;
  grandfatherName: string;
  motherName?: string | null;
  phone: string | null;
  email?: string | null;
  hasLogin?: boolean;
  nationalId: string | null;
  nationality?: string | null;
  placeOfBirth?: string | null;
  address?: string | null;
  emergencyContactName?: string | null;
  emergencyContactPhone?: string | null;
  staffNotes?: string | null;
  dateOfBirth: string;
  photoUrl: string | null;
  startedAt: string | null;
  rollNumber: number | null;
  gender: string;
  status: string;
  guardians: Array<{ relationship: string; id: string; publicId: string; name: string; phone: string; email: string | null }>;
  attendance: { present: number; absent: number; late: number; excused: number; total: number };
  fees: { count: number; amount: number; paid: number; balance: number };
  conduct?: {
    total: number;
    positive: number;
    incidents: number;
    openCount: number;
    finesAmount: number;
    finesPaid: number;
    finesBalance: number;
  };
  transfer: { status: string; school: string; date: string; reason: string | null } | null;
  currentStatus: string;
  current: { schoolName: string; stage: string; level: string; section: string; yearName: string } | null;
  records: Array<{ id: string; schoolName: string; stage: string; fromLevel: string; yearName: string; yearStart: string; reason: string; completedAt: string; graduated: boolean; owned?: boolean }>;
  history: AcademicHistoryRow[];
  results: Array<{ yearName: string; term: string; subject: string; marks: number | null; maxMarks: number; absent: boolean }>;
  documents: Array<{ id: string; kind: string; title: string; status: string; createdAt: string }>;
};

function cleanSubjectName(name: string): string {
  const slashIdx = name.indexOf("/");
  if (slashIdx > 0) {
    return name.slice(0, slashIdx).trim();
  }
  return name.trim();
}

function studentAge(dateOfBirth: string | null | undefined) {
  if (!dateOfBirth) return "—";
  const born = new Date(dateOfBirth);
  if (Number.isNaN(born.getTime())) return "—";
  const today = new Date();
  let age = today.getFullYear() - born.getFullYear();
  const month = today.getMonth() - born.getMonth();
  if (month < 0 || (month === 0 && today.getDate() < born.getDate())) age -= 1;
  return age >= 0 ? `${age}` : "—";
}

function subjectAverages(results: Array<{ subject: string; marks: number | null; maxMarks: number; absent: boolean }>) {
  const totals = new Map<string, { obtained: number; possible: number }>();
  for (const row of results) {
    if (row.absent || row.marks == null) continue;
    const max = row.maxMarks > 0 ? row.maxMarks : 100;
    const bucket = totals.get(row.subject) ?? { obtained: 0, possible: 0 };
    bucket.obtained += row.marks;
    bucket.possible += max;
    totals.set(row.subject, bucket);
  }
  return [...totals.entries()].map(([name, value]) => ({ name, average: Math.round((value.obtained / value.possible) * 1000) / 10 }));
}

function journeyResult(level: string, status: string) {
  if (status === "Enrolled") return "Currently Studying";
  if (level === "Class 8" || level === "Form 4") return "Passed";
  if (status === "Completed") return "Promoted";
  return status;
}

function termAverage(results: Array<{ term: string; marks: number | null; maxMarks: number; absent: boolean }>, term: string | null) {
  const rows = results.filter((row) => (term ? row.term === term : true) && !row.absent && row.marks != null);
  const possible = rows.reduce((sum, row) => sum + (row.maxMarks > 0 ? row.maxMarks : 100), 0);
  if (!possible) return "Incomplete";
  const obtained = rows.reduce((sum, row) => sum + (row.marks ?? 0), 0);
  return `${Math.round((obtained / possible) * 1000) / 10}%`;
}

function formatDate(value: string | null | undefined) {
  if (!value) return "—";
  return new Date(value).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

function initials(name: string) {
  return name.split(" ").filter(Boolean).slice(0, 2).map((part) => part[0]?.toUpperCase() ?? "").join("");
}

function documentKind(kind: string) {
  return kind.toLowerCase().split("_").map((part) => part.charAt(0).toUpperCase() + part.slice(1)).join(" ");
}

type FormSchool = { id: string; name: string; sameSchool: boolean; years: Array<{ id: string; name: string; startDate: string; sections: Array<{ id: string; name: string }> }> };

function formChoicesFor(schools: FormSchool[], completedStart: string) {
  const cutoff = completedStart.slice(0, 10);
  return schools
    .map((school) => ({
      ...school,
      years: school.years.filter((year) => year.sections.length && (!cutoff || year.startDate > cutoff)).sort((a, b) => a.startDate.localeCompare(b.startDate)),
    }))
    .filter((school) => school.years.length)
    .sort((a, b) => a.years[0].startDate.localeCompare(b.years[0].startDate) || a.name.localeCompare(b.name));
}

function historyClass(status: string) {
  if (status === "Rejected") return "bg-rose-50 text-rose-700";
  if (status === "In the queue" || status === "Transferred") return "bg-amber-50 text-amber-700";
  if (status === "Enrolled") return "bg-blue-50 text-blue-700";
  return "bg-emerald-50 text-emerald-700";
}

export function AlumniPage() {
  const [rows, setRows] = useState<AlumniRow[]>([]);
  const [query, setQuery] = useState("");
  const [stage, setStage] = useState("");
  const [yearFilter, setYearFilter] = useState("");
  const [classFilter, setClassFilter] = useState("");
  const [sectionFilter, setSectionFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [picked, setPicked] = useState<string[]>([]);
  const [transferOpen, setTransferOpen] = useState(false);
  const [schools, setSchools] = useState<FormSchool[]>([]);
  const [destSchoolId, setDestSchoolId] = useState("");
  const [sending, setSending] = useState(false);
  const [notice, setNotice] = useState("");
  const [schoolType, setSchoolType] = useState<"PRIMARY_ONLY" | "SECONDARY_ONLY" | "PRIMARY_AND_SECONDARY" | "">("");
  const [error, setError] = useState("");

  useEffect(() => {
    api<AlumniRow[]>("/api/v1/alumni")
      .then(setRows)
      .catch((caught: unknown) => setError(caught instanceof Error ? caught.message : "Could not load alumni."));
    api<{ schoolType: "PRIMARY_ONLY" | "SECONDARY_ONLY" | "PRIMARY_AND_SECONDARY" }>("/api/v1/promotion/options")
      .then((data) => setSchoolType(data.schoolType))
      .catch(() => setSchoolType(""));
  }, []);

  useEffect(() => {
    if (!transferOpen) return;
    api<FormSchool[]>("/api/v1/alumni-form-1-options").then(setSchools).catch(() => setSchools([]));
  }, [transferOpen]);

  function resetTransfer() {
    setPicked([]);
    setTransferOpen(false);
  }

  async function sendAlumni() {
    if (!destSchoolId || !picked.length) return;
    setSending(true);
    setError("");
    setNotice("");
    try {
      for (const studentId of picked) {
        await api(`/api/v1/alumni/${studentId}/enroll-form-1`, { method: "POST", body: JSON.stringify({ toSchoolId: destSchoolId }) });
      }
      const count = picked.length;
      setNotice(count === 1
        ? "Request sent. The other school opens the student, checks the history, and chooses the section. A new ID and roll are created only after they accept."
        : `Request sent for ${count} alumni. The other school reviews each student and chooses the section. A new ID and roll are created only after they accept.`);
      resetTransfer();
      setRows(await api<AlumniRow[]>("/api/v1/alumni"));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not send the alumni transfer.");
      setRows(await api<AlumniRow[]>("/api/v1/alumni").catch(() => rows));
    } finally {
      setSending(false);
    }
  }

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return rows.filter((row) => {
      const allowedStage = schoolType === "PRIMARY_ONLY" ? row.stage === "Primary" : schoolType === "SECONDARY_ONLY" ? row.stage === "Secondary" : true;
      const matchesSearch = !needle || `${row.name} ${row.permanentId} ${row.schoolName}`.toLowerCase().includes(needle);
      return allowedStage && matchesSearch && (!stage || row.stage === stage) && (!yearFilter || row.yearName === yearFilter) && (!classFilter || row.fromLevel === classFilter) && (!sectionFilter || row.sectionName === sectionFilter) && (!statusFilter || row.status === statusFilter);
    }).sort((a, b) => a.fromLevel.localeCompare(b.fromLevel) || a.sectionName.localeCompare(b.sectionName) || a.name.localeCompare(b.name));
  }, [rows, query, stage, yearFilter, classFilter, sectionFilter, statusFilter, schoolType]);
  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, pageCount);
  const pageRows = filtered.slice((safePage - 1) * pageSize, safePage * pageSize);
  const yearOptions = [...new Set(rows.map((row) => row.yearName).filter(Boolean))];
  const classOptions = [...new Set(rows.filter((row) => schoolType === "PRIMARY_ONLY" ? row.stage === "Primary" : schoolType === "SECONDARY_ONLY" ? row.stage === "Secondary" : true).map((row) => row.fromLevel).filter(Boolean))];
  const sectionOptions = [...new Set(rows.filter((row) => !yearFilter || row.yearName === yearFilter).map((row) => row.sectionName).filter((name) => name && name !== "—"))];
  const sectionReady = Boolean(yearFilter && sectionFilter);
  const transferable = filtered.filter((row) => row.fromLevel === "Class 8" && row.transferStatus !== "Transferred" && row.transferStatus !== "Pending");
  const form4Only = sectionReady && filtered.length > 0 && filtered.every((row) => row.fromLevel === "Form 4");
  const allPicked = transferable.length > 0 && transferable.every((row) => picked.includes(row.studentId));
  const destinationSchools = useMemo(() => formChoicesFor(schools, ""), [schools]);
  useEffect(() => {
    if (destinationSchools.some((school) => school.id === destSchoolId)) return;
    setDestSchoolId(destinationSchools[0]?.id ?? "");
  }, [destinationSchools, destSchoolId]);
  const totalStudents = new Set(rows.map((row) => row.studentId)).size;
  const offersPrimary = schoolType ? schoolType !== "SECONDARY_ONLY" : rows.some((row) => row.stage === "Primary");
  const offersSecondary = schoolType ? schoolType !== "PRIMARY_ONLY" : rows.some((row) => row.stage === "Secondary");
  const stageOptions = [offersPrimary ? "Primary" : "", offersSecondary ? "Secondary" : ""].filter(Boolean);
  useEffect(() => {
    if (schoolType === "PRIMARY_ONLY" && stage === "Secondary") setStage("");
    if (schoolType === "SECONDARY_ONLY" && stage === "Primary") setStage("");
  }, [schoolType, stage]);
  const primaryGraduates = new Set(rows.filter((row) => row.stage === "Primary").map((row) => row.studentId)).size;
  const secondaryGraduates = new Set(rows.filter((row) => row.fromLevel === "Form 4").map((row) => row.studentId)).size;

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-blue-600 text-white"><GraduationCap className="h-5 w-5" /></span>
        <div>
          <h2 className="text-2xl font-semibold text-slate-950">Alumni</h2>
          <p className="mt-1 text-sm text-slate-500">Choose a year and section. The students in that section appear here. Then choose Transfer alumni student and the destination school.</p>
        </div>
      </div>
      <div className={`grid gap-3 ${offersPrimary && offersSecondary ? "md:grid-cols-3" : "md:grid-cols-2"}`}>
        <article className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-blue-50 text-blue-700"><Users className="h-5 w-5" /></span>
          <div><p className="text-sm text-slate-500">Total Alumni</p><p className="text-2xl font-semibold text-slate-950">{totalStudents}</p><p className="text-xs text-slate-400">All recorded completions</p></div>
        </article>
        {offersPrimary ? (
          <article className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-700"><GraduationCap className="h-5 w-5" /></span>
            <div><p className="text-sm text-slate-500">Primary Graduates</p><p className="text-2xl font-semibold text-slate-950">{primaryGraduates}</p><p className="text-xs text-slate-400">Completed Class 8</p></div>
          </article>
        ) : null}
        {offersSecondary ? (
          <article className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-blue-50 text-blue-700"><GraduationCap className="h-5 w-5" /></span>
            <div><p className="text-sm text-slate-500">Secondary Graduates</p><p className="text-2xl font-semibold text-slate-950">{secondaryGraduates}</p><p className="text-xs text-slate-400">Completed Form 4</p></div>
          </article>
        ) : null}
      </div>
      <div className="grid gap-2 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm md:grid-cols-2 xl:grid-cols-4">
        <select className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm" value={yearFilter} onChange={(event) => { setYearFilter(event.target.value); setPage(1); resetTransfer(); }}>
          <option value="">All years</option>
          {yearOptions.map((item) => <option key={item} value={item}>{item}</option>)}
        </select>
        {stageOptions.length > 1 ? (
          <select className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm" value={stage} onChange={(event) => { setStage(event.target.value); setPage(1); resetTransfer(); }}>
            <option value="">All stages</option>
            {stageOptions.map((item) => <option key={item} value={item}>{item}</option>)}
          </select>
        ) : null}
        <select className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm" value={classFilter} onChange={(event) => { setClassFilter(event.target.value); setPage(1); resetTransfer(); }}>
          <option value="">{schoolType === "SECONDARY_ONLY" ? "All forms" : schoolType === "PRIMARY_ONLY" ? "All classes" : "All classes/forms"}</option>
          {classOptions.map((item) => <option key={item} value={item}>{item}</option>)}
        </select>
        <select className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm" value={sectionFilter} onChange={(event) => { setSectionFilter(event.target.value); setPage(1); resetTransfer(); }}>
          <option value="">All sections</option>
          {sectionOptions.map((item) => <option key={item} value={item}>{item}</option>)}
        </select>
        <select className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm" value={statusFilter} onChange={(event) => { setStatusFilter(event.target.value); setPage(1); }}>
          <option value="">All statuses</option>
          <option value="Graduated">Graduated</option>
        </select>
        <input className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm" placeholder="Search by name, ID, or school" value={query} onChange={(event) => { setQuery(event.target.value); setPage(1); }} />
      </div>
      <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
        <table className="w-full min-w-[980px] text-left text-sm">
          <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
            <tr>
              {sectionReady ? <th className="px-3 py-3"><input type="checkbox" aria-label="Select every alumni student in this section" className="h-4 w-4 accent-blue-600" checked={allPicked} disabled={!transferable.length} onChange={() => setPicked(allPicked ? [] : transferable.map((row) => row.studentId))} /></th> : null}
              {["#", "Student", "Completed", "Section", "Term 1", "Term 2", "Average", "Status", ""].map((heading) => <th key={heading || "action"} className="px-3 py-3 font-medium">{heading}</th>)}
            </tr>
          </thead>
          <tbody>
            {pageRows.map((row, index) => {
              const showSection = index === 0 || pageRows[index - 1]?.sectionName !== row.sectionName || pageRows[index - 1]?.fromLevel !== row.fromLevel;
              const canTransfer = transferable.some((item) => item.studentId === row.studentId);
              const selected = picked.includes(row.studentId);
              return (
                <Fragment key={row.id}>
                  {showSection ? <tr key={`${row.sectionName}-${row.fromLevel}-head`} className="border-t border-slate-200 bg-slate-50"><td className="px-3 py-2 text-xs font-semibold uppercase tracking-wide text-slate-500" colSpan={sectionReady ? 10 : 9}>{row.fromLevel} · Section {row.sectionName}</td></tr> : null}
                  <tr key={row.id} className={`border-t border-slate-100 hover:bg-slate-50 ${selected ? "bg-blue-50/60" : ""}`}>
                    {sectionReady ? <td className="px-3 py-3">{canTransfer ? <input type="checkbox" aria-label={`Select ${row.name}`} className="h-4 w-4 accent-blue-600" checked={selected} onChange={() => setPicked((current) => selected ? current.filter((id) => id !== row.studentId) : [...current, row.studentId])} /> : null}</td> : null}
                    <td className="px-3 py-3 text-slate-400">{(safePage - 1) * pageSize + index + 1}</td>
                    <td className="px-3 py-3">
                      <div className="flex items-center gap-3">
                        <span className="grid h-9 w-9 place-items-center rounded-full bg-blue-600 text-xs font-semibold text-white">{initials(row.name)}</span>
                        <span>
                          <span className="block font-semibold text-slate-900">{row.name}</span>
                          <span className="text-xs text-slate-500">{row.permanentId}{row.secondaryPermanentId ? ` · ${row.secondaryPermanentId}` : ""}</span>
                        </span>
                      </div>
                    </td>
                    <td className="px-3 py-3 font-semibold text-slate-900">{row.fromLevel}</td>
                    <td className="px-3 py-3 font-medium text-slate-800">Section {row.sectionName}</td>
                    <td className="px-3 py-3">{row.term1Average == null ? "Incomplete" : `${row.term1Average}%`}</td>
                    <td className="px-3 py-3">{row.term2Average == null ? "Incomplete" : `${row.term2Average}%`}</td>
                    <td className="px-3 py-3 font-semibold">{row.combinedAverage == null ? "—" : `${row.combinedAverage}%`}</td>
                    <td className="px-3 py-3">
                      <span className={`rounded-full px-2 py-1 text-xs font-semibold ${row.transferStatus === "Transferred" ? "bg-blue-50 text-blue-700" : row.transferStatus === "Pending" ? "bg-amber-50 text-amber-700" : row.transferStatus === "Rejected" ? "bg-rose-50 text-rose-700" : "bg-slate-100 text-slate-600"}`}>{row.transferStatus === "Transferred" ? "Enrolled" : row.transferStatus === "Pending" ? "In the queue" : row.transferStatus}</span>
                      {row.transferStatus === "Transferred" && row.transferSchool ? <span className="mt-1 block text-xs text-slate-500">{row.transferSchool}{row.transferDate ? ` · ${formatDate(row.transferDate)}` : ""}</span> : row.transferStatus === "Rejected" && row.transferReason ? <span className="mt-1 block text-xs text-slate-500">{row.transferReason}</span> : null}
                    </td>
                    <td className="px-3 py-3"><Link className="rounded-lg bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-700" to={`/school/alumni/${row.studentId}`}>View</Link></td>
                  </tr>
                </Fragment>
              );
            })}
          </tbody>
        </table>
        {!filtered.length ? <p className="px-4 py-8 text-center text-sm text-slate-500">No alumni records yet.</p> : null}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 px-4 py-3 text-sm text-slate-500">
          <span>{filtered.length ? `Showing ${(safePage - 1) * pageSize + 1}–${Math.min(safePage * pageSize, filtered.length)} of ${filtered.length} alumni` : "Showing 0 alumni"}</span>
          <div className="flex items-center gap-2">
            <button type="button" className="rounded-lg border border-slate-200 px-2 py-1 disabled:opacity-40" disabled={safePage <= 1} onClick={() => setPage(safePage - 1)}>Previous</button>
            <span>{safePage} / {pageCount}</span>
            <button type="button" className="rounded-lg border border-slate-200 px-2 py-1 disabled:opacity-40" disabled={safePage >= pageCount} onClick={() => setPage(safePage + 1)}>Next</button>
            <select className="rounded-lg border border-slate-200 px-2 py-1" value={pageSize} onChange={(event) => { setPageSize(Number(event.target.value)); setPage(1); }}>
              {[10, 25, 50].map((size) => <option key={size} value={size}>{size} / page</option>)}
            </select>
          </div>
        </div>
      </div>
      {notice ? <p className="rounded-xl bg-blue-50 px-4 py-3 text-sm text-blue-700">{notice}</p> : null}
      {error ? <p className="text-sm text-rose-600">{error}</p> : null}
      {sectionReady ? (
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          {form4Only || schoolType === "SECONDARY_ONLY" ? (
            <p className="text-sm text-slate-600">Form 4 alumni stay alumni. There is no Form 5, so this section is not sent to another school from here.</p>
          ) : (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="font-semibold text-slate-950">Transfer alumni student</h3>
                  <p className="mt-1 text-sm text-slate-500">{transferable.length ? `${picked.length} of ${transferable.length} Class 8 alumni selected. Choose one student, several, or the whole section.` : "Every Class 8 student in this section already has a transfer, or none are waiting here."}</p>
                </div>
                <button type="button" className="rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-40" disabled={!picked.length} onClick={() => setTransferOpen(true)}>Transfer alumni student</button>
              </div>
              {transferOpen ? (
                <div className="rounded-xl border border-blue-100 bg-blue-50/50 p-4">
                  <label className="block text-sm font-medium text-slate-700">Destination school
                    <select className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5" value={destSchoolId} onChange={(event) => setDestSchoolId(event.target.value)}>
                      {destinationSchools.map((school) => <option key={school.id} value={school.id}>{school.name}</option>)}
                    </select>
                  </label>
                  <p className="mt-2 text-sm text-slate-500">The other school opens the student, checks the history, and chooses the Form 1 section. A new ID and roll are created only after they accept.</p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <button type="button" className="rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-40" disabled={sending || !destSchoolId} onClick={() => void sendAlumni()}>{sending ? "Sending..." : picked.length === 1 ? "Send this student" : `Send ${picked.length} students`}</button>
                    <button type="button" className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700" onClick={() => setTransferOpen(false)}>Close</button>
                  </div>
                </div>
              ) : null}
            </div>
          )}
        </section>
      ) : (
        <p className="rounded-2xl border border-slate-200 bg-white px-5 py-4 text-sm text-slate-500 shadow-sm">To transfer alumni, choose the year and the section. The list appears, then Transfer alumni student, then the destination school.</p>
      )}
    </div>
  );
}

export function AlumniProfilePage() {
  const { studentId } = useParams();
  const location = useLocation();
  const isSuperAdminRoute = location.pathname.startsWith("/superadmin");
  const [editing, setEditing] = useState(false);
  const [editError, setEditError] = useState("");
  const [editForm, setEditForm] = useState({
    firstName: "",
    fatherName: "",
    grandfatherName: "",
    motherName: "",
    phone: "",
    email: "",
    nationalId: "",
    nationality: "",
    placeOfBirth: "",
    address: "",
    emergencyContactName: "",
    emergencyContactPhone: "",
    notes: "",
    gender: "MALE",
    dateOfBirth: "",
  });
  const [profile, setProfile] = useState<AlumniProfile | null>(null);
  const [selectedRecordId, setSelectedRecordId] = useState("");
  const [tab, setTab] = useState<"overview" | "history" | "parents" | "documents">("overview");
  const [formSchools, setFormSchools] = useState<FormSchool[]>([]);
  const [toSchoolId, setToSchoolId] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  // Photo viewer & upload
  const [viewImage, setViewImage] = useState<string | null>(null);
  const [photoBusy, setPhotoBusy] = useState(false);
  const photoInputRef = useRef<HTMLInputElement>(null);

  // Login reset & password link dialog
  const [inviteLink, setInviteLink] = useState<{ url: string; email?: string } | null>(null);
  const [resettingLogin, setResettingLogin] = useState(false);

  // Link Parent state
  const [linkGuardianOpen, setLinkGuardianOpen] = useState(false);
  const [guardianQuery, setGuardianQuery] = useState("");
  const [guardianHits, setGuardianHits] = useState<Array<{ id: string; publicId: string; firstName: string; lastName: string; phone: string; email: string | null }>>([]);
  const [selectedGuardianId, setSelectedGuardianId] = useState("");
  const [guardianRelationship, setGuardianRelationship] = useState<"FATHER" | "MOTHER" | "GUARDIAN">("GUARDIAN");
  const [linkingGuardian, setLinkingGuardian] = useState(false);

  useEffect(() => {
    if (!studentId) return;
    loadAlumniProfile();
    api<FormSchool[]>("/api/v1/alumni-form-1-options").then(setFormSchools).catch(() => setFormSchools([]));
  }, [studentId]);

  async function loadAlumniProfile() {
    if (!studentId) return;
    try {
      const data = await api<AlumniProfile>(`/api/v1/alumni/${studentId}`);
      setProfile(data);
      setSelectedRecordId(data.records[0]?.id ?? "");
      setEditForm({
        firstName: data.firstName,
        fatherName: data.fatherName,
        grandfatherName: data.grandfatherName,
        motherName: data.motherName ?? "",
        phone: data.phone ?? "",
        email: data.email ?? "",
        nationalId: data.nationalId ?? "",
        nationality: data.nationality ?? "",
        placeOfBirth: data.placeOfBirth ?? "",
        address: data.address ?? "",
        emergencyContactName: data.emergencyContactName ?? "",
        emergencyContactPhone: data.emergencyContactPhone ?? "",
        notes: data.staffNotes ?? "",
        gender: data.gender === "Female" ? "FEMALE" : "MALE",
        dateOfBirth: data.dateOfBirth ? data.dateOfBirth.slice(0, 10) : "",
      });
    } catch (caught: unknown) {
      setError(caught instanceof Error ? caught.message : "Could not open the alumni profile.");
    }
  }

  // Live parent search
  useEffect(() => {
    if (!linkGuardianOpen) return;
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
  }, [guardianQuery, linkGuardianOpen]);

  async function handlePhotoUpload(file: File) {
    if (!profile) return;
    setPhotoBusy(true);
    setError("");
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch(`/api/v1/students/${profile.studentId}/photo`, {
        method: "POST",
        body: fd,
        credentials: "include",
      });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.message || "Could not upload photo.");
      }
      setMessage("Student photo updated successfully.");
      await loadAlumniProfile();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not upload photo.");
    } finally {
      setPhotoBusy(false);
    }
  }

  async function handleResetLogin() {
    if (!profile) return;
    setResettingLogin(true);
    setError("");
    setMessage("");
    try {
      const res = await api<{ setPasswordPath: string; kind: string }>(`/api/v1/students/${profile.studentId}/access`, {
        method: "POST",
        body: JSON.stringify({ email: profile.email || undefined }),
      });
      setInviteLink({ url: res.setPasswordPath, email: profile.email || undefined });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not generate login link.");
    } finally {
      setResettingLogin(false);
    }
  }

  async function handleSaveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!profile) return;
    setError("");
    setEditError("");
    try {
      await api(`/api/v1/students/${profile.studentId}`, {
        method: "PATCH",
        body: JSON.stringify(editForm),
      });
      setEditing(false);
      setMessage("Student information updated successfully.");
      await loadAlumniProfile();
    } catch (caught) {
      const msg = caught instanceof Error ? caught.message : "Could not update student details.";
      setEditError(msg);
      setError(msg);
    }
  }

  async function handleLinkGuardian(e: React.FormEvent) {
    e.preventDefault();
    if (!profile || !selectedGuardianId) return;
    setLinkingGuardian(true);
    setError("");
    try {
      await api(`/api/v1/students/${profile.studentId}/guardians`, {
        method: "POST",
        body: JSON.stringify({ guardianId: selectedGuardianId, relationship: guardianRelationship }),
      });
      setMessage("Parent linked to alumni student successfully.");
      setLinkGuardianOpen(false);
      setSelectedGuardianId("");
      setGuardianQuery("");
      await loadAlumniProfile();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not link parent.");
    } finally {
      setLinkingGuardian(false);
    }
  }

  async function handleRemoveGuardian(guardianId: string, guardianName: string) {
    if (!confirm(`Are you sure you want to remove ${guardianName} as a parent for this student?`)) return;
    if (!profile) return;
    setError("");
    try {
      await api(`/api/v1/students/${profile.studentId}/guardians/${guardianId}`, { method: "DELETE" });
      setMessage("Parent removed from student.");
      await loadAlumniProfile();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not remove parent.");
    }
  }

  const completedStart = profile?.records.find((row) => row.owned !== false && row.fromLevel === "Class 8")?.yearStart
    ?? profile?.records.find((row) => row.fromLevel === "Class 8")?.yearStart
    ?? "";
  const formChoices = useMemo(() => formChoicesFor(formSchools, completedStart), [formSchools, completedStart]);

  useEffect(() => {
    if (!profile) return;
    if (formChoices.some((item) => item.id === toSchoolId)) return;
    setToSchoolId(formChoices[0]?.id ?? "");
  }, [profile, formChoices, toSchoolId]);

  const selectedRecord = profile?.records.find((record) => record.id === selectedRecordId) ?? profile?.records[0];
  const attendanceRows = profile?.history.filter((row) => row.open && row.attendance) ?? [];

  async function continueForm1(id: string) {
    setError("");
    try {
      await api(`/api/v1/alumni/${id}/enroll-form-1`, { method: "POST", body: JSON.stringify({ toSchoolId }) });
      setMessage("Request sent. The other school opens the student, checks the history, and chooses the section. A new ID and roll are created only after they accept.");
      await loadAlumniProfile();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not enroll into Form 1.");
    }
  }

  if (!profile) {
    if (error) {
      return (
        <div className="mx-auto max-w-lg p-6 sm:p-10 text-center animate-in fade-in">
          <div className="rounded-3xl border border-rose-200 bg-white p-8 shadow-sm">
            <div className="mx-auto mb-4 grid h-14 w-14 place-items-center rounded-2xl bg-rose-50 text-rose-600">
              <ShieldAlert className="h-7 w-7" />
            </div>
            <h3 className="text-base font-bold text-slate-900">Record unavailable or access denied</h3>
            <p className="mt-2 text-xs sm:text-sm text-slate-500">{error}</p>
            <div className="mt-6 flex flex-wrap justify-center gap-3">
              <button
                type="button"
                onClick={() => loadAlumniProfile()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs font-bold text-white hover:bg-blue-500 transition cursor-pointer"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>Retry</span>
              </button>
              <Link
                to={isSuperAdminRoute ? "/superadmin/dashboard?tab=alumni" : "/school/alumni"}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition"
              >
                <ArrowLeft className="h-4 w-4" />
                <span>Back to Alumni List</span>
              </Link>
            </div>
          </div>
        </div>
      );
    }
    return (
      <div className="p-12 text-center">
        <p className="text-sm font-semibold text-slate-500 animate-pulse">Loading alumni profile...</p>
      </div>
    );
  }

  const journey = [...profile.history];
  if (profile.viewer === "source" && !profile.history.some((row) => !row.sameSchool) && profile.caseStatus !== "Still alumni" && profile.caseStatus !== "Continued here") {
    journey.push({
      id: "transfer-case",
      yearName: "—",
      schoolName: profile.transfer?.school || profile.current?.schoolName || "—",
      sameSchool: false,
      open: false,
      stage: "Secondary",
      level: "",
      section: "",
      status: profile.caseStatus,
      startedOn: null,
      completedOn: null,
      attendance: null,
    });
  }

  return (
    <div className="space-y-4 pb-10">
      {/* Top Navigation & Feedback */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          to={isSuperAdminRoute ? "/superadmin/dashboard?tab=alumni" : "/school/alumni"}
          className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-600 hover:text-indigo-600 transition"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>{isSuperAdminRoute ? "back to alumni list" : "Back to Alumni Registry"}</span>
        </Link>
        <Link
          to={isSuperAdminRoute ? `/superadmin/dashboard?tab=alumni` : `/school/students/${profile.studentId}`}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-2xs hover:bg-slate-50 hover:text-indigo-600 transition"
        >
          <ExternalLink className="h-3.5 w-3.5 text-slate-400" />
          <span> Full Student File</span>
        </Link>
      </div>

      {message ? (
        <div className="flex items-center justify-between rounded-xl bg-emerald-50 border border-emerald-200 p-3 text-xs sm:text-sm font-semibold text-emerald-800 animate-in fade-in">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
            <span>{message}</span>
          </div>
          <button type="button" onClick={() => setMessage("")} className="text-emerald-600 hover:text-emerald-800 cursor-pointer">
            <X className="h-4 w-4" />
          </button>
        </div>
      ) : null}

      {error ? (
        <div className="flex items-center justify-between rounded-xl bg-rose-50 border border-rose-200 p-3 text-xs sm:text-sm font-semibold text-rose-800 animate-in fade-in">
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0 text-rose-600" />
            <span>{error}</span>
          </div>
          <button type="button" onClick={() => setError("")} className="text-rose-600 hover:text-rose-800 cursor-pointer">
            <X className="h-4 w-4" />
          </button>
        </div>
      ) : null}

      {/* Hero Header Card */}
      <div className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-5">
          <div className="flex items-start sm:items-center gap-4">
            {/* AVATAR WITH TAP-TO-VIEW & QUICK PHOTO UPLOAD */}
            <div className="relative group shrink-0">
              {profile.photoUrl ? (
                <button
                  type="button"
                  onClick={() => setViewImage(profile.photoUrl)}
                  className="block h-16 w-16 sm:h-20 sm:w-20 rounded-2xl overflow-hidden ring-4 ring-indigo-50 border-2 border-white shadow-md cursor-pointer hover:opacity-90 transition"
                  title="Click to view photo clearly in full resolution"
                >
                  <img
                    src={profile.photoUrl}
                    alt={profile.name}
                    className="h-full w-full object-cover"
                  />
                </button>
              ) : (
                <div className="h-16 w-16 sm:h-20 sm:w-20 rounded-2xl overflow-hidden bg-slate-100 ring-4 ring-indigo-50 border-2 border-white shadow-md">
                  <RoleAvatarIcon role="STUDENT" className="h-full w-full" />
                </div>
              )}

              {/* View/Zoom pill */}
              {profile.photoUrl && (
                <button
                  type="button"
                  onClick={() => setViewImage(profile.photoUrl)}
                  className="absolute -bottom-1 -left-1 grid h-5 w-5 place-items-center rounded-full bg-slate-900 text-white shadow-xs hover:bg-indigo-600 transition cursor-pointer"
                  title="View full image"
                >
                  <Eye className="h-3 w-3" />
                </button>
              )}

              {/* Upload photo trigger */}
              <label
                className="absolute inset-0 flex cursor-pointer items-center justify-center rounded-2xl bg-black/60 opacity-0 backdrop-blur-2xs transition-opacity duration-200 group-hover:opacity-100"
                title="Change student photo"
              >
                <Camera className="h-5 w-5 text-white" />
                <input
                  ref={photoInputRef}
                  className="hidden"
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  disabled={photoBusy}
                  onChange={(event) => {
                    const f = event.target.files?.[0];
                    if (f) void handlePhotoUpload(f);
                    event.target.value = "";
                  }}
                />
              </label>
            </div>

            {/* Title & Badges */}
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-xs font-bold text-indigo-800 bg-indigo-50 px-2.5 py-0.5 rounded-lg border border-indigo-200 shadow-2xs">
                  {profile.permanentId}
                </span>
                {profile.secondaryPermanentId && (
                  <span className="font-mono text-xs font-semibold text-slate-600 bg-slate-100 px-2 py-0.5 rounded-lg border border-slate-200">
                    Secondary: {profile.secondaryPermanentId}
                  </span>
                )}
                <span className="inline-flex items-center gap-1.5 rounded-full bg-indigo-50 border border-indigo-200/80 px-2.5 py-0.5 text-xs font-bold text-indigo-700 shadow-2xs">
                  <GraduationCap className="h-3.5 w-3.5 text-indigo-600" />
                  <span>Alumni / Graduated</span>
                </span>
                <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${historyClass(profile.caseStatus)}`}>
                  {profile.caseStatus}
                </span>
              </div>

              <h2 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight">
                {profile.name}
              </h2>

              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500 font-medium">
                <span>{profile.gender}</span>
                <span className="text-slate-300">•</span>
                <span>Age {studentAge(profile.dateOfBirth)} ({formatDate(profile.dateOfBirth)})</span>
                {profile.phone && (
                  <>
                    <span className="text-slate-300">•</span>
                    <span className="inline-flex items-center gap-1">
                      <Phone className="h-3 w-3 text-slate-400" />
                      {profile.phone}
                    </span>
                  </>
                )}
                {profile.email && (
                  <>
                    <span className="text-slate-300">•</span>
                    <span className="inline-flex items-center gap-1">
                      <Mail className="h-3 w-3 text-slate-400" />
                      {profile.email}
                    </span>
                  </>
                )}
                {profile.nationalId && (
                  <>
                    <span className="text-slate-300">•</span>
                    <span className="font-mono text-[11px] text-slate-600">NIRA: {profile.nationalId}</span>
                  </>
                )}
              </div>
            </div>
          </div>

          {/* Action Buttons */}
          <div className="flex flex-wrap items-center gap-2 self-start sm:self-center">
            <button
              type="button"
              onClick={() => setEditing(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50/80 hover:bg-indigo-100 px-3.5 py-2 text-xs font-bold text-indigo-700 shadow-2xs transition cursor-pointer"
            >
              <Pencil className="h-3.5 w-3.5" />
              <span>Edit Details</span>
            </button>

            <button
              type="button"
              onClick={handleResetLogin}
              disabled={resettingLogin}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 px-3.5 py-2 text-xs font-semibold text-slate-700 shadow-2xs transition cursor-pointer disabled:opacity-50"
            >
              <KeyRound className="h-3.5 w-3.5 text-slate-500" />
              <span>{resettingLogin ? "Generating..." : profile.hasLogin ? "Reset Login" : "Grant Access"}</span>
            </button>

            <button
              type="button"
              onClick={() => setLinkGuardianOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 px-3.5 py-2 text-xs font-semibold text-slate-700 shadow-2xs transition cursor-pointer"
            >
              <UserPlus className="h-3.5 w-3.5 text-blue-600" />
              <span>Link Parent</span>
            </button>
          </div>
        </div>
      </div>

      {/* Tabs Strip */}
      <div className="flex gap-2 border-b border-slate-200 px-2 overflow-x-auto">
        {([
          ["overview", "Overview"],
          ["history", "Academic History & Results"],
          ["parents", `Parents (${profile.guardians.length})`],
          ["documents", "Documents"],
        ] as const).map(([key, label]) => (
          <button
            key={key}
            type="button"
            className={`border-b-2 px-4 py-3 text-xs sm:text-sm font-bold transition whitespace-nowrap cursor-pointer ${tab === key
              ? "border-indigo-600 text-indigo-700"
              : "border-transparent text-slate-500 hover:text-slate-800"
              }`}
            onClick={() => setTab(key)}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Tab 1: Overview */}
      {tab === "overview" && (
        <div className="space-y-4">
          {/* Quick Metrics Strip */}
          <div className="grid gap-3 sm:grid-cols-3">
            <article className="rounded-2xl border border-blue-100 bg-blue-50/70 p-4 shadow-2xs">
              <span className="text-xs font-bold uppercase tracking-wider text-blue-700">Term 1 Average</span>
              <p className="mt-1 text-2xl font-black text-blue-950">{termAverage(profile.results, "Term 1")}</p>
            </article>
            <article className="rounded-2xl border border-violet-100 bg-violet-50/70 p-4 shadow-2xs">
              <span className="text-xs font-bold uppercase tracking-wider text-violet-700">Term 2 Average</span>
              <p className="mt-1 text-2xl font-black text-violet-950">{termAverage(profile.results, "Term 2")}</p>
            </article>
            <article className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4 shadow-2xs">
              <span className="text-xs font-bold uppercase tracking-wider text-emerald-700">Combined Average</span>
              <p className="mt-1 text-2xl font-black text-emerald-950">{termAverage(profile.results, null)}</p>
            </article>
          </div>

          {/* Fees, Attendance & Conduct Summary Cards */}
          <div className="grid gap-4 md:grid-cols-3">
            {/* Fees & Balances */}
            <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-xs space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-600">Fees &amp; Balances</span>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                    profile.fees.balance > 0
                      ? "bg-amber-100 text-amber-800"
                      : "bg-emerald-100 text-emerald-700"
                  }`}
                >
                  {profile.fees.balance > 0 ? `Balance $${profile.fees.balance.toFixed(2)}` : "Cleared"}
                </span>
              </div>
              <dl className="grid grid-cols-3 gap-2 text-xs">
                <div className="rounded-xl bg-slate-50 p-2.5 border border-slate-100">
                  <dt className="text-[10px] text-slate-400 font-semibold">Total</dt>
                  <dd className="font-bold text-slate-900 mt-0.5">${profile.fees.amount.toFixed(2)}</dd>
                </div>
                <div className="rounded-xl bg-emerald-50/60 p-2.5 border border-emerald-100">
                  <dt className="text-[10px] text-emerald-700 font-semibold">Paid</dt>
                  <dd className="font-bold text-emerald-800 mt-0.5">${profile.fees.paid.toFixed(2)}</dd>
                </div>
                <div className="rounded-xl bg-rose-50/60 p-2.5 border border-rose-100">
                  <dt className="text-[10px] text-rose-700 font-semibold">Owed</dt>
                  <dd className="font-bold text-rose-800 mt-0.5">${profile.fees.balance.toFixed(2)}</dd>
                </div>
              </dl>
            </div>

            {/* Attendance Record */}
            <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-xs space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-600">Attendance</span>
                <span className="rounded-full bg-blue-50 px-2.5 py-0.5 text-[10px] font-bold text-blue-700">
                  {profile.attendance.total > 0
                    ? `${Math.round(((profile.attendance.present + profile.attendance.late) / profile.attendance.total) * 100)}% Rate`
                    : "No records"}
                </span>
              </div>
              <dl className="grid grid-cols-3 gap-2 text-xs">
                <div className="rounded-xl bg-emerald-50/60 p-2.5 border border-emerald-100">
                  <dt className="text-[10px] text-emerald-700 font-semibold">Present</dt>
                  <dd className="font-bold text-emerald-900 mt-0.5">{profile.attendance.present}</dd>
                </div>
                <div className="rounded-xl bg-rose-50/60 p-2.5 border border-rose-100">
                  <dt className="text-[10px] text-rose-700 font-semibold">Absent</dt>
                  <dd className="font-bold text-rose-900 mt-0.5">{profile.attendance.absent}</dd>
                </div>
                <div className="rounded-xl bg-amber-50/60 p-2.5 border border-amber-100">
                  <dt className="text-[10px] text-amber-700 font-semibold">Late / Exc.</dt>
                  <dd className="font-bold text-amber-900 mt-0.5">{profile.attendance.late + profile.attendance.excused}</dd>
                </div>
              </dl>
            </div>

            {/* Conduct & Disciplinary Fines */}
            <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-xs space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-600">Conduct &amp; Fines</span>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                    (profile.conduct?.finesBalance ?? 0) > 0
                      ? "bg-rose-100 text-rose-700"
                      : "bg-slate-100 text-slate-700"
                  }`}
                >
                  {(profile.conduct?.finesBalance ?? 0) > 0
                    ? `Fine Due $${profile.conduct!.finesBalance.toFixed(2)}`
                    : "No Unpaid Fines"}
                </span>
              </div>
              <dl className="grid grid-cols-3 gap-2 text-xs">
                <div className="rounded-xl bg-slate-50 p-2.5 border border-slate-100">
                  <dt className="text-[10px] text-slate-400 font-semibold">Incidents</dt>
                  <dd className="font-bold text-slate-900 mt-0.5">{profile.conduct?.incidents ?? 0}</dd>
                </div>
                <div className="rounded-xl bg-emerald-50/60 p-2.5 border border-emerald-100">
                  <dt className="text-[10px] text-emerald-700 font-semibold">Positive</dt>
                  <dd className="font-bold text-emerald-800 mt-0.5">{profile.conduct?.positive ?? 0}</dd>
                </div>
                <div className="rounded-xl bg-amber-50/60 p-2.5 border border-amber-100">
                  <dt className="text-[10px] text-amber-700 font-semibold">Total Fines</dt>
                  <dd className="font-bold text-amber-900 mt-0.5">${(profile.conduct?.finesAmount ?? 0).toFixed(2)}</dd>
                </div>
              </dl>
            </div>
          </div>

          {/* Demographic & Completion Details */}
          <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs">
            <h3 className="text-sm font-bold text-slate-900 uppercase tracking-wider mb-3">
              Institutional Graduation Summary
            </h3>
            <dl className="grid gap-3 text-xs sm:text-sm sm:grid-cols-2 lg:grid-cols-4">
              <div className="p-3 bg-slate-50 rounded-xl border border-slate-100">
                <dt className="text-slate-400 font-medium">Permanent Student ID</dt>
                <dd className="font-bold text-slate-900 mt-0.5">{profile.permanentId}</dd>
              </div>
              <div className="p-3 bg-slate-50 rounded-xl border border-slate-100">
                <dt className="text-slate-400 font-medium">Graduation Class</dt>
                <dd className="font-bold text-slate-900 mt-0.5">{selectedRecord?.fromLevel ?? "—"} ({selectedRecord?.yearName || "—"})</dd>
              </div>
              <div className="p-3 bg-slate-50 rounded-xl border border-slate-100">
                <dt className="text-slate-400 font-medium">Graduating Campus</dt>
                <dd className="font-bold text-slate-900 mt-0.5">{selectedRecord?.schoolName || "—"}</dd>
              </div>
              <div className="p-3 bg-slate-50 rounded-xl border border-slate-100">
                <dt className="text-slate-400 font-medium">Certification Date</dt>
                <dd className="font-bold text-slate-900 mt-0.5">{formatDate(selectedRecord?.completedAt)}</dd>
              </div>
            </dl>
          </div>

          {/* Personal & Family Details */}
          <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs space-y-4">
            <h3 className="text-sm font-bold text-slate-900 uppercase tracking-wider">
              Personal &amp; Family Information
            </h3>
            <dl className="grid gap-3 text-xs sm:text-sm sm:grid-cols-2 lg:grid-cols-3">
              <div className="p-3 bg-slate-50 rounded-xl border border-slate-100">
                <dt className="text-slate-400 font-medium">Mother&apos;s Full Name</dt>
                <dd className="font-bold text-slate-900 mt-0.5">{profile.motherName || "Not recorded"}</dd>
              </div>
              <div className="p-3 bg-slate-50 rounded-xl border border-slate-100">
                <dt className="text-slate-400 font-medium">Other Responsible / Emergency Contact</dt>
                <dd className="font-bold text-slate-900 mt-0.5">
                  {profile.emergencyContactName
                    ? `${profile.emergencyContactName}${profile.emergencyContactPhone ? ` (${profile.emergencyContactPhone})` : ""}`
                    : "None recorded"}
                </dd>
              </div>
              <div className="p-3 bg-slate-50 rounded-xl border border-slate-100">
                <dt className="text-slate-400 font-medium">Nationality</dt>
                <dd className="font-bold text-slate-900 mt-0.5">{profile.nationality || "—"}</dd>
              </div>
              <div className="p-3 bg-slate-50 rounded-xl border border-slate-100">
                <dt className="text-slate-400 font-medium">Place of Birth</dt>
                <dd className="font-bold text-slate-900 mt-0.5">{profile.placeOfBirth || "—"}</dd>
              </div>
              <div className="p-3 bg-slate-50 rounded-xl border border-slate-100">
                <dt className="text-slate-400 font-medium">Residential Address</dt>
                <dd className="font-bold text-slate-900 mt-0.5">{profile.address || "—"}</dd>
              </div>
            </dl>
            {profile.staffNotes ? (
              <div className="rounded-xl border border-amber-200/80 bg-amber-50/50 px-3.5 py-2.5 text-xs text-slate-700">
                <span className="font-bold text-slate-900">Staff Notes: </span>
                <span>{profile.staffNotes}</span>
              </div>
            ) : null}
          </div>

          {/* Linked Parents Summary */}
          <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="text-sm font-bold text-slate-900 uppercase tracking-wider">
                Linked Parents &amp; Guardians ({profile.guardians.length})
              </h3>
              <button
                type="button"
                onClick={() => setLinkGuardianOpen(true)}
                className="inline-flex items-center gap-1 text-xs font-bold text-indigo-600 hover:text-indigo-800"
              >
                <UserPlus className="h-3.5 w-3.5" />
                <span>+ Link Parent</span>
              </button>
            </div>
            {profile.guardians.length > 0 ? (
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                {profile.guardians.map((g) => (
                  <div key={g.id} className="flex items-center justify-between p-3 rounded-xl border border-slate-200 bg-slate-50/70">
                    <div>
                      <p className="font-bold text-slate-900 text-xs sm:text-sm">{g.name}</p>
                      <p className="text-[11px] text-slate-500 font-mono">{g.publicId} • {g.relationship}</p>
                      <p className="text-[11px] text-slate-600 font-medium">{g.phone || g.email || "No direct phone"}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRemoveGuardian(g.id, g.name)}
                      className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 border border-transparent hover:border-rose-200 transition cursor-pointer"
                      title="Remove Parent"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              <p className="mt-3 text-xs text-slate-400 italic">No parent is currently linked to this alumni student.</p>
            )}
          </div>
        </div>
      )}

      {/* Tab 2: Academic History & Results */}
      {tab === "history" && (
        <div className="space-y-5">
          <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-xs">
            <table className="w-full text-left text-xs min-w-[650px]">
              <thead className="bg-slate-50/80 border-b border-slate-200 text-[11px] font-bold text-slate-600 uppercase tracking-wider">
                <tr>
                  <th className="py-2.5 px-3">#</th>
                  <th className="py-2.5 px-3">Academic Year</th>
                  <th className="py-2.5 px-3">School / Campus</th>
                  <th className="py-2.5 px-3">Stage</th>
                  <th className="py-2.5 px-3">Class / Form</th>
                  <th className="py-2.5 px-3">Section</th>
                  <th className="py-2.5 px-3 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {journey.map((row, index) => (
                  <tr key={row.id} className="hover:bg-slate-50/60 transition">
                    <td className="py-2.5 px-3 text-slate-400 font-mono">{index + 1}</td>
                    <td className="py-2.5 px-3 font-semibold text-slate-800">{row.yearName || "—"}</td>
                    <td className="py-2.5 px-3 font-bold text-slate-900">{row.schoolName}</td>
                    <td className="py-2.5 px-3">{row.stage || "—"}</td>
                    <td className="py-2.5 px-3 font-semibold">{row.open ? row.level : "—"}</td>
                    <td className="py-2.5 px-3">{row.open ? row.section : "—"}</td>
                    <td className="py-2.5 px-3 text-right">
                      <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${historyClass(row.status)}`}>
                        {row.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Academic Term Breakdown Cards */}
          <div className="space-y-4">
            {journey.map((row) => {
              if (!row.open) return null;
              const yearResults = profile.results.filter((item) => item.yearName === row.yearName);
              const yearAvg = termAverage(yearResults, null);

              return (
                <div key={row.id} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                    <div className="flex items-center gap-2">
                      <Award className="h-5 w-5 text-indigo-600" />
                      <h4 className="font-bold text-slate-900 text-sm sm:text-base">
                        {row.schoolName} • {row.level} (Year {row.yearName})
                      </h4>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="rounded-full bg-indigo-50 border border-indigo-200 px-3 py-0.5 text-xs font-extrabold text-indigo-800">
                        Year Average: {yearAvg}
                      </span>
                      <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${historyClass(row.status)}`}>
                        {row.status}
                      </span>
                    </div>
                  </div>

                  <div className="grid gap-3 md:grid-cols-2">
                    {(["Term 1", "Term 2"] as const).map((term) => {
                      const subjects = yearResults.filter((item) => item.term === term);
                      return (
                        <div key={term} className="rounded-xl border border-slate-200/90 bg-slate-50/50 p-3.5 space-y-2">
                          <div className="flex items-center justify-between">
                            <span className="font-bold text-xs uppercase tracking-wider text-slate-700">{term}</span>
                            <span className="text-xs font-black text-indigo-700 bg-white px-2 py-0.5 rounded border border-indigo-100">
                              Average: {termAverage(yearResults, term)}
                            </span>
                          </div>
                          {subjects.length > 0 ? (
                            <table className="w-full text-xs text-left">
                              <thead>
                                <tr className="border-b border-slate-200 text-[10px] text-slate-400 font-bold uppercase">
                                  <th className="py-1.5">Subject</th>
                                  <th className="py-1.5 text-right">Marks</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-100">
                                {subjects.map((sub) => (
                                  <tr key={sub.subject}>
                                    <td className="py-1.5 font-semibold text-slate-800 capitalize">{cleanSubjectName(sub.subject)}</td>
                                    <td className="py-1.5 text-right font-mono font-bold text-slate-900">
                                      {sub.absent ? "Absent" : sub.marks == null ? "—" : `${sub.marks} / ${sub.maxMarks}`}
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          ) : (
                            <p className="text-xs text-slate-400 italic py-2">No published marks for {term}.</p>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Tab 3: Parents & Guardians */}
      {tab === "parents" && (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3.5">
            <div>
              <h3 className="text-base font-bold text-slate-900">Authorized Parents &amp; Guardians</h3>
              <p className="text-xs text-slate-500">Manage parental guardianship, contact permissions, and portal accounts.</p>
            </div>
            <button
              type="button"
              onClick={() => setLinkGuardianOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 px-3.5 py-2 text-xs font-bold text-white shadow-xs transition cursor-pointer"
            >
              <UserPlus className="h-3.5 w-3.5" />
              <span>Link Parent to Student</span>
            </button>
          </div>

          {profile.guardians.length > 0 ? (
            <div className="grid gap-3.5 sm:grid-cols-2">
              {profile.guardians.map((g) => (
                <div key={g.id} className="p-4 rounded-2xl border border-slate-200 bg-slate-50/70 hover:bg-white transition shadow-2xs space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="font-bold text-slate-900 text-sm block">{g.name}</span>
                      <span className="inline-flex items-center gap-1 font-mono text-[11px] text-indigo-700 bg-indigo-50 border border-indigo-200 px-2 py-0.5 rounded-md font-bold mt-1">
                        {g.relationship} • {g.publicId}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRemoveGuardian(g.id, g.name)}
                      className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 px-2.5 py-1 text-xs font-bold transition cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>Remove</span>
                    </button>
                  </div>
                  <div className="text-xs text-slate-600 space-y-1 pt-1 border-t border-slate-200/60 font-medium">
                    <p className="flex items-center gap-1.5">
                      <Phone className="h-3.5 w-3.5 text-slate-400" />
                      <span>{g.phone || "No phone added"}</span>
                    </p>
                    {g.email && (
                      <p className="flex items-center gap-1.5">
                        <Mail className="h-3.5 w-3.5 text-slate-400" />
                        <span>{g.email}</span>
                      </p>
                    )}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="text-center py-8 border border-dashed border-slate-200 rounded-2xl bg-slate-50/50">
              <Users className="h-8 w-8 text-slate-300 mx-auto mb-2" />
              <p className="text-xs font-semibold text-slate-600">No parents linked to this alumni student yet.</p>
              <button
                type="button"
                onClick={() => setLinkGuardianOpen(true)}
                className="mt-3 inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-1.5 text-xs font-bold text-white shadow-2xs"
              >
                <UserPlus className="h-3.5 w-3.5" />
                <span>Link Parent Now</span>
              </button>
            </div>
          )}
        </div>
      )}

      {/* Tab 4: Documents */}
      {tab === "documents" && (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-3">
          <h3 className="text-sm font-bold uppercase tracking-wider text-slate-900">
            Archived Student Documents
          </h3>
          {profile.documents.length > 0 ? (
            <div className="space-y-2">
              {profile.documents.map((doc) => (
                <div key={doc.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 p-3 text-xs sm:text-sm">
                  <div>
                    <p className="font-bold text-slate-900">{doc.title}</p>
                    <p className="text-[11px] text-slate-500 font-medium">{documentKind(doc.kind)} • {doc.status} • {formatDate(doc.createdAt)}</p>
                  </div>
                  {doc.status === "VERIFIED" ? (
                    <a
                      className="rounded-xl bg-indigo-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-indigo-500 transition shadow-2xs"
                      href={`/api/v1/documents/${doc.id}/download`}
                    >
                      Download
                    </a>
                  ) : null}
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs text-slate-400 italic py-4">No documents stored for this student.</p>
          )}
        </div>
      )}

      {/* IMAGE VIEWER LIGHTBOX MODAL */}
      {viewImage && (
        <ImageViewerModal
          isOpen={Boolean(viewImage)}
          src={viewImage}
          title={profile.name}
          onClose={() => setViewImage(null)}
        />
      )}

      {/* PASSWORD RESET / INVITE LINK DIALOG */}
      {inviteLink && (
        <PasswordLinkDialog
          url={inviteLink.url}
          email={inviteLink.email}
          onClose={() => setInviteLink(null)}
        />
      )}

      {/* EDIT STUDENT INFORMATION MODAL */}
      {editing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-xs">
          <form
            onSubmit={handleSaveEdit}
            className="w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-3xl border border-slate-100 bg-white p-6 shadow-2xl space-y-4 animate-in fade-in"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h4 className="text-base font-bold text-slate-900 flex items-center gap-2">
                  <Pencil className="h-4 w-4 text-indigo-600" />
                  Edit Alumni Information
                </h4>
                <p className="text-xs text-slate-500 mt-0.5">
                  Update student identity records, birth date, phone, and credentials.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditing(false)}
                className="text-slate-400 hover:text-slate-600 cursor-pointer p-1"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {editError ? (
              <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
                {editError}
              </div>
            ) : null}

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">First Name *</label>
                <input
                  type="text"
                  required
                  value={editForm.firstName}
                  onChange={(e) => setEditForm({ ...editForm, firstName: e.target.value })}
                  className="w-full rounded-xl border border-slate-300 bg-slate-50/50 p-2.5 text-xs font-semibold focus:bg-white focus:border-indigo-600 outline-none transition"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Father Name *</label>
                <input
                  type="text"
                  required
                  value={editForm.fatherName}
                  onChange={(e) => setEditForm({ ...editForm, fatherName: e.target.value })}
                  className="w-full rounded-xl border border-slate-300 bg-slate-50/50 p-2.5 text-xs font-semibold focus:bg-white focus:border-indigo-600 outline-none transition"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Grandfather Name *</label>
                <input
                  type="text"
                  required
                  value={editForm.grandfatherName}
                  onChange={(e) => setEditForm({ ...editForm, grandfatherName: e.target.value })}
                  className="w-full rounded-xl border border-slate-300 bg-slate-50/50 p-2.5 text-xs font-semibold focus:bg-white focus:border-indigo-600 outline-none transition"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Mother&apos;s Name <span className="font-normal text-slate-400">(Optional)</span></label>
                <input
                  type="text"
                  value={editForm.motherName}
                  onChange={(e) => setEditForm({ ...editForm, motherName: e.target.value })}
                  placeholder="Enter mother's full name"
                  className="w-full rounded-xl border border-slate-300 bg-slate-50/50 p-2.5 text-xs font-semibold focus:bg-white focus:border-indigo-600 outline-none transition"
                />
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Phone Number</label>
                <input
                  type="text"
                  value={editForm.phone}
                  onChange={(e) => setEditForm({ ...editForm, phone: e.target.value })}
                  placeholder="+252..."
                  className="w-full rounded-xl border border-slate-300 bg-slate-50/50 p-2.5 text-xs font-semibold focus:bg-white focus:border-indigo-600 outline-none transition"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Email Address</label>
                <input
                  type="email"
                  value={editForm.email}
                  onChange={(e) => setEditForm({ ...editForm, email: e.target.value })}
                  placeholder="student@example.com"
                  className="w-full rounded-xl border border-slate-300 bg-slate-50/50 p-2.5 text-xs font-semibold focus:bg-white focus:border-indigo-600 outline-none transition"
                />
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Date of Birth *</label>
                <input
                  type="date"
                  required
                  value={editForm.dateOfBirth}
                  onChange={(e) => setEditForm({ ...editForm, dateOfBirth: e.target.value })}
                  className="w-full rounded-xl border border-slate-300 bg-slate-50/50 p-2.5 text-xs font-semibold focus:bg-white focus:border-indigo-600 outline-none transition"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Gender *</label>
                <select
                  value={editForm.gender}
                  onChange={(e) => setEditForm({ ...editForm, gender: e.target.value })}
                  className="w-full rounded-xl border border-slate-300 bg-slate-50/50 p-2.5 text-xs font-semibold focus:bg-white focus:border-indigo-600 outline-none transition"
                >
                  <option value="MALE">Male</option>
                  <option value="FEMALE">Female</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">NIRA (National ID)</label>
                <input
                  type="text"
                  value={editForm.nationalId}
                  onChange={(e) => setEditForm({ ...editForm, nationalId: e.target.value })}
                  placeholder="Optional NIRA"
                  className="w-full rounded-xl border border-slate-300 bg-slate-50/50 p-2.5 text-xs font-semibold focus:bg-white focus:border-indigo-600 outline-none transition"
                />
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Nationality</label>
                <input
                  type="text"
                  value={editForm.nationality}
                  onChange={(e) => setEditForm({ ...editForm, nationality: e.target.value })}
                  placeholder="e.g. Somali"
                  className="w-full rounded-xl border border-slate-300 bg-slate-50/50 p-2.5 text-xs font-semibold focus:bg-white focus:border-indigo-600 outline-none transition"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Place of Birth</label>
                <input
                  type="text"
                  value={editForm.placeOfBirth}
                  onChange={(e) => setEditForm({ ...editForm, placeOfBirth: e.target.value })}
                  placeholder="City / Region"
                  className="w-full rounded-xl border border-slate-300 bg-slate-50/50 p-2.5 text-xs font-semibold focus:bg-white focus:border-indigo-600 outline-none transition"
                />
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Residential Address</label>
                <input
                  type="text"
                  value={editForm.address}
                  onChange={(e) => setEditForm({ ...editForm, address: e.target.value })}
                  placeholder="District / Street"
                  className="w-full rounded-xl border border-slate-300 bg-slate-50/50 p-2.5 text-xs font-semibold focus:bg-white focus:border-indigo-600 outline-none transition"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Emergency Contact Name</label>
                <input
                  type="text"
                  value={editForm.emergencyContactName}
                  onChange={(e) => setEditForm({ ...editForm, emergencyContactName: e.target.value })}
                  placeholder="Contact person"
                  className="w-full rounded-xl border border-slate-300 bg-slate-50/50 p-2.5 text-xs font-semibold focus:bg-white focus:border-indigo-600 outline-none transition"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Emergency Contact Phone</label>
                <input
                  type="text"
                  value={editForm.emergencyContactPhone}
                  onChange={(e) => setEditForm({ ...editForm, emergencyContactPhone: e.target.value })}
                  placeholder="+252..."
                  className="w-full rounded-xl border border-slate-300 bg-slate-50/50 p-2.5 text-xs font-semibold focus:bg-white focus:border-indigo-600 outline-none transition"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Staff Notes</label>
              <textarea
                rows={2}
                value={editForm.notes}
                onChange={(e) => setEditForm({ ...editForm, notes: e.target.value })}
                placeholder="Optional administrative notes..."
                className="w-full rounded-xl border border-slate-300 bg-slate-50/50 p-2.5 text-xs font-semibold focus:bg-white focus:border-indigo-600 outline-none transition"
              />
            </div>

            <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
              <button
                type="button"
                onClick={() => setEditing(false)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-xl bg-indigo-600 hover:bg-indigo-500 px-5 py-2 text-xs font-bold text-white shadow-xs transition cursor-pointer"
              >
                Save Changes
              </button>
            </div>
          </form>
        </div>
      )}

      {/* LINK PARENT MODAL */}
      {linkGuardianOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-xs">
          <form
            onSubmit={handleLinkGuardian}
            className="w-full max-w-lg rounded-3xl border border-slate-100 bg-white p-6 shadow-2xl space-y-4 animate-in fade-in"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h4 className="text-base font-bold text-slate-900 flex items-center gap-2">
                  <UserPlus className="h-4 w-4 text-indigo-600" />
                  Link Parent to Alumni Student
                </h4>
                <p className="text-xs text-slate-500 mt-0.5">
                  Search registered parents or guardians across the institution.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setLinkGuardianOpen(false)}
                className="text-slate-400 hover:text-slate-600 cursor-pointer p-1"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                Search Parent by Name, Phone, or Public ID
              </label>
              <div className="relative">
                <Search className="absolute left-3 top-3 h-4 w-4 text-slate-400" />
                <input
                  type="text"
                  value={guardianQuery}
                  onChange={(e) => setGuardianQuery(e.target.value)}
                  placeholder="Type parent name or phone..."
                  className="w-full rounded-xl border border-slate-300 bg-slate-50/50 pl-9 pr-3 py-2.5 text-xs font-semibold focus:bg-white focus:border-indigo-600 outline-none transition"
                  autoFocus
                />
              </div>
            </div>

            {guardianHits.length > 0 ? (
              <div className="max-h-48 overflow-y-auto space-y-1.5 p-1 border border-slate-200 rounded-xl bg-slate-50/50">
                {guardianHits.map((g) => {
                  const selected = selectedGuardianId === g.id;
                  return (
                    <div
                      key={g.id}
                      onClick={() => setSelectedGuardianId(g.id)}
                      className={`flex items-center justify-between p-2.5 rounded-lg border transition cursor-pointer text-xs ${selected
                        ? "bg-indigo-50 border-indigo-400 font-bold text-indigo-950 shadow-2xs"
                        : "bg-white border-slate-200 hover:bg-slate-50"
                        }`}
                    >
                      <div>
                        <p className="font-bold text-slate-900">{g.firstName} {g.lastName}</p>
                        <p className="text-[10px] text-slate-500 font-mono">{g.publicId} • {g.phone}</p>
                      </div>
                      <span className={`h-4 w-4 rounded-full border-2 flex items-center justify-center ${selected ? "border-indigo-600 bg-indigo-600 text-white" : "border-slate-300"
                        }`}>
                        {selected && <Check className="h-2.5 w-2.5" />}
                      </span>
                    </div>
                  );
                })}
              </div>
            ) : guardianQuery.trim().length >= 2 ? (
              <p className="text-xs text-slate-400 italic py-2 text-center">No parents match your search query.</p>
            ) : null}

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">Relationship to Student *</label>
              <select
                value={guardianRelationship}
                onChange={(e) => setGuardianRelationship(e.target.value as any)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-xs font-semibold focus:border-indigo-600 outline-none transition"
              >
                <option value="FATHER">Father (Aabe)</option>
                <option value="MOTHER">Mother (Hooyo)</option>
                <option value="GUARDIAN">Guardian (Wali / Mas&apos;uul)</option>
              </select>
            </div>

            <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
              <button
                type="button"
                onClick={() => setLinkGuardianOpen(false)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={linkingGuardian || !selectedGuardianId}
                className="rounded-xl bg-indigo-600 hover:bg-indigo-500 px-5 py-2 text-xs font-bold text-white shadow-xs transition cursor-pointer disabled:opacity-50"
              >
                {linkingGuardian ? "Linking..." : "Confirm & Link Parent"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
