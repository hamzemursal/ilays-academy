import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import {
  AlertCircle,
  CheckCircle2,
  Download,
  FileCheck2,
  FileText,
  History,
  Lock,
  Printer,
  Search,
  Sparkles,
  UserCheck,
} from "lucide-react";
import { api, apiBlob } from "../lib/api";

type OfficialDocumentType =
  | "TRANSFER_CERTIFICATE"
  | "ACADEMIC_TRANSCRIPT"
  | "FULL_ACADEMIC_HISTORY"
  | "CURRENT_YEAR_REPORT"
  | "RECOMMENDATION_LETTER"
  | "CHARACTER_CERTIFICATE"
  | "CLEARANCE_CERTIFICATE";

const DOCUMENT_TYPES: Array<{ type: OfficialDocumentType; label: string; desc: string }> = [
  { type: "TRANSFER_CERTIFICATE", label: "Transfer Certificate", desc: "Official leaving certificate with student & enrollment record" },
  { type: "ACADEMIC_TRANSCRIPT", label: "Academic Transcript", desc: "Certified Term 1 & Term 2 published subject marks" },
  { type: "FULL_ACADEMIC_HISTORY", label: "Full Academic History", desc: "Multi-year study record across all enrolled academic years" },
  { type: "CURRENT_YEAR_REPORT", label: "Current Academic Year Report", desc: "Current-year standing & published term results" },
  { type: "RECOMMENDATION_LETTER", label: "Recommendation Letter", desc: "Editable institutional endorsement letter" },
  { type: "CHARACTER_CERTIFICATE", label: "Character Certificate", desc: "Certification of conduct & school citizenship" },
  { type: "CLEARANCE_CERTIFICATE", label: "School Clearance Certificate", desc: "Financial & institutional clearance verification" },
];

type StudentSummary = {
  id: string;
  permanentId: string;
  fullName: string;
  status: string;
  latestClass: string;
  latestYear: string;
};

type DocumentManifest = {
  id: string;
  studentId: string;
  documentType: OfficialDocumentType;
  documentNumber: string;
  status: "DRAFT" | "APPROVED";
  version: number;
  editableFields: {
    recipientName: string;
    salutation: string;
    openingParagraph: string;
    bodyParagraph: string;
    closingParagraph: string;
    conductRemarks: string;
    destinationSchool: string;
    transferReason: string;
    signatoryName: string;
    signatoryTitle: string;
  };
  snapshot: {
    school: { id: string; name: string; code: string; address: string | null; contactPhone: string | null };
    student: {
      id: string;
      permanentId: string;
      secondaryPermanentId: string | null;
      fullName: string;
      gender: string | null;
      dateOfBirth: string | null;
      guardianName: string | null;
    };
    currentEnrollment: {
      academicYearName: string;
      classLabel: string;
      sectionName: string | null;
    } | null;
    academicHistory: Array<{
      enrollmentId: string;
      academicYearName: string;
      classLabel: string;
      sectionName: string | null;
      annualAverage: number | null;
      term1: { published: boolean; average: number | null; obtained: number; possible: number; subjects: Array<{ subject: string; marks: number | null; maxMarks: number; isAbsent: boolean }> };
      term2: { published: boolean; average: number | null; obtained: number; possible: number; subjects: Array<{ subject: string; marks: number | null; maxMarks: number; isAbsent: boolean }> };
    }>;
    financialClearance: {
      totalInvoiced: number;
      totalPaid: number;
      outstandingBalance: number;
      isCleared: boolean;
    };
  };
  versions: Array<{
    version: number;
    status: "DRAFT" | "APPROVED";
    updatedAt: string;
    updatedByName: string;
    approvedAt?: string | null;
    approvedByName?: string | null;
  }>;
  duplicates?: Array<{
    id: string;
    duplicateNumber: string;
    originalDocumentNumber: string;
    originalApprovedAt: string;
    duplicateIssuedAt: string;
    operatorName: string;
    reason: string;
    feeMode: string;
    invoiceNumber: string | null;
    feeAmountCents: number;
    discountCents: number;
    feeWaived: boolean;
  }>;
  approvedAt: string | null;
  approvedByName: string | null;
  updatedAt: string;
};

