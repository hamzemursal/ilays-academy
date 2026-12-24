import { useEffect, useState, useRef } from "react";
import { Link } from "react-router-dom";
import {
  Briefcase,
  Building2,
  Calendar,
  Camera,
  CheckCircle2,
  Clock,
  ClipboardCheck,
  Eye,
  EyeOff,
  Globe,
  KeyRound,
  Lock,
  Mail,
  MapPin,
  Megaphone,
  Phone,
  Shield,
  Sparkles,
  Trash2,
  User,
  Users,
  AlertCircle,
  X,
  ChevronRight,
  ArrowRight,
  FileText,
  Wallet,
  School,
  DollarSign,
  ShieldCheck,
  Pencil,
  GraduationCap,
  IdCard,
} from "lucide-react";
import { api, type SessionUser } from "../lib/api";
import { AdminAvatar } from "../components/AdminAvatar";
import { formatBranch } from "../lib/branchUtils";
import { VisitorManagementModule } from "../components/VisitorManagementModule";
import { EmployeeScheduleModule } from "../components/EmployeeScheduleModule";
import { EmployeeOperationsModule } from "../components/EmployeeOperationsModule";

export type StaffPortalProfile = {
  id: string;
  publicId: string;
  firstName: string;
  lastName: string;
  name: string;
  email: string;
  phone: string;
  photoUrl: string | null;
  qualification?: string | null;
  nationalId?: string | null;
  createdAt?: string;
  joinedAt: string;
  dateOfBirth: string | null;
  gender: string | null;
  address: string | null;
  designation: string;
  description?: string | null;
  categoryName: string | null;
  positionName: string;
  positionDescription: string | null;
  school: { id: string; name: string } | null;
  organizationName: string;
  schoolStatus: string;
  globalStatus: string;
  accountStatus: string;
  salary?: {
    baseSalary: number;
    currency: string;
    payFrequency: string;
    startDate: string;
  } | null;
  employments: Array<{
    id: string;
    schoolId: string;
    schoolName: string;
    designation: string;
    category: string | null;
    status: string;
    joinedAt: string;
  }>;
  assignments?: Array<{
    id: string;
    responsibility: string;
    schoolId: string;
    schoolName: string;
    schoolCode: string;
    assignedAt: string;
    allClasses: boolean;
    assignedClassIds: string[];
  }>;
};

type AnnouncementItem = {
  id: string;
  title: string;
  body: string;
  target: string;
  createdAt: string;
  authorName?: string;
};

function formatDate(iso?: string | null): string {
  if (!iso) return "Not specified";
  try {
    const d = new Date(iso);
    if (isNaN(d.getTime())) return iso;
    return d.toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric" });
  } catch {
    return iso;
  }
}

