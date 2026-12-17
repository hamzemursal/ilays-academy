import React, { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  ClipboardList,
  FileWarning,
  GraduationCap,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  Trash2,
  XCircle,
} from "lucide-react";
import { api, type SessionUser } from "../lib/api";

type OutstandingResponse = {
  total: number;
  page: number;
  pageSize: number;
  categoryTotals: Array<{
    type: string;
    totalCents: number;
    paidCents: number;
    outstandingCents: number;
    count: number;
  }>;
  items: Array<{
    id: string;
    invoiceNumber: string | null;
    type: string;
    title: string;
    dueDate: string | null;
    status: string;
    isOverdue: boolean;
    netAmountCents: number;
    paidCents: number;
    outstandingCents: number;
    studentId: string;
    permanentId: string;
    studentName: string;
    rollNumber: number;
    academicYear: string;
    classLabel: string;
    sectionName: string;
  }>;
};

type ExamEventRow = {
  id: string;
  name: string;
  term: string;
  examType: string;
  useSectionPricing: boolean;
  amountCents: number | null;
  examDate: string | null;
  dueDate: string | null;
  publishedAt: string | null;
  status: string;
  academicYear?: { id: string; name: string };
  exemptions: Array<{ id: string; studentId: string; reason: string }>;
  _count: { invoices: number };
};

type ExamSectionsResponse = {
  readOnly: boolean;
  classGroup: { id: string; label: string; academicYearId: string; academicYearName: string };
  classDefaults: { term1ExamFeeCents: number; term2ExamFeeCents: number };
  sections: Array<{
    sectionId: string;
    name: string;
    term1: { mode: "INHERITED" | "CUSTOM" | "EXCLUDED"; amountCents: number; classDefaultCents: number };
    term2: { mode: "INHERITED" | "CUSTOM" | "EXCLUDED"; amountCents: number; classDefaultCents: number };
  }>;
};

type ReversalRequestRow = {
  id: string;
  paymentId: string;
  originalPaymentCents: number;
  previouslyReversedCents: number;
  requestedAmountCents: number;
  reason: string;
  status: string;
  createdAt: string;
};

