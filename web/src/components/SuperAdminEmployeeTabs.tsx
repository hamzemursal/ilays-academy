import { useEffect, useState, useRef } from "react";
import { useNavigate } from "react-router-dom";
import {
  AlertCircle,
  ArrowLeft,
  Award,
  Briefcase,
  Building2,
  Calendar,
  Camera,
  Check,
  CheckCircle2,
  ChevronRight,
  Clock,
  CreditCard,
  DollarSign,
  Eye,
  FileText,
  Filter,
  GraduationCap,
  KeyRound,
  Layers,
  Link as LinkIcon,
  Loader2,
  Lock,
  Mail,
  MapPin,
  MoreHorizontal,
  Phone,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  User,
  UserCheck,
  UserPlus,
  Users,
  UsersRound,
  X,
} from "lucide-react";
import { api } from "../lib/api";
import { PasswordLinkDialog } from "./PasswordLinkDialog";
import { AdminAvatar, ImageViewerModal } from "./AdminAvatar";
import { UnifiedEmployeeManager } from "./UnifiedEmployeeManager";

// ============================================================================
// TYPES
// ============================================================================

export type EmployeeItem = {
  id: string;
  name: string;
  firstName: string;
  middleName?: string | null;
  lastName: string;
  phone: string;
  email?: string | null;
  nationalId?: string | null;
  gender?: string | null;
  dateOfBirth?: string | null;
  status: "ACTIVE" | "DISABLED";
  jobsCount: number;
  jobs: Array<{
    type: "ADMIN" | "TEACHER" | "ACCOUNTANT" | "STAFF";
    publicId: string;
    title: string;
    email: string;
    status: string;
    branches: Array<{ id: string; name: string }>;
  }>;
  activeContractsCount: number;
  createdAt: string;
};

export type AdminItem = {
  id: string;
  publicId: string;
  userId: string;
  employeeId?: string | null;
  name: string;
  firstName: string;
  middleName?: string | null;
  lastName: string;
  email: string;
  phone?: string | null;
  dateOfBirth?: string | null;
  nationalId?: string | null;
  address?: string | null;
  photoUrl?: string | null;
  description?: string | null;
  status: "ACTIVE" | "DISABLED";
  userStatus: string;
  lifecycleStatus: "ACTIVE" | "INVITATION_PENDING" | "UNASSIGNED" | "SUSPENDED" | "TERMINATED";
  joinedAt?: string;
  appointmentDate?: string | null;
  closedAt?: string | null;
  closedReason?: string | null;
  currentBranch?: {
    schoolId: string;
    schoolPublicId: string | null;
    schoolName: string;
    code: string;
    assignedAt: string;
    status: string;
  } | null;
  branches: Array<{
    schoolId: string;
    schoolName: string;
    code: string;
    status: string;
    assignedAt: string;
  }>;
  branchesCount?: number;
  createdAt: string;
};

export type AccountantItem = {
  id: string;
  publicId: string;
  userId: string;
  employeeId?: string | null;
  name: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  qualification?: string | null;
  description?: string | null;
  dateOfBirth?: string | null;
  nationalId?: string | null;
  photoUrl?: string | null;
  status: "ACTIVE" | "DISABLED";
  userStatus: string;
  branches: Array<{
    schoolId: string;
    schoolName: string;
    code: string;
    status: string;
    assignedAt: string;
  }>;
  createdAt: string;
};

export type SalaryContractItem = {
  id: string;
  employeeId: string;
  employeeName: string;
  employeePhone: string;
  jobType: "ADMIN" | "TEACHER" | "ACCOUNTANT" | "STAFF";
  jobIdentityId: string;
  schoolId: string;
  schoolName: string;
  baseSalary: number;
  currency: string;
  payFrequency: string;
  startDate: string;
  endDate?: string | null;
  status: "ACTIVE" | "REVISED" | "TERMINATED";
  notes?: string | null;
  payrollCount: number;
  createdAt: string;
};

export type PayrollRecordItem = {
  id: string;
  salaryContractId: string;
  period: string;
  jobType: "ADMIN" | "TEACHER" | "ACCOUNTANT" | "STAFF";
  jobIdentityId: string;
  employeeName: string;
  schoolId: string;
  schoolName: string;
  baseAmount: number;
  allowances: number;
  deductions: number;
  netAmount: number;
  currency: string;
  status: "DRAFT" | "APPROVED" | "PAID" | "VOID";
  paymentMethod?: string | null;
  paymentReference?: string | null;
  paidAt?: string | null;
  notes?: string | null;
};

export type BranchJobTimeItem = {
  id: string;
  schoolId: string;
  title: string;
  daysOfWeek: string;
  startTime: string;
  endTime: string;
  isActive: boolean;
  createdAt: string;
};

// ============================================================================
// 1. GLOBAL EMPLOYEE DIRECTORY TAB
// ============================================================================

export function SuperAdminGlobalEmployeesTab() {
  const [schools, setSchools] = useState<Array<{ id: string; name: string }>>([]);

  useEffect(() => {
    api<any>("/api/v1/superadmin/schools")
      .then((res) => {
        const list = Array.isArray(res) ? res : res.schools || [];
        setSchools(list.map((s: any) => ({ id: s.id, name: s.name })));
      })
      .catch(() => { });
  }, []);

  return <UnifiedEmployeeManager mode="SUPER_ADMIN" branches={schools} />;
}

