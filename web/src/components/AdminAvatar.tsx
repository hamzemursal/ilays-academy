import { X } from "lucide-react";

// 1. Student Avatar Icon (Arday) - Uses /images/avatars/student-avatar.svg
export function StudentAvatarIcon({ className = "h-6 w-6" }: { className?: string }) {
  return (
    <img
      src="/images/avatars/student-avatar.svg"
      alt="Student avatar"
      className={`${className} object-cover`}
    />
  );
}

// 2. Parent Avatar Icon (Waalid) - Uses /images/avatars/parent-avatar.svg
export function ParentAvatarIcon({ className = "h-6 w-6" }: { className?: string }) {
  return (
    <img
      src="/images/avatars/parent-avatar.svg"
      alt="Parent avatar"
      className={`${className} object-cover`}
    />
  );
}

// 3. Teacher Avatar Icon (Macallin) - Uses /images/avatars/teacher-avatar.svg
export function TeacherAvatarIcon({ className = "h-6 w-6" }: { className?: string }) {
  return (
    <img
      src="/images/avatars/teacher-avatar.svg"
      alt="Teacher avatar"
      className={`${className} object-cover`}
    />
  );
}

// 4. Staff / Employee Avatar Icon (Shaqaale) - Uses /images/avatars/staff-avatar.svg
export function StaffAvatarIcon({ className = "h-6 w-6" }: { className?: string }) {
  return (
    <img
      src="/images/avatars/staff-avatar.svg"
      alt="Staff avatar"
      className={`${className} object-cover`}
    />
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
