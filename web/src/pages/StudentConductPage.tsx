import { useEffect, useState } from "react";
import {
  Award,
  Calendar,
  CheckCircle2,
  Clock,
  Download,
  FileText,
  MapPin,
  Paperclip,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Star,
  Wallet,
} from "lucide-react";
import { api } from "../lib/api";

type StudentConductReport = {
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
  classLabel: string;
  sectionName: string;
  academicYear: string;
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
  timeline: Array<{
    id: string;
    actionType: string;
    comment: string | null;
    createdAt: string;
  }>;
  attachments: Array<{
    id: string;
    title: string;
    originalName: string;
    sizeBytes: number;
  }>;
};

export function StudentConductPage() {
  const [reports, setReports] = useState<StudentConductReport[]>([]);
  const [studentName, setStudentName] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  async function loadData() {
    setLoading(true);
    setError("");
    try {
      const data = await api<{ studentName: string; reports: StudentConductReport[] }>("/api/v1/student/conduct");
      setReports(data.reports);
      setStudentName(data.studentName);
    } catch (err: any) {
      setError(err?.message || "Failed to load conduct records.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadData();
  }, []);

  const positiveMerits = reports.filter((r) => r.isPositive);
  const actionPlans = reports.filter((r) => !r.isPositive);
  const totalFineRemaining = reports.reduce((sum, r) => sum + (r.fine?.remainingUsd ?? 0), 0);

  return (
    <div className="space-y-5 max-w-6xl mx-auto pb-10">
      {/* Rich Blue Student Portal Header */}
      <section className="relative overflow-hidden rounded-3xl border border-blue-500/30 bg-gradient-to-br from-blue-600 via-blue-700 to-sky-600 p-6 sm:p-7 text-white shadow-lg shadow-blue-600/15">
        <div className="pointer-events-none absolute right-0 top-0 -mr-16 -mt-16 h-56 w-56 rounded-full bg-white/10 blur-3xl" />
        <div className="relative flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-blue-100 border border-white/20">
              <ShieldCheck className="h-3.5 w-3.5" />
              <span>Student Portal · Anshaxa &amp; Horumarka</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-white">
              Conduct &amp; Merits{studentName ? ` · ${studentName}` : ""}
            </h1>
            <p className="text-xs sm:text-sm text-blue-100 max-w-xl">
              View your school achievements, leadership recognitions, conduct notices, and any linked disciplinary fines.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void loadData()}
            className="inline-flex items-center justify-center gap-1.5 self-start sm:self-auto rounded-xl bg-white/15 hover:bg-white/25 border border-white/25 px-4 py-2 text-xs font-bold text-white transition cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            <span>Refresh</span>
          </button>
        </div>
      </section>

      {error && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-800">
          {error}
        </div>
      )}

      {/* 4 Summary KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="rounded-2xl border border-blue-100 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Total Records</span>
            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-blue-50 text-blue-600">
              <FileText className="h-4 w-4" />
            </span>
          </div>
          <div className="mt-2 text-2xl font-black text-slate-900 tracking-tight">{reports.length}</div>
        </div>

        <div className="rounded-2xl border border-emerald-100 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-700">Positive Merits</span>
            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-emerald-50 text-emerald-600">
              <Award className="h-4 w-4" />
            </span>
          </div>
          <div className="mt-2 text-2xl font-black text-emerald-600 tracking-tight">{positiveMerits.length}</div>
        </div>

        <div className="rounded-2xl border border-indigo-100 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-indigo-700">Action Notices</span>
            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-indigo-50 text-indigo-600">
              <ShieldCheck className="h-4 w-4" />
            </span>
          </div>
          <div className="mt-2 text-2xl font-black text-slate-900 tracking-tight">{actionPlans.length}</div>
        </div>

        <div className="rounded-2xl border border-amber-100 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-amber-800">Fine Balance</span>
            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-amber-50 text-amber-600">
              <Wallet className="h-4 w-4" />
            </span>
          </div>
          <div className={`mt-2 text-2xl font-black tracking-tight ${totalFineRemaining > 0 ? "text-rose-600" : "text-slate-900"}`}>
            ${totalFineRemaining.toLocaleString("en-US")}
          </div>
        </div>
      </div>

      {/* Records List */}
      {loading ? (
        <div className="flex h-44 items-center justify-center rounded-xl border border-slate-200 bg-white">
          <RefreshCw className="h-5 w-5 animate-spin text-indigo-600" />
        </div>
      ) : reports.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-200 bg-white p-8 text-center">
          <Sparkles className="mx-auto h-7 w-7 text-indigo-400" />
          <h3 className="mt-2 text-sm font-semibold text-slate-800">No conduct records published</h3>
          <p className="mt-1 text-xs text-slate-500">
            Keep up the great work! Your positive recognitions and action agreements will appear here once approved.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {reports.map((report) => (
            <div
              key={report.id}
              className={`rounded-xl border p-3 sm:p-3.5 shadow-2xs bg-white space-y-2.5 transition-shadow hover:shadow-sm ${
                report.isPositive
                  ? "border-emerald-200/90 hover:border-emerald-300"
                  : "border-blue-200/80 hover:border-blue-300"
              }`}
            >
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 border-b border-slate-100 pb-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div
                    className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ring-1 ${
                      report.isPositive
                        ? "bg-emerald-50 text-emerald-600 ring-emerald-200"
                        : "bg-blue-50 text-blue-600 ring-blue-200"
                    }`}
                  >
                    {report.isPositive ? <Award className="h-4 w-4" /> : <FileText className="h-4 w-4" />}
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-base sm:text-lg font-extrabold text-slate-900 leading-snug">{report.title}</h3>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] font-semibold text-slate-600">
                      <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-slate-700">{report.reportNumber}</span>
                      <span>·</span>
                      <span>{report.academicYear}</span>
                      <span>·</span>
                      <span>{report.classLabel} · Section {report.sectionName}</span>
                      <span>·</span>
                      <span>{new Date(report.incidentDate).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}</span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0 self-start sm:self-auto">
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-bold ring-1 ring-inset ${
                      report.isPositive
                        ? "bg-emerald-50 text-emerald-700 ring-emerald-600/20"
                        : "bg-blue-50 text-blue-700 ring-blue-600/20"
                    }`}
                  >
                    {report.status.replace("_", " ")}
                  </span>
                </div>
              </div>

              <div className="text-xs text-slate-700 leading-relaxed bg-slate-50/70 p-2.5 rounded-lg border border-slate-100">
                {report.description}
              </div>

              {report.resolutionNotes && (
                <div className="rounded-lg bg-blue-50/60 p-2.5 text-xs text-blue-950 border border-blue-100/80">
                  <span className="font-bold text-blue-900">Agreed Action &amp; Next Steps:</span>
                  <p className="mt-0.5 text-blue-900/80 leading-relaxed">{report.resolutionNotes}</p>
                </div>
              )}

              {report.fine && (
                <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-3 space-y-2 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-extrabold text-amber-900">
                      Disciplinary Fine · {report.fine.fineCategoryLabel}
                    </span>
                    <span className="rounded-full bg-white border border-amber-200 px-2.5 py-0.5 text-[10px] font-bold text-amber-800">
                      {report.fine.invoiceNumber} · {report.fine.status}
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-2 rounded-lg bg-white/80 p-2 border border-amber-100">
                    <div>
                      <span className="block text-[10px] font-bold uppercase text-slate-400">Fine Amount</span>
                      <span className="font-black text-slate-900">${report.fine.amountUsd.toLocaleString("en-US")}</span>
                    </div>
                    <div>
                      <span className="block text-[10px] font-bold uppercase text-emerald-600">Paid</span>
                      <span className="font-black text-emerald-700">${report.fine.paidUsd.toLocaleString("en-US")}</span>
                    </div>
                    <div>
                      <span className="block text-[10px] font-bold uppercase text-rose-500">Remaining</span>
                      <span className="font-black text-rose-600">${report.fine.remainingUsd.toLocaleString("en-US")}</span>
                    </div>
                  </div>
                  {(report.fine.fineReason || report.fine.dueDate) && (
                    <p className="text-[11px] text-amber-900/90">
                      {report.fine.fineReason ? report.fine.fineReason : ""}
                      {report.fine.dueDate ? ` · Due ${new Date(report.fine.dueDate).toLocaleDateString()}` : ""}
                    </p>
                  )}
                </div>
              )}

              {/* Attachments */}
              {report.attachments.length > 0 && (
                <div className="pt-1 flex flex-wrap gap-1.5">
                  {report.attachments.map((att) => (
                    <a
                      key={att.id}
                      href={`/api/v1/conduct/attachments/${att.id}`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50/50 px-2.5 py-1 text-[11px] font-medium text-indigo-600 hover:bg-indigo-50/50 transition"
                    >
                      <Paperclip className="h-3 w-3" />
                      {att.title || att.originalName}
                    </a>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
