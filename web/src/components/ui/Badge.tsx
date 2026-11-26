import React, { type ReactNode } from "react";

export type BadgeVariant = "success" | "warning" | "danger" | "info" | "neutral" | "primary";

export interface BadgeProps {
  variant?: BadgeVariant;
  dot?: boolean;
  pulse?: boolean;
  icon?: ReactNode;
  children: ReactNode;
  className?: string;
}

const variantStyles: Record<BadgeVariant, { bg: string; text: string; dot: string }> = {
  success: {
    bg: "bg-emerald-50 border border-emerald-200/70",
    text: "text-emerald-700",
    dot: "bg-emerald-500",
  },
  warning: {
    bg: "bg-amber-50 border border-amber-200/70",
    text: "text-amber-800",
    dot: "bg-amber-500",
  },
  danger: {
    bg: "bg-rose-50 border border-rose-200/70",
    text: "text-rose-700",
    dot: "bg-rose-500",
  },
  info: {
    bg: "bg-sky-50 border border-sky-200/70",
    text: "text-sky-700",
    dot: "bg-sky-500",
  },
  neutral: {
    bg: "bg-slate-100 border border-slate-200/70",
    text: "text-slate-700",
    dot: "bg-slate-400",
  },
  primary: {
    bg: "bg-blue-50 border border-blue-200/70",
    text: "text-blue-700",
    dot: "bg-blue-600",
  },
};

export function Badge({
  variant = "neutral",
  dot = false,
  pulse = false,
  icon,
  children,
  className = "",
}: BadgeProps) {
  const style = variantStyles[variant];

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold select-none ${style.bg} ${style.text} ${className}`}
    >
      {dot && (
        <span
          className={`h-1.5 w-1.5 rounded-full shrink-0 ${style.dot} ${pulse ? "animate-pulse" : ""}`}
        />
      )}
      {icon && <span className="shrink-0">{icon}</span>}
      <span className="truncate">{children}</span>
    </span>
  );
}