// ========================================================
// 1. STAFF DASHBOARD COMPONENT (/staff/dashboard)
// ========================================================
export function StaffDashboardPage({ user }: { user: SessionUser }) {
  const [profile, setProfile] = useState<StaffPortalProfile | null>(null);
  const [announcements, setAnnouncements] = useState<AnnouncementItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedVisitorAsgnId, setSelectedVisitorAsgnId] = useState<string>("");

  useEffect(() => {
    async function load() {
      try {
        const [profData, annData] = await Promise.all([
          api<StaffPortalProfile>("/api/v1/staff-portal/my-profile").catch(() => null),
          api<AnnouncementItem[]>("/api/v1/announcements/inbox").catch(() => []),
        ]);
        if (profData) {
          setProfile(profData);
          const firstVisitorAsgn = profData.assignments?.find(
            (a) => a.responsibility === "GUARD" || a.responsibility === "RECEPTIONIST"
          );
          if (firstVisitorAsgn) {
            setSelectedVisitorAsgnId(firstVisitorAsgn.id);
          }
        }
        if (Array.isArray(annData)) setAnnouncements(annData.slice(0, 4));
      } finally {
        setLoading(false);
      }
    }
    load();
  }, []);

  const allAssignments = profile?.assignments || [];
  const attendanceAssignments = allAssignments.filter((a) => a.responsibility === "ATTENDANCE");
  const accountingAssignments = allAssignments.filter(
    (a) => a.responsibility === "ACCOUNTING" || a.responsibility === "FINANCE"
  );
  const attendanceAsgn = attendanceAssignments[0];
  const visitorAssignments = allAssignments.filter(
    (a) => a.responsibility === "GUARD" || a.responsibility === "RECEPTIONIST"
  );
  const activeVisitorAsgn =
    visitorAssignments.find((a) => a.id === selectedVisitorAsgnId) || visitorAssignments[0];

  const todayStr = new Date().toLocaleDateString("en-US", {
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
  });

  return (
    <div className="space-y-4 sm:space-y-5 pb-8">
      {/* Welcome Hero Banner — Rich Balanced Blue */}
      <div className="relative overflow-hidden rounded-2xl border border-blue-500/30 bg-gradient-to-br from-blue-600 via-blue-700 to-sky-600 p-4 sm:p-5 text-white shadow-lg shadow-blue-600/15">
        <div className="pointer-events-none absolute -right-20 -top-20 h-64 w-64 rounded-full bg-white/10 blur-3xl" />
        <div className="pointer-events-none absolute -left-20 -bottom-20 h-56 w-56 rounded-full bg-sky-300/20 blur-3xl" />

        <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-start sm:items-center gap-3.5 sm:gap-4">
            <AdminAvatar
              photoUrl={profile?.photoUrl || user.photoUrl}
              name={`${user.firstName} ${user.lastName}`}
              size="lg"
              className="h-12 w-12 sm:h-14 sm:w-14 rounded-2xl ring-2 ring-white/25 shadow-sm shrink-0"
            />
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-2.5 py-0.5 text-[11px] font-semibold text-white border border-white/25 backdrop-blur-xs">
                  <Sparkles className="h-3 w-3 text-blue-100" /> Staff Workspace
                </span>
                {profile?.publicId && (
                  <span className="rounded-full bg-white/15 px-2.5 py-0.5 font-mono text-[11px] font-bold text-white border border-white/25">
                    {profile.publicId}
                  </span>
                )}
                {attendanceAssignments.map((a) => (
                  <span
                    key={a.id}
                    className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/25 px-2.5 py-0.5 text-[11px] font-bold text-emerald-100 border border-emerald-300/30"
                  >
                    <ClipboardCheck className="h-3 w-3 text-emerald-200" />
                    Attendance · {a.schoolName} ({a.allClasses ? "All" : `${a.assignedClassIds.length} Classes`})
                  </span>
                ))}
                {accountingAssignments.map((a) => (
                  <span
                    key={a.id}
                    className="inline-flex items-center gap-1.5 rounded-full bg-teal-500/25 px-2.5 py-0.5 text-[11px] font-bold text-teal-100 border border-teal-300/30"
                  >
                    <DollarSign className="h-3 w-3 text-teal-200" />
                    Accountant · {a.schoolName}
                  </span>
                ))}
                {visitorAssignments.map((a) => (
                  <span
                    key={a.id}
                    className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/25 px-2.5 py-0.5 text-[11px] font-bold text-amber-100 border border-amber-300/30"
                  >
                    <Shield className="h-3 w-3 text-amber-200" />
                    {a.responsibility === "GUARD" ? "Security Guard" : "Receptionist"} · {a.schoolName}
                  </span>
                ))}
              </div>
              <h1 className="mt-1 text-xl sm:text-2xl font-black tracking-tight text-white">
                Welcome back, {user.firstName}!
              </h1>
              <p className="mt-0.5 text-xs text-blue-100 flex items-center gap-1.5">
                <Calendar className="h-3 w-3 text-blue-100" />
                {todayStr}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <Link
              to="/staff/profile"
              className="inline-flex items-center gap-1.5 rounded-xl bg-white px-3.5 py-2 text-xs font-bold text-blue-700 shadow-sm hover:bg-blue-50 transition-all active:scale-95"
            >
              <User className="h-3.5 w-3.5" />
              View My Profile
            </Link>
            <Link
              to="/staff/announcements"
              className="inline-flex items-center gap-1.5 rounded-xl bg-white/15 px-3.5 py-2 text-xs font-bold text-white backdrop-blur-xs hover:bg-white/25 transition-all border border-white/25"
            >
              <Megaphone className="h-3.5 w-3.5 text-blue-100" />
              Notices ({announcements.length})
            </Link>
          </div>
        </div>
      </div>

      {/* Overview Stat Cards - High-contrast, sharp borders, compact */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-3.5">
        {/* Card 1: Position */}
        <div className="relative overflow-hidden rounded-2xl border border-slate-200/90 bg-white p-3.5 sm:p-4 shadow-2xs hover:shadow-xs hover:border-blue-300 transition-all">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-blue-700">Position Architecture</span>
            <div className="grid h-8 w-8 place-items-center rounded-lg bg-blue-50 text-blue-600">
              <Briefcase className="h-4 w-4" />
            </div>
          </div>
          <p className="mt-1.5 truncate text-base sm:text-lg font-black text-slate-900">
            {profile?.positionName || profile?.designation || "Staff Member"}
          </p>
          <p className="mt-0.5 text-[11px] font-medium text-slate-500 truncate">
            {profile?.categoryName || "General Staff Department"}
          </p>
        </div>

        {/* Card 2: Campus / Assigned Branches */}
        <div className="relative overflow-hidden rounded-2xl border border-slate-200/90 bg-white p-3.5 sm:p-4 shadow-2xs hover:shadow-xs hover:border-indigo-300 transition-all">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-indigo-700">
              {profile?.employments && profile.employments.length > 1 ? "Assigned Campuses" : "Primary Campus"}
            </span>
            <div className="grid h-8 w-8 place-items-center rounded-lg bg-indigo-50 text-indigo-600">
              <Building2 className="h-4 w-4" />
            </div>
          </div>
          <p className="mt-1.5 truncate text-base sm:text-lg font-black text-slate-900" title={formatBranch(profile?.school?.name || user.school?.name).fullTitleSomali}>
            {profile?.employments && profile.employments.length > 1
              ? `${profile.employments.length} Branches Assigned`
              : formatBranch(profile?.school?.name || user.school?.name).fullTitleSomali}
          </p>
          <div className="flex items-center gap-1.5 mt-0.5">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
            <span className="text-[11px] font-bold text-emerald-700">
              {profile?.employments && profile.employments.length > 1
                ? "Active in Multiple Branches"
                : "Active at School"}
            </span>
          </div>
        </div>

        {/* Card 3: Allocated Salary */}
        <div className="relative overflow-hidden rounded-2xl border border-slate-200/90 bg-white p-3.5 sm:p-4 shadow-2xs hover:shadow-xs hover:border-emerald-300 transition-all">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-700">Allocated Salary</span>
            <div className="grid h-8 w-8 place-items-center rounded-lg bg-emerald-50 text-emerald-600">
              <Wallet className="h-4 w-4" />
            </div>
          </div>
          <p className="mt-1.5 truncate text-base sm:text-lg font-black text-slate-900">
            {profile?.salary ? `$${profile.salary.baseSalary.toLocaleString()} ${profile.salary.currency}` : "Not Allocated"}
          </p>
          <p className="mt-0.5 text-[11px] font-medium text-slate-500">
            {profile?.salary ? (profile.salary.payFrequency === "MONTHLY" ? "month" : profile.salary.payFrequency.toLowerCase()) : "Pending Allocation"}
          </p>
        </div>

        {/* Card 4: Global Status */}
        <div className="relative overflow-hidden rounded-2xl border border-slate-200/90 bg-white p-3.5 sm:p-4 shadow-2xs hover:shadow-xs hover:border-teal-300 transition-all">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-teal-700">Identity Registry</span>
            <div className="grid h-8 w-8 place-items-center rounded-lg bg-teal-50 text-teal-600">
              <Globe className="h-4 w-4" />
            </div>
          </div>
          <p className="mt-1.5 truncate text-base sm:text-lg font-black text-emerald-700 flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-emerald-500" />
            <span>Global Status Active</span>
          </p>
          <p className="mt-0.5 text-[11px] font-medium text-slate-500">Joined: {formatDate(profile?.joinedAt)}</p>
        </div>
      </div>

      {/* Main Content Layout: Profile Snapshot + Latest Notices */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 sm:gap-5">
        {/* Left Column (2 Cols): Quick Profile Highlights */}
        <div className="lg:col-span-2 space-y-4 sm:space-y-5">
          <div className="rounded-2xl border border-slate-200/90 bg-white p-4 sm:p-5 shadow-2xs">
            <div className="flex items-center justify-between pb-3.5 border-b border-slate-100">
              <div>
                <h3 className="text-sm sm:text-base font-bold text-slate-900">My Employment Profile</h3>
                <p className="text-xs text-slate-500">Overview of your official personnel record</p>
              </div>
              <Link
                to="/staff/profile"
                className="inline-flex items-center gap-1 text-xs font-bold text-blue-600 hover:text-blue-700"
              >
                Full Profile <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>

            <div className="mt-3.5 grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="rounded-xl bg-slate-50/70 p-3 sm:p-3.5 border border-slate-200/80 hover:bg-white hover:border-blue-200 transition-all shadow-2xs">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1">
                  <User className="h-3 w-3 text-slate-400" /> Full Name
                </span>
                <p className="mt-1 text-xs sm:text-sm font-black text-slate-900">{user.firstName} {user.lastName}</p>
              </div>

              <div className="rounded-xl bg-slate-50/70 p-3 sm:p-3.5 border border-slate-200/80 hover:bg-white hover:border-blue-200 transition-all shadow-2xs">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1">
                  <Mail className="h-3 w-3 text-slate-400" /> Email Address
                </span>
                <p className="mt-1 text-xs sm:text-sm font-black text-slate-900 truncate">{user.email}</p>
              </div>

              <div className="rounded-xl bg-slate-50/70 p-3 sm:p-3.5 border border-slate-200/80 hover:bg-white hover:border-blue-200 transition-all shadow-2xs">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1">
                  <Phone className="h-3 w-3 text-slate-400" /> Phone Number
                </span>
                <p className="mt-1 text-xs sm:text-sm font-black text-slate-900">{profile?.phone || "Not provided"}</p>
              </div>

              <div className="rounded-xl bg-slate-50/70 p-3 sm:p-3.5 border border-slate-200/80 hover:bg-white hover:border-blue-200 transition-all shadow-2xs">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1">
                  <Briefcase className="h-3 w-3 text-slate-400" /> Department / Category
                </span>
                <p className="mt-1 text-xs sm:text-sm font-black text-slate-900">{profile?.categoryName || "Operational Staff"}</p>
              </div>
            </div>

            <div className="mt-4 flex flex-wrap gap-2.5 pt-3.5 border-t border-slate-100">
              <Link
                to="/staff/profile"
                className="inline-flex items-center gap-1.5 rounded-xl bg-blue-50 hover:bg-blue-100 border border-blue-200/70 px-3.5 py-2 text-xs font-bold text-blue-700 transition"
              >
                <User className="h-3.5 w-3.5" /> Edit Contact &amp; Birthday
              </Link>
              <Link
                to="/staff/profile"
                className="inline-flex items-center gap-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-200/70 px-3.5 py-2 text-xs font-bold text-slate-700 transition"
              >
                <KeyRound className="h-3.5 w-3.5" /> Change Password
              </Link>
            </div>
          </div>

          {/* My Assigned Branches & Positions Section */}
          <div className="rounded-2xl border border-slate-200/90 bg-white p-4 sm:p-5 shadow-2xs">
            <div className="flex items-center justify-between pb-3.5 border-b border-slate-100">
              <div className="flex items-center gap-2.5">
                <div className="grid h-8 w-8 place-items-center rounded-xl bg-blue-50 text-blue-600">
                  <Building2 className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="text-sm sm:text-base font-bold text-slate-900">My Assigned Campuses &amp; Roles</h3>
                  <p className="text-xs text-slate-500">All campuses and job roles assigned to you across the institution</p>
                </div>
              </div>
              <span className="rounded-full bg-blue-50 border border-blue-200/80 px-2.5 py-0.5 text-xs font-bold text-blue-700">
                {profile?.employments?.length || 1} {profile?.employments?.length === 1 ? "Branch" : "Branches"}
              </span>
            </div>

            <div className="mt-3.5 grid gap-3 sm:grid-cols-2">
              {profile?.employments && profile.employments.length > 0 ? (
                profile.employments.map((emp) => (
                  <div key={emp.id} className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3.5 hover:border-blue-300 hover:bg-white transition-all shadow-2xs">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <div className="grid h-8 w-8 place-items-center rounded-lg bg-white border border-slate-200 text-blue-600 shrink-0">
                          <School className="h-4 w-4" />
                        </div>
                        <div className="min-w-0">
                          <h4 className="font-bold text-xs sm:text-sm text-slate-900 truncate">{emp.schoolName}</h4>
                          <p className="text-[11px] font-semibold text-blue-600 truncate">{emp.designation}</p>
                        </div>
                      </div>
                      <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold shrink-0 ${emp.status === "ACTIVE" ? "bg-emerald-50 text-emerald-700 border border-emerald-200" : "bg-slate-200 text-slate-700"}`}>
                        {emp.status === "ACTIVE" ? "Active" : "Inactive"}
                      </span>
                    </div>
                    <div className="mt-2.5 pt-2 border-t border-slate-200/60 flex items-center justify-between text-[11px] text-slate-500">
                      <span>Waaxda: {emp.category || "General Staff"}</span>
                      <span>Bilaabay: {formatDate(emp.joinedAt)}</span>
                    </div>
                  </div>
                ))
              ) : (
                <div className="col-span-2 rounded-xl bg-slate-50 p-4 text-center text-xs text-slate-500">
                  Shaqooyin kale oo gaar ah lama helin.
                </div>
              )}
            </div>
          </div>

          {profile?.description && (
            <div className="rounded-2xl border border-blue-200/80 bg-blue-50/40 p-4 sm:p-5 shadow-2xs">
              <div className="flex items-center gap-2 mb-2 pb-2.5 border-b border-blue-200/60">
                <div className="grid h-7 w-7 place-items-center rounded-lg bg-blue-100 text-blue-700">
                  <FileText className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="text-xs sm:text-sm font-bold text-slate-900">Job Description & Responsibilities</h3>
                  <p className="text-[10px] text-slate-500">Official duties assigned by school administration</p>
                </div>
              </div>
              <p className="text-xs text-slate-700 leading-relaxed whitespace-pre-line pt-1">
                {profile.description}
              </p>
            </div>
          )}
        </div>

        {/* Right Column (1 Col): Latest Announcements */}
        <div className="space-y-4">
          <div className="rounded-2xl border border-slate-200/90 bg-white p-4 sm:p-5 shadow-2xs">
            <div className="flex items-center justify-between pb-3.5 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <div className="grid h-8 w-8 place-items-center rounded-xl bg-teal-50 text-teal-600">
                  <Megaphone className="h-4 w-4" />
                </div>
                <h3 className="text-xs sm:text-sm font-bold text-slate-900">School Notices</h3>
              </div>
              <Link
                to="/staff/announcements"
                className="text-xs font-bold text-blue-600 hover:text-blue-700"
              >
                View all
              </Link>
            </div>

            {loading ? (
              <div className="py-8 text-center text-xs text-slate-400">Loading notices...</div>
            ) : announcements.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-500">
                No active announcements right now.
              </div>
            ) : (
              <div className="mt-3.5 space-y-2.5">
                {announcements.map((item) => (
                  <div
                    key={item.id}
                    className="group rounded-xl border border-slate-200/80 bg-slate-50/70 p-3 transition hover:bg-blue-50/40 hover:border-blue-200 shadow-2xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <h4 className="text-xs font-bold text-slate-900 group-hover:text-blue-700 line-clamp-1">
                        {item.title}
                      </h4>
                      <span className="text-[10px] font-medium text-slate-400 whitespace-nowrap">
                        {formatDate(item.createdAt)}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-slate-500 line-clamp-2 leading-relaxed">
                      {item.body}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Authorized Accounting & Fee Collection Action Card */}
      {accountingAssignments.length > 0 && (
        <div className="rounded-2xl border border-teal-300/80 bg-gradient-to-br from-teal-50/90 via-white to-blue-50/50 p-4 sm:p-5 shadow-sm hover:shadow-md transition-all">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3.5">
              <div className="grid h-12 w-12 sm:h-14 sm:w-14 place-items-center rounded-2xl bg-teal-600 text-white shadow-md shadow-teal-600/25 shrink-0">
                <DollarSign className="h-6 w-6 sm:h-7 sm:w-7" />
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1 rounded-full bg-teal-100 px-2.5 py-0.5 text-[11px] font-bold text-teal-800 border border-teal-300">
                    <ShieldCheck className="h-3 w-3 text-teal-600" />
                    Authorized Duty: Accounting &amp; Fees
                  </span>
                  {accountingAssignments.map((a) => (
                    <span
                      key={a.id}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-700 bg-white px-2.5 py-0.5 rounded-full border border-slate-200 shadow-2xs"
                    >
                      <Building2 className="h-3 w-3 text-teal-600" />
                      {a.schoolName}
                    </span>
                  ))}
                </div>
                <h3 className="mt-1.5 text-base sm:text-lg font-black tracking-tight text-slate-900">
                  Branch Fee Collection &amp; Student Billing
                </h3>
                <p className="mt-0.5 text-xs sm:text-sm text-slate-600 max-w-2xl leading-relaxed">
                  You are authorized to collect tuition &amp; exam fees, issue receipts, and review student balances for your assigned branch{accountingAssignments.length > 1 ? "es" : ""}.
                </p>
              </div>
            </div>
            <div className="w-full sm:w-auto shrink-0 flex flex-wrap items-center gap-2 pt-2 sm:pt-0">
              <Link
                to={`/staff/fees?schoolId=${accountingAssignments[0].schoolId}`}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-xl bg-teal-600 hover:bg-teal-700 active:scale-95 px-5 py-3 text-xs sm:text-sm font-bold text-white shadow-sm shadow-teal-600/30 transition-all cursor-pointer"
              >
                <span>Manage Fees &amp; Payments</span>
                <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
          </div>
        </div>
      )}

      {/* Authorized Attendance Management Action Card */}
      {attendanceAsgn && (
        <div className="rounded-2xl border border-emerald-300/80 bg-gradient-to-br from-emerald-50/90 via-white to-teal-50/50 p-4 sm:p-5 shadow-sm hover:shadow-md transition-all">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3.5">
              <div className="grid h-12 w-12 sm:h-14 sm:w-14 place-items-center rounded-2xl bg-emerald-600 text-white shadow-md shadow-emerald-600/25 shrink-0">
                <ClipboardCheck className="h-6 w-6 sm:h-7 sm:w-7" />
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-bold text-emerald-800 border border-emerald-300">
                    <ShieldCheck className="h-3 w-3 text-emerald-600" />
                    Authorized Duty: Attendance
                  </span>
                  {attendanceAssignments.map((a) => (
                    <span
                      key={a.id}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-700 bg-white px-2.5 py-0.5 rounded-full border border-slate-200 shadow-2xs"
                    >
                      <Building2 className="h-3 w-3 text-emerald-600" />
                      {a.schoolName} ({a.allClasses ? "All Classes" : `${a.assignedClassIds.length} Classes`})
                    </span>
                  ))}
                </div>
                <h3 className="mt-1.5 text-base sm:text-lg font-black tracking-tight text-slate-900">
                  Daily Class Attendance Management
                </h3>
                <p className="mt-0.5 text-xs sm:text-sm text-slate-600 max-w-2xl leading-relaxed">
                  You are officially authorized to record, verify, and submit daily student attendance marks for your authorized classes at {attendanceAsgn.schoolName}.
                </p>
              </div>
            </div>
            <div className="w-full sm:w-auto shrink-0 flex items-center pt-2 sm:pt-0">
              <Link
                to="/staff/attendance"
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 active:scale-95 px-5 py-3 text-xs sm:text-sm font-bold text-white shadow-sm shadow-emerald-600/30 transition-all cursor-pointer"
              >
                <span>Take / Manage Attendance</span>
                <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
          </div>
        </div>
      )}

      {/* Delegated Guard & Receptionist Visitor Management Workspace */}
      {activeVisitorAsgn && (
        <div className="space-y-3 pt-2">
          {visitorAssignments.length > 1 && (
            <div className="flex flex-wrap items-center gap-2 p-3 bg-white rounded-2xl border border-slate-200/90 shadow-2xs">
              <span className="text-xs font-bold text-slate-700">Campus &amp; Role:</span>
              {visitorAssignments.map((asgn) => (
                <button
                  key={asgn.id}
                  type="button"
                  onClick={() => setSelectedVisitorAsgnId(asgn.id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer ${
                    activeVisitorAsgn.id === asgn.id
                      ? "bg-slate-900 text-white shadow-xs"
                      : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                  }`}
                >
                  <Shield className="h-3.5 w-3.5" />
                  <span>
                    {asgn.responsibility === "GUARD" ? "Waardiyaha (Guard)" : "Qabashada (Receptionist)"} - {asgn.schoolName}
                  </span>
                </button>
              ))}
            </div>
          )}

          <VisitorManagementModule
            schoolId={activeVisitorAsgn.schoolId}
            schoolName={activeVisitorAsgn.schoolName}
            roleType={activeVisitorAsgn.responsibility as "GUARD" | "RECEPTIONIST"}
          />
        </div>
      )}

      {/* Staff Duty Schedule & Clock-In/Out */}
      <div className="pt-2">
        <EmployeeScheduleModule
          schoolId={profile?.school?.id || user.schoolId || ""}
          schoolName={profile?.school?.name || user.school?.name || "Branch"}
          employeeId={profile?.publicId || user.id}
          employeeName={`${user.firstName} ${user.lastName}`}
          isPortalView={true}
        />
      </div>

      {/* Staff Self-Service Operations (Documents, Leaves & Appraisals) */}
      <div className="pt-2">
        <EmployeeOperationsModule
          schoolId={profile?.school?.id || user.schoolId || ""}
          schoolName={profile?.school?.name || user.school?.name || "Branch"}
          employeeId={profile?.publicId || user.id}
          employeeName={`${user.firstName} ${user.lastName}`}
          isPortalView={true}
        />
      </div>
    </div>
  );
}

