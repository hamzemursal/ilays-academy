import { useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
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

type DocumentFinancialSummary = {
  configuredAmountCents: number;
  currency: string;
  issuanceFee: {
    feeId: string | null;
    invoiceNumber: string | null;
    amountCents: number;
    discountCents: number;
    paidCents: number;
    outstandingCents: number;
    status: "NO_FEE" | "UNPAID" | "PARTIALLY_PAID" | "PAID" | "WAIVED";
    receiptNumbers: string[];
    createdAt: string | null;
  };
  exitFee: {
    feeId: string | null;
    invoiceNumber: string | null;
    amountCents: number;
    paidCents: number;
    outstandingCents: number;
    status: string | null;
    receiptNumbers: string[];
  } | null;
  combinedOutstandingCents: number;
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
    motherName?: string;
    fatherName?: string;
    placeOfBirth?: string;
    dateOfBirth?: string;
    textAlign?: "left" | "center" | "right" | "justify";
    fontSize?: "sm" | "md" | "lg";
  };
  snapshot: {
    school: { id: string; name: string; code: string; address: string | null; contactPhone: string | null };
    student: {
      id: string;
      permanentId: string;
      secondaryPermanentId: string | null;
      fullName: string;
      fatherName?: string;
      motherName?: string | null;
      placeOfBirth?: string | null;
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
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [query, setQuery] = useState("");
  const [filterYearId, setFilterYearId] = useState("");
  const [filterLevel, setFilterLevel] = useState("");
  const [filterSection, setFilterSection] = useState("");
  const [filterStatus, setFilterStatus] = useState("");
  const [filterOptions, setFilterOptions] = useState<{
    years: Array<{ id: string; name: string; isCurrent: boolean }>;
    levels: Array<{ value: string; label: string }>;
    sections: string[];
  }>({ years: [], levels: [], sections: [] });
  const [students, setStudents] = useState<StudentSummary[]>([]);
  const [selectedStudentId, setSelectedStudentId] = useState(searchParams.get("studentId") || "");
  const [context, setContext] = useState<DocumentManifest["snapshot"] | null>(null);
  const [docs, setDocs] = useState<DocumentManifest[]>([]);
  const [financialSummary, setFinancialSummary] = useState<DocumentFinancialSummary | null>(null);
  const [branding, setBranding] = useState<{ logo: boolean; stamp: boolean; signature: boolean; watermark: boolean }>({
    logo: true,
    stamp: false,
    signature: false,
    watermark: false,
  });
  const [activeDoc, setActiveDoc] = useState<DocumentManifest | null>(null);
  const [focusedField, setFocusedField] = useState<"openingParagraph" | "bodyParagraph" | "closingParagraph">("openingParagraph");
  const [selectedTypes, setSelectedTypes] = useState<OfficialDocumentType[]>(["RECOMMENDATION_LETTER"]);
  const [showAllHistory, setShowAllHistory] = useState(false);

  const visibleDocs = showAllHistory
    ? docs
    : selectedTypes.length > 0
      ? docs.filter((d) => selectedTypes.includes(d.documentType))
      : [];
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
  const [payOpen, setPayOpen] = useState(false);
  const [payMethod, setPayMethod] = useState<"CASH" | "ZAAD" | "E_DAHAB" | "SAHAL" | "BANK_TRANSFER">("CASH");
  const [payAmountUsd, setPayAmountUsd] = useState("");
  const [payRef, setPayRef] = useState("");
  const [adjustOpen, setAdjustOpen] = useState(false);
  const [adjustMode, setAdjustMode] = useState<"FULL_FEE" | "PARTIAL_WAIVER" | "FULL_WAIVER" | "CUSTOM_FEE">("PARTIAL_WAIVER");
  const [adjustAmountUsd, setAdjustAmountUsd] = useState("");
  const [adjustReason, setAdjustReason] = useState("");

  useEffect(() => {
    const params = new URLSearchParams();
    if (query.trim()) params.set("q", query.trim());
    if (filterYearId) params.set("academicYearId", filterYearId);
    if (filterLevel) params.set("level", filterLevel);
    if (filterSection) params.set("sectionName", filterSection);
    if (filterStatus) params.set("status", filterStatus);

    api<{
      students: StudentSummary[];
      filters?: {
        years: Array<{ id: string; name: string; isCurrent: boolean }>;
        levels: Array<{ value: string; label: string }>;
        sections: string[];
      };
    }>(`/api/v1/official-documents/students?${params.toString()}`)
      .then((res) => {
        setStudents(res.students || []);
        if (res.filters) setFilterOptions(res.filters);
      })
      .catch(() => { });
  }, [query, filterYearId, filterLevel, filterSection, filterStatus]);

  async function loadStudentDocs(studentId: string) {
    if (!studentId) return;
    setLoading(true);
    setError("");
    try {
      const res = await api<{
        context: DocumentManifest["snapshot"];
        documents: DocumentManifest[];
        financialSummary?: DocumentFinancialSummary;
        branding: { logo: boolean; stamp: boolean; signature: boolean; watermark: boolean };
      }>(`/api/v1/official-documents/student/${studentId}`);
      setContext(res.context);
      setDocs(res.documents || []);
      setFinancialSummary(res.financialSummary ?? null);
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

  useEffect(() => {
    if (visibleDocs.length === 0) {
      if (activeDoc !== null) setActiveDoc(null);
      return;
    }
    if (!activeDoc || !visibleDocs.some((d) => d.id === activeDoc.id)) {
      setActiveDoc(visibleDocs[0]);
    }
  }, [docs, selectedTypes, showAllHistory]);

  function applyInlineFormat(prefix: string, suffix: string) {
    if (!activeDoc) return;
    const el = document.getElementById(`doc-field-${focusedField}`) as HTMLTextAreaElement | null;
    const currentVal = activeDoc.editableFields[focusedField] || "";
    if (!el) {
      setActiveDoc({
        ...activeDoc,
        editableFields: { ...activeDoc.editableFields, [focusedField]: `${prefix}${currentVal}${suffix}` },
      });
      return;
    }
    const start = el.selectionStart ?? 0;
    const end = el.selectionEnd ?? 0;
    const selected = start !== end ? currentVal.slice(start, end) : "text";
    const nextVal = `${currentVal.slice(0, start)}${prefix}${selected}${suffix}${currentVal.slice(end)}`;
    setActiveDoc({
      ...activeDoc,
      editableFields: { ...activeDoc.editableFields, [focusedField]: nextVal },
    });
  }

  function renderFormattedRuns(input: string): Array<{ text: string; bold?: boolean; italic?: boolean; color?: string }> {
    if (!input) return [];
    const tokenRegex = /(\*\*[^*]+\*\*|\*[^*]+\*|\[color=(#[0-9a-fA-F]{6})\][\s\S]*?\[\/color\])/g;
    const runs: Array<{ text: string; bold?: boolean; italic?: boolean; color?: string }> = [];
    let lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = tokenRegex.exec(input)) !== null) {
      if (match.index > lastIndex) runs.push({ text: input.slice(lastIndex, match.index) });
      const token = match[0];
      if (token.startsWith("**") && token.endsWith("**")) {
        runs.push({ text: token.slice(2, -2), bold: true });
      } else if (token.startsWith("*") && token.endsWith("*")) {
        runs.push({ text: token.slice(1, -1), italic: true });
      } else if (token.startsWith("[color=")) {
        const hex = match[2];
        const inner = token.replace(/^\[color=#[0-9a-fA-F]{6}\]/, "").replace(/\[\/color\]$/, "");
        for (const ir of renderFormattedRuns(inner)) runs.push({ ...ir, color: ir.color || hex });
      }
      lastIndex = match.index + token.length;
    }
    if (lastIndex < input.length) runs.push({ text: input.slice(lastIndex) });
    return runs;
  }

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
      setShowAllHistory(false);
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
        body: JSON.stringify({
          studentId: activeDoc.studentId,
          editableFields: activeDoc.editableFields,
        }),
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
    if (!activeDoc || activeDoc.status !== "APPROVED") return;
    const url = `/api/v1/official-documents/${activeDoc.id}/download?studentId=${encodeURIComponent(activeDoc.studentId)}&format=${format}`;
    void triggerBlobDownload(url, `main-${format}`, `${activeDoc.documentNumber}_v${activeDoc.version}.${format}`);
  }

  async function downloadAllApproved(format: "pdf" | "docx") {
    const approvedDocs = visibleDocs.filter((d) => d.status === "APPROVED");
    for (const d of approvedDocs) {
      const url = `/api/v1/official-documents/${d.id}/download?studentId=${encodeURIComponent(d.studentId)}&format=${format}`;
      await triggerBlobDownload(url, `bulk-${d.id}-${format}`, `${d.documentNumber}_v${d.version}.${format}`);
    }
  }

  function downloadDuplicateFile(duplicateId: string, format: "pdf" | "docx") {
    if (!activeDoc) return;
    const url = `/api/v1/official-documents/${activeDoc.id}/duplicate-download?studentId=${encodeURIComponent(activeDoc.studentId)}&duplicateId=${encodeURIComponent(duplicateId)}&format=${format}`;
    void triggerBlobDownload(url, `dup-${duplicateId}-${format}`, `${activeDoc.documentNumber}_duplicate.${format}`);
  }

  async function deleteDraftDocument() {
    if (!activeDoc || activeDoc.status !== "DRAFT") return;
    setSaving(true);
    setError("");
    setMessage("");
    try {
      await api(`/api/v1/official-documents/${activeDoc.id}?studentId=${encodeURIComponent(activeDoc.studentId)}`, {
        method: "DELETE",
      });
      setMessage(`Deleted draft ${activeDoc.documentNumber}.`);
      await loadStudentDocs(activeDoc.studentId);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete draft.");
    } finally {
      setSaving(false);
    }
  }

  async function startNewBillableRequest() {
    if (!context) return;
    setSaving(true);
    setError("");
    setMessage("");
    try {
      const res = await api<{ financialSummary: DocumentFinancialSummary }>(
        `/api/v1/official-documents/student/${context.student.id}/new-billable-request`,
        { method: "POST" },
      );
      setFinancialSummary(res.financialSummary);
      setMessage(
        `Created new Document Issuance Fee invoice (${res.financialSummary.issuanceFee.invoiceNumber ?? "DOCFEE"}).`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not start new billable request.");
    } finally {
      setSaving(false);
    }
  }

  async function collectIssuancePayment() {
    if (!context || !financialSummary?.issuanceFee.feeId) return;
    const amountCents = Math.round((Number(payAmountUsd) || 0) * 100);
    if (amountCents <= 0) {
      setError("Enter a valid payment amount greater than $0.00.");
      return;
    }
    setSaving(true);
    setError("");
    setMessage("");
    try {
      await api(`/api/v1/fees/${financialSummary.issuanceFee.feeId}/payments`, {
        method: "POST",
        body: JSON.stringify({
          allocations: [
            {
              paymentMethod: payMethod,
              amountCents,
              transactionRef: payRef.trim() || undefined,
            },
          ],
        }),
      });
      setPayOpen(false);
      setPayRef("");
      await loadStudentDocs(context.student.id);
      setMessage("Payment recorded successfully. Receipt and financial summary updated.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not record payment.");
    } finally {
      setSaving(false);
    }
  }

  async function adjustIssuanceFee() {
    if (!context || !financialSummary?.issuanceFee.feeId) return;
    if (adjustMode !== "FULL_FEE" && adjustReason.trim().length < 5) {
      setError("Please enter a reason (at least 5 characters) for waivers or custom fee adjustments.");
      return;
    }
    const cents = Math.round((Number(adjustAmountUsd) || 0) * 100);
    if ((adjustMode === "PARTIAL_WAIVER" || adjustMode === "CUSTOM_FEE") && cents <= 0) {
      setError("Enter a valid USD amount greater than $0.00.");
      return;
    }
    setSaving(true);
    setError("");
    setMessage("");
    try {
      const res = await api<{ financialSummary: DocumentFinancialSummary }>(
        `/api/v1/official-documents/student/${context.student.id}/issuance-fee/adjust`,
        {
          method: "POST",
          body: JSON.stringify({
            mode: adjustMode,
            discountCents: adjustMode === "PARTIAL_WAIVER" ? cents : undefined,
            customAmountCents: adjustMode === "CUSTOM_FEE" ? cents : undefined,
            reason: adjustReason.trim() || undefined,
          }),
        },
      );
      setFinancialSummary(res.financialSummary);
      setAdjustOpen(false);
      setAdjustReason("");
      await loadStudentDocs(context.student.id);
      setMessage(`Document Issuance Fee updated (${adjustMode.replaceAll("_", " ")}).`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update fee adjustment.");
    } finally {
      setSaving(false);
    }
  }

  function deferAndCloseSession() {
    const studentName = context?.student.fullName || "student";
    setSelectedStudentId("");
    setContext(null);
    setDocs([]);
    setActiveDoc(null);
    setFinancialSummary(null);
    setPayOpen(false);
    setError("");
    setMessage(`Session closed for ${studentName}. Approved documents and any unpaid invoice remain safely stored.`);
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
              Select a student and  choose required documents..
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
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 text-[11px]">
            <select
              value={filterYearId}
              onChange={(e) => setFilterYearId(e.target.value)}
              className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 font-semibold text-slate-700 outline-none focus:border-[#0F766E]"
            >
              <option value="">All Years</option>
              {filterOptions.years.map((y) => (
                <option key={y.id} value={y.id}>
                  {y.name}
                </option>
              ))}
            </select>
            <select
              value={filterLevel}
              onChange={(e) => setFilterLevel(e.target.value)}
              className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 font-semibold text-slate-700 outline-none focus:border-[#0F766E]"
            >
              <option value="">All Classes</option>
              {filterOptions.levels.map((l) => (
                <option key={l.value} value={l.value}>
                  {l.label}
                </option>
              ))}
            </select>
            <select
              value={filterSection}
              onChange={(e) => setFilterSection(e.target.value)}
              className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 font-semibold text-slate-700 outline-none focus:border-[#0F766E]"
            >
              <option value="">All Sections</option>
              {filterOptions.sections.map((sec) => (
                <option key={sec} value={sec}>
                  Section {sec}
                </option>
              ))}
            </select>
            <select
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value)}
              className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 font-semibold text-slate-700 outline-none focus:border-[#0F766E]"
            >
              <option value="">All Status</option>
              <option value="ACTIVE">Active</option>
              <option value="ALUMNI">Alumni</option>
            </select>
          </div>
          <div className="max-h-52 overflow-y-auto divide-y divide-slate-100 rounded-xl border border-slate-100">
            {students.length === 0 ? (
              <div className="p-4 text-center text-xs text-slate-400">
                No students found for the selected Year / Class / Section filter.
              </div>
            ) : (
              students.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setSelectedStudentId(s.id)}
                  className={`w-full text-left px-3 py-2.5 text-xs transition flex items-center justify-between cursor-pointer ${selectedStudentId === s.id ? "bg-[#0F766E]/10 text-[#172B4D] font-bold" : "hover:bg-slate-50 text-slate-700"
                    }`}
                >
                  <div>
                    <div className="font-bold text-slate-900">{s.fullName}</div>
                    <div className="text-[11px] text-slate-500">
                      {s.permanentId} · {s.latestClass} • {s.latestYear}
                    </div>
                  </div>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${s.status === "ALUMNI"
                        ? "bg-indigo-100 text-indigo-700"
                        : "bg-slate-100 text-slate-600"
                      }`}
                  >
                    {s.status}
                  </span>
                </button>
              ))
            )}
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
                  className={`flex items-start gap-2.5 rounded-xl border p-2.5 text-xs cursor-pointer transition ${checked ? "border-[#0F766E] bg-[#0F766E]/5" : "border-slate-200 hover:bg-slate-50"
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
            {context.financialClearance.isCleared ? (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-700">
                Financial Clearance: CLEARED ($0)
              </div>
            ) : (
              <button
                type="button"
                onClick={() => navigate(`/school/fees?studentId=${encodeURIComponent(context.student.id)}`)}
                title="Open student's fee profile to view owed years/months and collect payment"
                className="inline-flex items-center gap-2 rounded-xl border border-amber-300 bg-amber-50 hover:bg-amber-100 px-3 py-2 text-xs font-bold text-amber-900 shadow-2xs transition cursor-pointer"
              >
                <span>Financial Clearance: Balance ${context.financialClearance.outstandingBalance.toLocaleString()}</span>
                <span className="rounded-md bg-amber-200/80 px-1.5 py-0.5 text-[10px] font-extrabold text-amber-950">
                  Collect →
                </span>
              </button>
            )}
          </div>

          {/* Shared Document Issuance Financial Summary (Separate from Individual Document Cards) */}
          {financialSummary && (
            <div className="rounded-2xl border border-slate-200 bg-gradient-to-r from-slate-50 via-white to-blue-50/40 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-blue-700">
                    Shared Document Financial Summary • One Common Fee (1–7 Documents)
                  </span>
                  <div className="text-xs text-slate-600 mt-0.5">
                    {financialSummary.issuanceFee.invoiceNumber
                      ? `Invoice: ${financialSummary.issuanceFee.invoiceNumber}`
                      : financialSummary.configuredAmountCents > 0
                        ? "Invoice will be created on first draft"
                        : "Branch issuance fee is $0.00"}
                    {financialSummary.issuanceFee.receiptNumbers.length > 0 && (
                      <span className="ml-2 font-mono font-semibold text-emerald-700">
                        • Receipt: {financialSummary.issuanceFee.receiptNumbers.join(", ")}
                      </span>
                    )}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {financialSummary.issuanceFee.feeId && financialSummary.issuanceFee.outstandingCents > 0 && (
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => {
                        setPayAmountUsd((financialSummary.issuanceFee.outstandingCents / 100).toFixed(2));
                        setAdjustOpen(false);
                        setPayOpen((v) => !v);
                      }}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 px-3 py-1.5 text-xs font-bold text-white shadow-2xs cursor-pointer disabled:opacity-50"
                    >
                      <span>Collect Payment Now</span>
                    </button>
                  )}
                  {financialSummary.issuanceFee.feeId && financialSummary.issuanceFee.status !== "PAID" && (
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => {
                        setPayOpen(false);
                        setAdjustAmountUsd(
                          adjustMode === "CUSTOM_FEE"
                            ? (financialSummary.issuanceFee.amountCents / 100).toFixed(2)
                            : ((Math.max(financialSummary.issuanceFee.amountCents / 2, 100)) / 100).toFixed(2),
                        );
                        setAdjustOpen((v) => !v);
                      }}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 hover:bg-amber-100 px-3 py-1.5 text-xs font-bold text-amber-900 shadow-2xs cursor-pointer disabled:opacity-50"
                    >
                      <span>Waive / Adjust Fee</span>
                    </button>
                  )}
                  {financialSummary.configuredAmountCents > 0 &&
                    (financialSummary.issuanceFee.status === "NO_FEE" ||
                      financialSummary.issuanceFee.status === "PAID" ||
                      financialSummary.issuanceFee.status === "WAIVED") && (
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => void startNewBillableRequest()}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-blue-200 bg-white hover:bg-blue-50 px-3 py-1.5 text-xs font-bold text-blue-700 shadow-2xs cursor-pointer disabled:opacity-50"
                      >
                        <span>
                          {financialSummary.issuanceFee.status === "NO_FEE"
                            ? `Create Issuance Invoice ($${(financialSummary.configuredAmountCents / 100).toFixed(2)})`
                            : "Start New Billable Request"}
                        </span>
                      </button>
                    )}
                  <button
                    type="button"
                    disabled={saving}
                    onClick={deferAndCloseSession}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 px-3 py-1.5 text-xs font-bold text-slate-700 shadow-2xs cursor-pointer disabled:opacity-50"
                  >
                    <span>{financialSummary.issuanceFee.outstandingCents > 0 ? "Defer & Close" : "Close Session"}</span>
                  </button>
                </div>
              </div>

              {payOpen && financialSummary.issuanceFee.feeId && financialSummary.issuanceFee.outstandingCents > 0 && (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-3 grid gap-2 sm:grid-cols-4 items-end text-xs">
                  <label className="block font-semibold text-slate-700">
                    Method
                    <select
                      value={payMethod}
                      onChange={(e) => setPayMethod(e.target.value as typeof payMethod)}
                      className="mt-1 w-full rounded-lg border border-emerald-200 bg-white px-2.5 py-1.5 text-xs font-semibold"
                    >
                      <option value="CASH">Cash</option>
                      <option value="ZAAD">ZAAD</option>
                      <option value="E_DAHAB">E-Dahab</option>
                      <option value="SAHAL">SAHAL</option>
                      <option value="BANK_TRANSFER">Bank Transfer</option>
                    </select>
                  </label>
                  <label className="block font-semibold text-slate-700">
                    Amount (USD)
                    <input
                      type="number"
                      min="0.01"
                      step="0.01"
                      value={payAmountUsd}
                      onChange={(e) => setPayAmountUsd(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-emerald-200 bg-white px-2.5 py-1.5 text-xs font-bold"
                    />
                  </label>
                  <label className="block font-semibold text-slate-700">
                    Reference (Optional)
                    <input
                      type="text"
                      value={payRef}
                      onChange={(e) => setPayRef(e.target.value)}
                      placeholder="Txn / Slip #"
                      className="mt-1 w-full rounded-lg border border-emerald-200 bg-white px-2.5 py-1.5 text-xs"
                    />
                  </label>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => void collectIssuancePayment()}
                      className="flex-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 px-3 py-1.5 text-xs font-bold text-white cursor-pointer disabled:opacity-50"
                    >
                      Confirm Pay
                    </button>
                    <button
                      type="button"
                      onClick={() => setPayOpen(false)}
                      className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-600 cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}

              {adjustOpen && financialSummary.issuanceFee.feeId && (
                <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3 grid gap-2 sm:grid-cols-4 items-end text-xs">
                  <label className="block font-semibold text-slate-700">
                    Fee Decision
                    <select
                      value={adjustMode}
                      onChange={(e) => setAdjustMode(e.target.value as typeof adjustMode)}
                      className="mt-1 w-full rounded-lg border border-amber-200 bg-white px-2.5 py-1.5 text-xs font-semibold"
                    >
                      <option value="FULL_FEE">Full Fee (Standard)</option>
                      <option value="PARTIAL_WAIVER">Partial Waiver (Discount)</option>
                      <option value="FULL_WAIVER">Full Waiver ($0.00)</option>
                      <option value="CUSTOM_FEE">Custom Fee</option>
                    </select>
                  </label>
                  {(adjustMode === "PARTIAL_WAIVER" || adjustMode === "CUSTOM_FEE") && (
                    <label className="block font-semibold text-slate-700">
                      {adjustMode === "PARTIAL_WAIVER" ? "Waiver Discount (USD)" : "Custom Fee Amount (USD)"}
                      <input
                        type="number"
                        min="0.01"
                        step="0.01"
                        value={adjustAmountUsd}
                        onChange={(e) => setAdjustAmountUsd(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-amber-200 bg-white px-2.5 py-1.5 text-xs font-bold"
                      />
                    </label>
                  )}
                  <label className={`block font-semibold text-slate-700 ${adjustMode === "FULL_FEE" || adjustMode === "FULL_WAIVER" ? "sm:col-span-2" : ""}`}>
                    Reason {adjustMode !== "FULL_FEE" ? "*" : "(Optional)"}
                    <input
                      type="text"
                      value={adjustReason}
                      onChange={(e) => setAdjustReason(e.target.value)}
                      placeholder="e.g. Scholarship / Financial hardship"
                      className="mt-1 w-full rounded-lg border border-amber-200 bg-white px-2.5 py-1.5 text-xs"
                    />
                  </label>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => void adjustIssuanceFee()}
                      className="flex-1 rounded-lg bg-amber-600 hover:bg-amber-700 px-3 py-1.5 text-xs font-bold text-white cursor-pointer disabled:opacity-50"
                    >
                      Apply Decision
                    </button>
                    <button
                      type="button"
                      onClick={() => setAdjustOpen(false)}
                      className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-600 cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                <div className="rounded-xl border border-slate-200 bg-white p-2.5">
                  <span className="text-[10px] font-bold uppercase text-slate-500 block">Document Issuance Fee</span>
                  <span className="text-sm font-black text-slate-900">
                    ${((financialSummary.issuanceFee.feeId ? financialSummary.issuanceFee.amountCents : financialSummary.configuredAmountCents) / 100).toFixed(2)}
                  </span>
                </div>
                <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/50 p-2.5">
                  <span className="text-[10px] font-bold uppercase text-emerald-700 block">Amount Paid</span>
                  <span className="text-sm font-black text-emerald-800">
                    ${(financialSummary.issuanceFee.paidCents / 100).toFixed(2)}
                  </span>
                </div>
                <div className="rounded-xl border border-amber-200/80 bg-amber-50/50 p-2.5">
                  <span className="text-[10px] font-bold uppercase text-amber-700 block">Outstanding Balance</span>
                  <span className="text-sm font-black text-amber-900">
                    ${(financialSummary.issuanceFee.outstandingCents / 100).toFixed(2)}
                  </span>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-2.5">
                  <span className="text-[10px] font-bold uppercase text-slate-500 block">Payment Status</span>
                  <span
                    className={`mt-0.5 inline-flex rounded-full px-2 py-0.5 text-[10px] font-bold ${financialSummary.issuanceFee.status === "PAID"
                        ? "bg-emerald-100 text-emerald-700"
                        : financialSummary.issuanceFee.status === "PARTIALLY_PAID"
                          ? "bg-blue-100 text-blue-700"
                          : financialSummary.issuanceFee.status === "WAIVED"
                            ? "bg-slate-200 text-slate-700"
                            : financialSummary.issuanceFee.status === "UNPAID"
                              ? "bg-rose-100 text-rose-700"
                              : "bg-slate-100 text-slate-600"
                      }`}
                  >
                    {financialSummary.issuanceFee.status}
                  </span>
                </div>
              </div>
            </div>
          )}

          {docs.length > 0 && (
            <div className="pt-3 border-t border-slate-100 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    {showAllHistory
                      ? `All Student Documents (${docs.length})`
                      : `Selected Documents (${visibleDocs.length})`}
                  </span>
                  {!showAllHistory && docs.length > visibleDocs.length && (
                    <button
                      type="button"
                      onClick={() => setShowAllHistory(true)}
                      className="rounded-full border border-slate-200 bg-slate-50 hover:bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-600 cursor-pointer transition"
                    >
                      Show All History ({docs.length})
                    </button>
                  )}
                  {showAllHistory && (
                    <button
                      type="button"
                      onClick={() => setShowAllHistory(false)}
                      className="rounded-full border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 px-2.5 py-0.5 text-[11px] font-semibold text-indigo-700 cursor-pointer transition"
                    >
                      Filter to Selected Only
                    </button>
                  )}
                </div>

                {visibleDocs.filter((d) => d.status === "APPROVED").length >= 2 && (
                  <button
                    type="button"
                    disabled={downloadingKey !== null}
                    onClick={() => void downloadAllApproved("pdf")}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#2B4C9B] hover:bg-[#1E3A8A] px-3.5 py-1.5 text-xs font-bold text-white shadow-2xs cursor-pointer disabled:opacity-50 transition"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>Download All Approved ({visibleDocs.filter((d) => d.status === "APPROVED").length} PDF)</span>
                  </button>
                )}
              </div>

              {visibleDocs.length > 0 ? (
                <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {visibleDocs.map((d) => {
                    const isActive = activeDoc?.id === d.id;
                    const label = DOCUMENT_TYPES.find((x) => x.type === d.documentType)?.label ?? d.documentType;
                    const shortNum = d.documentNumber.split("-").pop();
                    return (
                      <button
                        key={d.id}
                        type="button"
                        onClick={() => setActiveDoc(d)}
                        className={`group flex items-center justify-between gap-2.5 rounded-xl border px-3.5 py-2.5 text-left transition cursor-pointer ${isActive
                            ? "border-blue-600 bg-blue-600 text-white shadow-sm ring-2 ring-blue-500/20"
                            : "border-emerald-200 bg-emerald-50/75 text-emerald-950 hover:border-emerald-300 hover:bg-emerald-100/70"
                          }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span
                            className={`grid h-8 w-8 shrink-0 place-items-center rounded-lg ${isActive ? "bg-white/20 text-white" : "bg-white border border-emerald-200 text-emerald-700"
                              }`}
                          >
                            <FileCheck2 className="h-4 w-4" />
                          </span>
                          <div className="min-w-0">
                            <p className="truncate text-xs font-bold leading-tight">{label}</p>
                            <p className={`text-[11px] font-mono mt-0.5 ${isActive ? "text-blue-100" : "text-emerald-700/80"}`}>
                              #{shortNum} · v{d.version}
                            </p>
                          </div>
                        </div>
                        <span
                          className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${d.status === "APPROVED"
                              ? isActive
                                ? "bg-white/20 text-white"
                                : "bg-emerald-200/80 text-emerald-900"
                              : isActive
                                ? "bg-amber-300/25 text-amber-100"
                                : "bg-amber-100 text-amber-800"
                            }`}
                        >
                          {d.status}
                        </span>
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/60 px-4 py-3 text-xs text-slate-500">
                  No documents match the currently selected checkboxes. Select document types above and click{" "}
                  <span className="font-bold text-slate-700">Prepare Selected Draft(s)</span>, or click{" "}
                  <span className="font-bold text-slate-700">Show All History</span>.
                </div>
              )}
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
          <div className="xl:col-span-5 rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs space-y-4 print:hidden">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3.5">
              <div className="flex items-center gap-2.5">
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-[#172B4D]/10 text-[#172B4D]">
                  <FileCheck2 className="h-4 w-4" />
                </span>
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Document Editor</span>
                  <h3 className="text-sm font-extrabold text-slate-900 leading-tight">{activeDoc.documentNumber}</h3>
                </div>
              </div>
              <span
                className={`rounded-full px-3 py-1 text-[10px] font-extrabold tracking-wide ${activeDoc.status === "APPROVED"
                    ? "bg-emerald-100 text-emerald-700"
                    : "bg-amber-100 text-amber-800"
                  }`}
              >
                {activeDoc.status} · v{activeDoc.version}
              </span>
            </div>

            <div className="space-y-3.5 text-xs">
              {/* Rich Formatting Toolbar */}
              <div className="rounded-xl border border-slate-200/90 bg-slate-50/90 px-3 py-2 flex flex-wrap items-center gap-1.5">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mr-1">Format:</span>
                <button
                  type="button"
                  title="Bold selected text"
                  onClick={() => applyInlineFormat("**", "**")}
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-black text-slate-900 hover:bg-slate-100 cursor-pointer shadow-2xs"
                >
                  B
                </button>
                <button
                  type="button"
                  title="Italic selected text"
                  onClick={() => applyInlineFormat("*", "*")}
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs italic font-semibold text-slate-900 hover:bg-slate-100 cursor-pointer shadow-2xs"
                >
                  I
                </button>
                <span className="h-4 w-px bg-slate-300 mx-1" />
                {[
                  { hex: "#0F172A", label: "Black" },
                  { hex: "#2B4C9B", label: "Ilays Blue" },
                  { hex: "#C83232", label: "Crimson Red" },
                  { hex: "#0F766E", label: "Emerald" },
                ].map((c) => (
                  <button
                    key={c.hex}
                    type="button"
                    title={`Color selected text: ${c.label}`}
                    onClick={() => applyInlineFormat(`[color=${c.hex}]`, "[/color]")}
                    className="h-5 w-5 rounded-full border-2 border-white ring-1 ring-slate-300 cursor-pointer hover:scale-110 transition"
                    style={{ backgroundColor: c.hex }}
                  />
                ))}
                <span className="h-4 w-px bg-slate-300 mx-1" />
                {(["left", "center", "right", "justify"] as const).map((align) => (
                  <button
                    key={align}
                    type="button"
                    title={`Align ${align}`}
                    onClick={() =>
                      setActiveDoc({
                        ...activeDoc,
                        editableFields: { ...activeDoc.editableFields, textAlign: align },
                      })
                    }
                    className={`rounded-lg border px-2 py-1 text-[10px] font-bold uppercase cursor-pointer transition ${(activeDoc.editableFields.textAlign || "justify") === align
                        ? "border-[#2B4C9B] bg-[#2B4C9B] text-white shadow-2xs"
                        : "border-slate-200 bg-white text-slate-700 hover:bg-slate-100"
                      }`}
                  >
                    {align[0]}
                  </button>
                ))}
                <span className="h-4 w-px bg-slate-300 mx-1" />
                {(["sm", "md", "lg"] as const).map((sz) => (
                  <button
                    key={sz}
                    type="button"
                    title={`Font size ${sz}`}
                    onClick={() =>
                      setActiveDoc({
                        ...activeDoc,
                        editableFields: { ...activeDoc.editableFields, fontSize: sz },
                      })
                    }
                    className={`rounded-lg border px-2 py-1 text-[10px] font-bold uppercase cursor-pointer transition ${(activeDoc.editableFields.fontSize || "md") === sz
                        ? "border-[#0F766E] bg-[#0F766E] text-white shadow-2xs"
                        : "border-slate-200 bg-white text-slate-700 hover:bg-slate-100"
                      }`}
                  >
                    {sz}
                  </button>
                ))}
              </div>

              {/* Parent Identity & Birth Info Card */}
              <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3 space-y-2.5">
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  Student Identity Details (Printed on Document)
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <label className="block font-semibold text-slate-700">
                    Mother&apos;s Name
                    <input
                      className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-[#2B4C9B] focus:outline-none"
                      placeholder="Enter mother's full name"
                      value={activeDoc.editableFields.motherName ?? activeDoc.snapshot.student.motherName ?? ""}
                      onChange={(e) =>
                        setActiveDoc({
                          ...activeDoc,
                          editableFields: { ...activeDoc.editableFields, motherName: e.target.value },
                        })
                      }
                    />
                  </label>
                  <label className="block font-semibold text-slate-700">
                    Father&apos;s Name
                    <input
                      className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-[#2B4C9B] focus:outline-none"
                      placeholder="Enter father's name"
                      value={activeDoc.editableFields.fatherName ?? activeDoc.snapshot.student.fatherName ?? ""}
                      onChange={(e) =>
                        setActiveDoc({
                          ...activeDoc,
                          editableFields: { ...activeDoc.editableFields, fatherName: e.target.value },
                        })
                      }
                    />
                  </label>
                  <label className="block font-semibold text-slate-700">
                    Place of Birth
                    <input
                      className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-[#2B4C9B] focus:outline-none"
                      placeholder="City / Region"
                      value={activeDoc.editableFields.placeOfBirth ?? activeDoc.snapshot.student.placeOfBirth ?? ""}
                      onChange={(e) =>
                        setActiveDoc({
                          ...activeDoc,
                          editableFields: { ...activeDoc.editableFields, placeOfBirth: e.target.value },
                        })
                      }
                    />
                  </label>
                  <label className="block font-semibold text-slate-700">
                    Date of Birth
                    <input
                      type="date"
                      className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-[#2B4C9B] focus:outline-none"
                      value={(activeDoc.editableFields.dateOfBirth ?? activeDoc.snapshot.student.dateOfBirth ?? "").slice(0, 10)}
                      onChange={(e) =>
                        setActiveDoc({
                          ...activeDoc,
                          editableFields: { ...activeDoc.editableFields, dateOfBirth: e.target.value },
                        })
                      }
                    />
                  </label>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <label className="block font-semibold text-slate-700">
                  Recipient / Addressee
                  <input
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-[#2B4C9B] focus:outline-none"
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
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-[#2B4C9B] focus:outline-none"
                    value={activeDoc.editableFields.salutation}
                    onChange={(e) =>
                      setActiveDoc({
                        ...activeDoc,
                        editableFields: { ...activeDoc.editableFields, salutation: e.target.value },
                      })
                    }
                  />
                </label>
              </div>

              <label className="block font-semibold text-slate-700">
                Opening Paragraph
                <textarea
                  id="doc-field-openingParagraph"
                  rows={3}
                  onFocus={() => setFocusedField("openingParagraph")}
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs leading-relaxed text-slate-900 focus:border-[#2B4C9B] focus:outline-none"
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
                  id="doc-field-bodyParagraph"
                  rows={4}
                  onFocus={() => setFocusedField("bodyParagraph")}
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs leading-relaxed text-slate-900 focus:border-[#2B4C9B] focus:outline-none"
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
                  id="doc-field-closingParagraph"
                  rows={2}
                  onFocus={() => setFocusedField("closingParagraph")}
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs leading-relaxed text-slate-900 focus:border-[#2B4C9B] focus:outline-none"
                  value={activeDoc.editableFields.closingParagraph}
                  onChange={(e) =>
                    setActiveDoc({
                      ...activeDoc,
                      editableFields: { ...activeDoc.editableFields, closingParagraph: e.target.value },
                    })
                  }
                />
              </label>
              <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <label className="block font-semibold text-slate-700">
                  Signatory Name
                  <input
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-[#2B4C9B] focus:outline-none"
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
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-[#2B4C9B] focus:outline-none"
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
              {activeDoc.status === "DRAFT" && (
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void deleteDraftDocument()}
                  className="rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 px-3 py-2 text-xs font-bold text-rose-700 cursor-pointer"
                >
                  Delete Draft
                </button>
              )}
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
                disabled={downloadingKey !== null || activeDoc.status !== "APPROVED"}
                title={activeDoc.status !== "APPROVED" ? "Approve & Store first before downloading" : "Download official PDF"}
                onClick={() => downloadFile("pdf")}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#172B4D] hover:bg-[#1e3a66] px-3.5 py-2 text-xs font-bold text-white cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <Download className="h-3.5 w-3.5" />
                <span>{downloadingKey === "main-pdf" ? "Downloading..." : "PDF"}</span>
              </button>
              <button
                type="button"
                disabled={downloadingKey !== null || activeDoc.status !== "APPROVED"}
                title={activeDoc.status !== "APPROVED" ? "Approve & Store first before downloading" : "Download official DOCX"}
                onClick={() => downloadFile("docx")}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#172B4D] text-[#172B4D] hover:bg-slate-50 px-3.5 py-2 text-xs font-bold cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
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
                  {activeDoc.documentType === "ACADEMIC_TRANSCRIPT"
                    ? "STUDENT SUMMATIVE REPORT — ACADEMIC TRANSCRIPT"
                    : activeDoc.documentType === "FULL_ACADEMIC_HISTORY"
                      ? "STUDENT SUMMATIVE REPORT — FULL ACADEMIC HISTORY"
                      : DOCUMENT_TYPES.find((x) => x.type === activeDoc.documentType)?.label}
                </h2>
                <div className="mt-1 flex flex-wrap items-center justify-between gap-2 text-xs font-bold text-slate-900">
                  <span>
                    ID: {activeDoc.snapshot.student.permanentId} &nbsp;|&nbsp; Ref: {activeDoc.documentNumber}
                  </span>
                  <span>
                    {activeDoc.status === "APPROVED"
                      ? `Date: ${new Date(activeDoc.approvedAt || activeDoc.updatedAt).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" })}`
                      : "DRAFT PREVIEW"}
                  </span>
                </div>
              </div>

              {/* Student Identity Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-3 border border-slate-700 bg-slate-50 text-xs mb-4">
                <div className="border-b sm:border-r border-slate-700 px-2.5 py-1.5">
                  <span className="font-bold text-slate-900">Student name: </span>
                  <span className="text-slate-800">{activeDoc.snapshot.student.fullName}</span>
                </div>
                <div className="border-b sm:border-r border-slate-700 px-2.5 py-1.5">
                  <span className="font-bold text-slate-900">Student ID: </span>
                  <span className="text-slate-800">{activeDoc.snapshot.student.permanentId}</span>
                </div>
                <div className="border-b border-slate-700 px-2.5 py-1.5">
                  <span className="font-bold text-slate-900">Date: </span>
                  <span className="text-slate-800">
                    {new Date(activeDoc.approvedAt || activeDoc.updatedAt).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" })}
                  </span>
                </div>
                <div className="border-b sm:border-r border-slate-700 px-2.5 py-1.5">
                  <span className="font-bold text-slate-900">Mother&apos;s name: </span>
                  <span className="text-slate-800">{activeDoc.editableFields.motherName || activeDoc.snapshot.student.motherName || "N/A"}</span>
                </div>
                <div className="border-b sm:border-r border-slate-700 px-2.5 py-1.5">
                  <span className="font-bold text-slate-900">Place of birth: </span>
                  <span className="text-slate-800">{activeDoc.editableFields.placeOfBirth || activeDoc.snapshot.student.placeOfBirth || "N/A"}</span>
                </div>
                <div className="border-b border-slate-700 px-2.5 py-1.5">
                  <span className="font-bold text-slate-900">Date of birth: </span>
                  <span className="text-slate-800">
                    {(activeDoc.editableFields.dateOfBirth || activeDoc.snapshot.student.dateOfBirth)
                      ? new Date(activeDoc.editableFields.dateOfBirth || activeDoc.snapshot.student.dateOfBirth || "").toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" })
                      : "N/A"}
                  </span>
                </div>
                <div className="border-b sm:border-r border-slate-700 px-2.5 py-1.5">
                  <span className="font-bold text-slate-900">Father&apos;s name: </span>
                  <span className="text-slate-800">{activeDoc.editableFields.fatherName || activeDoc.snapshot.student.fatherName || "N/A"}</span>
                </div>
                <div className="border-b sm:border-r border-slate-700 px-2.5 py-1.5">
                  <span className="font-bold text-slate-900">School year: </span>
                  <span className="text-slate-800">{activeDoc.snapshot.currentEnrollment?.academicYearName || "N/A"}</span>
                </div>
                <div className="border-b border-slate-700 px-2.5 py-1.5">
                  <span className="font-bold text-slate-900">Class: </span>
                  <span className="text-slate-800">
                    {activeDoc.snapshot.currentEnrollment
                      ? `${activeDoc.snapshot.currentEnrollment.classLabel}${activeDoc.snapshot.currentEnrollment.sectionName ? ` (${activeDoc.snapshot.currentEnrollment.sectionName})` : ""}`
                      : "N/A"}
                  </span>
                </div>
                <div className="sm:col-span-3 px-2.5 py-1.5">
                  <span className="font-bold text-slate-900">School name: </span>
                  <span className="text-slate-800">
                    Ilays Educational Academy{activeDoc.snapshot.school.address ? ` — ${activeDoc.snapshot.school.address}` : ""}
                  </span>
                </div>
              </div>

              {/* Body */}
              <div
                className={`space-y-3 leading-relaxed text-slate-800 mb-5 ${activeDoc.editableFields.fontSize === "lg"
                    ? "text-[13.5px]"
                    : activeDoc.editableFields.fontSize === "sm"
                      ? "text-[11px]"
                      : "text-xs"
                  } ${activeDoc.editableFields.textAlign === "center"
                    ? "text-center"
                    : activeDoc.editableFields.textAlign === "right"
                      ? "text-right"
                      : activeDoc.editableFields.textAlign === "left"
                        ? "text-left"
                        : "text-justify"
                  }`}
              >
                {activeDoc.editableFields.salutation && (
                  <p className="font-bold text-slate-900 text-left">{activeDoc.editableFields.salutation}</p>
                )}
                {[
                  activeDoc.editableFields.openingParagraph,
                  activeDoc.editableFields.bodyParagraph,
                  activeDoc.editableFields.closingParagraph,
                ]
                  .filter(Boolean)
                  .map((para, pIdx) => (
                    <p key={pIdx}>
                      {renderFormattedRuns(para).map((run, rIdx) => (
                        <span
                          key={rIdx}
                          className={`${run.bold ? "font-bold" : ""} ${run.italic ? "italic" : ""}`}
                          style={run.color ? { color: run.color } : undefined}
                        >
                          {run.text}
                        </span>
                      ))}
                    </p>
                  ))}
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
                <div className="h-16 w-36" />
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
