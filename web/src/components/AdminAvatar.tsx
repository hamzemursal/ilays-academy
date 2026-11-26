import { X } from "lucide-react";

// 1. Student Avatar Icon (Arday) - Graduation mortarboard cap, cheerful youth expression, school uniform
export function StudentAvatarIcon({ className = "h-6 w-6" }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg" className={className}>
      <defs>
        <linearGradient id="studentAvatarGrad" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#2563EB" />
          <stop offset="100%" stopColor="#1D4ED8" />
        </linearGradient>
      </defs>
      <circle cx="32" cy="32" r="32" fill="url(#studentAvatarGrad)" />
      <circle cx="32" cy="32" r="30.5" fill="none" stroke="#60A5FA" strokeWidth="1" opacity="0.3" />
      <path d="M 12 60 C 12 47 21 41 32 41 C 43 41 52 47 52 60 Z" fill="#1E3A8A" />
      <polygon points="32,41 24,49 27,49 32,45 37,49 40,49" fill="#FFFFFF" />
      <path d="M 18 45 L 21 60" stroke="#38BDF8" strokeWidth="2.5" strokeLinecap="round" />
      <path d="M 46 45 L 43 60" stroke="#38BDF8" strokeWidth="2.5" strokeLinecap="round" />
      <rect x="29" y="34" width="6" height="8" fill="#F8FAFC" rx="1" />
      <circle cx="32" cy="25" r="9" fill="#F1F5F9" />
      <path d="M 29.5 27 Q 32 30 34.5 27" fill="none" stroke="#64748B" strokeWidth="1.2" strokeLinecap="round" />
      <circle cx="28.5" cy="23.5" r="1.1" fill="#475569" />
      <circle cx="35.5" cy="23.5" r="1.1" fill="#475569" />
      <path d="M 23 18 Q 32 21 41 18 L 40 14 Q 32 17 24 14 Z" fill="#0F172A" />
      <polygon points="32,8 49,14 32,20 15,14" fill="#0F172A" stroke="#38BDF8" strokeWidth="0.8" />
      <circle cx="32" cy="14" r="1.8" fill="#FACC15" />
      <path d="M 32 14 Q 40 16 43 23" fill="none" stroke="#FACC15" strokeWidth="1.5" strokeLinecap="round" />
      <rect x="41.5" y="23" width="3" height="4" rx="1" fill="#EAB308" />
    </svg>
  );
}

// 2. Parent Avatar Icon (Waalid) - Adult guardian profile with warm emerald theme & heart family pin
export function ParentAvatarIcon({ className = "h-6 w-6" }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg" className={className}>
      <defs>
        <linearGradient id="parentAvatarGrad" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#059669" />
          <stop offset="100%" stopColor="#047857" />
        </linearGradient>
      </defs>
      <circle cx="32" cy="32" r="32" fill="url(#parentAvatarGrad)" />
      <circle cx="32" cy="32" r="30.5" fill="none" stroke="#6EE7B7" strokeWidth="1" opacity="0.3" />
      <path d="M 11 60 C 11 44 20 37 32 37 C 44 37 53 44 53 60 Z" fill="#064E3B" />
      <polygon points="32,37 25,48 32,45 39,48" fill="#FFFFFF" />
      <polygon points="32,45 28,58 32,60 36,58" fill="#A7F3D0" />
      <rect x="29" y="30" width="6" height="8" fill="#F8FAFC" rx="1" />
      <circle cx="32" cy="22" r="9.5" fill="#F1F5F9" />
      <path d="M 22 21 C 22 13 26 11 32 11 C 38 11 42 13 42 21 C 42 23 41 24 40 22 C 38 16 35 15 32 15 C 29 15 26 16 24 22 C 23 24 22 23 22 21 Z" fill="#022C22" />
      <path d="M 29 24.5 Q 32 27.5 35 24.5" fill="none" stroke="#047857" strokeWidth="1.3" strokeLinecap="round" />
      <circle cx="28.5" cy="20.5" r="1.1" fill="#064E3B" />
      <circle cx="35.5" cy="20.5" r="1.1" fill="#064E3B" />
      <g transform="translate(41, 46) scale(0.75)">
        <circle cx="0" cy="0" r="7" fill="#F59E0B" />
        <path d="M -3.5 -1.5 C -3.5 -3.5 -1 -3.5 0 -1.5 C 1 -3.5 3.5 -3.5 3.5 -1.5 C 3.5 1 0 4.5 0 4.5 C 0 4.5 -3.5 1 -3.5 -1.5 Z" fill="#FFFFFF" />
      </g>
    </svg>
  );
}

