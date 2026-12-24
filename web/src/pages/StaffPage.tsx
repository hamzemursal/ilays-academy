import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  Users,
  UserPlus,
  ShieldAlert,
  Trash2,
  Mail,
  Phone,
  Briefcase,
  CheckCircle2,
  AlertCircle,
  Eye,
  Search,
  Plus,
  X,
  Check,
  Layers,
  Sparkles,
  HelpCircle,
  Building2,
  Lock,
  ArrowLeft,
  KeyRound,
  Pencil,
  Camera,
  FileText,
  Calendar,
  MapPin,
  User as UserIcon,
  Wallet,
  History,
  Clock,
  ArrowRight,
  School,
  ShieldCheck,
  DollarSign,
  CheckCheck,
  UserCheck,
  ChevronDown,
} from "lucide-react";
import { api, type SessionUser } from "../lib/api";
import { PasswordLinkDialog, passwordLinkUrl } from "../components/PasswordLinkDialog";
import { ConfirmModal } from "../components/ConfirmModal";
import { AdminAvatar } from "../components/AdminAvatar";
import { UnifiedEmployeeManager } from "../components/UnifiedEmployeeManager";
import { EmployeeScheduleModule } from "../components/EmployeeScheduleModule";
import { EmployeeOperationsModule } from "../components/EmployeeOperationsModule";
import { EditablePositionCombobox } from "../components/EditablePositionCombobox";

type StaffCategory = {
  id: string;
  name: string;
  description: string | null;
  positions: Array<{ id: string; name: string; description: string | null }>;
};

type StaffRow = {
  id: string;
  publicId: string;
  name: string;
  firstName: string;
  lastName: string;
  email: string | null;
  phone: string;
  photoUrl?: string | null;
  designation: string;
  categoryName: string | null;
  positionId: string | null;
  role: string;
  hasLogin: boolean;
  status: string;
  isActive: boolean;
  schoolStatus?: string | null;
  globalActive?: boolean;
  employeeId?: string | null;
  isExecutive?: boolean;
};

type RegistryStaff = {
  id: string;
  publicId: string;
  name: string;
  firstName: string;
  lastName: string;
  phone: string;
  email: string | null;
  photoUrl?: string | null;
  designation: string | null;
  hasLogin: boolean;
  globalStatus: string;
  isAlreadyAssigned: boolean;
  schoolStatus: string | null;
};

