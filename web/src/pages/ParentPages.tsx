import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { ParentFeesDashboard } from "../components/ParentFeesDashboard";
import {
  ArrowLeft,
  ArrowRightLeft,
  BadgeCheck,
  BarChart3,
  BookOpen,
  CalendarDays,
  ChevronRight,
  Eye,
  Filter,
  IdCard,
  Mail,
  Megaphone,
  Pencil,
  Phone,
  Plus,
  Receipt,
  School,
  Search,
  Send,
  UserRound,
  Users,
  Wallet,
  Check,
  CheckCircle2,
  Sparkles,
  FileText,
  CalendarCheck2,
  GraduationCap,
  KeyRound,
  ExternalLink,
  ShieldCheck,
  UserCheck,
  AlertCircle,
  RefreshCw,
  X,
  UserPlus,
  Trash2,
  Home,
  Hash,
  ShieldAlert,
  Award,
  HeartHandshake,
  Paperclip,
  Archive,
  ArchiveRestore,
  CheckCheck,
  LayoutGrid,
  List,
  Building2,
  Camera,
  DollarSign,
  UserX,
  Unlink as UnlinkIcon
} from "lucide-react";
import { api, type SessionUser } from "../lib/api";
import { BranchContactCard, type BranchContactInfo } from "../components/BranchContactCard";
import { PasswordLinkDialog, passwordLinkUrl } from "../components/PasswordLinkDialog";
import { Avatar, DataTable } from "../components/PeopleList";
import { RoleAvatarIcon } from "../components/AdminAvatar";
import { ConfirmModal } from "../components/ConfirmModal";
import { formatBranch } from "../lib/branchUtils";

type ParentRow = {
  id: string;
  publicId: string;
  firstName?: string;
  lastName?: string;
  name: string;
  phone: string;
  email: string | null;
  nationalId?: string | null;
  dateOfBirth?: string | null;
  photoUrl?: string | null;
  portalStatus: string;
  status?: "ACTIVE" | "ARCHIVED";
  globalStatus?: string;
  schoolStatus?: string;
  archivedAt?: string | null;
  archiveReason?: string | null;
  childrenCount: number;
  activeChildrenCount?: number;
  alumniChildrenCount?: number;
  schools?: Array<{ id: string; name: string; code: string }>;
  children: Array<{
    id: string;
    permanentId: string;
    name: string;
    relationship: string;
    relationshipStatus?: "ACTIVE" | "ARCHIVED" | "INACTIVE";
    studentStatus?: string;
    isAlumni?: boolean;
    school?: string;
    schoolId?: string;
    level: string;
    section: string;
  }>;
};

