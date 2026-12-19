import { useEffect, useState } from "react";
import { AlertCircle, CheckCircle2, Clock, FileText, Printer, Receipt, RefreshCw, ShieldCheck, Wallet } from "lucide-react";
import { api } from "../lib/api";

interface StudentFeesResponse {
  academicYears: Array<{ id: string; name: string; isCurrent: boolean; startDate?: string; endDate?: string }>;
  selectedAcademicYear: { id: string; name: string; isCurrent: boolean; startDate?: string; endDate?: string } | null;
  hasInvoices?: boolean;
  feeSetup?: {
    configured: boolean;
    monthlyFee: number | null;
    chargeableMonths: string[];
  };
  summary: {
    totalFees: number;
    totalPaid: number;
    remainingBalance: number;
    overdueBalance?: number;
    paymentStatus: "PAID" | "PARTIAL" | "UNPAID" | "NO_FEES";
    nextDueAmount?: number;
    nextDueDate?: string | null;
    nextDueTitle?: string | null;
  };
  categories?: Array<{ category: string; categoryLabel?: string; amount: number; paid: number; remaining: number }>;
  invoices?: Array<{
    id: string;
    invoiceNumber: string;
    category: string;
    categoryLabel?: string;
    title: string;
    academicYear: string;
    billingMonth: string | null;
    originalAmount: number;
    discountAmount: number;
    amountPaid: number;
    remainingBalance: number;
    dueDate: string | null;
    status: string;
    isOverdue: boolean;
    createdAt?: string;
    fineCategory?: string | null;
    fineCategoryLabel?: string | null;
    fineReason?: string | null;
    fineIncidentDate?: string | null;
    cancelledAt?: string | null;
    cancelReason?: string | null;
    refundedAmount?: number;
    refunds?: Array<{ id: string; amount: number; reason: string; completedAt: string | null }>;
    latestPayment?: { receiptNumber: string; paymentMethod: string; createdAt: string } | null;
  }>;
  payments?: Array<{
    id: string;
    receiptNumber: string;
    invoiceNumber: string;
    feeTitle: string;
    amount: number;
    paymentMethod: string;
    isReversed: boolean;
    createdAt: string;
  }>;
}

function fmtUsd(amount: number) {
  return `$${Number(amount || 0).toLocaleString("en-US")}`;
}

