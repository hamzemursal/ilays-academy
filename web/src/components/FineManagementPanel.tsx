import { useEffect, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  Ban,
  CheckCircle2,
  Eye,
  FileWarning,
  Plus,
  Receipt,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  X,
} from "lucide-react";
import { api, type SessionUser } from "../lib/api";

export const FINE_CATEGORIES = [
  { value: "REPEATED_UNIFORM_VIOLATION", label: "Repeated Uniform Violation" },
  { value: "REPEATED_LATENESS", label: "Repeated Lateness" },
  { value: "UNEXCUSED_ABSENCE", label: "Unexcused Absence" },
  { value: "REPEATED_ABSENCE", label: "Repeated Absence" },
  { value: "OTHER", label: "Other (Explain)" },
] as const;

type HierarchyYear = {
  id: string;
  name: string;
  isCurrent: boolean;
  classes: Array<{
    id: string;
    label: string;
    sections: Array<{ id: string; name: string }>;
  }>;
};

type FineRow = {
  id: string;
  invoiceNumber: string | null;
  title: string;
  fineCategory: string;
  fineCategoryLabel: string;
  fineReason: string | null;
  fineIncidentDate: string | null;
  dueDate: string | null;
  status: string;
  netAmountCents: number;
  paidCents: number;
  outstandingCents: number;
  refundedCents: number;
  pendingRefundCents: number;
  cancelledAt: string | null;
  cancelReason: string | null;
  createdAt: string;
  studentId: string;
  enrollmentId: string;
  permanentId: string;
  studentName: string;
  academicYear: string;
  academicYearId: string;
  classLabel: string;
  sectionName: string;
  conductReport: {
    id: string;
    reportNumber: string;
    category: string;
    severity: string;
    incidentDate: string;
  } | null;
  payments: Array<{
    id: string;
    receiptNumber: string;
    amountCents: number;
    paymentMethod: string;
    voidedAt: string | null;
    createdAt: string;
  }>;
  refundRequests: Array<{
    id: string;
    requestedAmountCents: number;
    reason: string;
    status: string;
    requestedByUserId: string;
    requestedByRole: string;
    approvedAt: string | null;
    completedAt: string | null;
    rejectionReason: string | null;
    createdAt: string;
  }>;
};

type FineRefundRow = {
  id: string;
  studentFeeId: string;
  requestedAmountCents: number;
  reason: string;
  status: string;
  requestedByUserId: string;
  requestedByRole: string;
  createdAt: string;
  completedAt: string | null;
  studentFee: {
    id: string;
    invoiceNumber: string | null;
    title: string;
    status: string;
    enrollment: {
      student: { id: string; permanentId: string; firstName: string; fatherName: string };
    };
  };
};

function fmtUsd(cents: number) {
  return `$${(Number(cents || 0) / 100).toFixed(2)}`;
}

function fineStatusBadge(status: string) {
  switch (status) {
    case "PAID":
      return "bg-emerald-50 text-emerald-700 border-emerald-200";
    case "PARTIALLY_PAID":
      return "bg-amber-50 text-amber-800 border-amber-200";
    case "CANCELLED":
      return "bg-slate-100 text-slate-600 border-slate-300";
    case "WAIVED":
      return "bg-violet-50 text-violet-700 border-violet-200";
    default:
      return "bg-rose-50 text-rose-700 border-rose-200";
  }
}

