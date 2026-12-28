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
  History,
  KeyRound,
  Mail,
  MapPin,
  Pencil,
  Phone,
  RefreshCw,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  User,
  UserCheck,
  UserMinus,
  UserPlus,
  X,
} from "lucide-react";
import { api } from "../lib/api";
import { PasswordLinkDialog } from "../components/PasswordLinkDialog";
import { RoleAvatarIcon } from "../components/AdminAvatar";

export interface AdminProfileDetails {
  id: string;
  publicId: string;
  userId: string;
  employeeId?: string | null;
  status: string;
  lifecycleStatus: string;
  joinedAt: string;
  appointmentDate?: string | null;
  closedAt?: string | null;
  closedReason?: string | null;
  user: {
    id: string;
    firstName: string;
    lastName: string;
    email: string;
    phone: string | null;
    photoUrl: string | null;
    status: string;
  };
  employee?: {
    id: string;
    middleName?: string | null;
    dateOfBirth?: string | null;
    nationalId?: string | null;
    address?: string | null;
    photoUrl?: string | null;
  } | null;
  currentBranch?: {
    schoolId: string;
    schoolPublicId: string | null;
    schoolName: string;
    code: string;
    assignedAt: string;
    status: string;
  } | null;
  branches: Array<{
    id: string;
    schoolId: string;
    status: string;
    assignedAt: string;
    deactivatedAt?: string | null;
    deactivationReason?: string | null;
    school: {
      id: string;
      publicId: string | null;
      name: string;
      code: string;
      type: string;
      address: string | null;
    };
    assignedBy?: { id: string; firstName: string; lastName: string; email: string } | null;
    deactivatedBy?: { id: string; firstName: string; lastName: string; email: string } | null;
  }>;
}

