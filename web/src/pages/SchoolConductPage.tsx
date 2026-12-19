import { useEffect, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  Award,
  Calendar,
  Check,
  CheckCircle2,
  ChevronRight,
  Clock,
  Download,
  Eye,
  EyeOff,
  FileText,
  Filter,
  HeartHandshake,
  Lock,
  Mail,
  MapPin,
  Paperclip,
  Phone,
  Plus,
  RefreshCw,
  Search,
  Send,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  User,
  UserCheck,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { api } from "../lib/api";
import { FINE_CATEGORIES } from "../components/FineManagementPanel";

type ReportSummary = {
  id: string;
  reportNumber: string;
  studentId: string;
  studentName: string;
  studentPermanentId: string;
  studentPhotoUrl: string | null;
  classLabel: string;
  sectionName: string;
  academicYear: string;
  reporterName: string;
  assignedTo: string | null;
  category: string;
  severity: "LOW" | "MEDIUM" | "HIGH" | "URGENT";
  isPositive: boolean;
  title: string;
  incidentDate: string;
  location: string | null;
  status: "DRAFT" | "SUBMITTED" | "UNDER_REVIEW" | "ACTION_REQUIRED" | "RESOLVED" | "CLOSED";
  isSensitive: boolean;
  isParentVisible: boolean;
  isStudentVisible: boolean;
  actionCount: number;
  attachmentCount: number;
  createdAt: string;
};

type ReportStats = {
  total: number;
  submitted: number;
  underReview: number;
  actionRequired: number;
  resolved: number;
  closed: number;
};

type FullReportDetail = {
  id: string;
  reportNumber: string;
  category: string;
  severity: "LOW" | "MEDIUM" | "HIGH" | "URGENT";
  isPositive: boolean;
  incidentDate: string;
  location: string | null;
  title: string;
  description: string;
  actionsTakenByTeacher: string | null;
  status: "DRAFT" | "SUBMITTED" | "UNDER_REVIEW" | "ACTION_REQUIRED" | "RESOLVED" | "CLOSED";
  requestedVisibility: string;
  visibilityLevel: string;
  isParentVisible: boolean;
  isStudentVisible: boolean;
  isSensitive: boolean;
  adminDecision?: "ISSUE_FINE" | "WARNING_ONLY" | "DISMISS_REPORT" | null;
  decisionReason?: string | null;
  decidedAt?: string | null;
  fine?: {
    id: string;
    invoiceNumber: string | null;
    fineCategory: string | null;
    fineCategoryLabel: string;
    fineReason: string | null;
    amountCents: number;
    paidCents: number;
    status: string;
    cancelledAt: string | null;
    cancelReason: string | null;
    refundedCents: number;
  } | null;
  resolutionNotes: string | null;
  resolvedAt: string | null;
  student: {
    id: string;
    name: string;
    permanentId: string;
    photoUrl: string | null;
    guardians: Array<{
      name: string;
      relationship: string;
      phone: string;
      email: string | null;
    }>;
  };
  enrollment: {
    classLabel: string;
    sectionName: string;
    academicYear: string;
    studentNumber: string;
    rollNumber: number;
  };
  reporter: {
    name: string;
    email: string;
    phone: string | null;
  };
  assignee: {
    id: string;
    name: string;
  } | null;
  actions: Array<{
    id: string;
    actionType: string;
    previousStatus: string | null;
    newStatus: string | null;
    comment: string | null;
    isInternalOnly: boolean;
    actorName: string;
    createdAt: string;
  }>;
  attachments: Array<{
    id: string;
    title: string;
    originalName: string;
    mimeType: string;
    sizeBytes: number;
    isParentVisible: boolean;
    isStudentVisible: boolean;
    createdAt: string;
  }>;
  createdAt: string;
  updatedAt: string;
};

type EligibleStudent = {
  studentId: string;
  enrollmentId: string;
  permanentId: string;
  name: string;
  studentNumber: string;
  rollNumber: number;
  sectionId: string;
  sectionName: string;
  classLabel: string;
  classGroupId: string;
  academicYearId: string;
  academicYearName: string;
  schoolId: string;
};

type EligibleSection = {
  sectionId: string;
  sectionName: string;
  classLabel: string;
  classGroupId: string;
  academicYearId: string;
  academicYearName: string;
  schoolId: string;
};

type AcademicYearOption = {
  id: string;
  name: string;
  isCurrent: boolean;
};

type StaffOption = {
  id: string;
  name: string;
};

const statusStyles: Record<string, { label: string; badge: string; dot: string }> = {
  DRAFT: { label: "Draft", badge: "bg-slate-100 text-slate-700 border-slate-200", dot: "bg-slate-400" },
  SUBMITTED: { label: "Submitted", badge: "bg-blue-50 text-blue-700 border-blue-200", dot: "bg-blue-500" },
  UNDER_REVIEW: { label: "Under Review", badge: "bg-amber-50 text-amber-700 border-amber-200", dot: "bg-amber-500" },
  ACTION_REQUIRED: { label: "Action Required", badge: "bg-rose-50 text-rose-700 border-rose-200", dot: "bg-rose-500" },
  RESOLVED: { label: "Resolved", badge: "bg-emerald-50 text-emerald-700 border-emerald-200", dot: "bg-emerald-500" },
  CLOSED: { label: "Closed", badge: "bg-slate-100 text-slate-600 border-slate-200", dot: "bg-slate-500" },
};

const severityStyles: Record<string, { label: string; badge: string }> = {
  LOW: { label: "Low", badge: "bg-slate-50 text-slate-700 border-slate-200" },
  MEDIUM: { label: "Medium", badge: "bg-amber-50 text-amber-800 border-amber-200" },
  HIGH: { label: "High", badge: "bg-orange-50 text-orange-800 border-orange-200" },
  URGENT: { label: "Urgent", badge: "bg-rose-50 text-rose-800 border-rose-300 font-bold" },
};

export function SchoolConductPage() {
  const [reports, setReports] = useState<ReportSummary[]>([]);
  const [stats, setStats] = useState<ReportStats>({ total: 0, submitted: 0, underReview: 0, actionRequired: 0, resolved: 0, closed: 0 });
  const [loading, setLoading] = useState(true);
  const [bannerSuccess, setBannerSuccess] = useState("");
  const [bannerError, setBannerError] = useState("");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [severityFilter, setSeverityFilter] = useState("ALL");
  const [sensitiveFilter, setSensitiveFilter] = useState("ALL");

  // Selected Detail Modal
  const [selectedReportId, setSelectedReportId] = useState<string | null>(null);
  const [detail, setDetail] = useState<FullReportDetail | null>(null);
  const [staffOptions, setStaffOptions] = useState<StaffOption[]>([]);
  const [actionLoading, setActionLoading] = useState(false);

  // Status Change Form
  const [newStatus, setNewStatus] = useState<string>("");
  const [statusComment, setStatusComment] = useState("");
  const [selectedAssignee, setSelectedAssignee] = useState("");
  const [noteText, setNoteText] = useState("");
  const [noteType, setNoteType] = useState("INTERNAL_NOTE");

  // Admin Review Decision (ISSUE_FINE | WARNING_ONLY | DISMISS_REPORT)
  const [decisionMode, setDecisionMode] = useState<"ISSUE_FINE" | "WARNING_ONLY" | "DISMISS_REPORT">("WARNING_ONLY");
  const [decisionFineCategory, setDecisionFineCategory] = useState("REPEATED_LATENESS");
  const [decisionFineAmountUsd, setDecisionFineAmountUsd] = useState("10");
  const [decisionFineDueDate, setDecisionFineDueDate] = useState("");
  const [decisionReason, setDecisionReason] = useState("");

  // Admin Direct Report Creation + Local Draft Support
  const CONDUCT_DRAFT_KEY = "emp_school_conduct_draft_v1";
  const [hasSavedDraft, setHasSavedDraft] = useState<boolean>(() => {
    try {
      return Boolean(localStorage.getItem("emp_school_conduct_draft_v1"));
    } catch {
      return false;
    }
  });
  const [showAdminCreateModal, setShowAdminCreateModal] = useState(false);
  const [eligibleStudents, setEligibleStudents] = useState<EligibleStudent[]>([]);
  const [eligibleSections, setEligibleSections] = useState<EligibleSection[]>([]);
  const [academicYears, setAcademicYears] = useState<AcademicYearOption[]>([]);
  const [adminYearId, setAdminYearId] = useState("");
  const [adminClassLabel, setAdminClassLabel] = useState("");
  const [adminSectionId, setAdminSectionId] = useState("");
  const [selectedEnrollmentId, setSelectedEnrollmentId] = useState("");
  const [adminIsPositive, setAdminIsPositive] = useState(false);
  const [adminCategory, setAdminCategory] = useState("CLASSROOM_DISRUPTION");
  const [adminSeverity, setAdminSeverity] = useState<"LOW" | "MEDIUM" | "HIGH" | "URGENT">("LOW");
  const [adminDate, setAdminDate] = useState(() => new Date().toISOString().slice(0, 16));
  const [adminLocation, setAdminLocation] = useState("");
  const [adminTitle, setAdminTitle] = useState("");
  const [adminDescription, setAdminDescription] = useState("");
  const [adminActionsTaken, setAdminActionsTaken] = useState("");
  const [adminAudience, setAdminAudience] = useState<"INTERNAL_ONLY" | "PARENT_ONLY" | "STUDENT_ONLY" | "PARENT_AND_STUDENT">("INTERNAL_ONLY");
  const [adminSubmitting, setAdminSubmitting] = useState(false);

  async function loadData() {
    setLoading(true);
    try {
      const q = new URLSearchParams();
      if (statusFilter !== "ALL") q.append("status", statusFilter);
      if (severityFilter !== "ALL") q.append("severity", severityFilter);
      if (sensitiveFilter === "TRUE") q.append("isSensitive", "true");
      if (sensitiveFilter === "FALSE") q.append("isSensitive", "false");
      if (search.trim()) q.append("search", search.trim());

      const data = await api<{ reports: ReportSummary[]; stats: ReportStats }>(`/api/v1/school/conduct/reports?${q.toString()}`);
      setReports(data.reports);
      setStats(data.stats);
    } catch (err: any) {
      alert(err?.message || "Failed to load reports.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadData();
  }, [statusFilter, severityFilter, sensitiveFilter]);

  async function openAdminCreateModal() {
    setShowAdminCreateModal(true);
    if (eligibleStudents.length === 0) {
      try {
        const data = await api<{ students: EligibleStudent[]; sections: EligibleSection[]; academicYears: AcademicYearOption[] }>(
          "/api/v1/school/conduct/eligible-students"
        );
        setEligibleStudents(data.students);
        setEligibleSections(data.sections || []);
        setAcademicYears(data.academicYears || []);

        if (data.students.length > 0) {
          const first = data.students[0];
          setAdminYearId(first.academicYearId);
          setAdminClassLabel(first.classLabel);
          setAdminSectionId(first.sectionId);
        }
      } catch (err: any) {
        alert(err?.message || "Failed to load students.");
      }
    }
  }

  // Cascading lists for Admin Direct Creation
  const availableYears = Array.from(
    new Map(eligibleStudents.map((s) => [s.academicYearId, { id: s.academicYearId, name: s.academicYearName }])).values()
  );

  const availableClasses = Array.from(
    new Set(
      eligibleStudents
        .filter((s) => !adminYearId || s.academicYearId === adminYearId)
        .map((s) => s.classLabel)
    )
  );

  const availableSections = Array.from(
    new Map(
      eligibleStudents
        .filter(
          (s) =>
            (!adminYearId || s.academicYearId === adminYearId) &&
            (!adminClassLabel || s.classLabel === adminClassLabel)
        )
        .map((s) => [s.sectionId, { id: s.sectionId, name: s.sectionName }])
    ).values()
  );

  const filteredStudents = eligibleStudents.filter((s) => {
    if (adminYearId && s.academicYearId !== adminYearId) return false;
    if (adminClassLabel && s.classLabel !== adminClassLabel) return false;
    if (adminSectionId && s.sectionId !== adminSectionId) return false;
    return true;
  });

  const selectedStudentObj = eligibleStudents.find((s) => s.enrollmentId === selectedEnrollmentId);

  function saveConductDraft() {
    try {
      localStorage.setItem(
        CONDUCT_DRAFT_KEY,
        JSON.stringify({
          adminYearId,
          adminClassLabel,
          adminSectionId,
          selectedEnrollmentId,
          adminIsPositive,
          adminCategory,
          adminSeverity,
          adminTitle,
          adminDescription,
          adminAudience,
          savedAt: new Date().toISOString(),
        }),
      );
      setHasSavedDraft(true);
      setShowAdminCreateModal(false);
      setBannerError("");
      setBannerSuccess("Conduct report draft saved. Click 'Resume Draft' anytime to continue.");
    } catch {
      setBannerError("Could not save draft in browser storage.");
    }
  }

  function resumeConductDraft() {
    try {
      const raw = localStorage.getItem(CONDUCT_DRAFT_KEY);
      if (!raw) return;
      const d = JSON.parse(raw);
      void openAdminCreateModal().then(() => {
        if (d.adminYearId) setAdminYearId(d.adminYearId);
        if (d.adminClassLabel) setAdminClassLabel(d.adminClassLabel);
        if (d.adminSectionId) setAdminSectionId(d.adminSectionId);
        if (d.selectedEnrollmentId) setSelectedEnrollmentId(d.selectedEnrollmentId);
        if (typeof d.adminIsPositive === "boolean") setAdminIsPositive(d.adminIsPositive);
        if (d.adminCategory) setAdminCategory(d.adminCategory);
        if (d.adminSeverity) setAdminSeverity(d.adminSeverity);
        if (d.adminTitle) setAdminTitle(d.adminTitle);
        if (d.adminDescription) setAdminDescription(d.adminDescription);
        if (d.adminAudience) setAdminAudience(d.adminAudience);
      });
    } catch {
      setBannerError("Saved draft could not be loaded.");
    }
  }

  function discardConductDraft() {
    try {
      localStorage.removeItem(CONDUCT_DRAFT_KEY);
      setHasSavedDraft(false);
    } catch {
      // ignore
    }
  }

  async function handleAdminCreateSubmit() {
    if (!selectedEnrollmentId) {
      alert("Please select a student.");
      return;
    }
    if (!adminTitle.trim() || adminTitle.length < 3) {
      alert("Please enter a report title.");
      return;
    }
    if (!adminDescription.trim() || adminDescription.length < 5) {
      alert("Please enter incident description.");
      return;
    }

    const st = eligibleStudents.find((s) => s.enrollmentId === selectedEnrollmentId);
    if (!st) return;

    setAdminSubmitting(true);
    try {
      await api("/api/v1/school/conduct/reports", {
        method: "POST",
        body: JSON.stringify({
          studentId: st.studentId,
          enrollmentId: st.enrollmentId,
          category: adminCategory,
          severity: adminSeverity,
          isPositive: adminIsPositive,
          incidentDate: new Date(adminDate).toISOString(),
          location: adminLocation.trim(),
          title: adminTitle.trim(),
          description: adminDescription.trim(),
          actionsTakenByTeacher: adminActionsTaken.trim(),
          sharingAudience: adminAudience,
          status: "RESOLVED",
        }),
      });

      setShowAdminCreateModal(false);
      resetAdminForm();
      discardConductDraft();
      await loadData();
      setBannerError("");
      setBannerSuccess("Conduct report created and sharing options applied successfully.");
    } catch (err: any) {
      setBannerError(err?.message || "Failed to create report.");
    } finally {
      setAdminSubmitting(false);
    }
  }

  function resetAdminForm() {
    setSelectedEnrollmentId("");
    setAdminTitle("");
    setAdminDescription("");
    setAdminActionsTaken("");
    setAdminLocation("");
    setAdminIsPositive(false);
    setAdminCategory("CLASSROOM_DISRUPTION");
    setAdminSeverity("LOW");
    setAdminAudience("INTERNAL_ONLY");
    setAdminDate(new Date().toISOString().slice(0, 16));
  }

  async function openReportDetail(id: string) {
    setSelectedReportId(id);
    try {
      const data = await api<{ report: FullReportDetail; staffOptions: StaffOption[] }>(`/api/v1/school/conduct/reports/${id}`);
      setDetail(data.report);
      setStaffOptions(data.staffOptions);
      setNewStatus(data.report.status);
      setSelectedAssignee(data.report.assignee?.id || "");
    } catch (err: any) {
      alert(err?.message || "Failed to load report detail.");
    }
  }

  async function handleAcceptApprove() {
    if (!detail) return;
    setActionLoading(true);
    try {
      await api(`/api/v1/school/conduct/reports/${detail.id}/status`, {
        method: "POST",
        body: JSON.stringify({
          status: "UNDER_REVIEW",
          comment: "Accepted and approved by school administration.",
        }),
      });
      await openReportDetail(detail.id);
      await loadData();
      setBannerError("");
      setBannerSuccess("Report accepted and approved successfully. You can now update sharing preferences.");
    } catch (err: any) {
      setBannerError(err?.message || "Failed to approve report.");
    } finally {
      setActionLoading(false);
    }
  }

  async function handleStatusChange() {
    if (!detail) return;
    setActionLoading(true);
    try {
      await api(`/api/v1/school/conduct/reports/${detail.id}/status`, {
        method: "POST",
        body: JSON.stringify({
          status: newStatus,
          comment: statusComment.trim() || undefined,
        }),
      });
      setStatusComment("");
      await openReportDetail(detail.id);
      await loadData();
    } catch (err: any) {
      alert(err?.message || "Failed to update status.");
    } finally {
      setActionLoading(false);
    }
  }

  async function handleAssigneeChange(assigneeId: string) {
    if (!detail) return;
    setActionLoading(true);
    try {
      await api(`/api/v1/school/conduct/reports/${detail.id}/assign`, {
        method: "POST",
        body: JSON.stringify({ assignedToUserId: assigneeId || null }),
      });
      setSelectedAssignee(assigneeId);
      await openReportDetail(detail.id);
      await loadData();
    } catch (err: any) {
      alert(err?.message || "Failed to assign case.");
    } finally {
      setActionLoading(false);
    }
  }

  async function handleSetSharingAudience(mode: "INTERNAL_ONLY" | "PARENT_ONLY" | "STUDENT_ONLY" | "PARENT_AND_STUDENT") {
    if (!detail) return;
    if (detail.isSensitive) {
      alert("Safeguarding incidents cannot be shared with parent or student.");
      return;
    }

    const isParentVisible = mode === "PARENT_ONLY" || mode === "PARENT_AND_STUDENT";
    const isStudentVisible = mode === "STUDENT_ONLY" || mode === "PARENT_AND_STUDENT";

    setActionLoading(true);
    try {
      await api(`/api/v1/school/conduct/reports/${detail.id}/visibility`, {
        method: "POST",
        body: JSON.stringify({
          isParentVisible,
          isStudentVisible,
          comment: `Sharing audience updated by admin: ${mode}.`,
        }),
      });
      await openReportDetail(detail.id);
      await loadData();
    } catch (err: any) {
      alert(err?.message || "Failed to update visibility.");
    } finally {
      setActionLoading(false);
    }
  }

  async function handleSubmitDecision(e: React.FormEvent) {
    e.preventDefault();
    if (!detail) return;
    if (decisionReason.trim().length < 5) {
      alert("Please enter a decision reason (min 5 characters).");
      return;
    }
    setActionLoading(true);
    try {
      await api(`/api/v1/school/conduct/reports/${detail.id}/decision`, {
        method: "POST",
        body: JSON.stringify({
          decision: decisionMode,
          reason: decisionReason.trim(),
          ...(decisionMode === "ISSUE_FINE"
            ? {
              fineCategory: decisionFineCategory,
              amountCents: Math.round(Number(decisionFineAmountUsd) * 100),
              dueDate: decisionFineDueDate || null,
            }
            : {}),
        }),
      });
      setDecisionReason("");
      setDecisionFineDueDate("");
      setSelectedReportId(null);
      setDetail(null);
      await loadData();
      setBannerError("");
      setBannerSuccess(
        decisionMode === "ISSUE_FINE"
          ? "Disciplinary fine issued and conduct report resolved."
          : decisionMode === "WARNING_ONLY"
            ? "Warning recorded and conduct report resolved."
            : "Conduct report dismissed and closed.",
      );
    } catch (err: any) {
      setBannerError(err?.message || "Could not record decision.");
    } finally {
      setActionLoading(false);
    }
  }

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {/* Top Banner Header — Rich Balanced Blue */}
      <div className="relative overflow-hidden rounded-3xl border border-blue-500/30 bg-gradient-to-br from-blue-600 via-blue-700 to-sky-600 p-6 sm:p-8 text-white shadow-lg shadow-blue-600/15">
        <div className="pointer-events-none absolute right-0 top-0 -mr-16 -mt-16 h-64 w-64 rounded-full bg-white/10 blur-3xl" />
        <div className="relative flex flex-col gap-6 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-2">
            <div className="inline-flex items-center gap-2 rounded-full bg-white/15 px-3 py-1 text-xs font-semibold text-white border border-white/25 backdrop-blur-xs">
              <Shield className="h-3.5 w-3.5 text-blue-100" />
              <span>School Administration · Conduct &amp; Welfare Center</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-white">
              Student Conduct, Welfare &amp; Case Management
            </h1>
            <p className="text-sm text-blue-100 max-w-2xl leading-relaxed">
              Review teacher conduct reports, click <strong className="text-white">Accept / Approve</strong>, and configure
              sharing options with parents or students. Teacher identity is kept strictly confidential.
            </p>
          </div>

          <div className="flex items-center gap-3">
            <button
              onClick={() => loadData()}
              className="inline-flex items-center gap-1.5 rounded-2xl bg-white/15 hover:bg-white/25 border border-white/25 px-4 py-2.5 text-sm font-semibold text-white backdrop-blur-xs transition cursor-pointer"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
              <span>Refresh</span>
            </button>
            {hasSavedDraft && (
              <button
                type="button"
                onClick={resumeConductDraft}
                className="inline-flex items-center gap-2 rounded-2xl bg-amber-400 hover:bg-amber-300 px-4 py-2.5 text-sm font-bold text-slate-900 shadow-sm transition cursor-pointer"
              >
                <FileText className="h-4 w-4" />
                <span>Resume Draft</span>
              </button>
            )}
            <button
              onClick={openAdminCreateModal}
              className="inline-flex items-center gap-2.5 rounded-2xl bg-white hover:bg-blue-50 px-5 py-3 text-sm font-bold text-blue-700 shadow-sm transition transform hover:-translate-y-0.5 cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              <span>New Conduct Report</span>
            </button>
          </div>
        </div>

        {/* Stats Metrics */}
        <div className="mt-6 pt-6 border-t border-white/20 grid grid-cols-2 sm:grid-cols-5 gap-3">
          <div className="bg-white/15 border border-white/20 rounded-2xl p-3 backdrop-blur-xs">
            <span className="text-[11px] font-semibold text-blue-100 uppercase tracking-wider">Total Reports</span>
            <div className="text-xl font-bold text-white mt-1">{stats.total}</div>
          </div>
          <div className="bg-white/15 border border-white/20 rounded-2xl p-3 backdrop-blur-xs">
            <span className="text-[11px] font-semibold text-sky-100 uppercase tracking-wider">Submitted</span>
            <div className="text-xl font-bold text-white mt-1">{stats.submitted}</div>
          </div>
          <div className="bg-white/15 border border-white/20 rounded-2xl p-3 backdrop-blur-xs">
            <span className="text-[11px] font-semibold text-amber-200 uppercase tracking-wider">Under Review</span>
            <div className="text-xl font-bold text-amber-200 mt-1">{stats.underReview}</div>
          </div>
          <div className="bg-white/15 border border-white/20 rounded-2xl p-3 backdrop-blur-xs">
            <span className="text-[11px] font-semibold text-rose-200 uppercase tracking-wider">Action Required</span>
            <div className="text-xl font-bold text-rose-200 mt-1">{stats.actionRequired}</div>
          </div>
          <div className="bg-white/15 border border-white/20 rounded-2xl p-3 backdrop-blur-xs">
            <span className="text-[11px] font-semibold text-emerald-200 uppercase tracking-wider">Resolved</span>
            <div className="text-xl font-bold text-emerald-200 mt-1">{stats.resolved + stats.closed}</div>
          </div>
        </div>
      </div>

      {bannerSuccess && (
        <div className="flex items-center justify-between gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-800 shadow-2xs">
          <div className="flex items-center gap-2.5">
            <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0" />
            <span>{bannerSuccess}</span>
          </div>
          <button type="button" onClick={() => setBannerSuccess("")} className="text-xs font-bold text-emerald-700 hover:underline cursor-pointer">
            Dismiss
          </button>
        </div>
      )}

      {bannerError && (
        <div className="flex items-center justify-between gap-3 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-semibold text-rose-800 shadow-2xs">
          <div className="flex items-center gap-2.5">
            <AlertTriangle className="h-5 w-5 text-rose-600 shrink-0" />
            <span>{bannerError}</span>
          </div>
          <button type="button" onClick={() => setBannerError("")} className="text-xs font-bold text-rose-700 hover:underline cursor-pointer">
            Dismiss
          </button>
        </div>
      )}

      {!(selectedReportId && detail) && (
        <>
      {/* Filter and Search Bar */}
      <div className="flex flex-col gap-4 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative flex-1">
            <Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && loadData()}
              placeholder="Search student name, permanent ID, report number, or title..."
              className="w-full rounded-2xl border border-slate-200 py-2.5 pl-10 pr-4 text-sm focus:border-indigo-500 focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={severityFilter}
              onChange={(e) => setSeverityFilter(e.target.value)}
              className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 bg-white focus:outline-none"
            >
              <option value="ALL">All Severities</option>
              <option value="LOW">Low</option>
              <option value="MEDIUM">Medium</option>
              <option value="HIGH">High</option>
              <option value="URGENT">Urgent</option>
            </select>

            <select
              value={sensitiveFilter}
              onChange={(e) => setSensitiveFilter(e.target.value)}
              className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 bg-white focus:outline-none"
            >
              <option value="ALL">All Levels</option>
              <option value="TRUE">Safeguarding Only</option>
              <option value="FALSE">Standard Only</option>
            </select>

            <button
              onClick={() => loadData()}
              className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-bold text-white hover:bg-slate-800 transition"
            >
              Filter
            </button>
          </div>
        </div>

        {/* Status Pills */}
        <div className="flex items-center gap-2 overflow-x-auto pt-3 border-t border-slate-100">
          <span className="text-xs font-bold text-slate-400 uppercase tracking-wider mr-1">Status:</span>
          {["ALL", "SUBMITTED", "UNDER_REVIEW", "ACTION_REQUIRED", "RESOLVED", "CLOSED"].map((st) => (
            <button
              key={st}
              onClick={() => setStatusFilter(st)}
              className={`rounded-xl px-3.5 py-1.5 text-xs font-bold transition shrink-0 ${statusFilter === st
                ? "bg-indigo-600 text-white shadow-md shadow-indigo-600/20"
                : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                }`}
            >
              {st === "ALL" ? "All" : statusStyles[st]?.label || st}
            </button>
          ))}
        </div>
      </div>

      {/* Reports Table */}
      {loading ? (
        <div className="flex h-64 items-center justify-center rounded-3xl border border-slate-200 bg-white">
          <RefreshCw className="h-7 w-7 animate-spin text-indigo-600" />
        </div>
      ) : reports.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-slate-200 bg-white p-12 text-center">
          <FileText className="mx-auto h-10 w-10 text-slate-300" />
          <h4 className="mt-3 text-base font-bold text-slate-800">No reports found</h4>
          <p className="mt-1 text-sm text-slate-500">Try adjusting your filters or create a new direct report.</p>
        </div>
      ) : (
        <div className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px] text-left text-sm text-slate-700">
              <thead className="bg-slate-50/80 border-b border-slate-200 text-[11px] uppercase font-extrabold text-slate-500 tracking-wider whitespace-nowrap">
                <tr>
                  <th className="px-5 py-4 whitespace-nowrap">Report #</th>
                  <th className="px-5 py-4 whitespace-nowrap">Student</th>
                  <th className="px-5 py-4 whitespace-nowrap">Incident</th>
                  <th className="px-5 py-4 whitespace-nowrap">Reporter</th>
                  <th className="px-5 py-4 whitespace-nowrap">Status</th>
                  <th className="px-5 py-4 whitespace-nowrap">Sharing Audience</th>
                  <th className="px-5 py-4 text-right whitespace-nowrap">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {reports.map((r) => {
                  const statusStyle = statusStyles[r.status] || statusStyles.DRAFT;
                  return (
                    <tr
                      key={r.id}
                      onClick={() => openReportDetail(r.id)}
                      className="hover:bg-indigo-50/40 transition cursor-pointer"
                    >
                      <td className="px-5 py-4 font-mono font-bold text-xs text-indigo-700">{r.reportNumber}</td>
                      <td className="px-5 py-4">
                        <div className="font-bold text-slate-900">{r.studentName}</div>
                        <div className="text-xs text-slate-400">
                          {r.classLabel} · Section {r.sectionName} · ID: {r.studentPermanentId}
                        </div>
                      </td>
                      <td className="px-5 py-4 max-w-xs">
                        <div className="font-semibold text-slate-900 truncate">{r.title}</div>
                        <div className="text-xs text-slate-400 flex items-center gap-1.5 mt-0.5">
                          {r.isPositive ? (
                            <span className="text-emerald-700 font-bold bg-emerald-50 px-2 py-0.5 rounded-md">
                              Merit
                            </span>
                          ) : (
                            <span className="text-rose-700 font-bold bg-rose-50 px-2 py-0.5 rounded-md">
                              Misconduct
                            </span>
                          )}
                          <span>· {new Date(r.incidentDate).toLocaleDateString()}</span>
                        </div>
                      </td>
                      <td className="px-5 py-4">
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-800 bg-slate-100 px-2.5 py-1 rounded-xl">
                          <User className="h-3.5 w-3.5 text-slate-500" />
                          {r.reporterName}
                        </span>
                      </td>
                      <td className="px-5 py-4">
                        <span className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1 text-xs font-bold ${statusStyle.badge}`}>
                          <span className={`h-1.5 w-1.5 rounded-full ${statusStyle.dot}`} />
                          {statusStyle.label}
                        </span>
                      </td>
                      <td className="px-5 py-4">
                        {r.isSensitive ? (
                          <span className="inline-flex items-center gap-1 text-[11px] font-bold text-rose-700 bg-rose-50 px-2.5 py-1 rounded-lg border border-rose-200">
                            <Lock className="h-3 w-3" /> Safeguarding Restricted
                          </span>
                        ) : (
                          <div className="flex items-center gap-1 text-xs">
                            {r.isParentVisible && r.isStudentVisible ? (
                              <span className="bg-indigo-50 text-indigo-700 border border-indigo-200 px-2.5 py-1 rounded-lg font-bold text-[11px]">
                                🌟 Parent & Student
                              </span>
                            ) : r.isParentVisible ? (
                              <span className="bg-emerald-50 text-emerald-700 border border-emerald-200 px-2.5 py-1 rounded-lg font-bold text-[11px]">
                                👨‍👩‍👧 Parent Only
                              </span>
                            ) : r.isStudentVisible ? (
                              <span className="bg-blue-50 text-blue-700 border border-blue-200 px-2.5 py-1 rounded-lg font-bold text-[11px]">
                                🎓 Student Only
                              </span>
                            ) : (
                              <span className="bg-slate-100 text-slate-600 border border-slate-200 px-2.5 py-1 rounded-lg text-[11px] font-medium">
                                🔒 Internal Only
                              </span>
                            )}
                          </div>
                        )}
                      </td>
                      <td className="px-5 py-4 text-right">
                        <button className="rounded-xl p-2 text-slate-400 hover:text-indigo-600 hover:bg-slate-100 transition">
                          <ChevronRight className="h-5 w-5" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
        </>
      )}

      {/* ADMIN DIRECT REPORT CREATION MODAL */}
      {showAdminCreateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-sm overflow-y-auto animate-in fade-in duration-150">
          <div className="relative w-full max-w-3xl rounded-3xl bg-white p-6 sm:p-8 shadow-2xl my-8 space-y-6">
            <div className="flex items-center justify-between border-b border-slate-100 pb-4">
              <div>
                <span className="text-xs font-extrabold uppercase tracking-widest text-indigo-600">
                  School Admin Direct Action
                </span>
                <h3 className="text-xl font-bold text-slate-900 mt-0.5">New Conduct Report</h3>
                <p className="text-xs text-slate-500">
                  Record a direct conduct or welfare report for a student and configure sharing settings.
                </p>
              </div>
              <button
                onClick={() => setShowAdminCreateModal(false)}
                className="rounded-2xl p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-600 transition"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-6 max-h-[75vh] overflow-y-auto pr-1">
              {/* STEP 1: CASCADING STUDENT SELECTOR (Year -> Class -> Section -> Student) */}
              <div className="rounded-2xl border border-slate-200 bg-slate-50/60 p-4 sm:p-5 space-y-4">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-700 block">
                  1. Select Student
                </span>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">Academic Year</label>
                    <select
                      value={adminYearId}
                      onChange={(e) => {
                        setAdminYearId(e.target.value);
                        setSelectedEnrollmentId("");
                      }}
                      className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold focus:outline-none"
                    >
                      {availableYears.map((yr) => (
                        <option key={yr.id} value={yr.id}>
                          {yr.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">Class / Form</label>
                    <select
                      value={adminClassLabel}
                      onChange={(e) => {
                        setAdminClassLabel(e.target.value);
                        setSelectedEnrollmentId("");
                      }}
                      className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold focus:outline-none"
                    >
                      {availableClasses.map((cls) => (
                        <option key={cls} value={cls}>
                          {cls}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">Section</label>
                    <select
                      value={adminSectionId}
                      onChange={(e) => {
                        setAdminSectionId(e.target.value);
                        setSelectedEnrollmentId("");
                      }}
                      className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold focus:outline-none"
                    >
                      {availableSections.map((sec) => (
                        <option key={sec.id} value={sec.id}>
                          Section {sec.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Choose Student *</label>
                  <select
                    value={selectedEnrollmentId}
                    onChange={(e) => setSelectedEnrollmentId(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm font-bold text-slate-900 focus:outline-none"
                  >
                    <option value="">-- Choose student --</option>
                    {filteredStudents.map((st) => (
                      <option key={st.enrollmentId} value={st.enrollmentId}>
                        {st.name} (ID: {st.permanentId} · Roll #{st.rollNumber})
                      </option>
                    ))}
                  </select>
                </div>

                {selectedStudentObj && (
                  <div className="flex items-center gap-3 rounded-xl bg-white p-3 border border-indigo-200">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-600 text-white font-bold text-sm">
                      {selectedStudentObj.name.slice(0, 2).toUpperCase()}
                    </div>
                    <div>
                      <div className="text-sm font-bold text-slate-900">{selectedStudentObj.name}</div>
                      <div className="text-xs text-slate-500">
                        Permanent ID: {selectedStudentObj.permanentId} · {selectedStudentObj.classLabel} (Section {selectedStudentObj.sectionName})
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* STEP 2: MISCONDUCT VS MERIT */}
              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setAdminIsPositive(false);
                    setAdminCategory("CLASSROOM_DISRUPTION");
                  }}
                  className={`flex flex-col items-center justify-center rounded-2xl border-2 p-4 text-center transition ${!adminIsPositive
                    ? "border-rose-500 bg-rose-50/60 text-rose-950 shadow-sm"
                    : "border-slate-200 bg-white text-slate-600 hover:border-slate-300"
                    }`}
                >
                  <AlertTriangle className={`h-6 w-6 ${!adminIsPositive ? "text-rose-600" : "text-slate-400"}`} />
                  <span className="mt-2 text-sm font-bold">Misconduct / Incident</span>
                  <span className="text-[11px] text-slate-500 mt-0.5">Disruption, lateness, rules violation</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setAdminIsPositive(true);
                    setAdminCategory("POSITIVE_CONDUCT");
                    setAdminSeverity("LOW");
                  }}
                  className={`flex flex-col items-center justify-center rounded-2xl border-2 p-4 text-center transition ${adminIsPositive
                    ? "border-emerald-500 bg-emerald-50/60 text-emerald-950 shadow-sm"
                    : "border-slate-200 bg-white text-slate-600 hover:border-slate-300"
                    }`}
                >
                  <Sparkles className={`h-6 w-6 ${adminIsPositive ? "text-emerald-600" : "text-slate-400"}`} />
                  <span className="mt-2 text-sm font-bold">Merit / Commendation</span>
                  <span className="text-[11px] text-slate-500 mt-0.5">Good behavior, leadership, effort</span>
                </button>
              </div>

              {/* STEP 3: CATEGORY, SEVERITY & DATE */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Category *</label>
                  <select
                    value={adminCategory}
                    onChange={(e) => setAdminCategory(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold focus:outline-none"
                  >
                    {adminIsPositive ? (
                      <option value="POSITIVE_CONDUCT">Merit / Commendation</option>
                    ) : (
                      <>
                        <option value="CLASSROOM_DISRUPTION">Classroom Disruption</option>
                        <option value="REPEATED_LATENESS">Repeated Lateness</option>
                        <option value="UNEXCUSED_ABSENCE">Unexcused Absence</option>
                        <option value="PEER_CONFLICT">Peer Conflict</option>
                        <option value="ACADEMIC_DISHONESTY">Academic Dishonesty</option>
                        <option value="PROPERTY_DAMAGE">Property Damage</option>
                        <option value="WELFARE_CONCERN">Welfare Concern</option>
                        <option value="OTHER">Other Incident</option>
                      </>
                    )}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Severity</label>
                  <select
                    value={adminSeverity}
                    onChange={(e) => setAdminSeverity(e.target.value as any)}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold focus:outline-none"
                  >
                    <option value="LOW">Low</option>
                    <option value="MEDIUM">Medium</option>
                    <option value="HIGH">High</option>
                    <option value="URGENT">Urgent</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1 flex items-center gap-1">
                    <Calendar className="h-3.5 w-3.5 text-indigo-600" />
                    Incident Date *
                  </label>
                  <input
                    type="datetime-local"
                    value={adminDate}
                    onChange={(e) => setAdminDate(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold focus:outline-none"
                  />
                </div>
              </div>

              {/* STEP 4: TITLE & DESCRIPTION */}
              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Report Title *</label>
                  <input
                    type="text"
                    value={adminTitle}
                    onChange={(e) => setAdminTitle(e.target.value)}
                    placeholder="e.g. Repeated classroom disruption notice"
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-semibold focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Factual Description *
                  </label>
                  <textarea
                    rows={3}
                    value={adminDescription}
                    onChange={(e) => setAdminDescription(e.target.value)}
                    placeholder="Enter factual incident details..."
                    className="w-full rounded-xl border border-slate-200 bg-white p-3 text-sm focus:outline-none leading-relaxed"
                  />
                </div>
              </div>

              {/* STEP 5: SHARING AUDIENCE SELECTOR */}
              <div className="rounded-2xl border-2 border-indigo-100 bg-indigo-50/30 p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-extrabold uppercase tracking-wider text-indigo-950">
                    Sharing Audience Decision
                  </span>
                  <span className="text-xs text-indigo-700">Can remain internal or be shared with guardians/students</span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  <button
                    type="button"
                    onClick={() => setAdminAudience("INTERNAL_ONLY")}
                    className={`rounded-2xl p-3 text-center border-2 transition ${adminAudience === "INTERNAL_ONLY"
                      ? "bg-slate-900 text-white border-slate-900 shadow-md"
                      : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
                      }`}
                  >
                    <div className="text-xs font-bold">🔒 Internal Only</div>
                    <div className="text-[10px] text-slate-300 mt-0.5">School History</div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setAdminAudience("PARENT_ONLY")}
                    className={`rounded-2xl p-3 text-center border-2 transition ${adminAudience === "PARENT_ONLY"
                      ? "bg-emerald-600 text-white border-emerald-600 shadow-md"
                      : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
                      }`}
                  >
                    <div className="text-xs font-bold">👨‍👩‍👧 Parent</div>
                    <div className="text-[10px] text-emerald-100 mt-0.5">Share with Parent</div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setAdminAudience("STUDENT_ONLY")}
                    className={`rounded-2xl p-3 text-center border-2 transition ${adminAudience === "STUDENT_ONLY"
                      ? "bg-blue-600 text-white border-blue-600 shadow-md"
                      : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
                      }`}
                  >
                    <div className="text-xs font-bold">🎓 Student</div>
                    <div className="text-[10px] text-blue-100 mt-0.5">Share with Student</div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setAdminAudience("PARENT_AND_STUDENT")}
                    className={`rounded-2xl p-3 text-center border-2 transition ${adminAudience === "PARENT_AND_STUDENT"
                      ? "bg-indigo-600 text-white border-indigo-600 shadow-md"
                      : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
                      }`}
                  >
                    <div className="text-xs font-bold">🌟 Both</div>
                    <div className="text-[10px] text-indigo-100 mt-0.5">Parent & Student</div>
                  </button>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
              <button
                type="button"
                onClick={saveConductDraft}
                className="rounded-xl border border-amber-300 bg-amber-50 hover:bg-amber-100 px-4 py-2 text-sm font-bold text-amber-900 cursor-pointer"
              >
                Save as Draft
              </button>
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setShowAdminCreateModal(false)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={adminSubmitting}
                  onClick={handleAdminCreateSubmit}
                  className="rounded-xl bg-blue-600 hover:bg-blue-700 px-6 py-2.5 text-sm font-bold text-white shadow-sm transition disabled:opacity-50 cursor-pointer"
                >
                  {adminSubmitting ? "Saving..." : "Save Conduct Report"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* FULL DETAIL & REVIEW PAGE (Normal Page View) */}
      {selectedReportId && detail && (
        <div className="rounded-3xl border border-slate-200 bg-white shadow-sm overflow-hidden">
          <div className="flex flex-col flex-1">
            {/* Header */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-6 py-4 bg-gradient-to-r from-slate-50 via-blue-50/50 to-teal-50/40">
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedReportId(null);
                    setDetail(null);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-100 cursor-pointer shadow-2xs"
                >
                  ← Back to Reports
                </button>
                <span className="font-mono text-lg font-black text-blue-700">{detail.reportNumber}</span>
                <span className={`rounded-xl border px-3 py-1 text-xs font-bold ${statusStyles[detail.status]?.badge}`}>
                  {statusStyles[detail.status]?.label || detail.status}
                </span>
                {detail.isPositive ? (
                  <span className="rounded-lg bg-emerald-100 border border-emerald-200 px-2.5 py-0.5 text-xs font-bold text-emerald-800">
                    Merit
                  </span>
                ) : (
                  <span className="rounded-lg bg-rose-100 border border-rose-200 px-2.5 py-0.5 text-xs font-bold text-rose-800">
                    Incident
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={() => {
                  setSelectedReportId(null);
                  setDetail(null);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-rose-50 hover:text-rose-700 hover:border-rose-200 transition cursor-pointer"
              >
                <X className="h-4 w-4" />
                <span>Close</span>
              </button>
            </div>

            <div className="p-6 space-y-6 flex-1">
              {/* 1. REPORTER BANNER - Visible to School Admin Only */}
              <div className="flex items-center justify-between rounded-2xl bg-indigo-50/70 p-4 border border-indigo-200">
                <div className="flex items-center gap-3">
                  <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-indigo-600 text-white font-bold text-base shadow-sm">
                    <User className="h-5 w-5" />
                  </div>
                  <div>
                    <div className="text-[11px] font-bold text-indigo-700 uppercase tracking-wider">
                      Reported by Teacher
                    </div>
                    <div className="text-sm font-bold text-slate-900">{detail.reporter.name}</div>
                    <div className="text-xs text-slate-500">{detail.reporter.email}</div>
                  </div>
                </div>
                <span className="rounded-xl bg-white px-3 py-1 text-xs font-bold text-indigo-900 border border-indigo-200 shadow-sm">
                  Registered Teacher
                </span>
              </div>

              {/* 2. STRICT PRIVACY REASSURANCE BANNER */}
              <div className="rounded-2xl bg-amber-50/70 p-4 text-xs text-amber-950 border border-amber-200 flex items-start gap-3">
                <ShieldCheck className="h-5 w-5 shrink-0 text-amber-600 mt-0.5" />
                <div className="space-y-0.5 leading-relaxed">
                  <span className="font-bold">Teacher Privacy Protection:</span>
                  <p>
                    The teacher's identity (<strong>{detail.reporter.name}</strong>){" "}
                    <strong>WILL NEVER BE SHOWN</strong> to student or parents when shared. The report is presented
                    officially from <em>School Administration</em>.
                  </p>
                </div>
              </div>

              {/* 3. ACCEPT / APPROVE ACTION (Prominent CTA if Submitted) */}
              {detail.status === "SUBMITTED" && (
                <div className="rounded-2xl border-2 border-indigo-300 bg-gradient-to-r from-indigo-50 to-purple-50 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-sm">
                  <div>
                    <span className="inline-flex items-center gap-1 text-[11px] font-bold text-indigo-700 uppercase tracking-wider bg-indigo-100 px-2 py-0.5 rounded-md">
                      Step 1
                    </span>
                    <h4 className="text-base font-bold text-indigo-950 mt-1">Accept & Approve Report</h4>
                    <p className="text-xs text-indigo-800/80 mt-0.5">
                      Click to accept the teacher's report and activate sharing controls.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={actionLoading}
                    onClick={handleAcceptApprove}
                    className="inline-flex items-center justify-center gap-2 rounded-2xl bg-indigo-600 hover:bg-indigo-700 px-6 py-3 text-sm font-bold text-white shadow-lg shadow-indigo-600/20 transition transform hover:-translate-y-0.5 shrink-0"
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    <span>Accept / Approve Report</span>
                  </button>
                </div>
              )}

              {/* 3b. SCHOOL ADMIN REVIEW DECISION (ISSUE_FINE | WARNING_ONLY | DISMISS_REPORT) */}
              <div className="rounded-2xl border border-slate-200 p-5 space-y-4 bg-white">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-extrabold uppercase tracking-wider text-slate-800">
                    School Admin Review &amp; Decision
                  </span>
                  {detail.adminDecision && (
                    <span className="inline-flex items-center rounded-md bg-slate-100 border border-slate-200 px-2 py-0.5 text-[11px] font-bold text-slate-700">
                      Decision: {detail.adminDecision.replace(/_/g, " ")}
                    </span>
                  )}
                </div>

                {detail.fine && (
                  <div className="rounded-xl border border-teal-200 bg-teal-50/50 p-3.5 text-xs space-y-1">
                    <div className="flex items-center justify-between font-bold text-[#0F766E]">
                      <span>Linked Disciplinary Fine: {detail.fine.invoiceNumber}</span>
                      <span>{detail.fine.status}</span>
                    </div>
                    <div className="text-slate-700">
                      {detail.fine.fineCategoryLabel} · Amount: ${(detail.fine.amountCents / 100).toFixed(2)} · Paid: ${(detail.fine.paidCents / 100).toFixed(2)}
                      {detail.fine.refundedCents > 0 ? ` · Refunded: $${(detail.fine.refundedCents / 100).toFixed(2)}` : ""}
                    </div>
                    {detail.fine.cancelledAt && (
                      <div className="text-slate-600">Cancelled: {detail.fine.cancelReason}</div>
                    )}
                  </div>
                )}

                {detail.adminDecision && detail.decisionReason && !detail.fine && (
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700">
                    <div className="font-bold">{detail.adminDecision.replace(/_/g, " ")}</div>
                    <div>{detail.decisionReason}</div>
                  </div>
                )}

                {!detail.fine && (
                  <form onSubmit={handleSubmitDecision} className="space-y-3">
                    <div className="grid grid-cols-3 gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setDecisionMode("ISSUE_FINE");
                          if (!decisionReason) setDecisionReason(detail.description.slice(0, 200));
                        }}
                        className={`rounded-xl border-2 px-3 py-2 text-xs font-bold transition cursor-pointer ${decisionMode === "ISSUE_FINE"
                          ? "border-[#0F766E] bg-[#0F766E] text-white"
                          : "border-slate-200 bg-white text-slate-700 hover:bg-teal-50"
                          }`}
                      >
                        Issue Fine
                      </button>
                      <button
                        type="button"
                        onClick={() => setDecisionMode("WARNING_ONLY")}
                        className={`rounded-xl border-2 px-3 py-2 text-xs font-bold transition cursor-pointer ${decisionMode === "WARNING_ONLY"
                          ? "border-amber-500 bg-amber-500 text-white"
                          : "border-slate-200 bg-white text-slate-700 hover:bg-amber-50"
                          }`}
                      >
                        Warning Only
                      </button>
                      <button
                        type="button"
                        onClick={() => setDecisionMode("DISMISS_REPORT")}
                        className={`rounded-xl border-2 px-3 py-2 text-xs font-bold transition cursor-pointer ${decisionMode === "DISMISS_REPORT"
                          ? "border-slate-800 bg-slate-800 text-white"
                          : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                          }`}
                      >
                        Dismiss Report
                      </button>
                    </div>

                    {decisionMode === "ISSUE_FINE" && (
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                        <label className="text-xs font-bold text-slate-700">
                          Fine Category
                          <select
                            value={decisionFineCategory}
                            onChange={(e) => setDecisionFineCategory(e.target.value)}
                            className="mt-1 h-9 w-full rounded-xl border border-slate-200 px-2.5 text-xs font-semibold"
                          >
                            {FINE_CATEGORIES.map((c) => (
                              <option key={c.value} value={c.value}>{c.label}</option>
                            ))}
                          </select>
                        </label>
                        <label className="text-xs font-bold text-slate-700">
                          Amount (USD)
                          <input
                            type="number"
                            min="0.5"
                            step="0.01"
                            value={decisionFineAmountUsd}
                            onChange={(e) => setDecisionFineAmountUsd(e.target.value)}
                            className="mt-1 h-9 w-full rounded-xl border border-slate-200 px-3 text-xs font-bold"
                            required
                          />
                        </label>
                        <label className="text-xs font-bold text-slate-700">
                          Due Date (optional)
                          <input
                            type="date"
                            value={decisionFineDueDate}
                            onChange={(e) => setDecisionFineDueDate(e.target.value)}
                            className="mt-1 h-9 w-full rounded-xl border border-slate-200 px-2.5 text-xs"
                          />
                        </label>
                      </div>
                    )}

                    <textarea
                      rows={2}
                      value={decisionReason}
                      onChange={(e) => setDecisionReason(e.target.value)}
                      placeholder="Decision reason / fine description (min 5 chars)..."
                      className="w-full rounded-xl border border-slate-200 p-2.5 text-xs"
                      required
                      minLength={5}
                    />

                    <div className="flex items-center justify-end gap-2.5 pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          setDecisionReason("");
                          setDecisionFineDueDate("");
                          setSelectedReportId(null);
                          setDetail(null);
                        }}
                        className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-100 cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        disabled={actionLoading}
                        className="rounded-xl bg-[#0F766E] px-5 py-2 text-xs font-bold text-white hover:bg-teal-700 disabled:opacity-50 cursor-pointer shadow-xs"
                      >
                        {actionLoading ? "Saving..." : `Confirm ${decisionMode.replace(/_/g, " ")}`}
                      </button>
                    </div>
                  </form>
                )}
              </div>

              {/* 4. SHARING CONTROL MATRIX */}
              <div className="rounded-2xl border border-slate-200 p-5 space-y-3.5 bg-slate-50/60">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-extrabold uppercase tracking-wider text-slate-800">
                    Sharing Control Matrix
                  </span>
                  <span className="text-xs text-slate-500">School Admin Decision</span>
                </div>

                {detail.isSensitive ? (
                  <div className="rounded-xl bg-rose-50 p-3.5 text-xs text-rose-800 border border-rose-200 font-semibold flex items-center gap-2">
                    <Lock className="h-4 w-4 shrink-0 text-rose-600" />
                    <span>Safeguarding Restricted: For safety reasons, this report cannot be shared with parent or student.</span>
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                      {/* Option 1: Internal Only */}
                      <button
                        type="button"
                        disabled={actionLoading}
                        onClick={() => handleSetSharingAudience("INTERNAL_ONLY")}
                        className={`rounded-2xl p-3.5 text-center border-2 transition cursor-pointer ${
                          !detail.isParentVisible && !detail.isStudentVisible
                            ? "bg-slate-900 text-white border-slate-900 shadow-md ring-2 ring-slate-900/10"
                            : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
                        }`}
                      >
                        <div className="text-xs font-extrabold">🔒 Internal Only</div>
                        <div className={`text-[10px] mt-1 ${!detail.isParentVisible && !detail.isStudentVisible ? "text-slate-300" : "text-slate-500"}`}>School History Only</div>
                      </button>

                      {/* Option 2: Parent Only */}
                      <button
                        type="button"
                        disabled={actionLoading}
                        onClick={() => handleSetSharingAudience("PARENT_ONLY")}
                        className={`rounded-2xl p-3.5 text-center border-2 transition cursor-pointer ${
                          detail.isParentVisible && !detail.isStudentVisible
                            ? "bg-emerald-600 text-white border-emerald-600 shadow-md ring-2 ring-emerald-600/10"
                            : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
                        }`}
                      >
                        <div className="text-xs font-extrabold">👨‍👩‍👧 Parent</div>
                        <div className={`text-[10px] mt-1 ${detail.isParentVisible && !detail.isStudentVisible ? "text-emerald-100" : "text-slate-500"}`}>Share with Parent</div>
                      </button>

                      {/* Option 3: Student Only */}
                      <button
                        type="button"
                        disabled={actionLoading}
                        onClick={() => handleSetSharingAudience("STUDENT_ONLY")}
                        className={`rounded-2xl p-3.5 text-center border-2 transition cursor-pointer ${
                          !detail.isParentVisible && detail.isStudentVisible
                            ? "bg-blue-600 text-white border-blue-600 shadow-md ring-2 ring-blue-600/10"
                            : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
                        }`}
                      >
                        <div className="text-xs font-extrabold">🎓 Student</div>
                        <div className={`text-[10px] mt-1 ${!detail.isParentVisible && detail.isStudentVisible ? "text-blue-100" : "text-slate-500"}`}>Share with Student</div>
                      </button>

                      {/* Option 4: Both */}
                      <button
                        type="button"
                        disabled={actionLoading}
                        onClick={() => handleSetSharingAudience("PARENT_AND_STUDENT")}
                        className={`rounded-2xl p-3.5 text-center border-2 transition cursor-pointer ${
                          detail.isParentVisible && detail.isStudentVisible
                            ? "bg-[#0F766E] text-white border-[#0F766E] shadow-md ring-2 ring-teal-600/15"
                            : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
                        }`}
                      >
                        <div className="text-xs font-extrabold">🌟 Both</div>
                        <div className={`text-[10px] mt-1 ${detail.isParentVisible && detail.isStudentVisible ? "text-teal-100" : "text-slate-500"}`}>Parent &amp; Student</div>
                      </button>
                    </div>
                    <p className="text-[11px] font-medium text-slate-500 flex items-center gap-1.5">
                      <Lock className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                      <span>Strict Privacy: When shared, ONLY {detail.student.name} and their linked guardian(s) can view this report.</span>
                    </p>
                  </div>
                )}
              </div>

              {/* 5. STUDENT & GUARDIAN PROFILE CARD */}
              <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4 shadow-2xs">
                <div className="flex items-center gap-3.5">
                  <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-indigo-600 text-white font-extrabold text-base shadow-sm">
                    {detail.student.name.slice(0, 2).toUpperCase()}
                  </div>
                  <div className="min-w-0">
                    <span className="text-[10px] font-extrabold uppercase tracking-wider text-indigo-600">Student Profile</span>
                    <h3 className="text-lg font-black text-slate-900 truncate">{detail.student.name}</h3>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 rounded-xl bg-slate-50/80 p-3 border border-slate-200/70 text-xs">
                  <div>
                    <span className="block text-[10px] font-bold uppercase text-slate-400">Permanent ID</span>
                    <span className="font-mono font-bold text-slate-900">{detail.student.permanentId}</span>
                  </div>
                  <div>
                    <span className="block text-[10px] font-bold uppercase text-slate-400">Roll No</span>
                    <span className="font-bold text-slate-900">#{detail.enrollment.rollNumber}</span>
                  </div>
                  <div>
                    <span className="block text-[10px] font-bold uppercase text-slate-400">Academic Year</span>
                    <span className="font-bold text-slate-900">{detail.enrollment.academicYear}</span>
                  </div>
                  <div>
                    <span className="block text-[10px] font-bold uppercase text-slate-400">Class / Form</span>
                    <span className="font-bold text-slate-900">{detail.enrollment.classLabel}</span>
                  </div>
                  <div>
                    <span className="block text-[10px] font-bold uppercase text-slate-400">Section</span>
                    <span className="font-bold text-slate-900">Section {detail.enrollment.sectionName}</span>
                  </div>
                  <div>
                    <span className="block text-[10px] font-bold uppercase text-slate-400">Report #</span>
                    <span className="font-mono font-bold text-indigo-700">{detail.reportNumber}</span>
                  </div>
                </div>

                {detail.student.guardians.length > 0 && (
                  <div className="pt-3 border-t border-slate-100 space-y-2">
                    <span className="text-xs font-bold text-slate-700">Guardian Contacts:</span>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {detail.student.guardians.map((g, i) => (
                        <div key={i} className="rounded-xl bg-slate-50 p-2.5 border border-slate-200 text-xs">
                          <span className="font-bold text-slate-900">
                            {g.name} ({g.relationship})
                          </span>
                          <div className="flex items-center gap-1.5 text-slate-600 mt-1">
                            <Phone className="h-3 w-3 text-indigo-600" />
                            <span>{g.phone}</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* 6. INCIDENT DETAILS */}
              <div className="rounded-2xl border border-slate-200 p-5 space-y-3.5 bg-white">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-extrabold uppercase tracking-wider text-slate-400">
                    Incident Narrative
                  </span>
                  <span className={`rounded-xl border px-3 py-1 text-xs font-semibold ${severityStyles[detail.severity]?.badge}`}>
                    {severityStyles[detail.severity]?.label}
                  </span>
                </div>

                <h3 className="text-lg font-bold text-slate-900 leading-snug">{detail.title}</h3>

                <div className="flex flex-wrap gap-4 text-xs text-slate-500 pt-1">
                  <span className="flex items-center gap-1.5 font-semibold text-slate-700">
                    <Calendar className="h-3.5 w-3.5 text-indigo-600" />
                    {new Date(detail.incidentDate).toLocaleString()}
                  </span>
                  {detail.location && (
                    <span className="flex items-center gap-1.5">
                      <MapPin className="h-3.5 w-3.5 text-slate-400" />
                      {detail.location}
                    </span>
                  )}
                </div>

                <div className="rounded-xl bg-slate-50 p-4 text-sm text-slate-800 leading-relaxed whitespace-pre-wrap border border-slate-100">
                  {detail.description}
                </div>

                {detail.actionsTakenByTeacher && (
                  <div className="rounded-xl bg-amber-50/70 p-3.5 border border-amber-200 text-xs text-amber-950">
                    <span className="font-bold">Actions Taken by Teacher:</span>
                    <p className="mt-1 leading-relaxed">{detail.actionsTakenByTeacher}</p>
                  </div>
                )}
              </div>

              {/* 7. STATUS & CASE MANAGEMENT */}
              <div className="rounded-2xl border border-slate-200 p-5 space-y-3.5 bg-white">
                <span className="text-xs font-extrabold uppercase tracking-wider text-slate-700">
                  Case Management & Staff Assignment
                </span>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">Overall Status</label>
                    <select
                      value={newStatus}
                      onChange={(e) => setNewStatus(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold focus:outline-none"
                    >
                      <option value="SUBMITTED">Submitted</option>
                      <option value="UNDER_REVIEW">Under Review</option>
                      <option value="ACTION_REQUIRED">Action Required</option>
                      <option value="RESOLVED">Resolved</option>
                      <option value="CLOSED">Closed</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">Assign Staff Member</label>
                    <select
                      value={selectedAssignee}
                      onChange={(e) => handleAssigneeChange(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold focus:outline-none"
                    >
                      <option value="">-- Select Staff Member --</option>
                      {staffOptions.map((st) => (
                        <option key={st.id} value={st.id}>
                          {st.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {newStatus !== detail.status && (
                  <div className="space-y-2 pt-2 border-t border-slate-100">
                    <input
                      type="text"
                      value={statusComment}
                      onChange={(e) => setStatusComment(e.target.value)}
                      placeholder="Enter status change note or outcome details..."
                      className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-xs focus:outline-none bg-white"
                    />
                    <button
                      type="button"
                      disabled={actionLoading}
                      onClick={handleStatusChange}
                      className="rounded-xl bg-indigo-600 px-5 py-2 text-xs font-bold text-white shadow-sm hover:bg-indigo-700"
                    >
                      {actionLoading ? "Updating..." : "Update Status"}
                    </button>
                  </div>
                )}
              </div>

              {/* 8. TIMELINE OF ACTIONS */}
              <div className="space-y-3">
                <span className="text-xs font-extrabold uppercase tracking-wider text-slate-400">
                  Case Activity & Timeline
                </span>
                <div className="space-y-3 border-l-2 border-indigo-200 pl-4 ml-2">
                  {detail.actions.map((act) => (
                    <div key={act.id} className="relative text-xs space-y-0.5">
                      <div className="absolute -left-[21px] top-1 h-2.5 w-2.5 rounded-full bg-indigo-600 border-2 border-white" />
                      <div className="font-bold text-slate-800">{act.actionType.replace("_", " ")}</div>
                      <div className="text-slate-600 leading-relaxed">{act.comment}</div>
                      <div className="text-[10px] text-slate-400">
                        {act.actorName} · {new Date(act.createdAt).toLocaleString()}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
