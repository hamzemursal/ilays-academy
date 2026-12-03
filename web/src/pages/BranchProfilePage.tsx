import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  AlertCircle,
  ArrowLeft,
  Building2,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  ExternalLink,
  GraduationCap,
  History,
  Layers,
  Mail,
  MapPin,
  Pencil,
  Phone,
  RefreshCw,
  Shield,
  ShieldAlert,
  Trash2,
  User,
  UserCheck,
  UserMinus,
  UserPlus,
  Users,
  UsersRound,
  X,
} from "lucide-react";
import { api } from "../lib/api";
import { PasswordLinkDialog } from "../components/PasswordLinkDialog";

export interface BranchDetails {
  id: string;
  publicId: string | null;
  name: string;
  code: string;
  type: string;
  address: string | null;
  contactPhone?: string | null;
  contactEmail?: string | null;
  description: string | null;
  isActive: boolean;
  primaryColor?: string;
  accentColor?: string;
  iconKey?: string;
  createdAt: string;
  updatedAt: string;
  createdBy?: {
    id: string;
    firstName: string;
    lastName: string;
    email: string;
  } | null;
  currentAdmin: {
    id: string;
    publicId: string;
    userId: string;
    name: string;
    firstName: string;
    lastName: string;
    email: string;
    phone: string | null;
    photoUrl: string | null;
    assignedAt: string;
    status: string;
  } | null;
  adminHistory: Array<{
    id: string;
    adminId: string;
    adminPublicId: string;
    adminName: string;
    adminEmail: string;
    adminPhone: string | null;
    adminPhotoUrl: string | null;
    status: string;
    assignedAt: string;
    assignedBy: string | null;
    deactivatedAt: string | null;
    deactivatedBy: string | null;
    deactivationReason: string | null;
  }>;
  stats: {
    students: number;
    teachers: number;
    staff: number;
    accountants: number;
    academicYears: number;
  };
}

