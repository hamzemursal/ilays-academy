import { useState, useEffect } from "react";
import {
  FileText,
  Calendar,
  Award,
  Upload,
  CheckCircle2,
  AlertCircle,
  Clock,
  Check,
  X,
  FileCheck,
  Star,
  ExternalLink,
  Plus,
  Trash2,
  Eye,
  Shield,
  HelpCircle,
} from "lucide-react";
import { api } from "../lib/api";

export type EmployeeDoc = {
  id: string;
  kind: string;
  title: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  status: "PENDING" | "VERIFIED" | "REJECTED" | "ARCHIVED";
  rejectReason?: string | null;
  createdAt: string;
  verifiedAt?: string | null;
};

export type EmployeeLeaveItem = {
  id: string;
  leaveType: string;
  startDate: string;
  endDate: string;
  daysCount: number;
  reason: string;
  status: "PENDING" | "APPROVED" | "REJECTED" | "CANCELLED";
  reviewNotes?: string | null;
  reviewedAt?: string | null;
  createdAt: string;
  school?: { id: string; name: string };
};

export type EmployeeEvalItem = {
  id: string;
  period: string;
  rating: number;
  strengths?: string | null;
  areasForImprovement?: string | null;
  goals?: string | null;
  recommendations?: string | null;
  status: "DRAFT" | "SUBMITTED" | "ACKNOWLEDGED";
  acknowledgedAt?: string | null;
  createdAt: string;
};

interface EmployeeOperationsModuleProps {
  employeeId: string;
  schoolId: string;
  schoolName?: string;
  employeeName: string;
  isPortalView?: boolean;
}

