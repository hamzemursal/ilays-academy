import { useEffect, useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import {
  AlertCircle,
  Briefcase,
  Building2,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Eye,
  Filter,
  Loader2,
  Phone,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { api } from "../lib/api";
import { AdminAvatar } from "./AdminAvatar";
import { PasswordLinkDialog } from "./PasswordLinkDialog";

export interface DepartmentOption {
  id: string;
  name: string;
  description?: string | null;
  positions: Array<{
    id: string;
    name: string;
    description?: string | null;
    permissionScope?: string | null;
    responsibility: string;
  }>;
}

export interface UnifiedEmployeeItem {
  id: string;
  employeeCode: string | null;
  name: string;
  firstName: string;
  middleName?: string | null;
  lastName: string;
  phone: string;
  email?: string | null;
  nationalId?: string | null;
  gender?: string | null;
  photoUrl?: string | null;
  status: "ACTIVE" | "DISABLED";
  activeAssignmentsCount: number;
  historicalAssignmentsCount: number;
  activeAssignments: Array<{
    id: string;
    schoolId: string;
    schoolName: string;
    departmentId: string | null;
    departmentName: string | null;
    jobPositionId: string | null;
    jobPositionName: string;
    responsibility: string;
    status: string;
    assignedAt: string;
  }>;
  assignedBranches: Array<{ id: string; name: string; code: string | null }>;
  createdAt: string;
}

interface SummaryCounts {
  totalEmployees: number;
  activeEmployees: number;
  inactiveEmployees: number;
  activeAssignments: number;
  branchesWithEmployees: number;
}

interface BranchOption {
  id: string;
  name: string;
}

function departmentBadgeStyle(deptName?: string | null) {
  const lower = (deptName || "").toLowerCase();
  if (lower.includes("accounting") || lower.includes("finance")) {
    return "bg-teal-50 text-teal-700 border-teal-200/80";
  }
  if (lower.includes("security")) {
    return "bg-violet-50 text-violet-700 border-violet-200/80";
  }
  if (lower.includes("cleaning")) {
    return "bg-sky-50 text-sky-700 border-sky-200/80";
  }
  return "bg-blue-50 text-blue-700 border-blue-200/80";
}

export function UnifiedEmployeeManager({
  mode,
  branches = [],
  defaultBranchId = "",
}: {
  mode: "SUPER_ADMIN" | "SCHOOL_ADMIN";
  branches?: BranchOption[];
  defaultBranchId?: string;
}) {
  const navigate = useNavigate();
  const [summary, setSummary] = useState<SummaryCounts | null>(null);
  const [departments, setDepartments] = useState<DepartmentOption[]>([]);
  const [items, setItems] = useState<UnifiedEmployeeItem[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  // Filters
  const [search, setSearch] = useState("");
  const [departmentFilter, setDepartmentFilter] = useState("");
  const [positionFilter, setPositionFilter] = useState("");
  const [branchFilter, setBranchFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");

  // Registration modal
  const [createOpen, setCreateOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [inviteLink, setInviteLink] = useState<{ email: string; url: string; name?: string } | null>(null);
  const [createForm, setCreateForm] = useState({
    firstName: "",
    middleName: "",
    lastName: "",
    phone: "",
    email: "",
    nationalId: "",
    gender: "",
    dateOfBirth: "",
    address: "",
    schoolId: defaultBranchId || "",
    positionIds: [] as string[],
    createLogin: false,
  });

  // Assign Branch / Multi-Position modal
  const [assignTarget, setAssignTarget] = useState<UnifiedEmployeeItem | null>(null);
  const [assignSchoolId, setAssignSchoolId] = useState(defaultBranchId || "");
  const [assignDeptId, setAssignDeptId] = useState("");
  const [assignPosIds, setAssignPosIds] = useState<string[]>([]);
  const [assigning, setAssigning] = useState(false);

  // Deactivate / Reactivate confirmation
  const [statusTarget, setStatusTarget] = useState<UnifiedEmployeeItem | null>(null);
  const [statusReason, setStatusReason] = useState("");
  const [togglingStatus, setTogglingStatus] = useState(false);

  const profileBase = mode === "SUPER_ADMIN" ? "/superadmin/employees" : "/school/employees";

  async function loadAll(targetPage = page) {
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams({
        page: String(targetPage),
        pageSize: "12",
        status: statusFilter,
      });
      if (search.trim()) params.set("q", search.trim());
      if (departmentFilter) params.set("departmentId", departmentFilter);
      if (positionFilter) params.set("jobPositionId", positionFilter);
      if (branchFilter) params.set("schoolId", branchFilter);

      const [sumRes, deptRes, listRes] = await Promise.all([
        api<SummaryCounts>("/api/v1/employees/summary"),
        api<DepartmentOption[]>("/api/v1/employee-departments"),
        api<{ items: UnifiedEmployeeItem[]; total: number; page: number; totalPages: number }>(
          `/api/v1/employees?${params.toString()}`,
        ),
      ]);

      setSummary(sumRes);
      setDepartments(deptRes);
      setItems(listRes.items);
      setTotal(listRes.total);
      setPage(listRes.page);
      setTotalPages(listRes.totalPages);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load employees.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadAll(1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [departmentFilter, positionFilter, branchFilter, statusFilter]);

  function handleSearchSubmit(e: FormEvent) {
    e.preventDefault();
    void loadAll(1);
  }

  const availablePositionsForFilter = departmentFilter
    ? departments.find((d) => d.id === departmentFilter)?.positions || []
    : departments.flatMap((d) => d.positions);

  async function handleCreateEmployee(e: FormEvent) {
    e.preventDefault();
    setCreating(true);
    setError("");
    try {
      const res = await api<{ id: string; employeeCode: string; setPasswordPath?: string | null }>("/api/v1/employees", {
        method: "POST",
        body: JSON.stringify({
          firstName: createForm.firstName.trim(),
          middleName: createForm.middleName.trim() || null,
          lastName: createForm.lastName.trim(),
          phone: createForm.phone.trim(),
          email: createForm.email.trim() || null,
          nationalId: createForm.nationalId.trim() || null,
          gender: createForm.gender || null,
          dateOfBirth: createForm.dateOfBirth || null,
          address: createForm.address.trim() || null,
          schoolId: createForm.schoolId || (mode === "SCHOOL_ADMIN" ? defaultBranchId : null) || null,
          positionIds: createForm.positionIds,
          createLogin: createForm.createLogin,
        }),
      });

      setMessage(`Employee ${res.employeeCode} registered successfully.`);
      setCreateOpen(false);
      if (res.setPasswordPath && createForm.email) {
        setInviteLink({
          email: createForm.email.trim(),
          url: `${window.location.origin}${res.setPasswordPath}`,
          name: `${createForm.firstName.trim()} ${createForm.lastName.trim()}`.trim(),
        });
      }
      setCreateForm({
        firstName: "",
        middleName: "",
        lastName: "",
        phone: "",
        email: "",
        nationalId: "",
        gender: "",
        dateOfBirth: "",
        address: "",
        schoolId: defaultBranchId || "",
        positionIds: [],
        createLogin: false,
      });
      await loadAll(1);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to register employee.");
    } finally {
      setCreating(false);
    }
  }

  async function handleAssignPositions(e: FormEvent) {
    e.preventDefault();
    if (!assignTarget || !assignSchoolId || assignPosIds.length === 0) return;
    setAssigning(true);
    setError("");
    try {
      await api("/api/v1/branch-assignments", {
        method: "POST",
        body: JSON.stringify({
          employeeId: assignTarget.id,
          schoolId: assignSchoolId,
          departmentId: assignDeptId || null,
          positionIds: assignPosIds,
        }),
      });
      setMessage(`Assigned ${assignPosIds.length} position(s) to ${assignTarget.employeeCode || assignTarget.name}.`);
      setAssignTarget(null);
      setAssignPosIds([]);
      await loadAll(page);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to assign job positions.");
    } finally {
      setAssigning(false);
    }
  }

  async function handleToggleEmployeeStatus() {
    if (!statusTarget) return;
    setTogglingStatus(true);
    setError("");
    try {
      if (statusTarget.status === "ACTIVE") {
        await api(`/api/v1/employees/${statusTarget.id}/deactivate`, {
          method: "POST",
          body: JSON.stringify({ reason: statusReason.trim() || "Deactivated by administrator" }),
        });
        setMessage(`${statusTarget.employeeCode || statusTarget.name} deactivated. Historical records preserved.`);
      } else {
        await api(`/api/v1/employees/${statusTarget.id}/reactivate`, {
          method: "POST",
        });
        setMessage(`${statusTarget.employeeCode || statusTarget.name} reactivated with original ID preserved.`);
      }
      setStatusTarget(null);
      setStatusReason("");
      await loadAll(page);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update employee status.");
    } finally {
      setTogglingStatus(false);
    }
  }

  return (
    <div className="space-y-4">
      {/* Header Banner */}
      <div className="rounded-2xl border border-blue-200/80 bg-gradient-to-r from-blue-600 via-blue-700 to-sky-600 p-4 sm:p-5 text-white shadow-sm">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <div className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-blue-100">
              <Users className="h-3 w-3" />
              <span>Unified EMP Identity · EMP-XXXXX</span>
            </div>
            <h2 className="mt-1.5 text-lg sm:text-xl font-extrabold tracking-tight">
              Employee Management Directory
            </h2>
            <p className="mt-0.5 text-xs text-blue-100/90 max-w-2xl">
              Single permanent EMP-XXXXX identity for all non-teaching staff across departments, multi-branch roles, and job positions.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void loadAll(page)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-white/15 hover:bg-white/25 px-3 py-2 text-xs font-semibold text-white transition cursor-pointer"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
              <span>Refresh</span>
            </button>
            <button
              type="button"
              onClick={() => setCreateOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-white text-blue-700 hover:bg-blue-50 px-3.5 py-2 text-xs font-bold shadow-xs transition cursor-pointer"
            >
              <UserPlus className="h-3.5 w-3.5" />
              <span>Create Employee</span>
            </button>
          </div>
        </div>
      </div>

      {/* Feedback & Error */}
      {message && (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-semibold text-emerald-800">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
            <span>{message}</span>
          </div>
          <button type="button" onClick={() => setMessage("")} className="text-emerald-600 hover:text-emerald-800 cursor-pointer">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
      {error && (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-800">
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 text-rose-600 shrink-0" />
            <span>{error}</span>
          </div>
          <button type="button" onClick={() => setError("")} className="text-rose-600 hover:text-rose-800 cursor-pointer">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* 5 Compact Real-Data KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        {[
          { label: "Total Employees", value: summary?.totalEmployees ?? 0, tone: "border-blue-100 bg-white text-blue-700", icon: <Users className="h-4 w-4 text-blue-600" /> },
          { label: "Active Employees", value: summary?.activeEmployees ?? 0, tone: "border-emerald-100 bg-white text-emerald-700", icon: <UserCheck className="h-4 w-4 text-emerald-600" /> },
          { label: "Inactive Employees", value: summary?.inactiveEmployees ?? 0, tone: "border-slate-200 bg-white text-slate-600", icon: <ShieldAlert className="h-4 w-4 text-slate-500" /> },
          { label: "Active Assignments", value: summary?.activeAssignments ?? 0, tone: "border-teal-100 bg-white text-teal-700", icon: <Briefcase className="h-4 w-4 text-teal-600" /> },
          { label: "Branches w/ Employees", value: summary?.branchesWithEmployees ?? 0, tone: "border-violet-100 bg-white text-violet-700", icon: <Building2 className="h-4 w-4 text-violet-600" /> },
        ].map((card) => (
          <div key={card.label} className={`rounded-2xl border p-3.5 shadow-2xs ${card.tone}`}>
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">{card.label}</span>
              <div className="grid h-7 w-7 place-items-center rounded-lg bg-slate-50 border border-slate-100">{card.icon}</div>
            </div>
            <p className="mt-1.5 text-xl font-black">{card.value}</p>
          </div>
        ))}
      </div>

      {/* Search & Filters Bar */}
      <div className="rounded-2xl border border-blue-100/90 bg-white p-3.5 shadow-2xs space-y-2.5">
        <div className="flex flex-col lg:flex-row gap-2.5">
          <form onSubmit={handleSearchSubmit} className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-blue-500" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by Employee Name or EMP-XXXXX..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50/60 py-2 pl-9 pr-20 text-xs text-slate-800 outline-none focus:border-blue-500 focus:bg-white transition"
            />
            <button
              type="submit"
              className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded-lg bg-blue-600 hover:bg-blue-700 px-2.5 py-1 text-[11px] font-bold text-white cursor-pointer"
            >
              Search
            </button>
          </form>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <select
              value={departmentFilter}
              onChange={(e) => {
                setDepartmentFilter(e.target.value);
                setPositionFilter("");
              }}
              className="rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs font-medium text-slate-700 outline-none focus:border-blue-500"
            >
              <option value="">All Departments</option>
              {departments.map((d) => (
                <option key={d.id} value={d.id}>{d.name}</option>
              ))}
            </select>

            <select
              value={positionFilter}
              onChange={(e) => setPositionFilter(e.target.value)}
              className="rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs font-medium text-slate-700 outline-none focus:border-blue-500"
            >
              <option value="">All Job Positions</option>
              {availablePositionsForFilter.map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>

            {mode === "SUPER_ADMIN" && branches.length > 0 ? (
              <select
                value={branchFilter}
                onChange={(e) => setBranchFilter(e.target.value)}
                className="rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs font-medium text-slate-700 outline-none focus:border-blue-500"
              >
                <option value="">All Branches</option>
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>{b.name}</option>
                ))}
              </select>
            ) : null}

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs font-medium text-slate-700 outline-none focus:border-blue-500"
            >
              <option value="ALL">All Statuses</option>
              <option value="ACTIVE">Active Only</option>
              <option value="DISABLED">Inactive Only</option>
            </select>
          </div>
        </div>
      </div>

      {/* Directory Content: Loading / Empty / Table + Mobile Cards */}
      {loading ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center">
          <Loader2 className="mx-auto h-6 w-6 animate-spin text-blue-600" />
          <p className="mt-2 text-xs font-medium text-slate-500">Loading employees...</p>
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center">
          <div className="mx-auto grid h-11 w-11 place-items-center rounded-2xl bg-blue-50 text-blue-600">
            <Filter className="h-5 w-5" />
          </div>
          <p className="mt-3 text-sm font-bold text-slate-900">No employees found</p>
          <p className="mt-1 text-xs text-slate-500">Try clearing your filters or register a new employee.</p>
        </div>
      ) : (
        <>
          {/* Desktop / Laptop Table */}
          <div className="hidden md:block overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-2xs">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-100 bg-slate-50/80 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Employee ID</th>
                    <th className="px-4 py-3">Employee Name</th>
                    <th className="px-4 py-3">Phone</th>
                    <th className="px-4 py-3">Assigned Branches</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {items.map((emp) => (
                    <tr key={emp.id} className="hover:bg-blue-50/30 transition-colors">
                      <td className="px-4 py-3 font-mono text-[11px] font-bold text-blue-700 whitespace-nowrap">
                        {emp.employeeCode || "Pending"}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2.5">
                          <AdminAvatar photoUrl={emp.photoUrl} name={emp.name} size="xs" />
                          <div className="min-w-0">
                            <p className="font-bold text-slate-900 truncate">{emp.name}</p>
                            {emp.email && <p className="text-[10px] text-slate-500 truncate">{emp.email}</p>}
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-slate-600 whitespace-nowrap">{emp.phone}</td>
                      <td className="px-4 py-3">
                        {emp.assignedBranches.length > 0 ? (
                          <div className="flex flex-wrap gap-1">
                            {emp.assignedBranches.map((b) => (
                              <span key={b.id} className="rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-700">
                                {b.name}
                              </span>
                            ))}
                          </div>
                        ) : (
                          <span className="text-[11px] text-amber-600 font-medium">Unassigned</span>
                        )}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-bold border ${
                            emp.status === "ACTIVE"
                              ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                              : "bg-slate-100 text-slate-500 border-slate-200"
                          }`}
                        >
                          {emp.status === "ACTIVE" ? "Active" : "Inactive"}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => navigate(`${profileBase}/${emp.id}/profile`)}
                            className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-blue-50/70 hover:bg-blue-100 px-2.5 py-1 text-[11px] font-bold text-blue-700 cursor-pointer"
                          >
                            <Eye className="h-3 w-3" />
                            <span>Profile</span>
                          </button>
                          {emp.status === "ACTIVE" && (
                            <button
                              type="button"
                              onClick={() => {
                                setAssignTarget(emp);
                                setAssignSchoolId(defaultBranchId || branches[0]?.id || "");
                                setAssignDeptId(departments[0]?.id || "");
                                setAssignPosIds([]);
                              }}
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-slate-700 cursor-pointer"
                            >
                              <Plus className="h-3 w-3" />
                              <span>Assign</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setStatusTarget(emp);
                              setStatusReason("");
                            }}
                            className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold cursor-pointer ${
                              emp.status === "ACTIVE"
                                ? "border-rose-200 text-rose-600 hover:bg-rose-50"
                                : "border-emerald-200 text-emerald-700 hover:bg-emerald-50"
                            }`}
                          >
                            {emp.status === "ACTIVE" ? "Deactivate" : "Reactivate"}
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Mobile Responsive Cards */}
          <div className="grid gap-3 md:hidden">
            {items.map((emp) => (
              <div key={emp.id} className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-2xs space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <AdminAvatar photoUrl={emp.photoUrl} name={emp.name} size="sm" />
                    <div className="min-w-0">
                      <span className="font-mono text-[10px] font-bold text-blue-700">{emp.employeeCode || "Pending"}</span>
                      <h4 className="font-bold text-sm text-slate-900 truncate">{emp.name}</h4>
                      <p className="flex items-center gap-1 text-[11px] text-slate-500">
                        <Phone className="h-3 w-3" /> {emp.phone}
                      </p>
                    </div>
                  </div>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-bold border ${
                      emp.status === "ACTIVE"
                        ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                        : "bg-slate-100 text-slate-500 border-slate-200"
                    }`}
                  >
                    {emp.status === "ACTIVE" ? "Active" : "Inactive"}
                  </span>
                </div>

                <div className="flex flex-wrap gap-1">
                  {emp.assignedBranches.length > 0 ? (
                    emp.assignedBranches.map((b) => (
                      <span
                        key={b.id}
                        className="rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-700"
                      >
                        {b.name}
                      </span>
                    ))
                  ) : (
                    <span className="text-[11px] text-amber-600 font-medium">Unassigned</span>
                  )}
                </div>

                <div className="flex items-center gap-2 pt-2 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => navigate(`${profileBase}/${emp.id}/profile`)}
                    className="flex-1 rounded-xl bg-blue-600 py-1.5 text-xs font-bold text-white cursor-pointer"
                  >
                    View Profile
                  </button>
                  {emp.status === "ACTIVE" && (
                    <button
                      type="button"
                      onClick={() => {
                        setAssignTarget(emp);
                        setAssignSchoolId(defaultBranchId || branches[0]?.id || "");
                        setAssignDeptId(departments[0]?.id || "");
                        setAssignPosIds([]);
                      }}
                      className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 cursor-pointer"
                    >
                      Assign
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setStatusTarget(emp)}
                    className="rounded-xl border border-rose-200 px-3 py-1.5 text-xs font-semibold text-rose-600 cursor-pointer"
                  >
                    {emp.status === "ACTIVE" ? "Deact." : "React."}
                  </button>
                </div>
              </div>
            ))}
          </div>

          {/* Pagination */}
          <div className="flex items-center justify-between rounded-2xl border border-slate-200 bg-white px-4 py-2.5 text-xs text-slate-600">
            <span>
              Showing <strong>{items.length}</strong> of <strong>{total}</strong> employees · Page {page} of {totalPages}
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => void loadAll(page - 1)}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 font-semibold hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
              >
                <ChevronLeft className="h-3.5 w-3.5" /> Prev
              </button>
              <button
                type="button"
                disabled={page >= totalPages}
                onClick={() => void loadAll(page + 1)}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 font-semibold hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
              >
                Next <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </>
      )}

      {/* Create Employee Modal */}
      {createOpen && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/55 p-4 backdrop-blur-[2px] overflow-y-auto">
          <form onSubmit={handleCreateEmployee} className="w-full max-w-xl rounded-2xl bg-white p-5 sm:p-6 shadow-2xl border border-blue-100 space-y-4 my-auto">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-base font-bold text-slate-900">Register New Employee</h3>
                <p className="text-xs text-slate-500">Generates one permanent EMP-XXXXX ID. Branch and positions are optional.</p>
              </div>
              <button type="button" onClick={() => setCreateOpen(false)} className="text-slate-400 hover:text-slate-600 cursor-pointer">
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <label className="text-xs font-semibold text-slate-700">
                First Name *
                <input required value={createForm.firstName} onChange={(e) => setCreateForm({ ...createForm, firstName: e.target.value })} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs" />
              </label>
              <label className="text-xs font-semibold text-slate-700">
                Middle Name
                <input value={createForm.middleName} onChange={(e) => setCreateForm({ ...createForm, middleName: e.target.value })} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs" />
              </label>
              <label className="text-xs font-semibold text-slate-700">
                Last Name *
                <input required value={createForm.lastName} onChange={(e) => setCreateForm({ ...createForm, lastName: e.target.value })} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs" />
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="text-xs font-semibold text-slate-700">
                Phone *
                <input required value={createForm.phone} onChange={(e) => setCreateForm({ ...createForm, phone: e.target.value })} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs" />
              </label>
              <label className="text-xs font-semibold text-slate-700">
                Email
                <input type="email" value={createForm.email} onChange={(e) => setCreateForm({ ...createForm, email: e.target.value })} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs" />
              </label>
              <label className="text-xs font-semibold text-slate-700">
                National ID
                <input value={createForm.nationalId} onChange={(e) => setCreateForm({ ...createForm, nationalId: e.target.value })} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs" />
              </label>
              <label className="text-xs font-semibold text-slate-700">
                Gender
                <select value={createForm.gender} onChange={(e) => setCreateForm({ ...createForm, gender: e.target.value })} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs">
                  <option value="">Select gender</option>
                  <option value="MALE">Male</option>
                  <option value="FEMALE">Female</option>
                </select>
              </label>
            </div>

            {mode === "SUPER_ADMIN" && branches.length > 0 && (
              <label className="block text-xs font-semibold text-slate-700">
                Initial Branch (Optional)
                <select value={createForm.schoolId} onChange={(e) => setCreateForm({ ...createForm, schoolId: e.target.value })} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs">
                  <option value="">Save unassigned (assign branch later)</option>
                  {branches.map((b) => (
                    <option key={b.id} value={b.id}>{b.name}</option>
                  ))}
                </select>
              </label>
            )}

            {(createForm.schoolId || mode === "SCHOOL_ADMIN") && departments.length > 0 && (
              <div className="rounded-xl border border-blue-100 bg-blue-50/40 p-3 space-y-2 max-h-48 overflow-y-auto">
                <p className="text-[11px] font-bold text-slate-700">Initial Job Positions (Optional · Multi-select)</p>
                {departments.map((dept) => (
                  <div key={dept.id}>
                    <p className="text-[10px] font-bold uppercase tracking-wider text-blue-700">{dept.name}</p>
                    <div className="mt-1 flex flex-wrap gap-1.5">
                      {dept.positions.map((pos) => {
                        const checked = createForm.positionIds.includes(pos.id);
                        return (
                          <button
                            key={pos.id}
                            type="button"
                            onClick={() =>
                              setCreateForm((prev) => ({
                                ...prev,
                                positionIds: checked
                                  ? prev.positionIds.filter((id) => id !== pos.id)
                                  : [...prev.positionIds, pos.id],
                              }))
                            }
                            className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-semibold cursor-pointer ${
                              checked
                                ? "border-blue-600 bg-blue-600 text-white"
                                : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                            }`}
                          >
                            {checked && <Check className="h-3 w-3" />}
                            <span>{pos.name}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            )}

            <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={createForm.createLogin}
                onChange={(e) => setCreateForm({ ...createForm, createLogin: e.target.checked })}
                className="rounded border-slate-300"
              />
              <span>Create portal login & password setup link (requires email)</span>
            </label>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <button type="button" onClick={() => setCreateOpen(false)} className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 cursor-pointer">
                Cancel
              </button>
              <button type="submit" disabled={creating} className="rounded-xl bg-blue-600 hover:bg-blue-700 px-4 py-2 text-xs font-bold text-white disabled:opacity-60 cursor-pointer">
                {creating ? "Registering..." : "Create Employee"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Assign Branch & Multiple Positions Modal */}
      {assignTarget && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/55 p-4 backdrop-blur-[2px]">
          <form onSubmit={handleAssignPositions} className="w-full max-w-lg rounded-2xl bg-white p-5 sm:p-6 shadow-2xl border border-blue-100 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-base font-bold text-slate-900">Assign Branch & Job Positions</h3>
                <p className="text-xs text-slate-500">
                  {assignTarget.name} · <span className="font-mono font-bold text-blue-700">{assignTarget.employeeCode}</span>
                </p>
              </div>
              <button type="button" onClick={() => setAssignTarget(null)} className="text-slate-400 hover:text-slate-600 cursor-pointer">
                <X className="h-4 w-4" />
              </button>
            </div>

            {mode === "SUPER_ADMIN" && (
              <label className="block text-xs font-semibold text-slate-700">
                Target Branch *
                <select required value={assignSchoolId} onChange={(e) => setAssignSchoolId(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs">
                  <option value="">Select branch</option>
                  {branches.map((b) => (
                    <option key={b.id} value={b.id}>{b.name}</option>
                  ))}
                </select>
              </label>
            )}

            <label className="block text-xs font-semibold text-slate-700">
              Department *
              <select
                value={assignDeptId}
                onChange={(e) => {
                  setAssignDeptId(e.target.value);
                  setAssignPosIds([]);
                }}
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
              >
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>{d.name}</option>
                ))}
              </select>
            </label>

            <div>
              <p className="text-xs font-semibold text-slate-700 mb-1.5">Select One or More Job Positions *</p>
              <div className="flex flex-wrap gap-1.5">
                {(departments.find((d) => d.id === assignDeptId)?.positions || []).map((pos) => {
                  const selected = assignPosIds.includes(pos.id);
                  return (
                    <button
                      key={pos.id}
                      type="button"
                      onClick={() =>
                        setAssignPosIds((prev) =>
                          selected ? prev.filter((id) => id !== pos.id) : [...prev, pos.id],
                        )
                      }
                      className={`inline-flex items-center gap-1 rounded-xl border px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                        selected
                          ? "border-blue-600 bg-blue-600 text-white"
                          : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
                      }`}
                    >
                      {selected && <Check className="h-3.5 w-3.5" />}
                      <span>{pos.name}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <button type="button" onClick={() => setAssignTarget(null)} className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 cursor-pointer">
                Cancel
              </button>
              <button type="submit" disabled={assigning || assignPosIds.length === 0 || !assignSchoolId} className="rounded-xl bg-blue-600 hover:bg-blue-700 px-4 py-2 text-xs font-bold text-white disabled:opacity-60 cursor-pointer">
                {assigning ? "Assigning..." : "Confirm Assignment"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Deactivate / Reactivate Employee Confirmation Dialog */}
      {statusTarget && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/60 p-4 backdrop-blur-[2px]">
          <div className="w-full max-w-md rounded-2xl bg-white p-5 sm:p-6 shadow-2xl border border-slate-200 space-y-4">
            <div className="flex items-start gap-3">
              <div className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl ${statusTarget.status === "ACTIVE" ? "bg-rose-100 text-rose-600" : "bg-emerald-100 text-emerald-600"}`}>
                {statusTarget.status === "ACTIVE" ? <ShieldAlert className="h-5 w-5" /> : <ShieldCheck className="h-5 w-5" />}
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  {statusTarget.status === "ACTIVE" ? "Deactivate Employee?" : "Reactivate Employee?"}
                </h3>
                <p className="text-xs text-slate-500">
                  {statusTarget.name} ({statusTarget.employeeCode || "EMP"})
                </p>
              </div>
            </div>

            <p className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700 leading-relaxed">
              {statusTarget.status === "ACTIVE"
                ? "Deactivating this employee will end their active assignments, revoke portal access, and preserve all historical records and their EMP-XXXXX ID."
                : "Reactivating this employee restores their ACTIVE status while keeping their original EMP-XXXXX ID and complete history."}
            </p>

            {statusTarget.status === "ACTIVE" && (
              <label className="block text-xs font-semibold text-slate-700">
                Reason
                <input
                  value={statusReason}
                  onChange={(e) => setStatusReason(e.target.value)}
                  placeholder="Reason for deactivation..."
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
                />
              </label>
            )}

            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setStatusTarget(null)} className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 cursor-pointer">
                Cancel
              </button>
              <button
                type="button"
                disabled={togglingStatus}
                onClick={() => void handleToggleEmployeeStatus()}
                className={`rounded-xl px-4 py-2 text-xs font-bold text-white cursor-pointer ${
                  statusTarget.status === "ACTIVE" ? "bg-rose-600 hover:bg-rose-700" : "bg-emerald-600 hover:bg-emerald-700"
                }`}
              >
                {togglingStatus ? "Updating..." : statusTarget.status === "ACTIVE" ? "Yes, Deactivate" : "Yes, Reactivate"}
              </button>
            </div>
          </div>
        </div>
      )}

      {inviteLink && <PasswordLinkDialog email={inviteLink.email} name={inviteLink.name} url={inviteLink.url} onClose={() => setInviteLink(null)} />}
    </div>
  );
}