export function SchoolAdminProfilePage({
  adminId: propAdminId,
  onClose,
}: {
  adminId?: string;
  onClose?: () => void;
}) {
  const params = useParams<{ adminId: string }>();
  const navigate = useNavigate();
  const id = propAdminId || params.adminId;

  const [admin, setAdmin] = useState<AdminProfileDetails | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  // Modals & Action States
  const [assignOpen, setAssignOpen] = useState(false);
  const [availableBranches, setAvailableBranches] = useState<Array<{ id: string; publicId: string | null; name: string }>>([]);
  const [selectedBranchId, setSelectedBranchId] = useState("");
  const [assignLoading, setAssignLoading] = useState(false);

  const [terminateOpen, setTerminateOpen] = useState(false);
  const [terminateReason, setTerminateReason] = useState("");
  const [terminateLoading, setTerminateLoading] = useState(false);

  const [inviteDialog, setInviteDialog] = useState<{ email: string; url: string } | null>(null);
  const [generatingLink, setGeneratingLink] = useState(false);

  async function loadAdmin() {
    if (!id) return;
    setLoading(true);
    setError("");
    try {
      const data = await api<{ admin: AdminProfileDetails }>(`/api/v1/superadmin/admins/${id}`);
      setAdmin(data.admin);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load admin profile.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadAdmin();
  }, [id]);

  async function openAssignModal() {
    setSelectedBranchId("");
    setAssignOpen(true);
    try {
      const branches = await api<Array<{ id: string; publicId: string | null; name: string; currentAdmin: any }>>(
        "/api/v1/superadmin/schools"
      );
      // Filter branches that currently have NO active admin
      setAvailableBranches(branches.filter((b) => !b.currentAdmin));
    } catch {
      setAvailableBranches([]);
    }
  }

  async function handleAssignSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!admin || !selectedBranchId) return;
    setAssignLoading(true);
    setError("");
    try {
      const res = await api<{ ok: boolean; setPasswordPath?: string; admin: { email: string } }>(
        `/api/v1/superadmin/schools/${selectedBranchId}/assign-admin`,
        {
          method: "POST",
          body: JSON.stringify({ adminId: admin.id }),
        }
      );
      setMessage("Branch successfully assigned.");
      setAssignOpen(false);
      loadAdmin();
      if (res.setPasswordPath) {
        setInviteDialog({ email: res.admin.email, url: res.setPasswordPath });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to assign branch.");
    } finally {
      setAssignLoading(false);
    }
  }

  async function handleGenerateInviteLink() {
    if (!admin) return;
    setGeneratingLink(true);
    setError("");
    try {
      const res = await api<{ email: string; setPasswordPath: string }>(
        `/api/v1/superadmin/admins/${admin.id}/invite-link`,
        { method: "POST" }
      );
      setInviteDialog({ email: res.email, url: res.setPasswordPath });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to generate invite link.");
    } finally {
      setGeneratingLink(false);
    }
  }

  async function handleTerminateSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!admin || !terminateReason) return;
    setTerminateLoading(true);
    setError("");
    try {
      await api(`/api/v1/superadmin/admins/${admin.id}/terminate`, {
        method: "POST",
        body: JSON.stringify({ reason: terminateReason }),
      });
      setMessage("Admin employment terminated. Branch assignment closed and login deactivated.");
      setTerminateOpen(false);
      setTerminateReason("");
      loadAdmin();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to terminate admin.");
    } finally {
      setTerminateLoading(false);
    }
  }

  if (loading) {
    return (
      <div className="flex min-h-[400px] items-center justify-center">
        <div className="flex items-center gap-3 text-slate-500">
          <RefreshCw className="h-5 w-5 animate-spin text-blue-600" />
          <span className="text-sm font-medium">Loading school admin profile...</span>
        </div>
      </div>
    );
  }

  if (!admin) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-xs">
        <ShieldAlert className="mx-auto h-12 w-12 text-slate-400" />
        <h3 className="mt-3 text-base font-bold text-slate-900">Admin not found</h3>
        <p className="mt-1 text-xs text-slate-500">The requested School Admin record could not be located.</p>
        <button
          type="button"
          onClick={() => (onClose ? onClose() : navigate("/superadmin/dashboard?tab=admins"))}
          className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-500"
        >
          <ArrowLeft className="h-4 w-4" /> Back to Admins
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-5 animate-in fade-in duration-200">
      {/* Top Header Card */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-300/80 bg-white p-5 sm:p-6 shadow-sm">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => (onClose ? onClose() : navigate("/superadmin/dashboard?tab=admins"))}
            className="grid h-10 w-10 place-items-center rounded-xl border border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition cursor-pointer"
            title="Back"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>

          <div className="flex items-center gap-3.5">
            <div className="h-12 w-12 overflow-hidden rounded-2xl bg-slate-100 border border-slate-200 shadow-sm shrink-0">
              {(admin.user.photoUrl || admin.employee?.photoUrl) ? (
                <img
                  src={admin.user.photoUrl || admin.employee?.photoUrl || ""}
                  alt={`${admin.user.firstName} ${admin.user.lastName}`}
                  className="h-full w-full object-cover"
                />
              ) : (
                <RoleAvatarIcon role="SCHOOL_ADMIN" className="h-full w-full" />
              )}
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-mono text-xs font-bold text-blue-700 bg-blue-50 border border-blue-200/60 rounded-md px-2 py-0.5">
                  {admin.publicId}
                </span>
                <h2 className="text-xl sm:text-2xl font-black text-slate-950 tracking-tight">
                  {admin.user.firstName} {admin.employee?.middleName ? admin.employee.middleName + " " : ""}
                  {admin.user.lastName}
                </h2>

                {/* Status Badge */}
                {admin.lifecycleStatus === "ACTIVE" ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-bold text-emerald-700 border border-emerald-200">
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
                    Active (Assigned)
                  </span>
                ) : admin.lifecycleStatus === "INVITATION_PENDING" ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-bold text-amber-700 border border-amber-200">
                    <Clock className="h-3 w-3" />
                    Invitation Pending
                  </span>
                ) : admin.lifecycleStatus === "UNASSIGNED" ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-bold text-slate-700 border border-slate-200">
                    <User className="h-3 w-3" />
                    Unassigned
                  </span>
                ) : admin.lifecycleStatus === "TERMINATED" ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 px-2.5 py-0.5 text-xs font-bold text-rose-700 border border-rose-200">
                    Terminated
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-bold text-slate-500 border border-slate-200">
                    Suspended
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-500 mt-0.5 flex items-center gap-1.5 flex-wrap">
                <Mail className="h-3.5 w-3.5 text-slate-400" />
                <span>{admin.user.email}</span>
                {admin.user.phone && (
                  <>
                    <span>·</span>
                    <Phone className="h-3.5 w-3.5 text-slate-400" />
                    <span>{admin.user.phone}</span>
                  </>
                )}
              </p>
            </div>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="flex items-center gap-2 flex-wrap">
          {admin.lifecycleStatus === "UNASSIGNED" && (
            <button
              type="button"
              onClick={openAssignModal}
              className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs font-bold text-white hover:bg-blue-500 shadow-xs transition cursor-pointer"
            >
              <UserPlus className="h-4 w-4" />
              <span>Assign to Branch</span>
            </button>
          )}

          {admin.lifecycleStatus === "INVITATION_PENDING" && (
            <button
              type="button"
              onClick={handleGenerateInviteLink}
              disabled={generatingLink}
              className="inline-flex items-center gap-1.5 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2 text-xs font-semibold text-amber-800 hover:bg-amber-100 transition cursor-pointer"
            >
              <KeyRound className="h-4 w-4 text-amber-600" />
              <span>{generatingLink ? "Generating..." : "Copy Setup Link"}</span>
            </button>
          )}

          {admin.lifecycleStatus !== "TERMINATED" && (
            <button
              type="button"
              onClick={() => setTerminateOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100 transition cursor-pointer"
            >
              <UserMinus className="h-4 w-4" />
              <span>Terminate Job</span>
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

      {/* Grid: Personal Details & Employment / Current Assignment & History */}
      <div className="grid gap-5 lg:grid-cols-3">
        {/* Left Column (1 col): Personal & Employment Info */}
        <div className="space-y-5 lg:col-span-1">
          {/* Personal Information */}
          <div className="rounded-2xl border border-slate-300/80 bg-white p-5 shadow-sm">
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-800 border-b border-slate-200 pb-3">
              Personal Information
            </h3>
            <div className="mt-4 grid grid-cols-1 gap-2.5 text-xs">
              <div className="rounded-xl border border-blue-200/80 bg-blue-50/70 px-3 py-2.5">
                <span className="text-[10px] font-bold text-blue-800 uppercase tracking-wider block">Permanent Admin ID</span>
                <p className="mt-0.5 font-mono text-sm font-black text-blue-950">
                  {admin.publicId}
                </p>
              </div>

              <div className="rounded-xl border border-slate-200 bg-slate-50/80 px-3 py-2.5">
                <span className="text-[10px] font-bold text-slate-600 uppercase tracking-wider block">National ID (NIRA)</span>
                <p className="mt-0.5 font-semibold text-slate-900">
                  {admin.employee?.nationalId || "Not registered"}
                </p>
              </div>

              <div className="rounded-xl border border-slate-200 bg-slate-50/80 px-3 py-2.5">
                <span className="text-[10px] font-bold text-slate-600 uppercase tracking-wider block">Date of Birth</span>
                <p className="mt-0.5 font-semibold text-slate-900">
                  {admin.employee?.dateOfBirth
                    ? new Date(admin.employee.dateOfBirth).toLocaleDateString()
                    : "Not specified"}
                </p>
              </div>

              <div className="rounded-xl border border-slate-200 bg-slate-50/80 px-3 py-2.5">
                <span className="text-[10px] font-bold text-slate-600 uppercase tracking-wider block">Residential Address</span>
                <p className="mt-0.5 text-slate-900 font-semibold flex items-start gap-1.5">
                  <MapPin className="h-3.5 w-3.5 text-slate-500 shrink-0 mt-0.5" />
                  <span>{admin.employee?.address || "No address on file"}</span>
                </p>
              </div>
            </div>
          </div>

          {/* Employment & Appointment Details */}
          <div className="rounded-2xl border border-slate-300/80 bg-white p-5 shadow-sm">
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-800 border-b border-slate-200 pb-3">
              Employment Details
            </h3>
            <div className="mt-4 space-y-2.5 text-xs">
              <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50/80 px-3 py-2">
                <span className="font-medium text-slate-600">Institution Joined Date</span>
                <span className="font-bold text-slate-950">
                  {new Date(admin.joinedAt).toLocaleDateString()}
                </span>
              </div>

              <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50/80 px-3 py-2">
                <span className="font-medium text-slate-600">Admin Appointment Date</span>
                <span className="font-bold text-slate-950">
                  {admin.appointmentDate
                    ? new Date(admin.appointmentDate).toLocaleDateString()
                    : "At creation"}
                </span>
              </div>

              <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50/80 px-3 py-2">
                <span className="font-medium text-slate-600">Portal Security Role</span>
                <span className="font-mono font-bold text-blue-700 bg-blue-50 border border-blue-200 px-2 py-0.5 rounded text-[11px]">
                  SCHOOL_ADMIN
                </span>
              </div>

              <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50/80 px-3 py-2">
                <span className="font-medium text-slate-600">Assignment Policy</span>
                <span className="font-bold text-emerald-700">Strict 1:1 Active</span>
              </div>

              {admin.closedAt && (
                <div className="rounded-xl bg-rose-50 border border-rose-200 p-2.5 text-rose-900 mt-2">
                  <span className="font-bold block">Terminated: {new Date(admin.closedAt).toLocaleDateString()}</span>
                  <span className="text-[11px] text-rose-700 mt-0.5 block">{admin.closedReason}</span>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Right Column (2 cols): Current Assigned Branch & Full Assignment History */}
        <div className="space-y-5 lg:col-span-2">
          {/* Current Assigned Branch Card */}
          <div className="rounded-2xl border border-slate-300/80 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-800">
                Current Assigned Branch
              </h3>
              {admin.currentBranch ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-bold text-emerald-700 border border-emerald-200">
                  Active Assignment
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-bold text-slate-600 border border-slate-200">
                  No Active Branch
                </span>
              )}
            </div>

            {admin.currentBranch ? (
              <div className="mt-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 rounded-xl bg-slate-50/90 border border-slate-200 p-4">
                <div className="flex items-center gap-3">
                  <div className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-blue-100 text-blue-700">
                    <Building2 className="h-6 w-6" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <h4 className="font-bold text-base text-slate-900">{admin.currentBranch.schoolName}</h4>
                      <span className="font-mono text-xs font-bold text-blue-700 bg-blue-50 border border-blue-200 px-2 py-0.5 rounded">
                        {admin.currentBranch.schoolPublicId || admin.currentBranch.code}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Assigned on {new Date(admin.currentBranch.assignedAt).toLocaleDateString()}
                    </p>
                  </div>
                </div>

                <Link
                  to={`/superadmin/branches/${admin.currentBranch.schoolId}`}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-white border border-slate-200 px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 shadow-2xs transition"
                >
                  <span>View Branch Profile</span>
                  <Building2 className="h-3.5 w-3.5 text-slate-400" />
                </Link>
              </div>
            ) : (
              <div className="mt-4 py-6 text-center">
                <Building2 className="mx-auto h-10 w-10 text-slate-300" />
                <h4 className="mt-2 text-sm font-bold text-slate-700">Awaiting Branch Assignment</h4>
                <p className="mt-0.5 text-xs text-slate-500 max-w-sm mx-auto">
                  This School Admin is not currently linked to any campus. Assign a branch to grant portal management access.
                </p>
                <button
                  type="button"
                  onClick={openAssignModal}
                  className="mt-3.5 inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs font-bold text-white hover:bg-blue-500 shadow-xs transition cursor-pointer"
                >
                  <UserPlus className="h-4 w-4" />
                  <span>Assign Available Branch</span>
                </button>
              </div>
            )}
          </div>

          {/* Full Assignment History Log */}
          <div className="rounded-2xl border border-slate-300/80 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <div className="flex items-center gap-2">
                <History className="h-4 w-4 text-slate-700" />
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-800">
                  Complete Assignment History
                </h3>
              </div>
              <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-bold text-slate-700">
                {admin.branches.length} Record(s)
              </span>
            </div>

            <div className="mt-4 overflow-x-auto">
              {admin.branches.length > 0 ? (
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-100 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                      <th className="pb-2.5 font-bold">Branch ID & Name</th>
                      <th className="pb-2.5 font-bold">Tenure Period</th>
                      <th className="pb-2.5 font-bold">Status</th>
                      <th className="pb-2.5 font-bold">Assigned By</th>
                      <th className="pb-2.5 font-bold">Closing Reason</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {admin.branches.map((b) => (
                      <tr key={b.id} className="hover:bg-slate-50/60 transition">
                        <td className="py-3 pr-3">
                          <p className="font-bold text-slate-900">{b.school.name}</p>
                          <p className="font-mono text-[10px] text-blue-700 font-semibold">
                            {b.school.publicId || b.school.code}
                          </p>
                        </td>
                        <td className="py-3 pr-3 text-slate-600">
                          <p className="font-medium text-slate-900">
                            {new Date(b.assignedAt).toLocaleDateString()}
                          </p>
                          <p className="text-[10px] text-slate-400">
                            {b.deactivatedAt
                              ? `Ended: ${new Date(b.deactivatedAt).toLocaleDateString()}`
                              : "Active Tenure"}
                          </p>
                        </td>
                        <td className="py-3 pr-3">
                          <span
                            className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-bold ${
                              b.status === "ACTIVE"
                                ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                                : b.status === "TERMINATED"
                                ? "bg-rose-50 text-rose-700 border border-rose-200"
                                : "bg-slate-100 text-slate-600 border border-slate-200"
                            }`}
                          >
                            {b.status}
                          </span>
                        </td>
                        <td className="py-3 pr-3 text-slate-600">
                          <p className="font-medium text-slate-900">
                            {b.assignedBy ? `${b.assignedBy.firstName} ${b.assignedBy.lastName}` : "Super Admin"}
                          </p>
                          {b.deactivatedBy && (
                            <p className="text-[10px] text-slate-400">
                              Closed by: {b.deactivatedBy.firstName} {b.deactivatedBy.lastName}
                            </p>
                          )}
                        </td>
                        <td className="py-3 text-slate-600">
                          <p className="text-[11px] italic max-w-xs truncate">
                            {b.deactivationReason || (b.status === "ACTIVE" ? "Current Active Role" : "Not specified")}
                          </p>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <div className="py-8 text-center text-slate-400 italic">
                  No historical branch assignments found for this administrator.
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* ASSIGN BRANCH MODAL (STRICT 1:1) */}
      {assignOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl border border-slate-100">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-base font-bold text-slate-950">Assign Branch</h3>
              <button
                type="button"
                onClick={() => setAssignOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 transition cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleAssignSubmit} className="mt-4 space-y-4 text-xs">
              <div className="rounded-xl bg-blue-50/70 border border-blue-200/60 p-3 text-blue-900 text-xs leading-relaxed">
                <p className="font-bold flex items-center gap-1.5">
                  <Shield className="h-4 w-4 text-blue-600" />
                  <span>Strict One-Admin-to-One-Branch Policy</span>
                </p>
                <p className="mt-1 text-[11px] text-blue-800">
                  Assigning a branch activates this admin account and produces a single-use setup link for their password.
                </p>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Select Available Campus Branch *
                </label>
                {availableBranches.length === 0 ? (
                  <p className="text-amber-800 italic">No unassigned branches available currently.</p>
                ) : (
                  <select
                    value={selectedBranchId}
                    onChange={(e) => setSelectedBranchId(e.target.value)}
                    required
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-blue-500 cursor-pointer"
                  >
                    <option value="">-- Choose Branch --</option>
                    {availableBranches.map((sc) => (
                      <option key={sc.id} value={sc.id}>
                        {sc.name} ({sc.publicId || "BRAN"})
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
                  disabled={!selectedBranchId || assignLoading}
                  className="rounded-xl bg-blue-600 px-4 py-2 font-semibold text-white hover:bg-blue-500 shadow-xs transition disabled:opacity-50 cursor-pointer"
                >
                  {assignLoading ? "Assigning..." : "Confirm & Send Invite"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* TERMINATE ADMIN MODAL */}
      {terminateOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl border border-slate-100">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-base font-bold text-rose-950">Terminate Admin Employment</h3>
              <button
                type="button"
                onClick={() => setTerminateOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 transition cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleTerminateSubmit} className="mt-4 space-y-4 text-xs">
              <div className="rounded-xl bg-rose-50 border border-rose-200 p-3 text-rose-900">
                <p className="font-semibold">
                  Terminate Admin {admin.user.firstName} {admin.user.lastName} ({admin.publicId})?
                </p>
                <p className="mt-1 text-[11px] text-rose-800 leading-relaxed">
                  This action closes any active branch assignment, deactivates login access, and revokes active sessions while preserving historical audits and records.
                </p>
              </div>

              <label className="block">
                <span className="font-semibold text-slate-700">Termination Reason *</span>
                <textarea
                  value={terminateReason}
                  onChange={(e) => setTerminateReason(e.target.value)}
                  required
                  rows={2}
                  placeholder="e.g. Contract conclusion, policy breach..."
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-rose-500"
                />
              </label>

              <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={() => setTerminateOpen(false)}
                  className="rounded-xl border border-slate-200 px-4 py-2 font-semibold text-slate-600 hover:bg-slate-50 transition cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={!terminateReason || terminateLoading}
                  className="rounded-xl bg-rose-600 px-4 py-2 font-semibold text-white hover:bg-rose-500 shadow-xs transition disabled:opacity-50 cursor-pointer"
                >
                  {terminateLoading ? "Terminating..." : "Confirm Termination"}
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