export function BranchProfilePage({
  branchId: propBranchId,
  onClose,
}: {
  branchId?: string;
  onClose?: () => void;
}) {
  const params = useParams<{ branchId: string }>();
  const navigate = useNavigate();
  const id = propBranchId || params.branchId;

  const [branch, setBranch] = useState<BranchDetails | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  // Modals
  const [editOpen, setEditOpen] = useState(false);
  const [editForm, setEditForm] = useState({
    name: "",
    address: "",
    contactPhone: "",
    contactEmail: "",
    description: "",
    type: "PRIMARY_AND_SECONDARY",
  });

  const [assignOpen, setAssignOpen] = useState(false);
  const [eligibleAdmins, setEligibleAdmins] = useState<Array<{ id: string; publicId: string; name: string; email: string }>>([]);
  const [selectedAdminId, setSelectedAdminId] = useState("");
  const [assignLoading, setAssignLoading] = useState(false);

  const [removeOpen, setRemoveOpen] = useState(false);
  const [removeReason, setRemoveReason] = useState("");
  const [removeLoading, setRemoveLoading] = useState(false);

  const [replaceOpen, setReplaceOpen] = useState(false);
  const [replaceReason, setReplaceReason] = useState("");
  const [replaceAdminId, setReplaceAdminId] = useState("");
  const [replaceLoading, setReplaceLoading] = useState(false);

  const [inviteDialog, setInviteDialog] = useState<{ email: string; url: string } | null>(null);

  async function loadBranch() {
    if (!id) return;
    setLoading(true);
    setError("");
    try {
      const data = await api<BranchDetails>(`/api/v1/superadmin/schools/${id}`);
      setBranch(data);
      setEditForm({
        name: data.name,
        address: data.address || "",
        contactPhone: data.contactPhone || "",
        contactEmail: data.contactEmail || "",
        description: data.description || "",
        type: data.type || "PRIMARY_AND_SECONDARY",
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load branch details.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadBranch();
  }, [id]);

  async function openAssignModal() {
    setSelectedAdminId("");
    setAssignOpen(true);
    try {
      const list = await api<Array<{ id: string; publicId: string; name: string; email: string }>>(
        "/api/v1/superadmin/admins/eligible"
      );
      setEligibleAdmins(list);
    } catch {
      setEligibleAdmins([]);
    }
  }

  async function openReplaceModal() {
    setReplaceAdminId("");
    setReplaceReason("");
    setReplaceOpen(true);
    try {
      const list = await api<Array<{ id: string; publicId: string; name: string; email: string }>>(
        "/api/v1/superadmin/admins/eligible"
      );
      setEligibleAdmins(list);
    } catch {
      setEligibleAdmins([]);
    }
  }

  async function handleEditSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!branch) return;
    setError("");
    try {
      await api(`/api/v1/superadmin/schools/${branch.id}`, {
        method: "PATCH",
        body: JSON.stringify(editForm),
      });
      setMessage("Branch details updated successfully.");
      setEditOpen(false);
      loadBranch();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update branch.");
    }
  }

  async function handleAssignSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!branch || !selectedAdminId) return;
    setAssignLoading(true);
    setError("");
    try {
      const res = await api<{ ok: boolean; setPasswordPath?: string; admin: { publicId: string; email: string } }>(
        `/api/v1/superadmin/schools/${branch.id}/assign-admin`,
        {
          method: "POST",
          body: JSON.stringify({ adminId: selectedAdminId }),
        }
      );
      setMessage(`Admin ${res.admin.publicId} assigned to ${branch.name}.`);
      setAssignOpen(false);
      loadBranch();
      if (res.setPasswordPath) {
        setInviteDialog({ email: res.admin.email, url: res.setPasswordPath });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to assign admin.");
    } finally {
      setAssignLoading(false);
    }
  }

  async function handleRemoveSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!branch || !branch.currentAdmin) return;
    setRemoveLoading(true);
    setError("");
    try {
      await api(`/api/v1/superadmin/schools/${branch.id}/remove-admin`, {
        method: "POST",
        body: JSON.stringify({
          adminId: branch.currentAdmin.id,
          reason: removeReason,
        }),
      });
      setMessage("School Admin removed from branch. Account returned to UNASSIGNED state.");
      setRemoveOpen(false);
      setRemoveReason("");
      loadBranch();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to remove admin.");
    } finally {
      setRemoveLoading(false);
    }
  }

  async function handleReplaceSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!branch || !branch.currentAdmin || !replaceAdminId) return;
    setReplaceLoading(true);
    setError("");
    try {
      const res = await api<{ ok: boolean; setPasswordPath?: string; newAdmin: { publicId: string; email: string } }>(
        `/api/v1/superadmin/schools/${branch.id}/replace-admin`,
        {
          method: "POST",
          body: JSON.stringify({
            formerAdminId: branch.currentAdmin.id,
            reason: replaceReason,
            newAdminId: replaceAdminId,
          }),
        }
      );
      setMessage(`Replaced admin with ${res.newAdmin.publicId}.`);
      setReplaceOpen(false);
      setReplaceReason("");
      loadBranch();
      if (res.setPasswordPath) {
        setInviteDialog({ email: res.newAdmin.email, url: res.setPasswordPath });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to replace admin.");
    } finally {
      setReplaceLoading(false);
    }
  }

  if (loading) {
    return (
      <div className="flex min-h-[400px] items-center justify-center">
        <div className="flex items-center gap-3 text-slate-500">
          <RefreshCw className="h-5 w-5 animate-spin text-blue-600" />
          <span className="text-sm font-medium">Loading branch profile...</span>
        </div>
      </div>
    );
  }

  if (!branch) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-xs">
        <Building2 className="mx-auto h-12 w-12 text-slate-400" />
        <h3 className="mt-3 text-base font-bold text-slate-900">Branch not found</h3>
        <p className="mt-1 text-xs text-slate-500">The requested branch profile could not be located.</p>
        <button
          type="button"
          onClick={() => (onClose ? onClose() : navigate("/superadmin/dashboard?tab=schools"))}
          className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-500"
        >
          <ArrowLeft className="h-4 w-4" /> Back to Branches
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-5 animate-in fade-in duration-200">
      {/* Top Breadcrumb & Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/90 bg-white p-4 sm:p-5 shadow-xs">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => (onClose ? onClose() : navigate("/superadmin/dashboard?tab=schools"))}
            className="grid h-10 w-10 place-items-center rounded-xl border border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition cursor-pointer"
            title="Back"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-mono text-xs font-bold text-blue-700 bg-blue-50 border border-blue-200/60 rounded-md px-2 py-0.5">
                {branch.publicId || branch.code}
              </span>
              <h2 className="text-xl sm:text-2xl font-black text-slate-950 tracking-tight">{branch.name}</h2>
              <span
                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-bold border ${
                  branch.isActive
                    ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                    : "bg-slate-100 text-slate-500 border-slate-200"
                }`}
              >
                <span className={`h-1.5 w-1.5 rounded-full ${branch.isActive ? "bg-emerald-500" : "bg-slate-400"}`} />
                {branch.isActive ? "Active Branch" : "Inactive"}
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-0.5 flex items-center gap-1.5">
              <Building2 className="h-3.5 w-3.5 text-slate-400" />
              <span>Ilays Academy Branch Network</span>
              <span>·</span>
              <span>Created {new Date(branch.createdAt).toLocaleDateString()}</span>
              {branch.createdBy && (
                <>
                  <span>·</span>
                  <span>Created by {branch.createdBy.firstName} {branch.createdBy.lastName}</span>
                </>
              )}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setEditOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 shadow-2xs transition cursor-pointer"
          >
            <Pencil className="h-3.5 w-3.5 text-slate-500" />
            <span>Edit Branch</span>
          </button>
          {branch.isActive && (
            <button
              type="button"
              onClick={() => {
                api(`/api/v1/superadmin/schools/${branch.id}/enter`, { method: "POST" })
                  .then(() => {
                    window.location.assign("/school/dashboard");
                  })
                  .catch((err) => setError(err instanceof Error ? err.message : "Could not enter branch."));
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs font-bold text-white hover:bg-blue-500 shadow-xs transition cursor-pointer"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              <span>Enter Portal</span>
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="flex items-center gap-2 rounded-xl bg-rose-50 border border-rose-200 p-3 text-xs text-rose-700 font-medium">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}
      {message && (
        <div className="flex items-center gap-2 rounded-xl bg-emerald-50 border border-emerald-200 p-3 text-xs text-emerald-700 font-medium">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{message}</span>
        </div>
      )}

      {/* Main Grid: 2 Columns (Left: Branch & Admin Info, Right: Overview Statistics & History) */}
      <div className="grid gap-5 lg:grid-cols-3">
        {/* Left Column (1 col): Branch Info & Current Admin */}
        <div className="space-y-5 lg:col-span-1">
          {/* Branch Information Card */}
          <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs">
            <h3 className="text-sm font-bold uppercase tracking-wider text-slate-500 border-b border-slate-100 pb-3">
              Branch Information
            </h3>
            <div className="mt-4 space-y-3.5 text-xs">
              <div>
                <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wide">Permanent Branch ID</span>
                <p className="mt-0.5 font-mono text-sm font-bold text-blue-900 bg-blue-50/70 border border-blue-200/50 rounded-lg p-2">
                  {branch.publicId || branch.code}
                </p>
              </div>

              <div>
                <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wide">Campus Address</span>
                <p className="mt-0.5 text-slate-800 font-medium flex items-start gap-1.5">
                  <MapPin className="h-4 w-4 text-slate-400 shrink-0 mt-0.5" />
                  <span>{branch.address || "No physical address provided"}</span>
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                <div className="rounded-lg border border-slate-100 bg-slate-50/80 p-2">
                  <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wide block">Branch Phone</span>
                  <p className="mt-0.5 text-xs font-semibold text-slate-800 flex items-center gap-1.5 truncate">
                    <Phone className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                    <span className="truncate">{branch.contactPhone || "Not configured"}</span>
                  </p>
                </div>
                <div className="rounded-lg border border-slate-100 bg-slate-50/80 p-2">
                  <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wide block">Branch Email</span>
                  <p className="mt-0.5 text-xs font-semibold text-slate-800 flex items-center gap-1.5 truncate">
                    <Mail className="h-3.5 w-3.5 text-blue-600 shrink-0" />
                    <span className="truncate">{branch.contactEmail || "Not configured"}</span>
                  </p>
                </div>
              </div>

              <div>
                <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wide">Educational Level</span>
                <p className="mt-0.5 font-semibold text-slate-800 capitalize">
                  {branch.type.replace(/_/g, " ").toLowerCase()}
                </p>
              </div>

              <div>
                <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wide">Description</span>
                <p className="mt-0.5 text-slate-600 leading-relaxed bg-slate-50 rounded-lg p-2.5 border border-slate-100">
                  {branch.description || "No description provided for this campus."}
                </p>
              </div>

              <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-500">
                <span>Branch Code</span>
                <span className="font-mono font-bold text-slate-700">{branch.code}</span>
              </div>
            </div>
          </div>

          {/* Administration Information Card */}
          <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-sm font-bold uppercase tracking-wider text-slate-500">
                Administration Information
              </h3>
              {branch.currentAdmin ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700 border border-emerald-200">
                  Assigned
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-700 border border-amber-200">
                  Unassigned
                </span>
              )}
            </div>

            {branch.currentAdmin ? (
              <div className="mt-4 space-y-4">
                <div className="flex items-center gap-3">
                  <div className="grid h-12 w-12 place-items-center rounded-2xl bg-blue-600 text-white font-bold text-lg shadow-sm">
                    {branch.currentAdmin.firstName[0]}
                    {branch.currentAdmin.lastName[0]}
                  </div>
                  <div className="min-w-0 flex-1">
                    <h4 className="font-bold text-sm text-slate-900 truncate">
                      {branch.currentAdmin.firstName} {branch.currentAdmin.lastName}
                    </h4>
                    <p className="font-mono text-xs font-semibold text-blue-700">
                      {branch.currentAdmin.publicId}
                    </p>
                    <p className="text-[11px] text-slate-500 truncate">{branch.currentAdmin.email}</p>
                  </div>
                </div>

                <div className="rounded-xl bg-slate-50 p-3 space-y-2 text-xs border border-slate-100">
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500">Phone Number</span>
                    <span className="font-medium text-slate-800">{branch.currentAdmin.phone || "Not provided"}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500">Assigned Since</span>
                    <span className="font-medium text-slate-800">
                      {new Date(branch.currentAdmin.assignedAt).toLocaleDateString()}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500">Assignment Policy</span>
                    <span className="font-bold text-blue-700">Strict 1:1 Active</span>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 pt-1">
                  <button
                    type="button"
                    onClick={openReplaceModal}
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-amber-200 bg-amber-50/70 hover:bg-amber-100/70 py-2 text-xs font-semibold text-amber-800 transition cursor-pointer"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    <span>Replace Admin</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setRemoveOpen(true)}
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50/70 hover:bg-rose-100/70 py-2 text-xs font-semibold text-rose-800 transition cursor-pointer"
                  >
                    <UserMinus className="h-3.5 w-3.5" />
                    <span>Remove Admin</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="mt-6 text-center py-4">
                <div className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-amber-50 text-amber-600 border border-amber-200/60">
                  <ShieldAlert className="h-6 w-6" />
                </div>
                <h4 className="mt-3 text-sm font-bold text-slate-900">No School Admin Assigned</h4>
                <p className="mt-1 text-xs text-slate-500 max-w-xs mx-auto">
                  This branch is currently running without an appointed administrator.
                </p>
                <button
                  type="button"
                  onClick={openAssignModal}
                  className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 px-4 py-2 text-xs font-bold text-white shadow-xs transition cursor-pointer"
                >
                  <UserPlus className="h-4 w-4" />
                  <span>Assign School Admin</span>
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Right Column (2 cols): Overview Statistics & Admin Assignment History */}
        <div className="space-y-5 lg:col-span-2">
          {/* Branch Overview Statistics */}
          <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs">
            <h3 className="text-sm font-bold uppercase tracking-wider text-slate-500 border-b border-slate-100 pb-3">
              Branch Overview Statistics
            </h3>
            <div className="mt-4 grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="rounded-xl border border-blue-100 bg-blue-50/40 p-3.5 flex items-center gap-3">
                <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-blue-100 text-blue-700">
                  <GraduationCap className="h-5 w-5" />
                </div>
                <div>
                  <p className="text-[11px] font-semibold text-slate-500 uppercase tracking-wide">Active Students</p>
                  <p className="text-xl font-black text-slate-950">{branch.stats.students}</p>
                </div>
              </div>

              <div className="rounded-xl border border-indigo-100 bg-indigo-50/40 p-3.5 flex items-center gap-3">
                <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-indigo-100 text-indigo-700">
                  <Users className="h-5 w-5" />
                </div>
                <div>
                  <p className="text-[11px] font-semibold text-slate-500 uppercase tracking-wide">Teachers</p>
                  <p className="text-xl font-black text-slate-950">{branch.stats.teachers}</p>
                </div>
              </div>

              <div className="rounded-xl border border-teal-100 bg-teal-50/40 p-3.5 flex items-center gap-3">
                <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-teal-100 text-teal-700">
                  <UsersRound className="h-5 w-5" />
                </div>
                <div>
                  <p className="text-[11px] font-semibold text-slate-500 uppercase tracking-wide">Staff Members</p>
                  <p className="text-xl font-black text-slate-950">{branch.stats.staff}</p>
                </div>
              </div>

              <div className="rounded-xl border border-purple-100 bg-purple-50/40 p-3.5 flex items-center gap-3">
                <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-purple-100 text-purple-700">
                  <Building2 className="h-5 w-5" />
                </div>
                <div>
                  <p className="text-[11px] font-semibold text-slate-500 uppercase tracking-wide">Accountants</p>
                  <p className="text-xl font-black text-slate-950">{branch.stats.accountants}</p>
                </div>
              </div>
            </div>
          </div>

          {/* Administration Assignment History */}
          <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <History className="h-4 w-4 text-slate-500" />
                <h3 className="text-sm font-bold uppercase tracking-wider text-slate-700">
                  Branch Administration History
                </h3>
              </div>
              <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-bold text-slate-700">
                {branch.adminHistory.length} Assignment Record(s)
              </span>
            </div>

            <div className="mt-4 overflow-x-auto">
              {branch.adminHistory.length > 0 ? (
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-100 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                      <th className="pb-2.5 font-bold">Admin ID & Name</th>
                      <th className="pb-2.5 font-bold">Assigned Period</th>
                      <th className="pb-2.5 font-bold">Status</th>
                      <th className="pb-2.5 font-bold">Assigned By</th>
                      <th className="pb-2.5 font-bold">Closing Reason</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {branch.adminHistory.map((item) => (
                      <tr key={item.id} className="hover:bg-slate-50/60 transition">
                        <td className="py-3 pr-3">
                          <div className="flex items-center gap-2">
                            <div className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-blue-100 text-blue-700 font-bold text-xs">
                              {item.adminName[0]}
                            </div>
                            <div className="min-w-0">
                              <p className="font-bold text-slate-900">{item.adminName}</p>
                              <p className="font-mono text-[10px] text-blue-700 font-semibold">{item.adminPublicId}</p>
                            </div>
                          </div>
                        </td>
                        <td className="py-3 pr-3 text-slate-600">
                          <p className="font-medium text-slate-900">
                            {new Date(item.assignedAt).toLocaleDateString()}
                          </p>
                          <p className="text-[10px] text-slate-400">
                            {item.deactivatedAt
                              ? `Ended: ${new Date(item.deactivatedAt).toLocaleDateString()}`
                              : "Currently Active"}
                          </p>
                        </td>
                        <td className="py-3 pr-3">
                          <span
                            className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-bold ${
                              item.status === "ACTIVE"
                                ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                                : item.status === "TERMINATED"
                                ? "bg-rose-50 text-rose-700 border border-rose-200"
                                : "bg-slate-100 text-slate-600 border border-slate-200"
                            }`}
                          >
                            {item.status}
                          </span>
                        </td>
                        <td className="py-3 pr-3 text-slate-600">
                          <p className="text-slate-900 font-medium">{item.assignedBy || "Super Admin"}</p>
                          {item.deactivatedBy && (
                            <p className="text-[10px] text-slate-400">Closed by: {item.deactivatedBy}</p>
                          )}
                        </td>
                        <td className="py-3 text-slate-600">
                          <p className="text-[11px] italic max-w-xs truncate">
                            {item.deactivationReason || (item.status === "ACTIVE" ? "Current Tenure" : "Not specified")}
                          </p>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <div className="py-8 text-center text-slate-400 italic">
                  No historical admin assignments recorded for this campus yet.
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* EDIT MODAL */}
      {editOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-xs">
          <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-2xl border border-slate-100">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-base font-bold text-slate-950">Edit Branch Details</h3>
              <button
                type="button"
                onClick={() => setEditOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 transition cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleEditSubmit} className="mt-4 space-y-3.5 text-xs">
              <label className="block">
                <span className="font-semibold text-slate-700">Branch Name *</span>
                <input
                  type="text"
                  value={editForm.name}
                  onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
                  required
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-blue-500 font-semibold text-slate-900"
                />
              </label>

              <label className="block">
                <span className="font-semibold text-slate-700">Campus Address</span>
                <input
                  type="text"
                  value={editForm.address}
                  onChange={(e) => setEditForm({ ...editForm, address: e.target.value })}
                  placeholder="e.g. Sanaag Campus, Main St."
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-blue-500"
                />
              </label>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block">
                  <span className="font-semibold text-slate-700">Branch Contact Phone</span>
                  <input
                    type="text"
                    value={editForm.contactPhone}
                    onChange={(e) => setEditForm({ ...editForm, contactPhone: e.target.value })}
                    placeholder="e.g. +252 63 4000000"
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-blue-500"
                  />
                </label>

                <label className="block">
                  <span className="font-semibold text-slate-700">Branch Contact Email</span>
                  <input
                    type="email"
                    value={editForm.contactEmail}
                    onChange={(e) => setEditForm({ ...editForm, contactEmail: e.target.value })}
                    placeholder="e.g. campus@ilays.edu"
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-blue-500"
                  />
                </label>
              </div>

              <label className="block">
                <span className="font-semibold text-slate-700">School Level</span>
                <select
                  value={editForm.type}
                  onChange={(e) => setEditForm({ ...editForm, type: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-blue-500 cursor-pointer"
                >
                  <option value="PRIMARY_AND_SECONDARY">Primary & Secondary</option>
                  <option value="PRIMARY_ONLY">Primary Only</option>
                  <option value="SECONDARY_ONLY">Secondary Only</option>
                </select>
              </label>

              <label className="block">
                <span className="font-semibold text-slate-700">Description</span>
                <textarea
                  value={editForm.description}
                  onChange={(e) => setEditForm({ ...editForm, description: e.target.value })}
                  rows={3}
                  placeholder="Overview of this campus facility..."
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-blue-500"
                />
              </label>

              <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={() => setEditOpen(false)}
                  className="rounded-xl border border-slate-200 px-4 py-2 font-semibold text-slate-600 hover:bg-slate-50 transition cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-xl bg-blue-600 px-4 py-2 font-semibold text-white hover:bg-blue-500 shadow-xs transition cursor-pointer"
                >
                  Save Changes
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ASSIGN ADMIN MODAL (STRICT 1:1) */}
      {assignOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl border border-slate-100">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-base font-bold text-slate-950">Assign School Admin</h3>
                <p className="text-xs text-slate-500 mt-0.5">Campus: {branch.name}</p>
              </div>
              <button
                type="button"
                onClick={() => setAssignOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 transition cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleAssignSubmit} className="mt-4 space-y-4 text-xs">
              <div className="rounded-xl bg-blue-50/70 border border-blue-200/60 p-3 text-blue-900 leading-relaxed">
                <p className="font-bold flex items-center gap-1.5">
                  <Shield className="h-4 w-4 text-blue-600" />
                  <span>Strict 1:1 Assignment Policy</span>
                </p>
                <p className="mt-1 text-[11px] text-blue-800">
                  Only eligible School Admins with <strong>0 active branch assignments</strong> are listed below. One Admin can only manage ONE Branch at a time.
                </p>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Select Eligible Unassigned Admin *
                </label>
                {eligibleAdmins.length === 0 ? (
                  <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-amber-900 text-xs">
                    No unassigned eligible School Admins found. Please create a new School Admin first.
                  </div>
                ) : (
                  <select
                    value={selectedAdminId}
                    onChange={(e) => setSelectedAdminId(e.target.value)}
                    required
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-blue-500 cursor-pointer"
                  >
                    <option value="">-- Choose unassigned Admin --</option>
                    {eligibleAdmins.map((adm) => (
                      <option key={adm.id} value={adm.id}>
                        {adm.name} ({adm.publicId}) · {adm.email}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={() => setAssignOpen(false)}
                  className="rounded-xl border border-slate-200 px-4 py-2 font-semibold text-slate-600 hover:bg-slate-50 transition cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={!selectedAdminId || assignLoading}
                  className="rounded-xl bg-blue-600 px-4 py-2 font-semibold text-white hover:bg-blue-500 shadow-xs transition disabled:opacity-50 cursor-pointer"
                >
                  {assignLoading ? "Assigning..." : "Confirm & Send Invite"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* REMOVE ADMIN MODAL */}
      {removeOpen && branch.currentAdmin && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl border border-slate-100">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-base font-bold text-slate-950">Remove School Admin</h3>
              <button
                type="button"
                onClick={() => setRemoveOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 transition cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleRemoveSubmit} className="mt-4 space-y-4 text-xs">
              <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 text-amber-900">
                <p className="font-semibold">
                  Remove Admin {branch.currentAdmin.name} ({branch.currentAdmin.publicId})?
                </p>
                <p className="mt-1 text-[11px] text-amber-800 leading-relaxed">
                  Their branch assignment will be archived in the history log. The Admin identity will remain intact and return to the <strong>UNASSIGNED</strong> pool.
                </p>
              </div>

              <label className="block">
                <span className="font-semibold text-slate-700">Reason for Removal *</span>
                <textarea
                  value={removeReason}
                  onChange={(e) => setRemoveReason(e.target.value)}
                  required
                  rows={2}
                  placeholder="e.g. End of campus administrative tenure, department rotation..."
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-rose-500"
                />
              </label>

              <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={() => setRemoveOpen(false)}
                  className="rounded-xl border border-slate-200 px-4 py-2 font-semibold text-slate-600 hover:bg-slate-50 transition cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={!removeReason || removeLoading}
                  className="rounded-xl bg-rose-600 px-4 py-2 font-semibold text-white hover:bg-rose-500 shadow-xs transition disabled:opacity-50 cursor-pointer"
                >
                  {removeLoading ? "Removing..." : "Confirm Removal"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* REPLACE ADMIN MODAL */}
      {replaceOpen && branch.currentAdmin && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl border border-slate-100">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-base font-bold text-slate-950">Replace School Admin</h3>
              <button
                type="button"
                onClick={() => setReplaceOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 transition cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleReplaceSubmit} className="mt-4 space-y-4 text-xs">
              <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 text-amber-900 text-xs">
                <p className="font-semibold">
                  Former Admin: {branch.currentAdmin.name} ({branch.currentAdmin.publicId})
                </p>
                <p className="mt-1 text-[11px] text-amber-800 leading-relaxed">
                  Their tenure will be closed and preserved in the audit log. The newly appointed admin will take active management of {branch.name}.
                </p>
              </div>

              <label className="block">
                <span className="font-semibold text-slate-700">Reason for Closing Former Admin's Term *</span>
                <input
                  type="text"
                  value={replaceReason}
                  onChange={(e) => setReplaceReason(e.target.value)}
                  required
                  placeholder="e.g. Scheduled leadership transition"
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none"
                />
              </label>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Select Replacement Unassigned Admin *
                </label>
                {eligibleAdmins.length === 0 ? (
                  <p className="text-amber-800 italic">No unassigned eligible School Admins found.</p>
                ) : (
                  <select
                    value={replaceAdminId}
                    onChange={(e) => setReplaceAdminId(e.target.value)}
                    required
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none"
                  >
                    <option value="">-- Choose replacement Admin --</option>
                    {eligibleAdmins.map((adm) => (
                      <option key={adm.id} value={adm.id}>
                        {adm.name} ({adm.publicId})
                      </option>
                    ))}
                  </select>
                )}
              </div>

              <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={() => setReplaceOpen(false)}
                  className="rounded-xl border border-slate-200 px-4 py-2 font-semibold text-slate-600 hover:bg-slate-50 transition cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={!replaceReason || !replaceAdminId || replaceLoading}
                  className="rounded-xl bg-amber-600 px-4 py-2 font-semibold text-white hover:bg-amber-500 shadow-xs transition disabled:opacity-50 cursor-pointer"
                >
                  {replaceLoading ? "Replacing..." : "Confirm Replacement"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* INVITE PASSWORD DIALOG */}
      {inviteDialog && (
        <PasswordLinkDialog
          email={inviteDialog.email}
          url={inviteDialog.url}
          onClose={() => setInviteDialog(null)}
        />
      )}
    </div>
  );
}
