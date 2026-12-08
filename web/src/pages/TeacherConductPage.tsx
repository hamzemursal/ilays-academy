import { useEffect, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  Award,
  Calendar,
  Check,
  CheckCircle2,
  ChevronRight,
  Clock,
  FileText,
  Filter,
  HeartHandshake,
  Lock,
  MapPin,
  Paperclip,
  Plus,
  RefreshCw,
  Search,
  Send,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Upload,
  User,
  X,
} from "lucide-react";
import { api } from "../lib/api";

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
  academicYearName: string;
  schoolId: string;
};

type ReportItem = {
  id: string;
  reportNumber: string;
  studentName: string;
  studentPermanentId: string;
  classLabel: string;
  sectionName: string;
  academicYear: string;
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
  attachmentCount: number;
  actionCount: number;
  createdAt: string;
  updatedAt: string;
};

type ReportDetail = {
  id: string;
  reportNumber: string;
  student: {
    id: string;
    name: string;
    permanentId: string;
    studentNumber: string;
    gender: string;
  };
  enrollment: {
    classLabel: string;
    sectionName: string;
    academicYear: string;
  };
  category: string;
  severity: "LOW" | "MEDIUM" | "HIGH" | "URGENT";
  isPositive: boolean;
  incidentDate: string;
  location: string | null;
  title: string;
  description: string;
  actionsTakenByTeacher: string | null;
  status: "DRAFT" | "SUBMITTED" | "UNDER_REVIEW" | "ACTION_REQUIRED" | "RESOLVED" | "CLOSED";
  isSensitive: boolean;
  isParentVisible: boolean;
  isStudentVisible: boolean;
  resolutionNotes: string | null;
  resolvedAt: string | null;
  createdAt: string;
  actions: Array<{
    id: string;
    actionType: string;
    comment: string;
    actorName: string;
    createdAt: string;
  }>;
  attachments: Array<{
    id: string;
    fileName: string;
    mimeType: string;
    fileSize: number;
    title: string;
    createdAt: string;
  }>;
};

const categoryLabels: Record<string, { label: string; icon: any; desc: string }> = {
  CLASSROOM_DISRUPTION: {
    label: "Classroom Disruption",
    icon: AlertTriangle,
    desc: "Disrupting teaching, defiance, or non-compliance during lessons.",
  },
  REPEATED_LATENESS: {
    label: "Repeated Lateness",
    icon: Clock,
    desc: "Frequent tardiness to scheduled classes without valid reason.",
  },
  UNEXCUSED_ABSENCE: {
    label: "Unexcused Absence",
    icon: AlertCircle,
    desc: "Skipping class periods or missing school without parental note.",
  },
  PEER_CONFLICT: {
    label: "Peer Conflict",
    icon: ShieldAlert,
    desc: "Arguments, physical altercations, or intimidation between peers.",
  },
  ACADEMIC_DISHONESTY: {
    label: "Academic Dishonesty",
    icon: FileText,
    desc: "Cheating on tests, plagiarism, copying assignments or unauthorized help.",
  },
  PROPERTY_DAMAGE: {
    label: "Property Damage",
    icon: ShieldAlert,
    desc: "Vandalism, mishandling, or intentional damage to school facilities.",
  },
  WELFARE_CONCERN: {
    label: "Welfare & Health Concern",
    icon: HeartHandshake,
    desc: "Emotional distress, persistent illness, withdrawal, or hygiene concern.",
  },
  SAFEGUARDING: {
    label: "Safeguarding Incident",
    icon: Shield,
    desc: "Immediate safety, abuse, or serious child protection concerns.",
  },
  POSITIVE_CONDUCT: {
    label: "Merit & Positive Conduct",
    icon: Sparkles,
    desc: "Exceptional behavior, peer support, leadership, or academic diligence.",
  },
  OTHER: {
    label: "Other Incident",
    icon: AlertCircle,
    desc: "Other notable behavior or circumstance requiring administrative record.",
  },
};

const severityStyles: Record<string, { badge: string; label: string }> = {
  LOW: { badge: "bg-slate-100 text-slate-700 border-slate-200", label: "Low" },
  MEDIUM: { badge: "bg-amber-50 text-amber-800 border-amber-200", label: "Medium" },
  HIGH: { badge: "bg-orange-50 text-orange-800 border-orange-200", label: "High" },
  URGENT: { badge: "bg-rose-50 text-rose-800 border-rose-300 font-bold", label: "Urgent" },
};

const statusStyles: Record<string, { badge: string; dot: string; label: string }> = {
  DRAFT: { badge: "bg-slate-100 text-slate-700 border-slate-200", dot: "bg-slate-400", label: "Draft" },
  SUBMITTED: { badge: "bg-indigo-50 text-indigo-700 border-indigo-200", dot: "bg-indigo-500", label: "Submitted" },
  UNDER_REVIEW: { badge: "bg-blue-50 text-blue-700 border-blue-200", dot: "bg-blue-500", label: "Under Review" },
  ACTION_REQUIRED: { badge: "bg-amber-50 text-amber-800 border-amber-200", dot: "bg-amber-500", label: "Action Required" },
  RESOLVED: { badge: "bg-emerald-50 text-emerald-700 border-emerald-200", dot: "bg-emerald-500", label: "Resolved" },
  CLOSED: { badge: "bg-slate-100 text-slate-600 border-slate-200", dot: "bg-slate-400", label: "Closed" },
};

