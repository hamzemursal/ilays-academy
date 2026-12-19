import { useEffect, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  BadgeDollarSign,
  Building2,
  Calendar,
  CheckCircle2,
  Clock,
  CreditCard,
  FileText,
  Hash,
  Percent,
  Receipt,
  RefreshCw,
  ShieldCheck,
  TrendingUp,
  Users,
  Wallet,
  X,
} from "lucide-react";
import { api } from "../lib/api";

interface ParentFeesDashboardPayload {
  children: Array<{
    id: string;
    name: string;
    permanentId: string;
    photoUrl?: string | null;
    school: string;
    level: string;
    section: string;
    year: string;
  }>;
  selectedChildId: string | null;
  academicYears: Array<{ id: string; name: string; isCurrent: boolean }>;
  selectedAcademicYearId: string;
  feeSetup?: {
    configured: boolean;
    monthlyFee: number | null;
    chargeableMonths: string[];
  };
  summary: {
    totalExpected: number;
    totalPaid: number;
    outstandingBalance: number;
    overdueFees: number;
    partialPaymentsAmount: number;
    partialPaymentsCount: number;
    collectionThisMonth: number;
    totalDiscounts: number;
    totalWaivers: number;
  };
  monthlyOverview: Array<{
    month: string;
    expected: number;
    paid: number;
    balance: number;
    dueDate: string | null;
    status: "PAID" | "PARTIAL" | "UNPAID" | "OVERDUE" | "WAIVED";
  }>;
  invoices: Array<{
    id: string;
    invoiceNumber: string;
    title: string;
    type: string;
    billingMonth: string | null;
    originalAmount: number;
    discountAmount: number;
    waiverAmount: number;
    netDue: number;
    paidAmount: number;
    balance: number;
    dueDate: string | null;
    status: string;
    rawStatus: string;
    isOverdue: boolean;
    year: string;
    academicYearId: string;
    school: string;
    fineCategory?: string | null;
    fineCategoryLabel?: string | null;
    fineReason?: string | null;
    fineIncidentDate?: string | null;
    cancelledAt?: string | null;
    cancelReason?: string | null;
    refundedAmount?: number;
    refunds?: Array<{ id: string; amount: number; reason: string; completedAt: string | null }>;
    createdAt: string;
    payments: Array<{
      id: string;
      receiptNumber: string;
      amount: number;
      paymentMethod: string;
      rawPaymentMethod: string;
      transactionRef: string | null;
      note: string | null;
      recordedBy: string;
      branch: string;
      createdAt: string;
      allocations?: Array<{
        id: string;
        paymentMethod: string;
        rawPaymentMethod: string;
        amount: number;
        amountCents: number;
        transactionRef: string | null;
      }>;
    }>;
  }>;
  upcomingPayments: Array<any>;
  overduePayments: Array<any>;
  payments: Array<{
    id: string;
    receiptNumber: string;
    amount: number;
    paymentMethod: string;
    transactionRef: string | null;
    note: string | null;
    recordedBy: string;
    branch: string;
    createdAt: string;
    invoiceId: string;
    invoiceNumber: string;
    feeTitle: string;
    allocations?: Array<{
      id: string;
      paymentMethod: string;
      rawPaymentMethod: string;
      amount: number;
      amountCents: number;
      transactionRef: string | null;
    }>;
  }>;
  paymentBreakdown?: Array<{
    method: string;
    rawMethod: string;
    amount: number;
    amountCents: number;
  }>;
  childrenSummary: Array<{
    studentId: string;
    name: string;
    permanentId: string;
    school: string;
    level: string;
    section: string;
    academicYear: string;
    totalExpected: number;
    totalPaid: number;
    outstandingBalance: number;
    overdueCount: number;
  }>;
}

interface ReceiptModalData {
  receiptNumber: string;
  amount: number;
  paymentMethod: string;
  transactionRef: string | null;
  paymentDate: string;
  studentName: string;
  studentPermanentId: string;
  invoiceNumber: string;
  feeTitle: string;
  academicYear: string;
  branch: string;
  recordedBy: string;
}

function fmtUsd(amount: number) {
  return `$${Number(amount || 0).toLocaleString("en-US")}`;
}

function monthBadgeStyle(status: string) {
  switch (status) {
    case "PAID":
      return "bg-emerald-50 text-emerald-700 border-emerald-200";
    case "PARTIAL":
    case "PARTIALLY_PAID":
      return "bg-amber-50 text-amber-700 border-amber-200";
    case "OVERDUE":
      return "bg-rose-50 text-rose-700 border-rose-200";
    case "WAIVED":
      return "bg-teal-50 text-teal-700 border-teal-200";
    default:
      return "bg-slate-100 text-slate-700 border-slate-200";
  }
}

