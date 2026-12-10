import { useEffect, useState, type FormEvent } from "react";
import { useNavigate, useParams } from "react-router-dom";
import {
  AlertCircle,
  ArrowLeft,
  BadgeCheck,
  Briefcase,
  Building2,
  CheckCircle2,
  Clock,
  FileText,
  History,
  Loader2,
  Mail,
  MapPin,
  Pencil,
  Phone,
  Plus,
  RefreshCw,
  ShieldAlert,
  User,
  X,
} from "lucide-react";
import { api } from "../lib/api";
import { AdminAvatar } from "../components/AdminAvatar";
import type { DepartmentOption } from "../components/UnifiedEmployeeManager";

interface EmployeeProfileResponse {
  personalInfo: {
    id: string;
    firstName: string;
    middleName?: string | null;
    lastName: string;
    name: string;
    phone: string;
    email?: string | null;
    nationalId?: string | null;
    gender?: string | null;
    dateOfBirth?: string | null;
    address?: string | null;
    photoUrl?: string | null;
  };
  identityAndStatus: {
    employeeCode: string | null;
    status: "ACTIVE" | "DISABLED";
    deactivatedAt?: string | null;
    deactivationReason?: string | null;
    createdAt: string;
  };
  currentAssignments: Array<{
    id: string;
    schoolId: string;
    responsibility: string;
    status: string;
    assignedAt: string;
    school?: { id: string; name: string; code: string | null; address: string | null };
    department?: { id: string; name: string } | null;
    jobPosition?: { id: string; name: string; permissionScope?: string | null } | null;
  }>;
  assignedBranches: Array<{ id: string; name: string; code: string | null; address: string | null }>;
  departmentsAndPositions: Array<{ departmentId: string | null; departmentName: string; positions: string[] }>;
  assignmentHistory: Array<{
    id: string;
    schoolId: string;
    responsibility: string;
    status: string;
    assignedAt: string;
    deactivatedAt?: string | null;
    endReason?: string | null;
    school?: { id: string; name: string };
    department?: { id: string; name: string } | null;
    jobPosition?: { id: string; name: string } | null;
  }>;
  employmentHistory: {
    contracts: Array<{ id: string; baseSalary: number; currency: string; status: string; school?: { name: string } }>;
    legacyRecordsCount: number;
  };
  auditHistory: Array<{
    id: string;
    action: string;
    summary: string;
    schoolId?: string | null;
    createdAt: string;
    actor?: { firstName: string; lastName: string; email: string; role: string } | null;
  }>;
}

