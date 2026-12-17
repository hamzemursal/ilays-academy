import { useEffect, useState } from "react";
import { BarChart3, ChevronDown, ChevronUp, RefreshCw } from "lucide-react";
import { api } from "../lib/api";

type FinancialSummaryResponse = {
  academicYears: Array<{ id: string; name: string; isCurrent: boolean }>;
  selectedAcademicYear: { id: string; name: string } | null;
  selectedMonth: string;
  yearlySummary: {
    totalExpectedCents: number;
    totalCollectedCents: number;
    outstandingBalanceCents: number;
    collectionRatePct: number;
  };
  selectedMonthSummary: {
    month: string;
    expectedCents: number;
    collectedCents: number;
    cashCollectedInMonthCents: number;
    outstandingCents: number;
    collectionRatePct: number;
  };
  paymentMethodBreakdown: Array<{
    method: string;
    allocatedToMonthCents: number;
    cashInMonthCents: number;
  }>;
  monthlyTable: Array<{
    month: string;
    expectedCents: number;
    collectedCents: number;
    outstandingCents: number;
    collectionRatePct: number;
  }>;
};

const MONTHS = [
  "JULY",
  "AUGUST",
  "SEPTEMBER",
  "OCTOBER",
  "NOVEMBER",
  "DECEMBER",
  "JANUARY",
  "FEBRUARY",
  "MARCH",
  "APRIL",
  "MAY",
  "JUNE",
];