function LegacySuperAdminGlobalEmployeesTab() {
  const navigate = useNavigate();
  const [employees, setEmployees] = useState<EmployeeItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [q, setQ] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");

  // View Profile Modal
  const [selectedEmp, setSelectedEmp] = useState<any | null>(null);
  const [loadingDetails, setLoadingDetails] = useState(false);

  // New Employee Modal
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [form, setForm] = useState({
    firstName: "",
    middleName: "",
    lastName: "",
    phone: "",
    email: "",
    nationalId: "",
    gender: "MALE",
    dateOfBirth: "",
    address: "",
  });

  // Available Schools for Branch Assignment
  const [schools, setSchools] = useState<Array<{ id: string; name: string; code?: string }>>([]);

  // Assign Branch Modal (for employees with existing job identity)
  const [assignBranchTarget, setAssignBranchTarget] = useState<EmployeeItem | null>(null);
  const [selectedBranchIds, setSelectedBranchIds] = useState<string[]>([]);
  const [savingBranches, setSavingBranches] = useState(false);

  // Assign Role & Branch Modal (for unassigned employees)
  const [assignRoleTarget, setAssignRoleTarget] = useState<EmployeeItem | null>(null);
  const [selectedRoleType, setSelectedRoleType] = useState<"TEACHER" | "STAFF" | "ACCOUNTANT" | "ADMIN">("TEACHER");
  const [roleBranchIds, setRoleBranchIds] = useState<string[]>([]);
  const [roleDesignation, setRoleDesignation] = useState("");
  const [savingRoleAndBranch, setSavingRoleAndBranch] = useState(false);

  // Link Job Modal
  const [linkTarget, setLinkTarget] = useState<EmployeeItem | null>(null);
  const [linkJobType, setLinkJobType] = useState<"ADMIN" | "TEACHER" | "ACCOUNTANT" | "STAFF">("TEACHER");
  const [availableJobs, setAvailableJobs] = useState<Array<{ id: string; label: string }>>([]);
  const [selectedJobId, setSelectedJobId] = useState("");
  const [loadingJobs, setLoadingJobs] = useState(false);

  useEffect(() => {
    api<any>("/api/v1/superadmin/schools")
      .then((res) => {
        const list = Array.isArray(res) ? res : res.schools || [];
        setSchools(list.map((s: any) => ({ id: s.id, name: s.name, code: s.code })));
      })
      .catch(() => { });
  }, []);

  async function loadEmployees() {
    setLoading(true);
    setError("");
    try {
      const data = await api<EmployeeItem[]>(
        `/api/v1/superadmin/employees?q=${encodeURIComponent(q.trim())}&status=${statusFilter}`
      );
      setEmployees(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load global employee directory.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadEmployees();
  }, [statusFilter]);

  async function openProfile(empId: string) {
    const emp = employees.find((e) => e.id === empId);
    const primaryJob = emp?.jobs?.[0] as any;
    if (primaryJob?.id) {
      if (primaryJob.type === "ADMIN") {
        navigate(`/superadmin/admins/${primaryJob.id}`);
        return;
      }
      if (primaryJob.type === "TEACHER") {
        navigate(`/school/teachers/${primaryJob.id}`);
        return;
      }
      if (primaryJob.type === "STAFF" || primaryJob.type === "ACCOUNTANT") {
        navigate(`/school/staff/${primaryJob.id}`);
        return;
      }
    }
    navigate(`/school/staff/${empId}`);
  }

  function openAssignBranchModal(emp: EmployeeItem) {
    setAssignBranchTarget(emp);
    const primaryJob = emp.jobs?.[0];
    const existing = (primaryJob?.branches || []).map((b) => b.id);
    setSelectedBranchIds(existing);
    setError("");
  }

  async function handleSaveBranches(e: React.FormEvent) {
    e.preventDefault();
    if (!assignBranchTarget || selectedBranchIds.length === 0) {
      setError("Please select at least one branch campus.");
      return;
    }
    setSavingBranches(true);
    setError("");
    setMessage("");
    try {
      await api(`/api/v1/superadmin/employees/${assignBranchTarget.id}/assign-branches`, {
        method: "POST",
        body: JSON.stringify({ schoolIds: selectedBranchIds }),
      });
      setMessage(`Branch assignments for ${assignBranchTarget.name} updated successfully. Roster records are now active.`);
      setAssignBranchTarget(null);
      loadEmployees();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to assign branches.");
    } finally {
      setSavingBranches(false);
    }
  }

  function openAssignRoleTarget(emp: EmployeeItem) {
    setAssignRoleTarget(emp);
    setSelectedRoleType("TEACHER");
    setRoleBranchIds([]);
    setRoleDesignation("");
    setError("");
  }

  async function handleSaveRoleAndBranch(e: React.FormEvent) {
    e.preventDefault();
    if (!assignRoleTarget || roleBranchIds.length === 0) {
      setError("Please select at least one branch campus.");
      return;
    }
    setSavingRoleAndBranch(true);
    setError("");
    setMessage("");
    try {
      const res = await api<any>(`/api/v1/superadmin/employees/${assignRoleTarget.id}/assign-role-and-branches`, {
        method: "POST",
        body: JSON.stringify({
          jobType: selectedRoleType,
          schoolIds: roleBranchIds,
          designation: roleDesignation.trim() || undefined,
        }),
      });
      setMessage(`Successfully assigned role ${selectedRoleType} (${res.publicId}) across ${roleBranchIds.length} branch(es) to ${assignRoleTarget.name}.`);
      setAssignRoleTarget(null);
      loadEmployees();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to assign role and branches.");
    } finally {
      setSavingRoleAndBranch(false);
    }
  }

  async function handleCreateEmployee(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setMessage("");
    try {
      await api("/api/v1/superadmin/employees", {
        method: "POST",
        body: JSON.stringify(form),
      });
      setMessage("Global Employee profile created successfully.");
      setCreateModalOpen(false);
      setForm({
        firstName: "",
        middleName: "",
        lastName: "",
        phone: "",
        email: "",
        nationalId: "",
        gender: "MALE",
        dateOfBirth: "",
        address: "",
      });
      loadEmployees();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create employee.");
    }
  }

  async function openLinkJobModal(emp: EmployeeItem) {
    setLinkTarget(emp);
    setSelectedJobId("");
    setLoadingJobs(true);
    try {
      if (linkJobType === "ADMIN") {
        const admins = await api<AdminItem[]>("/api/v1/superadmin/admins");
        setAvailableJobs(admins.map((a) => ({ id: a.id, label: `${a.publicId} — ${a.name} (${a.email})` })));
      } else if (linkJobType === "ACCOUNTANT") {
        const accs = await api<AccountantItem[]>("/api/v1/superadmin/accountants");
        setAvailableJobs(accs.map((a) => ({ id: a.id, label: `${a.publicId} — ${a.name} (${a.email})` })));
      } else if (linkJobType === "TEACHER") {
        const teachers = await api<any[]>("/api/v1/superadmin/registry/teachers");
        setAvailableJobs(teachers.map((t) => ({ id: t.id, label: `${t.publicId} — ${t.name} (${t.email})` })));
      } else if (linkJobType === "STAFF") {
        const staff = await api<any[]>("/api/v1/superadmin/registry/staff");
        setAvailableJobs(staff.map((s) => ({ id: s.id, label: `${s.publicId} — ${s.name} (${s.designation || "Staff"})` })));
      }
    } catch (err) {
      setError("Could not load available job identities.");
    } finally {
      setLoadingJobs(false);
    }
  }

  async function handleConfirmLinkJob() {
    if (!linkTarget || !selectedJobId) return;
    setError("");
    try {
      await api(`/api/v1/superadmin/employees/${linkTarget.id}/link-job`, {
        method: "POST",
        body: JSON.stringify({ jobType: linkJobType, jobIdentityId: selectedJobId }),
      });
      setMessage("Job identity successfully linked to Employee profile.");
      setLinkTarget(null);
      loadEmployees();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to link job.");
    }
  }

  return (
    <section className="space-y-4">
      {/* Header & Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs">
        <div>
          <div className="flex items-center gap-2">
            <h3 className="text-lg font-bold text-slate-950">Global Employee Directory</h3>
            <span className="rounded-full bg-blue-50 px-2.5 py-0.5 text-xs font-bold text-blue-700">
              {employees.length} {employees.length === 1 ? "Employee" : "Employees"}
            </span>
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Unified human workforce profiles representing one real person across all their job identities and branches.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setCreateModalOpen(true)}
          className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-xs sm:text-sm font-semibold text-white shadow-xs hover:bg-blue-500 active:bg-blue-700 transition"
        >
          <UserPlus className="h-4 w-4" />
          <span>New Employee</span>
        </button>
      </div>

      {/* Messages */}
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

      {/* Search & Filter Bar */}
      <div className="flex flex-wrap items-center gap-3">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            loadEmployees();
          }}
          className="flex flex-1 items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-1.5 shadow-2xs focus-within:border-blue-500 focus-within:ring-2 focus-within:ring-blue-100"
        >
          <Search className="h-4 w-4 text-slate-400 shrink-0" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search employee name, phone, email, NIRA..."
            className="w-full bg-transparent py-1 text-sm text-slate-900 placeholder:text-slate-400 outline-none"
          />
        </form>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 shadow-2xs outline-none"
        >
          <option value="ALL">All Status</option>
          <option value="ACTIVE">Active Only</option>
          <option value="DISABLED">Disabled Only</option>
        </select>

        <button
          type="button"
          onClick={loadEmployees}
          className="rounded-xl border border-slate-200 bg-white p-2.5 text-slate-600 hover:bg-slate-50 transition"
          title="Refresh"
        >
          <RefreshCw className="h-4 w-4" />
        </button>
      </div>

      {/* FULL EMPLOYEE PROFILE CARD (Embedded Card on page, NOT a popup window) */}
      {selectedEmp && (
        <div className="mb-6 rounded-3xl border-2 border-blue-300 bg-white p-5 sm:p-6 shadow-lg animate-in fade-in duration-200">
          {/* Card Header */}
          <div className="flex items-start justify-between border-b border-slate-100 pb-4">
            <div className="flex items-center gap-3.5">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-blue-600 text-white font-bold text-lg shadow-sm shrink-0">
                {selectedEmp.firstName?.[0]}
                {selectedEmp.lastName?.[0]}
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <span className="rounded-full bg-blue-50 border border-blue-200 px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider text-blue-700">
                    Employee Profile Card
                  </span>
                  <span className="text-xs font-semibold text-slate-500 font-mono">
                    {selectedEmp.employeeCode || selectedEmp.id}
                  </span>
                </div>
                <h3 className="text-lg sm:text-xl font-bold text-slate-950 mt-0.5">
                  {selectedEmp.firstName} {selectedEmp.middleName ? selectedEmp.middleName + " " : ""}
                  {selectedEmp.lastName}
                </h3>
                <p className="text-xs text-slate-500 font-medium mt-0.5">
                  National ID: {selectedEmp.nationalId || "Not registered"} · Phone: {selectedEmp.phone || "No phone"}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setSelectedEmp(null)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 px-3 py-1.5 text-xs font-bold text-slate-700 transition cursor-pointer"
            >
              <X className="h-4 w-4" />
              <span>Xidh (Close Card)</span>
            </button>
          </div>

          <div className="mt-5 space-y-6">
            {/* Linked Job Identities Cards */}
            <div>
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Linked Independent Job Identities
              </h4>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                {/* School Admin Card */}
                {selectedEmp.schoolAdmins?.map((adm: any) => (
                  <div
                    key={adm.id}
                    className="rounded-2xl border border-emerald-200 bg-emerald-50/40 p-4 shadow-2xs"
                  >
                    <div className="flex items-center justify-between">
                      <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-bold text-emerald-800">
                        School Admin
                      </span>
                      <strong className="font-mono text-sm font-bold text-emerald-950">{adm.publicId}</strong>
                    </div>
                    <div className="mt-3 text-xs space-y-1 text-slate-600">
                      <p>
                        <span className="font-semibold text-slate-700">Admin Email:</span> {adm.user?.email}
                      </p>
                      <p>
                        <span className="font-semibold text-slate-700">Assigned Branches:</span>{" "}
                        {adm.branches?.map((b: any) => b.school.name).join(", ") || "None"}
                      </p>
                    </div>
                    <div className="mt-3 pt-2 border-t border-emerald-200/60 flex justify-end">
                      <button
                        type="button"
                        onClick={() => navigate(`/superadmin/admins/${adm.id}`)}
                        className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 hover:text-emerald-900 transition"
                      >
                        <span>Open Admin Page →</span>
                      </button>
                    </div>
                  </div>
                ))}

                {/* Teacher Card */}
                {selectedEmp.teachers?.map((tch: any) => (
                  <div key={tch.id} className="rounded-2xl border border-blue-200 bg-blue-50/40 p-4 shadow-2xs">
                    <div className="flex items-center justify-between">
                      <span className="rounded-full bg-blue-100 px-2 py-0.5 text-[11px] font-bold text-blue-800">
                        Teacher
                      </span>
                      <strong className="font-mono text-sm font-bold text-blue-950">{tch.publicId}</strong>
                    </div>
                    <div className="mt-3 text-xs space-y-1 text-slate-600">
                      <p>
                        <span className="font-semibold text-slate-700">Teacher Email:</span> {tch.user?.email}
                      </p>
                      <p>
                        <span className="font-semibold text-slate-700">Teaching Schools:</span>{" "}
                        {tch.schools?.map((s: any) => s.school.name).join(", ") || "None"}
                      </p>
                    </div>
                    <div className="mt-3 pt-2 border-t border-blue-200/60 flex justify-end">
                      <button
                        type="button"
                        onClick={() => navigate(`/school/teachers/${tch.id}`)}
                        className="inline-flex items-center gap-1 text-[11px] font-bold text-blue-700 hover:text-blue-900 transition"
                      >
                        <span>Open Teacher Page →</span>
                      </button>
                    </div>
                  </div>
                ))}

                {/* Accountant Card */}
                {selectedEmp.accountants?.map((acc: any) => (
                  <div
                    key={acc.id}
                    className="rounded-2xl border border-purple-200 bg-purple-50/40 p-4 shadow-2xs"
                  >
                    <div className="flex items-center justify-between">
                      <span className="rounded-full bg-purple-100 px-2 py-0.5 text-[11px] font-bold text-purple-800">
                        Accountant
                      </span>
                      <strong className="font-mono text-sm font-bold text-purple-950">{acc.publicId}</strong>
                    </div>
                    <div className="mt-3 text-xs space-y-1 text-slate-600">
                      <p>
                        <span className="font-semibold text-slate-700">Accountant Email:</span> {acc.user?.email}
                      </p>
                      <p>
                        <span className="font-semibold text-slate-700">Assigned Branches:</span>{" "}
                        {acc.branches?.map((b: any) => b.school.name).join(", ") || "None"}
                      </p>
                    </div>
                    <div className="mt-3 pt-2 border-t border-purple-200/60 flex justify-end">
                      <button
                        type="button"
                        onClick={() => navigate("/superadmin/dashboard?tab=accountants")}
                        className="inline-flex items-center gap-1 text-[11px] font-bold text-purple-700 hover:text-purple-900 transition"
                      >
                        <span>Open Accountant Page →</span>
                      </button>
                    </div>
                  </div>
                ))}

                {/* Staff Card */}
                {selectedEmp.staffMembers?.map((stf: any) => (
                  <div key={stf.id} className="rounded-2xl border border-slate-200 bg-slate-50/60 p-4 shadow-2xs">
                    <div className="flex items-center justify-between">
                      <span className="rounded-full bg-slate-200 px-2 py-0.5 text-[11px] font-bold text-slate-800">
                        Staff
                      </span>
                      <strong className="font-mono text-sm font-bold text-slate-950">{stf.publicId}</strong>
                    </div>
                    <div className="mt-3 text-xs space-y-1 text-slate-600">
                      <p>
                        <span className="font-semibold text-slate-700">Position:</span>{" "}
                        {stf.employments?.[0]?.position?.name || stf.designation || "Staff Member"}
                      </p>
                      <p>
                        <span className="font-semibold text-slate-700">Branches:</span>{" "}
                        {stf.employments?.map((e: any) => e.school.name).join(", ") || "None"}
                      </p>
                    </div>
                    <div className="mt-3 pt-2 border-t border-slate-200 flex justify-end">
                      <button
                        type="button"
                        onClick={() => navigate(`/school/staff/${stf.id}`)}
                        className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-700 hover:text-blue-600 transition"
                      >
                        <span>Open Staff Page →</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Salary Contracts Section */}
            <div>
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Independent Salary Contracts ({selectedEmp.salaryContracts?.length || 0})
              </h4>
              <div className="mt-3 divide-y divide-slate-100 rounded-2xl border border-slate-200 overflow-hidden bg-white">
                {selectedEmp.salaryContracts?.length ? (
                  selectedEmp.salaryContracts.map((c: any) => (
                    <div key={c.id} className="p-3.5 flex items-center justify-between text-xs">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-slate-900">{c.jobType} Contract</span>
                          <span className="text-slate-400">·</span>
                          <span className="text-slate-600">{c.school.name}</span>
                        </div>
                        <p className="text-[11px] text-slate-400 mt-0.5">
                          Started: {new Date(c.startDate).toLocaleDateString()} · Frequency: {c.payFrequency}
                        </p>
                      </div>
                      <div className="text-right">
                        <span className="font-bold text-emerald-700 text-sm">
                          ${c.baseSalary} {c.currency}
                        </span>
                        <span className="block text-[10px] font-semibold text-slate-400 uppercase tracking-wider">
                          {c.status}
                        </span>
                      </div>
                    </div>
                  ))
                ) : (
                  <p className="p-4 text-xs text-slate-400 italic text-center">No salary contracts registered yet.</p>
                )}
              </div>
            </div>
          </div>

          <div className="mt-6 flex justify-end border-t border-slate-100 pt-3">
            <button
              type="button"
              onClick={() => setSelectedEmp(null)}
              className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-100 transition cursor-pointer"
            >
              Xidh Card-ka (Close Profile Card)
            </button>
          </div>
        </div>
      )}

      {/* Directory Table */}
      <div className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-100 bg-slate-50/80 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
              <tr>
                <th className="py-2 px-3 whitespace-nowrap">Employee</th>
                <th className="py-2 px-3 whitespace-nowrap">Contact & ID</th>
                <th className="py-2 px-3 whitespace-nowrap">Linked Job Identities</th>
                <th className="py-2 px-3 whitespace-nowrap">Active Contracts</th>
                <th className="py-2 px-3 text-right whitespace-nowrap">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={5} className="py-10 text-center text-xs text-slate-500">
                    Loading employees...
                  </td>
                </tr>
              ) : employees.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-10 text-center text-xs text-slate-500">
                    No employees found matching your criteria.
                  </td>
                </tr>
              ) : (
                employees.map((emp) => (
                  <tr key={emp.id} className="hover:bg-slate-50/60 transition">
                    <td className="py-2 px-3">
                      <div className="flex items-center gap-2.5">
                        <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-blue-100 font-bold text-blue-700 text-[10px]">
                          {emp.firstName[0]}
                          {emp.lastName[0]}
                        </div>
                        <div className="min-w-0">
                          <p className="font-bold text-slate-900 leading-tight truncate">{emp.name}</p>
                          <p className="text-[10px] text-slate-400 capitalize">{emp.gender?.toLowerCase() || "Individual"}</p>
                        </div>
                      </div>
                    </td>
                    <td className="py-2 px-3 text-xs">
                      <p className="font-medium text-slate-700">{emp.phone}</p>
                      <p className="text-[10px] text-slate-400">{emp.nationalId ? `NIRA: ${emp.nationalId}` : emp.email || "No email"}</p>
                    </td>
                    <td className="py-2 px-3">
                      {emp.jobs && emp.jobs.length ? (
                        <div className="flex flex-wrap items-center gap-1">
                          {emp.jobs.map((job) => (
                            <span
                              key={job.publicId}
                              className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-bold border ${job.type === "ADMIN"
                                ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                                : job.type === "TEACHER"
                                  ? "bg-blue-50 text-blue-800 border-blue-200"
                                  : job.type === "ACCOUNTANT"
                                    ? "bg-purple-50 text-purple-800 border-purple-200"
                                    : "bg-slate-100 text-slate-800 border-slate-200"
                                }`}
                            >
                              <span>{job.publicId}</span>
                              <span className="text-[9px] font-medium text-slate-500">
                                ({job.branches && job.branches.length ? job.branches.map((b) => b.name).join(", ") : "No Branch"})
                              </span>
                            </span>
                          ))}
                        </div>
                      ) : (
                        <span className="text-[11px] text-slate-400 italic">No linked jobs</span>
                      )}
                    </td>
                    <td className="py-2 px-3 text-xs font-semibold text-slate-700">
                      {emp.activeContractsCount > 0 ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                          <Check className="h-3 w-3" />
                          {emp.activeContractsCount} active
                        </span>
                      ) : (
                        <span className="text-slate-400 text-xs">None</span>
                      )}
                    </td>
                    <td className="py-2 px-3 text-right whitespace-nowrap">
                      <div className="flex items-center justify-end gap-1.5">
                        {emp.jobs && emp.jobs.length > 0 ? (
                          <button
                            type="button"
                            onClick={() => openAssignBranchModal(emp)}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50/90 hover:bg-blue-100 px-2.5 py-1 text-[11px] font-bold text-blue-700 shadow-2xs transition cursor-pointer"
                            title="Assign or manage campuses where this employee works"
                          >
                            <Building2 className="h-3 w-3 text-blue-600 shrink-0" />
                            <span>Assign Branch</span>
                          </button>
                        ) : (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => openAssignRoleTarget(emp)}
                              className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50/90 hover:bg-emerald-100 px-2.5 py-1 text-[11px] font-bold text-emerald-800 shadow-2xs transition cursor-pointer"
                              title="Assign employee role (Teacher, Staff, Accountant, Admin) and campuses"
                            >
                              <Plus className="h-3 w-3 text-emerald-600 shrink-0" />
                              <span>Assign Role & Branch</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => openLinkJobModal(emp)}
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 px-2 py-1 text-[11px] font-semibold text-slate-600 shadow-2xs transition cursor-pointer"
                              title="Link existing unlinked record"
                            >
                              <LinkIcon className="h-2.5 w-2.5" />
                            </button>
                          </div>
                        )}
                        <button
                          type="button"
                          onClick={() => openProfile(emp.id)}
                          className="inline-flex items-center gap-1 rounded-lg bg-slate-900 hover:bg-slate-800 px-2.5 py-1 text-[11px] font-bold text-white shadow-2xs transition cursor-pointer"
                        >
                          <Eye className="h-3 w-3" />
                          <span>Profile</span>
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* CREATE EMPLOYEE MODAL */}
      {createModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4 backdrop-blur-xs">
          <div className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h4 className="text-base font-bold text-slate-950">Register New Global Employee</h4>
              <button
                type="button"
                onClick={() => setCreateModalOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 transition"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleCreateEmployee} className="mt-4 space-y-3.5 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <span className="font-semibold text-slate-700">First Name *</span>
                  <input
                    value={form.firstName}
                    onChange={(e) => setForm({ ...form, firstName: e.target.value })}
                    required
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-blue-500"
                  />
                </label>
                <label className="block">
                  <span className="font-semibold text-slate-700">Middle Name</span>
                  <input
                    value={form.middleName}
                    onChange={(e) => setForm({ ...form, middleName: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-blue-500"
                  />
                </label>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <span className="font-semibold text-slate-700">Last Name *</span>
                  <input
                    value={form.lastName}
                    onChange={(e) => setForm({ ...form, lastName: e.target.value })}
                    required
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-blue-500"
                  />
                </label>
                <label className="block">
                  <span className="font-semibold text-slate-700">Primary Phone *</span>
                  <input
                    value={form.phone}
                    onChange={(e) => setForm({ ...form, phone: e.target.value })}
                    required
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-blue-500"
                  />
                </label>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <span className="font-semibold text-slate-700">Personal Contact Email</span>
                  <input
                    type="email"
                    value={form.email}
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-blue-500"
                  />
                </label>
                <label className="block">
                  <span className="font-semibold text-slate-700">National ID (NIRA)</span>
                  <input
                    value={form.nationalId}
                    onChange={(e) => setForm({ ...form, nationalId: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-blue-500"
                  />
                </label>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <span className="font-semibold text-slate-700">Gender</span>
                  <select
                    value={form.gender}
                    onChange={(e) => setForm({ ...form, gender: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-blue-500"
                  >
                    <option value="MALE">Male</option>
                    <option value="FEMALE">Female</option>
                  </select>
                </label>
                <label className="block">
                  <span className="font-semibold text-slate-700">Date of Birth</span>
                  <input
                    type="date"
                    value={form.dateOfBirth}
                    onChange={(e) => setForm({ ...form, dateOfBirth: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-blue-500"
                  />
                </label>
              </div>
              <label className="block">
                <span className="font-semibold text-slate-700">Address</span>
                <input
                  value={form.address}
                  onChange={(e) => setForm({ ...form, address: e.target.value })}
                  placeholder="City, District, Street..."
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-blue-500"
                />
              </label>

              <div className="flex items-center justify-end gap-2 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={() => setCreateModalOpen(false)}
                  className="rounded-xl border border-slate-200 px-4 py-2 font-semibold text-slate-600 hover:bg-slate-50 transition"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-xl bg-blue-600 px-4 py-2 font-semibold text-white hover:bg-blue-500 transition"
                >
                  Save Employee
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ASSIGN BRANCH MODAL (FOR EMPLOYEES WITH EXISTING JOB) */}
      {assignBranchTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-xs">
          <div className="w-full max-w-lg max-h-[90vh] flex flex-col rounded-3xl border border-slate-200 bg-white shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4 bg-slate-50/80">
              <div className="flex items-center gap-3">
                <div className="grid h-10 w-10 place-items-center rounded-xl bg-blue-600 text-white shadow-2xs">
                  <Building2 className="h-5 w-5" />
                </div>
                <div>
                  <h4 className="text-base font-bold text-slate-950">
                    Assign School Branches
                  </h4>
                  <p className="text-xs text-slate-500">
                    {assignBranchTarget.name} · {assignBranchTarget.jobs?.[0]?.publicId || "Identity"}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setAssignBranchTarget(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-200 transition cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSaveBranches} className="flex-1 overflow-y-auto p-6 space-y-4 text-xs">
              {/* Job Identity Card */}
              {assignBranchTarget.jobs?.[0] && (
                <div className="rounded-2xl border border-blue-100 bg-blue-50/60 p-3.5 flex items-center justify-between">
                  <div>
                    <span className="text-[10px] font-bold uppercase tracking-wider text-blue-600 block">
                      Current Job Identity
                    </span>
                    <span className="text-sm font-black text-slate-900 mt-0.5 block">
                      {assignBranchTarget.jobs[0].title} ({assignBranchTarget.jobs[0].publicId})
                    </span>
                  </div>
                  <span className="rounded-full bg-blue-600 text-white text-[10px] font-bold px-2.5 py-0.5">
                    {assignBranchTarget.jobs[0].type}
                  </span>
                </div>
              )}

              {/* Policy Explanation Banner */}
              <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3.5 space-y-1">
                <p className="font-bold text-slate-900 flex items-center gap-1.5">
                  <ShieldCheck className="h-4 w-4 text-blue-600" />
                  <span>Branch Assignment Policy</span>
                </p>
                <p className="text-[11px] text-slate-600 leading-relaxed">
                  {assignBranchTarget.jobs?.[0]?.type === "ADMIN"
                    ? "Strict 1:1 Rule: A School Administrator can only manage one campus branch at a time. Select the designated branch."
                    : assignBranchTarget.jobs?.[0]?.type === "TEACHER"
                      ? "Academic Faculty Policy: Teachers can be assigned to one or multiple campuses. Once assigned, they immediately appear in that branch teacher roster, enabling the branch School Admin to assign curriculum subjects and class sections."
                      : assignBranchTarget.jobs?.[0]?.type === "STAFF"
                        ? "Operations Policy: Staff members can be deployed across one or more campuses. The branch admin can assign operational duties such as attendance record-keeping."
                        : "Finance Policy: Accountants can be assigned across campuses to manage student tuition fees, invoices, and accounting ledgers."}
                </p>
              </div>

              {/* Branch Selection */}
              <div>
                <div className="flex items-center justify-between pb-1.5">
                  <span className="font-bold text-slate-900">
                    Select Branch Campuses *
                  </span>
                  {assignBranchTarget.jobs?.[0]?.type !== "ADMIN" && (
                    <button
                      type="button"
                      onClick={() => {
                        if (selectedBranchIds.length === schools.length) {
                          setSelectedBranchIds([]);
                        } else {
                          setSelectedBranchIds(schools.map((s) => s.id));
                        }
                      }}
                      className="text-blue-600 font-bold hover:underline text-[11px] cursor-pointer"
                    >
                      {selectedBranchIds.length === schools.length ? "Deselect All" : "Select All Branches"}
                    </button>
                  )}
                </div>

                <div className="mt-2 space-y-2 max-h-60 overflow-y-auto pr-1">
                  {schools.map((sc) => {
                    const isChecked = selectedBranchIds.includes(sc.id);
                    const isAdmin = assignBranchTarget.jobs?.[0]?.type === "ADMIN";

                    return (
                      <label
                        key={sc.id}
                        className={`flex items-center justify-between rounded-xl border p-3 cursor-pointer transition ${isChecked
                          ? "border-blue-500 bg-blue-50/70 text-blue-950 font-bold shadow-2xs"
                          : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                          }`}
                      >
                        <div className="flex items-center gap-2.5">
                          <input
                            type={isAdmin ? "radio" : "checkbox"}
                            name="branchSelector"
                            checked={isChecked}
                            onChange={() => {
                              if (isAdmin) {
                                setSelectedBranchIds([sc.id]);
                              } else {
                                if (isChecked) {
                                  setSelectedBranchIds(selectedBranchIds.filter((id) => id !== sc.id));
                                } else {
                                  setSelectedBranchIds([...selectedBranchIds, sc.id]);
                                }
                              }
                            }}
                            className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                          />
                          <div>
                            <p className="font-bold text-slate-900 leading-tight">{sc.name}</p>
                            {sc.code && <p className="text-[10px] text-slate-400 font-mono">Code: {sc.code}</p>}
                          </div>
                        </div>
                        {isChecked && (
                          <span className="rounded-full bg-blue-600 text-white text-[10px] font-bold px-2 py-0.5">
                            Assigned
                          </span>
                        )}
                      </label>
                    );
                  })}
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={() => setAssignBranchTarget(null)}
                  className="rounded-xl border border-slate-200 px-4 py-2 font-semibold text-slate-600 hover:bg-slate-50 transition cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingBranches || selectedBranchIds.length === 0}
                  className="rounded-xl bg-blue-600 px-5 py-2 font-bold text-white hover:bg-blue-500 disabled:opacity-50 transition cursor-pointer shadow-xs"
                >
                  {savingBranches ? "Saving Branches..." : "Save Branch Assignment"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ASSIGN ROLE & BRANCH MODAL (FOR UNASSIGNED EMPLOYEES) */}
      {assignRoleTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-xs">
          <div className="w-full max-w-lg max-h-[90vh] flex flex-col rounded-3xl border border-slate-200 bg-white shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4 bg-slate-50/80">
              <div className="flex items-center gap-3">
                <div className="grid h-10 w-10 place-items-center rounded-xl bg-emerald-600 text-white shadow-2xs">
                  <UserPlus className="h-5 w-5" />
                </div>
                <div>
                  <h4 className="text-base font-bold text-slate-950">
                    Assign Role & Branch
                  </h4>
                  <p className="text-xs text-slate-500">
                    {assignRoleTarget.name} · {assignRoleTarget.phone}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setAssignRoleTarget(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-200 transition cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSaveRoleAndBranch} className="flex-1 overflow-y-auto p-6 space-y-4 text-xs">
              {/* Notice */}
              <div className="rounded-2xl border border-amber-200/80 bg-amber-50/70 p-3.5 text-[11px] text-amber-950 leading-relaxed font-medium">
                <strong>Strict Role Exclusivity Policy:</strong> A teacher cannot be assigned as School Admin or another job category. Each individual profile represents one dedicated role within the institution. Select the role and the branch campus(es) where this employee will serve.
              </div>

              {/* Step 1: Select Role */}
              <div>
                <span className="font-bold text-slate-900 block mb-1.5">
                  1. Select Job Role *
                </span>
                <div className="grid grid-cols-2 gap-2">
                  {[
                    { type: "TEACHER", label: "Teacher (Academic Faculty)", desc: "Teaches academic subjects and manages class curricula" },
                    { type: "STAFF", label: "Staff Member (Operations & Support)", desc: "Manages student attendance, operations, security, or administration" },
                    { type: "ACCOUNTANT", label: "Accountant (Finance & Billing)", desc: "Manages student tuition, fee collections, and financial ledgers" },
                    { type: "ADMIN", label: "School Admin (Branch Principal)", desc: "Primary administrative leader for a single branch (Strict 1:1 Rule)" },
                  ].map((r) => (
                    <button
                      key={r.type}
                      type="button"
                      onClick={() => {
                        setSelectedRoleType(r.type as any);
                        if (r.type === "ADMIN" && roleBranchIds.length > 1) {
                          setRoleBranchIds(roleBranchIds.slice(0, 1));
                        }
                      }}
                      className={`text-left p-3 rounded-2xl border transition cursor-pointer ${selectedRoleType === r.type
                        ? "border-blue-600 bg-blue-50/80 ring-1 ring-blue-600"
                        : "border-slate-200 bg-white hover:bg-slate-50"
                        }`}
                    >
                      <p className="font-bold text-slate-900 leading-tight">{r.label}</p>
                      <p className="text-[10px] text-slate-500 mt-0.5">{r.desc}</p>
                    </button>
                  ))}
                </div>
              </div>

              {/* Optional designation for Staff */}
              {selectedRoleType === "STAFF" && (
                <div>
                  <label className="block">
                    <span className="font-bold text-slate-900">
                      Job Title / Duties (Optional)
                    </span>
                    <input
                      type="text"
                      placeholder="e.g. Attendance Officer, Front Desk Registrar, Facility Supervisor"
                      value={roleDesignation}
                      onChange={(e) => setRoleDesignation(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs sm:text-sm outline-none focus:border-blue-500"
                    />
                  </label>
                </div>
              )}

              {/* Step 2: Select Branches */}
              <div>
                <div className="flex items-center justify-between pb-1.5">
                  <span className="font-bold text-slate-900">
                    2. Select Branch Campuses *
                  </span>
                  {selectedRoleType !== "ADMIN" && (
                    <button
                      type="button"
                      onClick={() => {
                        if (roleBranchIds.length === schools.length) {
                          setRoleBranchIds([]);
                        } else {
                          setRoleBranchIds(schools.map((s) => s.id));
                        }
                      }}
                      className="text-blue-600 font-bold hover:underline text-[11px] cursor-pointer"
                    >
                      {roleBranchIds.length === schools.length ? "Deselect All" : "Select All"}
                    </button>
                  )}
                </div>

                <div className="mt-1 space-y-2 max-h-48 overflow-y-auto pr-1">
                  {schools.map((sc) => {
                    const isChecked = roleBranchIds.includes(sc.id);
                    const isAdmin = selectedRoleType === "ADMIN";

                    return (
                      <label
                        key={sc.id}
                        className={`flex items-center justify-between rounded-xl border p-2.5 cursor-pointer transition ${isChecked
                          ? "border-emerald-500 bg-emerald-50/70 text-emerald-950 font-bold"
                          : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                          }`}
                      >
                        <div className="flex items-center gap-2">
                          <input
                            type={isAdmin ? "radio" : "checkbox"}
                            name="roleBranchSelector"
                            checked={isChecked}
                            onChange={() => {
                              if (isAdmin) {
                                setRoleBranchIds([sc.id]);
                              } else {
                                if (isChecked) {
                                  setRoleBranchIds(roleBranchIds.filter((id) => id !== sc.id));
                                } else {
                                  setRoleBranchIds([...roleBranchIds, sc.id]);
                                }
                              }
                            }}
                            className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                          />
                          <span className="font-bold text-slate-900 text-xs">{sc.name}</span>
                        </div>
                      </label>
                    );
                  })}
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={() => setAssignRoleTarget(null)}
                  className="rounded-xl border border-slate-200 px-4 py-2 font-semibold text-slate-600 hover:bg-slate-50 transition cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingRoleAndBranch || roleBranchIds.length === 0}
                  className="rounded-xl bg-emerald-600 px-5 py-2 font-bold text-white hover:bg-emerald-500 disabled:opacity-50 transition cursor-pointer shadow-xs"
                >
                  {savingRoleAndBranch ? "Assigning..." : "Confirm & Assign to Branch"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* LINK JOB IDENTITY MODAL */}
      {linkTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md max-h-[90vh] overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h4 className="text-base font-bold text-slate-950">Link Job to {linkTarget.name}</h4>
              <button
                type="button"
                onClick={() => setLinkTarget(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 transition"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="mt-4 space-y-4 text-xs">
              <div>
                <span className="font-semibold text-slate-700">Select Job Identity Type</span>
                <p className="text-[11px] text-slate-500 mt-0.5">Policy: A teacher cannot be assigned as School Admin or another job category. Each employee represents one dedicated role.</p>
                <div className="mt-1.5 grid grid-cols-4 gap-2">
                  {(["ADMIN", "TEACHER", "ACCOUNTANT", "STAFF"] as const).map((jt) => {
                    const isDisabled = Boolean(linkTarget.jobs && linkTarget.jobs.length > 0 && linkTarget.jobs[0].type !== jt);
                    return (
                      <button
                        key={jt}
                        type="button"
                        disabled={isDisabled}
                        onClick={() => {
                          setLinkJobType(jt);
                          setSelectedJobId("");
                        }}
                        className={`rounded-xl py-2 font-bold text-center border transition ${linkJobType === jt
                          ? "border-blue-600 bg-blue-50 text-blue-700"
                          : isDisabled
                            ? "opacity-30 border-slate-100 bg-slate-50 text-slate-400 cursor-not-allowed"
                            : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                          }`}
                        title={isDisabled ? "This employee already holds a distinct role. Cross-role assignment is restricted." : ""}
                      >
                        {jt}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-slate-700">Choose {linkJobType} Identity</span>
                  <button
                    type="button"
                    onClick={() => openLinkJobModal(linkTarget)}
                    className="text-blue-600 font-medium hover:underline text-[11px]"
                  >
                    Refresh List
                  </button>
                </div>
                {loadingJobs ? (
                  <p className="mt-2 text-slate-400 italic">Loading identities...</p>
                ) : (
                  <select
                    value={selectedJobId}
                    onChange={(e) => setSelectedJobId(e.target.value)}
                    className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none"
                  >
                    <option value="">-- Choose {linkJobType} --</option>
                    {availableJobs.map((j) => (
                      <option key={j.id} value={j.id}>
                        {j.label}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              <div className="flex items-center justify-end gap-2 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={() => setLinkTarget(null)}
                  className="rounded-xl border border-slate-200 px-4 py-2 font-semibold text-slate-600 hover:bg-slate-50 transition"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={!selectedJobId}
                  onClick={handleConfirmLinkJob}
                  className="rounded-xl bg-blue-600 px-4 py-2 font-semibold text-white hover:bg-blue-500 disabled:opacity-50 transition"
                >
                  Link to Profile
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* FULL EMPLOYEE PROFILE DRAWER / MODAL */}
      {selectedEmp && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4 backdrop-blur-xs">
          <div className="w-full max-w-3xl max-h-[90vh] overflow-y-auto rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl">
            {/* Modal Header */}
            <div className="flex items-start justify-between border-b border-slate-100 pb-4">
              <div className="flex items-center gap-3">
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-blue-600 text-white font-bold text-lg shadow-sm">
                  {selectedEmp.firstName[0]}
                  {selectedEmp.lastName[0]}
                </div>
                <div>
                  <h3 className="text-xl font-bold text-slate-950">
                    {selectedEmp.firstName} {selectedEmp.middleName ? selectedEmp.middleName + " " : ""}
                    {selectedEmp.lastName}
                  </h3>
                  <p className="text-xs text-slate-500 font-medium">
                    National ID: {selectedEmp.nationalId || "Not registered"} · Phone: {selectedEmp.phone}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedEmp(null)}
                className="rounded-xl p-1.5 text-slate-400 hover:bg-slate-100 transition"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-5 space-y-6">
              {/* Linked Job Identities Cards */}
              <div>
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Linked Independent Job Identities
                </h4>
                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  {/* School Admin Card */}
                  {selectedEmp.schoolAdmins?.map((adm: any) => (
                    <div
                      key={adm.id}
                      className="rounded-2xl border border-emerald-200 bg-emerald-50/40 p-4 shadow-2xs"
                    >
                      <div className="flex items-center justify-between">
                        <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-bold text-emerald-800">
                          School Admin
                        </span>
                        <strong className="font-mono text-sm font-bold text-emerald-950">{adm.publicId}</strong>
                      </div>
                      <div className="mt-3 text-xs space-y-1 text-slate-600">
                        <p>
                          <span className="font-semibold text-slate-700">Admin Email:</span> {adm.user?.email}
                        </p>
                        <p>
                          <span className="font-semibold text-slate-700">Assigned Branches:</span>{" "}
                          {adm.branches?.map((b: any) => b.school.name).join(", ") || "None"}
                        </p>
                      </div>
                    </div>
                  ))}

                  {/* Teacher Card */}
                  {selectedEmp.teachers?.map((tch: any) => (
                    <div key={tch.id} className="rounded-2xl border border-blue-200 bg-blue-50/40 p-4 shadow-2xs">
                      <div className="flex items-center justify-between">
                        <span className="rounded-full bg-blue-100 px-2 py-0.5 text-[11px] font-bold text-blue-800">
                          Teacher
                        </span>
                        <strong className="font-mono text-sm font-bold text-blue-950">{tch.publicId}</strong>
                      </div>
                      <div className="mt-3 text-xs space-y-1 text-slate-600">
                        <p>
                          <span className="font-semibold text-slate-700">Teacher Email:</span> {tch.user?.email}
                        </p>
                        <p>
                          <span className="font-semibold text-slate-700">Teaching Schools:</span>{" "}
                          {tch.schools?.map((s: any) => s.school.name).join(", ") || "None"}
                        </p>
                      </div>
                    </div>
                  ))}

                  {/* Accountant Card */}
                  {selectedEmp.accountants?.map((acc: any) => (
                    <div
                      key={acc.id}
                      className="rounded-2xl border border-purple-200 bg-purple-50/40 p-4 shadow-2xs"
                    >
                      <div className="flex items-center justify-between">
                        <span className="rounded-full bg-purple-100 px-2 py-0.5 text-[11px] font-bold text-purple-800">
                          Accountant
                        </span>
                        <strong className="font-mono text-sm font-bold text-purple-950">{acc.publicId}</strong>
                      </div>
                      <div className="mt-3 text-xs space-y-1 text-slate-600">
                        <p>
                          <span className="font-semibold text-slate-700">Accountant Email:</span> {acc.user?.email}
                        </p>
                        <p>
                          <span className="font-semibold text-slate-700">Assigned Branches:</span>{" "}
                          {acc.branches?.map((b: any) => b.school.name).join(", ") || "None"}
                        </p>
                      </div>
                    </div>
                  ))}

                  {/* Staff Card */}
                  {selectedEmp.staffMembers?.map((stf: any) => (
                    <div key={stf.id} className="rounded-2xl border border-slate-200 bg-slate-50/60 p-4 shadow-2xs">
                      <div className="flex items-center justify-between">
                        <span className="rounded-full bg-slate-200 px-2 py-0.5 text-[11px] font-bold text-slate-800">
                          Staff
                        </span>
                        <strong className="font-mono text-sm font-bold text-slate-950">{stf.publicId}</strong>
                      </div>
                      <div className="mt-3 text-xs space-y-1 text-slate-600">
                        <p>
                          <span className="font-semibold text-slate-700">Position:</span>{" "}
                          {stf.employments[0]?.position?.name || stf.designation || "Staff Member"}
                        </p>
                        <p>
                          <span className="font-semibold text-slate-700">Branches:</span>{" "}
                          {stf.employments?.map((e: any) => e.school.name).join(", ") || "None"}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Salary Contracts Section */}
              <div>
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Independent Salary Contracts ({selectedEmp.salaryContracts?.length || 0})
                </h4>
                <div className="mt-3 divide-y divide-slate-100 rounded-2xl border border-slate-200 overflow-hidden bg-white">
                  {selectedEmp.salaryContracts?.length ? (
                    selectedEmp.salaryContracts.map((c: any) => (
                      <div key={c.id} className="p-3.5 flex items-center justify-between text-xs">
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-bold text-slate-900">{c.jobType} Contract</span>
                            <span className="text-slate-400">·</span>
                            <span className="text-slate-600">{c.school.name}</span>
                          </div>
                          <p className="text-[11px] text-slate-400 mt-0.5">
                            Started: {new Date(c.startDate).toLocaleDateString()} · Frequency: {c.payFrequency}
                          </p>
                        </div>
                        <div className="text-right">
                          <span className="font-bold text-emerald-700 text-sm">
                            ${c.baseSalary} {c.currency}
                          </span>
                          <span className="block text-[10px] font-semibold text-slate-400 uppercase tracking-wider">
                            {c.status}
                          </span>
                        </div>
                      </div>
                    ))
                  ) : (
                    <p className="p-4 text-xs text-slate-400 italic text-center">No salary contracts registered yet.</p>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

// ============================================================================
// 2. SCHOOL ADMINS TAB (ADM-XXXXX, MULTI-BRANCH, REPLACE WORKFLOW)
// ============================================================================

export function SuperAdminSchoolAdminsTab({
  initialSchools,
}: {
  initialSchools?: Array<{ id: string; name: string; code?: string; address?: string | null }>;
} = {}) {
  const navigate = useNavigate();
  const [admins, setAdmins] = useState<AdminItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [schools, setSchools] = useState<Array<{ id: string; name: string; code?: string; address?: string | null }>>(
    () => (initialSchools && initialSchools.length > 0 ? initialSchools.map((s) => ({ id: s.id, name: s.name, code: s.code, address: s.address })) : [])
  );

  useEffect(() => {
    if (initialSchools && initialSchools.length > 0) {
      setSchools((prev) => (prev.length === 0 ? initialSchools.map((s) => ({ id: s.id, name: s.name, code: s.code, address: s.address })) : prev));
    }
  }, [initialSchools]);

  // Search & Filter state
  const [searchQuery, setSearchQuery] = useState("");
  const [branchFilter, setBranchFilter] = useState("ALL");
  const [statusFilter, setStatusFilter] = useState<"ALL" | "ACTIVE" | "DISABLED">("ALL");

  // Create Admin Modal
  const [createOpen, setCreateOpen] = useState(false);
  const [createMode, setCreateMode] = useState<"NEW" | "EXISTING_EMPLOYEE">("NEW");
  const [globalEmployees, setGlobalEmployees] = useState<Array<{ id: string; name: string; phone: string; email?: string }>>([]);
  const [form, setForm] = useState({
    firstName: "",
    middleName: "",
    lastName: "",
    email: "",
    phone: "",
    dateOfBirth: "",
    nationalId: "",
    address: "",
    photoUrl: "",
    description: "",
    schoolId: "",
    employeeId: null as string | null,
  });
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [viewingImage, setViewingImage] = useState<{ url: string | null; title: string; subtitle?: string } | null>(null);
  const photoFileInputRef = useRef<HTMLInputElement>(null);

  async function handleAdminPhotoUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const formData = new FormData();
    formData.append("file", file);
    setUploadingPhoto(true);
    setError("");
    try {
      const token = localStorage.getItem("token");
      const res = await fetch("/api/v1/superadmin/upload-photo", {
        method: "POST",
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || "Photo upload failed");
      setForm((prev) => ({ ...prev, photoUrl: data.photoUrl }));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to upload photo");
    } finally {
      setUploadingPhoto(false);
    }
  }

  // Replace Admin Modal
  const [replaceTarget, setReplaceTarget] = useState<{ admin: AdminItem; schoolId: string; schoolName: string } | null>(null);
  const [replaceReason, setReplaceReason] = useState("");
  const [newAdminForm, setNewAdminForm] = useState({
    firstName: "",
    middleName: "",
    lastName: "",
    email: "",
    phone: "",
  });

  // Assign Existing Branch Modal
  const [assignTarget, setAssignTarget] = useState<AdminItem | null>(null);
  const [assignSchoolIds, setAssignSchoolIds] = useState<string[]>([]);

  // Choose Admin User then Assign School Modal (Global Assign Action)
  const [chooseAdminModalOpen, setChooseAdminModalOpen] = useState(false);
  const [selectedAdminIdForAssign, setSelectedAdminIdForAssign] = useState("");
  const [selectedSchoolIdsForAssign, setSelectedSchoolIdsForAssign] = useState<string[]>([]);
  const [assigningChosenLoading, setAssigningChosenLoading] = useState(false);

  // Shareable Invite / Password Link Dialog
  const [inviteLink, setInviteLink] = useState<{ email: string; url: string; name?: string } | null>(null);
  const [generatingLinkAdminId, setGeneratingLinkAdminId] = useState("");

  // Remove Branch Assignment Modal
  const [removeBranchTarget, setRemoveBranchTarget] = useState<{
    adminId: string;
    adminPublicId: string;
    schoolId: string;
    schoolName: string;
  } | null>(null);
  const [removeReason, setRemoveReason] = useState("");

  // Admin Profile View Modal
  const [profileTarget, setProfileTarget] = useState<AdminItem | null>(null);
  const [profileData, setProfileData] = useState<{
    admin: any;
    audits: any[];
  } | null>(null);
  const [profileLoading, setProfileLoading] = useState(false);

  // Edit Admin Details Modal
  const [editTarget, setEditTarget] = useState<AdminItem | null>(null);
  const [editForm, setEditForm] = useState({
    firstName: "",
    middleName: "",
    lastName: "",
    phone: "",
    email: "",
    dateOfBirth: "",
    nationalId: "",
    address: "",
    photoUrl: "",
    description: "",
    status: "ACTIVE" as "ACTIVE" | "DISABLED",
    schoolId: "",
  });

  async function load() {
    setLoading(true);
    try {
      let loadedSchools: any[] = initialSchools && initialSchools.length > 0 ? [...initialSchools] : [];

      const [adminList, schoolList, empList] = await Promise.all([
        api<AdminItem[]>("/api/v1/superadmin/admins").catch(() => []),
        api<any[]>("/api/v1/superadmin/schools").catch(async () => {
          const sum = await api<any>("/api/v1/dashboard/summary").catch(() => null);
          return sum?.schoolList || [];
        }),
        api<any[]>("/api/v1/superadmin/employees").catch(() => []),
      ]);

      setAdmins(
        (Array.isArray(adminList) ? adminList : []).map((a) => ({
          ...a,
          branches: Array.isArray(a.branches) ? a.branches : [],
        }))
      );

      if (Array.isArray(schoolList) && schoolList.length > 0) {
        loadedSchools = schoolList;
      } else if (loadedSchools.length === 0) {
        const sum = await api<any>("/api/v1/dashboard/summary").catch(() => null);
        if (sum && Array.isArray(sum.schoolList) && sum.schoolList.length > 0) {
          loadedSchools = sum.schoolList;
        }
      }

      if (loadedSchools.length > 0) {
        setSchools(loadedSchools.map((s: any) => ({
          id: s.id,
          name: s.name,
          code: s.code,
          address: s.address,
        })));
      }
      setGlobalEmployees((Array.isArray(empList) ? empList : []).map((e: any) => ({
        id: e.id,
        name: e.name || `${e.firstName || ""} ${e.lastName || ""}`.trim() || "Employee",
        phone: e.phone || "",
        email: e.email || "",
      })));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load school admins.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function openProfile(adm: AdminItem) {
    navigate(`/superadmin/admins/${adm.id}`);
  }

  function openEdit(adm: AdminItem) {
    setEditTarget(adm);
    setEditForm({
      firstName: adm.firstName,
      middleName: adm.middleName || "",
      lastName: adm.lastName,
      phone: adm.phone || "",
      email: adm.email,
      dateOfBirth: adm.dateOfBirth ? adm.dateOfBirth.slice(0, 10) : "",
      nationalId: adm.nationalId || "",
      address: adm.address || "",
      photoUrl: adm.photoUrl || "",
      description: adm.description || "",
      status: adm.status,
      schoolId: adm.currentBranch?.schoolId || "",
    });
  }

  async function handleEditAdmin(e: React.FormEvent) {
    e.preventDefault();
    if (!editTarget) return;
    setError("");
    try {
      await api(`/api/v1/superadmin/admins/${editTarget.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          firstName: editForm.firstName,
          middleName: editForm.middleName || null,
          lastName: editForm.lastName,
          phone: editForm.phone,
          dateOfBirth: editForm.dateOfBirth || null,
          nationalId: editForm.nationalId || null,
          address: editForm.address || null,
          photoUrl: editForm.photoUrl || null,
          description: editForm.description || null,
          status: editForm.status,
          schoolId: editForm.schoolId || null,
        }),
      });
      setMessage(`Admin ${editTarget.publicId} details and branch assignment updated successfully.`);
      setEditTarget(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update admin.");
    }
  }

  async function handleCreateAdmin(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setMessage("");
    try {
      const res = await api<{ id: string; publicId: string; email: string; name: string; hasBranches: boolean }>(
        "/api/v1/superadmin/admins",
        {
          method: "POST",
          body: JSON.stringify({
            firstName: form.firstName,
            middleName: form.middleName || null,
            lastName: form.lastName,
            email: form.email,
            phone: form.phone,
            dateOfBirth: form.dateOfBirth || null,
            nationalId: form.nationalId || null,
            address: form.address || null,
            photoUrl: form.photoUrl || null,
            description: form.description || null,
            schoolId: form.schoolId || null,
            employeeId: form.employeeId || null,
          }),
        }
      );
      setMessage(`School Admin ${res.publicId} created successfully.`);
      setCreateOpen(false);
      setForm({
        firstName: "",
        middleName: "",
        lastName: "",
        email: "",
        phone: "",
        dateOfBirth: "",
        nationalId: "",
        address: "",
        photoUrl: "",
        description: "",
        schoolId: "",
        employeeId: null,
      });
      setCreateMode("NEW");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create school admin.");
    }
  }

  async function handleAssignExisting(e: React.FormEvent) {
    e.preventDefault();
    if (!assignTarget || assignSchoolIds.length === 0) return;
    setError("");
    try {
      const res = await api<{ ok: boolean; setPasswordPath?: string; email?: string }>(
        "/api/v1/superadmin/admins/assign-existing",
        {
          method: "POST",
          body: JSON.stringify({ adminId: assignTarget.id, schoolIds: assignSchoolIds }),
        }
      );
      setMessage(`Admin ${assignTarget.publicId} assigned to ${assignSchoolIds.length} branch(es) successfully.`);
      if (res.setPasswordPath) {
        setInviteLink({
          email: res.email || assignTarget.email,
          url: `${window.location.origin}${res.setPasswordPath}`,
          name: assignTarget.name,
        });
      }
      setAssignTarget(null);
      setAssignSchoolIds([]);
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to assign branch.");
    }
  }

  async function handleAssignChosenAdmin(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedAdminIdForAssign || selectedSchoolIdsForAssign.length === 0) return;
    setError("");
    setAssigningChosenLoading(true);
    try {
      const res = await api<{ ok: boolean; setPasswordPath?: string; email?: string }>(
        "/api/v1/superadmin/admins/assign-existing",
        {
          method: "POST",
          body: JSON.stringify({ adminId: selectedAdminIdForAssign, schoolIds: selectedSchoolIdsForAssign }),
        }
      );
      const chosenAdmin = admins.find((a) => a.id === selectedAdminIdForAssign);
      setMessage(`Admin ${chosenAdmin?.publicId || ""} assigned to ${selectedSchoolIdsForAssign.length} branch(es) successfully.`);
      if (res.setPasswordPath) {
        setInviteLink({
          email: res.email || chosenAdmin?.email || "",
          url: `${window.location.origin}${res.setPasswordPath}`,
          name: chosenAdmin?.name,
        });
      }
      setChooseAdminModalOpen(false);
      setSelectedAdminIdForAssign("");
      setSelectedSchoolIdsForAssign([]);
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to assign school to admin.");
    } finally {
      setAssigningChosenLoading(false);
    }
  }

  async function generateShareLink(adm: AdminItem) {
    setError("");
    setGeneratingLinkAdminId(adm.id);
    try {
      const res = await api<{ setPasswordPath: string; email: string }>(
        `/api/v1/superadmin/admins/${adm.id}/invite-link`,
        { method: "POST" }
      );
      setInviteLink({
        email: res.email || adm.email,
        url: `${window.location.origin}${res.setPasswordPath}`,
        name: adm.name,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to generate link.");
    } finally {
      setGeneratingLinkAdminId("");
    }
  }

  async function handleReplaceAdmin(e: React.FormEvent) {
    e.preventDefault();
    if (!replaceTarget) return;
    setError("");
    try {
      const res = await api<any>(`/api/v1/superadmin/schools/${replaceTarget.schoolId}/admins/replace`, {
        method: "POST",
        body: JSON.stringify({
          formerAdminId: replaceTarget.admin.id,
          closeReason: replaceReason,
          newAdmin: newAdminForm,
        }),
      });
      setMessage(`Successfully replaced admin. New Admin ID: ${res.newAdminPublicId}`);
      setReplaceTarget(null);
      setReplaceReason("");
      setNewAdminForm({ firstName: "", middleName: "", lastName: "", email: "", phone: "" });
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to replace admin.");
    }
  }

  async function handleRemoveBranch(e: React.FormEvent) {
    e.preventDefault();
    if (!removeBranchTarget) return;
    setError("");
    try {
      await api(
        `/api/v1/superadmin/admins/${removeBranchTarget.adminId}/branches/${removeBranchTarget.schoolId}/remove`,
        {
          method: "POST",
          body: JSON.stringify({ reason: removeReason }),
        }
      );
      setMessage(`Branch ${removeBranchTarget.schoolName} assignment removed from Admin ${removeBranchTarget.adminPublicId}.`);
      setRemoveBranchTarget(null);
      setRemoveReason("");
      load();
      if (profileTarget && profileTarget.id === removeBranchTarget.adminId) {
        openProfile(profileTarget);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to remove branch assignment.");
    }
  }

  // Filtered Admins list (Safe from undefined/null properties)
  const filteredAdmins = (admins || []).filter((adm) => {
    if (!adm) return false;
    const q = searchQuery.toLowerCase().trim();
    const nameStr = (adm.name || `${adm.firstName || ""} ${adm.lastName || ""}`).toLowerCase();
    const publicIdStr = (adm.publicId || "").toLowerCase();
    const emailStr = (adm.email || "").toLowerCase();
    const phoneStr = (adm.phone || "").toLowerCase();

    const matchesSearch =
      !q ||
      nameStr.includes(q) ||
      publicIdStr.includes(q) ||
      emailStr.includes(q) ||
      phoneStr.includes(q);

    const branchesList = Array.isArray(adm.branches) ? adm.branches : [];
    const matchesBranch =
      branchFilter === "ALL" ||
      branchesList.some((b) => b && (b.schoolId === branchFilter || (b.schoolName || "").toLowerCase().includes(branchFilter.toLowerCase()))) ||
      (adm.currentBranch && (adm.currentBranch.schoolId === branchFilter || (adm.currentBranch.schoolName || "").toLowerCase().includes(branchFilter.toLowerCase())));

    const matchesStatus =
      statusFilter === "ALL" ||
      (statusFilter === "ACTIVE" && adm.status === "ACTIVE") ||
      (statusFilter === "DISABLED" && adm.status === "DISABLED");

    return matchesSearch && matchesBranch && matchesStatus;
  });

  return (
    <section className="space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/90 bg-white p-4 sm:p-5 shadow-xs">
        <div>
          <div className="flex items-center gap-2">
            <h3 className="text-base sm:text-lg font-bold text-slate-950">School Administrators</h3>
            <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-bold text-emerald-800">
              {(admins || []).length} Admins
            </span>
          </div>
          <p className="mt-0.5 text-xs text-slate-500">
            Manage branch administrators, cross-campus assignments, credentials, and replacements.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setChooseAdminModalOpen(true);
              const firstAdmin = (admins || []).length > 0 ? admins[0].id : "";
              setSelectedAdminIdForAssign(firstAdmin);
              setSelectedSchoolIdsForAssign([]);
            }}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 px-3.5 py-2 text-xs font-semibold text-slate-700 shadow-2xs transition cursor-pointer"
          >
            <Building2 className="h-4 w-4 text-blue-600" />
            <span>Assign School Admin</span>
          </button>
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white shadow-xs hover:bg-blue-500 transition cursor-pointer"
          >
            <UserPlus className="h-4 w-4" />
            <span>New School Admin</span>
          </button>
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

      {/* KPI METRIC CARDS FOR SCHOOL ADMINS */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3">
        <div className="rounded-2xl border border-slate-200/90 bg-white p-3.5 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Total Admins</span>
            <div className="grid h-7 w-7 place-items-center rounded-lg bg-blue-50 text-blue-600">
              <Users className="h-3.5 w-3.5" />
            </div>
          </div>
          <p className="mt-1.5 text-xl font-black text-slate-900">{(admins || []).length}</p>
          <p className="mt-0.5 text-[11px] text-slate-500 font-medium">Registered administrators</p>
        </div>

        <div className="rounded-2xl border border-slate-200/90 bg-white p-3.5 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-700">Assigned Admins</span>
            <div className="grid h-7 w-7 place-items-center rounded-lg bg-emerald-50 text-emerald-600">
              <ShieldCheck className="h-3.5 w-3.5" />
            </div>
          </div>
          <p className="mt-1.5 text-xl font-black text-slate-900">
            {(admins || []).filter((a) => Boolean(a?.currentBranch)).length}
          </p>
          <p className="mt-0.5 text-[11px] text-emerald-600 font-medium">Strict 1:1 Branch assignment</p>
        </div>

        <div className="rounded-2xl border border-slate-200/90 bg-white p-3.5 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-amber-700">Unassigned Admins</span>
            <div className="grid h-7 w-7 place-items-center rounded-lg bg-amber-50 text-amber-600">
              <AlertCircle className="h-3.5 w-3.5" />
            </div>
          </div>
          <p className="mt-1.5 text-xl font-black text-slate-900">
            {(admins || []).filter((a) => !a?.currentBranch).length}
          </p>
          <p className="mt-0.5 text-[11px] text-amber-600 font-medium">Eligible awaiting branch</p>
        </div>

        <div className="rounded-2xl border border-slate-200/90 bg-white p-3.5 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-blue-700">Invite Pending</span>
            <div className="grid h-7 w-7 place-items-center rounded-lg bg-blue-50 text-blue-600">
              <KeyRound className="h-3.5 w-3.5" />
            </div>
          </div>
          <p className="mt-1.5 text-xl font-black text-slate-900">
            {(admins || []).filter((a) => a?.lifecycleStatus === "INVITATION_PENDING" || a?.userStatus === "INVITED").length}
          </p>
          <p className="mt-0.5 text-[11px] text-blue-600 font-medium">Password setup link pending</p>
        </div>
      </div>

      {/* SEARCH AND FILTER BAR */}
      <div className="flex flex-col sm:flex-row items-center gap-2.5 rounded-2xl border border-slate-200 bg-white p-2.5 sm:p-3 shadow-2xs">
        <div className="relative flex-1 w-full">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search administrators by name, ID, email, or phone..."
            className="w-full rounded-xl border border-slate-200 bg-slate-50/70 py-1.5 pl-9 pr-8 text-xs text-slate-900 outline-none focus:border-blue-500 focus:bg-white transition"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery("")}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto">
          {/* Branch Filter */}
          <div className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50/70 px-2.5 py-1.5 text-xs text-slate-700">
            <Building2 className="h-3.5 w-3.5 text-slate-400" />
            <select
              value={branchFilter}
              onChange={(e) => setBranchFilter(e.target.value)}
              className="bg-transparent font-medium text-slate-800 outline-none cursor-pointer"
            >
              <option value="ALL">All Branches ({schools.length})</option>
              {schools.map((sc) => (
                <option key={sc.id} value={sc.id}>
                  {sc.name}
                </option>
              ))}
            </select>
          </div>

          {/* Status Filter */}
          <div className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50/70 px-2.5 py-1.5 text-xs text-slate-700">
            <Filter className="h-3.5 w-3.5 text-slate-400" />
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as any)}
              className="bg-transparent font-medium text-slate-800 outline-none cursor-pointer"
            >
              <option value="ALL">All Status</option>
              <option value="ACTIVE">Active Only</option>
              <option value="DISABLED">Disabled Only</option>
            </select>
          </div>
        </div>
      </div>

      {/* Admins Table */}
      <div className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-100 bg-slate-50/80 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
              <tr>
                <th className="py-2 px-3 whitespace-nowrap w-[95px]">Admin ID</th>
                <th className="py-2 px-3 whitespace-nowrap">Admin Identity</th>
                <th className="py-2 px-3 whitespace-nowrap">Login Email</th>
                <th className="py-2 px-3 whitespace-nowrap">Branch Assignments</th>
                <th className="py-2 px-3 whitespace-nowrap w-[80px]">Status</th>
                <th className="py-2 px-3 text-right whitespace-nowrap w-[170px]">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-xs text-slate-500">
                    <div className="inline-flex items-center gap-2">
                      <div className="h-4 w-4 animate-spin rounded-full border-2 border-blue-600 border-t-transparent" />
                      <span>Loading school admins...</span>
                    </div>
                  </td>
                </tr>
              ) : filteredAdmins.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-xs text-slate-500">
                    <div className="mx-auto grid h-9 w-9 place-items-center rounded-xl bg-slate-100 text-slate-400 mb-1.5">
                      <Users className="h-4 w-4" />
                    </div>
                    <p className="font-semibold text-slate-700">
                      {searchQuery || branchFilter !== "ALL" || statusFilter !== "ALL"
                        ? "No school admins match your filter criteria."
                        : "No School Admins registered."}
                    </p>
                  </td>
                </tr>
              ) : (
                filteredAdmins.map((adm) => {
                  const initials = adm.name
                    .split(" ")
                    .filter(Boolean)
                    .map((p) => p[0])
                    .slice(0, 2)
                    .join("")
                    .toUpperCase() || "AD";

                  return (
                    <tr key={adm.id} className="hover:bg-slate-50/70 transition">
                      <td className="py-2 px-3">
                        <button
                          type="button"
                          onClick={() => openProfile(adm)}
                          className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 font-mono text-[11px] font-bold text-emerald-800 hover:bg-emerald-100 transition cursor-pointer"
                          title="View full admin profile & audit history"
                        >
                          <Shield className="h-3 w-3 text-emerald-600" />
                          <span>{adm.publicId}</span>
                        </button>
                      </td>
                      <td className="py-2 px-3">
                        <div className="flex items-center gap-2">
                          <AdminAvatar
                            photoUrl={adm.photoUrl}
                            name={adm.name}
                            size="sm"
                            className="h-7 w-7 rounded-lg shrink-0 cursor-pointer shadow-2xs hover:opacity-90"
                            onClick={() => setViewingImage({ url: adm.photoUrl || null, title: adm.name, subtitle: adm.publicId })}
                          />
                          <div className="min-w-0">
                            <button
                              type="button"
                              onClick={() => openProfile(adm)}
                              className="font-bold text-slate-900 hover:text-blue-600 transition text-left text-xs cursor-pointer block leading-tight truncate"
                            >
                              {adm.name}
                            </button>
                            {adm.phone && (
                              <div className="flex items-center gap-1 text-[10px] text-slate-500 mt-0.5">
                                <Phone className="h-2.5 w-2.5 text-slate-400" />
                                <span>{adm.phone}</span>
                              </div>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="py-2 px-3">
                        <div className="flex items-center gap-1 text-xs text-slate-600 font-mono">
                          <Mail className="h-3 w-3 text-slate-400 shrink-0" />
                          <span className="truncate max-w-[160px]" title={adm.email}>{adm.email}</span>
                        </div>
                      </td>
                      <td className="py-2 px-3">
                        {adm.currentBranch ? (
                          <div className="flex items-center gap-1.5">
                            <span className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50/70 px-2.5 py-1 text-xs font-semibold text-blue-900 shadow-2xs">
                              <Building2 className="h-3.5 w-3.5 text-blue-600 shrink-0" />
                              <span>{adm.currentBranch.schoolName}</span>
                              {adm.currentBranch.schoolPublicId && (
                                <span className="font-mono text-[10px] text-blue-700 bg-white px-1.5 py-0.5 rounded border border-blue-200">
                                  {adm.currentBranch.schoolPublicId}
                                </span>
                              )}
                            </span>
                            <button
                              type="button"
                              onClick={() => openEdit(adm)}
                              className="text-slate-500 hover:text-blue-600 px-2 py-0.5 rounded-md hover:bg-slate-100 transition text-[11px] font-semibold border border-slate-200 cursor-pointer"
                              title="Change or reassign branch"
                            >
                              Change
                            </button>
                          </div>
                        ) : (
                          <div className="flex items-center gap-2">
                            <span className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-50 px-2.5 py-0.5 text-xs font-bold text-amber-800">
                              <AlertCircle className="h-3 w-3 text-amber-600 shrink-0" />
                              <span>Unassigned</span>
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                setAssignTarget(adm);
                                setAssignSchoolIds([]);
                              }}
                              className="inline-flex items-center gap-1 rounded-lg bg-blue-600 hover:bg-blue-500 px-2.5 py-1 text-xs font-bold text-white shadow-xs transition cursor-pointer"
                              title="Assign to a school branch now"
                            >
                              <Building2 className="h-3 w-3" />
                              <span>Assign Branch</span>
                            </button>
                          </div>
                        )}
                      </td>
                      <td className="py-2 px-3">
                        {adm.status === "ACTIVE" ? (
                          <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                            <span>Active</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-600">
                            <span className="h-1.5 w-1.5 rounded-full bg-slate-400" />
                            <span>Disabled</span>
                          </span>
                        )}
                      </td>
                      <td className="py-2 px-3 text-right whitespace-nowrap">
                        <div className="flex items-center justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => generateShareLink(adm)}
                            disabled={generatingLinkAdminId === adm.id}
                            className="inline-flex items-center gap-1 rounded-md border border-blue-200 bg-blue-50/70 hover:bg-blue-100/80 px-2 py-1 text-[11px] font-semibold text-blue-700 shadow-2xs transition cursor-pointer"
                            title="Generate shareable password/invite link to send on WhatsApp or copy"
                          >
                            <LinkIcon className="h-3 w-3 text-blue-600" />
                            <span>{generatingLinkAdminId === adm.id ? "..." : "Share"}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => openProfile(adm)}
                            className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white hover:bg-slate-50 px-2 py-1 text-[11px] font-semibold text-slate-700 shadow-2xs transition cursor-pointer"
                            title="View profile & audit history"
                          >
                            <Eye className="h-3 w-3 text-slate-500" />
                            <span>Profile</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => openEdit(adm)}
                            className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white hover:bg-slate-50 px-2 py-1 text-[11px] font-semibold text-slate-700 shadow-2xs transition cursor-pointer"
                            title="Edit admin details"
                          >
                            <Pencil className="h-3 w-3 text-slate-500" />
                            <span>Edit</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* CREATE ADMIN MODAL (STEP 1: CREATE ACCOUNT) */}
      {createOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4 backdrop-blur-xs">
          <div className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <div className="flex items-center gap-2">
                  <span className="rounded-full bg-blue-100 px-2 py-0.5 text-[10px] font-bold text-blue-700 uppercase tracking-wider">
                    Step 1 of 2
                  </span>
                  <h4 className="text-base font-bold text-slate-950">Create School Admin Account</h4>
                </div>
                <p className="text-xs text-slate-500 mt-1">
                  Creates the administrator login account and unique identity.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 transition cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleCreateAdmin} className="mt-4 space-y-3 text-xs">
              {/* Mode Toggle: New Person vs Link Existing Employee */}
              <div className="flex items-center rounded-xl bg-slate-100 p-1 border border-slate-200/80">
                <button
                  type="button"
                  onClick={() => {
                    setCreateMode("NEW");
                    setForm({ ...form, employeeId: null });
                  }}
                  className={`flex-1 rounded-lg py-1.5 text-xs font-semibold transition cursor-pointer ${createMode === "NEW"
                    ? "bg-white text-blue-600 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                    }`}
                >
                  Create New Person
                </button>
                <button
                  type="button"
                  onClick={() => setCreateMode("EXISTING_EMPLOYEE")}
                  className={`flex-1 rounded-lg py-1.5 text-xs font-semibold transition cursor-pointer ${createMode === "EXISTING_EMPLOYEE"
                    ? "bg-white text-blue-600 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                    }`}
                >
                  Link to Global Employee ({globalEmployees.length})
                </button>
              </div>

              {createMode === "EXISTING_EMPLOYEE" && (
                <div className="rounded-xl border border-blue-200 bg-blue-50/70 p-3 space-y-1.5">
                  <label className="block">
                    <span className="font-semibold text-blue-900">Select Existing Person / Employee *</span>
                    <select
                      value={form.employeeId || ""}
                      onChange={(e) => {
                        const empId = e.target.value;
                        const emp = globalEmployees.find((x) => x.id === empId);
                        if (emp) {
                          const nameParts = emp.name.trim().split(/\s+/);
                          const first = nameParts[0] || "";
                          const last = nameParts.slice(1).join(" ") || "Employee";
                          setForm({
                            ...form,
                            employeeId: emp.id,
                            firstName: first,
                            lastName: last,
                            phone: emp.phone || form.phone,
                          });
                        } else {
                          setForm({ ...form, employeeId: null });
                        }
                      }}
                      required
                      className="mt-1 w-full rounded-xl border border-blue-200 bg-white px-3 py-2 text-xs font-medium text-slate-800 outline-none focus:border-blue-500 cursor-pointer"
                    >
                      <option value="">-- Choose verified employee profile --</option>
                      {globalEmployees.map((emp) => (
                        <option key={emp.id} value={emp.id}>
                          {emp.name} ({emp.phone || "No phone"})
                        </option>
                      ))}
                    </select>
                  </label>
                  {form.employeeId && (
                    <p className="text-[11px] text-blue-700">
                      ✓ Linked to verified profile. An independent School Admin job identity and dedicated login credentials will be created.
                    </p>
                  )}
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <span className="font-semibold text-slate-700">First Name *</span>
                  <input
                    value={form.firstName}
                    onChange={(e) => setForm({ ...form, firstName: e.target.value })}
                    required
                    placeholder="e.g. Maxamed"
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-blue-500"
                  />
                </label>
                <label className="block">
                  <span className="font-semibold text-slate-700">Middle Name</span>
                  <input
                    value={form.middleName}
                    onChange={(e) => setForm({ ...form, middleName: e.target.value })}
                    placeholder="e.g. Cali"
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-blue-500"
                  />
                </label>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <span className="font-semibold text-slate-700">Last Name *</span>
                  <input
                    value={form.lastName}
                    onChange={(e) => setForm({ ...form, lastName: e.target.value })}
                    required
                    placeholder="e.g. Warsame"
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-blue-500"
                  />
                </label>
                <label className="block">
                  <span className="font-semibold text-slate-700">Phone *</span>
                  <input
                    value={form.phone}
                    onChange={(e) => setForm({ ...form, phone: e.target.value })}
                    required
                    placeholder="+252 61..."
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-blue-500"
                  />
                </label>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <span className="font-semibold text-slate-700">Date of Birth (optional)</span>
                  <input
                    type="date"
                    value={form.dateOfBirth}
                    onChange={(e) => setForm({ ...form, dateOfBirth: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-blue-500"
                  />
                </label>
                <label className="block">
                  <span className="font-semibold text-slate-700">NIRA / National ID (optional)</span>
                  <input
                    value={form.nationalId}
                    onChange={(e) => setForm({ ...form, nationalId: e.target.value })}
                    placeholder="e.g. NIRA-123456"
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-blue-500"
                  />
                </label>
              </div>

              <label className="block">
                <span className="font-semibold text-slate-700">Separate Admin Login Email *</span>
                <input
                  type="email"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  required
                  placeholder="admin.name@school.com"
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-blue-500 font-mono"
                />
              </label>

              {/* Real Profile Photo Upload Banner */}
              <div className="flex items-center gap-3.5 rounded-2xl border border-blue-100 bg-blue-50/40 p-3">
                <div
                  onClick={() => {
                    if (form.photoUrl) {
                      setViewingImage({
                        url: form.photoUrl,
                        title: `${form.firstName} ${form.lastName}`.trim() || "Admin Photo",
                        subtitle: form.email,
                      });
                    }
                  }}
                  className={`relative grid h-14 w-14 shrink-0 place-items-center rounded-2xl border-2 overflow-hidden shadow-2xs ${form.photoUrl
                    ? "border-blue-400 cursor-pointer hover:opacity-90"
                    : "border-dashed border-blue-200 bg-white"
                    }`}
                  title={form.photoUrl ? "Click to view full photo" : "No photo uploaded"}
                >
                  {form.photoUrl ? (
                    <img src={form.photoUrl} alt="Admin preview" className="h-full w-full object-cover" />
                  ) : (
                    <Camera className="h-5 w-5 text-blue-400" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <span className="block text-xs font-bold text-slate-800">Profile Photo (Optional)</span>
                  <span className="block text-[11px] text-slate-500 mt-0.5">Real picture file (JPG, PNG, WebP)</span>
                  <div className="mt-1.5 flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => photoFileInputRef.current?.click()}
                      disabled={uploadingPhoto}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3 py-1 text-xs font-semibold text-white shadow-2xs hover:bg-blue-500 disabled:opacity-50 cursor-pointer"
                    >
                      <Upload className="h-3 w-3" />
                      <span>{uploadingPhoto ? "Uploading..." : form.photoUrl ? "Change Photo" : "Upload Photo"}</span>
                    </button>
                    {form.photoUrl && (
                      <button
                        type="button"
                        onClick={() => setForm((prev) => ({ ...prev, photoUrl: "" }))}
                        className="rounded-xl border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-rose-600 hover:bg-rose-50 cursor-pointer"
                      >
                        Remove
                      </button>
                    )}
                    <input
                      ref={photoFileInputRef}
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      className="hidden"
                      onChange={handleAdminPhotoUpload}
                    />
                  </div>
                </div>
              </div>

              <label className="block">
                <span className="font-semibold text-slate-700">Administrative Notes / Bio (Description - optional)</span>
                <textarea
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  rows={2}
                  placeholder="Official appointment bio, educational background, or notes..."
                  className="mt-1 w-full rounded-xl border border-slate-200 p-2.5 text-xs outline-none focus:border-blue-500"
                />
              </label>

              {/* Branch Assignment */}
              <label className="block">
                <span className="font-semibold text-slate-700">Assign Branch (Optional)</span>
                <select
                  value={form.schoolId}
                  onChange={(e) => setForm({ ...form, schoolId: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-semibold text-slate-800 outline-none focus:border-blue-500 cursor-pointer"
                >
                  <option value="">Assign later (Optional)</option>
                  {schools
                    .filter((sc) => !admins.some((a) => a.currentBranch?.schoolId === sc.id))
                    .map((sc) => (
                      <option key={sc.id} value={sc.id}>
                        {sc.name}
                      </option>
                    ))}
                </select>
              </label>

              <div className="flex items-center justify-end gap-2 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  className="rounded-xl border border-slate-200 px-4 py-2 font-semibold text-slate-600 hover:bg-slate-50 transition cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={!form.firstName || !form.lastName || !form.email || !form.phone}
                  className="rounded-xl bg-blue-600 px-4 py-2 font-semibold text-white hover:bg-blue-500 disabled:opacity-50 transition cursor-pointer"
                >
                  Create School Admin
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ASSIGN SCHOOL ADMIN (STRICT 1:1 RULE) */}
      {chooseAdminModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4 backdrop-blur-xs">
          <div className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <div className="flex items-center gap-2">
                  <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800 uppercase tracking-wider">
                    Strict 1:1 Rule
                  </span>
                  <h4 className="text-base font-bold text-slate-950">Assign School Admin to Branch</h4>
                </div>
                <p className="text-xs text-slate-500 mt-1">
                  One School Admin can manage only ONE branch at a time. Select an unassigned admin and an available branch.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setChooseAdminModalOpen(false);
                  setSelectedAdminIdForAssign("");
                  setSelectedSchoolIdsForAssign([]);
                }}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 transition cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleAssignChosenAdmin} className="mt-4 space-y-4 text-xs">
              {(() => {
                const unassignedAdmins = admins.filter((a) => !a.currentBranch);
                const availableSchools = schools.filter(
                  (sc) => !admins.some((a) => a.currentBranch?.schoolId === sc.id)
                );

                if (unassignedAdmins.length === 0) {
                  return (
                    <div className="rounded-2xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-900 space-y-2">
                      <div className="flex items-center gap-2 font-bold text-amber-950 text-sm">
                        <AlertCircle className="h-4 w-4 text-amber-600 shrink-0" />
                        <span>All School Admins Are Already Assigned</span>
                      </div>
                      <p className="text-slate-600 leading-relaxed">
                        Every registered administrator is currently managing a branch. Register a new administrator to assign to an available branch.
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          setChooseAdminModalOpen(false);
                          setCreateOpen(true);
                        }}
                        className="mt-1 inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3 py-1.5 font-bold text-white hover:bg-blue-500 transition cursor-pointer"
                      >
                        <UserPlus className="h-3.5 w-3.5" />
                        <span>Register New Admin</span>
                      </button>
                    </div>
                  );
                }

                const chosenAdmin = unassignedAdmins.find((a) => a.id === selectedAdminIdForAssign) || unassignedAdmins[0];

                return (
                  <div className="space-y-4">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                        Select Unassigned Admin ({unassignedAdmins.length} Eligible) *
                      </label>
                      <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                        {unassignedAdmins.map((adm) => {
                          const isSelected = (selectedAdminIdForAssign || unassignedAdmins[0]?.id) === adm.id;
                          return (
                            <div
                              key={adm.id}
                              onClick={() => {
                                setSelectedAdminIdForAssign(adm.id);
                                setSelectedSchoolIdsForAssign([]);
                              }}
                              className={`flex items-center justify-between p-2.5 rounded-2xl border transition-all cursor-pointer ${isSelected
                                ? "border-blue-500 bg-blue-50/70 shadow-xs ring-1 ring-blue-500/20"
                                : "border-slate-200/80 bg-white hover:bg-slate-50"
                                }`}
                            >
                              <div className="flex items-center gap-3 min-w-0">
                                <AdminAvatar
                                  photoUrl={adm.photoUrl}
                                  name={adm.name}
                                  size="sm"
                                  className="shrink-0"
                                  onClick={() => setViewingImage({ url: adm.photoUrl || null, title: adm.name, subtitle: adm.publicId })}
                                />
                                <div className="min-w-0">
                                  <p className="text-xs font-bold text-slate-900 truncate">{adm.name}</p>
                                  <p className="text-[11px] text-slate-500 font-mono truncate">{adm.publicId} • {adm.phone || adm.email}</p>
                                </div>
                              </div>
                              <span className="shrink-0 rounded-full bg-amber-50 border border-amber-200/70 px-2 py-0.5 text-[10px] font-bold text-amber-700">
                                Unassigned
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    {availableSchools.length === 0 ? (
                      <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-900 space-y-1.5">
                        <div className="flex items-center gap-2 font-bold text-amber-950 text-sm">
                          <AlertCircle className="h-4 w-4 text-amber-600 shrink-0" />
                          <span>No Available School Branches</span>
                        </div>
                        <p className="text-slate-600 leading-relaxed">
                          All school branches in the organization already have an active administrator.
                        </p>
                      </div>
                    ) : (
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                          Select Available Branch (Strict 1:1) *
                        </label>
                        <div className="max-h-52 overflow-y-auto rounded-xl border border-slate-200 p-2 space-y-1.5 bg-slate-50/50">
                          {availableSchools.map((sc) => {
                            const checked = selectedSchoolIdsForAssign.includes(sc.id);
                            return (
                              <label
                                key={sc.id}
                                className={`flex items-center gap-2.5 p-2 rounded-xl border text-xs cursor-pointer transition ${checked
                                  ? "bg-blue-50/70 border-blue-300 text-blue-900 shadow-2xs"
                                  : "bg-white border-slate-200 text-slate-700 hover:bg-slate-50"
                                  }`}
                              >
                                <input
                                  type="radio"
                                  name="assignBranchRadio"
                                  checked={checked}
                                  onChange={() => setSelectedSchoolIdsForAssign([sc.id])}
                                  className="h-4 w-4 text-blue-600"
                                />
                                <Building2 className="h-4 w-4 text-slate-400 shrink-0" />
                                <div className="flex-1 min-w-0">
                                  <div className="flex items-center gap-1.5">
                                    <span className="font-semibold text-slate-900">{sc.name}</span>
                                    {sc.code && (
                                      <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-mono text-slate-600">
                                        {sc.code}
                                      </span>
                                    )}
                                  </div>
                                  {sc.address && (
                                    <p className="text-[11px] text-slate-500 truncate">{sc.address}</p>
                                  )}
                                </div>
                                <span className="ml-auto text-[10px] font-bold text-emerald-700 uppercase">
                                  Available
                                </span>
                              </label>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })()}

              <div className="flex items-center justify-end gap-2 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={() => {
                    setChooseAdminModalOpen(false);
                    setSelectedAdminIdForAssign("");
                    setSelectedSchoolIdsForAssign([]);
                  }}
                  className="rounded-xl border border-slate-200 px-4 py-2 font-semibold text-slate-600 hover:bg-slate-50 transition cursor-pointer"
                >
                  Cancel
                </button>
                {(() => {
                  const unassigned = admins.filter((a) => !a.currentBranch);
                  const effectiveAdminId = selectedAdminIdForAssign || unassigned[0]?.id;
                  const chosenAdmin = unassigned.find((a) => a.id === effectiveAdminId);
                  const availableSchools = chosenAdmin
                    ? schools.filter((sc) => !admins.some((a) => a.currentBranch?.schoolId === sc.id))
                    : [];
                  const isEligible = Boolean(chosenAdmin && availableSchools.length > 0);

                  return (
                    <button
                      type="submit"
                      disabled={
                        !isEligible ||
                        selectedSchoolIdsForAssign.length === 0 ||
                        assigningChosenLoading
                      }
                      className="rounded-xl bg-blue-600 px-4 py-2 font-semibold text-white hover:bg-blue-500 disabled:opacity-50 transition cursor-pointer"
                    >
                      {assigningChosenLoading
                        ? "Assigning..."
                        : !isEligible
                          ? "No Branch Available"
                          : "Assign Admin to Branch"}
                    </button>
                  );
                })()}
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ASSIGN BRANCH FOR A SPECIFIC UNASSIGNED ADMIN (STRICT 1:1) */}
      {assignTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4 backdrop-blur-xs">
          <div className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <div className="flex items-center gap-2">
                  <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800 uppercase tracking-wider">
                    Strict 1:1 Rule
                  </span>
                  <h4 className="text-base font-bold text-slate-950">
                    Assign Branch to {assignTarget.name}
                  </h4>
                </div>
                <p className="text-xs text-slate-500 mt-1">
                  Admin: <span className="font-semibold text-slate-800">{assignTarget.name}</span> ({assignTarget.publicId}) · <span className="font-mono text-slate-600">{assignTarget.email}</span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setAssignTarget(null);
                  setAssignSchoolIds([]);
                }}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 transition cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleAssignExisting} className="mt-4 space-y-3 text-xs">
              {(() => {
                const availableBranches = schools.filter(
                  (sc) => !admins.some((a) => a.currentBranch?.schoolId === sc.id)
                );
                if (schools.length > 0 && availableBranches.length === 0) {
                  return (
                    <div className="rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-xs text-amber-900 space-y-1">
                      <div className="flex items-center gap-1.5 font-bold text-amber-950">
                        <AlertCircle className="h-4 w-4 text-amber-600 shrink-0" />
                        <span>All Branches Assigned</span>
                      </div>
                      <p className="text-slate-600 leading-relaxed">
                        All branches in the organization already have active School Admins assigned.
                      </p>
                    </div>
                  );
                }
                return null;
              })()}

              <div>
                <span className="font-semibold text-slate-700 block mb-1.5">
                  Select ONE Available Branch (Strict 1:1 Rule):
                </span>
                <div className="max-h-52 overflow-y-auto rounded-xl border border-slate-200 p-2 space-y-1.5 bg-slate-50/50">
                  {schools.length === 0 ? (
                    <div className="p-4 text-center">
                      <Loader2 className="h-4 w-4 animate-spin text-blue-500 mx-auto mb-1" />
                      <p className="text-slate-500 text-xs font-medium">Loading branches...</p>
                    </div>
                  ) : (
                    schools.map((sc) => {
                      const alreadyHasAdmin = admins.some(
                        (a) => a.id !== assignTarget.id && a.currentBranch?.schoolId === sc.id
                      );
                      const isChecked = assignSchoolIds.includes(sc.id);
                      return (
                        <label
                          key={sc.id}
                          className={`flex items-center gap-2.5 p-2 rounded-xl border text-xs cursor-pointer transition ${alreadyHasAdmin
                            ? "bg-slate-100/70 border-slate-200 text-slate-400 cursor-not-allowed"
                            : isChecked
                              ? "bg-blue-50/70 border-blue-300 text-blue-900 shadow-2xs"
                              : "bg-white border-slate-200 text-slate-700 hover:bg-slate-50"
                            }`}
                        >
                          <input
                            type="radio"
                            name="assignBranchTargetRadio"
                            disabled={alreadyHasAdmin}
                            checked={isChecked}
                            onChange={() => {
                              if (!alreadyHasAdmin) setAssignSchoolIds([sc.id]);
                            }}
                            className="h-4 w-4 text-blue-600"
                          />
                          <Building2 className="h-4 w-4 text-slate-400 shrink-0" />
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="font-semibold text-slate-900">{sc.name}</span>
                              {sc.code && (
                                <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-mono text-slate-600">
                                  {sc.code}
                                </span>
                              )}
                            </div>
                            {sc.address && (
                              <p className="text-[11px] text-slate-500 truncate">{sc.address}</p>
                            )}
                          </div>
                          {alreadyHasAdmin ? (
                            <span className="ml-auto text-[10px] font-bold text-slate-400 uppercase">
                              Branch Occupied
                            </span>
                          ) : (
                            <span className="ml-auto text-[10px] font-bold text-emerald-700 uppercase">
                              Available
                            </span>
                          )}
                        </label>
                      );
                    })
                  )}
                </div>
              </div>

              <div className="flex items-center justify-between border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={() => {
                    setAssignTarget(null);
                    setAssignSchoolIds([]);
                  }}
                  className="text-xs font-semibold text-slate-500 hover:text-slate-700 cursor-pointer underline"
                >
                  Skip for now
                </button>
                <button
                  type="submit"
                  disabled={assignSchoolIds.length === 0}
                  className="rounded-xl bg-blue-600 px-4 py-2 font-semibold text-white hover:bg-blue-500 disabled:opacity-50 transition cursor-pointer"
                >
                  Confirm Branch Assignment
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* REPLACE ADMIN WORKFLOW MODAL */}
      {replaceTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4 backdrop-blur-xs">
          <div className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h4 className="text-base font-bold text-slate-950">Replace Admin at {replaceTarget.schoolName}</h4>
                <p className="text-xs text-amber-700 font-medium mt-0.5">
                  Former Admin: {replaceTarget.admin.name} ({replaceTarget.admin.publicId})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setReplaceTarget(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 transition"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleReplaceAdmin} className="mt-4 space-y-3.5 text-xs">
              <label className="block">
                <span className="font-semibold text-slate-700">Reason for Closing Former Admin's Term *</span>
                <textarea
                  value={replaceReason}
                  onChange={(e) => setReplaceReason(e.target.value)}
                  required
                  rows={2}
                  placeholder="e.g. End of administrative tenure, reassignment..."
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none"
                />
              </label>

              <div className="border-t border-slate-100 pt-3">
                <span className="font-bold text-slate-900 block mb-2">New Replacement Admin Details</span>
                <div className="grid grid-cols-2 gap-3">
                  <label className="block">
                    <span className="font-semibold text-slate-700">First Name *</span>
                    <input
                      value={newAdminForm.firstName}
                      onChange={(e) => setNewAdminForm({ ...newAdminForm, firstName: e.target.value })}
                      required
                      className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none"
                    />
                  </label>
                  <label className="block">
                    <span className="font-semibold text-slate-700">Middle Name</span>
                    <input
                      value={newAdminForm.middleName}
                      onChange={(e) => setNewAdminForm({ ...newAdminForm, middleName: e.target.value })}
                      className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none"
                    />
                  </label>
                </div>
                <div className="grid grid-cols-2 gap-3 mt-2">
                  <label className="block">
                    <span className="font-semibold text-slate-700">Last Name *</span>
                    <input
                      value={newAdminForm.lastName}
                      onChange={(e) => setNewAdminForm({ ...newAdminForm, lastName: e.target.value })}
                      required
                      className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none"
                    />
                  </label>
                  <label className="block">
                    <span className="font-semibold text-slate-700">Phone *</span>
                    <input
                      value={newAdminForm.phone}
                      onChange={(e) => setNewAdminForm({ ...newAdminForm, phone: e.target.value })}
                      required
                      className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none"
                    />
                  </label>
                </div>
                <label className="block mt-2">
                  <span className="font-semibold text-slate-700">New Admin Email *</span>
                  <input
                    type="email"
                    value={newAdminForm.email}
                    onChange={(e) => setNewAdminForm({ ...newAdminForm, email: e.target.value })}
                    required
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none font-mono"
                  />
                </label>
              </div>

              <div className="flex items-center justify-end gap-2 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={() => setReplaceTarget(null)}
                  className="rounded-xl border border-slate-200 px-4 py-2 font-semibold text-slate-600 hover:bg-slate-50 transition cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-xl bg-amber-600 px-4 py-2 font-semibold text-white hover:bg-amber-500 transition cursor-pointer"
                >
                  Confirm Replacement
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* REMOVE BRANCH ASSIGNMENT MODAL */}
      {removeBranchTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4 backdrop-blur-xs">
          <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
            <h4 className="text-base font-bold text-slate-950">Remove Branch Assignment</h4>
            <p className="text-xs text-slate-600 mt-1">
              Remove <span className="font-bold text-slate-900">{removeBranchTarget.schoolName}</span> from Admin{" "}
              <span className="font-bold text-slate-900">{removeBranchTarget.adminPublicId}</span>?
            </p>
            <form onSubmit={handleRemoveBranch} className="mt-4 space-y-3 text-xs">
              <label className="block">
                <span className="font-semibold text-slate-700">Reason (Optional)</span>
                <input
                  type="text"
                  value={removeReason}
                  onChange={(e) => setRemoveReason(e.target.value)}
                  placeholder="e.g. Branch administrative restructuring"
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none"
                />
              </label>
              <div className="flex items-center justify-end gap-2 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={() => setRemoveBranchTarget(null)}
                  className="rounded-xl border border-slate-200 px-4 py-2 font-semibold text-slate-600 hover:bg-slate-50 transition cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-xl bg-rose-600 px-4 py-2 font-semibold text-white hover:bg-rose-500 transition cursor-pointer"
                >
                  Remove Branch
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* EDIT ADMIN DETAILS MODAL */}
      {editTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4 backdrop-blur-xs">
          <div className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h4 className="text-base font-bold text-slate-950">Edit Admin: {editTarget.publicId}</h4>
                <p className="text-xs text-slate-500 mt-0.5">
                  Update personal details, identification, login status, and branch assignment.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditTarget(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 transition"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleEditAdmin} className="mt-4 space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <span className="font-semibold text-slate-700">First Name *</span>
                  <input
                    type="text"
                    value={editForm.firstName}
                    onChange={(e) => setEditForm({ ...editForm, firstName: e.target.value })}
                    required
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-blue-500"
                  />
                </label>
                <label className="block">
                  <span className="font-semibold text-slate-700">Middle Name</span>
                  <input
                    type="text"
                    value={editForm.middleName}
                    onChange={(e) => setEditForm({ ...editForm, middleName: e.target.value })}
                    placeholder="Optional"
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-blue-500"
                  />
                </label>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <span className="font-semibold text-slate-700">Last Name *</span>
                  <input
                    type="text"
                    value={editForm.lastName}
                    onChange={(e) => setEditForm({ ...editForm, lastName: e.target.value })}
                    required
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-blue-500"
                  />
                </label>
                <label className="block">
                  <span className="font-semibold text-slate-700">Phone *</span>
                  <input
                    type="text"
                    value={editForm.phone}
                    onChange={(e) => setEditForm({ ...editForm, phone: e.target.value })}
                    required
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-blue-500"
                  />
                </label>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <span className="font-semibold text-slate-700">Date of Birth (optional)</span>
                  <input
                    type="date"
                    value={editForm.dateOfBirth}
                    onChange={(e) => setEditForm({ ...editForm, dateOfBirth: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-blue-500"
                  />
                </label>
                <label className="block">
                  <span className="font-semibold text-slate-700">NIRA / National ID (optional)</span>
                  <input
                    type="text"
                    value={editForm.nationalId}
                    onChange={(e) => setEditForm({ ...editForm, nationalId: e.target.value })}
                    placeholder="e.g. NIRA-123456"
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-blue-500"
                  />
                </label>
              </div>

              <label className="block">
                <span className="font-semibold text-slate-700">Profile Image URL (optional)</span>
                <input
                  type="url"
                  value={editForm.photoUrl}
                  onChange={(e) => setEditForm({ ...editForm, photoUrl: e.target.value })}
                  placeholder="https://... or leave blank"
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-blue-500"
                />
              </label>

              <label className="block">
                <span className="font-semibold text-slate-700">Administrative Notes / Bio (Description - optional)</span>
                <textarea
                  value={editForm.description}
                  onChange={(e) => setEditForm({ ...editForm, description: e.target.value })}
                  rows={2}
                  placeholder="Official appointment bio, educational background, or notes..."
                  className="mt-1 w-full rounded-xl border border-slate-200 p-2.5 text-xs outline-none focus:border-blue-500"
                />
              </label>

              {/* Strict 1:1 Branch Assignment */}
              <label className="block">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-slate-700">Assigned Branch (Strict 1:1 Rule)</span>
                  {editForm.schoolId ? (
                    <span className="text-[10px] text-emerald-700 font-semibold bg-emerald-50 px-2 py-0.5 rounded-full">
                      Currently Assigned
                    </span>
                  ) : (
                    <span className="text-[10px] text-amber-700 font-semibold bg-amber-50 px-2 py-0.5 rounded-full">
                      Unassigned
                    </span>
                  )}
                </div>
                <select
                  value={editForm.schoolId}
                  onChange={(e) => setEditForm({ ...editForm, schoolId: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-semibold text-slate-800 outline-none focus:border-blue-500 cursor-pointer"
                >
                  <option value="">-- Unassigned (Remove from Branch) --</option>
                  {schools
                    .filter((sc) => {
                      // Allow the current school of this admin, or schools that have no active admin
                      const isThisAdminCurrent = editTarget.currentBranch?.schoolId === sc.id;
                      const hasOtherActiveAdmin = admins.some(
                        (a) => a.id !== editTarget.id && a.currentBranch?.schoolId === sc.id
                      );
                      return isThisAdminCurrent || !hasOtherActiveAdmin;
                    })
                    .map((sc) => (
                      <option key={sc.id} value={sc.id}>
                        {sc.name} ({sc.code || "Branch"}) {editTarget.currentBranch?.schoolId === sc.id ? "— (Current Branch)" : "— Available"}
                      </option>
                    ))}
                </select>
                <p className="mt-1 text-[11px] text-slate-500">
                  Select a branch to assign, or choose &quot;Unassigned&quot; to safely close the active assignment.
                </p>
              </label>

              <label className="block">
                <span className="font-semibold text-slate-700">Account Access Status</span>
                <select
                  value={editForm.status}
                  onChange={(e) => setEditForm({ ...editForm, status: e.target.value as any })}
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none cursor-pointer"
                >
                  <option value="ACTIVE">ACTIVE (Authorized portal login)</option>
                  <option value="DISABLED">DISABLED (Login suspended)</option>
                </select>
              </label>

              <div className="flex items-center justify-end gap-2 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={() => setEditTarget(null)}
                  className="rounded-xl border border-slate-200 px-4 py-2 font-semibold text-slate-600 hover:bg-slate-50 transition cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-xl bg-blue-600 px-4 py-2 font-semibold text-white hover:bg-blue-500 transition cursor-pointer shadow-xs"
                >
                  Save Changes
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ADMIN PROFILE & AUDIT MODAL */}
      {profileTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4 backdrop-blur-xs">
          <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-3">
                <div className="grid h-10 w-10 place-items-center rounded-xl bg-blue-50 text-blue-600 font-bold">
                  <ShieldCheck className="h-5 w-5" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h4 className="text-base font-bold text-slate-950">{profileTarget.name}</h4>
                    <span className="font-mono text-xs font-bold bg-emerald-50 text-emerald-800 px-2 py-0.5 rounded-md">
                      {profileTarget.publicId}
                    </span>
                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${profileTarget.status === "ACTIVE" ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-600"
                        }`}
                    >
                      {profileTarget.status}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 mt-0.5 font-mono">{profileTarget.email}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setProfileTarget(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 transition"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {profileLoading ? (
              <div className="py-10 text-center text-xs text-slate-500">Loading admin details & history...</div>
            ) : profileData ? (
              <div className="space-y-4 text-xs">
                {/* Personal & Job Details */}
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 p-3.5 rounded-xl bg-slate-50/70 border border-slate-100">
                  <div>
                    <span className="text-[11px] font-semibold text-slate-500 block">Phone</span>
                    <span className="font-medium text-slate-800">{profileData.admin.user?.phone || "N/A"}</span>
                  </div>
                  <div>
                    <span className="text-[11px] font-semibold text-slate-500 block">Global Employee Link</span>
                    <span className="font-medium text-slate-800">
                      {profileData.admin.employeeId ? "Linked Profile" : "Standalone Admin"}
                    </span>
                  </div>
                  <div>
                    <span className="text-[11px] font-semibold text-slate-500 block">Created On</span>
                    <span className="font-medium text-slate-800">
                      {new Date(profileData.admin.createdAt).toLocaleDateString()}
                    </span>
                  </div>
                </div>

                {/* Branch Assignments */}
                <div>
                  <h5 className="font-bold text-slate-900 mb-1.5 flex items-center gap-1.5">
                    <Building2 className="h-4 w-4 text-blue-600" />
                    <span>Branch Assignments History</span>
                  </h5>
                  <div className="overflow-hidden rounded-xl border border-slate-200">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-50 text-slate-500 font-semibold border-b border-slate-100">
                        <tr>
                          <th className="py-2 px-3">Branch Name</th>
                          <th className="py-2 px-3">Code</th>
                          <th className="py-2 px-3">Assigned Date</th>
                          <th className="py-2 px-3">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {profileData.admin.branches?.map((b: any) => (
                          <tr key={b.id} className="hover:bg-slate-50/50">
                            <td className="py-2 px-3 font-semibold text-slate-800">{b.school.name}</td>
                            <td className="py-2 px-3 font-mono text-slate-500">{b.school.code}</td>
                            <td className="py-2 px-3 text-slate-500">{new Date(b.assignedAt).toLocaleDateString()}</td>
                            <td className="py-2 px-3">
                              <span
                                className={`inline-flex px-1.5 py-0.5 rounded text-[10px] font-bold ${b.status === "ACTIVE"
                                  ? "bg-emerald-50 text-emerald-700"
                                  : "bg-amber-50 text-amber-700"
                                  }`}
                              >
                                {b.status}
                              </span>
                              {b.deactivationReason && (
                                <span className="text-[10px] text-slate-400 block mt-0.5">
                                  {b.deactivationReason}
                                </span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Audit History Timeline */}
                <div>
                  <h5 className="font-bold text-slate-900 mb-1.5 flex items-center gap-1.5">
                    <Clock className="h-4 w-4 text-slate-500" />
                    <span>Administrative Audit History</span>
                  </h5>
                  {!profileData.audits || profileData.audits.length === 0 ? (
                    <p className="text-xs text-slate-500 italic p-2 bg-slate-50 rounded-lg">No audit events recorded.</p>
                  ) : (
                    <div className="max-h-40 overflow-y-auto space-y-1.5 border border-slate-100 rounded-xl p-2 bg-slate-50/50">
                      {(profileData.audits || []).map((a: any) => (
                        <div key={a.id} className="text-[11px] p-2 bg-white rounded-lg border border-slate-100 shadow-2xs">
                          <div className="flex items-center justify-between text-slate-500">
                            <span className="font-bold text-slate-700">{a.action}</span>
                            <span>{new Date(a.createdAt).toLocaleString()}</span>
                          </div>
                          <p className="text-slate-600 mt-0.5">{a.summary}</p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ) : null}

            <div className="flex items-center justify-end border-t border-slate-100 pt-3">
              <button
                type="button"
                onClick={() => setProfileTarget(null)}
                className="rounded-xl border border-slate-200 px-4 py-2 font-semibold text-slate-600 hover:bg-slate-50 transition cursor-pointer text-xs"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* SHAREABLE PASSWORD / INVITE LINK DIALOG */}
      {inviteLink && (
        <PasswordLinkDialog
          email={inviteLink.email}
          name={inviteLink.name}
          url={inviteLink.url}
          onClose={() => setInviteLink(null)}
        />
      )}

      {/* FULL PHOTO LIGHTBOX VIEWER */}
      <ImageViewerModal
        isOpen={Boolean(viewingImage)}
        onClose={() => setViewingImage(null)}
        src={viewingImage?.url}
        title={viewingImage?.title}
        subtitle={viewingImage?.subtitle}
      />
      {/* PASSWORD LINK DIALOG */}
      {inviteLink && (
        <PasswordLinkDialog
          email={inviteLink.email}
          name={inviteLink.name}
          url={inviteLink.url}
          onClose={() => setInviteLink(null)}
        />
      )}
    </section>
  );
}

// ============================================================================
// 3. ACCOUNTANTS TAB (ACC-XXXXX, MULTI-BRANCH)
// ============================================================================

export function SuperAdminAccountantsTab() {
  const navigate = useNavigate();
  const [accountants, setAccountants] = useState<AccountantItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [schools, setSchools] = useState<Array<{ id: string; name: string; code?: string; address?: string | null }>>([]);
  const [inviteLink, setInviteLink] = useState<{ email: string; url: string; name?: string } | null>(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [accountantScope, setAccountantScope] = useState<"BRANCH" | "CENTRAL">("BRANCH");
  const [form, setForm] = useState({
    firstName: "",
    middleName: "",
    lastName: "",
    email: "",
    phone: "",
    dateOfBirth: "",
    nationalId: "",
    qualification: "",
    description: "",
    schoolIds: [] as string[],
  });

  // Accountant Profile Modal state
  const [profileTarget, setProfileTarget] = useState<AccountantItem | null>(null);
  const [profileDetails, setProfileDetails] = useState<any | null>(null);
  const [profileLoading, setProfileLoading] = useState(false);
  const [managingBranches, setManagingBranches] = useState(false);
  const [selectedBranchIds, setSelectedBranchIds] = useState<string[]>([]);
  const [savingBranches, setSavingBranches] = useState(false);

  async function load() {
    setLoading(true);
    try {
      const [accList, schoolList] = await Promise.all([
        api<AccountantItem[]>("/api/v1/superadmin/accountants"),
        api<any[]>("/api/v1/superadmin/schools").catch(() => []),
      ]);
      setAccountants(accList);
      setSchools(schoolList.map((s: any) => ({ id: s.id, name: s.name })));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load accountants.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function openAccountantProfile(acc: AccountantItem) {
    setProfileTarget(acc);
    setProfileDetails(null);
    setManagingBranches(false);
    setSelectedBranchIds(acc.branches.map((b) => b.schoolId));
  }

  async function handleSaveBranches() {
    if (!profileTarget) return;
    setSavingBranches(true);
    setError("");
    setMessage("");
    try {
      await api(`/api/v1/superadmin/accountants/${profileTarget.id}`, {
        method: "PATCH",
        body: JSON.stringify({ schoolIds: selectedBranchIds }),
      });
      setMessage(`Assigned branches updated successfully for ${profileTarget.name}.`);
      setManagingBranches(false);
      // Refresh modal details and parent list
      const details = await api<any>(`/api/v1/superadmin/accountants/${profileTarget.id}`);
      setProfileDetails(details);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update assigned branches.");
    } finally {
      setSavingBranches(false);
    }
  }

  async function handleCreateAccountant(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setMessage("");
    if (accountantScope === "BRANCH" && form.schoolIds.length === 0) {
      setError("Please select at least one branch for a Branch Accountant, or choose Central Accountant.");
      return;
    }
    try {
      const payload = accountantScope === "CENTRAL" ? { ...form, schoolIds: [] } : form;
      const res = await api<any>("/api/v1/superadmin/accountants", {
        method: "POST",
        body: JSON.stringify(payload),
      });
      setMessage(
        accountantScope === "CENTRAL"
          ? `Central Accountant ${res.publicId} created successfully.`
          : `Accountant ${res.publicId} created successfully.`,
      );
      setCreateOpen(false);
      setAccountantScope("BRANCH");
      if (res.setPasswordPath) {
        setInviteLink({
          email: res.email || form.email,
          url: `${window.location.origin}${res.setPasswordPath}`,
          name: `${form.firstName.trim()} ${form.lastName.trim()}`.trim(),
        });
      }
      setForm({
        firstName: "",
        middleName: "",
        lastName: "",
        email: "",
        phone: "",
        dateOfBirth: "",
        nationalId: "",
        qualification: "",
        description: "",
        schoolIds: [],
      });
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create accountant.");
    }
  }

  async function handleReinvite(acc: AccountantItem) {
    setError("");
    setMessage("");
    try {
      const res = await api<any>(`/api/v1/superadmin/accountants/${acc.id}/reinvite`, { method: "POST" });
      setInviteLink({
        email: res.email || acc.email,
        url: `${window.location.origin}${res.setPasswordPath}`,
        name: acc.name,
      });
      setMessage(`New invite link generated for ${acc.name}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to reinvite accountant.");
    }
  }

  async function handleToggleStatus(acc: AccountantItem) {
    setError("");
    setMessage("");
    const next = acc.status === "ACTIVE" ? "DISABLED" : "ACTIVE";
    try {
      await api(`/api/v1/superadmin/accountants/${acc.id}/status`, {
        method: "PATCH",
        body: JSON.stringify({ status: next }),
      });
      setMessage(`Accountant ${acc.name} status updated to ${next}.`);
      if (profileTarget?.id === acc.id) {
        setProfileTarget({ ...profileTarget, status: next });
      }
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update accountant status.");
    }
  }

  return (
    <section className="space-y-4">
      {!profileTarget ? (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs">
        <div>
          <div className="flex items-center gap-2">
            <h3 className="text-lg font-bold text-slate-950">Accountants</h3>
            <span className="rounded-full bg-blue-50 px-2.5 py-0.5 text-xs font-bold text-blue-700 border border-blue-200/80">
              {accountants.length} Accountants
            </span>
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Dedicated financial job identity separated from ordinary staff, with independent login, cross-campus branch access, and Accountant Portal.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setCreateOpen(true)}
          className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-xs sm:text-sm font-semibold text-white shadow-xs hover:bg-blue-500 transition cursor-pointer"
        >
          <UserPlus className="h-4 w-4" />
          <span>New Accountant</span>
        </button>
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

      {/* Table */}
      <div className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-100 bg-slate-50/80 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
              <tr>
                <th className="py-2 px-3 whitespace-nowrap w-[110px]">Accountant ID</th>
                <th className="py-2 px-3 whitespace-nowrap">Name</th>
                <th className="py-2 px-3 whitespace-nowrap">Login Email</th>
                <th className="py-2 px-3 whitespace-nowrap">Phone</th>
                <th className="py-2 px-3 whitespace-nowrap w-[100px]">Status</th>
                <th className="py-2 px-3 whitespace-nowrap w-[160px] text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-xs text-slate-500">
                    Loading accountants...
                  </td>
                </tr>
              ) : accountants.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-xs text-slate-500">
                    No Accountants registered.
                  </td>
                </tr>
              ) : (
                accountants.map((acc) => (
                  <tr key={acc.id} className="hover:bg-slate-50/60 transition">
                    <td className="py-2 px-3 font-mono font-bold text-xs">
                      <button
                        type="button"
                        onClick={() => openAccountantProfile(acc)}
                        className="text-blue-700 bg-blue-50 border border-blue-200/80 px-2 py-0.5 rounded-md hover:bg-blue-100 transition cursor-pointer"
                        title="View Profile"
                      >
                        {acc.publicId}
                      </button>
                    </td>
                    <td className="py-2 px-3">
                      <button
                        type="button"
                        onClick={() => openAccountantProfile(acc)}
                        className="flex items-center gap-2 text-left group cursor-pointer"
                        title="View Profile"
                      >
                        <AdminAvatar
                          role="ACCOUNTANT"
                          name={acc.name}
                          photoUrl={acc.photoUrl}
                          size="sm"
                          className="h-7 w-7 rounded-lg shrink-0 shadow-2xs group-hover:ring-2 group-hover:ring-blue-400 transition"
                        />
                        <span className="font-bold text-slate-900 group-hover:text-blue-700 transition">
                          {acc.name}
                        </span>
                        {(!acc.branches || acc.branches.length === 0) && (
                          <span className="rounded-full bg-indigo-50 border border-indigo-200 px-2 py-0.5 text-[10px] font-extrabold text-indigo-700">
                            CENTRAL ACCOUNTANT
                          </span>
                        )}
                      </button>
                    </td>
                    <td className="py-2 px-3 text-xs text-slate-600 font-mono">{acc.email}</td>
                    <td className="py-2 px-3 text-xs text-slate-600">{acc.phone}</td>
                    <td className="py-2 px-3">
                      <div className="flex flex-col gap-0.5">
                        <span
                          className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-bold w-fit ${acc.status === "ACTIVE" ? "bg-emerald-50 text-emerald-700 border border-emerald-200" : "bg-slate-100 text-slate-600"
                            }`}
                        >
                          {acc.status}
                        </span>
                        {acc.userStatus === "INVITED" && (
                          <span className="text-[9px] font-semibold text-amber-600">Pending Invite</span>
                        )}
                      </div>
                    </td>
                    <td className="py-2 px-3 text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => openAccountantProfile(acc)}
                          title="View accountant profile & manage branches"
                          className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-blue-50/70 px-2 py-1 text-[11px] font-semibold text-blue-700 hover:bg-blue-100 transition cursor-pointer"
                        >
                          <Eye className="h-3 w-3" />
                          <span>Profile</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleReinvite(acc)}
                          title="Generate or copy invite link"
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 transition cursor-pointer"
                        >
                          <KeyRound className="h-3 w-3 text-slate-500" />
                          <span>Link</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleStatus(acc)}
                          className="inline-flex items-center rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-50 transition cursor-pointer"
                        >
                          {acc.status === "ACTIVE" ? "Disable" : "Enable"}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* CREATE ACCOUNTANT MODAL */}
      {createOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4 backdrop-blur-xs">
          <div className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h4 className="text-base font-bold text-slate-950">Create New Accountant</h4>
                <p className="text-xs text-slate-500 mt-0.5">
                  Set up a financial officer account with portal login credentials and role assignment.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 transition cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleCreateAccountant} className="mt-4 space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <span className="font-semibold text-slate-700">First Name *</span>
                  <input
                    value={form.firstName}
                    onChange={(e) => setForm({ ...form, firstName: e.target.value })}
                    required
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-blue-500 transition"
                  />
                </label>
                <label className="block">
                  <span className="font-semibold text-slate-700">Middle Name</span>
                  <input
                    value={form.middleName}
                    onChange={(e) => setForm({ ...form, middleName: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-blue-500 transition"
                  />
                </label>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <span className="font-semibold text-slate-700">Last Name *</span>
                  <input
                    value={form.lastName}
                    onChange={(e) => setForm({ ...form, lastName: e.target.value })}
                    required
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-blue-500 transition"
                  />
                </label>
                <label className="block">
                  <span className="font-semibold text-slate-700">Phone *</span>
                  <input
                    value={form.phone}
                    onChange={(e) => setForm({ ...form, phone: e.target.value })}
                    required
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-blue-500 transition"
                  />
                </label>
              </div>
              <label className="block">
                <span className="font-semibold text-slate-700">Separate Accountant Login Email *</span>
                <input
                  type="email"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  required
                  placeholder="accountant@school.com"
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-blue-500 transition"
                />
              </label>

              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <span className="font-semibold text-slate-700">Date of Birth / Age</span>
                  <input
                    type="date"
                    value={form.dateOfBirth}
                    onChange={(e) => setForm({ ...form, dateOfBirth: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-blue-500 transition"
                  />
                </label>
                <label className="block">
                  <span className="font-semibold text-slate-700">National ID / NIRA (Optional)</span>
                  <input
                    value={form.nationalId}
                    onChange={(e) => setForm({ ...form, nationalId: e.target.value })}
                    placeholder="e.g. NIRA-12345"
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-blue-500 transition"
                  />
                </label>
              </div>

              <label className="block">
                <span className="font-semibold text-slate-700">Professional Qualifications (Optional)</span>
                <input
                  value={form.qualification}
                  onChange={(e) => setForm({ ...form, qualification: e.target.value })}
                  placeholder="e.g. CPA, B.Com, MBA Finance, ACCA"
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-blue-500 transition"
                />
              </label>

              <label className="block">
                <span className="font-semibold text-slate-700">Description / Responsibilities (Optional)</span>
                <textarea
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  placeholder="Responsibilities, notes, or background..."
                  rows={2}
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-blue-500 transition"
                />
              </label>

              <div className="space-y-2">
                <span className="font-semibold text-slate-700 block">Accountant Role &amp; Access Scope *</span>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setAccountantScope("BRANCH")}
                    className={`rounded-xl border-2 p-3 text-left transition cursor-pointer ${accountantScope === "BRANCH"
                      ? "border-blue-600 bg-blue-50/70 text-blue-950"
                      : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                      }`}
                  >
                    <div className="text-xs font-extrabold">Branch Accountant</div>
                    <div className="text-[11px] text-slate-500 mt-0.5">Assigned to specific branch(es) for fee collection</div>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAccountantScope("CENTRAL");
                      setForm({ ...form, schoolIds: [] });
                    }}
                    className={`rounded-xl border-2 p-3 text-left transition cursor-pointer ${accountantScope === "CENTRAL"
                      ? "border-indigo-600 bg-indigo-50/70 text-indigo-950"
                      : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                      }`}
                  >
                    <div className="text-xs font-extrabold">Central Accountant (All Branches)</div>
                    <div className="text-[11px] text-slate-500 mt-0.5">Approves discounts, reversals &amp; audits all branches</div>
                  </button>
                </div>
              </div>

              {accountantScope === "CENTRAL" ? (
                <div className="rounded-xl border border-indigo-200 bg-indigo-50/60 p-3 text-xs text-indigo-900">
                  <strong>Central Accountant Scope:</strong> Oversees ILAYS ACADEMY’s organization-wide finances across all branches.
                </div>
              ) : (
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <span className="font-semibold text-slate-700">Assign to Branch(es) *</span>
                    <span className="text-[11px] text-slate-400">Select one or more branches</span>
                  </div>
                  <div className="max-h-36 overflow-y-auto rounded-xl border border-slate-200 p-2 space-y-1">
                    {schools.length === 0 ? (
                      <div className="text-slate-400 text-center py-2">No branches available</div>
                    ) : (
                      schools.map((sc) => (
                        <label key={sc.id} className="flex items-center gap-2 p-1.5 hover:bg-slate-50 rounded-lg cursor-pointer transition">
                          <input
                            type="checkbox"
                            checked={form.schoolIds.includes(sc.id)}
                            onChange={(e) => {
                              if (e.target.checked) setForm({ ...form, schoolIds: [...form.schoolIds, sc.id] });
                              else setForm({ ...form, schoolIds: form.schoolIds.filter((id) => id !== sc.id) });
                            }}
                            className="rounded text-blue-600 focus:ring-blue-500"
                          />
                          <span className="font-medium text-slate-800">{sc.name}</span>
                        </label>
                      ))
                    )}
                  </div>
                </div>
              )}

              <div className="flex items-center justify-end gap-2 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  className="rounded-xl border border-slate-200 px-4 py-2 font-semibold text-slate-600 hover:bg-slate-50 transition cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-xl bg-blue-600 px-4 py-2 font-semibold text-white hover:bg-blue-500 transition shadow-xs cursor-pointer"
                >
                  {accountantScope === "CENTRAL" ? "Create Central Accountant" : "Create Accountant"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* FULL-PAGE ACCOUNTANT PROFILE */}
        </>
      ) : (
        <div className="space-y-4 animate-in fade-in duration-200">
          <div className="w-full rounded-2xl border border-slate-300/90 bg-white p-5 sm:p-6 shadow-xs">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3.5">
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setProfileTarget(null);
                    setProfileDetails(null);
                    setManagingBranches(false);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-100 hover:text-slate-950 transition cursor-pointer"
                >
                  <ArrowLeft className="h-4 w-4" />
                  <span>Back to Accountants</span>
                </button>
                <div className="flex items-center gap-2">
                  <Shield className="h-5 w-5 text-blue-600" />
                  <h4 className="text-base sm:text-lg font-bold text-slate-950">Accountant Profile</h4>
                </div>
              </div>
            </div>

            {profileLoading ? (
              <div className="py-12 text-center text-xs text-slate-400">Loading profile details...</div>
            ) : (
              <div className="mt-4 space-y-4">
                {/* Header Card */}
                <div className="flex items-center gap-4 rounded-xl border border-slate-200 bg-slate-50/70 p-4 shadow-2xs">
                  <AdminAvatar
                    role="ACCOUNTANT"
                    name={profileTarget.name}
                    photoUrl={profileDetails?.user?.photoUrl || profileTarget.photoUrl}
                    size="lg"
                    className="h-16 w-16 rounded-2xl shrink-0 shadow-xs border-2 border-white"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <h5 className="text-base font-bold text-slate-950 truncate">{profileTarget.name}</h5>
                      <span
                        className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-bold ${profileTarget.status === "ACTIVE"
                          ? "bg-emerald-100 text-emerald-800 border border-emerald-200"
                          : "bg-slate-200 text-slate-700"
                          }`}
                      >
                        {profileTarget.status}
                      </span>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-700">
                      <span className="font-mono font-semibold text-blue-700 bg-blue-50 border border-blue-200 px-2 py-0.5 rounded-md">
                        {profileTarget.publicId}
                      </span>
                      {profileDetails?.employee?.employeeCode && (
                        <span className="font-mono text-slate-700 bg-white border border-slate-200 px-2 py-0.5 rounded-md">
                          Code: {profileDetails.employee.employeeCode}
                        </span>
                      )}
                      <span className="rounded-md bg-white border border-slate-200 text-slate-700 px-2 py-0.5 text-[11px] font-semibold">
                        Accountant Role
                      </span>
                    </div>
                  </div>
                </div>

                {/* Contact & Personal Information */}
                <div className="rounded-xl border border-slate-300/90 bg-white p-4 shadow-2xs space-y-3">
                  <span className="text-xs font-bold text-slate-950 uppercase tracking-wider block">
                    Contact &amp; Information
                  </span>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                    <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2 text-slate-900">
                      <Mail className="h-4 w-4 text-slate-500 shrink-0" />
                      <span className="font-mono font-semibold truncate">{profileTarget.email}</span>
                    </div>
                    <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2 text-slate-900">
                      <Phone className="h-4 w-4 text-slate-500 shrink-0" />
                      <span className="font-semibold">{profileTarget.phone || "No phone provided"}</span>
                    </div>
                    <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2 text-slate-900">
                      <Award className="h-4 w-4 text-slate-500 shrink-0" />
                      <span>
                        Qualifications:{" "}
                        <strong className="text-slate-950">{profileDetails?.qualification || profileTarget.qualification || "Not specified"}</strong>
                      </span>
                    </div>
                    <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2 text-slate-900">
                      <Building2 className="h-4 w-4 text-slate-500 shrink-0" />
                      <span>
                        Assigned to:{" "}
                        <strong className="text-blue-700">
                          {profileDetails?.branches?.length ?? profileTarget.branches.length} branch(es)
                        </strong>
                      </span>
                    </div>
                    {(profileDetails?.employee?.dateOfBirth || profileTarget.dateOfBirth) && (
                      <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2 text-slate-900">
                        <Calendar className="h-4 w-4 text-slate-500 shrink-0" />
                        <span>
                          DOB: <strong>{new Date(profileDetails?.employee?.dateOfBirth || profileTarget.dateOfBirth).toLocaleDateString()}</strong>
                        </span>
                      </div>
                    )}
                    {(profileDetails?.employee?.nationalId || profileTarget.nationalId) && (
                      <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2 text-slate-900">
                        <FileText className="h-4 w-4 text-slate-500 shrink-0" />
                        <span>
                          NIRA / National ID: <strong>{profileDetails?.employee?.nationalId || profileTarget.nationalId}</strong>
                        </span>
                      </div>
                    )}
                    <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2 text-slate-800">
                      <Calendar className="h-4 w-4 text-slate-500 shrink-0" />
                      <span>
                        Created: <strong className="text-slate-950">{new Date(profileTarget.createdAt).toLocaleDateString()}</strong>
                      </span>
                    </div>
                  </div>
                  {(profileDetails?.description || profileTarget.description) && (
                    <div className="mt-2 rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2.5 text-xs text-slate-800">
                      <span className="font-bold text-slate-950">Responsibilities / Description: </span>
                      <span className="font-medium text-slate-900">{profileDetails?.description || profileTarget.description}</span>
                    </div>
                  )}
                </div>

                {/* Assigned Branches Section */}
                <div className="rounded-xl border border-slate-300/90 bg-white p-4 shadow-2xs space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <span className="text-xs font-bold text-slate-950 uppercase tracking-wider block">
                        Assigned School Branches
                      </span>
                      <p className="text-[11px] text-slate-600">
                        Branches where this accountant can manage student fees, invoices, and financial collections.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setManagingBranches(!managingBranches)}
                      className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1 text-xs font-semibold text-blue-700 hover:bg-blue-100 transition cursor-pointer shrink-0"
                    >
                      <Building2 className="h-3.5 w-3.5" />
                      <span>{managingBranches ? "Done Editing" : "Manage Branches"}</span>
                    </button>
                  </div>

                  {managingBranches ? (
                    <div className="space-y-3 rounded-xl border border-blue-200 bg-blue-50/30 p-3">
                      <span className="text-xs font-semibold text-slate-800 block">
                        Select branch(es) for this accountant:
                      </span>
                      <div className="max-h-48 overflow-y-auto space-y-1.5 rounded-lg border border-slate-200 bg-white p-2">
                        {schools.map((sc) => (
                          <label
                            key={sc.id}
                            className="flex items-center gap-2.5 p-1.5 hover:bg-blue-50/60 rounded-md cursor-pointer transition text-xs"
                          >
                            <input
                              type="checkbox"
                              checked={selectedBranchIds.includes(sc.id)}
                              onChange={(e) => {
                                if (e.target.checked) setSelectedBranchIds([...selectedBranchIds, sc.id]);
                                else setSelectedBranchIds(selectedBranchIds.filter((id) => id !== sc.id));
                              }}
                              className="rounded text-blue-600 focus:ring-blue-500"
                            />
                            <span className="font-semibold text-slate-800">{sc.name}</span>
                          </label>
                        ))}
                      </div>
                      <div className="flex items-center justify-end gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => setManagingBranches(false)}
                          className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          disabled={savingBranches}
                          onClick={handleSaveBranches}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-50 transition shadow-xs cursor-pointer"
                        >
                          {savingBranches && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                          <span>Save Branch Changes</span>
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div>
                      {(profileDetails?.branches || profileTarget.branches).length === 0 ? (
                        <div className="rounded-lg bg-amber-50 border border-amber-200/80 p-3 text-center text-xs text-amber-700">
                          This accountant is currently unassigned to any branch. Click &ldquo;Manage Branches&rdquo; to assign them to one or more campuses.
                        </div>
                      ) : (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          {(profileDetails?.branches || profileTarget.branches).map((b: any) => (
                            <div
                              key={b.schoolId || b.id}
                              className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50/60 p-2.5 text-xs"
                            >
                              <div className="flex items-center gap-2 truncate">
                                <Building2 className="h-4 w-4 text-blue-600 shrink-0" />
                                <span className="font-bold text-slate-800 truncate">
                                  {b.schoolName || b.school?.name}
                                </span>
                              </div>
                              <span className="rounded-full bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[10px] font-bold text-emerald-700 shrink-0">
                                Active
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Footer Actions */}
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-4">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleReinvite(profileTarget)}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50/70 px-3 py-2 text-xs font-semibold text-blue-700 hover:bg-blue-100 transition cursor-pointer"
                    >
                      <KeyRound className="h-3.5 w-3.5" />
                      <span>Copy Invite Link</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleToggleStatus(profileTarget)}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition cursor-pointer"
                    >
                      <span>{profileTarget.status === "ACTIVE" ? "Disable Account" : "Enable Account"}</span>
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setProfileTarget(null);
                      setProfileDetails(null);
                      setManagingBranches(false);
                    }}
                    className="rounded-xl border border-slate-200 bg-slate-100 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-200 transition cursor-pointer"
                  >
                    Back to List
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* PASSWORD LINK DIALOG */}
      {inviteLink && (
        <PasswordLinkDialog
          email={inviteLink.email}
          name={inviteLink.name}
          url={inviteLink.url}
          onClose={() => setInviteLink(null)}
        />
      )}
    </section>
  );
}

// ============================================================================
// 4. SALARY CONTRACTS TAB (INDEPENDENT PER JOB IDENTITY)
// ============================================================================

export function SuperAdminSalaryContractsTab() {
  const [contracts, setContracts] = useState<SalaryContractItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [schools, setSchools] = useState<Array<{ id: string; name: string; code?: string; address?: string | null }>>([]);
  const [employees, setEmployees] = useState<EmployeeItem[]>([]);

  const [createOpen, setCreateOpen] = useState(false);
  const [accountantScope, setAccountantScope] = useState<"BRANCH" | "CENTRAL">("BRANCH");
  const [form, setForm] = useState({
    employeeId: "",
    jobType: "TEACHER" as "ADMIN" | "TEACHER" | "ACCOUNTANT" | "STAFF",
    jobIdentityId: "",
    schoolId: "",
    baseSalary: 300,
    currency: "USD",
    payFrequency: "MONTHLY",
    startDate: new Date().toISOString().slice(0, 10),
    endDate: "",
    notes: "",
  });

  async function load() {
    setLoading(true);
    try {
      const [contractList, schoolList, empList] = await Promise.all([
        api<SalaryContractItem[]>("/api/v1/superadmin/salaries/contracts"),
        api<any[]>("/api/v1/superadmin/schools").catch(() => []),
        api<EmployeeItem[]>("/api/v1/superadmin/employees").catch(() => []),
      ]);
      setContracts(contractList);
      setSchools(schoolList.map((s: any) => ({ id: s.id, name: s.name })));
      setEmployees(empList);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load salary contracts.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  const selectedEmp = employees.find((e) => e.id === form.employeeId);
  const availableJobIdentities = selectedEmp?.jobs.filter((j) => j.type === form.jobType) || [];

  async function handleCreateContract(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setMessage("");
    try {
      await api("/api/v1/superadmin/salaries/contracts", {
        method: "POST",
        body: JSON.stringify({
          ...form,
          baseSalary: Number(form.baseSalary),
          endDate: form.endDate || undefined,
        }),
      });
      setMessage("Salary contract created successfully.");
      setCreateOpen(false);
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create salary contract.");
    }
  }

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs">
        <div>
          <div className="flex items-center gap-2">
            <h3 className="text-lg font-bold text-slate-950">Independent Salary Contracts</h3>
            <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-bold text-emerald-800">
              {contracts.length} Contracts
            </span>
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Every job identity holds its own separate contract. A teacher who also serves as an accountant receives separate contracts.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setCreateOpen(true)}
          className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs sm:text-sm font-semibold text-white shadow-xs hover:bg-emerald-500 transition"
        >
          <Plus className="h-4 w-4" />
          <span>New Salary Contract</span>
        </button>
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

      {/* Table */}
      <div className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-100 bg-slate-50/80 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
              <tr>
                <th className="py-2 px-3 whitespace-nowrap">Employee</th>
                <th className="py-2 px-3 whitespace-nowrap w-[100px]">Job Type</th>
                <th className="py-2 px-3 whitespace-nowrap">Branch Context</th>
                <th className="py-2 px-3 whitespace-nowrap w-[120px]">Base Salary</th>
                <th className="py-2 px-3 whitespace-nowrap w-[100px]">Frequency</th>
                <th className="py-2 px-3 whitespace-nowrap w-[80px]">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-xs text-slate-500">
                    Loading salary contracts...
                  </td>
                </tr>
              ) : contracts.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-xs text-slate-500">
                    No salary contracts found.
                  </td>
                </tr>
              ) : (
                contracts.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-50/60 transition">
                    <td className="py-2 px-3">
                      <p className="font-bold text-slate-900 leading-tight">{c.employeeName}</p>
                      <p className="text-[10px] text-slate-400">{c.employeePhone}</p>
                    </td>
                    <td className="py-2 px-3">
                      <span
                        className={`inline-flex rounded-md px-1.5 py-0.5 text-[10px] font-bold ${c.jobType === "ADMIN"
                          ? "bg-emerald-50 text-emerald-800 border border-emerald-200"
                          : c.jobType === "TEACHER"
                            ? "bg-blue-50 text-blue-800 border border-blue-200"
                            : c.jobType === "ACCOUNTANT"
                              ? "bg-purple-50 text-purple-800 border border-purple-200"
                              : "bg-slate-100 text-slate-800 border border-slate-200"
                          }`}
                      >
                        {c.jobType}
                      </span>
                    </td>
                    <td className="py-2 px-3 text-xs font-medium text-slate-700">{c.schoolName}</td>
                    <td className="py-2 px-3 font-bold text-emerald-700 text-xs">
                      ${c.baseSalary} {c.currency}
                    </td>
                    <td className="py-2 px-3 text-xs text-slate-600">{c.payFrequency}</td>
                    <td className="py-2 px-3">
                      <span
                        className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-bold ${c.status === "ACTIVE" ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-600"
                          }`}
                      >
                        {c.status}
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* CREATE CONTRACT MODAL */}
      {createOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4 backdrop-blur-xs">
          <div className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h4 className="text-base font-bold text-slate-950">New Salary Contract</h4>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 transition"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleCreateContract} className="mt-4 space-y-3.5 text-xs">
              <label className="block">
                <span className="font-semibold text-slate-700">Choose Employee (Real Person) *</span>
                <select
                  value={form.employeeId}
                  onChange={(e) => setForm({ ...form, employeeId: e.target.value, jobIdentityId: "" })}
                  required
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none"
                >
                  <option value="">-- Choose Employee --</option>
                  {employees.map((emp) => (
                    <option key={emp.id} value={emp.id}>
                      {emp.name} ({emp.phone})
                    </option>
                  ))}
                </select>
              </label>

              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <span className="font-semibold text-slate-700">Job Type *</span>
                  <select
                    value={form.jobType}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        jobType: e.target.value as any,
                        jobIdentityId: "",
                      })
                    }
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none"
                  >
                    <option value="TEACHER">Teacher</option>
                    <option value="ADMIN">School Admin</option>
                    <option value="ACCOUNTANT">Accountant</option>
                    <option value="STAFF">Staff</option>
                  </select>
                </label>

                <label className="block">
                  <span className="font-semibold text-slate-700">Branch (School) *</span>
                  <select
                    value={form.schoolId}
                    onChange={(e) => setForm({ ...form, schoolId: e.target.value })}
                    required
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none"
                  >
                    <option value="">-- Choose Branch --</option>
                    {schools.map((sc) => (
                      <option key={sc.id} value={sc.id}>
                        {sc.name}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <label className="block">
                <span className="font-semibold text-slate-700">Job Identity *</span>
                <input
                  value={form.jobIdentityId}
                  onChange={(e) => setForm({ ...form, jobIdentityId: e.target.value })}
                  placeholder="Internal ID or Public ID (e.g. TCH-00002)"
                  required
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none"
                />
                {availableJobIdentities.length > 0 && (
                  <div className="mt-1 flex items-center gap-1.5">
                    <span className="text-[11px] text-slate-400">Found on profile:</span>
                    {availableJobIdentities.map((j) => (
                      <button
                        key={j.publicId}
                        type="button"
                        onClick={() => setForm({ ...form, jobIdentityId: j.publicId })}
                        className="rounded bg-blue-50 text-blue-700 text-[10px] font-bold px-1.5 py-0.5 border border-blue-200"
                      >
                        {j.publicId}
                      </button>
                    ))}
                  </div>
                )}
              </label>

              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <span className="font-semibold text-slate-700">Base Salary *</span>
                  <input
                    type="number"
                    min={1}
                    value={form.baseSalary}
                    onChange={(e) => setForm({ ...form, baseSalary: Number(e.target.value) })}
                    required
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none"
                  />
                </label>
                <label className="block">
                  <span className="font-semibold text-slate-700">Currency</span>
                  <select
                    value={form.currency}
                    onChange={(e) => setForm({ ...form, currency: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none"
                  >
                    <option value="USD">USD ($)</option>
                    <option value="SLSH">SLSH</option>
                  </select>
                </label>
              </div>

              <div className="flex items-center justify-end gap-2 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  className="rounded-xl border border-slate-200 px-4 py-2 font-semibold text-slate-600 hover:bg-slate-50 transition"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-xl bg-emerald-600 px-4 py-2 font-semibold text-white hover:bg-emerald-500 transition"
                >
                  Create Contract
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
}

// ============================================================================
// 5. PAYROLL RECORDS TAB
// ============================================================================

export function SuperAdminPayrollTab() {
  const [payroll, setPayroll] = useState<PayrollRecordItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [period, setPeriod] = useState(new Date().toISOString().slice(0, 7)); // e.g. "2026-11"

  const [payTarget, setPayTarget] = useState<PayrollRecordItem | null>(null);
  const [payMethod, setPayMethod] = useState<"CASH" | "BANK_TRANSFER" | "ZAAD" | "EDHAAH">("ZAAD");
  const [payRef, setPayRef] = useState("");

  async function load() {
    setLoading(true);
    try {
      const data = await api<PayrollRecordItem[]>(`/api/v1/superadmin/payroll?period=${period}`);
      setPayroll(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load payroll records.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, [period]);

  async function handleGeneratePayroll() {
    setError("");
    setMessage("");
    try {
      const res = await api<any>("/api/v1/superadmin/payroll/generate", {
        method: "POST",
        body: JSON.stringify({ period }),
      });
      setMessage(`Generated ${res.generatedCount} draft payroll vouchers for ${period}.`);
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to generate payroll.");
    }
  }

  async function handleConfirmPay(e: React.FormEvent) {
    e.preventDefault();
    if (!payTarget) return;
    setError("");
    try {
      await api(`/api/v1/superadmin/payroll/${payTarget.id}/pay`, {
        method: "POST",
        body: JSON.stringify({ paymentMethod: payMethod, paymentReference: payRef }),
      });
      setMessage(`Paid ${payTarget.employeeName} ($${payTarget.netAmount} ${payTarget.currency}) via ${payMethod}.`);
      setPayTarget(null);
      setPayRef("");
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to record payment.");
    }
  }

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs">
        <div>
          <div className="flex items-center gap-2">
            <h3 className="text-lg font-bold text-slate-950">Monthly Payroll Records</h3>
            <span className="rounded-full bg-blue-50 px-2.5 py-0.5 text-xs font-bold text-blue-800">
              Period: {period}
            </span>
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Generate, verify, and disburse monthly compensation across all branches and job identities.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <input
            type="month"
            value={period}
            onChange={(e) => setPeriod(e.target.value)}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 shadow-2xs outline-none"
          />
          <button
            type="button"
            onClick={handleGeneratePayroll}
            className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-xs sm:text-sm font-semibold text-white shadow-xs hover:bg-blue-500 transition"
          >
            <RefreshCw className="h-4 w-4" />
            <span>Generate Vouchers</span>
          </button>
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

      {/* Payroll Table */}
      <div className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-100 bg-slate-50/80 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
              <tr>
                <th className="py-2 px-3 whitespace-nowrap">Employee</th>
                <th className="py-2 px-3 whitespace-nowrap w-[90px]">Role</th>
                <th className="py-2 px-3 whitespace-nowrap">Branch</th>
                <th className="py-2 px-3 whitespace-nowrap w-[110px]">Net Amount</th>
                <th className="py-2 px-3 whitespace-nowrap w-[90px]">Status</th>
                <th className="py-2 px-3 whitespace-nowrap">Disbursement</th>
                <th className="py-2 px-3 text-right whitespace-nowrap w-[120px]">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-xs text-slate-500">
                    Loading payroll records...
                  </td>
                </tr>
              ) : payroll.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-xs text-slate-500">
                    No payroll records found for {period}. Click "Generate Vouchers" to create draft records from active contracts.
                  </td>
                </tr>
              ) : (
                payroll.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50/60 transition">
                    <td className="py-2 px-3 font-bold text-slate-900 leading-tight">{p.employeeName}</td>
                    <td className="py-2 px-3 text-xs">
                      <span className="font-semibold text-slate-700">{p.jobType}</span>
                    </td>
                    <td className="py-2 px-3 text-xs text-slate-600">{p.schoolName}</td>
                    <td className="py-2 px-3 font-black text-emerald-700 text-xs">
                      ${p.netAmount} {p.currency}
                    </td>
                    <td className="py-2 px-3">
                      <span
                        className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-bold ${p.status === "PAID"
                          ? "bg-emerald-50 text-emerald-700"
                          : p.status === "APPROVED"
                            ? "bg-blue-50 text-blue-700"
                            : "bg-amber-50 text-amber-800"
                          }`}
                      >
                        {p.status}
                      </span>
                    </td>
                    <td className="py-2 px-3 text-xs text-slate-500">
                      {p.status === "PAID" ? (
                        <span>
                          {p.paymentMethod} {p.paymentReference ? `· ${p.paymentReference}` : ""}
                        </span>
                      ) : (
                        <span className="italic text-slate-400">Pending payment</span>
                      )}
                    </td>
                    <td className="py-2 px-3 text-right whitespace-nowrap">
                      {p.status !== "PAID" && (
                        <button
                          type="button"
                          onClick={() => setPayTarget(p)}
                          className="inline-flex items-center gap-1 rounded-md bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white shadow-2xs hover:bg-emerald-500 transition cursor-pointer"
                        >
                          <CreditCard className="h-3 w-3" />
                          <span>Pay Voucher</span>
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* PAY VOUCHER MODAL */}
      {payTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4 backdrop-blur-xs">
          <div className="w-full max-w-sm max-h-[90vh] overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
            <h4 className="text-base font-bold text-slate-950">Disburse Salary Payment</h4>
            <p className="text-xs text-slate-500 mt-1">
              {payTarget.employeeName} · ${payTarget.netAmount} {payTarget.currency}
            </p>
            <form onSubmit={handleConfirmPay} className="mt-4 space-y-3 text-xs">
              <label className="block">
                <span className="font-semibold text-slate-700">Payment Method</span>
                <select
                  value={payMethod}
                  onChange={(e) => setPayMethod(e.target.value as any)}
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none"
                >
                  <option value="ZAAD">Telesom ZAAD</option>
                  <option value="EDHAAH">Edhaah</option>
                  <option value="BANK_TRANSFER">Bank Transfer (Dahabshiil / Premier)</option>
                  <option value="CASH">Cash Office</option>
                </select>
              </label>
              <label className="block">
                <span className="font-semibold text-slate-700">Transaction Reference / Receipt #</span>
                <input
                  value={payRef}
                  onChange={(e) => setPayRef(e.target.value)}
                  placeholder="e.g. TXN-892183 or Receipt 12"
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none"
                />
              </label>
              <div className="flex items-center justify-end gap-2 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={() => setPayTarget(null)}
                  className="rounded-xl border border-slate-200 px-4 py-2 font-semibold text-slate-600 hover:bg-slate-50 transition"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-xl bg-emerald-600 px-4 py-2 font-semibold text-white hover:bg-emerald-500 transition"
                >
                  Confirm Disbursement
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
}

// ============================================================================
// 6. BRANCH JOB TIMES TAB (BRANCH-LEVEL WORK SCHEDULES)
// ============================================================================

export function SuperAdminBranchJobTimesTab() {
  const [schools, setSchools] = useState<Array<{ id: string; name: string; code?: string; address?: string | null }>>([]);
  const [selectedSchoolId, setSelectedSchoolId] = useState("");
  const [schedules, setSchedules] = useState<BranchJobTimeItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const [createOpen, setCreateOpen] = useState(false);
  const [accountantScope, setAccountantScope] = useState<"BRANCH" | "CENTRAL">("BRANCH");
  const [form, setForm] = useState({
    title: "Morning Shift (Standard Academic)",
    daysOfWeek: "SAT,SUN,MON,TUE,WED",
    startTime: "07:30",
    endTime: "12:30",
  });

  async function loadSchools() {
    try {
      const data = await api<any[]>("/api/v1/superadmin/schools");
      setSchools(data.map((s) => ({ id: s.id, name: s.name })));
      if (data.length && !selectedSchoolId) {
        setSelectedSchoolId(data[0].id);
      }
    } catch (err) {
      setError("Could not load branches.");
    }
  }

  async function loadSchedules(schoolId: string) {
    if (!schoolId) return;
    setLoading(true);
    try {
      const data = await api<BranchJobTimeItem[]>(`/api/v1/schools/${schoolId}/job-times`);
      setSchedules(data);
    } catch (err) {
      setError("Could not load schedules for this branch.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadSchools();
  }, []);

  useEffect(() => {
    if (selectedSchoolId) {
      loadSchedules(selectedSchoolId);
    }
  }, [selectedSchoolId]);

  async function handleCreateJobTime(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedSchoolId) return;
    setError("");
    setMessage("");
    try {
      await api(`/api/v1/superadmin/schools/${selectedSchoolId}/job-times`, {
        method: "POST",
        body: JSON.stringify(form),
      });
      setMessage("Branch Job Time schedule created successfully.");
      setCreateOpen(false);
      loadSchedules(selectedSchoolId);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create branch schedule.");
    }
  }

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs">
        <div>
          <div className="flex items-center gap-2">
            <h3 className="text-lg font-bold text-slate-950">Branch Job Times & Schedules</h3>
            <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-bold text-slate-700">
              Branch Level
            </span>
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Work schedules are managed at the Branch level only. EMP does not use individual employee job schedules.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <select
            value={selectedSchoolId}
            onChange={(e) => setSelectedSchoolId(e.target.value)}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-800 shadow-2xs outline-none"
          >
            {schools.map((sc) => (
              <option key={sc.id} value={sc.id}>
                {sc.name}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white shadow-xs hover:bg-blue-500 transition"
          >
            <Plus className="h-4 w-4" />
            <span>Add Shift</span>
          </button>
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

      {/* Schedules Grid */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {loading ? (
          <p className="text-xs text-slate-400 p-4">Loading branch schedules...</p>
        ) : schedules.length === 0 ? (
          <div className="col-span-full rounded-2xl border border-dashed border-slate-200 p-8 text-center text-xs text-slate-500 bg-white">
            No working schedules created for this branch yet.
          </div>
        ) : (
          schedules.map((item) => (
            <div key={item.id} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
              <div className="flex items-center justify-between">
                <span className="font-bold text-slate-900 text-sm">{item.title}</span>
                <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                  Active
                </span>
              </div>
              <div className="mt-3 flex items-baseline gap-2">
                <Clock className="h-4 w-4 text-blue-600 shrink-0" />
                <span className="text-lg font-black tracking-tight text-slate-900">
                  {item.startTime} – {item.endTime}
                </span>
              </div>
              <p className="mt-2 text-xs text-slate-500 font-medium">Working days: {item.daysOfWeek}</p>
            </div>
          ))
        )}
      </div>

      {/* CREATE SHIFT MODAL */}
      {createOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4 backdrop-blur-xs">
          <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
            <h4 className="text-base font-bold text-slate-950">Add Branch Shift Schedule</h4>
            <form onSubmit={handleCreateJobTime} className="mt-4 space-y-3 text-xs">
              <label className="block">
                <span className="font-semibold text-slate-700">Shift Title *</span>
                <input
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  required
                  placeholder="e.g. Morning Shift"
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none"
                />
              </label>
              <label className="block">
                <span className="font-semibold text-slate-700">Working Days (CSV) *</span>
                <input
                  value={form.daysOfWeek}
                  onChange={(e) => setForm({ ...form, daysOfWeek: e.target.value })}
                  required
                  placeholder="SAT,SUN,MON,TUE,WED"
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none"
                />
              </label>
              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <span className="font-semibold text-slate-700">Start Time (HH:MM) *</span>
                  <input
                    value={form.startTime}
                    onChange={(e) => setForm({ ...form, startTime: e.target.value })}
                    required
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none"
                  />
                </label>
                <label className="block">
                  <span className="font-semibold text-slate-700">End Time (HH:MM) *</span>
                  <input
                    value={form.endTime}
                    onChange={(e) => setForm({ ...form, endTime: e.target.value })}
                    required
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none"
                  />
                </label>
              </div>

              <div className="flex items-center justify-end gap-2 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  className="rounded-xl border border-slate-200 px-4 py-2 font-semibold text-slate-600 hover:bg-slate-50 transition"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-xl bg-blue-600 px-4 py-2 font-semibold text-white hover:bg-blue-500 transition"
                >
                  Save Shift
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
}