export function TeacherConductPage() {
  const [viewMode, setViewMode] = useState<"LIST" | "CREATE">("LIST");
  const [reports, setReports] = useState<ReportItem[]>([]);
  const [eligibleStudents, setEligibleStudents] = useState<EligibleStudent[]>([]);
  const [, setEligibleSections] = useState<EligibleSection[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [search, setSearch] = useState("");
  const [selectedReportId, setSelectedReportId] = useState<string | null>(null);
  const [detail, setDetail] = useState<ReportDetail | null>(null);

  // Form State
  const [selectedYearId, setSelectedYearId] = useState("");
  const [selectedClassLabel, setSelectedClassLabel] = useState("");
  const [selectedSectionId, setSelectedSectionId] = useState("");
  const [selectedEnrollmentId, setSelectedEnrollmentId] = useState("");
  const [isPositive, setIsPositive] = useState(false);
  const [category, setCategory] = useState("CLASSROOM_DISRUPTION");
  const [severity, setSeverity] = useState<"LOW" | "MEDIUM" | "HIGH" | "URGENT">("LOW");
  const [incidentDate, setIncidentDate] = useState(() => new Date().toISOString().slice(0, 16));
  const [location, setLocation] = useState("");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [actionsTaken, setActionsTaken] = useState("");
  const [attachmentFile, setAttachmentFile] = useState<File | null>(null);

  async function loadData() {
    setLoading(true);
    try {
      const [repData, eligData] = await Promise.all([
        api<{ reports: ReportItem[] }>("/api/v1/teacher/conduct/reports"),
        api<{ students: EligibleStudent[]; sections: EligibleSection[] }>("/api/v1/teacher/conduct/eligible-students"),
      ]);
      setReports(repData.reports);
      setEligibleStudents(eligData.students);
      setEligibleSections(eligData.sections);

      if (eligData.students.length > 0 && !selectedYearId) {
        const first = eligData.students[0];
        setSelectedYearId(first.academicYearId);
        setSelectedClassLabel(first.classLabel);
        setSelectedSectionId(first.sectionId);
      }
    } catch (err: any) {
      alert(err?.message || "Failed to load reports.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadData();
  }, []);

  async function openDetail(id: string) {
    setSelectedReportId(id);
    try {
      const data = await api<ReportDetail>(`/api/v1/teacher/conduct/reports/${id}`);
      setDetail(data);
    } catch (err: any) {
      alert(err?.message || "Failed to load report detail.");
    }
  }

  // Cascading lists
  const availableYears = Array.from(
    new Map(eligibleStudents.map((s) => [s.academicYearId, { id: s.academicYearId, name: s.academicYearName }])).values()
  );

  const availableClasses = Array.from(
    new Set(
      eligibleStudents
        .filter((s) => !selectedYearId || s.academicYearId === selectedYearId)
        .map((s) => s.classLabel)
    )
  );

  const availableSections = Array.from(
    new Map(
      eligibleStudents
        .filter(
          (s) =>
            (!selectedYearId || s.academicYearId === selectedYearId) &&
            (!selectedClassLabel || s.classLabel === selectedClassLabel)
        )
        .map((s) => [s.sectionId, { id: s.sectionId, name: s.sectionName }])
    ).values()
  );

  const filteredStudents = eligibleStudents.filter((s) => {
    if (selectedYearId && s.academicYearId !== selectedYearId) return false;
    if (selectedClassLabel && s.classLabel !== selectedClassLabel) return false;
    if (selectedSectionId && s.sectionId !== selectedSectionId) return false;
    return true;
  });

  const selectedStudentObj = eligibleStudents.find((s) => s.enrollmentId === selectedEnrollmentId);

  async function handleSubmit(saveAsDraft: boolean) {
    if (!selectedEnrollmentId) {
      alert("Please select a student from your assigned classes.");
      return;
    }
    if (!title.trim() || title.length < 3) {
      alert("Please provide a concise report title.");
      return;
    }
    if (!description.trim() || description.length < 5) {
      alert("Please enter a factual description of what occurred.");
      return;
    }

    const student = eligibleStudents.find((s) => s.enrollmentId === selectedEnrollmentId);
    if (!student) {
      alert("Student record could not be found.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await api<{ message: string; reportId: string; reportNumber: string }>("/api/v1/teacher/conduct/reports", {
        method: "POST",
        body: JSON.stringify({
          studentId: student.studentId,
          enrollmentId: student.enrollmentId,
          category,
          severity,
          isPositive,
          incidentDate: new Date(incidentDate).toISOString(),
          location: location.trim(),
          title: title.trim(),
          description: description.trim(),
          actionsTakenByTeacher: actionsTaken.trim(),
          requestedVisibility: "STAFF_INTERNAL",
          status: saveAsDraft ? "DRAFT" : "SUBMITTED",
        }),
      });

      if (attachmentFile && res.reportId) {
        const formData = new FormData();
        formData.append("file", attachmentFile);
        formData.append("title", attachmentFile.name);
        await fetch(`/api/v1/teacher/conduct/reports/${res.reportId}/attachments`, {
          method: "POST",
          credentials: "include",
          body: formData,
        });
      }

      resetForm();
      setViewMode("LIST");
      await loadData();
      alert(
        saveAsDraft
          ? "Report saved successfully as Draft."
          : "Report submitted securely to School Administration."
      );
    } catch (err: any) {
      alert(err?.message || "Failed to submit report.");
    } finally {
      setSubmitting(false);
    }
  }

  function resetForm() {
    setTitle("");
    setDescription("");
    setActionsTaken("");
    setLocation("");
    setIsPositive(false);
    setCategory("CLASSROOM_DISRUPTION");
    setSeverity("LOW");
    setIncidentDate(new Date().toISOString().slice(0, 16));
    setAttachmentFile(null);
    setSelectedEnrollmentId("");
  }

  const filteredReports = reports.filter((rep) => {
    if (statusFilter !== "ALL" && rep.status !== statusFilter) return false;
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      rep.studentName.toLowerCase().includes(q) ||
      rep.reportNumber.toLowerCase().includes(q) ||
      rep.title.toLowerCase().includes(q) ||
      rep.sectionName.toLowerCase().includes(q)
    );
  });

  return (
    <div className="max-w-6xl mx-auto space-y-6 pb-12">
      {/* Top Banner — Rich Balanced Blue UI */}
      <div className="relative overflow-hidden rounded-2xl border border-blue-500/30 bg-gradient-to-br from-blue-600 via-blue-700 to-sky-600 p-5 sm:p-6 text-white shadow-lg shadow-blue-600/15">
        <div className="relative flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-2.5 py-0.5 text-xs font-semibold text-white border border-white/25 backdrop-blur-xs">
              <Shield className="h-3 w-3 text-blue-100" />
              <span>Teacher Welfare &amp; Conduct Portal</span>
            </div>
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-white">
              Student Conduct &amp; Welfare Reports
            </h1>
            <p className="text-xs text-blue-100 max-w-2xl leading-relaxed">
              Record behavioral incidents or merit recognitions objectively. Reports are securely routed directly to{" "}
              <strong className="text-white">School Administration</strong>.
            </p>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {viewMode === "LIST" ? (
              <button
                type="button"
                onClick={() => {
                  resetForm();
                  setViewMode("CREATE");
                }}
                className="inline-flex items-center gap-2 rounded-xl bg-white hover:bg-blue-50 px-4 py-2.5 text-xs font-bold text-blue-700 shadow-sm transition cursor-pointer"
              >
                <Plus className="h-4 w-4" />
                <span>New Conduct Report</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setViewMode("LIST")}
                className="inline-flex items-center gap-2 rounded-xl bg-white/15 hover:bg-white/25 border border-white/25 px-4 py-2 text-xs font-semibold text-white transition backdrop-blur-xs cursor-pointer"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                <span>Back to Reports List</span>
              </button>
            )}
          </div>
        </div>

        {/* Quick Stats Pills */}
        <div className="mt-5 pt-4 border-t border-white/10 grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          <div className="bg-white/5 border border-white/10 rounded-xl p-3 backdrop-blur-xs">
            <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider">Total Reports</span>
            <div className="text-lg font-bold text-white mt-0.5">{reports.length}</div>
          </div>
          <div className="bg-white/5 border border-white/10 rounded-xl p-3 backdrop-blur-xs">
            <span className="text-[10px] font-semibold text-amber-300 uppercase tracking-wider">Pending Admin</span>
            <div className="text-lg font-bold text-amber-400 mt-0.5">
              {reports.filter((r) => r.status === "SUBMITTED" || r.status === "UNDER_REVIEW").length}
            </div>
          </div>
          <div className="bg-white/5 border border-white/10 rounded-xl p-3 backdrop-blur-xs">
            <span className="text-[10px] font-semibold text-emerald-300 uppercase tracking-wider">Merits & Positive</span>
            <div className="text-lg font-bold text-emerald-400 mt-0.5">
              {reports.filter((r) => r.isPositive).length}
            </div>
          </div>
          <div className="bg-white/5 border border-white/10 rounded-xl p-3 backdrop-blur-xs">
            <span className="text-[10px] font-semibold text-rose-300 uppercase tracking-wider">Infractions</span>
            <div className="text-lg font-bold text-rose-400 mt-0.5">
              {reports.filter((r) => !r.isPositive).length}
            </div>
          </div>
        </div>
      </div>

      {/* VIEW MODE 1: STEPPED REPORT CREATOR WIZARD */}
      {viewMode === "CREATE" && (
        <div className="rounded-2xl border border-slate-200/90 bg-white p-5 sm:p-7 shadow-xs space-y-6">
          <div className="flex items-center justify-between border-b border-slate-100 pb-4">
            <div>
              <span className="text-[11px] font-bold uppercase tracking-wider text-indigo-600">
                Step-by-Step Reporting
              </span>
              <h2 className="text-lg font-bold text-slate-900 mt-0.5">Create New Conduct / Welfare Report</h2>
              <p className="text-xs text-slate-500">
                Please provide accurate and objective details. Incidents are logged with strict timestamps.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setViewMode("LIST")}
              className="rounded-xl p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-600 transition"
              title="Close wizard"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="space-y-6">
            {/* STEP 1: SELECT YEAR, CLASS, SECTION & STUDENT */}
            <div className="rounded-xl border border-indigo-100 bg-indigo-50/20 p-4 sm:p-5 space-y-4">
              <div className="flex items-center gap-2.5">
                <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-indigo-600 text-xs font-bold text-white shadow-2xs">
                  1
                </span>
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    Select Class & Student
                  </h3>
                  <p className="text-xs text-slate-500">Filter your assigned classes and sections to pick the student.</p>
                </div>
              </div>

              {/* 3 Cascading Selectors */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-1">
                  <label className="text-[11px] font-bold uppercase tracking-wider text-slate-600">
                    Academic Year *
                  </label>
                  <select
                    value={selectedYearId}
                    onChange={(e) => {
                      setSelectedYearId(e.target.value);
                      setSelectedEnrollmentId("");
                    }}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-800 shadow-2xs focus:border-indigo-500 focus:outline-none"
                  >
                    {availableYears.map((yr) => (
                      <option key={yr.id} value={yr.id}>
                        {yr.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="text-[11px] font-bold uppercase tracking-wider text-slate-600">
                    Class / Form *
                  </label>
                  <select
                    value={selectedClassLabel}
                    onChange={(e) => {
                      setSelectedClassLabel(e.target.value);
                      setSelectedEnrollmentId("");
                    }}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-800 shadow-2xs focus:border-indigo-500 focus:outline-none"
                  >
                    {availableClasses.map((cls) => (
                      <option key={cls} value={cls}>
                        {cls}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="text-[11px] font-bold uppercase tracking-wider text-slate-600">
                    Section *
                  </label>
                  <select
                    value={selectedSectionId}
                    onChange={(e) => {
                      setSelectedSectionId(e.target.value);
                      setSelectedEnrollmentId("");
                    }}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-800 shadow-2xs focus:border-indigo-500 focus:outline-none"
                  >
                    {availableSections.map((sec) => (
                      <option key={sec.id} value={sec.id}>
                        Section {sec.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Student Picker */}
              <div className="space-y-1 pt-1">
                <label className="text-[11px] font-bold uppercase tracking-wider text-slate-700 flex items-center justify-between">
                  <span>Select Student *</span>
                  <span className="text-indigo-600 font-normal">
                    {filteredStudents.length} students enrolled in this section
                  </span>
                </label>
                <select
                  value={selectedEnrollmentId}
                  onChange={(e) => setSelectedEnrollmentId(e.target.value)}
                  className="w-full rounded-xl border-2 border-indigo-200 bg-white px-3.5 py-2.5 text-xs font-bold text-slate-900 shadow-2xs focus:border-indigo-600 focus:outline-none"
                >
                  <option value="">-- Click to choose student --</option>
                  {filteredStudents.map((st) => (
                    <option key={st.enrollmentId} value={st.enrollmentId}>
                      {st.name} — (ID: {st.permanentId} · Roll #{st.rollNumber})
                    </option>
                  ))}
                </select>
              </div>

              {/* Selected Student Confirmation Card */}
              {selectedStudentObj && (
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl bg-white p-3.5 border border-indigo-200 shadow-2xs">
                  <div className="flex items-center gap-3">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-600 text-white font-bold text-sm shadow-2xs">
                      {selectedStudentObj.name.slice(0, 2).toUpperCase()}
                    </div>
                    <div>
                      <div className="text-sm font-bold text-slate-900">{selectedStudentObj.name}</div>
                      <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                        <span>ID: <strong className="font-mono text-slate-700">{selectedStudentObj.permanentId}</strong></span>
                        <span>·</span>
                        <span>{selectedStudentObj.classLabel} (Sec {selectedStudentObj.sectionName})</span>
                        <span>·</span>
                        <span>Roll #{selectedStudentObj.rollNumber}</span>
                      </div>
                    </div>
                  </div>
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700 ring-1 ring-emerald-600/20">
                    <CheckCircle2 className="h-3 w-3" /> Selected
                  </span>
                </div>
              )}
            </div>

            {/* STEP 2: INCIDENT NATURE & SEVERITY */}
            <div className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5 space-y-4">
              <div className="flex items-center gap-2.5">
                <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-indigo-600 text-xs font-bold text-white shadow-2xs">
                  2
                </span>
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    Incident Classification & Severity
                  </h3>
                  <p className="text-xs text-slate-500">Specify whether this report is a merit or a behavioral infraction.</p>
                </div>
              </div>

              {/* 2 Big Choice Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {/* Infraction Card */}
                <button
                  type="button"
                  onClick={() => {
                    setIsPositive(false);
                    setCategory("CLASSROOM_DISRUPTION");
                  }}
                  className={`relative flex flex-col p-4 rounded-xl border-2 text-left transition ${
                    !isPositive
                      ? "border-rose-500 bg-rose-50/50 shadow-2xs ring-2 ring-rose-500/10"
                      : "border-slate-200 bg-slate-50/40 hover:border-slate-300"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <div
                      className={`flex h-9 w-9 items-center justify-center rounded-lg border ${
                        !isPositive
                          ? "bg-rose-600 text-white border-rose-600"
                          : "bg-white text-slate-400 border-slate-200"
                      }`}
                    >
                      <AlertTriangle className="h-4 w-4" />
                    </div>
                    {!isPositive && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-rose-600 px-2 py-0.5 text-[10px] font-bold text-white">
                        <Check className="h-2.5 w-2.5" /> Selected
                      </span>
                    )}
                  </div>
                  <div className="mt-3">
                    <div className="text-sm font-bold text-rose-950">Behavioral Incident / Infraction</div>
                    <p className="text-xs text-rose-800/80 mt-0.5 leading-relaxed">
                      Disruptions, repeated lateness, dishonesty, peer conflict, or welfare concerns.
                    </p>
                  </div>
                </button>

                {/* Merit Card */}
                <button
                  type="button"
                  onClick={() => {
                    setIsPositive(true);
                    setCategory("POSITIVE_CONDUCT");
                    setSeverity("LOW");
                  }}
                  className={`relative flex flex-col p-4 rounded-xl border-2 text-left transition ${
                    isPositive
                      ? "border-emerald-500 bg-emerald-50/50 shadow-2xs ring-2 ring-emerald-500/10"
                      : "border-slate-200 bg-slate-50/40 hover:border-slate-300"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <div
                      className={`flex h-9 w-9 items-center justify-center rounded-lg border ${
                        isPositive
                          ? "bg-emerald-600 text-white border-emerald-600"
                          : "bg-white text-slate-400 border-slate-200"
                      }`}
                    >
                      <Sparkles className="h-4 w-4" />
                    </div>
                    {isPositive && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-600 px-2 py-0.5 text-[10px] font-bold text-white">
                        <Check className="h-2.5 w-2.5" /> Selected
                      </span>
                    )}
                  </div>
                  <div className="mt-3">
                    <div className="text-sm font-bold text-emerald-950">Positive Conduct / Merit Recognition</div>
                    <p className="text-xs text-emerald-800/80 mt-0.5 leading-relaxed">
                      Exemplary behavior, peer support, diligence, leadership, or community service.
                    </p>
                  </div>
                </button>
              </div>

              {/* Sub-Category Picker & Severity */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <div className="space-y-1">
                  <label className="text-[11px] font-bold uppercase tracking-wider text-slate-700">
                    Category *
                  </label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-800 shadow-2xs focus:border-indigo-500 focus:outline-none"
                  >
                    {isPositive ? (
                      <option value="POSITIVE_CONDUCT">Merit / Exemplary Conduct / Leadership</option>
                    ) : (
                      <>
                        <option value="CLASSROOM_DISRUPTION">Classroom Disruption</option>
                        <option value="REPEATED_LATENESS">Repeated Lateness</option>
                        <option value="UNEXCUSED_ABSENCE">Unexcused Absence</option>
                        <option value="PEER_CONFLICT">Peer Conflict / Fight</option>
                        <option value="ACADEMIC_DISHONESTY">Academic Dishonesty / Cheating</option>
                        <option value="PROPERTY_DAMAGE">School Property Damage</option>
                        <option value="WELFARE_CONCERN">Student Welfare & Health Concern</option>
                        <option value="SAFEGUARDING">Immediate Safeguarding Concern</option>
                        <option value="OTHER">Other Incident</option>
                      </>
                    )}
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="text-[11px] font-bold uppercase tracking-wider text-slate-700">
                    Severity Level
                  </label>
                  <div className="grid grid-cols-4 gap-1.5">
                    {(["LOW", "MEDIUM", "HIGH", "URGENT"] as const).map((sev) => (
                      <button
                        key={sev}
                        type="button"
                        onClick={() => setSeverity(sev)}
                        className={`rounded-xl py-2 text-xs font-bold border transition ${
                          severity === sev
                            ? sev === "URGENT"
                              ? "bg-rose-600 text-white border-rose-600 shadow-2xs"
                              : sev === "HIGH"
                              ? "bg-orange-500 text-white border-orange-500 shadow-2xs"
                              : sev === "MEDIUM"
                              ? "bg-amber-500 text-white border-amber-500 shadow-2xs"
                              : "bg-indigo-600 text-white border-indigo-600 shadow-2xs"
                            : "bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100"
                        }`}
                      >
                        {sev}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            {/* STEP 3: NARRATIVE, DATE & DETAILS */}
            <div className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5 space-y-4">
              <div className="flex items-center gap-2.5">
                <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-indigo-600 text-xs font-bold text-white shadow-2xs">
                  3
                </span>
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    Incident Statement & Details
                  </h3>
                  <p className="text-xs text-slate-500">Provide an objective, factual record of what took place.</p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-[11px] font-bold uppercase tracking-wider text-slate-700 flex items-center justify-between">
                    <span className="flex items-center gap-1.5">
                      <Calendar className="h-3 w-3 text-indigo-600" />
                      Date & Time *
                    </span>
                    <span className="text-[10px] font-semibold text-emerald-600">Timestamped</span>
                  </label>
                  <input
                    type="datetime-local"
                    value={incidentDate}
                    onChange={(e) => setIncidentDate(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-900 shadow-2xs focus:border-indigo-500 focus:outline-none"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-[11px] font-bold uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
                    <MapPin className="h-3 w-3 text-slate-400" />
                    Location (Optional)
                  </label>
                  <input
                    type="text"
                    value={location}
                    onChange={(e) => setLocation(e.target.value)}
                    placeholder="e.g. Classroom 3B, Library, Sports Field"
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 shadow-2xs focus:border-indigo-500 focus:outline-none"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-bold uppercase tracking-wider text-slate-700">
                  Report Title *
                </label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Repeated lesson disruption / Outstanding peer tutoring and support"
                  className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-bold text-slate-900 shadow-2xs focus:border-indigo-500 focus:outline-none placeholder:font-normal"
                />
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-bold uppercase tracking-wider text-slate-700 flex items-center justify-between">
                  <span>Factual Description *</span>
                  <span className="text-[11px] text-slate-400 font-normal">{description.length} characters</span>
                </label>
                <textarea
                  rows={4}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Record factual observations objectively, including who was present, chronological events, and any direct quotes."
                  className="w-full rounded-xl border border-slate-200 bg-white p-3 text-xs text-slate-900 shadow-2xs focus:border-indigo-500 focus:outline-none leading-relaxed"
                />
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-bold uppercase tracking-wider text-slate-700">
                  Immediate Teacher Actions Taken (Optional)
                </label>
                <textarea
                  rows={2}
                  value={actionsTaken}
                  onChange={(e) => setActionsTaken(e.target.value)}
                  placeholder="e.g. Verbal warning given, student moved to front row, or commended in front of class."
                  className="w-full rounded-xl border border-slate-200 bg-white p-3 text-xs text-slate-900 shadow-2xs focus:border-indigo-500 focus:outline-none"
                />
              </div>
            </div>

            {/* STEP 4: ATTACHMENT & SUBMISSION */}
            <div className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5 space-y-4">
              <div className="flex items-center gap-2.5">
                <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-indigo-600 text-xs font-bold text-white shadow-2xs">
                  4
                </span>
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    Supporting Documents & Submission
                  </h3>
                  <p className="text-xs text-slate-500">
                    Attach optional evidence or photos before submitting to School Administration.
                  </p>
                </div>
              </div>

              {/* File Attachment */}
              <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/50 p-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <Paperclip className="h-4 w-4 text-slate-400" />
                    <div>
                      <div className="text-xs font-bold text-slate-800">
                        {attachmentFile ? attachmentFile.name : "Optional Evidence / Photo"}
                      </div>
                      <div className="text-[10px] text-slate-400">PDF, JPG, PNG up to 10MB</div>
                    </div>
                  </div>
                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 shadow-2xs transition">
                    <Upload className="h-3.5 w-3.5 text-indigo-600" />
                    <span>{attachmentFile ? "Replace File" : "Choose File"}</span>
                    <input
                      type="file"
                      className="hidden"
                      accept=".pdf,.png,.jpg,.jpeg,.webp"
                      onChange={(e) => setAttachmentFile(e.target.files?.[0] || null)}
                    />
                  </label>
                </div>
              </div>

              {/* Confidentiality Reminder */}
              <div className="flex items-center gap-2.5 rounded-xl bg-slate-50 p-3 text-xs text-slate-600 border border-slate-100">
                <Lock className="h-4 w-4 text-indigo-600 shrink-0" />
                <span>
                  <strong>Strict Confidentiality:</strong> Reports are visible exclusively to School Administration. Your identity is protected.
                </span>
              </div>

              {/* Submit Buttons */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-end gap-2.5 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setViewMode("LIST")}
                  className="rounded-xl border border-slate-200 bg-white hover:bg-slate-50 px-4 py-2.5 text-xs font-semibold text-slate-700 transition"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => handleSubmit(true)}
                  className="rounded-xl border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 px-4 py-2.5 text-xs font-bold text-indigo-700 transition"
                >
                  Save as Draft
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => handleSubmit(false)}
                  className="inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 px-5 py-2.5 text-xs font-bold text-white shadow-2xs transition disabled:opacity-50"
                >
                  <Send className="h-3.5 w-3.5" />
                  <span>{submitting ? "Submitting..." : "Submit to Administration"}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* VIEW MODE 2: REPORTS LIST (Soft UI) */}
      {viewMode === "LIST" && (
        <div className="space-y-4">
          {/* Filter Bar */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white p-3.5 shadow-2xs">
            <div className="flex flex-wrap items-center gap-1.5">
              {[
                { id: "ALL", label: "All" },
                { id: "DRAFT", label: "Drafts" },
                { id: "SUBMITTED", label: "Submitted" },
                { id: "UNDER_REVIEW", label: "Under Review" },
                { id: "ACTION_REQUIRED", label: "Action Required" },
                { id: "RESOLVED", label: "Resolved" },
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setStatusFilter(tab.id)}
                  className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                    statusFilter === tab.id
                      ? "bg-indigo-600 text-white shadow-2xs"
                      : "text-slate-600 hover:bg-slate-100"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="relative min-w-[220px]">
              <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search report, student, or ID..."
                className="h-9 w-full rounded-xl border border-slate-200 bg-slate-50/80 pl-8 pr-3 text-xs text-slate-800 outline-none focus:bg-white focus:border-indigo-500"
              />
            </div>
          </div>

          {/* Reports Grid / List */}
          {loading ? (
            <div className="py-12 text-center text-xs text-slate-500">Loading conduct reports...</div>
          ) : filteredReports.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-200 bg-white p-10 text-center shadow-2xs">
              <ShieldCheck className="mx-auto h-8 w-8 text-slate-300" />
              <h3 className="mt-2 text-sm font-bold text-slate-800">No conduct reports found</h3>
              <p className="mt-1 text-xs text-slate-500 max-w-sm mx-auto">
                No incidents or merits matching your current filter. Use the button below to draft a new report.
              </p>
              <button
                type="button"
                onClick={() => {
                  resetForm();
                  setViewMode("CREATE");
                }}
                className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 px-4 py-2 text-xs font-bold text-white shadow-2xs transition"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Create New Report</span>
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-2.5">
              {filteredReports.map((item) => {
                const cat = categoryLabels[item.category] || categoryLabels.OTHER;
                const CategoryIcon = cat.icon;
                const statusStyle = statusStyles[item.status] || statusStyles.DRAFT;
                const sevStyle = severityStyles[item.severity] || severityStyles.LOW;

                return (
                  <article
                    key={item.id}
                    onClick={() => openDetail(item.id)}
                    className="group relative flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs hover:border-indigo-300 hover:shadow-xs transition duration-200 cursor-pointer"
                  >
                    <div className="flex items-start gap-3.5">
                      <div
                        className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border ${
                          item.isPositive
                            ? "bg-emerald-50 text-emerald-600 border-emerald-200"
                            : item.severity === "URGENT"
                            ? "bg-rose-50 text-rose-600 border-rose-200"
                            : "bg-slate-50 text-slate-600 border-slate-200"
                        }`}
                      >
                        <CategoryIcon className="h-5 w-5" />
                      </div>

                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-[10px] font-bold text-indigo-600 bg-indigo-50 px-2 py-0.5 rounded-md">
                            {item.reportNumber}
                          </span>
                          <span className="font-bold text-slate-900 text-sm">{item.studentName}</span>
                          <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] text-slate-600 font-medium">
                            {item.classLabel} · Section {item.sectionName}
                          </span>
                          {item.isPositive ? (
                            <span className="rounded-md bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700 ring-1 ring-emerald-600/20 flex items-center gap-1">
                              <Sparkles className="h-3 w-3" /> Merit
                            </span>
                          ) : (
                            <span className="rounded-md bg-rose-50 px-2 py-0.5 text-[10px] font-bold text-rose-700 ring-1 ring-rose-600/20">
                              Infraction
                            </span>
                          )}
                        </div>

                        <h4 className="text-xs font-semibold text-slate-800 line-clamp-1">{item.title}</h4>

                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-400">
                          <span className="flex items-center gap-1 font-medium text-slate-600">
                            <Calendar className="h-3 w-3 text-slate-400" />
                            {new Date(item.incidentDate).toLocaleString()}
                          </span>
                          {item.location && (
                            <span className="flex items-center gap-1">
                              <MapPin className="h-3 w-3 text-slate-400" />
                              {item.location}
                            </span>
                          )}
                          <span className="inline-flex items-center gap-1 text-indigo-700 font-semibold bg-indigo-50 px-2 py-0.5 rounded">
                            <Lock className="h-3 w-3" />
                            Admin Confidential
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center justify-between sm:justify-end gap-2.5 pt-2 sm:pt-0 border-t border-slate-100 sm:border-0 shrink-0">
                      <span className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-bold ${statusStyle.badge}`}>
                        <span className={`h-1.5 w-1.5 rounded-full ${statusStyle.dot}`} />
                        {statusStyle.label}
                      </span>
                      <span className={`rounded-lg border px-2 py-1 text-[11px] font-semibold ${sevStyle.badge}`}>
                        {sevStyle.label}
                      </span>
                      <ChevronRight className="h-4 w-4 text-slate-300 group-hover:text-indigo-600 transition" />
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* DETAIL DRAWER / MODAL */}
      {selectedReportId && detail && (
        <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/40 backdrop-blur-xs animate-in fade-in duration-200">
          <div className="h-full w-full max-w-lg bg-white shadow-2xl flex flex-col overflow-y-auto">
            {/* Header */}
            <div className="flex items-center justify-between border-b border-slate-100 p-4 bg-slate-50/70">
              <div className="flex items-center gap-2.5">
                <span className="font-mono text-xs font-bold text-slate-700">{detail.reportNumber}</span>
                <span className={`rounded-lg border px-2.5 py-0.5 text-xs font-bold ${statusStyles[detail.status]?.badge}`}>
                  {statusStyles[detail.status]?.label || detail.status}
                </span>
                {detail.isPositive ? (
                  <span className="rounded-lg bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                    Merit
                  </span>
                ) : (
                  <span className="rounded-lg bg-rose-50 border border-rose-200 px-2 py-0.5 text-[10px] font-bold text-rose-800">
                    Infraction
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={() => {
                  setSelectedReportId(null);
                  setDetail(null);
                }}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600 transition"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Body */}
            <div className="p-5 space-y-5 flex-1">
              {/* Student Header */}
              <div className="flex items-center gap-3 rounded-xl bg-indigo-50/40 p-3.5 border border-indigo-100">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-600 text-white font-bold text-sm shadow-2xs">
                  {detail.student.name.slice(0, 2).toUpperCase()}
                </div>
                <div>
                  <h4 className="text-sm font-bold text-slate-900">{detail.student.name}</h4>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Permanent ID: <span className="font-mono font-semibold text-slate-700">{detail.student.permanentId}</span> ·{" "}
                    {detail.enrollment.classLabel} (Section {detail.enrollment.sectionName})
                  </p>
                </div>
              </div>

              {/* Confidentiality reminder */}
              <div className="flex items-center gap-2 rounded-xl bg-slate-50 p-2.5 text-xs text-slate-600 border border-slate-100">
                <Lock className="h-3.5 w-3.5 text-indigo-600 shrink-0" />
                <span>
                  This report is routed securely to <strong>School Administration</strong>.
                </span>
              </div>

              {/* Incident Details */}
              <div className="rounded-xl border border-slate-200 p-4 space-y-3 bg-white">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Incident Statement
                  </span>
                  <span className={`rounded-lg border px-2 py-0.5 text-[11px] font-semibold ${severityStyles[detail.severity]?.badge}`}>
                    {severityStyles[detail.severity]?.label}
                  </span>
                </div>

                <h3 className="text-sm font-bold text-slate-900 leading-snug">{detail.title}</h3>

                <div className="flex flex-wrap gap-3 text-xs text-slate-500 pt-0.5">
                  <span className="flex items-center gap-1 font-semibold text-slate-700">
                    <Calendar className="h-3 w-3 text-indigo-600" />
                    {new Date(detail.incidentDate).toLocaleString()}
                  </span>
                  {detail.location && (
                    <span className="flex items-center gap-1">
                      <MapPin className="h-3 w-3 text-slate-400" />
                      {detail.location}
                    </span>
                  )}
                </div>

                <div className="rounded-xl bg-slate-50 p-3 text-xs text-slate-800 leading-relaxed whitespace-pre-wrap border border-slate-100">
                  {detail.description}
                </div>

                {detail.actionsTakenByTeacher && (
                  <div className="pt-1">
                    <h5 className="text-[11px] font-bold text-slate-700 mb-1">Actions Taken by Teacher:</h5>
                    <p className="text-xs text-slate-600 bg-amber-50/60 p-2.5 rounded-xl border border-amber-200">
                      {detail.actionsTakenByTeacher}
                    </p>
                  </div>
                )}
              </div>

              {/* Actions & Administration Timeline */}
              <div className="space-y-2.5">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Administrative Timeline
                </span>
                {detail.actions.length === 0 ? (
                  <p className="text-xs text-slate-400 italic">No administrative actions logged yet.</p>
                ) : (
                  <div className="space-y-2.5 border-l-2 border-indigo-200 pl-3 ml-1.5">
                    {detail.actions.map((act) => (
                      <div key={act.id} className="relative text-xs space-y-0.5">
                        <div className="absolute -left-[17px] top-1 h-2 w-2 rounded-full bg-indigo-600 border-2 border-white" />
                        <div className="font-bold text-slate-800">{act.actionType.replace("_", " ")}</div>
                        <div className="text-slate-600">{act.comment}</div>
                        <div className="text-[10px] text-slate-400">
                          {act.actorName} · {new Date(act.createdAt).toLocaleString()}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