// 3. Teacher Avatar Icon (Macallin) - Scholarly eyeglasses, academic necktie, golden pen in pocket
export function TeacherAvatarIcon({ className = "h-6 w-6" }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg" className={className}>
      <defs>
        <linearGradient id="teacherAvatarGrad" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#4F46E5" />
          <stop offset="100%" stopColor="#4338CA" />
        </linearGradient>
      </defs>
      <circle cx="32" cy="32" r="32" fill="url(#teacherAvatarGrad)" />
      <circle cx="32" cy="32" r="30.5" fill="none" stroke="#A5B4FC" strokeWidth="1" opacity="0.3" />
      <path d="M 11 60 C 11 44 20 37 32 37 C 44 37 53 44 53 60 Z" fill="#1E1B4B" />
      <polygon points="32,37 25,48 39,48" fill="#FFFFFF" />
      <polygon points="30.5,41 33.5,41 34.5,53 32,58 29.5,53" fill="#38BDF8" />
      <polygon points="30,40 34,40 33,42 31,42" fill="#0284C7" />
      <path d="M 23 39 L 29 52" stroke="#312E81" strokeWidth="2" strokeLinecap="round" />
      <path d="M 41 39 L 35 52" stroke="#312E81" strokeWidth="2" strokeLinecap="round" />
      <rect x="29" y="30" width="6" height="8" fill="#F8FAFC" rx="1" />
      <circle cx="32" cy="22" r="9.5" fill="#F1F5F9" />
      <path d="M 22 20 C 22 12 27 10 32 10 C 37 10 42 12 42 20 C 40 18 37 14 32 14 C 27 14 24 18 22 20 Z" fill="#1E1B4B" />
      <g stroke="#F59E0B" strokeWidth="1.3" fill="none">
        <rect x="24.5" y="19" width="6.5" height="5.5" rx="2" fill="#FFFFFF" fillOpacity="0.3" />
        <rect x="33" y="19" width="6.5" height="5.5" rx="2" fill="#FFFFFF" fillOpacity="0.3" />
        <line x1="31" y1="21.5" x2="33" y2="21.5" />
        <line x1="24.5" y1="21.5" x2="22.5" y2="20.5" />
        <line x1="39.5" y1="21.5" x2="41.5" y2="20.5" />
      </g>
      <circle cx="27.8" cy="21.5" r="1" fill="#1E1B4B" />
      <circle cx="36.2" cy="21.5" r="1" fill="#1E1B4B" />
      <path d="M 29.5 26 Q 32 28.5 34.5 26" fill="none" stroke="#4F46E5" strokeWidth="1.2" strokeLinecap="round" />
      <g transform="translate(19, 44)">
        <rect x="0" y="0" width="2" height="7" fill="#F59E0B" rx="1" />
        <circle cx="1" cy="0" r="1" fill="#FBBF24" />
      </g>
    </svg>
  );
}

// 4. Staff / Employee Avatar Icon (Shaqaale) - Executive blazer, royal blue tie, employee ID card lanyard badge
export function StaffAvatarIcon({ className = "h-6 w-6" }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg" className={className}>
      <defs>
        <linearGradient id="staffAvatarGrad" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#1E293B" />
          <stop offset="100%" stopColor="#0F172A" />
        </linearGradient>
        <linearGradient id="staffTieGrad" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#2563EB" />
          <stop offset="100%" stopColor="#1D4ED8" />
        </linearGradient>
      </defs>
      <circle cx="32" cy="32" r="32" fill="url(#staffAvatarGrad)" />
      <circle cx="32" cy="32" r="30.5" fill="none" stroke="#475569" strokeWidth="1" opacity="0.4" />
      <path d="M 10 59 C 10 44 20 37 32 37 C 44 37 54 44 54 59 Z" fill="#334155" />
      <path d="M 25 36 L 32 46 L 39 36 Z" fill="#FFFFFF" />
      <path d="M 30.5 39 L 33.5 39 L 34.5 50 L 32 55 L 29.5 50 Z" fill="url(#staffTieGrad)" />
      <polygon points="30,38 34,38 33,40 31,40" fill="#1D4ED8" />
      <path d="M 10 59 C 10 45 19 37 26 36 L 32 47 L 24 59 Z" fill="#0F172A" />
      <path d="M 54 59 C 54 45 45 37 38 36 L 32 47 L 40 59 Z" fill="#0F172A" />
      <path d="M 26 36 L 28.5 45" stroke="#475569" strokeWidth="0.8" strokeLinecap="round" />
      <path d="M 38 36 L 35.5 45" stroke="#475569" strokeWidth="0.8" strokeLinecap="round" />
      <rect x="29" y="29" width="6" height="8" fill="#CBD5E1" />
      <circle cx="32" cy="21" r="9.5" fill="#E2E8F0" />
      <path d="M 22 20 C 22 12 26 10 32 10 C 38 10 42 12 42 20 C 40 17 36 14 32 14 C 28 14 24 17 22 20 Z" fill="#0F172A" />
      <g transform="translate(39, 45)">
        <path d="M -3 -12 L 0 0" stroke="#3B82F6" strokeWidth="1.2" />
        <rect x="-4" y="0" width="9" height="12" rx="1.5" fill="#FFFFFF" stroke="#94A3B8" strokeWidth="0.8" />
        <rect x="-2.5" y="1.5" width="6" height="4" fill="#3B82F6" rx="0.5" />
        <line x1="-2.5" y1="7" x2="3.5" y2="7" stroke="#64748B" strokeWidth="0.8" />
        <line x1="-2.5" y1="9" x2="1.5" y2="9" stroke="#64748B" strokeWidth="0.8" />
      </g>
    </svg>
  );
}