function usd(cents: number | null | undefined) {
  return `$${((cents ?? 0) / 100).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function methodLabel(method: string) {
  switch (method) {
    case "ZAAD":
      return "ZAAD";
    case "EDAHAB":
      return "E-Dahab";
    case "SAHAL":
      return "SAHAL";
    case "BANK_TRANSFER":
      return "Bank Transfer";
    case "OTHER":
      return "Other";
    default:
      return "Cash";
  }
}

export function MonthlyYearlySummaryPanel({ refreshKey = 0 }: { refreshKey?: number }) {
  const [expanded, setExpanded] = useState(true);
  const [yearId, setYearId] = useState("");
  const [month, setMonth] = useState("AUGUST");
  const [data, setData] = useState<FinancialSummaryResponse | null>(null);
  const [loading, setLoading] = useState(false);

  async function load(nextYearId = yearId, nextMonth = month) {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (nextYearId) qs.set("academicYearId", nextYearId);
      if (nextMonth) qs.set("month", nextMonth);
      const res = await api<FinancialSummaryResponse>(`/api/v1/fees/financial-summary?${qs.toString()}`);
      setData(res);
      if (!nextYearId && res.selectedAcademicYear?.id) {
        setYearId(res.selectedAcademicYear.id);
      }
    } catch {
      // keep existing UI resilient
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load(yearId, month);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [yearId, month, refreshKey]);

  return (
    <section className="rounded-3xl border border-slate-200/80 bg-white p-5 sm:p-6 shadow-xs space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="grid h-9 w-9 place-items-center rounded-xl bg-teal-50 text-[#0F766E]">
            <BarChart3 className="h-4 w-4" />
          </div>
          <div>
            <h2 className="text-base font-black text-slate-900">Monthly &amp; Yearly Financial Summary</h2>
            <p className="text-xs text-slate-500">
              Reconciled monthly collections, payment method breakdown, and full academic-year totals.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {data && data.academicYears.length > 0 && (
            <select
              aria-label="Summary Academic Year"
              value={yearId}
              onChange={(e) => setYearId(e.target.value)}
              className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-800 outline-none focus:border-[#0F766E] cursor-pointer"
            >
              {data.academicYears.map((y) => (
                <option key={y.id} value={y.id}>
                  {y.name}{y.isCurrent ? " (Current)" : ""}
                </option>
              ))}
            </select>
          )}
          <select
            aria-label="Summary Month"
            value={month}
            onChange={(e) => setMonth(e.target.value)}
            className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-800 outline-none focus:border-[#0F766E] cursor-pointer"
          >
            {MONTHS.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => void load(yearId, month)}
            className="inline-flex items-center gap-1 rounded-xl border border-slate-200 px-2.5 py-1.5 text-xs font-bold text-slate-600 hover:bg-slate-50 cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
          </button>
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="inline-flex items-center gap-1 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            {expanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
            {expanded ? "Hide" : "Show"}
          </button>
        </div>
      </div>

      {expanded && data && (
        <div className="space-y-4 pt-2 border-t border-slate-100">
          {/* Selected Month KPIs + Yearly Summary */}
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
            <div className="rounded-2xl border border-slate-200/80 bg-slate-50/70 p-3.5">
              <p className="text-[10px] font-bold uppercase text-slate-500">{data.selectedMonth} Expected</p>
              <p className="mt-1 text-lg font-black text-slate-900">{usd(data.selectedMonthSummary.expectedCents)}</p>
            </div>
            <div className="rounded-2xl border border-emerald-200/80 bg-emerald-50/60 p-3.5">
              <p className="text-[10px] font-bold uppercase text-emerald-800">{data.selectedMonth} Collected</p>
              <p className="mt-1 text-lg font-black text-emerald-950">{usd(data.selectedMonthSummary.collectedCents)}</p>
              <p className="text-[10px] text-emerald-700 mt-0.5">
                Cash in month: {usd(data.selectedMonthSummary.cashCollectedInMonthCents)}
              </p>
            </div>
            <div className="rounded-2xl border border-rose-200/80 bg-rose-50/60 p-3.5">
              <p className="text-[10px] font-bold uppercase text-rose-800">{data.selectedMonth} Outstanding</p>
              <p className="mt-1 text-lg font-black text-rose-950">{usd(data.selectedMonthSummary.outstandingCents)}</p>
            </div>
            <div className="rounded-2xl border border-teal-200/80 bg-teal-50/60 p-3.5">
              <p className="text-[10px] font-bold uppercase text-[#0F766E]">{data.selectedMonth} Rate</p>
              <p className="mt-1 text-lg font-black text-teal-950">{data.selectedMonthSummary.collectionRatePct}%</p>
            </div>
            <div className="rounded-2xl border border-blue-200/80 bg-blue-50/60 p-3.5 col-span-2 lg:col-span-1">
              <p className="text-[10px] font-bold uppercase text-blue-800">
                {data.selectedAcademicYear?.name} Year Total
              </p>
              <p className="mt-1 text-lg font-black text-blue-950">{usd(data.yearlySummary.totalCollectedCents)}</p>
              <p className="text-[10px] text-blue-700 mt-0.5">
                of {usd(data.yearlySummary.totalExpectedCents)} ({data.yearlySummary.collectionRatePct}%)
              </p>
            </div>
          </div>

          {/* Payment Method Breakdown */}
          <div className="rounded-2xl border border-slate-200/80 bg-slate-50/50 p-3.5 space-y-2">
            <p className="text-[11px] font-extrabold uppercase tracking-wider text-slate-600">
              {data.selectedMonth} Payment Method Breakdown (Net Active Allocations)
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
              {data.paymentMethodBreakdown.map((pm) => (
                <div key={pm.method} className="rounded-xl border border-slate-200 bg-white p-2.5">
                  <p className="text-[10px] font-bold uppercase text-slate-500">{methodLabel(pm.method)}</p>
                  <p className="mt-0.5 text-sm font-black text-slate-900">{usd(pm.allocatedToMonthCents)}</p>
                </div>
              ))}
            </div>
          </div>

          {/* 12-Month Breakdown Table */}
          <div className="overflow-x-auto rounded-2xl border border-slate-200/80">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-[11px] font-bold uppercase text-slate-500 border-b border-slate-100">
                <tr>
                  <th className="px-4 py-2.5">Month</th>
                  <th className="px-4 py-2.5 text-right">Expected</th>
                  <th className="px-4 py-2.5 text-right">Collected</th>
                  <th className="px-4 py-2.5 text-right">Outstanding</th>
                  <th className="px-4 py-2.5 text-right">Collection Rate</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.monthlyTable.map((row) => (
                  <tr
                    key={row.month}
                    onClick={() => setMonth(row.month)}
                    className={`cursor-pointer transition ${row.month === data.selectedMonth ? "bg-teal-50/60 font-semibold" : "hover:bg-slate-50/70"}`}
                  >
                    <td className="px-4 py-2 font-bold text-slate-900">{row.month}</td>
                    <td className="px-4 py-2 text-right text-slate-800">{usd(row.expectedCents)}</td>
                    <td className="px-4 py-2 text-right font-bold text-emerald-700">{usd(row.collectedCents)}</td>
                    <td className={`px-4 py-2 text-right font-bold ${row.outstandingCents > 0 ? "text-rose-600" : "text-slate-600"}`}>
                      {usd(row.outstandingCents)}
                    </td>
                    <td className="px-4 py-2 text-right font-bold text-[#0F766E]">{row.collectionRatePct}%</td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="bg-slate-50 border-t-2 border-slate-200 font-black text-slate-900">
                <tr>
                  <td className="px-4 py-2.5">YEARLY TOTAL ({data.selectedAcademicYear?.name})</td>
                  <td className="px-4 py-2.5 text-right">{usd(data.yearlySummary.totalExpectedCents)}</td>
                  <td className="px-4 py-2.5 text-right text-emerald-700">{usd(data.yearlySummary.totalCollectedCents)}</td>
                  <td className="px-4 py-2.5 text-right text-rose-600">{usd(data.yearlySummary.outstandingBalanceCents)}</td>
                  <td className="px-4 py-2.5 text-right text-[#0F766E]">{data.yearlySummary.collectionRatePct}%</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      )}
    </section>
  );
}
