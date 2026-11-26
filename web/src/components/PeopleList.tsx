import type { ReactNode } from "react";
import { RoleAvatarIcon } from "./AdminAvatar";

const avatarColors = ["bg-orange-400", "bg-teal-500", "bg-blue-500", "bg-sky-500", "bg-rose-400", "bg-emerald-500"];

export function initials(name: string) {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]?.toUpperCase() ?? "").join("") || "?";
}

export function avatarTone(seed: string) {
  let hash = 0;
  for (let index = 0; index < seed.length; index += 1) hash = (hash + seed.charCodeAt(index)) % avatarColors.length;
  return avatarColors[hash];
}

export function Avatar({
  name,
  seed,
  photoUrl,
  role,
  size = "md",
}: {
  name: string;
  seed?: string;
  photoUrl?: string | null;
  role?: string;
  size?: "sm" | "md" | "lg";
}) {
  const box = size === "sm" ? "h-9 w-9 text-xs" : size === "lg" ? "h-14 w-14 text-base" : "h-11 w-11 text-sm";
  if (photoUrl) {
    return <img src={photoUrl} alt={name} className={`${box} rounded-full object-cover border border-slate-200 shadow-2xs`} />;
  }

  let effectiveRole = role;
  if (!effectiveRole && seed) {
    const s = seed.toUpperCase();
    if (s.startsWith("510-") || s.startsWith("STD-") || s.startsWith("STU-")) {
      effectiveRole = "STUDENT";
    } else if (s.startsWith("TCH-") || s.startsWith("TEA-")) {
      effectiveRole = "TEACHER";
    } else if (s.startsWith("PRN-") || s.startsWith("PAR-") || s.startsWith("GRD-")) {
      effectiveRole = "PARENT";
    } else if (s.startsWith("EMP-") || s.startsWith("STF-")) {
      effectiveRole = "STAFF";
    }
  }

  if (effectiveRole) {
    return (
      <div className={`overflow-hidden rounded-full shrink-0 border border-slate-200 shadow-2xs ${box}`} title={name}>
        <RoleAvatarIcon role={effectiveRole} className="h-full w-full" />
      </div>
    );
  }

  return (
    <div className={`grid ${box} place-items-center rounded-full font-semibold text-white ${avatarTone(seed || name)}`}>
      {initials(name)}
    </div>
  );
}

export function FilterBar({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <div className={`grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 rounded-2xl border border-slate-200/80 bg-white p-3 sm:p-3.5 shadow-xs ${className}`}>
      {children}
    </div>
  );
}

export function filterInputClass() {
  return "h-10 w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 text-xs sm:text-sm font-medium text-slate-800 outline-none transition focus:border-blue-600 focus:bg-white focus:ring-2 focus:ring-blue-100";
}

export function DataTable({
  headers,
  children,
  empty,
  className = "",
}: {
  headers: string[];
  children: ReactNode;
  empty?: string;
  className?: string;
}) {
  return (
    <div className={`overflow-x-auto rounded-2xl border border-slate-200/80 bg-white shadow-xs ${className}`}>
      <table className="w-full text-left text-sm text-slate-700">
        <thead className="bg-slate-50/80 text-xs font-semibold text-slate-500 uppercase tracking-wider border-b border-slate-100">
          <tr>
            {headers.map((header) => (
              <th key={header} className="px-4 py-3 font-semibold whitespace-nowrap">{header}</th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">{children}</tbody>
      </table>
      {empty ? <p className="border-t border-slate-100 px-4 py-8 text-center text-sm text-slate-500">{empty}</p> : null}
    </div>
  );
}

export function FeeBadge({ balance, status }: { balance: number; status: string }) {
  if (status === "NONE") return <span className="text-slate-400">—</span>;
  const tone =
    status === "PAID"
      ? "bg-emerald-100 text-emerald-700"
      : status === "PARTIAL"
        ? "bg-amber-100 text-amber-700"
        : "bg-rose-100 text-rose-700";
  return (
    <span className={`rounded-full px-2.5 py-1 text-xs font-medium ${tone}`}>
      {balance.toLocaleString()} · {status}
    </span>
  );
}
