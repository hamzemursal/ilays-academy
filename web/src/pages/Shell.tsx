import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Link, NavLink, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { NotificationBell } from "../components/NotificationBell";
import {
  Activity,
  ArrowLeft,
  ArrowLeftRight,
  Award,
  BadgeCheck,
  BarChart2,
  BarChart3,
  Bell,
  Building2,
  BookOpen,
  Calendar,
  Camera,
  Check,
  CheckCircle2,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  ClipboardList,
  CreditCard,
  Download,
  FileSpreadsheet,
  FileText,
  GraduationCap,
  KeyRound,
  Layers,
  LayoutDashboard,
  LogOut,
  Mail,
  MapPin,
  Megaphone,
  Menu,
  MessageSquare,
  MoreHorizontal,
  Pencil,
  Phone,
  Plus,
  Search,
  Settings,
  School,
  Shield,
  Sparkles,
  Star,
  Trash2,
  TrendingUp,
  Upload,
  User,
  UserPlus,
  Users,
  UsersRound,
  Wallet,
  X,
  ExternalLink,
  AlertCircle,
  ShieldAlert,
  Briefcase,
  ShieldCheck,
  Clock,
  UserCheck,
} from "lucide-react";
import { api, type SessionUser } from "../lib/api";
import { PasswordLinkDialog } from "../components/PasswordLinkDialog";
import { AdminAvatar, ImageViewerModal } from "../components/AdminAvatar";
import { ProfileModal } from "../components/ProfileModal";
import { TabErrorBoundary } from "../components/TabErrorBoundary";
import { SuperAdminCommandCenter } from "../components/SuperAdminCommandCenter";
import { BranchCommandDashboard } from "../components/BranchCommandDashboard";
import { SuperAdminAlumniTab } from "../components/SuperAdminAlumniTab";
import {
  SuperAdminStaffPositionsTab,
  SuperAdminPositionRequestsTab,
  SuperAdminGlobalRegistryTab,
} from "../components/SuperAdminManagementTabs";
import {
  SuperAdminGlobalEmployeesTab,
  SuperAdminSchoolAdminsTab,
  SuperAdminAccountantsTab,
  SuperAdminSalaryContractsTab,
  SuperAdminPayrollTab,
  SuperAdminBranchJobTimesTab,
} from "../components/SuperAdminEmployeeTabs";
import { formatBranch } from "../lib/branchUtils";
import {
  OrganizationHeritageEditorModal,
  type OrganizationHeritage,
} from "../components/OrganizationHeritageEditor";

const labels: Record<string, string> = {
  SUPER_ADMIN: "Super Admin",
  SCHOOL_ADMIN: "School Admin",
  TEACHER: "Teacher",
  ACCOUNTANT: "Accountant",
  STAFF: "Staff",
  PARENT: "Waalid",
  STUDENT: "Arday",
};

type Summary = {
  organizations: number;
  schools: number;
  activeSchools?: number;
  users: number;
  students: number;
  maleStudents: number;
  femaleStudents: number;
  teachers: number;
  staff: number;
  accountants?: number;
  totalEmployees?: number;
  schoolAdminsTotal?: number;
  schoolAdminsAssigned?: number;
  schoolAdminsUnassigned?: number;
  parents: number;
  graduates: number;
  activeEnrollments: number;
  enrolledThisYear?: number;
  newAdmissionsThisYear?: number;
  classesCount?: number;
  sectionsCount?: number;
  pendingTransfers: number;
  feesCollected: number;
  feesOutstanding: number;
  schoolList: Array<{
    id: string;
    publicId?: string | null;
    name: string;
    code: string;
    type: string;
    address: string | null;
    primaryColor: string;
    accentColor: string;
    iconKey: string;
    isActive: boolean;
    isDemo: boolean;
    organization: string;
    activeEnrollments: number;
    parents?: number;
    users: number;
    teachers: number;
    staff: number;
    alumni: number;
    feesCollected: number;
    feesOutstanding: number;
    admin: {
      id: string;
      publicId?: string;
      userId?: string;
      firstName: string;
      lastName: string;
      email: string;
      phone: string;
      photoUrl?: string | null;
    } | null;
  }>;
};

type OrgRow = { id: string; name: string; isDemo: boolean; schools: number };

function splitAdminName(firstName: string, lastName: string) {
  const rest = lastName.trim().split(/\s+/).filter(Boolean);
  if (rest.length >= 2) return { firstName, middleName: rest[0], lastName: rest.slice(1).join(" ") };
  return { firstName, middleName: "", lastName: lastName.trim() };
}

type SchoolDash = {
  school: { name: string; code: string; type: "PRIMARY_ONLY" | "SECONDARY_ONLY" | "PRIMARY_AND_SECONDARY" };
  academicYear?: string;
  students: number;
  activeEnrollments: number;
  enrolledThisYear?: number;
  newAdmissionsThisYear?: number;
  teachers: number;
  parents: number;
  graduates: number;
  staff: number;
  accountants?: number;
  classesCount?: number;
  sectionsCount?: number;
  enrollmentTrends?: Array<{ id: string; name: string; isCurrent: boolean; count: number }>;
  fees: { unpaid: number; partial: number; paid: number; collected: number; outstanding: number };
  pendingTransfers: number;
  alumni: number;
  publishedAnnouncements: number;
  exams: number;
  attendanceRate: number | null;
  attendanceToday?: {
    present: number;
    absent: number;
    late: number;
    onLeave: number;
    total: number;
  };
  recentActivities?: Array<{
    id: string;
    type: "ENROLLMENT" | "PAYMENT" | "CONDUCT";
    title: string;
    subtitle: string;
    time: string;
  }>;
};

type TeacherDash = {
  assignmentCount: number;
  sections: Array<{ id: string; name: string; level: string; year: string }>;
  subjects: Array<{ id: string; name: string }>;
  pendingMarks: number;
  announcements: number;
};

type AccountantDash = {
  isCentralAccountant?: boolean;
  branches?: Array<{ id: string; name: string; code: string }>;
  selectedSchoolId?: string;
  collected: number;
  paymentCount: number;
  outstanding: number;
  waived: number;
  unpaid: number;
  partial: number;
  pendingCentralApprovals?: number;
  pendingReversals?: number;
  branchBreakdown?: Array<{
    schoolId: string;
    schoolName: string;
    schoolCode: string;
    collected: number;
    outstanding: number;
    openBills: number;
  }>;
  recentPayments: Array<{ id: string; receiptNumber: string; amount: number; branchName?: string; student: string; createdAt?: string }>;
};

type NavIconKey =
  | "dashboard"
  | "academic"
  | "sections"
  | "students"
  | "teachers"
  | "staff"
  | "parents"
  | "announcements"
  | "attendance"
  | "exams"
  | "finance"
  | "promotion"
  | "alumni"
  | "transfers"
  | "reports"
  | "results"
  | "audit"
  | "search"
  | "subjects"
  | "children"
  | "marks"
  | "profile"
  | "settings"
  | "schools"
  | "conduct"
  | "admins"
  | "employees"
  | "accountants"
  | "payroll"
  | "phone"
  | "about";

type NavItem = { to: string; label: string; icon: NavIconKey; group?: string };

const iconClass = "h-5 w-5 shrink-0";
const navIcons: Record<NavIconKey, ReactNode> = {
  dashboard: <LayoutDashboard className={iconClass} />,
  academic: <Calendar className={iconClass} />,
  sections: <Layers className={iconClass} />,
  students: <Users className={iconClass} />,
  teachers: <UserPlus className={iconClass} />,
  staff: <ClipboardList className={iconClass} />,
  parents: <UsersRound className={iconClass} />,
  announcements: <Megaphone className={iconClass} />,
  attendance: <BadgeCheck className={iconClass} />,
  exams: <FileText className={iconClass} />,
  finance: <Wallet className={iconClass} />,
  promotion: <GraduationCap className={iconClass} />,
  alumni: <GraduationCap className={iconClass} />,
  transfers: <ArrowLeftRight className={iconClass} />,
  reports: <BarChart3 className={iconClass} />,
  results: <Award className={iconClass} />,
  audit: <Shield className={iconClass} />,
  search: <Search className={iconClass} />,
  subjects: <BookOpen className={iconClass} />,
  children: <Users className={iconClass} />,
  marks: <Pencil className={iconClass} />,
  profile: <User className={iconClass} />,
  settings: <Settings className={iconClass} />,
  schools: <School className={iconClass} />,
  about: <Building2 className={iconClass} />,
  conduct: <ShieldAlert className={iconClass} />,
  admins: <ShieldCheck className={iconClass} />,
  employees: <Users className={iconClass} />,
  accountants: <Wallet className={iconClass} />,
  payroll: <CreditCard className={iconClass} />,
  phone: <Phone className={iconClass} />,
};