export function StaffPage() {
  const [viewMode, setViewMode] = useState<"UNIFIED" | "LEGACY">("UNIFIED");
  const [rows, setRows] = useState<StaffRow[]>([]);
  const [categories, setCategories] = useState<StaffCategory[]>([]);
  const [showAdd, setShowAdd] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  // Create form state
  const [createLogin, setCreateLogin] = useState(false);
  const [selectedCategoryId, setSelectedCategoryId] = useState("");
  const [selectedPositionId, setSelectedPositionId] = useState("");
  const [form, setForm] = useState({
    firstName: "",
    lastName: "",
    email: "",
    phone: "",
    designation: "",
    role: "STAFF",
  });

  // Password link dialog
  const [invitePath, setInvitePath] = useState("");
  const [inviteEmail, setInviteEmail] = useState("");

  // Request new position modal
  const [showRequestModal, setShowRequestModal] = useState(false);
  const [requestForm, setRequestForm] = useState({ categoryId: "", title: "", reason: "" });
  const [submittingRequest, setSubmittingRequest] = useState(false);

  // Global registry search & assign modal
  const [showAssignModal, setShowAssignModal] = useState(false);
  const [registryQuery, setRegistryQuery] = useState("");
  const [registrySearching, setRegistrySearching] = useState(false);
  const [registryResults, setRegistryResults] = useState<RegistryStaff[]>([]);
  const [selectedRegistryStaff, setSelectedRegistryStaff] = useState<RegistryStaff | null>(null);
  const [assignCategoryId, setAssignCategoryId] = useState("");
  const [assignPositionId, setAssignPositionId] = useState("");
  const [assignSubmitting, setAssignSubmitting] = useState(false);

  // Status toggle & delete modals
  const [toggleTarget, setToggleTarget] = useState<StaffRow | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<StaffRow | null>(null);
  const [deleteScope, setDeleteScope] = useState<"SCHOOL_ONLY" | "ALL_ORGANIZATION">("SCHOOL_ONLY");
  const [isSuperAdmin, setIsSuperAdmin] = useState(false);
  const [schoolsList, setSchoolsList] = useState<Array<{ id: string; name: string }>>([]);
  const [selectedBranchId, setSelectedBranchId] = useState<string>("NONE");
  const [regPhotoFile, setRegPhotoFile] = useState<File | null>(null);
  const [regPhotoPreview, setRegPhotoPreview] = useState<string | null>(null);
  const [currentSchoolName, setCurrentSchoolName] = useState<string>("");

  // Filters
  const [searchFilter, setSearchFilter] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("ALL");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [roleFilter, setRoleFilter] = useState("ALL");

  async function loadData() {
    const [staffData, cats] = await Promise.all([
      api<StaffRow[]>("/api/v1/staff"),
      api<StaffCategory[]>("/api/v1/staff-categories"),
    ]);
    setRows(staffData);
    setCategories(cats);
  }

  useEffect(() => {
    loadData().catch((caught: unknown) =>
      setError(caught instanceof Error ? caught.message : "Could not load staff.")
    );
    api<SessionUser>("/api/v1/auth/me")
      .then((u) => {
        const superA = u.role === "SUPER_ADMIN" || Boolean(u.actingFromSuperAdmin);
        setIsSuperAdmin(superA);
        if (u.school?.name) setCurrentSchoolName(u.school.name);
        if (superA) {
          api<Array<{ id: string; name: string }>>("/api/v1/schools")
            .then((scs) => {
              setSchoolsList(scs || []);
            })
            .catch(() => { });
        }
      })
      .catch(() => { });
  }, []);

  // When category changes in Create form, update positions
  const currentPositions = useMemo(() => {
    const cat = categories.find((c) => c.id === selectedCategoryId);
    return cat ? cat.positions : [];
  }, [categories, selectedCategoryId]);

  useEffect(() => {
    if (currentPositions.length > 0 && !currentPositions.some((p) => p.id === selectedPositionId)) {
      setSelectedPositionId(currentPositions[0].id);
      setForm((prev) => ({ ...prev, designation: currentPositions[0].name }));
    }
  }, [currentPositions, selectedPositionId]);

  // Registry Search debouncer
  useEffect(() => {
    if (!showAssignModal || !registryQuery.trim() || registryQuery.trim().length < 2) {
      setRegistryResults([]);
      return;
    }
    const timer = setTimeout(async () => {
      setRegistrySearching(true);
      try {
        const results = await api<RegistryStaff[]>(
          `/api/v1/staff/registry-search?q=${encodeURIComponent(registryQuery.trim())}`
        );
        setRegistryResults(results);
      } catch (err) {
        console.error("Registry search error:", err);
      } finally {
        setRegistrySearching(false);
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [registryQuery, showAssignModal]);

  async function createStaff(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    setMessage("");
    try {
      const payload = {
        firstName: form.firstName,
        lastName: form.lastName,
        phone: form.phone,
        positionId: selectedPositionId || undefined,
        designation: form.designation || undefined,
        role: createLogin ? form.role : "STAFF",
        createLogin,
        email: form.email || undefined,
        schoolId: isSuperAdmin && selectedBranchId ? (selectedBranchId === "NONE" ? "NONE" : selectedBranchId) : undefined,
      };

      const created = await api<{ id: string; setPasswordPath?: string; publicId: string }>("/api/v1/staff", {
        method: "POST",
        body: JSON.stringify(payload),
      });

      if (regPhotoFile && created.id) {
        try {
          const fd = new FormData();
          fd.append("file", regPhotoFile);
          await fetch(`/api/v1/staff/${created.id}/photo`, {
            method: "POST",
            body: fd,
            credentials: "include",
          });
        } catch {
          // Photo upload is best-effort
        }
      }

      if (createLogin && created.setPasswordPath) {
        setInvitePath(passwordLinkUrl(created.setPasswordPath));
        setInviteEmail(form.email);
      }

      setForm({
        firstName: "",
        lastName: "",
        email: "",
        phone: "",
        designation: "",
        role: "STAFF",
      });
      setSelectedPositionId("");
      setRegPhotoFile(null);
      setRegPhotoPreview(null);
      setCreateLogin(false);
      setShowAdd(false);
      setMessage(`Staff member ${created.publicId} successfully registered.`);
      await loadData();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not create staff member.");
    }
  }

  async function handleAssignExistingStaff() {
    if (!selectedRegistryStaff) return;
    setAssignSubmitting(true);
    setError("");
    try {
      await api("/api/v1/staff/assign-existing", {
        method: "POST",
        body: JSON.stringify({
          staffMemberId: selectedRegistryStaff.id,
          positionId: assignPositionId || undefined,
        }),
      });
      setMessage(`${selectedRegistryStaff.name} was successfully assigned to your school!`);
      setShowAssignModal(false);
      setSelectedRegistryStaff(null);
      await loadData();
      setTimeout(() => setMessage(""), 5000);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not assign staff member.");
    } finally {
      setAssignSubmitting(false);
    }
  }

  async function handleRequestPosition(event: React.FormEvent) {
    event.preventDefault();
    setSubmittingRequest(true);
    setError("");
    try {
      await api("/api/v1/staff-positions/requests", {
        method: "POST",
        body: JSON.stringify(requestForm),
      });
      setMessage(`Request for position "${requestForm.title}" submitted to Super Admin.`);
      setShowRequestModal(false);
      setRequestForm({ categoryId: "", title: "", reason: "" });
      setTimeout(() => setMessage(""), 6000);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not submit position request.");
    } finally {
      setSubmittingRequest(false);
    }
  }

  async function handleConfirmToggle() {
    if (!toggleTarget) return;
    setError("");
    setMessage("");
    try {
      if (toggleTarget.isActive) {
        await api(`/api/v1/staff/${toggleTarget.id}/school-deactivate`, {
          method: "POST",
          body: JSON.stringify({ reason: "School Admin deactivated staff relationship" }),
        });
        setMessage(`Staff member ${toggleTarget.name} was deactivated at THIS school. Global identity remains active.`);
      } else {
        await api(`/api/v1/staff/${toggleTarget.id}/toggle-status`, { method: "POST" });
        setMessage(`Staff member ${toggleTarget.name} is now active at this school.`);
      }
      setToggleTarget(null);
      await loadData();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not update staff status.");
    }
  }

  async function handleConfirmDelete() {
    if (!deleteTarget) return;
    setError("");
    setMessage("");
    try {
      await api(`/api/v1/staff/${deleteTarget.id}`, {
        method: "DELETE",
        body: JSON.stringify({ scope: deleteScope }),
      });
      setMessage(`Staff member "${deleteTarget.name}" was removed.`);
      setDeleteTarget(null);
      await loadData();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not delete staff member.");
    }
  }

  const filteredRows = useMemo(() => {
    return rows.filter((r) => {
      const q = searchFilter.trim().toLowerCase();
      const matchesSearch =
        !q ||
        r.name.toLowerCase().includes(q) ||
        r.publicId.toLowerCase().includes(q) ||
        r.phone.toLowerCase().includes(q) ||
        (r.email ?? "").toLowerCase().includes(q) ||
        r.designation.toLowerCase().includes(q);

      const matchesCategory =
        categoryFilter === "ALL" || (r.categoryName ?? "") === categoryFilter;

      const matchesStatus =
        statusFilter === "ALL" ||
        (statusFilter === "ACTIVE" ? r.isActive : !r.isActive);

      const matchesRole =
        roleFilter === "ALL" ||
        (roleFilter === "ADMIN" && r.role === "SCHOOL_ADMIN") ||
        (roleFilter === "ACCOUNTANT" && r.role === "ACCOUNTANT") ||
        (roleFilter === "STAFF" && r.role === "STAFF");

      return matchesSearch && matchesCategory && matchesStatus && matchesRole;
    });
  }, [rows, searchFilter, categoryFilter, statusFilter, roleFilter]);

  if (viewMode === "UNIFIED") {
    return (
      <div className="space-y-4">
        <div className="flex justify-end">
          <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1 text-xs font-semibold shadow-2xs">
            <button
              type="button"
              onClick={() => setViewMode("UNIFIED")}
              className="rounded-lg bg-blue-600 px-3 py-1.5 text-white cursor-pointer"
            >
              Unified Employee Directory (EMP-XXXXX)
            </button>
            <button
              type="button"
              onClick={() => setViewMode("LEGACY")}
              className="rounded-lg px-3 py-1.5 text-slate-600 hover:text-slate-900 cursor-pointer"
            >
              Operations & Legacy Staff View
            </button>
          </div>
        </div>
        <UnifiedEmployeeManager mode="SCHOOL_ADMIN" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex justify-end">
        <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1 text-xs font-semibold shadow-2xs">
          <button
            type="button"
            onClick={() => setViewMode("UNIFIED")}
            className="rounded-lg px-3 py-1.5 text-slate-600 hover:text-slate-900 cursor-pointer"
          >
            Unified Employee Directory (EMP-XXXXX)
          </button>
          <button
            type="button"
            onClick={() => setViewMode("LEGACY")}
            className="rounded-lg bg-blue-600 px-3 py-1.5 text-white cursor-pointer"
          >
            Operations & Legacy Staff View
          </button>
        </div>
      </div>
      {/* Header Card */}
      <div className="rounded-3xl border border-slate-100 bg-white p-6 sm:p-7 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-600">
              <Users className="h-3.5 w-3.5" />
              Staff & Non-Teaching Operations
            </div>
            <h2 className="mt-2 text-2xl sm:text-3xl font-black tracking-tight text-slate-900">
              School Staff Directory
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              Manage non-teaching school personnel across approved categories and positions.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              className="inline-flex items-center gap-2 rounded-xl border border-blue-200 bg-blue-50/70 px-4 py-2.5 text-sm font-semibold text-blue-700 shadow-sm hover:bg-blue-100 hover:border-blue-300 transition active:scale-95 cursor-pointer"
              onClick={() => {
                setShowAssignModal(true);
                setRegistryQuery("");
                setRegistryResults([]);
                setSelectedRegistryStaff(null);
                if (categories.length > 0) {
                  setAssignCategoryId(categories[0].id);
                  setAssignPositionId(categories[0].positions[0]?.id || "");
                }
              }}
            >
              <UserPlus className="h-4 w-4" />
              Assign Existing Staff
            </button>

            <button
              type="button"
              className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-blue-500 transition active:scale-95 cursor-pointer"
              onClick={() => setShowAdd((prev) => !prev)}
            >
              <Plus className="h-4 w-4" />
              {showAdd ? "Close Form" : "Add New Staff"}
            </button>
          </div>
        </div>
      </div>

      {message && (
        <div className="flex items-center justify-between rounded-2xl bg-emerald-50 border border-emerald-200 p-4 text-sm font-medium text-emerald-800 animate-in fade-in">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600" />
            <span>{message}</span>
          </div>
          <button type="button" onClick={() => setMessage("")} className="text-emerald-500 hover:text-emerald-700">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {error && (
        <div className="flex items-center justify-between rounded-2xl bg-rose-50 border border-rose-200 p-4 text-sm font-medium text-rose-700 animate-in fade-in">
          <div className="flex items-center gap-2">
            <AlertCircle className="h-5 w-5 shrink-0" />
            <span>{error}</span>
          </div>
          <button type="button" onClick={() => setError("")} className="text-rose-500 hover:text-rose-700">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Add Staff Card */}
      {showAdd && (
        <form onSubmit={createStaff} className="rounded-3xl border border-blue-100 bg-white p-5 sm:p-7 shadow-[0_8px_30px_-6px_rgba(100,116,139,0.1)] animate-in fade-in duration-200">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
            <div>
              <h3 className="text-base sm:text-lg font-bold text-slate-900 flex items-center gap-2">
                <UserPlus className="h-5 w-5 text-blue-600" />
                Register New Staff Member
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Register employee details, configure profile picture, branch assignment, and job role.
              </p>
            </div>

            <button
              type="button"
              onClick={() => {
                setShowRequestModal(true);
                setRequestForm({
                  categoryId: selectedCategoryId || categories[0]?.id || "",
                  title: "",
                  reason: "",
                });
              }}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-600 hover:text-blue-700 hover:underline cursor-pointer"
            >
              <Sparkles className="h-3.5 w-3.5" />
              Request New Job Title
            </button>
          </div>

          {/* Profile Photo Upload Banner */}
          <div className="mt-5 rounded-2xl border border-blue-100/80 bg-blue-50/40 p-4 flex flex-col sm:flex-row items-center gap-4">
            <div className="relative h-20 w-20 rounded-2xl bg-white border-2 border-dashed border-blue-200 overflow-hidden flex items-center justify-center shrink-0 shadow-2xs">
              {regPhotoPreview ? (
                <img src={regPhotoPreview} alt="Staff preview" className="h-full w-full object-cover" />
              ) : (
                <UserIcon className="h-9 w-9 text-blue-300" />
              )}
              <label className="absolute inset-0 bg-black/40 text-white flex flex-col items-center justify-center opacity-0 hover:opacity-100 transition cursor-pointer">
                <Camera className="h-5 w-5" />
                <span className="text-[9px] font-bold mt-0.5">Upload</span>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) {
                      setRegPhotoFile(file);
                      setRegPhotoPreview(URL.createObjectURL(file));
                    }
                  }}
                />
              </label>
            </div>
            <div className="min-w-0 flex-1 text-center sm:text-left">
              <span className="block text-xs font-bold text-slate-800">Profile Photo (Optional)</span>
              <span className="block text-[11px] text-slate-500 mt-0.5">
                Upload employee avatar now or update it later on their profile page. (JPG, PNG, or WebP up to 5MB)
              </span>
              <div className="mt-2 flex items-center justify-center sm:justify-start gap-2">
                <label className="cursor-pointer inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold shadow-2xs transition">
                  <Camera className="h-3.5 w-3.5" />
                  <span>{regPhotoPreview ? "Change Photo" : "Upload Photo"}</span>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) {
                        setRegPhotoFile(file);
                        setRegPhotoPreview(URL.createObjectURL(file));
                      }
                    }}
                  />
                </label>
                {regPhotoPreview && (
                  <button
                    type="button"
                    onClick={() => {
                      setRegPhotoFile(null);
                      setRegPhotoPreview(null);
                    }}
                    className="px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-rose-600 text-xs font-semibold transition cursor-pointer"
                  >
                    Remove
                  </button>
                )}
              </div>
            </div>
          </div>

          <div className="mt-5 grid gap-4 sm:grid-cols-2">
            <label className="text-xs font-semibold text-slate-700">
              First name *
              <input
                className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3.5 py-2.5 text-sm text-slate-900 focus:bg-white focus:border-blue-500 focus:outline-none"
                placeholder="First name"
                value={form.firstName}
                onChange={(e) => setForm({ ...form, firstName: e.target.value })}
                required
              />
            </label>

            <label className="text-xs font-semibold text-slate-700">
              Last name *
              <input
                className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3.5 py-2.5 text-sm text-slate-900 focus:bg-white focus:border-blue-500 focus:outline-none"
                placeholder="Last name"
                value={form.lastName}
                onChange={(e) => setForm({ ...form, lastName: e.target.value })}
                required
              />
            </label>

            <label className="text-xs font-semibold text-slate-700">
              Phone Number *
              <input
                className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3.5 py-2.5 text-sm text-slate-900 focus:bg-white focus:border-blue-500 focus:outline-none"
                placeholder="e.g. +252 61..."
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                required
              />
            </label>

            <label className="text-xs font-semibold text-slate-700">
              Email Address (Optional)
              <input
                className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3.5 py-2.5 text-sm text-slate-900 focus:bg-white focus:border-blue-500 focus:outline-none"
                placeholder="e.g. staff@school.edu (Optional)"
                type="email"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
              />
            </label>

            {/* Branch Assignment Section */}
            {isSuperAdmin ? (
              <label className="text-xs font-semibold text-slate-700 sm:col-span-2">
                <span>Branch (Optional)</span>
                <select
                  className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3.5 py-2.5 text-sm font-medium text-slate-900 focus:bg-white focus:border-blue-500 focus:outline-none cursor-pointer"
                  value={selectedBranchId}
                  onChange={(e) => setSelectedBranchId(e.target.value)}
                >
                  <option value="NONE">Select Branch (Optional)</option>
                  {schoolsList.map((sc) => (
                    <option key={sc.id} value={sc.id}>
                      {sc.name}
                    </option>
                  ))}
                </select>
              </label>
            ) : (
              <div className="text-xs font-semibold text-slate-700 sm:col-span-2">
                <span>Branch</span>
                <div className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-100/70 px-3.5 py-2.5 text-sm font-medium text-slate-700">
                  {currentSchoolName || "Your Authorized Branch"}
                </div>
              </div>
            )}

            {/* Position and Department Selector */}
            <div className="sm:col-span-2">
              <EditablePositionCombobox
                categories={categories}
                value={form.designation}
                selectedPositionId={selectedPositionId}
                onChange={(desig, posId) => {
                  setForm((prev) => ({ ...prev, designation: desig }));
                  setSelectedPositionId(posId || "");
                }}
                label="Job Position & Department (Optional)"
                placeholder="Select position..."
                allowUnassigned={true}
              />
            </div>

            {/* Portal Login Account Toggle Card */}
            <div className="sm:col-span-2">
              <label className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-slate-50/60 p-3.5 cursor-pointer hover:bg-slate-50 transition">
                <input
                  type="checkbox"
                  className="h-4 w-4 rounded accent-blue-600 cursor-pointer"
                  checked={createLogin}
                  onChange={(e) => setCreateLogin(e.target.checked)}
                />
                <div>
                  <span className="block text-xs font-bold text-slate-900">Create Staff Portal Login</span>
                  <span className="block text-[11px] text-slate-500">
                    {createLogin
                      ? "Login will be provisioned. Ensure a valid email is entered above for password set link."
                      : "No login account needed (recommended for cleaners, security guards, transport drivers)."}
                  </span>
                </div>
              </label>
            </div>
          </div>

          <div className="mt-6 flex items-center justify-end gap-2 border-t border-slate-100 pt-4">
            <button
              type="button"
              onClick={() => {
                setShowAdd(false);
                setRegPhotoFile(null);
                setRegPhotoPreview(null);
              }}
              className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded-xl bg-blue-600 px-5 py-2 text-xs font-bold text-white shadow-sm hover:bg-blue-500 transition cursor-pointer"
            >
              {createLogin ? "Save & Invite Staff" : "Save Staff Member"}
            </button>
          </div>
        </form>
      )}

      {invitePath ? <PasswordLinkDialog email={inviteEmail} url={invitePath} onClose={() => setInvitePath("")} /> : null}

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white p-3.5 shadow-xs">
        <div className="flex flex-1 flex-wrap items-center gap-3">
          <div className="relative min-w-[220px] flex-1">
            <Search className="absolute left-3.5 top-3 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={searchFilter}
              onChange={(e) => setSearchFilter(e.target.value)}
              placeholder="Search by name, ID, phone, designation..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50/50 py-2 pl-9 pr-3 text-xs text-slate-900 outline-none focus:border-blue-500 focus:bg-white"
            />
          </div>

          <select
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value)}
            className="rounded-xl border border-slate-200 bg-slate-50/50 px-3 py-2 text-xs font-medium text-slate-700 focus:border-blue-500 focus:bg-white focus:outline-none"
          >
            <option value="ALL">All Roles ({rows.length})</option>
            <option value="ADMIN">School Admins ({rows.filter((r) => r.role === "SCHOOL_ADMIN").length})</option>
            <option value="ACCOUNTANT">Accountants ({rows.filter((r) => r.role === "ACCOUNTANT").length})</option>
            <option value="STAFF">Support Staff ({rows.filter((r) => r.role === "STAFF").length})</option>
          </select>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="rounded-xl border border-slate-200 bg-slate-50/50 px-3 py-2 text-xs font-medium text-slate-700 focus:border-blue-500 focus:bg-white focus:outline-none"
          >
            <option value="ALL">All Roles</option>
            <option value="Attendance">Attendance</option>
            <option value="Accountant">Accountant</option>
            <option value="Guard">Guard</option>
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-xl border border-slate-200 bg-slate-50/50 px-3 py-2 text-xs font-medium text-slate-700 focus:border-blue-500 focus:bg-white focus:outline-none"
          >
            <option value="ALL">All Status</option>
            <option value="ACTIVE">Active at School</option>
            <option value="INACTIVE">Inactive at School</option>
          </select>
        </div>

        <div className="text-xs font-semibold text-slate-500">
          {filteredRows.length} staff members
        </div>
      </div>

      {/* Staff List Table */}
      <div className="overflow-x-auto rounded-3xl border border-slate-100 bg-white shadow-sm">
        <table className="w-full text-left text-sm text-slate-600">
          <thead className="border-b border-slate-100 bg-slate-50/80 text-xs font-semibold uppercase tracking-wider text-slate-500">
            <tr>
              <th className="px-5 py-3.5 whitespace-nowrap">Staff Member</th>
              <th className="px-5 py-3.5 whitespace-nowrap">Category & Position</th>
              <th className="px-5 py-3.5 whitespace-nowrap">Contact</th>
              <th className="px-5 py-3.5 whitespace-nowrap">Portal Access</th>
              <th className="px-5 py-3.5 whitespace-nowrap">School Status</th>
              <th className="px-5 py-3.5 text-right whitespace-nowrap">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {filteredRows.map((row) => (
              <tr key={row.id} className="hover:bg-slate-50/70 transition">
                <td className="px-5 py-4 whitespace-nowrap">
                  <div className="flex items-center gap-3">
                    <AdminAvatar photoUrl={row.photoUrl} name={row.name} size="md" className="h-10 w-10 rounded-2xl shrink-0" />
                    <div>
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {row.isExecutive ? (
                          <span className="font-bold text-slate-900">{row.name}</span>
                        ) : (
                          <Link to={`/school/staff/${row.id}`} className="font-bold text-slate-900 hover:text-blue-600 transition">
                            {row.name}
                          </Link>
                        )}
                        {row.role === "SCHOOL_ADMIN" ? (
                          <span className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-bold bg-blue-50 text-blue-700 border border-blue-200">
                            <ShieldCheck className="h-3 w-3" /> Admin
                          </span>
                        ) : row.role === "ACCOUNTANT" ? (
                          <span className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                            <Wallet className="h-3 w-3" /> Accountant
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-medium bg-slate-100 text-slate-600 border border-slate-200">
                            Staff
                          </span>
                        )}
                      </div>
                      <div className="font-mono text-[11px] text-slate-500">{row.publicId}</div>
                    </div>
                  </div>
                </td>

                <td className="px-5 py-4">
                  <div className="font-semibold text-slate-800">{row.designation}</div>
                  <div className="text-xs text-slate-400">{row.categoryName || "General Staff"}</div>
                </td>

                <td className="px-5 py-4 text-xs space-y-0.5">
                  <div className="flex items-center gap-1.5 text-slate-700">
                    <Phone className="h-3 w-3 text-slate-400" /> {row.phone}
                  </div>
                  {row.email && (
                    <div className="flex items-center gap-1.5 text-slate-500">
                      <Mail className="h-3 w-3 text-slate-400" /> {row.email}
                    </div>
                  )}
                </td>

                <td className="px-5 py-4">
                  {row.hasLogin ? (
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-blue-50 px-2.5 py-0.5 text-xs font-semibold text-blue-700 border border-blue-200/80">
                      <Lock className="h-3 w-3" />
                      {row.role === "ACCOUNTANT" ? "Accountant" : row.role === "SCHOOL_ADMIN" ? "Admin" : "Staff"} ({row.status})
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-500">
                      No Login Account
                    </span>
                  )}
                </td>

                <td className="px-5 py-4">
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold ${row.isActive
                      ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                      : "bg-amber-50 text-amber-700 border border-amber-200"
                      }`}
                  >
                    <span className={`h-1.5 w-1.5 rounded-full ${row.isActive ? "bg-emerald-500" : "bg-amber-400"}`} />
                    {row.isActive ? "Active at School" : "Inactive at School"}
                  </span>
                </td>

                <td className="px-5 py-4 text-right">
                  <div className="flex items-center justify-end gap-2">
                    {row.isExecutive ? (
                      <span className="text-[11px] font-semibold text-slate-500 bg-slate-100 px-2.5 py-1 rounded-xl">
                        {row.role === "SCHOOL_ADMIN" ? "Campus Admin" : "Branch Accountant"}
                      </span>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => setToggleTarget(row)}
                          className={`p-1.5 rounded-xl border border-slate-200 transition shadow-sm ${row.isActive ? "text-amber-600 hover:bg-amber-50" : "text-emerald-600 hover:bg-emerald-50"
                            }`}
                          title={row.isActive ? "Deactivate from School" : "Activate at School"}
                        >
                          <ShieldAlert className="h-3.5 w-3.5" />
                        </button>
                        <Link
                          to={`/school/staff/${row.id}`}
                          className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:text-blue-600 hover:border-blue-300 transition shadow-sm"
                        >
                          <Eye className="h-3.5 w-3.5" /> View
                        </Link>
                        <button
                          type="button"
                          onClick={() => {
                            setDeleteTarget(row);
                            setDeleteScope("SCHOOL_ONLY");
                          }}
                          className="p-1.5 rounded-xl border border-slate-200 bg-white text-rose-500 hover:bg-rose-50 hover:border-rose-200 transition shadow-sm"
                          title="Delete Staff Record"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </>
                    )}
                  </div>
                </td>
              </tr>
            ))}
            {!filteredRows.length && (
              <tr>
                <td colSpan={6} className="py-10 text-center text-slate-400">
                  No staff members found matching your search.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Confirm Deactivation Modal */}
      <ConfirmModal
        isOpen={Boolean(toggleTarget)}
        onClose={() => setToggleTarget(null)}
        onConfirm={handleConfirmToggle}
        title={toggleTarget?.isActive ? "Deactivate Staff from School" : "Activate Staff Member"}
        targetName={toggleTarget?.name}
        targetType="Staff Member"
        description={
          toggleTarget?.isActive
            ? `Deactivating this staff member only affects their employment at THIS school. Their global identity and employments at any other schools will remain intact.`
            : `Reactivate this staff member's active employment at this school.`
        }
        confirmText={toggleTarget?.isActive ? "Deactivate from School" : "Activate"}
        cancelText="Cancel"
        isDestructive={toggleTarget?.isActive}
      />

      {/* Delete Staff ConfirmModal */}
      <ConfirmModal
        isOpen={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
        title="Delete Staff Member"
        targetName={deleteTarget?.name}
        targetType="Staff Member"
        description={`Are you sure you want to delete ${deleteTarget?.name}? All employment records at this school will be removed.`}
        confirmText="Yes, Delete Staff"
        cancelText="Cancel"
        isDestructive={true}
        requireKeyword="DELETE"
        showMultiSchoolScope={isSuperAdmin}
        scope={deleteScope}
        onScopeChange={setDeleteScope}
      />

      {/* Assign Existing Staff from Global Registry Modal */}
      {showAssignModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs animate-in fade-in duration-150">
          <div className="relative w-full max-w-2xl rounded-3xl border border-slate-100 bg-white p-6 shadow-2xl">
            <button
              type="button"
              onClick={() => {
                setShowAssignModal(false);
                setSelectedRegistryStaff(null);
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
                <h3 className="text-lg font-bold text-slate-900">Assign Existing Staff</h3>
                <p className="text-xs text-slate-500">
                  Search active personnel across the organization registry and assign them to your school.
                </p>
              </div>
            </div>

            {!selectedRegistryStaff ? (
              <div className="mt-5 space-y-4">
                <div className="relative">
                  <Search className="absolute left-3.5 top-3.5 h-4 w-4 text-slate-400" />
                  <input
                    type="text"
                    value={registryQuery}
                    onChange={(e) => setRegistryQuery(e.target.value)}
                    placeholder="Search by staff name, phone, email, designation, or ID..."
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
                    registryResults.map((staff) => (
                      <div
                        key={staff.id}
                        className="flex items-center justify-between rounded-2xl border border-slate-200/90 bg-white p-3.5 shadow-sm transition hover:border-blue-300 hover:bg-blue-50/20"
                      >
                        <div className="flex items-center gap-3">
                          <AdminAvatar photoUrl={staff.photoUrl} name={staff.name} size="md" className="h-10 w-10 rounded-2xl shrink-0" />
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="font-bold text-slate-900">{staff.name}</span>
                              <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-semibold text-slate-600">
                                {staff.publicId}
                              </span>
                            </div>
                            <div className="mt-0.5 text-xs text-slate-500">
                              {staff.phone} {staff.email ? `· ${staff.email}` : ""} {staff.designation ? `· ${staff.designation}` : ""}
                            </div>
                          </div>
                        </div>

                        {staff.isAlreadyAssigned ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700 border border-emerald-200/80">
                            <Check className="h-3.5 w-3.5" /> Employed Here
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedRegistryStaff(staff);
                              if (categories.length > 0) {
                                setAssignCategoryId(categories[0].id);
                                setAssignPositionId(categories[0].positions[0]?.id || "");
                              }
                            }}
                            className="rounded-xl bg-blue-600 px-3.5 py-1.5 text-xs font-semibold text-white shadow-sm hover:bg-blue-700 transition"
                          >
                            Select & Assign
                          </button>
                        )}
                      </div>
                    ))
                  ) : registryQuery.trim().length >= 2 && !registrySearching ? (
                    <div className="rounded-2xl border border-slate-200/70 bg-slate-50 p-6 text-center text-sm text-slate-500">
                      No active staff found matching &quot;{registryQuery}&quot;. Only staff with Global Status = ACTIVE appear in search.
                    </div>
                  ) : (
                    <div className="rounded-2xl border border-dashed border-slate-200 p-6 text-center text-xs text-slate-400">
                      Type at least 2 characters to search the EMP Global Staff Registry.
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <div className="mt-5 space-y-4">
                {/* Selected staff summary card */}
                <div className="flex items-center justify-between rounded-2xl border border-blue-200 bg-blue-50/50 p-4">
                  <div>
                    <div className="font-bold text-slate-900">{selectedRegistryStaff.name}</div>
                    <div className="text-xs text-slate-500 font-mono">
                      {selectedRegistryStaff.publicId} · {selectedRegistryStaff.phone}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedRegistryStaff(null)}
                    className="text-xs font-semibold text-blue-700 hover:underline"
                  >
                    Change Staff
                  </button>
                </div>

                <div className="rounded-2xl border border-slate-200 bg-slate-50/50 p-4 space-y-3">
                  <div className="text-xs font-bold uppercase tracking-wider text-slate-500">
                    School Position Assignment
                  </div>

                  <div className="rounded-2xl border border-slate-200/80 bg-white p-3.5">
                    <EditablePositionCombobox
                      categories={categories}
                      value={assignPositionId ? (categories.flatMap(c => c.positions).find(p => p.id === assignPositionId)?.name || "") : ""}
                      selectedPositionId={assignPositionId}
                      onChange={(desig, posId) => {
                        setAssignPositionId(posId || "");
                      }}
                      label="School Position Assignment *"
                      placeholder="Select position..."
                      allowUnassigned={false}
                      required={true}
                    />
                  </div>
                </div>

                <div className="flex items-center justify-end gap-2.5 pt-2">
                  <button
                    type="button"
                    onClick={() => setSelectedRegistryStaff(null)}
                    className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition"
                  >
                    Back
                  </button>
                  <button
                    type="button"
                    disabled={assignSubmitting}
                    onClick={handleAssignExistingStaff}
                    className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-5 py-2 text-xs font-semibold text-white shadow-sm hover:bg-blue-700 transition disabled:opacity-50"
                  >
                    <UserPlus className="h-4 w-4" />
                    {assignSubmitting ? "Assigning..." : "Assign to School"}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Request New Position Modal */}
      {showRequestModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs animate-in fade-in duration-150">
          <form
            onSubmit={handleRequestPosition}
            className="relative w-full max-w-lg rounded-3xl border border-slate-100 bg-white p-6 shadow-2xl"
          >
            <button
              type="button"
              onClick={() => setShowRequestModal(false)}
              className="absolute right-5 top-5 rounded-xl p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-600 transition"
            >
              <X className="h-5 w-5" />
            </button>

            <div className="flex items-center gap-3">
              <span className="grid h-12 w-12 place-items-center rounded-2xl bg-amber-50 text-amber-600 shadow-sm">
                <Sparkles className="h-6 w-6" />
              </span>
              <div>
                <h3 className="text-lg font-bold text-slate-900">Request New Job Title</h3>
                <p className="text-xs text-slate-500">
                  Submit a job position request to the Super Admin for organization-wide review.
                </p>
              </div>
            </div>

            <div className="mt-5 space-y-4">
              <label className="text-xs font-semibold text-slate-700">
                Staff Category *
                <select
                  required
                  value={requestForm.categoryId}
                  onChange={(e) => setRequestForm({ ...requestForm, categoryId: e.target.value })}
                  className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3.5 py-2.5 text-sm font-medium text-slate-900 focus:bg-white focus:border-blue-500 focus:outline-none"
                >
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
              </label>

              <label className="text-xs font-semibold text-slate-700">
                Proposed Job Title *
                <input
                  required
                  type="text"
                  placeholder="e.g. Campus Support, Operations"
                  value={requestForm.title}
                  onChange={(e) => setRequestForm({ ...requestForm, title: e.target.value })}
                  className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3.5 py-2.5 text-sm text-slate-900 focus:bg-white focus:border-blue-500 focus:outline-none"
                />
              </label>

              <label className="text-xs font-semibold text-slate-700">
                Reason / Justification
                <textarea
                  rows={3}
                  placeholder="Briefly explain why this position is needed at your school..."
                  value={requestForm.reason}
                  onChange={(e) => setRequestForm({ ...requestForm, reason: e.target.value })}
                  className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50/50 p-3 text-sm text-slate-900 focus:bg-white focus:border-blue-500 focus:outline-none"
                />
              </label>
            </div>

            <div className="mt-6 flex items-center justify-end gap-2.5 border-t border-slate-100 pt-4">
              <button
                type="button"
                onClick={() => setShowRequestModal(false)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submittingRequest}
                className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-5 py-2 text-xs font-semibold text-white shadow-sm hover:bg-blue-500 transition disabled:opacity-50"
              >
                <Sparkles className="h-4 w-4" />
                {submittingRequest ? "Submitting..." : "Submit Position Request"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

type StaffProfile = {
  id: string;
  publicId: string;
  firstName: string;
  lastName: string;
  name: string;
  email: string | null;
  phone: string;
  photoUrl: string | null;
  designation: string;
  description: string | null;
  positionId: string | null;
  categoryName: string | null;
  role: string;
  status: string;
  hasLogin: boolean;
  hasUserAccount: boolean;
  createdAt?: string;
  joinedAt: string;
  dateOfBirth: string | null;
  gender: string | null;
  address: string | null;
  isActive: boolean;
  schoolStatus: string;
  globalActive: boolean;
  school: { id: string; name: string };
  isSuperAdmin?: boolean;
  employeeId?: string | null;
  employments?: Array<{
    id: string;
    schoolId: string;
    schoolName: string;
    schoolCode?: string;
    positionId?: string | null;
    designation: string;
    categoryName: string | null;
    status: string;
    joinedAt: string;
    deactivatedAt?: string | null;
    deactivationReason?: string | null;
  }>;
  salaryContracts?: Array<{
    id: string;
    schoolId: string;
    schoolName: string;
    baseSalary: number;
    currency: string;
    payFrequency: string;
    status: string;
    startDate: string;
    endDate?: string | null;
    notes?: string | null;
    createdAt?: string;
  }>;
  currentSalary?: {
    id?: string;
    baseSalary: number;
    currency: string;
    payFrequency: string;
    status: string;
    startDate: string;
    notes?: string | null;
  } | null;
  totalMonthlySalary?: number;
  pastDuties?: Array<{
    id: string;
    action: string;
    summary: string;
    createdAt: string;
    schoolId?: string | null;
  }>;
};

export function StaffProfilePage() {
  const { staffId } = useParams();
  const navigate = useNavigate();
  const [profile, setProfile] = useState<StaffProfile | null>(null);
  const [categories, setCategories] = useState<StaffCategory[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const [editOpen, setEditOpen] = useState(false);
  const [editForm, setEditForm] = useState({
    firstName: "",
    lastName: "",
    phone: "",
    email: "",
    positionId: "",
    designation: "",
    description: "",
    joinedAt: "",
    dateOfBirth: "",
    gender: "",
    address: "",
  });
  const [savingEdit, setSavingEdit] = useState(false);
  const [photoUploading, setPhotoUploading] = useState(false);

  // Salary Allocation Modal State
  const [salaryModalOpen, setSalaryModalOpen] = useState(false);
  const [salaryForm, setSalaryForm] = useState({
    baseSalary: "",
    currency: "USD",
    payFrequency: "MONTHLY",
    startDate: new Date().toISOString().slice(0, 10),
    endDate: "",
    notes: "",
    schoolId: "",
  });
  const [savingSalary, setSavingSalary] = useState(false);

  // Cross-Branch Assignment Modal State (for Super Admin)
  const [assignBranchModalOpen, setAssignBranchModalOpen] = useState(false);
  const [assignBranchForm, setAssignBranchForm] = useState({
    schoolId: "",
    positionId: "",
    designation: "",
    joinedAt: new Date().toISOString().slice(0, 10),
  });
  const [schoolsList, setSchoolsList] = useState<Array<{ id: string; name: string }>>([]);
  const [savingBranchAssign, setSavingBranchAssign] = useState(false);

  // Delegated Responsibility State (Ilays Academy EMP Assignments)
  type AssignmentRecord = {
    id: string;
    responsibility: "ATTENDANCE" | "FINANCE" | "ACCOUNTING" | "GUARD" | "RECEPTIONIST";
    status: "ACTIVE" | "INACTIVE";
    schoolId: string;
    assignedAt: string;
    deactivatedAt?: string | null;
    allClasses: boolean;
    assignedClassIds: string[];
    school?: { id: string; name: string; code: string };
    employee?: { id: string; firstName: string; lastName: string };
  };

  type BranchClassOption = {
    id: string;
    level: string;
    academicYear?: { name: string; isCurrent: boolean };
    sections?: Array<{ id: string; name: string }>;
  };

  const [responsibilityModalOpen, setResponsibilityModalOpen] = useState(false);
  const [assignmentsList, setAssignmentsList] = useState<AssignmentRecord[]>([]);
  const [loadingAssignments, setLoadingAssignments] = useState(false);
  const [branchClasses, setBranchClasses] = useState<BranchClassOption[]>([]);
  const [assignForm, setAssignForm] = useState<{
    responsibility: "ATTENDANCE" | "FINANCE" | "ACCOUNTING" | "GUARD" | "RECEPTIONIST";
    allClasses: boolean;
    assignedClassIds: string[];
  }>({
    responsibility: "ATTENDANCE",
    allClasses: true,
    assignedClassIds: [],
  });
  const [savingAssignment, setSavingAssignment] = useState(false);
  const [confirmRevokeId, setConfirmRevokeId] = useState<string | null>(null);
  const [revokingId, setRevokingId] = useState<string | null>(null);
  const [assignmentActionError, setAssignmentActionError] = useState("");
  const [assignmentActionSuccess, setAssignmentActionSuccess] = useState("");

  const [invitePath, setInvitePath] = useState("");
  const [inviteEmail, setInviteEmail] = useState("");

  const [toggleOpen, setToggleOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteScope, setDeleteScope] = useState<"SCHOOL_ONLY" | "ALL_ORGANIZATION">("SCHOOL_ONLY");
  const [isSuperAdmin, setIsSuperAdmin] = useState(false);
  const [descExpanded, setDescExpanded] = useState(false);
  const [historyExpanded, setHistoryExpanded] = useState(false);

    async function load() {
    if (!staffId) return;
    setLoading(true);
    try {
      const [data, cats] = await Promise.all([
        api<StaffProfile | { redirectUrl: string }>(`/api/v1/staff/${staffId}`),
        api<StaffCategory[]>("/api/v1/staff-categories"),
      ]);

      if ("redirectUrl" in data && data.redirectUrl) {
        navigate(data.redirectUrl, { replace: true });
        return;
      }

      const staffData = data as StaffProfile;
      setProfile(staffData);
      setCategories(cats);
      setEditForm({
        firstName: staffData.firstName,
        lastName: staffData.lastName,
        phone: staffData.phone,
        email: staffData.email || "",
        positionId: staffData.positionId || "",
        designation: staffData.designation,
        description: staffData.description || "",
        joinedAt: staffData.joinedAt ? staffData.joinedAt.slice(0, 10) : "",
        dateOfBirth: staffData.dateOfBirth ? staffData.dateOfBirth.slice(0, 10) : "",
        gender: staffData.gender || "",
        address: staffData.address || "",
      });

      if (staffData.currentSalary) {
        setSalaryForm({
          baseSalary: String(staffData.currentSalary.baseSalary),
          currency: staffData.currentSalary.currency || "USD",
          payFrequency: staffData.currentSalary.payFrequency || "MONTHLY",
          startDate: staffData.currentSalary.startDate ? staffData.currentSalary.startDate.slice(0, 10) : new Date().toISOString().slice(0, 10),
          endDate: "",
          notes: staffData.currentSalary.notes || "",
          schoolId: staffData.school?.id || "",
        });
      } else {
        setSalaryForm((prev) => ({
          ...prev,
          schoolId: staffData.school?.id || "",
        }));
      }
    } catch (caught) {
      // Check if this ID belongs to a Teacher
      try {
        const teacherCheck = await api<{ id: string }>(`/api/v1/teachers/${staffId}`);
        if (teacherCheck?.id) {
          navigate(`/school/teachers/${teacherCheck.id}`, { replace: true });
          return;
        }
      } catch {}
      setError(caught instanceof Error ? caught.message : "Could not load staff profile.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
    api<SessionUser>("/api/v1/auth/me")
      .then((u) => {
        const superAdm = u.role === "SUPER_ADMIN" || Boolean(u.actingFromSuperAdmin);
        setIsSuperAdmin(superAdm);
        if (superAdm) {
          api<Array<{ id: string; name: string }>>("/api/v1/superadmin/schools")
            .then((list) => setSchoolsList(list || []))
            .catch(() => { });
        }
      })
      .catch(() => { });
  }, [staffId]);

  async function loadAssignments() {
    if (!profile) return;
    setLoadingAssignments(true);
    setAssignmentActionError("");
    try {
      // 1. Fetch branch assignments
      const asgns = await api<AssignmentRecord[]>(`/api/v1/branches/${profile.school.id}/assignments`);
      // Filter to this employee/staff's assignments if linked
      const matched = asgns.filter((a) => {
        if (profile.employeeId && a.employee?.id === profile.employeeId) return true;
        return a.employee?.firstName?.toLowerCase() === profile.firstName.toLowerCase() &&
          a.employee?.lastName?.toLowerCase() === profile.lastName.toLowerCase();
      });
      setAssignmentsList(matched.length > 0 ? matched : asgns);

      // 2. Fetch branch classes for Attendance scope selection
      const classes = await api<BranchClassOption[]>(`/api/v1/branches/${profile.school.id}/classes`);
      setBranchClasses(classes || []);
    } catch (caught) {
      setAssignmentActionError(caught instanceof Error ? caught.message : "Could not load assignments.");
    } finally {
      setLoadingAssignments(false);
    }
  }

  async function handleCreateAssignment(e: React.FormEvent) {
    e.preventDefault();
    if (!profile) return;
    setSavingAssignment(true);
    setAssignmentActionError("");
    setAssignmentActionSuccess("");
    try {
      await api("/api/v1/branch-assignments", {
        method: "POST",
        body: JSON.stringify({
          employeeId: profile.employeeId || profile.id, // backend automatically resolves or links
          schoolId: profile.school.id,
          responsibility: assignForm.responsibility,
          allClasses: assignForm.responsibility === "ATTENDANCE" ? assignForm.allClasses : true,
          assignedClassIds: assignForm.responsibility === "ATTENDANCE" && !assignForm.allClasses ? assignForm.assignedClassIds : [],
        }),
      });

      setAssignmentActionSuccess(`Responsibility ${assignForm.responsibility} successfully assigned.`);
      setAssignForm({
        responsibility: "ATTENDANCE",
        allClasses: true,
        assignedClassIds: [],
      });
      await loadAssignments();
      setTimeout(() => setAssignmentActionSuccess(""), 4000);
    } catch (caught) {
      setAssignmentActionError(caught instanceof Error ? caught.message : "Could not assign responsibility.");
    } finally {
      setSavingAssignment(false);
    }
  }

  async function handleRevokeAssignment(assignmentId: string) {
    setRevokingId(assignmentId);
    setAssignmentActionError("");
    setAssignmentActionSuccess("");
    try {
      await api(`/api/v1/branch-assignments/${assignmentId}`, {
        method: "DELETE",
      });
      setConfirmRevokeId(null);
      setAssignmentActionSuccess("Assignment has been successfully ended (History Preserved).");
      await loadAssignments();
      setTimeout(() => setAssignmentActionSuccess(""), 4000);
    } catch (caught) {
      setAssignmentActionError(caught instanceof Error ? caught.message : "Could not end assignment.");
    } finally {
      setRevokingId(null);
    }
  }

  async function handleSaveSalary(e: React.FormEvent) {
    e.preventDefault();
    if (!profile) return;
    setSavingSalary(true);
    setError("");
    setMessage("");
    try {
      const numSalary = parseFloat(salaryForm.baseSalary);
      if (isNaN(numSalary) || numSalary <= 0) {
        throw new Error("Please enter a valid salary amount greater than 0.");
      }
      await api(`/api/v1/staff/${profile.id}/salary`, {
        method: "POST",
        body: JSON.stringify({
          baseSalary: numSalary,
          currency: salaryForm.currency || "USD",
          payFrequency: salaryForm.payFrequency || "MONTHLY",
          startDate: salaryForm.startDate,
          endDate: salaryForm.endDate || null,
          notes: salaryForm.notes || null,
          schoolId: salaryForm.schoolId || (isSuperAdmin ? profile.school.id : undefined),
        }),
      });
      setMessage("Staff salary allocation has been successfully saved.");
      setSalaryModalOpen(false);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save salary allocation.");
    } finally {
      setSavingSalary(false);
    }
  }

  async function handleAssignBranch(e: React.FormEvent) {
    e.preventDefault();
    if (!profile || !assignBranchForm.schoolId) return;
    setSavingBranchAssign(true);
    setError("");
    setMessage("");
    try {
      await api("/api/v1/staff/assign-existing", {
        method: "POST",
        body: JSON.stringify({
          staffMemberId: profile.id,
          schoolId: assignBranchForm.schoolId,
          positionId: assignBranchForm.positionId || null,
          designation: assignBranchForm.designation || null,
          joinedAt: assignBranchForm.joinedAt || undefined,
        }),
      });
      setMessage("Staff member successfully assigned to the new branch.");
      setAssignBranchModalOpen(false);
      setAssignBranchForm({
        schoolId: "",
        positionId: "",
        designation: "",
        joinedAt: new Date().toISOString().slice(0, 10),
      });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not assign staff member to branch.");
    } finally {
      setSavingBranchAssign(false);
    }
  }

  async function handlePhotoUpload(file: File | null) {
    if (!file || !staffId) return;
    setPhotoUploading(true);
    setError("");
    setMessage("");
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch(`/api/v1/staff/${staffId}/photo`, {
        method: "POST",
        body: fd,
        credentials: "include",
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || "Could not upload photo");
      await load();
      setMessage("Staff photo updated successfully.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not upload photo.");
    } finally {
      setPhotoUploading(false);
    }
  }

  async function handlePhotoDelete() {
    if (!staffId) return;
    setPhotoUploading(true);
    setError("");
    setMessage("");
    try {
      await api(`/api/v1/staff/${staffId}/photo`, { method: "DELETE" });
      await load();
      setMessage("Staff photo removed successfully.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not remove photo.");
    } finally {
      setPhotoUploading(false);
    }
  }

  async function handleSaveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!staffId || !profile) return;
    setSavingEdit(true);
    setError("");
    try {
      await api(`/api/v1/staff/${staffId}`, {
        method: "PATCH",
        body: JSON.stringify(
          isSuperAdmin
            ? {
                firstName: editForm.firstName.trim(),
                lastName: editForm.lastName.trim(),
                phone: editForm.phone.trim(),
                email: editForm.email.trim(),
                dateOfBirth: editForm.dateOfBirth || null,
                gender: editForm.gender || null,
                address: editForm.address.trim() || null,
                joinedAt: editForm.joinedAt || null,
                designation: editForm.designation,
                positionId: editForm.positionId || null,
                description: editForm.description,
              }
            : {
                firstName: profile.firstName,
                lastName: profile.lastName,
                phone: profile.phone,
                designation: editForm.designation,
                positionId: editForm.positionId || null,
                description: editForm.description,
              },
        ),
      });
      setMessage(
        isSuperAdmin
          ? "Staff profile and details updated successfully."
          : "Staff job position and responsibilities updated successfully.",
      );
      setEditOpen(false);
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not update staff details.");
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleGrantOrResetLogin() {
    if (!profile) return;
    setError("");
    setMessage("");
    try {
      const targetEmail = profile.email || window.prompt("Enter email address for staff login:");
      if (!targetEmail) return;

      const res = await api<{ kind?: string; setPasswordPath: string }>(`/api/v1/staff/${profile.id}/access`, {
        method: "POST",
        body: JSON.stringify({ email: targetEmail }),
      });
      setInvitePath(passwordLinkUrl(res.setPasswordPath));
      setInviteEmail(targetEmail);
      setMessage(
        res.kind === "reset"
          ? "Password reset link generated successfully. Share this link with the staff member."
          : "Portal invitation link generated successfully. Share this link with the staff member to set up their password."
      );
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not grant portal access.");
    }
  }

  async function handleConfirmToggle() {
    if (!profile) return;
    setError("");
    try {
      if (profile.isActive) {
        await api(`/api/v1/staff/${profile.id}/school-deactivate`, {
          method: "POST",
          body: JSON.stringify({ reason: "School Admin deactivated staff relationship" }),
        });
      } else {
        await api(`/api/v1/staff/${profile.id}/toggle-status`, { method: "POST" });
      }
      setToggleOpen(false);
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not update staff status.");
    }
  }

  async function handleConfirmDelete() {
    if (!profile) return;
    setError("");
    try {
      await api(`/api/v1/staff/${profile.id}`, {
        method: "DELETE",
        body: JSON.stringify({ scope: deleteScope }),
      });
      navigate("/school/staff");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not delete staff member.");
    }
  }

  if (loading) return <div className="py-12 text-center text-sm text-slate-400">Loading staff profile...</div>;
  if (!profile) {
    return (
      <div className="mx-auto max-w-lg p-6 sm:p-10 text-center animate-in fade-in">
        <div className="rounded-3xl border border-rose-200 bg-white p-8 shadow-sm">
          <div className="mx-auto mb-4 grid h-14 w-14 place-items-center rounded-2xl bg-rose-50 text-rose-600">
            <AlertCircle className="h-7 w-7" />
          </div>
          <h3 className="text-base font-bold text-slate-900">Staff member not found</h3>
          <p className="mt-2 text-xs sm:text-sm text-slate-500">
            {error || "This staff member's record could not be found or has been removed."}
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <button
              type="button"
              onClick={() => load()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs font-bold text-white hover:bg-blue-500 transition cursor-pointer"
            >
              <span>Retry</span>
            </button>
            <Link
              to={isSuperAdmin ? "/superadmin/dashboard?tab=staff" : "/school/staff"}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition"
            >
              <ArrowLeft className="h-4 w-4" />
              <span>Back to Staff List</span>
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Top back navigation */}
      <div className="flex items-center justify-between">
        <Link
          to="/school/staff"
          className="inline-flex items-center gap-2 text-xs font-semibold text-slate-500 hover:text-slate-800 transition"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Staff Directory
        </Link>
      </div>

      {message && (
        <div className="flex items-center justify-between rounded-2xl bg-emerald-50 border border-emerald-200 p-4 text-sm font-medium text-emerald-800 animate-in fade-in">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600" />
            <span>{message}</span>
          </div>
          <button type="button" onClick={() => setMessage("")} className="text-emerald-500 hover:text-emerald-700">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {error && (
        <div className="flex items-center justify-between rounded-2xl bg-rose-50 border border-rose-200 p-4 text-sm font-medium text-rose-700 animate-in fade-in">
          <div className="flex items-center gap-2">
            <AlertCircle className="h-5 w-5 shrink-0" />
            <span>{error}</span>
          </div>
          <button type="button" onClick={() => setError("")} className="text-rose-500 hover:text-rose-700">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Profile Overview Card */}
      <div className="rounded-2xl border border-slate-200/80 bg-white p-5 sm:p-6 shadow-[0_4px_25px_-5px_rgba(100,116,139,0.12),0_8px_20px_-6px_rgba(0,0,0,0.04)] transition-all">
        <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-5">
          <div className="flex items-start gap-3 sm:gap-5 min-w-0 flex-1">
            <div className="flex flex-col items-center gap-1.5 shrink-0">
              <AdminAvatar
                photoUrl={profile.photoUrl}
                name={profile.name}
                size="xl"
                className="h-18 w-18 rounded-2xl shadow-2xs border-2 border-slate-100"
              />
              <div className="flex items-center gap-1">
                <label className="cursor-pointer inline-flex items-center gap-1 rounded-lg bg-slate-100 hover:bg-blue-50 hover:text-blue-600 px-2 py-0.5 text-[10px] font-semibold text-slate-700 transition border border-slate-200 shadow-2xs">
                  <Camera className="h-3 w-3" />
                  {photoUploading ? "..." : profile.photoUrl ? "Change" : "Upload"}
                  <input
                    type="file"
                    className="hidden"
                    accept="image/jpeg,image/png,image/webp"
                    disabled={photoUploading}
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) void handlePhotoUpload(file);
                      e.target.value = "";
                    }}
                  />
                </label>
                {profile.photoUrl && (
                  <button
                    type="button"
                    disabled={photoUploading}
                    onClick={handlePhotoDelete}
                    className="rounded-lg p-0.5 text-rose-500 hover:bg-rose-50 hover:text-rose-700 transition border border-slate-200 cursor-pointer"
                    title="Remove photo"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                )}
              </div>
            </div>

            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 truncate">
                  {profile.name}
                </h2>
                <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-bold text-slate-600">
                  {profile.publicId}
                </span>
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${profile.isActive
                    ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                    : "bg-amber-50 text-amber-700 border border-amber-200"
                    }`}
                >
                  <span className={`h-1.5 w-1.5 rounded-full ${profile.isActive ? "bg-emerald-500" : "bg-amber-400"}`} />
                  {profile.isActive ? "Active at School" : "Inactive at School"}
                </span>

                <span
                  className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                    profile.designation && profile.designation !== "Not Assigned"
                      ? "bg-blue-50 text-blue-700 border border-blue-200/80"
                      : "bg-amber-50 text-amber-700 border border-amber-200/80"
                  }`}
                >
                  <Briefcase className="h-3 w-3" />
                  {profile.designation && profile.designation !== "Not Assigned" ? profile.designation : "Position Not Assigned"}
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
                      {emp.designation && emp.designation !== "Not Assigned" && (
                        <span className="text-indigo-600 font-semibold">({emp.designation})</span>
                      )}
                    </span>
                  ))
                ) : (
                  <span className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-50 border border-indigo-200/80 px-2 py-0.5 text-[11px] font-bold text-indigo-800 shadow-2xs">
                    <span className="h-1.5 w-1.5 rounded-full bg-indigo-500" />
                    {profile.school.name}
                  </span>
                )}
              </div>

              <div className="mt-2 flex flex-wrap items-center gap-3 text-xs font-medium text-slate-500">
                <span className="flex items-center gap-1 text-slate-700 font-semibold">
                  <Briefcase className="h-3.5 w-3.5 text-blue-600" />
                  {profile.designation} {profile.categoryName ? `(${profile.categoryName})` : ""}
                </span>
                <span className="flex items-center gap-1">
                  <Phone className="h-3.5 w-3.5 text-slate-400" />
                  {profile.phone}
                </span>
                {profile.email && (
                  <span className="flex items-center gap-1">
                    <Mail className="h-3.5 w-3.5 text-slate-400" />
                    {profile.email}
                  </span>
                )}
                {profile.joinedAt && (
                  <span className="flex items-center gap-1">
                    <Calendar className="h-3.5 w-3.5 text-slate-400" />
                    Joined: {new Date(profile.joinedAt).toLocaleDateString()}
                  </span>
                )}
              </div>

              {profile.description && (
                <div className="mt-3.5 rounded-xl border border-blue-100/90 bg-blue-50/40 p-3 sm:p-3.5 flex items-start gap-3 w-full max-w-3xl">
                  <div className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-blue-100 text-blue-600">
                    <Briefcase className="h-4.5 w-4.5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <h4 className="text-xs font-bold text-slate-900 mb-0.5">
                      Role Description &amp; Responsibilities
                    </h4>
                    <p
                      className={`text-xs text-slate-600 leading-relaxed break-all sm:break-words whitespace-pre-line ${descExpanded ? "" : "line-clamp-2"
                        }`}
                    >
                      {profile.description}
                    </p>
                    {profile.description.length > 100 && (
                      <button
                        type="button"
                        onClick={() => setDescExpanded(!descExpanded)}
                        className="mt-1 inline-flex items-center gap-1 text-[11px] font-bold text-blue-600 hover:text-blue-800 transition cursor-pointer"
                      >
                        {descExpanded ? "Show less ^" : "... Read more ˇ"}
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setEditOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50/80 hover:bg-blue-100 px-3.5 py-1.5 text-xs font-bold text-blue-700 shadow-2xs transition cursor-pointer"
            >
              <Pencil className="h-3.5 w-3.5" />
              <span>Edit Details</span>
            </button>

            <button
              type="button"
              onClick={handleGrantOrResetLogin}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-2xs transition cursor-pointer"
            >
              <KeyRound className="h-3.5 w-3.5" />
              <span>{profile.hasLogin ? "Reset Login" : "Grant Login"}</span>
            </button>

            <button
              type="button"
              onClick={() => setToggleOpen(true)}
              className={`rounded-xl px-2.5 py-1.5 text-xs font-semibold border transition shadow-2xs cursor-pointer ${profile.isActive ? "border-amber-200 bg-amber-50 text-amber-700 hover:bg-amber-100" : "border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                }`}
              title={profile.isActive ? "Deactivate from School" : "Activate at School"}
            >
              <ShieldAlert className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={() => {
                setDeleteOpen(true);
                setDeleteScope("SCHOOL_ONLY");
              }}
              className="rounded-xl border border-rose-200 bg-white p-2 text-rose-500 hover:bg-rose-50 hover:border-rose-300 transition shadow-xs"
              title="Delete Staff Record"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Compact Responsive Metrics Strip */}
        <div className="mt-5 grid grid-cols-2 lg:grid-cols-4 gap-3 border-t border-slate-100 pt-4">
          <div className="rounded-2xl border border-indigo-200/90 bg-gradient-to-br from-indigo-50/90 via-white to-indigo-50/30 p-3.5 shadow-2xs hover:shadow-sm transition">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-bold uppercase tracking-wider text-indigo-700">Assigned Branches</span>
              <div className="grid h-7 w-7 place-items-center rounded-lg bg-indigo-100 text-indigo-700">
                <Building2 className="h-3.5 w-3.5" />
              </div>
            </div>
            <div className="mt-1.5 text-base sm:text-lg font-bold text-slate-900 truncate">
              {profile.employments?.length || 1} {profile.employments?.length === 1 ? "Branch" : "Branches"}
            </div>
            <div className="truncate text-[11px] text-slate-600 font-medium">
              {profile.employments?.map((e) => e.schoolName).join(", ") || profile.school.name}
            </div>
          </div>

          <div className="rounded-2xl border border-blue-200/90 bg-gradient-to-br from-blue-50/90 via-white to-blue-50/30 p-3.5 shadow-2xs hover:shadow-sm transition">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-bold uppercase tracking-wider text-blue-700">Job Position</span>
              <button
                type="button"
                onClick={() => setEditOpen(true)}
                className="grid h-7 w-7 place-items-center rounded-lg bg-blue-100 text-blue-700 hover:bg-blue-200 transition cursor-pointer"
                title="Edit Position"
              >
                <Pencil className="h-3.5 w-3.5" />
              </button>
            </div>
            <div className="mt-1.5 text-base sm:text-lg font-bold text-slate-900 truncate">
              {profile.designation || "Not Assigned"}
            </div>
            <div className="truncate text-[11px] text-slate-600 font-medium">
              {profile.categoryName || "General Staff Department"}
            </div>
          </div>

          <div className="rounded-2xl border border-emerald-200/90 bg-gradient-to-br from-emerald-50/90 via-white to-emerald-50/30 p-3.5 shadow-2xs hover:shadow-sm transition">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-700">Allocated Salary</span>
              <div className="grid h-7 w-7 place-items-center rounded-lg bg-emerald-100 text-emerald-700">
                <Wallet className="h-3.5 w-3.5" />
              </div>
            </div>
            <div className="mt-1.5 text-base sm:text-lg font-bold text-emerald-700 truncate">
              ${profile.currentSalary ? profile.currentSalary.baseSalary : (profile.totalMonthlySalary || 0)} {profile.currentSalary?.currency || "USD"}
            </div>
            <div className="truncate text-[11px] text-slate-600 font-medium">
              {profile.currentSalary ? (profile.currentSalary.payFrequency === "MONTHLY" ? "Monthly Pay" : profile.currentSalary.payFrequency) : "Pending Allocation"}
            </div>
          </div>

          <div className="rounded-2xl border border-teal-200/90 bg-gradient-to-br from-teal-50/90 via-white to-teal-50/30 p-3.5 shadow-2xs hover:shadow-sm transition">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-bold uppercase tracking-wider text-teal-700">Employment Status</span>
              <div className="grid h-7 w-7 place-items-center rounded-lg bg-teal-100 text-teal-700">
                <ShieldCheck className="h-3.5 w-3.5" />
              </div>
            </div>
            <div className="mt-1.5 flex items-center gap-1.5 text-base sm:text-lg font-bold text-slate-900 truncate">
              <span className={`h-2 w-2 rounded-full ${profile.isActive ? "bg-emerald-500" : "bg-amber-400"}`} />
              <span>{profile.isActive ? "Active Staff" : "Inactive"}</span>
            </div>
            <div className="truncate text-[11px] text-slate-600 font-medium">
              Joined: {profile.joinedAt ? new Date(profile.joinedAt).toLocaleDateString() : "Recent"}
            </div>
          </div>
        </div>
      </div>

      {/* SECTION 1: ASSIGNED BRANCHES & JOB POSITIONS */}
      <div className="rounded-2xl border border-slate-200/90 bg-white p-4 sm:p-5 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3.5 border-b border-slate-100">
          <div className="flex items-center gap-2.5">
            <div className="grid h-9 w-9 place-items-center rounded-xl bg-blue-50 text-blue-600">
              <Building2 className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900">
                {isSuperAdmin
                  ? "Assigned Branches & Positions"
                  : `Branch Role & Position (${profile.school.name})`}
              </h3>
              <p className="text-xs text-slate-500">
                {isSuperAdmin
                  ? "All branches, positions, and responsibilities assigned to this staff member."
                  : "Official position, department, and duties assigned at this branch."}
              </p>
            </div>
          </div>

          {isSuperAdmin && (
            <button
              type="button"
              onClick={() => {
                setAssignBranchForm({
                  schoolId: schoolsList[0]?.id || "",
                  positionId: "",
                  designation: "",
                  joinedAt: new Date().toISOString().slice(0, 10),
                });
                setAssignBranchModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 px-3.5 py-2 text-xs font-semibold text-white shadow-xs transition cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>+ Assign to Another Branch</span>
            </button>
          )}
        </div>

        {isSuperAdmin ? (
          /* Super Admin Multi-Branch Table */
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-100 bg-slate-50/75 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                <tr>
                  <th className="py-2.5 px-3">Branch</th>
                  <th className="py-2.5 px-3">Position & Department</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 px-3">Joined Date</th>
                  <th className="py-2.5 px-3">Allocated Salary</th>
                  <th className="py-2.5 px-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {profile.employments && profile.employments.length > 0 ? (
                  profile.employments.map((emp) => {
                    const branchSalary = profile.salaryContracts?.find(
                      (c) => c.schoolId === emp.schoolId && c.status === "ACTIVE"
                    );
                    return (
                      <tr key={emp.id} className="hover:bg-slate-50/60 transition">
                        <td className="py-2.5 px-3">
                          <div className="flex items-center gap-2">
                            <div className="grid h-7 w-7 place-items-center rounded-lg bg-blue-50 text-blue-600 shrink-0">
                              <School className="h-3.5 w-3.5" />
                            </div>
                            <div className="min-w-0">
                              <p className="font-bold text-slate-900 truncate">{emp.schoolName}</p>
                              {emp.schoolCode && (
                                <span className="font-mono text-[10px] text-slate-400">{emp.schoolCode}</span>
                              )}
                            </div>
                          </div>
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="font-semibold text-slate-800">{emp.designation}</div>
                          {emp.categoryName && (
                            <div className="text-[11px] text-slate-500">{emp.categoryName}</div>
                          )}
                        </td>
                        <td className="py-2.5 px-3">
                          {emp.status === "ACTIVE" ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                              Active at Branch
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 border border-amber-200 px-2 py-0.5 text-[10px] font-bold text-amber-700">
                              Inactive
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-slate-600">
                          {emp.joinedAt ? new Date(emp.joinedAt).toLocaleDateString() : "—"}
                        </td>
                        <td className="py-2.5 px-3">
                          {branchSalary ? (
                            <span className="font-bold text-emerald-800">
                              ${branchSalary.baseSalary} {branchSalary.currency}/{branchSalary.payFrequency === "MONTHLY" ? "mo" : branchSalary.payFrequency}
                            </span>
                          ) : (
                            <span className="text-slate-400 text-[11px]">Not Allocated</span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-right">
                          <button
                            type="button"
                            onClick={() => {
                              setSalaryForm({
                                baseSalary: branchSalary ? String(branchSalary.baseSalary) : "",
                                currency: branchSalary?.currency || "USD",
                                payFrequency: branchSalary?.payFrequency || "MONTHLY",
                                startDate: branchSalary?.startDate ? branchSalary.startDate.slice(0, 10) : new Date().toISOString().slice(0, 10),
                                endDate: "",
                                notes: branchSalary?.notes || "",
                                schoolId: emp.schoolId,
                              });
                              setSalaryModalOpen(true);
                            }}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-slate-700 shadow-2xs transition cursor-pointer"
                          >
                            <DollarSign className="h-3 w-3 text-emerald-600" />
                            <span>{branchSalary ? "Adjust Salary" : "Allocate"}</span>
                          </button>
                        </td>
                      </tr>
                    );
                  })
                ) : (
                  <tr>
                    <td colSpan={6} className="py-6 text-center text-xs text-slate-500">
                      No branch employments recorded.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        ) : (
          /* School Admin Single Campus Duty Card */
          <div className="mt-4 grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
            <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-3.5">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Position / Job Title</span>
              <p className="mt-1 text-sm font-bold text-slate-900">{profile.designation}</p>
              <p className="text-[11px] text-slate-500 mt-0.5">{profile.categoryName || "Operational Department"}</p>
            </div>

            <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-3.5">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Branch Duty Status</span>
              <div className="mt-1 flex items-center gap-1.5">
                <span className={`h-2 w-2 rounded-full ${profile.isActive ? "bg-emerald-500 animate-pulse" : "bg-amber-400"}`} />
                <span className={`text-sm font-bold ${profile.isActive ? "text-emerald-700" : "text-amber-700"}`}>
                  {profile.isActive ? "Active on Duty" : "On Leave / Inactive"}
                </span>
              </div>
              <p className="text-[11px] text-slate-500 mt-0.5">Branch: {profile.school.name}</p>
            </div>

            <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-3.5">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Branch Start Date</span>
              <p className="mt-1 text-sm font-bold text-slate-900">
                {profile.joinedAt ? new Date(profile.joinedAt).toLocaleDateString() : "Not recorded"}
              </p>
              <p className="text-[11px] text-slate-500 mt-0.5">Official branch appointment</p>
            </div>

            {profile.description && (
              <div className="sm:col-span-2 lg:col-span-3 rounded-xl border border-blue-100 bg-blue-50/40 p-3.5">
                <span className="text-[11px] font-bold uppercase tracking-wider text-blue-900 flex items-center gap-1">
                  <FileText className="h-3.5 w-3.5 text-blue-600" />
                  Official Branch Duties &amp; Job Responsibilities
                </span>
                <p className="mt-1 text-xs text-slate-700 leading-relaxed whitespace-pre-line">
                  {profile.description}
                </p>
              </div>
            )}
          </div>
        )}

        {/* SECTION 1b: DELEGATED RESPONSIBILITIES & PERMISSIONS (ILAYS EMP) */}
        <div className="mt-4 pt-3.5 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-gradient-to-r from-indigo-50/50 via-white to-slate-50/50 p-3.5 rounded-2xl border border-indigo-100/80">
          <div className="flex items-start sm:items-center gap-2.5">
            <div className="grid h-8 w-8 place-items-center rounded-xl bg-indigo-600 text-white shadow-2xs shrink-0">
              <ShieldCheck className="h-4 w-4" />
            </div>
            <div>
              <span className="text-xs sm:text-sm font-black text-slate-900 block">
                Job Responsibilities &amp; Role Permissions
              </span>
              <p className="text-[11px] text-slate-500">
                Delegate attendance, fee collections, security, or receptionist duties for this branch.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              setResponsibilityModalOpen(true);
              loadAssignments();
            }}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 active:scale-95 px-4 py-2 text-xs font-bold text-white shadow-sm shadow-indigo-600/20 transition cursor-pointer"
          >
            <ShieldCheck className="h-4 w-4" />
            <span>Manage Responsibilities</span>
          </button>
        </div>
      </div>

      {/* SECTION 1c: WORK SCHEDULE & SHIFTS (ILAYS EMP) */}
      <EmployeeScheduleModule
        schoolId={profile.school.id}
        schoolName={profile.school.name}
        employeeId={profile.employeeId || profile.id}
        employeeName={profile.name}
      />

      {/* SECTION 1d: EMPLOYEE DOCUMENTS, LEAVES & EVALUATIONS */}
      <EmployeeOperationsModule
        schoolId={profile.school.id}
        schoolName={profile.school.name}
        employeeId={profile.employeeId || profile.id}
        employeeName={profile.name}
      />

      {/* SECTION 2: SALARY & COMPENSATION */}
      <div className="rounded-2xl border border-slate-200/90 bg-white p-4 sm:p-5 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3.5 border-b border-slate-100">
          <div className="flex items-center gap-2.5">
            <div className="grid h-9 w-9 place-items-center rounded-xl bg-emerald-50 text-emerald-600">
              <Wallet className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900">
                {isSuperAdmin
                  ? "Salary Contracts & Compensation"
                  : `Salary Allocation (${profile.school.name})`}
              </h3>
              <p className="text-xs text-slate-500">
                {isSuperAdmin
                  ? "All active compensation terms, contracts, and salary allocations across branches."
                  : "Branch-specific salary allocation, effective start date, and contract terms."}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              setSalaryForm({
                baseSalary: profile.currentSalary ? String(profile.currentSalary.baseSalary) : "",
                currency: profile.currentSalary?.currency || "USD",
                payFrequency: profile.currentSalary?.payFrequency || "MONTHLY",
                startDate: profile.currentSalary?.startDate ? profile.currentSalary.startDate.slice(0, 10) : new Date().toISOString().slice(0, 10),
                endDate: "",
                notes: profile.currentSalary?.notes || "",
                schoolId: profile.school?.id || "",
              });
              setSalaryModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 px-3.5 py-2 text-xs font-semibold text-white shadow-xs transition cursor-pointer"
          >
            <DollarSign className="h-3.5 w-3.5" />
            <span>{profile.currentSalary ? "Adjust Salary Allocation" : "Allocate Salary"}</span>
          </button>
        </div>

        {/* Current / Active Contract Highlight Card */}
        {profile.currentSalary ? (
          <div className="mt-4 rounded-xl border border-emerald-200/80 bg-gradient-to-br from-emerald-50/60 to-teal-50/30 p-4">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-800">
                  {isSuperAdmin ? "Active Salary Contract" : "Allocated Branch Salary"}
                </span>
                <div className="mt-1 flex items-baseline gap-2">
                  <span className="text-2xl sm:text-3xl font-black text-slate-900">
                    ${profile.currentSalary.baseSalary.toLocaleString()}
                  </span>
                  <span className="text-xs font-bold text-slate-600">
                    {profile.currentSalary.currency} / {profile.currentSalary.payFrequency === "MONTHLY" ? "month" : profile.currentSalary.payFrequency.toLowerCase()}
                  </span>
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-slate-600">
                  <span className="flex items-center gap-1 font-medium">
                    <Calendar className="h-3.5 w-3.5 text-emerald-600" />
                    Effective from: {new Date(profile.currentSalary.startDate).toLocaleDateString()}
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 font-bold text-emerald-800 text-[10px]">
                    <CheckCircle2 className="h-3 w-3" /> Active Contract
                  </span>
                </div>
                {profile.currentSalary.notes && (
                  <p className="mt-2 text-xs text-slate-600 italic border-t border-emerald-100/70 pt-2">
                    Notes: &quot;{profile.currentSalary.notes}&quot;
                  </p>
                )}
              </div>

              <div className="rounded-xl bg-white p-3 border border-emerald-100 shadow-2xs text-right">
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Annual Equivalent</span>
                <p className="text-lg font-black text-emerald-800">
                  ${(profile.currentSalary.baseSalary * 12).toLocaleString()} {profile.currentSalary.currency}
                </p>
                <p className="text-[10px] text-slate-500 font-medium">Estimated 12-month value</p>
              </div>
            </div>
          </div>
        ) : (
          <div className="mt-4 rounded-xl border border-dashed border-slate-200 bg-slate-50/60 p-6 text-center">
            <div className="mx-auto grid h-10 w-10 place-items-center rounded-xl bg-slate-100 text-slate-400 mb-2">
              <DollarSign className="h-5 w-5" />
            </div>
            <p className="text-xs font-semibold text-slate-700">No salary contract allocated for this staff member yet.</p>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Click the button above to allocate a salary contract for this staff member.
            </p>
          </div>
        )}

        {/* Super Admin: All Branches Salary Contracts List */}
        {isSuperAdmin && profile.salaryContracts && profile.salaryContracts.length > 1 && (
          <div className="mt-5 border-t border-slate-100 pt-4">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2.5">
              Salary Contracts Across All Branches ({profile.salaryContracts.length})
            </h4>
            <div className="space-y-2">
              {profile.salaryContracts.map((sc) => (
                <div key={sc.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-100 bg-slate-50/70 p-3 text-xs">
                  <div className="flex items-center gap-2">
                    <School className="h-4 w-4 text-blue-600 shrink-0" />
                    <div>
                      <span className="font-bold text-slate-900">{sc.schoolName}</span>
                      <span className="text-slate-400 ml-2 text-[11px]">{new Date(sc.startDate).toLocaleDateString()}</span>
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="font-black text-emerald-800 text-sm">
                      ${sc.baseSalary} {sc.currency} / {sc.payFrequency === "MONTHLY" ? "mo" : sc.payFrequency}
                    </span>
                    <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${sc.status === "ACTIVE" ? "bg-emerald-100 text-emerald-800" : "bg-slate-200 text-slate-700"}`}>
                      {sc.status}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>


      {/* SECTION 4: PERSONAL & DEMOGRAPHIC INFORMATION */}
      <div className="rounded-2xl border border-slate-200/90 bg-white p-4 sm:p-5 shadow-xs">
        <div className="flex items-center justify-between pb-3 border-b border-slate-100">
          <div className="flex items-center gap-2.5">
            <div className="grid h-9 w-9 place-items-center rounded-xl bg-slate-100 text-slate-600">
              <UserIcon className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900">Personal & Contact Information</h3>
              <p className="text-xs text-slate-500">Contact details, birth date, and residential address of the staff member.</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setEditOpen(true)}
            className="inline-flex items-center gap-1 text-xs font-bold text-blue-600 hover:text-blue-700"
          >
            <Pencil className="h-3.5 w-3.5" />
            <span>Edit Information</span>
          </button>
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <div className="rounded-xl border border-slate-100 bg-slate-50/60 p-3">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Full Name</span>
            <p className="mt-0.5 text-xs sm:text-sm font-bold text-slate-900">{profile.name}</p>
          </div>

          <div className="rounded-xl border border-slate-100 bg-slate-50/60 p-3">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Phone Number</span>
            <p className="mt-0.5 text-xs sm:text-sm font-bold text-slate-900">{profile.phone}</p>
          </div>

          <div className="rounded-xl border border-slate-100 bg-slate-50/60 p-3">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Email Address</span>
            <p className="mt-0.5 text-xs sm:text-sm font-bold text-slate-900 truncate">{profile.email || "No email provided"}</p>
          </div>

          <div className="rounded-xl border border-slate-100 bg-slate-50/60 p-3">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Date of Birth</span>
            <p className="mt-0.5 text-xs sm:text-sm font-bold text-slate-900">
              {profile.dateOfBirth ? new Date(profile.dateOfBirth).toLocaleDateString() : "Not Specified"}
            </p>
          </div>

          <div className="rounded-xl border border-slate-100 bg-slate-50/60 p-3">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Gender</span>
            <p className="mt-0.5 text-xs sm:text-sm font-bold text-slate-900">{profile.gender || "Not Specified"}</p>
          </div>

          <div className="rounded-xl border border-slate-100 bg-slate-50/60 p-3">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Residential Address</span>
            <p className="mt-0.5 text-xs sm:text-sm font-bold text-slate-900 truncate" title={profile.address || ""}>
              {profile.address || "Not Specified"}
            </p>
          </div>
        </div>
      </div>

      {/* DELEGATED RESPONSIBILITIES MODAL (FOR SCHOOL ADMIN & SUPER ADMIN) */}
      {responsibilityModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-3 sm:p-4 backdrop-blur-xs">
          <div className="w-full max-w-2xl sm:max-w-3xl rounded-3xl bg-white p-4 sm:p-6 shadow-2xl border border-slate-100 max-h-[92vh] overflow-y-auto animate-in fade-in">
            <div className="flex items-center justify-between pb-4 border-b border-slate-100">
              <div className="flex items-center gap-3">
                <div className="grid h-10 w-10 place-items-center rounded-xl bg-indigo-50 text-indigo-600 shadow-2xs">
                  <ShieldCheck className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-base sm:text-lg font-black tracking-tight text-slate-900">
                    Employee Responsibilities &amp; Permissions
                  </h3>
                  <p className="text-xs text-slate-500">
                    Assign attendance, security, finance, or reception roles for <span className="font-semibold text-slate-700">{profile.name}</span> ({profile.school.name})
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setResponsibilityModalOpen(false)}
                className="grid h-8 w-8 place-items-center rounded-full text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {assignmentActionError && (
              <div className="mt-3 p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-700 flex items-center gap-2">
                <AlertCircle className="h-4 w-4 shrink-0 text-rose-600" />
                <span>{assignmentActionError}</span>
              </div>
            )}
            {assignmentActionSuccess && (
              <div className="mt-3 p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-700 flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                <span>{assignmentActionSuccess}</span>
              </div>
            )}

            {/* FORM: ASSIGN NEW RESPONSIBILITY */}
            <form onSubmit={handleCreateAssignment} className="mt-4 p-4 rounded-2xl bg-slate-50/90 border border-slate-200/90 space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-xs font-bold text-slate-900 uppercase tracking-wider">
                  <Plus className="h-4 w-4 text-indigo-600" />
                  <span>Assign New Responsibility</span>
                </div>
                <span className="text-[11px] font-semibold text-slate-500">Branch: {profile.school.name}</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    Responsibility <span className="text-rose-500">*</span>
                  </label>
                  <select
                    value={assignForm.responsibility}
                    onChange={(e) => setAssignForm({ ...assignForm, responsibility: e.target.value as any })}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-xs sm:text-sm font-semibold text-slate-800 shadow-2xs focus:border-indigo-600 focus:ring-1 focus:ring-indigo-600 outline-none transition"
                  >
                    <option value="ATTENDANCE">Attendance</option>
                    <option value="ACCOUNTING">Accountant</option>
                    <option value="GUARD">Guard</option>
                  </select>
                </div>

                {assignForm.responsibility === "ATTENDANCE" && (
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1.5">
                      Attendance Scope <span className="text-rose-500">*</span>
                    </label>
                    <select
                      value={assignForm.allClasses ? "ALL" : "SPECIFIC"}
                      onChange={(e) => setAssignForm({ ...assignForm, allClasses: e.target.value === "ALL" })}
                      className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-xs sm:text-sm font-semibold text-slate-800 shadow-2xs focus:border-indigo-600 focus:ring-1 focus:ring-indigo-600 outline-none transition"
                    >
                      <option value="ALL">All Classes in this Branch</option>
                      <option value="SPECIFIC">Specific Classes in this Branch</option>
                    </select>
                  </div>
                )}
              </div>

              {/* SPECIFIC CLASS SELECTOR (ONLY WHEN ATTENDANCE & !allClasses) */}
              {assignForm.responsibility === "ATTENDANCE" && !assignForm.allClasses && (
                <div className="mt-3 p-3.5 bg-white rounded-2xl border border-indigo-200/80 shadow-2xs">
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 mb-2.5 border-b border-slate-100">
                    <div>
                      <span className="block text-xs font-bold text-slate-900">
                        Select Permitted Classes:
                      </span>
                      <span className="text-[11px] text-slate-500">
                        The employee will only have attendance access to the checked classes.
                      </span>
                    </div>
                    {branchClasses.length > 0 && (
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setAssignForm({ ...assignForm, assignedClassIds: branchClasses.map((c) => c.id) })}
                          className="text-[11px] font-bold text-indigo-600 hover:text-indigo-800 px-2 py-1 rounded-md bg-indigo-50 hover:bg-indigo-100 transition cursor-pointer"
                        >
                          Select All
                        </button>
                        <button
                          type="button"
                          onClick={() => setAssignForm({ ...assignForm, assignedClassIds: [] })}
                          className="text-[11px] font-bold text-slate-500 hover:text-slate-700 px-2 py-1 rounded-md bg-slate-100 hover:bg-slate-200 transition cursor-pointer"
                        >
                          Clear
                        </button>
                      </div>
                    )}
                  </div>

                  {branchClasses.length > 0 ? (
                    <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5 max-h-48 overflow-y-auto p-1">
                      {branchClasses.map((cls) => {
                        const checked = assignForm.assignedClassIds.includes(cls.id);
                        return (
                          <label
                            key={cls.id}
                            className={`flex items-center gap-2.5 p-2 rounded-xl border transition cursor-pointer text-xs ${checked
                              ? "bg-indigo-50/80 border-indigo-400 text-indigo-950 font-bold shadow-2xs"
                              : "bg-white border-slate-200 text-slate-700 hover:bg-slate-50"
                              }`}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={(ev) => {
                                const newIds = ev.target.checked
                                  ? [...assignForm.assignedClassIds, cls.id]
                                  : assignForm.assignedClassIds.filter((id) => id !== cls.id);
                                setAssignForm({ ...assignForm, assignedClassIds: newIds });
                              }}
                              className="h-4 w-4 rounded text-indigo-600 focus:ring-indigo-500 cursor-pointer"
                            />
                            <span className="truncate">{cls.level.replace("_", " ")}</span>
                          </label>
                        );
                      })}
                    </div>
                  ) : (
                    <p className="text-xs text-slate-400 italic py-2">No active classes found in this branch.</p>
                  )}
                </div>
              )}

              <div className="flex justify-end pt-1">
                <button
                  type="submit"
                  disabled={savingAssignment || (assignForm.responsibility === "ATTENDANCE" && !assignForm.allClasses && assignForm.assignedClassIds.length === 0)}
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 active:scale-95 px-5 py-2.5 text-xs sm:text-sm font-bold text-white shadow-sm shadow-indigo-600/30 transition disabled:opacity-50 cursor-pointer"
                >
                  <Plus className="h-4 w-4" />
                  <span>{savingAssignment ? "Assigning..." : "Assign Responsibility"}</span>
                </button>
              </div>
            </form>

            {/* ACTIVE RESPONSIBILITIES & COLLAPSIBLE HISTORY */}
            {(() => {
              const activeAssignments = assignmentsList.filter((a) => a.status === "ACTIVE");
              const endedAssignments = assignmentsList.filter((a) => a.status !== "ACTIVE");

              return (
                <div className="mt-6 space-y-5">
                  <div>
                    <div className="flex items-center justify-between mb-2.5">
                      <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
                        <ShieldCheck className="h-4 w-4 text-emerald-600" />
                        <span>Active Responsibilities ({activeAssignments.length})</span>
                      </h4>
                      <span className="text-[11px] font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
                        {activeAssignments.length} Active
                      </span>
                    </div>

                    {loadingAssignments ? (
                      <div className="p-8 text-center text-xs text-slate-400">Loading assignments...</div>
                    ) : activeAssignments.length > 0 ? (
                      <div className="overflow-x-auto rounded-2xl border border-slate-200/90 shadow-2xs">
                        <table className="w-full text-left text-xs min-w-[500px]">
                          <thead className="bg-slate-50/90 border-b border-slate-200 text-[11px] font-bold text-slate-600 uppercase tracking-wider">
                            <tr>
                              <th className="py-3 px-3.5">Responsibility</th>
                              <th className="py-3 px-3.5">Status</th>
                              <th className="py-3 px-3.5">Authorized Scope</th>
                              <th className="py-3 px-3.5">Branch</th>
                              <th className="py-3 px-3.5">Assignment Date</th>
                              <th className="py-3 px-3.5 text-right">Action</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {activeAssignments.map((asgn) => (
                              <tr key={asgn.id} className="hover:bg-slate-50/70 transition">
                                <td className="py-3 px-3.5 font-bold text-slate-900">{asgn.responsibility}</td>
                                <td className="py-3 px-3.5">
                                  <span className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                                    Active
                                  </span>
                                </td>
                                <td className="py-3 px-3.5 text-[11px] text-slate-600 font-medium">
                                  {asgn.responsibility === "ATTENDANCE"
                                    ? (asgn.allClasses ? "All Classes in Branch" : `${asgn.assignedClassIds?.length || 0} Specific Classes`)
                                    : "Branch-Wide"}
                                </td>
                                <td className="py-3 px-3.5 text-[11px] text-slate-600 font-semibold">
                                  {profile.school.name}
                                </td>
                                <td className="py-3 px-3.5 text-[11px] text-slate-500">
                                  {new Date(asgn.assignedAt).toLocaleDateString()}
                                </td>
                                <td className="py-3 px-3.5 text-right">
                                  {confirmRevokeId === asgn.id ? (
                                    <div className="inline-flex items-center gap-1.5">
                                      <button
                                        type="button"
                                        disabled={revokingId === asgn.id}
                                        onClick={() => void handleRevokeAssignment(asgn.id)}
                                        className="rounded-lg bg-rose-600 hover:bg-rose-700 px-2.5 py-1.5 text-[11px] font-bold text-white transition cursor-pointer disabled:opacity-60"
                                      >
                                        {revokingId === asgn.id ? "Ending..." : "Confirm End"}
                                      </button>
                                      <button
                                        type="button"
                                        disabled={revokingId === asgn.id}
                                        onClick={() => setConfirmRevokeId(null)}
                                        className="rounded-lg border border-slate-200 bg-white hover:bg-slate-50 px-2.5 py-1.5 text-[11px] font-bold text-slate-600 transition cursor-pointer"
                                      >
                                        Cancel
                                      </button>
                                    </div>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() => setConfirmRevokeId(asgn.id)}
                                      className="rounded-lg bg-rose-50 hover:bg-rose-100 border border-rose-200 px-3 py-1.5 text-[11px] font-bold text-rose-700 transition cursor-pointer"
                                    >
                                      End Assignment
                                    </button>
                                  )}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    ) : (
                      <div className="p-6 text-center text-xs text-slate-500 border border-dashed border-slate-200 rounded-2xl bg-slate-50/50">
                        No currently active responsibilities assigned at this branch.
                      </div>
                    )}
                  </div>

                  {/* COLLAPSIBLE ASSIGNMENT HISTORY */}
                  <div className="border-t border-slate-100 pt-3">
                    <button
                      type="button"
                      onClick={() => setHistoryExpanded(!historyExpanded)}
                      className="w-full flex items-center justify-between p-3 rounded-2xl bg-slate-50 hover:bg-slate-100/80 border border-slate-200/80 transition cursor-pointer"
                    >
                      <div className="flex items-center gap-2 text-xs font-bold text-slate-700">
                        <History className="h-4 w-4 text-slate-500" />
                        <span>View Assignment History ({endedAssignments.length})</span>
                      </div>
                      <ChevronDown className={`h-4 w-4 text-slate-500 transition-transform duration-200 ${historyExpanded ? "rotate-180" : ""}`} />
                    </button>

                    {historyExpanded && (
                      <div className="mt-3 animate-in fade-in duration-150">
                        {endedAssignments.length > 0 ? (
                          <div className="overflow-x-auto rounded-2xl border border-slate-200/90 shadow-2xs">
                            <table className="w-full text-left text-xs min-w-[500px]">
                              <thead className="bg-slate-50/90 border-b border-slate-200 text-[11px] font-bold text-slate-600 uppercase tracking-wider">
                                <tr>
                                  <th className="py-3 px-3.5">Responsibility</th>
                                  <th className="py-3 px-3.5">Status</th>
                                  <th className="py-3 px-3.5">Authorized Scope</th>
                                  <th className="py-3 px-3.5">Branch</th>
                                  <th className="py-3 px-3.5">Assignment Date</th>
                                  <th className="py-3 px-3.5 text-right">Ended Date</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-100">
                                {endedAssignments.map((asgn) => (
                                  <tr key={asgn.id} className="hover:bg-slate-50/70 transition opacity-80">
                                    <td className="py-3 px-3.5 font-bold text-slate-900">{asgn.responsibility}</td>
                                    <td className="py-3 px-3.5">
                                      <span className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[10px] font-bold bg-slate-100 text-slate-600 border border-slate-200">
                                        <span className="h-1.5 w-1.5 rounded-full bg-slate-400" />
                                        Ended
                                      </span>
                                    </td>
                                    <td className="py-3 px-3.5 text-[11px] text-slate-600 font-medium">
                                      {asgn.responsibility === "ATTENDANCE"
                                        ? (asgn.allClasses ? "All Classes in Branch" : `${asgn.assignedClassIds?.length || 0} Specific Classes`)
                                        : "Branch-Wide"}
                                    </td>
                                    <td className="py-3 px-3.5 text-[11px] text-slate-600">
                                      {profile.school.name}
                                    </td>
                                    <td className="py-3 px-3.5 text-[11px] text-slate-500">
                                      {new Date(asgn.assignedAt).toLocaleDateString()}
                                    </td>
                                    <td className="py-3 px-3.5 text-[11px] text-rose-600 font-medium text-right">
                                      {asgn.deactivatedAt ? new Date(asgn.deactivatedAt).toLocaleDateString() : "Ended"}
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        ) : (
                          <div className="p-5 text-center text-xs text-slate-400 border border-dashed border-slate-200 rounded-2xl bg-white">
                            No ended assignments on record.
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              );
            })()}

            <div className="mt-5 pt-3.5 border-t border-slate-100 flex justify-end">
              <button
                type="button"
                onClick={() => setResponsibilityModalOpen(false)}
                className="w-full sm:w-auto rounded-xl border border-slate-200 px-5 py-2.5 text-xs sm:text-sm font-semibold text-slate-700 hover:bg-slate-50 transition cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* SALARY ALLOCATION MODAL */}
      {salaryModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs">
          <form
            onSubmit={handleSaveSalary}
            className="w-full max-w-lg rounded-3xl bg-white p-6 shadow-2xl border border-slate-100 animate-in fade-in"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <div className="grid h-9 w-9 place-items-center rounded-xl bg-emerald-50 text-emerald-600">
                  <Wallet className="h-5 w-5" />
                </div>
                <div>
                  <h4 className="text-base font-bold text-slate-900">Employee Salary Allocation</h4>
                  <p className="text-xs text-slate-500">Allocate or adjust the salary contract for this employee.</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSalaryModalOpen(false)}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4 space-y-3.5">
              {isSuperAdmin && schoolsList.length > 0 && (
                <label className="block text-xs font-semibold text-slate-700">
                  Branch
                  <select
                    value={salaryForm.schoolId}
                    onChange={(e) => setSalaryForm({ ...salaryForm, schoolId: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3 py-2 text-xs sm:text-sm outline-none focus:border-blue-500 focus:bg-white"
                  >
                    {schoolsList.map((sc) => (
                      <option key={sc.id} value={sc.id}>
                        {sc.name}
                      </option>
                    ))}
                  </select>
                </label>
              )}

              <div className="grid grid-cols-2 gap-3">
                <label className="block text-xs font-semibold text-slate-700">
                  Base Salary ($) *
                  <input
                    type="number"
                    step="0.01"
                    min="1"
                    required
                    placeholder="e.g. 450"
                    value={salaryForm.baseSalary}
                    onChange={(e) => setSalaryForm({ ...salaryForm, baseSalary: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3 py-2 text-xs sm:text-sm outline-none focus:border-blue-500 focus:bg-white font-bold text-slate-900"
                  />
                </label>

                <label className="block text-xs font-semibold text-slate-700">
                  Currency
                  <select
                    value={salaryForm.currency}
                    onChange={(e) => setSalaryForm({ ...salaryForm, currency: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3 py-2 text-xs sm:text-sm outline-none focus:border-blue-500 focus:bg-white"
                  >
                    <option value="USD">USD ($)</option>
                    <option value="SOS">SOS (Shiling)</option>
                  </select>
                </label>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <label className="block text-xs font-semibold text-slate-700">
                  Pay Frequency
                  <select
                    value={salaryForm.payFrequency}
                    onChange={(e) => setSalaryForm({ ...salaryForm, payFrequency: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3 py-2 text-xs sm:text-sm outline-none focus:border-blue-500 focus:bg-white"
                  >
                    <option value="MONTHLY">Monthly</option>
                    <option value="BIWEEKLY">Bi-Weekly</option>
                    <option value="WEEKLY">Weekly</option>
                  </select>
                </label>

                <label className="block text-xs font-semibold text-slate-700">
                  Effective Start Date *
                  <input
                    type="date"
                    required
                    value={salaryForm.startDate}
                    onChange={(e) => setSalaryForm({ ...salaryForm, startDate: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3 py-2 text-xs sm:text-sm outline-none focus:border-blue-500 focus:bg-white"
                  />
                </label>
              </div>

              <label className="block text-xs font-semibold text-slate-700">
                Notes & Terms
                <textarea
                  rows={2}
                  placeholder="e.g. Standard monthly salary payable on the 1st of each month..."
                  value={salaryForm.notes}
                  onChange={(e) => setSalaryForm({ ...salaryForm, notes: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50/50 p-2.5 text-xs outline-none focus:border-blue-500 focus:bg-white"
                />
              </label>
            </div>

            <div className="mt-5 flex justify-end gap-2 border-t border-slate-100 pt-3">
              <button
                type="button"
                onClick={() => setSalaryModalOpen(false)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingSalary}
                className="rounded-xl bg-emerald-600 hover:bg-emerald-500 px-5 py-2 text-xs font-semibold text-white shadow-xs transition disabled:opacity-50 cursor-pointer"
              >
                {savingSalary ? "Saving..." : "Save Salary Contract"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* CROSS-BRANCH ASSIGNMENT MODAL (FOR SUPER ADMIN) */}
      {assignBranchModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs">
          <form
            onSubmit={handleAssignBranch}
            className="w-full max-w-lg rounded-3xl bg-white p-6 shadow-2xl border border-slate-100 animate-in fade-in"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <div className="grid h-9 w-9 place-items-center rounded-xl bg-blue-50 text-blue-600">
                  <Building2 className="h-5 w-5" />
                </div>
                <div>
                  <h4 className="text-base font-bold text-slate-900">Assign to Another Branch</h4>
                  <p className="text-xs text-slate-500">Assign this employee to another branch within the institution.</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setAssignBranchModalOpen(false)}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4 space-y-3.5">
              <label className="block text-xs font-semibold text-slate-700">
                Branch *
                <select
                  required
                  value={assignBranchForm.schoolId}
                  onChange={(e) => setAssignBranchForm({ ...assignBranchForm, schoolId: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3 py-2 text-xs sm:text-sm outline-none focus:border-blue-500 focus:bg-white"
                >
                  <option value="">Select branch...</option>
                  {schoolsList.map((sc) => (
                    <option key={sc.id} value={sc.id}>
                      {sc.name}
                    </option>
                  ))}
                </select>
              </label>

              <div className="rounded-2xl border border-slate-200/80 bg-slate-50/50 p-3.5">
                <EditablePositionCombobox
                  categories={categories}
                  value={assignBranchForm.designation}
                  selectedPositionId={assignBranchForm.positionId}
                  onChange={(desig, posId) => {
                    setAssignBranchForm({ ...assignBranchForm, designation: desig, positionId: posId || "" });
                  }}
                  label="Job Position & Department"
                  placeholder="Select position..."
                  allowUnassigned={true}
                />
              </div>

              <label className="block text-xs font-semibold text-slate-700">
                Start / Join Date
                <input
                  type="date"
                  value={assignBranchForm.joinedAt}
                  onChange={(e) => setAssignBranchForm({ ...assignBranchForm, joinedAt: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3 py-2 text-xs sm:text-sm outline-none focus:border-blue-500 focus:bg-white"
                />
              </label>
            </div>

            <div className="mt-5 flex justify-end gap-2 border-t border-slate-100 pt-3">
              <button
                type="button"
                onClick={() => setAssignBranchModalOpen(false)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingBranchAssign || !assignBranchForm.schoolId}
                className="rounded-xl bg-blue-600 hover:bg-blue-500 px-5 py-2 text-xs font-semibold text-white shadow-xs transition disabled:opacity-50 cursor-pointer"
              >
                {savingBranchAssign ? "Assigning..." : "Assign to Branch"}
              </button>
            </div>
          </form>
        </div>
      )}

      {invitePath ? <PasswordLinkDialog email={inviteEmail} url={invitePath} onClose={() => setInvitePath("")} /> : null}

      {/* Edit Job Position & Role Modal */}
      {editOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs">
          <form
            onSubmit={handleSaveEdit}
            className="w-full max-w-lg rounded-3xl bg-white p-6 sm:p-7 shadow-2xl border border-slate-100 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3.5">
              <div>
                <h4 className="text-base font-bold text-slate-900 flex items-center gap-2">
                  <Pencil className="h-4 w-4 text-blue-600" />
                  {isSuperAdmin ? "Edit Staff Profile & Details" : "Edit Job Position & Role"}
                </h4>
                <p className="text-xs text-slate-500 mt-0.5">
                  {isSuperAdmin
                    ? "Update personal identity, contact details, dates, and job position."
                    : "Update employee assignment, position designation, and responsibilities."}
                </p>
              </div>
              <button type="button" onClick={() => setEditOpen(false)} className="text-slate-400 hover:text-slate-600 p-1 cursor-pointer">
                <X className="h-5 w-5" />
              </button>
            </div>

            {!isSuperAdmin && (
              /* Locked Identity Card (Read-only Institutional Record for School Admin) */
              <div className="mt-4 rounded-2xl border border-slate-200/80 bg-slate-50/70 p-3.5 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <AdminAvatar
                    photoUrl={profile.photoUrl}
                    name={profile.name}
                    size="md"
                    className="h-10 w-10 rounded-xl shrink-0"
                  />
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-slate-900 truncate">{profile.name}</p>
                    <p className="text-xs text-slate-500 font-mono truncate">{profile.publicId} • {profile.phone}</p>
                  </div>
                </div>
                <span className="shrink-0 rounded-full bg-slate-200/80 px-2.5 py-1 text-[10px] font-bold text-slate-600 flex items-center gap-1">
                  <ShieldCheck className="h-3 w-3 text-slate-500" />
                  Locked Identity
                </span>
              </div>
            )}

            <div className="mt-4 space-y-4">
              {isSuperAdmin && (
                <div className="space-y-3 rounded-2xl border border-blue-100 bg-blue-50/30 p-3.5">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-blue-700">
                    Personal &amp; Contact Information
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">First Name *</label>
                      <input
                        required
                        minLength={2}
                        value={editForm.firstName}
                        onChange={(e) => setEditForm({ ...editForm, firstName: e.target.value })}
                        className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs sm:text-sm outline-none focus:border-blue-500"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">Last Name *</label>
                      <input
                        required
                        minLength={2}
                        value={editForm.lastName}
                        onChange={(e) => setEditForm({ ...editForm, lastName: e.target.value })}
                        className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs sm:text-sm outline-none focus:border-blue-500"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">Phone *</label>
                      <input
                        required
                        minLength={5}
                        value={editForm.phone}
                        onChange={(e) => setEditForm({ ...editForm, phone: e.target.value })}
                        className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs sm:text-sm outline-none focus:border-blue-500"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">Email</label>
                      <input
                        type="email"
                        value={editForm.email}
                        onChange={(e) => setEditForm({ ...editForm, email: e.target.value })}
                        className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs sm:text-sm outline-none focus:border-blue-500"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">Date of Birth</label>
                      <input
                        type="date"
                        value={editForm.dateOfBirth}
                        onChange={(e) => setEditForm({ ...editForm, dateOfBirth: e.target.value })}
                        className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs sm:text-sm outline-none focus:border-blue-500"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">Gender</label>
                      <select
                        value={editForm.gender}
                        onChange={(e) => setEditForm({ ...editForm, gender: e.target.value })}
                        className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs sm:text-sm outline-none focus:border-blue-500"
                      >
                        <option value="">-- Select --</option>
                        <option value="MALE">Male</option>
                        <option value="FEMALE">Female</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">Joined Date</label>
                      <input
                        type="date"
                        value={editForm.joinedAt}
                        onChange={(e) => setEditForm({ ...editForm, joinedAt: e.target.value })}
                        className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs sm:text-sm outline-none focus:border-blue-500"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">Address</label>
                      <input
                        value={editForm.address}
                        onChange={(e) => setEditForm({ ...editForm, address: e.target.value })}
                        placeholder="City / District..."
                        className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs sm:text-sm outline-none focus:border-blue-500"
                      />
                    </div>
                  </div>
                </div>
              )}

              <div>
                <EditablePositionCombobox
                  categories={categories}
                  value={editForm.designation}
                  selectedPositionId={editForm.positionId}
                  onChange={(desig, posId) => {
                    setEditForm({ ...editForm, designation: desig, positionId: posId || "" });
                  }}
                  label="Job Position & Department"
                  placeholder="Select position..."
                  allowUnassigned={true}
                  required={true}
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Role Description & Responsibilities (Optional)
                </label>
                <textarea
                  rows={4}
                  value={editForm.description}
                  onChange={(e) => setEditForm({ ...editForm, description: e.target.value })}
                  placeholder="Enter role responsibilities, job duties, or campus operational notes..."
                  className="w-full rounded-xl border border-slate-200 bg-slate-50/50 p-3 text-xs sm:text-sm outline-none focus:border-blue-500 focus:bg-white transition"
                />
              </div>
            </div>

            <div className="mt-6 flex justify-end gap-2 border-t border-slate-100 pt-3">
              <button
                type="button"
                onClick={() => setEditOpen(false)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingEdit}
                className="rounded-xl bg-blue-600 px-5 py-2 text-xs font-bold text-white shadow-sm hover:bg-blue-500 transition disabled:opacity-50 cursor-pointer"
              >
                {savingEdit ? "Saving..." : "Save Job Position"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Toggle ConfirmModal */}
      <ConfirmModal
        isOpen={toggleOpen}
        onClose={() => setToggleOpen(false)}
        onConfirm={handleConfirmToggle}
        title={profile.isActive ? "Deactivate Staff from School" : "Activate Staff Member"}
        targetName={profile.name}
        targetType="Staff Member"
        description={
          profile.isActive
            ? `Deactivating this staff member only affects their employment at THIS school. Their global identity and employments at any other schools will remain intact.`
            : `Reactivate this staff member's active employment at this school.`
        }
        confirmText={profile.isActive ? "Deactivate from School" : "Activate"}
        cancelText="Cancel"
        isDestructive={profile.isActive}
      />

      {/* Delete ConfirmModal */}
      <ConfirmModal
        isOpen={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        onConfirm={handleConfirmDelete}
        title="Delete Staff Member"
        targetName={profile.name}
        targetType="Staff Member"
        description={`Are you sure you want to delete ${profile.name}? All employment records at this school will be removed.`}
        confirmText="Yes, Delete Staff"
        cancelText="Cancel"
        isDestructive={true}
        requireKeyword="DELETE"
        showMultiSchoolScope={isSuperAdmin}
        scope={deleteScope}
        onScopeChange={setDeleteScope}
      />
    </div>
  );
}