export function StudentFeesPage() {
  const [data, setData] = useState<StudentFeesResponse | null>(null);
  const [academicYearId, setAcademicYearId] = useState("");
  const [viewMode, setViewMode] = useState<"YEARLY" | "MONTHLY">("YEARLY");
  const [selectedMonth, setSelectedMonth] = useState("SEPTEMBER");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  async function load(yearId = academicYearId) {
    setLoading(true);
    setError("");
    try {
      const qs = yearId ? `?academicYearId=${encodeURIComponent(yearId)}` : "";
      const res = await api<StudentFeesResponse>(`/api/v1/student/fees${qs}`);
      setData(res);
      if (!yearId && res.selectedAcademicYear?.id) {
        setAcademicYearId(res.selectedAcademicYear.id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load fee summary.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load(academicYearId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [academicYearId]);

  if (loading && !data) {
    return (
      <div className="space-y-4 animate-pulse">
        <div className="h-24 rounded-2xl bg-blue-100/70" />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-28 rounded-2xl bg-slate-100" />
          ))}
        </div>
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="rounded-2xl border border-rose-200 bg-rose-50 p-6 text-center space-y-3">
        <AlertCircle className="mx-auto h-6 w-6 text-rose-600" />
        <p className="text-sm font-bold text-rose-900">{error}</p>
        <button
          type="button"
          onClick={() => void load(academicYearId)}
          className="inline-flex items-center gap-1.5 rounded-xl bg-white border border-rose-200 px-4 py-2 text-xs font-bold text-rose-700 cursor-pointer"
        >
          <RefreshCw className="h-3.5 w-3.5" /> Retry
        </button>
      </div>
    );
  }

  const summary = data?.summary ?? { totalFees: 0, totalPaid: 0, remainingBalance: 0, paymentStatus: "NO_FEES" as const, nextDueAmount: 0, nextDueDate: null, nextDueTitle: null };
  const paidPct = summary.totalFees > 0 ? Math.min(100, Math.round((summary.totalPaid / summary.totalFees) * 100)) : 0;

  // Build chronological monthly breakdown from Academic Year start/end + actual invoices
  const MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  const monthlyBreakdown = (() => {
    const map = new Map<string, {
      key: string;
      label: string;
      expected: number;
      discount: number;
      paid: number;
      remaining: number;
      status: "PAID" | "PARTIALLY_PAID" | "UNPAID" | "OVERDUE" | "WAIVED" | "NO_INVOICES";
      invoices: NonNullable<StudentFeesResponse["invoices"]>;
    }>();
    if (data?.selectedAcademicYear?.startDate && data?.selectedAcademicYear?.endDate) {
      const s = new Date(data.selectedAcademicYear.startDate);
      const e = new Date(data.selectedAcademicYear.endDate);
      let y = s.getUTCFullYear();
      let m = s.getUTCMonth();
      const endY = e.getUTCFullYear();
      const endM = e.getUTCMonth();
      let guard = 0;
      while ((y < endY || (y === endY && m <= endM)) && guard < 24) {
        const key = `${y}-${String(m + 1).padStart(2, "0")}`;
        map.set(key, {
          key,
          label: `${MONTH_NAMES[m]} ${y}`,
          expected: 0,
          discount: 0,
          paid: 0,
          remaining: 0,
          status: "NO_INVOICES",
          invoices: [],
        });
        m += 1;
        if (m >= 12) { m = 0; y += 1; }
        guard += 1;
      }
    }
    for (const inv of data?.invoices ?? []) {
      if (inv.status === "CANCELLED") continue;
      let key: string | null = null;
      let label: string | null = null;
      if (inv.billingMonth) {
        const parts = inv.billingMonth.trim().split(/\s+/);
        const mIdx = MONTH_NAMES.findIndex((n) => n.toLowerCase() === (parts[0] || "").toLowerCase());
        const yr = parts[1] && /^\d{4}$/.test(parts[1]) ? Number(parts[1]) : null;
        if (mIdx >= 0 && yr) {
          key = `${yr}-${String(mIdx + 1).padStart(2, "0")}`;
          label = `${MONTH_NAMES[mIdx]} ${yr}`;
        }
      }
      if (!key && inv.dueDate) {
        const d = new Date(inv.dueDate);
        key = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
        label = `${MONTH_NAMES[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
      }
      if (!key || !label) continue;
      const cur = map.get(key) ?? {
        key,
        label,
        expected: 0,
        discount: 0,
        paid: 0,
        remaining: 0,
        status: "NO_INVOICES" as const,
        invoices: [],
      };
      cur.invoices.push(inv);
      cur.discount += inv.discountAmount || 0;
      if (inv.status !== "WAIVED") {
        cur.expected += Math.max((inv.originalAmount || 0) - (inv.discountAmount || 0), 0);
        cur.paid += inv.amountPaid || 0;
        cur.remaining += inv.remainingBalance || 0;
      }
      map.set(key, cur);
    }
    return [...map.values()]
      .sort((a, b) => a.key.localeCompare(b.key))
      .map((m) => {
        if (m.invoices.length === 0) return m;
        const allWaived = m.invoices.every((i) => i.status === "WAIVED");
        const hasOverdue = m.invoices.some((i) => i.isOverdue && i.remainingBalance > 0);
        let status: typeof m.status = "UNPAID";
        if (allWaived) status = "WAIVED";
        else if (m.remaining <= 0) status = "PAID";
        else if (hasOverdue) status = "OVERDUE";
        else if (m.paid > 0) status = "PARTIALLY_PAID";
        return { ...m, status };
      });
  })();

  return (
    <div className="space-y-5 max-w-5xl mx-auto pb-8">
      {/* Blue & White Student Portal Header */}
      <section className="rounded-2xl border border-blue-200/80 bg-gradient-to-r from-blue-600 via-blue-700 to-sky-600 p-5 text-white shadow-sm">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <div className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-blue-100">
              <Wallet className="h-3 w-3" />
              <span>Student Portal · Fees Summary</span>
            </div>
            <h1 className="mt-1.5 text-xl font-extrabold tracking-tight">My Tuition &amp; Fee Status</h1>
            <p className="mt-0.5 text-xs text-blue-100">
              {data?.selectedAcademicYear ? `Academic Year: ${data.selectedAcademicYear.name}` : "Current Academic Year"}
            </p>
          </div>

          {data && data.academicYears.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex rounded-xl bg-white/15 p-1 text-xs font-bold">
                <button
                  type="button"
                  onClick={() => setViewMode("YEARLY")}
                  className={`rounded-lg px-3 py-1.5 transition cursor-pointer ${viewMode === "YEARLY" ? "bg-white text-blue-700 shadow-xs" : "text-white hover:bg-white/10"}`}
                >
                  Full Academic Year
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode("MONTHLY")}
                  className={`rounded-lg px-3 py-1.5 transition cursor-pointer ${viewMode === "MONTHLY" ? "bg-white text-blue-700 shadow-xs" : "text-white hover:bg-white/10"}`}
                >
                  Monthly View
                </button>
              </div>
              {viewMode === "MONTHLY" && (
                <select
                  aria-label="Select Month"
                  value={monthlyBreakdown.some((m) => m.label.toUpperCase() === selectedMonth) ? selectedMonth : (monthlyBreakdown.find((m) => m.invoices.length > 0)?.label.toUpperCase() || monthlyBreakdown[0]?.label.toUpperCase() || selectedMonth)}
                  onChange={(e) => setSelectedMonth(e.target.value)}
                  className="rounded-xl border border-white/25 bg-white text-slate-900 px-3 py-2 text-xs font-bold shadow-xs outline-none cursor-pointer"
                >
                  {(monthlyBreakdown.length > 0
                    ? monthlyBreakdown.map((m) => ({ value: m.label.toUpperCase(), label: m.label }))
                    : MONTH_NAMES.map((m) => ({ value: m.toUpperCase(), label: m }))
                  ).map((m) => (
                    <option key={m.value} value={m.value}>{m.label}</option>
                  ))}
                </select>
              )}
              <select
                aria-label="Select Academic Year"
                value={academicYearId}
                onChange={(e) => setAcademicYearId(e.target.value)}
                className="rounded-xl border border-white/25 bg-white text-slate-900 px-3 py-2 text-xs font-bold shadow-xs outline-none cursor-pointer"
              >
                {data.academicYears.map((y) => (
                  <option key={y.id} value={y.id}>
                    {y.name}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
      </section>

      {/* 4 Required Summary Cards ONLY */}
      {data?.feeSetup && !data.feeSetup.configured && !data.hasInvoices && (
        <div className="flex items-start gap-2.5 rounded-2xl border border-amber-200 bg-amber-50/80 px-4 py-3 text-xs text-amber-900">
          <AlertCircle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
          <div>
            <p className="font-bold">Fee setup has not been configured yet for this academic year.</p>
            <p className="text-[11px] text-amber-800 mt-0.5">
              Your fee schedule will appear here once the school administration completes the fee setup.
            </p>
          </div>
        </div>
      )}

      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <article className="rounded-2xl border border-blue-100 bg-white p-5 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-500">Total Expected</span>
            <span className="grid h-8 w-8 place-items-center rounded-xl bg-blue-50 text-blue-600">
              <Wallet className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-2.5 text-2xl font-black text-slate-900">{fmtUsd(summary.totalFees)}</p>
          <div className="mt-2 h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
            <div className="h-full rounded-full bg-blue-600 transition-all" style={{ width: `${paidPct}%` }} />
          </div>
        </article>

        <article className="rounded-2xl border border-emerald-100 bg-white p-5 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-emerald-700">Total Paid</span>
            <span className="grid h-8 w-8 place-items-center rounded-xl bg-emerald-50 text-emerald-600">
              <CheckCircle2 className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-2.5 text-2xl font-black text-emerald-600">{fmtUsd(summary.totalPaid)}</p>
          <p className="mt-1 text-[11px] font-semibold text-emerald-700">{paidPct}% collected</p>
        </article>

        <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-500">Total Outstanding</span>
            <span className="grid h-8 w-8 place-items-center rounded-xl bg-rose-50 text-rose-600">
              <Clock className="h-4 w-4" />
            </span>
          </div>
          <p className={`mt-2.5 text-2xl font-black ${summary.remainingBalance > 0 ? "text-rose-600" : "text-slate-900"}`}>
            {fmtUsd(summary.remainingBalance)}
          </p>
          <p className="mt-1 text-[11px] text-slate-500">
            Status: <b className="text-slate-700">{summary.paymentStatus === "NO_FEES" ? "No Fees Billed" : summary.paymentStatus}</b>
          </p>
        </article>

        <article className="rounded-2xl border border-teal-100 bg-white p-5 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-[#0F766E]">Next Due Amount</span>
            <span className="grid h-8 w-8 place-items-center rounded-xl bg-teal-50 text-[#0F766E]">
              <ShieldCheck className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-2.5 text-2xl font-black text-slate-900">{fmtUsd(summary.nextDueAmount ?? 0)}</p>
          <p className="mt-1 text-[11px] text-slate-500 truncate">
            {summary.nextDueAmount && summary.nextDueAmount > 0
              ? `${summary.nextDueTitle || "Due"}${summary.nextDueDate ? ` · ${new Date(summary.nextDueDate).toLocaleDateString()}` : ""}`
              : "All current dues settled"}
          </p>
        </article>
      </section>

      {/* Chronological Monthly Breakdown */}
      {monthlyBreakdown.length > 0 && (
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-black text-slate-900">Monthly Fee Schedule</h2>
              <p className="text-[11px] text-slate-500">Chronological breakdown for {data?.selectedAcademicYear?.name || "current academic year"}</p>
            </div>
            <span className="rounded-full bg-blue-50 px-2.5 py-0.5 text-[11px] font-bold text-blue-700">
              {monthlyBreakdown.filter((m) => m.invoices.length > 0).length} billed month(s)
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {monthlyBreakdown.map((m) => {
              const pct = m.expected > 0 ? Math.min(100, Math.round((m.paid / m.expected) * 100)) : 0;
              return (
                <div
                  key={m.key}
                  className={`rounded-xl border p-3.5 transition ${
                    m.invoices.length === 0
                      ? "border-slate-200/70 bg-slate-50/60"
                      : "border-slate-200 bg-white hover:border-blue-300"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-black text-slate-900">{m.label}</span>
                    <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold border ${
                      m.status === "PAID"
                        ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                        : m.status === "PARTIALLY_PAID"
                          ? "bg-amber-50 text-amber-700 border-amber-200"
                          : m.status === "OVERDUE"
                            ? "bg-rose-50 text-rose-700 border-rose-200"
                            : m.status === "WAIVED"
                              ? "bg-teal-50 text-[#0F766E] border-teal-200"
                              : m.status === "UNPAID"
                                ? "bg-rose-50 text-rose-700 border-rose-200"
                                : "bg-slate-100 text-slate-500 border-slate-200"
                    }`}>
                      {m.status === "NO_INVOICES" ? "Not Billed" : m.status}
                    </span>
                  </div>
                  {m.invoices.length > 0 ? (
                    <>
                      <div className="mt-2.5 grid grid-cols-3 gap-1.5 text-[11px]">
                        <div>
                          <span className="block text-[9px] font-bold uppercase text-slate-400">Expected</span>
                          <span className="font-bold text-slate-900">{fmtUsd(m.expected)}</span>
                        </div>
                        <div>
                          <span className="block text-[9px] font-bold uppercase text-emerald-600">Paid</span>
                          <span className="font-bold text-emerald-700">{fmtUsd(m.paid)}</span>
                        </div>
                        <div>
                          <span className="block text-[9px] font-bold uppercase text-rose-500">Remaining</span>
                          <span className="font-bold text-rose-600">{fmtUsd(m.remaining)}</span>
                        </div>
                      </div>
                      {m.discount > 0 && (
                        <p className="mt-1 text-[10px] font-semibold text-[#0F766E]">Discount/Waiver: {fmtUsd(m.discount)}</p>
                      )}
                      <div className="mt-2 h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                        <div className="h-full rounded-full bg-emerald-500 transition-all" style={{ width: `${pct}%` }} />
                      </div>
                    </>
                  ) : (
                    <p className="mt-2 text-[11px] text-slate-400">No fee invoice billed for this month.</p>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {viewMode === "MONTHLY" && data?.invoices && (() => {
        const effectiveSelectedMonth = monthlyBreakdown.some((m) => m.label.toUpperCase() === selectedMonth)
          ? selectedMonth
          : (monthlyBreakdown.find((m) => m.invoices.length > 0)?.label.toUpperCase() || monthlyBreakdown[0]?.label.toUpperCase() || selectedMonth);
        const MONTH_NUM: Record<string, number> = {
          JANUARY: 0, FEBRUARY: 1, MARCH: 2, APRIL: 3, MAY: 4, JUNE: 5,
          JULY: 6, AUGUST: 7, SEPTEMBER: 8, OCTOBER: 9, NOVEMBER: 10, DECEMBER: 11,
        };
        const monthToken = effectiveSelectedMonth.trim().split(/\s+/)[0].toUpperCase();
        const targetCalMonth = MONTH_NUM[monthToken];
        const monthInvoices = data.invoices.filter((inv) => {
          if (inv.billingMonth) {
            const bm = inv.billingMonth.trim().toUpperCase();
            return bm === effectiveSelectedMonth || bm.startsWith(monthToken);
          }
          const refDate = inv.dueDate ? new Date(inv.dueDate) : inv.createdAt ? new Date(inv.createdAt) : null;
          return refDate && targetCalMonth !== undefined ? refDate.getUTCMonth() === targetCalMonth : false;
        });
        return (
          <section className="rounded-2xl border border-blue-200 bg-white p-5 shadow-2xs space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-black text-slate-900">{effectiveSelectedMonth} — Monthly Categorized Breakdown</h2>
              <span className="text-xs font-bold text-slate-500">{monthInvoices.length} item(s)</span>
            </div>
            {monthInvoices.length === 0 ? (
              <div className="text-xs text-slate-500 py-4 text-center space-y-1">
                {data.feeSetup && !data.feeSetup.configured ? (
                  <p className="font-bold text-slate-700">Fee setup has not been configured yet for this academic year.</p>
                ) : data.feeSetup?.configured && data.feeSetup.chargeableMonths.includes(selectedMonth) && data.feeSetup.monthlyFee !== null ? (
                  <>
                    <p className="font-bold text-slate-800">Configured Tuition Fee for {selectedMonth}: {fmtUsd(data.feeSetup.monthlyFee)}</p>
                    <p>Invoice for {selectedMonth} has not been billed yet.</p>
                  </>
                ) : (
                  <p>No fee items recorded for {selectedMonth}.</p>
                )}
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {monthInvoices.map((inv) => (
                  <div key={inv.id} className="py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
                    <div>
                      <span className="inline-block rounded bg-blue-50 px-2 py-0.5 text-[10px] font-bold text-blue-700 mr-2">
                        {inv.categoryLabel || inv.category.replace(/_/g, " ")}
                      </span>
                      <span className="font-bold text-slate-900">{inv.title}</span>
                      {inv.latestPayment && (
                        <p className="text-[11px] text-slate-500 mt-0.5">
                          Receipt #{inv.latestPayment.receiptNumber} · {inv.latestPayment.paymentMethod} · {new Date(inv.latestPayment.createdAt).toLocaleDateString()}
                        </p>
                      )}
                    </div>
                    <div className="flex items-center gap-4 text-right">
                      <span>Charged: <strong>{fmtUsd(Math.max(inv.originalAmount - inv.discountAmount, 0))}</strong></span>
                      <span className="text-emerald-700">Paid: <strong>{fmtUsd(inv.amountPaid)}</strong></span>
                      <span className={inv.remainingBalance > 0 ? "text-rose-600" : "text-slate-700"}>Balance: <strong>{fmtUsd(inv.remainingBalance)}</strong></span>
                      <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[10px] font-bold text-slate-700">{inv.status}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        );
      })()}

      {data?.categories && data.categories.length > 0 && (
        <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {data.categories.map((cat) => (
            <div key={cat.category} className="rounded-2xl border border-slate-200 bg-white p-4">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                {cat.categoryLabel || cat.category.replace(/_/g, " ")}
              </div>
              <div className="mt-1 text-lg font-black text-slate-900">{fmtUsd(cat.amount)}</div>
              <div className="text-xs text-slate-500 mt-0.5">
                Paid <b className="text-emerald-700">{fmtUsd(cat.paid)}</b> · Remaining{" "}
                <b className={cat.remaining > 0 ? "text-rose-600" : "text-slate-700"}>{fmtUsd(cat.remaining)}</b>
              </div>
            </div>
          ))}
        </section>
      )}

      {data?.invoices && (
        <section className="rounded-2xl border border-slate-200 bg-white shadow-2xs overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-100 flex items-center gap-2">
            <FileText className="h-4 w-4 text-blue-600" />
            <h2 className="text-sm font-black text-slate-900">Itemized Fees &amp; Invoices ({data.invoices.length})</h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-[11px] font-bold uppercase text-slate-500 border-b border-slate-100">
                <tr>
                  <th className="px-4 py-3">Invoice</th>
                  <th className="px-4 py-3">Category &amp; Description</th>
                  <th className="px-4 py-3">Original</th>
                  <th className="px-4 py-3">Paid</th>
                  <th className="px-4 py-3">Remaining</th>
                  <th className="px-4 py-3">Due Date</th>
                  <th className="px-4 py-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.invoices.length === 0 ? (
                  <tr><td colSpan={7} className="p-6 text-center text-slate-400">No invoices recorded for this academic year.</td></tr>
                ) : (
                  data.invoices.map((inv) => (
                    <tr key={inv.id}>
                      <td className="px-4 py-3 font-mono font-bold text-slate-800">{inv.invoiceNumber}</td>
                      <td className="px-4 py-3">
                        <span className="rounded bg-blue-50 text-blue-700 px-1.5 py-0.5 text-[10px] font-bold mr-1.5">{inv.categoryLabel || inv.category}</span>
                        <span className="font-semibold text-slate-800">{inv.title}</span>
                        {inv.fineCategoryLabel && (
                          <div className="text-[10px] text-[#0F766E] font-bold mt-0.5">
                            {inv.fineCategoryLabel}{inv.fineIncidentDate ? ` · Incident ${new Date(inv.fineIncidentDate).toLocaleDateString()}` : ""}
                          </div>
                        )}
                        {inv.cancelledAt && (
                          <div className="text-[10px] text-slate-600 mt-0.5">
                            Cancelled {new Date(inv.cancelledAt).toLocaleDateString()}{inv.cancelReason ? `: ${inv.cancelReason}` : ""}
                          </div>
                        )}
                        {(inv.refundedAmount ?? 0) > 0 && (
                          <div className="text-[10px] font-bold text-violet-700 mt-0.5">
                            Refunded {fmtUsd(inv.refundedAmount!)}{inv.refunds?.[0]?.completedAt ? ` (${new Date(inv.refunds[0].completedAt).toLocaleDateString()})` : ""}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 font-semibold">{fmtUsd(inv.originalAmount)}</td>
                      <td className="px-4 py-3 font-semibold text-emerald-700">{fmtUsd(inv.amountPaid)}</td>
                      <td className="px-4 py-3 font-black text-rose-600">{fmtUsd(inv.remainingBalance)}</td>
                      <td className="px-4 py-3 text-slate-600">{inv.dueDate ? new Date(inv.dueDate).toLocaleDateString() : "—"}</td>
                      <td className="px-4 py-3">
                        <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          inv.status === "CANCELLED"
                            ? "bg-slate-100 text-slate-600"
                            : inv.isOverdue
                              ? "bg-rose-100 text-rose-700"
                              : inv.status === "PAID"
                                ? "bg-emerald-50 text-emerald-700"
                                : "bg-amber-50 text-amber-700"
                        }`}>
                          {inv.isOverdue ? "OVERDUE" : inv.status}
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {data?.payments && (
        <section className="rounded-2xl border border-slate-200 bg-white shadow-2xs overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Receipt className="h-4 w-4 text-blue-600" />
              <h2 className="text-sm font-black text-slate-900">Payment History &amp; Receipts ({data.payments.length})</h2>
            </div>
            <button type="button" onClick={() => window.print()} className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-bold text-slate-700 hover:bg-slate-50">
              <Printer className="h-3.5 w-3.5" /> Print Statement
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-[11px] font-bold uppercase text-slate-500 border-b border-slate-100">
                <tr>
                  <th className="px-4 py-3">Receipt #</th>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Fee</th>
                  <th className="px-4 py-3">Method</th>
                  <th className="px-4 py-3">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.payments.length === 0 ? (
                  <tr><td colSpan={5} className="p-6 text-center text-slate-400">No payments recorded yet.</td></tr>
                ) : (
                  data.payments.map((p) => (
                    <tr key={p.id} className={p.isReversed ? "bg-rose-50/40 opacity-75" : ""}>
                      <td className="px-4 py-3 font-mono font-bold">
                        {p.receiptNumber}
                        {p.isReversed && <span className="ml-1.5 rounded bg-rose-100 px-1.5 py-0.5 text-[9px] text-rose-700">REVERSED</span>}
                      </td>
                      <td className="px-4 py-3 text-slate-600">{new Date(p.createdAt).toLocaleDateString()}</td>
                      <td className="px-4 py-3 text-slate-800 font-semibold">{p.feeTitle}</td>
                      <td className="px-4 py-3 font-semibold">{p.paymentMethod}</td>
                      <td className="px-4 py-3 font-black text-emerald-700">{fmtUsd(p.amount)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