function usd(cents: number | null | undefined) {
  return `$${((cents ?? 0) / 100).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function OutstandingFeesPanel() {
  const [data, setData] = useState<OutstandingResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState("ALL");
  const [overdueOnly, setOverdueOnly] = useState(false);
  const [page, setPage] = useState(1);
  const [error, setError] = useState("");

  async function load(targetPage = page) {
    setLoading(true);
    setError("");
    try {
      const qs = new URLSearchParams({
        page: String(targetPage),
        pageSize: "20",
        ...(search.trim() ? { search: search.trim() } : {}),
        ...(typeFilter !== "ALL" ? { type: typeFilter } : {}),
        ...(overdueOnly ? { overdueOnly: "true" } : {}),
      });
      const res = await api<OutstandingResponse>(`/api/v1/fees/outstanding?${qs.toString()}`);
      setData(res);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Could not load outstanding fees.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load(page);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, typeFilter, overdueOnly]);

  const totalPages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;

  return (
    <div className="space-y-5">
      <div className="rounded-3xl border border-slate-200/80 bg-white p-6 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-50 px-3 py-1 text-xs font-bold text-rose-700">
            <ClipboardList className="h-3.5 w-3.5" />
            Central Outstanding Fees
          </span>
          <h2 className="mt-2 text-xl font-black text-slate-900">Outstanding Balances by Fee Category</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Track unpaid and partially paid Tuition, Admission, Exam, Disciplinary Fine, and Other charges.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <a
            href="/api/v1/fees/reports/summary.csv"
            download="fees-financial-summary.csv"
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#0F766E] px-3.5 py-2 text-xs font-bold text-white hover:bg-teal-700"
          >
            Export Summary CSV
          </a>
          <button
            type="button"
            onClick={() => void load(page)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className="h-3.5 w-3.5" /> Refresh
          </button>
        </div>
      </div>

      {data && data.categoryTotals.length > 0 && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {data.categoryTotals.map((cat) => (
            <div key={cat.type} className="rounded-2xl border border-slate-200 bg-white p-4">
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                {cat.type.replace(/_/g, " ")} ({cat.count})
              </div>
              <div className="mt-1 text-lg font-black text-rose-600">{usd(cat.outstandingCents)}</div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                Paid {usd(cat.paidCents)} / {usd(cat.totalCents)}
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="flex flex-col sm:flex-row gap-2.5 rounded-2xl border border-slate-200 bg-white p-3">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && void load(1)}
            placeholder="Search student name or Permanent ID..."
            className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50/70 pl-9 pr-3 text-xs outline-none focus:bg-white focus:border-[#0F766E]"
          />
        </div>
        <select
          value={typeFilter}
          onChange={(e) => {
            setPage(1);
            setTypeFilter(e.target.value);
          }}
          className="h-10 rounded-xl border border-slate-200 bg-slate-50/70 px-3 text-xs font-semibold"
        >
          <option value="ALL">All Categories</option>
          <option value="TUITION">Monthly Tuition</option>
          <option value="REGISTRATION">Admission Fee</option>
          <option value="EXAM">Examination Fee</option>
          <option value="DISCIPLINARY_FINE">Disciplinary Fine</option>
          <option value="OTHER">Other Fees</option>
        </select>
        <label className="inline-flex items-center gap-2 px-3 text-xs font-semibold text-slate-700 cursor-pointer">
          <input
            type="checkbox"
            checked={overdueOnly}
            onChange={(e) => {
              setPage(1);
              setOverdueOnly(e.target.checked);
            }}
          />
          Overdue Only
        </label>
        <button
          type="button"
          onClick={() => {
            setPage(1);
            void load(1);
          }}
          className="h-10 rounded-xl bg-[#0F766E] px-4 text-xs font-bold text-white"
        >
          Filter
        </button>
      </div>

      {error && <div className="rounded-2xl bg-rose-50 border border-rose-200 p-3 text-xs text-rose-700">{error}</div>}

      <div className="rounded-3xl border border-slate-200/80 bg-white shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-[11px] font-bold uppercase text-slate-500 border-b border-slate-100">
              <tr>
                <th className="px-4 py-3">Student</th>
                <th className="px-4 py-3">Class &amp; Sec</th>
                <th className="px-4 py-3">Category &amp; Item</th>
                <th className="px-4 py-3">Due Date</th>
                <th className="px-4 py-3">Net</th>
                <th className="px-4 py-3">Paid</th>
                <th className="px-4 py-3">Outstanding</th>
                <th className="px-4 py-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr><td colSpan={8} className="p-8 text-center text-slate-400">Loading outstanding fees...</td></tr>
              ) : !data?.items.length ? (
                <tr><td colSpan={8} className="p-8 text-center text-slate-400">No outstanding fees match your filters.</td></tr>
              ) : (
                data.items.map((item) => (
                  <tr key={item.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3">
                      <div className="font-bold text-slate-900">{item.studentName}</div>
                      <div className="font-mono text-[10px] text-slate-500">{item.permanentId} · Roll #{item.rollNumber}</div>
                    </td>
                    <td className="px-4 py-3 text-slate-600">{item.classLabel} · Sec {item.sectionName}</td>
                    <td className="px-4 py-3">
                      <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-700 mr-1.5">
                        {item.type}
                      </span>
                      <span className="font-semibold text-slate-800">{item.title}</span>
                    </td>
                    <td className="px-4 py-3 text-slate-600">
                      {item.dueDate ? new Date(item.dueDate).toLocaleDateString() : "—"}
                    </td>
                    <td className="px-4 py-3 font-semibold">{usd(item.netAmountCents)}</td>
                    <td className="px-4 py-3 font-semibold text-emerald-700">{usd(item.paidCents)}</td>
                    <td className="px-4 py-3 font-black text-rose-600">{usd(item.outstandingCents)}</td>
                    <td className="px-4 py-3">
                      <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${item.isOverdue ? "bg-rose-100 text-rose-700" : "bg-amber-50 text-amber-700"}`}>
                        {item.isOverdue ? "OVERDUE" : item.status}
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        {data && data.total > 0 && (
          <div className="flex items-center justify-between px-4 py-3 border-t border-slate-100 text-xs text-slate-600">
            <span>Total: <b>{data.total}</b> outstanding invoice(s)</span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="rounded-lg border border-slate-200 px-3 py-1 font-bold disabled:opacity-40"
              >
                Previous
              </button>
              <span>Page {page} of {totalPages}</span>
              <button
                type="button"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="rounded-lg border border-slate-200 px-3 py-1 font-bold disabled:opacity-40"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export function ExamFinesReversalsPanel({ currentUser }: { currentUser: SessionUser | null }) {
  const [events, setEvents] = useState<ExamEventRow[]>([]);
  const [reversals, setReversals] = useState<ReversalRequestRow[]>([]);
  const [years, setYears] = useState<Array<{ id: string; name: string; classes: Array<{ id: string; label: string; sections?: Array<{ id: string; name: string }> }> }>>([]);
  const [students, setStudents] = useState<Array<{ id: string; name: string; permanentId: string; enrollmentId: string | null }>>([]);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  // Section-Based Exam Fee Setup (Academic Year -> Class -> Section -> Term 1 / Term 2)
  const [setupYearId, setSetupYearId] = useState("");
  const [setupClassId, setSetupClassId] = useState("");
  const [examSections, setExamSections] = useState<ExamSectionsResponse | null>(null);
  const [term1DefaultUsd, setTerm1DefaultUsd] = useState("20.00");
  const [term2DefaultUsd, setTerm2DefaultUsd] = useState("20.00");
  const [savingDefaults, setSavingDefaults] = useState(false);

  // Exam Event Form (Term 1 / Term 2)
  const [examYearId, setExamYearId] = useState("");
  const [examTerm, setExamTerm] = useState<"TERM_1" | "TERM_2">("TERM_1");
  const [examName, setExamName] = useState("");
  const [examType, setExamType] = useState("FINAL_EXAM");
  const [examDate, setExamDate] = useState("");
  const [examDueDate, setExamDueDate] = useState("");
  const [examTargetClassIds, setExamTargetClassIds] = useState<string[]>([]);
  const [examTargetSectionIds, setExamTargetSectionIds] = useState<string[]>([]);
  const [editingEventId, setEditingEventId] = useState<string | null>(null);

  // Accessible Custom Section Exam Fee Modal (replaces window.prompt)
  const [customModal, setCustomModal] = useState<{
    sectionId: string;
    sectionName: string;
    term: "TERM_1" | "TERM_2";
    amountUsd: string;
  } | null>(null);
  const [customModalError, setCustomModalError] = useState("");
  const [savingCustomModal, setSavingCustomModal] = useState(false);
  const customTriggerRef = useRef<HTMLButtonElement | null>(null);

  function closeCustomModal() {
    if (savingCustomModal) return;
    setCustomModal(null);
    const trigger = customTriggerRef.current;
    customTriggerRef.current = null;
    if (trigger) {
      requestAnimationFrame(() => trigger.focus());
    }
  }

  useEffect(() => {
    if (!customModal) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.preventDefault();
        if (!savingCustomModal) {
          setCustomModal(null);
          const trigger = customTriggerRef.current;
          customTriggerRef.current = null;
          if (trigger) {
            requestAnimationFrame(() => trigger.focus());
          }
        }
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [customModal, savingCustomModal]);

  // Exemption Modal
  const [exemptEventId, setExemptEventId] = useState<string | null>(null);
  const [exemptStudentId, setExemptStudentId] = useState("");
  const [exemptReason, setExemptReason] = useState("");

  // Delete / Cancel Exam Event Modal
  const [deleteEventTarget, setDeleteEventTarget] = useState<ExamEventRow | null>(null);
  const [deletingEvent, setDeletingEvent] = useState(false);

  // Disciplinary Fine Form
  const [fineEnrollmentId, setFineEnrollmentId] = useState("");
  const [fineTitle, setFineTitle] = useState("Library / Property Fine");
  const [fineReason, setFineReason] = useState("");
  const [fineAmountUsd, setFineAmountUsd] = useState("10");

  const isSchoolAdmin = currentUser?.role === "SCHOOL_ADMIN";

  async function loadExamSections(yearId: string, classId: string) {
    if (!yearId || !classId) {
      setExamSections(null);
      return;
    }
    try {
      const res = await api<ExamSectionsResponse>(
        `/api/v1/fees-setup/exam-sections?academicYearId=${encodeURIComponent(yearId)}&classGroupId=${encodeURIComponent(classId)}`
      );
      setExamSections(res);
      setTerm1DefaultUsd((res.classDefaults.term1ExamFeeCents / 100).toFixed(2));
      setTerm2DefaultUsd((res.classDefaults.term2ExamFeeCents / 100).toFixed(2));
    } catch {
      setExamSections(null);
    }
  }

  async function load() {
    try {
      const [ev, rev] = await Promise.all([
        api<ExamEventRow[]>("/api/v1/fees/exam-events"),
        api<ReversalRequestRow[]>("/api/v1/fees/reversal-requests"),
      ]);
      setEvents(ev);
      setReversals(rev);
      if (isSchoolAdmin || currentUser?.role === "ACCOUNTANT") {
        const h = await api<{
          academicYears: Array<{ id: string; name: string; classes: Array<{ id: string; label: string }> }>;
        }>("/api/v1/fees/collection/hierarchy");
        setYears(h.academicYears);
        const yId = setupYearId || h.academicYears[0]?.id || "";
        const cId = setupClassId || h.academicYears.find((y) => y.id === yId)?.classes[0]?.id || "";
        if (!setupYearId && yId) setSetupYearId(yId);
        if (!setupClassId && cId) setSetupClassId(cId);
        if (!examYearId && yId) setExamYearId(yId);
        if (yId && cId) void loadExamSections(yId, cId);
      }
      if (isSchoolAdmin) {
        const st = await api<{ students: Array<{ id: string; name: string; permanentId: string; enrollmentId: string | null }> }>("/api/v1/students");
        setStudents(st.students.filter((s) => s.enrollmentId));
        if (!fineEnrollmentId && st.students.find((s) => s.enrollmentId)?.enrollmentId) {
          setFineEnrollmentId(st.students.find((s) => s.enrollmentId)!.enrollmentId!);
        }
        if (!exemptStudentId && st.students[0]?.id) setExemptStudentId(st.students[0].id);
      }
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Could not load exam events & reversals.");
    }
  }

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentUser?.role]);

  async function saveClassDefaults(e: React.FormEvent, applyToAllClasses = false) {
    e.preventDefault();
    if (!setupYearId || (!applyToAllClasses && !setupClassId)) return;
    setSavingDefaults(true);
    setError("");
    setMessage("");
    try {
      await api("/api/v1/fees-setup/exam-sections/class-default", {
        method: "PUT",
        body: JSON.stringify({
          academicYearId: setupYearId,
          ...(applyToAllClasses ? { applyToAllClasses: true } : { classGroupId: setupClassId }),
          term1ExamFeeCents: Math.round(Number(term1DefaultUsd || 0) * 100),
          term2ExamFeeCents: Math.round(Number(term2DefaultUsd || 0) * 100),
        }),
      });
      setMessage(
        applyToAllClasses
          ? "Applied Term 1 & Term 2 Examination Fee defaults to ALL classes in this Academic Year (no invoices generated yet)."
          : "Class Term 1 & Term 2 Examination Fee defaults saved (no invoices generated yet)."
      );
      if (setupClassId) await loadExamSections(setupYearId, setupClassId);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Could not save class defaults.");
    } finally {
      setSavingDefaults(false);
    }
  }

  async function updateSectionExamMode(
    sectionId: string,
    sectionName: string,
    term: "TERM_1" | "TERM_2",
    mode: "INHERITED" | "CUSTOM" | "EXCLUDED",
    currentAmountCents?: number,
    triggerEl?: HTMLButtonElement | null
  ) {
    if (!setupYearId || !setupClassId) return;
    if (mode === "CUSTOM") {
      customTriggerRef.current = triggerEl ?? null;
      setCustomModalError("");
      setCustomModal({
        sectionId,
        sectionName,
        term,
        amountUsd: currentAmountCents !== undefined ? (currentAmountCents / 100).toFixed(2) : "25.00",
      });
      return;
    }
    setError("");
    setMessage("");
    try {
      await api(`/api/v1/fees-setup/exam-sections/${sectionId}`, {
        method: "PUT",
        body: JSON.stringify({
          academicYearId: setupYearId,
          term,
          mode,
        }),
      });
      setMessage(`Updated Section ${term === "TERM_2" ? "Term 2" : "Term 1"} configuration.`);
      await loadExamSections(setupYearId, setupClassId);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Could not update section exam setup.");
    }
  }

  async function saveCustomModal(e: React.FormEvent) {
    e.preventDefault();
    if (!customModal || !setupYearId || !setupClassId) return;
    const trimmed = customModal.amountUsd.trim();
    const parsed = Number(trimmed);
    if (!trimmed || Number.isNaN(parsed) || parsed < 0) {
      setCustomModalError("Please enter a valid non-negative USD amount (e.g. 25.00).");
      return;
    }
    const customAmountCents = Math.round(parsed * 100);
    setSavingCustomModal(true);
    setCustomModalError("");
    setError("");
    setMessage("");
    try {
      await api(`/api/v1/fees-setup/exam-sections/${customModal.sectionId}`, {
        method: "PUT",
        body: JSON.stringify({
          academicYearId: setupYearId,
          term: customModal.term,
          mode: "CUSTOM",
          customAmountCents,
        }),
      });
      setMessage(`Updated ${customModal.sectionName} ${customModal.term === "TERM_2" ? "Term 2" : "Term 1"} custom fee to $${(customAmountCents / 100).toFixed(2)}.`);
      setCustomModal(null);
      const trigger = customTriggerRef.current;
      customTriggerRef.current = null;
      if (trigger) {
        requestAnimationFrame(() => trigger.focus());
      }
      await loadExamSections(setupYearId, setupClassId);
    } catch (e: unknown) {
      setCustomModalError(e instanceof Error ? e.message : "Could not save custom section exam fee.");
    } finally {
      setSavingCustomModal(false);
    }
  }

  function startEditingEvent(ev: ExamEventRow & { targetClassIds?: string[]; targetSectionIds?: string[]; academicYearId?: string }) {
    setEditingEventId(ev.id);
    if (ev.academicYear?.id || ev.academicYearId) {
      const yId = ev.academicYear?.id || ev.academicYearId || "";
      setExamYearId(yId);
      setSetupYearId(yId);
    }
    setExamTerm((ev.term === "TERM_2" ? "TERM_2" : "TERM_1") as "TERM_1" | "TERM_2");
    setExamType(ev.examType || "FINAL_EXAM");
    setExamName(ev.name || "");
    setExamDate(ev.examDate ? String(ev.examDate).slice(0, 10) : "");
    setExamDueDate(ev.dueDate ? String(ev.dueDate).slice(0, 10) : "");
    setExamTargetClassIds(ev.targetClassIds ?? []);
    setExamTargetSectionIds(ev.targetSectionIds ?? []);
    setError("");
    setMessage("");
  }

  function cancelEditingEvent() {
    setEditingEventId(null);
    setExamName("");
    setExamDate("");
    setExamDueDate("");
    setExamTargetClassIds([]);
    setExamTargetSectionIds([]);
  }

  async function saveEditedEvent(syncAfter = false) {
    if (!editingEventId) return;
    setError("");
    setMessage("");
    try {
      await api(`/api/v1/fees/exam-events/${editingEventId}`, {
        method: "PATCH",
        body: JSON.stringify({
          name: examName.trim(),
          examType,
          examDate: examDate || null,
          dueDate: examDueDate || null,
          targetClassIds: examTargetClassIds,
          targetSectionIds: examTargetSectionIds,
        }),
      });
      if (syncAfter) {
        const pub = await api<{ createdCount: number; skippedCount: number }>(`/api/v1/fees/exam-events/${editingEventId}/publish`, {
          method: "POST",
        });
        setMessage(`Updated "${examName}" & synced invoices: ${pub.createdCount} created, ${pub.skippedCount} skipped.`);
      } else {
        setMessage(`Updated exam event "${examName}".`);
      }
      cancelEditingEvent();
      await load();
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Could not update exam event.");
    }
  }

  async function createExamEvent(e: React.FormEvent, publishNow = false) {
    e.preventDefault();
    setError("");
    setMessage("");
    try {
      const created = await api<{ id: string }>("/api/v1/fees/exam-events", {
        method: "POST",
        body: JSON.stringify({
          academicYearId: examYearId,
          name: examName.trim(),
          term: examTerm,
          examType,
          useSectionPricing: true,
          examDate: examDate || undefined,
          dueDate: examDueDate || undefined,
          targetClassIds: examTargetClassIds,
          targetSectionIds: examTargetSectionIds,
        }),
      });
      setExamTargetClassIds([]);
      setExamTargetSectionIds([]);
      if (publishNow && created?.id) {
        const pub = await api<{ createdCount: number; skippedCount: number }>(`/api/v1/fees/exam-events/${created.id}/publish`, {
          method: "POST",
        });
        if (pub.createdCount === 0) {
          setError(`Event "${examName}" created, but 0 invoices were generated (${pub.skippedCount} skipped). Make sure the ${examTerm === "TERM_2" ? "Term 2" : "Term 1"} fee in Step 1 above is greater than $0.00.`);
        } else {
          setMessage(`Created & Published "${examName}": ${pub.createdCount} exam invoice(s) generated!`);
        }
      } else {
        setMessage(`${examTerm === "TERM_2" ? "Term 2" : "Term 1"} Exam Event "${examName}" saved as Draft. Click Publish when ready to generate invoices.`);
      }
      setExamName("");
      await load();
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Could not create exam fee event.");
    }
  }

  async function submitExemption(e: React.FormEvent) {
    e.preventDefault();
    if (!exemptEventId || !exemptStudentId || exemptReason.trim().length < 5) return;
    setError("");
    setMessage("");
    try {
      await api(`/api/v1/fees/exam-events/${exemptEventId}/exemptions`, {
        method: "POST",
        body: JSON.stringify({ studentId: exemptStudentId, reason: exemptReason.trim() }),
      });
      setMessage("Individual student exemption recorded with audit trail.");
      setExemptEventId(null);
      setExemptReason("");
      await load();
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Could not add exemption.");
    }
  }

  async function publishExamEvent(id: string) {
    setError("");
    setMessage("");
    try {
      const res = await api<{ createdCount: number; skippedCount: number }>(`/api/v1/fees/exam-events/${id}/publish`, {
        method: "POST",
      });
      if (res.createdCount === 0 && res.skippedCount === 0) {
        setError("0 invoices were created. Check that the Term 1 / Term 2 fee is greater than $0.00 in Examination Fee Setup above and that active students exist in the selected classes/sections.");
      } else {
        setMessage(`Published exam invoices: ${res.createdCount} created, ${res.skippedCount} skipped (exempt/existing).`);
      }
      await load();
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Could not publish exam event.");
    }
  }

  async function confirmDeleteEvent() {
    if (!deleteEventTarget) return;
    setDeletingEvent(true);
    setError("");
    setMessage("");
    try {
      const res = await api<{ removedInvoices: number }>(`/api/v1/fees/exam-events/${deleteEventTarget.id}`, {
        method: "DELETE",
      });
      setMessage(`Deleted "${deleteEventTarget.name}" (${res.removedInvoices} unpaid invoice(s) removed).`);
      setDeleteEventTarget(null);
      await load();
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Could not delete exam event.");
      setDeleteEventTarget(null);
    } finally {
      setDeletingEvent(false);
    }
  }

  async function issueFine(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setMessage("");
    try {
      await api("/api/v1/fees/fines", {
        method: "POST",
        body: JSON.stringify({
          enrollmentId: fineEnrollmentId,
          title: fineTitle.trim(),
          reason: fineReason.trim(),
          amountCents: Math.round(Number(fineAmountUsd) * 100),
        }),
      });
      setMessage("Disciplinary fine issued and posted to ledger.");
      setFineReason("");
      await load();
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Could not issue fine.");
    }
  }

  async function advanceReversal(id: string) {
    setError("");
    setMessage("");
    try {
      await api(`/api/v1/fees/reversal-requests/${id}/advance`, { method: "POST" });
      setMessage("Reversal request advanced.");
      await load();
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Could not advance reversal.");
    }
  }

  async function rejectReversal(id: string) {
    const reason = window.prompt("Enter rejection reason:");
    if (!reason || reason.trim().length < 3) return;
    setError("");
    try {
      await api(`/api/v1/fees/reversal-requests/${id}/reject`, {
        method: "POST",
        body: JSON.stringify({ reason: reason.trim() }),
      });
      setMessage("Reversal request rejected.");
      await load();
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Could not reject reversal.");
    }
  }

  return (
    <div className="space-y-6">
      {message && (
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-3.5 text-xs font-semibold text-emerald-800 flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{message}</span>
        </div>
      )}
      {error && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-3.5 text-xs font-semibold text-rose-700 flex items-center gap-2">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Reversal Approval Queue (Decision 1) */}
      <div className="rounded-3xl border border-slate-200/80 bg-white shadow-xs overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <RotateCcw className="h-4 w-4 text-rose-600" />
            <h3 className="text-sm font-black text-slate-900">Payment Reversal Approval Queue (Full &amp; Partial)</h3>
          </div>
          <button type="button" onClick={() => void load()} className="text-xs font-bold text-slate-600 hover:underline">
            Refresh
          </button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-[11px] font-bold uppercase text-slate-500 border-b border-slate-100">
              <tr>
                <th className="px-4 py-3">Requested</th>
                <th className="px-4 py-3">Original Paid</th>
                <th className="px-4 py-3">Reason</th>
                <th className="px-4 py-3">Stage Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {reversals.length === 0 ? (
                <tr><td colSpan={5} className="p-6 text-center text-slate-400">No reversal requests yet.</td></tr>
              ) : (
                reversals.map((r) => (
                  <tr key={r.id}>
                    <td className="px-4 py-3 font-black text-rose-600">{usd(r.requestedAmountCents)}</td>
                    <td className="px-4 py-3 font-semibold">{usd(r.originalPaymentCents)}</td>
                    <td className="px-4 py-3 text-slate-600 max-w-xs truncate">{r.reason}</td>
                    <td className="px-4 py-3">
                      <span className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                        r.status === "POSTED" ? "bg-emerald-50 text-emerald-700" : r.status === "REJECTED" ? "bg-rose-50 text-rose-700" : "bg-amber-50 text-amber-700"
                      }`}>
                        {r.status.replace(/_/g, " ")}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right space-x-1.5">
                      {r.status.startsWith("PENDING_") && (
                        <>
                          <button
                            type="button"
                            onClick={() => void advanceReversal(r.id)}
                            className="inline-flex items-center gap-1 rounded-lg bg-[#0F766E] px-2.5 py-1 text-[11px] font-bold text-white"
                          >
                            <CheckCircle2 className="h-3 w-3" /> Approve / Post
                          </button>
                          <button
                            type="button"
                            onClick={() => void rejectReversal(r.id)}
                            className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-[11px] font-bold text-rose-700"
                          >
                            <XCircle className="h-3 w-3" /> Reject
                          </button>
                        </>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Section-Based Examination Fee Setup (Academic Year -> Class -> Section -> Term 1 / Term 2) */}
      {(isSchoolAdmin || currentUser?.role === "ACCOUNTANT") && (
        <div className="rounded-3xl border border-slate-200/80 bg-white p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <GraduationCap className="h-4 w-4 text-[#0F766E]" />
                <span className="rounded-full bg-teal-50 border border-teal-200 px-2 py-0.5 text-[10px] font-bold text-[#0F766E]">Step 1</span>
                <h3 className="text-sm font-black text-slate-900">
                  Examination Fee Setup (Academic Year → Class → Section → Term 1 / Term 2)
                </h3>
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                Set Term 1 &amp; Term 2 amounts first (before or after the exam). No invoices are created until Step 2 is published.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <select
                value={setupYearId}
                onChange={(e) => {
                  const yId = e.target.value;
                  setSetupYearId(yId);
                  const firstClass = years.find((y) => y.id === yId)?.classes[0]?.id || "";
                  setSetupClassId(firstClass);
                  void loadExamSections(yId, firstClass);
                }}
                className="h-9 rounded-xl border border-slate-200 px-3 text-xs font-semibold"
              >
                {years.map((y) => <option key={y.id} value={y.id}>{y.name}</option>)}
              </select>
              <select
                value={setupClassId}
                onChange={(e) => {
                  setSetupClassId(e.target.value);
                  void loadExamSections(setupYearId, e.target.value);
                }}
                className="h-9 rounded-xl border border-slate-200 px-3 text-xs font-semibold"
              >
                {(years.find((y) => y.id === setupYearId)?.classes ?? []).map((c) => (
                  <option key={c.id} value={c.id}>{c.label}</option>
                ))}
              </select>
            </div>
          </div>

          {examSections && (
            <>
              <form onSubmit={saveClassDefaults} className="grid sm:grid-cols-3 gap-3 items-end rounded-2xl bg-slate-50 p-3.5 border border-slate-200/70">
                <label className="text-xs font-bold text-slate-700">
                  Class Term 1 Default (USD)
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    disabled={examSections.readOnly}
                    value={term1DefaultUsd}
                    onChange={(e) => setTerm1DefaultUsd(e.target.value)}
                    className="mt-1 h-9 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold"
                  />
                </label>
                <label className="text-xs font-bold text-slate-700">
                  Class Term 2 Default (USD)
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    disabled={examSections.readOnly}
                    value={term2DefaultUsd}
                    onChange={(e) => setTerm2DefaultUsd(e.target.value)}
                    className="mt-1 h-9 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold"
                  />
                </label>
                {!examSections.readOnly && (
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="submit"
                      disabled={savingDefaults}
                      className="h-9 rounded-xl bg-blue-600 px-3.5 text-xs font-bold text-white hover:bg-blue-500 disabled:opacity-50"
                    >
                      {savingDefaults ? "Saving..." : "Save Class Defaults"}
                    </button>
                    <button
                      type="button"
                      disabled={savingDefaults}
                      onClick={(e) => void saveClassDefaults(e, true)}
                      className="h-9 rounded-xl border border-[#0F766E] bg-teal-50 px-3.5 text-xs font-bold text-[#0F766E] hover:bg-teal-100 disabled:opacity-50"
                    >
                      Apply to All Classes
                    </button>
                  </div>
                )}
              </form>

              <div className="overflow-x-auto rounded-2xl border border-slate-200/80">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-[11px] font-bold uppercase text-slate-500 border-b border-slate-100">
                    <tr>
                      <th className="px-4 py-2.5">Section</th>
                      <th className="px-4 py-2.5">Term 1 Fee</th>
                      <th className="px-4 py-2.5">Term 1 Actions</th>
                      <th className="px-4 py-2.5">Term 2 Fee</th>
                      <th className="px-4 py-2.5">Term 2 Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {examSections.sections.map((sec) => (
                      <tr key={sec.sectionId}>
                        <td className="px-4 py-3 font-black text-slate-900">Section {sec.name}</td>
                        <td className="px-4 py-3">
                          <span className="font-bold text-slate-900 mr-2">{usd(sec.term1.amountCents)}</span>
                          <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                            sec.term1.mode === "EXCLUDED" ? "bg-rose-50 text-rose-700" : sec.term1.mode === "CUSTOM" ? "bg-amber-50 text-amber-700" : "bg-teal-50 text-[#0F766E]"
                          }`}>
                            {sec.term1.mode === "EXCLUDED" ? "Excluded" : sec.term1.mode === "CUSTOM" ? "Custom" : "Class Default"}
                          </span>
                        </td>
                        <td className="px-4 py-3 space-x-1">
                          {!examSections.readOnly && (
                            <>
                              <button type="button" onClick={() => void updateSectionExamMode(sec.sectionId, sec.name, "TERM_1", "INHERITED")} className="rounded border border-slate-200 px-2 py-0.5 text-[10px] font-bold hover:bg-slate-50">Default</button>
                              <button type="button" onClick={(e) => void updateSectionExamMode(sec.sectionId, sec.name, "TERM_1", "CUSTOM", sec.term1.amountCents, e.currentTarget)} className="rounded border border-blue-200 bg-blue-50 px-2 py-0.5 text-[10px] font-bold text-blue-700">Custom</button>
                              <button type="button" onClick={() => void updateSectionExamMode(sec.sectionId, sec.name, "TERM_1", "EXCLUDED")} className="rounded border border-rose-200 bg-rose-50 px-2 py-0.5 text-[10px] font-bold text-rose-700">Exclude</button>
                            </>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <span className="font-bold text-slate-900 mr-2">{usd(sec.term2.amountCents)}</span>
                          <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                            sec.term2.mode === "EXCLUDED" ? "bg-rose-50 text-rose-700" : sec.term2.mode === "CUSTOM" ? "bg-amber-50 text-amber-700" : "bg-teal-50 text-[#0F766E]"
                          }`}>
                            {sec.term2.mode === "EXCLUDED" ? "Excluded" : sec.term2.mode === "CUSTOM" ? "Custom" : "Class Default"}
                          </span>
                        </td>
                        <td className="px-4 py-3 space-x-1">
                          {!examSections.readOnly && (
                            <>
                              <button type="button" onClick={() => void updateSectionExamMode(sec.sectionId, sec.name, "TERM_2", "INHERITED")} className="rounded border border-slate-200 px-2 py-0.5 text-[10px] font-bold hover:bg-slate-50">Default</button>
                              <button type="button" onClick={(e) => void updateSectionExamMode(sec.sectionId, sec.name, "TERM_2", "CUSTOM", sec.term2.amountCents, e.currentTarget)} className="rounded border border-blue-200 bg-blue-50 px-2 py-0.5 text-[10px] font-bold text-blue-700">Custom</button>
                              <button type="button" onClick={() => void updateSectionExamMode(sec.sectionId, sec.name, "TERM_2", "EXCLUDED")} className="rounded border border-rose-200 bg-rose-50 px-2 py-0.5 text-[10px] font-bold text-rose-700">Exclude</button>
                            </>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      )}

      {/* Event-Based Exam Fees & Disciplinary Fines (School Admin) */}
      {isSchoolAdmin && (
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="rounded-3xl border border-slate-200/80 bg-white p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <GraduationCap className="h-4 w-4 text-[#0F766E]" />
                <span className="rounded-full bg-teal-50 border border-teal-200 px-2 py-0.5 text-[10px] font-bold text-[#0F766E]">Step 2</span>
                <h3 className="text-sm font-black text-slate-900">Examination Events — Create &amp; Publish Exam Fee</h3>
              </div>
              <span className="text-[11px] font-semibold text-slate-500">Any date (before or after exam)</span>
            </div>
            <form onSubmit={(e) => { e.preventDefault(); if (editingEventId) { void saveEditedEvent(false); } else { void createExamEvent(e, false); } }} className="space-y-2.5">
              {editingEventId && (
                <div className="flex items-center justify-between rounded-xl border border-blue-200 bg-blue-50 px-3 py-2 text-xs text-blue-900">
                  <span className="font-bold">Editing Exam Event: {examName}</span>
                  <button type="button" onClick={cancelEditingEvent} className="font-bold text-blue-700 hover:underline cursor-pointer">
                    Cancel Edit
                  </button>
                </div>
              )}
              {error && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">
                  {error}
                </div>
              )}
              {message && (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-700">
                  {message}
                </div>
              )}
              <div className="grid grid-cols-3 gap-2">
                <select disabled={Boolean(editingEventId)} value={examYearId} onChange={(e) => { setExamYearId(e.target.value); setSetupYearId(e.target.value); setExamTargetClassIds([]); setExamTargetSectionIds([]); }} className="h-9 rounded-xl border border-slate-200 px-2.5 text-xs font-semibold disabled:opacity-60">
                  {years.map((y) => <option key={y.id} value={y.id}>{y.name}</option>)}
                </select>
                <select disabled={Boolean(editingEventId)} value={examTerm} onChange={(e) => setExamTerm(e.target.value as any)} className="h-9 rounded-xl border border-slate-200 px-2.5 text-xs font-semibold disabled:opacity-60">
                  <option value="TERM_1">Term 1</option>
                  <option value="TERM_2">Term 2</option>
                </select>
                <select value={examType} onChange={(e) => setExamType(e.target.value)} className="h-9 rounded-xl border border-slate-200 px-2.5 text-xs font-semibold">
                  <option value="FINAL_EXAM">Final Exam</option>
                  <option value="MID_TERM">Mid-Term Exam</option>
                  <option value="MONTHLY_TEST">Monthly / Quiz</option>
                  <option value="OTHER">Other Exam</option>
                </select>
              </div>
              <input value={examName} onChange={(e) => setExamName(e.target.value)} placeholder="Exam Name (e.g. Term 1 Exam Fee)" className="h-9 w-full rounded-xl border border-slate-200 px-3 text-xs" required />
              <div className="grid grid-cols-2 gap-2 text-xs">
                <label className="text-[11px] font-semibold text-slate-600">Exam Date (Anytime: past or future)
                  <input type="date" value={examDate} onChange={(e) => setExamDate(e.target.value)} className="mt-0.5 h-9 w-full rounded-xl border border-slate-200 px-2.5 text-xs" />
                </label>
                <label className="text-[11px] font-semibold text-slate-600">Payment Due Date
                  <input type="date" value={examDueDate} onChange={(e) => setExamDueDate(e.target.value)} className="mt-0.5 h-9 w-full rounded-xl border border-slate-200 px-2.5 text-xs" />
                </label>
              </div>
              {examSections && examSections.classGroup.academicYearName === (years.find((y) => y.id === examYearId)?.name ?? "") && (
                (() => {
                  const termAmt = examTerm === "TERM_2" ? examSections.classDefaults.term2ExamFeeCents : examSections.classDefaults.term1ExamFeeCents;
                  const allZero = termAmt === 0 && examSections.sections.every((s) => (examTerm === "TERM_2" ? s.term2.amountCents : s.term1.amountCents) === 0);
                  return allZero ? (
                    <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] font-semibold text-amber-800">
                      Note: {examTerm === "TERM_2" ? "Term 2" : "Term 1"} fee for {examSections.classGroup.label} is currently <strong>$0.00</strong> in Step 1 above. Set an amount above before publishing.
                    </div>
                  ) : (
                    <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 px-3 py-2 text-[11px] font-semibold text-emerald-800">
                      Active {examTerm === "TERM_2" ? "Term 2" : "Term 1"} price for {examSections.classGroup.label}: <strong>{usd(termAmt)}</strong> (or section custom overrides).
                    </div>
                  );
                })()
              )}
              {(() => {
                const yearObj = years.find((y) => y.id === examYearId);
                const availClasses = yearObj?.classes ?? [];
                const selectedClassObjs = availClasses.filter((c) => examTargetClassIds.includes(c.id));
                const availSections = selectedClassObjs.flatMap((c) =>
                  (c.sections ?? []).map((s) => ({ id: s.id, label: `${c.label} · ${s.name}` }))
                );
                return (
                  <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-2.5 space-y-2">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-bold text-slate-700">Target Classes &amp; Sections (Optional)</span>
                      <span className="font-semibold text-[#0F766E]">
                        {examTargetClassIds.length === 0
                          ? "All eligible classes & sections"
                          : examTargetSectionIds.length > 0
                            ? `${examTargetSectionIds.length} section(s) selected`
                            : `${examTargetClassIds.length} class(es) selected (all sections)`}
                      </span>
                    </div>
                    {availClasses.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {availClasses.map((c) => {
                          const checked = examTargetClassIds.includes(c.id);
                          return (
                            <label key={c.id} className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-semibold cursor-pointer ${checked ? "border-[#0F766E] bg-teal-50 text-[#0F766E]" : "border-slate-200 bg-white text-slate-600"}`}>
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={(e) => {
                                  const nextClasses = e.target.checked
                                    ? [...examTargetClassIds, c.id]
                                    : examTargetClassIds.filter((id) => id !== c.id);
                                  setExamTargetClassIds(nextClasses);
                                  const validSectionIds = new Set(
                                    availClasses
                                      .filter((cls) => nextClasses.includes(cls.id))
                                      .flatMap((cls) => (cls.sections ?? []).map((s) => s.id))
                                  );
                                  setExamTargetSectionIds((prev) => prev.filter((sid) => validSectionIds.has(sid)));
                                }}
                                className="accent-[#0F766E]"
                              />
                              {c.label}
                            </label>
                          );
                        })}
                      </div>
                    )}
                    {availSections.length > 0 && (
                      <div className="border-t border-slate-200/80 pt-2">
                        <div className="text-[10px] font-bold uppercase tracking-wide text-slate-500 mb-1">Filter Specific Sections (Optional)</div>
                        <div className="flex flex-wrap gap-1.5">
                          {availSections.map((sec) => {
                            const checked = examTargetSectionIds.includes(sec.id);
                            return (
                              <label key={sec.id} className={`inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 text-[11px] font-semibold cursor-pointer ${checked ? "border-blue-600 bg-blue-50 text-blue-700" : "border-slate-200 bg-white text-slate-600"}`}>
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={(e) => {
                                    setExamTargetSectionIds((prev) =>
                                      e.target.checked ? [...prev, sec.id] : prev.filter((id) => id !== sec.id)
                                    );
                                  }}
                                  className="accent-blue-600"
                                />
                                {sec.label}
                              </label>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })()}
              <div className="flex flex-wrap items-center gap-2 pt-1">
                {editingEventId ? (
                  <>
                    <button
                      type="button"
                      disabled={!examName.trim()}
                      onClick={() => void saveEditedEvent(true)}
                      className="rounded-xl bg-blue-600 hover:bg-blue-700 px-4 py-2 text-xs font-bold text-white shadow-xs disabled:opacity-50 cursor-pointer"
                    >
                      Save &amp; Sync Invoices
                    </button>
                    <button
                      type="submit"
                      className="rounded-xl border border-slate-200 bg-white hover:bg-slate-50 px-4 py-2 text-xs font-bold text-slate-700 cursor-pointer"
                    >
                      Save Changes Only
                    </button>
                    <button
                      type="button"
                      onClick={cancelEditingEvent}
                      className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-600 cursor-pointer"
                    >
                      Cancel
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      disabled={!examName.trim()}
                      onClick={(e) => void createExamEvent(e as unknown as React.FormEvent, true)}
                      className="rounded-xl bg-[#0F766E] hover:bg-teal-700 px-4 py-2 text-xs font-bold text-white shadow-xs disabled:opacity-50 cursor-pointer"
                    >
                      Create &amp; Publish Now
                    </button>
                    <button
                      type="submit"
                      className="rounded-xl border border-slate-200 bg-white hover:bg-slate-50 px-4 py-2 text-xs font-bold text-slate-700 cursor-pointer"
                    >
                      Save as Draft
                    </button>
                  </>
                )}
              </div>
            </form>
            <div className="divide-y divide-slate-100 border-t border-slate-100 pt-2">
              {events.length === 0 ? (
                <p className="py-4 text-center text-xs text-slate-400">No examination fee events created yet.</p>
              ) : (
                events.map((ev) => (
                  <div key={ev.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div>
                      <div className="flex flex-wrap items-center gap-1.5 font-bold text-slate-900">
                        <span>{ev.name}</span>
                        {ev.academicYear?.name && (
                          <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-600">{ev.academicYear.name}</span>
                        )}
                        <span className="rounded bg-teal-50 px-1.5 py-0.5 text-[10px] text-[#0F766E]">{ev.term === "TERM_2" ? "Term 2" : "Term 1"}</span>
                        <span className={`rounded px-1.5 py-0.5 text-[10px] ${ev.publishedAt ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-700"}`}>
                          {ev.publishedAt ? "Published" : "Draft"}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        {ev.useSectionPricing ? "Section Pricing" : usd(ev.amountCents)} · {ev._count.invoices} invoice(s) · {ev.exemptions?.length ?? 0} exemption(s)
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => startEditingEvent(ev as any)}
                        className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-[10px] font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => { setExemptEventId(ev.id); setExemptReason(""); }}
                        className="rounded-lg border border-slate-200 px-2 py-1 text-[10px] font-bold text-slate-700 hover:bg-slate-50"
                      >
                        + Exempt
                      </button>
                      <button
                        type="button"
                        onClick={() => void publishExamEvent(ev.id)}
                        className="inline-flex items-center gap-1 rounded-lg bg-blue-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-blue-500"
                      >
                        <Send className="h-3 w-3" /> {ev.publishedAt ? "Sync" : "Publish"}
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteEventTarget(ev)}
                        title="Delete / Cancel Exam Event"
                        className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2 py-1 text-[10px] font-bold text-rose-700 hover:bg-rose-100"
                      >
                        <Trash2 className="h-3 w-3" /> Delete
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="rounded-3xl border border-slate-200/80 bg-white p-5 space-y-4">
            <div className="flex items-center gap-2">
              <FileWarning className="h-4 w-4 text-amber-600" />
              <h3 className="text-sm font-black text-slate-900">Issue Disciplinary Fine</h3>
            </div>
            <form onSubmit={issueFine} className="space-y-2.5">
              <select value={fineEnrollmentId} onChange={(e) => setFineEnrollmentId(e.target.value)} className="h-9 w-full rounded-xl border border-slate-200 px-2.5 text-xs font-semibold" required>
                {students.map((s) => (
                  <option key={s.id} value={s.enrollmentId!}>{s.name} ({s.permanentId})</option>
                ))}
              </select>
              <div className="grid grid-cols-3 gap-2">
                <input value={fineTitle} onChange={(e) => setFineTitle(e.target.value)} placeholder="Fine Title" className="col-span-2 h-9 rounded-xl border border-slate-200 px-3 text-xs" required />
                <input type="number" min="1" step="0.01" value={fineAmountUsd} onChange={(e) => setFineAmountUsd(e.target.value)} placeholder="USD" className="h-9 rounded-xl border border-slate-200 px-3 text-xs font-bold" required />
              </div>
              <textarea
                rows={2}
                value={fineReason}
                onChange={(e) => setFineReason(e.target.value)}
                placeholder="Mandatory reason / description (min 5 chars)..."
                className="w-full rounded-xl border border-slate-200 p-2.5 text-xs"
                required
                minLength={5}
              />
              <button type="submit" className="inline-flex items-center gap-1.5 rounded-xl bg-amber-600 px-4 py-2 text-xs font-bold text-white">
                <AlertTriangle className="h-3.5 w-3.5" /> Issue Fine
              </button>
            </form>
          </div>
        </div>
      )}

      {customModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4" role="dialog" aria-modal="true" aria-labelledby="custom-exam-fee-title" onClick={closeCustomModal}>
          <form onSubmit={saveCustomModal} onClick={(e) => e.stopPropagation()} className="w-full max-w-md rounded-3xl bg-white p-6 shadow-2xl space-y-4">
            <div>
              <h3 id="custom-exam-fee-title" className="text-base font-black text-slate-900">
                Set Custom {customModal.term === "TERM_2" ? "Term 2" : "Term 1"} Exam Fee
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">Section: <span className="font-bold text-slate-700">{customModal.sectionName}</span></p>
            </div>
            {customModalError && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">{customModalError}</div>
            )}
            <label className="block text-xs font-bold text-slate-700">
              Custom Amount (USD)
              <input
                type="number"
                min="0"
                step="0.01"
                autoFocus
                value={customModal.amountUsd}
                onChange={(e) => setCustomModal({ ...customModal, amountUsd: e.target.value })}
                className="mt-1 h-10 w-full rounded-xl border border-slate-200 px-3 text-sm font-bold text-slate-900 focus:border-[#0F766E] focus:outline-none"
                required
              />
            </label>
            <div className="flex justify-end gap-2">
              <button type="button" disabled={savingCustomModal} onClick={closeCustomModal} className="h-9 rounded-xl border border-slate-200 px-4 text-xs font-bold text-slate-700 disabled:opacity-50">
                Cancel
              </button>
              <button type="submit" disabled={savingCustomModal} className="h-9 rounded-xl bg-[#0F766E] px-4 text-xs font-bold text-white disabled:opacity-50">
                {savingCustomModal ? "Saving..." : "Save Custom Fee"}
              </button>
            </div>
          </form>
        </div>
      )}

      {deleteEventTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4" role="dialog" aria-modal="true" onClick={() => !deletingEvent && setDeleteEventTarget(null)}>
          <div onClick={(e) => e.stopPropagation()} className="w-full max-w-md rounded-3xl bg-white p-6 shadow-2xl space-y-4">
            <h3 className="text-base font-black text-slate-900">Delete Examination Fee Event?</h3>
            <p className="text-xs text-slate-600">
              This will cancel <strong>{deleteEventTarget.name}</strong> ({deleteEventTarget.term === "TERM_2" ? "Term 2" : "Term 1"}) and remove its <strong>{deleteEventTarget._count.invoices}</strong> unpaid invoice(s). Events with collected payments cannot be deleted.
            </p>
            <div className="flex justify-end gap-2">
              <button type="button" disabled={deletingEvent} onClick={() => setDeleteEventTarget(null)} className="h-9 rounded-xl border border-slate-200 px-4 text-xs font-bold text-slate-700 disabled:opacity-50">
                Cancel
              </button>
              <button type="button" disabled={deletingEvent} onClick={() => void confirmDeleteEvent()} className="h-9 rounded-xl bg-rose-600 px-4 text-xs font-bold text-white disabled:opacity-50">
                {deletingEvent ? "Deleting..." : "Confirm Delete"}
              </button>
            </div>
          </div>
        </div>
      )}

      {exemptEventId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4" onClick={() => setExemptEventId(null)}>
          <form onSubmit={submitExemption} onClick={(e) => e.stopPropagation()} className="w-full max-w-md rounded-3xl bg-white p-6 shadow-2xl space-y-4">
            <h3 className="text-base font-black text-slate-900">Add Individual Student Exam Exemption</h3>
            <select value={exemptStudentId} onChange={(e) => setExemptStudentId(e.target.value)} className="h-10 w-full rounded-xl border border-slate-200 px-3 text-xs font-semibold" required>
              {students.map((s) => <option key={s.id} value={s.id}>{s.name} ({s.permanentId})</option>)}
            </select>
            <textarea rows={3} value={exemptReason} onChange={(e) => setExemptReason(e.target.value)} placeholder="Mandatory exemption reason (min 5 chars)..." className="w-full rounded-xl border border-slate-200 p-3 text-xs" required minLength={5} />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setExemptEventId(null)} className="h-9 rounded-xl border border-slate-200 px-4 text-xs font-bold">Cancel</button>
              <button type="submit" className="h-9 rounded-xl bg-[#0F766E] px-4 text-xs font-bold text-white">Save Exemption</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
