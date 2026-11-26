import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  Award,
  Building2,
  Calendar,
  Check,
  CheckCircle2,
  Copy,
  Edit2,
  Eye,
  FileText,
  Mail,
  Phone,
  Plus,
  RefreshCw,
  Search,
  Shield,
  Trash2,
  Upload,
  UserCheck,
  UserPlus,
  Wallet,
  X,
} from "lucide-react";
import { api, SessionUser } from "../lib/api";
import { formatBranch } from "../lib/branchUtils";

export type SchoolAccountantItem = {
  id: string;
  publicId: string;
  userId: string;
  employeeId?: string | null;
  name: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  photoUrl?: string | null;
  qualification?: string | null;
  description?: string | null;
  dateOfBirth?: string | null;
  nationalId?: string | null;
  address?: string | null;
  status: string;
  userStatus: string;
  createdAt: string;
  branches: Array<{
    id: string;
    schoolId: string;
    schoolName: string;
    code: string;
    address?: string | null;
    status: string;
    assignedAt: string;
  }>;
};

function calculateAge(dobString?: string | null): number | null {
  if (!dobString) return null;
  const birth = new Date(dobString);
  if (Number.isNaN(birth.getTime())) return null;
  const diff = Date.now() - birth.getTime();
  const ageDate = new Date(diff);
  return Math.abs(ageDate.getUTCFullYear() - 1970);
}