export function SchoolParentsPage() {
  const [rows, setRows] = useState<ParentRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [passwordLink, setPasswordLink] = useState<{ url: string; email?: string } | null>(null);
  const [q, setQ] = useState("");
  const [portal, setPortal] = useState<"ALL" | "ACTIVE" | "INVITED" | "NONE">("ALL");
  const [lifecycleFilter, setLifecycleFilter] = useState<"ALL" | "ACTIVE" | "ARCHIVED">("ALL");
  const [childrenFilter, setChildrenFilter] = useState<"ALL" | "HAS_CHILDREN" | "MULTIPLE_CHILDREN" | "NO_CHILDREN">("ALL");
  const [branchFilter, setBranchFilter] = useState<string>("ALL");
  const [branches, setBranches] = useState<Array<{ id: string; name: string; code?: string }>>([]);
  const [showAdd, setShowAdd] = useState(false);
  const [mobileView, setMobileView] = useState<"cards" | "table">("cards");
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({ firstName: "", lastName: "", phone: "", email: "", nationalId: "", dateOfBirth: "", schoolId: "" });
  const [deleteParent, setDeleteParent] = useState<ParentRow | null>(null);
  const [deleteScope, setDeleteScope] = useState<"SCHOOL_ONLY" | "ALL_ORGANIZATION">("SCHOOL_ONLY");
  const [toggleParent, setToggleParent] = useState<ParentRow | null>(null);
  const [archiveTarget, setArchiveTarget] = useState<ParentRow | null>(null);
  const [archiveReason, setArchiveReason] = useState("");
  const [archiving, setArchiving] = useState(false);
  const [reactivateTarget, setReactivateTarget] = useState<ParentRow | null>(null);
  const [reactivating, setReactivating] = useState(false);
  const [reconciling, setReconciling] = useState(false);
  const [isSuperAdmin, setIsSuperAdmin] = useState(false);

  // Global Registry Parent Linking state
  const [showLinkModal, setShowLinkModal] = useState(false);
  const [registryQuery, setRegistryQuery] = useState("");
  const [registrySearching, setRegistrySearching] = useState(false);
  const [registryResults, setRegistryResults] = useState<Array<{
    id: string;
    publicId: string;
    firstName: string;
    lastName: string;
    fullName: string;
    phone: string | null;
    email: string | null;
    nationalId: string | null;
    isAlreadyLinked: boolean;
    linkedStudentsAtThisSchool: Array<{ studentId: string; name: string; relationship: string }>;
  }>>([]);
  const [selectedRegistryParent, setSelectedRegistryParent] = useState<any | null>(null);
  const [studentSearchQuery, setStudentSearchQuery] = useState("");
  const [studentSearchResults, setStudentSearchResults] = useState<Array<{ id: string; name: string; permanentId: string }>>([]);
  const [selectedStudent, setSelectedStudent] = useState<{ id: string; name: string; permanentId: string } | null>(null);
  const [linkRelationship, setLinkRelationship] = useState("Father");
  const [linkSubmitting, setLinkSubmitting] = useState(false);

  useEffect(() => {
    if (!showLinkModal || !registryQuery.trim() || registryQuery.trim().length < 2) {
      setRegistryResults([]);
      return;
    }
    const timer = setTimeout(async () => {
      setRegistrySearching(true);
      try {
        const results = await api<any[]>(`/api/v1/parents/registry-search?q=${encodeURIComponent(registryQuery.trim())}`);
        setRegistryResults(results);
      } catch (err) {
        console.error("Parent registry search error:", err);
      } finally {
        setRegistrySearching(false);
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [registryQuery, showLinkModal]);

  useEffect(() => {
    if (!showLinkModal || !studentSearchQuery.trim() || studentSearchQuery.trim().length < 2) {
      setStudentSearchResults([]);
      return;
    }
    const timer = setTimeout(async () => {
      try {
        const results = await api<{ students: Array<{ id: string; firstName: string; fatherName: string; grandfatherName: string; permanentId: string }> }>(
          `/api/v1/student-search?q=${encodeURIComponent(studentSearchQuery.trim())}`
        );
        setStudentSearchResults(
          (results.students || []).map((s) => ({
            id: s.id,
            name: `${s.firstName} ${s.fatherName} ${s.grandfatherName}`,
            permanentId: s.permanentId,
          }))
        );
      } catch (err) {
        console.error("Student search error:", err);
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [studentSearchQuery, showLinkModal]);

  async function handleLinkParentToStudent() {
    if (!selectedRegistryParent || !selectedStudent) return;
    setLinkSubmitting(true);
    setError("");
    try {
      await api("/api/v1/parents/link-student", {
        method: "POST",
        body: JSON.stringify({
          guardianId: selectedRegistryParent.id,
          studentId: selectedStudent.id,
          relationship: linkRelationship,
        }),
      });
      setMessage(`Parent ${selectedRegistryParent.fullName} successfully linked to student ${selectedStudent.name}!`);
      setShowLinkModal(false);
      setSelectedRegistryParent(null);
      setSelectedStudent(null);
      await load();
      setTimeout(() => setMessage(""), 5000);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not link parent to student.");
    } finally {
      setLinkSubmitting(false);
    }
  }

  useEffect(() => {
    api<SessionUser>("/api/v1/auth/me")
      .then((u) => setIsSuperAdmin(u.role === "SUPER_ADMIN" || Boolean(u.actingFromSuperAdmin)))
      .catch(() => { });
    api<Array<{ id: string; name: string; code?: string }>>("/api/v1/schools")
      .then((b) => setBranches(b || []))
      .catch(() => { });
  }, []);

  async function handleConfirmDelete() {
    if (!deleteParent) return;
    setError("");
    try {
      await api(`/api/v1/parents/${deleteParent.id}`, {
        method: "DELETE",
        body: JSON.stringify({ scope: deleteScope }),
      });
      setDeleteParent(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error deleting parent");
    }
  }

  async function handleConfirmToggle() {
    if (!toggleParent) return;
    setError("");
    try {
      await api(`/api/v1/parents/${toggleParent.id}/toggle-status`, { method: "POST" });
      setToggleParent(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error updating parent status");
    }
  }

  async function handleArchive() {
    if (!archiveTarget) return;
    setArchiving(true);
    setError("");
    try {
      await api(`/api/v1/parents/${archiveTarget.id}/archive`, {
        method: "POST",
        body: JSON.stringify({ reason: archiveReason.trim() || "Manual admin archive" }),
      });
      setMessage(`Account for ${archiveTarget.name} has been archived. Login remains accessible with historical read-only view.`);
      setArchiveTarget(null);
      setArchiveReason("");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error archiving parent account");
    } finally {
      setArchiving(false);
    }
  }

  async function handleReactivate() {
    if (!reactivateTarget) return;
    setReactivating(true);
    setError("");
    try {
      await api(`/api/v1/parents/${reactivateTarget.id}/reactivate`, {
        method: "POST",
      });
      setMessage(`Account for ${reactivateTarget.name} has been restored to Active status.`);
      setReactivateTarget(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error reactivating parent account");
    } finally {
      setReactivating(false);
    }
  }

  async function handleReconcile() {
    setReconciling(true);
    setError("");
    setMessage("");
    try {
      const res = await api<{ reconciledTotal: number; updatedCount: number }>("/api/v1/parents/reconcile", {
        method: "POST",
      });
      setMessage(`Account lifecycle check completed: Evaluated ${res.reconciledTotal} parent accounts, updated ${res.updatedCount} accounts based on current enrollments.`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error reconciling parent statuses");
    } finally {
      setReconciling(false);
    }
  }

  async function load() {
    setLoading(true);
    try {
      const url = branchFilter !== "ALL" ? `/api/v1/parents?schoolId=${encodeURIComponent(branchFilter)}` : "/api/v1/parents";
      const data = await api<ParentRow[]>(url);
      setRows(data);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load().catch((caught: unknown) => setError(caught instanceof Error ? caught.message : "Could not load parents."));
  }, [branchFilter]);

  const stats = useMemo(() => {
    const total = rows.length;
    const active = rows.filter((r) => r.portalStatus === "ACTIVE").length;
    const invited = rows.filter((r) => r.portalStatus === "INVITED").length;
    const noAccount = rows.filter((r) => r.portalStatus === "NONE").length;
    const activeAccounts = rows.filter((r) => (r.status ?? "ACTIVE") === "ACTIVE").length;
    const archivedAccounts = rows.filter((r) => r.status === "ARCHIVED").length;
    const hasChildren = rows.filter((r) => (r.childrenCount || 0) > 0).length;
    const multipleChildren = rows.filter((r) => (r.childrenCount || 0) >= 2).length;
    const noChildren = rows.filter((r) => (r.childrenCount || 0) === 0).length;
    const unassignedBranch = rows.filter((r) => (!r.schools || r.schools.length === 0) && !r.children.some((c) => c.schoolId || c.school)).length;
    const totalChildren = rows.reduce((sum, r) => sum + (r.childrenCount || 0), 0);
    return { total, active, invited, noAccount, activeAccounts, archivedAccounts, hasChildren, multipleChildren, noChildren, unassignedBranch, totalChildren };
  }, [rows]);

  const filtered = useMemo(() => rows.filter((row) => {
    const childHay = row.children.map((child) => `${child.name} ${child.permanentId} ${child.school ?? ""}`).join(" ");
    const hay = `${row.name} ${row.publicId} ${row.phone} ${row.email ?? ""} ${row.nationalId ?? ""} ${childHay}`.toLowerCase();
    if (q.trim() && !hay.includes(q.trim().toLowerCase())) return false;
    if (portal !== "ALL" && row.portalStatus !== portal) return false;
    if (lifecycleFilter !== "ALL") {
      const rowStatus = row.status ?? "ACTIVE";
      if (rowStatus !== lifecycleFilter) return false;
    }
    if (childrenFilter === "HAS_CHILDREN" && (row.childrenCount || 0) === 0) return false;
    if (childrenFilter === "MULTIPLE_CHILDREN" && (row.childrenCount || 0) < 2) return false;
    if (childrenFilter === "NO_CHILDREN" && (row.childrenCount || 0) > 0) return false;
    if (branchFilter !== "ALL") {
      if (branchFilter === "UNASSIGNED") {
        const hasBranch = (row.schools && row.schools.length > 0) || row.children.some((c) => c.schoolId || c.school);
        if (hasBranch) return false;
      } else {
        const inBranch = (row.schools && row.schools.some((s) => s.id === branchFilter)) ||
          row.children.some((c) => c.schoolId === branchFilter || c.school === branchFilter);
        if (!inBranch) return false;
      }
    }
    return true;
  }), [rows, q, portal, lifecycleFilter, childrenFilter, branchFilter]);

  const getProfileUrl = (id: string) =>
    window.location.pathname.startsWith("/superadmin")
      ? `/superadmin/parents/${id}`
      : `/school/parents/${id}`;

  async function invite(parent: ParentRow) {
    setError("");
    setMessage("");
    try {
      const email = parent.email || window.prompt("Parent email for portal invite:");
      if (!email) return;
      const invited = await api<{ setPasswordPath: string }>(`/api/v1/guardians/${parent.id}/invite`, {
        method: "POST",
        body: JSON.stringify({ email }),
      });
      setPasswordLink({ url: passwordLinkUrl(invited.setPasswordPath), email });
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not invite parent.");
    }
  }

  async function createParent(event: React.FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      await api("/api/v1/parents", { method: "POST", body: JSON.stringify(form) });
      setForm({ firstName: "", lastName: "", phone: "", email: "", nationalId: "", dateOfBirth: "", schoolId: "" });
      setShowAdd(false);
      setMessage("Parent successfully created.");
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not create parent.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-3">
      {/* Compact Soft Header Card with Delicate Metrics */}
      <div className="rounded-2xl border border-slate-200/80 bg-white p-3 sm:p-3.5 shadow-2xs">
        <div className="flex flex-wrap items-center justify-between gap-2.5 pb-2.5 border-b border-slate-100">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="grid h-8 w-8 place-items-center rounded-xl bg-blue-50 text-blue-600 border border-blue-100/80 shrink-0">
              <Users className="h-4 w-4" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base sm:text-lg font-black tracking-tight text-slate-900">
                  Parents & Guardians
                </h2>
                <span className="rounded-full bg-blue-50/90 border border-blue-200/70 px-2 py-0.5 text-[10px] font-bold text-blue-700">
                  Directory
                </span>
              </div>
              <p className="text-[11px] text-slate-400 truncate max-w-lg">
                Manage parent accounts, portal credentials, contacts, and linked student relationships.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-blue-50/70 px-2.5 py-1.5 text-xs font-semibold text-blue-700 shadow-2xs hover:bg-blue-100 transition active:scale-[0.98]"
              onClick={() => {
                setShowLinkModal(true);
                setRegistryQuery("");
                setRegistryResults([]);
                setSelectedRegistryParent(null);
                setStudentSearchQuery("");
                setStudentSearchResults([]);
                setSelectedStudent(null);
              }}
            >
              <UserPlus className="h-3 w-3" />
              <span>Link Existing</span>
            </button>

            <button
              type="button"
              disabled={reconciling}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 shadow-2xs hover:bg-slate-50 transition active:scale-[0.98] disabled:opacity-50"
              onClick={handleReconcile}
              title="Audit and automatically sync parent account active/archive statuses"
            >
              <RefreshCw className={`h-3 w-3 text-slate-600 ${reconciling ? "animate-spin" : ""}`} />
              <span>{reconciling ? "Syncing..." : "Reconcile"}</span>
            </button>

            <button
              type="button"
              className="inline-flex items-center gap-1 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white shadow-2xs hover:bg-blue-500 transition active:scale-[0.98]"
              onClick={() => setShowAdd(true)}
            >
              <UserPlus className="h-3 w-3" />
              <span>Add Parent</span>
            </button>
          </div>
        </div>

        {/* 6 Ultra-Compact Soft UI Stat Cards */}
        <div className="mt-2.5 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
          {/* 1. Total Parents */}
          <div className="flex items-center justify-between p-2 rounded-xl border border-blue-200/70 bg-gradient-to-r from-blue-50/50 to-slate-50/40">
            <div className="min-w-0">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block truncate">Total</span>
              <div className="flex items-baseline gap-1 mt-0.5">
                <span className="text-sm sm:text-base font-black text-slate-900 leading-none">{stats.total}</span>
                <span className="text-[10px] font-medium text-slate-400 truncate">{stats.totalChildren} kids</span>
              </div>
            </div>
            <div className="grid h-6 w-6 shrink-0 place-items-center rounded-lg bg-blue-100/80 text-blue-700">
              <Users className="h-3 w-3" />
            </div>
          </div>

          {/* 2. Active Accounts */}
          <div className="flex items-center justify-between p-2 rounded-xl border border-emerald-200/70 bg-gradient-to-r from-emerald-50/50 to-slate-50/40">
            <div className="min-w-0">
              <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-700/80 block truncate">Active</span>
              <div className="flex items-baseline gap-1 mt-0.5">
                <span className="text-sm sm:text-base font-black text-emerald-700 leading-none">{stats.activeAccounts}</span>
                <span className="text-[10px] font-medium text-emerald-600/80 truncate">Enrolled</span>
              </div>
            </div>
            <div className="grid h-6 w-6 shrink-0 place-items-center rounded-lg bg-emerald-100/80 text-emerald-700">
              <CheckCheck className="h-3 w-3" />
            </div>
          </div>

          {/* 3. Archived (Alumni) */}
          <div className="flex items-center justify-between p-2 rounded-xl border border-slate-200/80 bg-gradient-to-r from-slate-100/70 to-slate-50/40">
            <div className="min-w-0">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-600 block truncate">Archived</span>
              <div className="flex items-baseline gap-1 mt-0.5">
                <span className="text-sm sm:text-base font-black text-slate-700 leading-none">{stats.archivedAccounts}</span>
                <span className="text-[10px] font-medium text-slate-400 truncate">Alumni</span>
              </div>
            </div>
            <div className="grid h-6 w-6 shrink-0 place-items-center rounded-lg bg-slate-200/80 text-slate-700">
              <Archive className="h-3 w-3" />
            </div>
          </div>

          {/* 4. Multiple Children */}
          <div className="flex items-center justify-between p-2 rounded-xl border border-indigo-200/70 bg-gradient-to-r from-indigo-50/50 to-slate-50/40">
            <div className="min-w-0">
              <span className="text-[10px] font-bold uppercase tracking-wider text-indigo-700/80 block truncate">2+ Children</span>
              <div className="flex items-baseline gap-1 mt-0.5">
                <span className="text-sm sm:text-base font-black text-indigo-700 leading-none">{stats.multipleChildren}</span>
                <span className="text-[10px] font-medium text-indigo-500/80 truncate">Multi-kid</span>
              </div>
            </div>
            <div className="grid h-6 w-6 shrink-0 place-items-center rounded-lg bg-indigo-100/80 text-indigo-700">
              <GraduationCap className="h-3 w-3" />
            </div>
          </div>

          {/* 5. No Children Linked */}
          <div className="flex items-center justify-between p-2 rounded-xl border border-amber-200/70 bg-gradient-to-r from-amber-50/50 to-slate-50/40">
            <div className="min-w-0">
              <span className="text-[10px] font-bold uppercase tracking-wider text-amber-700/80 block truncate">No Link</span>
              <div className="flex items-baseline gap-1 mt-0.5">
                <span className="text-sm sm:text-base font-black text-amber-700 leading-none">{stats.noChildren}</span>
                <span className="text-[10px] font-medium text-amber-600/80 truncate">Pending</span>
              </div>
            </div>
            <div className="grid h-6 w-6 shrink-0 place-items-center rounded-lg bg-amber-100/80 text-amber-700">
              <UserX className="h-3 w-3" />
            </div>
          </div>

          {/* 6. Active Portal */}
          <div className="flex items-center justify-between p-2 rounded-xl border border-teal-200/70 bg-gradient-to-r from-teal-50/50 to-slate-50/40">
            <div className="min-w-0">
              <span className="text-[10px] font-bold uppercase tracking-wider text-teal-700/80 block truncate">Portal</span>
              <div className="flex items-baseline gap-1 mt-0.5">
                <span className="text-sm sm:text-base font-black text-teal-700 leading-none">{stats.active}</span>
                <span className="text-[10px] font-medium text-teal-600/80 truncate">{stats.invited} inv</span>
              </div>
            </div>
            <div className="grid h-6 w-6 shrink-0 place-items-center rounded-lg bg-teal-100/80 text-teal-700">
              <ShieldCheck className="h-3 w-3" />
            </div>
          </div>
        </div>
      </div>

      {/* Filter & Search Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-slate-200/90 bg-white p-2.5 shadow-2xs">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <input
            className="w-full rounded-lg border border-slate-200 bg-slate-50/60 py-1.5 pl-9 pr-3 text-xs text-slate-800 placeholder:text-slate-400 transition focus:border-blue-500 focus:bg-white focus:outline-none focus:ring-1 focus:ring-blue-100"
            placeholder="Search name, ID, phone, email, NIRA, or child..."
            value={q}
            onChange={(event) => setQ(event.target.value)}
          />
          {q && (
            <button
              type="button"
              onClick={() => setQ("")}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
            >
              <X className="h-3 w-3" />
            </button>
          )}
        </div>

        {/* Filter Dropdowns (Branch, Family Size, Portal) */}
        <div className="flex flex-wrap items-center gap-1.5">
          {branches.length > 1 && (
            <select
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 shadow-2xs hover:bg-slate-50 transition focus:border-blue-500 focus:outline-none"
              value={branchFilter}
              onChange={(e) => setBranchFilter(e.target.value)}
            >
              <option value="ALL">All Branches ({branches.length})</option>
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          )}

          {/* Children / Family Size Filter Dropdown */}
          <select
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 shadow-2xs hover:bg-slate-50 transition focus:border-blue-500 focus:outline-none"
            value={childrenFilter}
            onChange={(e) => setChildrenFilter(e.target.value as any)}
          >
            <option value="ALL">All Family Sizes ({stats.total})</option>
            <option value="HAS_CHILDREN">Has Children ({stats.hasChildren})</option>
            <option value="MULTIPLE_CHILDREN">Multiple Children (2+) ({stats.multipleChildren})</option>
            <option value="NO_CHILDREN">No Children Linked ({stats.noChildren})</option>
          </select>

          {/* Portal Access Filter Dropdown */}
          <select
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 shadow-2xs hover:bg-slate-50 transition focus:border-blue-500 focus:outline-none"
            value={portal}
            onChange={(e) => setPortal(e.target.value as any)}
          >
            <option value="ALL">All Portals ({stats.total})</option>
            <option value="ACTIVE">Active Portal ({stats.active})</option>
            <option value="INVITED">Invited ({stats.invited})</option>
            <option value="NONE">No Portal ({stats.noAccount})</option>
          </select>
        </div>

        {/* Lifecycle Status Tabs */}
        <div className="flex items-center rounded-lg bg-slate-100 p-0.5 text-xs font-semibold">
          <button
            type="button"
            className={`rounded-md px-2 py-1 transition ${lifecycleFilter === "ALL" ? "bg-white text-slate-900 shadow-2xs" : "text-slate-600 hover:text-slate-900"}`}
            onClick={() => setLifecycleFilter("ALL")}
          >
            All Accounts
          </button>
          <button
            type="button"
            className={`rounded-lg px-2.5 py-1.5 transition ${lifecycleFilter === "ACTIVE" ? "bg-white text-emerald-700 shadow-2xs" : "text-slate-600 hover:text-slate-900"}`}
            onClick={() => setLifecycleFilter("ACTIVE")}
          >
            Active ({stats.activeAccounts})
          </button>
          <button
            type="button"
            className={`rounded-lg px-2.5 py-1.5 transition ${lifecycleFilter === "ARCHIVED" ? "bg-white text-slate-800 shadow-2xs" : "text-slate-600 hover:text-slate-900"}`}
            onClick={() => setLifecycleFilter("ARCHIVED")}
          >
            Archived ({stats.archivedAccounts})
          </button>
        </div>
      </div>

      {error ? (
        <div className="flex items-center gap-2 rounded-2xl bg-rose-50 border border-rose-200 p-4 text-sm font-medium text-rose-700">
          <AlertCircle className="h-5 w-5 shrink-0" />
          {error}
        </div>
      ) : null}

      {message ? (
        <div className="flex items-center gap-2 rounded-2xl bg-emerald-50 border border-emerald-200 p-4 text-sm font-medium text-emerald-800">
          <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600" />
          {message}
        </div>
      ) : null}

      {passwordLink ? (
        <PasswordLinkDialog url={passwordLink.url} email={passwordLink.email} onClose={() => setPasswordLink(null)} />
      ) : null}

      {/* Directory Table / Mobile Cards */}
      <div className="overflow-hidden rounded-3xl border border-slate-200/80 bg-white shadow-sm">
        <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3 sm:hidden">
          <span className="text-xs font-bold text-slate-700">Parents ({filtered.length})</span>
          <div className="flex items-center gap-1 bg-slate-100 p-0.5 rounded-lg">
            <button
              type="button"
              onClick={() => setMobileView("cards")}
              className={`p-1.5 rounded-md text-xs font-semibold ${mobileView === "cards" ? "bg-white text-blue-600 shadow-2xs" : "text-slate-500"}`}
              title="Card View"
            >
              <LayoutGrid className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setMobileView("table")}
              className={`p-1.5 rounded-md text-xs font-semibold ${mobileView === "table" ? "bg-white text-blue-600 shadow-2xs" : "text-slate-500"}`}
              title="Table View"
            >
              <List className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Mobile Cards View */}
        {mobileView === "cards" ? (
          <div className="divide-y divide-slate-100 sm:hidden">
            {filtered.map((row) => (
              <div key={row.id} className="p-4 space-y-3">
                <div className="flex items-start justify-between gap-2.5">
                  <div className="flex items-center gap-3 min-w-0">
                    {row.photoUrl ? (
                      <img src={row.photoUrl} alt="" className="h-10 w-10 rounded-full object-cover ring-1 ring-slate-200 shrink-0" />
                    ) : (
                      <Avatar name={row.name} seed={row.publicId} role="PARENT" />
                    )}
                    <div className="min-w-0">
                      <Link to={getProfileUrl(row.id)} className="font-bold text-sm text-slate-900 truncate block hover:text-blue-600">
                        {row.name}
                      </Link>
                      <div className="mt-0.5">
                        <span className="font-mono text-xs text-slate-400">ID: {row.publicId}</span>
                      </div>
                    </div>
                  </div>
                  <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold ${row.portalStatus === "ACTIVE"
                    ? "bg-emerald-50 text-emerald-700"
                    : row.portalStatus === "INVITED"
                      ? "bg-amber-50 text-amber-700"
                      : "bg-slate-100 text-slate-600"
                    }`}>
                    {row.portalStatus}
                  </span>
                </div>

                {/* Branches */}
                {row.schools && row.schools.length > 0 && (
                  <div className="flex flex-wrap gap-1">
                    {row.schools.map((s) => (
                      <span key={s.id} className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700">
                        <Building2 className="h-3 w-3 text-slate-400" />
                        {s.name}
                      </span>
                    ))}
                  </div>
                )}

                <div className="grid grid-cols-2 gap-2 text-xs bg-slate-50/70 p-2.5 rounded-xl border border-slate-100">
                  <div>
                    <span className="text-slate-400 block text-[10px] uppercase font-bold">Contact</span>
                    <span className="font-semibold text-slate-700 truncate block">{row.phone || row.email || "—"}</span>
                  </div>
                  <div>
                    <span className="text-slate-400 block text-[10px] uppercase font-bold">Linked Children</span>
                    <span className="font-semibold text-blue-700">{row.childrenCount} {row.childrenCount === 1 ? "child" : "children"}</span>
                  </div>
                </div>

                <div className="flex items-center justify-between pt-1">
                  <Link
                    to={getProfileUrl(row.id)}
                    className="inline-flex items-center gap-1.5 text-xs font-bold text-blue-600 hover:text-blue-700"
                  >
                    <Eye className="h-3.5 w-3.5" /> View Profile
                  </Link>
                  <div className="flex items-center gap-1.5">
                    {row.portalStatus === "NONE" ? (
                      <button
                        type="button"
                        onClick={() => invite(row)}
                        className="inline-flex items-center gap-1 rounded-lg bg-blue-50 px-2 py-1 text-xs font-semibold text-blue-700 hover:bg-blue-100"
                      >
                        <Send className="h-3 w-3" /> Invite
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setToggleParent(row)}
                        className={`p-1.5 rounded-lg border transition ${row.portalStatus === "ACTIVE" ? "border-amber-200 text-amber-600 hover:bg-amber-50" : "border-emerald-200 text-emerald-600 hover:bg-emerald-50"
                          }`}
                        title={row.portalStatus === "ACTIVE" ? "Deactivate Login" : "Activate Login"}
                      >
                        <ShieldAlert className="h-3.5 w-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setDeleteParent(row);
                        setDeleteScope("SCHOOL_ONLY");
                      }}
                      className="p-1.5 rounded-lg border border-slate-200 text-rose-500 hover:bg-rose-50"
                      title="Delete Parent"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
            {!filtered.length && !loading ? (
              <p className="px-4 py-8 text-center text-xs text-slate-500">No parents match the selected filter criteria.</p>
            ) : null}
          </div>
        ) : null}

        <div className={mobileView === "cards" ? "hidden sm:block" : "block"}>
          <DataTable
            headers={["Parent / Guardian", "Branches", "Contact Information", "Linked Children", "Portal Status", "Account Lifecycle", "Actions"]}
            empty={
              loading
                ? "Loading parents..."
                : filtered.length === 0
                  ? "No parents match the selected filter criteria."
                  : undefined
            }
          >
            {filtered.map((row) => (
              <tr key={row.id} className="border-t border-slate-100 hover:bg-slate-50/70 transition">
                <td className="px-4 py-3 whitespace-nowrap">
                  <div className="flex items-center gap-3">
                    {row.photoUrl ? (
                      <img src={row.photoUrl} alt="" className="h-9 w-9 rounded-full object-cover ring-1 ring-slate-200 shrink-0" />
                    ) : (
                      <Avatar name={row.name} seed={row.publicId} role="PARENT" />
                    )}
                    <div>
                      <Link
                        to={getProfileUrl(row.id)}
                        className="font-semibold text-slate-900 hover:text-blue-600 transition block text-sm"
                      >
                        {row.name}
                      </Link>
                      <div className="mt-0.5">
                        <span className="font-mono text-xs text-slate-400">ID: {row.publicId}</span>
                      </div>
                    </div>
                  </div>
                </td>

                <td className="px-4 py-3 whitespace-nowrap">
                  {row.schools && row.schools.length > 0 ? (
                    <div className="flex flex-wrap gap-1 max-w-[180px]">
                      {row.schools.map((s) => (
                        <span key={s.id} className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700">
                          <Building2 className="h-3 w-3 text-slate-400" />
                          {s.name}
                        </span>
                      ))}
                    </div>
                  ) : (
                    <span className="text-xs text-slate-400">—</span>
                  )}
                </td>

                <td className="px-4 py-3 whitespace-nowrap">
                  <div className="space-y-1">
                    {row.phone ? (
                      <a
                        href={`tel:${row.phone}`}
                        className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 hover:text-blue-600"
                      >
                        <Phone className="h-3.5 w-3.5 text-slate-400" />
                        {row.phone}
                      </a>
                    ) : (
                      <span className="text-xs text-slate-400">—</span>
                    )}
                    {row.email && (
                      <div className="flex items-center gap-1.5 text-xs text-slate-500">
                        <Mail className="h-3.5 w-3.5 text-slate-400" />
                        <a href={`mailto:${row.email}`} className="hover:text-blue-600 truncate max-w-[170px]">
                          {row.email}
                        </a>
                      </div>
                    )}
                  </div>
                </td>

                <td className="px-4 py-3 whitespace-nowrap">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-blue-50 px-2.5 py-1 text-xs font-semibold text-blue-700 border border-blue-200/60">
                    <GraduationCap className="h-3.5 w-3.5 text-blue-600" />
                    {row.childrenCount} {row.childrenCount === 1 ? "Child" : "Children"}
                  </span>
                </td>

                <td className="px-4 py-3 whitespace-nowrap">
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${row.portalStatus === "ACTIVE"
                      ? "bg-emerald-50 text-emerald-700 border border-emerald-200/60"
                      : row.portalStatus === "INVITED"
                        ? "bg-amber-50 text-amber-700 border border-amber-200/60"
                        : "bg-slate-100 text-slate-600 border border-slate-200/60"
                      }`}
                  >
                    <span
                      className={`h-1.5 w-1.5 rounded-full ${row.portalStatus === "ACTIVE"
                        ? "bg-emerald-500 animate-pulse"
                        : row.portalStatus === "INVITED"
                          ? "bg-amber-500"
                          : "bg-slate-400"
                        }`}
                    />
                    {row.portalStatus === "NONE" ? "No account" : row.portalStatus}
                  </span>
                </td>

                <td className="px-4 py-3 whitespace-nowrap">
                  {(row.status ?? "ACTIVE") === "ARCHIVED" ? (
                    <span
                      className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold bg-slate-100 text-slate-700 border border-slate-200/80 cursor-help"
                      title={row.archiveReason ? `Archived: ${row.archiveReason}` : "Archived account with historical read-only access"}
                    >
                      <Archive className="h-3.5 w-3.5 text-slate-500" />
                      Archived
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200/60">
                      <CheckCheck className="h-3.5 w-3.5 text-emerald-600" />
                      Active
                    </span>
                  )}
                </td>

                <td className="px-4 py-3 text-right whitespace-nowrap">
                  <div className="flex items-center justify-end gap-1.5">
                    {row.portalStatus === "NONE" ? (
                      <button
                        type="button"
                        className="inline-flex items-center gap-1.5 rounded-xl bg-blue-50 px-2.5 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-100 transition shadow-2xs"
                        onClick={() => invite(row)}
                        title="Send portal invitation"
                      >
                        <Send className="h-3.5 w-3.5" />
                        Invite
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setToggleParent(row)}
                        className={`p-1.5 rounded-xl border border-slate-200 transition shadow-2xs ${row.portalStatus === "ACTIVE"
                          ? "text-amber-600 hover:bg-amber-50"
                          : "text-emerald-600 hover:bg-emerald-50"
                          }`}
                        title={row.portalStatus === "ACTIVE" ? "Deactivate Parent Portal Login" : "Activate Parent Portal Login"}
                      >
                        <ShieldAlert className="h-3.5 w-3.5" />
                      </button>
                    )}

                    {(row.status ?? "ACTIVE") === "ARCHIVED" ? (
                      <button
                        type="button"
                        onClick={() => setReactivateTarget(row)}
                        className="p-1.5 rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 transition shadow-2xs"
                        title="Reactivate Account (Restore to Active)"
                      >
                        <ArchiveRestore className="h-3.5 w-3.5" />
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => { setArchiveTarget(row); setArchiveReason(""); }}
                        className="p-1.5 rounded-xl border border-slate-200 bg-white text-slate-500 hover:bg-slate-100 hover:text-slate-800 transition shadow-2xs"
                        title="Archive Account (Retain Historical Access)"
                      >
                        <Archive className="h-3.5 w-3.5" />
                      </button>
                    )}

                    <Link
                      to={getProfileUrl(row.id)}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:border-blue-300 hover:text-blue-600 hover:bg-blue-50/50 transition shadow-2xs"
                    >
                      <Eye className="h-3.5 w-3.5" />
                      View
                    </Link>
                    <button
                      type="button"
                      onClick={() => {
                        setDeleteParent(row);
                        setDeleteScope("SCHOOL_ONLY");
                      }}
                      className="p-1.5 rounded-xl border border-slate-200 bg-white text-rose-500 hover:bg-rose-50 hover:text-rose-700 hover:border-rose-200 transition shadow-2xs"
                      title="Delete Parent"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </DataTable>
        </div>
      </div>

      {/* Add Parent Modal */}
      {showAdd ? (
        <div className="fixed inset-0 z-50 grid place-items-center bg-slate-900/60 backdrop-blur-sm p-4 overflow-y-auto" onClick={() => setShowAdd(false)}>
          <form
            className="w-full max-w-lg rounded-3xl bg-white p-7 shadow-2xl border border-slate-100 animate-in fade-in zoom-in-95 duration-150"
            onSubmit={createParent}
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <div className="inline-flex items-center gap-1.5 rounded-full bg-blue-50 px-2.5 py-1 text-xs font-semibold text-blue-700">
                  <UserPlus className="h-3.5 w-3.5" />
                  New Registration
                </div>
                <h3 className="mt-2 text-xl font-bold text-slate-900">Add New Parent / Guardian</h3>
                <p className="mt-1 text-xs text-slate-500">
                  Enter parent profile credentials. A portal invite can be dispatched immediately or after creation.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowAdd(false)}
                className="rounded-xl p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-6 grid gap-4 md:grid-cols-2">
              <label className="text-xs font-semibold text-slate-700">
                First name *
                <input
                  className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-100"
                  placeholder="e.g. Jama"
                  value={form.firstName}
                  onChange={(event) => setForm({ ...form, firstName: event.target.value })}
                  required
                />
              </label>
              <label className="text-xs font-semibold text-slate-700">
                Last name *
                <input
                  className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-100"
                  placeholder="e.g. Warsame"
                  value={form.lastName}
                  onChange={(event) => setForm({ ...form, lastName: event.target.value })}
                  required
                />
              </label>
              <label className="text-xs font-semibold text-slate-700">
                Phone Number (optional)
                <input
                  className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-100"
                  placeholder="e.g. +252 61..."
                  value={form.phone}
                  onChange={(event) => setForm({ ...form, phone: event.target.value })}
                />
              </label>
              <label className="text-xs font-semibold text-slate-700">
                Email Address
                <input
                  className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-100"
                  type="email"
                  placeholder="parent@example.com"
                  value={form.email}
                  onChange={(event) => setForm({ ...form, email: event.target.value })}
                />
              </label>
              <label className="text-xs font-semibold text-slate-700">
                Date of Birth (optional)
                <input
                  className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-100"
                  type="date"
                  value={form.dateOfBirth}
                  onChange={(event) => setForm({ ...form, dateOfBirth: event.target.value })}
                />
              </label>
              <label className="text-xs font-semibold text-slate-700">
                NIRA National ID (optional)
                <input
                  className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-100"
                  placeholder="National ID #"
                  value={form.nationalId}
                  onChange={(event) => setForm({ ...form, nationalId: event.target.value })}
                />
              </label>
              {isSuperAdmin && branches.length > 0 && (
                <label className="text-xs font-semibold text-slate-700 md:col-span-2">
                  Primary School / Campus (optional)
                  <select
                    className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-100"
                    value={form.schoolId}
                    onChange={(event) => setForm({ ...form, schoolId: event.target.value })}
                  >
                    <option value="">Default School / Primary Campus</option>
                    {branches.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </div>

            <div className="mt-8 flex items-center justify-end gap-3 border-t border-slate-100 pt-5">
              <button
                type="button"
                className="rounded-xl border border-slate-200 px-5 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 transition"
                onClick={() => setShowAdd(false)}
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-lg shadow-blue-500/20 hover:from-blue-500 hover:to-indigo-500 disabled:opacity-60 transition"
              >
                {saving ? "Saving Record..." : "Create Parent"}
              </button>
            </div>
          </form>
        </div>
      ) : null}
      {/* Toggle Parent Status ConfirmModal */}
      <ConfirmModal
        isOpen={Boolean(toggleParent)}
        onClose={() => setToggleParent(null)}
        onConfirm={handleConfirmToggle}
        title={toggleParent?.portalStatus === "ACTIVE" ? "Deactivate Parent Portal" : "Activate Parent Portal"}
        targetName={toggleParent?.name}
        targetType="Parent Portal Account"
        description={
          toggleParent?.portalStatus === "ACTIVE"
            ? `Are you sure you want to deactivate ${toggleParent?.name}'s parent portal account? The parent will not be able to log in until reactivated.`
            : `Are you sure you want to activate ${toggleParent?.name}'s parent portal account?`
        }
        confirmText={toggleParent?.portalStatus === "ACTIVE" ? "Deactivate Account" : "Activate"}
        cancelText="Cancel"
        isDestructive={toggleParent?.portalStatus === "ACTIVE"}
      />

      {/* Delete Parent ConfirmModal */}
      <ConfirmModal
        isOpen={Boolean(deleteParent)}
        onClose={() => setDeleteParent(null)}
        onConfirm={handleConfirmDelete}
        title="Delete Parent"
        targetName={deleteParent?.name}
        targetType="Parent"
        description={`Are you sure you want to delete parent (${deleteParent?.name})? This action cannot be undone.`}
        confirmText="Yes, Delete Parent"
        cancelText="Cancel"
        isDestructive={true}
        requireKeyword="DELETE"
        showMultiSchoolScope={isSuperAdmin}
        scope={deleteScope}
        onScopeChange={setDeleteScope}
      />

      {/* Link Existing Parent from Global Registry Modal */}
      {showLinkModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs animate-in fade-in duration-150">
          <div className="relative w-full max-w-2xl rounded-3xl border border-slate-100 bg-white p-6 shadow-2xl">
            <button
              type="button"
              onClick={() => {
                setShowLinkModal(false);
                setSelectedRegistryParent(null);
                setSelectedStudent(null);
              }}
              className="absolute right-5 top-5 rounded-xl p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-600 transition"
            >
              <X className="h-5 w-5" />
            </button>

            <div className="flex items-center gap-3">
              <span className="grid h-12 w-12 place-items-center rounded-2xl bg-blue-50 text-blue-600 shadow-sm">
                <UserPlus className="h-6 w-6" />
              </span>
              <div>
                <h3 className="text-lg font-bold text-slate-900">Link Existing Parent / Guardian</h3>
                <p className="text-xs text-slate-500">
                  Search active parents across the EMP global registry and associate them with a student in your school.
                </p>
              </div>
            </div>

            {!selectedRegistryParent ? (
              <div className="mt-5 space-y-4">
                <div className="relative">
                  <Search className="absolute left-3.5 top-3.5 h-4 w-4 text-slate-400" />
                  <input
                    type="text"
                    value={registryQuery}
                    onChange={(e) => setRegistryQuery(e.target.value)}
                    placeholder="Search by phone number, name, national ID, or Parent ID (e.g. PAR-00001)..."
                    className="w-full rounded-2xl border border-slate-200 bg-slate-50/50 py-3 pl-10 pr-4 text-sm text-slate-900 outline-none transition focus:border-blue-500 focus:bg-white focus:ring-2 focus:ring-blue-500/20"
                    autoFocus
                  />
                  {registrySearching && (
                    <span className="absolute right-3.5 top-3.5 text-xs font-semibold text-blue-600 animate-pulse">
                      Searching...
                    </span>
                  )}
                </div>

                <div className="max-h-72 space-y-2.5 overflow-y-auto pr-1">
                  {registryResults.length > 0 ? (
                    registryResults.map((parent) => (
                      <div
                        key={parent.id}
                        className="flex items-center justify-between rounded-2xl border border-slate-200/90 bg-white p-3.5 shadow-sm transition hover:border-blue-300 hover:bg-blue-50/20"
                      >
                        <div className="flex items-center gap-3">
                          <div className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-slate-100 font-bold text-slate-700 text-sm">
                            {parent.firstName.slice(0, 1)}{parent.lastName.slice(0, 1)}
                          </div>
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="font-bold text-slate-900">{parent.fullName}</span>
                              <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-semibold text-slate-600">
                                {parent.publicId}
                              </span>
                            </div>
                            <div className="mt-0.5 text-xs text-slate-500">
                              {parent.phone} {parent.email ? `· ${parent.email}` : ""} {parent.nationalId ? `· National ID: ${parent.nationalId}` : ""}
                            </div>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => {
                            setSelectedRegistryParent(parent);
                            setStudentSearchQuery("");
                            setStudentSearchResults([]);
                            setSelectedStudent(null);
                          }}
                          className="rounded-xl bg-blue-600 px-3.5 py-1.5 text-xs font-semibold text-white shadow-sm hover:bg-blue-700 transition"
                        >
                          Select & Link
                        </button>
                      </div>
                    ))
                  ) : registryQuery.trim().length >= 2 && !registrySearching ? (
                    <div className="rounded-2xl border border-slate-200/70 bg-slate-50 p-6 text-center text-sm text-slate-500">
                      No active parents found matching &quot;{registryQuery}&quot;. Only parents with Global Status = ACTIVE appear in search.
                    </div>
                  ) : (
                    <div className="rounded-2xl border border-dashed border-slate-200 p-6 text-center text-xs text-slate-400">
                      Type at least 2 characters to search the EMP Global Parent Registry.
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <div className="mt-5 space-y-4">
                {/* Selected Parent Card */}
                <div className="flex items-center justify-between rounded-2xl border border-blue-200 bg-blue-50/50 p-4">
                  <div>
                    <div className="font-bold text-slate-900">{selectedRegistryParent.fullName}</div>
                    <div className="text-xs text-slate-500 font-mono">
                      {selectedRegistryParent.publicId} · {selectedRegistryParent.phone}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedRegistryParent(null);
                      setSelectedStudent(null);
                    }}
                    className="text-xs font-semibold text-blue-700 hover:underline"
                  >
                    Change Parent
                  </button>
                </div>

                {/* Link to Student selector */}
                <div className="rounded-2xl border border-slate-200 bg-slate-50/50 p-4 space-y-3">
                  <div className="text-xs font-bold uppercase tracking-wider text-slate-500">
                    Select Student to Link
                  </div>

                  {!selectedStudent ? (
                    <div className="space-y-2">
                      <div className="relative">
                        <Search className="absolute left-3 top-3 h-3.5 w-3.5 text-slate-400" />
                        <input
                          type="text"
                          value={studentSearchQuery}
                          onChange={(e) => setStudentSearchQuery(e.target.value)}
                          placeholder="Search enrolled student by name or permanent ID..."
                          className="w-full rounded-xl border border-slate-200 bg-white py-2 pl-8 pr-3 text-xs text-slate-800 outline-none focus:border-blue-500"
                        />
                      </div>

                      <div className="max-h-40 overflow-y-auto space-y-1">
                        {studentSearchResults.map((st) => (
                          <div
                            key={st.id}
                            onClick={() => setSelectedStudent(st)}
                            className="flex cursor-pointer items-center justify-between rounded-xl border border-slate-200 bg-white p-2.5 hover:border-blue-400 hover:bg-blue-50/40 transition"
                          >
                            <span className="text-xs font-bold text-slate-900">{st.name}</span>
                            <span className="font-mono text-[11px] text-slate-500">{st.permanentId}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50/60 p-3">
                      <div>
                        <div className="text-xs font-bold text-emerald-950">{selectedStudent.name}</div>
                        <div className="font-mono text-[11px] text-emerald-700">{selectedStudent.permanentId}</div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setSelectedStudent(null)}
                        className="text-xs font-semibold text-emerald-700 hover:underline"
                      >
                        Change Student
                      </button>
                    </div>
                  )}

                  <div className="pt-2">
                    <label className="text-xs font-semibold text-slate-700">
                      Relationship *
                      <select
                        value={linkRelationship}
                        onChange={(e) => setLinkRelationship(e.target.value)}
                        className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-800 focus:border-blue-500 focus:outline-none"
                      >
                        <option value="Father">Father</option>
                        <option value="Mother">Mother</option>
                        <option value="Guardian">Guardian</option>
                        <option value="Uncle">Uncle</option>
                        <option value="Aunt">Aunt</option>
                        <option value="Brother">Brother</option>
                        <option value="Sister">Sister</option>
                        <option value="Other">Other</option>
                      </select>
                    </label>
                  </div>
                </div>

                <div className="flex items-center justify-end gap-2.5 pt-2">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedRegistryParent(null);
                      setSelectedStudent(null);
                    }}
                    className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition"
                  >
                    Back
                  </button>
                  <button
                    type="button"
                    disabled={!selectedStudent || linkSubmitting}
                    onClick={handleLinkParentToStudent}
                    className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-5 py-2 text-xs font-semibold text-white shadow-sm hover:bg-blue-700 transition disabled:opacity-50"
                  >
                    <UserPlus className="h-4 w-4" />
                    {linkSubmitting ? "Linking..." : "Link Parent to Student"}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

type ParentProfile = {
  id: string;
  publicId: string;
  firstName: string;
  lastName: string;
  name: string;
  phone: string;
  email: string | null;
  nationalId: string | null;
  dateOfBirth?: string | null;
  photoUrl?: string | null;
  portalStatus: string;
  status?: "ACTIVE" | "ARCHIVED";
  archivedAt?: string | null;
  archiveReason?: string | null;
  createdAt: string;
  childrenCount: number;
  activeChildrenCount?: number;
  alumniChildrenCount?: number;
  schools?: Array<{ id: string; name: string; code?: string }>;
  finances: { invoiced: number; paid: number; balance: number };
  feeBreakdown?: Array<{
    id: string;
    studentId: string;
    studentName: string;
    title: string;
    type: string;
    amount: number;
    paidAmount: number;
    balance: number;
    status: string;
    year: string;
    school: string;
  }>;
  children: Array<{
    id: string;
    permanentId: string;
    name: string;
    photoUrl?: string | null;
    gender: string;
    status: string;
    isAlumni?: boolean;
    relationship: string;
    relationshipStatus?: "ACTIVE" | "ARCHIVED" | "INACTIVE";
    school: string;
    schoolId?: string;
    year: string;
    level: string;
    section: string;
    rollNumber: number;
    invoiced: number;
    paid: number;
    balance: number;
  }>;
};

export function SchoolParentProfilePage() {
  const { parentId } = useParams();
  const navigate = useNavigate();
  const [profile, setProfile] = useState<ParentProfile | null>(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [passwordLink, setPasswordLink] = useState<{ url: string; email?: string } | null>(null);
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [childrenTab, setChildrenTab] = useState<"ALL" | "ACTIVE" | "ALUMNI">("ALL");
  const [branches, setBranches] = useState<Array<{ id: string; name: string; code?: string }>>([]);
  const [form, setForm] = useState({ firstName: "", lastName: "", phone: "", email: "", nationalId: "", dateOfBirth: "", status: "ACTIVE" });
  const [childQuery, setChildQuery] = useState("");
  const [childSearching, setChildSearching] = useState(false);
  const [childHits, setChildHits] = useState<Array<{ id: string; permanentId: string; name: string; school: string; level: string; section: string; status: string; photoUrl?: string | null }>>([]);
  const [childRelationship, setChildRelationship] = useState("GUARDIAN");
  const [showLinkBox, setShowLinkBox] = useState(false);
  const [isEditMode, setIsEditMode] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [toggleOpen, setToggleOpen] = useState(false);
  const [unlinkTarget, setUnlinkTarget] = useState<{ id: string; name: string } | null>(null);
  const [selectedFeeYear, setSelectedFeeYear] = useState<string>("ALL");
  const [deleteScope, setDeleteScope] = useState<"SCHOOL_ONLY" | "ALL_ORGANIZATION">("SCHOOL_ONLY");
  const [archiveModalOpen, setArchiveModalOpen] = useState(false);
  const [archiveReason, setArchiveReason] = useState("");
  const [archiving, setArchiving] = useState(false);
  const [reactivating, setReactivating] = useState(false);
  const [isSuperAdmin, setIsSuperAdmin] = useState(false);

  const activeKids = useMemo(() => profile?.children.filter((c) => c.status === "ACTIVE" && !c.isAlumni) || [], [profile]);
  const alumniKids = useMemo(() => profile?.children.filter((c) => c.status === "ALUMNI" || c.isAlumni) || [], [profile]);
  const displayedKids = useMemo(() => {
    if (!profile) return [];
    if (childrenTab === "ACTIVE") return activeKids;
    if (childrenTab === "ALUMNI") return alumniKids;
    return profile.children;
  }, [profile, childrenTab, activeKids, alumniKids]);

  const feeYears = useMemo(() => {
    if (!profile?.feeBreakdown) return [];
    const set = new Set<string>();
    for (const fee of profile.feeBreakdown) {
      if (fee.year) set.add(fee.year);
    }
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [profile?.feeBreakdown]);

  const filteredFees = useMemo(() => {
    if (!profile?.feeBreakdown) return [];
    if (selectedFeeYear === "ALL") return profile.feeBreakdown;
    return profile.feeBreakdown.filter((fee) => (fee.year || "—") === selectedFeeYear);
  }, [profile?.feeBreakdown, selectedFeeYear]);

  const filteredFeeTotals = useMemo(() => {
    return filteredFees.reduce(
      (acc, fee) => {
        acc.invoiced += fee.amount || 0;
        acc.paid += fee.paidAmount || 0;
        acc.balance += fee.balance || 0;
        return acc;
      },
      { invoiced: 0, paid: 0, balance: 0 }
    );
  }, [filteredFees]);

  useEffect(() => {
    api<SessionUser>("/api/v1/auth/me")
      .then((u) => setIsSuperAdmin(u.role === "SUPER_ADMIN" || Boolean(u.actingFromSuperAdmin)))
      .catch(() => { });
    api<Array<{ id: string; name: string; code?: string }>>("/api/v1/schools")
      .then((b) => setBranches(b || []))
      .catch(() => { });
  }, []);

  async function handleArchiveProfile() {
    if (!profile) return;
    setArchiving(true);
    setError("");
    try {
      await api(`/api/v1/parents/${profile.id}/archive`, {
        method: "POST",
        body: JSON.stringify({ reason: archiveReason.trim() || "Manual admin archive" }),
      });
      setMessage("Parent account archived. Historical records remain accessible in read-only mode.");
      setArchiveModalOpen(false);
      setArchiveReason("");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error archiving parent account");
    } finally {
      setArchiving(false);
    }
  }

  async function handleReactivateProfile() {
    if (!profile) return;
    setReactivating(true);
    setError("");
    try {
      await api(`/api/v1/parents/${profile.id}/reactivate`, { method: "POST" });
      setMessage("Parent account restored to Active status.");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error reactivating parent account");
    } finally {
      setReactivating(false);
    }
  }

  async function handleConfirmDelete() {
    if (!profile) return;
    setError("");
    try {
      await api(`/api/v1/parents/${profile.id}`, {
        method: "DELETE",
        body: JSON.stringify({ scope: deleteScope }),
      });
      navigate(window.location.pathname.startsWith("/superadmin") ? "/superadmin/parents" : "/school/parents");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not delete parent.");
    }
  }

  async function handleConfirmToggle() {
    if (!profile) return;
    setError("");
    try {
      await api(`/api/v1/parents/${profile.id}/toggle-status`, { method: "POST" });
      setMessage(`Parent portal account updated.`);
      setToggleOpen(false);
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not toggle parent status.");
    }
  }

  async function handleConfirmUnlink() {
    if (!profile || !unlinkTarget) return;
    setError("");
    try {
      await api(`/api/v1/students/${unlinkTarget.id}/guardians/${profile.id}`, { method: "DELETE" });
      setMessage(`Unlinked ${unlinkTarget.name}.`);
      setUnlinkTarget(null);
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not unlink student.");
    }
  }

  async function load() {
    if (!parentId) return;
    const data = await api<ParentProfile>(`/api/v1/parents/${parentId}`);
    setProfile(data);
    setForm({
      firstName: data.firstName,
      lastName: data.lastName,
      phone: data.phone,
      email: data.email ?? "",
      nationalId: data.nationalId ?? "",
      dateOfBirth: data.dateOfBirth ? String(data.dateOfBirth).slice(0, 10) : "",
      status: data.status ?? "ACTIVE",
    });
  }

  useEffect(() => {
    load().catch((caught: unknown) => setError(caught instanceof Error ? caught.message : "Could not load parent."));
  }, [parentId]);

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      await api(`/api/v1/parents/${parentId}`, { method: "PATCH", body: JSON.stringify(form) });
      setEditing(false);
      setMessage("Parent details successfully updated.");
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not update parent.");
    } finally {
      setSaving(false);
    }
  }

  async function handleSearchChild() {
    if (!childQuery.trim()) return;
    setChildSearching(true);
    try {
      const hits = await api<typeof childHits>(`/api/v1/student-search?q=${encodeURIComponent(childQuery)}`);
      setChildHits(hits);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Error searching students.");
    } finally {
      setChildSearching(false);
    }
  }

  useEffect(() => {
    if (!childQuery.trim() || childQuery.trim().length < 2) {
      setChildHits([]);
      return;
    }
    const timer = setTimeout(() => {
      setChildSearching(true);
      api<typeof childHits>(`/api/v1/student-search?q=${encodeURIComponent(childQuery)}`)
        .then((hits) => setChildHits(hits))
        .catch(() => setChildHits([]))
        .finally(() => setChildSearching(false));
    }, 250);
    return () => clearTimeout(timer);
  }, [childQuery]);

  if (error && !profile) {
    return (
      <div className="flex items-center gap-3 rounded-2xl bg-rose-50 border border-rose-200 p-6 text-rose-700">
        <AlertCircle className="h-6 w-6 shrink-0" />
        <div>
          <h3 className="font-bold">Error loading parent</h3>
          <p className="text-sm">{error}</p>
          <Link to={window.location.pathname.startsWith("/superadmin") ? "/superadmin/parents" : "/school/parents"} className="mt-3 inline-flex items-center gap-1.5 text-xs font-semibold text-rose-800 underline">
            ← Return to Parents
          </Link>
        </div>
      </div>
    );
  }

  if (!profile) {
    return (
      <div className="flex h-64 items-center justify-center">
        <div className="flex items-center gap-3 text-slate-500 font-medium">
          <RefreshCw className="h-5 w-5 animate-spin text-blue-600" />
          Loading parent profile...
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Top Breadcrumb & Action bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          to={window.location.pathname.startsWith("/superadmin") ? "/superadmin/parents" : "/school/parents"}
          className="inline-flex items-center gap-1.5 rounded-xl bg-white border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-2xs hover:border-blue-300 hover:text-blue-600 transition"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Back to Parents Directory
        </Link>

        <div className="flex items-center gap-2">
          <button
            type="button"
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-2xs hover:bg-slate-50 transition cursor-pointer"
            onClick={() => setEditing(true)}
          >
            <Pencil className="h-3.5 w-3.5" /> Edit Details
          </button>

          <button
            type="button"
            className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white shadow-2xs hover:bg-blue-500 transition cursor-pointer"
            onClick={() => {
              setError("");
              const hasPortal = profile.portalStatus !== "NONE";
              const path = hasPortal
                ? api<{ setPasswordPath: string }>(`/api/v1/parents/${profile.id}/access`, { method: "POST" })
                : api<{ setPasswordPath: string }>(`/api/v1/guardians/${profile.id}/invite`, {
                  method: "POST",
                  body: JSON.stringify({ email: profile.email || window.prompt("Parent email for portal invite:") || "" }),
                });
              path
                .then((result) => {
                  setPasswordLink({ url: passwordLinkUrl(result.setPasswordPath), email: profile.email || undefined });
                  return load();
                })
                .catch((caught: unknown) => setError(caught instanceof Error ? caught.message : "Could not update login access."));
            }}
          >
            <KeyRound className="h-3.5 w-3.5" />
            {profile.portalStatus === "NONE" ? "Invite to Portal" : "Reset Portal Password"}
          </button>
        </div>
      </div>

      {/* Pure White Profile Hero Card */}
      <div className="rounded-2xl border border-slate-200/90 bg-white p-4 sm:p-5 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-4 sm:gap-6">
          <div className="flex flex-wrap items-center gap-4 sm:gap-5">
            {/* Avatar Circle with Camera Upload Overlay and Portal Dot */}
            <div className="relative group shrink-0">
              {profile.photoUrl ? (
                <img
                  src={profile.photoUrl}
                  alt=""
                  className="h-16 w-16 sm:h-20 sm:w-20 rounded-full object-cover ring-2 ring-slate-100 shadow-sm"
                />
              ) : (
                <div className="h-16 w-16 sm:h-20 sm:w-20 rounded-full overflow-hidden shadow-sm border-2 border-slate-200">
                  <RoleAvatarIcon role="PARENT" className="h-full w-full" />
                </div>
              )}
              <label
                className="absolute inset-0 flex flex-col items-center justify-center rounded-full bg-slate-900/60 opacity-0 group-hover:opacity-100 transition cursor-pointer text-white text-[10px] font-semibold"
                title="Click to update photo"
              >
                <Camera className="h-4 w-4 mb-0.5" />
                <span>Upload</span>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="hidden"
                  disabled={uploadingPhoto}
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    setError("");
                    setMessage("");
                    const formData = new FormData();
                    formData.append("file", file);
                    setUploadingPhoto(true);
                    try {
                      const res = await fetch(`/api/v1/parents/${profile.id}/photo`, {
                        method: "POST",
                        body: formData,
                        credentials: "include",
                      });
                      const data = await res.json().catch(() => ({}));
                      if (!res.ok) {
                        throw new Error(data.message || "Failed to upload parent photo.");
                      }
                      setProfile((prev) => (prev ? { ...prev, photoUrl: data.photoUrl } : prev));
                      setMessage("Parent photo updated successfully.");
                    } catch (err) {
                      setError(err instanceof Error ? err.message : "Error uploading photo.");
                    } finally {
                      setUploadingPhoto(false);
                      e.target.value = "";
                    }
                  }}
                />
              </label>
              <span
                className={`absolute bottom-0 right-0 h-4 w-4 rounded-full ring-2 ring-white ${profile.portalStatus === "ACTIVE"
                  ? "bg-emerald-500"
                  : profile.portalStatus === "INVITED"
                    ? "bg-amber-500"
                    : "bg-slate-300"
                  }`}
                title={`Portal: ${profile.portalStatus}`}
              />
            </div>

            {/* Profile Info */}
            <div>
              {/* Badges Row */}
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-full bg-blue-50 px-3 py-0.5 font-mono text-xs font-semibold text-blue-600">
                  {profile.publicId}
                </span>

                {/* Account Lifecycle Status */}
                {(profile.status ?? "ACTIVE") === "ARCHIVED" ? (
                  <span
                    className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold bg-slate-100 text-slate-700 border border-slate-200"
                    title={profile.archiveReason ? `Reason: ${profile.archiveReason}` : "Archived account with historical read-only access"}
                  >
                    <Archive className="h-3.5 w-3.5 text-slate-500" />
                    Archived (Alumni Parent)
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                    <CheckCheck className="h-3.5 w-3.5 text-emerald-600" />
                    Active Account
                  </span>
                )}

                <span
                  className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold ${profile.portalStatus === "ACTIVE"
                    ? "bg-emerald-50 text-emerald-700"
                    : profile.portalStatus === "INVITED"
                      ? "bg-amber-50 text-amber-700"
                      : "bg-slate-100 text-slate-600"
                    }`}
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${profile.portalStatus === "ACTIVE"
                      ? "bg-emerald-500"
                      : profile.portalStatus === "INVITED"
                        ? "bg-amber-500"
                        : "bg-slate-400"
                      }`}
                  />
                  {profile.portalStatus === "ACTIVE" ? "Portal Active" : profile.portalStatus === "INVITED" ? "Portal Invited" : "No Portal Access"}
                </span>

                <span className="rounded-full bg-blue-50 px-2.5 py-0.5 text-xs font-semibold text-blue-600">
                  {profile.childrenCount} {profile.childrenCount === 1 ? "Child Linked" : "Children Linked"}
                </span>

                {/* Prominent NIRA Badge */}
                {profile.nationalId ? (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-blue-50 border border-blue-200/90 px-3 py-0.5 text-xs font-semibold text-blue-700">
                    <IdCard className="h-3.5 w-3.5 text-blue-600" />
                    NIRA: <span className="font-mono">{profile.nationalId}</span>
                    <span className="text-[10px] text-blue-500 font-medium">(Optional ID)</span>
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 border border-slate-200 px-3 py-0.5 text-xs font-medium text-slate-500">
                    <IdCard className="h-3.5 w-3.5 text-slate-400" />
                    NIRA: Not Provided (Optional)
                  </span>
                )}
              </div>

              {/* Parent Name */}
              <h2 className="mt-1 text-2xl sm:text-3xl font-black tracking-tight text-slate-900">
                {profile.name}
              </h2>

              {/* Subtitle with vertical dividers */}
              <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500 font-medium">
                {profile.phone ? (
                  <span className="inline-flex items-center gap-1.5">
                    <Phone className="h-3.5 w-3.5 text-slate-400" />
                    {profile.phone}
                  </span>
                ) : null}

                {profile.phone && profile.email ? <span className="text-slate-300">|</span> : null}

                {profile.email ? (
                  <span className="inline-flex items-center gap-1.5">
                    <Mail className="h-3.5 w-3.5 text-slate-400" />
                    {profile.email}
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 text-slate-400">
                    <Mail className="h-3.5 w-3.5 text-slate-300" />
                    No email yet
                  </span>
                )}

                <span className="text-slate-300">|</span>
                <span className="inline-flex items-center gap-1.5">
                  <CalendarCheck2 className="h-3.5 w-3.5 text-slate-400" />
                  Joined {new Date(profile.createdAt).toLocaleDateString()}
                </span>
              </div>

              {/* Enrolled Campuses / Branches */}
              {profile.schools && profile.schools.length > 0 && (
                <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                  <span className="text-xs font-semibold text-slate-500 flex items-center gap-1">
                    <Building2 className="h-3.5 w-3.5 text-slate-400" />
                    Branche:
                  </span>
                  {profile.schools.map((school) => (
                    <span key={school.id} className="inline-flex items-center gap-1 rounded-md bg-slate-100 border border-slate-200/60 px-2 py-0.5 text-xs font-medium text-slate-700">
                      {school.name}
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Action Buttons */}
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 shadow-sm transition"
              onClick={() => setEditing(true)}
            >
              <Pencil className="h-3.5 w-3.5 text-slate-500" />
              Edit Profile
            </button>

            <button
              type="button"
              className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-blue-500 transition"
              onClick={() => {
                setError("");
                const hasPortal = profile.portalStatus !== "NONE";
                const path = hasPortal
                  ? api<{ setPasswordPath: string }>(`/api/v1/parents/${profile.id}/access`, { method: "POST" })
                  : api<{ setPasswordPath: string }>(`/api/v1/guardians/${profile.id}/invite`, {
                    method: "POST",
                    body: JSON.stringify({ email: profile.email || window.prompt("Parent email for portal invite:") || "" }),
                  });
                path
                  .then((result) => {
                    setPasswordLink({ url: passwordLinkUrl(result.setPasswordPath), email: profile.email || undefined });
                    return load();
                  })
                  .catch((caught: unknown) => setError(caught instanceof Error ? caught.message : "Could not update login access."));
              }}
            >
              <KeyRound className="h-3.5 w-3.5" />
              {profile.portalStatus === "NONE" ? "Grant Portal Access" : "Reset Portal Password"}
            </button>

            {/* Lifecycle Archive / Reactivate Action */}
            {(profile.status ?? "ACTIVE") === "ARCHIVED" ? (
              <button
                type="button"
                disabled={reactivating}
                className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-emerald-500 disabled:opacity-50 transition"
                onClick={handleReactivateProfile}
              >
                <ArchiveRestore className="h-3.5 w-3.5" />
                {reactivating ? "Restoring..." : "Reactivate Account"}
              </button>
            ) : (
              <button
                type="button"
                className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 shadow-sm transition"
                onClick={() => { setArchiveReason(""); setArchiveModalOpen(true); }}
                title="Archive Account (Move to Read-Only Historical Status)"
              >
                <Archive className="h-3.5 w-3.5 text-slate-500" />
                Archive Account
              </button>
            )}

            {/* Deactivate / Activate Parent Portal Account */}
            {profile.portalStatus !== "NONE" && (
              <button
                type="button"
                onClick={() => setToggleOpen(true)}
                className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold shadow-sm transition ${profile.portalStatus === "ACTIVE"
                  ? "border border-amber-200 bg-amber-50 text-amber-700 hover:bg-amber-100"
                  : "border border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                  }`}
                title={profile.portalStatus === "ACTIVE" ? "Deactivate Parent Portal" : "Activate Parent Portal"}
              >
                <ShieldAlert className="h-3.5 w-3.5" />
                {profile.portalStatus === "ACTIVE" ? "Deactivate Account" : "Activate Account"}
              </button>
            )}

            {/* Delete Parent Button */}
            <button
              type="button"
              onClick={() => {
                setDeleteScope("SCHOOL_ONLY");
                setDeleteOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2 text-xs font-semibold text-rose-700 shadow-sm hover:bg-rose-100 transition"
              title="Permanently Delete Parent"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Delete
            </button>
          </div>
        </div>
      </div>

      {/* Prominent Lifecycle Status Banner if Archived */}
      {(profile.status ?? "ACTIVE") === "ARCHIVED" && (
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 rounded-3xl border border-slate-200 bg-slate-50/95 p-5 text-slate-800 shadow-sm">
          <div className="flex items-start gap-3.5">
            <div className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-slate-200 text-slate-700 mt-0.5">
              <Archive className="h-5 w-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h4 className="text-sm font-bold text-slate-900">Archived Parent Account (Alumni / Inactive)</h4>
                {profile.archivedAt && (
                  <span className="text-[11px] font-mono px-2 py-0.5 rounded-md bg-slate-200 text-slate-700">
                    Archived {new Date(profile.archivedAt).toLocaleDateString()}
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-600 mt-1">
                Reason: <span className="font-semibold text-slate-800">{profile.archiveReason || "All linked children graduated or transferred out."}</span>
              </p>
              <p className="text-[11px] text-slate-500 mt-1 leading-relaxed">
                Security Guarantee: The parent can still log in to their Parent Portal anytime to view historical examination results, graduation transcripts, certificates, and past attendance records in read-only mode.
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={reactivating}
            onClick={handleReactivateProfile}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-emerald-500 shrink-0 disabled:opacity-50"
          >
            <ArchiveRestore className="h-3.5 w-3.5" />
            Reactivate Account
          </button>
        </div>
      )}

      {/* 4 Compact Responsive Metric Cards */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {/* Linked Children */}
        <div className="flex items-center gap-3 rounded-2xl border border-slate-200/80 bg-white p-3.5 shadow-2xs">
          <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-blue-50 text-blue-600">
            <Users className="h-4.5 w-4.5" />
          </div>
          <div className="min-w-0">
            <p className="text-[11px] font-semibold text-slate-500 truncate">Linked Children</p>
            <p className="text-lg font-black text-slate-900 leading-tight">{profile.childrenCount}</p>
            <p className="text-[10px] text-slate-400 truncate">
              {activeKids.length} Enrolled · {alumniKids.length} Alumni
            </p>
          </div>
        </div>

        {/* Total Invoiced */}
        <div className="flex items-center gap-3 rounded-2xl border border-slate-200/80 bg-white p-3.5 shadow-2xs">
          <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-purple-50 text-purple-600">
            <Receipt className="h-4.5 w-4.5" />
          </div>
          <div className="min-w-0">
            <p className="text-[11px] font-semibold text-slate-500 truncate">Total Invoiced</p>
            <p className="text-lg font-black text-slate-900 leading-tight">${profile.finances.invoiced.toLocaleString()}</p>
            <p className="text-[10px] text-slate-400 truncate">All academic terms</p>
          </div>
        </div>

        {/* Total Paid */}
        <div className="flex items-center gap-3 rounded-2xl border border-slate-200/80 bg-white p-3.5 shadow-2xs">
          <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-emerald-50 text-emerald-600">
            <BadgeCheck className="h-4.5 w-4.5" />
          </div>
          <div className="min-w-0">
            <p className="text-[11px] font-semibold text-slate-500 truncate">Total Paid</p>
            <p className="text-lg font-black text-slate-900 leading-tight">${profile.finances.paid.toLocaleString()}</p>
            <p className="text-[10px] text-emerald-600 font-semibold truncate">Settled fees</p>
          </div>
        </div>

        {/* Outstanding Balance */}
        <div className="flex items-center gap-3 rounded-2xl border border-slate-200/80 bg-white p-3.5 shadow-2xs">
          <div
            className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl ${profile.finances.balance > 0 ? "bg-rose-50 text-rose-500" : "bg-emerald-50 text-emerald-600"
              }`}
          >
            <Wallet className="h-4.5 w-4.5" />
          </div>
          <div className="min-w-0">
            <p className="text-[11px] font-semibold text-slate-500 truncate">Fee Balance</p>
            <p
              className={`text-lg font-black leading-tight ${profile.finances.balance > 0 ? "text-rose-600" : "text-slate-900"
                }`}
            >
              ${profile.finances.balance.toLocaleString()}
            </p>
            <p
              className={`text-[10px] truncate ${profile.finances.balance > 0 ? "text-rose-500 font-semibold" : "text-slate-400"
                }`}
            >
              {profile.finances.balance > 0 ? "Pending collection" : "Fully settled"}
            </p>
          </div>
        </div>
      </div>

      {message ? (
        <div className="flex items-center justify-between gap-2 rounded-2xl bg-emerald-50 border border-emerald-200 p-3 sm:p-3.5 text-xs sm:text-sm font-medium text-emerald-800 shadow-2xs animate-in fade-in">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
            <span>{message}</span>
          </div>
          <button type="button" onClick={() => setMessage("")} className="text-emerald-600 hover:text-emerald-800 p-1">
            <X className="h-4 w-4" />
          </button>
        </div>
      ) : null}

      {passwordLink ? (
        <PasswordLinkDialog url={passwordLink.url} email={passwordLink.email} onClose={() => setPasswordLink(null)} />
      ) : null}

      {error ? (
        <div className="flex items-center justify-between gap-2 rounded-2xl bg-rose-50 border border-rose-200 p-3 sm:p-3.5 text-xs sm:text-sm font-medium text-rose-700 shadow-2xs animate-in fade-in">
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0 text-rose-600" />
            <span>{error}</span>
          </div>
          <button type="button" onClick={() => setError("")} className="text-rose-500 hover:text-rose-700 p-1">
            <X className="h-4 w-4" />
          </button>
        </div>
      ) : null}

      {/* LINKED CHILDREN SECTION (WITH ACTIVE VS ALUMNI FILTER TABS & CAMPUS DETAILS) */}
      <div className="rounded-2xl border border-slate-200/90 bg-white p-4 sm:p-5 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div className="flex items-center gap-2.5">
            <div className="grid h-8 w-8 place-items-center rounded-xl bg-blue-50 text-blue-600">
              <GraduationCap className="h-4 w-4" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-base font-bold text-slate-950">
                  Linked Children & Students
                </h3>
                <span className="rounded-full bg-blue-100/80 px-2.5 py-0.5 text-xs font-bold text-blue-800">
                  {profile.childrenCount} {profile.childrenCount === 1 ? "Student" : "Students"}
                </span>
              </div>

            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Filter Tabs: All, Currently Enrolled, Graduated Alumni */}
            <div className="flex items-center rounded-xl bg-slate-100 p-1 text-xs font-semibold">
              <button
                type="button"
                className={`rounded-lg px-2.5 py-1 transition ${childrenTab === "ALL" ? "bg-white text-slate-900 shadow-2xs" : "text-slate-600 hover:text-slate-900"}`}
                onClick={() => setChildrenTab("ALL")}
              >
                All ({profile.children.length})
              </button>
              <button
                type="button"
                className={`rounded-lg px-2.5 py-1 transition ${childrenTab === "ACTIVE" ? "bg-white text-emerald-700 shadow-2xs" : "text-slate-600 hover:text-slate-900"}`}
                onClick={() => setChildrenTab("ACTIVE")}
              >
                Enrolled ({activeKids.length})
              </button>
              <button
                type="button"
                className={`rounded-lg px-2.5 py-1 transition ${childrenTab === "ALUMNI" ? "bg-white text-purple-700 shadow-2xs" : "text-slate-600 hover:text-slate-900"}`}
                onClick={() => setChildrenTab("ALUMNI")}
              >
                Alumni ({alumniKids.length})
              </button>
            </div>

            {/* Edit / Manage Links Toggle */}
            <button
              type="button"
              onClick={() => {
                const next = !isEditMode;
                setIsEditMode(next);
                if (!next) setShowLinkBox(false);
              }}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold shadow-2xs transition ${isEditMode
                ? "bg-emerald-600 text-white hover:bg-emerald-700"
                : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                }`}
            >
              {isEditMode ? (
                <>
                  <Check className="h-3.5 w-3.5" />
                  <span>Done Editing</span>
                </>
              ) : (
                <>
                  <Pencil className="h-3.5 w-3.5 text-slate-500" />
                  <span>Edit Links</span>
                </>
              )}
            </button>

            {/* Link a Student Button (visible in edit mode or when empty) */}
            {(isEditMode || profile.children.length === 0) && (
              <button
                type="button"
                onClick={() => setShowLinkBox((prev) => !prev)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-500 transition shadow-2xs"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>{showLinkBox ? "Close Search" : "Link Student"}</span>
              </button>
            )}
          </div>
        </div>

        {/* Edit Mode Active Banner */}
        {isEditMode && (
          <div className="mb-4 flex items-center justify-between rounded-xl border border-blue-200 bg-gradient-to-r from-blue-50/90 to-indigo-50/50 p-2.5 text-xs text-blue-900 shadow-2xs">
            <div className="flex items-center gap-2">
              <Pencil className="h-4 w-4 text-blue-600 shrink-0" />
              <span>
                <strong>Edit Mode Active:</strong> You can search and link new students, update relationship types, or unlink students from this parent.
              </span>
            </div>
            <button
              type="button"
              onClick={() => {
                setIsEditMode(false);
                setShowLinkBox(false);
              }}
              className="font-bold text-blue-700 hover:underline shrink-0 ml-2"
            >
              Done Editing
            </button>
          </div>
        )}

        {/* EXPANDABLE SOFT UI SEARCH & LINK STUDENT BOX */}
        {showLinkBox && (
          <div className="mb-5 rounded-2xl border border-blue-200/90 bg-gradient-to-br from-blue-50/60 via-white to-indigo-50/40 p-4 sm:p-5 shadow-xs animate-in fade-in duration-200">
            <div className="flex items-center justify-between mb-3 pb-2 border-b border-blue-100">
              <div className="flex items-center gap-2">
                <Search className="h-4 w-4 text-blue-600" />
                <h4 className="text-sm font-bold text-slate-900">
                  Search & Link Student to Parent
                </h4>
              </div>
              <button
                type="button"
                onClick={() => {
                  setShowLinkBox(false);
                  setChildHits([]);
                  setChildQuery("");
                }}
                className="rounded-lg p-1 text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-3">
              {/* Relationship Chips */}
              <div>
                <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider block mb-1.5">
                  Select Relationship
                </span>
                <div className="flex flex-wrap gap-2">
                  {[
                    { value: "FATHER", label: "Father" },
                    { value: "MOTHER", label: "Mother" },
                    { value: "GUARDIAN", label: "Legal Guardian" },
                  ].map((rel) => (
                    <button
                      key={rel.value}
                      type="button"
                      onClick={() => setChildRelationship(rel.value)}
                      className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold transition shadow-2xs ${childRelationship === rel.value
                        ? "bg-blue-600 text-white shadow-xs"
                        : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                        }`}
                    >
                      {childRelationship === rel.value && <Check className="h-3.5 w-3.5" />}
                      <span>{rel.label}</span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Live Search Input */}
              <div className="relative">
                <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400 pointer-events-none" />
                <input
                  className="w-full rounded-xl border border-slate-200 bg-white pl-10 pr-24 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:ring-2 focus:ring-blue-100 outline-none transition"
                  placeholder="Type student name, student ID (e.g. STU-26-P-000001), phone..."
                  value={childQuery}
                  onChange={(event) => setChildQuery(event.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") handleSearchChild();
                  }}
                  autoFocus
                />
                {childQuery && (
                  <button
                    type="button"
                    onClick={() => {
                      setChildQuery("");
                      setChildHits([]);
                    }}
                    className="absolute right-20 top-1/2 -translate-y-1/2 text-xs text-slate-400 hover:text-slate-600 px-1"
                  >
                    Clear
                  </button>
                )}
                <button
                  type="button"
                  disabled={childSearching}
                  onClick={handleSearchChild}
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded-lg bg-blue-600 px-3 py-1 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-50 transition shadow-2xs"
                >
                  {childSearching ? "Searching..." : "Search"}
                </button>
              </div>

              {/* Student Search Hits */}
              {childHits.length > 0 ? (
                <div className="mt-3 space-y-2 border-t border-blue-100/80 pt-3">
                  <div className="text-xs font-semibold text-slate-600">
                    Found {childHits.length} matching {childHits.length === 1 ? "student" : "students"}:
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 max-h-72 overflow-y-auto">
                    {childHits.map((hit) => (
                      <div
                        key={hit.id}
                        className="flex items-center justify-between gap-3 rounded-xl border border-slate-200/90 bg-white p-3 hover:border-blue-300 hover:shadow-xs transition"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          {hit.photoUrl ? (
                            <img src={hit.photoUrl} alt="" className="h-10 w-10 rounded-xl object-cover shrink-0 ring-1 ring-slate-200" />
                          ) : (
                            <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-blue-100 text-xs font-bold text-blue-700">
                              {hit.name.split(/\s+/).slice(0, 2).map((part) => part[0]).join("")}
                            </div>
                          )}
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5">
                              <p className="font-bold text-slate-900 text-xs sm:text-sm truncate">{hit.name}</p>
                              <span className="rounded-md bg-blue-50 px-1.5 py-0.2 font-mono text-[10px] font-bold text-blue-700 shrink-0">
                                {hit.permanentId}
                              </span>
                            </div>
                            <p className="text-[11px] text-slate-500 truncate mt-0.5">
                              {hit.school} · {hit.level} {hit.section ? `(${hit.section})` : ""}
                            </p>
                          </div>
                        </div>

                        <button
                          type="button"
                          className="inline-flex items-center gap-1 rounded-xl bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white shadow-2xs hover:bg-blue-500 transition shrink-0 active:scale-[0.98]"
                          onClick={async () => {
                            try {
                              await api(`/api/v1/parents/${profile.id}/children`, {
                                method: "POST",
                                body: JSON.stringify({ studentId: hit.id, relationship: childRelationship }),
                              });
                              setMessage(`Linked ${hit.name} as ${childRelationship.toLowerCase()}.`);
                              setChildHits([]);
                              setChildQuery("");
                              setShowLinkBox(false);
                              await load();
                            } catch (caught) {
                              setError(caught instanceof Error ? caught.message : "Could not link child.");
                            }
                          }}
                        >
                          <Plus className="h-3.5 w-3.5" />
                          <span>Link Student</span>
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              ) : childQuery.trim().length >= 2 && !childSearching ? (
                <div className="rounded-xl border border-dashed border-slate-200 bg-white/60 p-4 text-center text-xs text-slate-400">
                  No registered student found matching &ldquo;{childQuery}&rdquo;.
                </div>
              ) : null}
            </div>
          </div>
        )}

        {/* Linked Children List Cards */}
        {displayedKids.length > 0 ? (
          <div className="space-y-2.5">
            {displayedKids.map((child) => (
              <div
                key={child.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white hover:border-blue-200/90 hover:shadow-2xs p-3 sm:p-4 transition"
              >
                {/* Child Avatar + Name (CLICKABLE) + Relationship & Status Badges */}
                <div className="flex items-center gap-3 min-w-[220px]">
                  <Link
                    to={`/school/students/${child.id}`}
                    title="View Student Profile"
                    className="relative shrink-0 group"
                  >
                    {child.photoUrl ? (
                      <img
                        src={child.photoUrl}
                        alt=""
                        className="h-11 w-11 rounded-xl object-cover ring-2 ring-slate-100 group-hover:ring-2 group-hover:ring-blue-400 transition"
                      />
                    ) : (
                      <div className="grid h-11 w-11 place-items-center rounded-xl bg-blue-500 text-sm font-bold text-white shadow-2xs group-hover:ring-2 group-hover:ring-blue-400 transition">
                        {child.name.split(/\s+/).slice(0, 2).map((n) => n[0]).join("")}
                      </div>
                    )}
                  </Link>

                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Link
                        to={`/school/students/${child.id}`}
                        className="font-bold text-slate-900 text-sm hover:text-blue-600 hover:underline flex items-center gap-1 group transition"
                        title="View Student Profile"
                      >
                        <span className="truncate">{child.name}</span>
                        <ExternalLink className="h-3 w-3 text-slate-400 opacity-0 group-hover:opacity-100 transition shrink-0" />
                      </Link>
                      <span className="rounded-md bg-blue-50 border border-blue-200/60 px-2 py-0.5 text-[10px] font-bold text-blue-700">
                        {child.relationship}
                      </span>
                      {child.status === "ALUMNI" || child.isAlumni || child.relationshipStatus === "ARCHIVED" ? (
                        <span className="rounded-md bg-purple-50 px-2 py-0.5 text-[10px] font-bold text-purple-700 border border-purple-200">
                          <GraduationCap className="h-3 w-3 inline mr-0.5" />
                          Alumni
                        </span>
                      ) : child.status === "TRANSFERRED" ? (
                        <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-600 border border-slate-200">
                          Transferred
                        </span>
                      ) : (
                        <span className="rounded-md bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700 border border-emerald-200">
                          Enrolled
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-2 mt-1">
                      <span className="font-mono text-[11px] text-slate-500 bg-slate-100 px-1.5 py-0.2 rounded font-semibold">
                        {child.permanentId}
                      </span>
                      <span className="inline-flex items-center gap-1 text-[11px] text-slate-500 font-medium">
                        <Building2 className="h-3 w-3 text-slate-400 shrink-0" />
                        <span className="truncate">{child.school}</span>
                      </span>
                    </div>
                  </div>
                </div>

                {/* Class & Section Pill */}
                <div className="flex items-center gap-2 min-w-[120px]">
                  <div className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-blue-50 text-blue-600 border border-blue-100">
                    <BookOpen className="h-3.5 w-3.5" />
                  </div>
                  <div>
                    <span className="block text-xs font-bold text-slate-900">
                      {child.level} {child.section ? ` - Sec ${child.section}` : ""}
                    </span>
                    <span className="block text-[10px] text-slate-400">Class & Section</span>
                  </div>
                </div>

                {/* Roll Number Pill */}
                <div className="flex items-center gap-2 min-w-[80px]">
                  <div className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-slate-100 text-slate-500">
                    <Hash className="h-3.5 w-3.5" />
                  </div>
                  <div>
                    <span className="block text-xs font-bold text-slate-900">
                      #{child.rollNumber || "—"}
                    </span>
                    <span className="block text-[10px] text-slate-400">Roll No</span>
                  </div>
                </div>

                {/* Fee Balance Pill */}
                <div className="flex items-center gap-2 min-w-[90px]">
                  <div className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-slate-100 text-slate-500">
                    <Wallet className="h-3.5 w-3.5" />
                  </div>
                  <div>
                    <span
                      className={`block text-xs font-bold ${child.balance > 0 ? "text-rose-600" : "text-emerald-600"
                        }`}
                    >
                      ${child.balance.toLocaleString()}
                    </span>
                    <span className="block text-[10px] text-slate-400">Balance</span>
                  </div>
                </div>

                {/* Actions: View Student Profile ↗ OR Edit Mode (Change Relationship + Unlink) */}
                <div className="flex items-center gap-1.5">
                  <Link
                    to={`/school/students/${child.id}`}
                    className="inline-flex items-center gap-1 rounded-xl border border-blue-200 bg-blue-50/70 px-3 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-100 transition shadow-2xs"
                    title="Open Student Profile"
                  >
                    <span>Profile</span>
                    <ExternalLink className="h-3 w-3" />
                  </Link>

                  {isEditMode && (
                    <>
                      <select
                        className="rounded-xl border border-slate-200 bg-white px-2 py-1.5 text-xs font-semibold text-slate-700 shadow-2xs focus:border-blue-500 outline-none"
                        value={["FATHER", "MOTHER", "GUARDIAN"].includes(child.relationship.toUpperCase()) ? child.relationship.toUpperCase() : "GUARDIAN"}
                        onChange={async (event) => {
                          setError("");
                          try {
                            await api(`/api/v1/students/${child.id}/guardians/${profile.id}`, {
                              method: "PATCH",
                              body: JSON.stringify({ relationship: event.target.value }),
                            });
                            await load();
                            setMessage("Child relationship updated.");
                          } catch (caught) {
                            setError(caught instanceof Error ? caught.message : "Could not update relationship.");
                          }
                        }}
                      >
                        <option value="FATHER">Father</option>
                        <option value="MOTHER">Mother</option>
                        <option value="GUARDIAN">Guardian</option>
                      </select>

                      <button
                        type="button"
                        className="group inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-600 shadow-2xs transition-all hover:border-rose-300 hover:bg-rose-50 hover:text-rose-700"
                        title="Unlink student from parent"
                        onClick={() => setUnlinkTarget({ id: child.id, name: child.name })}
                      >
                        <span className="grid h-5 w-5 place-items-center rounded-lg bg-slate-100 text-slate-500 transition-colors group-hover:bg-rose-100 group-hover:text-rose-600">
                          <UnlinkIcon className="h-3 w-3" />
                        </span>
                        <span>Unlink</span>
                      </button>
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>
        ) : (
          !showLinkBox && (
            <div className="rounded-2xl border border-dashed border-slate-200 p-8 text-center text-slate-400">
              <Users className="mx-auto h-8 w-8 text-slate-300" />
              <p className="mt-2 text-sm font-semibold text-slate-600">
                {childrenTab === "ACTIVE"
                  ? "No currently enrolled students linked"
                  : childrenTab === "ALUMNI"
                    ? "No graduated alumni linked"
                    : "No children linked to this parent yet"}
              </p>
              <p className="text-xs text-slate-400 mt-0.5">Click the button below to search and link a registered student.</p>
              <button
                type="button"
                onClick={() => {
                  setIsEditMode(true);
                  setShowLinkBox(true);
                }}
                className="mt-3 inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white shadow-2xs hover:bg-blue-500 transition"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Link a Student</span>
              </button>
            </div>
          )
        )}
      </div>

      {/* FEES & FINANCIALS BREAKDOWN SECTION (LACAGAHA) */}
      <div className="rounded-3xl border border-slate-100 bg-white p-6 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div className="flex items-center gap-2.5">
            <div className="grid h-8 w-8 place-items-center rounded-xl bg-purple-50 text-purple-600">
              <DollarSign className="h-4 w-4" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900">Fees & Financial Records</h3>
              <p className="text-xs text-slate-400">Itemized billing and payment status for linked children</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {selectedFeeYear !== "ALL" && (
              <span className="inline-flex items-center gap-1.5 rounded-xl border border-purple-200 bg-purple-50/70 px-2.5 py-1 text-[11px] font-semibold text-purple-700">
                <span>{selectedFeeYear}:</span>
                <span className="font-bold">${filteredFeeTotals.paid.toLocaleString()}</span>
                <span className="text-purple-400">/</span>
                <span>${filteredFeeTotals.invoiced.toLocaleString()}</span>
              </span>
            )}
            <div className="rounded-xl border border-slate-100 bg-slate-50/80 px-3 py-1.5 text-right">
              <span className="text-xs font-semibold text-slate-400 mr-2">
                {selectedFeeYear === "ALL" ? "Total Balance:" : `${selectedFeeYear} Balance:`}
              </span>
              <span className={`text-sm font-black ${(selectedFeeYear === "ALL" ? profile.finances.balance : filteredFeeTotals.balance) > 0 ? "text-rose-600" : "text-emerald-600"}`}>
                ${(selectedFeeYear === "ALL" ? profile.finances.balance : filteredFeeTotals.balance).toLocaleString()}
              </span>
            </div>
          </div>
        </div>

        {profile.feeBreakdown && profile.feeBreakdown.length > 0 ? (
          <>
            {feeYears.length > 0 && (
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-100 bg-slate-50/70 p-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="inline-flex items-center gap-1 px-2 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                    <CalendarDays className="h-3.5 w-3.5 text-purple-500" />
                    Academic Year:
                  </span>
                  <button
                    type="button"
                    onClick={() => setSelectedFeeYear("ALL")}
                    className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold transition ${selectedFeeYear === "ALL"
                      ? "bg-purple-600 text-white shadow-xs"
                      : "bg-white text-slate-600 border border-slate-200 hover:bg-slate-100"
                      }`}
                  >
                    <span>All Years</span>
                    <span className={`rounded-full px-1.5 py-0.2 text-[10px] ${selectedFeeYear === "ALL" ? "bg-white/20 text-white" : "bg-slate-100 text-slate-500"}`}>
                      {profile.feeBreakdown.length}
                    </span>
                  </button>
                  {feeYears.map((yr) => {
                    const count = profile.feeBreakdown?.filter((f) => f.year === yr).length ?? 0;
                    const active = selectedFeeYear === yr;
                    return (
                      <button
                        key={yr}
                        type="button"
                        onClick={() => setSelectedFeeYear(yr)}
                        className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold transition ${active
                          ? "bg-purple-600 text-white shadow-xs"
                          : "bg-white text-slate-600 border border-slate-200 hover:bg-slate-100"
                          }`}
                      >
                        <span>{yr}</span>
                        <span className={`rounded-full px-1.5 py-0.2 text-[10px] ${active ? "bg-white/20 text-white" : "bg-slate-100 text-slate-500"}`}>
                          {count}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="overflow-x-auto rounded-2xl border border-slate-100">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50/80 text-slate-500 font-bold border-b border-slate-100">
                  <tr>
                    <th className="px-3.5 py-2.5">Student</th>
                    <th className="px-3.5 py-2.5">Fee Title</th>
                    <th className="px-3.5 py-2.5">Type</th>
                    <th className="px-3.5 py-2.5">Campus / Branch</th>
                    <th className="px-3.5 py-2.5">Academic Year</th>
                    <th className="px-3.5 py-2.5 text-right">Invoiced</th>
                    <th className="px-3.5 py-2.5 text-right">Paid</th>
                    <th className="px-3.5 py-2.5 text-right">Balance</th>
                    <th className="px-3.5 py-2.5 text-center">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-slate-700 font-medium">
                  {filteredFees.map((fee) => (
                    <tr key={fee.id} className="hover:bg-slate-50/60 transition">
                      <td className="px-3.5 py-2.5 font-bold text-slate-900">{fee.studentName}</td>
                      <td className="px-3.5 py-2.5">{fee.title}</td>
                      <td className="px-3.5 py-2.5">
                        <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-mono text-slate-600">
                          {fee.type}
                        </span>
                      </td>
                      <td className="px-3.5 py-2.5 text-slate-500">{fee.school || "—"}</td>
                      <td className="px-3.5 py-2.5 text-slate-500">{fee.year || "—"}</td>
                      <td className="px-3.5 py-2.5 text-right font-bold text-slate-900">${fee.amount.toLocaleString()}</td>
                      <td className="px-3.5 py-2.5 text-right font-bold text-emerald-600">${fee.paidAmount.toLocaleString()}</td>
                      <td className={`px-3.5 py-2.5 text-right font-bold ${fee.balance > 0 ? "text-rose-600" : "text-slate-400"}`}>
                        ${fee.balance.toLocaleString()}
                      </td>
                      <td className="px-3.5 py-2.5 text-center">
                        <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold ${fee.status === "PAID"
                          ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                          : fee.status === "PARTIAL"
                            ? "bg-amber-50 text-amber-700 border border-amber-200"
                            : "bg-rose-50 text-rose-700 border border-rose-200"
                          }`}>
                          {fee.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        ) : (
          <div className="rounded-2xl border border-dashed border-slate-200 p-6 text-center text-xs text-slate-400">
            <Receipt className="mx-auto h-6 w-6 text-slate-300" />
            <p className="mt-1.5 font-semibold text-slate-600">No fee records found for this parent</p>
            <p className="text-[11px] text-slate-400">All fees assigned to their children will be displayed here.</p>
          </div>
        )}
      </div>

      {/* Edit Parent Modal (SUPER ADMIN & SCHOOL ADMIN FULL EDIT CAPABILITY) */}
      {editing ? (
        <div className="fixed inset-0 z-50 grid place-items-center bg-slate-900/60 backdrop-blur-sm p-4 overflow-y-auto" onClick={() => setEditing(false)}>
          <form
            className="w-full max-w-lg rounded-3xl bg-white p-7 shadow-2xl border border-slate-100 animate-in fade-in zoom-in-95 duration-150"
            onSubmit={save}
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <h3 className="text-xl font-bold text-slate-900">Edit Parent Details</h3>
                <p className="mt-1 text-xs text-slate-500">Update contact records, personal identification, and account status.</p>
              </div>
              <button
                type="button"
                onClick={() => setEditing(false)}
                className="rounded-xl p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-6 grid gap-4 md:grid-cols-2">
              <label className="text-xs font-semibold text-slate-700">
                First name *
                <input
                  className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-100"
                  value={form.firstName}
                  onChange={(event) => setForm({ ...form, firstName: event.target.value })}
                  required
                />
              </label>
              <label className="text-xs font-semibold text-slate-700">
                Last name *
                <input
                  className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-100"
                  value={form.lastName}
                  onChange={(event) => setForm({ ...form, lastName: event.target.value })}
                  required
                />
              </label>
              <label className="text-xs font-semibold text-slate-700">
                Phone Number (optional)
                <input
                  className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-100"
                  value={form.phone}
                  onChange={(event) => setForm({ ...form, phone: event.target.value })}
                />
              </label>
              <label className="text-xs font-semibold text-slate-700">
                Portal Login Email
                <input
                  className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-100"
                  type="email"
                  value={form.email}
                  onChange={(event) => setForm({ ...form, email: event.target.value })}
                  required={profile.portalStatus !== "NONE"}
                />
              </label>
              <label className="text-xs font-semibold text-slate-700">
                NIRA National ID (optional)
                <input
                  className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-100"
                  placeholder="National ID #"
                  value={form.nationalId}
                  onChange={(event) => setForm({ ...form, nationalId: event.target.value })}
                />
              </label>
              <label className="text-xs font-semibold text-slate-700">
                Date of Birth (optional)
                <input
                  className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-100"
                  type="date"
                  value={form.dateOfBirth}
                  onChange={(event) => setForm({ ...form, dateOfBirth: event.target.value })}
                />
              </label>
              <label className="text-xs font-semibold text-slate-700 md:col-span-2">
                Account Status
                <select
                  className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-100"
                  value={form.status}
                  onChange={(event) => setForm({ ...form, status: event.target.value })}
                >
                  <option value="ACTIVE">ACTIVE</option>
                  <option value="ARCHIVED">ARCHIVED</option>
                </select>
              </label>
            </div>

            <div className="mt-8 flex items-center justify-end gap-3 border-t border-slate-100 pt-5">
              <button
                type="button"
                className="rounded-xl border border-slate-200 px-5 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 transition"
                onClick={() => setEditing(false)}
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-lg shadow-blue-500/20 hover:from-blue-500 hover:to-indigo-500 disabled:opacity-60 transition"
              >
                {saving ? "Saving Changes..." : "Save Changes"}
              </button>
            </div>
          </form>
        </div>
      ) : null}
      {/* Toggle Parent Status ConfirmModal */}
      <ConfirmModal
        isOpen={toggleOpen}
        onClose={() => setToggleOpen(false)}
        onConfirm={handleConfirmToggle}
        title={profile.portalStatus === "ACTIVE" ? "Deactivate Parent Portal" : "Activate Parent Portal"}
        targetName={profile.name}
        targetType="Parent Portal Account"
        description={
          profile.portalStatus === "ACTIVE"
            ? `Are you sure you want to deactivate ${profile.name}'s parent portal account? The parent will not be able to log in until reactivated.`
            : `Are you sure you want to activate ${profile.name}'s parent portal account?`
        }
        confirmText={profile.portalStatus === "ACTIVE" ? "Deactivate Account" : "Activate"}
        cancelText="Cancel"
        isDestructive={profile.portalStatus === "ACTIVE"}
      />

      {/* Delete Parent ConfirmModal */}
      <ConfirmModal
        isOpen={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        onConfirm={handleConfirmDelete}
        title="Delete Parent"
        targetName={profile.name}
        targetType="Parent"
        description={`Are you sure you want to delete parent (${profile.name})? All student links and portal access will be permanently removed.`}
        confirmText="Yes, Delete Parent"
        cancelText="Cancel"
        isDestructive={true}
        requireKeyword="DELETE"
        showMultiSchoolScope={isSuperAdmin}
        scope={deleteScope}
        onScopeChange={setDeleteScope}
      />

      {/* Archive Parent Lifecycle Modal */}
      {archiveModalOpen && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-slate-900/60 backdrop-blur-sm p-4 overflow-y-auto" onClick={() => setArchiveModalOpen(false)}>
          <div className="w-full max-w-md rounded-3xl bg-white p-6 shadow-2xl border border-slate-100 animate-in fade-in zoom-in-95" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center gap-3">
              <div className="grid h-10 w-10 place-items-center rounded-2xl bg-amber-50 text-amber-700">
                <Archive className="h-5 w-5" />
              </div>
              <div>
                <h3 className="font-bold text-slate-900">Archive Parent Account</h3>
                <p className="text-xs text-slate-500">{profile.name} ({profile.publicId})</p>
              </div>
            </div>

            <p className="text-xs text-slate-600 mt-4 leading-relaxed">
              Archiving this parent account moves it to historical read-only status. The parent <strong>can still log in</strong> to access their children's past examination results, transcripts, attendance, and documents.
            </p>

            <label className="block mt-4 text-xs font-semibold text-slate-700">
              Archive Reason (optional / audit record)
              <input
                type="text"
                value={archiveReason}
                onChange={(e) => setArchiveReason(e.target.value)}
                placeholder="e.g. All children graduated, manual administration, etc."
                className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3 py-2 text-xs text-slate-900 focus:border-amber-500 focus:bg-white focus:outline-none"
              />
            </label>

            <div className="mt-6 flex items-center justify-end gap-2.5 pt-4 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setArchiveModalOpen(false)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={archiving}
                onClick={handleArchiveProfile}
                className="inline-flex items-center gap-1.5 rounded-xl bg-amber-600 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-amber-500 disabled:opacity-50"
              >
                <Archive className="h-3.5 w-3.5" />
                {archiving ? "Archiving..." : "Confirm Archive"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Unlink Child ConfirmModal */}
      <ConfirmModal
        isOpen={Boolean(unlinkTarget)}
        onClose={() => setUnlinkTarget(null)}
        onConfirm={handleConfirmUnlink}
        title="Unlink Student from Parent"
        targetName={unlinkTarget?.name}
        targetType="Linked Student"
        description={`Are you sure you want to unlink ${unlinkTarget?.name} from parent ${profile.name}? The student record will not be deleted, only the parent link will be removed.`}
        confirmText="Yes, Unlink Student"
        cancelText="Cancel"
        isDestructive={true}
      />
    </div>
  );
}

type Child = {
  id: string;
  permanentId: string;
  name: string;
  photoUrl?: string | null;
  dateOfBirth?: string;
  relationship: string;
  relationshipStatus?: "ACTIVE" | "ARCHIVED" | "INACTIVE";
  guardianStatus?: "ACTIVE" | "ARCHIVED";
  archivedAt?: string | null;
  archiveReason?: string | null;
  status: string;
  isTransferred?: boolean;
  isReenrolled?: boolean;
  destinationSchool?: string | null;
  certificateNumber?: string | null;
  transferredAt?: string | null;
  school: string;
  year: string;
  level: string;
  section: string;
  rollNumber?: number | null;
  attendanceRate?: number | null;
  totalAttendanceSessions?: number;
  publishedExamsCount?: number;
  graduationYear?: string | null;
};

type AverageStatus = "final" | "provisional" | "unavailable";

type ExamSubjectLine = {
  subjectId: string;
  name: string;
  maxMarks: number;
  marks: number | null;
  percentage: number | null;
  published: boolean;
  absent: boolean;
  pending: boolean;
};

type TermAverage = {
  term: string;
  label: string;
  examDate: string | null;
  subjectCount: number;
  publishedCount: number;
  pendingCount: number;
  absentCount: number;
  obtained: number;
  possible: number;
  average: number | null;
  status: AverageStatus;
  source?: "SCHOOL" | "EXTERNAL";
  originSchool?: string | null;
  gradeOrClass?: string | null;
  notProvided?: boolean;
  subjects: ExamSubjectLine[];
};

type YearAverage = {
  obtained: number;
  possible: number;
  average: number | null;
  status: AverageStatus;
  subjectCount: number;
  publishedCount: number;
  pendingCount: number;
  evaluationBasis?: "FULL_YEAR" | "TERM_2_ONLY";
};

type ChildProfile = {
  permanentId: string;
  name: string;
  photoUrl: string | null;
  dateOfBirth: string;
  gender: string;
  nationalId: string | null;
  status: string;
  isTransferred?: boolean;
  isReenrolled?: boolean;
  reenrollmentMessage?: string | null;
  branchContact?: BranchContactInfo | null;
  transferDetails?: {
    destinationSchool: string | null;
    certificateNumber: string;
    transferredAt: string | null;
    reason: string | null;
  } | null;
  enrollments: Array<{
    id: string;
    school: string;
    year: string;
    level: string;
    section: string;
    rollNumber: number;
    status: string;
    promotionDecision?: {
      outcome: string;
      isSpecialDecision?: boolean;
      evaluationBasis?: string | null;
      decisionReason?: string | null;
      authorizedByName?: string | null;
      decidedAt?: string | null;
    } | null;
    examination: { term1: TermAverage; term2: TermAverage; overall: YearAverage } | null;
    attendance: Array<{ date: string; session: string; status: string }>;
  }>;
};

function parentRole(value: string) {
  const key = value.trim().toUpperCase();
  if (key === "MOTHER" || key === "HOOYO") return { label: "Mother", className: "bg-rose-50 text-rose-700" };
  if (key === "FATHER" || key === "AABBE") return { label: "Father", className: "bg-blue-50 text-blue-700" };
  if (!key) return null;
  return { label: "Other guardian", className: "bg-violet-50 text-violet-700" };
}

function formatBirth(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleDateString("en-US", { month: "numeric", day: "numeric", year: "numeric" });
}

function formatPercent(value: number | null) {
  if (value === null) return "—";
  return `${Math.round(value * 100) / 100}%`;
}

function averageBadge(status: AverageStatus) {
  if (status === "final") return <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">Published</span>;
  if (status === "provisional") return <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-700">Provisional</span>;
  return <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-500">Not available</span>;
}

function TermResultCard({ term, tone }: { term: TermAverage; tone: "blue" | "violet" }) {
  const icon = tone === "blue" ? "bg-blue-600" : "bg-violet-600";
  return (
    <div className="flex h-full flex-col overflow-hidden rounded-xl border border-slate-200 bg-white">
      <div className="flex items-start justify-between gap-3 border-b border-slate-100 px-4 py-3">
        <div className="flex items-center gap-2">
          <span className={`grid h-8 w-8 place-items-center rounded-lg text-white ${icon}`}><BarChart3 className="h-4 w-4" /></span>
          <div>
            <p className="font-semibold text-slate-900">{term.label}</p>
            <p className="text-xs text-slate-500">
              {term.source === "EXTERNAL"
                ? `Previous School: ${term.originSchool ?? "External"}${term.gradeOrClass ? ` (${term.gradeOrClass})` : ""}`
                : `Exam date: ${term.examDate ? term.examDate.slice(0, 10) : "—"}`}
            </p>
          </div>
        </div>
        {term.source === "EXTERNAL" ? (
          <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-[11px] font-semibold text-indigo-700 ring-1 ring-indigo-200">
            Previous School
          </span>
        ) : term.notProvided ? (
          <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-600">
            Not Provided
          </span>
        ) : averageBadge(term.status)}
      </div>
      {term.notProvided ? (
        <div className="px-4 py-8 text-center">
          <p className="text-sm font-semibold text-slate-700">No Term 1 Marks Recorded</p>
          <p className="mt-1 text-xs text-slate-500">Not Provided — student transferred without Term 1 marks.</p>
        </div>
      ) : term.subjectCount ? (
        <>
          <p className="px-4 pt-3 text-xs text-slate-500">Published {term.publishedCount}/{term.subjectCount} · Pending {term.pendingCount}</p>
          <table className="mt-1 w-full text-left text-sm">
            <thead className="text-[11px] uppercase tracking-wide text-slate-400 border-b border-slate-100">
              <tr>
                <th className="px-4 py-2 w-10">#</th>
                <th className="px-3 py-2">Subject</th>
                <th className="px-4 py-2 text-right">Average</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-50">
              {term.subjects.map((subject, index) => (
                <tr key={subject.subjectId} className={`transition-colors hover:bg-slate-50/70 ${subject.pending ? "bg-white" : "bg-emerald-50/30"}`}>
                  <td className="px-4 py-2.5 text-xs text-slate-400">{index + 1}</td>
                  <td className="px-3 py-2.5 font-medium text-slate-800 text-sm">{subject.name}</td>
                  <td className="px-4 py-2.5 text-right">
                    {subject.absent ? (
                      <span className="inline-flex items-center rounded-md bg-rose-50 px-2 py-0.5 text-xs font-semibold text-rose-700">
                        Absent
                      </span>
                    ) : subject.pending ? (
                      <span className="inline-flex items-center rounded-md bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-700">
                        Pending
                      </span>
                    ) : (
                      <span className="inline-flex items-center rounded-md bg-emerald-50 px-2.5 py-0.5 text-xs font-bold text-emerald-700 border border-emerald-200/60 shadow-2xs">
                        {formatPercent(subject.percentage)}
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t border-emerald-100 bg-emerald-50/80 px-4 py-2.5 text-sm">
            <span className="text-xs font-semibold text-slate-600">
              {term.status === "final" ? "Final Term Average" : term.status === "provisional" ? "Provisional Average" : "Term Average"}
            </span>
            <strong className="text-base font-extrabold text-emerald-800 bg-white px-2.5 py-0.5 rounded-lg border border-emerald-200 shadow-2xs">
              {formatPercent(term.average)}
            </strong>
          </div>
        </>
      ) : <p className="px-4 py-8 text-sm text-slate-500">No subjects are assigned to this class for {term.label}.</p>}
    </div>
  );
}

function OverallResultCard({
  year,
  term1,
  term2,
  overall,
  promotionDecision,
}: {
  year: string;
  term1: TermAverage;
  term2: TermAverage;
  overall: YearAverage;
  promotionDecision?: ChildProfile["enrollments"][number]["promotionDecision"];
}) {
  const isTerm2Only = overall.evaluationBasis === "TERM_2_ONLY" || Boolean(term1.notProvided);
  const line = (label: string, term: TermAverage) => (
    <div className="flex items-center justify-between border-b border-slate-100 py-2.5 text-sm text-slate-600">
      <span className="font-medium text-slate-700">{label} Average</span>
      <strong className="font-bold text-slate-900 bg-slate-50 px-2.5 py-0.5 rounded-md border border-slate-200/60">
        {term.notProvided ? "Not Provided" : formatPercent(term.average)}
      </strong>
    </div>
  );
  const computedAnnual = isTerm2Only
    ? null
    : (overall.average ?? (
      term1.average !== null && term2.average !== null && term1.status !== "unavailable"
        ? Math.round(((term1.average + term2.average) / 2) * 100) / 100
        : null
    ));
  return (
    <div className="flex h-full flex-col overflow-hidden rounded-xl border border-slate-200 bg-white">
      <div className="flex items-start justify-between gap-3 border-b border-slate-100 px-4 py-3">
        <div className="flex items-center gap-2">
          <span className="grid h-8 w-8 place-items-center rounded-lg bg-blue-600 text-white shadow-xs"><BarChart3 className="h-4 w-4" /></span>
          <div>
            <p className="font-semibold text-slate-900">Overall academic year average</p>
            <p className="text-xs text-slate-500">{isTerm2Only ? `Term 2 Only (${year})` : `Term 1 + Term 2 (${year})`}</p>
          </div>
        </div>
        {isTerm2Only ? (
          <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-[11px] font-semibold text-indigo-700">Term 2 Only</span>
        ) : averageBadge(overall.status)}
      </div>
      <div className="flex flex-1 flex-col px-4 py-3 text-sm">
        {line(term1.source === "EXTERNAL" ? "Term 1 (Previous School)" : "Term 1", term1)}
        {line("Term 2", term2)}
        <p className="mt-3 text-xs text-slate-500">Published {overall.publishedCount}/{overall.subjectCount} · Pending {overall.pendingCount}</p>
        {promotionDecision?.isSpecialDecision ? (
          <div className="mt-2 rounded-lg border border-indigo-200 bg-indigo-50/70 px-3 py-2 text-xs text-indigo-900">
            <p className="font-bold">Promoted — Special Approval (Term 2 Only)</p>
            {promotionDecision.decisionReason ? <p className="mt-0.5 text-[11px]">{promotionDecision.decisionReason}</p> : null}
          </div>
        ) : null}
        <div className="mt-auto rounded-xl bg-blue-50/80 px-4 py-3 border border-blue-100">
          <div className="flex items-center justify-between text-slate-700">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-600">
              {isTerm2Only
                ? "Evaluation Basis"
                : overall.status === "final" ? "Final Annual Average" : overall.status === "provisional" ? "Provisional Annual Average" : "Annual Average"}
            </span>
            <strong className="text-xl font-black text-blue-700 bg-white px-2.5 py-0.5 rounded-lg border border-blue-200 shadow-2xs">
              {isTerm2Only ? "Term 2 Only" : formatPercent(computedAnnual)}
            </strong>
          </div>
        </div>
      </div>
    </div>
  );
}

export function ParentFeesPage() {
  return <ParentFeesDashboard />;
}

function LegacyParentFeesPage() {
  const [children, setChildren] = useState<Child[]>([]);
  const [fees, setFees] = useState<Array<{
    id: string;
    title: string;
    type: string;
    amount: number;
    paidAmount: number;
    balance: number;
    status: string;
    year: string;
    school: string;
    payments: Array<{ receiptNumber: string; amount: number }>;
  }>>([]);
  const [studentId, setStudentId] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    api<Child[]>("/api/v1/parent/children")
      .then((rows) => {
        setChildren(rows);
        setStudentId(rows[0]?.id ?? "");
      })
      .catch((caught: unknown) => setError(caught instanceof Error ? caught.message : "Could not load children."));
  }, []);

  useEffect(() => {
    if (!studentId) return;
    api<typeof fees>(`/api/v1/parent/children/${studentId}/fees`)
      .then(setFees)
      .catch((caught: unknown) => setError(caught instanceof Error ? caught.message : "Could not load fees."));
  }, [studentId]);

  const selected = children.find((child) => child.id === studentId);
  const totals = fees.reduce((sum, fee) => ({
    amount: sum.amount + fee.amount,
    paid: sum.paid + fee.paidAmount,
    balance: sum.balance + fee.balance,
  }), { amount: 0, paid: 0, balance: 0 });

  const feeTone = (status: string) =>
    status === "PAID"
      ? "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-600/20"
      : status === "PARTIALLY_PAID"
        ? "bg-amber-50 text-amber-700 ring-1 ring-amber-600/20"
        : "bg-rose-50 text-rose-700 ring-1 ring-rose-600/20";

  return (
    <div className="space-y-5 pb-10">
      {error ? (
        <div className="flex items-center gap-2.5 rounded-2xl border border-rose-200 bg-rose-50/90 p-4 text-sm font-semibold text-rose-800 shadow-sm">
          <AlertCircle className="h-5 w-5 text-rose-600 shrink-0" />
          <span>{error}</span>
        </div>
      ) : null}

      {/* Child Switcher & Context Header */}
      <section className="rounded-2xl border border-slate-200/90 bg-white p-4 sm:p-5 shadow-sm">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3.5 min-w-0">
            {selected?.photoUrl ? (
              <img
                src={selected.photoUrl}
                alt={selected.name}
                className="h-12 w-12 rounded-xl object-cover ring-2 ring-blue-100 shadow-sm shrink-0"
              />
            ) : (
              <div className="grid h-12 w-12 place-items-center rounded-xl bg-gradient-to-br from-blue-600 to-indigo-600 text-white font-bold text-base shadow-sm ring-2 ring-blue-100 shrink-0">
                {(selected?.name ?? "C").slice(0, 2).toUpperCase()}
              </div>
            )}
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-base sm:text-lg font-bold text-slate-900 truncate">
                  {selected?.name ?? "Child Fee Statement"}
                </h1>
                {selected?.permanentId ? (
                  <span className="inline-flex items-center gap-1 rounded-lg bg-blue-50 px-2 py-0.5 font-mono text-xs font-bold text-blue-700 ring-1 ring-blue-200">
                    <Hash className="h-3 w-3 text-blue-500" />
                    {selected.permanentId}
                  </span>
                ) : null}
              </div>
              <p className="mt-0.5 text-xs text-slate-500">
                {selected?.school ? `${selected.school} · ` : ""}
                {selected?.level ? `${selected.level} - Sec ${selected.section}` : "View invoices, balances and payment receipts"}
              </p>
            </div>
          </div>

          {/* Child Select Dropdown */}
          <div className="flex items-center gap-2 self-start sm:self-auto shrink-0">
            <label className="flex items-center gap-2 text-xs font-bold text-slate-600">
              <span>Switch Child:</span>
              <select
                className="rounded-xl border border-slate-200 bg-slate-50/80 px-3 py-2 text-xs font-bold text-slate-800 shadow-2xs outline-none focus:border-blue-500 focus:bg-white focus:ring-2 focus:ring-blue-100 transition-all cursor-pointer"
                value={studentId}
                onChange={(event) => setStudentId(event.target.value)}
              >
                {children.map((child) => (
                  <option key={child.id} value={child.id}>
                    {child.name} ({child.permanentId || "Child"})
                  </option>
                ))}
              </select>
            </label>
            {selected?.id ? (
              <Link
                to={`/parent/children/${selected.id}`}
                className="hidden md:inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 hover:border-slate-300 shadow-2xs transition-colors"
              >
                Profile <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
              </Link>
            ) : null}
          </div>
        </div>
      </section>

      {/* KPI Financial Overview Cards */}
      {selected ? (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
          {/* Total Invoiced */}
          <article className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-sm hover:shadow transition-shadow">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-500">Total Billed</span>
              <span className="grid h-8 w-8 place-items-center rounded-xl bg-blue-50 text-blue-600 ring-1 ring-blue-100">
                <Wallet className="h-4 w-4" />
              </span>
            </div>
            <p className="mt-2 text-2xl font-black text-slate-900 tracking-tight">
              ${totals.amount.toLocaleString()}
            </p>
            <p className="mt-1 text-[11px] font-medium text-slate-400">Total fees assessed across terms</p>
          </article>

          {/* Total Paid */}
          <article className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-sm hover:shadow transition-shadow">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-emerald-700">Total Paid</span>
              <span className="grid h-8 w-8 place-items-center rounded-xl bg-emerald-50 text-emerald-600 ring-1 ring-emerald-100">
                <CheckCircle2 className="h-4 w-4" />
              </span>
            </div>
            <p className="mt-2 text-2xl font-black text-emerald-600 tracking-tight">
              ${totals.paid.toLocaleString()}
            </p>
            <p className="mt-1 text-[11px] font-medium text-slate-400">
              {totals.amount > 0 ? `${Math.round((totals.paid / totals.amount) * 100)}% of total paid` : "Cleared"}
            </p>
          </article>

          {/* Remaining Balance */}
          <article className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-sm hover:shadow transition-shadow">
            <div className="flex items-center justify-between">
              <span className={`text-xs font-bold uppercase tracking-wider ${totals.balance > 0 ? "text-rose-700" : "text-slate-500"}`}>
                Outstanding Balance
              </span>
              <span className={`grid h-8 w-8 place-items-center rounded-xl ring-1 ${totals.balance > 0 ? "bg-rose-50 text-rose-600 ring-rose-100" : "bg-slate-50 text-slate-600 ring-slate-100"}`}>
                <Receipt className="h-4 w-4" />
              </span>
            </div>
            <p className={`mt-2 text-2xl font-black tracking-tight ${totals.balance > 0 ? "text-rose-600" : "text-slate-900"}`}>
              ${totals.balance.toLocaleString()}
            </p>
            <p className="mt-1 text-[11px] font-medium text-slate-400">
              {totals.balance === 0 ? "All fees fully settled" : "Due balance requiring payment"}
            </p>
          </article>
        </div>
      ) : null}

      {/* Invoices List */}
      <div className="space-y-3.5">
        <div className="flex items-center justify-between px-1">
          <h2 className="text-sm font-bold text-slate-900">Fee Invoices &amp; Schedules</h2>
          <span className="text-xs text-slate-500 font-medium">
            {fees.length} {fees.length === 1 ? "invoice" : "invoices"}
          </span>
        </div>

        {fees.map((fee) => {
          const percent = fee.amount > 0 ? Math.min(100, Math.round((fee.paidAmount / fee.amount) * 100)) : 100;
          return (
            <article key={fee.id} className="rounded-2xl border border-slate-200/90 bg-white p-4 sm:p-5 shadow-sm hover:shadow-md transition-shadow">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1.5 font-bold text-slate-900 text-sm sm:text-base">
                      <School className="h-4 w-4 text-blue-600 shrink-0" />
                      {fee.school}
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-600">
                      <CalendarDays className="h-3.5 w-3.5 text-slate-400" />
                      {fee.year}
                    </span>
                  </div>
                  <h3 className="mt-1.5 text-sm font-bold text-slate-800">
                    {fee.title} <span className="font-normal text-slate-400 text-xs">({fee.type})</span>
                  </h3>
                </div>

                <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold ${feeTone(fee.status)}`}>
                  <span className="h-2 w-2 rounded-full bg-current" />
                  {fee.status.replaceAll("_", " ")}
                </span>
              </div>

              {/* Progress Bar */}
              <div className="mt-3.5">
                <div className="flex items-center justify-between text-xs font-semibold mb-1">
                  <span className="text-slate-500">Payment Completion</span>
                  <span className={percent === 100 ? "text-emerald-700 font-bold" : "text-blue-700 font-bold"}>
                    {percent}%
                  </span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                  <div
                    className={`h-full rounded-full transition-all duration-500 ${percent === 100 ? "bg-emerald-500" : "bg-blue-600"
                      }`}
                    style={{ width: `${percent}%` }}
                  />
                </div>
              </div>

              {/* Amount Breakdown Box */}
              <div className="mt-4 grid grid-cols-3 gap-2 rounded-xl bg-slate-50/80 border border-slate-100 p-3 text-center">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">Total</p>
                  <p className="mt-0.5 text-sm sm:text-base font-bold text-slate-900">${fee.amount.toLocaleString()}</p>
                </div>
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">Paid</p>
                  <p className="mt-0.5 text-sm sm:text-base font-bold text-emerald-600">${fee.paidAmount.toLocaleString()}</p>
                </div>
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">Balance</p>
                  <p className={`mt-0.5 text-sm sm:text-base font-bold ${fee.balance > 0 ? "text-rose-600" : "text-slate-900"}`}>
                    ${fee.balance.toLocaleString()}
                  </p>
                </div>
              </div>

              {/* Receipts Section */}
              {fee.payments.length ? (
                <div className="mt-3.5 pt-3 border-t border-slate-100 space-y-2">
                  <p className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                    <Receipt className="h-3.5 w-3.5 text-blue-600" /> Payment Receipts ({fee.payments.length})
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {fee.payments.map((payment) => (
                      <div
                        key={payment.receiptNumber}
                        className="flex items-center justify-between rounded-xl border border-slate-200/70 bg-white px-3 py-2 text-xs shadow-2xs"
                      >
                        <span className="font-mono font-semibold text-slate-700 flex items-center gap-1.5">
                          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                          #{payment.receiptNumber}
                        </span>
                        <strong className="font-bold text-emerald-700">${payment.amount.toLocaleString()}</strong>
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}
            </article>
          );
        })}

        {studentId && !fees.length && !error ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white py-12 text-center text-xs text-slate-500 shadow-sm">
            <Wallet className="mx-auto h-8 w-8 text-slate-400 mb-2" />
            <p className="font-semibold text-slate-700 text-sm">No fee invoices recorded</p>
            <p className="text-slate-400 mt-1">There are currently no fee schedules or outstanding balances for this child.</p>
          </div>
        ) : null}
      </div>
    </div>
  );
}

export function ParentDashboard() {
  const [params, setParams] = useSearchParams();
  const query = params.get("q")?.trim().toLowerCase() ?? "";
  const [children, setChildren] = useState<Child[]>([]);
  const [statusTab, setStatusTab] = useState<"ALL" | "ACTIVE" | "ALUMNI" | "TRANSFERRED">("ALL");
  const [error, setError] = useState("");

  useEffect(() => {
    api<Child[]>("/api/v1/parent/children")
      .then(setChildren)
      .catch((caught: unknown) => setError(caught instanceof Error ? caught.message : "Could not load children."));
  }, []);

  const activeCount = children.filter((c) => (c.status === "ACTIVE" || c.isReenrolled) && !c.isTransferred).length;
  const alumniCount = children.filter((c) => c.status === "ALUMNI" && !c.isTransferred).length;
  const transferredCount = children.filter((c) => !c.isReenrolled && (c.isTransferred || c.status === "TRANSFERRED")).length;

  const visible = children.filter((child) => {
    const isChildTransferred = Boolean(!child.isReenrolled && (child.isTransferred || child.status === "TRANSFERRED"));
    if (statusTab === "ACTIVE" && ((child.status !== "ACTIVE" && !child.isReenrolled) || isChildTransferred)) return false;
    if (statusTab === "ALUMNI" && (child.status !== "ALUMNI" || isChildTransferred)) return false;
    if (statusTab === "TRANSFERRED" && !isChildTransferred) return false;
    if (query && !`${child.name} ${child.permanentId} ${child.school} ${child.level} ${child.section} ${child.destinationSchool ?? ""}`.toLowerCase().includes(query)) return false;
    return true;
  });

  return (
    <div className="space-y-4 pb-10">
      {error ? <p className="rounded-2xl border border-rose-200 bg-rose-50/80 p-4 text-sm text-rose-800">{error}</p> : null}

      {/* Permanent Academic Records Archive Banner if parent account is archived */}
      {(children[0]?.guardianStatus === "ARCHIVED" || (children.length > 0 && activeCount === 0 && alumniCount > 0)) && (
        <div className="relative overflow-hidden rounded-3xl border border-blue-500/30 bg-gradient-to-br from-blue-600 via-blue-700 to-sky-600 p-6 text-white shadow-lg shadow-blue-600/15">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div className="flex items-start gap-4">
              <div className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-white/20 text-white ring-1 ring-white/25 backdrop-blur-xs">
                <GraduationCap className="h-6 w-6" />
              </div>
              <div>
                <div className="inline-flex items-center gap-2 rounded-full bg-white/15 px-3 py-0.5 text-xs font-bold text-white ring-1 ring-white/25">
                  <Archive className="h-3 w-3 text-blue-100" /> Permanent Academic Records Archive
                </div>
                <h3 className="mt-1.5 text-lg font-black text-white">
                  Alumni &amp; Historical Student Portal
                </h3>
                <p className="mt-1 text-xs text-blue-100 max-w-2xl leading-relaxed">
                  All your linked children have graduated or completed their programs. Your parent account remains permanently active with full, secure read-only access to official examination results, graduation transcripts, certificates, and historical attendance.
                </p>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Summary KPI Stats Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <article className="rounded-2xl border border-slate-200/90 bg-white p-3.5 sm:p-4 shadow-sm hover:shadow transition-shadow">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Total Children</span>
            <span className="grid h-8 w-8 place-items-center rounded-xl bg-blue-50 text-blue-600 ring-1 ring-blue-100">
              <Users className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-1.5 text-2xl font-black text-slate-900 tracking-tight">{children.length}</p>
          <p className="text-[11px] font-medium text-slate-400">Linked to your account</p>
        </article>

        <article className="rounded-2xl border border-slate-200/90 bg-white p-3.5 sm:p-4 shadow-sm hover:shadow transition-shadow">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-700">Active Students</span>
            <span className="grid h-8 w-8 place-items-center rounded-xl bg-emerald-50 text-emerald-600 ring-1 ring-emerald-100">
              <Check className="h-4 w-4 stroke-[3]" />
            </span>
          </div>
          <p className="mt-1.5 text-2xl font-black text-emerald-600 tracking-tight">{activeCount}</p>
          <p className="text-[11px] font-medium text-slate-400">Currently enrolled</p>
        </article>

        <article className="rounded-2xl border border-slate-200/90 bg-white p-3.5 sm:p-4 shadow-sm hover:shadow transition-shadow">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-blue-700">Alumni / Graduates</span>
            <span className="grid h-8 w-8 place-items-center rounded-xl bg-blue-50 text-blue-600 ring-1 ring-blue-100">
              <GraduationCap className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-1.5 text-2xl font-black text-blue-700 tracking-tight">{alumniCount}</p>
          <p className="text-[11px] font-medium text-slate-400">Permanent records archive</p>
        </article>

        <article className="rounded-2xl border border-slate-200/90 bg-white p-3.5 sm:p-4 shadow-sm hover:shadow transition-shadow">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-amber-700">Transferred</span>
            <span className="grid h-8 w-8 place-items-center rounded-xl bg-amber-50 text-amber-600 ring-1 ring-amber-100">
              <ArrowRightLeft className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-1.5 text-2xl font-black text-amber-700 tracking-tight">{transferredCount}</p>
          <p className="text-[11px] font-medium text-slate-400">Transferred out</p>
        </article>
      </div>

      {/* Clean Single-line Toolbar with Search and Filter Pills */}
      <section className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-b border-slate-200/80 pb-3">
        {/* Search bar for children */}
        <div className="relative min-w-[220px] max-w-xs">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={query}
            onChange={(e) => {
              const next = new URLSearchParams(params);
              if (e.target.value) {
                next.set("q", e.target.value);
              } else {
                next.delete("q");
              }
              setParams(next, { replace: true });
            }}
            placeholder="Search by name or ID..."
            className="h-9 w-full rounded-xl border border-slate-200 bg-white pl-8 pr-3 text-xs font-medium text-slate-800 placeholder:text-slate-400 shadow-2xs outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 transition-all"
          />
        </div>

        {/* Filter Pills Tabs */}
        <div className="flex flex-wrap items-center gap-1.5 self-start sm:self-auto">
          <div className="inline-flex items-center rounded-xl border border-slate-200 bg-slate-100/80 p-0.5 shadow-2xs">
            <button
              type="button"
              onClick={() => setStatusTab("ALL")}
              className={`rounded-lg px-2.5 py-1 text-xs font-bold transition-all ${statusTab === "ALL"
                ? "bg-white text-slate-900 shadow-xs"
                : "text-slate-600 hover:text-slate-900"
                }`}
            >
              All ({children.length})
            </button>
            <button
              type="button"
              onClick={() => setStatusTab("ACTIVE")}
              className={`rounded-lg px-2.5 py-1 text-xs font-bold transition-all ${statusTab === "ACTIVE"
                ? "bg-white text-emerald-700 shadow-xs"
                : "text-slate-600 hover:text-slate-900"
                }`}
            >
              Active ({activeCount})
            </button>
            <button
              type="button"
              onClick={() => setStatusTab("ALUMNI")}
              className={`rounded-lg px-2.5 py-1 text-xs font-bold transition-all ${statusTab === "ALUMNI"
                ? "bg-white text-blue-700 shadow-xs"
                : "text-slate-600 hover:text-slate-900"
                }`}
            >
              Alumni ({alumniCount})
            </button>
            <button
              type="button"
              onClick={() => setStatusTab("TRANSFERRED")}
              className={`rounded-lg px-2.5 py-1 text-xs font-bold transition-all ${statusTab === "TRANSFERRED"
                ? "bg-white text-amber-700 shadow-xs"
                : "text-slate-600 hover:text-slate-900"
                }`}
            >
              Transferred ({transferredCount})
            </button>
          </div>
        </div>
      </section>

      {/* Children Cards Grid - Compact, perfectly proportioned, with prominent visible shadow */}
      {!visible.length && !error ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white py-10 text-center text-xs text-slate-500 shadow-sm">
          No children match the selected filter.
        </div>
      ) : null}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5 gap-3.5 sm:gap-4">
        {visible.map((child) => {
          const initials = child.name
            .split(" ")
            .filter(Boolean)
            .slice(0, 2)
            .map((part) => part[0] ?? "")
            .join("")
            .toUpperCase();
          const role = parentRole(child.relationship);
          const isTransferred = Boolean(!child.isReenrolled && (child.isTransferred || child.status === "TRANSFERRED"));
          const isActive = (child.status === "ACTIVE" || Boolean(child.isReenrolled)) && !isTransferred;
          const isAlumni = child.status === "ALUMNI" && !isTransferred;

          return (
            <article
              key={child.id}
              className="group relative flex flex-col justify-between rounded-2xl border border-slate-200/90 bg-white p-3.5 sm:p-4 shadow-[0_4px_20px_rgba(0,0,0,0.08),0_1px_3px_rgba(0,0,0,0.06)] hover:shadow-[0_12px_28px_rgba(0,0,0,0.13),0_4px_8px_rgba(0,0,0,0.08)] hover:-translate-y-1 hover:border-blue-300/80 transition-all duration-300"
            >
              {/* Top Header Pill inside card */}
              <div className="flex items-center justify-end w-full mb-0.5">
                {isTransferred ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-bold text-amber-700 ring-1 ring-inset ring-amber-600/20">
                    <ArrowRightLeft className="h-3 w-3 text-amber-600" />
                    Transferred
                  </span>
                ) : isActive ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-bold text-emerald-700 ring-1 ring-inset ring-emerald-600/20">
                    <Check className="h-3 w-3 stroke-[3]" />
                    Active
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-2 py-0.5 text-[11px] font-bold text-blue-700 ring-1 ring-inset ring-blue-600/20">
                    <BadgeCheck className="h-3.5 w-3.5 text-blue-600" />
                    Graduated
                  </span>
                )}
              </div>

              {/* Centered Avatar with distinctive Green Tick / Amber Transfer / Blue Tick */}
              <div className="flex flex-col items-center text-center">
                <div className="relative mx-auto my-0.5">
                  {child.photoUrl ? (
                    <img
                      src={child.photoUrl}
                      alt={child.name}
                      className="h-14 w-14 sm:h-16 sm:w-16 rounded-full object-cover ring-3 ring-slate-100 shadow-sm"
                    />
                  ) : (
                    <div
                      className={`grid h-14 w-14 sm:h-16 sm:w-16 place-items-center rounded-full font-black text-sm sm:text-base tracking-wider ring-3 shadow-inner ${isTransferred
                        ? "bg-gradient-to-br from-amber-100 via-orange-50 to-amber-200 text-amber-800 ring-amber-100/90"
                        : isActive
                          ? "bg-gradient-to-br from-violet-100 via-purple-50 to-indigo-100 text-purple-700 ring-purple-100/90"
                          : "bg-gradient-to-br from-sky-100 via-blue-50 to-indigo-100 text-blue-700 ring-blue-100/90"
                        }`}
                    >
                      {initials}
                    </div>
                  )}

                  {/* Distinctive Status Badge at Avatar Bottom-Right */}
                  {isTransferred ? (
                    <span
                      className="absolute -bottom-0.5 -right-0.5 grid h-5 w-5 place-items-center rounded-full bg-amber-500 text-white ring-2 ring-white shadow-xs"
                      title="Transferred Out (La Wareejiyey)"
                    >
                      <ArrowRightLeft className="h-3 w-3" />
                    </span>
                  ) : isActive ? (
                    <span
                      className="absolute -bottom-0.5 -right-0.5 grid h-5 w-5 place-items-center rounded-full bg-emerald-500 text-white ring-2 ring-white shadow-xs"
                      title="Active Enrolled (Green Tick)"
                    >
                      <Check className="h-3 w-3 stroke-[3]" />
                    </span>
                  ) : (
                    <span
                      className="absolute -bottom-0.5 -right-0.5 grid h-5 w-5 place-items-center rounded-full bg-blue-600 text-white ring-2 ring-white shadow-xs"
                      title="Graduated / Alumni (Blue Tick)"
                    >
                      <Check className="h-3 w-3 stroke-[3]" />
                    </span>
                  )}
                </div>

                {/* Student Full Name */}
                <h3 className="mt-1.5 text-sm sm:text-base font-bold text-slate-900 truncate max-w-full capitalize tracking-tight" title={child.name}>
                  {child.name}
                </h3>

                {/* Student ID */}
                <p className="font-mono text-[11px] font-medium text-slate-400 mt-0.5">
                  {child.permanentId}
                </p>

                {child.isReenrolled && !isTransferred ? (
                  <span className="mt-1 inline-flex items-center gap-1 rounded-md bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700 ring-1 ring-inset ring-emerald-600/20">
                    <Check className="h-2.5 w-2.5 stroke-[3]" /> Re-enrolled
                  </span>
                ) : null}

                {/* Parent Relationship - Bold and clearly placed below ID */}
                <div className="mt-1">
                  <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-bold text-slate-700 ring-1 ring-slate-200/80 shadow-2xs">
                    {role?.label ?? child.relationship ?? "Guardian"}
                  </span>
                </div>
              </div>

              {/* Middle Placement Box (School, Class & Year) */}
              <div className="my-2.5 rounded-xl bg-slate-50/90 border border-slate-100 p-2 sm:p-2.5 text-center space-y-0.5">
                <div className="flex items-center justify-center gap-1 text-[11px] sm:text-xs font-bold text-slate-700">
                  <span className={`h-1.5 w-1.5 rounded-full shrink-0 ${isTransferred ? "bg-amber-500" : isActive ? "bg-emerald-500 animate-pulse" : "bg-rose-500"}`} />
                  <School className="h-3 w-3 text-blue-600 shrink-0" />
                  <span className="truncate" title={formatBranch(child.school).fullTitleSomali}>
                    {formatBranch(child.school).branchNameSomali} ({formatBranch(child.school).institution})
                  </span>
                </div>
                <p className="text-[10px] sm:text-[11px] text-slate-500 font-medium truncate">
                  {isTransferred && child.destinationSchool
                    ? `To: ${child.destinationSchool}`
                    : `${child.level ? `${child.level} · Sec ${child.section}` : "Enrolled"} ${child.year ? `(${child.year})` : ""}`}
                </p>
              </div>

              {/* Real Data Metric Tags Row (Compact & Clean) */}
              <div className="flex flex-wrap items-center justify-center gap-1 text-[11px]">
                {isTransferred ? (
                  <>
                    <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[10px] sm:text-[11px] font-bold text-amber-700 ring-1 ring-inset ring-amber-600/20">
                      <ArrowRightLeft className="h-3 w-3 text-amber-600" /> Transferred Out
                    </span>
                    {child.certificateNumber ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] sm:text-[11px] font-semibold text-slate-700" title="Transfer Certificate">
                        Cert #{child.certificateNumber}
                      </span>
                    ) : null}
                  </>
                ) : isActive ? (
                  <>
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] sm:text-[11px] font-bold text-emerald-700 ring-1 ring-inset ring-emerald-600/20">
                      <CheckCircle2 className="h-3 w-3 text-emerald-600" />
                      {child.attendanceRate !== null && child.attendanceRate !== undefined
                        ? `${child.attendanceRate}% Attend`
                        : "Attendance Active"}
                    </span>
                    {child.publishedExamsCount && child.publishedExamsCount > 0 ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-2 py-0.5 text-[10px] sm:text-[11px] font-bold text-blue-700 ring-1 ring-inset ring-blue-600/20">
                        <GraduationCap className="h-3 w-3 text-blue-600" /> {child.publishedExamsCount} Results
                      </span>
                    ) : child.rollNumber != null ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] sm:text-[11px] font-semibold text-slate-700">
                        Roll #{child.rollNumber}
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] sm:text-[11px] font-semibold text-slate-700">
                        Enrolled
                      </span>
                    )}
                  </>
                ) : (
                  <>
                    <span className="inline-flex items-center gap-1 rounded-full bg-purple-50 px-2 py-0.5 text-[10px] sm:text-[11px] font-bold text-purple-700 ring-1 ring-inset ring-purple-600/20">
                      <Sparkles className="h-3 w-3 text-purple-600" /> Class {child.graduationYear || (child.year ? child.year.slice(0, 4) : "2024")}
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-2 py-0.5 text-[10px] sm:text-[11px] font-bold text-blue-700 ring-1 ring-inset ring-blue-600/20">
                      <BadgeCheck className="h-3 w-3 text-blue-600" /> Certified
                    </span>
                  </>
                )}
              </div>

              {/* Bottom Action Buttons (Compact height) */}
              <div className="mt-3 pt-2.5 border-t border-slate-100 flex items-center gap-1.5">
                <Link
                  to={`/parent/children/${child.id}`}
                  className="flex-1 inline-flex items-center justify-center gap-1 rounded-xl border border-slate-200 bg-white py-1.5 px-2.5 text-xs font-bold text-slate-700 shadow-2xs hover:bg-slate-50 hover:border-slate-300 transition-colors"
                >
                  View Student Portal <ChevronRight className="h-3.5 w-3.5 text-slate-400 group-hover:translate-x-0.5 transition-transform" />
                </Link>
                <Link
                  to={`/parent/attendance?child=${child.id}`}
                  title="View Child Attendance"
                  className="grid h-8 w-8 shrink-0 place-items-center rounded-xl border border-slate-200 bg-slate-50 text-slate-600 hover:bg-blue-50 hover:text-blue-600 hover:border-blue-200 shadow-2xs transition-colors"
                >
                  <CalendarCheck2 className="h-3.5 w-3.5" />
                </Link>
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}

export function ParentChildPage() {
  const { studentId } = useParams();
  const [profile, setProfile] = useState<ChildProfile | null>(null);
  const [relationship, setRelationship] = useState("");
  const [error, setError] = useState("");
  const [resultYear, setResultYear] = useState("all");
  const [viewingPhoto, setViewingPhoto] = useState<string | null>(null);
  const [fees, setFees] = useState<Array<{ id: string; title: string; balance: number; status: string; school: string; year: string }>>([]);
  const [conductReports, setConductReports] = useState<Array<{
    id: string;
    reportNumber: string;
    category: string;
    severity: string;
    isPositive: boolean;
    title: string;
    incidentDate: string;
    description: string;
    status: string;
    resolutionNotes: string | null;
    academicYear?: string;
    classLabel?: string;
    sectionName?: string;
    fine?: {
      id: string;
      invoiceNumber: string;
      fineCategory: string | null;
      fineCategoryLabel: string;
      fineReason: string | null;
      amountUsd: number;
      paidUsd: number;
      remainingUsd: number;
      dueDate: string | null;
      status: string;
    } | null;
    timeline: Array<{ id: string; actionType: string; comment: string | null; createdAt: string }>;
    attachments: Array<{ id: string; title: string; originalName: string; sizeBytes: number }>;
  }>>([]);

  useEffect(() => {
    Promise.all([
      api<ChildProfile>(`/api/v1/parent/children/${studentId}`),
      api<Child[]>("/api/v1/parent/children"),
      api<Array<{ id: string; title: string; balance: number; status: string; school: string; year: string }>>(`/api/v1/parent/children/${studentId}/fees`),
      api<{ studentName: string; reports: any[] }>(`/api/v1/parent/children/${studentId}/conduct`).catch(() => ({ studentName: "", reports: [] })),
    ])
      .then(([childProfile, children, feeRows, conductData]) => {
        setProfile(childProfile);
        setRelationship(children.find((child) => child.id === studentId)?.relationship ?? "");
        setFees(feeRows);
        setConductReports(conductData.reports || []);
      })
      .catch((caught: unknown) => setError(caught instanceof Error ? caught.message : "Could not load this child."));
  }, [studentId]);

  if (error) return <p className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-600">{error}</p>;
  if (!profile) return <p className="text-sm text-slate-500">Loading child...</p>;

  const nameParts = profile.name.split(" ").filter(Boolean);
  const initials = `${nameParts[0]?.[0] ?? ""}${nameParts.at(-1)?.[0] ?? ""}`.toUpperCase();
  const role = parentRole(relationship);
  const genderLabel = profile.gender === "FEMALE" ? "Female" : profile.gender === "MALE" ? "Male" : profile.gender;
  const current = profile.enrollments.find((item) => item.status === "ACTIVE") ?? profile.enrollments[0];
  const history = current ? [current, ...profile.enrollments.filter((item) => item !== current)] : [];
  const resultRows = resultYear === "all" ? history : history.filter((item) => item.id === resultYear);
  const hasActiveEnrollment = profile.enrollments.some((item) => item.status === "ACTIVE");
  const isTransferred = !hasActiveEnrollment && Boolean(!profile.isReenrolled && (profile.isTransferred || profile.status === "TRANSFERRED"));
  const statusTone = (status: string) => {
    if (status === "TRANSFERRED") return "bg-amber-50 text-amber-700 ring-1 ring-amber-600/20";
    if (status === "ACTIVE") return "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-600/20";
    if (status === "ALUMNI" || status === "PROMOTED") return "bg-blue-50 text-blue-700 ring-1 ring-blue-600/20";
    return "bg-slate-100 text-slate-600";
  };

  return (
    <div className="space-y-5">
      {/* Transferred Alert Banner */}
      {isTransferred ? (
        <section className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50/90 p-4 text-amber-900 shadow-xs">
          <div className="flex items-start gap-3">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-amber-100 text-amber-700 ring-1 ring-amber-200">
              <ArrowRightLeft className="h-5 w-5" />
            </span>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-sm font-bold text-amber-950">Ardaygan waa la wareejiyey / Student Transferred</h3>
                {profile.transferDetails?.certificateNumber ? (
                  <span className="rounded-md bg-white/80 px-2 py-0.5 font-mono text-[11px] font-bold text-amber-800 ring-1 ring-amber-300">
                    TC #{profile.transferDetails.certificateNumber}
                  </span>
                ) : null}
              </div>
              <p className="mt-1 text-xs text-amber-800">
                Ardaygan waxaa laga wareejiyey dugsiga{" "}
                {profile.transferDetails?.destinationSchool ? (
                  <>
                    waxaana loo wareejiyey <strong>{profile.transferDetails.destinationSchool}</strong>.
                  </>
                ) : (
                  "dugsi kale."
                )}{" "}
                Dhammaan xogtii hore ee natiijooyinka imtixaanaadka iyo xaadiriska ardayga waxay u kaydsan yihiin si buuxda.
              </p>
            </div>
          </div>
        </section>
      ) : null}

      {/* Re-enrollment Notice Banner */}
      {!isTransferred && (profile.isReenrolled || (hasActiveEnrollment && profile.transferDetails)) ? (
        <section className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 rounded-2xl border border-emerald-200 bg-emerald-50/90 p-4 text-emerald-900 shadow-xs">
          <div className="flex items-start gap-3">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-emerald-100 text-emerald-700 ring-1 ring-emerald-200">
              <Check className="h-5 w-5 stroke-[2.5]" />
            </span>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-sm font-bold text-emerald-950">Re-enrollment Approved</h3>
                <span className="rounded-md bg-white/80 px-2 py-0.5 text-[11px] font-bold text-emerald-800 ring-1 ring-emerald-300">
                  Active
                </span>
                {profile.transferDetails?.certificateNumber ? (
                  <span className="rounded-md bg-white/80 px-2 py-0.5 font-mono text-[11px] font-bold text-slate-600 ring-1 ring-slate-200">
                    Previous TC #{profile.transferDetails.certificateNumber}
                  </span>
                ) : null}
              </div>
              <p className="mt-1 text-xs text-emerald-800">
                {profile.reenrollmentMessage ||
                  "Your child's re-enrollment has been approved. You can now access current academic information, attendance, and all historical records below."}
              </p>
            </div>
          </div>
        </section>
      ) : null}

      <article className="flex flex-col gap-4 rounded-3xl border border-slate-200/90 bg-white p-4 sm:p-5 shadow-sm xl:flex-row xl:items-center">
        <div className="flex min-w-0 flex-1 items-start sm:items-center gap-4">
          {/* Enhanced Avatar with Click-to-Zoom Lightbox */}
          <div className="relative group shrink-0">
            {profile.photoUrl ? (
              <button
                type="button"
                onClick={() => setViewingPhoto(profile.photoUrl)}
                className="relative block h-16 w-16 sm:h-20 sm:w-20 rounded-2xl overflow-hidden ring-2 ring-blue-100 hover:ring-blue-400 shadow-md transition-all duration-200 transform group-hover:scale-105 cursor-pointer focus:outline-none"
                title="Click to view full image"
              >
                <img src={profile.photoUrl} alt={profile.name} className="h-full w-full object-cover" />
                <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity grid place-items-center text-white">
                  <Eye className="h-5 w-5 drop-shadow" />
                </div>
              </button>
            ) : (
              <span className="grid h-16 w-16 sm:h-20 sm:w-20 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-blue-600 to-indigo-600 text-lg sm:text-xl font-bold text-white shadow-md ring-2 ring-blue-100">
                {initials}
              </span>
            )}
          </div>

          <div className="min-w-0 flex-1">
            {/* Line 1: Name and Active status badge */}
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-xl sm:text-2xl font-black text-slate-950 tracking-tight">{profile.name}</h2>
              <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${statusTone(profile.status)}`}>
                <span className="h-1.5 w-1.5 rounded-full bg-current" />
                {profile.status}
              </span>
            </div>

            {/* Line 2: Student ID Badge on its own row */}
            {profile.permanentId && (
              <div className="mt-1.5">
                <span className="inline-flex items-center gap-1.5 rounded-lg bg-blue-50/80 px-2.5 py-0.5 font-mono text-xs font-bold text-blue-700 ring-1 ring-blue-200 shadow-2xs">
                  <Hash className="h-3 w-3 text-blue-500" />
                  Student ID: {profile.permanentId}
                </span>
              </div>
            )}

            {/* Line 3: Date of birth, gender, NIRA, and Father/Mother relationship */}
            <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs sm:text-sm">
              <span className="inline-flex items-center gap-1.5 font-bold text-slate-700">
                <CalendarDays className="h-4 w-4 text-slate-400" />
                {formatBirth(profile.dateOfBirth)}
              </span>
              <span className="inline-flex items-center gap-1.5 font-bold text-violet-700">
                <UserRound className="h-4 w-4 text-violet-400" />
                {genderLabel}
              </span>
              <span className="inline-flex items-center gap-1.5 font-bold text-slate-800">
                <IdCard className="h-4 w-4 text-slate-500" />
                NIRA: {profile.nationalId || "—"}
              </span>
              {role ? <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${role.className}`}>{role.label}</span> : null}
            </div>

            {/* Line 4: Current School, Class, Section, and Roll */}
            {current ? (
              <p className="mt-2 flex items-center gap-1.5 text-xs sm:text-sm font-bold text-slate-700">
                <GraduationCap className="h-4 w-4 text-blue-600 shrink-0" />
                <span>
                  {isTransferred && profile.transferDetails?.destinationSchool
                    ? `Transferred from ${formatBranch(current.school).branchNameSomali} to ${profile.transferDetails.destinationSchool}`
                    : `${formatBranch(current.school).fullTitleSomali} · ${current.level} — Section ${current.section} · Roll #${current.rollNumber ?? 1}`}
                </span>
              </p>
            ) : null}
          </div>
        </div>

        {/* Right 3 KPI Info Cards */}
        {current ? (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 flex-1 lg:max-w-xl">
            <div className="rounded-2xl border border-slate-200/80 bg-slate-50/60 p-3 sm:p-3.5 flex flex-col justify-between shadow-2xs" title={formatBranch(current.school).fullTitleSomali}>
              <div className="grid h-8 w-8 place-items-center rounded-xl bg-blue-50 text-blue-600 ring-1 ring-blue-100">
                <School className="h-4 w-4" />
              </div>
              <p className="mt-2 text-[11px] font-semibold text-slate-500">
                {isTransferred ? "Source school" : "Current school"}
              </p>
              <div>
                <p className="text-xs sm:text-sm font-extrabold text-slate-900 leading-tight">
                  {formatBranch(current.school).branchNameSomali}
                </p>
                <p className="text-[10px] font-medium text-slate-500">
                  {formatBranch(current.school).institution}
                </p>
              </div>
            </div>
            <div className="rounded-2xl border border-slate-200/80 bg-slate-50/60 p-3 sm:p-3.5 flex flex-col justify-between shadow-2xs">
              <div className="grid h-8 w-8 place-items-center rounded-xl bg-blue-50 text-blue-600 ring-1 ring-blue-100">
                <BookOpen className="h-4 w-4" />
              </div>
              <p className="mt-2 text-[11px] font-semibold text-slate-500">
                {isTransferred ? "Last class" : "Current class"}
              </p>
              <p className="text-xs sm:text-sm font-extrabold text-slate-900 leading-tight">
                {current.level} · Section {current.section}
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200/80 bg-slate-50/60 p-3 sm:p-3.5 flex flex-col justify-between shadow-2xs">
              <div className="grid h-8 w-8 place-items-center rounded-xl bg-blue-50 text-blue-600 ring-1 ring-blue-100">
                <CalendarDays className="h-4 w-4" />
              </div>
              <p className="mt-2 text-[11px] font-semibold text-slate-500">
                {isTransferred ? "Transfer Status" : "Academic year"}
              </p>
              <p className="text-xs sm:text-sm font-extrabold text-slate-900 leading-tight">
                {isTransferred ? "Transferred Out" : current.year}
              </p>
            </div>
          </div>
        ) : null}
      </article>

      {/* Branch Contact Details Card for this child's current active branch */}
      <BranchContactCard
        contact={profile.branchContact}
        title="Branch Contact Details"
        subtitle={
          profile.branchContact
            ? `Official office contact for ${profile.branchContact.branchNameSomali}`
            : "Branch contact for this student's current enrollment"
        }
        emptyMessage={
          isTransferred
            ? "This student has no active branch enrollment."
            : "Branch contact details are not available for this student."
        }
      />

      <section>
        <div className="mb-3 flex items-center gap-2"><Users className="h-4 w-4 text-blue-600" /><div><h3 className="text-sm font-semibold text-slate-900">Enrollment history</h3><p className="text-xs text-slate-500">A summary of your child's enrollment records across different schools and academic years.</p></div></div>
        <div className="mt-4 space-y-3">
          {history.map((enrollment, index) => {
            const label = index === 0 ? "Current" : index === 1 ? "Previous" : "Earlier";
            return (
              <div key={enrollment.id} className="grid grid-cols-[4.5rem_1fr] gap-3">
                <div className="flex flex-col items-center pt-4">
                  <span className={`text-[11px] font-bold ${index === 0 ? "text-blue-600" : "text-slate-400"}`}>{label}</span>
                  <span className={`mt-1.5 h-3.5 w-3.5 rounded-full ${index === 0 ? "bg-blue-600 ring-4 ring-blue-100" : "border-2 border-blue-400 bg-white"}`} />
                  {index < history.length - 1 ? <span className="mt-1 w-px flex-1 bg-slate-200" /> : null}
                </div>
                <article className="flex flex-col gap-3 rounded-2xl border border-slate-200/90 bg-white p-4 shadow-sm md:flex-row md:items-center md:justify-between hover:shadow-md transition-shadow">
                  <div className="flex min-w-0 items-center gap-3.5">
                    <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl ring-1 ${index === 0 ? "bg-blue-50 text-blue-600 ring-blue-200" : "bg-purple-50 text-purple-600 ring-purple-200"}`}>
                      <School className="h-5 w-5" />
                    </span>
                    <div className="min-w-0">
                      <p className="font-extrabold text-slate-900 text-sm sm:text-base">
                        {formatBranch(enrollment.school).fullTitleSomali}
                      </p>
                      <p className="mt-0.5 text-xs text-slate-500 font-medium">
                        {enrollment.year} · {enrollment.level} · Section {enrollment.section} · Roll {enrollment.rollNumber}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-4 shrink-0">
                    <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold ring-1 ring-inset ${enrollment.status === "ACTIVE"
                      ? "bg-emerald-50 text-emerald-700 ring-emerald-600/20"
                      : "bg-blue-50 text-blue-700 ring-blue-600/20"
                      }`}>
                      <span className="h-1.5 w-1.5 rounded-full bg-current" />
                      {enrollment.status}
                    </span>

                    <div className="hidden sm:block text-left min-w-[120px]">
                      <p className="flex items-center gap-1 text-[11px] font-medium text-slate-400">
                        <CalendarDays className="h-3.5 w-3.5" /> Attendance
                      </p>
                      <p className="text-xs font-bold text-slate-700">
                        {enrollment.attendance.length ? `${enrollment.attendance.length} recent marks` : "No attendance yet."}
                      </p>
                    </div>

                    <Link
                      to={`/parent/attendance?child=${studentId}`}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-blue-50 text-blue-700 hover:bg-blue-100 px-3.5 py-2 text-xs font-bold border border-blue-200/70 shadow-2xs transition-colors"
                    >
                      <BarChart3 className="h-3.5 w-3.5" />
                      Attendance report
                    </Link>

                    <ChevronRight className="h-4 w-4 text-slate-300" />
                  </div>
                </article>
              </div>
            );
          })}
        </div>
      </section>

      <section className="rounded-3xl border border-slate-200/90 bg-white p-4 sm:p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3 mb-4">
          <div className="flex items-center gap-2.5">
            <span className="grid h-8 w-8 place-items-center rounded-xl bg-blue-50 text-blue-600 ring-1 ring-blue-100">
              <BarChart3 className="h-4 w-4" />
            </span>
            <div>
              <h3 className="text-sm font-bold text-slate-900">Examination results</h3>
              <p className="text-xs text-slate-500">View your child's examination results by academic year and term.</p>
            </div>
          </div>
          <label className="text-xs font-bold text-slate-600">
            <select
              className="rounded-xl border border-slate-200 bg-slate-50/80 px-3 py-1.5 text-xs font-bold text-slate-800 shadow-2xs outline-none focus:border-blue-500 focus:bg-white transition-all cursor-pointer"
              value={resultYear}
              onChange={(event) => setResultYear(event.target.value)}
            >
              <option value="all">All Years</option>
              {history.map((enrollment) => (
                <option key={enrollment.id} value={enrollment.id}>{enrollment.year}</option>
              ))}
            </select>
          </label>
        </div>

        <div className="space-y-4">
          {resultRows.map((enrollment) => (
            <article key={enrollment.id} className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-2xs">
              <header className="flex items-center gap-2 border-b border-slate-100 bg-slate-50/50 px-4 py-2.5 text-xs font-bold text-slate-800">
                <School className="h-4 w-4 text-blue-600" />
                Academic Year {enrollment.year} · {enrollment.level} · Section {enrollment.section} ({formatBranch(enrollment.school).branchNameSomali} · {formatBranch(enrollment.school).institution})
              </header>
              {enrollment.examination && (enrollment.examination.term1.subjectCount > 0 || enrollment.examination.term2.subjectCount > 0) ? (
                <div className="grid gap-4 p-4 xl:grid-cols-3">
                  <TermResultCard term={enrollment.examination.term1} tone="blue" />
                  <TermResultCard term={enrollment.examination.term2} tone="violet" />
                  <OverallResultCard
                    year={enrollment.year}
                    term1={enrollment.examination.term1}
                    term2={enrollment.examination.term2}
                    overall={enrollment.examination.overall}
                    promotionDecision={enrollment.promotionDecision}
                  />
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-4">
                  <div className="flex items-center justify-between rounded-xl bg-slate-50/70 border border-slate-100 p-3">
                    <div className="flex items-center gap-2.5">
                      <span className="grid h-8 w-8 place-items-center rounded-lg bg-blue-600 text-white shadow-2xs">
                        <FileText className="h-4 w-4" />
                      </span>
                      <span className="text-xs font-bold text-slate-900">Term 1</span>
                    </div>
                    <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-500">
                      Not available
                    </span>
                  </div>
                  <div className="flex items-center justify-between rounded-xl bg-slate-50/70 border border-slate-100 p-3">
                    <div className="flex items-center gap-2.5">
                      <span className="grid h-8 w-8 place-items-center rounded-lg bg-violet-600 text-white shadow-2xs">
                        <FileText className="h-4 w-4" />
                      </span>
                      <span className="text-xs font-bold text-slate-900">Term 2</span>
                    </div>
                    <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-500">
                      Not available
                    </span>
                  </div>
                  <div className="flex items-center justify-between rounded-xl bg-slate-50/70 border border-slate-100 p-3">
                    <div className="flex items-center gap-2.5">
                      <span className="grid h-8 w-8 place-items-center rounded-lg bg-blue-600 text-white shadow-2xs">
                        <BarChart3 className="h-4 w-4" />
                      </span>
                      <span className="text-xs font-bold text-slate-900">Overall academic year average</span>
                    </div>
                    <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-500">
                      Not available
                    </span>
                  </div>
                </div>
              )}
            </article>
          ))}
        </div>
      </section>
      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2">
            <Award className="h-5 w-5 text-indigo-600" />
            <div>
              <h3 className="text-sm font-semibold text-slate-900">Conduct & Student Welfare</h3>
              <p className="text-xs text-slate-500">Official conduct recognitions, merits, and school welfare communications.</p>
            </div>
          </div>
          <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-bold text-indigo-700">
            {conductReports.length} {conductReports.length === 1 ? "Notice" : "Notices"}
          </span>
        </div>

        {conductReports.length === 0 ? (
          <p className="py-6 text-center text-sm text-slate-500">No conduct or welfare notices currently published for this child.</p>
        ) : (
          <div className="mt-4 space-y-3">
            {conductReports.map((report) => (
              <div
                key={report.id}
                className={`rounded-xl border p-4 transition ${report.isPositive
                  ? "border-emerald-200 bg-emerald-50/30"
                  : "border-slate-200 bg-slate-50/40"
                  }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-200/60 pb-3">
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-bold ${report.isPositive
                          ? "bg-emerald-100 text-emerald-800"
                          : "bg-blue-100 text-blue-800"
                          }`}
                      >
                        {report.isPositive ? <Award className="h-3.5 w-3.5" /> : <FileText className="h-3.5 w-3.5" />}
                        {report.category.replace(/_/g, " ")}
                      </span>
                      {report.reportNumber && (
                        <span className="rounded-md bg-white border border-slate-200 px-2 py-0.5 text-[11px] font-mono font-bold text-slate-700">
                          {report.reportNumber}
                        </span>
                      )}
                      {report.status && (
                        <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-bold text-indigo-700">
                          {String(report.status).replace(/_/g, " ")}
                        </span>
                      )}
                    </div>
                    <h4 className="text-base sm:text-lg font-extrabold text-slate-900 leading-snug">{report.title}</h4>
                    <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-slate-600">
                      {profile?.name && <span>{profile.name}</span>}
                      {profile?.permanentId && (
                        <>
                          <span>·</span>
                          <span className="font-mono font-semibold text-slate-800">{profile.permanentId}</span>
                        </>
                      )}
                      {report.academicYear && (
                        <>
                          <span>·</span>
                          <span>{report.academicYear}</span>
                        </>
                      )}
                      {report.classLabel && (
                        <>
                          <span>·</span>
                          <span>{report.classLabel}{report.sectionName ? ` · Section ${report.sectionName}` : ""}</span>
                        </>
                      )}
                    </div>
                  </div>
                  <span className="text-xs font-semibold text-slate-500 shrink-0">
                    {new Date(report.incidentDate).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}
                  </span>
                </div>

                <p className="mt-2.5 text-xs text-slate-700 leading-relaxed whitespace-pre-wrap">{report.description}</p>

                {report.resolutionNotes && (
                  <div className="mt-2.5 rounded-lg bg-white p-2.5 border border-slate-200 text-xs text-slate-700">
                    <span className="font-semibold text-slate-800">School Action / Outcome: </span>
                    {report.resolutionNotes}
                  </div>
                )}

                {report.fine && (
                  <div className="mt-2.5 rounded-xl border border-amber-200 bg-amber-50/70 p-3 space-y-2 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-extrabold text-amber-900">
                        Disciplinary Fine · {report.fine.fineCategoryLabel}
                      </span>
                      <span className="rounded-full bg-white border border-amber-200 px-2.5 py-0.5 text-[10px] font-bold text-amber-800">
                        {report.fine.invoiceNumber} · {report.fine.status}
                      </span>
                    </div>
                    <div className="grid grid-cols-3 gap-2 rounded-lg bg-white p-2 border border-amber-100">
                      <div>
                        <span className="block text-[10px] font-bold uppercase text-slate-400">Fine Amount</span>
                        <span className="font-black text-slate-900">${report.fine.amountUsd.toLocaleString("en-US")}</span>
                      </div>
                      <div>
                        <span className="block text-[10px] font-bold uppercase text-emerald-600">Paid</span>
                        <span className="font-black text-emerald-700">${report.fine.paidUsd.toLocaleString("en-US")}</span>
                      </div>
                      <div>
                        <span className="block text-[10px] font-bold uppercase text-rose-500">Remaining</span>
                        <span className="font-black text-rose-600">${report.fine.remainingUsd.toLocaleString("en-US")}</span>
                      </div>
                    </div>
                    {(report.fine.fineReason || report.fine.dueDate) && (
                      <p className="text-[11px] text-amber-900/90">
                        {report.fine.fineReason ? report.fine.fineReason : ""}
                        {report.fine.dueDate ? ` · Due ${new Date(report.fine.dueDate).toLocaleDateString()}` : ""}
                      </p>
                    )}
                  </div>
                )}

                {report.attachments.length > 0 && (
                  <div className="mt-2.5 flex flex-wrap gap-2 pt-2 border-t border-slate-200/50">
                    {report.attachments.map((att) => (
                      <a
                        key={att.id}
                        href={`/api/v1/conduct/attachments/${att.id}`}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs text-indigo-600 hover:bg-slate-50"
                      >
                        <Paperclip className="h-3 w-3" />
                        {att.title || att.originalName}
                      </a>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </section>
      <section>
        <article className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-sm space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900">Fees &amp; Billing Summary</h3>
              <p className="text-xs text-slate-500">Recent invoices and balances for this child ({fees.length} record(s))</p>
            </div>
            <Link
              to="/parent/fees"
              className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 px-3 py-1.5 text-xs font-bold text-white shadow-2xs transition"
            >
              Open Full Fees Portal
            </Link>
          </div>
          {fees.length ? (
            <div className="overflow-x-auto max-h-80 overflow-y-auto rounded-xl border border-slate-100">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-[11px] font-bold uppercase text-slate-500 border-b border-slate-100 sticky top-0">
                  <tr>
                    <th className="px-3.5 py-2.5">Fee Item</th>
                    <th className="px-3.5 py-2.5">Branch</th>
                    <th className="px-3.5 py-2.5">Academic Year</th>
                    <th className="px-3.5 py-2.5 text-right">Balance</th>
                    <th className="px-3.5 py-2.5 text-center">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {fees.map((fee) => (
                    <tr key={fee.id} className="hover:bg-slate-50/70">
                      <td className="px-3.5 py-2.5 font-semibold text-slate-900">{fee.title}</td>
                      <td className="px-3.5 py-2.5 text-slate-600">{fee.school}</td>
                      <td className="px-3.5 py-2.5 font-medium text-slate-600">{fee.year}</td>
                      <td className={`px-3.5 py-2.5 text-right font-bold ${fee.balance > 0 ? "text-rose-600" : "text-emerald-700"}`}>
                        ${fee.balance.toLocaleString()}
                      </td>
                      <td className="px-3.5 py-2.5 text-center">
                        <span className={`inline-flex rounded-full border px-2.5 py-0.5 text-[10px] font-bold ${fee.status === "PAID"
                          ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                          : fee.status === "PARTIALLY_PAID" || fee.status === "PARTIAL"
                            ? "bg-amber-50 text-amber-700 border-amber-200"
                            : fee.status === "WAIVED"
                              ? "bg-indigo-50 text-indigo-700 border-indigo-200"
                              : "bg-rose-50 text-rose-700 border-rose-200"
                          }`}>
                          {fee.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="py-4 text-center text-xs text-slate-500">No fee records yet.</p>
          )}
        </article>
      </section>

      {/* Full Size Student Photo Lightbox Modal */}
      {viewingPhoto && (
        <div
          className="fixed inset-0 z-50 grid place-items-center bg-slate-950/80 backdrop-blur-md p-4 animate-in fade-in duration-150"
          onClick={() => setViewingPhoto(null)}
        >
          <div
            className="relative max-w-lg w-full rounded-3xl bg-white p-5 shadow-2xl border border-slate-100 overflow-hidden animate-in zoom-in-95 duration-150"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2.5">
                <div className="grid h-8 w-8 place-items-center rounded-xl bg-blue-50 text-blue-600">
                  <UserRound className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="font-bold text-slate-900 text-sm">{profile.name}</h3>
                  {profile.permanentId && (
                    <p className="font-mono text-xs text-slate-500">ID: {profile.permanentId}</p>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setViewingPhoto(null)}
                className="rounded-xl p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 transition"
                title="Close"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="mt-4 overflow-hidden rounded-2xl bg-slate-900 flex items-center justify-center min-h-[300px] max-h-[70vh]">
              <img
                src={viewingPhoto}
                alt={profile.name}
                className="max-h-[70vh] w-auto max-w-full object-contain"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export function ParentResultsPage() {
  const navigate = useNavigate();
  const [children, setChildren] = useState<Child[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    api<Child[]>("/api/v1/parent/children")
      .then((data) => {
        setChildren(data);
        if (data.length === 1) {
          navigate(`/parent/children/${data[0].id}`, { replace: true });
        } else {
          setLoading(false);
        }
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : "Khalad baa dhacay");
        setLoading(false);
      });
  }, [navigate]);

  if (loading) {
    return (
      <div className="flex h-64 items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-blue-600 border-t-transparent" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-xs font-semibold text-rose-800 flex items-center gap-2">
        <AlertCircle className="h-4 w-4 text-rose-600 shrink-0" />
        <span>{error}</span>
      </div>
    );
  }

  if (children.length === 0) {
    return (
      <div className="rounded-3xl border border-slate-200/90 bg-white p-8 text-center shadow-xs">
        <GraduationCap className="mx-auto h-10 w-10 text-slate-300" />
        <h3 className="mt-2 text-base font-bold text-slate-900">Arday laguma helin</h3>
        <p className="mt-1 text-xs text-slate-500">Wax arday ah laguma helin xisaabtaada waalidka.</p>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="border-b border-slate-200/80 pb-3">
        <h1 className="text-xl font-black text-slate-900 tracking-tight">Natiijooyinka Imtixaanka ee Carruurta</h1>
        <p className="text-xs text-slate-500">Dooro ilmahaaga si aad u eegto buundooyinka iyo natiijooyinka imtixaannada oo faahfaahsan.</p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {children.map((child) => (
          <Link
            key={child.id}
            to={`/parent/children/${child.id}`}
            className="group block rounded-3xl border border-slate-200/80 bg-white p-5 shadow-xs transition hover:border-blue-400 hover:shadow-md"
          >
            <div className="flex items-center gap-3.5">
              {child.photoUrl ? (
                <img src={child.photoUrl} alt={child.name} className="h-14 w-14 rounded-2xl object-cover ring-2 ring-blue-100" />
              ) : (
                <div className="grid h-14 w-14 place-items-center rounded-2xl bg-gradient-to-br from-blue-600 to-indigo-600 text-white font-black text-lg">
                  {child.name.slice(0, 2).toUpperCase()}
                </div>
              )}
              <div className="min-w-0 flex-1">
                <h3 className="font-extrabold text-slate-900 group-hover:text-blue-600 transition truncate">{child.name}</h3>
                <p className="font-mono text-xs font-bold text-blue-700">{child.permanentId}</p>
                <p className="text-xs text-slate-500 truncate">{child.level} · Qeybta {child.section}</p>
              </div>
              <ChevronRight className="h-5 w-5 text-slate-400 group-hover:text-blue-600 transition" />
            </div>
            <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-xs font-bold text-blue-600">
              <span>Eeg Natiijooyinka</span>
              <span>→</span>
            </div>
          </Link>
        ))}
      </div>
    </div>
  );
}

export { ParentAttendancePage } from "./ParentAttendancePage";