export function ParentFeesDashboard() {
  const [data, setData] = useState<ParentFeesDashboardPayload | null>(null);
  const [studentId, setStudentId] = useState("");
  const [academicYearId, setAcademicYearId] = useState("ALL");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [activeTab, setActiveTab] = useState<"OVERVIEW" | "MONTHLY_CAT" | "INVOICES" | "PAYMENTS" | "CHILDREN">("OVERVIEW");
  const [selectedMonth, setSelectedMonth] = useState<string>("SEPTEMBER");
  const [selectedInvoice, setSelectedInvoice] = useState<ParentFeesDashboardPayload["invoices"][number] | null>(null);
  const [receiptData, setReceiptData] = useState<ReceiptModalData | null>(null);
  const [loadingReceipt, setLoadingReceipt] = useState(false);

  async function loadDashboard(nextStudentId = studentId, nextYearId = academicYearId) {
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams();
      if (nextStudentId) params.set("studentId", nextStudentId);
      if (nextYearId && nextYearId !== "ALL") params.set("academicYearId", nextYearId);
      const res = await api<ParentFeesDashboardPayload>(`/api/v1/parent/fees/dashboard?${params.toString()}`);
      setData(res);
      if (res.selectedChildId && res.selectedChildId !== studentId) {
        setStudentId(res.selectedChildId);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load parent fees dashboard.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadDashboard(studentId, academicYearId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [studentId, academicYearId]);

  async function openReceipt(paymentId: string) {
    setLoadingReceipt(true);
    try {
      const res = await api<ReceiptModalData>(`/api/v1/parent/fees/receipts/${paymentId}`);
      setReceiptData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load receipt.");
    } finally {
      setLoadingReceipt(false);
    }
  }

  if (loading && !data) {
    return (
      <div className="space-y-4 animate-pulse">
        <div className="h-28 rounded-2xl bg-teal-100/60" />
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div key={idx} className="h-24 rounded-2xl bg-slate-100" />
          ))}
        </div>
        <div className="h-64 rounded-2xl bg-slate-100" />
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="rounded-2xl border border-rose-200 bg-rose-50 p-6 text-center space-y-3">
        <AlertCircle className="mx-auto h-7 w-7 text-rose-600" />
        <p className="text-sm font-bold text-rose-900">{error}</p>
        <button
          type="button"
          onClick={() => void loadDashboard(studentId, academicYearId)}
          className="inline-flex items-center gap-1.5 rounded-xl bg-white border border-rose-200 px-4 py-2 text-xs font-bold text-rose-700 hover:bg-rose-100 cursor-pointer"
        >
          <RefreshCw className="h-3.5 w-3.5" /> Retry
        </button>
      </div>
    );
  }

  if (!data || data.children.length === 0) {
    return (
      <div className="rounded-2xl border border-teal-200 bg-white p-10 text-center space-y-2 shadow-2xs">
        <div className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-teal-50 text-[#0F766E]">
          <Users className="h-6 w-6" />
        </div>
        <h2 className="text-base font-bold text-slate-900">No Linked Children Found</h2>
        <p className="text-xs text-slate-500 max-w-md mx-auto">
          Your parent account does not currently have any linked student profiles. Contact your school branch office if you need assistance.
        </p>
      </div>
    );
  }

  const selectedChild = data.children.find((c) => c.id === data.selectedChildId) || data.children[0];
  const { summary } = data;
  const noFeesYet = summary.totalExpected === 0 && data.invoices.length === 0;
  const collectionPct = summary.totalExpected > 0 ? Math.min(100, Math.round((summary.totalPaid / summary.totalExpected) * 100)) : 0;

  // Payment method distribution for chart (prefer backend PaymentAllocation-derived paymentBreakdown)
  const methodEntries: Array<[string, number]> =
    data.paymentBreakdown && data.paymentBreakdown.length > 0
      ? data.paymentBreakdown.map((b) => [b.method, b.amount])
      : (() => {
          const methodTotals = new Map<string, number>();
          for (const p of data.payments) {
            if (p.allocations && p.allocations.length > 0) {
              for (const a of p.allocations) {
                methodTotals.set(a.paymentMethod, (methodTotals.get(a.paymentMethod) || 0) + a.amount);
              }
            } else {
              methodTotals.set(p.paymentMethod, (methodTotals.get(p.paymentMethod) || 0) + p.amount);
            }
          }
          return [...methodTotals.entries()];
        })();

  return (
    <div className="space-y-5 pb-10">
      {/* Blue Student Header + Child & Year Selectors */}
      <section className="rounded-2xl border border-blue-700/20 bg-gradient-to-r from-blue-700 via-blue-600 to-indigo-700 p-4 sm:p-5 text-white shadow-sm">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="min-w-0">
            <div className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-blue-50">
              <Wallet className="h-3 w-3" />
              <span>Parent Fees &amp; Billing Portal</span>
            </div>
            <h1 className="mt-1.5 text-lg sm:text-xl font-extrabold tracking-tight truncate">
              {selectedChild.name}
            </h1>
            <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-blue-50/90">
              <span className="inline-flex items-center gap-1 font-mono font-bold bg-white/15 px-2 py-0.5 rounded-md">
                <Hash className="h-3 w-3" /> {selectedChild.permanentId}
              </span>
              {selectedChild.school && (
                <span className="inline-flex items-center gap-1">
                  <Building2 className="h-3.5 w-3.5" /> {selectedChild.school}
                </span>
              )}
              {selectedChild.level && (
                <span>
                  · {selectedChild.level} {selectedChild.section ? `(${selectedChild.section})` : ""}
                </span>
              )}
              {selectedChild.year && <span>· {selectedChild.year}</span>}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <select
              aria-label="Select Child"
              value={selectedChild.id}
              onChange={(e) => {
                setStudentId(e.target.value);
                setAcademicYearId("ALL");
              }}
              className="rounded-xl border border-white/25 bg-white text-slate-900 px-3 py-2 text-xs font-bold shadow-xs outline-none cursor-pointer"
            >
              {data.children.map((child) => (
                <option key={child.id} value={child.id}>
                  {child.name} ({child.permanentId})
                </option>
              ))}
            </select>

            <select
              aria-label="Select Academic Year"
              value={academicYearId}
              onChange={(e) => setAcademicYearId(e.target.value)}
              className="rounded-xl border border-white/25 bg-white/15 text-white px-3 py-2 text-xs font-bold outline-none cursor-pointer [&>option]:text-slate-900"
            >
              <option value="ALL">All Academic Years</option>
              {data.academicYears.map((y) => (
                <option key={y.id} value={y.id}>
                  {y.name}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => void loadDashboard(selectedChild.id, academicYearId)}
              className="inline-flex items-center gap-1 rounded-xl bg-white/15 hover:bg-white/25 px-3 py-2 text-xs font-bold text-white cursor-pointer"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            </button>
          </div>
        </div>
      </section>

      {error && (
        <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-semibold text-rose-800">
          <AlertCircle className="h-4 w-4 text-rose-600 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {data.feeSetup && !data.feeSetup.configured && noFeesYet && (
        <div className="flex items-start gap-2.5 rounded-2xl border border-amber-200 bg-amber-50/80 px-4 py-3 text-xs text-amber-900">
          <AlertCircle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
          <div>
            <p className="font-bold">Fee setup has not been configured yet for this academic year.</p>
            <p className="text-[11px] text-amber-800 mt-0.5">
              Once the school administration configures the fee structure and generates invoices, monthly and annual fee details will appear here automatically.
            </p>
          </div>
        </div>
      )}

      {/* 6 Real-Data Financial Summary Cards */}
      <section className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {[
          { label: "Total Fees Expected", value: fmtUsd(summary.totalExpected), tone: "border-teal-200/80 text-[#0F766E]", icon: <Wallet className="h-4 w-4 text-[#0F766E]" /> },
          { label: "Total Amount Paid", value: fmtUsd(summary.totalPaid), tone: "border-emerald-200/80 text-emerald-700", icon: <CheckCircle2 className="h-4 w-4 text-emerald-600" /> },
          { label: "Outstanding Balance", value: fmtUsd(summary.outstandingBalance), tone: summary.outstandingBalance > 0 ? "border-rose-200/80 text-rose-700" : "border-slate-200 text-slate-700", icon: <BadgeDollarSign className="h-4 w-4 text-rose-600" /> },
          { label: "Overdue Fees", value: fmtUsd(summary.overdueFees), tone: summary.overdueFees > 0 ? "border-rose-200 bg-rose-50/40 text-rose-700" : "border-slate-200 text-slate-600", icon: <AlertTriangle className="h-4 w-4 text-rose-600" /> },
          { label: "Partial Payments", value: fmtUsd(summary.partialPaymentsAmount), sub: `${summary.partialPaymentsCount} invoice(s)`, tone: "border-amber-200/80 text-amber-700", icon: <Clock className="h-4 w-4 text-amber-600" /> },
          { label: "Collection This Month", value: fmtUsd(summary.collectionThisMonth), tone: "border-teal-200/80 text-[#0F766E]", icon: <TrendingUp className="h-4 w-4 text-[#0F766E]" /> },
        ].map((card) => (
          <article key={card.label} className={`rounded-2xl border bg-white p-3.5 shadow-2xs ${card.tone}`}>
            <div className="flex items-center justify-between gap-1">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 leading-tight">{card.label}</span>
              <div className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-slate-50 border border-slate-100">{card.icon}</div>
            </div>
            <p className="mt-2 text-lg sm:text-xl font-black tracking-tight">{card.value}</p>
            {card.sub && <p className="text-[10px] font-medium text-slate-400 mt-0.5">{card.sub}</p>}
          </article>
        ))}
      </section>

      {/* Visual Progress + Payment Methods Chart + Discounts & Waivers */}
      <section className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 rounded-2xl border border-slate-200/90 bg-white p-4 sm:p-5 shadow-2xs space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-bold text-slate-900">Collection Progress &amp; Payment Breakdown</h2>
              <p className="text-xs text-slate-500">Live payment ratio and method distribution (USD)</p>
            </div>
            <span className={`rounded-full border px-2.5 py-0.5 text-xs font-extrabold ${
              noFeesYet
                ? "bg-slate-100 border-slate-200 text-slate-600"
                : "bg-teal-50 border-teal-200 text-[#0F766E]"
            }`}>
              {noFeesYet ? "No Fees Billed" : `${collectionPct}% Paid`}
            </span>
          </div>

          <div className="h-3 w-full overflow-hidden rounded-full bg-slate-100">
            <div
              className="h-full rounded-full bg-gradient-to-r from-[#0F766E] to-emerald-500 transition-all duration-500"
              style={{ width: `${collectionPct}%` }}
            />
          </div>

          {methodEntries.length > 0 ? (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-1">
              {methodEntries.map(([method, amt]) => (
                <div key={method} className="rounded-xl border border-teal-100 bg-teal-50/40 p-2.5">
                  <p className="text-[10px] font-bold uppercase text-teal-800">{method}</p>
                  <p className="mt-0.5 text-sm font-black text-slate-900">{fmtUsd(amt)}</p>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs text-slate-400 italic">No payments recorded for the selected period yet.</p>
          )}
        </div>

        <div className="rounded-2xl border border-slate-200/90 bg-white p-4 sm:p-5 shadow-2xs flex flex-col justify-between space-y-3">
          <div className="flex items-center gap-2">
            <div className="grid h-8 w-8 place-items-center rounded-xl bg-teal-50 text-[#0F766E]">
              <Percent className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-900">Discounts &amp; Waivers</h2>
              <p className="text-[11px] text-slate-500">Approved fee reductions</p>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-3">
              <p className="text-[10px] font-bold uppercase text-slate-400">Discounts</p>
              <p className="mt-1 text-base font-black text-[#0F766E]">{fmtUsd(summary.totalDiscounts)}</p>
            </div>
            <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-3">
              <p className="text-[10px] font-bold uppercase text-slate-400">Waived</p>
              <p className="mt-1 text-base font-black text-slate-800">{fmtUsd(summary.totalWaivers)}</p>
            </div>
          </div>
        </div>
      </section>

      {/* Distinct Fee Category Summary Cards (Tuition, Exam, Admission, Fine, Transfer, Other) */}
      {data.invoices.length > 0 && (() => {
        const CAT_DEFS = [
          { key: "TUITION", label: "Tuition Fee" },
          { key: "EXAM", label: "Examination Fee" },
          { key: "REGISTRATION", label: "Admission Fee" },
          { key: "DISCIPLINARY_FINE", label: "Disciplinary Fine" },
          { key: "EXTERNAL_TRANSFER", label: "External Transfer Fee" },
          { key: "OTHER", label: "Other Fees" },
        ];
        const cards = CAT_DEFS.map((cat) => {
          const items = data.invoices.filter((inv) =>
            cat.key === "OTHER"
              ? !["TUITION", "EXAM", "REGISTRATION", "DISCIPLINARY_FINE", "EXTERNAL_TRANSFER"].includes(inv.type)
              : inv.type === cat.key
          );
          return {
            ...cat,
            count: items.length,
            expected: items.reduce((s, i) => s + i.netDue, 0),
            paid: items.reduce((s, i) => s + i.paidAmount, 0),
            balance: items.reduce((s, i) => s + i.balance, 0),
          };
        }).filter((c) => c.count > 0);
        if (cards.length === 0) return null;
        return (
          <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {cards.map((cat) => (
              <div key={cat.key} className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-extrabold uppercase tracking-wider text-slate-700">{cat.label}</span>
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-600">{cat.count} item(s)</span>
                </div>
                <div className="grid grid-cols-3 gap-2 rounded-xl bg-slate-50/80 p-2.5 text-center text-xs">
                  <div>
                    <p className="text-[9px] font-bold uppercase text-slate-400">Charged</p>
                    <p className="font-bold text-slate-900">{fmtUsd(cat.expected)}</p>
                  </div>
                  <div>
                    <p className="text-[9px] font-bold uppercase text-slate-400">Paid</p>
                    <p className="font-bold text-emerald-700">{fmtUsd(cat.paid)}</p>
                  </div>
                  <div>
                    <p className="text-[9px] font-bold uppercase text-slate-400">Balance</p>
                    <p className={`font-bold ${cat.balance > 0 ? "text-rose-600" : "text-slate-700"}`}>{fmtUsd(cat.balance)}</p>
                  </div>
                </div>
              </div>
            ))}
          </section>
        );
      })()}

      {/* Navigation Tabs */}
      <div className="flex flex-wrap gap-1.5 rounded-2xl border border-slate-200 bg-white p-1.5 shadow-2xs">
        {[
          { key: "OVERVIEW", label: "Monthly Overview & Due" },
          { key: "MONTHLY_CAT", label: "Monthly View (By Category)" },
          { key: "INVOICES", label: `Full Year Invoices (${data.invoices.length})` },
          { key: "PAYMENTS", label: `Payment History & Receipts (${data.payments.length})` },
          { key: "CHILDREN", label: `Fee Status by Child (${data.childrenSummary.length})` },
        ].map((tab) => (
          <button
            key={tab.key}
            type="button"
            onClick={() => setActiveTab(tab.key as any)}
            className={`rounded-xl px-3.5 py-2 text-xs font-bold transition cursor-pointer ${
              activeTab === tab.key
                ? "bg-[#0F766E] text-white shadow-xs"
                : "text-slate-600 hover:bg-teal-50 hover:text-[#0F766E]"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* TAB 1B: Monthly View Separated by Fee Category */}
      {activeTab === "MONTHLY_CAT" && (() => {
        const dynamicMonths = data.monthlyOverview.length > 0
          ? data.monthlyOverview.map((m) => m.month.toUpperCase())
          : ["JANUARY", "FEBRUARY", "MARCH", "APRIL", "MAY", "JUNE", "JULY", "AUGUST", "SEPTEMBER", "OCTOBER", "NOVEMBER", "DECEMBER"];
        const MONTH_NUM: Record<string, number> = {
          JANUARY: 0, FEBRUARY: 1, MARCH: 2, APRIL: 3, MAY: 4, JUNE: 5,
          JULY: 6, AUGUST: 7, SEPTEMBER: 8, OCTOBER: 9, NOVEMBER: 10, DECEMBER: 11,
        };
        const activeMonthToken = selectedMonth.trim().split(/\s+/)[0].toUpperCase();
        const targetCalMonth = MONTH_NUM[activeMonthToken];
        const monthInvoices = data.invoices.filter((inv) => {
          if (inv.billingMonth) {
            const bm = inv.billingMonth.trim().toUpperCase();
            return bm === selectedMonth.toUpperCase() || bm.startsWith(activeMonthToken);
          }
          const refDate = inv.dueDate ? new Date(inv.dueDate) : new Date(inv.createdAt);
          return targetCalMonth !== undefined ? refDate.getUTCMonth() === targetCalMonth : false;
        });
        const CATEGORIES = [
          { key: "TUITION", label: "Tuition Fee" },
          { key: "REGISTRATION", label: "Admission Fee" },
          { key: "EXAM", label: "Examination Fee" },
          { key: "DISCIPLINARY_FINE", label: "Disciplinary Fine" },
          { key: "EXTERNAL_TRANSFER", label: "External Transfer Fee" },
          { key: "OTHER", label: "Other Fees" },
        ];
        return (
          <section className="space-y-4">
            <div className="rounded-2xl border border-slate-200/90 bg-white p-4 sm:p-5 shadow-2xs flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-bold text-slate-900">Monthly Financial View — {selectedMonth}</h2>
                <p className="text-xs text-slate-500">All charges for {selectedMonth} separated by official fee category.</p>
              </div>
              <select
                aria-label="Select Month"
                value={selectedMonth}
                onChange={(e) => setSelectedMonth(e.target.value)}
                className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-800 outline-none focus:border-[#0F766E] cursor-pointer"
              >
                {dynamicMonths.map((m) => (
                  <option key={m} value={m}>{m}</option>
                ))}
              </select>
            </div>
            {monthInvoices.length === 0 ? (
              <div className="rounded-2xl border border-slate-200 bg-white p-6 text-center text-xs text-slate-500 space-y-1.5">
                {data.feeSetup && !data.feeSetup.configured ? (
                  <>
                    <p className="font-bold text-slate-800">Fee setup has not been configured yet for this academic year.</p>
                    <p>No monthly fees can be displayed until the school configures the class fee structure.</p>
                  </>
                ) : data.feeSetup?.configured && data.feeSetup.chargeableMonths.includes(selectedMonth) && data.feeSetup.monthlyFee !== null ? (
                  <>
                    <p className="font-bold text-slate-800">Configured Tuition Fee for {selectedMonth}: {fmtUsd(data.feeSetup.monthlyFee)}</p>
                    <p>Invoice for {selectedMonth} has not been billed yet (Upcoming / Not Yet Due).</p>
                  </>
                ) : (
                  <p>No fee items recorded for {selectedMonth} in this academic year selection.</p>
                )}
              </div>
            ) : (
              <div className="space-y-3">
                {CATEGORIES.map((cat) => {
                  const items = monthInvoices.filter((inv) =>
                    cat.key === "OTHER"
                      ? !["TUITION", "REGISTRATION", "EXAM", "DISCIPLINARY_FINE", "EXTERNAL_TRANSFER"].includes(inv.type)
                      : inv.type === cat.key
                  );
                  if (items.length === 0) return null;
                  return (
                    <div key={cat.key} className="rounded-2xl border border-slate-200/90 bg-white overflow-hidden shadow-2xs">
                      <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-100 flex items-center justify-between">
                        <span className="text-xs font-extrabold text-slate-800">{cat.label}</span>
                        <span className="text-[11px] font-bold text-slate-500">{items.length} item(s)</span>
                      </div>
                      <div className="divide-y divide-slate-100">
                        {items.map((inv) => {
                          const latestPmt = inv.payments[0];
                          return (
                            <div key={inv.id} className="p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
                              <div>
                                <p className="font-bold text-slate-900">
                                  {inv.fineCategoryLabel ? `${inv.fineCategoryLabel} — ` : ""}
                                  {inv.title}
                                </p>
                                <p className="text-[11px] text-slate-500">
                                  {inv.invoiceNumber} · {inv.year}
                                  {inv.fineIncidentDate ? ` · Incident ${new Date(inv.fineIncidentDate).toLocaleDateString()}` : ""}
                                  {inv.dueDate ? ` · Due ${new Date(inv.dueDate).toLocaleDateString()}` : ""}
                                  {latestPmt ? ` · Paid ${new Date(latestPmt.createdAt).toLocaleDateString()} via ${latestPmt.paymentMethod} (#${latestPmt.receiptNumber})` : ""}
                                </p>
                                {inv.cancelledAt && (
                                  <p className="text-[11px] font-semibold text-slate-600 mt-0.5">
                                    Withdrawn / Cancelled ({new Date(inv.cancelledAt).toLocaleDateString()}){inv.cancelReason ? `: ${inv.cancelReason}` : ""}
                                  </p>
                                )}
                                {(inv.refundedAmount ?? 0) > 0 && (
                                  <p className="text-[11px] font-bold text-violet-700 mt-0.5">
                                    Refunded: {fmtUsd(inv.refundedAmount!)}
                                    {inv.refunds?.[0]?.completedAt ? ` on ${new Date(inv.refunds[0].completedAt).toLocaleDateString()}` : ""}
                                  </p>
                                )}
                              </div>
                              <div className="flex flex-wrap items-center gap-4 text-right">
                                <div>
                                  <p className="text-[10px] text-slate-400 font-bold uppercase">Charged</p>
                                  <p className="font-bold text-slate-800">{fmtUsd(inv.netDue)}</p>
                                </div>
                                <div>
                                  <p className="text-[10px] text-slate-400 font-bold uppercase">Paid</p>
                                  <p className="font-bold text-emerald-700">{fmtUsd(inv.paidAmount)}</p>
                                </div>
                                <div>
                                  <p className="text-[10px] text-slate-400 font-bold uppercase">Balance</p>
                                  <p className={`font-bold ${inv.balance > 0 ? "text-rose-600" : "text-slate-700"}`}>{fmtUsd(inv.balance)}</p>
                                </div>
                                <span className={`rounded-full border px-2.5 py-0.5 text-[10px] font-bold ${monthBadgeStyle(inv.status)}`}>
                                  {inv.status}
                                </span>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        );
      })()}

      {/* TAB 1: Monthly Fees Overview + Overdue & Upcoming */}
      {activeTab === "OVERVIEW" && (
        <div className="space-y-4">
          <section className="rounded-2xl border border-slate-200/90 bg-white p-4 sm:p-5 shadow-2xs">
            <h2 className="text-sm font-bold text-slate-900 mb-3">Monthly Fees Overview</h2>
            {data.monthlyOverview.length === 0 ? (
              <p className="text-xs text-slate-500 py-6 text-center">No monthly fee schedules have been billed yet for this selection.</p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {data.monthlyOverview.map((m) => (
                  <div key={m.month} className="rounded-xl border border-slate-200/80 p-3.5 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-xs text-slate-900">{m.month}</span>
                      <span className={`rounded-full border px-2.5 py-0.5 text-[10px] font-bold ${monthBadgeStyle(m.status)}`}>
                        {m.status}
                      </span>
                    </div>
                    <div className="grid grid-cols-3 gap-2 text-center bg-slate-50/70 rounded-lg p-2 text-[11px]">
                      <div>
                        <p className="text-[9px] uppercase text-slate-400 font-bold">Fee</p>
                        <p className="font-bold text-slate-800">{fmtUsd(m.expected)}</p>
                      </div>
                      <div>
                        <p className="text-[9px] uppercase text-slate-400 font-bold">Paid</p>
                        <p className="font-bold text-emerald-700">{fmtUsd(m.paid)}</p>
                      </div>
                      <div>
                        <p className="text-[9px] uppercase text-slate-400 font-bold">Balance</p>
                        <p className={`font-bold ${m.balance > 0 ? "text-rose-600" : "text-slate-700"}`}>{fmtUsd(m.balance)}</p>
                      </div>
                    </div>
                    {m.dueDate && (
                      <p className="text-[10px] text-slate-500 flex items-center gap-1">
                        <Calendar className="h-3 w-3 text-teal-600" />
                        Due: {new Date(m.dueDate).toLocaleDateString()}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <section className="rounded-2xl border border-rose-200/80 bg-white p-4 sm:p-5 shadow-2xs">
              <h3 className="text-sm font-bold text-rose-700 mb-3 flex items-center gap-1.5">
                <AlertTriangle className="h-4 w-4" /> Overdue Payments ({data.overduePayments.length})
              </h3>
              {data.overduePayments.length === 0 ? (
                <p className="text-xs text-slate-500">No overdue fees.</p>
              ) : (
                <div className="space-y-2">
                  {data.overduePayments.map((inv) => (
                    <div key={inv.id} className="rounded-xl border border-rose-100 bg-rose-50/50 p-3 flex items-center justify-between gap-2 text-xs">
                      <div>
                        <p className="font-bold text-slate-900">{inv.title}</p>
                        <p className="text-[10px] text-rose-700">
                          {inv.invoiceNumber} · Due {inv.dueDate ? new Date(inv.dueDate).toLocaleDateString() : "N/A"}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setSelectedInvoice(inv)}
                        className="rounded-lg bg-white border border-rose-200 px-2.5 py-1 text-[11px] font-bold text-rose-700 cursor-pointer"
                      >
                        {fmtUsd(inv.balance)}
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="rounded-2xl border border-teal-200/80 bg-white p-4 sm:p-5 shadow-2xs">
              <h3 className="text-sm font-bold text-[#0F766E] mb-3 flex items-center gap-1.5">
                <Clock className="h-4 w-4" /> Upcoming &amp; Open Balances ({data.upcomingPayments.length})
              </h3>
              {data.upcomingPayments.length === 0 ? (
                <p className="text-xs text-slate-500">No open upcoming balances.</p>
              ) : (
                <div className="space-y-2">
                  {data.upcomingPayments.map((inv) => (
                    <div key={inv.id} className="rounded-xl border border-teal-100 bg-teal-50/30 p-3 flex items-center justify-between gap-2 text-xs">
                      <div>
                        <p className="font-bold text-slate-900">{inv.title}</p>
                        <p className="text-[10px] text-slate-500">
                          {inv.invoiceNumber} {inv.dueDate ? `· Due ${new Date(inv.dueDate).toLocaleDateString()}` : ""}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setSelectedInvoice(inv)}
                        className="rounded-lg bg-white border border-teal-200 px-2.5 py-1 text-[11px] font-bold text-[#0F766E] cursor-pointer"
                      >
                        {fmtUsd(inv.balance)}
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        </div>
      )}

      {/* TAB 2: Invoices */}
      {activeTab === "INVOICES" && (
        <section className="rounded-2xl border border-slate-200/90 bg-white p-4 sm:p-5 shadow-2xs">
          <h2 className="text-sm font-bold text-slate-900 mb-3">All Fee Invoices</h2>
          {data.invoices.length === 0 ? (
            <p className="text-xs text-slate-500 py-8 text-center">No invoices recorded yet.</p>
          ) : (
            <div className="grid gap-3 md:grid-cols-2">
              {data.invoices.map((inv) => (
                <article key={inv.id} className="rounded-xl border border-slate-200 p-4 space-y-2.5 hover:border-teal-300 transition">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="font-mono text-[11px] font-bold text-[#0F766E]">{inv.invoiceNumber}</span>
                      <h3 className="font-bold text-sm text-slate-900">{inv.title}</h3>
                      <p className="text-[11px] text-slate-500">{inv.school} · {inv.year}</p>
                    </div>
                    <span className={`rounded-full border px-2.5 py-0.5 text-[10px] font-bold ${monthBadgeStyle(inv.status)}`}>
                      {inv.status.replaceAll("_", " ")}
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-2 rounded-lg bg-slate-50 p-2.5 text-center text-xs">
                    <div>
                      <p className="text-[10px] text-slate-400 font-bold uppercase">Net Due</p>
                      <p className="font-bold text-slate-900">{fmtUsd(inv.netDue)}</p>
                    </div>
                    <div>
                      <p className="text-[10px] text-slate-400 font-bold uppercase">Paid</p>
                      <p className="font-bold text-emerald-700">{fmtUsd(inv.paidAmount)}</p>
                    </div>
                    <div>
                      <p className="text-[10px] text-slate-400 font-bold uppercase">Balance</p>
                      <p className={`font-bold ${inv.balance > 0 ? "text-rose-600" : "text-slate-700"}`}>{fmtUsd(inv.balance)}</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedInvoice(inv)}
                    className="w-full rounded-xl border border-teal-200 bg-teal-50/50 hover:bg-teal-100/70 py-1.5 text-xs font-bold text-[#0F766E] cursor-pointer"
                  >
                    View Invoice Details
                  </button>
                </article>
              ))}
            </div>
          )}
        </section>
      )}

      {/* TAB 3: Payment History & Receipts */}
      {activeTab === "PAYMENTS" && (
        <section className="rounded-2xl border border-slate-200/90 bg-white p-4 sm:p-5 shadow-2xs">
          <h2 className="text-sm font-bold text-slate-900 mb-3">Payment History &amp; Receipts</h2>
          {data.payments.length === 0 ? (
            <p className="text-xs text-slate-500 py-8 text-center">No payments recorded yet.</p>
          ) : (
            <>
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-100 bg-slate-50 text-[10px] font-bold uppercase text-slate-500">
                    <tr>
                      <th className="px-3 py-2.5">Date</th>
                      <th className="px-3 py-2.5">Receipt #</th>
                      <th className="px-3 py-2.5">Invoice</th>
                      <th className="px-3 py-2.5">Method</th>
                      <th className="px-3 py-2.5">Reference</th>
                      <th className="px-3 py-2.5">Recorded By</th>
                      <th className="px-3 py-2.5">Amount</th>
                      <th className="px-3 py-2.5 text-right">Receipt</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.payments.map((p) => (
                      <tr key={p.id} className="hover:bg-teal-50/30">
                        <td className="px-3 py-2.5 text-slate-600">{new Date(p.createdAt).toLocaleDateString()}</td>
                        <td className="px-3 py-2.5 font-mono font-bold text-[#0F766E]">{p.receiptNumber}</td>
                        <td className="px-3 py-2.5 text-slate-800">{p.invoiceNumber}</td>
                        <td className="px-3 py-2.5">
                          <span className="rounded-md bg-teal-50 border border-teal-200 px-2 py-0.5 text-[10px] font-bold text-[#0F766E]">
                            {p.paymentMethod}
                          </span>
                        </td>
                        <td className="px-3 py-2.5 text-slate-500 font-mono text-[11px]">{p.transactionRef || "—"}</td>
                        <td className="px-3 py-2.5 text-slate-600">{p.recordedBy}</td>
                        <td className="px-3 py-2.5 font-bold text-emerald-700">{fmtUsd(p.amount)}</td>
                        <td className="px-3 py-2.5 text-right">
                          <button
                            type="button"
                            disabled={loadingReceipt}
                            onClick={() => void openReceipt(p.id)}
                            className="inline-flex items-center gap-1 rounded-lg border border-teal-200 bg-white px-2.5 py-1 text-[11px] font-bold text-[#0F766E] hover:bg-teal-50 cursor-pointer"
                          >
                            <Receipt className="h-3 w-3" /> View
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="grid gap-3 md:hidden">
                {data.payments.map((p) => (
                  <div key={p.id} className="rounded-xl border border-slate-200 p-3.5 space-y-2 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-mono font-bold text-[#0F766E]">{p.receiptNumber}</span>
                      <span className="font-black text-emerald-700">{fmtUsd(p.amount)}</span>
                    </div>
                    <p className="text-slate-600">{p.feeTitle} · {p.paymentMethod}</p>
                    <div className="flex items-center justify-between pt-2 border-t border-slate-100">
                      <span className="text-[10px] text-slate-400">{new Date(p.createdAt).toLocaleDateString()} · {p.branch}</span>
                      <button
                        type="button"
                        onClick={() => void openReceipt(p.id)}
                        className="rounded-lg bg-teal-50 px-2.5 py-1 text-[11px] font-bold text-[#0F766E] cursor-pointer"
                      >
                        Receipt
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </section>
      )}

      {/* TAB 4: Fee Status by Child */}
      {activeTab === "CHILDREN" && (
        <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {data.childrenSummary.map((c) => (
            <div key={c.studentId} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs space-y-3">
              <div>
                <span className="font-mono text-[10px] font-bold text-[#0F766E]">{c.permanentId}</span>
                <h3 className="font-bold text-sm text-slate-900">{c.name}</h3>
                <p className="text-[11px] text-slate-500">{c.school} · {c.level} {c.section}</p>
              </div>
              <div className="grid grid-cols-3 gap-2 rounded-xl bg-slate-50 p-2.5 text-center text-xs">
                <div>
                  <p className="text-[9px] font-bold uppercase text-slate-400">Expected</p>
                  <p className="font-bold text-slate-900">{fmtUsd(c.totalExpected)}</p>
                </div>
                <div>
                  <p className="text-[9px] font-bold uppercase text-slate-400">Paid</p>
                  <p className="font-bold text-emerald-700">{fmtUsd(c.totalPaid)}</p>
                </div>
                <div>
                  <p className="text-[9px] font-bold uppercase text-slate-400">Balance</p>
                  <p className={`font-bold ${c.outstandingBalance > 0 ? "text-rose-600" : "text-slate-700"}`}>{fmtUsd(c.outstandingBalance)}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setStudentId(c.studentId);
                  setActiveTab("OVERVIEW");
                }}
                className="w-full rounded-xl bg-[#0F766E] py-1.5 text-xs font-bold text-white cursor-pointer"
              >
                Inspect Child Fees
              </button>
            </div>
          ))}
        </section>
      )}

      {/* Invoice Details Modal */}
      {selectedInvoice && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/60 p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white p-5 sm:p-6 shadow-2xl border border-teal-200 space-y-4">
            <div className="flex items-start justify-between">
              <div>
                <span className="font-mono text-xs font-bold text-[#0F766E]">{selectedInvoice.invoiceNumber}</span>
                <h3 className="text-base font-bold text-slate-900">{selectedInvoice.title}</h3>
                <p className="text-xs text-slate-500">{selectedChild.name} · {selectedInvoice.school} · {selectedInvoice.year}</p>
              </div>
              <button type="button" onClick={() => setSelectedInvoice(null)} className="text-slate-400 hover:text-slate-600 cursor-pointer">
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-2 text-xs">
              <div className="flex justify-between"><span>Original Fee Amount</span><strong>{fmtUsd(selectedInvoice.originalAmount)}</strong></div>
              <div className="flex justify-between"><span>Approved Discounts</span><strong className="text-teal-700">-{fmtUsd(selectedInvoice.discountAmount)}</strong></div>
              <div className="flex justify-between"><span>Waivers</span><strong className="text-teal-700">-{fmtUsd(selectedInvoice.waiverAmount)}</strong></div>
              <div className="flex justify-between border-t border-slate-200 pt-2"><span>Total Amount Due</span><strong>{fmtUsd(selectedInvoice.netDue)}</strong></div>
              <div className="flex justify-between"><span>Total Amount Paid</span><strong className="text-emerald-700">{fmtUsd(selectedInvoice.paidAmount)}</strong></div>
              <div className="flex justify-between border-t border-slate-200 pt-2 text-sm">
                <span className="font-bold">Remaining Balance</span>
                <strong className={selectedInvoice.balance > 0 ? "text-rose-600" : "text-emerald-700"}>{fmtUsd(selectedInvoice.balance)}</strong>
              </div>
            </div>

            {selectedInvoice.payments.length > 0 && (
              <div className="space-y-1.5">
                <p className="text-xs font-bold text-slate-700">Payments Applied</p>
                {selectedInvoice.payments.map((p) => (
                  <div key={p.id} className="flex items-center justify-between rounded-lg border border-slate-100 px-3 py-2 text-xs">
                    <span>{p.receiptNumber} · {p.paymentMethod}</span>
                    <button type="button" onClick={() => void openReceipt(p.id)} className="font-bold text-[#0F766E] hover:underline cursor-pointer">
                      {fmtUsd(p.amount)} (Receipt)
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Official Payment Receipt Modal */}
      {receiptData && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/60 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-5 sm:p-6 shadow-2xl border border-teal-200 space-y-4">
            <div className="flex items-start justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="grid h-10 w-10 place-items-center rounded-xl bg-teal-50 text-[#0F766E]">
                  <ShieldCheck className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900">Payment Receipt</h3>
                  <p className="font-mono text-xs font-bold text-[#0F766E]">{receiptData.receiptNumber}</p>
                </div>
              </div>
              <button type="button" onClick={() => setReceiptData(null)} className="text-slate-400 hover:text-slate-600 cursor-pointer">
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-2 text-xs">
              <div className="flex justify-between"><span className="text-slate-500">Student</span><strong>{receiptData.studentName} ({receiptData.studentPermanentId})</strong></div>
              <div className="flex justify-between"><span className="text-slate-500">Branch</span><strong>{receiptData.branch}</strong></div>
              <div className="flex justify-between"><span className="text-slate-500">Invoice</span><strong>{receiptData.invoiceNumber} · {receiptData.feeTitle}</strong></div>
              <div className="flex justify-between"><span className="text-slate-500">Payment Method</span><strong>{receiptData.paymentMethod}</strong></div>
              <div className="flex justify-between"><span className="text-slate-500">Reference</span><strong className="font-mono">{receiptData.transactionRef || "N/A"}</strong></div>
              <div className="flex justify-between"><span className="text-slate-500">Payment Date</span><strong>{new Date(receiptData.paymentDate).toLocaleString()}</strong></div>
              <div className="flex justify-between"><span className="text-slate-500">Recorded By</span><strong>{receiptData.recordedBy}</strong></div>
              <div className="flex justify-between border-t border-slate-200 pt-2 text-sm">
                <span className="font-bold text-slate-800">Amount Paid</span>
                <strong className="text-[#0F766E] text-base">{fmtUsd(receiptData.amount)}</strong>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setReceiptData(null)}
              className="w-full rounded-xl bg-[#0F766E] py-2 text-xs font-bold text-white cursor-pointer"
            >
              Close Receipt
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
