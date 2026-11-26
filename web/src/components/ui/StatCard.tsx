import React, { type ReactNode } from "react";

export interface StatCardProps {
  label: string;
  value: string | number;
  icon: ReactNode;
  tone?: "blue" | "emerald" | "amber" | "rose" | "purple" | "indigo" | "slate";
  subtitle?: string;
  trend?: {
    value: string;
    isPositive?: boolean;
  };
  className?: string;
  onClick?: () => void;
}

const toneStyles: Record<
  NonNullable<StatCardProps["tone"]>,
  { iconBg: string; iconText: string; ring: string }
> = {
  blue: { iconBg: "bg-blue-50", iconText: "text-blue-600", ring: "ring-blue-100/60" },
  emerald: { iconBg: "bg-emerald-50", iconText: "text-emerald-600", ring: "ring-emerald-100/60" },
  amber: { iconBg: "bg-amber-50", iconText: "text-amber-600", ring: "ring-amber-100/60" },
  rose: { iconBg: "bg-rose-50", iconText: "text-rose-600", ring: "ring-rose-100/60" },
  purple: { iconBg: "bg-purple-50", iconText: "text-purple-600", ring: "ring-purple-100/60" },
  indigo: { iconBg: "bg-indigo-50", iconText: "text-indigo-600", ring: "ring-indigo-100/60" },
  slate: { iconBg: "bg-slate-100", iconText: "text-slate-600", ring: "ring-slate-200/60" },
};

export function StatCard({
  label,
  value,
  icon,
  tone = "blue",
  subtitle,
  trend,
  className = "",
  onClick,
}: StatCardProps) {
  const t = toneStyles[tone];

  return (
    <article
      onClick={onClick}
      className={`flex items-center gap-3 rounded-2xl border border-slate-200/80 bg-white p-3.5 sm:p-4 shadow-xs transition-all duration-150 ${
        onClick ? "cursor-pointer hover:border-blue-300 hover:shadow-sm" : ""
      } ${className}`}
    >
      <div
        className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl ${t.iconBg} ${t.iconText} ring-1 ${t.ring}`}
      >
        {icon}
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline justify-between gap-1">
          <p className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 leading-tight">
            {value}
          </p>
          {trend ? (
            <span
              className={`text-[11px] font-semibold ${
                trend.isPositive ? "text-emerald-600" : "text-rose-600"
              }`}
            >
              {trend.value}
            </span>
          ) : null}
        </div>
        <p className="truncate text-xs font-semibold text-slate-500 mt-0.5">{label}</p>
        {subtitle ? (
          <p className="truncate text-[11px] text-slate-400 mt-0.5">{subtitle}</p>
        ) : null}
      </div>
    </article>
  );
}

export function Card({
  className = "",
  children,
  onClick,
}: {
  className?: string;
  children: ReactNode;
  onClick?: () => void;
}) {
  return (
    <div
      onClick={onClick}
      className={`rounded-2xl border border-slate-200/80 bg-white p-4 sm:p-5 shadow-xs transition-all ${
        onClick ? "cursor-pointer hover:border-blue-300 hover:shadow-sm" : ""
      } ${className}`}
    >
      {children}
    </div>
  );
}

