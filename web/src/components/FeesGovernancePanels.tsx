import React, { useEffect, useState } from "react";
import {
  AlertCircle,
  BookOpen,
  CheckCircle2,
  FileCheck2,
  Play,
  RefreshCw,
  Scale,
  ShieldAlert,
  Sparkles,
  XCircle,
} from "lucide-react";
import { api, type SessionUser } from "../lib/api";

type ApprovalItem = {
  id: string;
  studentId: string;
  enrollmentId: string;
  studentFeeId: string | null;
  requestType: string;
  status: string;
  requestedAmountCents: number | null;
  requestedPercent: number | null;
  reason: string;
  expiresAt: string | null;
  createdAt: string;
  studentFee?: {
    id: string;
    invoiceNumber: string | null;
    title: string;
    amountCents: number;
    status: string;
  } | null;
  student?: {
    id: string;
    name: string;
    permanentId: string;
  } | null;
  school?: {
    id: string;
    name: string;
    code: string;
  } | null;
};

type TrialBalanceResponse = {
  schoolId: string | null;
  totalDebitCents: number;
  totalCreditCents: number;
  isBalanced: boolean;
  rows: Array<{
    accountId: string;
    code: string;
    name: string;
    type: string;
    debitCents: number;
    creditCents: number;
    netCents: number;
  }>;
};

type JournalEntryRow = {
  id: string;
  entryNumber: string;
  sourceType: string;
  description: string;
  status: string;
  postedAt: string;
  lines: Array<{
    id: string;
    debitCents: number;
    creditCents: number;
    account: { code: string; name: string };
  }>;
};

type ReconciliationBatchRow = {
  id: string;
  periodStart: string;
  periodEnd: string;
  paymentMethod: string | null;
  systemTotalCents: number;
  claimedTotalCents: number;
  varianceCents: number;
  status: string;
  createdAt: string;
};

function fmtUsd(cents: number | null | undefined) {
  return `$${((cents ?? 0) / 100).toFixed(2)}`;
}