export function EmployeeOperationsModule({
  employeeId,
  schoolId,
  schoolName,
  employeeName,
  isPortalView = false,
}: EmployeeOperationsModuleProps) {
  const [activeTab, setActiveTab] = useState<"DOCUMENTS" | "LEAVES" | "PERFORMANCE">("DOCUMENTS");
  const [documents, setDocuments] = useState<EmployeeDoc[]>([]);
  const [leaves, setLeaves] = useState<EmployeeLeaveItem[]>([]);
  const [evaluations, setEvaluations] = useState<EmployeeEvalItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  // Upload Doc State
  const [uploadOpen, setUploadOpen] = useState(false);
  const [docKind, setDocKind] = useState("ACADEMIC_DEGREE");
  const [docTitle, setDocTitle] = useState("");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);

  // Leave Modal State
  const [leaveOpen, setLeaveOpen] = useState(false);
  const [leaveForm, setLeaveForm] = useState({
    leaveType: "ANNUAL",
    startDate: new Date().toISOString().slice(0, 10),
    endDate: new Date(Date.now() + 86400000 * 3).toISOString().slice(0, 10),
    reason: "",
  });
  const [savingLeave, setSavingLeave] = useState(false);

  // Evaluation Modal State
  const [evalOpen, setEvalOpen] = useState(false);
  const [evalForm, setEvalForm] = useState({
    period: "2025-2026 Term 1",
    rating: 5,
    strengths: "",
    areasForImprovement: "",
    goals: "",
    recommendations: "",
  });
  const [savingEval, setSavingEval] = useState(false);

  async function loadAll() {
    setLoading(true);
    setError("");
    try {
      if (isPortalView) {
        const [d, l, ev] = await Promise.all([
          api<EmployeeDoc[]>("/api/v1/staff-portal/my-documents").catch(() => []),
          api<EmployeeLeaveItem[]>("/api/v1/staff-portal/my-leaves").catch(() => []),
          api<EmployeeEvalItem[]>("/api/v1/staff-portal/my-evaluations").catch(() => []),
        ]);
        setDocuments(d);
        setLeaves(l);
        setEvaluations(ev);
      } else {
        const [d, l, ev] = await Promise.all([
          api<EmployeeDoc[]>(`/api/v1/employees/${employeeId}/documents`).catch(() => []),
          api<EmployeeLeaveItem[]>(`/api/v1/branches/${schoolId}/leaves?employeeId=${employeeId}`).catch(() => []),
          api<EmployeeEvalItem[]>(`/api/v1/branches/${schoolId}/evaluations?employeeId=${employeeId}`).catch(() => []),
        ]);
        setDocuments(d);
        setLeaves(l);
        setEvaluations(ev);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load employee records.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadAll();
  }, [employeeId, schoolId, isPortalView]);

  async function handleUploadDoc(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedFile) {
      setError("Please select a file to upload.");
      return;
    }
    setUploading(true);
    setError("");
    setSuccess("");
    try {
      const formData = new FormData();
      formData.append("kind", docKind);
      formData.append("title", docTitle || selectedFile.name);
      formData.append("schoolId", schoolId);
      formData.append("file", selectedFile);

      const endpoint = isPortalView
        ? `/api/v1/employees/${employeeId}/documents`
        : `/api/v1/employees/${employeeId}/documents`;

      const res = await fetch(endpoint, {
        method: "POST",
        credentials: "include",
        body: formData,
      });

      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.message || "Failed to upload document");
      }

      setSuccess("Document uploaded successfully.");
      setUploadOpen(false);
      setDocTitle("");
      setSelectedFile(null);
      await loadAll();
      setTimeout(() => setSuccess(""), 4000);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to upload document.");
    } finally {
      setUploading(false);
    }
  }

  async function handleVerifyDoc(id: string, status: "VERIFIED" | "REJECTED") {
    setError("");
    try {
      await api(`/api/v1/employees/${employeeId}/documents/${id}/verify`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      });
      setSuccess(`Document status updated to: ${status}`);
      await loadAll();
      setTimeout(() => setSuccess(""), 3000);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Verification failed.");
    }
  }

  async function handleDeleteDoc(id: string) {
    if (!confirm("Are you sure you want to delete this document?")) return;
    setError("");
    try {
      await api(`/api/v1/employees/${employeeId}/documents/${id}`, { method: "DELETE" });
      setSuccess("Document deleted successfully.");
      await loadAll();
      setTimeout(() => setSuccess(""), 3000);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Deletion failed.");
    }
  }

  async function handleCreateLeave(e: React.FormEvent) {
    e.preventDefault();
    setSavingLeave(true);
    setError("");
    setSuccess("");
    try {
      await api(`/api/v1/branches/${schoolId}/leaves`, {
        method: "POST",
        body: JSON.stringify({
          employeeId,
          schoolId,
          ...leaveForm,
        }),
      });

      setSuccess("Leave request submitted successfully.");
      setLeaveOpen(false);
      setLeaveForm({
        leaveType: "ANNUAL",
        startDate: new Date().toISOString().slice(0, 10),
        endDate: new Date(Date.now() + 86400000 * 3).toISOString().slice(0, 10),
        reason: "",
      });
      await loadAll();
      setTimeout(() => setSuccess(""), 4000);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Leave request failed.");
    } finally {
      setSavingLeave(false);
    }
  }

  async function handleReviewLeave(id: string, status: "APPROVED" | "REJECTED") {
    setError("");
    try {
      await api(`/api/v1/branches/${schoolId}/leaves/${id}/review`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      });
      setSuccess(`Leave request has been: ${status}`);
      await loadAll();
      setTimeout(() => setSuccess(""), 3000);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Review failed.");
    }
  }

  async function handleCreateEval(e: React.FormEvent) {
    e.preventDefault();
    setSavingEval(true);
    setError("");
    setSuccess("");
    try {
      await api(`/api/v1/branches/${schoolId}/evaluations`, {
        method: "POST",
        body: JSON.stringify({
          employeeId,
          schoolId,
          ...evalForm,
        }),
      });

      setSuccess("Performance appraisal recorded successfully.");
      setEvalOpen(false);
      await loadAll();
      setTimeout(() => setSuccess(""), 4000);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to record evaluation.");
    } finally {
      setSavingEval(false);
    }
  }

  async function handleAcknowledgeEval(id: string) {
    setError("");
    try {
      await api(`/api/v1/employees/${employeeId}/evaluations/${id}/acknowledge`, {
        method: "PATCH",
      });
      setSuccess("Thank you for acknowledging the performance review.");
      await loadAll();
      setTimeout(() => setSuccess(""), 3000);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Acknowledgment failed.");
    }
  }

  return (
    <div className="rounded-2xl border border-slate-200/90 bg-white p-4 sm:p-5 shadow-xs space-y-4">
      {/* Navigation Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
        <div className="flex flex-wrap items-center gap-1.5 p-1 bg-slate-100/80 rounded-xl">
          <button
            type="button"
            onClick={() => setActiveTab("DOCUMENTS")}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${activeTab === "DOCUMENTS" ? "bg-white text-slate-900 shadow-2xs" : "text-slate-600 hover:text-slate-900"
              }`}
          >
            <FileText className="h-3.5 w-3.5 text-blue-600" />
            <span>Documents &amp; Files ({documents.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("LEAVES")}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${activeTab === "LEAVES" ? "bg-white text-slate-900 shadow-2xs" : "text-slate-600 hover:text-slate-900"
              }`}
          >
            <Calendar className="h-3.5 w-3.5 text-amber-600" />
            <span>Leave Requests ({leaves.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("PERFORMANCE")}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${activeTab === "PERFORMANCE" ? "bg-white text-slate-900 shadow-2xs" : "text-slate-600 hover:text-slate-900"
              }`}
          >
            <Award className="h-3.5 w-3.5 text-indigo-600" />
            <span>Performance Appraisals ({evaluations.length})</span>
          </button>
        </div>

        <div>
          {activeTab === "DOCUMENTS" && (
            <button
              type="button"
              onClick={() => setUploadOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 px-3 py-1.5 text-xs font-bold text-white shadow-2xs transition cursor-pointer"
            >
              <Upload className="h-3.5 w-3.5" />
              <span>+ Upload Document</span>
            </button>
          )}
          {activeTab === "LEAVES" && (
            <button
              type="button"
              onClick={() => setLeaveOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-amber-600 hover:bg-amber-500 px-3 py-1.5 text-xs font-bold text-white shadow-2xs transition cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>+ Request Leave</span>
            </button>
          )}
          {activeTab === "PERFORMANCE" && !isPortalView && (
            <button
              type="button"
              onClick={() => setEvalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 px-3 py-1.5 text-xs font-bold text-white shadow-2xs transition cursor-pointer"
            >
              <Star className="h-3.5 w-3.5" />
              <span>+ Record Appraisal</span>
            </button>
          )}
        </div>
      </div>

      {/* Alerts */}
      {error && (
        <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-700 flex items-center gap-2">
          <AlertCircle className="h-4 w-4 shrink-0 text-rose-500" />
          <span>{error}</span>
        </div>
      )}
      {success && (
        <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-700 flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-500" />
          <span>{success}</span>
        </div>
      )}

      {/* TAB 1: DOCUMENTS */}
      {activeTab === "DOCUMENTS" && (
        <div className="space-y-3">
          {loading ? (
            <div className="p-6 text-center text-xs text-slate-400">Loading documents...</div>
          ) : documents.length > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {documents.map((doc) => (
                <div
                  key={doc.id}
                  className="p-3.5 rounded-xl border border-slate-200/90 bg-slate-50/60 hover:bg-white hover:border-blue-300 transition shadow-2xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <div className="grid h-8 w-8 place-items-center rounded-lg bg-blue-50 text-blue-600 shrink-0">
                        <FileCheck className="h-4 w-4" />
                      </div>
                      <div className="min-w-0">
                        <h4 className="font-bold text-xs sm:text-sm text-slate-900 truncate">{doc.title}</h4>
                        <p className="text-[11px] text-slate-500 font-medium truncate">
                          {doc.kind.replace("_", " ")} · {(doc.sizeBytes / 1024).toFixed(0)} KB
                        </p>
                      </div>
                    </div>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold shrink-0 ${doc.status === "VERIFIED"
                          ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                          : doc.status === "REJECTED"
                            ? "bg-rose-50 text-rose-700 border border-rose-200"
                            : "bg-amber-50 text-amber-700 border border-amber-200"
                        }`}
                    >
                      {doc.status}
                    </span>
                  </div>

                  <div className="mt-3 pt-2.5 border-t border-slate-200/60 flex items-center justify-between text-xs">
                    <span className="text-[11px] text-slate-400">
                      Uploaded: {new Date(doc.createdAt).toLocaleDateString()}
                    </span>
                    <div className="flex items-center gap-2">
                      <a
                        href={`/api/v1/employees/${employeeId}/documents/${doc.id}/file`}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 font-bold text-blue-600 hover:text-blue-700"
                      >
                        <Eye className="h-3 w-3" />
                        <span>View</span>
                      </a>

                      {!isPortalView && doc.status === "PENDING" && (
                        <>
                          <button
                            type="button"
                            onClick={() => handleVerifyDoc(doc.id, "VERIFIED")}
                            className="text-emerald-700 font-bold hover:underline cursor-pointer"
                          >
                            Verify
                          </button>
                          <button
                            type="button"
                            onClick={() => handleVerifyDoc(doc.id, "REJECTED")}
                            className="text-rose-600 font-bold hover:underline cursor-pointer"
                          >
                            Reject
                          </button>
                        </>
                      )}

                      <button
                        type="button"
                        onClick={() => handleDeleteDoc(doc.id)}
                        className="text-slate-400 hover:text-rose-600 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="p-8 text-center text-xs text-slate-400 border border-dashed border-slate-200 rounded-xl">
              No documents uploaded for this staff member yet.
            </div>
          )}
        </div>
      )}

      {/* TAB 2: LEAVE MANAGEMENT */}
      {activeTab === "LEAVES" && (
        <div className="space-y-3">
          {loading ? (
            <div className="p-6 text-center text-xs text-slate-400">Loading leave requests...</div>
          ) : leaves.length > 0 ? (
            <div className="overflow-x-auto rounded-xl border border-slate-200/90">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-100 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                  <tr>
                    <th className="py-2.5 px-3">Leave Type</th>
                    <th className="py-2.5 px-3">Duration</th>
                    <th className="py-2.5 px-3">Days</th>
                    <th className="py-2.5 px-3">Reason</th>
                    <th className="py-2.5 px-3">Status</th>
                    {!isPortalView && <th className="py-2.5 px-3 text-right">Actions</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {leaves.map((l) => (
                    <tr key={l.id} className="hover:bg-slate-50/50">
                      <td className="py-2.5 px-3 font-bold text-slate-900">{l.leaveType}</td>
                      <td className="py-2.5 px-3 text-slate-600 whitespace-nowrap">
                        {new Date(l.startDate).toLocaleDateString()} - {new Date(l.endDate).toLocaleDateString()}
                      </td>
                      <td className="py-2.5 px-3 font-semibold text-slate-800">{l.daysCount} days</td>
                      <td className="py-2.5 px-3 text-slate-600 max-w-xs truncate">{l.reason}</td>
                      <td className="py-2.5 px-3">
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${l.status === "APPROVED"
                              ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                              : l.status === "REJECTED"
                                ? "bg-rose-50 text-rose-700 border border-rose-200"
                                : "bg-amber-50 text-amber-700 border border-amber-200"
                            }`}
                        >
                          {l.status}
                        </span>
                      </td>
                      {!isPortalView && (
                        <td className="py-2.5 px-3 text-right">
                          {l.status === "PENDING" && (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleReviewLeave(l.id, "APPROVED")}
                                className="px-2 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-[10px] shadow-2xs cursor-pointer"
                              >
                                Approve
                              </button>
                              <button
                                type="button"
                                onClick={() => handleReviewLeave(l.id, "REJECTED")}
                                className="px-2 py-1 rounded-lg bg-rose-50 border border-rose-200 hover:bg-rose-100 text-rose-700 font-bold text-[10px] cursor-pointer"
                              >
                                Reject
                              </button>
                            </div>
                          )}
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="p-8 text-center text-xs text-slate-400 border border-dashed border-slate-200 rounded-xl">
              No leave requests recorded for this staff member yet.
            </div>
          )}
        </div>
      )}

      {/* TAB 3: PERFORMANCE EVALUATION */}
      {activeTab === "PERFORMANCE" && (
        <div className="space-y-3">
          {loading ? (
            <div className="p-6 text-center text-xs text-slate-400">Loading performance appraisals...</div>
          ) : evaluations.length > 0 ? (
            <div className="space-y-3">
              {evaluations.map((ev) => (
                <div key={ev.id} className="p-4 rounded-xl border border-slate-200/90 bg-slate-50/60 space-y-2.5">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h4 className="font-bold text-sm text-slate-900">{ev.period}</h4>
                      <p className="text-[11px] text-slate-500">
                        Appraised on: {new Date(ev.createdAt).toLocaleDateString()}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <div className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-50 border border-amber-200 text-amber-700 font-bold text-xs">
                        <Star className="h-3.5 w-3.5 fill-amber-500 text-amber-500" />
                        <span>{ev.rating} / 5</span>
                      </div>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${ev.status === "ACKNOWLEDGED"
                            ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                            : "bg-blue-50 text-blue-700 border border-blue-200"
                          }`}
                      >
                        {ev.status}
                      </span>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs pt-1">
                    {ev.strengths && (
                      <div className="p-2.5 rounded-lg bg-white border border-slate-200/70">
                        <span className="font-bold text-emerald-700 block mb-0.5">Strengths:</span>
                        <p className="text-slate-600">{ev.strengths}</p>
                      </div>
                    )}
                    {ev.areasForImprovement && (
                      <div className="p-2.5 rounded-lg bg-white border border-slate-200/70">
                        <span className="font-bold text-amber-700 block mb-0.5">Areas for Growth:</span>
                        <p className="text-slate-600">{ev.areasForImprovement}</p>
                      </div>
                    )}
                    {ev.goals && (
                      <div className="p-2.5 rounded-lg bg-white border border-slate-200/70 md:col-span-2">
                        <span className="font-bold text-indigo-700 block mb-0.5">Goals:</span>
                        <p className="text-slate-600">{ev.goals}</p>
                      </div>
                    )}
                  </div>

                  {isPortalView && ev.status !== "ACKNOWLEDGED" && (
                    <div className="pt-2 flex justify-end">
                      <button
                        type="button"
                        onClick={() => handleAcknowledgeEval(ev.id)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs shadow-2xs cursor-pointer"
                      >
                        <Check className="h-3.5 w-3.5" />
                        <span>Acknowledge Review</span>
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          ) : (
            <div className="p-8 text-center text-xs text-slate-400 border border-dashed border-slate-200 rounded-xl">
              No performance evaluations recorded for this staff member yet.
            </div>
          )}
        </div>
      )}

      {/* MODAL 1: UPLOAD DOCUMENT */}
      {uploadOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-3xl bg-white p-6 shadow-2xl border border-slate-100 animate-in fade-in max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3.5 border-b border-slate-100">
              <h3 className="text-base font-bold text-slate-900">Upload Employee Document</h3>
              <button
                type="button"
                onClick={() => setUploadOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleUploadDoc} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Document Type</label>
                <select
                  value={docKind}
                  onChange={(e) => setDocKind(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 p-2.5 text-xs text-slate-800 bg-white"
                >
                  <option value="CV_RESUME">CV / Resume</option>
                  <option value="NATIONAL_ID">National ID Card</option>
                  <option value="PASSPORT">Passport</option>
                  <option value="ACADEMIC_DEGREE">Academic Degree / Diploma</option>
                  <option value="TEACHING_LICENSE">Teaching License / Certificate</option>
                  <option value="CONTRACT_AGREEMENT">Employment Contract Agreement</option>
                  <option value="POLICE_CLEARANCE">Police Clearance Certificate</option>
                  <option value="RECOMMENDATION_LETTER">Recommendation Letter</option>
                  <option value="MEDICAL_CERTIFICATE">Medical Certificate</option>
                  <option value="OTHER">Other Document</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Document Title</label>
                <input
                  type="text"
                  value={docTitle}
                  onChange={(e) => setDocTitle(e.target.value)}
                  placeholder="e.g. Bachelor of Education Certificate, Official ID..."
                  className="w-full rounded-xl border border-slate-200 p-2.5 text-xs text-slate-800"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Select File (PDF, JPEG, PNG, WEBP)</label>
                <input
                  type="file"
                  accept=".pdf,image/jpeg,image/png,image/webp"
                  onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
                  className="w-full rounded-xl border border-slate-200 p-2 text-xs text-slate-800"
                  required
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setUploadOpen(false)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={uploading}
                  className="rounded-xl bg-blue-600 px-4 py-2 text-xs font-bold text-white hover:bg-blue-500 disabled:opacity-50 cursor-pointer"
                >
                  {uploading ? "Uploading..." : "Upload Document"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 2: REQUEST LEAVE */}
      {leaveOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-3xl bg-white p-6 shadow-2xl border border-slate-100 animate-in fade-in max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3.5 border-b border-slate-100">
              <h3 className="text-base font-bold text-slate-900">Request Employee Leave</h3>
              <button
                type="button"
                onClick={() => setLeaveOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleCreateLeave} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Leave Category</label>
                <select
                  value={leaveForm.leaveType}
                  onChange={(e) => setLeaveForm({ ...leaveForm, leaveType: e.target.value })}
                  className="w-full rounded-xl border border-slate-200 p-2.5 text-xs text-slate-800 bg-white"
                >
                  <option value="ANNUAL">Annual Leave</option>
                  <option value="SICK">Sick Leave</option>
                  <option value="EMERGENCY">Emergency Leave</option>
                  <option value="MATERNITY">Maternity Leave</option>
                  <option value="PATERNITY">Paternity Leave</option>
                  <option value="STUDY">Study Leave</option>
                  <option value="COMPASSIONATE">Compassionate Leave</option>
                  <option value="UNPAID">Unpaid Leave</option>
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Start Date</label>
                  <input
                    type="date"
                    value={leaveForm.startDate}
                    onChange={(e) => setLeaveForm({ ...leaveForm, startDate: e.target.value })}
                    className="w-full rounded-xl border border-slate-200 p-2.5 text-xs text-slate-800"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">End Date</label>
                  <input
                    type="date"
                    value={leaveForm.endDate}
                    onChange={(e) => setLeaveForm({ ...leaveForm, endDate: e.target.value })}
                    className="w-full rounded-xl border border-slate-200 p-2.5 text-xs text-slate-800"
                    required
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Reason for Leave</label>
                <textarea
                  value={leaveForm.reason}
                  onChange={(e) => setLeaveForm({ ...leaveForm, reason: e.target.value })}
                  placeholder="Brief explanation or details for this leave request..."
                  className="w-full rounded-xl border border-slate-200 p-2.5 text-xs text-slate-800"
                  rows={3}
                  required
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setLeaveOpen(false)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingLeave}
                  className="rounded-xl bg-amber-600 px-4 py-2 text-xs font-bold text-white hover:bg-amber-500 disabled:opacity-50 cursor-pointer"
                >
                  {savingLeave ? "Submitting..." : "Submit Leave Request"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 3: PERFORMANCE APPRAISAL (ADMIN ONLY) */}
      {evalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-lg rounded-3xl bg-white p-6 shadow-2xl border border-slate-100 animate-in fade-in max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3.5 border-b border-slate-100">
              <h3 className="text-base font-bold text-slate-900">Record Performance Appraisal</h3>
              <button
                type="button"
                onClick={() => setEvalOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleCreateEval} className="mt-4 space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Evaluation Period</label>
                  <input
                    type="text"
                    value={evalForm.period}
                    onChange={(e) => setEvalForm({ ...evalForm, period: e.target.value })}
                    placeholder="e.g. 2025-2026 Term 1"
                    className="w-full rounded-xl border border-slate-200 p-2.5 text-xs text-slate-800"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Rating Score (1 - 5)</label>
                  <select
                    value={evalForm.rating}
                    onChange={(e) => setEvalForm({ ...evalForm, rating: parseInt(e.target.value, 10) })}
                    className="w-full rounded-xl border border-slate-200 p-2.5 text-xs text-slate-800 bg-white"
                  >
                    <option value={5}>5 Stars - Exceptional</option>
                    <option value={4}>4 Stars - Very Good</option>
                    <option value={3}>3 Stars - Satisfactory</option>
                    <option value={2}>2 Stars - Needs Improvement</option>
                    <option value={1}>1 Star - Unsatisfactory</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Key Strengths &amp; Achievements</label>
                <textarea
                  value={evalForm.strengths}
                  onChange={(e) => setEvalForm({ ...evalForm, strengths: e.target.value })}
                  placeholder="Key contributions, strengths, and observed accomplishments..."
                  className="w-full rounded-xl border border-slate-200 p-2.5 text-xs text-slate-800"
                  rows={2}
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Areas for Improvement</label>
                <textarea
                  value={evalForm.areasForImprovement}
                  onChange={(e) => setEvalForm({ ...evalForm, areasForImprovement: e.target.value })}
                  placeholder="Development goals and areas needing growth..."
                  className="w-full rounded-xl border border-slate-200 p-2.5 text-xs text-slate-800"
                  rows={2}
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Future Goals &amp; Objectives</label>
                <input
                  type="text"
                  value={evalForm.goals}
                  onChange={(e) => setEvalForm({ ...evalForm, goals: e.target.value })}
                  placeholder="Key targets agreed for the upcoming period..."
                  className="w-full rounded-xl border border-slate-200 p-2.5 text-xs text-slate-800"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setEvalOpen(false)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingEval}
                  className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-bold text-white hover:bg-indigo-500 disabled:opacity-50 cursor-pointer"
                >
                  {savingEval ? "Saving..." : "Save Appraisal"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
