import { useState } from "react";

export function fmtMoney(usd: number): string {
  return `$${Number(usd || 0).toLocaleString("en-US", {
    minimumFractionDigits: usd % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
}

export type TrendPoint = {
  label: string;
  expectedUsd: number;
  collectedUsd: number;
  outstandingUsd: number;
  collectionRate: number;
};

export function FinancialTrendsBarChart({
  data,
  emptyText = "No billing data for the selected filters.",
}: {
  data: TrendPoint[];
  emptyText?: string;
}) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  if (!data || data.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50/60 p-8 text-center text-xs text-slate-400">
        {emptyText}
      </div>
    );
  }

  const maxVal = Math.max(
    1,
    ...data.map((d) => Math.max(d.expectedUsd, d.collectedUsd, d.outstandingUsd)),
  );

  return (
    <div className="space-y-3">
      {/* Legend */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
        <div className="flex flex-wrap items-center gap-4">
          <span className="inline-flex items-center gap-1.5 font-semibold text-slate-600">
            <span className="h-2.5 w-2.5 rounded-sm bg-blue-600" />
            Expected
          </span>
          <span className="inline-flex items-center gap-1.5 font-semibold text-slate-600">
            <span className="h-2.5 w-2.5 rounded-sm bg-[#0F766E]" />
            Collected
          </span>
          <span className="inline-flex items-center gap-1.5 font-semibold text-slate-600">
            <span className="h-2.5 w-2.5 rounded-sm bg-rose-500" />
            Outstanding
          </span>
        </div>
        {hoveredIdx !== null && data[hoveredIdx] && (
          <div className="rounded-lg bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-white">
            {data[hoveredIdx].label}: Expected {fmtMoney(data[hoveredIdx].expectedUsd)} · Collected{" "}
            {fmtMoney(data[hoveredIdx].collectedUsd)} ({data[hoveredIdx].collectionRate}%)
          </div>
        )}
      </div>

      {/* Responsive Bar Columns */}
      <div className="overflow-x-auto pb-1">
        <div className="flex items-end gap-2.5 min-w-[420px] h-48 pt-4 px-1 border-b border-slate-200">
          {data.map((item, idx) => {
            const expH = Math.max(Math.round((item.expectedUsd / maxVal) * 140), item.expectedUsd > 0 ? 4 : 0);
            const colH = Math.max(Math.round((item.collectedUsd / maxVal) * 140), item.collectedUsd > 0 ? 4 : 0);
            const outH = Math.max(Math.round((item.outstandingUsd / maxVal) * 140), item.outstandingUsd > 0 ? 4 : 0);
            return (
              <div
                key={item.label}
                onMouseEnter={() => setHoveredIdx(idx)}
                onMouseLeave={() => setHoveredIdx(null)}
                className="flex-1 min-w-[46px] flex flex-col items-center gap-1.5 group cursor-pointer"
              >
                <div className="text-[10px] font-bold text-slate-500 group-hover:text-blue-700">
                  {item.collectionRate}%
                </div>
                <div className="flex items-end gap-1 h-36">
                  <div
                    className="w-2.5 rounded-t-md bg-blue-600/90 group-hover:bg-blue-700 transition-all"
                    style={{ height: `${expH}px` }}
                    title={`Expected: ${fmtMoney(item.expectedUsd)}`}
                  />
                  <div
                    className="w-2.5 rounded-t-md bg-[#0F766E] group-hover:bg-teal-600 transition-all"
                    style={{ height: `${colH}px` }}
                    title={`Collected: ${fmtMoney(item.collectedUsd)}`}
                  />
                  <div
                    className="w-2.5 rounded-t-md bg-rose-500/90 group-hover:bg-rose-600 transition-all"
                    style={{ height: `${outH}px` }}
                    title={`Outstanding: ${fmtMoney(item.outstandingUsd)}`}
                  />
                </div>
              </div>
            );
          })}
        </div>
        <div className="flex gap-2.5 min-w-[420px] px-1 pt-1.5">
          {data.map((item) => (
            <div key={item.label} className="flex-1 min-w-[46px] text-center text-[10px] font-semibold text-slate-500 truncate">
              {item.label}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

const METHOD_COLORS: Record<string, string> = {
  CASH: "#0F766E",
  ZAAD: "#2563EB",
  EDAHAB: "#D97706",
  SAHAL: "#7C3AED",
  BANK_TRANSFER: "#0284C7",
  OTHER: "#64748B",
};

export function PaymentMethodsDonut({
  methods,
}: {
  methods: Array<{ method: string; amountUsd: number; count: number; percentage: number }>;
}) {
  const totalUsd = methods.reduce((s, m) => s + m.amountUsd, 0);
  const nonZero = methods.filter((m) => m.amountUsd > 0);

  // Build SVG stroke-dasharray segments
  const radius = 50;
  const circumference = 2 * Math.PI * radius;
  let offset = 0;

  return (
    <div className="flex flex-col sm:flex-row items-center gap-5">
      <div className="relative h-36 w-36 shrink-0">
        <svg viewBox="0 0 130 130" className="h-full w-full -rotate-90">
          <circle cx="65" cy="65" r={radius} fill="none" stroke="#F1F5F9" strokeWidth="18" />
          {totalUsd > 0 &&
            nonZero.map((m) => {
              const segLen = (m.amountUsd / totalUsd) * circumference;
              const dashArray = `${segLen} ${circumference - segLen}`;
              const dashOffset = -offset;
              offset += segLen;
              return (
                <circle
                  key={m.method}
                  cx="65"
                  cy="65"
                  r={radius}
                  fill="none"
                  stroke={METHOD_COLORS[m.method] ?? "#64748B"}
                  strokeWidth="18"
                  strokeDasharray={dashArray}
                  strokeDashoffset={dashOffset}
                />
              );
            })}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="text-[10px] font-bold uppercase text-slate-400">Collected</span>
          <span className="text-sm font-black text-slate-900">{fmtMoney(totalUsd)}</span>
        </div>
      </div>

      <div className="flex-1 w-full grid grid-cols-1 sm:grid-cols-2 gap-2">
        {methods.map((m) => (
          <div
            key={m.method}
            className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50/70 px-3 py-2 text-xs"
          >
            <div className="flex items-center gap-2 min-w-0">
              <span
                className="h-2.5 w-2.5 rounded-full shrink-0"
                style={{ backgroundColor: METHOD_COLORS[m.method] ?? "#64748B" }}
              />
              <span className="font-bold text-slate-700 truncate">{m.method.replace("_", " ")}</span>
            </div>
            <div className="text-right shrink-0 ml-2">
              <div className="font-extrabold text-slate-900">{fmtMoney(m.amountUsd)}</div>
              <div className="text-[10px] text-slate-400">{m.percentage}% · {m.count}x</div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function EnrollmentLineChart({
  data,
  emptyText = "No enrollment history available.",
}: {
  data: Array<{ label: string; count: number }>;
  emptyText?: string;
}) {
  if (!data || data.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50/60 p-6 text-center text-xs text-slate-400">
        {emptyText}
      </div>
    );
  }

  const maxVal = Math.max(1, ...data.map((d) => d.count));
  const width = 420;
  const height = 140;
  const padX = 28;
  const padY = 18;
  const innerW = width - padX * 2;
  const innerH = height - padY * 2;

  const points = data.map((d, i) => {
    const x = data.length === 1 ? width / 2 : padX + (i / (data.length - 1)) * innerW;
    const y = padY + innerH - (d.count / maxVal) * innerH;
    return { x, y, ...d };
  });

  const polyline = points.map((p) => `${p.x},${p.y}`).join(" ");

  return (
    <div className="space-y-2">
      <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-36 overflow-visible">
        <line x1={padX} y1={padY + innerH} x2={width - padX} y2={padY + innerH} stroke="#E2E8F0" strokeWidth="1" />
        {points.length > 1 && (
          <polyline
            fill="none"
            stroke="#2563EB"
            strokeWidth="3"
            strokeLinecap="round"
            strokeLinejoin="round"
            points={polyline}
          />
        )}
        {points.map((p) => (
          <g key={p.label}>
            <circle cx={p.x} cy={p.y} r="4.5" fill="#0F766E" stroke="#FFFFFF" strokeWidth="2" />
            <text x={p.x} y={p.y - 10} textAnchor="middle" className="fill-slate-800 text-[10px] font-bold">
              {p.count}
            </text>
            <text x={p.x} y={height - 2} textAnchor="middle" className="fill-slate-500 text-[10px] font-semibold">
              {p.label}
            </text>
          </g>
        ))}
      </svg>
    </div>
  );
}

export function HorizontalComparisonBars({
  rows,
  emptyText = "No comparison data available.",
}: {
  rows: Array<{
    id: string;
    label: string;
    sublabel?: string;
    valueText: string;
    pct: number;
    tone?: "blue" | "teal" | "rose" | "amber";
  }>;
  emptyText?: string;
}) {
  if (!rows || rows.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50/60 p-6 text-center text-xs text-slate-400">
        {emptyText}
      </div>
    );
  }

  const barColors = {
    blue: "bg-blue-600",
    teal: "bg-[#0F766E]",
    rose: "bg-rose-500",
    amber: "bg-amber-500",
  };

  return (
    <div className="space-y-3">
      {rows.map((r) => (
        <div key={r.id} className="space-y-1">
          <div className="flex items-center justify-between gap-2 text-xs">
            <div className="min-w-0">
              <span className="font-bold text-slate-800 truncate block">{r.label}</span>
              {r.sublabel && <span className="text-[11px] text-slate-400 block truncate">{r.sublabel}</span>}
            </div>
            <span className="font-extrabold text-slate-900 shrink-0">{r.valueText}</span>
          </div>
          <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-500 ${barColors[r.tone ?? "blue"]}`}
              style={{ width: `${Math.min(100, Math.max(0, r.pct))}%` }}
            />
          </div>
        </div>
      ))}
    </div>
  );
}