// ========================================================
// 2. STAFF MY PROFILE PAGE (/staff/profile)
// ========================================================
export function StaffMyProfilePage({ user }: { user: SessionUser }) {
  const [profile, setProfile] = useState<StaffPortalProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  // Edit details modal
  const [editOpen, setEditOpen] = useState(false);
  const [editPhone, setEditPhone] = useState("");
  const [editDob, setEditDob] = useState("");
  const [editGender, setEditGender] = useState("");
  const [editAddress, setEditAddress] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);

  // Change password form
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);
  const [passwordSuccess, setPasswordSuccess] = useState("");
  const [passwordError, setPasswordError] = useState("");

  // Photo upload
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);

  async function loadProfile() {
    setLoading(true);
    try {
      const data = await api<StaffPortalProfile>("/api/v1/staff-portal/my-profile");
      setProfile(data);
      setEditPhone(data.phone || "");
      setEditDob(data.dateOfBirth ? data.dateOfBirth.slice(0, 10) : "");
      setEditGender(data.gender || "");
      setEditAddress(data.address || "");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not load staff profile.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadProfile();
  }, []);

  async function handleSavePersonalDetails(e: React.FormEvent) {
    e.preventDefault();
    setSavingEdit(true);
    setError("");
    setMessage("");
    try {
      await api("/api/v1/staff-portal/my-profile", {
        method: "PATCH",
        body: JSON.stringify({
          phone: editPhone.trim(),
          dateOfBirth: editDob || null,
          gender: editGender || null,
          address: editAddress.trim() || null,
        }),
      });
      setMessage("Personal information updated successfully.");
      setEditOpen(false);
      await loadProfile();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not update profile details.");
    } finally {
      setSavingEdit(false);
    }
  }

  async function handlePhotoSelected(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingPhoto(true);
    setError("");
    setMessage("");
    try {
      const formData = new FormData();
      formData.append("file", file);
      const res = await fetch("/api/v1/staff-portal/my-profile/photo", {
        method: "POST",
        body: formData,
        credentials: "include",
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || "Could not upload photo.");
      setMessage("Profile photo updated successfully.");
      await loadProfile();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not upload photo.");
    } finally {
      setUploadingPhoto(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  async function handleRemovePhoto() {
    if (!confirm("Are you sure you want to remove your profile photo?")) return;
    setUploadingPhoto(true);
    try {
      await api("/api/v1/staff-portal/my-profile/photo", { method: "DELETE" });
      setMessage("Profile photo removed.");
      await loadProfile();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not remove photo.");
    } finally {
      setUploadingPhoto(false);
    }
  }

  async function handleChangePassword(e: React.FormEvent) {
    e.preventDefault();
    setPasswordError("");
    setPasswordSuccess("");
    if (newPassword.length < 8) {
      setPasswordError("New password must be at least 8 characters.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError("New passwords do not match.");
      return;
    }
    setSavingPassword(true);
    try {
      await api("/api/v1/profile", {
        method: "PATCH",
        body: JSON.stringify({
          currentPassword,
          newPassword,
        }),
      });
      setPasswordSuccess("Password successfully changed!");
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
    } catch (caught) {
      setPasswordError(caught instanceof Error ? caught.message : "Could not change password.");
    } finally {
      setSavingPassword(false);
    }
  }

  if (loading) {
    return <div className="py-16 text-center text-sm text-slate-400">Loading your profile...</div>;
  }

  if (!profile) {
    return (
      <div className="py-16 text-center text-sm space-y-3">
        <div className="text-rose-500 font-medium">
          {error || "Could not load staff profile. Please try refreshing."}
        </div>
        <div>
          <button
            type="button"
            onClick={() => loadProfile()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-50 text-blue-700 hover:bg-blue-100 text-xs font-semibold border border-blue-200 transition"
          >
            Retry Loading
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4 sm:space-y-5 pb-10">
      {/* Alert Banners */}
      {message && (
        <div className="flex items-center justify-between rounded-xl bg-emerald-50 border border-emerald-200 p-3 sm:p-3.5 text-xs sm:text-sm font-medium text-emerald-800 animate-in fade-in">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
            <span>{message}</span>
          </div>
          <button type="button" onClick={() => setMessage("")} className="text-emerald-500 hover:text-emerald-700 cursor-pointer">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {error && (
        <div className="flex items-center justify-between rounded-xl bg-rose-50 border border-rose-200 p-3 sm:p-3.5 text-xs sm:text-sm font-medium text-rose-700 animate-in fade-in">
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
          <button type="button" onClick={() => setError("")} className="text-rose-500 hover:text-rose-700 cursor-pointer">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Title */}
      <div className="flex flex-col gap-0.5">
        <h1 className="text-xl sm:text-2xl font-black tracking-tight text-slate-900">
          {user.role === "ACCOUNTANT" ? "Accountant Profile" : "Staff Profile"}
        </h1>
        <p className="text-xs text-slate-500">
          {user.role === "ACCOUNTANT"
            ? "Manage your financial officer profile, personal details, and assigned campuses."
            : "Manage your personal information, roles, and assigned campuses."}
        </p>
      </div>

      {/* Hero Profile Overview Card */}
      <div className="relative overflow-hidden rounded-2xl border border-slate-200/90 bg-white p-4 sm:p-5 shadow-2xs">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="flex items-start sm:items-center gap-3.5 sm:gap-4">
            {/* Avatar & Photo Upload Overlay */}
            <div className="relative group shrink-0">
              <AdminAvatar
                photoUrl={profile.photoUrl}
                name={profile.name}
                role={user.role}
                size="lg"
                className="h-14 w-14 sm:h-16 sm:w-16 rounded-2xl object-cover ring-2 ring-slate-200/80 shadow-xs shrink-0"
              />

              {/* Upload trigger button */}
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={uploadingPhoto}
                className="absolute inset-0 grid place-items-center rounded-2xl bg-black/45 text-white opacity-0 group-hover:opacity-100 transition-opacity backdrop-blur-2xs cursor-pointer"
                title="Change Photo"
              >
                <Camera className="h-4 w-4" />
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={handlePhotoSelected}
              />
            </div>

            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-xl sm:text-2xl font-black tracking-tight text-slate-900">
                  {profile.name}
                </h2>
                <span className="rounded-lg bg-slate-100 border border-slate-200/80 px-2 py-0.5 font-mono text-xs font-bold text-slate-700">
                  {profile.publicId}
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 border border-emerald-200/80 px-2.5 py-0.5 text-xs font-bold text-emerald-700">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
                  Active at School
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-bold bg-blue-50 text-blue-700 border border-blue-200/80">
                  <Briefcase className="h-3 w-3 text-blue-600" />
                  {profile.positionName || (user.role === "ACCOUNTANT" ? "Accountant" : "Staff Member")}
                </span>
              </div>

              {/* Working Branches Badges */}
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-bold text-slate-500 flex items-center gap-1">
                  <Building2 className="h-3.5 w-3.5 text-indigo-600" />
                  Branches:
                </span>
                {profile.employments && profile.employments.length > 0 ? (
                  profile.employments.map((emp) => (
                    <span
                      key={emp.id}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-50 border border-indigo-200/80 px-2 py-0.5 text-[11px] font-bold text-indigo-800 shadow-2xs"
                    >
                      <span className="h-1.5 w-1.5 rounded-full bg-indigo-500" />
                      {emp.schoolName}
                    </span>
                  ))
                ) : (
                  <span className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-50 border border-indigo-200/80 px-2 py-0.5 text-[11px] font-bold text-indigo-800 shadow-2xs">
                    <span className="h-1.5 w-1.5 rounded-full bg-indigo-500" />
                    {profile.school?.name}
                  </span>
                )}
              </div>

              <div className="mt-2 flex flex-wrap items-center gap-3.5 text-xs text-slate-500 font-medium">
                <span className="inline-flex items-center gap-1.5">
                  <Mail className="h-3.5 w-3.5 text-slate-400" />
                  {profile.email}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Phone className="h-3.5 w-3.5 text-slate-400" />
                  {profile.phone || "No phone added"}
                </span>
                {profile.qualification && (
                  <span className="inline-flex items-center gap-1.5 rounded-lg bg-blue-50 border border-blue-200/80 px-2 py-0.5 text-[11px] font-bold text-blue-700">
                    <GraduationCap className="h-3 w-3 text-blue-600" />
                    <span>{profile.qualification}</span>
                  </span>
                )}
                {profile.nationalId && (
                  <span className="inline-flex items-center gap-1.5 rounded-lg bg-slate-100 border border-slate-200/80 px-2 py-0.5 text-[11px] font-mono font-medium text-slate-700">
                    <IdCard className="h-3 w-3 text-slate-500" />
                    <span>NIRA: {profile.nationalId}</span>
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 self-start sm:self-center">
            <button
              type="button"
              onClick={() => setEditOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 active:bg-blue-700 px-3.5 py-2 text-xs font-bold text-white shadow-xs transition cursor-pointer"
            >
              <Pencil className="h-3.5 w-3.5" />
              <span>Edit Details</span>
            </button>
            {profile.photoUrl && (
              <button
                type="button"
                onClick={handleRemovePhoto}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50 transition cursor-pointer"
                title="Remove photo"
              >
                <Trash2 className="h-3.5 w-3.5 text-rose-500" />
                <span>Remove Photo</span>
              </button>
            )}
          </div>
        </div>

        {/* Compact Responsive Metrics Strip */}
        <div className="mt-5 grid grid-cols-2 lg:grid-cols-4 gap-3 border-t border-slate-100 pt-4">
          <div className="rounded-2xl border border-slate-200/80 bg-slate-50/50 p-3.5 hover:bg-white hover:shadow-xs transition">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-bold uppercase tracking-wider text-indigo-600">Assigned Campuses</span>
              <div className="grid h-7 w-7 place-items-center rounded-lg bg-indigo-50 text-indigo-600">
                <Building2 className="h-3.5 w-3.5" />
              </div>
            </div>
            <div className="mt-1.5 text-base sm:text-lg font-bold text-slate-900 truncate">
              {profile.employments?.length || 1} {profile.employments?.length === 1 ? "Branch" : "Branches"}
            </div>
            <div className="truncate text-[11px] text-slate-500 font-medium">
              {profile.employments?.map((e) => e.schoolName).join(", ") || profile.school?.name}
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200/80 bg-slate-50/50 p-3.5 hover:bg-white hover:shadow-xs transition">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-bold uppercase tracking-wider text-blue-600">Job Position</span>
              <div className="grid h-7 w-7 place-items-center rounded-lg bg-blue-50 text-blue-600">
                <Briefcase className="h-3.5 w-3.5" />
              </div>
            </div>
            <div className="mt-1.5 text-base sm:text-lg font-bold text-slate-900 truncate">
              {profile.positionName || (user.role === "ACCOUNTANT" ? "Accountant" : "Staff Member")}
            </div>
            <div className="truncate text-[11px] text-slate-500 font-medium">
              {profile.categoryName || "General Staff Department"}
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200/80 bg-slate-50/50 p-3.5 hover:bg-white hover:shadow-xs transition">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-600">Allocated Salary</span>
              <div className="grid h-7 w-7 place-items-center rounded-lg bg-emerald-50 text-emerald-600">
                <Wallet className="h-3.5 w-3.5" />
              </div>
            </div>
            <div className="mt-1.5 text-base sm:text-lg font-bold text-emerald-700 truncate">
              ${profile.salary ? profile.salary.baseSalary.toLocaleString() : "0"} {profile.salary?.currency || "USD"}
            </div>
            <div className="truncate text-[11px] text-slate-500 font-medium">
              {profile.salary ? (profile.salary.payFrequency === "MONTHLY" ? "Monthly Pay" : profile.salary.payFrequency.toLowerCase()) : "Pending Allocation"}
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200/80 bg-slate-50/50 p-3.5 hover:bg-white hover:shadow-xs transition">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-bold uppercase tracking-wider text-teal-600">Employment Status</span>
              <div className="grid h-7 w-7 place-items-center rounded-lg bg-teal-50 text-teal-600">
                <ShieldCheck className="h-3.5 w-3.5" />
              </div>
            </div>
            <div className="mt-1.5 flex items-center gap-1.5 text-base sm:text-lg font-bold text-slate-900 truncate">
              <span className="h-2 w-2 rounded-full bg-emerald-500" />
              <span>Global ACTIVE</span>
            </div>
            <div className="truncate text-[11px] text-slate-500 font-medium">
              Joined: {formatDate(profile.joinedAt)}
            </div>
          </div>
        </div>
      </div>

      {/* Multi-Branch Architecture Table */}
      <div className="rounded-2xl border border-slate-200/90 bg-white p-4 sm:p-5 shadow-2xs">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3.5 border-b border-slate-100">
          <div className="flex items-center gap-2.5">
            <div className="grid h-9 w-9 place-items-center rounded-xl bg-blue-50 text-blue-600 shrink-0">
              <Building2 className="h-4.5 w-4.5" />
            </div>
            <div>
              <h3 className="text-sm sm:text-base font-bold text-slate-900">
                Assigned Campuses &amp; Roles
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                All campuses, job positions, and responsibilities assigned to you.
              </p>
            </div>
          </div>
          <span className="rounded-full bg-blue-50 border border-blue-200/80 px-2.5 py-0.5 text-xs font-bold text-blue-700">
            {profile.employments?.length || 1} {profile.employments?.length === 1 ? "Branch" : "Branches"}
          </span>
        </div>

        {/* Delegated Active Responsibilities (Ilays Academy EMP Assignments) */}
        {profile.assignments && profile.assignments.length > 0 && (
          <div className="mt-4 p-3.5 bg-indigo-50/70 border border-indigo-200/80 rounded-xl">
            <div className="flex items-center gap-2 mb-2">
              <ShieldCheck className="h-4 w-4 text-indigo-600" />
              <span className="text-xs font-bold text-indigo-900 uppercase tracking-wider">
                Branch Delegated Responsibilities
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5">
              {profile.assignments.map((asgn: any) => (
                <div key={asgn.id} className="bg-white p-2.5 rounded-lg border border-indigo-100 shadow-2xs">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-900">{asgn.responsibility}</span>
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700 border border-emerald-200">
                      Active
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-600 font-medium mt-1">
                    {asgn.schoolName} ({asgn.schoolCode})
                  </p>
                  {asgn.responsibility === "ATTENDANCE" && (
                    <p className="text-[10px] text-indigo-600 font-semibold mt-0.5">
                      {asgn.allClasses ? "All Classes in this Branch" : `${asgn.assignedClassIds?.length || 0} Specific Classes`}
                    </p>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="mt-3.5 overflow-hidden rounded-xl border border-slate-200/90 bg-white">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-100 bg-slate-50/80 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                <tr>
                  <th className="py-2.5 px-3.5 whitespace-nowrap">Branch</th>
                  <th className="py-2.5 px-3.5 whitespace-nowrap">Position &amp; Department</th>
                  <th className="py-2.5 px-3.5 whitespace-nowrap">Status</th>
                  <th className="py-2.5 px-3.5 whitespace-nowrap">Joined Date</th>
                  <th className="py-2.5 px-3.5 whitespace-nowrap">Allocated Salary</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {profile.employments && profile.employments.length > 0 ? (
                  profile.employments.map((emp) => (
                    <tr key={emp.id} className="hover:bg-slate-50/70 transition">
                      <td className="py-3 px-3.5 whitespace-nowrap">
                        <div className="flex items-center gap-2.5">
                          <div className="grid h-8 w-8 place-items-center rounded-lg bg-blue-50 text-blue-600 border border-blue-100 shrink-0">
                            <Building2 className="h-4 w-4" />
                          </div>
                          <div>
                            <div className="font-bold text-slate-900 text-xs sm:text-sm">{emp.schoolName}</div>
                            <div className="text-[10px] text-slate-400 font-mono">Branch ID: {emp.schoolId.slice(-6).toUpperCase()}</div>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-3.5">
                        <div className="font-bold text-slate-900 text-xs sm:text-sm">{emp.designation}</div>
                        <div className="text-[10px] text-slate-500 font-medium">{emp.category || "General Staff"}</div>
                      </td>
                      <td className="py-3 px-3.5">
                        <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                          emp.status === "ACTIVE"
                            ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                            : "bg-slate-100 text-slate-600 border border-slate-200"
                        }`}>
                          <span className={`h-1.5 w-1.5 rounded-full ${emp.status === "ACTIVE" ? "bg-emerald-500" : "bg-slate-400"}`} />
                          {emp.status === "ACTIVE" ? "Active at Branch" : "Inactive"}
                        </span>
                      </td>
                      <td className="py-3 px-3.5 whitespace-nowrap text-xs text-slate-600 font-medium">
                        {formatDate(emp.joinedAt)}
                      </td>
                      <td className="py-3 px-3.5 whitespace-nowrap">
                        {profile.salary ? (
                          <span className="font-bold text-emerald-700 text-xs">
                            ${profile.salary.baseSalary.toLocaleString()} {profile.salary.currency}/mo
                          </span>
                        ) : (
                          <span className="text-slate-400 text-xs italic">Not Allocated</span>
                        )}
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={5} className="py-6 text-center text-xs text-slate-400">
                      No other campus assignments recorded.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Grid: 2 Columns (Details & Security) */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 sm:gap-5">
        {/* Left Column (2 Cols): Personal & Contact Information */}
        <div className="lg:col-span-2 space-y-4 sm:space-y-5">
          {/* Section 1: Personal Information - HIGH CONTRAST & VISIBLE CARDS */}
          <div className="rounded-2xl border border-slate-200/90 bg-white p-4 sm:p-5 shadow-2xs">
            <div className="flex items-center justify-between pb-3.5 border-b border-slate-100">
              <div className="flex items-center gap-2.5">
                <div className="grid h-8 w-8 place-items-center rounded-xl bg-blue-50 text-blue-600">
                  <User className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="text-sm sm:text-base font-bold text-slate-900">Personal &amp; Contact Information</h3>
                  <p className="text-xs text-slate-500">Personal details, contact information, and official records.</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setEditOpen(true)}
                className="inline-flex items-center gap-1.5 text-xs font-bold text-blue-600 hover:text-blue-700 bg-blue-50 hover:bg-blue-100 px-3 py-1.5 rounded-xl border border-blue-200/80 transition cursor-pointer"
              >
                <Pencil className="h-3 w-3" />
                <span>Edit</span>
              </button>
            </div>

            <div className="mt-3.5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {/* First Name */}
              <div className="rounded-xl border border-slate-200/90 bg-slate-50/70 p-3 sm:p-3.5 shadow-2xs hover:border-blue-300 hover:bg-white transition-all">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1">
                  <User className="h-3 w-3 text-slate-400" /> First Name
                </span>
                <p className="mt-1 text-xs sm:text-sm font-black text-slate-900">{profile.firstName}</p>
              </div>

              {/* Last Name */}
              <div className="rounded-xl border border-slate-200/90 bg-slate-50/70 p-3 sm:p-3.5 shadow-2xs hover:border-blue-300 hover:bg-white transition-all">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1">
                  <User className="h-3 w-3 text-slate-400" /> Last Name
                </span>
                <p className="mt-1 text-xs sm:text-sm font-black text-slate-900">{profile.lastName}</p>
              </div>

              {/* Email Address */}
              <div className="rounded-xl border border-slate-200/90 bg-slate-50/70 p-3 sm:p-3.5 shadow-2xs hover:border-blue-300 hover:bg-white transition-all">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1">
                  <Mail className="h-3 w-3 text-slate-400" /> Email Address
                </span>
                <p className="mt-1 text-xs sm:text-sm font-black text-slate-900 truncate" title={profile.email}>{profile.email}</p>
              </div>

              {/* Phone Number */}
              <div className="rounded-xl border border-slate-200/90 bg-slate-50/70 p-3 sm:p-3.5 shadow-2xs hover:border-blue-300 hover:bg-white transition-all">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1">
                  <Phone className="h-3 w-3 text-slate-400" /> Phone Number
                </span>
                <p className="mt-1 text-xs sm:text-sm font-black text-slate-900">{profile.phone || "Not specified"}</p>
              </div>

              {/* Birthday */}
              <div className="rounded-xl border border-slate-200/90 bg-slate-50/70 p-3 sm:p-3.5 shadow-2xs hover:border-blue-300 hover:bg-white transition-all">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1">
                  <Calendar className="h-3 w-3 text-slate-400" /> Birthday (Date of Birth)
                </span>
                <p className="mt-1 text-xs sm:text-sm font-black text-slate-900">
                  {profile.dateOfBirth ? formatDate(profile.dateOfBirth) : "Not specified"}
                </p>
              </div>

              {/* Gender */}
              <div className="rounded-xl border border-slate-200/90 bg-slate-50/70 p-3 sm:p-3.5 shadow-2xs hover:border-blue-300 hover:bg-white transition-all">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1">
                  <Users className="h-3 w-3 text-slate-400" /> Gender
                </span>
                <p className="mt-1 text-xs sm:text-sm font-black text-slate-900">{profile.gender || "Not specified"}</p>
              </div>

              {/* Residential Address */}
              <div className="sm:col-span-2 lg:col-span-3 rounded-xl border border-slate-200/90 bg-slate-50/70 p-3 sm:p-3.5 shadow-2xs hover:border-blue-300 hover:bg-white transition-all">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1">
                  <MapPin className="h-3 w-3 text-slate-400" /> Residential Address
                </span>
                <p className="mt-1 text-xs sm:text-sm font-black text-slate-900">{profile.address || "Not specified"}</p>
              </div>
            </div>
          </div>

          {/* Job Description & Responsibilities (if present) */}
          {profile.description && (
            <div className="rounded-2xl border border-blue-200/80 bg-blue-50/40 p-4 sm:p-5 shadow-2xs">
              <div className="flex items-center gap-2 pb-2.5 border-b border-blue-200/60">
                <div className="grid h-7 w-7 place-items-center rounded-lg bg-blue-100 text-blue-700">
                  <FileText className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="text-xs sm:text-sm font-bold text-slate-900">Job Description &amp; Responsibilities</h3>
                  <p className="text-[10px] text-slate-500">Official duties &amp; responsibilities documented by your school</p>
                </div>
              </div>
              <p className="mt-2.5 text-xs text-slate-700 whitespace-pre-line leading-relaxed">
                {profile.description}
              </p>
            </div>
          )}
        </div>

        {/* Right Column (1 Col): Account Security & Change Password */}
        <div className="space-y-4">
          <div className="rounded-2xl border border-slate-200/90 bg-white p-4 sm:p-5 shadow-2xs">
            <div className="flex items-center gap-2 pb-3.5 border-b border-slate-100">
              <div className="grid h-8 w-8 place-items-center rounded-xl bg-violet-50 text-violet-600">
                <KeyRound className="h-4 w-4" />
              </div>
              <div>
                <h3 className="text-xs sm:text-sm font-bold text-slate-900">Change Portal Password</h3>
                <p className="text-[10px] text-slate-500">Cusbooneysii furahaaga sirta ah</p>
              </div>
            </div>

            {passwordSuccess && (
              <div className="mt-3.5 rounded-xl bg-emerald-50 border border-emerald-200 p-2.5 text-xs font-semibold text-emerald-800 flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                <span>{passwordSuccess}</span>
              </div>
            )}

            {passwordError && (
              <div className="mt-3.5 rounded-xl bg-rose-50 border border-rose-200 p-2.5 text-xs font-semibold text-rose-700 flex items-center gap-2">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{passwordError}</span>
              </div>
            )}

            <form onSubmit={handleChangePassword} className="mt-3.5 space-y-3">
              <div>
                <label className="block text-[11px] font-bold text-slate-700">Current Password</label>
                <div className="relative mt-1">
                  <input
                    type={showPassword ? "text" : "password"}
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    required
                    className="w-full rounded-xl border border-slate-200 bg-slate-50/70 hover:bg-white px-3 py-2 text-xs text-slate-900 outline-none focus:border-blue-500 focus:bg-white focus:ring-2 focus:ring-blue-100 shadow-2xs"
                    placeholder="Enter current password"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-700">New Password</label>
                <input
                  type={showPassword ? "text" : "password"}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  minLength={8}
                  required
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50/70 hover:bg-white px-3 py-2 text-xs text-slate-900 outline-none focus:border-blue-500 focus:bg-white focus:ring-2 focus:ring-blue-100 shadow-2xs"
                  placeholder="Min 8 characters"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-700">Confirm New Password</label>
                <input
                  type={showPassword ? "text" : "password"}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  minLength={8}
                  required
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50/70 hover:bg-white px-3 py-2 text-xs text-slate-900 outline-none focus:border-blue-500 focus:bg-white focus:ring-2 focus:ring-blue-100 shadow-2xs"
                  placeholder="Re-type new password"
                />
              </div>

              <button
                type="submit"
                disabled={savingPassword}
                className="w-full rounded-xl bg-blue-600 hover:bg-blue-500 active:bg-blue-700 py-2.5 text-xs font-bold text-white shadow-xs disabled:opacity-50 transition cursor-pointer"
              >
                {savingPassword ? "Saving..." : "Update Password"}
              </button>
            </form>
          </div>

          {/* Portal Information Card */}
          <div className="rounded-2xl border border-slate-200/90 bg-white p-4 sm:p-5 shadow-2xs">
            <h4 className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Portal Security &amp; Registry</h4>
            <div className="mt-2.5 space-y-2 text-xs text-slate-600">
              <div className="flex justify-between py-1 border-b border-slate-100">
                <span className="text-slate-400">Account Role</span>
                <span className="font-bold text-slate-900">STAFF</span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-100">
                <span className="text-slate-400">Account Status</span>
                <span className="font-bold text-emerald-600">{profile.accountStatus}</span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-100">
                <span className="text-slate-400">School Scope</span>
                <span className="font-bold text-slate-900">{formatBranch(profile.school?.name).fullTitleSomali}</span>
              </div>
              <div className="flex justify-between py-1">
                <span className="text-slate-400">Global Registry</span>
                <span className="font-bold text-emerald-600 flex items-center gap-1">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                  Active EMP Record
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Edit Personal Details Modal */}
      {editOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs animate-in fade-in">
          <form
            onSubmit={handleSavePersonalDetails}
            className="w-full max-w-lg rounded-2xl bg-white p-5 sm:p-6 shadow-2xl border border-slate-100"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h4 className="text-base font-bold text-slate-900">Edit Personal Information</h4>
                <p className="text-xs text-slate-500">Cusbooneysii xogtaada xiriirka iyo dhalashada.</p>
              </div>
              <button
                type="button"
                onClick={() => setEditOpen(false)}
                className="text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4 space-y-3.5">
              <div>
                <label className="block text-xs font-bold text-slate-700">Phone Number *</label>
                <input
                  type="text"
                  required
                  value={editPhone}
                  onChange={(e) => setEditPhone(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-300 bg-slate-50/50 hover:bg-white px-3 py-2 text-xs sm:text-sm font-semibold text-slate-900 outline-none focus:border-blue-500 focus:bg-white focus:ring-2 focus:ring-blue-100 shadow-2xs"
                  placeholder="e.g. 08093632389"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700">Date of Birth (Birthday)</label>
                <input
                  type="date"
                  value={editDob}
                  onChange={(e) => setEditDob(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-300 bg-slate-50/50 hover:bg-white px-3 py-2 text-xs sm:text-sm font-semibold text-slate-900 outline-none focus:border-blue-500 focus:bg-white focus:ring-2 focus:ring-blue-100 shadow-2xs"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700">Gender</label>
                <select
                  value={editGender}
                  onChange={(e) => setEditGender(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-300 bg-slate-50/50 hover:bg-white px-3 py-2 text-xs sm:text-sm font-semibold text-slate-900 outline-none focus:border-blue-500 focus:bg-white focus:ring-2 focus:ring-blue-100 shadow-2xs cursor-pointer"
                >
                  <option value="">Select gender...</option>
                  <option value="Male">Male</option>
                  <option value="Female">Female</option>
                  <option value="Other">Other</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700">Residential Address</label>
                <input
                  type="text"
                  value={editAddress}
                  onChange={(e) => setEditAddress(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-300 bg-slate-50/50 hover:bg-white px-3 py-2 text-xs sm:text-sm font-semibold text-slate-900 outline-none focus:border-blue-500 focus:bg-white focus:ring-2 focus:ring-blue-100 shadow-2xs"
                  placeholder="e.g. 14 Main Street, City"
                />
              </div>
            </div>

            <div className="mt-5 flex justify-end gap-2 border-t border-slate-100 pt-3.5">
              <button
                type="button"
                onClick={() => setEditOpen(false)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingEdit}
                className="rounded-xl bg-blue-600 hover:bg-blue-500 active:bg-blue-700 px-5 py-2 text-xs font-bold text-white shadow-xs disabled:opacity-50 transition cursor-pointer"
              >
                {savingEdit ? "Saving..." : "Save Changes"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