export function EmployeeProfilePage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [profile, setProfile] = useState<EmployeeProfileResponse | null>(null);
  const [departments, setDepartments] = useState<DepartmentOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  // End Assignment Confirmation Modal
  const [endTarget, setEndTarget] = useState<EmployeeProfileResponse["currentAssignments"][number] | null>(null);
  const [endReason, setEndReason] = useState("");
  const [ending, setEnding] = useState(false);

  // Change Position Modal
  const [changeTarget, setChangeTarget] = useState<EmployeeProfileResponse["currentAssignments"][number] | null>(null);
  const [newPosId, setNewPosId] = useState("");
  const [changeReason, setChangeReason] = useState("");
  const [changing, setChanging] = useState(false);

  // Edit Personal Info Modal
  const [editOpen, setEditOpen] = useState(false);
  const [editForm, setEditForm] = useState({ firstName: "", middleName: "", lastName: "", phone: "", email: "", address: "" });
  const [savingEdit, setSavingEdit] = useState(false);

  async function loadProfile() {
    if (!id) return;
    setLoading(true);
    setError("");
    try {
      const [profRes, deptRes] = await Promise.all([
        api<EmployeeProfileResponse>(`/api/v1/employees/${id}/profile`),
        api<DepartmentOption[]>("/api/v1/employee-departments"),
      ]);
      setProfile(profRes);
      setDepartments(deptRes);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load employee profile.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadProfile();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  async function handleEndAssignment() {
    if (!endTarget) return;
    setEnding(true);
    setError("");
    try {
      await api(`/api/v1/branch-assignments/${endTarget.id}`, {
        method: "DELETE",
        body: JSON.stringify({ reason: endReason.trim() || "Assignment ended by administrator" }),
      });
      setMessage(`Ended assignment at ${endTarget.school?.name || "branch"}. Other assignments remain active.`);
      setEndTarget(null);
      setEndReason("");
      await loadProfile();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not end assignment.");
    } finally {
      setEnding(false);
    }
  }

  async function handleChangePosition(e: FormEvent) {
    e.preventDefault();
    if (!changeTarget || !newPosId) return;
    setChanging(true);
    setError("");
    try {
      await api(`/api/v1/branch-assignments/${changeTarget.id}/position`, {
        method: "PATCH",
        body: JSON.stringify({ jobPositionId: newPosId, reason: changeReason.trim() || undefined }),
      });
      setMessage("Job position updated and previous assignment preserved in history.");
      setChangeTarget(null);
      setNewPosId("");
      setChangeReason("");
      await loadProfile();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not change job position.");
    } finally {
      setChanging(false);
    }
  }

  async function handleSaveEdit(e: FormEvent) {
    e.preventDefault();
    if (!profile) return;
    setSavingEdit(true);
    setError("");
    try {
      await api(`/api/v1/employees/${profile.personalInfo.id}`, {
        method: "PATCH",
        body: JSON.stringify(editForm),
      });
      setMessage("Personal information updated.");
      setEditOpen(false);
      await loadProfile();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update employee.");
    } finally {
      setSavingEdit(false);
    }
  }

  if (loading) {
    return (
      <div className="p-12 text-center">
        <Loader2 className="mx-auto h-7 w-7 animate-spin text-blue-600" />
        <p className="mt-2 text-xs font-medium text-slate-500">Loading employee profile...</p>
      </div>
    );
  }

  if (error && !profile) {
    return (
      <div className="rounded-2xl border border-rose-200 bg-rose-50 p-6 text-center space-y-3">
        <AlertCircle className="mx-auto h-6 w-6 text-rose-600" />
        <p className="text-sm font-bold text-rose-900">{error}</p>
        <button type="button" onClick={() => navigate(-1)} className="rounded-xl bg-white border border-rose-200 px-4 py-1.5 text-xs font-bold text-rose-700 cursor-pointer">
          Go Back
        </button>
      </div>
    );
  }

  if (!profile) return null;

  return (
    <div className="space-y-5 max-w-6xl mx-auto">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => navigate(-1)}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 cursor-pointer"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Back to Employees
        </button>
        <button
          type="button"
          onClick={() => void loadProfile()}
          className="inline-flex items-center gap-1.5 rounded-xl border border-blue-200 bg-white hover:bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-700 cursor-pointer"
        >
          <RefreshCw className="h-3.5 w-3.5" /> Refresh
        </button>
      </div>

      {message && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-semibold text-emerald-800">
          <CheckCircle2 className="h-4 w-4 text-emerald-600" />
          <span>{message}</span>
        </div>
      )}
      {error && (
        <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-semibold text-rose-800">
          <AlertCircle className="h-4 w-4 text-rose-600" />
          <span>{error}</span>
        </div>
      )}

      {/* Section 1 & 2: Personal Information + Employee ID & Employment Status */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <section className="lg:col-span-2 rounded-2xl border border-blue-100 bg-white p-5 shadow-2xs">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3.5">
              <AdminAvatar photoUrl={profile.personalInfo.photoUrl} name={profile.personalInfo.name} size="lg" />
              <div>
                <h1 className="text-lg font-extrabold text-slate-900">{profile.personalInfo.name}</h1>
                <div className="mt-1 flex flex-wrap items-center gap-3 text-xs text-slate-500">
                  <span className="inline-flex items-center gap-1"><Phone className="h-3.5 w-3.5 text-blue-500" /> {profile.personalInfo.phone}</span>
                  {profile.personalInfo.email && <span className="inline-flex items-center gap-1"><Mail className="h-3.5 w-3.5 text-blue-500" /> {profile.personalInfo.email}</span>}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setEditForm({
                  firstName: profile.personalInfo.firstName,
                  middleName: profile.personalInfo.middleName || "",
                  lastName: profile.personalInfo.lastName,
                  phone: profile.personalInfo.phone,
                  email: profile.personalInfo.email || "",
                  address: profile.personalInfo.address || "",
                });
                setEditOpen(true);
              }}
              className="inline-flex items-center gap-1 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              <Pencil className="h-3 w-3" /> Edit
            </button>
          </div>
          <div className="mt-4 grid grid-cols-2 sm:grid-cols-3 gap-3 border-t border-slate-100 pt-4 text-xs">
            <div>
              <p className="text-[10px] font-bold uppercase text-slate-400">National ID</p>
              <p className="font-semibold text-slate-800 mt-0.5">{profile.personalInfo.nationalId || "Not provided"}</p>
            </div>
            <div>
              <p className="text-[10px] font-bold uppercase text-slate-400">Gender</p>
              <p className="font-semibold text-slate-800 mt-0.5">{profile.personalInfo.gender || "Not specified"}</p>
            </div>
            <div>
              <p className="text-[10px] font-bold uppercase text-slate-400">Address</p>
              <p className="font-semibold text-slate-800 mt-0.5">{profile.personalInfo.address || "Not provided"}</p>
            </div>
          </div>
        </section>

        <section className="rounded-2xl border border-blue-200/80 bg-gradient-to-br from-blue-50/80 to-white p-5 shadow-2xs flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-bold uppercase tracking-wider text-blue-700">2. Employee ID & Status</span>
              <BadgeCheck className="h-4 w-4 text-blue-600" />
            </div>
            <p className="mt-2 font-mono text-2xl font-black text-blue-700">
              {profile.identityAndStatus.employeeCode || "EMP-PENDING"}
            </p>
            <div className="mt-2">
              <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-bold border ${
                profile.identityAndStatus.status === "ACTIVE"
                  ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                  : "bg-rose-50 text-rose-700 border-rose-200"
              }`}>
                {profile.identityAndStatus.status === "ACTIVE" ? "Active Employment" : "Inactive / Deactivated"}
              </span>
            </div>
          </div>
          <p className="mt-4 text-[11px] text-slate-500">
            Registered on {new Date(profile.identityAndStatus.createdAt).toLocaleDateString()}
          </p>
        </section>
      </div>

      {/* Section 3: Current Assignments */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
        <div className="flex items-center gap-2 mb-3">
          <Briefcase className="h-4 w-4 text-blue-600" />
          <h2 className="text-sm font-bold text-slate-900">3. Current Active Assignments ({profile.currentAssignments.length})</h2>
        </div>
        {profile.currentAssignments.length === 0 ? (
          <p className="text-xs text-slate-500 italic">No active branch assignments.</p>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            {profile.currentAssignments.map((a) => (
              <div key={a.id} className="rounded-xl border border-blue-100 bg-blue-50/30 p-3.5 flex flex-col justify-between gap-2.5">
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-xs text-slate-900">{a.school?.name || "Branch"}</span>
                    <span className="rounded-full bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[10px] font-bold text-emerald-700">ACTIVE</span>
                  </div>
                  <p className="mt-1 text-xs font-semibold text-blue-700">{a.jobPosition?.name || a.responsibility}</p>
                  <p className="text-[11px] text-slate-500">{a.department?.name || "General Department"}</p>
                </div>
                <div className="flex items-center gap-2 pt-2 border-t border-blue-100/80">
                  <button
                    type="button"
                    onClick={() => {
                      setChangeTarget(a);
                      setNewPosId(a.jobPosition?.id || "");
                    }}
                    className="rounded-lg border border-blue-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-blue-700 hover:bg-blue-50 cursor-pointer"
                  >
                    Change Position
                  </button>
                  <button
                    type="button"
                    onClick={() => setEndTarget(a)}
                    className="rounded-lg border border-rose-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-rose-600 hover:bg-rose-50 cursor-pointer"
                  >
                    End Assignment
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Section 4 & 5: Assigned Branches + Departments & Job Positions */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
          <div className="flex items-center gap-2 mb-3">
            <Building2 className="h-4 w-4 text-blue-600" />
            <h2 className="text-sm font-bold text-slate-900">4. Assigned Branches</h2>
          </div>
          {profile.assignedBranches.length === 0 ? (
            <p className="text-xs text-slate-500">Not assigned to any branch.</p>
          ) : (
            <div className="space-y-2">
              {profile.assignedBranches.map((b) => (
                <div key={b.id} className="rounded-xl border border-slate-100 bg-slate-50/70 px-3 py-2 flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-800">{b.name}</span>
                  <span className="text-[11px] text-slate-500 flex items-center gap-1"><MapPin className="h-3 w-3" /> {b.address || "Campus"}</span>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
          <div className="flex items-center gap-2 mb-3">
            <User className="h-4 w-4 text-teal-600" />
            <h2 className="text-sm font-bold text-slate-900">5. Departments & Job Positions</h2>
          </div>
          {profile.departmentsAndPositions.length === 0 ? (
            <p className="text-xs text-slate-500">No active departments.</p>
          ) : (
            <div className="space-y-2.5">
              {profile.departmentsAndPositions.map((d) => (
                <div key={d.departmentName} className="rounded-xl border border-slate-100 bg-slate-50/70 p-3">
                  <p className="text-xs font-bold text-slate-900">{d.departmentName}</p>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {d.positions.map((pos) => (
                      <span key={pos} className="rounded-md bg-blue-50 border border-blue-200 px-2 py-0.5 text-[10px] font-semibold text-blue-700">
                        {pos}
                      </span>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Section 6 & 7: Assignment History & Employment History */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
          <div className="flex items-center gap-2 mb-3">
            <History className="h-4 w-4 text-violet-600" />
            <h2 className="text-sm font-bold text-slate-900">6. Assignment History</h2>
          </div>
          <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
            {profile.assignmentHistory.map((h) => (
              <div key={h.id} className="rounded-xl border border-slate-100 p-2.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-800">{h.jobPosition?.name || h.responsibility} · {h.school?.name}</span>
                  <span className={`text-[10px] font-bold ${h.status === "ACTIVE" ? "text-emerald-600" : "text-slate-400"}`}>{h.status}</span>
                </div>
                <p className="text-[10px] text-slate-500 mt-0.5">
                  Started: {new Date(h.assignedAt).toLocaleDateString()}
                  {h.deactivatedAt ? ` · Ended: ${new Date(h.deactivatedAt).toLocaleDateString()}` : ""}
                </p>
                {h.endReason && <p className="text-[10px] text-rose-600 mt-0.5">Reason: {h.endReason}</p>}
              </div>
            ))}
          </div>
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
          <div className="flex items-center gap-2 mb-3">
            <FileText className="h-4 w-4 text-teal-600" />
            <h2 className="text-sm font-bold text-slate-900">7. Employment History & Contracts</h2>
          </div>
          {profile.employmentHistory.contracts.length === 0 ? (
            <p className="text-xs text-slate-500">No salary contracts recorded yet.</p>
          ) : (
            <div className="space-y-2">
              {profile.employmentHistory.contracts.map((c) => (
                <div key={c.id} className="rounded-xl border border-slate-100 bg-slate-50/70 px-3 py-2 flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-800">{c.school?.name || "Branch"}</span>
                  <span className="font-bold text-teal-700">{c.baseSalary} {c.currency} ({c.status})</span>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Section 8: Audit History */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
        <div className="flex items-center gap-2 mb-3">
          <Clock className="h-4 w-4 text-blue-600" />
          <h2 className="text-sm font-bold text-slate-900">8. Audit History</h2>
        </div>
        {profile.auditHistory.length === 0 ? (
          <p className="text-xs text-slate-500">No audit events recorded.</p>
        ) : (
          <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
            {profile.auditHistory.map((ev) => (
              <div key={ev.id} className="rounded-xl border border-slate-100 bg-slate-50/50 px-3 py-2 text-xs flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1">
                <div>
                  <span className="font-bold text-blue-700 mr-2">{ev.action}</span>
                  <span className="text-slate-700">{ev.summary}</span>
                </div>
                <span className="text-[10px] text-slate-400 shrink-0">
                  {ev.actor ? `${ev.actor.firstName} ${ev.actor.lastName} · ` : ""}
                  {new Date(ev.createdAt).toLocaleString()}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* End Assignment Confirmation Modal */}
      {endTarget && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/60 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl border border-rose-200 space-y-4">
            <div className="flex items-start gap-3">
              <div className="grid h-10 w-10 place-items-center rounded-xl bg-rose-100 text-rose-600">
                <ShieldAlert className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900">End Branch Assignment?</h3>
                <p className="text-xs text-slate-500">
                  {endTarget.jobPosition?.name || endTarget.responsibility} at {endTarget.school?.name}
                </p>
              </div>
            </div>
            <p className="text-xs text-slate-600 rounded-xl bg-rose-50 border border-rose-100 p-3">
              This ends only this assignment. Other branch assignments and the employee's EMP-XXXXX ID remain active and preserved.
            </p>
            <input
              value={endReason}
              onChange={(e) => setEndReason(e.target.value)}
              placeholder="Reason for ending assignment..."
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
            />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setEndTarget(null)} className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold cursor-pointer">
                Cancel
              </button>
              <button type="button" disabled={ending} onClick={() => void handleEndAssignment()} className="rounded-xl bg-rose-600 px-4 py-2 text-xs font-bold text-white cursor-pointer">
                {ending ? "Ending..." : "Yes, End Assignment"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Change Position Modal */}
      {changeTarget && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/60 p-4">
          <form onSubmit={handleChangePosition} className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl border border-blue-100 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">Change Job Position</h3>
              <button type="button" onClick={() => setChangeTarget(null)} className="text-slate-400 cursor-pointer"><X className="h-4 w-4" /></button>
            </div>
            <select required value={newPosId} onChange={(e) => setNewPosId(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs">
              <option value="">Select new job position</option>
              {departments.map((d) => (
                <optgroup key={d.id} label={d.name}>
                  {d.positions.map((p) => (
                    <option key={p.id} value={p.id}>{p.name}</option>
                  ))}
                </optgroup>
              ))}
            </select>
            <input
              value={changeReason}
              onChange={(e) => setChangeReason(e.target.value)}
              placeholder="Reason for position change (optional)"
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
            />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setChangeTarget(null)} className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold cursor-pointer">Cancel</button>
              <button type="submit" disabled={changing} className="rounded-xl bg-blue-600 px-4 py-2 text-xs font-bold text-white cursor-pointer">
                {changing ? "Saving..." : "Update Position"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Edit Personal Info Modal */}
      {editOpen && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/60 p-4">
          <form onSubmit={handleSaveEdit} className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl border border-blue-100 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">Edit Personal Information</h3>
              <button type="button" onClick={() => setEditOpen(false)} className="text-slate-400 cursor-pointer"><X className="h-4 w-4" /></button>
            </div>
            <input required value={editForm.firstName} onChange={(e) => setEditForm({ ...editForm, firstName: e.target.value })} placeholder="First Name" className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs" />
            <input value={editForm.middleName} onChange={(e) => setEditForm({ ...editForm, middleName: e.target.value })} placeholder="Middle Name" className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs" />
            <input required value={editForm.lastName} onChange={(e) => setEditForm({ ...editForm, lastName: e.target.value })} placeholder="Last Name" className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs" />
            <input required value={editForm.phone} onChange={(e) => setEditForm({ ...editForm, phone: e.target.value })} placeholder="Phone" className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs" />
            <input type="email" value={editForm.email} onChange={(e) => setEditForm({ ...editForm, email: e.target.value })} placeholder="Email" className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs" />
            <input value={editForm.address} onChange={(e) => setEditForm({ ...editForm, address: e.target.value })} placeholder="Address" className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs" />
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setEditOpen(false)} className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold cursor-pointer">Cancel</button>
              <button type="submit" disabled={savingEdit} className="rounded-xl bg-blue-600 px-4 py-2 text-xs font-bold text-white cursor-pointer">
                {savingEdit ? "Saving..." : "Save Changes"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