export function FineManagementPanel() {
  const [user, setUser] = useState<SessionUser | null>(null);
  const isSchoolAdmin = user?.role === "SCHOOL_ADMIN";

  const [hierarchy, setHierarchy] = useState<HierarchyYear[]>([]);
  const [sectionStudents, setSectionStudents] = useState<Array<{ enrollmentId: string; name: string; permanentId: string }>>([]);

  // Create form state
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [createYearId, setCreateYearId] = useState("");
  const [createClassId, setCreateClassId] = useState("");
  const [createSectionId, setCreateSectionId] = useState("");
  const [createEnrollmentId, setCreateEnrollmentId] = useState("");
  const [createCategory, setCreateCategory] = useState<string>("REPEATED_UNIFORM_VIOLATION");
  const [createAmountUsd, setCreateAmountUsd] = useState("10");
  const [createReason, setCreateReason] = useState("");
  const [createIncidentDate, setCreateIncidentDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [createDueDate, setCreateDueDate] = useState("");
  const [submittingCreate, setSubmittingCreate] = useState(false);

  // Filters & Pagination
  const [filterYearId, setFilterYearId] = useState("");
  const [filterClassId, setFilterClassId] = useState("");
  const [filterSectionId, setFilterSectionId] = useState("");
  const [filterCategory, setFilterCategory] = useState("");
  const [filterStatus, setFilterStatus] = useState("");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [searchQ, setSearchQ] = useState("");
  const [page, setPage] = useState(1);

  // Data state
  const [loading, setLoading] = useState(true);
  const [summary, setSummary] = useState({
    totalFines: 0,
    totalFineAmountCents: 0,
    collectedAmountCents: 0,
    outstandingAmountCents: 0,
    cancelledFinesCount: 0,
    cancelledAmountCents: 0,
    refundedAmountCents: 0,
  });
  const [items, setItems] = useState<FineRow[]>([]);
  const [total, setTotal] = useState(0);
  const [refundQueue, setRefundQueue] = useState<FineRefundRow[]>([]);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  // Detail / Cancel / Refund Modals
  const [detailFine, setDetailFine] = useState<FineRow | null>(null);
  const [cancelReason, setCancelReason] = useState("");
  const [cancelling, setCancelling] = useState(false);
  const [refundAmountUsd, setRefundAmountUsd] = useState("");
  const [refundReason, setRefundReason] = useState("");
  const [requestingRefund, setRequestingRefund] = useState(false);

  async function loadHierarchy() {
    try {
      const res = await api<{ academicYears: HierarchyYear[] }>("/api/v1/fees/collection/hierarchy");
      const years = res.academicYears ?? [];
      setHierarchy(years);
      const cur = years.find((y) => y.isCurrent) ?? years[0];
      if (cur && !createYearId) {
        setCreateYearId(cur.id);
        const cls = cur.classes[0];
        if (cls) {
          setCreateClassId(cls.id);
          const sec = cls.sections[0];
          if (sec) setCreateSectionId(sec.id);
        }
      }
    } catch {
      // ignore
    }
  }

  async function loadSectionStudents(sectionId: string) {
    if (!sectionId) {
      setSectionStudents([]);
      setCreateEnrollmentId("");
      return;
    }
    try {
      const res = await api<{ students: Array<{ enrollmentId: string; name: string; permanentId: string }> }>(
        `/api/v1/fees/collection/sections/${encodeURIComponent(sectionId)}/students`,
      );
      const list = res.students ?? [];
      setSectionStudents(list);
      setCreateEnrollmentId(list[0]?.enrollmentId ?? "");
    } catch {
      setSectionStudents([]);
      setCreateEnrollmentId("");
    }
  }

  async function loadFines(targetPage = page) {
    setLoading(true);
    setError("");
    try {
      const qs = new URLSearchParams({ page: String(targetPage), pageSize: "12" });
      if (filterYearId) qs.set("academicYearId", filterYearId);
      if (filterClassId) qs.set("classGroupId", filterClassId);
      if (filterSectionId) qs.set("sectionId", filterSectionId);
      if (filterCategory) qs.set("fineCategory", filterCategory);
      if (filterStatus) qs.set("status", filterStatus);
      if (fromDate) qs.set("fromDate", fromDate);
      if (toDate) qs.set("toDate", toDate);
      if (searchQ.trim()) qs.set("q", searchQ.trim());

      const [finesRes, refundsRes] = await Promise.all([
        api<{ total: number; page: number; summary: typeof summary; items: FineRow[] }>(`/api/v1/fees/fines?${qs.toString()}`),
        api<FineRefundRow[]>("/api/v1/fees/fine-refunds"),
      ]);
      if (finesRes?.summary) setSummary(finesRes.summary);
      setItems(finesRes?.items ?? []);
      setTotal(finesRes?.total ?? 0);
      setRefundQueue(Array.isArray(refundsRes) ? refundsRes : []);
      if (detailFine) {
        const refreshed = (finesRes.items ?? []).find((i) => i.id === detailFine.id);
        if (refreshed) setDetailFine(refreshed);
      }
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Could not load disciplinary fines.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void api<SessionUser>("/api/v1/auth/me").then(setUser).catch(() => {});
    void loadHierarchy();
  }, []);

  useEffect(() => {
    void loadSectionStudents(createSectionId);
  }, [createSectionId]);

  useEffect(() => {
    void loadFines(page);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, filterYearId, filterClassId, filterSectionId, filterCategory, filterStatus, fromDate, toDate]);

  async function handleCreateFine(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setMessage("");
    setSubmittingCreate(true);
    try {
      await api("/api/v1/fees/fines", {
        method: "POST",
        body: JSON.stringify({
          enrollmentId: createEnrollmentId,
          fineCategory: createCategory,
          reason: createReason.trim(),
          amountCents: Math.round(Number(createAmountUsd) * 100),
          incidentDate: createIncidentDate || null,
          dueDate: createDueDate || null,
        }),
      });
      setMessage("Disciplinary fine issued and posted to the financial ledger.");
      setCreateReason("");
      setCreateDueDate("");
      setShowCreateForm(false);
      await loadFines(1);
      setPage(1);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Could not issue disciplinary fine.");
    } finally {
      setSubmittingCreate(false);
    }
  }

  async function handleCancelFine() {
    if (!detailFine) return;
    setError("");
    setMessage("");
    setCancelling(true);
    try {
      await api(`/api/v1/fees/fines/${detailFine.id}/cancel`, {
        method: "POST",
        body: JSON.stringify({ reason: cancelReason.trim() }),
      });
      setMessage("Disciplinary fine cancelled/withdrawn. Original payment history preserved.");
      setCancelReason("");
      await loadFines(page);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Could not cancel disciplinary fine.");
    } finally {
      setCancelling(false);
    }
  }

  async function handleRequestRefund(e: React.FormEvent) {
    e.preventDefault();
    if (!detailFine) return;
    setError("");
    setMessage("");
    setRequestingRefund(true);
    try {
      await api(`/api/v1/fees/fines/${detailFine.id}/refund-requests`, {
        method: "POST",
        body: JSON.stringify({
          requestedAmountCents: Math.round(Number(refundAmountUsd) * 100),
          reason: refundReason.trim(),
        }),
      });
      setMessage("Fine refund request submitted for approval.");
      setRefundAmountUsd("");
      setRefundReason("");
      await loadFines(page);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Could not submit refund request.");
    } finally {
      setRequestingRefund(false);
    }
  }

  async function handleRefundAction(refundId: string, action: "approve" | "reject" | "complete") {
    setError("");
    setMessage("");
    try {
      if (action === "reject") {
        const reason = window.prompt("Enter rejection reason (min 5 chars):");
        if (!reason || reason.trim().length < 5) return;
        await api(`/api/v1/fees/fine-refunds/${refundId}/reject`, {
          method: "POST",
          body: JSON.stringify({ reason: reason.trim() }),
        });
      } else {
        await api(`/api/v1/fees/fine-refunds/${refundId}/${action}`, { method: "POST" });
      }
      setMessage(`Refund request ${action}d successfully.`);
      await loadFines(page);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : `Could not ${action} refund request.`);
    }
  }

  const createYearObj = hierarchy.find((y) => y.id === createYearId);
  const createClassObj = createYearObj?.classes.find((c) => c.id === createClassId);
  const filterYearObj = hierarchy.find((y) => y.id === filterYearId);
  const filterClassObj = filterYearObj?.classes.find((c) => c.id === filterClassId);

  const totalPages = Math.max(1, Math.ceil(total / 12));

  return (
    <div className="space-y-5">
      {error && (
        <div className="flex items-center gap-2 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-700">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}
      {message && (
        <div className="flex items-center gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-800">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{message}</span>
        </div>
      )}

      {/* Header + Create Button */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="grid h-10 w-10 place-items-center rounded-2xl bg-[#0F766E]/10 text-[#0F766E]">
            <FileWarning className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-base font-black text-slate-900">Disciplinary Fine Management</h2>
            <p className="text-xs text-slate-500">Issue standalone fines, track payments, manage withdrawals, and process approved refunds.</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void loadFines(page)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            <RefreshCw className="h-3.5 w-3.5" /> Refresh
          </button>
          {isSchoolAdmin && (
            <button
              type="button"
              onClick={() => setShowCreateForm((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#0F766E] px-4 py-2 text-xs font-bold text-white shadow-xs hover:bg-[#0D655E] cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" /> {showCreateForm ? "Close Form" : "Issue Fine"}
            </button>
          )}
        </div>
      </div>

      {/* Summary KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-2xs">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Total Fines</div>
          <div className="mt-1 text-xl font-black text-slate-900">{summary.totalFines}</div>
        </div>
        <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-2xs">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Total Amount</div>
          <div className="mt-1 text-xl font-black text-slate-900">{fmtUsd(summary.totalFineAmountCents)}</div>
        </div>
        <div className="rounded-2xl border border-teal-200/80 bg-teal-50/40 p-4 shadow-2xs">
          <div className="text-[11px] font-bold uppercase tracking-wider text-[#0F766E]">Collected</div>
          <div className="mt-1 text-xl font-black text-[#0F766E]">{fmtUsd(summary.collectedAmountCents)}</div>
        </div>
        <div className="rounded-2xl border border-rose-200/80 bg-rose-50/40 p-4 shadow-2xs">
          <div className="text-[11px] font-bold uppercase tracking-wider text-rose-700">Outstanding</div>
          <div className="mt-1 text-xl font-black text-rose-700">{fmtUsd(summary.outstandingAmountCents)}</div>
        </div>
        <div className="rounded-2xl border border-slate-200/80 bg-slate-50/70 p-4 shadow-2xs">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Cancelled / Withdrawn</div>
          <div className="mt-1 text-xl font-black text-slate-700">{summary.cancelledFinesCount}</div>
        </div>
        <div className="rounded-2xl border border-violet-200/80 bg-violet-50/40 p-4 shadow-2xs">
          <div className="text-[11px] font-bold uppercase tracking-wider text-violet-700">Refunded</div>
          <div className="mt-1 text-xl font-black text-violet-700">{fmtUsd(summary.refundedAmountCents)}</div>
        </div>
      </div>

      {/* Standalone Fine Creation Form */}
      {showCreateForm && isSchoolAdmin && (
        <form onSubmit={handleCreateFine} className="rounded-3xl border border-teal-200/80 bg-white p-5 shadow-xs space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-black text-slate-900">Issue Standalone Disciplinary Fine</h3>
            <span className="rounded-lg bg-teal-50 px-2.5 py-1 text-[11px] font-bold text-[#0F766E]">School Admin Only</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <label className="text-xs font-bold text-slate-700">
              Academic Year
              <select
                value={createYearId}
                onChange={(e) => {
                  const y = hierarchy.find((item) => item.id === e.target.value);
                  setCreateYearId(e.target.value);
                  const cls = y?.classes[0];
                  setCreateClassId(cls?.id ?? "");
                  setCreateSectionId(cls?.sections[0]?.id ?? "");
                }}
                className="mt-1 h-9 w-full rounded-xl border border-slate-200 px-2.5 text-xs font-semibold"
                required
              >
                {hierarchy.map((y) => (
                  <option key={y.id} value={y.id}>{y.name}</option>
                ))}
              </select>
            </label>

            <label className="text-xs font-bold text-slate-700">
              Class
              <select
                value={createClassId}
                onChange={(e) => {
                  const cls = createYearObj?.classes.find((c) => c.id === e.target.value);
                  setCreateClassId(e.target.value);
                  setCreateSectionId(cls?.sections[0]?.id ?? "");
                }}
                className="mt-1 h-9 w-full rounded-xl border border-slate-200 px-2.5 text-xs font-semibold"
                required
              >
                {(createYearObj?.classes ?? []).map((c) => (
                  <option key={c.id} value={c.id}>{c.label}</option>
                ))}
              </select>
            </label>

            <label className="text-xs font-bold text-slate-700">
              Section
              <select
                value={createSectionId}
                onChange={(e) => setCreateSectionId(e.target.value)}
                className="mt-1 h-9 w-full rounded-xl border border-slate-200 px-2.5 text-xs font-semibold"
                required
              >
                {(createClassObj?.sections ?? []).map((s) => (
                  <option key={s.id} value={s.id}>Section {s.name}</option>
                ))}
              </select>
            </label>

            <label className="text-xs font-bold text-slate-700">
              Student
              <select
                value={createEnrollmentId}
                onChange={(e) => setCreateEnrollmentId(e.target.value)}
                className="mt-1 h-9 w-full rounded-xl border border-slate-200 px-2.5 text-xs font-semibold"
                required
              >
                {sectionStudents.length === 0 ? (
                  <option value="">No active students</option>
                ) : (
                  sectionStudents.map((s) => (
                    <option key={s.enrollmentId} value={s.enrollmentId}>{s.name} ({s.permanentId})</option>
                  ))
                )}
              </select>
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <label className="text-xs font-bold text-slate-700">
              Fine Category
              <select
                value={createCategory}
                onChange={(e) => setCreateCategory(e.target.value)}
                className="mt-1 h-9 w-full rounded-xl border border-slate-200 px-2.5 text-xs font-semibold"
                required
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
                value={createAmountUsd}
                onChange={(e) => setCreateAmountUsd(e.target.value)}
                className="mt-1 h-9 w-full rounded-xl border border-slate-200 px-3 text-xs font-bold"
                required
              />
            </label>

            <label className="text-xs font-bold text-slate-700">
              Incident Date
              <input
                type="date"
                value={createIncidentDate}
                onChange={(e) => setCreateIncidentDate(e.target.value)}
                className="mt-1 h-9 w-full rounded-xl border border-slate-200 px-2.5 text-xs"
              />
            </label>

            <label className="text-xs font-bold text-slate-700">
              Due Date (optional)
              <input
                type="date"
                value={createDueDate}
                onChange={(e) => setCreateDueDate(e.target.value)}
                className="mt-1 h-9 w-full rounded-xl border border-slate-200 px-2.5 text-xs"
              />
            </label>
          </div>

          <label className="block text-xs font-bold text-slate-700">
            Description / Reason {createCategory === "OTHER" ? "(Mandatory, min 5 chars)" : "(Required)"}
            <textarea
              rows={2}
              value={createReason}
              onChange={(e) => setCreateReason(e.target.value)}
              placeholder="Explain the disciplinary violation and fine decision..."
              className="mt-1 w-full rounded-xl border border-slate-200 p-2.5 text-xs font-normal"
              required
              minLength={createCategory === "OTHER" ? 5 : 3}
            />
          </label>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowCreateForm(false)}
              className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-600 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submittingCreate || !createEnrollmentId}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#0F766E] px-4 py-2 text-xs font-bold text-white hover:bg-[#0D655E] disabled:opacity-50 cursor-pointer"
            >
              <AlertTriangle className="h-3.5 w-3.5" />
              {submittingCreate ? "Issuing..." : "Issue Disciplinary Fine"}
            </button>
          </div>
        </form>
      )}

      {/* Search & Filter Bar */}
      <div className="rounded-3xl border border-slate-200/80 bg-white p-4 shadow-2xs space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          <div className="relative">
            <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={searchQ}
              onChange={(e) => setSearchQ(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  setPage(1);
                  void loadFines(1);
                }
              }}
              placeholder="Search student name or ID..."
              className="h-9 w-full rounded-xl border border-slate-200 pl-8 pr-3 text-xs"
            />
          </div>

          <select
            value={filterYearId}
            onChange={(e) => {
              setFilterYearId(e.target.value);
              setFilterClassId("");
              setFilterSectionId("");
              setPage(1);
            }}
            className="h-9 rounded-xl border border-slate-200 px-2.5 text-xs font-semibold"
          >
            <option value="">All Academic Years</option>
            {hierarchy.map((y) => (
              <option key={y.id} value={y.id}>{y.name}</option>
            ))}
          </select>

          <select
            value={filterClassId}
            onChange={(e) => {
              setFilterClassId(e.target.value);
              setFilterSectionId("");
              setPage(1);
            }}
            className="h-9 rounded-xl border border-slate-200 px-2.5 text-xs font-semibold"
          >
            <option value="">All Classes</option>
            {(filterYearObj?.classes ?? []).map((c) => (
              <option key={c.id} value={c.id}>{c.label}</option>
            ))}
          </select>

          <select
            value={filterSectionId}
            onChange={(e) => {
              setFilterSectionId(e.target.value);
              setPage(1);
            }}
            className="h-9 rounded-xl border border-slate-200 px-2.5 text-xs font-semibold"
          >
            <option value="">All Sections</option>
            {(filterClassObj?.sections ?? []).map((s) => (
              <option key={s.id} value={s.id}>Section {s.name}</option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
          <select
            value={filterCategory}
            onChange={(e) => {
              setFilterCategory(e.target.value);
              setPage(1);
            }}
            className="h-9 rounded-xl border border-slate-200 px-2.5 text-xs font-semibold"
          >
            <option value="">All Categories</option>
            {FINE_CATEGORIES.map((c) => (
              <option key={c.value} value={c.value}>{c.label}</option>
            ))}
          </select>

          <select
            value={filterStatus}
            onChange={(e) => {
              setFilterStatus(e.target.value);
              setPage(1);
            }}
            className="h-9 rounded-xl border border-slate-200 px-2.5 text-xs font-semibold"
          >
            <option value="">All Statuses</option>
            <option value="UNPAID">Unpaid</option>
            <option value="PARTIALLY_PAID">Partially Paid</option>
            <option value="PAID">Paid</option>
            <option value="CANCELLED">Cancelled / Withdrawn</option>
            <option value="WAIVED">Waived</option>
          </select>

          <input
            type="date"
            value={fromDate}
            onChange={(e) => {
              setFromDate(e.target.value);
              setPage(1);
            }}
            className="h-9 rounded-xl border border-slate-200 px-2.5 text-xs"
            title="From date"
          />

          <input
            type="date"
            value={toDate}
            onChange={(e) => {
              setToDate(e.target.value);
              setPage(1);
            }}
            className="h-9 rounded-xl border border-slate-200 px-2.5 text-xs"
            title="To date"
          />

          <button
            type="button"
            onClick={() => {
              setPage(1);
              void loadFines(1);
            }}
            className="h-9 rounded-xl bg-slate-900 px-3 text-xs font-bold text-white hover:bg-slate-800 cursor-pointer"
          >
            Apply Search
          </button>
        </div>
      </div>

      {/* Fines Table */}
      <div className="rounded-3xl border border-slate-200/80 bg-white shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-slate-100 bg-slate-50/80 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                <th className="py-3 px-4">Invoice & Student</th>
                <th className="py-3 px-3">Class / Year</th>
                <th className="py-3 px-3">Category & Reason</th>
                <th className="py-3 px-3 text-right">Amount</th>
                <th className="py-3 px-3 text-right">Paid</th>
                <th className="py-3 px-3 text-right">Balance</th>
                <th className="py-3 px-3">Status</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-slate-400">Loading disciplinary fines...</td>
                </tr>
              ) : items.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-slate-400">No disciplinary fines match your filters.</td>
                </tr>
              ) : (
                items.map((item) => (
                  <tr key={item.id} className="hover:bg-slate-50/60 transition">
                    <td className="py-3 px-4">
                      <div className="font-bold text-slate-900">{item.studentName}</div>
                      <div className="text-[11px] text-slate-500">
                        {item.permanentId} · <span className="font-mono">{item.invoiceNumber ?? item.id}</span>
                      </div>
                    </td>
                    <td className="py-3 px-3 text-slate-600">
                      <div>{item.classLabel} · Sec {item.sectionName}</div>
                      <div className="text-[11px] text-slate-400">{item.academicYear}</div>
                    </td>
                    <td className="py-3 px-3">
                      <span className="inline-block rounded-md bg-teal-50 border border-teal-200 px-1.5 py-0.5 text-[10px] font-bold text-[#0F766E]">
                        {item.fineCategoryLabel}
                      </span>
                      {item.conductReport && (
                        <span className="ml-1 inline-block rounded-md bg-indigo-50 border border-indigo-200 px-1.5 py-0.5 text-[10px] font-bold text-indigo-700">
                          {item.conductReport.reportNumber}
                        </span>
                      )}
                      <div className="mt-1 text-[11px] text-slate-600 line-clamp-1 max-w-xs">{item.fineReason || item.title}</div>
                    </td>
                    <td className="py-3 px-3 text-right font-bold text-slate-900">{fmtUsd(item.netAmountCents)}</td>
                    <td className="py-3 px-3 text-right font-bold text-[#0F766E]">{fmtUsd(item.paidCents)}</td>
                    <td className="py-3 px-3 text-right font-bold text-rose-700">{fmtUsd(item.outstandingCents)}</td>
                    <td className="py-3 px-3">
                      <span className={`inline-flex rounded-md border px-2 py-0.5 text-[10px] font-bold ${fineStatusBadge(item.status)}`}>
                        {item.status}
                      </span>
                      {item.refundedCents > 0 && (
                        <div className="mt-0.5 text-[10px] font-bold text-violet-700">Refunded {fmtUsd(item.refundedCents)}</div>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => {
                          setDetailFine(item);
                          setCancelReason("");
                          const refundable = Math.max(item.paidCents - item.refundedCents - item.pendingRefundCents, 0);
                          setRefundAmountUsd(refundable > 0 ? (refundable / 100).toFixed(2) : "");
                          setRefundReason("");
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
                      >
                        <Eye className="h-3 w-3" /> Details
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        <div className="flex items-center justify-between border-t border-slate-100 px-4 py-3 text-xs text-slate-500">
          <span>
            Showing {items.length} of {total} fines
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="rounded-lg border border-slate-200 px-3 py-1 font-semibold disabled:opacity-40 cursor-pointer"
            >
              Prev
            </button>
            <span className="font-bold text-slate-700">
              Page {page} / {totalPages}
            </span>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="rounded-lg border border-slate-200 px-3 py-1 font-semibold disabled:opacity-40 cursor-pointer"
            >
              Next
            </button>
          </div>
        </div>
      </div>

      {/* Fine Refund Approval Queue */}
      {refundQueue.length > 0 && (
        <div className="rounded-3xl border border-violet-200/80 bg-white p-5 space-y-3 shadow-2xs">
          <div className="flex items-center gap-2">
            <RotateCcw className="h-4 w-4 text-violet-700" />
            <h3 className="text-sm font-black text-slate-900">Fine Refund Approval Queue</h3>
          </div>
          <div className="divide-y divide-slate-100">
            {refundQueue.map((r) => {
              const isOwnRequest = r.requestedByUserId === user?.id && user?.role !== "SUPER_ADMIN";
              return (
                <div key={r.id} className="py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
                  <div>
                    <div className="font-bold text-slate-900">
                      {r.studentFee.enrollment.student.firstName} {r.studentFee.enrollment.student.fatherName} ({r.studentFee.invoiceNumber}) —{" "}
                      <span className="text-violet-700">{fmtUsd(r.requestedAmountCents)}</span>
                    </div>
                    <div className="text-[11px] text-slate-500">
                      Reason: {r.reason} · Requested by {r.requestedByRole} · Status:{" "}
                      <span className="font-bold text-slate-700">{r.status}</span>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    {r.status === "REQUESTED" && (
                      <>
                        <button
                          type="button"
                          disabled={isOwnRequest}
                          title={isOwnRequest ? "Separation of duties: initiator cannot approve own request" : "Approve refund"}
                          onClick={() => void handleRefundAction(r.id, "approve")}
                          className="rounded-lg bg-emerald-600 px-3 py-1.5 text-[11px] font-bold text-white disabled:opacity-40 cursor-pointer"
                        >
                          Approve
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleRefundAction(r.id, "reject")}
                          className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-[11px] font-bold text-rose-700 cursor-pointer"
                        >
                          Reject
                        </button>
                      </>
                    )}
                    {r.status === "APPROVED" && (
                      <button
                        type="button"
                        onClick={() => void handleRefundAction(r.id, "complete")}
                        className="rounded-lg bg-violet-700 px-3 py-1.5 text-[11px] font-bold text-white cursor-pointer"
                      >
                        Complete Refund & Post Ledger
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Fine Details Modal */}
      {detailFine && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          onClick={() => setDetailFine(null)}
        >
          <div
            className="w-full max-w-2xl overflow-hidden rounded-3xl border border-slate-200/80 bg-white shadow-2xl max-h-[92vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="flex items-start justify-between gap-3 bg-gradient-to-r from-[#1E3A8A] via-[#1D4ED8] to-[#0F766E] px-6 py-5 text-white shrink-0">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-lg bg-white/15 px-2.5 py-0.5 font-mono text-xs font-bold tracking-wide text-white ring-1 ring-white/25">
                    {detailFine.invoiceNumber}
                  </span>
                  <span className={`inline-flex rounded-full border px-2.5 py-0.5 text-[10px] font-bold shadow-2xs ${fineStatusBadge(detailFine.status)}`}>
                    {detailFine.status}
                  </span>
                </div>
                <h3 className="mt-2 text-xl font-black tracking-tight text-white truncate">
                  {detailFine.studentName}
                </h3>
                <p className="mt-0.5 text-xs text-blue-100">
                  {detailFine.permanentId} · {detailFine.classLabel} Sec {detailFine.sectionName} · {detailFine.academicYear}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDetailFine(null)}
                className="rounded-xl p-1.5 text-blue-100 hover:bg-white/15 hover:text-white transition cursor-pointer"
                aria-label="Close fine details"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="p-6 space-y-5 overflow-y-auto">
              {/* Financial Summary Tiles */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="rounded-2xl border border-slate-200 bg-slate-50/80 p-3.5">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Fine Amount</div>
                  <div className="mt-1 text-xl font-black text-slate-900">{fmtUsd(detailFine.netAmountCents)}</div>
                </div>
                <div className="rounded-2xl border border-emerald-200/80 bg-emerald-50/60 p-3.5">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-700">Paid</div>
                  <div className="mt-1 text-xl font-black text-emerald-700">{fmtUsd(detailFine.paidCents)}</div>
                </div>
                <div className="rounded-2xl border border-rose-200/80 bg-rose-50/60 p-3.5">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-rose-600">Outstanding</div>
                  <div className="mt-1 text-xl font-black text-rose-700">{fmtUsd(detailFine.outstandingCents)}</div>
                </div>
              </div>

              {/* Disciplinary Report & Reason Card */}
              <div className="rounded-2xl border border-slate-200/90 bg-slate-50/50 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/70 pb-2.5">
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] font-black uppercase tracking-wider text-slate-500">
                      Fine &amp; Conduct Report
                    </span>
                    <span className="inline-flex rounded-lg bg-blue-50 border border-blue-200/80 px-2.5 py-0.5 text-[11px] font-bold text-blue-800">
                      {detailFine.fineCategoryLabel}
                    </span>
                  </div>
                  {detailFine.fineIncidentDate && (
                    <span className="text-xs font-medium text-slate-500">
                      Incident Date:{" "}
                      <strong className="text-slate-800">
                        {new Date(detailFine.fineIncidentDate).toLocaleDateString()}
                      </strong>
                    </span>
                  )}
                </div>

                <div className="rounded-xl border border-slate-200/80 bg-white p-3.5">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                    Official Reason / Description
                  </div>
                  <p className="text-sm leading-relaxed text-slate-800 whitespace-pre-line">
                    {detailFine.fineReason || detailFine.title}
                  </p>
                </div>

                {detailFine.conductReport && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-indigo-200/80 bg-indigo-50/70 px-3.5 py-2.5 text-xs">
                    <div className="flex items-center gap-2 font-bold text-indigo-800">
                      <ShieldCheck className="h-4 w-4 text-indigo-600 shrink-0" />
                      <span>Linked Conduct Report:</span>
                      <span className="font-mono rounded-md bg-white px-2 py-0.5 border border-indigo-200 text-indigo-700">
                        {detailFine.conductReport.reportNumber}
                      </span>
                    </div>
                    <span className="rounded-full bg-indigo-100 px-2.5 py-0.5 text-[11px] font-semibold text-indigo-800">
                      {detailFine.conductReport.category.replace(/_/g, " ")}
                    </span>
                  </div>
                )}

                {detailFine.cancelledAt && (
                  <div className="rounded-xl border border-rose-200 bg-rose-50/70 p-3 text-xs text-rose-900">
                    <div className="font-bold">
                      Cancelled / Withdrawn on {new Date(detailFine.cancelledAt).toLocaleDateString()}
                    </div>
                    <div className="mt-0.5 text-rose-700">Reason: {detailFine.cancelReason}</div>
                  </div>
                )}
              </div>

              {/* Payment History & Receipts */}
              <div className="space-y-2">
                <h4 className="text-xs font-black uppercase tracking-wider text-slate-500">
                  Payment History &amp; Receipts
                </h4>
                {detailFine.payments.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50/50 p-4 text-center text-xs text-slate-400">
                    No payments recorded for this fine yet.
                  </div>
                ) : (
                  <div className="divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-white overflow-hidden">
                    {detailFine.payments.map((p) => (
                      <div key={p.id} className="flex items-center justify-between px-4 py-2.5 text-xs">
                        <div className="flex items-center gap-2.5">
                          <Receipt className="h-4 w-4 text-[#0F766E]" />
                          <span className="font-mono font-bold text-slate-800">{p.receiptNumber}</span>
                          <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                            {p.paymentMethod}
                          </span>
                        </div>
                        <div className="font-bold text-slate-900">
                          {fmtUsd(p.amountCents)} {p.voidedAt && <span className="text-rose-600">(Voided)</span>}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

            {/* Cancel / Withdraw Action */}
            {isSchoolAdmin && detailFine.status !== "CANCELLED" && detailFine.status !== "WAIVED" && (
              <div className="rounded-2xl border border-rose-200 bg-rose-50/40 p-4 space-y-2.5">
                <div className="flex items-center gap-1.5 text-xs font-black text-rose-800">
                  <Ban className="h-4 w-4" /> Cancel / Withdraw Fine
                </div>
                <p className="text-[11px] text-slate-600">
                  Cancels any unpaid balance. Any amount already paid ({fmtUsd(detailFine.paidCents)}) becomes eligible for a formal refund request.
                </p>
                <div className="flex gap-2">
                  <input
                    value={cancelReason}
                    onChange={(e) => setCancelReason(e.target.value)}
                    placeholder="Mandatory cancellation reason (min 5 chars)..."
                    className="h-9 flex-1 rounded-xl border border-rose-200 bg-white px-3 text-xs"
                  />
                  <button
                    type="button"
                    disabled={cancelling || cancelReason.trim().length < 5}
                    onClick={() => void handleCancelFine()}
                    className="rounded-xl bg-rose-600 px-4 py-2 text-xs font-bold text-white disabled:opacity-40 cursor-pointer"
                  >
                    {cancelling ? "Cancelling..." : "Withdraw Fine"}
                  </button>
                </div>
              </div>
            )}

            {/* Request Refund Action (for Cancelled & Paid/Partially Paid Fines) */}
            {detailFine.status === "CANCELLED" && detailFine.paidCents - detailFine.refundedCents - detailFine.pendingRefundCents > 0 && (
              <form onSubmit={handleRequestRefund} className="rounded-2xl border border-violet-200 bg-violet-50/40 p-4 space-y-2.5">
                <div className="flex items-center gap-1.5 text-xs font-black text-violet-800">
                  <RotateCcw className="h-4 w-4" /> Request Refund for Paid Amount
                </div>
                <p className="text-[11px] text-slate-600">
                  Remaining refundable: {fmtUsd(detailFine.paidCents - detailFine.refundedCents - detailFine.pendingRefundCents)}. Requires approval by a different authorized user.
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <input
                    type="number"
                    min="0.01"
                    step="0.01"
                    max={((detailFine.paidCents - detailFine.refundedCents - detailFine.pendingRefundCents) / 100).toFixed(2)}
                    value={refundAmountUsd}
                    onChange={(e) => setRefundAmountUsd(e.target.value)}
                    placeholder="Refund USD"
                    className="h-9 rounded-xl border border-violet-200 bg-white px-3 text-xs font-bold"
                    required
                  />
                  <input
                    value={refundReason}
                    onChange={(e) => setRefundReason(e.target.value)}
                    placeholder="Refund reason (min 5 chars)..."
                    className="sm:col-span-2 h-9 rounded-xl border border-violet-200 bg-white px-3 text-xs"
                    required
                    minLength={5}
                  />
                </div>
                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={requestingRefund}
                    className="rounded-xl bg-violet-700 px-4 py-2 text-xs font-bold text-white disabled:opacity-40 cursor-pointer"
                  >
                    {requestingRefund ? "Submitting..." : "Submit Refund Request"}
                  </button>
                </div>
              </form>
            )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