export function FeeApprovalsPanel({ currentUser }: { currentUser: SessionUser | null }) {
  const [items, setItems] = useState<ApprovalItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [overrideOpen, setOverrideOpen] = useState(false);
  const [overrideFeeId, setOverrideFeeId] = useState("");
  const [overrideType, setOverrideType] = useState("EMERGENCY_DISCOUNT");
  const [overrideAmountUsd, setOverrideAmountUsd] = useState("10");
  const [overrideReason, setOverrideReason] = useState("");
  const [expiryModalItem, setExpiryModalItem] = useState<ApprovalItem | null>(null);
  const [expiryDateInput, setExpiryDateInput] = useState("2027-06-30");
  const [expiryNote, setExpiryNote] = useState("");
  const [rejectModalItem, setRejectModalItem] = useState<ApprovalItem | null>(null);
  const [rejectReasonInput, setRejectReasonInput] = useState("");
  const [submittingDecision, setSubmittingDecision] = useState(false);

  async function load() {
    setLoading(true);
    try {
      const data = await api<ApprovalItem[]>("/api/v1/fee-approvals");
      setItems(data);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Failed to load approval requests.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function executeAdvance(item: ApprovalItem, expiresAt?: string, note?: string) {
    setError("");
    setMessage("");
    setSubmittingDecision(true);
    try {
      await api(`/api/v1/fee-approvals/${item.id}/advance`, {
        method: "POST",
        body: JSON.stringify({ expiresAt, note: note?.trim() || undefined }),
      });
      setMessage(`Approved / advanced ${item.requestType.replace(/_/g, " ")} request.`);
      setExpiryModalItem(null);
      setExpiryNote("");
      await load();
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Could not advance approval.");
    } finally {
      setSubmittingDecision(false);
    }
  }

  async function handleAdvance(item: ApprovalItem) {
    setError("");
    setMessage("");
    if (item.requestType === "FREE_EDUCATION" && item.status === "PENDING_SUPER_ADMIN" && !item.expiresAt) {
      setExpiryDateInput("2027-06-30");
      setExpiryNote("");
      setExpiryModalItem(item);
      return;
    }
    await executeAdvance(item);
  }

  async function handleConfirmExpiryModal(e: React.FormEvent) {
    e.preventDefault();
    if (!expiryModalItem || !expiryDateInput) return;
    await executeAdvance(expiryModalItem, new Date(expiryDateInput).toISOString(), expiryNote);
  }

  function handleReject(item: ApprovalItem) {
    setError("");
    setMessage("");
    setRejectReasonInput("");
    setRejectModalItem(item);
  }

  async function handleConfirmReject(e: React.FormEvent) {
    e.preventDefault();
    if (!rejectModalItem || rejectReasonInput.trim().length < 3) return;
    setError("");
    setSubmittingDecision(true);
    try {
      await api(`/api/v1/fee-approvals/${rejectModalItem.id}/reject`, {
        method: "POST",
        body: JSON.stringify({ reason: rejectReasonInput.trim() }),
      });
      setMessage("Request rejected.");
      setRejectModalItem(null);
      setRejectReasonInput("");
      await load();
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Could not reject request.");
    } finally {
      setSubmittingDecision(false);
    }
  }

  async function submitEmergencyOverride(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setMessage("");
    try {
      await api("/api/v1/fee-overrides/emergency", {
        method: "POST",
        body: JSON.stringify({
          studentFeeId: overrideFeeId.trim(),
          overrideType,
          amountCents: Math.round(Number(overrideAmountUsd) * 100),
          reason: overrideReason.trim(),
        }),
      });
      setMessage("Super Admin emergency override applied and posted to ledger.");
      setOverrideOpen(false);
      setOverrideFeeId("");
      setOverrideReason("");
      await load();
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Emergency override failed.");
    }
  }

  const isSuperAdmin = currentUser?.role === "SUPER_ADMIN";

  return (
    <div className="space-y-5">
      <div className="rounded-3xl border border-slate-200/80 bg-white p-6 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-teal-50 px-3 py-1 text-xs font-bold text-[#0F766E]">
            <ShieldAlert className="h-3.5 w-3.5" />
            Multi-Stage Fee Governance
          </span>
          <h2 className="mt-2 text-xl font-black text-slate-900">Discounts, Waivers &amp; Free Education Approvals</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Enforces School Admin → Central Accountant → Super Admin approval chains before any balance changes.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void load()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </button>
          {isSuperAdmin && (
            <button
              type="button"
              onClick={() => setOverrideOpen((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-amber-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-amber-500 shadow-xs"
            >
              <Sparkles className="h-3.5 w-3.5" />
              Emergency Override
            </button>
          )}
        </div>
      </div>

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

      {isSuperAdmin && overrideOpen && (
        <form onSubmit={submitEmergencyOverride} className="rounded-3xl border border-amber-200 bg-amber-50/40 p-5 space-y-3">
          <h3 className="text-sm font-bold text-amber-950">Super Admin Emergency Fee Override (Audited)</h3>
          <div className="grid gap-3 sm:grid-cols-3">
            <input
              value={overrideFeeId}
              onChange={(e) => setOverrideFeeId(e.target.value)}
              placeholder="Target StudentFee ID"
              className="h-10 rounded-xl border border-amber-200 bg-white px-3 text-xs"
              required
            />
            <select
              value={overrideType}
              onChange={(e) => setOverrideType(e.target.value)}
              className="h-10 rounded-xl border border-amber-200 bg-white px-3 text-xs"
            >
              <option value="EMERGENCY_DISCOUNT">Emergency Discount</option>
              <option value="EMERGENCY_WAIVER">Emergency Waiver</option>
              <option value="EMERGENCY_FREE_EDUCATION">Emergency Free Education</option>
            </select>
            <input
              type="number"
              min="1"
              step="0.01"
              value={overrideAmountUsd}
              onChange={(e) => setOverrideAmountUsd(e.target.value)}
              placeholder="Amount (USD)"
              className="h-10 rounded-xl border border-amber-200 bg-white px-3 text-xs"
              required
            />
          </div>
          <input
            value={overrideReason}
            onChange={(e) => setOverrideReason(e.target.value)}
            placeholder="Mandatory emergency reason (min 5 chars)"
            className="h-10 w-full rounded-xl border border-amber-200 bg-white px-3 text-xs"
            required
          />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setOverrideOpen(false)} className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold">
              Cancel
            </button>
            <button type="submit" className="rounded-xl bg-amber-600 px-4 py-2 text-xs font-bold text-white hover:bg-amber-500">
              Apply Audited Override
            </button>
          </div>
        </form>
      )}

      <div className="rounded-3xl border border-slate-200/80 bg-white shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50/80 text-[11px] font-bold uppercase tracking-wider text-slate-500 border-b border-slate-100">
              <tr>
                <th className="px-4 py-3">Student &amp; Branch</th>
                <th className="px-4 py-3">Type</th>
                <th className="px-4 py-3">Invoice</th>
                <th className="px-4 py-3">Requested</th>
                <th className="px-4 py-3">Reason</th>
                <th className="px-4 py-3">Stage Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={7} className="p-8 text-center text-slate-400">Loading approval queue...</td>
                </tr>
              ) : items.length === 0 ? (
                <tr>
                  <td colSpan={7} className="p-8 text-center text-slate-400">No approval requests found.</td>
                </tr>
              ) : (
                items.map((item) => {
                  const isPending = item.status.startsWith("PENDING_");
                  return (
                    <tr key={item.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <div className="font-bold text-slate-900">{item.student?.name || "Student"}</div>
                        <div className="text-[11px] text-slate-500 font-mono">
                          {item.student?.permanentId || item.studentId}
                          {item.school ? ` · ${item.school.name}` : ""}
                        </div>
                      </td>
                      <td className="px-4 py-3 font-bold text-slate-800">{item.requestType.replace(/_/g, " ")}</td>
                      <td className="px-4 py-3 text-slate-600">{item.studentFee?.invoiceNumber || "Ongoing Arrangement"}</td>
                      <td className="px-4 py-3 font-semibold text-slate-900">
                        {item.requestedAmountCents ? fmtUsd(item.requestedAmountCents) : item.requestedPercent ? `${item.requestedPercent}%` : "Full"}
                      </td>
                      <td className="px-4 py-3 text-slate-600 max-w-xs truncate">{item.reason}</td>
                      <td className="px-4 py-3">
                        <span className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                          item.status === "APPROVED"
                            ? "bg-emerald-50 text-emerald-700"
                            : item.status === "REJECTED"
                            ? "bg-rose-50 text-rose-700"
                            : "bg-amber-50 text-amber-700"
                        }`}>
                          {item.status.replace(/_/g, " ")}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right space-x-1.5">
                        {isPending && (
                          <>
                            <button
                              type="button"
                              onClick={() => void handleAdvance(item)}
                              className="inline-flex items-center gap-1 rounded-lg bg-[#0F766E] px-2.5 py-1 text-[11px] font-bold text-white hover:bg-teal-700"
                            >
                              <CheckCircle2 className="h-3 w-3" />
                              Approve / Advance
                            </button>
                            <button
                              type="button"
                              onClick={() => handleReject(item)}
                              className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-[11px] font-bold text-rose-700 hover:bg-rose-100"
                            >
                              <XCircle className="h-3 w-3" />
                              Reject
                            </button>
                          </>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Free Education Expiry Modal */}
      {expiryModalItem && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setExpiryModalItem(null)}
        >
          <form
            onSubmit={handleConfirmExpiryModal}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md overflow-hidden rounded-3xl border border-slate-200/80 bg-white shadow-2xl"
          >
            <div className="bg-gradient-to-r from-[#1E3A8A] via-[#1D4ED8] to-[#0F766E] px-6 py-4 text-white">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider">
                  <ShieldAlert className="h-3 w-3" />
                  Final Approval
                </span>
                <button
                  type="button"
                  onClick={() => setExpiryModalItem(null)}
                  className="rounded-lg p-1 text-blue-100 hover:bg-white/15 hover:text-white cursor-pointer"
                >
                  <XCircle className="h-4 w-4" />
                </button>
              </div>
              <h3 className="mt-2 text-lg font-black tracking-tight">Approve Free Education</h3>
              <p className="text-xs text-blue-100 mt-0.5">
                Set the validity end date for this student’s Free Education arrangement.
              </p>
            </div>

            <div className="p-6 space-y-4">
              <div className="rounded-2xl border border-slate-200 bg-slate-50/80 p-3.5 text-xs space-y-1">
                <div className="font-bold text-slate-900">
                  {expiryModalItem.studentFee?.invoiceNumber
                    ? `Invoice ${expiryModalItem.studentFee.invoiceNumber} — ${expiryModalItem.studentFee.title}`
                    : "Ongoing Free Education Arrangement"}
                </div>
                <div className="text-slate-600">Reason: {expiryModalItem.reason}</div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Free Education Expiry Date *
                </label>
                <input
                  type="date"
                  required
                  value={expiryDateInput}
                  onChange={(e) => setExpiryDateInput(e.target.value)}
                  className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50/60 px-3 text-sm font-semibold text-slate-900 outline-none focus:border-blue-500 focus:bg-white"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Approval Note (Optional)
                </label>
                <input
                  type="text"
                  value={expiryNote}
                  onChange={(e) => setExpiryNote(e.target.value)}
                  placeholder="Optional note for audit trail..."
                  className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50/60 px-3 text-xs text-slate-900 outline-none focus:border-blue-500 focus:bg-white"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setExpiryModalItem(null)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submittingDecision || !expiryDateInput}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#0F766E] px-4 py-2 text-xs font-bold text-white hover:bg-teal-700 disabled:opacity-50 cursor-pointer"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  {submittingDecision ? "Approving..." : "Confirm & Approve"}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Reject Request Modal */}
      {rejectModalItem && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setRejectModalItem(null)}
        >
          <form
            onSubmit={handleConfirmReject}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md overflow-hidden rounded-3xl border border-slate-200/80 bg-white shadow-2xl"
          >
            <div className="bg-gradient-to-r from-rose-700 to-rose-600 px-6 py-4 text-white">
              <h3 className="text-lg font-black tracking-tight">Reject Approval Request</h3>
              <p className="text-xs text-rose-100 mt-0.5">
                Provide a clear reason for rejecting this {rejectModalItem.requestType.replace(/_/g, " ").toLowerCase()} request.
              </p>
            </div>
            <div className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Rejection Reason * (min 3 chars)
                </label>
                <textarea
                  rows={3}
                  required
                  minLength={3}
                  value={rejectReasonInput}
                  onChange={(e) => setRejectReasonInput(e.target.value)}
                  placeholder="Enter rejection reason..."
                  className="w-full rounded-xl border border-slate-200 bg-slate-50/60 p-3 text-xs text-slate-900 outline-none focus:border-rose-500 focus:bg-white"
                />
              </div>
              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setRejectModalItem(null)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submittingDecision || rejectReasonInput.trim().length < 3}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2 text-xs font-bold text-white hover:bg-rose-500 disabled:opacity-50 cursor-pointer"
                >
                  <XCircle className="h-3.5 w-3.5" />
                  {submittingDecision ? "Rejecting..." : "Confirm Reject"}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

export function FeeLedgerReconciliationPanel({ currentUser }: { currentUser: SessionUser | null }) {
  const [trial, setTrial] = useState<TrialBalanceResponse | null>(null);
  const [entries, setEntries] = useState<JournalEntryRow[]>([]);
  const [batches, setBatches] = useState<ReconciliationBatchRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [runningBilling, setRunningBilling] = useState(false);
  const [csvOpen, setCsvOpen] = useState(false);
  const [csvStart, setCsvStart] = useState("2026-01-01");
  const [csvEnd, setCsvEnd] = useState("2026-12-31");
  const [csvMethod, setCsvMethod] = useState("ZAAD");
  const [csvText, setCsvText] = useState("");
  const [importingCsv, setImportingCsv] = useState(false);
  const [entryFilter, setEntryFilter] = useState<"ALL" | "PAYMENT" | "INVOICE" | "REVERSAL" | "APPROVAL">("ALL");
  const [entrySearch, setEntrySearch] = useState("");

  async function handleImportCsv(e: React.FormEvent) {
    e.preventDefault();
    const lines = csvText.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    const rows = lines
      .map((line) => {
        const [ref, amt] = line.split(",").map((s) => s?.trim() ?? "");
        const cents = Math.round(Number(amt) * 100);
        return ref && cents > 0 ? { externalRef: ref, amountCents: cents } : null;
      })
      .filter((r): r is { externalRef: string; amountCents: number } => Boolean(r));
    if (!rows.length) {
      setError("Enter at least one valid CSV line: reference,amountUsd (e.g. ZAAD-1001,25.00)");
      return;
    }
    setImportingCsv(true);
    setError("");
    setMessage("");
    try {
      const batch = await api<{ status: string; varianceCents: number }>("/api/v1/reconciliation/batches/import", {
        method: "POST",
        body: JSON.stringify({
          periodStart: csvStart,
          periodEnd: csvEnd,
          paymentMethod: csvMethod || null,
          rows,
        }),
      });
      setMessage(`Statement imported (${batch.status}), variance ${fmtUsd(batch.varianceCents)}.`);
      setCsvOpen(false);
      setCsvText("");
      await load();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "CSV import failed.");
    } finally {
      setImportingCsv(false);
    }
  }

  async function load() {
    setLoading(true);
    try {
      const [tb, je, rb] = await Promise.all([
        api<TrialBalanceResponse>("/api/v1/ledger/trial-balance"),
        api<JournalEntryRow[]>("/api/v1/ledger/entries?limit=30"),
        api<ReconciliationBatchRow[]>("/api/v1/reconciliation/batches"),
      ]);
      setTrial(tb);
      setEntries(je);
      setBatches(rb);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Failed to load ledger & reconciliation.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function runCatchUpBilling() {
    setRunningBilling(true);
    setError("");
    setMessage("");
    try {
      const res = await api<{ runs: Array<{ invoicesCreated: number; billingMonth: string }> }>("/api/v1/fees/billing/run", {
        method: "POST",
        body: JSON.stringify({ catchUp: true, includeAnnualExam: true }),
      });
      const totalCreated = res.runs.reduce((s, r) => s + r.invoicesCreated, 0);
      setMessage(`Automatic catch-up billing completed: ${totalCreated} invoice(s) generated.`);
      await load();
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Billing run failed.");
    } finally {
      setRunningBilling(false);
    }
  }

  const canRunBilling = currentUser?.role === "SCHOOL_ADMIN" || currentUser?.role === "SUPER_ADMIN";

  const filteredEntries = entries.filter((je) => {
    if (entryFilter === "PAYMENT" && je.sourceType !== "PAYMENT") return false;
    if (entryFilter === "INVOICE" && je.sourceType !== "INVOICE") return false;
    if (entryFilter === "REVERSAL" && !je.sourceType.includes("REVERSAL")) return false;
    if (entryFilter === "APPROVAL" && !je.sourceType.includes("APPROVAL") && !je.sourceType.includes("OVERRIDE")) return false;
    const q = entrySearch.trim().toLowerCase();
    if (!q) return true;
    return (
      je.entryNumber.toLowerCase().includes(q) ||
      je.description.toLowerCase().includes(q) ||
      je.sourceType.toLowerCase().includes(q)
    );
  });

  function formatSourceBadge(sourceType: string) {
    if (sourceType === "PAYMENT") return { label: "Payment Received", cls: "bg-emerald-50 text-emerald-700 border-emerald-200" };
    if (sourceType === "INVOICE") return { label: "Bill / Fine Issued", cls: "bg-blue-50 text-blue-700 border-blue-200" };
    if (sourceType.includes("REVERSAL")) return { label: "Payment Reversal", cls: "bg-rose-50 text-rose-700 border-rose-200" };
    if (sourceType.includes("APPROVAL") || sourceType.includes("OVERRIDE")) {
      return { label: "Waiver / Discount", cls: "bg-amber-50 text-amber-800 border-amber-200" };
    }
    return { label: sourceType.replace(/_/g, " "), cls: "bg-slate-100 text-slate-700 border-slate-200" };
  }

  return (
    <div className="space-y-6">
      <div className="rounded-3xl border border-slate-200/80 bg-gradient-to-r from-white via-teal-50/20 to-blue-50/30 p-6 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-teal-50 border border-teal-200/80 px-3 py-1 text-xs font-bold text-[#0F766E]">
            <BookOpen className="h-3.5 w-3.5" />
            Double-Entry Accounting &amp; Reconciliation
          </span>
          <h2 className="mt-2 text-xl font-black text-slate-900">General Ledger &amp; Financial Audit</h2>
          <p className="text-xs text-slate-600 mt-0.5 max-w-2xl">
            Every student bill, payment, reversal, and waiver is permanently recorded here so your books always stay balanced.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {canRunBilling && (
            <button
              type="button"
              onClick={() => void runCatchUpBilling()}
              disabled={runningBilling}
              title="Generates any missing monthly invoices for enrolled students"
              className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-blue-500 shadow-xs cursor-pointer disabled:opacity-60"
            >
              <Play className="h-3.5 w-3.5" />
              {runningBilling ? "Running Billing..." : "Run Monthly Catch-Up Billing"}
            </button>
          )}
          <button
            type="button"
            onClick={() => void load()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </button>
        </div>
      </div>

      {message && (
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-3.5 text-xs font-semibold text-emerald-800">{message}</div>
      )}
      {error && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-3.5 text-xs font-semibold text-rose-700">{error}</div>
      )}

      {trial && (
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs">
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Total Debits (Posted)</p>
              <p className="mt-1 text-2xl font-black text-slate-900">{fmtUsd(trial.totalDebitCents)}</p>
              <p className="mt-1 text-[11px] text-slate-500">Sum of all debit entries recorded</p>
            </div>
            <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs">
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Total Credits (Posted)</p>
              <p className="mt-1 text-2xl font-black text-slate-900">{fmtUsd(trial.totalCreditCents)}</p>
              <p className="mt-1 text-[11px] text-slate-500">Sum of all credit entries recorded</p>
            </div>
            <div
              className={`rounded-2xl border p-4 flex items-center justify-between shadow-2xs ${
                trial.isBalanced
                  ? "border-emerald-200 bg-gradient-to-br from-emerald-50/70 to-teal-50/40"
                  : "border-rose-200 bg-rose-50/60"
              }`}
            >
              <div>
                <p className={`text-[11px] font-bold uppercase tracking-wider ${trial.isBalanced ? "text-[#0F766E]" : "text-rose-700"}`}>
                  Ledger Integrity
                </p>
                <p className={`mt-1 text-lg font-black ${trial.isBalanced ? "text-[#0F766E]" : "text-rose-700"}`}>
                  {trial.isBalanced ? "BALANCED (D = C)" : "OUT OF BALANCE"}
                </p>
                <p className="mt-0.5 text-[11px] text-slate-600">
                  {trial.isBalanced ? "Accounts match with zero discrepancy" : "Requires accounting review"}
                </p>
              </div>
              <Scale className={`h-8 w-8 ${trial.isBalanced ? "text-[#0F766E]" : "text-rose-600"}`} />
            </div>
          </div>

          {/* Account Balances Breakdown */}
          {trial.rows && trial.rows.length > 0 && (
            <div className="rounded-3xl border border-slate-200/80 bg-white p-5 shadow-2xs space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900">Account Balances Summary</h3>
                <span className="text-[11px] text-slate-400">Net balance per ledger account</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                {trial.rows.map((acc) => (
                  <div key={acc.accountId} className="rounded-2xl border border-slate-200/80 bg-slate-50/60 p-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[10px] font-bold rounded bg-white px-2 py-0.5 border border-slate-200 text-slate-600">
                        {acc.code}
                      </span>
                      <span className="text-[10px] font-bold uppercase text-slate-400">{acc.type}</span>
                    </div>
                    <div className="mt-2 text-xs font-bold text-slate-800 truncate">{acc.name}</div>
                    <div className="mt-1 text-base font-black text-slate-950">{fmtUsd(Math.abs(acc.netCents))}</div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      <div className="rounded-3xl border border-slate-200/80 bg-white shadow-xs overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900">Recent Journal Entries (Immutable)</h3>
            <p className="text-[11px] text-slate-500">Showing {filteredEntries.length} of {entries.length} recent entries</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-xl bg-slate-100 p-1 text-[11px] font-bold">
              {(
                [
                  ["ALL", "All"],
                  ["PAYMENT", "Payments"],
                  ["INVOICE", "Bills / Fines"],
                  ["REVERSAL", "Reversals"],
                  ["APPROVAL", "Waivers"],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setEntryFilter(key)}
                  className={`rounded-lg px-2.5 py-1 transition cursor-pointer ${
                    entryFilter === key ? "bg-white text-slate-900 shadow-2xs" : "text-slate-500 hover:text-slate-800"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            <input
              value={entrySearch}
              onChange={(e) => setEntrySearch(e.target.value)}
              placeholder="Search entry # or description..."
              className="h-8 rounded-xl border border-slate-200 bg-slate-50/70 px-3 text-xs outline-none focus:border-blue-500 focus:bg-white"
            />
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-[11px] font-bold uppercase text-slate-500 border-b border-slate-100">
              <tr>
                <th className="px-4 py-2.5">Entry # &amp; Date</th>
                <th className="px-4 py-2.5">Activity Type</th>
                <th className="px-4 py-2.5">Description</th>
                <th className="px-4 py-2.5">Accounting Lines</th>
                <th className="px-4 py-2.5">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr><td colSpan={5} className="p-6 text-center text-slate-400">Loading ledger...</td></tr>
              ) : filteredEntries.length === 0 ? (
                <tr><td colSpan={5} className="p-6 text-center text-slate-400">No matching journal entries found.</td></tr>
              ) : (
                filteredEntries.map((je) => {
                  const badge = formatSourceBadge(je.sourceType);
                  return (
                    <tr key={je.id} className="hover:bg-slate-50/60 align-top">
                      <td className="px-4 py-3 whitespace-nowrap">
                        <div className="font-mono font-bold text-slate-800">{je.entryNumber}</div>
                        <div className="text-[10px] text-slate-400 mt-0.5">
                          {new Date(je.postedAt).toLocaleString()}
                        </div>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span className={`inline-flex rounded-full border px-2.5 py-0.5 text-[10px] font-bold ${badge.cls}`}>
                          {badge.label}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-slate-700 max-w-xs">{je.description}</td>
                      <td className="px-4 py-3 space-y-1">
                        {je.lines.map((l) => (
                          <div key={l.id} className="flex items-center justify-between gap-3 rounded-lg bg-slate-50/80 px-2.5 py-1 text-[11px] border border-slate-100">
                            <span className="text-slate-600 truncate">
                              <span className="font-mono font-semibold text-slate-700">{l.account.code}</span> {l.account.name}
                            </span>
                            {l.debitCents > 0 ? (
                              <span className="text-emerald-700 font-bold shrink-0">Dr {fmtUsd(l.debitCents)}</span>
                            ) : (
                              <span className="text-blue-700 font-bold shrink-0">Cr {fmtUsd(l.creditCents)}</span>
                            )}
                          </div>
                        ))}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${je.status === "REVERSED" ? "bg-rose-50 text-rose-700" : "bg-emerald-50 text-emerald-700"}`}>
                          {je.status}
                        </span>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      <div className="rounded-3xl border border-slate-200/80 bg-white shadow-xs overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <FileCheck2 className="h-4 w-4 text-[#0F766E]" />
            <h3 className="text-sm font-bold text-slate-900">Reconciliation Batches</h3>
          </div>
          <button
            type="button"
            onClick={() => setCsvOpen((v) => !v)}
            className="rounded-xl bg-[#0F766E] px-3 py-1.5 text-xs font-bold text-white hover:bg-teal-700"
          >
            {csvOpen ? "Close Import" : "Import Statement CSV"}
          </button>
        </div>
        {csvOpen && (
          <form onSubmit={handleImportCsv} className="p-4 bg-slate-50 border-b border-slate-100 space-y-2.5 text-xs">
            <div className="grid sm:grid-cols-3 gap-2">
              <input type="date" value={csvStart} onChange={(e) => setCsvStart(e.target.value)} className="h-9 rounded-lg border border-slate-200 bg-white px-2.5" required />
              <input type="date" value={csvEnd} onChange={(e) => setCsvEnd(e.target.value)} className="h-9 rounded-lg border border-slate-200 bg-white px-2.5" required />
              <select value={csvMethod} onChange={(e) => setCsvMethod(e.target.value)} className="h-9 rounded-lg border border-slate-200 bg-white px-2.5">
                <option value="ZAAD">ZAAD</option>
                <option value="EDAHAB">E-Dahab</option>
                <option value="SAHAL">SAHAL</option>
                <option value="BANK_TRANSFER">Bank Transfer</option>
                <option value="">ALL METHODS</option>
              </select>
            </div>
            <textarea
              rows={3}
              value={csvText}
              onChange={(e) => setCsvText(e.target.value)}
              placeholder="Paste CSV lines: transactionRef,amountUsd (e.g. ZAAD-12345,50.00)"
              className="w-full rounded-lg border border-slate-200 bg-white p-2.5 font-mono"
              required
            />
            <button type="submit" disabled={importingCsv} className="rounded-lg bg-blue-600 px-4 py-1.5 font-bold text-white">
              {importingCsv ? "Matching..." : "Run Statement Match"}
            </button>
          </form>
        )}
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-[11px] font-bold uppercase text-slate-500 border-b border-slate-100">
              <tr>
                <th className="px-4 py-2.5">Period</th>
                <th className="px-4 py-2.5">Method</th>
                <th className="px-4 py-2.5">System Total</th>
                <th className="px-4 py-2.5">Claimed Total</th>
                <th className="px-4 py-2.5">Variance</th>
                <th className="px-4 py-2.5">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {batches.length === 0 ? (
                <tr><td colSpan={6} className="p-6 text-center text-slate-400">No reconciliation batches submitted yet.</td></tr>
              ) : (
                batches.map((b) => (
                  <tr key={b.id}>
                    <td className="px-4 py-2.5 text-slate-700">
                      {new Date(b.periodStart).toLocaleDateString()} – {new Date(b.periodEnd).toLocaleDateString()}
                    </td>
                    <td className="px-4 py-2.5 font-semibold">{b.paymentMethod || "ALL"}</td>
                    <td className="px-4 py-2.5 font-bold">{fmtUsd(b.systemTotalCents)}</td>
                    <td className="px-4 py-2.5 font-bold">{fmtUsd(b.claimedTotalCents)}</td>
                    <td className={`px-4 py-2.5 font-bold ${b.varianceCents === 0 ? "text-emerald-700" : "text-rose-600"}`}>
                      {fmtUsd(b.varianceCents)}
                    </td>
                    <td className="px-4 py-2.5">
                      <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[10px] font-bold text-slate-700">{b.status}</span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
