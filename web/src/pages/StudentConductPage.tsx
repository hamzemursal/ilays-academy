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

  async function loadData() {
    setLoading(true);
    try {
      const data = await api<{ studentName: string; reports: StudentConductReport[] }>("/api/v1/student/conduct");
      setReports(data.reports);
      setStudentName(data.studentName);
    } catch (err: any) {
      alert(err?.message || "Failed to load conduct records.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadData();
  }, []);

  const positiveMerits = reports.filter((r) => r.isPositive);
  const actionPlans = reports.filter((r) => !r.isPositive);

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between rounded-2xl border border-slate-200/80 bg-gradient-to-r from-white via-white to-indigo-50/40 p-3 sm:p-4 shadow-2xs">
        <div className="min-w-0">
          <h1 className="text-base sm:text-lg font-extrabold tracking-tight text-slate-900">Conduct &amp; Merits</h1>
          <p className="text-xs text-slate-500">
            View your school achievements, leadership recognitions, and constructive progress plans.
          </p>
        </div>
        <button
          onClick={() => loadData()}
          className="inline-flex items-center justify-center gap-1.5 self-start sm:self-auto rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-2xs hover:bg-slate-50 transition cursor-pointer"
        >
          <RefreshCw className={`h-3.5 w-3.5 text-indigo-600 ${loading ? "animate-spin" : ""}`} />
          Refresh
        </button>
      </div>

      {/* Merits & Commendations Banner */}
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
        <div className="rounded-xl border border-emerald-200/90 bg-gradient-to-br from-white via-emerald-50/45 to-teal-50/30 p-3 sm:p-3.5 shadow-2xs hover:shadow-sm transition-shadow">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-800">Positive Recognitions</span>
            <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-emerald-600 text-white shadow-2xs">
              <Award className="h-4 w-4" />
            </span>
          </div>
          <div className="mt-1.5 text-xl sm:text-2xl font-black text-emerald-950 tracking-tight">{positiveMerits.length}</div>
          <p className="mt-0.5 text-[11px] text-emerald-700 font-medium">Merits, leadership, and positive achievements recorded this year.</p>
        </div>

        <div className="rounded-xl border border-blue-200/90 bg-gradient-to-br from-white via-blue-50/45 to-indigo-50/30 p-3 sm:p-3.5 shadow-2xs hover:shadow-sm transition-shadow">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-blue-800">Growth &amp; Action Items</span>
            <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-blue-600 text-white shadow-2xs">
              <ShieldCheck className="h-4 w-4" />
            </span>
          </div>
          <div className="mt-1.5 text-xl sm:text-2xl font-black text-blue-950 tracking-tight">{actionPlans.length}</div>
          <p className="mt-0.5 text-[11px] text-blue-700 font-medium">Agreed follow-ups and constructive goals with your teachers.</p>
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