// 5. Classic Admin Icon (Person In Suit)
export function PersonInSuitIcon({ className = "h-6 w-6" }: { className?: string }) {
  return <StaffAvatarIcon className={className} />;
}

export function ImageViewerModal({
  isOpen,
  onClose,
  src,
  title,
  subtitle,
}: {
  isOpen: boolean;
  onClose: () => void;
  src?: string | null;
  title?: string;
  subtitle?: string;
}) {
  if (!isOpen || !src) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/85 backdrop-blur-md animate-in fade-in duration-200"
      onClick={onClose}
    >
      <div
        className="relative max-w-xl w-full bg-slate-900 border border-slate-800 rounded-3xl p-4 sm:p-5 shadow-2xl overflow-hidden flex flex-col items-center"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="w-full flex items-center justify-between pb-3 border-b border-slate-800 px-1">
          <div className="min-w-0">
            <h3 className="text-sm sm:text-base font-bold text-white truncate">{title || "Profile Picture"}</h3>
            {subtitle && <p className="text-xs text-indigo-400 font-mono mt-0.5">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="grid h-8 w-8 place-items-center rounded-xl bg-slate-800 text-slate-300 hover:bg-slate-700 hover:text-white transition cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="my-4 max-h-[70vh] w-full flex items-center justify-center overflow-hidden rounded-2xl bg-black/40 p-2">
          <img
            src={src}
            alt={title || "Profile"}
            className="max-h-[65vh] max-w-full object-contain rounded-xl shadow-lg ring-1 ring-white/10"
          />
        </div>

        <div className="w-full flex items-center justify-between pt-2 border-t border-slate-800 text-xs text-slate-400 px-1">
          <span>Click outside or press Close to dismiss</span>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl bg-slate-800 hover:bg-slate-700 px-4 py-2 text-xs font-semibold text-white transition cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}

// Helper to render the appropriate role-based icon when without a photo
export function RoleAvatarIcon({
  role,
  className = "h-full w-full",
}: {
  role?: string;
  className?: string;
}) {
  const normalized = (role || "").toUpperCase();

  if (normalized === "STUDENT" || normalized === "ARDAY") {
    return <StudentAvatarIcon className={className} />;
  }

  if (normalized === "PARENT" || normalized === "WAALID") {
    return <ParentAvatarIcon className={className} />;
  }

  if (normalized === "TEACHER" || normalized === "MACALLIN") {
    return <TeacherAvatarIcon className={className} />;
  }

  if (
    normalized === "STAFF" ||
    normalized === "EMPLOYEE" ||
    normalized === "SHAQAALE" ||
    normalized === "ACCOUNTANT" ||
    normalized === "GLOBAL_EMPLOYEE"
  ) {
    return <StaffAvatarIcon className={className} />;
  }

  // School Admin / Super Admin default
  return <StaffAvatarIcon className={className} />;
}

export function AdminAvatar({
  photoUrl,
  name,
  role,
  size = "md",
  className = "",
  onClick,
}: {
  photoUrl?: string | null;
  name?: string;
  role?: string;
  size?: "xs" | "sm" | "md" | "lg" | "xl";
  className?: string;
  onClick?: () => void;
}) {
  const sizeClasses = {
    xs: "h-7 w-7",
    sm: "h-8 w-8",
    md: "h-10 w-10",
    lg: "h-14 w-14",
    xl: "h-20 w-20",
  };

  const currentSize = sizeClasses[size] || sizeClasses.md;
  const clickableClasses = onClick ? "cursor-pointer hover:opacity-90 hover:ring-2 hover:ring-blue-400 hover:scale-105 transition-all" : "";

  if (photoUrl) {
    return (
      <img
        src={photoUrl}
        alt={name || "User profile"}
        onClick={onClick}
        className={`${currentSize} rounded-full object-cover border-2 border-white shadow-sm ring-1 ring-slate-200 ${clickableClasses} ${className}`}
      />
    );
  }

  // Fallback to distinct, custom SVG icon tailored for each user role!
  return (
    <div
      onClick={onClick}
      className={`${currentSize} rounded-full overflow-hidden shrink-0 border-2 border-white shadow-sm ring-1 ring-slate-200 ${clickableClasses} ${className}`}
      title={name ? `${name} (${role || "User"})` : (role || "Profile")}
    >
      <RoleAvatarIcon role={role} className="h-full w-full" />
    </div>
  );
}