export function Shell({
  user,
  onLogout,
  onExitSchool,
  onUserUpdated,
  title,
  children,
}: {
  user: SessionUser;
  onLogout: () => void;
  onExitSchool?: () => void;
  onUserUpdated?: (user: SessionUser) => void;
  title: string;
  children: ReactNode;
}) {
  const navigate = useNavigate();
  const location = useLocation();
  const searchRef = useRef<HTMLInputElement>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const [headerQuery, setHeaderQuery] = useState("");
  const [profileModalOpen, setProfileModalOpen] = useState(false);
  const [profileDropdownOpen, setProfileDropdownOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const [branchDropdownOpen, setBranchDropdownOpen] = useState(false);
  const branchDropdownRef = useRef<HTMLDivElement>(null);
  const [staffHasAttendance, setStaffHasAttendance] = useState(false);
  const [staffHasAccounting, setStaffHasAccounting] = useState(false);

  useEffect(() => {
    if (user.role === "STAFF") {
      api<{ assignments?: Array<{ responsibility: string }> }>("/api/v1/staff-portal/my-profile")
        .then((res) => {
          const list = Array.isArray(res?.assignments) ? res.assignments : [];
          setStaffHasAttendance(list.some((a) => a.responsibility === "ATTENDANCE"));
          setStaffHasAccounting(list.some((a) => a.responsibility === "ACCOUNTING" || a.responsibility === "FINANCE"));
        })
        .catch(() => {
          setStaffHasAttendance(false);
          setStaffHasAccounting(false);
        });
    } else {
      setStaffHasAttendance(false);
      setStaffHasAccounting(false);
    }
  }, [user.role, user.id]);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setProfileDropdownOpen(false);
      }
      if (branchDropdownRef.current && !branchDropdownRef.current.contains(event.target as Node)) {
        setBranchDropdownOpen(false);
      }
    }
    if (profileDropdownOpen || branchDropdownOpen) {
      document.addEventListener("mousedown", handleClickOutside);
    }
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [profileDropdownOpen, branchDropdownOpen]);

  async function handleSwitchBranch(targetSchoolId: string) {
    if (!user.school || targetSchoolId === user.school.id) {
      setBranchDropdownOpen(false);
      return;
    }
    try {
      await api("/api/v1/school/switch-branch", {
        method: "POST",
        body: JSON.stringify({ schoolId: targetSchoolId }),
      });
      window.location.reload();
    } catch {
      setBranchDropdownOpen(false);
    }
  }

  const links: NavItem[] =
    user.role === "SCHOOL_ADMIN"
      ? !user.school
        ? [
          { to: "/school/dashboard", label: "Dashboard", icon: "dashboard" },
          { to: "/about-ilays-academy", label: "About Ilays Academy", icon: "about" },
        ]
        : [
          { to: "/school/dashboard", label: "Dashboard", icon: "dashboard", group: "Overview" },
          { to: "/school/academic-years", label: "Academic Years", icon: "academic", group: "Academic Setup & People" },
          { to: "/school/sections", label: "Classes & Sections", icon: "sections", group: "Academic Setup & People" },
          { to: "/school/students", label: "Students", icon: "students", group: "Academic Setup & People" },
          { to: "/school/parents", label: "Parents", icon: "parents", group: "Academic Setup & People" },
          { to: "/school/teachers", label: "Teachers", icon: "teachers", group: "Academic Setup & People" },
          { to: "/school/attendance", label: "Attendance", icon: "attendance", group: "Daily Academics & Exams" },
          { to: "/school/exams", label: "Exams", icon: "exams", group: "Daily Academics & Exams" },
          { to: "/school/results", label: "Results", icon: "results", group: "Daily Academics & Exams" },
          { to: "/school/subjects", label: "Subjects", icon: "subjects", group: "Daily Academics & Exams" },
          { to: "/school/promotion", label: "Promotion", icon: "promotion", group: "Daily Academics & Exams" },
          { to: "/school/staff", label: "Staff Members", icon: "staff", group: "Welfare & Staff" },
          { to: "/school/accountants", label: "Accountants", icon: "accountants", group: "Welfare & Staff" },
          { to: "/school/conduct", label: "Conduct & Welfare", icon: "conduct", group: "Welfare & Staff" },
          { to: "/school/fees", label: "Finance", icon: "finance", group: "Finance & Operations" },
          { to: "/school/transfers", label: "Transfers", icon: "transfers", group: "Finance & Operations" },
          { to: "/school/documents", label: "Document Center", icon: "reports", group: "Finance & Operations" },
          { to: "/school/alumni", label: "Alumni", icon: "alumni", group: "Finance & Operations" },
          { to: "/school/reports", label: "Reports", icon: "reports", group: "Finance & Operations" },
          { to: "/school/announcements", label: "Announcements", icon: "announcements", group: "Finance & Operations" },
          { to: "/school/audit", label: "Audit Log", icon: "audit", group: "System" },
          { to: "/school/settings", label: "Settings", icon: "settings", group: "System" },
          { to: "/about-ilays-academy", label: "About Ilays Academy", icon: "about", group: "System" },
        ]
      : user.role === "TEACHER"
        ? [
          { to: "/teacher/dashboard", label: "Dashboard", icon: "dashboard" },
          { to: "/teacher/profile", label: "My Profile", icon: "profile" },
          { to: "/teacher/schools", label: "My Schools", icon: "schools" },
          { to: "/teacher/assignments", label: "My Assignments", icon: "academic" },
          { to: "/teacher/exams", label: "Exams & Results", icon: "exams" },
          { to: "/teacher/marks", label: "Marks Entry", icon: "marks" },
          { to: "/teacher/attendance", label: "Attendance", icon: "attendance" },
          { to: "/teacher/conduct", label: "Conduct & Welfare", icon: "conduct" },
          { to: "/teacher/announcements", label: "Announcements", icon: "announcements" },
          { to: "/about-ilays-academy", label: "About Ilays Academy", icon: "about" },
        ]
        : user.role === "PARENT"
          ? [
            { to: "/parent/dashboard", label: "Carruurteyda", icon: "children" },
            { to: "/parent/conduct", label: "Anshaxa & Horumarka", icon: "conduct" },
            { to: "/parent/attendance", label: "Joogitaanka", icon: "attendance" },
            { to: "/parent/fees", label: "Kharashaadka", icon: "finance" },
            { to: "/parent/results", label: "Natiijooyinka", icon: "exams" },
            { to: "/parent/announcements", label: "Ogeysiisyada", icon: "announcements" },
            { to: "/about-ilays-academy", label: "About Ilays Academy", icon: "about" },
          ]
          : user.role === "ACCOUNTANT"
            ? [
              { to: "/accountant/dashboard", label: "Dashboard", icon: "dashboard" },
              { to: "/accountant/fees", label: "Fees", icon: "finance" },
              { to: "/accountant/profile", label: "Profile", icon: "profile" },
              { to: "/accountant/announcements", label: "Announcements", icon: "announcements" },
              { to: "/about-ilays-academy", label: "About Ilays Academy", icon: "about" },
            ]
            : user.role === "STAFF"
              ? ([
                { to: "/staff/dashboard", label: "Dashboard", icon: "dashboard" },
                ...(staffHasAttendance ? [{ to: "/staff/attendance", label: "Attendance", icon: "attendance" }] : []),
                ...(staffHasAccounting ? [{ to: "/staff/fees", label: "Fees", icon: "finance" }] : []),
                { to: "/staff/profile", label: "Profile", icon: "profile" },
                { to: "/staff/announcements", label: "Announcements", icon: "announcements" },
                { to: "/about-ilays-academy", label: "About Ilays Academy", icon: "about" },
              ] as NavItem[])
              : user.role === "STUDENT"
                ? [
                  { to: "/student/dashboard", label: "Xogta & Natiijooyinka", icon: "dashboard" },
                  { to: "/student/conduct", label: "Anshaxa & Horumarka", icon: "conduct" },
                  { to: "/student/attendance", label: "Joogitaanka", icon: "attendance" },
                  { to: "/student/fees", label: "Kharashaadka", icon: "finance" },
                  { to: "/student/branch-contact", label: "Branch Contact", icon: "phone" },
                  { to: "/student/announcements", label: "Ogeysiisyada", icon: "announcements" },
                  { to: "/about-ilays-academy", label: "About Ilays Academy", icon: "about" },
                ]
                : user.role === "SUPER_ADMIN"
                  ? [
                    { to: "/superadmin/dashboard", label: "Dashboard", icon: "dashboard", group: "Overview" },
                    { to: "/superadmin/dashboard?tab=schools", label: "Branches", icon: "schools", group: "Overview" },
                    { to: "/superadmin/dashboard?tab=alumni", label: "Alumni & Graduates", icon: "alumni", group: "Overview" },
                    { to: "/superadmin/parents", label: "Parents", icon: "parents", group: "Overview" },
                    { to: "/superadmin/announcements", label: "Announcements", icon: "announcements", group: "Overview" },
                    { to: "/superadmin/management", label: "Super Admin Management", icon: "admins", group: "Security & Access" },
                    { to: "/superadmin/recovery-admin", label: "Account Recovery", icon: "settings", group: "Security & Access" },
                    { to: "/superadmin/dashboard?tab=admins", label: "School Admins", icon: "admins", group: "Staff & Management" },
                    { to: "/superadmin/dashboard?tab=teachers", label: "Teachers", icon: "teachers", group: "Staff & Management" },
                    { to: "/superadmin/dashboard?tab=staff", label: "Staff Members", icon: "staff", group: "Staff & Management" },
                    { to: "/superadmin/dashboard?tab=employees", label: "Global Employees", icon: "employees", group: "Staff & Management" },
                    { to: "/superadmin/dashboard?tab=accountants", label: "Accountants", icon: "accountants", group: "Staff & Management" },
                    { to: "/superadmin/dashboard?tab=global_registry", label: "Identity Governance", icon: "employees", group: "Staff & Management" },
                    { to: "/superadmin/dashboard?tab=salaries", label: "Salary Contracts", icon: "exams", group: "Finance & Operations" },
                    { to: "/superadmin/dashboard?tab=payroll", label: "Payroll", icon: "payroll", group: "Finance & Operations" },
                    { to: "/about-ilays-academy", label: "About Ilays Academy", icon: "about", group: "Institution" },
                  ]
                  : [
                    { to: "/superadmin/dashboard", label: "Dashboard", icon: "dashboard" },
                    { to: "/about-ilays-academy", label: "About Ilays Academy", icon: "about" },
                  ];

  const portalLabel = `${labels[user.role] ?? user.role} Portal`;
  const announcementTo: Record<string, string> = {
    SUPER_ADMIN: "/superadmin/announcements",
    SCHOOL_ADMIN: "/school/announcements",
    TEACHER: "/teacher/announcements",
    PARENT: "/parent/announcements",
    ACCOUNTANT: "/accountant/announcements",
    STAFF: "/staff/announcements",
    STUDENT: "/student/announcements",
  };
  const subtitle =
    location.pathname === "/about-ilays-academy"
      ? "Official Institution  History, Leadership, and Educational Excellence."
      : location.pathname.startsWith("/parent/children/")
        ? "Maamul macluumaadka ilmahaaga, taariikhda dugsiga, joogitaanka, iyo natiijooyinka."
        : location.pathname.startsWith("/parent/fees")
          ? "Hadhaaga lacagta, bixinta, iyo rasiidhada carruurtaada."
          : location.pathname.startsWith("/parent/attendance")
            ? "Diiwaanka joogitaanka ardayga ee bille iyo maalinle."
            : location.pathname.startsWith("/parent/results")
              ? "Natiijooyinka iyo buundooyinka imtixaannada ee carruurtaada."
              : location.pathname.startsWith("/parent")
                ? "La soco joogitaanka maalinlaha ah, natiijooyinka imtixaanka, iyo wararka dugsiga."
                : location.pathname.startsWith("/teacher/marks")
                  ? "Choose your school, year, and exam, then open the marksheet for your subject."
                  : location.pathname.startsWith("/teacher/exams")
                    ? "Exams created for your classes. You can enter marks, not create the exam."
                    : location.pathname.startsWith("/teacher/assignments")
                      ? "Your classes, sections, and subjects at each school."
                      : location.pathname.startsWith("/teacher/schools")
                        ? "Schools you are assigned to teach in."
                        : location.pathname.startsWith("/teacher/profile")
                          ? "Your teacher record."
                          : location.pathname.startsWith("/teacher")
                            ? "Your classes, exams, and marks."
                            : location.pathname.startsWith("/school/sections")
                              ? "Browse and manage classes, sections, and students by academic year."
                              : location.pathname.startsWith("/school/results")
                                ? "Review submitted marks, approve them, then publish the approved results."
                                : location.pathname.startsWith("/school/exams")
                                  ? "Choose the year, dates, classes, sections, and subjects. You can edit the exam later."
                                  : location.pathname.startsWith("/school/subjects")
                                    ? "Every subject offered at this school."
                                    : location.pathname.startsWith("/school")
                                      ? "Manage students, staff, academics, and school operations."
                                      : location.pathname.startsWith("/superadmin")
                                        ? "Every school in your organization, by division."
                                        : location.pathname.startsWith("/accountant")
                                          ? "Track collections, balances, and recent payments."
                                          : location.pathname.startsWith("/student")
                                            ? "View Your attendance,  class, published results, and academic year."
                                            : location.pathname.startsWith("/staff/attendance")
                                              ? "Class attendance management and daily recording for authorized branch classes."
                                              : "Your staff workspace.";

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        searchRef.current?.focus();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    setMenuOpen(false);
    setMobileSearchOpen(false);
  }, [location.pathname, location.search]);

  function submitSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = headerQuery.trim();
    if (user.role === "SCHOOL_ADMIN" || user.role === "SUPER_ADMIN") {
      navigate(`/school/search?q=${encodeURIComponent(value)}`);
      return;
    }
    const next = new URLSearchParams(location.search);
    if (value) next.set("q", value);
    else next.delete("q");
    navigate({ pathname: location.pathname, search: next.toString() });
  }

  const schoolMenu = user.role === "SCHOOL_ADMIN";
  const isSuperAdminMenu = user.role === "SUPER_ADMIN" && !user.actingFromSuperAdmin;
  const hideShellTitle =
    (schoolMenu &&
      (title === "Parents" ||
        title === "Students" ||
        title === "Classes & Sections" ||
        title === "Attendance" ||
        title === "Student profile" ||
        title === "Dashboard" ||
        title === "School dashboard")) ||
    (Boolean(title) && title.toLowerCase().includes("profile"));

  return (
    <div className="flex h-screen h-[100dvh] w-full overflow-hidden bg-[#f8fafc] text-slate-900">
      {/* Mobile Drawer Backdrop */}
      {menuOpen ? (
        <button
          className="fixed inset-0 z-40 bg-slate-950/50 backdrop-blur-xs md:hidden cursor-pointer"
          aria-label="Close menu"
          onClick={() => setMenuOpen(false)}
        />
      ) : null}

      {/* 1. FIXED APPLICATION SIDEBAR (Compact Premium 244px) */}
      <aside
        className={`${menuOpen ? "translate-x-0 shadow-2xl" : "-translate-x-full"
          } fixed inset-y-0 left-0 z-50 flex h-full h-[100dvh] w-[244px] shrink-0 flex-col border-r transition-transform duration-200 ease-in-out md:static md:translate-x-0 ${schoolMenu
            ? "border-teal-700/30 bg-gradient-to-b from-[#0f766e] via-[#0d5e63] to-[#0f4454] text-white"
            : isSuperAdminMenu
              ? "border-blue-600/40 bg-[#1e40af] text-white"
              : "border-slate-800 bg-[#0f172a] text-slate-200"
          }`}
      >
        {/* Top Branding Header - Height 52px */}
        <div className={`flex h-[52px] shrink-0 items-center justify-between gap-2.5 px-3.5 ${schoolMenu ? "border-b border-white/15 bg-[#0b5350]/60 backdrop-blur-sm" : isSuperAdminMenu ? "border-b border-blue-500/30 bg-[#1e3a8a]" : "border-b border-slate-800"}`}>
          <div className="flex items-center gap-2.5 min-w-0">
            <img src="/school-logo.svg" alt="" className="h-8 w-8 shrink-0 rounded-full bg-white object-cover ring-2 ring-white/30 shadow-xs" />
            <div className="min-w-0">
              <div className="truncate text-xs font-extrabold text-white">
                {user.organizationName || "Ilays Academy"}
              </div>
              <div className={`truncate text-[10px] font-semibold uppercase tracking-wider ${schoolMenu ? "text-teal-200" : isSuperAdminMenu ? "text-blue-200" : "text-slate-400"}`}>
                {user.actingFromSuperAdmin
                  ? "School view"
                  : user.school?.name
                    ? `${formatBranch(user.school.name).branchName} · ${portalLabel}`
                    : user.role === "PARENT"
                      ? "Parent Portal"
                      : user.role === "STUDENT"
                        ? "Student Portal"
                        : portalLabel}
              </div>
            </div>
          </div>
          {/* Mobile close button */}
          <button
            type="button"
            onClick={() => setMenuOpen(false)}
            className={`grid h-7 w-7 place-items-center rounded-lg md:hidden cursor-pointer ${schoolMenu || isSuperAdminMenu ? "text-white/80 hover:text-white hover:bg-white/15" : "text-slate-400 hover:text-slate-600"}`}
            aria-label="Close sidebar"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Section title */}
        <div className={`shrink-0 px-4 pt-2.5 pb-1 text-[10px] font-bold uppercase tracking-[0.12em] ${schoolMenu ? "text-teal-200/85" : isSuperAdminMenu ? "text-blue-200/90 font-bold" : "text-slate-500"}`}>
          {user.role === "PARENT" || user.role === "STUDENT" ? "LIISKA GUUD" : "Main menu"}
        </div>

        {/* Navigation Items - Compact buttons with bottom breathing room */}
        <nav className="flex flex-1 min-h-0 flex-col gap-0.5 overflow-y-auto px-2.5 pt-0.5 pb-4 custom-scrollbar">
          {links.map((item, index) => {
            let isCustomActive = false;
            if (user.role === "SUPER_ADMIN") {
              if (location.pathname === "/superadmin/dashboard") {
                const currentTab = (new URLSearchParams(location.search).get("tab") || "schools").toLowerCase();
                if (item.to.includes("tab=")) {
                  const itemTab = new URLSearchParams(item.to.split("?")[1] || "").get("tab")?.toLowerCase();
                  isCustomActive = itemTab === currentTab && location.search.toLowerCase().includes(`tab=${itemTab}`);
                } else if (item.to === "/superadmin/dashboard") {
                  isCustomActive = !location.search || !location.search.toLowerCase().includes("tab=");
                }
              } else if (item.to.includes("tab=alumni") && location.pathname.startsWith("/superadmin/alumni")) {
                isCustomActive = true;
              } else if (item.to.includes("tab=admins") && location.pathname.startsWith("/superadmin/admins")) {
                isCustomActive = true;
              } else if (item.to.includes("tab=teachers") && location.pathname.startsWith("/superadmin/teachers")) {
                isCustomActive = true;
              } else if (item.to.includes("tab=staff") && location.pathname.startsWith("/superadmin/staff")) {
                isCustomActive = true;
              } else if (item.to.includes("tab=employees") && location.pathname.startsWith("/superadmin/employees")) {
                isCustomActive = true;
              } else if (item.to.includes("parents") && location.pathname.startsWith("/superadmin/parents")) {
                isCustomActive = true;
              } else if (item.to.includes("?") && `${location.pathname}${location.search}` === item.to) {
                isCustomActive = true;
              } else {
                isCustomActive = location.pathname === item.to;
              }
            } else if (item.to.includes("?")) {
              isCustomActive = `${location.pathname}${location.search}` === item.to;
            } else {
              isCustomActive = location.pathname === item.to;
            }

            const showGroup = !schoolMenu && Boolean(item.group && (index === 0 || links[index - 1]?.group !== item.group));

            return (
              <div key={item.to} className="flex flex-col">
                {showGroup && (
                  <div className={`px-2.5 pt-1.5 pb-0.5 text-[9px] font-bold uppercase tracking-[0.09em] ${isSuperAdminMenu
                    ? `text-blue-200/90 font-bold ${index > 0 ? "mt-1 pt-1.5" : ""}`
                    : "text-slate-500"
                    }`}>
                    {item.group}
                  </div>
                )}
                <Link
                  to={item.to}
                  onClick={() => setMenuOpen(false)}
                  className={
                    schoolMenu
                      ? `group relative flex h-8 items-center gap-2.5 rounded-xl px-2.5 text-[12px] transition-all duration-150 ${isCustomActive
                        ? "bg-white font-bold text-[#0f5e59] shadow-md shadow-teal-950/20"
                        : "font-medium text-teal-50/90 hover:bg-white/14 hover:text-white"
                      }`
                      : isSuperAdminMenu
                        ? `flex h-7.5 items-center gap-2.5 rounded-lg px-2.5 text-[12px] transition ${isCustomActive
                          ? "bg-white font-extrabold text-[#1e40af] shadow-md shadow-blue-950/20"
                          : "text-blue-100 hover:bg-white/15 hover:text-white active:bg-white active:text-[#1e40af] active:font-bold active:shadow-md"
                        }`
                        : `flex h-8.5 items-center gap-2.5 rounded-lg px-2.5 text-xs transition ${isCustomActive
                          ? "bg-blue-600 font-medium text-white shadow-xs shadow-blue-500/25"
                          : "text-slate-300 hover:bg-slate-800 hover:text-white"
                        }`
                  }
                >
                  <span
                    className={
                      schoolMenu
                        ? `transition-opacity shrink-0 [&>svg]:h-4 [&>svg]:w-4 ${isCustomActive
                          ? "text-[#0f766e] opacity-100"
                          : "text-teal-100/85 opacity-90 group-hover:text-white group-hover:opacity-100"
                        }`
                        : `transition-opacity shrink-0 [&>svg]:h-4 [&>svg]:w-4 ${isCustomActive ? "opacity-100" : "opacity-80"}`
                    }
                  >
                    {navIcons[item.icon]}
                  </span>
                  <span className="truncate">{item.label}</span>
                </Link>
              </div>
            );
          })}
        </nav>

      </aside>

      {/* 2. MAIN APPLICATION COLUMN */}
      <section className="flex flex-1 flex-col h-full h-[100dvh] min-w-0 overflow-hidden">
        {/* Top Header - Compact 58px Height with crisp soft-blue backdrop so mini-cards stand out */}
        <header className="shrink-0 z-30 flex h-[58px] items-center justify-between gap-2 sm:gap-3 border-b border-blue-100/90 bg-gradient-to-r from-slate-100/90 via-blue-50/70 to-slate-100/90 px-3 sm:px-4 md:px-5 shadow-xs backdrop-blur-md">
          {mobileSearchOpen ? (
            <div className="flex h-full w-full items-center gap-2 animate-in fade-in duration-150">
              <button
                type="button"
                onClick={() => setMobileSearchOpen(false)}
                className="grid h-8.5 w-8.5 shrink-0 place-items-center rounded-lg border border-slate-200 text-slate-500 hover:bg-slate-100 cursor-pointer"
                aria-label="Close search"
              >
                <X className="h-4 w-4" />
              </button>
              <form className="relative flex-1" onSubmit={(e) => { submitSearch(e); setMobileSearchOpen(false); }}>
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  autoFocus
                  value={headerQuery}
                  onChange={(event) => setHeaderQuery(event.target.value)}
                  className="h-8.5 w-full rounded-lg border border-slate-200 bg-slate-50 pl-9 pr-3 text-xs font-medium text-slate-800 outline-none placeholder:text-slate-400 focus:border-[#2563eb] focus:bg-white"
                  placeholder={user.role === "PARENT" || user.role === "STUDENT" ? "Raadi arday, macallin, fasal..." : "Search students, teachers, classes..."}
                />
              </form>
            </div>
          ) : (
            <>
              <div className="flex items-center gap-2 min-w-0">
                <button className="grid h-8.5 w-8.5 shrink-0 place-items-center rounded-lg border border-slate-200 text-slate-600 md:hidden hover:bg-slate-50 cursor-pointer" aria-label="Open menu" onClick={() => setMenuOpen(true)}>
                  <Menu className="h-4 w-4" />
                </button>

                {/* Super Admin Active Branch Header Pill (Always prominently visible when in branch) */}
                {user.actingFromSuperAdmin && user.school ? (
                  <div className="flex items-center gap-1.5 sm:gap-2">
                    <div className="flex items-center gap-2 rounded-xl border border-amber-300 bg-amber-50 px-2.5 py-1 text-left shadow-2xs">
                      <div className="relative grid h-7 w-7 place-items-center rounded-lg bg-amber-500 text-white font-bold text-xs shadow-xs shrink-0">
                        <Building2 className="h-4 w-4" />
                        <span className="absolute -top-0.5 -right-0.5 flex h-2 w-2">
                          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-amber-400 opacity-75"></span>
                          <span className="relative inline-flex rounded-full h-2 w-2 bg-amber-500"></span>
                        </span>
                      </div>
                      <div className="leading-tight text-left">
                        <div className="flex items-center gap-1.5">
                          <span className="text-[9px] font-black uppercase tracking-wider bg-amber-200/90 text-amber-950 px-1.5 py-0.2 rounded">
                            Super Admin
                          </span>
                          <span className="text-[10px] font-bold text-amber-800 hidden sm:inline">
                            {user.school.code ? `[${user.school.code}]` : "Branch Context"}
                          </span>
                        </div>
                        <div className="truncate text-xs font-black text-slate-900 max-w-[130px] sm:max-w-[220px]" title={formatBranch(user.school.name, user.organizationName).fullTitle}>
                          {formatBranch(user.school.name, user.organizationName).branchName || user.school.name}
                        </div>
                      </div>
                    </div>
                    {onExitSchool && (
                      <button
                        type="button"
                        onClick={onExitSchool}
                        className="flex items-center gap-1 rounded-xl bg-slate-900 hover:bg-slate-800 px-2.5 py-1.5 text-xs font-bold text-white shadow-xs transition active:scale-95 cursor-pointer shrink-0"
                        title="Exit branch view and return to Super Admin"
                      >
                        <ArrowLeft className="h-3.5 w-3.5 text-amber-400" />
                        <span className="hidden md:inline">Exit Branch</span>
                      </button>
                    )}
                  </div>
                ) : schoolMenu && user.school ? (
                  <div className="relative" ref={branchDropdownRef}>
                    <button
                      type="button"
                      onClick={() => {
                        if (["SCHOOL_ADMIN", "ACCOUNTANT"].includes(user.role) && user.assignedBranches && user.assignedBranches.length > 1) {
                          setBranchDropdownOpen((prev) => !prev);
                        }
                      }}
                      className={`hidden lg:flex items-center gap-2 rounded-xl border border-blue-200/80 bg-white px-2.5 py-1 shadow-xs text-left transition ${["SCHOOL_ADMIN", "ACCOUNTANT"].includes(user.role) && user.assignedBranches && user.assignedBranches.length > 1
                        ? "hover:border-blue-300 hover:bg-blue-50/50 cursor-pointer"
                        : ""
                        }`}
                      title={formatBranch(user.school.name, user.organizationName).branchName}
                    >
                      <div className="grid h-7 w-7 place-items-center rounded-lg bg-blue-600 text-white shadow-2xs">
                        <School className="h-3.5 w-3.5" />
                      </div>
                      <div className="leading-tight text-left">
                        <div className="truncate text-xs font-bold text-slate-900 max-w-[190px]">
                          {formatBranch(user.school.name).branchName} ({user.organizationName || "Ilays Academy"})
                        </div>
                        <div className="text-[9px] font-medium text-slate-500">Academic Year 2024 - 2025</div>
                      </div>
                      {["SCHOOL_ADMIN", "ACCOUNTANT"].includes(user.role) && user.assignedBranches && user.assignedBranches.length > 1 && (
                        <ChevronDown className="h-3 w-3 text-slate-400 ml-0.5" />
                      )}
                    </button>

                    {/* Branch Switcher Dropdown */}
                    {branchDropdownOpen && user.assignedBranches && user.assignedBranches.length > 1 && (
                      <div className="absolute left-0 mt-2 w-64 rounded-2xl border border-slate-200 bg-white p-2 shadow-xl z-50 animate-in fade-in zoom-in-95 duration-100">
                        <div className="px-3 py-2 border-b border-slate-100 mb-1">
                          <p className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Dooro Laanta (Switch Branch)</p>
                          <p className="text-xs font-semibold text-slate-700">Dugsiyada aad u xilsaaran tahay</p>
                        </div>
                        <div className="space-y-0.5">
                          {user.assignedBranches.map((b) => {
                            const isCurrent = b.id === user.school?.id;
                            return (
                              <button
                                key={b.id}
                                type="button"
                                onClick={() => handleSwitchBranch(b.id)}
                                className={`flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-xs font-medium transition cursor-pointer ${isCurrent
                                  ? "bg-blue-50 font-bold text-[#2563eb]"
                                  : "text-slate-700 hover:bg-slate-50"
                                  }`}
                              >
                                <div className="flex items-center gap-2 truncate">
                                  <Building2 className={`h-3.5 w-3.5 ${isCurrent ? "text-blue-600" : "text-slate-400"}`} />
                                  <span className="truncate">{b.name}</span>
                                </div>
                                {isCurrent && <Check className="h-4 w-4 shrink-0 text-blue-600" />}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                ) : null}
              </div>

              {/* Search bar in the center - hidden for STAFF & ACCOUNTANT */}
              {!["STAFF", "ACCOUNTANT"].includes(user.role) ? (
                <>
                  {/* Mobile Search Button */}
                  <button
                    type="button"
                    onClick={() => setMobileSearchOpen(true)}
                    className="grid h-8.5 w-8.5 shrink-0 place-items-center rounded-lg border border-slate-200 text-slate-600 sm:hidden hover:bg-slate-50 transition cursor-pointer"
                    aria-label="Open search bar"
                  >
                    <Search className="h-3.5 w-3.5" />
                  </button>

                  {/* Tablet & Desktop Search Input */}
                  <form className="relative min-w-0 flex-1 max-w-md mx-2 md:mx-4 hidden sm:block" onSubmit={submitSearch}>
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-blue-500" />
                    <input
                      ref={searchRef}
                      value={headerQuery}
                      onChange={(event) => setHeaderQuery(event.target.value)}
                      className="h-9 w-full rounded-xl border border-blue-200/80 bg-white pl-9 pr-3.5 text-xs font-medium text-slate-800 shadow-xs outline-none placeholder:text-slate-400 focus:border-blue-500 focus:ring-2 focus:ring-blue-100 transition-all"
                      placeholder={user.role === "PARENT" || user.role === "STUDENT" ? "Raadi arday, macallin, fasal..." : "Search students, teachers, classes..."}
                    />
                  </form>
                </>
              ) : (
                <div className="flex-1" />
              )}

              {/* Right actions: Notification bell & drawer and Profile dropdown */}
              <div className="flex items-center gap-2 shrink-0">
                <NotificationBell announcementsPath={announcementTo[user.role]} />

                {/* Profile Avatar & Name Block (Right Side) */}
                <div className="relative" ref={dropdownRef}>
                  <button
                    type="button"
                    onClick={() => setProfileDropdownOpen((prev) => !prev)}
                    className="group flex items-center gap-2.5 rounded-2xl border border-slate-200/90 bg-gradient-to-r from-white to-slate-50/90 pl-1.5 pr-3 py-1 shadow-xs hover:border-blue-300 hover:shadow-sm transition-all text-left cursor-pointer"
                    aria-label="User Profile Menu"
                  >
                    <div className="rounded-xl ring-2 ring-blue-100/80 group-hover:ring-blue-200 transition">
                      <AdminAvatar photoUrl={user.photoUrl} name={`${user.firstName} ${user.lastName}`} role={user.role} size="xs" />
                    </div>
                    <div className="hidden sm:block leading-tight text-left">
                      <div className="text-xs font-bold text-slate-900">{user.firstName} {user.lastName}</div>
                      <div className="text-[10px] font-semibold text-blue-600">{labels[user.role] ?? user.role}</div>
                    </div>
                    <ChevronDown className={`h-3.5 w-3.5 text-slate-400 hidden sm:block transition-transform duration-150 ${profileDropdownOpen ? "rotate-180 text-blue-600" : ""}`} />
                  </button>

                  {/* Modern Profile Card Dropdown */}
                  {profileDropdownOpen && (
                    <div className="absolute right-0 mt-2.5 w-68 rounded-2xl border border-slate-200/90 bg-white shadow-2xl overflow-hidden z-50 animate-in fade-in zoom-in-95 duration-100">
                      <div className="bg-gradient-to-r from-blue-50 via-teal-50/60 to-white px-4 py-3.5 border-b border-slate-100">
                        <div className="flex items-center gap-3">
                          <div className="rounded-2xl ring-2 ring-white shadow-xs shrink-0">
                            <AdminAvatar photoUrl={user.photoUrl} name={`${user.firstName} ${user.lastName}`} role={user.role} size="sm" />
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-extrabold text-slate-900 truncate">{user.firstName} {user.lastName}</p>
                            <p className="text-[11px] text-slate-500 truncate">{user.email}</p>
                            <div className="mt-1.5 flex flex-wrap items-center gap-1">
                              <span className="inline-flex items-center rounded-full bg-blue-600/10 px-2 py-0.5 text-[10px] font-bold text-blue-700">
                                {labels[user.role] ?? user.role}
                              </span>
                              {user.school?.name ? (
                                <span className="inline-flex items-center rounded-full bg-teal-600/10 px-2 py-0.5 text-[10px] font-semibold text-teal-700 truncate max-w-[120px]">
                                  {formatBranch(user.school.name).branchName}
                                </span>
                              ) : null}
                            </div>
                          </div>
                        </div>
                      </div>

                      <div className="p-2 space-y-1">
                        {user.role === "STAFF" || user.role === "ACCOUNTANT" ? (
                          <Link
                            to={user.role === "ACCOUNTANT" ? "/accountant/profile" : "/staff/profile"}
                            onClick={() => setProfileDropdownOpen(false)}
                            className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-blue-50/80 hover:text-blue-700 transition-colors"
                          >
                            <User className="h-4 w-4 text-blue-500" />
                            <span>My Profile</span>
                          </Link>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              setProfileDropdownOpen(false);
                              setProfileModalOpen(true);
                            }}
                            className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-blue-50/80 hover:text-blue-700 transition-colors cursor-pointer"
                          >
                            <User className="h-4 w-4 text-blue-500" />
                            <span>Edit Profile</span>
                          </button>
                        )}

                        {user.role === "SCHOOL_ADMIN" && (
                          <Link
                            to="/school/settings"
                            onClick={() => setProfileDropdownOpen(false)}
                            className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 transition-colors"
                          >
                            <Settings className="h-4 w-4 text-slate-400" />
                            <span>School Settings</span>
                          </Link>
                        )}

                        {user.actingFromSuperAdmin && onExitSchool && (
                          <button
                            type="button"
                            onClick={() => {
                              setProfileDropdownOpen(false);
                              onExitSchool();
                            }}
                            className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold text-sky-700 bg-sky-50/70 hover:bg-sky-100 transition-colors cursor-pointer"
                          >
                            <ArrowLeft className="h-4 w-4 text-sky-600" />
                            <span>Back to Schools</span>
                          </button>
                        )}
                      </div>

                      {!user.actingFromSuperAdmin ? (
                        <div className="border-t border-slate-100 p-2 bg-slate-50/60">
                          <button
                            type="button"
                            onClick={() => {
                              setProfileDropdownOpen(false);
                              onLogout();
                            }}
                            className="flex w-full items-center justify-center gap-2 rounded-xl bg-rose-50 px-3 py-2 text-xs font-bold text-rose-600 hover:bg-rose-100 transition-colors cursor-pointer"
                          >
                            <LogOut className="h-3.5 w-3.5 text-rose-500" />
                            <span>{user.role === "PARENT" || user.role === "STUDENT" ? "Ka bax" : "Sign Out"}</span>
                          </button>
                        </div>
                      ) : null}
                    </div>
                  )}
                </div>
              </div>
            </>
          )}
        </header>

        {/* Modal for editing profile & photo */}
        {profileModalOpen && (
          <ProfileModal
            user={user}
            onClose={() => setProfileModalOpen(false)}
            onUserUpdated={(updated) => {
              onUserUpdated?.(updated);
            }}
          />
        )}

        {/* 3. INDEPENDENT SCROLLING MAIN CONTENT AREA */}
        <main className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden bg-[#f8fafc] custom-scrollbar">
          <div className="w-full max-w-[1920px] mx-auto p-3 sm:p-5 lg:p-6 min-h-full flex flex-col justify-between">
            <div>
              {/* Compact & Clean Super Admin In-Branch Mode Indicator */}
              {user.actingFromSuperAdmin && user.school && (
                <div className="mb-3.5 overflow-hidden rounded-xl border border-slate-200/90 bg-white px-3.5 py-2 shadow-2xs animate-in fade-in duration-150">
                  <div className="flex flex-wrap items-center justify-between gap-2.5">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="grid h-7 w-7 place-items-center rounded-lg bg-blue-50 text-blue-600 shrink-0 border border-blue-100">
                        <Building2 className="h-3.5 w-3.5" />
                      </div>
                      <div className="min-w-0 flex items-center gap-2 flex-wrap">
                        <span className="inline-flex items-center gap-1 rounded-md bg-blue-50 px-2 py-0.5 text-[10px] font-bold text-blue-700 border border-blue-200/60">
                          <span className="relative flex h-1.5 w-1.5">
                            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-blue-400 opacity-75"></span>
                            <span className="relative inline-flex rounded-full h-1.5 w-1.5 bg-blue-600"></span>
                          </span>
                          Active Branch
                        </span>
                        <span className="text-xs font-bold text-slate-900 truncate">
                          {formatBranch(user.school.name, user.organizationName).fullTitle || user.school.name}
                          {user.school.code ? (
                            <span className="ml-1.5 text-[11px] font-semibold text-slate-500 font-mono">
                              [{user.school.code}]
                            </span>
                          ) : null}
                        </span>
                        <span className="text-[11px] text-slate-400 hidden lg:inline">
                          · You are currently managing this branch
                        </span>
                      </div>
                    </div>

                    {onExitSchool ? (
                      <button
                        type="button"
                        onClick={onExitSchool}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-700 transition cursor-pointer shrink-0"
                      >
                        <ArrowLeft className="h-3.5 w-3.5 text-slate-500" />
                        <span>Exit Branch</span>
                      </button>
                    ) : null}
                  </div>
                </div>
              )}

              {hideShellTitle ? null : (
                <p className="flex items-center gap-1.5 text-xs sm:text-sm text-slate-400">
                  <span className="font-bold text-slate-700">{user.organizationName || "Ilays Academy"}</span>
                  <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
                  <span className="font-semibold text-blue-600">{labels[user.role] ?? user.role}</span>
                </p>
              )}
              {hideShellTitle ? null : (
                <>
                  <h1 className="mt-2 text-xl sm:text-2xl font-bold tracking-tight text-slate-950">{title}</h1>
                  <p className="mt-1 text-xs text-[#64748b]">{subtitle}</p>
                </>
              )}
              <div className="mt-4">{children}</div>
            </div>
          </div>
        </main>
      </section>
    </div>
  );
}

export function SuperAdminHome({ user }: { user?: SessionUser } = {}) {
  const [searchParams, setSearchParams] = useSearchParams();
  const rawTab = (searchParams.get("tab") || "overview").toUpperCase();
  const normalizedTab = rawTab === "STAFF_POSITIONS" ? "STAFF" : rawTab;
  const validTabs = [
    "OVERVIEW",
    "SCHOOLS",
    "ALUMNI",
    "EMPLOYEES",
    "ADMINS",
    "TEACHERS",
    "STAFF",
    "ACCOUNTANTS",
    "SALARIES",
    "PAYROLL",
    "JOB_TIMES",
    "POSITION_REQUESTS",
    "GLOBAL_REGISTRY",
  ] as const;
  type SuperTab = (typeof validTabs)[number];
  const activeSuperTab: SuperTab = validTabs.includes(normalizedTab as any) ? (normalizedTab as SuperTab) : "OVERVIEW";

  function setActiveSuperTab(tab: SuperTab) {
    setSearchParams({ tab: tab.toLowerCase() });
  }
  const [summary, setSummary] = useState<Summary | null>(null);
  const [orgs, setOrgs] = useState<OrgRow[]>([]);
  const [heritageOrg, setHeritageOrg] = useState<OrganizationHeritage | null>(null);
  const [heritageModalOpen, setHeritageModalOpen] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [deletedFeedback, setDeletedFeedback] = useState<{ name: string; message: string } | null>(null);
  const [confirmSchool, setConfirmSchool] = useState<Summary["schoolList"][number] | null>(null);
  const [deleteSchool, setDeleteSchool] = useState<Summary["schoolList"][number] | null>(null);
  const [deletePhrase, setDeletePhrase] = useState("");
  const [removeAdminTarget, setRemoveAdminTarget] = useState<{
    adminId: string;
    adminName: string;
    adminEmail: string;
    schoolId: string;
    schoolName: string;
  } | null>(null);
  const [removeAdminReason, setRemoveAdminReason] = useState("");
  const [removingAdmin, setRemovingAdmin] = useState(false);
  const [inviteLink, setInviteLink] = useState<{ email: string; url: string } | null>(null);
  const [actionReceipt, setActionReceipt] = useState<{
    kind: "SCHOOL_CREATED" | "ADMIN_ASSIGNED";
    title: string;
    subtitle: string;
    branchId?: string;
    branchName: string;
    branchCode?: string | null;
    branchType?: string | null;
    adminName?: string | null;
    adminPublicId?: string | null;
    adminEmail?: string | null;
    portalUrl?: string | null;
  } | null>(null);
  const [copiedReceiptLink, setCopiedReceiptLink] = useState(false);
  const [createSchoolOpen, setCreateSchoolOpen] = useState(false);
  const [creatingSchoolLoading, setCreatingSchoolLoading] = useState(false);
  const [assignAdminOpen, setAssignAdminOpen] = useState(false);
  const [assignAdminMode, setAssignAdminMode] = useState<"EXISTING" | "NEW">("EXISTING");
  const [adminSearchQuery, setAdminSearchQuery] = useState("");
  const [adminFilterTab, setAdminFilterTab] = useState<"UNASSIGNED" | "ALL">("UNASSIGNED");
  const [existingAdmins, setExistingAdmins] = useState<Array<{
    id: string;
    publicId: string;
    name: string;
    email: string;
    phone?: string | null;
    photoUrl?: string | null;
    branches: Array<{ schoolId: string; schoolName: string }>;
  }>>([]);
  const [selectedExistingAdminId, setSelectedExistingAdminId] = useState("");
  const [assigningAdminLoading, setAssigningAdminLoading] = useState(false);
  const [schoolSearch, setSchoolSearch] = useState("");
  const [locationFilter, setLocationFilter] = useState("ALL");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [typeFilter, setTypeFilter] = useState("ALL");
  const [openBranchMenuId, setOpenBranchMenuId] = useState<string | null>(null);
  const [schoolForm, setSchoolForm] = useState({
    organizationId: "",
    organizationName: "",
    name: "",
    address: "",
    contactPhone: "",
    contactEmail: "",
    description: "",
    type: "PRIMARY_AND_SECONDARY",
    primaryColor: "#4f46e5",
    accentColor: "#10b981",
    iconKey: "school",
  });
  const [adminForm, setAdminForm] = useState({
    schoolId: "",
    firstName: "",
    middleName: "",
    lastName: "",
    email: "",
    phone: "",
    photoUrl: "",
    nationalId: "",
    dateOfBirth: "",
    description: "",
  });
  const [uploadingAdminPhoto, setUploadingAdminPhoto] = useState(false);
  const [viewingImage, setViewingImage] = useState<{ url?: string | null; title: string; subtitle?: string } | null>(null);
  const adminPhotoFileRef = useRef<HTMLInputElement>(null);

  async function handleAdminPhotoUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingAdminPhoto(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      const res = await api<{ ok: boolean; photoUrl: string }>("/api/v1/superadmin/upload-photo", {
        method: "POST",
        body: formData,
      });
      if (res.photoUrl) {
        setAdminForm((curr) => ({ ...curr, photoUrl: res.photoUrl }));
      }
    } catch {
      // Fallback: client-side FileReader
      const reader = new FileReader();
      reader.onload = (ev) => {
        const dataUrl = ev.target?.result as string;
        if (dataUrl) setAdminForm((curr) => ({ ...curr, photoUrl: dataUrl }));
      };
      reader.readAsDataURL(file);
    } finally {
      setUploadingAdminPhoto(false);
    }
  }
  const [editSchool, setEditSchool] = useState<Summary["schoolList"][number] | null>(null);
  const [editForm, setEditForm] = useState({
    name: "",
    address: "",
    type: "PRIMARY_AND_SECONDARY",
    adminId: "",
    firstName: "",
    middleName: "",
    lastName: "",
    email: "",
    phone: "",
  });

  async function load() {
    const [summaryRows, orgRows, orgData] = await Promise.all([
      api<Summary>("/api/v1/dashboard/summary"),
      api<OrgRow[]>("/api/v1/superadmin/organizations"),
      api<OrganizationHeritage>("/api/v1/superadmin/organization").catch(() => null),
    ]);
    setSummary(summaryRows);
    setOrgs(orgRows);
    if (orgData) setHeritageOrg(orgData);
    setSchoolForm((current) => ({
      ...current,
      organizationId: current.organizationId || orgRows[0]?.id || "",
    }));
    setAdminForm((current) => ({
      ...current,
      schoolId: current.schoolId || summaryRows.schoolList[0]?.id || "",
    }));
  }

  useEffect(() => {
    load().catch((caught: unknown) => setError(caught instanceof Error ? caught.message : "Could not load dashboard."));
  }, []);

  useEffect(() => {
    if (!deletedFeedback) return;
    const timer = setTimeout(() => setDeletedFeedback(null), 6000);
    return () => clearTimeout(timer);
  }, [deletedFeedback]);

  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => setMessage(""), 6000);
    return () => clearTimeout(timer);
  }, [message]);

  useEffect(() => {
    if (!error) return;
    const timer = setTimeout(() => setError(""), 6000);
    return () => clearTimeout(timer);
  }, [error]);

  async function confirmToggle() {
    if (!confirmSchool) return;
    setError("");
    try {
      await api(`/api/v1/superadmin/schools/${confirmSchool.id}/toggle`, { method: "POST" });
      setConfirmSchool(null);
      setMessage(confirmSchool.isActive ? `${confirmSchool.name} deactivated.` : `${confirmSchool.name} activated.`);
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Toggle failed.");
    }
  }

  async function confirmDeleteSchool() {
    if (!deleteSchool) return;
    const targetName = deleteSchool.name;
    setError("");
    try {
      await api(`/api/v1/superadmin/schools/${deleteSchool.id}`, { method: "DELETE" });
      setDeleteSchool(null);
      setDeletePhrase("");
      setDeletedFeedback({ name: targetName, message: `${targetName} deleted.` });
      setMessage(`${targetName} deleted.`);
      await load();
    } catch (caught) {
      setDeleteSchool(null);
      setError(caught instanceof Error ? caught.message : "School could not be deleted.");
    }
  }

  async function createSchool(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setCreatingSchoolLoading(true);
    try {
      const selectedOrg = orgs.find((org) => org.name === "Ilays Academy" || org.name === "Educationnetwork") ?? orgs[0];
      const created = await api<{ id: string; name: string; code?: string; publicId?: string | null; type?: string }>("/api/v1/superadmin/schools", {
        method: "POST",
        body: JSON.stringify({
          name: schoolForm.name,
          address: schoolForm.address.trim(),
          contactPhone: schoolForm.contactPhone.trim(),
          contactEmail: schoolForm.contactEmail.trim(),
          description: schoolForm.description.trim(),
          type: schoolForm.type,
          ...(selectedOrg ? { organizationId: selectedOrg.id } : {}),
        }),
      });
      setSchoolForm((current) => ({
        ...current,
        name: "",
        address: "",
        contactPhone: "",
        contactEmail: "",
        description: "",
      }));
      setCreateSchoolOpen(false);
      setMessage(`${created.name} created successfully.`);
      setCopiedReceiptLink(false);
      setActionReceipt({
        kind: "SCHOOL_CREATED",
        title: "New Branch Created",
        subtitle: "The branch is now active in your organization network and ready for setup.",
        branchId: created.id,
        branchName: created.name,
        branchCode: created.publicId || created.code || null,
        branchType: created.type || schoolForm.type,
      });
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not create school.");
    } finally {
      setCreatingSchoolLoading(false);
    }
  }

  async function openAssignAdminModal(schoolId: string) {
    setAdminForm((current) => ({
      ...current,
      schoolId,
      firstName: "",
      middleName: "",
      lastName: "",
      email: "",
      phone: "",
      photoUrl: "",
      nationalId: "",
      dateOfBirth: "",
      description: "",
    }));
    setSelectedExistingAdminId("");
    setAdminSearchQuery("");
    setAssignAdminMode("EXISTING");
    setAssignAdminOpen(true);
    setError("");
    try {
      const list = await api<any[]>("/api/v1/superadmin/admins");
      setExistingAdmins(list);
      // Only show unassigned admins in the Assign Existing Admin list
      const unassigned = list.filter((adm: any) => !adm.currentBranch && (!adm.branches || adm.branches.length === 0));
      setAdminFilterTab("UNASSIGNED");
      setSelectedExistingAdminId(unassigned.length > 0 ? unassigned[0].id : "");
    } catch (caught) {
      console.error("Could not fetch admins for assignment:", caught);
    }
  }

  async function handleAssignExistingAdmin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedExistingAdminId || !adminForm.schoolId) return;
    setError("");
    setAssigningAdminLoading(true);
    try {
      const res = await api<{ ok: boolean; setPasswordPath?: string; email?: string }>(
        "/api/v1/superadmin/admins/assign-existing",
        {
          method: "POST",
          body: JSON.stringify({
            adminId: selectedExistingAdminId,
            schoolId: adminForm.schoolId,
          }),
        }
      );
      const chosen = existingAdmins.find((a) => a.id === selectedExistingAdminId);
      const targetBranch = summary?.schoolList.find((s) => s.id === adminForm.schoolId);
      setMessage(`School Admin ${chosen?.publicId || ""} assigned to ${targetBranch?.name || "branch"} successfully.`);
      setAssignAdminOpen(false);
      setSelectedExistingAdminId("");
      setCopiedReceiptLink(false);
      setActionReceipt({
        kind: "ADMIN_ASSIGNED",
        title: "School Admin Assigned",
        subtitle: "The administrator has been linked to this branch and can now access the School Portal.",
        branchId: targetBranch?.id,
        branchName: targetBranch?.name || "Selected Branch",
        branchCode: targetBranch?.publicId || targetBranch?.code || null,
        adminName: chosen?.name || null,
        adminPublicId: chosen?.publicId || null,
        adminEmail: res.email || chosen?.email || null,
        portalUrl: res.setPasswordPath ? `${window.location.origin}${res.setPasswordPath}` : null,
      });
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not assign admin to school.");
    } finally {
      setAssigningAdminLoading(false);
    }
  }

  async function assignSchoolAdmin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    try {
      const invited = await api<{ id: string; setPasswordPath?: string; email: string; publicId: string }>(
        "/api/v1/superadmin/admins",
        {
          method: "POST",
          body: JSON.stringify({
            firstName: adminForm.firstName,
            middleName: adminForm.middleName || null,
            lastName: adminForm.lastName,
            email: adminForm.email,
            phone: adminForm.phone,
            photoUrl: adminForm.photoUrl || null,
            nationalId: adminForm.nationalId || null,
            dateOfBirth: adminForm.dateOfBirth || null,
            description: adminForm.description || null,
            schoolId: adminForm.schoolId || null,
          }),
        }
      );
      const targetBranch = summary?.schoolList.find((s) => s.id === adminForm.schoolId);
      const registeredName = `${adminForm.firstName} ${adminForm.lastName}`.trim();
      setAdminForm((current) => ({
        ...current,
        firstName: "",
        middleName: "",
        lastName: "",
        email: "",
        phone: "",
        photoUrl: "",
        nationalId: "",
        dateOfBirth: "",
        description: "",
      }));
      setAssignAdminOpen(false);
      setMessage(`School Admin ${invited.publicId || ""} registered and assigned successfully.`);
      setCopiedReceiptLink(false);
      setActionReceipt({
        kind: "ADMIN_ASSIGNED",
        title: "New School Admin Assigned",
        subtitle: "The new administrator account has been created and assigned to this branch.",
        branchId: targetBranch?.id,
        branchName: targetBranch?.name || "Selected Branch",
        branchCode: targetBranch?.publicId || targetBranch?.code || null,
        adminName: registeredName || invited.email,
        adminPublicId: invited.publicId || null,
        adminEmail: invited.email,
        portalUrl: invited.setPasswordPath ? `${window.location.origin}${invited.setPasswordPath}` : null,
      });
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not create admin.");
    }
  }

  function openEdit(school: Summary["schoolList"][number]) {
    const names = school.admin ? splitAdminName(school.admin.firstName, school.admin.lastName) : { firstName: "", middleName: "", lastName: "" };
    setEditSchool(school);
    setEditForm({
      name: school.name,
      address: school.address ?? "",
      type: school.type,
      adminId: school.admin?.userId ?? school.admin?.id ?? "",
      firstName: names.firstName,
      middleName: names.middleName,
      lastName: names.lastName,
      email: school.admin?.email ?? "",
      phone: school.admin?.phone ?? "",
    });
    setError("");
  }

  async function saveEdit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editSchool) return;
    setError("");
    try {
      await api(`/api/v1/superadmin/schools/${editSchool.id}`, {
        method: "PATCH",
        body: JSON.stringify({ name: editForm.name, address: editForm.address, type: editForm.type }),
      });
      const adminBody = {
        firstName: editForm.firstName,
        middleName: editForm.middleName,
        lastName: editForm.lastName,
        email: editForm.email,
        phone: editForm.phone,
      };
      const adminStarted = Object.values(adminBody).some((value) => value.trim());
      if (editForm.adminId) {
        await api(`/api/v1/superadmin/schools/${editSchool.id}/admins/${editForm.adminId}`, {
          method: "PATCH",
          body: JSON.stringify(adminBody),
        });
        setMessage(`${editForm.name} updated.`);
      } else if (adminStarted) {
        const invited = await api<{ setPasswordPath: string; email: string }>(`/api/v1/superadmin/schools/${editSchool.id}/admins`, {
          method: "POST",
          body: JSON.stringify(adminBody),
        });
        setInviteLink({ email: invited.email, url: `${window.location.origin}${invited.setPasswordPath}` });
        setMessage(`${editForm.name} updated.`);
      } else {
        setMessage(`${editForm.name} updated.`);
      }
      setEditSchool(null);
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not update school.");
    }
  }

  if (error && !summary) return <p className="text-red-600">{error}</p>;
  if (!summary) return <p className="text-slate-500">Loading schools...</p>;

  const normalizedSearch = schoolSearch.trim().toLowerCase();
  const uniqueLocations = Array.from(
    new Set(
      summary.schoolList
        .map((s) => (s.address || "").trim())
        .filter(Boolean)
    )
  ).sort((a, b) => a.localeCompare(b));

  const visibleSchools = summary.schoolList.filter((school) => {
    const adminText = school.admin
      ? `${school.admin.firstName} ${school.admin.lastName} ${school.admin.email} ${school.admin.publicId ?? ""}`
      : "";
    const searchable = `${school.name} ${school.code} ${school.publicId ?? ""} ${school.address ?? ""} ${adminText}`.toLowerCase();
    const matchesSearch = !normalizedSearch || searchable.includes(normalizedSearch);
    const matchesLocation = locationFilter === "ALL" || (school.address || "").trim() === locationFilter;
    const matchesStatus = statusFilter === "ALL" || (statusFilter === "ACTIVE" ? school.isActive : !school.isActive);
    const matchesType =
      typeFilter === "ALL"
      || school.type === typeFilter
      || (typeFilter === "PRIMARY_SUPPORTED" && school.type !== "SECONDARY_ONLY")
      || (typeFilter === "SECONDARY_SUPPORTED" && school.type !== "PRIMARY_ONLY");
    return matchesSearch && matchesLocation && matchesStatus && matchesType;
  });
  const primarySchools = summary.schoolList.filter((school) => school.type !== "SECONDARY_ONLY");
  const secondarySchools = summary.schoolList.filter((school) => school.type !== "PRIMARY_ONLY");
  const activeSchools = summary.schoolList.filter((school) => school.isActive).length;
  const organizationLabel = user?.organizationName || "Ilays Academy";
  const deleteNameMatches = deleteSchool ? deletePhrase.trim() === deleteSchool.name : false;

  const getSchoolTheme = (type: string) => {
    switch (type) {
      case "PRIMARY_ONLY":
        return {
          label: "Primary School",
          badge: "bg-purple-50 text-purple-700 border-purple-200/80",
          topBar: "from-purple-500 via-indigo-500 to-purple-600",
          iconBg: "bg-purple-100/90 text-purple-700",
          hoverBorder: "hover:border-purple-300",
        };
      case "SECONDARY_ONLY":
        return {
          label: "Secondary School",
          badge: "bg-emerald-50 text-emerald-700 border-emerald-200/80",
          topBar: "from-emerald-500 via-teal-500 to-emerald-600",
          iconBg: "bg-emerald-100/90 text-emerald-700",
          hoverBorder: "hover:border-emerald-300",
        };
      default:
        return {
          label: "Primary & Secondary",
          badge: "bg-blue-50 text-blue-700 border-blue-200/80",
          topBar: "from-blue-600 via-indigo-600 to-cyan-500",
          iconBg: "bg-blue-100/90 text-blue-700",
          hoverBorder: "hover:border-blue-300",
        };
    }
  };

  async function deactivateBeforeDelete() {
    if (!deleteSchool) return;
    setError("");
    try {
      await api(`/api/v1/superadmin/schools/${deleteSchool.id}/toggle`, { method: "POST" });
      setDeleteSchool({ ...deleteSchool, isActive: false });
      setDeletePhrase("");
      setMessage(`${deleteSchool.name} deactivated. Type its name to delete it.`);
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not deactivate school.");
    }
  }

  return (
    <div className="space-y-6">
      {activeSuperTab === "OVERVIEW" ? (
        <SuperAdminCommandCenter />
      ) : activeSuperTab === "SCHOOLS" ? (
        <>
          {/* Executive Command Center Banner — Rich Balanced Blue */}
          <section className="relative overflow-hidden rounded-2xl border border-blue-500/30 bg-gradient-to-br from-blue-600 via-blue-700 to-sky-600 p-4 sm:p-5 text-white shadow-lg shadow-blue-600/15">
            <div className="pointer-events-none absolute -right-16 -top-16 h-60 w-60 rounded-full bg-white/10 blur-3xl" />
            <div className="pointer-events-none absolute right-1/4 -bottom-20 h-52 w-52 rounded-full bg-sky-300/20 blur-3xl" />

            <div className="relative flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
              <div className="min-w-0 max-w-2xl">
                <div className="inline-flex items-center gap-2 rounded-full border border-white/25 bg-white/15 px-2.5 py-0.5 text-[11px] font-semibold text-white backdrop-blur-xs">
                  <span className="relative flex h-2 w-2">
                    <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-300 opacity-75"></span>
                    <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-300"></span>
                  </span>
                  <span>Super Admin Command Center · Centralized Control</span>
                </div>
                <h2 className="mt-2 text-xl sm:text-2xl font-bold tracking-tight text-white">
                  Welcome back, <span className="text-sky-100">{user ? `${user.firstName} ${user.lastName}` : "Super Admin"}!</span>
                </h2>
                <p className="mt-1 text-xs sm:text-sm text-blue-100 leading-relaxed max-w-xl">
                  Centralized command center and institutional oversight across all organization campuses, students, parents, and finances.
                </p>

                <div className="mt-3 flex flex-wrap gap-2 text-xs font-medium text-white">
                  <span className="inline-flex items-center gap-1.5 rounded-lg bg-white/15 px-2.5 py-1 text-[11px] border border-white/20 backdrop-blur-xs">
                    <GraduationCap className="h-3.5 w-3.5 text-emerald-200" />
                    <span>{summary.students.toLocaleString()} Total Students</span>
                  </span>
                  <span className="inline-flex items-center gap-1.5 rounded-lg bg-white/15 px-2.5 py-1 text-[11px] border border-white/20 backdrop-blur-xs">
                    <Users className="h-3.5 w-3.5 text-amber-200" />
                    <span>{summary.parents.toLocaleString()} Parents &amp; Guardians</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => setActiveSuperTab("ALUMNI")}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-white/15 hover:bg-white/25 px-2.5 py-1 text-[11px] border border-white/20 backdrop-blur-xs transition cursor-pointer"
                    title="View Alumni Directory"
                  >
                    <Award className="h-3.5 w-3.5 text-sky-200" />
                    <span>{summary.graduates.toLocaleString()} Alumni &amp; Graduates</span>
                  </button>
                </div>
              </div>

              <div className="flex shrink-0 flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  className="inline-flex items-center gap-1.5 rounded-xl bg-white hover:bg-blue-50 px-3.5 py-2 text-xs font-bold text-blue-700 shadow-sm transition-all cursor-pointer"
                  onClick={() => setCreateSchoolOpen(true)}
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Add new school</span>
                </button>
                <a
                  href="#schools-overview"
                  className="inline-flex items-center gap-1.5 rounded-xl border border-white/25 bg-white/15 hover:bg-white/25 px-3.5 py-2 text-xs font-semibold text-white backdrop-blur-xs transition-all"
                >
                  <span>View schools</span>
                  <ChevronRight className="h-3.5 w-3.5" />
                </a>
              </div>
            </div>
          </section>

          {/* Compact Colorful Institutional KPI Mini-Cards (8 Cards, 2 rows on desktop, 2 cols on mobile) */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            {/* 1. Total Students */}
            <article className="group rounded-xl border border-blue-200/80 bg-gradient-to-br from-white via-blue-50/40 to-blue-100/20 p-3 shadow-2xs hover:shadow-sm hover:border-blue-300 transition-all">
              <div className="flex items-center justify-between gap-1.5">
                <span className="text-[10px] font-bold uppercase tracking-wider text-blue-700">Total Students</span>
                <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-blue-600 text-white shadow-2xs group-hover:scale-105 transition-transform">
                  <GraduationCap className="h-3.5 w-3.5" />
                </span>
              </div>
              <p className="mt-1.5 text-xl sm:text-2xl font-black tracking-tight text-slate-950">{summary.students.toLocaleString()}</p>
              <div className="mt-1.5 pt-1.5 border-t border-blue-100/80 flex items-center justify-between text-[10px] text-slate-500">
                <span>♂ {summary.maleStudents} · ♀ {summary.femaleStudents}</span>
                <span className="font-bold text-blue-700">{summary.activeEnrollments} Active</span>
              </div>
            </article>

            {/* 2. New Admissions This Year */}
            <article className="group rounded-xl border border-sky-200/80 bg-gradient-to-br from-white via-sky-50/40 to-cyan-100/20 p-3 shadow-2xs hover:shadow-sm hover:border-sky-300 transition-all">
              <div className="flex items-center justify-between gap-1.5">
                <span className="text-[10px] font-bold uppercase tracking-wider text-sky-700">New This Year</span>
                <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-sky-600 text-white shadow-2xs group-hover:scale-105 transition-transform">
                  <UserPlus className="h-3.5 w-3.5" />
                </span>
              </div>
              <p className="mt-1.5 text-xl sm:text-2xl font-black tracking-tight text-slate-950">{(summary.newAdmissionsThisYear ?? 0).toLocaleString()}</p>
              <div className="mt-1.5 pt-1.5 border-t border-sky-100/80 flex items-center justify-between text-[10px] text-slate-500">
                <span>Year Enrolled</span>
                <span className="font-bold text-sky-700">{(summary.enrolledThisYear ?? summary.activeEnrollments).toLocaleString()}</span>
              </div>
            </article>

            {/* 3. Total Teachers */}
            <article
              onClick={() => setActiveSuperTab("TEACHERS")}
              className="group rounded-xl border border-indigo-200/80 bg-gradient-to-br from-white via-indigo-50/40 to-indigo-100/20 p-3 shadow-2xs hover:shadow-sm hover:border-indigo-300 transition-all cursor-pointer"
            >
              <div className="flex items-center justify-between gap-1.5">
                <span className="text-[10px] font-bold uppercase tracking-wider text-indigo-700">Total Teachers</span>
                <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-indigo-600 text-white shadow-2xs group-hover:scale-105 transition-transform">
                  <User className="h-3.5 w-3.5" />
                </span>
              </div>
              <p className="mt-1.5 text-xl sm:text-2xl font-black tracking-tight text-slate-950">{summary.teachers.toLocaleString()}</p>
              <div className="mt-1.5 pt-1.5 border-t border-indigo-100/80 flex items-center justify-between text-[10px] text-slate-500">
                <span>Active Faculty</span>
                <span className="font-bold text-indigo-700">View →</span>
              </div>
            </article>

            {/* 4. Staff & Accountants */}
            <article
              onClick={() => setActiveSuperTab("STAFF")}
              className="group rounded-xl border border-violet-200/80 bg-gradient-to-br from-white via-violet-50/40 to-purple-100/20 p-3 shadow-2xs hover:shadow-sm hover:border-violet-300 transition-all cursor-pointer"
            >
              <div className="flex items-center justify-between gap-1.5">
                <span className="text-[10px] font-bold uppercase tracking-wider text-violet-700">Staff &amp; Finance</span>
                <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-violet-600 text-white shadow-2xs group-hover:scale-105 transition-transform">
                  <ClipboardList className="h-3.5 w-3.5" />
                </span>
              </div>
              <p className="mt-1.5 text-xl sm:text-2xl font-black tracking-tight text-slate-950">{(summary.staff + (summary.accountants ?? 0)).toLocaleString()}</p>
              <div className="mt-1.5 pt-1.5 border-t border-violet-100/80 flex items-center justify-between text-[10px] text-slate-500">
                <span>Staff: <strong className="text-violet-700">{summary.staff}</strong></span>
                <span>Acc: <strong className="text-violet-700">{summary.accountants ?? 0}</strong></span>
              </div>
            </article>

            {/* 5. Parents & Guardians */}
            <article className="group rounded-xl border border-teal-200/80 bg-gradient-to-br from-white via-teal-50/40 to-emerald-100/20 p-3 shadow-2xs hover:shadow-sm hover:border-teal-300 transition-all">
              <div className="flex items-center justify-between gap-1.5">
                <span className="text-[10px] font-bold uppercase tracking-wider text-teal-700">Parents</span>
                <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-teal-600 text-white shadow-2xs group-hover:scale-105 transition-transform">
                  <Users className="h-3.5 w-3.5" />
                </span>
              </div>
              <p className="mt-1.5 text-xl sm:text-2xl font-black tracking-tight text-slate-950">{summary.parents.toLocaleString()}</p>
              <div className="mt-1.5 pt-1.5 border-t border-teal-100/80 flex items-center justify-between text-[10px] text-slate-500">
                <span>Guardians</span>
                <span className="font-bold text-teal-700">Connected</span>
              </div>
            </article>

            {/* 6. Alumni & Graduates */}
            <article
              onClick={() => setActiveSuperTab("ALUMNI")}
              className="group rounded-xl border border-amber-200/80 bg-gradient-to-br from-white via-amber-50/40 to-orange-100/20 p-3 shadow-2xs hover:shadow-sm hover:border-amber-300 transition-all cursor-pointer"
            >
              <div className="flex items-center justify-between gap-1.5">
                <span className="text-[10px] font-bold uppercase tracking-wider text-amber-700">Total Alumni</span>
                <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-amber-500 text-white shadow-2xs group-hover:scale-105 transition-transform">
                  <Award className="h-3.5 w-3.5" />
                </span>
              </div>
              <p className="mt-1.5 text-xl sm:text-2xl font-black tracking-tight text-slate-950">{summary.graduates.toLocaleString()}</p>
              <div className="mt-1.5 pt-1.5 border-t border-amber-100/80 flex items-center justify-between text-[10px] text-slate-500">
                <span>Graduates</span>
                <span className="font-bold text-amber-700">Directory →</span>
              </div>
            </article>

            {/* 7. Fees & Finance */}
            <article className="group rounded-xl border border-emerald-200/80 bg-gradient-to-br from-white via-emerald-50/40 to-green-100/20 p-3 shadow-2xs hover:shadow-sm hover:border-emerald-300 transition-all">
              <div className="flex items-center justify-between gap-1.5">
                <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-700">Fee Collected</span>
                <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-emerald-600 text-white shadow-2xs group-hover:scale-105 transition-transform">
                  <Wallet className="h-3.5 w-3.5" />
                </span>
              </div>
              <p className="mt-1.5 text-xl sm:text-2xl font-black tracking-tight text-slate-950">${summary.feesCollected.toLocaleString()}</p>
              <div className="mt-1.5 pt-1.5 border-t border-emerald-100/80 flex items-center justify-between text-[10px] text-slate-500">
                <span>Unpaid</span>
                <span className="font-bold text-rose-600">${summary.feesOutstanding.toLocaleString()}</span>
              </div>
            </article>

            {/* 8. Branches & Academic Structure */}
            <a
              href="#schools-overview"
              className="group rounded-xl border border-rose-200/80 bg-gradient-to-br from-white via-rose-50/35 to-pink-100/20 p-3 shadow-2xs hover:shadow-sm hover:border-rose-300 transition-all"
            >
              <div className="flex items-center justify-between gap-1.5">
                <span className="text-[10px] font-bold uppercase tracking-wider text-rose-700">Branches</span>
                <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-rose-600 text-white shadow-2xs group-hover:scale-105 transition-transform">
                  <School className="h-3.5 w-3.5" />
                </span>
              </div>
              <p className="mt-1.5 text-xl sm:text-2xl font-black tracking-tight text-slate-950">
                {summary.schools} <span className="text-xs font-bold text-emerald-600">({activeSchools} Active)</span>
              </p>
              <div className="mt-1.5 pt-1.5 border-t border-rose-100/80 flex items-center justify-between text-[10px] text-slate-500">
                <span>Classes: <strong className="text-rose-700">{summary.classesCount ?? 0}</strong></span>
                <span>Transfers: <strong className="text-rose-700">{summary.pendingTransfers}</strong></span>
              </div>
            </a>
          </div>

          {/* Schools Directory / Branches Section — Soft Canvas with Crisp White Cards */}
          <section id="schools-overview" className="rounded-3xl border border-slate-200/90 bg-gradient-to-br from-[#eef4fb] via-[#f1f5f9] to-[#e9f1fb] p-4 sm:p-5 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-blue-100">
              <div className="flex items-center gap-3">
                <div className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-blue-600 text-white shadow-sm shadow-blue-500/20">
                  <Building2 className="h-5 w-5" />
                </div>
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="text-base sm:text-lg font-black text-slate-900 tracking-tight">Ilays Academy Branches</h3>
                    <span className="rounded-full bg-blue-100/80 border border-blue-200 px-2.5 py-0.5 text-[11px] font-bold text-blue-800">
                      {visibleSchools.length} {visibleSchools.length === 1 ? "Campus" : "Campuses"}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 font-medium">
                    Centralized management of branches, principals, faculty, and portal access links.
                  </p>
                </div>
              </div>
              <button
                type="button"
                className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 active:bg-blue-700 px-3.5 py-2 text-xs font-bold text-white shadow-sm shadow-blue-500/20 transition-all cursor-pointer"
                onClick={() => setCreateSchoolOpen(true)}
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Add New branche</span>
              </button>
            </div>

            {/* Top 4 Modern KPI Summary Cards */}
            <div className="mt-4 grid grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="flex items-center gap-3.5 rounded-2xl border border-blue-100/90 bg-white p-3.5 shadow-xs">
                <div className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-blue-50 text-blue-600">
                  <School className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <p className="text-xl font-black text-slate-900 leading-none">{summary.schoolList.length}</p>
                  <p className="text-xs font-semibold text-slate-500 mt-1">Branches ({activeSchools} Active)</p>
                </div>
              </div>

              <div className="flex items-center gap-3.5 rounded-2xl border border-emerald-100/90 bg-white p-3.5 shadow-xs">
                <div className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-emerald-50 text-emerald-600">
                  <Users className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <p className="text-xl font-black text-slate-900 leading-none">
                    {summary.schoolList.reduce((acc, s) => acc + (s.activeEnrollments || 0), 0)}
                  </p>
                  <p className="text-xs font-semibold text-slate-500 mt-1">Students</p>
                </div>
              </div>

              <div className="flex items-center gap-3.5 rounded-2xl border border-purple-100/90 bg-white p-3.5 shadow-xs">
                <div className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-purple-50 text-purple-600">
                  <Briefcase className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <p className="text-xl font-black text-slate-900 leading-none">
                    {summary.schoolList.reduce((acc, s) => acc + (s.teachers || 0) + (s.staff || 0), 0)}
                  </p>
                  <p className="text-xs font-semibold text-slate-500 mt-1">Teachers &amp; Staff</p>
                </div>
              </div>

              <div className="flex items-center gap-3.5 rounded-2xl border border-amber-100/90 bg-gradient-to-r from-white to-amber-50/50 p-3.5 shadow-xs">
                <div className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-amber-50 text-amber-600">
                  <UsersRound className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <p className="text-xl font-black text-slate-900 leading-none">{summary.parents ?? 0}</p>
                  <p className="text-xs font-semibold text-slate-500 mt-1">Parents</p>
                </div>
              </div>
            </div>

            {/* Search & Filter Toolbar */}
            <div className="mt-3.5 grid gap-2 sm:grid-cols-2 xl:grid-cols-[1fr_190px_190px_160px_auto]">
              <label className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 focus-within:border-blue-500 focus-within:ring-2 focus-within:ring-blue-100 transition-all shadow-2xs">
                <Search className="h-4 w-4 text-slate-400 shrink-0" />
                <input
                  className="w-full bg-transparent text-xs text-slate-900 placeholder:text-slate-400 outline-none"
                  placeholder="Search branch name, city, code, or admin..."
                  value={schoolSearch}
                  onChange={(event) => setSchoolSearch(event.target.value)}
                />
                {schoolSearch ? (
                  <button
                    type="button"
                    onClick={() => setSchoolSearch("")}
                    className="text-slate-400 hover:text-slate-600 p-0.5 cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                ) : null}
              </label>

              <select
                className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-700 font-semibold outline-none focus:border-blue-500 cursor-pointer shadow-2xs"
                value={locationFilter}
                onChange={(event) => setLocationFilter(event.target.value)}
              >
                <option value="ALL">All Locations</option>
                {uniqueLocations.map((loc) => (
                  <option key={loc} value={loc}>{loc}</option>
                ))}
              </select>

              <select
                className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-700 font-semibold outline-none focus:border-blue-500 cursor-pointer shadow-2xs"
                value={typeFilter}
                onChange={(event) => setTypeFilter(event.target.value)}
              >
                <option value="ALL">All Types</option>
                <option value="PRIMARY_ONLY">Primary Only</option>
                <option value="SECONDARY_ONLY">Secondary Only</option>
                <option value="PRIMARY_AND_SECONDARY">Primary & Secondary</option>
                <option value="PRIMARY_SUPPORTED">All Primary Supported</option>
                <option value="SECONDARY_SUPPORTED">All Secondary Supported</option>
              </select>

              <select
                className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-700 font-semibold outline-none focus:border-blue-500 cursor-pointer shadow-2xs"
                value={statusFilter}
                onChange={(event) => setStatusFilter(event.target.value)}
              >
                <option value="ALL">All Status</option>
                <option value="ACTIVE">Active Only</option>
                <option value="INACTIVE">Inactive Only</option>
              </select>

              {(schoolSearch || locationFilter !== "ALL" || typeFilter !== "ALL" || statusFilter !== "ALL") ? (
                <button
                  type="button"
                  onClick={() => {
                    setSchoolSearch("");
                    setLocationFilter("ALL");
                    setTypeFilter("ALL");
                    setStatusFilter("ALL");
                  }}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 transition cursor-pointer shadow-2xs"
                >
                  <X className="h-3.5 w-3.5" />
                  <span>Reset</span>
                </button>
              ) : null}
            </div>

            {/* Clean Modern Branch Cards Grid */}
            <div className="mt-4 grid gap-4 grid-cols-1 md:grid-cols-2 xl:grid-cols-3">
              {visibleSchools.map((school) => {
                const adminName = school.admin ? `${school.admin.firstName} ${school.admin.lastName}`.trim() : "";
                const theme = getSchoolTheme(school.type);
                const menuOpenForCard = openBranchMenuId === school.id;

                return (
                  <article
                    key={school.id}
                    className="group relative flex flex-col justify-between rounded-2xl border border-slate-200/95 bg-white p-4 shadow-sm hover:border-blue-300 hover:shadow-md hover:shadow-blue-900/5 transition-all duration-200"
                  >
                    <div>
                      {/* Top row: Icon + Name & Location + Active Pill */}
                      <div className="flex items-start justify-between gap-2.5">
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-blue-50 text-blue-600 ring-1 ring-blue-100/90 group-hover:bg-blue-600 group-hover:text-white transition-colors">
                            <School className="h-5 w-5" />
                          </div>
                          <div className="min-w-0 flex-1">
                            <h4 className="truncate font-extrabold text-sm text-slate-900 leading-snug group-hover:text-blue-700 transition-colors" title={school.name}>
                              {school.name}
                            </h4>
                            <p className="mt-0.5 flex items-center gap-1 text-[11px] text-slate-500 font-medium truncate" title={school.address || "Laascaanood, Sool"}>
                              <MapPin className="h-3 w-3 shrink-0 text-slate-400" />
                              <span className="truncate">{school.address || "Laascaanood, Sool"}</span>
                            </p>
                          </div>
                        </div>

                        <span className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[10px] font-bold border ${school.isActive
                          ? "bg-emerald-50 text-emerald-700 border-emerald-200/80"
                          : "bg-slate-100 text-slate-500 border-slate-200"
                          }`}>
                          <span className={`h-1.5 w-1.5 rounded-full ${school.isActive ? "bg-emerald-500" : "bg-slate-400"}`} />
                          {school.isActive ? "Active" : "Inactive"}
                        </span>
                      </div>

                      {/* School Type Pill & Code */}
                      <div className="mt-3 flex items-center justify-between gap-2">
                        <span className="inline-flex items-center rounded-lg bg-blue-50 px-2.5 py-0.5 text-[11px] font-bold text-blue-700">
                          {theme.label}
                        </span>
                        <span className="font-mono text-[10px] font-semibold text-slate-400">
                          {school.publicId || school.code}
                        </span>
                      </div>

                      {/* Soft Metrics Strip (Students, Parents, Teachers, Staff) */}
                      <div className="mt-3 grid grid-cols-2 sm:grid-cols-4 gap-2 rounded-xl border border-slate-100 bg-slate-50/90 px-2.5 py-2.5">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <Users className="h-3.5 w-3.5 shrink-0 text-blue-600" />
                          <div className="min-w-0">
                            <p className="text-sm font-black text-slate-900 leading-none">{school.activeEnrollments}</p>
                            <p className="text-[10px] font-semibold text-slate-500 mt-0.5 truncate">Students</p>
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 min-w-0 sm:border-l sm:border-slate-200/70 sm:pl-2">
                          <UsersRound className="h-3.5 w-3.5 shrink-0 text-amber-600" />
                          <div className="min-w-0">
                            <p className="text-sm font-black text-slate-900 leading-none">{school.parents ?? 0}</p>
                            <p className="text-[10px] font-semibold text-slate-500 mt-0.5 truncate">Parents</p>
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 min-w-0 sm:border-l sm:border-slate-200/70 sm:pl-2">
                          <UserPlus className="h-3.5 w-3.5 shrink-0 text-indigo-600" />
                          <div className="min-w-0">
                            <p className="text-sm font-black text-slate-900 leading-none">{school.teachers}</p>
                            <p className="text-[10px] font-semibold text-slate-500 mt-0.5 truncate">Teachers</p>
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 min-w-0 sm:border-l sm:border-slate-200/70 sm:pl-2">
                          <Briefcase className="h-3.5 w-3.5 shrink-0 text-teal-600" />
                          <div className="min-w-0">
                            <p className="text-sm font-black text-slate-900 leading-none">{school.staff}</p>
                            <p className="text-[10px] font-semibold text-slate-500 mt-0.5 truncate">Staff</p>
                          </div>
                        </div>
                      </div>

                      {/* Compact Admin Strip */}
                      <div className="mt-2.5 flex items-center justify-between gap-2 rounded-xl bg-slate-50/60 px-2.5 py-1.5 border border-slate-100">
                        <div className="flex items-center gap-2 min-w-0">
                          <AdminAvatar
                            photoUrl={school.admin?.photoUrl}
                            role="SCHOOL_ADMIN"
                            name={adminName || "Unassigned"}
                            size="xs"
                            className="shrink-0"
                          />
                          <span className={`truncate text-[11px] font-semibold ${adminName ? "text-slate-700" : "text-amber-700"}`}>
                            {adminName || "No Admin Assigned"}
                          </span>
                        </div>
                        {!school.admin ? (
                          <button
                            type="button"
                            onClick={() => openAssignAdminModal(school.id)}
                            className="shrink-0 text-[10px] font-bold text-blue-600 hover:text-blue-700 cursor-pointer"
                          >
                            + Assign
                          </button>
                        ) : null}
                      </div>
                    </div>

                    {/* Clean Bottom Action Bar: Open | Edit | More (...) */}
                    <div className="mt-3.5 flex items-center gap-2 pt-3 border-t border-slate-100">
                      {school.isActive ? (
                        <button
                          type="button"
                          className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#1d6ef0] hover:bg-blue-700 py-2 px-3 text-xs font-bold text-white shadow-xs transition cursor-pointer"
                          onClick={() => {
                            setError("");
                            api(`/api/v1/superadmin/schools/${school.id}/enter`, { method: "POST" })
                              .then(() => { window.location.assign("/school/dashboard"); })
                              .catch((caught: unknown) => setError(caught instanceof Error ? caught.message : "Could not enter school."));
                          }}
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                          <span>Open</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 py-2 px-3 text-xs font-bold text-white shadow-xs transition cursor-pointer"
                          onClick={() => setConfirmSchool(school)}
                        >
                          <Check className="h-3.5 w-3.5" />
                          <span>Activate</span>
                        </button>
                      )}

                      <button
                        type="button"
                        className="grid h-9 w-9 shrink-0 place-items-center rounded-xl border border-slate-200 bg-white text-slate-600 hover:border-blue-300 hover:bg-blue-50/60 hover:text-blue-700 transition cursor-pointer"
                        onClick={() => openEdit(school)}
                        title="Edit branch details"
                        aria-label={`Edit ${school.name}`}
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>

                      <div className="relative">
                        <button
                          type="button"
                          className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl border transition cursor-pointer ${menuOpenForCard
                            ? "border-blue-300 bg-blue-50 text-blue-700"
                            : "border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-50"
                            }`}
                          onClick={() => setOpenBranchMenuId(menuOpenForCard ? null : school.id)}
                          title="More branch actions"
                          aria-label={`More actions for ${school.name}`}
                        >
                          <MoreHorizontal className="h-4 w-4" />
                        </button>

                        {menuOpenForCard && (
                          <div className="absolute right-0 bottom-11 z-30 w-48 rounded-2xl border border-slate-200 bg-white p-1.5 shadow-xl text-xs">
                            <button
                              type="button"
                              onClick={() => {
                                setOpenBranchMenuId(null);
                                openAssignAdminModal(school.id);
                              }}
                              className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 font-semibold text-slate-700 hover:bg-blue-50 hover:text-blue-700 transition cursor-pointer text-left"
                            >
                              <UserPlus className="h-3.5 w-3.5 text-blue-500" />
                              <span>{school.admin ? "Replace Admin" : "Assign Admin"}</span>
                            </button>

                            {school.admin && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setOpenBranchMenuId(null);
                                    setError("");
                                    api<{ email: string; setPasswordPath: string }>(`/api/v1/superadmin/admins/${school.admin!.id}/invite-link`, { method: "POST" })
                                      .then((res) => {
                                        setInviteLink({ email: res.email, url: `${window.location.origin}${res.setPasswordPath}` });
                                        setMessage(`New password reset link issued for ${school.admin!.firstName}.`);
                                      })
                                      .catch((caught: unknown) => setError(caught instanceof Error ? caught.message : "Could not generate reset link."));
                                  }}
                                  className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 font-semibold text-slate-700 hover:bg-blue-50 hover:text-blue-700 transition cursor-pointer text-left"
                                >
                                  <KeyRound className="h-3.5 w-3.5 text-indigo-500" />
                                  <span>Reset Admin Link</span>
                                </button>

                                <button
                                  type="button"
                                  onClick={() => {
                                    setOpenBranchMenuId(null);
                                    setError("");
                                    setRemoveAdminReason("Relieved of branch position by Super Admin");
                                    setRemoveAdminTarget({
                                      adminId: school.admin!.id,
                                      adminName: adminName || school.admin!.email,
                                      adminEmail: school.admin!.email,
                                      schoolId: school.id,
                                      schoolName: school.name,
                                    });
                                  }}
                                  className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 font-semibold text-rose-600 hover:bg-rose-50 transition cursor-pointer text-left"
                                >
                                  <User className="h-3.5 w-3.5 text-rose-500" />
                                  <span>Remove Admin</span>
                                </button>
                              </>
                            )}

                            <button
                              type="button"
                              onClick={() => {
                                setOpenBranchMenuId(null);
                                setConfirmSchool(school);
                              }}
                              className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 font-semibold text-slate-700 hover:bg-slate-100 transition cursor-pointer text-left border-t border-slate-100 mt-1"
                            >
                              <ShieldAlert className="h-3.5 w-3.5 text-amber-500" />
                              <span>{school.isActive ? "Deactivate Branch" : "Activate Branch"}</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => {
                                setOpenBranchMenuId(null);
                                setDeletePhrase("");
                                setDeleteSchool(school);
                              }}
                              className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 font-semibold text-rose-600 hover:bg-rose-50 transition cursor-pointer text-left"
                            >
                              <Trash2 className="h-3.5 w-3.5 text-rose-500" />
                              <span>Delete Branch</span>
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>

            {!visibleSchools.length ? (
              <div className="py-16 text-center">
                <div className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-slate-100 text-slate-400">
                  <School className="h-6 w-6" />
                </div>
                <p className="mt-3 text-sm font-semibold text-slate-700">No schools found</p>
                <p className="mt-1 text-xs text-slate-500">Try adjusting your search query or filter options.</p>
                {(schoolSearch || typeFilter !== "ALL" || statusFilter !== "ALL") && (
                  <button
                    type="button"
                    onClick={() => { setSchoolSearch(""); setTypeFilter("ALL"); setStatusFilter("ALL"); }}
                    className="mt-3 inline-flex items-center gap-1 rounded-lg bg-slate-100 hover:bg-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 cursor-pointer"
                  >
                    Clear all filters
                  </button>
                )}
              </div>
            ) : null}
          </section>
        </>
      ) : (
        <div className="space-y-4">
          <div className="flex items-center justify-between pb-1">
            <div className="flex items-center gap-2 text-xs text-slate-500 font-medium">
              <Link
                to="/superadmin/dashboard"
                className="hover:text-blue-600 transition flex items-center gap-1 font-semibold"
              >
                <LayoutDashboard className="h-3.5 w-3.5" />
                <span>Dashboard</span>
              </Link>
              <span>/</span>
              <span className="text-slate-800 font-bold capitalize">
                {activeSuperTab.replace(/_/g, " ").toLowerCase()}
              </span>
            </div>
          </div>

          <TabErrorBoundary key={activeSuperTab} tabName={activeSuperTab}>
            {activeSuperTab === "ALUMNI" && <SuperAdminAlumniTab />}
            {activeSuperTab === "EMPLOYEES" && <SuperAdminGlobalEmployeesTab />}
            {activeSuperTab === "ADMINS" && <SuperAdminSchoolAdminsTab initialSchools={Array.isArray(summary?.schoolList) ? summary.schoolList : []} />}
            {activeSuperTab === "TEACHERS" && <SuperAdminGlobalRegistryTab initialType="teachers" />}
            {activeSuperTab === "STAFF" && <SuperAdminGlobalRegistryTab initialType="staff" />}
            {activeSuperTab === "ACCOUNTANTS" && <SuperAdminAccountantsTab />}
            {activeSuperTab === "SALARIES" && <SuperAdminSalaryContractsTab />}
            {activeSuperTab === "PAYROLL" && <SuperAdminPayrollTab />}
            {activeSuperTab === "JOB_TIMES" && <SuperAdminBranchJobTimesTab />}
            {activeSuperTab === "POSITION_REQUESTS" && <SuperAdminPositionRequestsTab />}
            {activeSuperTab === "GLOBAL_REGISTRY" && <SuperAdminGlobalRegistryTab />}
          </TabErrorBoundary>
        </div>
      )}

      {createSchoolOpen ? (
        <div className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-slate-950/55 p-4 backdrop-blur-[2px]">
          <form className="my-6 w-full max-w-xl rounded-3xl bg-white shadow-2xl border border-slate-200/80 overflow-hidden" onSubmit={createSchool}>
            <div className="flex items-start gap-3.5 bg-gradient-to-r from-blue-50 via-sky-50/70 to-teal-50/50 px-6 py-4 border-b border-slate-100">
              <div className="grid h-11 w-11 place-items-center rounded-2xl bg-gradient-to-br from-blue-600 to-teal-500 text-white shadow-sm shrink-0">
                <Building2 className="h-5 w-5" />
              </div>
              <div className="flex-1 min-w-0">
                <h3 className="text-base sm:text-lg font-extrabold text-slate-950">Create New Branch</h3>
                <p className="text-xs text-slate-500 mt-0.5">Add a new independent campus to your organization network.</p>
              </div>
              <button type="button" className="grid h-8 w-8 place-items-center rounded-xl text-slate-400 hover:bg-white hover:text-slate-700 transition cursor-pointer" onClick={() => setCreateSchoolOpen(false)}>
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="p-6 space-y-4">
              <div className="flex items-center justify-between rounded-2xl border border-blue-100 bg-blue-50/50 px-3.5 py-2.5 text-xs">
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-blue-600 block">Organization Network</span>
                  <span className="font-bold text-slate-900">{organizationLabel}</span>
                </div>
                <span className="rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-[10px] font-bold text-emerald-700">
                  Independent Branch
                </span>
              </div>

              <div className="grid gap-3.5 sm:grid-cols-2">
                <label className="block text-xs font-semibold text-slate-700 sm:col-span-2">
                  Branch Name *
                  <div className="mt-1.5 flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50/50 px-3 py-2 focus-within:border-blue-500 focus-within:bg-white focus-within:ring-2 focus-within:ring-blue-100 transition">
                    <Building2 className="h-4 w-4 text-blue-500 shrink-0" />
                    <input
                      className="w-full bg-transparent text-xs sm:text-sm text-slate-900 font-medium outline-none"
                      placeholder="e.g. Ilays North Campus"
                      value={schoolForm.name}
                      onChange={(event) => setSchoolForm({ ...schoolForm, name: event.target.value })}
                      required
                    />
                  </div>
                </label>

                <label className="block text-xs font-semibold text-slate-700 sm:col-span-2">
                  Address / Location
                  <div className="mt-1.5 flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50/50 px-3 py-2 focus-within:border-blue-500 focus-within:bg-white focus-within:ring-2 focus-within:ring-blue-100 transition">
                    <MapPin className="h-4 w-4 text-slate-400 shrink-0" />
                    <input
                      className="w-full bg-transparent text-xs text-slate-900 font-normal outline-none"
                      placeholder="City, district or campus location"
                      value={schoolForm.address}
                      onChange={(event) => setSchoolForm({ ...schoolForm, address: event.target.value })}
                    />
                  </div>
                </label>

                <label className="block text-xs font-semibold text-slate-700">
                  Contact Phone
                  <div className="mt-1.5 flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50/50 px-3 py-2 focus-within:border-blue-500 focus-within:bg-white focus-within:ring-2 focus-within:ring-blue-100 transition">
                    <Phone className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                    <input
                      className="w-full bg-transparent text-xs text-slate-900 font-normal outline-none"
                      placeholder="+252 ..."
                      value={schoolForm.contactPhone}
                      onChange={(event) => setSchoolForm({ ...schoolForm, contactPhone: event.target.value })}
                    />
                  </div>
                </label>

                <label className="block text-xs font-semibold text-slate-700">
                  Contact Email
                  <div className="mt-1.5 flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50/50 px-3 py-2 focus-within:border-blue-500 focus-within:bg-white focus-within:ring-2 focus-within:ring-blue-100 transition">
                    <Mail className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                    <input
                      type="email"
                      className="w-full bg-transparent text-xs text-slate-900 font-normal outline-none"
                      placeholder="branch@ilays.edu"
                      value={schoolForm.contactEmail}
                      onChange={(event) => setSchoolForm({ ...schoolForm, contactEmail: event.target.value })}
                    />
                  </div>
                </label>
              </div>

              <div>
                <span className="block text-xs font-semibold text-slate-700 mb-1.5">School Level *</span>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {[
                    { value: "PRIMARY_AND_SECONDARY", label: "Primary & Secondary", desc: "Full K-12" },
                    { value: "PRIMARY_ONLY", label: "Primary Only", desc: "Grades 1–8" },
                    { value: "SECONDARY_ONLY", label: "Secondary Only", desc: "Forms 1–4" },
                  ].map((opt) => {
                    const active = schoolForm.type === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => setSchoolForm({ ...schoolForm, type: opt.value })}
                        className={`rounded-2xl border p-2.5 text-left transition cursor-pointer ${active
                          ? "border-blue-500 bg-blue-50/80 ring-2 ring-blue-500/20"
                          : "border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50"
                          }`}
                      >
                        <div className={`text-xs font-bold ${active ? "text-blue-700" : "text-slate-800"}`}>{opt.label}</div>
                        <div className="text-[10px] text-slate-500 mt-0.5">{opt.desc}</div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <label className="block text-xs font-semibold text-slate-700">
                Notes / Description
                <textarea
                  rows={2}
                  className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3 py-2 text-xs text-slate-900 font-normal outline-none focus:border-blue-500 focus:bg-white focus:ring-2 focus:ring-blue-100 transition resize-none"
                  placeholder="Optional branch notes or campus details..."
                  value={schoolForm.description}
                  onChange={(event) => setSchoolForm({ ...schoolForm, description: event.target.value })}
                />
              </label>

              <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition cursor-pointer"
                  onClick={() => setCreateSchoolOpen(false)}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creatingSchoolLoading}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-blue-600 to-teal-600 px-4 py-2 text-xs font-bold text-white hover:from-blue-500 hover:to-teal-500 shadow-sm disabled:opacity-60 transition cursor-pointer"
                >
                  <Check className="h-4 w-4" />
                  <span>{creatingSchoolLoading ? "Creating..." : "Create School"}</span>
                </button>
              </div>
            </div>
          </form>
        </div>
      ) : null}

      {editSchool ? (
        <div className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-slate-950/55 p-4 backdrop-blur-[2px]">
          <form className="my-6 w-full max-w-lg rounded-2xl bg-white p-5 sm:p-6 shadow-2xl border border-slate-100" onSubmit={saveEdit}>
            <div className="flex items-start gap-3 pb-3 border-b border-slate-100">
              <div className="grid h-10 w-10 place-items-center rounded-xl bg-slate-100 text-slate-700 shrink-0"><Pencil className="h-4.5 w-4.5" /></div>
              <div className="flex-1 min-w-0">
                <h3 className="text-lg font-bold text-slate-950">Edit School</h3>
                <p className="text-xs text-slate-500">Update school details and primary administrator.</p>
              </div>
              <button type="button" className="grid h-8 w-8 place-items-center rounded-lg text-slate-400 hover:bg-slate-100 transition cursor-pointer" onClick={() => setEditSchool(null)}><X className="h-4 w-4" /></button>
            </div>
            <div className="mt-4 grid gap-3 sm:grid-cols-2 text-xs">
              <label className="block font-semibold text-slate-700 sm:col-span-2">School name
                <input className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3 py-2 text-xs font-normal outline-none focus:border-blue-500 focus:bg-white transition" value={editForm.name} onChange={(event) => setEditForm({ ...editForm, name: event.target.value })} required />
              </label>
              <label className="block font-semibold text-slate-700 sm:col-span-2">Address
                <input className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3 py-2 text-xs font-normal outline-none focus:border-blue-500 focus:bg-white transition" placeholder="Optional" value={editForm.address} onChange={(event) => setEditForm({ ...editForm, address: event.target.value })} />
              </label>
              <label className="block font-semibold text-slate-700 sm:col-span-2">School level
                <select className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3 py-2 text-xs font-medium text-slate-800 outline-none focus:border-blue-500 cursor-pointer transition" value={editForm.type} onChange={(event) => setEditForm({ ...editForm, type: event.target.value })}>
                  <option value="PRIMARY_AND_SECONDARY">Primary & Secondary</option>
                  <option value="PRIMARY_ONLY">Primary only</option>
                  <option value="SECONDARY_ONLY">Secondary only</option>
                </select>
              </label>
              <p className="sm:col-span-2 pt-2 text-[11px] font-bold uppercase tracking-wide text-slate-400 border-t border-slate-100">School Admin</p>
              <label className="block font-semibold text-slate-700">First name<input className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3 py-2 text-xs font-normal outline-none focus:border-blue-500 focus:bg-white transition" value={editForm.firstName} onChange={(event) => setEditForm({ ...editForm, firstName: event.target.value })} required={Boolean(editForm.adminId)} /></label>
              <label className="block font-semibold text-slate-700">Middle name<input className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3 py-2 text-xs font-normal outline-none focus:border-blue-500 focus:bg-white transition" value={editForm.middleName} onChange={(event) => setEditForm({ ...editForm, middleName: event.target.value })} required={Boolean(editForm.adminId)} /></label>
              <label className="block font-semibold text-slate-700 sm:col-span-2">Last name<input className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3 py-2 text-xs font-normal outline-none focus:border-blue-500 focus:bg-white transition" value={editForm.lastName} onChange={(event) => setEditForm({ ...editForm, lastName: event.target.value })} required={Boolean(editForm.adminId)} /></label>
              <label className="block font-semibold text-slate-700 sm:col-span-2">Email<input type="email" className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3 py-2 text-xs font-normal outline-none focus:border-blue-500 focus:bg-white transition" value={editForm.email} onChange={(event) => setEditForm({ ...editForm, email: event.target.value })} required={Boolean(editForm.adminId)} /></label>
              <label className="block font-semibold text-slate-700 sm:col-span-2">Phone number<input className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3 py-2 text-xs font-normal outline-none focus:border-blue-500 focus:bg-white transition" placeholder="+252..." value={editForm.phone} onChange={(event) => setEditForm({ ...editForm, phone: event.target.value })} required={Boolean(editForm.adminId)} /></label>
            </div>
            <div className="mt-5 flex justify-end gap-2 border-t border-slate-100 pt-3">
              <button type="button" className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition cursor-pointer" onClick={() => setEditSchool(null)}>Cancel</button>
              <button className="inline-flex items-center gap-1.5 rounded-xl bg-slate-950 px-4 py-2 text-xs font-bold text-white hover:bg-slate-800 transition cursor-pointer"><Check className="h-4 w-4" /> Save changes</button>
            </div>
          </form>
        </div>
      ) : null}

      {assignAdminOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 sm:p-6 backdrop-blur-xs animate-in fade-in duration-150">
          <div className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-3xl bg-white p-5 sm:p-6 shadow-2xl border border-slate-100 flex flex-col">
            {/* Header */}
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3.5">
              <div className="flex items-center gap-3 min-w-0">
                <div className="grid h-10 w-10 sm:h-11 sm:w-11 place-items-center rounded-2xl bg-blue-50 text-blue-600 border border-blue-100/80 shrink-0">
                  <UserPlus className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-base sm:text-lg font-bold text-slate-950 truncate">
                    Assign School Admin
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5 truncate">
                    Assign an eligible administrator or register a new one for this branch.
                  </p>
                </div>
              </div>
              <button
                type="button"
                className="grid h-8 w-8 place-items-center rounded-xl text-slate-400 hover:bg-slate-100 hover:text-slate-600 transition cursor-pointer shrink-0"
                onClick={() => setAssignAdminOpen(false)}
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* TAB SELECTOR: EXISTING ADMIN vs REGISTER NEW ADMIN (ENGLISH ONLY) */}
            <div className="mt-4 flex rounded-2xl bg-slate-100/90 p-1">
              <button
                type="button"
                onClick={() => setAssignAdminMode("EXISTING")}
                className={`flex-1 rounded-xl py-2 text-xs font-bold transition cursor-pointer ${assignAdminMode === "EXISTING"
                  ? "bg-white text-blue-700 shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
                  }`}
              >
                Assign Existing Admin
              </button>
              <button
                type="button"
                onClick={() => setAssignAdminMode("NEW")}
                className={`flex-1 rounded-xl py-2 text-xs font-bold transition cursor-pointer ${assignAdminMode === "NEW"
                  ? "bg-white text-blue-700 shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
                  }`}
              >
                Register New Admin
              </button>
            </div>

            {/* TARGET SCHOOL SELECTOR */}
            <div className="mt-3.5 rounded-2xl border border-slate-200/80 bg-slate-50/50 p-3">
              <label className="text-[11px] font-bold uppercase tracking-wider text-slate-500 block">
                Target Branch
              </label>
              <select
                className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-800 shadow-2xs outline-none focus:border-blue-500 transition cursor-pointer"
                value={adminForm.schoolId}
                onChange={(e) => {
                  const sId = e.target.value;
                  setAdminForm((curr) => ({ ...curr, schoolId: sId }));
                  const unassigned = existingAdmins.filter(
                    (adm) => !adm.branches || adm.branches.length === 0
                  );
                  setSelectedExistingAdminId(unassigned.length > 0 ? unassigned[0].id : "");
                }}
              >
                {summary.schoolList.map((school) => (
                  <option key={school.id} value={school.id}>
                    {school.name}
                  </option>
                ))}
              </select>
            </div>

            {assignAdminMode === "EXISTING" ? (
              <form onSubmit={handleAssignExistingAdmin} className="mt-3.5 space-y-3.5">
                {(() => {
                  const unassignedAdmins = existingAdmins.filter(
                    (adm) => !adm.branches || adm.branches.length === 0
                  );

                  const search = adminSearchQuery.trim().toLowerCase();
                  const displayedAdmins = unassignedAdmins.filter((adm) => {
                    if (!search) return true;
                    const text = `${adm.name} ${adm.publicId} ${adm.email} ${adm.phone || ""}`.toLowerCase();
                    return text.includes(search);
                  });

                  const selectedAdminObj = unassignedAdmins.find((a) => a.id === selectedExistingAdminId);
                  const targetSchoolObj = summary.schoolList.find((s) => s.id === adminForm.schoolId);

                  return (
                    <>
                      {/* Unassigned Admins Header & Search */}
                      <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <label className="text-xs font-bold text-slate-800">
                            Select Unassigned Administrator *
                          </label>
                          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700">
                            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                            <span>Unassigned Only ({unassignedAdmins.length})</span>
                          </span>
                        </div>

                        {/* Search Input */}
                        <div className="relative">
                          <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
                          <input
                            type="text"
                            placeholder="Search unassigned admin by name, ID, phone, or email..."
                            value={adminSearchQuery}
                            onChange={(e) => setAdminSearchQuery(e.target.value)}
                            className="w-full rounded-xl border border-slate-200 bg-white py-1.5 pl-8.5 pr-8 text-xs text-slate-800 placeholder:text-slate-400 shadow-2xs focus:border-blue-500 focus:outline-none transition"
                          />
                          {adminSearchQuery && (
                            <button
                              type="button"
                              onClick={() => setAdminSearchQuery("")}
                              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                            >
                              <X className="h-3 w-3" />
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Unassigned Admins List or Empty State */}
                      {unassignedAdmins.length === 0 ? (
                        <div className="rounded-2xl border border-blue-100 bg-blue-50/50 p-5 text-center space-y-2.5">
                          <div className="mx-auto grid h-10 w-10 place-items-center rounded-2xl bg-blue-100 text-blue-600">
                            <Users className="h-5 w-5" />
                          </div>
                          <div>
                            <h5 className="font-bold text-slate-900 text-xs sm:text-sm">
                              No Unassigned Admins Available
                            </h5>
                            <p className="text-[11px] text-slate-500 max-w-xs mx-auto mt-1 leading-relaxed">
                              Every existing School Admin is already assigned to a branch. Register a new administrator for this branch.
                            </p>
                          </div>
                          <div className="pt-1">
                            <button
                              type="button"
                              onClick={() => setAssignAdminMode("NEW")}
                              className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-bold text-white shadow-2xs hover:bg-blue-500 transition cursor-pointer"
                            >
                              <Plus className="h-3.5 w-3.5" />
                              <span>Register New Admin</span>
                            </button>
                          </div>
                        </div>
                      ) : displayedAdmins.length === 0 ? (
                        <div className="rounded-2xl border border-slate-200 p-6 text-center text-xs text-slate-400">
                          No administrators match "{adminSearchQuery}".
                        </div>
                      ) : (
                        <div className="space-y-2 max-h-52 overflow-y-auto pr-1">
                          {displayedAdmins.map((adm) => {
                            const isSelected = selectedExistingAdminId === adm.id;
                            const isUnassigned = !adm.branches || adm.branches.length === 0;

                            return (
                              <div
                                key={adm.id}
                                onClick={() => setSelectedExistingAdminId(adm.id)}
                                className={`flex items-center justify-between p-2.5 sm:p-3 rounded-2xl border transition-all cursor-pointer ${isSelected
                                  ? "border-blue-500 bg-blue-50/70 shadow-xs ring-2 ring-blue-500/20"
                                  : "border-slate-200/80 bg-white hover:border-slate-300 hover:bg-slate-50/70"
                                  }`}
                              >
                                <div className="flex items-center gap-2.5 min-w-0">
                                  {/* Radio indicator */}
                                  <div
                                    className={`grid h-4 w-4 shrink-0 place-items-center rounded-full border transition ${isSelected
                                      ? "border-blue-600 bg-blue-600 text-white"
                                      : "border-slate-300 bg-white"
                                      }`}
                                  >
                                    {isSelected && <div className="h-1.5 w-1.5 rounded-full bg-white" />}
                                  </div>

                                  <AdminAvatar
                                    photoUrl={adm.photoUrl}
                                    name={adm.name}
                                    size="sm"
                                    className="shrink-0 ring-1 ring-slate-200"
                                    onClick={() =>
                                      setViewingImage({
                                        url: adm.photoUrl || null,
                                        title: adm.name,
                                        subtitle: adm.publicId,
                                      })
                                    }
                                  />

                                  <div className="min-w-0">
                                    <div className="flex items-center gap-1.5">
                                      <p className="text-xs font-bold text-slate-900 truncate">{adm.name}</p>
                                      <span className="font-mono text-[10px] font-semibold text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded-md">
                                        {adm.publicId}
                                      </span>
                                    </div>
                                    <p className="text-[11px] text-slate-500 truncate mt-0.5">
                                      {adm.phone || "No phone"} {adm.email ? `• ${adm.email}` : ""}
                                    </p>
                                  </div>
                                </div>

                                <div className="shrink-0 text-right ml-2">
                                  {isUnassigned ? (
                                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200/80 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                                      <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
                                      <span>Unassigned</span>
                                    </span>
                                  ) : (
                                    <span className="rounded-full bg-slate-100 border border-slate-200 px-2 py-0.5 text-[10px] font-medium text-slate-600">
                                      {adm.branches[0]?.schoolName || "1 branch"}
                                    </span>
                                  )}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}

                      {/* Selected Admin Confirmation Preview */}
                      {selectedAdminObj && (
                        <div className="rounded-2xl border border-blue-200/80 bg-gradient-to-r from-blue-50/80 to-indigo-50/40 p-3 text-xs shadow-2xs">
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2.5 min-w-0">
                              <div className="grid h-7 w-7 place-items-center rounded-xl bg-blue-600 text-white shrink-0 shadow-2xs">
                                <Check className="h-3.5 w-3.5" />
                              </div>
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5 truncate">
                                  <span className="font-bold text-slate-900 truncate">{selectedAdminObj.name}</span>
                                  <span className="font-mono text-[10px] font-bold text-blue-700 bg-blue-100 px-1.5 py-0.2 rounded shrink-0">
                                    {selectedAdminObj.publicId}
                                  </span>
                                </div>
                                <p className="text-[11px] text-slate-500 truncate">
                                  {selectedAdminObj.phone || selectedAdminObj.email}
                                </p>
                              </div>
                            </div>

                            <div className="text-right shrink-0">
                              <span className="text-[9px] uppercase font-bold text-slate-400 block tracking-wider">
                                Assigning To
                              </span>
                              <span className="font-bold text-blue-700 text-xs">
                                {targetSchoolObj?.name || "Target School"}
                              </span>
                            </div>
                          </div>
                        </div>
                      )}

                      {/* Footer Actions */}
                      <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                        <button
                          type="button"
                          className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition cursor-pointer"
                          onClick={() => setAssignAdminOpen(false)}
                        >
                          Cancel
                        </button>
                        <button
                          type="submit"
                          disabled={!selectedExistingAdminId || assigningAdminLoading}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs font-bold text-white hover:bg-blue-500 disabled:opacity-50 shadow-xs transition cursor-pointer"
                        >
                          <UserCheck className="h-3.5 w-3.5" />
                          <span>{assigningAdminLoading ? "Assigning..." : "Assign to School"}</span>
                        </button>
                      </div>
                    </>
                  );
                })()}
              </form>
            ) : (
              <form onSubmit={assignSchoolAdmin} className="mt-4 space-y-3.5 text-xs">
                {/* Photo Upload with Live Avatar Preview */}
                <div className="flex items-center gap-3.5 rounded-2xl border border-blue-100 bg-blue-50/40 p-3">
                  <div
                    onClick={() => {
                      if (adminForm.photoUrl) {
                        setViewingImage({
                          url: adminForm.photoUrl,
                          title: `${adminForm.firstName} ${adminForm.lastName}`.trim() || "Admin Photo",
                          subtitle: adminForm.email,
                        });
                      }
                    }}
                    className={`relative grid h-14 w-14 shrink-0 place-items-center rounded-2xl border-2 overflow-hidden shadow-2xs ${adminForm.photoUrl
                      ? "border-blue-400 cursor-pointer hover:opacity-90"
                      : "border-dashed border-blue-200 bg-white"
                      }`}
                    title={adminForm.photoUrl ? "Click to view full photo" : "No photo uploaded"}
                  >
                    {adminForm.photoUrl ? (
                      <img src={adminForm.photoUrl} alt="Preview" className="h-full w-full object-cover" />
                    ) : (
                      <Camera className="h-5 w-5 text-blue-400" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <span className="block text-xs font-bold text-slate-800">Profile Photo</span>
                    <span className="block text-[11px] text-slate-500 mt-0.5">Real picture file (JPG, PNG, WebP)</span>
                    <div className="mt-1.5 flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => adminPhotoFileRef.current?.click()}
                        disabled={uploadingAdminPhoto}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3 py-1 text-xs font-semibold text-white shadow-2xs hover:bg-blue-500 disabled:opacity-50 cursor-pointer"
                      >
                        <Upload className="h-3 w-3" />
                        <span>{uploadingAdminPhoto ? "Uploading..." : adminForm.photoUrl ? "Change Photo" : "Upload Photo"}</span>
                      </button>
                      {adminForm.photoUrl && (
                        <button
                          type="button"
                          onClick={() => setAdminForm((prev) => ({ ...prev, photoUrl: "" }))}
                          className="rounded-xl border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-rose-600 hover:bg-rose-50 cursor-pointer"
                        >
                          Remove
                        </button>
                      )}
                      <input
                        ref={adminPhotoFileRef}
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        className="hidden"
                        onChange={handleAdminPhotoUpload}
                      />
                    </div>
                  </div>
                </div>

                <div className="grid gap-2.5 sm:grid-cols-3">
                  <label className="text-xs font-semibold text-slate-700">
                    First Name *
                    <input
                      className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3 py-2 text-xs font-normal outline-none focus:border-blue-500 focus:bg-white transition"
                      value={adminForm.firstName}
                      onChange={(event) => setAdminForm({ ...adminForm, firstName: event.target.value })}
                      required
                    />
                  </label>
                  <label className="text-xs font-semibold text-slate-700">
                    Middle Name
                    <input
                      className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3 py-2 text-xs font-normal outline-none focus:border-blue-500 focus:bg-white transition"
                      value={adminForm.middleName}
                      onChange={(event) => setAdminForm({ ...adminForm, middleName: event.target.value })}
                    />
                  </label>
                  <label className="text-xs font-semibold text-slate-700">
                    Last Name *
                    <input
                      className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3 py-2 text-xs font-normal outline-none focus:border-blue-500 focus:bg-white transition"
                      value={adminForm.lastName}
                      onChange={(event) => setAdminForm({ ...adminForm, lastName: event.target.value })}
                      required
                    />
                  </label>
                </div>

                <div className="grid gap-2.5 sm:grid-cols-2">
                  <label className="text-xs font-semibold text-slate-700">
                    National ID / NIRA (Optional)
                    <input
                      className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3 py-2 text-xs font-normal outline-none focus:border-blue-500 focus:bg-white transition"
                      placeholder="e.g. NIRA-12345"
                      value={adminForm.nationalId}
                      onChange={(event) => setAdminForm({ ...adminForm, nationalId: event.target.value })}
                    />
                  </label>
                  <label className="text-xs font-semibold text-slate-700">
                    Date of Birth (Optional)
                    <input
                      type="date"
                      className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3 py-2 text-xs font-normal outline-none focus:border-blue-500 focus:bg-white transition"
                      value={adminForm.dateOfBirth}
                      onChange={(event) => setAdminForm({ ...adminForm, dateOfBirth: event.target.value })}
                    />
                  </label>
                </div>

                <div className="grid gap-2.5 sm:grid-cols-2">
                  <label className="text-xs font-semibold text-slate-700">
                    Email *
                    <div className="mt-1 flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50/50 px-3 py-2 focus-within:border-blue-500 focus-within:bg-white transition">
                      <Mail className="h-3.5 w-3.5 text-slate-400" />
                      <input
                        type="email"
                        className="w-full bg-transparent text-xs font-normal outline-none"
                        placeholder="admin@school.com"
                        value={adminForm.email}
                        onChange={(event) => setAdminForm({ ...adminForm, email: event.target.value })}
                        required
                      />
                    </div>
                  </label>
                  <label className="text-xs font-semibold text-slate-700">
                    Phone Number *
                    <div className="mt-1 flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50/50 px-3 py-2 focus-within:border-blue-500 focus-within:bg-white transition">
                      <Phone className="h-3.5 w-3.5 text-slate-400" />
                      <input
                        className="w-full bg-transparent text-xs font-normal outline-none"
                        placeholder="+252..."
                        value={adminForm.phone}
                        onChange={(event) => setAdminForm({ ...adminForm, phone: event.target.value })}
                        required
                      />
                    </div>
                  </label>
                </div>

                <label className="block text-xs font-semibold text-slate-700">
                  Description / Bio (Optional)
                  <textarea
                    rows={2}
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50/50 p-2.5 text-xs outline-none focus:border-blue-500 focus:bg-white transition"
                    placeholder="Brief background or notes..."
                    value={adminForm.description}
                    onChange={(event) => setAdminForm({ ...adminForm, description: event.target.value })}
                  />
                </label>

                <div className="mt-4 flex justify-end gap-2 border-t border-slate-100 pt-3">
                  <button
                    type="button"
                    className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition cursor-pointer"
                    onClick={() => setAssignAdminOpen(false)}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={uploadingAdminPhoto}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs font-bold text-white hover:bg-blue-500 shadow-xs transition cursor-pointer"
                  >
                    <UserPlus className="h-3.5 w-3.5" />
                    <span>Register & Assign Admin</span>
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      ) : null}

      {confirmSchool ? (
        <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/55 p-4 backdrop-blur-[2px]">
          <div className="w-full max-w-md rounded-2xl bg-white p-5 sm:p-6 shadow-2xl border border-slate-100">
            <h3 className="text-base font-bold text-slate-900">
              {confirmSchool.isActive ? "Deactivate school?" : "Activate school?"}
            </h3>
            <p className="mt-1.5 text-xs text-slate-600">
              {confirmSchool.isActive
                ? `This will lock ${confirmSchool.name}. Students, teachers, and staff will lose access until it is activated again.`
                : `This will restore access for ${confirmSchool.name}.`}
            </p>
            <p className="mt-2.5 rounded-xl bg-amber-50 border border-amber-200/60 px-3 py-2 text-xs text-amber-800">
              Confirm only if you intend to change school access. This action is audited.
            </p>
            <div className="mt-4 flex justify-end gap-2">
              <button type="button" className="rounded-xl border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer" onClick={() => setConfirmSchool(null)}>
                Cancel
              </button>
              <button
                type="button"
                className={`rounded-xl px-3.5 py-1.5 text-xs font-semibold text-white shadow-xs cursor-pointer ${confirmSchool.isActive ? "bg-rose-600 hover:bg-rose-500" : "bg-emerald-600 hover:bg-emerald-500"}`}
                onClick={() => void confirmToggle()}
              >
                {confirmSchool.isActive ? "Yes, deactivate" : "Yes, activate"}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {deleteSchool ? (
        <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/55 p-4 backdrop-blur-[2px]">
          <div className="w-full max-w-md rounded-2xl bg-white p-5 sm:p-6 shadow-2xl border border-slate-100">
            <div className="grid h-10 w-10 place-items-center rounded-xl bg-rose-50 text-rose-600">
              <Trash2 className="h-5 w-5" />
            </div>
            <h3 className="mt-3 text-base font-bold text-slate-900">Delete {deleteSchool.name}?</h3>
            {deleteSchool.isActive ? (
              <>
                <p className="mt-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs font-medium leading-5 text-rose-800">
                  This school is still active. Deactivate it before it can be deleted. Deactivation locks students, teachers, and staff out of the school.
                </p>
                <div className="mt-4 flex justify-end gap-2">
                  <button type="button" className="rounded-xl border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer" onClick={() => setDeleteSchool(null)}>Cancel</button>
                  <button type="button" className="rounded-xl bg-rose-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-rose-500 shadow-xs cursor-pointer" onClick={() => void deactivateBeforeDelete()}>Deactivate first</button>
                </div>
              </>
            ) : (
              <>
                <p className="mt-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs font-medium leading-5 text-rose-800">
                  This permanently deletes {deleteSchool.name} and everything in it: students, teachers, staff, classes, marks, and fees. This cannot be undone.
                </p>
                <label className="mt-3 block text-xs font-semibold text-slate-700">Type the school name to confirm
                  <input className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3 py-2 text-xs font-normal outline-none focus:border-rose-400 focus:bg-white transition" value={deletePhrase} placeholder={deleteSchool.name} onChange={(event) => setDeletePhrase(event.target.value)} autoComplete="off" />
                </label>
                <div className="mt-4 flex justify-end gap-2">
                  <button type="button" className="rounded-xl border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer" onClick={() => { setDeleteSchool(null); setDeletePhrase(""); }}>Cancel</button>
                  <button type="button" className="rounded-xl bg-rose-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-rose-500 disabled:cursor-not-allowed disabled:bg-rose-300 shadow-xs cursor-pointer" disabled={!deleteNameMatches} onClick={() => void confirmDeleteSchool()}>Delete permanently</button>
                </div>
              </>
            )}
          </div>
        </div>
      ) : null}

      {inviteLink ? <PasswordLinkDialog email={inviteLink.email} url={inviteLink.url} onClose={() => setInviteLink(null)} /> : null}

      {actionReceipt ? (
        <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/55 p-4 backdrop-blur-[2px]">
          <div className="w-full max-w-md rounded-3xl border border-emerald-200/80 bg-white shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-150">
            <div className="bg-gradient-to-r from-emerald-500 to-teal-600 px-6 py-5 text-white">
              <div className="flex items-center justify-between">
                <div className="grid h-11 w-11 place-items-center rounded-2xl bg-white/20 backdrop-blur-xs">
                  <CheckCircle2 className="h-6 w-6 text-white" />
                </div>
                <span className="rounded-full bg-white/20 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider">
                  {actionReceipt.kind === "SCHOOL_CREATED" ? "Branch Created" : "Admin Assigned"}
                </span>
              </div>
              <h3 className="mt-3 text-lg font-extrabold tracking-tight">{actionReceipt.title}</h3>
              <p className="mt-1 text-xs text-emerald-50 leading-relaxed">{actionReceipt.subtitle}</p>
            </div>

            <div className="p-5 space-y-3 text-xs">
              <div className="rounded-2xl border border-slate-200/80 bg-slate-50/70 p-3.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Branch / School</span>
                  {actionReceipt.branchCode ? (
                    <span className="rounded-md bg-blue-50 px-2 py-0.5 font-mono text-[10px] font-bold text-blue-700">
                      {actionReceipt.branchCode}
                    </span>
                  ) : null}
                </div>
                <p className="text-sm font-extrabold text-slate-900">{actionReceipt.branchName}</p>
                {actionReceipt.branchType ? (
                  <p className="text-[11px] font-medium text-slate-500">
                    Level: {actionReceipt.branchType.replace(/_/g, " ")}
                  </p>
                ) : null}
              </div>

              {actionReceipt.adminName ? (
                <div className="rounded-2xl border border-blue-100 bg-blue-50/50 p-3.5 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-blue-600">Assigned Administrator</span>
                    {actionReceipt.adminPublicId ? (
                      <span className="rounded-md bg-white px-2 py-0.5 font-mono text-[10px] font-bold text-slate-700 border border-blue-100">
                        {actionReceipt.adminPublicId}
                      </span>
                    ) : null}
                  </div>
                  <p className="text-sm font-bold text-slate-900">{actionReceipt.adminName}</p>
                  {actionReceipt.adminEmail ? (
                    <p className="text-[11px] text-slate-600">{actionReceipt.adminEmail}</p>
                  ) : null}
                </div>
              ) : null}

              {actionReceipt.portalUrl ? (
                <div className="rounded-2xl border border-amber-200/80 bg-amber-50/60 p-3 space-y-2">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-amber-700">
                    Admin Portal Setup Link
                  </p>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      readOnly
                      value={actionReceipt.portalUrl}
                      className="flex-1 rounded-xl border border-amber-200 bg-white px-2.5 py-1.5 font-mono text-[11px] text-slate-700 outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(actionReceipt.portalUrl || "");
                        setCopiedReceiptLink(true);
                      }}
                      className="rounded-xl bg-amber-600 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-amber-500 transition cursor-pointer shrink-0"
                    >
                      {copiedReceiptLink ? "Copied!" : "Copy"}
                    </button>
                  </div>
                </div>
              ) : null}

              <div className="flex items-center justify-end gap-2 pt-2">
                {actionReceipt.kind === "SCHOOL_CREATED" && actionReceipt.branchId ? (
                  <button
                    type="button"
                    onClick={() => {
                      const bId = actionReceipt.branchId!;
                      setActionReceipt(null);
                      openAssignAdminModal(bId);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-3.5 py-2 text-xs font-bold text-blue-700 hover:bg-blue-100 transition cursor-pointer"
                  >
                    <UserPlus className="h-3.5 w-3.5" />
                    <span>Assign Admin Now</span>
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={() => setActionReceipt(null)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-bold text-white hover:bg-slate-800 transition cursor-pointer"
                >
                  <Check className="h-3.5 w-3.5" />
                  <span>Done</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {removeAdminTarget ? (
        <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/60 p-4 backdrop-blur-[2px]">
          <div className="w-full max-w-md rounded-2xl border border-rose-200 bg-white p-5 sm:p-6 shadow-2xl">
            <div className="flex items-start gap-3">
              <div className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-rose-100 text-rose-600 ring-1 ring-rose-200">
                <ShieldAlert className="h-5 w-5" />
              </div>
              <div className="min-w-0 flex-1">
                <span className="inline-flex items-center rounded-full bg-rose-50 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-rose-700 border border-rose-200">
                  Warning · Irreversible Action
                </span>
                <h3 className="mt-1.5 text-base font-bold text-slate-900">
                  Remove {removeAdminTarget.adminName}?
                </h3>
                <p className="mt-0.5 text-xs text-slate-500 truncate">
                  {removeAdminTarget.adminEmail} · Branch: <strong className="text-slate-700">{removeAdminTarget.schoolName}</strong>
                </p>
              </div>
            </div>

            <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50/90 px-3.5 py-3 text-xs leading-5 text-rose-900">
              <p className="font-bold text-rose-800">Are you sure you want to relieve this administrator?</p>
              <ul className="mt-1.5 list-disc pl-4 space-y-0.5 text-[11px] text-rose-800">
                <li>Their portal access and active sessions for <strong>{removeAdminTarget.schoolName}</strong> will be revoked immediately.</li>
                <li>The branch will become unassigned until you assign a replacement administrator.</li>
              </ul>
            </div>

            <label className="mt-3.5 block text-xs font-semibold text-slate-700">
              Reason for removal
              <input
                type="text"
                className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3 py-2 text-xs font-normal text-slate-800 outline-none focus:border-rose-400 focus:bg-white transition"
                value={removeAdminReason}
                onChange={(event) => setRemoveAdminReason(event.target.value)}
                placeholder="Relieved of branch position by Super Admin"
              />
            </label>

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                disabled={removingAdmin}
                className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
                onClick={() => {
                  setRemoveAdminTarget(null);
                  setRemoveAdminReason("");
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={removingAdmin}
                className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2 text-xs font-bold text-white hover:bg-rose-700 disabled:opacity-60 shadow-sm shadow-rose-600/20 cursor-pointer"
                onClick={() => {
                  const target = removeAdminTarget;
                  setRemovingAdmin(true);
                  setError("");
                  api(`/api/v1/superadmin/admins/${target.adminId}/branches/${target.schoolId}/remove`, {
                    method: "POST",
                    body: JSON.stringify({
                      reason: removeAdminReason.trim() || "Relieved of branch position by Super Admin",
                    }),
                  })
                    .then(() => {
                      setRemoveAdminTarget(null);
                      setRemoveAdminReason("");
                      setMessage(`Removed ${target.adminName} from ${target.schoolName}. You can now assign someone else.`);
                      return load();
                    })
                    .catch((caught: unknown) => setError(caught instanceof Error ? caught.message : "Could not remove admin."))
                    .finally(() => setRemovingAdmin(false));
                }}
              >
                <ShieldAlert className="h-3.5 w-3.5" />
                <span>{removingAdmin ? "Removing..." : "Yes, Remove Admin"}</span>
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {/* Prominent Success Toast with Green Checkmark Tick */}
      {deletedFeedback ? (
        <div className="fixed top-6 left-1/2 -translate-x-1/2 z-[100] w-full max-w-md px-4 transition-all duration-300">
          <div className="flex items-center gap-3.5 rounded-2xl border border-emerald-300 bg-white p-4 shadow-[0_12px_40px_rgba(16,185,129,0.25)] ring-1 ring-emerald-500/15">
            <div className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-emerald-500 text-white shadow-md shadow-emerald-500/30">
              <Check className="h-6 w-6 stroke-[3]" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-emerald-700">
                <span>School Deleted</span>
                <span>·</span>
                <span className="font-semibold text-emerald-600">Success</span>
              </div>
              <p className="mt-0.5 text-base font-bold text-slate-900 leading-snug">
                {deletedFeedback.message}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setDeletedFeedback(null)}
              className="grid h-8 w-8 place-items-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-600 transition-colors cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      ) : message ? (
        <div className="fixed top-6 left-1/2 -translate-x-1/2 z-[100] w-full max-w-md px-4 transition-all duration-300">
          <div className="flex items-center gap-3.5 rounded-2xl border border-emerald-300 bg-white p-4 shadow-[0_12px_40px_rgba(16,185,129,0.25)] ring-1 ring-emerald-500/15">
            <div className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-emerald-500 text-white shadow-md shadow-emerald-500/30">
              <Check className="h-6 w-6 stroke-[3]" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-bold text-slate-900">{message}</p>
            </div>
            <button
              type="button"
              onClick={() => setMessage("")}
              className="grid h-8 w-8 place-items-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-600 transition-colors cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      ) : null}

      {error ? (
        <div className="fixed top-6 left-1/2 -translate-x-1/2 z-[100] w-full max-w-md px-4 transition-all duration-300">
          <div className="flex items-center gap-3.5 rounded-2xl border border-rose-300 bg-white p-4 shadow-[0_12px_40px_rgba(244,63,94,0.25)] ring-1 ring-rose-500/15">
            <div className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-rose-500 text-white shadow-md shadow-rose-500/30">
              <X className="h-5 w-5 stroke-[3]" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-xs font-bold uppercase tracking-wider text-rose-600">Error</p>
              <p className="mt-0.5 text-sm font-bold text-slate-900">{error}</p>
            </div>
            <button
              type="button"
              onClick={() => setError("")}
              className="grid h-8 w-8 place-items-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-600 transition-colors cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      ) : null}
      {heritageModalOpen && (
        <OrganizationHeritageEditorModal
          isOpen={heritageModalOpen}
          onClose={() => setHeritageModalOpen(false)}
          initialData={heritageOrg}
          onSaved={(updated) => {
            setHeritageOrg(updated);
            setMessage("Ilays Academy presentation updated successfully across all branches.");
          }}
        />
      )}

      <ImageViewerModal
        isOpen={Boolean(viewingImage)}
        onClose={() => setViewingImage(null)}
        src={viewingImage?.url}
        title={viewingImage?.title}
        subtitle={viewingImage?.subtitle}
      />
    </div>
  );
}

export function SchoolDashboard({ user }: { user?: SessionUser }) {
  const [data, setData] = useState<SchoolDash | null>(null);
  const [error, setError] = useState("");
  const [reportModalOpen, setReportModalOpen] = useState(false);
  const [downloadingReport, setDownloadingReport] = useState<string | null>(null);

  useEffect(() => {
    if (user?.role === "SCHOOL_ADMIN" && (!user.school || !user.assignedBranches || user.assignedBranches.length === 0)) {
      return;
    }
    api<SchoolDash>("/api/v1/dashboard/school")
      .then(setData)
      .catch((caught: unknown) => setError(caught instanceof Error ? caught.message : "Could not load dashboard."));
  }, [user]);

  if (user?.role === "SCHOOL_ADMIN" && (!user.school || !user.assignedBranches || user.assignedBranches.length === 0)) {
    return (
      <div className="mx-auto max-w-xl py-16 px-4 text-center">
        <div className="mx-auto grid h-16 w-16 place-items-center rounded-2xl bg-amber-50 text-amber-600 border border-amber-200 shadow-sm">
          <Clock className="h-8 w-8" />
        </div>
        <h2 className="mt-5 text-2xl font-bold tracking-tight text-slate-950">
          Account Created — Awaiting School Assignment
        </h2>
        <p className="mt-2 text-sm text-slate-600 leading-relaxed">
          Ku soo dhawoow nidaamka EMP. Account-kaaga School Admin (<span className="font-mono font-semibold text-slate-800">{user?.email}</span>) waa la abuuray, balse weli wax laan dugsi ah laguma xilsaarin.
        </p>
        <div className="mt-4 rounded-2xl border border-slate-200 bg-slate-50/70 p-4 text-xs text-slate-600">
          <p className="font-semibold text-slate-800">Maxaa ku xiga?</p>
          <p className="mt-1 text-slate-500">
            Super Admin-ka ayaa ku xilsaari doona laanta ama laamaha aad maamulayso. Isla marka laguu xilsaaro dugsi, boggan iyo dhammaan qaybaha maamulka dugsiga (ardayda, macallimiinta, imtixaannada, joogitaanka) si toos ah ayay kuu furmi doonaan.
          </p>
        </div>
      </div>
    );
  }

  async function downloadReport(type: "fees" | "attendance") {
    setDownloadingReport(type);
    try {
      const endpoint =
        type === "fees" ? "/api/v1/reports/fee-defaulters.csv" : "/api/v1/reports/attendance-summary.csv";
      const response = await fetch(endpoint, { credentials: "include" });
      if (!response.ok) throw new Error("Could not download report.");
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `${type}-report-${new Date().toISOString().slice(0, 10)}.csv`;
      link.click();
      URL.revokeObjectURL(url);
    } catch (caught) {
      alert(caught instanceof Error ? caught.message : "Download failed.");
    } finally {
      setDownloadingReport(null);
    }
  }

  if (error) return <p className="text-red-600">{error}</p>;
  if (!data) return <p className="text-slate-500">Loading dashboard...</p>;

  if (Boolean(data)) return <BranchCommandDashboard baseData={data} />;

  const adminName = user ? `${user.firstName} ${user.lastName}`.trim() : "Admin";
  const schoolName = data.school.name || "School";

  // Formatted date string matching "Mon, 26 May 2025" style
  const now = new Date();
  const day = now.getDate();
  const month = now.toLocaleDateString("en-US", { month: "short" });
  const weekday = now.toLocaleDateString("en-US", { weekday: "short" });
  const year = now.getFullYear();
  const dateFormatted = `${weekday}, ${day} ${month} ${year}`;

  const presentCount = data.attendanceToday?.present ?? (data.attendanceRate != null ? `${data.attendanceRate}%` : "—");
  const absentCount = data.attendanceToday?.absent ?? "—";
  const lateCount = data.attendanceToday?.late ?? "—";
  const onLeaveCount = data.attendanceToday?.onLeave ?? "—";

  const trendRows = data.enrollmentTrends && data.enrollmentTrends.length > 0
    ? data.enrollmentTrends
    : [{ id: "current", name: data.academicYear || "Current", isCurrent: true, count: data.enrolledThisYear ?? data.activeEnrollments }];
  const maxTrendCount = Math.max(...trendRows.map((t) => t.count), 1);
  const totalStaffAndAccountants = data.staff + (data.accountants ?? 0);

  return (
    <div className="space-y-3">
      {/* 1. Welcome Hero Banner - Compact & Responsive */}
      <section className="relative overflow-hidden rounded-2xl border border-blue-200/80 bg-gradient-to-r from-blue-50/80 via-indigo-50/40 to-white p-3.5 sm:p-4 shadow-2xs flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="relative z-10 space-y-1 min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center gap-1 rounded-full bg-blue-600 text-white px-2.5 py-0.5 text-[10px] font-bold shadow-2xs">
              <School className="h-3 w-3" />
              {schoolName}
            </span>
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 text-emerald-700 px-2 py-0.5 text-[10px] font-bold border border-emerald-200">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
              Active Campus
            </span>
            {data.academicYear && (
              <span className="inline-flex items-center gap-1 rounded-full bg-white text-slate-700 px-2 py-0.5 text-[10px] font-semibold border border-slate-200 shadow-2xs">
                <GraduationCap className="h-3 w-3 text-blue-600" />
                {data.academicYear}
              </span>
            )}
          </div>
          <h2 className="text-lg sm:text-xl font-black tracking-tight text-slate-900 truncate">
            Welcome back, <span className="text-[#1D4ED8]">{adminName}!</span>
          </h2>
          <p className="text-[11px] sm:text-xs font-medium text-slate-500">
            Live branch overview for <span className="font-bold text-slate-700">{schoolName}</span> — students, faculty, parents, attendance, and finance.
          </p>
        </div>

        {/* Date & Export Action */}
        <div className="relative z-10 grid grid-cols-2 sm:flex items-center gap-2 shrink-0">
          <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 shadow-2xs">
            <div className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-blue-50 text-[#1D4ED8] border border-blue-100">
              <Calendar className="h-3.5 w-3.5" />
            </div>
            <div className="leading-tight min-w-0">
              <div className="text-[9px] font-bold text-slate-400 uppercase tracking-wider">Today</div>
              <div className="text-[11px] font-bold text-slate-900 truncate">{dateFormatted}</div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setReportModalOpen(true)}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#1D4ED8] hover:bg-blue-700 px-3 py-2 text-xs font-bold text-white shadow-2xs transition cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Export Reports</span>
          </button>
        </div>
      </section>

      {/* 2. Compact Colorful KPI Mini-Cards (8 Cards, 2 rows on desktop, 2 cols on mobile) */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        {/* 1. Total Students */}
        <Link to="/school/students" className="group rounded-xl border border-blue-200/80 bg-gradient-to-br from-white via-blue-50/40 to-blue-100/20 p-3 shadow-2xs hover:shadow-sm hover:border-blue-300 transition-all">
          <div className="flex items-center justify-between gap-1.5">
            <span className="text-[10px] font-bold uppercase tracking-wider text-blue-700">Total Students</span>
            <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-blue-600 text-white shadow-2xs group-hover:scale-105 transition-transform">
              <Users className="h-3.5 w-3.5" />
            </span>
          </div>
          <p className="mt-1.5 text-xl sm:text-2xl font-black text-slate-900 tracking-tight">{data.students.toLocaleString()}</p>
          <div className="mt-1.5 pt-1.5 border-t border-blue-100/80 flex items-center justify-between text-[10px] text-slate-500">
            <span>Active Enrolled</span>
            <span className="font-bold text-blue-700">{data.activeEnrollments.toLocaleString()}</span>
          </div>
        </Link>

        {/* 2. Admitted This Year */}
        <Link to="/school/students" className="group rounded-xl border border-sky-200/80 bg-gradient-to-br from-white via-sky-50/40 to-cyan-100/20 p-3 shadow-2xs hover:shadow-sm hover:border-sky-300 transition-all">
          <div className="flex items-center justify-between gap-1.5">
            <span className="text-[10px] font-bold uppercase tracking-wider text-sky-700">New This Year</span>
            <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-sky-600 text-white shadow-2xs group-hover:scale-105 transition-transform">
              <UserPlus className="h-3.5 w-3.5" />
            </span>
          </div>
          <p className="mt-1.5 text-xl sm:text-2xl font-black text-slate-900 tracking-tight">{(data.newAdmissionsThisYear ?? 0).toLocaleString()}</p>
          <div className="mt-1.5 pt-1.5 border-t border-sky-100/80 flex items-center justify-between text-[10px] text-slate-500">
            <span>Year Total</span>
            <span className="font-bold text-sky-700">{(data.enrolledThisYear ?? data.activeEnrollments).toLocaleString()}</span>
          </div>
        </Link>

        {/* 3. Teachers */}
        <Link to="/school/teachers" className="group rounded-xl border border-indigo-200/80 bg-gradient-to-br from-white via-indigo-50/40 to-indigo-100/20 p-3 shadow-2xs hover:shadow-sm hover:border-indigo-300 transition-all">
          <div className="flex items-center justify-between gap-1.5">
            <span className="text-[10px] font-bold uppercase tracking-wider text-indigo-700">Total Teachers</span>
            <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-indigo-600 text-white shadow-2xs group-hover:scale-105 transition-transform">
              <User className="h-3.5 w-3.5" />
            </span>
          </div>
          <p className="mt-1.5 text-xl sm:text-2xl font-black text-slate-900 tracking-tight">{data.teachers.toLocaleString()}</p>
          <div className="mt-1.5 pt-1.5 border-t border-indigo-100/80 flex items-center justify-between text-[10px] text-slate-500">
            <span>Active Faculty</span>
            <span className="font-bold text-indigo-700">Assigned</span>
          </div>
        </Link>

        {/* 4. Staff & Accountants */}
        <Link to="/school/staff" className="group rounded-xl border border-violet-200/80 bg-gradient-to-br from-white via-violet-50/40 to-purple-100/20 p-3 shadow-2xs hover:shadow-sm hover:border-violet-300 transition-all">
          <div className="flex items-center justify-between gap-1.5">
            <span className="text-[10px] font-bold uppercase tracking-wider text-violet-700">Staff &amp; Finance</span>
            <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-violet-600 text-white shadow-2xs group-hover:scale-105 transition-transform">
              <ClipboardList className="h-3.5 w-3.5" />
            </span>
          </div>
          <p className="mt-1.5 text-xl sm:text-2xl font-black text-slate-900 tracking-tight">{totalStaffAndAccountants.toLocaleString()}</p>
          <div className="mt-1.5 pt-1.5 border-t border-violet-100/80 flex items-center justify-between text-[10px] text-slate-500">
            <span>Staff: <strong className="text-violet-700">{data.staff}</strong></span>
            <span>Acc: <strong className="text-violet-700">{data.accountants ?? 0}</strong></span>
          </div>
        </Link>

        {/* 5. Parents / Guardians */}
        <Link to="/school/parents" className="group rounded-xl border border-teal-200/80 bg-gradient-to-br from-white via-teal-50/40 to-emerald-100/20 p-3 shadow-2xs hover:shadow-sm hover:border-teal-300 transition-all">
          <div className="flex items-center justify-between gap-1.5">
            <span className="text-[10px] font-bold uppercase tracking-wider text-teal-700">Total Parents</span>
            <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-teal-600 text-white shadow-2xs group-hover:scale-105 transition-transform">
              <UsersRound className="h-3.5 w-3.5" />
            </span>
          </div>
          <p className="mt-1.5 text-xl sm:text-2xl font-black text-slate-900 tracking-tight">{data.parents.toLocaleString()}</p>
          <div className="mt-1.5 pt-1.5 border-t border-teal-100/80 flex items-center justify-between text-[10px] text-slate-500">
            <span>Guardians</span>
            <span className="font-bold text-teal-700">Linked</span>
          </div>
        </Link>

        {/* 6. Alumni / Graduates */}
        <Link to="/school/alumni" className="group rounded-xl border border-amber-200/80 bg-gradient-to-br from-white via-amber-50/40 to-orange-100/20 p-3 shadow-2xs hover:shadow-sm hover:border-amber-300 transition-all">
          <div className="flex items-center justify-between gap-1.5">
            <span className="text-[10px] font-bold uppercase tracking-wider text-amber-700">Total Alumni</span>
            <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-amber-500 text-white shadow-2xs group-hover:scale-105 transition-transform">
              <GraduationCap className="h-3.5 w-3.5" />
            </span>
          </div>
          <p className="mt-1.5 text-xl sm:text-2xl font-black text-slate-900 tracking-tight">{data.graduates.toLocaleString()}</p>
          <div className="mt-1.5 pt-1.5 border-t border-amber-100/80 flex items-center justify-between text-[10px] text-slate-500">
            <span>Graduates</span>
            <span className="font-bold text-amber-700">Verified</span>
          </div>
        </Link>

        {/* 7. Fee Collections */}
        <Link to="/school/fees" className="group rounded-xl border border-emerald-200/80 bg-gradient-to-br from-white via-emerald-50/40 to-green-100/20 p-3 shadow-2xs hover:shadow-sm hover:border-emerald-300 transition-all">
          <div className="flex items-center justify-between gap-1.5">
            <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-700">Fee Collected</span>
            <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-emerald-600 text-white shadow-2xs group-hover:scale-105 transition-transform">
              <Wallet className="h-3.5 w-3.5" />
            </span>
          </div>
          <p className="mt-1.5 text-xl sm:text-2xl font-black text-slate-900 tracking-tight">${data.fees.collected.toLocaleString()}</p>
          <div className="mt-1.5 pt-1.5 border-t border-emerald-100/80 flex items-center justify-between text-[10px] text-slate-500">
            <span>Unpaid</span>
            <span className="font-bold text-rose-600">${data.fees.outstanding.toLocaleString()}</span>
          </div>
        </Link>

        {/* 8. Classes & Sections */}
        <Link to="/school/academic-years" className="group rounded-xl border border-rose-200/80 bg-gradient-to-br from-white via-rose-50/35 to-pink-100/20 p-3 shadow-2xs hover:shadow-sm hover:border-rose-300 transition-all">
          <div className="flex items-center justify-between gap-1.5">
            <span className="text-[10px] font-bold uppercase tracking-wider text-rose-700">Classes</span>
            <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-rose-600 text-white shadow-2xs group-hover:scale-105 transition-transform">
              <Layers className="h-3.5 w-3.5" />
            </span>
          </div>
          <p className="mt-1.5 text-xl sm:text-2xl font-black text-slate-900 tracking-tight">{(data.classesCount ?? 0).toLocaleString()}</p>
          <div className="mt-1.5 pt-1.5 border-t border-rose-100/80 flex items-center justify-between text-[10px] text-slate-500">
            <span>Sections</span>
            <span className="font-bold text-rose-700">{(data.sectionsCount ?? 0).toLocaleString()}</span>
          </div>
        </Link>
      </div>

      {/* 3. Middle Row: 3 Visual Analytics Cards - Compact & Real Data */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
        {/* Card 1: Real Enrollment by Academic Year (col-span-5) */}
        <div className="lg:col-span-5 rounded-xl border border-slate-200/90 bg-white p-3.5 shadow-2xs flex flex-col justify-between">
          <div className="flex items-start justify-between gap-2 mb-2">
            <div>
              <div className="flex items-center gap-1.5">
                <BarChart2 className="h-4 w-4 text-[#1D4ED8]" />
                <h3 className="font-bold text-slate-900 text-xs sm:text-sm">Enrollment by Academic Year</h3>
              </div>
              <p className="text-[10px] text-slate-400 mt-0.5">Actual student enrollments per academic year</p>
            </div>
            <span className="inline-flex items-center gap-1 rounded-md border border-blue-100 bg-blue-50 px-2 py-0.5 text-[10px] font-semibold text-blue-700">
              {data.academicYear || "Current"}
            </span>
          </div>

          {/* Bar Chart Visualization using Real Data */}
          <div className="mt-1 flex items-end justify-between gap-2 h-28 pt-4 border-b border-slate-100 pb-2 px-1">
            {trendRows.map((item) => {
              const pct = Math.max(Math.round((item.count / maxTrendCount) * 100), item.count > 0 ? 12 : 4);
              return (
                <div key={item.id} className="flex-1 flex flex-col items-center gap-1 h-full justify-end group min-w-0">
                  <span className="text-[10px] font-bold text-slate-700">{item.count}</span>
                  <div
                    className={`w-full max-w-[36px] rounded-t-lg transition-all ${item.isCurrent ? "bg-blue-600 group-hover:bg-blue-700" : "bg-indigo-400/80 group-hover:bg-indigo-500"}`}
                    style={{ height: `${pct}%` }}
                  />
                  <span className="text-[9px] font-semibold text-slate-500 truncate max-w-full" title={item.name}>
                    {item.name}
                  </span>
                </div>
              );
            })}
          </div>

          <div className="mt-2 flex items-center justify-between text-[11px] text-slate-500">
            <span>Current Year Enrolled</span>
            <span className="font-bold text-slate-900">{(data.enrolledThisYear ?? data.activeEnrollments).toLocaleString()} Students</span>
          </div>
        </div>

        {/* Card 2: Attendance Overview (col-span-3) */}
        <div className="lg:col-span-3 rounded-xl border border-slate-200/90 bg-white p-3.5 shadow-2xs flex flex-col justify-between">
          <div className="flex items-center justify-between gap-2 mb-2">
            <div className="flex items-center gap-1.5">
              <Activity className="h-4 w-4 text-[#1D4ED8]" />
              <h3 className="font-bold text-slate-900 text-xs sm:text-sm">Attendance Overview</h3>
            </div>
            <Link to="/school/attendance" className="text-slate-400 hover:text-[#1D4ED8] transition-colors" title="Open Attendance">
              <ChevronRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          <div className="flex items-center justify-center py-1 gap-3">
            {/* SVG Donut Ring */}
            <div className="relative grid place-items-center w-20 h-20 shrink-0">
              <svg className="w-full h-full -rotate-90" viewBox="0 0 100 100">
                <circle cx="50" cy="50" r="38" stroke="#f1f5f9" strokeWidth="11" fill="none" />
                <circle
                  cx="50"
                  cy="50"
                  r="38"
                  stroke="#10b981"
                  strokeWidth="11"
                  strokeDasharray="238"
                  strokeDashoffset={data.attendanceRate != null && data.attendanceRate > 0 ? 238 - (238 * data.attendanceRate) / 100 : 238}
                  strokeLinecap="round"
                  fill="none"
                />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                <span className="text-xs font-extrabold text-slate-900 leading-none">
                  {data.attendanceRate != null ? `${data.attendanceRate}%` : "0%"}
                </span>
                <span className="text-[9px] font-bold text-emerald-700 mt-0.5">Rate</span>
              </div>
            </div>

            {/* Donut Legend */}
            <div className="space-y-1 text-xs flex-1 min-w-0">
              <div className="flex items-center justify-between gap-1">
                <span className="flex items-center gap-1 text-slate-600 text-[10px]">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 shrink-0" />
                  Present
                </span>
                <span className="font-bold text-xs text-slate-900">{presentCount}</span>
              </div>
              <div className="flex items-center justify-between gap-1">
                <span className="flex items-center gap-1 text-slate-600 text-[10px]">
                  <span className="h-1.5 w-1.5 rounded-full bg-rose-500 shrink-0" />
                  Absent
                </span>
                <span className="font-bold text-xs text-slate-900">{absentCount}</span>
              </div>
              <div className="flex items-center justify-between gap-1">
                <span className="flex items-center gap-1 text-slate-600 text-[10px]">
                  <span className="h-1.5 w-1.5 rounded-full bg-amber-500 shrink-0" />
                  Late
                </span>
                <span className="font-bold text-xs text-slate-900">{lateCount}</span>
              </div>
              <div className="flex items-center justify-between gap-1">
                <span className="flex items-center gap-1 text-slate-600 text-[10px]">
                  <span className="h-1.5 w-1.5 rounded-full bg-blue-500 shrink-0" />
                  Excused
                </span>
                <span className="font-bold text-xs text-slate-900">{onLeaveCount}</span>
              </div>
            </div>
          </div>

          <div className="pt-1.5 border-t border-slate-100 text-center">
            <Link to="/school/attendance" className="text-[11px] font-bold text-[#1D4ED8] hover:underline">
              View Detailed Attendance →
            </Link>
          </div>
        </div>

        {/* Card 3: Fee Collection Overview (col-span-4) */}
        <div className="lg:col-span-4 rounded-xl border border-slate-200/90 bg-white p-3.5 shadow-2xs flex flex-col justify-between">
          <div className="flex items-center justify-between gap-2 mb-2">
            <div className="flex items-center gap-1.5">
              <Wallet className="h-4 w-4 text-[#1D4ED8]" />
              <h3 className="font-bold text-slate-900 text-xs sm:text-sm">Fee Collection Health</h3>
            </div>
            <Link to="/school/fees" className="text-slate-400 hover:text-[#1D4ED8] transition-colors" title="Open Finance">
              <ChevronRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          <div className="space-y-2 py-1">
            <div className="flex items-baseline justify-between">
              <span className="text-[11px] text-slate-500 font-medium">Collection Progress</span>
              <span className="text-xs font-black text-emerald-700">
                {data.fees.collected + data.fees.outstanding > 0
                  ? `${Math.round((data.fees.collected / (data.fees.collected + data.fees.outstanding)) * 100)}%`
                  : "0%"}
              </span>
            </div>
            {/* Progress bar */}
            <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden flex">
              <div
                className="bg-emerald-500 h-full rounded-full transition-all duration-500"
                style={{
                  width: `${data.fees.collected + data.fees.outstanding > 0
                    ? Math.round((data.fees.collected / (data.fees.collected + data.fees.outstanding)) * 100)
                    : 0
                    }%`,
                }}
              />
            </div>
            <div className="grid grid-cols-2 gap-2 rounded-lg bg-slate-50 p-2 border border-slate-100">
              <div>
                <p className="text-[9px] font-bold uppercase tracking-wider text-slate-400">Total Collected</p>
                <p className="text-sm font-extrabold text-emerald-700 mt-0.5">${data.fees.collected.toLocaleString()}</p>
              </div>
              <div>
                <p className="text-[9px] font-bold uppercase tracking-wider text-slate-400">Outstanding</p>
                <p className="text-sm font-extrabold text-rose-600 mt-0.5">${data.fees.outstanding.toLocaleString()}</p>
              </div>
            </div>
            <div className="flex items-center justify-between text-[10px] text-slate-500 px-0.5">
              <span>Paid: <strong className="text-emerald-700">{data.fees.paid}</strong></span>
              <span>Partial: <strong className="text-amber-600">{data.fees.partial}</strong></span>
              <span>Unpaid: <strong className="text-rose-600">{data.fees.unpaid}</strong></span>
            </div>
          </div>

          <div className="pt-1.5 border-t border-slate-100 text-center">
            <Link to="/school/fees" className="text-[11px] font-bold text-[#1D4ED8] hover:underline">
              Manage Tuition &amp; Fees →
            </Link>
          </div>
        </div>
      </div>

      {/* 4. Bottom Row: Recent Live Activities & Quick Actions */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5">
        {/* Card 1: Recent Real Activities (col-span-7) */}
        <div className="lg:col-span-7 rounded-2xl border-2 border-slate-200/90 bg-white p-3.5 sm:p-4 shadow-2xs flex flex-col justify-between">
          <div className="flex items-center justify-between pb-2.5 border-b border-slate-100">
            <div className="flex items-center gap-1.5">
              <Sparkles className="h-3.5 w-3.5 text-[#1D4ED8]" />
              <h3 className="font-bold text-slate-900 text-sm">Recent Campus Activities</h3>
            </div>
            <Link to="/school/audit" className="text-[11px] font-bold text-[#1D4ED8] hover:underline">
              View Audit Log →
            </Link>
          </div>

          <div className="py-2 space-y-2">
            {data.recentActivities && data.recentActivities.length > 0 ? (
              data.recentActivities.map((act) => (
                <div key={act.id} className="flex items-start gap-2.5 p-2 rounded-xl bg-slate-50/80 border border-slate-100 hover:bg-white hover:border-slate-200 hover:shadow-2xs transition">
                  <div className={`grid h-7 w-7 shrink-0 place-items-center rounded-lg font-bold ${act.type === "PAYMENT" ? "bg-emerald-50 text-emerald-600 border border-emerald-100" :
                    act.type === "ENROLLMENT" ? "bg-blue-50 text-blue-600 border border-blue-100" : "bg-amber-50 text-amber-600 border border-amber-100"
                    }`}>
                    {act.type === "PAYMENT" ? <Wallet className="h-3.5 w-3.5" /> :
                      act.type === "ENROLLMENT" ? <UserPlus className="h-3.5 w-3.5" /> : <ClipboardList className="h-3.5 w-3.5" />}
                  </div>
                  <div className="min-w-0 flex-1 leading-tight">
                    <p className="text-xs font-bold text-slate-900">{act.title}</p>
                    <p className="text-[11px] text-slate-500 truncate mt-0.5">{act.subtitle}</p>
                  </div>
                  <span className="text-[10px] text-slate-400 whitespace-nowrap font-medium">
                    {new Date(act.time).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                  </span>
                </div>
              ))
            ) : (
              <div className="py-6 text-center text-slate-400">
                <Sparkles className="mx-auto h-7 w-7 text-slate-300" />
                <p className="mt-1.5 text-xs font-bold text-slate-700">No recent campus activities logged</p>
                <p className="text-[10px] text-slate-400 mt-0.5">Live student enrollments, fee collections, and events will appear here.</p>
              </div>
            )}
          </div>

          <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-500">
            <span>Branch: <strong className="text-slate-800">{schoolName}</strong></span>
            <span>Code: <code className="font-mono text-blue-700 font-bold">{data.school.code || "BR-01"}</code></span>
          </div>
        </div>

        {/* Card 2: Quick Actions (col-span-5) */}
        <div className="lg:col-span-5 rounded-2xl border-2 border-slate-200/90 bg-white p-3.5 sm:p-4 shadow-2xs flex flex-col justify-between">
          <div className="flex items-center justify-between pb-2.5 border-b border-slate-100">
            <div className="flex items-center gap-1.5">
              <Star className="h-3.5 w-3.5 text-[#1D4ED8] fill-[#1D4ED8]" />
              <h3 className="font-bold text-slate-900 text-sm">Quick Actions</h3>
            </div>
            <span className="text-[10px] font-semibold text-slate-400">Shortcuts</span>
          </div>

          <div className="grid grid-cols-2 gap-2 py-1.5">
            {/* Add Student */}
            <Link
              to="/school/students/new"
              className="flex flex-col items-center justify-center p-2.5 rounded-xl bg-blue-50/70 hover:bg-blue-100/70 border border-blue-200/60 transition-all text-center group"
            >
              <div className="grid h-8 w-8 place-items-center rounded-lg bg-[#1D4ED8] text-white shadow-2xs group-hover:scale-105 transition-transform">
                <UserPlus className="h-4 w-4" />
              </div>
              <span className="text-xs font-bold text-blue-900 mt-1.5">New Student</span>
            </Link>

            {/* Manage Teachers */}
            <Link
              to="/school/teachers"
              className="flex flex-col items-center justify-center p-2.5 rounded-xl bg-purple-50/70 hover:bg-purple-100/70 border border-purple-200/60 transition-all text-center group"
            >
              <div className="grid h-8 w-8 place-items-center rounded-lg bg-purple-600 text-white shadow-2xs group-hover:scale-105 transition-transform">
                <User className="h-4 w-4" />
              </div>
              <span className="text-xs font-bold text-purple-900 mt-1.5">Teachers</span>
            </Link>

            {/* Collect Fees */}
            <Link
              to="/school/fees"
              className="flex flex-col items-center justify-center p-2.5 rounded-xl bg-emerald-50/70 hover:bg-emerald-100/70 border border-emerald-200/60 transition-all text-center group"
            >
              <div className="grid h-8 w-8 place-items-center rounded-lg bg-emerald-600 text-white shadow-2xs group-hover:scale-105 transition-transform">
                <Wallet className="h-4 w-4" />
              </div>
              <span className="text-xs font-bold text-emerald-900 mt-1.5">Collect Fees</span>
            </Link>

            {/* Mark Attendance */}
            <Link
              to="/school/attendance"
              className="flex flex-col items-center justify-center p-2.5 rounded-xl bg-amber-50/70 hover:bg-amber-100/70 border border-amber-200/60 transition-all text-center group"
            >
              <div className="grid h-8 w-8 place-items-center rounded-lg bg-amber-500 text-white shadow-2xs group-hover:scale-105 transition-transform">
                <CheckSquare className="h-4 w-4" />
              </div>
              <span className="text-xs font-bold text-amber-900 mt-1.5">Attendance</span>
            </Link>

            {/* Announcements */}
            <Link
              to="/school/announcements"
              className="flex flex-col items-center justify-center p-2.5 rounded-xl bg-rose-50/70 hover:bg-rose-100/70 border border-rose-200/60 transition-all text-center group"
            >
              <div className="grid h-8 w-8 place-items-center rounded-lg bg-rose-500 text-white shadow-2xs group-hover:scale-105 transition-transform">
                <MessageSquare className="h-4 w-4" />
              </div>
              <span className="text-xs font-bold text-rose-900 mt-1.5">Notices</span>
            </Link>

            {/* Generate Report */}
            <button
              type="button"
              onClick={() => setReportModalOpen(true)}
              className="flex flex-col items-center justify-center p-2.5 rounded-xl bg-sky-50/70 hover:bg-sky-100/70 border border-sky-200/60 transition-all text-center group cursor-pointer"
            >
              <div className="grid h-8 w-8 place-items-center rounded-lg bg-sky-600 text-white shadow-2xs group-hover:scale-105 transition-transform">
                <BarChart3 className="h-4 w-4" />
              </div>
              <span className="text-xs font-bold text-sky-900 mt-1.5">Reports</span>
            </button>
          </div>
        </div>
      </div>

      {/* Interactive Report Generator Modal */}
      {reportModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm overflow-y-auto animate-in fade-in">
          <div className="relative w-full max-w-lg rounded-3xl bg-white p-6 sm:p-8 shadow-2xl space-y-6">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="grid h-10 w-10 place-items-center rounded-2xl bg-sky-50 text-sky-600">
                  <BarChart3 className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-lg font-bold text-slate-900">Generate School Report</h3>
                  <p className="text-xs text-slate-500">Instant CSV exports & analytics summaries.</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setReportModalOpen(false)}
                className="rounded-xl p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 transition"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-3">
              {/* Option 1: Fees */}
              <div className="flex items-center justify-between p-4 rounded-2xl border border-slate-200/80 hover:border-blue-200 bg-white hover:bg-slate-50/50 transition">
                <div className="flex items-center gap-3">
                  <div className="grid h-10 w-10 place-items-center rounded-xl bg-amber-50 text-amber-600">
                    <Wallet className="h-5 w-5" />
                  </div>
                  <div>
                    <h4 className="text-xs font-bold text-slate-900">Fee Defaulters & Balance Report</h4>
                    <p className="text-[11px] text-slate-500">Student balances, unpaid bills, and statuses.</p>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={downloadingReport !== null}
                  onClick={() => downloadReport("fees")}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#2563eb] hover:bg-blue-700 px-3 py-1.5 text-xs font-bold text-white shadow-2xs transition disabled:opacity-50"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>{downloadingReport === "fees" ? "Exporting..." : "Export CSV"}</span>
                </button>
              </div>

              {/* Option 2: Attendance */}
              <div className="flex items-center justify-between p-4 rounded-2xl border border-slate-200/80 hover:border-blue-200 bg-white hover:bg-slate-50/50 transition">
                <div className="flex items-center gap-3">
                  <div className="grid h-10 w-10 place-items-center rounded-xl bg-blue-50 text-[#2563eb]">
                    <CheckSquare className="h-5 w-5" />
                  </div>
                  <div>
                    <h4 className="text-xs font-bold text-slate-900">Attendance Summary by Section</h4>
                    <p className="text-[11px] text-slate-500">Daily presence, absence, and percentage rates.</p>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={downloadingReport !== null}
                  onClick={() => downloadReport("attendance")}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#2563eb] hover:bg-blue-700 px-3 py-1.5 text-xs font-bold text-white shadow-2xs transition disabled:opacity-50"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>{downloadingReport === "attendance" ? "Exporting..." : "Export CSV"}</span>
                </button>
              </div>

              {/* Option 3: Full Reports Hub */}
              <div className="flex items-center justify-between p-4 rounded-2xl border border-slate-200/80 hover:border-blue-200 bg-white hover:bg-slate-50/50 transition">
                <div className="flex items-center gap-3">
                  <div className="grid h-10 w-10 place-items-center rounded-xl bg-purple-50 text-purple-600">
                    <GraduationCap className="h-5 w-5" />
                  </div>
                  <div>
                    <h4 className="text-xs font-bold text-slate-900">Alumni & Complete Reports Center</h4>
                    <p className="text-[11px] text-slate-500">Open full reporting dashboard with search and tables.</p>
                  </div>
                </div>
                <Link
                  to="/school/reports"
                  onClick={() => setReportModalOpen(false)}
                  className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 px-3 py-1.5 text-xs font-bold text-slate-700 transition"
                >
                  <span>Open Hub</span>
                  <ChevronRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            </div>

            <div className="flex justify-end pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setReportModalOpen(false)}
                className="rounded-xl px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 transition"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export function AccountantDashboard() {
  const [data, setData] = useState<AccountantDash | null>(null);
  const [currentUser, setCurrentUser] = useState<SessionUser | null>(null);
  const [selectedBranchId, setSelectedBranchId] = useState("ALL");
  const [error, setError] = useState("");

  async function loadAccountantDash(branchFilter = selectedBranchId) {
    try {
      const qs = branchFilter && branchFilter !== "ALL" ? `?schoolId=${encodeURIComponent(branchFilter)}` : "";
      const res = await api<AccountantDash>(`/api/v1/dashboard/accountant${qs}`);
      setData(res);
    } catch (caught: unknown) {
      setError(caught instanceof Error ? caught.message : "Could not load dashboard.");
    }
  }

  useEffect(() => {
    void loadAccountantDash("ALL");
    api<SessionUser>("/api/v1/auth/me").then(setCurrentUser).catch(() => { });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (error) return <p className="text-red-600">{error}</p>;
  if (!data) return <p className="text-slate-500">Loading dashboard...</p>;

  if (data.isCentralAccountant) {
    return (
      <div className="space-y-6 max-w-7xl mx-auto pb-10">
        {/* Compact Blue-Border / White-Center Header */}
        <section className="overflow-hidden rounded-2xl border-2 border-blue-600/85 bg-white shadow-sm">
          <div className="h-1.5 w-full bg-gradient-to-r from-blue-600 via-indigo-500 to-teal-500" />
          <div className="p-4 sm:p-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-1">
              <div className="inline-flex items-center gap-1.5 rounded-full bg-indigo-50 border border-indigo-200 px-2.5 py-0.5 text-[11px] font-bold text-indigo-700">
                <ShieldCheck className="h-3.5 w-3.5" />
                <span>Central Accountant · Organization-Wide Finance</span>
              </div>
              <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-slate-900">
                Consolidated Finance &amp; Governance
              </h1>
              <p className="text-xs text-slate-500">
                Oversee collections, pending fee approvals, payment reversals, and ledger reconciliation across all branches.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {data.branches && data.branches.length > 0 && (
                <select
                  aria-label="Filter by Branch"
                  value={selectedBranchId}
                  onChange={(e) => {
                    setSelectedBranchId(e.target.value);
                    void loadAccountantDash(e.target.value);
                  }}
                  className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-800 outline-none focus:border-blue-600 cursor-pointer"
                >
                  <option value="ALL">All Branches ({data.branches.length})</option>
                  {data.branches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name} ({b.code})
                    </option>
                  ))}
                </select>
              )}
              <Link
                to="/accountant/fees"
                className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 px-4 py-2 text-xs font-bold text-white shadow-xs transition"
              >
                <Wallet className="h-3.5 w-3.5" />
                <span>Open Finance Center</span>
              </Link>
            </div>
          </div>
        </section>

        {/* 6 Consolidated KPI Cards */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3.5">
            <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-700">Total Collected</span>
            <p className="mt-1 text-xl font-black text-emerald-950">${Number(data.collected || 0).toLocaleString("en-US")}</p>
          </div>
          <div className="rounded-xl border border-rose-200 bg-rose-50/70 p-3.5">
            <span className="text-[10px] font-bold uppercase tracking-wider text-rose-700">Outstanding</span>
            <p className="mt-1 text-xl font-black text-rose-900">${Number(data.outstanding || 0).toLocaleString("en-US")}</p>
          </div>
          <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3.5">
            <span className="text-[10px] font-bold uppercase tracking-wider text-amber-800">Pending Approvals</span>
            <p className="mt-1 text-xl font-black text-amber-950">{data.pendingCentralApprovals ?? 0}</p>
          </div>
          <div className="rounded-xl border border-indigo-200 bg-indigo-50/70 p-3.5">
            <span className="text-[10px] font-bold uppercase tracking-wider text-indigo-700">Pending Reversals</span>
            <p className="mt-1 text-xl font-black text-indigo-950">{data.pendingReversals ?? 0}</p>
          </div>
          <div className="rounded-xl border border-blue-200 bg-blue-50/70 p-3.5">
            <span className="text-[10px] font-bold uppercase tracking-wider text-blue-700">Payments</span>
            <p className="mt-1 text-xl font-black text-blue-950">{data.paymentCount}</p>
          </div>
          <div className="rounded-xl border border-teal-200 bg-teal-50/70 p-3.5">
            <span className="text-[10px] font-bold uppercase tracking-wider text-[#0F766E]">Waived</span>
            <p className="mt-1 text-xl font-black text-teal-950">{data.waived}</p>
          </div>
        </div>

        {/* Branch-by-Branch Financial Breakdown */}
        {data.branchBreakdown && data.branchBreakdown.length > 0 && (
          <section className="rounded-2xl border border-slate-200 bg-white shadow-2xs overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between">
              <h2 className="text-sm font-black text-slate-900">Branch Financial Summary</h2>
              <Link to="/accountant/fees" className="text-xs font-bold text-blue-600 hover:underline">
                Review Approvals &amp; Reversals →
              </Link>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-[11px] font-bold uppercase text-slate-500 border-b border-slate-100">
                  <tr>
                    <th className="px-4 py-3">Branch</th>
                    <th className="px-4 py-3">Code</th>
                    <th className="px-4 py-3">Collected</th>
                    <th className="px-4 py-3">Outstanding</th>
                    <th className="px-4 py-3">Open Bills</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.branchBreakdown.map((b) => (
                    <tr key={b.schoolId} className="hover:bg-slate-50/60">
                      <td className="px-4 py-3 font-bold text-slate-900">{b.schoolName}</td>
                      <td className="px-4 py-3 font-mono text-slate-600">{b.schoolCode}</td>
                      <td className="px-4 py-3 font-bold text-emerald-700">${b.collected.toLocaleString("en-US")}</td>
                      <td className="px-4 py-3 font-bold text-rose-600">${b.outstanding.toLocaleString("en-US")}</td>
                      <td className="px-4 py-3 font-semibold text-slate-700">{b.openBills}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* Recent Payments Across Branches */}
        <section className="rounded-2xl border border-slate-200 bg-white shadow-2xs overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-100">
            <h2 className="text-sm font-black text-slate-900">Recent Payments Across Branches</h2>
          </div>
          {data.recentPayments.length === 0 ? (
            <p className="p-6 text-center text-xs text-slate-400">No payments recorded yet.</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {data.recentPayments.map((payment) => (
                <div key={payment.id} className="px-5 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div>
                    <span className="font-mono font-bold text-slate-900">{payment.receiptNumber}</span>
                    <span className="mx-2 text-slate-300">·</span>
                    <span className="font-semibold text-slate-700">{payment.student}</span>
                    {payment.branchName && (
                      <span className="ml-2 rounded-md bg-blue-50 px-2 py-0.5 text-[10px] font-bold text-blue-700">
                        {payment.branchName}
                      </span>
                    )}
                  </div>
                  <span className="font-black text-emerald-700">${Number(payment.amount || 0).toLocaleString("en-US")}</span>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {currentUser?.school && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-100 bg-white p-4 shadow-xs">
          <div className="flex items-center gap-3">
            <div className="grid h-10 w-10 place-items-center rounded-xl bg-emerald-50 text-emerald-600">
              <Building2 className="h-5 w-5" />
            </div>
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-700">Laanta aad hadda maamulayso (Active Branch)</p>
              <p className="text-base font-bold text-slate-900">{currentUser.school.name}</p>
            </div>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700 border border-emerald-200">
            <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
            Finance Operations Active
          </span>
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        <Card label="Collected" value={data.collected} tone="green" />
        <Card label="Outstanding" value={data.outstanding} tone="amber" />
        <Card label="Payments" value={data.paymentCount} tone="blue" />
        <Card label="Unpaid bills" value={data.unpaid} tone="amber" />
        <Card label="Partial bills" value={data.partial} tone="violet" />
        <Card label="Waived" value={data.waived} tone="blue" />
      </div>
      <div className="space-y-3">
        <h2 className="text-lg font-semibold text-slate-900">Recent payments</h2>
        {data.recentPayments.map((payment) => (
          <article key={payment.id} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <p className="font-semibold text-slate-900">{payment.receiptNumber} · {payment.amount}</p>
            <p className="text-sm text-slate-500">{payment.student}</p>
          </article>
        ))}
        {!data.recentPayments.length ? <p className="text-slate-500">No payments yet.</p> : null}
      </div>
    </div>
  );
}

export function RoleHome({ user }: { user: SessionUser }) {
  return (
    <div className="grid gap-4 md:grid-cols-2">
      <Card label="Signed in as" value={`${user.firstName} ${user.lastName}`} tone="violet" />
      <Card label="Portal" value={labels[user.role] ?? user.role} tone="blue" />
    </div>
  );
}

function Card({
  label,
  value,
  tone = "violet",
  icon,
}: {
  label: string;
  value: string | number;
  tone?: "blue" | "green" | "violet" | "amber";
  icon?: ReactNode;
}) {
  const tones = {
    blue: "bg-blue-50 text-blue-600",
    green: "bg-emerald-50 text-emerald-600",
    violet: "bg-violet-50 text-violet-600",
    amber: "bg-amber-50 text-amber-600",
  };
  return (
    <article className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <span className={`grid h-11 w-11 shrink-0 place-items-center rounded-xl ${tones[tone]}`}>{icon ?? <LayoutDashboard className="h-5 w-5" />}</span>
      <div className="min-w-0">
        <p className="truncate text-xs text-slate-500">{label}</p>
        <p className="mt-0.5 truncate text-xl font-semibold text-slate-950">{value}</p>
      </div>
    </article>
  );
}