function formatDate(val?: string | null): string {
  if (!val) return "—";
  const d = new Date(val);
  return Number.isNaN(d.getTime()) ? "—" : d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

export function SchoolAccountantsPage({ user }: { user?: SessionUser }) {
  const [accountants, setAccountants] = useState<SchoolAccountantItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  // Filters
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"ALL" | "ACTIVE" | "INVITED">("ALL");

  // Modals
  const [showAddModal, setShowAddModal] = useState(false);
  const [viewAccountant, setViewAccountant] = useState<SchoolAccountantItem | null>(null);
  const [editAccountant, setEditAccountant] = useState<SchoolAccountantItem | null>(null);
  const [removeAccountant, setRemoveAccountant] = useState<SchoolAccountantItem | null>(null);
  const [inviteModalData, setInviteModalData] = useState<{ email: string; path: string } | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);

  // Add form state
  const [addForm, setAddForm] = useState({
    firstName: "",
    middleName: "",
    lastName: "",
    email: "",
    phone: "",
    dateOfBirth: "",
    nationalId: "",
    qualification: "",
    description: "",
  });
  const [addPhotoFile, setAddPhotoFile] = useState<File | null>(null);
  const [addPhotoPreview, setAddPhotoPreview] = useState<string | null>(null);
  const [submittingAdd, setSubmittingAdd] = useState(false);

  // Edit form state
  const [editForm, setEditForm] = useState({
    firstName: "",
    middleName: "",
    lastName: "",
    phone: "",
    dateOfBirth: "",
    nationalId: "",
    qualification: "",
    description: "",
  });
  const [editPhotoFile, setEditPhotoFile] = useState<File | null>(null);
  const [editPhotoPreview, setEditPhotoPreview] = useState<string | null>(null);
  const [submittingEdit, setSubmittingEdit] = useState(false);

  const [actionLoadingId, setActionLoadingId] = useState<string | null>(null);
  const addFileInputRef = useRef<HTMLInputElement>(null);
  const editFileInputRef = useRef<HTMLInputElement>(null);

  async function loadAccountants() {
    setLoading(true);
    setError("");
    try {
      const data = await api<SchoolAccountantItem[]>("/api/v1/school/accountants");
      setAccountants(data || []);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Failed to load campus accountants.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadAccountants();
  }, []);

  // Filtered accountants
  const filtered = useMemo(() => {
    return accountants.filter((acc) => {
      if (statusFilter === "ACTIVE" && acc.userStatus !== "ACTIVE") return false;
      if (statusFilter === "INVITED" && acc.userStatus !== "INVITED") return false;
      if (!searchQuery.trim()) return true;
      const q = searchQuery.toLowerCase();
      const matchName = acc.name.toLowerCase().includes(q);
      const matchEmail = acc.email.toLowerCase().includes(q);
      const matchPhone = acc.phone.toLowerCase().includes(q);
      const matchId = acc.publicId.toLowerCase().includes(q);
      const matchQual = (acc.qualification || "").toLowerCase().includes(q);
      const matchNira = (acc.nationalId || "").toLowerCase().includes(q);
      return matchName || matchEmail || matchPhone || matchId || matchQual || matchNira;
    });
  }, [accountants, searchQuery, statusFilter]);

  // Metrics
  const metrics = useMemo(() => {
    const total = accountants.length;
    const active = accountants.filter((a) => a.userStatus === "ACTIVE").length;
    const pending = accountants.filter((a) => a.userStatus === "INVITED").length;
    const certified = accountants.filter((a) => Boolean(a.qualification?.trim())).length;
    return { total, active, pending, certified };
  }, [accountants]);

  // Handle Photo selection for Create
  function handleAddPhotoSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setAddPhotoFile(file);
    const reader = new FileReader();
    reader.onload = () => setAddPhotoPreview(reader.result as string);
    reader.readAsDataURL(file);
  }

  // Handle Photo selection for Edit
  function handleEditPhotoSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setEditPhotoFile(file);
    const reader = new FileReader();
    reader.onload = () => setEditPhotoPreview(reader.result as string);
    reader.readAsDataURL(file);
  }

  // Create Accountant
  async function handleCreateAccountant(e: React.FormEvent) {
    e.preventDefault();
    if (!addForm.firstName.trim() || !addForm.lastName.trim() || !addForm.email.trim() || !addForm.phone.trim()) {
      setError("Please fill all required fields marked with *.");
      return;
    }

    setSubmittingAdd(true);
    setError("");
    try {
      const res = await api<{ ok: boolean; id: string; publicId: string; email: string; setPasswordPath: string }>(
        "/api/v1/school/accountants",
        {
          method: "POST",
          body: JSON.stringify({
            firstName: addForm.firstName.trim(),
            middleName: addForm.middleName.trim() || null,
            lastName: addForm.lastName.trim(),
            email: addForm.email.trim().toLowerCase(),
            phone: addForm.phone.trim(),
            dateOfBirth: addForm.dateOfBirth || null,
            nationalId: addForm.nationalId.trim() || null,
            qualification: addForm.qualification.trim() || null,
            description: addForm.description.trim() || null,
          }),
        }
      );

      // If user uploaded a photo, upload it now
      if (addPhotoFile && res.id) {
        try {
          const formData = new FormData();
          formData.append("file", addPhotoFile);
          await api(`/api/v1/school/accountants/${res.id}/photo`, {
            method: "POST",
            body: formData,
          });
        } catch {
          // Photo upload warning non-fatal
        }
      }

      setShowAddModal(false);
      setAddForm({
        firstName: "",
        middleName: "",
        lastName: "",
        email: "",
        phone: "",
        dateOfBirth: "",
        nationalId: "",
        qualification: "",
        description: "",
      });
      setAddPhotoFile(null);
      setAddPhotoPreview(null);
      setNotice(`Accountant ${res.publicId} created successfully for your campus.`);

      // Show invite modal with generated onboarding link
      setInviteModalData({
        email: res.email,
        path: res.setPasswordPath,
      });

      await loadAccountants();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Failed to create accountant.");
    } finally {
      setSubmittingAdd(false);
    }
  }

  // Open Edit Modal
  function openEditModal(acc: SchoolAccountantItem) {
    setEditAccountant(acc);
    setEditForm({
      firstName: acc.firstName,
      middleName: "",
      lastName: acc.lastName,
      phone: acc.phone,
      dateOfBirth: acc.dateOfBirth ? acc.dateOfBirth.slice(0, 10) : "",
      nationalId: acc.nationalId || "",
      qualification: acc.qualification || "",
      description: acc.description || "",
    });
    setEditPhotoFile(null);
    setEditPhotoPreview(acc.photoUrl || null);
  }

  // Save Edit
  async function handleSaveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editAccountant) return;

    setSubmittingEdit(true);
    setError("");
    try {
      await api(`/api/v1/school/accountants/${editAccountant.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          firstName: editForm.firstName.trim(),
          middleName: editForm.middleName.trim() || null,
          lastName: editForm.lastName.trim(),
          phone: editForm.phone.trim(),
          dateOfBirth: editForm.dateOfBirth || null,
          nationalId: editForm.nationalId.trim() || null,
          qualification: editForm.qualification.trim() || null,
          description: editForm.description.trim() || null,
        }),
      });

      if (editPhotoFile) {
        const formData = new FormData();
        formData.append("file", editPhotoFile);
        await api(`/api/v1/school/accountants/${editAccountant.id}/photo`, {
          method: "POST",
          body: formData,
        });
      }

      setNotice(`Accountant ${editAccountant.publicId} details updated successfully.`);
      setEditAccountant(null);
      await loadAccountants();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Failed to update accountant.");
    } finally {
      setSubmittingEdit(false);
    }
  }

  // Re-invite
  async function handleReinvite(acc: SchoolAccountantItem) {
    setActionLoadingId(acc.id);
    setError("");
    try {
      const res = await api<{ ok: boolean; email: string; setPasswordPath: string }>(
        `/api/v1/school/accountants/${acc.id}/reinvite`,
        { method: "POST" }
      );
      setInviteModalData({
        email: res.email,
        path: res.setPasswordPath,
      });
      setNotice(`New onboarding invite link generated for ${acc.name}.`);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Failed to generate invite link.");
    } finally {
      setActionLoadingId(null);
    }
  }

  // Remove from branch
  async function handleConfirmRemove() {
    if (!removeAccountant) return;
    setActionLoadingId(removeAccountant.id);
    setError("");
    try {
      await api(`/api/v1/school/accountants/${removeAccountant.id}/remove-branch`, {
        method: "DELETE",
      });
      setNotice(`Accountant ${removeAccountant.publicId} has been removed from this campus.`);
      setRemoveAccountant(null);
      await loadAccountants();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Failed to remove accountant.");
    } finally {
      setActionLoadingId(null);
    }
  }

  function copyInviteUrl(path: string) {
    const fullUrl = `${window.location.origin}${path}`;
    navigator.clipboard.writeText(fullUrl);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2500);
  }

  const campusTitle = formatBranch(user?.school?.name).fullTitleSomali || user?.school?.name || "Campus";

  return (
    <div className="space-y-4 sm:space-y-5 pb-12 animate-in fade-in duration-200">
      {/* Alert Notices */}
      {notice && (
        <div className="flex items-center justify-between rounded-xl bg-emerald-50 border border-emerald-200/90 p-3 sm:p-3.5 text-xs sm:text-sm font-medium text-emerald-800 shadow-2xs">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
            <span>{notice}</span>
          </div>
          <button type="button" onClick={() => setNotice("")} className="text-emerald-500 hover:text-emerald-700 cursor-pointer">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {error && (
        <div className="flex items-center justify-between rounded-xl bg-rose-50 border border-rose-200/90 p-3 sm:p-3.5 text-xs sm:text-sm font-medium text-rose-700 shadow-2xs">
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
          <button type="button" onClick={() => setError("")} className="text-rose-500 hover:text-rose-700 cursor-pointer">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Header Soft UI Card */}
      <div className="rounded-2xl border border-slate-200/80 bg-white p-4 sm:p-5 shadow-2xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold text-blue-600">
              <Building2 className="h-3.5 w-3.5" />
              <span>{campusTitle}</span>
              <span className="text-slate-300">/</span>
              <span className="text-slate-600">Financial Administration</span>
            </div>
            <h1 className="text-xl sm:text-2xl font-black tracking-tight text-slate-900 mt-0.5">
              Campus Accountants
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              Manage financial officers, campus tuition fee credentials, and branch accounting staff.
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => loadAccountants()}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200/90 bg-slate-50/70 hover:bg-slate-100 text-slate-700 text-xs font-semibold shadow-2xs transition"
              title="Refresh Accountant List"
            >
              <RefreshCw className={`h-3.5 w-3.5 text-slate-500 ${loading ? "animate-spin" : ""}`} />
              <span className="hidden sm:inline">Refresh</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setError("");
                setShowAddModal(true);
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-sm transition active:scale-[0.98]"
            >
              <Plus className="h-4 w-4" />
              <span>Add New Accountant</span>
            </button>
          </div>
        </div>

        {/* 4 Compact Soft UI Metric Cards */}
        <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4 sm:gap-3">
          <div className="flex items-center justify-between p-3 rounded-xl border border-blue-200/70 bg-gradient-to-r from-blue-50/50 to-slate-50/40">
            <div className="min-w-0">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block truncate">Total Accountants</span>
              <div className="flex items-baseline gap-1 mt-0.5">
                <span className="text-base sm:text-lg font-black text-slate-900 leading-none">{metrics.total}</span>
                <span className="text-[10px] font-medium text-slate-400">officers</span>
              </div>
            </div>
            <div className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-blue-100/80 text-blue-700">
              <Wallet className="h-3.5 w-3.5" />
            </div>
          </div>

          <div className="flex items-center justify-between p-3 rounded-xl border border-emerald-200/70 bg-gradient-to-r from-emerald-50/50 to-slate-50/40">
            <div className="min-w-0">
              <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-700/80 block truncate">Active Portals</span>
              <div className="flex items-baseline gap-1 mt-0.5">
                <span className="text-base sm:text-lg font-black text-emerald-700 leading-none">{metrics.active}</span>
                <span className="text-[10px] font-medium text-emerald-600/80">logged in</span>
              </div>
            </div>
            <div className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-emerald-100/80 text-emerald-700">
              <UserCheck className="h-3.5 w-3.5" />
            </div>
          </div>

          <div className="flex items-center justify-between p-3 rounded-xl border border-amber-200/70 bg-gradient-to-r from-amber-50/50 to-slate-50/40">
            <div className="min-w-0">
              <span className="text-[10px] font-bold uppercase tracking-wider text-amber-700/80 block truncate">Pending Invites</span>
              <div className="flex items-baseline gap-1 mt-0.5">
                <span className="text-base sm:text-lg font-black text-amber-700 leading-none">{metrics.pending}</span>
                <span className="text-[10px] font-medium text-amber-600/80">awaiting setup</span>
              </div>
            </div>
            <div className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-amber-100/80 text-amber-700">
              <Mail className="h-3.5 w-3.5" />
            </div>
          </div>

          <div className="flex items-center justify-between p-3 rounded-xl border border-indigo-200/70 bg-gradient-to-r from-indigo-50/50 to-slate-50/40">
            <div className="min-w-0">
              <span className="text-[10px] font-bold uppercase tracking-wider text-indigo-700/80 block truncate">Certified / CPA</span>
              <div className="flex items-baseline gap-1 mt-0.5">
                <span className="text-base sm:text-lg font-black text-indigo-700 leading-none">{metrics.certified}</span>
                <span className="text-[10px] font-medium text-indigo-500/80">qualified</span>
              </div>
            </div>
            <div className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-indigo-100/80 text-indigo-700">
              <Award className="h-3.5 w-3.5" />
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
            placeholder="Search name, ACC ID, phone, email, NIRA, or qualification..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
        </div>

        <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-lg text-xs font-semibold text-slate-600">
          <button
            type="button"
            onClick={() => setStatusFilter("ALL")}
            className={`px-2.5 py-1 rounded-md transition ${statusFilter === "ALL" ? "bg-white text-blue-600 shadow-2xs font-bold" : "hover:text-slate-900"}`}
          >
            All ({accountants.length})
          </button>
          <button
            type="button"
            onClick={() => setStatusFilter("ACTIVE")}
            className={`px-2.5 py-1 rounded-md transition ${statusFilter === "ACTIVE" ? "bg-white text-emerald-600 shadow-2xs font-bold" : "hover:text-slate-900"}`}
          >
            Active ({metrics.active})
          </button>
          <button
            type="button"
            onClick={() => setStatusFilter("INVITED")}
            className={`px-2.5 py-1 rounded-md transition ${statusFilter === "INVITED" ? "bg-white text-amber-600 shadow-2xs font-bold" : "hover:text-slate-900"}`}
          >
            Pending ({metrics.pending})
          </button>
        </div>
      </div>

      {/* Accountants Table / Cards */}
      <div className="rounded-2xl border border-slate-200/90 bg-white shadow-2xs overflow-hidden">
        {loading ? (
          <div className="py-16 text-center text-xs text-slate-400">Loading campus accountants...</div>
        ) : filtered.length === 0 ? (
          <div className="py-16 text-center text-xs text-slate-400 space-y-2">
            <Wallet className="h-8 w-8 mx-auto text-slate-300 stroke-1" />
            <div className="font-semibold text-slate-600">No accountants found</div>
            <p className="text-slate-400">
              {searchQuery || statusFilter !== "ALL"
                ? "Try adjusting your search query or filters."
                : "No accountants assigned to this campus yet. Click '+ Add New Accountant' to add one."}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50/70 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  <th className="py-3 px-4">Accountant</th>
                  <th className="py-3 px-4">Contact Information</th>
                  <th className="py-3 px-4">Qualifications</th>
                  <th className="py-3 px-4">Campus Assignment</th>
                  <th className="py-3 px-4">Portal Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((acc) => {
                  const age = calculateAge(acc.dateOfBirth);
                  return (
                    <tr key={acc.id} className="hover:bg-slate-50/60 transition">
                      {/* Name & Avatar */}
                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="flex items-center gap-3">
                          <div className="h-9 w-9 rounded-full bg-blue-100 text-blue-700 font-bold flex items-center justify-center shrink-0 overflow-hidden border border-blue-200 shadow-2xs">
                            {acc.photoUrl ? (
                              <img src={acc.photoUrl} alt={acc.name} className="h-full w-full object-cover" />
                            ) : (
                              <span>{acc.firstName[0]?.toUpperCase()}{acc.lastName[0]?.toUpperCase()}</span>
                            )}
                          </div>
                          <div>
                            <div className="font-bold text-slate-900 text-xs sm:text-sm">{acc.name}</div>
                            <div className="flex items-center gap-1.5 mt-0.5">
                              <span className="font-mono text-[10px] font-semibold text-blue-600 bg-blue-50 px-1.5 py-0.5 rounded border border-blue-100">
                                {acc.publicId}
                              </span>
                              {age && (
                                <span className="text-[10px] text-slate-400 font-medium">
                                  Age: {age} yrs
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                      </td>

                      {/* Contact */}
                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="space-y-0.5">
                          <div className="flex items-center gap-1.5 text-slate-700">
                            <Mail className="h-3 w-3 text-slate-400 shrink-0" />
                            <span className="font-mono text-[11px]">{acc.email}</span>
                          </div>
                          <div className="flex items-center gap-1.5 text-slate-600">
                            <Phone className="h-3 w-3 text-slate-400 shrink-0" />
                            <span className="text-[11px]">{acc.phone}</span>
                          </div>
                          {acc.nationalId && (
                            <div className="text-[10px] text-slate-400">
                              NIRA: <span className="font-mono">{acc.nationalId}</span>
                            </div>
                          )}
                        </div>
                      </td>

                      {/* Qualification */}
                      <td className="py-3 px-4 whitespace-nowrap">
                        {acc.qualification ? (
                          <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-indigo-50 border border-indigo-200 text-indigo-700 font-medium text-[11px]">
                            <Award className="h-3 w-3 shrink-0" />
                            <span>{acc.qualification}</span>
                          </div>
                        ) : (
                          <span className="text-slate-400 text-[11px] italic">General Officer</span>
                        )}
                        {acc.description && (
                          <p className="text-[10px] text-slate-400 line-clamp-1 max-w-[180px] mt-0.5">
                            {acc.description}
                          </p>
                        )}
                      </td>

                      {/* Campus Assignment */}
                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="flex items-center gap-1.5 text-slate-800 font-medium">
                          <Building2 className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                          <span>{campusTitle}</span>
                        </div>
                        <div className="text-[10px] text-slate-400 mt-0.5">
                          Assigned: {formatDate(acc.branches[0]?.assignedAt || acc.createdAt)}
                        </div>
                      </td>

                      {/* Portal Status */}
                      <td className="py-3 px-4 whitespace-nowrap">
                        {acc.userStatus === "ACTIVE" ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 font-bold text-[10px] border border-emerald-200">
                            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
                            Active Portal
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 font-bold text-[10px] border border-amber-200">
                            <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
                            Pending Invite
                          </span>
                        )}
                      </td>

                      {/* Actions */}
                      <td className="py-3 px-4 whitespace-nowrap text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setViewAccountant(acc)}
                            className="p-1.5 rounded-lg text-slate-600 hover:text-blue-600 hover:bg-blue-50 border border-slate-200 transition"
                            title="View Full Profile"
                          >
                            <Eye className="h-3.5 w-3.5" />
                          </button>

                          <button
                            type="button"
                            onClick={() => openEditModal(acc)}
                            className="p-1.5 rounded-lg text-slate-600 hover:text-blue-600 hover:bg-blue-50 border border-slate-200 transition"
                            title="Edit Details"
                          >
                            <Edit2 className="h-3.5 w-3.5" />
                          </button>

                          {acc.userStatus === "INVITED" && (
                            <button
                              type="button"
                              onClick={() => handleReinvite(acc)}
                              disabled={actionLoadingId === acc.id}
                              className="p-1.5 rounded-lg text-amber-600 hover:text-amber-700 hover:bg-amber-50 border border-amber-200 transition"
                              title="Reissue / Copy Invite Link"
                            >
                              <Copy className="h-3.5 w-3.5" />
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => setRemoveAccountant(acc)}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 border border-slate-200 transition"
                            title="Remove from Campus"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* ======================================================== */}
      {/* 1. ADD ACCOUNTANT MODAL */}
      {/* ======================================================== */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 p-3 sm:p-4 backdrop-blur-xs animate-in fade-in duration-200">
          <div className="w-full max-w-xl max-h-[92vh] overflow-y-auto rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <div className="grid h-9 w-9 place-items-center rounded-xl bg-blue-50 text-blue-600 border border-blue-100">
                  <UserPlus className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="text-base sm:text-lg font-bold text-slate-900">Add Campus Accountant</h3>
                  <p className="text-xs text-slate-500">Register new financial officer for {campusTitle}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="text-slate-400 hover:text-slate-600 p-1 rounded-lg"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleCreateAccountant} className="space-y-4">
              {/* Photo Upload preview */}
              <div className="flex items-center gap-4 p-3 rounded-xl bg-slate-50/70 border border-slate-200/80">
                <div className="relative h-14 w-14 rounded-full bg-white border border-slate-300 flex items-center justify-center shrink-0 overflow-hidden shadow-2xs">
                  {addPhotoPreview ? (
                    <img src={addPhotoPreview} alt="Preview" className="h-full w-full object-cover" />
                  ) : (
                    <Wallet className="h-6 w-6 text-slate-400" />
                  )}
                </div>
                <div>
                  <span className="text-xs font-bold text-slate-800 block">Profile Picture (Optional)</span>
                  <p className="text-[11px] text-slate-400">JPEG, PNG or WEBP up to 5MB</p>
                  <input
                    ref={addFileInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className="hidden"
                    onChange={handleAddPhotoSelect}
                  />
                  <button
                    type="button"
                    onClick={() => addFileInputRef.current?.click()}
                    className="mt-1 inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-white border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition"
                  >
                    <Upload className="h-3 w-3" />
                    <span>Choose Photo</span>
                  </button>
                </div>
              </div>

              {/* Name Fields */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">First Name *</label>
                  <input
                    className="w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3 py-2 text-xs text-slate-800 focus:border-blue-500 focus:bg-white focus:outline-none"
                    placeholder="e.g. Maryan"
                    value={addForm.firstName}
                    onChange={(e) => setAddForm({ ...addForm, firstName: e.target.value })}
                    required
                  />
                </div>
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">Middle Name</label>
                  <input
                    className="w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3 py-2 text-xs text-slate-800 focus:border-blue-500 focus:bg-white focus:outline-none"
                    placeholder="e.g. Ali"
                    value={addForm.middleName}
                    onChange={(e) => setAddForm({ ...addForm, middleName: e.target.value })}
                  />
                </div>
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">Last Name *</label>
                  <input
                    className="w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3 py-2 text-xs text-slate-800 focus:border-blue-500 focus:bg-white focus:outline-none"
                    placeholder="e.g. Warsame"
                    value={addForm.lastName}
                    onChange={(e) => setAddForm({ ...addForm, lastName: e.target.value })}
                    required
                  />
                </div>
              </div>

              {/* Credentials */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">Accountant Login Email *</label>
                  <input
                    type="email"
                    className="w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3 py-2 text-xs text-slate-800 focus:border-blue-500 focus:bg-white focus:outline-none"
                    placeholder="accountant@school.com"
                    value={addForm.email}
                    onChange={(e) => setAddForm({ ...addForm, email: e.target.value })}
                    required
                  />
                </div>
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">Phone Number *</label>
                  <input
                    className="w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3 py-2 text-xs text-slate-800 focus:border-blue-500 focus:bg-white focus:outline-none"
                    placeholder="+252 61 XXX XXXX"
                    value={addForm.phone}
                    onChange={(e) => setAddForm({ ...addForm, phone: e.target.value })}
                    required
                  />
                </div>
              </div>

              {/* Optional Fields: DOB, NIRA */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">Date of Birth / Age (Optional)</label>
                  <input
                    type="date"
                    className="w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3 py-2 text-xs text-slate-800 focus:border-blue-500 focus:bg-white focus:outline-none"
                    value={addForm.dateOfBirth}
                    onChange={(e) => setAddForm({ ...addForm, dateOfBirth: e.target.value })}
                  />
                </div>
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">National ID / NIRA (Optional)</label>
                  <input
                    className="w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3 py-2 text-xs text-slate-800 focus:border-blue-500 focus:bg-white focus:outline-none font-mono"
                    placeholder="e.g. SOM-998877"
                    value={addForm.nationalId}
                    onChange={(e) => setAddForm({ ...addForm, nationalId: e.target.value })}
                  />
                </div>
              </div>

              {/* Qualifications */}
              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">Professional Qualifications (Optional)</label>
                <input
                  className="w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3 py-2 text-xs text-slate-800 focus:border-blue-500 focus:bg-white focus:outline-none"
                  placeholder="e.g. B.Sc. in Accounting & Finance, Certified Public Accountant (CPA)"
                  value={addForm.qualification}
                  onChange={(e) => setAddForm({ ...addForm, qualification: e.target.value })}
                />
              </div>

              {/* Description */}
              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">Description / Notes (Optional)</label>
                <textarea
                  rows={2}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3 py-2 text-xs text-slate-800 focus:border-blue-500 focus:bg-white focus:outline-none"
                  placeholder="Institutional responsibilities, fee management experience..."
                  value={addForm.description}
                  onChange={(e) => setAddForm({ ...addForm, description: e.target.value })}
                />
              </div>

              {/* Automatic Campus Assignment note */}
              <div className="p-3 rounded-xl bg-blue-50/60 border border-blue-200 text-xs text-blue-800 flex items-start gap-2">
                <Shield className="h-4 w-4 text-blue-600 shrink-0 mt-0.5" />
                <div>
                  <span className="font-bold">Campus Auto-Assignment:</span> This accountant will be automatically assigned to <span className="font-semibold">{campusTitle}</span>. They will appear in the central Super Admin directory, but as a School Admin, you manage their campus credentials exclusively.
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submittingAdd}
                  className="px-5 py-2 rounded-xl bg-blue-600 text-xs font-bold text-white hover:bg-blue-700 shadow-sm transition active:scale-[0.98] disabled:opacity-50"
                >
                  {submittingAdd ? "Creating..." : "Create Accountant"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ======================================================== */}
      {/* 2. VIEW PROFILE MODAL */}
      {/* ======================================================== */}
      {viewAccountant && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 p-3 sm:p-4 backdrop-blur-xs animate-in fade-in duration-200">
          <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <div className="grid h-8 w-8 place-items-center rounded-lg bg-blue-50 text-blue-600 border border-blue-100">
                  <Wallet className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900">Accountant Profile</h3>
                  <p className="text-xs text-slate-500 font-mono">{viewAccountant.publicId}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setViewAccountant(null)}
                className="text-slate-400 hover:text-slate-600 p-1 rounded-lg"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Profile Header */}
            <div className="flex items-center gap-4 p-3.5 rounded-2xl bg-gradient-to-r from-blue-50/70 via-slate-50/40 to-white border border-blue-100">
              <div className="h-16 w-16 rounded-full bg-blue-100 text-blue-700 font-bold text-lg flex items-center justify-center shrink-0 overflow-hidden border-2 border-white shadow-sm">
                {viewAccountant.photoUrl ? (
                  <img src={viewAccountant.photoUrl} alt={viewAccountant.name} className="h-full w-full object-cover" />
                ) : (
                  <span>{viewAccountant.firstName[0]?.toUpperCase()}{viewAccountant.lastName[0]?.toUpperCase()}</span>
                )}
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <h4 className="font-black text-base text-slate-900 truncate">{viewAccountant.name}</h4>
                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${viewAccountant.userStatus === "ACTIVE" ? "bg-emerald-50 text-emerald-700 border-emerald-200" : "bg-amber-50 text-amber-700 border-amber-200"}`}>
                    {viewAccountant.userStatus === "ACTIVE" ? "Active" : "Invited"}
                  </span>
                </div>
                <p className="text-xs text-slate-500 font-medium">Financial Officer · {campusTitle}</p>
                <div className="mt-1 flex items-center gap-3 text-xs text-slate-600 font-mono">
                  <span>{viewAccountant.email}</span>
                </div>
              </div>
            </div>

            {/* Details Grid */}
            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <div className="p-2.5 rounded-xl border border-slate-100 bg-slate-50/50">
                <span className="text-[10px] uppercase font-bold text-slate-400 block">Phone</span>
                <span className="font-semibold text-slate-800">{viewAccountant.phone || "—"}</span>
              </div>
              <div className="p-2.5 rounded-xl border border-slate-100 bg-slate-50/50">
                <span className="text-[10px] uppercase font-bold text-slate-400 block">Age / Date of Birth</span>
                <span className="font-semibold text-slate-800">
                  {calculateAge(viewAccountant.dateOfBirth) ? `${calculateAge(viewAccountant.dateOfBirth)} years (${formatDate(viewAccountant.dateOfBirth)})` : "Not Provided"}
                </span>
              </div>
              <div className="p-2.5 rounded-xl border border-slate-100 bg-slate-50/50">
                <span className="text-[10px] uppercase font-bold text-slate-400 block">National ID / NIRA</span>
                <span className="font-mono font-semibold text-slate-800">{viewAccountant.nationalId || "Not Provided"}</span>
              </div>
              <div className="p-2.5 rounded-xl border border-slate-100 bg-slate-50/50">
                <span className="text-[10px] uppercase font-bold text-slate-400 block">Campus Assignment</span>
                <span className="font-semibold text-blue-700">{campusTitle}</span>
              </div>
            </div>

            {/* Qualification */}
            {viewAccountant.qualification && (
              <div className="p-3 rounded-xl border border-indigo-100 bg-indigo-50/50 text-xs">
                <span className="text-[10px] uppercase font-bold text-indigo-700 block mb-0.5">Professional Qualification</span>
                <div className="flex items-center gap-1.5 font-bold text-indigo-900">
                  <Award className="h-4 w-4 text-indigo-600 shrink-0" />
                  <span>{viewAccountant.qualification}</span>
                </div>
              </div>
            )}

            {/* Description */}
            {viewAccountant.description && (
              <div className="p-3 rounded-xl border border-slate-100 bg-slate-50/50 text-xs">
                <span className="text-[10px] uppercase font-bold text-slate-400 block mb-0.5">Description / Bio</span>
                <p className="text-slate-700 leading-relaxed">{viewAccountant.description}</p>
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => {
                  const target = viewAccountant;
                  setViewAccountant(null);
                  openEditModal(target);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition"
              >
                <Edit2 className="h-3.5 w-3.5" />
                <span>Edit Profile</span>
              </button>
              <button
                type="button"
                onClick={() => setViewAccountant(null)}
                className="px-4 py-1.5 rounded-xl bg-slate-900 text-xs font-bold text-white hover:bg-slate-800 transition"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ======================================================== */}
      {/* 3. EDIT ACCOUNTANT MODAL */}
      {/* ======================================================== */}
      {editAccountant && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 p-3 sm:p-4 backdrop-blur-xs animate-in fade-in duration-200">
          <div className="w-full max-w-xl max-h-[92vh] overflow-y-auto rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <div className="grid h-8 w-8 place-items-center rounded-lg bg-blue-50 text-blue-600 border border-blue-100">
                  <Edit2 className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900">Edit Accountant Details</h3>
                  <p className="text-xs text-slate-500 font-mono">{editAccountant.publicId} ({editAccountant.email})</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setEditAccountant(null)}
                className="text-slate-400 hover:text-slate-600 p-1 rounded-lg"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSaveEdit} className="space-y-4">
              {/* Photo Upload */}
              <div className="flex items-center gap-4 p-3 rounded-xl bg-slate-50/70 border border-slate-200/80">
                <div className="relative h-14 w-14 rounded-full bg-white border border-slate-300 flex items-center justify-center shrink-0 overflow-hidden shadow-2xs">
                  {editPhotoPreview ? (
                    <img src={editPhotoPreview} alt="Preview" className="h-full w-full object-cover" />
                  ) : (
                    <Wallet className="h-6 w-6 text-slate-400" />
                  )}
                </div>
                <div>
                  <span className="text-xs font-bold text-slate-800 block">Change Photo</span>
                  <input
                    ref={editFileInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className="hidden"
                    onChange={handleEditPhotoSelect}
                  />
                  <button
                    type="button"
                    onClick={() => editFileInputRef.current?.click()}
                    className="mt-1 inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-white border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition"
                  >
                    <Upload className="h-3 w-3" />
                    <span>Upload New Photo</span>
                  </button>
                </div>
              </div>

              {/* Names */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">First Name *</label>
                  <input
                    className="w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3 py-2 text-xs text-slate-800 focus:border-blue-500 focus:bg-white focus:outline-none"
                    value={editForm.firstName}
                    onChange={(e) => setEditForm({ ...editForm, firstName: e.target.value })}
                    required
                  />
                </div>
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">Last Name *</label>
                  <input
                    className="w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3 py-2 text-xs text-slate-800 focus:border-blue-500 focus:bg-white focus:outline-none"
                    value={editForm.lastName}
                    onChange={(e) => setEditForm({ ...editForm, lastName: e.target.value })}
                    required
                  />
                </div>
              </div>

              {/* Phone & NIRA */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">Phone *</label>
                  <input
                    className="w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3 py-2 text-xs text-slate-800 focus:border-blue-500 focus:bg-white focus:outline-none"
                    value={editForm.phone}
                    onChange={(e) => setEditForm({ ...editForm, phone: e.target.value })}
                    required
                  />
                </div>
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">National ID / NIRA</label>
                  <input
                    className="w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3 py-2 text-xs text-slate-800 focus:border-blue-500 focus:bg-white focus:outline-none font-mono"
                    value={editForm.nationalId}
                    onChange={(e) => setEditForm({ ...editForm, nationalId: e.target.value })}
                  />
                </div>
              </div>

              {/* DOB & Qualifications */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">Date of Birth</label>
                  <input
                    type="date"
                    className="w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3 py-2 text-xs text-slate-800 focus:border-blue-500 focus:bg-white focus:outline-none"
                    value={editForm.dateOfBirth}
                    onChange={(e) => setEditForm({ ...editForm, dateOfBirth: e.target.value })}
                  />
                </div>
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">Qualification</label>
                  <input
                    className="w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3 py-2 text-xs text-slate-800 focus:border-blue-500 focus:bg-white focus:outline-none"
                    placeholder="e.g. CPA, B.Sc"
                    value={editForm.qualification}
                    onChange={(e) => setEditForm({ ...editForm, qualification: e.target.value })}
                  />
                </div>
              </div>

              {/* Description */}
              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">Description / Notes</label>
                <textarea
                  rows={2}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3 py-2 text-xs text-slate-800 focus:border-blue-500 focus:bg-white focus:outline-none"
                  value={editForm.description}
                  onChange={(e) => setEditForm({ ...editForm, description: e.target.value })}
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setEditAccountant(null)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submittingEdit}
                  className="px-5 py-2 rounded-xl bg-blue-600 text-xs font-bold text-white hover:bg-blue-700 shadow-sm transition active:scale-[0.98] disabled:opacity-50"
                >
                  {submittingEdit ? "Saving..." : "Save Changes"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ======================================================== */}
      {/* 4. ONBOARDING INVITE LINK MODAL */}
      {/* ======================================================== */}
      {inviteModalData && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 p-3 sm:p-4 backdrop-blur-xs animate-in fade-in duration-200">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <div className="grid h-8 w-8 place-items-center rounded-lg bg-emerald-50 text-emerald-600 border border-emerald-100">
                  <CheckCircle2 className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900">Portal Onboarding Link</h3>
                  <p className="text-xs text-slate-500">{inviteModalData.email}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setInviteModalData(null)}
                className="text-slate-400 hover:text-slate-600 p-1 rounded-lg"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <p className="text-xs text-slate-600 leading-relaxed">
              Share this secure portal setup link with the accountant. They will use it to create their password and access the campus fees portal.
            </p>

            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/90 space-y-2">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">Password Setup URL</span>
              <div className="flex items-center gap-2">
                <input
                  readOnly
                  className="flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-800 font-mono select-all focus:outline-none"
                  value={`${window.location.origin}${inviteModalData.path}`}
                />
                <button
                  type="button"
                  onClick={() => copyInviteUrl(inviteModalData.path)}
                  className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-bold transition shadow-2xs ${copiedLink ? "bg-emerald-600 text-white" : "bg-blue-600 hover:bg-blue-700 text-white"
                    }`}
                >
                  {copiedLink ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  <span>{copiedLink ? "Copied!" : "Copy"}</span>
                </button>
              </div>
            </div>

            <div className="flex items-center justify-end pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setInviteModalData(null)}
                className="px-4 py-1.5 rounded-xl bg-slate-900 text-xs font-bold text-white hover:bg-slate-800 transition"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ======================================================== */}
      {/* 5. REMOVE CONFIRMATION MODAL */}
      {/* ======================================================== */}
      {removeAccountant && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 p-3 sm:p-4 backdrop-blur-xs animate-in fade-in duration-200">
          <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-5 shadow-xl space-y-3">
            <div className="flex items-center gap-3">
              <div className="grid h-10 w-10 place-items-center rounded-xl bg-rose-50 text-rose-600 border border-rose-100 shrink-0">
                <Trash2 className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900">Remove from Campus?</h3>
                <p className="text-xs text-slate-500 font-mono">{removeAccountant.publicId}</p>
              </div>
            </div>

            <p className="text-xs text-slate-600 leading-relaxed">
              Are you sure you want to remove <span className="font-bold text-slate-900">{removeAccountant.name}</span> from <span className="font-semibold">{campusTitle}</span>? They will no longer have access to manage tuition fees or financial records at this branch.
            </p>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setRemoveAccountant(null)}
                className="px-3.5 py-1.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmRemove}
                disabled={actionLoadingId === removeAccountant.id}
                className="px-4 py-1.5 rounded-xl bg-rose-600 text-xs font-bold text-white hover:bg-rose-700 transition disabled:opacity-50"
              >
                {actionLoadingId === removeAccountant.id ? "Removing..." : "Remove Accountant"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
