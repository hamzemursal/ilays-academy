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
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Conduct & Merits</h1>
          <p className="text-sm text-slate-500">
            View your school achievements, leadership recognitions, and constructive progress plans.
          </p>
        </div>
        <button
          onClick={() => loadData()}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 shadow-sm hover:bg-slate-50 transition"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
          Refresh
        </button>
      </div>

      {/* Merits & Commendations Banner */}
      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
        <div className="rounded-2xl border border-emerald-200/90 bg-emerald-50/40 p-4 sm:p-5 shadow-sm hover:shadow transition-shadow">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-emerald-800">Positive Recognitions</span>
            <span className="grid h-8 w-8 place-items-center rounded-xl bg-emerald-100 text-emerald-700 ring-1 ring-emerald-200">
              <Award className="h-4.5 w-4.5" />
            </span>
          </div>
          <div className="mt-2 text-2xl sm:text-3xl font-black text-emerald-950 tracking-tight">{positiveMerits.length}</div>
          <p className="mt-1 text-xs text-emerald-700 font-medium">Merits, leadership, and positive achievements recorded this year.</p>
        </div>

        <div className="rounded-2xl border border-blue-200/90 bg-blue-50/40 p-4 sm:p-5 shadow-sm hover:shadow transition-shadow">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-blue-800">Growth &amp; Action Items</span>
            <span className="grid h-8 w-8 place-items-center rounded-xl bg-blue-100 text-blue-700 ring-1 ring-blue-200">
              <ShieldCheck className="h-4.5 w-4.5" />
            </span>
          </div>
          <div className="mt-2 text-2xl sm:text-3xl font-black text-blue-950 tracking-tight">{actionPlans.length}</div>
          <p className="mt-1 text-xs text-blue-700 font-medium">Agreed follow-ups and constructive goals with your teachers.</p>
        </div>
      </div>

      {/* Records List */}
      {loading ? (
        <div className="flex h-64 items-center justify-center rounded-2xl border border-slate-200 bg-white">
          <RefreshCw className="h-6 w-6 animate-spin text-indigo-600" />
        </div>
      ) : reports.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-200 bg-white p-12 text-center">
          <Sparkles className="mx-auto h-8 w-8 text-slate-400" />
          <h3 className="mt-3 text-base font-semibold text-slate-800">No conduct records published</h3>
          <p className="mt-1 text-sm text-slate-500">
            Keep up the great work! Your positive recognitions and action agreements will appear here once approved.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {reports.map((report) => (
            <div
              key={report.id}
              className={`rounded-2xl border p-4 sm:p-5 shadow-sm bg-white space-y-3.5 transition-shadow hover:shadow ${
                report.isPositive
                  ? "border-emerald-200/90 hover:border-emerald-300"
                  : "border-slate-200/90 hover:border-blue-300"
              }`}
            >
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 border-b border-slate-100 pb-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div
                    className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ring-1 ${
                      report.isPositive
                        ? "bg-emerald-50 text-emerald-600 ring-emerald-200"
                        : "bg-blue-50 text-blue-600 ring-blue-200"
                    }`}
                  >
                    {report.isPositive ? <Award className="h-5 w-5" /> : <FileText className="h-5 w-5" />}
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-sm sm:text-base font-bold text-slate-900 truncate">{report.title}</h3>
                    <p className="text-xs text-slate-500 truncate">
                      {report.academicYear} · {report.classLabel} ({report.sectionName}) · Ref #{report.reportNumber}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ring-1 ring-inset ${
                      report.isPositive
                        ? "bg-emerald-50 text-emerald-700 ring-emerald-600/20"
                        : "bg-blue-50 text-blue-700 ring-blue-600/20"
                    }`}
                  >
                    {report.status.replace("_", " ")}
                  </span>
                </div>
              </div>

              <div className="text-xs sm:text-sm text-slate-700 leading-relaxed bg-slate-50/70 p-3.5 rounded-xl border border-slate-100">
                {report.description}
              </div>

              {report.resolutionNotes && (
                <div className="rounded-xl bg-blue-50/60 p-3 text-xs text-blue-950 border border-blue-100/80">
                  <span className="font-bold text-blue-900">Agreed Action &amp; Next Steps:</span>
                  <p className="mt-1 text-blue-900/80 leading-relaxed">{report.resolutionNotes}</p>
                </div>
              )}

              {/* Attachments */}
              {report.attachments.length > 0 && (
                <div className="pt-2 flex flex-wrap gap-2">
                  {report.attachments.map((att) => (
                    <a
                      key={att.id}
                      href={`/api/v1/conduct/attachments/${att.id}`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-indigo-600 hover:bg-slate-50 transition"
                    >
                      <Paperclip className="h-3.5 w-3.5" />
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
