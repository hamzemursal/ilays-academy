import { useEffect, useState } from "react";
import {
  AlertCircle,
  Award,
  FileText,
  Paperclip,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Users,
  Wallet,
} from "lucide-react";
import { api } from "../lib/api";

type LinkedChild = {
  id: string;
  permanentId: string;
  name: string;
  schoolName?: string;
  classLabel?: string;
  sectionName?: string;
  relationship?: string;
};

type ParentConductReport = {
  id: string;
  reportNumber: string;
  category: string;
  severity: "LOW" | "MEDIUM" | "HIGH" | "URGENT";
  isPositive: boolean;
  title: string;
  incidentDate: string;
  description: string;
  status: string;
  resolutionNotes: string | null;
  classLabel?: string;
  sectionName?: string;
  academicYear?: string;
  fine?: {
    id: string;
    invoiceNumber: string;
    fineCategory: string | null;
    fineCategoryLabel: string;
    fineReason: string | null;
    amountUsd: number;
    paidUsd: number;
    remainingUsd: number;
    dueDate: string | null;
    status: string;
  } | null;
  timeline: Array<{ id: string; actionType: string; comment: string | null; createdAt: string }>;
  attachments: Array<{ id: string; title: string; originalName: string; sizeBytes: number }>;
};

export function ParentConductPage() {
  const [children, setChildren] = useState<LinkedChild[]>([]);
  const [selectedChildId, setSelectedChildId] = useState("");
  const [reports, setReports] = useState<ParentConductReport[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  async function loadChildrenAndReports(targetChildId?: string) {
    setLoading(true);
    setError("");
    try {
      const childList = await api<LinkedChild[]>("/api/v1/parent/children");
      setChildren(childList);
      const activeId = targetChildId || selectedChildId || childList[0]?.id || "";
      if (activeId !== selectedChildId) setSelectedChildId(activeId);
      if (!activeId) {
        setReports([]);
        return;
      }
      const data = await api<{ studentName: string; reports: ParentConductReport[] }>(
        `/api/v1/parent/children/${activeId}/conduct`,
      );
      setReports(data.reports || []);
    } catch (err: any) {
      setError(err?.message || "Failed to load conduct records.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadChildrenAndReports();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function handleChildChange(nextId: string) {
    setSelectedChildId(nextId);
    await loadChildrenAndReports(nextId);
  }

  const selectedChild = children.find((c) => c.id === selectedChildId) || children[0] || null;
  const positiveMerits = reports.filter((r) => r.isPositive);
  const conductNotices = reports.filter((r) => !r.isPositive);
  const totalFineRemaining = reports.reduce((sum, r) => sum + (r.fine?.remainingUsd ?? 0), 0);

  return (
    <div className="space-y-5 max-w-6xl mx-auto pb-10">
      {/* Compact Responsive Header Card — Blue Border, White Center, Colorful Mini Cards */}
      <section className="overflow-hidden rounded-2xl border-2 border-blue-600/85 bg-white shadow-sm">
        <div className="h-1.5 w-full bg-gradient-to-r from-blue-600 via-blue-500 to-teal-500" />
        <div className="p-4 sm:p-5 space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-1">
              <div className="inline-flex items-center gap-1.5 rounded-full bg-blue-50 border border-blue-200 px-2.5 py-0.5 text-[11px] font-bold text-blue-700">
                <ShieldCheck className="h-3.5 w-3.5 text-blue-600" />
                <span>Parent Portal · Anshaxa &amp; Horumarka</span>
              </div>
              <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-slate-900">
                Conduct, Merits &amp; Welfare
              </h1>
              <p className="text-xs text-slate-500 max-w-xl">
                Official conduct notices, positive recognitions, and any linked disciplinary fines for your child.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {children.length > 0 && (
                <select
                  aria-label="Select Child"
                  value={selectedChildId}
                  onChange={(e) => void handleChildChange(e.target.value)}
                  className="rounded-xl border border-slate-200 bg-slate-50 text-slate-900 px-3 py-2 text-xs font-bold outline-none focus:border-blue-600 cursor-pointer"
                >
                  {children.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.permanentId})
                    </option>
                  ))}
                </select>
              )}
              <button
                type="button"
                onClick={() => void loadChildrenAndReports(selectedChildId)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 px-3.5 py-2 text-xs font-bold text-white transition cursor-pointer"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
                <span>Refresh</span>
              </button>
            </div>
          </div>

          {/* 4 Colorful Mini Stat Cards */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
            <div className="rounded-xl border border-blue-200 bg-blue-50/70 p-3">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold uppercase tracking-wider text-blue-700">Total Notices</span>
                <FileText className="h-3.5 w-3.5 text-blue-600" />
              </div>
              <p className="mt-1 text-xl font-black text-blue-950">{reports.length}</p>
            </div>

            <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-700">Positive Merits</span>
                <Award className="h-3.5 w-3.5 text-emerald-600" />
              </div>
              <p className="mt-1 text-xl font-black text-emerald-900">{positiveMerits.length}</p>
            </div>

            <div className="rounded-xl border border-teal-200 bg-teal-50/70 p-3">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold uppercase tracking-wider text-[#0F766E]">Conduct Actions</span>
                <ShieldCheck className="h-3.5 w-3.5 text-[#0F766E]" />
              </div>
              <p className="mt-1 text-xl font-black text-teal-950">{conductNotices.length}</p>
            </div>

            <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold uppercase tracking-wider text-amber-800">Fine Balance</span>
                <Wallet className="h-3.5 w-3.5 text-amber-700" />
              </div>
              <p className={`mt-1 text-xl font-black ${totalFineRemaining > 0 ? "text-rose-600" : "text-amber-950"}`}>
                ${totalFineRemaining.toLocaleString("en-US")}
              </p>
            </div>
          </div>
        </div>
      </section>

      {error && (
        <div className="flex items-center gap-2 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-800">
          <AlertCircle className="h-4 w-4 text-rose-600 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Records List */}
      {loading ? (
        <div className="flex h-44 items-center justify-center rounded-2xl border border-slate-200 bg-white shadow-2xs">
          <RefreshCw className="h-5 w-5 animate-spin text-blue-600" />
        </div>
      ) : children.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-200 bg-white p-10 text-center space-y-2">
          <Users className="mx-auto h-8 w-8 text-slate-400" />
          <h3 className="text-sm font-bold text-slate-800">No Linked Children Found</h3>
          <p className="text-xs text-slate-500">Contact your school branch if a student profile needs to be linked.</p>
        </div>
      ) : reports.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-200 bg-white p-10 text-center space-y-2 shadow-2xs">
          <Sparkles className="mx-auto h-8 w-8 text-blue-400" />
          <h3 className="text-base font-bold text-slate-900">No Conduct Notices Published</h3>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            No official conduct or merit notices have been shared for {selectedChild?.name || "this child"} yet.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {reports.map((report) => (
            <article
              key={report.id}
              className={`rounded-2xl border bg-white p-5 shadow-sm transition hover:shadow-md space-y-3.5 ${
                report.isPositive ? "border-emerald-200/90" : "border-slate-200"
              }`}
            >
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-3.5">
                <div className="space-y-1.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-0.5 text-[11px] font-bold ${
                        report.isPositive ? "bg-emerald-100 text-emerald-800" : "bg-blue-100 text-blue-800"
                      }`}
                    >
                      {report.isPositive ? <Award className="h-3.5 w-3.5" /> : <FileText className="h-3.5 w-3.5" />}
                      {report.category.replace(/_/g, " ")}
                    </span>
                    <span className="rounded-lg bg-slate-100 px-2.5 py-0.5 font-mono text-[11px] font-bold text-slate-700">
                      {report.reportNumber}
                    </span>
                    <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-[11px] font-bold text-indigo-700">
                      {report.status.replace(/_/g, " ")}
                    </span>
                  </div>
                  <h2 className="text-lg font-extrabold text-slate-900 leading-snug">{report.title}</h2>
                  <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-slate-600">
                    {selectedChild && <span className="font-semibold text-slate-800">{selectedChild.name}</span>}
                    {selectedChild?.permanentId && (
                      <>
                        <span>·</span>
                        <span className="font-mono">{selectedChild.permanentId}</span>
                      </>
                    )}
                    {report.academicYear && (
                      <>
                        <span>·</span>
                        <span>{report.academicYear}</span>
                      </>
                    )}
                    {report.classLabel && (
                      <>
                        <span>·</span>
                        <span>
                          {report.classLabel}
                          {report.sectionName ? ` · Section ${report.sectionName}` : ""}
                        </span>
                      </>
                    )}
                  </div>
                </div>
                <span className="rounded-xl bg-slate-50 border border-slate-200 px-3 py-1 text-xs font-bold text-slate-600 shrink-0">
                  {new Date(report.incidentDate).toLocaleDateString(undefined, {
                    month: "short",
                    day: "numeric",
                    year: "numeric",
                  })}
                </span>
              </div>

              <div className="rounded-xl bg-slate-50/80 border border-slate-200/70 p-3.5 text-sm text-slate-700 leading-relaxed whitespace-pre-wrap">
                {report.description}
              </div>

              {report.resolutionNotes && (
                <div className="rounded-xl bg-blue-50/70 border border-blue-200/70 p-3.5 text-xs text-blue-950">
                  <span className="font-extrabold uppercase tracking-wider text-blue-800 text-[10px] block mb-1">
                    School Action &amp; Outcome
                  </span>
                  <p className="text-sm text-blue-900 leading-relaxed">{report.resolutionNotes}</p>
                </div>
              )}

              {report.fine && (
                <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-4 space-y-2.5 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-sm font-extrabold text-amber-950">
                      Disciplinary Fine · {report.fine.fineCategoryLabel}
                    </span>
                    <span className="rounded-full bg-white border border-amber-200 px-3 py-0.5 text-[11px] font-bold text-amber-900">
                      {report.fine.invoiceNumber} · {report.fine.status}
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-2.5 rounded-xl bg-white p-3 border border-amber-100">
                    <div>
                      <span className="block text-[10px] font-bold uppercase text-slate-400">Fine Amount</span>
                      <span className="text-base font-black text-slate-900">
                        ${report.fine.amountUsd.toLocaleString("en-US")}
                      </span>
                    </div>
                    <div>
                      <span className="block text-[10px] font-bold uppercase text-emerald-600">Paid</span>
                      <span className="text-base font-black text-emerald-700">
                        ${report.fine.paidUsd.toLocaleString("en-US")}
                      </span>
                    </div>
                    <div>
                      <span className="block text-[10px] font-bold uppercase text-rose-500">Remaining</span>
                      <span className="text-base font-black text-rose-600">
                        ${report.fine.remainingUsd.toLocaleString("en-US")}
                      </span>
                    </div>
                  </div>
                  {(report.fine.fineReason || report.fine.dueDate) && (
                    <p className="text-xs text-amber-900/90">
                      {report.fine.fineReason ? report.fine.fineReason : ""}
                      {report.fine.dueDate ? ` · Due ${new Date(report.fine.dueDate).toLocaleDateString()}` : ""}
                    </p>
                  )}
                </div>
              )}

              {report.attachments.length > 0 && (
                <div className="flex flex-wrap gap-2 pt-1">
                  {report.attachments.map((att) => (
                    <a
                      key={att.id}
                      href={`/api/v1/conduct/attachments/${att.id}`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-50"
                    >
                      <Paperclip className="h-3.5 w-3.5" />
                      {att.title || att.originalName}
                    </a>
                  ))}
                </div>
              )}
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