export function DocumentCenterPage() {
  const [searchParams] = useSearchParams();
  const [query, setQuery] = useState("");
  const [students, setStudents] = useState<StudentSummary[]>([]);
  const [selectedStudentId, setSelectedStudentId] = useState(searchParams.get("studentId") || "");
  const [context, setContext] = useState<DocumentManifest["snapshot"] | null>(null);
  const [docs, setDocs] = useState<DocumentManifest[]>([]);
  const [branding, setBranding] = useState<{ logo: boolean; stamp: boolean; signature: boolean; watermark: boolean }>({
    logo: true,
    stamp: false,
    signature: false,
    watermark: false,
  });
  const [activeDoc, setActiveDoc] = useState<DocumentManifest | null>(null);
  const [selectedTypes, setSelectedTypes] = useState<OfficialDocumentType[]>(["RECOMMENDATION_LETTER"]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [downloadingKey, setDownloadingKey] = useState<string | null>(null);
  const [dupOpen, setDupOpen] = useState(false);
  const [dupReason, setDupReason] = useState("");
  const [dupFeeMode, setDupFeeMode] = useState<"NONE" | "FULL_FEE" | "PARTIAL_WAIVER" | "FULL_WAIVER" | "CUSTOM_FEE">("NONE");
  const [dupAmountUsd, setDupAmountUsd] = useState("10");
  const [dupDiscountUsd, setDupDiscountUsd] = useState("5");
  const [dupFeeReason, setDupFeeReason] = useState("");

  useEffect(() => {
    api<{ students: StudentSummary[] }>(`/api/v1/official-documents/students?q=${encodeURIComponent(query)}`)
      .then((res) => setStudents(res.students || []))
      .catch(() => {});
  }, [query]);

  async function loadStudentDocs(studentId: string) {
    if (!studentId) return;
    setLoading(true);
    setError("");
    try {
      const res = await api<{
        context: DocumentManifest["snapshot"];
        documents: DocumentManifest[];
        branding: { logo: boolean; stamp: boolean; signature: boolean; watermark: boolean };
      }>(`/api/v1/official-documents/student/${studentId}`);
      setContext(res.context);
      setDocs(res.documents || []);
      setBranding(res.branding);
      if (res.documents?.length > 0) {
        setActiveDoc((prev) => res.documents.find((d) => d.id === prev?.id) || res.documents[0]);
      } else {
        setActiveDoc(null);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load student document context.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (selectedStudentId) {
      void loadStudentDocs(selectedStudentId);
    }
  }, [selectedStudentId]);

  function toggleType(t: OfficialDocumentType) {
    setSelectedTypes((prev) => (prev.includes(t) ? prev.filter((x) => x !== t) : [...prev, t]));
  }

  async function createSelectedDrafts() {
    if (!selectedStudentId || selectedTypes.length === 0) return;
    setSaving(true);
    setError("");
    setMessage("");
    try {
      let lastCreated: DocumentManifest | null = null;
      for (const t of selectedTypes) {
        lastCreated = await api<DocumentManifest>("/api/v1/official-documents/draft", {
          method: "POST",
          body: JSON.stringify({ studentId: selectedStudentId, documentType: t }),
        });
      }
      await loadStudentDocs(selectedStudentId);
      if (lastCreated) setActiveDoc(lastCreated);
      setMessage(`Generated ${selectedTypes.length} editable draft(s) ready for review.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create document draft.");
    } finally {
      setSaving(false);
    }
  }

  async function saveDraftChanges() {
    if (!activeDoc) return;
    setSaving(true);
    setError("");
    setMessage("");
    try {
      const updated = await api<DocumentManifest>(`/api/v1/official-documents/${activeDoc.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          studentId: activeDoc.studentId,
          editableFields: activeDoc.editableFields,
        }),
      });
      setActiveDoc(updated);
      await loadStudentDocs(activeDoc.studentId);
      setMessage(`Saved draft ${updated.documentNumber} (v${updated.version}).`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save draft changes.");
    } finally {
      setSaving(false);
    }
  }

  async function approveDocument() {
    if (!activeDoc) return;
    setSaving(true);
    setError("");
    setMessage("");
    try {
      const approved = await api<DocumentManifest>(`/api/v1/official-documents/${activeDoc.id}/approve`, {
        method: "POST",
        body: JSON.stringify({ studentId: activeDoc.studentId }),
      });
      setActiveDoc(approved);
      await loadStudentDocs(activeDoc.studentId);
      setMessage(`Approved & archived ${approved.documentNumber} (v${approved.version}) in PDF and DOCX.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not approve document.");
    } finally {
      setSaving(false);
    }
  }

  async function triggerBlobDownload(url: string, key: string, fallbackName: string) {
    setDownloadingKey(key);
    setError("");
    try {
      const { blob, filename } = await apiBlob(url);
      const objectUrl = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = objectUrl;
      a.download = filename || fallbackName;
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(objectUrl);
      document.body.removeChild(a);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to download document.");
    } finally {
      setDownloadingKey(null);
    }
  }

  function downloadFile(format: "pdf" | "docx") {
    if (!activeDoc) return;
    const url = `/api/v1/official-documents/${activeDoc.id}/download?studentId=${encodeURIComponent(activeDoc.studentId)}&format=${format}`;
    void triggerBlobDownload(url, `main-${format}`, `${activeDoc.documentNumber}_v${activeDoc.version}.${format}`);
  }

  function downloadDuplicateFile(duplicateId: string, format: "pdf" | "docx") {
    if (!activeDoc) return;
    const url = `/api/v1/official-documents/${activeDoc.id}/duplicate-download?studentId=${encodeURIComponent(activeDoc.studentId)}&duplicateId=${encodeURIComponent(duplicateId)}&format=${format}`;
    void triggerBlobDownload(url, `dup-${duplicateId}-${format}`, `${activeDoc.documentNumber}_duplicate.${format}`);
  }

  async function issueDuplicateCopy() {
    if (!activeDoc) return;
    setSaving(true);
    setError("");
    setMessage("");
    try {
      const res = await api<{ manifest: DocumentManifest; duplicate: { duplicateNumber: string } }>(
        `/api/v1/official-documents/${activeDoc.id}/duplicate`,
        {
          method: "POST",
          body: JSON.stringify({
            studentId: activeDoc.studentId,
            reason: dupReason.trim(),
            feeMode: dupFeeMode,
            amountCents: dupFeeMode === "NONE" || dupFeeMode === "FULL_WAIVER" ? 0 : Math.round((Number(dupAmountUsd) || 0) * 100),
            discountCents: dupFeeMode === "PARTIAL_WAIVER" ? Math.round((Number(dupDiscountUsd) || 0) * 100) : 0,
            feeReason: dupFeeReason.trim() || undefined,
          }),
        },
      );
      setActiveDoc(res.manifest);
      await loadStudentDocs(activeDoc.studentId);
      setDupOpen(false);
      setDupReason("");
      setDupFeeReason("");
      setMessage(`Issued DUPLICATE COPY (${res.duplicate.duplicateNumber}) of ${res.manifest.documentNumber}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not issue duplicate copy.");
    } finally {
      setSaving(false);
    }
  }

  const showAcademicPreview =
    activeDoc &&
    (activeDoc.documentType === "ACADEMIC_TRANSCRIPT" ||
      activeDoc.documentType === "FULL_ACADEMIC_HISTORY" ||
      activeDoc.documentType === "CURRENT_YEAR_REPORT");

  return (
    <div className="space-y-5 pb-10">
      {/* Header Banner */}
      <div className="rounded-2xl border border-[#172B4D]/15 bg-gradient-to-r from-[#172B4D] via-[#1b3a63] to-[#0F766E] p-5 text-white shadow-sm print:hidden">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-2.5 py-0.5 text-[11px] font-bold text-[#C6A45C] border border-white/20">
              <Sparkles className="h-3 w-3" /> Official Document Center
            </span>
            <h1 className="mt-1.5 text-xl font-black tracking-tight">
              Institutional Documents, Transcripts &amp; Certificates
            </h1>
            <p className="mt-0.5 text-xs text-slate-200">
              Select a student, choose required documents, edit permitted text, preview A4 layout, approve, and export PDF or DOCX.
            </p>
          </div>
          <div className="flex items-center gap-2 text-[11px] font-semibold bg-white/10 rounded-xl px-3 py-2 border border-white/15">
            <span>Branding:</span>
            <span className={branding.logo ? "text-emerald-300" : "text-amber-300"}>Logo {branding.logo ? "✓" : "Missing"}</span>
            <span>•</span>
            <span className={branding.stamp ? "text-emerald-300" : "text-slate-300"}>Stamp {branding.stamp ? "✓" : "Blank Box"}</span>
            <span>•</span>
            <span className={branding.signature ? "text-emerald-300" : "text-slate-300"}>Signature {branding.signature ? "✓" : "Blank Line"}</span>
          </div>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-semibold text-rose-700 flex items-center gap-2 print:hidden">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}
      {message && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs font-semibold text-emerald-700 flex items-center gap-2 print:hidden">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{message}</span>
        </div>
      )}

      {/* Step 1: Select Student + Select Required Document Types */}
      <div className="grid gap-4 lg:grid-cols-12 print:hidden">
        <div className="lg:col-span-5 rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs space-y-3">
          <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <UserCheck className="h-4 w-4 text-[#0F766E]" />
            1. Select Student
          </h2>
          <div className="relative">
            <Search className="h-4 w-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search student name or permanent ID..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50 pl-9 pr-3 py-2 text-xs font-medium outline-none focus:border-[#0F766E] focus:bg-white"
            />
          </div>
          <div className="max-h-56 overflow-y-auto divide-y divide-slate-100 rounded-xl border border-slate-100">
            {students.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setSelectedStudentId(s.id)}
                className={`w-full text-left px-3 py-2.5 text-xs transition flex items-center justify-between cursor-pointer ${
                  selectedStudentId === s.id ? "bg-[#0F766E]/10 text-[#172B4D] font-bold" : "hover:bg-slate-50 text-slate-700"
                }`}
              >
                <div>
                  <div className="font-bold text-slate-900">{s.fullName}</div>
                  <div className="text-[11px] text-slate-500">
                    {s.permanentId} · {s.latestClass} ({s.latestYear})
                  </div>
                </div>
                <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-600">{s.status}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="lg:col-span-7 rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <FileText className="h-4 w-4 text-[#172B4D]" />
              2. Select Required Official Documents
            </h2>
            <button
              type="button"
              disabled={!selectedStudentId || selectedTypes.length === 0 || saving}
              onClick={() => void createSelectedDrafts()}
              className="rounded-xl bg-[#0F766E] hover:bg-[#0d635c] px-4 py-2 text-xs font-bold text-white shadow-xs transition cursor-pointer disabled:opacity-50"
            >
              {saving ? "Preparing..." : `Prepare ${selectedTypes.length} Selected Draft(s)`}
            </button>
          </div>
          <div className="grid sm:grid-cols-2 gap-2">
            {DOCUMENT_TYPES.map((dt) => {
              const checked = selectedTypes.includes(dt.type);
              return (
                <label
                  key={dt.type}
                  className={`flex items-start gap-2.5 rounded-xl border p-2.5 text-xs cursor-pointer transition ${
                    checked ? "border-[#0F766E] bg-[#0F766E]/5" : "border-slate-200 hover:bg-slate-50"
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleType(dt.type)}
                    className="mt-0.5 accent-[#0F766E]"
                  />
                  <div>
                    <div className="font-bold text-slate-900">{dt.label}</div>
                    <div className="text-[11px] text-slate-500">{dt.desc}</div>
                  </div>
                </label>
              );
            })}
          </div>
        </div>
      </div>

      {/* Verified Context & Existing Drafts */}
      {context && (
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs space-y-3 print:hidden">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <span className="text-[10px] font-bold uppercase tracking-wider text-[#0F766E]">Verified EMP Student Record</span>
              <h3 className="text-base font-bold text-slate-900">
                {context.student.fullName} ({context.student.permanentId})
              </h3>
              <p className="text-xs text-slate-500">
                {context.currentEnrollment
                  ? `${context.currentEnrollment.classLabel}${context.currentEnrollment.sectionName ? ` · Section ${context.currentEnrollment.sectionName}` : ""} · ${context.currentEnrollment.academicYearName}`
                  : "No enrollment"}
              </p>
            </div>
            <div
              className={`rounded-xl border px-3 py-2 text-xs font-bold ${
                context.financialClearance.isCleared
                  ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                  : "border-amber-200 bg-amber-50 text-amber-800"
              }`}
            >
              Financial Clearance: {context.financialClearance.isCleared ? "CLEARED ($0)" : `Balance $${context.financialClearance.outstandingBalance.toLocaleString()}`}
            </div>
          </div>

          {docs.length > 0 && (
            <div className="flex flex-wrap gap-2 pt-2 border-t border-slate-100">
              {docs.map((d) => (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => setActiveDoc(d)}
                  className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold transition cursor-pointer ${
                    activeDoc?.id === d.id
                      ? "border-[#172B4D] bg-[#172B4D] text-white"
                      : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
                  }`}
                >
                  <FileCheck2 className="h-3.5 w-3.5" />
                  <span>{DOCUMENT_TYPES.find((x) => x.type === d.documentType)?.label}</span>
                  <span className="opacity-75">({d.status} v{d.version})</span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Editor + Live A4 Preview */}
      {loading ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-xs text-slate-500">
          Loading verified student records...
        </div>
      ) : activeDoc ? (
        <div className="grid gap-5 xl:grid-cols-12">
          {/* Left: Editable Fields & Actions */}
          <div className="xl:col-span-5 rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs space-y-3 print:hidden">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Document Editor</span>
                <h3 className="text-sm font-bold text-slate-900">{activeDoc.documentNumber}</h3>
              </div>
              <span
                className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                  activeDoc.status === "APPROVED"
                    ? "bg-emerald-100 text-emerald-700"
                    : "bg-amber-100 text-amber-800"
                }`}
              >
                {activeDoc.status} · v{activeDoc.version}
              </span>
            </div>

            <div className="space-y-2.5 text-xs">
              <label className="block font-semibold text-slate-700">
                Recipient / Addressee
                <input
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
                  value={activeDoc.editableFields.recipientName}
                  onChange={(e) =>
                    setActiveDoc({
                      ...activeDoc,
                      editableFields: { ...activeDoc.editableFields, recipientName: e.target.value },
                    })
                  }
                />
              </label>
              <label className="block font-semibold text-slate-700">
                Salutation
                <input
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
                  value={activeDoc.editableFields.salutation}
                  onChange={(e) =>
                    setActiveDoc({
                      ...activeDoc,
                      editableFields: { ...activeDoc.editableFields, salutation: e.target.value },
                    })
                  }
                />
              </label>
              <label className="block font-semibold text-slate-700">
                Opening Paragraph
                <textarea
                  rows={3}
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
                  value={activeDoc.editableFields.openingParagraph}
                  onChange={(e) =>
                    setActiveDoc({
                      ...activeDoc,
                      editableFields: { ...activeDoc.editableFields, openingParagraph: e.target.value },
                    })
                  }
                />
              </label>
              <label className="block font-semibold text-slate-700">
                Body Paragraph
                <textarea
                  rows={4}
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
                  value={activeDoc.editableFields.bodyParagraph}
                  onChange={(e) =>
                    setActiveDoc({
                      ...activeDoc,
                      editableFields: { ...activeDoc.editableFields, bodyParagraph: e.target.value },
                    })
                  }
                />
              </label>
              <label className="block font-semibold text-slate-700">
                Closing Paragraph
                <textarea
                  rows={2}
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
                  value={activeDoc.editableFields.closingParagraph}
                  onChange={(e) =>
                    setActiveDoc({
                      ...activeDoc,
                      editableFields: { ...activeDoc.editableFields, closingParagraph: e.target.value },
                    })
                  }
                />
              </label>
              <div className="grid grid-cols-2 gap-2">
                <label className="block font-semibold text-slate-700">
                  Signatory Name
                  <input
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
                    value={activeDoc.editableFields.signatoryName}
                    onChange={(e) =>
                      setActiveDoc({
                        ...activeDoc,
                        editableFields: { ...activeDoc.editableFields, signatoryName: e.target.value },
                      })
                    }
                  />
                </label>
                <label className="block font-semibold text-slate-700">
                  Signatory Title
                  <input
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
                    value={activeDoc.editableFields.signatoryTitle}
                    onChange={(e) =>
                      setActiveDoc({
                        ...activeDoc,
                        editableFields: { ...activeDoc.editableFields, signatoryTitle: e.target.value },
                      })
                    }
                  />
                </label>
              </div>
            </div>

            <div className="flex flex-wrap gap-2 pt-3 border-t border-slate-100">
              <button
                type="button"
                disabled={saving}
                onClick={() => void saveDraftChanges()}
                className="rounded-xl border border-slate-300 bg-white hover:bg-slate-50 px-3.5 py-2 text-xs font-bold text-slate-800 cursor-pointer"
              >
                Save Draft
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => void approveDocument()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#0F766E] hover:bg-[#0d635c] px-4 py-2 text-xs font-bold text-white cursor-pointer"
              >
                <Lock className="h-3.5 w-3.5" />
                <span>Approve &amp; Store</span>
              </button>
              <button
                type="button"
                disabled={downloadingKey !== null}
                onClick={() => downloadFile("pdf")}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#172B4D] hover:bg-[#1e3a66] px-3.5 py-2 text-xs font-bold text-white cursor-pointer disabled:opacity-50"
              >
                <Download className="h-3.5 w-3.5" />
                <span>{downloadingKey === "main-pdf" ? "Downloading..." : "PDF"}</span>
              </button>
              <button
                type="button"
                disabled={downloadingKey !== null}
                onClick={() => downloadFile("docx")}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#172B4D] text-[#172B4D] hover:bg-slate-50 px-3.5 py-2 text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                <Download className="h-3.5 w-3.5" />
                <span>{downloadingKey === "main-docx" ? "Downloading..." : "DOCX"}</span>
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold text-slate-600 hover:bg-slate-50 cursor-pointer"
              >
                <Printer className="h-3.5 w-3.5" />
                <span>Print</span>
              </button>
              {activeDoc.status === "APPROVED" && (
                <button
                  type="button"
                  onClick={() => setDupOpen((v) => !v)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-700 hover:bg-rose-100 cursor-pointer"
                >
                  <span>Issue Duplicate Copy</span>
                </button>
              )}
            </div>

            {dupOpen && activeDoc.status === "APPROVED" && (
              <div className="rounded-xl border border-rose-200 bg-rose-50/60 p-3 space-y-2.5 text-xs">
                <div className="font-bold text-rose-800">Issue DUPLICATE COPY (Preserves Original #{activeDoc.documentNumber})</div>
                <input
                  type="text"
                  value={dupReason}
                  onChange={(e) => setDupReason(e.target.value)}
                  placeholder="Reason for replacement / lost document (min 3 chars)..."
                  className="w-full rounded-lg border border-rose-200 bg-white px-2.5 py-1.5 text-xs"
                />
                <div className="grid grid-cols-2 gap-2">
                  <select
                    value={dupFeeMode}
                    onChange={(e) => setDupFeeMode(e.target.value as any)}
                    className="rounded-lg border border-rose-200 bg-white px-2.5 py-1.5 text-xs font-semibold"
                  >
                    <option value="NONE">No Fee (Already Paid / Free)</option>
                    <option value="FULL_FEE">Full Duplicate Fee</option>
                    <option value="PARTIAL_WAIVER">Partial Waiver</option>
                    <option value="FULL_WAIVER">Full Waiver</option>
                    <option value="CUSTOM_FEE">Custom Fee</option>
                  </select>
                  {(dupFeeMode === "FULL_FEE" || dupFeeMode === "PARTIAL_WAIVER" || dupFeeMode === "CUSTOM_FEE") && (
                    <input
                      type="number"
                      min="1"
                      step="0.01"
                      value={dupAmountUsd}
                      onChange={(e) => setDupAmountUsd(e.target.value)}
                      placeholder="Amount USD"
                      className="rounded-lg border border-rose-200 bg-white px-2.5 py-1.5 text-xs"
                    />
                  )}
                </div>
                {dupFeeMode === "PARTIAL_WAIVER" && (
                  <input
                    type="number"
                    min="1"
                    step="0.01"
                    value={dupDiscountUsd}
                    onChange={(e) => setDupDiscountUsd(e.target.value)}
                    placeholder="Waiver Discount USD"
                    className="w-full rounded-lg border border-rose-200 bg-white px-2.5 py-1.5 text-xs"
                  />
                )}
                {(dupFeeMode === "PARTIAL_WAIVER" || dupFeeMode === "FULL_WAIVER" || dupFeeMode === "CUSTOM_FEE") && (
                  <input
                    type="text"
                    value={dupFeeReason}
                    onChange={(e) => setDupFeeReason(e.target.value)}
                    placeholder={
                      dupFeeMode === "CUSTOM_FEE"
                        ? "Mandatory custom fee reason (min 5 chars)..."
                        : "Mandatory fee waiver reason (min 5 chars)..."
                    }
                    className="w-full rounded-lg border border-rose-200 bg-white px-2.5 py-1.5 text-xs"
                  />
                )}
                <div className="flex justify-end gap-2">
                  <button type="button" onClick={() => setDupOpen(false)} className="rounded-lg border border-slate-200 bg-white px-3 py-1 text-xs font-semibold cursor-pointer">
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={saving || dupReason.trim().length < 3}
                    onClick={() => void issueDuplicateCopy()}
                    className="rounded-lg bg-rose-700 hover:bg-rose-800 px-3 py-1 text-xs font-bold text-white cursor-pointer disabled:opacity-50"
                  >
                    Confirm Duplicate Copy
                  </button>
                </div>
              </div>
            )}

            {activeDoc.duplicates && activeDoc.duplicates.length > 0 && (
              <div className="pt-3 border-t border-slate-100">
                <div className="text-[11px] font-bold uppercase tracking-wider text-rose-600 mb-2">
                  Issued Duplicate Copies ({activeDoc.duplicates.length})
                </div>
                <div className="space-y-1.5 max-h-36 overflow-y-auto">
                  {activeDoc.duplicates.map((dup) => (
                    <div key={dup.id} className="flex items-center justify-between rounded-lg border border-rose-100 bg-rose-50/40 px-2.5 py-1.5 text-[11px]">
                      <div>
                        <span className="font-bold text-rose-700">DUPLICATE COPY ({dup.duplicateNumber})</span>
                        <span className="text-slate-600 ml-1.5">• {dup.reason}</span>
                        {dup.invoiceNumber && <span className="text-slate-500 ml-1.5">({dup.invoiceNumber})</span>}
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button type="button" onClick={() => downloadDuplicateFile(dup.id, "pdf")} className="font-bold text-[#172B4D] hover:underline cursor-pointer">
                          PDF
                        </button>
                        <button type="button" onClick={() => downloadDuplicateFile(dup.id, "docx")} className="font-bold text-[#0F766E] hover:underline cursor-pointer">
                          DOCX
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Version History */}
            <div className="pt-3 border-t border-slate-100">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1 mb-2">
                <History className="h-3.5 w-3.5" /> Version History
              </div>
              <div className="space-y-1.5 max-h-32 overflow-y-auto">
                {activeDoc.versions.map((v) => (
                  <div key={v.version} className="flex items-center justify-between rounded-lg bg-[#F3F5F8] px-2.5 py-1.5 text-[11px]">
                    <span className="font-bold text-slate-800">v{v.version} · {v.status}</span>
                    <span className="text-slate-500">{v.updatedByName} · {new Date(v.updatedAt).toLocaleString()}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Right: Live A4 Preview */}
          <div className="xl:col-span-7 flex justify-center">
            <div className="w-full max-w-[794px] rounded-xl border border-slate-300 bg-white p-7 shadow-lg print:shadow-none print:border-0">
              {/* Full-Width Horizontal Logo Banner */}
              <div className="flex flex-col items-center pb-2 mb-3">
                <img
                  src="/assets/branding/ilays-academy-logo.png"
                  alt="Ilays Educational Academy"
                  className="w-full h-auto object-contain"
                />
                <div className="mt-1.5 h-[3px] w-full bg-[#2B4C9B]" />
                <div className="h-[2px] w-full bg-[#C83232]" />
                <p className="mt-1 text-[11px] font-medium text-slate-600 text-center">
                  Ilays Educational Academy
                  {activeDoc.snapshot.school.address ? ` • ${activeDoc.snapshot.school.address}` : ""}
                </p>
              </div>

              {/* Document Title & Reference Row */}
              <div className="mb-3">
                <h2 className="text-base font-black tracking-wide text-[#2B4C9B] uppercase">
                  {DOCUMENT_TYPES.find((x) => x.type === activeDoc.documentType)?.label}
                </h2>
                <div className="mt-1 flex flex-wrap items-center justify-between gap-2 text-xs font-bold text-slate-900">
                  <span>
                    ID: {activeDoc.snapshot.student.permanentId} &nbsp;|&nbsp; Ref: {activeDoc.documentNumber}
                  </span>
                  <span>
                    Status: {activeDoc.status} (v{activeDoc.version})
                  </span>
                </div>
              </div>

              {/* Student Identity Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 border border-slate-700 bg-slate-50 text-xs mb-4">
                <div className="border-b sm:border-r border-slate-700 px-2.5 py-1.5">
                  <span className="font-bold text-slate-900">Student name: </span>
                  <span className="text-slate-800">{activeDoc.snapshot.student.fullName}</span>
                </div>
                <div className="border-b border-slate-700 px-2.5 py-1.5">
                  <span className="font-bold text-slate-900">Class / Year: </span>
                  <span className="text-slate-800">
                    {activeDoc.snapshot.currentEnrollment
                      ? `${activeDoc.snapshot.currentEnrollment.classLabel}${activeDoc.snapshot.currentEnrollment.sectionName ? ` (${activeDoc.snapshot.currentEnrollment.sectionName})` : ""} — ${activeDoc.snapshot.currentEnrollment.academicYearName}`
                      : "N/A"}
                  </span>
                </div>
                <div className="sm:border-r border-b sm:border-b-0 border-slate-700 px-2.5 py-1.5">
                  <span className="font-bold text-slate-900">Student ID: </span>
                  <span className="text-slate-800">{activeDoc.snapshot.student.permanentId}</span>
                </div>
                <div className="px-2.5 py-1.5">
                  <span className="font-bold text-slate-900">School name: </span>
                  <span className="text-slate-800">Ilays Educational Academy</span>
                </div>
              </div>

              {/* Body */}
              <div className="space-y-3 text-xs leading-relaxed text-slate-800 mb-5">
                {activeDoc.editableFields.salutation && (
                  <p className="font-bold text-slate-900">{activeDoc.editableFields.salutation}</p>
                )}
                <p>{activeDoc.editableFields.openingParagraph}</p>
                <p>{activeDoc.editableFields.bodyParagraph}</p>
                <p>{activeDoc.editableFields.closingParagraph}</p>
              </div>

              {/* Published Academic History Table (when applicable) */}
              {showAcademicPreview && (() => {
                const yearsToShow =
                  activeDoc.documentType === "CURRENT_YEAR_REPORT"
                    ? activeDoc.snapshot.academicHistory.slice(0, 1)
                    : [...activeDoc.snapshot.academicHistory].reverse();

                if (yearsToShow.length === 0) return null;

                if (yearsToShow.length === 1) {
                  const yr = yearsToShow[0];
                  const allSubjects = Array.from(
                    new Set([...yr.term1.subjects.map((s) => s.subject), ...yr.term2.subjects.map((s) => s.subject)]),
                  ).sort();
                  const totalObtained = yr.term1.obtained + yr.term2.obtained;
                  const totalPossible = yr.term1.possible + yr.term2.possible;
                  return (
                    <div className="mb-6 overflow-hidden border border-slate-700 text-xs">
                      <div className="bg-[#2B4C9B] text-white px-3 py-1.5 flex justify-between font-bold">
                        <span>
                          {yr.academicYearName} — {yr.classLabel}
                          {yr.sectionName ? ` (${yr.sectionName})` : ""}
                        </span>
                        <span>Annual Avg: {yr.annualAverage != null ? `${yr.annualAverage}%` : "Pending both terms"}</span>
                      </div>
                      <table className="w-full border-collapse text-xs">
                        <thead>
                          <tr className="bg-[#B9DFB0] text-slate-900 font-bold">
                            <th className="border border-slate-700 px-2 py-1 text-left w-8">#</th>
                            <th className="border border-slate-700 px-2 py-1 text-left">MAADDO / SUBJECT</th>
                            <th className="border border-slate-700 px-2 py-1 text-center w-20">TERM 1</th>
                            <th className="border border-slate-700 px-2 py-1 text-center w-20">TERM 2</th>
                            <th className="border border-slate-700 px-2 py-1 text-center w-20">AVERAGE</th>
                          </tr>
                        </thead>
                        <tbody>
                          {allSubjects.slice(0, 18).map((subj, idx) => {
                            const t1s = yr.term1.subjects.find((s) => s.subject === subj);
                            const t2s = yr.term2.subjects.find((s) => s.subject === subj);
                            const t1Val = t1s ? (t1s.isAbsent ? "Absent" : `${t1s.marks ?? "—"}`) : "—";
                            const t2Val = t2s ? (t2s.isAbsent ? "Absent" : `${t2s.marks ?? "—"}`) : "—";
                            const t1Pct = t1s && !t1s.isAbsent && t1s.marks != null && t1s.maxMarks > 0 ? (t1s.marks / t1s.maxMarks) * 100 : null;
                            const t2Pct = t2s && !t2s.isAbsent && t2s.marks != null && t2s.maxMarks > 0 ? (t2s.marks / t2s.maxMarks) * 100 : null;
                            const avgNums = [t1Pct, t2Pct].filter((v): v is number => v != null);
                            const subjAvg = avgNums.length > 0 ? `${Math.round((avgNums.reduce((a, b) => a + b, 0) / avgNums.length) * 10) / 10}%` : "—";
                            return (
                              <tr key={subj} className={idx % 2 === 1 ? "bg-slate-50" : "bg-white"}>
                                <td className="border border-slate-700 px-2 py-1 text-slate-700">{idx + 1}</td>
                                <td className="border border-slate-700 px-2 py-1 font-semibold text-slate-900">{subj}</td>
                                <td className="border border-slate-700 px-2 py-1 text-center">{t1Val}</td>
                                <td className="border border-slate-700 px-2 py-1 text-center">{t2Val}</td>
                                <td className="border border-slate-700 px-2 py-1 text-center">{subjAvg}</td>
                              </tr>
                            );
                          })}
                          <tr className="bg-[#C83232] text-white font-bold">
                            <td className="border border-slate-700 px-2 py-1" />
                            <td className="border border-slate-700 px-2 py-1">WADAR / TOTAL</td>
                            <td className="border border-slate-700 px-2 py-1 text-center">{yr.term1.published ? `${yr.term1.obtained}/${yr.term1.possible}` : "—"}</td>
                            <td className="border border-slate-700 px-2 py-1 text-center">{yr.term2.published ? `${yr.term2.obtained}/${yr.term2.possible}` : "—"}</td>
                            <td className="border border-slate-700 px-2 py-1 text-center">{totalPossible > 0 ? `${totalObtained}/${totalPossible}` : "—"}</td>
                          </tr>
                          <tr className="bg-[#B9DFB0] text-slate-900 font-bold">
                            <td className="border border-slate-700 px-2 py-1" />
                            <td className="border border-slate-700 px-2 py-1">AVERAGE / CELCELIS</td>
                            <td className="border border-slate-700 px-2 py-1 text-center">{yr.term1.published && yr.term1.average != null ? `${yr.term1.average}%` : "—"}</td>
                            <td className="border border-slate-700 px-2 py-1 text-center">{yr.term2.published && yr.term2.average != null ? `${yr.term2.average}%` : "—"}</td>
                            <td className="border border-slate-700 px-2 py-1 text-center">{yr.annualAverage != null ? `${yr.annualAverage}%` : "—"}</td>
                          </tr>
                        </tbody>
                      </table>
                    </div>
                  );
                }

                const allSubjects = Array.from(
                  new Set(yearsToShow.flatMap((yr) => [...yr.term1.subjects.map((s) => s.subject), ...yr.term2.subjects.map((s) => s.subject)])),
                ).sort();
                return (
                  <div className="mb-6 overflow-hidden border border-slate-700 text-xs">
                    <div className="bg-[#2B4C9B] text-white px-3 py-1.5 font-bold uppercase">
                      TRANSCRIPT FROM {yearsToShow[0].classLabel} TO {yearsToShow[yearsToShow.length - 1].classLabel}
                    </div>
                    <table className="w-full border-collapse text-xs">
                      <thead>
                        <tr className="bg-[#B9DFB0] text-slate-900 font-bold">
                          <th className="border border-slate-700 px-2 py-1 text-left w-8">#</th>
                          <th className="border border-slate-700 px-2 py-1 text-left">MAADDO / SUBJECT</th>
                          {yearsToShow.map((yr) => (
                            <th key={yr.enrollmentId} className="border border-slate-700 px-2 py-1 text-center">
                              {yr.classLabel}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {allSubjects.slice(0, 18).map((subj, idx) => (
                          <tr key={subj} className={idx % 2 === 1 ? "bg-slate-50" : "bg-white"}>
                            <td className="border border-slate-700 px-2 py-1 text-slate-700">{idx + 1}</td>
                            <td className="border border-slate-700 px-2 py-1 font-semibold text-slate-900">{subj}</td>
                            {yearsToShow.map((yr) => {
                              const t1s = yr.term1.subjects.find((s) => s.subject === subj);
                              const t2s = yr.term2.subjects.find((s) => s.subject === subj);
                              const t1Pct = t1s && !t1s.isAbsent && t1s.marks != null && t1s.maxMarks > 0 ? (t1s.marks / t1s.maxMarks) * 100 : null;
                              const t2Pct = t2s && !t2s.isAbsent && t2s.marks != null && t2s.maxMarks > 0 ? (t2s.marks / t2s.maxMarks) * 100 : null;
                              const nums = [t1Pct, t2Pct].filter((v): v is number => v != null);
                              return (
                                <td key={yr.enrollmentId} className="border border-slate-700 px-2 py-1 text-center">
                                  {nums.length > 0 ? `${Math.round((nums.reduce((a, b) => a + b, 0) / nums.length) * 10) / 10}%` : ""}
                                </td>
                              );
                            })}
                          </tr>
                        ))}
                        <tr className="bg-[#C83232] text-white font-bold">
                          <td className="border border-slate-700 px-2 py-1" />
                          <td className="border border-slate-700 px-2 py-1">WADAR / TOTAL</td>
                          {yearsToShow.map((yr) => {
                            const obt = yr.term1.obtained + yr.term2.obtained;
                            const pos = yr.term1.possible + yr.term2.possible;
                            return (
                              <td key={yr.enrollmentId} className="border border-slate-700 px-2 py-1 text-center">
                                {pos > 0 ? `${obt}/${pos}` : "—"}
                              </td>
                            );
                          })}
                        </tr>
                        <tr className="bg-[#B9DFB0] text-slate-900 font-bold">
                          <td className="border border-slate-700 px-2 py-1" />
                          <td className="border border-slate-700 px-2 py-1">AVERAGE / CELCELIS</td>
                          {yearsToShow.map((yr) => (
                            <td key={yr.enrollmentId} className="border border-slate-700 px-2 py-1 text-center">
                              {yr.annualAverage != null ? `${yr.annualAverage}%` : yr.term1.average != null ? `${yr.term1.average}%` : "—"}
                            </td>
                          ))}
                        </tr>
                      </tbody>
                    </table>
                  </div>
                );
              })()}

              {/* Signature & Stamp */}
              <div className="mt-10 pt-4 border-t border-slate-200 flex items-end justify-between gap-6">
                <div>
                  <div className="h-10 border-b border-slate-600 w-44 mb-1" />
                  <div className="text-xs font-bold text-slate-900">{activeDoc.editableFields.signatoryName}</div>
                  <div className="text-[11px] text-slate-500">{activeDoc.editableFields.signatoryTitle}</div>
                </div>
                <div className="h-16 w-32 rounded-lg border border-dashed border-slate-300 grid place-items-center text-[10px] font-bold text-slate-400 text-center px-2">
                  OFFICIAL SCHOOL STAMP
                </div>
              </div>
              <div className="mt-6 pt-2 border-t border-slate-200 text-center text-[10px] text-slate-500">
                Ilays Educational Academy
                {activeDoc.snapshot.school.address ? `, ${activeDoc.snapshot.school.address}` : ""} • {activeDoc.documentNumber}
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
