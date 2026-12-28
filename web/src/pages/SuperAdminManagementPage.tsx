import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Copy,
  KeyRound,
  Mail,
  Pencil,
  Phone,
  Plus,
  RefreshCw,
  Search,
  Shield,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
  UserPlus,
  Users,
  X,
  XCircle,
} from "lucide-react";
import { api, type SessionUser } from "../lib/api";

export type SuperAdminAccount = {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  name: string;
  phone: string | null;
  status: "INVITED" | "ACTIVE" | "DISABLED" | string;
  hasPassword: boolean;
  invitedBy: string;
  invitationCreatedAt: string | null;
  invitationExpiresAt: string | null;
  invitationUsedAt: string | null;
  activatedAt: string | null;
  lastActivityAt: string | null;
  createdAt: string;
};

export type SuperAdminAuditEvent = {
  id: string;
  action: string;
  entityType: string;
  entityId: string | null;
  summary: string;
  createdAt: string;
  actor: {
    id: string;
    name: string;
    email: string;
    role: string;
  };
};

type ListResponse = {
  superAdmins: SuperAdminAccount[];
  auditEvents: SuperAdminAuditEvent[];
};

const ACTION_META: Record<string, { label: string; badge: string }> = {
  SUPERADMIN_ACCOUNT_INVITED: { label: "Invited", badge: "bg-indigo-50 text-indigo-700 border-indigo-200" },
  SUPERADMIN_INVITATION_EMAIL_SENT: { label: "Email Sent", badge: "bg-teal-50 text-teal-700 border-teal-200" },
  SUPERADMIN_INVITATION_EMAIL_FAILED: { label: "Email Failed", badge: "bg-amber-50 text-amber-700 border-amber-200" },
  SUPERADMIN_INVITATION_RESENT: { label: "Invitation Resent", badge: "bg-blue-50 text-blue-700 border-blue-200" },
  SUPERADMIN_RESET_LINK_ISSUED: { label: "Reset Link Issued", badge: "bg-indigo-50 text-indigo-700 border-indigo-200" },
  SUPERADMIN_ACCOUNT_UPDATED: { label: "Account Updated", badge: "bg-violet-50 text-violet-700 border-violet-200" },
  SUPERADMIN_INVITATION_SELF_RESENT: { label: "Self Resend", badge: "bg-sky-50 text-sky-700 border-sky-200" },
  SUPERADMIN_ACCOUNT_ACTIVATED: { label: "Activated", badge: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  SUPERADMIN_ACCOUNT_DISABLED: { label: "Disabled", badge: "bg-rose-50 text-rose-700 border-rose-200" },
  SUPERADMIN_ACCOUNT_REACTIVATED: { label: "Reactivated", badge: "bg-teal-50 text-teal-700 border-teal-200" },
  SUPERADMIN_UNAUTHORIZED_PASSWORD_RESET_ATTEMPT: { label: "Blocked Attempt", badge: "bg-rose-50 text-rose-700 border-rose-200" },
  SUPERADMIN_PROFILE_SECURITY_UPDATED: { label: "Profile Security", badge: "bg-slate-100 text-slate-700 border-slate-200" },
};

function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function getInitials(firstName: string, lastName: string, email: string): string {
  const letters = `${firstName?.[0] ?? ""}${lastName?.[0] ?? ""}`.toUpperCase();
  return letters || (email?.[0] ?? "S").toUpperCase();
}

function statusBadge(status: string) {
  switch (status) {
    case "ACTIVE":
      return "bg-emerald-50 text-emerald-700 border-emerald-200";
    case "INVITED":
      return "bg-amber-50 text-amber-700 border-amber-200";
    case "DISABLED":
      return "bg-rose-50 text-rose-700 border-rose-200";
    default:
      return "bg-slate-100 text-slate-700 border-slate-200";
  }
}

export function SuperAdminManagementPage({ currentUser }: { currentUser?: SessionUser | null }) {
  const [superAdmins, setSuperAdmins] = useState<SuperAdminAccount[]>([]);
  const [auditEvents, setAuditEvents] = useState<SuperAdminAuditEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [banner, setBanner] = useState<{ kind: "success" | "warning" | "error"; text: string } | null>(null);

  const [activeTab, setActiveTab] = useState<"ACCOUNTS" | "AUDIT">("ACCOUNTS");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"ALL" | "ACTIVE" | "INVITED" | "DISABLED">("ALL");

  // Invite Modal
  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteForm, setInviteForm] = useState({
    firstName: "",
    lastName: "",
    email: "",
    phone: "",
    role: "SUPER_ADMIN" as "SUPER_ADMIN" | "RECOVERY_ADMIN",
  });
  const [inviteError, setInviteError] = useState("");
  const [inviting, setInviting] = useState(false);

  // Copyable activation / reset link banner
  const [issuedLink, setIssuedLink] = useState<{ email: string; url: string; label: string } | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);

  // Edit Modal
  const [editTarget, setEditTarget] = useState<SuperAdminAccount | null>(null);
  const [editForm, setEditForm] = useState({
    firstName: "",
    lastName: "",
    email: "",
    phone: "",
    role: "SUPER_ADMIN" as "SUPER_ADMIN" | "RECOVERY_ADMIN",
    resendLink: false,
  });
  const [editError, setEditError] = useState("");
  const [editing, setEditing] = useState(false);

  // Resend cooldowns per user id (timestamp in ms when cooldown ends)
  const [resendingId, setResendingId] = useState<string | null>(null);
  const [cooldownUntil, setCooldownUntil] = useState<Record<string, number>>({});
  const [nowMs, setNowMs] = useState(() => Date.now());

  // Disable / Reactivate Modal
  const [disableTarget, setDisableTarget] = useState<SuperAdminAccount | null>(null);
  const [disableReason, setDisableReason] = useState("");
  const [disableConfirmed, setDisableConfirmed] = useState(false);
  const [disableError, setDisableError] = useState("");
  const [disabling, setDisabling] = useState(false);

  const [reactivateTarget, setReactivateTarget] = useState<SuperAdminAccount | null>(null);
  const [reactivateReason, setReactivateReason] = useState("");
  const [reactivateError, setReactivateError] = useState("");
  const [reactivating, setReactivating] = useState(false);

  const loadData = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setLoadError("");
    try {
      const res = await api<ListResponse>("/api/v1/superadmin/super-admins");
      setSuperAdmins(Array.isArray(res.superAdmins) ? res.superAdmins : []);
      setAuditEvents(Array.isArray(res.auditEvents) ? res.auditEvents : []);
    } catch (caught) {
      setLoadError(caught instanceof Error ? caught.message : "Could not load Super Admin accounts.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadData(false);
  }, [loadData]);

  useEffect(() => {
    const hasActiveCooldown = Object.values(cooldownUntil).some((until) => until > Date.now());
    if (!hasActiveCooldown) return;
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [cooldownUntil]);

  const counts = useMemo(() => {
    const active = superAdmins.filter((a) => a.status === "ACTIVE").length;
    const invited = superAdmins.filter((a) => a.status === "INVITED").length;
    const disabled = superAdmins.filter((a) => a.status === "DISABLED").length;
    return { total: superAdmins.length, active, invited, disabled };
  }, [superAdmins]);

  const filteredAdmins = useMemo(() => {
    const q = search.trim().toLowerCase();
    return superAdmins.filter((admin) => {
      if (statusFilter !== "ALL" && admin.status !== statusFilter) return false;
      if (!q) return true;
      return `${admin.name} ${admin.email}`.toLowerCase().includes(q);
    });
  }, [superAdmins, search, statusFilter]);

  async function handleInviteSubmit(e: FormEvent) {
    e.preventDefault();
    setInviteError("");

    const firstName = inviteForm.firstName.trim();
    const lastName = inviteForm.lastName.trim();
    const email = inviteForm.email.trim();
    const phone = inviteForm.phone.trim();

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setInviteError("Please enter a valid email address.");
      return;
    }

    setInviting(true);
    try {
      const res = await api<{
        ok: boolean;
        emailSent: boolean;
        inviteUrl?: string;
        setPasswordPath?: string;
        warning?: string;
        user: { id: string; email: string; status: string };
      }>("/api/v1/superadmin/super-admins/invite", {
        method: "POST",
        body: JSON.stringify({
          firstName: firstName || null,
          lastName: lastName || null,
          email,
          phone: phone || null,
          role: inviteForm.role,
        }),
      });

      setInviteOpen(false);
      setInviteForm({ firstName: "", lastName: "", email: "", phone: "", role: "SUPER_ADMIN" });

      if (res.inviteUrl || res.setPasswordPath) {
        const fullUrl = res.inviteUrl || `${window.location.origin}${res.setPasswordPath}`;
        setIssuedLink({ email: res.user.email, url: fullUrl, label: "Activation Link" });
        setCopiedLink(false);
      }

      if (res.emailSent) {
        setBanner({
          kind: "success",
          text: "Invitation created. An activation email has been sent to the administrator.",
        });
      } else {
        setBanner({
          kind: "warning",
          text:
            res.warning ||
            "Account created in INVITED status, but email delivery failed. Copy the link below or click Resend Link.",
        });
      }
      await loadData(true);
    } catch (caught) {
      setInviteError(caught instanceof Error ? caught.message : "Could not send invitation.");
    } finally {
      setInviting(false);
    }
  }

  async function handleResendInvite(admin: SuperAdminAccount) {
    if (admin.status === "DISABLED" || resendingId) return;
    setBanner(null);
    setResendingId(admin.id);
    try {
      const res = await api<{
        ok: boolean;
        emailSent: boolean;
        inviteUrl?: string;
        setPasswordPath?: string;
        expiresAt: string;
        warning?: string;
      }>(`/api/v1/superadmin/super-admins/${admin.id}/resend-invite`, { method: "POST" });
      setCooldownUntil((prev) => ({ ...prev, [admin.id]: Date.now() + 60_000 }));
      setNowMs(Date.now());

      if (res.inviteUrl || res.setPasswordPath) {
        const fullUrl = res.inviteUrl || `${window.location.origin}${res.setPasswordPath}`;
        setIssuedLink({
          email: admin.email,
          url: fullUrl,
          label: admin.status === "ACTIVE" ? "Password Reset Link" : "Activation Link",
        });
        setCopiedLink(false);
      }

      if (res.emailSent) {
        setBanner({
          kind: "success",
          text: `A fresh ${admin.status === "ACTIVE" ? "reset" : "activation"} link has been sent to ${admin.email}.`,
        });
      } else {
        setBanner({
          kind: "warning",
          text:
            res.warning ||
            `A fresh link was generated for ${admin.email}, but email delivery failed. Copy the link below.`,
        });
      }
      await loadData(true);
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : "Could not send link.";
      setBanner({ kind: "error", text: message });
    } finally {
      setResendingId(null);
    }
  }

  function openEditModal(admin: SuperAdminAccount) {
    setEditTarget(admin);
    setEditForm({
      firstName: admin.firstName === "Recovery" ? "" : admin.firstName,
      lastName: admin.lastName === "Admin" ? "" : admin.lastName,
      email: admin.email,
      phone: admin.phone || "",
      role: "SUPER_ADMIN",
      resendLink: false,
    });
    setEditError("");
  }

  async function handleEditSubmit(e: FormEvent) {
    e.preventDefault();
    if (!editTarget) return;
    setEditError("");

    const email = editForm.email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setEditError("Please enter a valid email address.");
      return;
    }

    setEditing(true);
    try {
      const res = await api<{
        ok: boolean;
        user: { email: string };
        inviteUrl?: string;
        setPasswordPath?: string;
        emailSent?: boolean;
        warning?: string;
      }>(`/api/v1/superadmin/super-admins/${editTarget.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          firstName: editForm.firstName.trim() || null,
          lastName: editForm.lastName.trim() || null,
          email,
          phone: editForm.phone.trim() || null,
          role: editForm.role,
          resendLink: editForm.resendLink,
        }),
      });

      setEditTarget(null);

      if (res.inviteUrl || res.setPasswordPath) {
        const fullUrl = res.inviteUrl || `${window.location.origin}${res.setPasswordPath}`;
        setIssuedLink({ email: res.user.email, url: fullUrl, label: "Updated Account Link" });
        setCopiedLink(false);
      }

      setBanner({
        kind: res.warning ? "warning" : "success",
        text: res.warning || `Updated account details for ${res.user.email}.`,
      });
      await loadData(true);
    } catch (caught) {
      setEditError(caught instanceof Error ? caught.message : "Could not update account.");
    } finally {
      setEditing(false);
    }
  }

  async function handleDisableSubmit(e: FormEvent) {
    e.preventDefault();
    if (!disableTarget) return;
    setDisableError("");

    const reason = disableReason.trim();
    if (reason.length < 3) {
      setDisableError("Please provide a clear reason (at least 3 characters).");
      return;
    }
    if (!disableConfirmed) {
      setDisableError("Please confirm that you understand active sessions will be revoked.");
      return;
    }

    setDisabling(true);
    try {
      await api<{ ok: boolean; status: string }>(
        `/api/v1/superadmin/super-admins/${disableTarget.id}/status`,
        {
          method: "PATCH",
          body: JSON.stringify({ status: "DISABLED", reason }),
        },
      );
      const targetEmail = disableTarget.email;
      setDisableTarget(null);
      setDisableReason("");
      setDisableConfirmed(false);
      setBanner({
        kind: "success",
        text: `Super Admin account ${targetEmail} has been disabled and all active sessions revoked.`,
      });
      await loadData(true);
    } catch (caught) {
      setDisableError(caught instanceof Error ? caught.message : "Could not disable Super Admin account.");
    } finally {
      setDisabling(false);
    }
  }

  async function handleReactivateSubmit(e: FormEvent) {
    e.preventDefault();
    if (!reactivateTarget) return;
    setReactivateError("");
    setReactivating(true);
    try {
      const res = await api<{ ok: boolean; status: string }>(
        `/api/v1/superadmin/super-admins/${reactivateTarget.id}/status`,
        {
          method: "PATCH",
          body: JSON.stringify({
            status: "ACTIVE",
            reason: reactivateReason.trim() || "Reactivated by Super Admin",
          }),
        },
      );
      const targetEmail = reactivateTarget.email;
      setReactivateTarget(null);
      setReactivateReason("");
      setBanner({
        kind: "success",
        text: `Super Admin account ${targetEmail} reactivated with status ${res.status}.`,
      });
      await loadData(true);
    } catch (caught) {
      setReactivateError(caught instanceof Error ? caught.message : "Could not reactivate Super Admin account.");
    } finally {
      setReactivating(false);
    }
  }

  return (
    <div className="space-y-5">
      {/* Page Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="flex items-center gap-3.5">
          <div className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-indigo-50 text-indigo-700 border border-indigo-100">
            <ShieldCheck className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-lg sm:text-xl font-extrabold text-slate-900 tracking-tight">
              Super Admin Management
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              Invite, activate, monitor, and manage independent organization-wide Super Admin accounts.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => loadData(true)}
            disabled={refreshing || loading}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 transition cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`} />
            <span>Refresh</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setInviteError("");
              setInviteForm({ firstName: "", lastName: "", email: "", phone: "", role: "SUPER_ADMIN" });
              setInviteOpen(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-700 hover:bg-indigo-800 px-4 py-2 text-xs font-bold text-white shadow-xs transition cursor-pointer"
          >
            <UserPlus className="h-3.5 w-3.5" />
            <span>Invite Super Admin</span>
          </button>
        </div>
      </div>

      {/* Feedback Banner */}
      {banner && (
        <div
          role="status"
          className={`flex items-start justify-between gap-3 rounded-2xl border px-4 py-3 text-xs font-semibold ${
            banner.kind === "success"
              ? "border-teal-200 bg-teal-50 text-teal-900"
              : banner.kind === "warning"
                ? "border-amber-200 bg-amber-50 text-amber-900"
                : "border-rose-200 bg-rose-50 text-rose-900"
          }`}
        >
          <div className="flex items-center gap-2">
            {banner.kind === "success" ? (
              <CheckCircle2 className="h-4 w-4 shrink-0 text-teal-600" />
            ) : banner.kind === "warning" ? (
              <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
            ) : (
              <XCircle className="h-4 w-4 shrink-0 text-rose-600" />
            )}
            <span>{banner.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setBanner(null)}
            className="text-slate-500 hover:text-slate-800 cursor-pointer"
            aria-label="Dismiss message"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Issued Activation / Reset Link Card */}
      {issuedLink && (
        <div className="rounded-2xl border border-indigo-200 bg-indigo-50/70 p-4 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-bold text-indigo-900">
              <KeyRound className="h-4 w-4 text-indigo-600" />
              <span>
                {issuedLink.label} for {issuedLink.email}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setIssuedLink(null)}
              className="text-indigo-400 hover:text-indigo-700 cursor-pointer"
              aria-label="Dismiss link"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 rounded-xl border border-indigo-200 bg-white p-2">
            <code className="flex-1 break-all font-mono text-[11px] text-slate-800 px-1">{issuedLink.url}</code>
            <button
              type="button"
              onClick={() => {
                void navigator.clipboard?.writeText(issuedLink.url);
                setCopiedLink(true);
                window.setTimeout(() => setCopiedLink(false), 2500);
              }}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-indigo-700 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-indigo-800 shrink-0 cursor-pointer"
            >
              <Copy className="h-3.5 w-3.5" />
              <span>{copiedLink ? "Copied!" : "Copy Link"}</span>
            </button>
          </div>
        </div>
      )}

      {/* Summary KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Total Super Admins</span>
            <Users className="h-4 w-4 text-indigo-600" />
          </div>
          <p className="mt-2 text-2xl font-black text-slate-900" data-testid="kpi-total">
            {counts.total}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Active</span>
            <ShieldCheck className="h-4 w-4 text-emerald-600" />
          </div>
          <p className="mt-2 text-2xl font-black text-emerald-700" data-testid="kpi-active">
            {counts.active}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Invitations Pending</span>
            <Clock className="h-4 w-4 text-amber-600" />
          </div>
          <p className="mt-2 text-2xl font-black text-amber-700" data-testid="kpi-invited">
            {counts.invited}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Disabled</span>
            <ShieldAlert className="h-4 w-4 text-rose-600" />
          </div>
          <p className="mt-2 text-2xl font-black text-rose-700" data-testid="kpi-disabled">
            {counts.disabled}
          </p>
        </div>
      </div>

      {/* Section Tabs: Accounts vs Audit Activity */}
      <div className="flex items-center gap-2 border-b border-slate-200">
        <button
          type="button"
          onClick={() => setActiveTab("ACCOUNTS")}
          className={`px-4 py-2.5 text-xs font-bold border-b-2 transition cursor-pointer ${
            activeTab === "ACCOUNTS"
              ? "border-indigo-700 text-indigo-700"
              : "border-transparent text-slate-500 hover:text-slate-800"
          }`}
        >
          Super Admin Accounts ({superAdmins.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("AUDIT")}
          className={`px-4 py-2.5 text-xs font-bold border-b-2 transition cursor-pointer ${
            activeTab === "AUDIT"
              ? "border-indigo-700 text-indigo-700"
              : "border-transparent text-slate-500 hover:text-slate-800"
          }`}
        >
          Audit Activity ({auditEvents.length})
        </button>
      </div>

      {/* Loading / Error States */}
      {loading ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
          Loading Super Admin accounts...
        </div>
      ) : loadError ? (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-6 text-center space-y-3">
          <p className="text-sm font-semibold text-rose-800">{loadError}</p>
          <button
            type="button"
            onClick={() => loadData(false)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-rose-700 px-4 py-2 text-xs font-bold text-white hover:bg-rose-800 cursor-pointer"
          >
            <RefreshCw className="h-3.5 w-3.5" /> Retry
          </button>
        </div>
      ) : activeTab === "ACCOUNTS" ? (
        <div className="space-y-4">
          {/* Search & Status Filters */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <label className="relative flex-1 max-w-md">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by administrator name or email..."
                className="w-full rounded-xl border border-slate-200 bg-white py-2 pl-9 pr-8 text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch("")}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                  aria-label="Clear search"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </label>

            <div className="flex flex-wrap items-center gap-1.5">
              {(["ALL", "ACTIVE", "INVITED", "DISABLED"] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`rounded-xl px-3 py-1.5 text-xs font-bold transition cursor-pointer ${
                    statusFilter === st
                      ? "bg-indigo-700 text-white shadow-2xs"
                      : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                  }`}
                >
                  {st === "ALL" ? "All" : st === "ACTIVE" ? "Active" : st === "INVITED" ? "Invited" : "Disabled"}
                </button>
              ))}
            </div>
          </div>

          {filteredAdmins.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
              <Shield className="mx-auto h-8 w-8 text-slate-300" />
              <p className="mt-2 text-sm font-semibold text-slate-700">
                {superAdmins.length === 0
                  ? "No Super Admin accounts found."
                  : "No Super Admin accounts match your current search or filter."}
              </p>
            </div>
          ) : (
            <>
              {/* Desktop Table */}
              <div className="hidden lg:block overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-2xs">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 bg-slate-50/80 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                    <tr>
                      <th className="px-4 py-3">Administrator</th>
                      <th className="px-4 py-3">Email</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3">Invited By</th>
                      <th className="px-4 py-3">Created</th>
                      <th className="px-4 py-3">Activated</th>
                      <th className="px-4 py-3">Last Activity</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredAdmins.map((admin) => {
                      const isSelf = currentUser?.id === admin.id;
                      const cooldownRemaining = Math.max(0, Math.ceil(((cooldownUntil[admin.id] ?? 0) - nowMs) / 1000));
                      return (
                        <tr key={admin.id} className="hover:bg-slate-50/60 transition-colors">
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-2.5">
                              <div className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-indigo-100 text-xs font-bold text-indigo-800">
                                {getInitials(admin.firstName, admin.lastName, admin.email)}
                              </div>
                              <div>
                                <div className="font-bold text-slate-900">
                                  {admin.name}
                                  {isSelf && (
                                    <span className="ml-1.5 rounded-md bg-indigo-50 px-1.5 py-0.5 text-[10px] font-bold text-indigo-700">
                                      You
                                    </span>
                                  )}
                                </div>
                                {admin.phone && <div className="text-[11px] text-slate-400">{admin.phone}</div>}
                              </div>
                            </div>
                          </td>
                          <td className="px-4 py-3 font-medium text-slate-700">{admin.email}</td>
                          <td className="px-4 py-3">
                            <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[10px] font-bold ${statusBadge(admin.status)}`}>
                              {admin.status}
                            </span>
                            {admin.status === "INVITED" && admin.invitationExpiresAt && (
                              <div className="mt-1 text-[10px] text-slate-400">
                                Expires: {formatDateTime(admin.invitationExpiresAt)}
                              </div>
                            )}
                          </td>
                          <td className="px-4 py-3 text-slate-600">{admin.invitedBy || "—"}</td>
                          <td className="px-4 py-3 text-slate-600">{formatDateTime(admin.createdAt)}</td>
                          <td className="px-4 py-3 text-slate-600">{formatDateTime(admin.activatedAt)}</td>
                          <td className="px-4 py-3 text-slate-600">{formatDateTime(admin.lastActivityAt)}</td>
                          <td className="px-4 py-3 text-right">
                            <div className="inline-flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => openEditModal(admin)}
                                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-bold text-slate-700 hover:bg-slate-50 transition cursor-pointer"
                              >
                                <Pencil className="h-3 w-3" />
                                <span>Edit</span>
                              </button>

                              {admin.status !== "DISABLED" && (
                                <button
                                  type="button"
                                  disabled={resendingId === admin.id || cooldownRemaining > 0}
                                  onClick={() => handleResendInvite(admin)}
                                  className="rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-[11px] font-bold text-indigo-700 hover:bg-indigo-100 disabled:opacity-50 transition cursor-pointer"
                                >
                                  {resendingId === admin.id
                                    ? "Sending..."
                                    : cooldownRemaining > 0
                                      ? `Wait (${cooldownRemaining}s)`
                                      : admin.status === "ACTIVE"
                                        ? "Reset Link"
                                        : "Resend Link"}
                                </button>
                              )}

                              {(admin.status === "ACTIVE" || admin.status === "INVITED") && !isSelf && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setDisableTarget(admin);
                                    setDisableReason("");
                                    setDisableConfirmed(false);
                                    setDisableError("");
                                  }}
                                  className="rounded-lg border border-rose-200 bg-white px-2.5 py-1 text-[11px] font-bold text-rose-700 hover:bg-rose-50 transition cursor-pointer"
                                >
                                  Disable Account
                                </button>
                              )}

                              {admin.status === "DISABLED" && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setReactivateTarget(admin);
                                    setReactivateReason("");
                                    setReactivateError("");
                                  }}
                                  className="rounded-lg border border-teal-200 bg-teal-50 px-2.5 py-1 text-[11px] font-bold text-teal-800 hover:bg-teal-100 transition cursor-pointer"
                                >
                                  Reactivate Account
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Mobile / Tablet Cards */}
              <div className="grid gap-3 lg:hidden">
                {filteredAdmins.map((admin) => {
                  const isSelf = currentUser?.id === admin.id;
                  const cooldownRemaining = Math.max(0, Math.ceil(((cooldownUntil[admin.id] ?? 0) - nowMs) / 1000));
                  return (
                    <div key={admin.id} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-indigo-100 text-xs font-bold text-indigo-800">
                            {getInitials(admin.firstName, admin.lastName, admin.email)}
                          </div>
                          <div className="min-w-0">
                            <p className="truncate text-sm font-bold text-slate-900">
                              {admin.name} {isSelf ? "(You)" : ""}
                            </p>
                            <p className="truncate text-xs text-slate-500">{admin.email}</p>
                          </div>
                        </div>
                        <span className={`shrink-0 rounded-full border px-2.5 py-0.5 text-[10px] font-bold ${statusBadge(admin.status)}`}>
                          {admin.status}
                        </span>
                      </div>

                      <div className="grid grid-cols-2 gap-2 rounded-xl bg-slate-50 p-2.5 text-[11px] text-slate-600">
                        <div>
                          <span className="block text-[10px] font-semibold text-slate-400">Invited By</span>
                          <span className="font-medium text-slate-800">{admin.invitedBy || "—"}</span>
                        </div>
                        <div>
                          <span className="block text-[10px] font-semibold text-slate-400">Activated</span>
                          <span className="font-medium text-slate-800">{formatDateTime(admin.activatedAt)}</span>
                        </div>
                        <div>
                          <span className="block text-[10px] font-semibold text-slate-400">Created</span>
                          <span className="font-medium text-slate-800">{formatDateTime(admin.createdAt)}</span>
                        </div>
                        <div>
                          <span className="block text-[10px] font-semibold text-slate-400">Last Activity</span>
                          <span className="font-medium text-slate-800">{formatDateTime(admin.lastActivityAt)}</span>
                        </div>
                      </div>

                      <div className="flex flex-wrap gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => openEditModal(admin)}
                          className="inline-flex items-center justify-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-700"
                        >
                          <Pencil className="h-3 w-3" />
                          <span>Edit</span>
                        </button>
                        {admin.status !== "DISABLED" && (
                          <button
                            type="button"
                            disabled={resendingId === admin.id || cooldownRemaining > 0}
                            onClick={() => handleResendInvite(admin)}
                            className="flex-1 rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-bold text-indigo-700 disabled:opacity-50"
                          >
                            {resendingId === admin.id
                              ? "Sending..."
                              : cooldownRemaining > 0
                                ? `Wait (${cooldownRemaining}s)`
                                : admin.status === "ACTIVE"
                                  ? "Reset Link"
                                  : "Resend Link"}
                          </button>
                        )}
                        {(admin.status === "ACTIVE" || admin.status === "INVITED") && !isSelf && (
                          <button
                            type="button"
                            onClick={() => {
                              setDisableTarget(admin);
                              setDisableReason("");
                              setDisableConfirmed(false);
                              setDisableError("");
                            }}
                            className="flex-1 rounded-xl border border-rose-200 bg-white px-3 py-1.5 text-xs font-bold text-rose-700"
                          >
                            Disable Account
                          </button>
                        )}
                        {admin.status === "DISABLED" && (
                          <button
                            type="button"
                            onClick={() => {
                              setReactivateTarget(admin);
                              setReactivateReason("");
                              setReactivateError("");
                            }}
                            className="flex-1 rounded-xl border border-teal-200 bg-teal-50 px-3 py-1.5 text-xs font-bold text-teal-800"
                          >
                            Reactivate Account
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>
      ) : (
        /* Audit Activity Tab (Read-Only) */
        <div className="rounded-2xl border border-slate-200 bg-white shadow-2xs overflow-hidden">
          {auditEvents.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">
              No Super Admin management or security audit events recorded yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50/80 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Administrator</th>
                    <th className="px-4 py-3">Action</th>
                    <th className="px-4 py-3">Details</th>
                    <th className="px-4 py-3">Date &amp; Time</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {auditEvents.map((ev) => {
                    const meta = ACTION_META[ev.action] ?? {
                      label: ev.action.replace(/^SUPERADMIN_/, "").replace(/_/g, " "),
                      badge: "bg-slate-100 text-slate-700 border-slate-200",
                    };
                    return (
                      <tr key={ev.id} className="hover:bg-slate-50/60">
                        <td className="px-4 py-3">
                          <div className="font-bold text-slate-900">{ev.actor.name || "System"}</div>
                          {ev.actor.email && <div className="text-[11px] text-slate-400">{ev.actor.email}</div>}
                        </td>
                        <td className="px-4 py-3">
                          <span className={`inline-flex rounded-full border px-2.5 py-0.5 text-[10px] font-bold ${meta.badge}`}>
                            {meta.label}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-slate-700 max-w-md">{ev.summary}</td>
                        <td className="px-4 py-3 text-slate-500 whitespace-nowrap">{formatDateTime(ev.createdAt)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Invite New Super Admin Modal */}
      {inviteOpen && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/55 p-4 backdrop-blur-[2px]">
          <form
            onSubmit={handleInviteSubmit}
            className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl space-y-4"
          >
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
              <div>
                <h2 className="text-base font-extrabold text-slate-900">Invite Admin / Recovery Email</h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Send a secure single-use activation link. Person details are optional.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setInviteOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
                aria-label="Close invite modal"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {inviteError && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-800">
                {inviteError}
              </div>
            )}

            <label className="block text-xs font-semibold text-slate-700">
              Email Address *
              <div className="relative mt-1">
                <Mail className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  type="email"
                  required
                  value={inviteForm.email}
                  onChange={(e) => setInviteForm((f) => ({ ...f, email: e.target.value }))}
                  placeholder="recovery@organization.com"
                  className="w-full rounded-xl border border-slate-200 py-2 pl-9 pr-3 text-xs text-slate-900 outline-none focus:border-indigo-500"
                />
              </div>
            </label>

            <label className="block text-xs font-semibold text-slate-700">
              Role *
              <select
                value={inviteForm.role}
                onChange={(e) =>
                  setInviteForm((f) => ({ ...f, role: e.target.value as "SUPER_ADMIN" | "RECOVERY_ADMIN" }))
                }
                className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-900 outline-none focus:border-indigo-500"
              >
                <option value="SUPER_ADMIN">Super Admin (Full Organization Access)</option>
                <option value="RECOVERY_ADMIN">Recovery Admin (Account Recovery &amp; Backup)</option>
              </select>
            </label>

            <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-3 space-y-3">
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Person Details (Optional)
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <label className="block font-semibold text-slate-700">
                  First Name (Optional)
                  <input
                    type="text"
                    value={inviteForm.firstName}
                    onChange={(e) => setInviteForm((f) => ({ ...f, firstName: e.target.value }))}
                    placeholder="Optional"
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 outline-none focus:border-indigo-500"
                  />
                </label>
                <label className="block font-semibold text-slate-700">
                  Last Name (Optional)
                  <input
                    type="text"
                    value={inviteForm.lastName}
                    onChange={(e) => setInviteForm((f) => ({ ...f, lastName: e.target.value }))}
                    placeholder="Optional"
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 outline-none focus:border-indigo-500"
                  />
                </label>
              </div>

              <label className="block text-xs font-semibold text-slate-700">
                Phone Number (Optional)
                <div className="relative mt-1">
                  <Phone className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={inviteForm.phone}
                    onChange={(e) => setInviteForm((f) => ({ ...f, phone: e.target.value }))}
                    placeholder="+252 ..."
                    className="w-full rounded-xl border border-slate-200 bg-white py-2 pl-9 pr-3 text-xs text-slate-900 outline-none focus:border-indigo-500"
                  />
                </div>
              </label>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setInviteOpen(false)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={inviting}
                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-700 px-4 py-2 text-xs font-bold text-white hover:bg-indigo-800 disabled:opacity-60 cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>{inviting ? "Sending Invitation..." : "Send Invitation"}</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Edit Super Admin / Recovery Account Modal */}
      {editTarget && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/55 p-4 backdrop-blur-[2px]">
          <form
            onSubmit={handleEditSubmit}
            className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl space-y-4"
          >
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
              <div>
                <h2 className="text-base font-extrabold text-slate-900">Edit Admin / Recovery Account</h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Update email, role, or optional person details.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditTarget(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
                aria-label="Close edit modal"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {editError && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-800">
                {editError}
              </div>
            )}

            <label className="block text-xs font-semibold text-slate-700">
              Email Address *
              <div className="relative mt-1">
                <Mail className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  type="email"
                  required
                  value={editForm.email}
                  onChange={(e) => {
                    const next = e.target.value;
                    setEditForm((f) => ({
                      ...f,
                      email: next,
                      resendLink:
                        editTarget.status === "INVITED" && next.trim().toLowerCase() !== editTarget.email.toLowerCase()
                          ? true
                          : f.resendLink,
                    }));
                  }}
                  className="w-full rounded-xl border border-slate-200 py-2 pl-9 pr-3 text-xs text-slate-900 outline-none focus:border-indigo-500"
                />
              </div>
            </label>

            <label className="block text-xs font-semibold text-slate-700">
              Role
              <select
                value={editForm.role}
                onChange={(e) =>
                  setEditForm((f) => ({ ...f, role: e.target.value as "SUPER_ADMIN" | "RECOVERY_ADMIN" }))
                }
                className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-900 outline-none focus:border-indigo-500"
              >
                <option value="SUPER_ADMIN">Super Admin (Full Organization Access)</option>
                <option value="RECOVERY_ADMIN">Recovery Admin (Account Recovery &amp; Backup)</option>
              </select>
            </label>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <label className="block font-semibold text-slate-700">
                First Name (Optional)
                <input
                  type="text"
                  value={editForm.firstName}
                  onChange={(e) => setEditForm((f) => ({ ...f, firstName: e.target.value }))}
                  placeholder="Optional"
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs text-slate-900 outline-none focus:border-indigo-500"
                />
              </label>
              <label className="block font-semibold text-slate-700">
                Last Name (Optional)
                <input
                  type="text"
                  value={editForm.lastName}
                  onChange={(e) => setEditForm((f) => ({ ...f, lastName: e.target.value }))}
                  placeholder="Optional"
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs text-slate-900 outline-none focus:border-indigo-500"
                />
              </label>
            </div>

            <label className="block text-xs font-semibold text-slate-700">
              Phone Number (Optional)
              <div className="relative mt-1">
                <Phone className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={editForm.phone}
                  onChange={(e) => setEditForm((f) => ({ ...f, phone: e.target.value }))}
                  placeholder="+252 ..."
                  className="w-full rounded-xl border border-slate-200 py-2 pl-9 pr-3 text-xs text-slate-900 outline-none focus:border-indigo-500"
                />
              </div>
            </label>

            {editTarget.status !== "DISABLED" && (
              <label className="flex items-center gap-2 rounded-xl border border-indigo-100 bg-indigo-50/60 p-3 text-xs font-medium text-indigo-900 cursor-pointer">
                <input
                  type="checkbox"
                  checked={editForm.resendLink}
                  onChange={(e) => setEditForm((f) => ({ ...f, resendLink: e.target.checked }))}
                  className="h-4 w-4 rounded border-indigo-300 text-indigo-600 focus:ring-indigo-500"
                />
                <span>Generate &amp; send a fresh activation / reset link</span>
              </label>
            )}

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setEditTarget(null)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={editing}
                className="rounded-xl bg-indigo-700 px-4 py-2 text-xs font-bold text-white hover:bg-indigo-800 disabled:opacity-60 cursor-pointer"
              >
                {editing ? "Saving..." : "Save Changes"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Disable Super Admin Modal */}
      {disableTarget && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/55 p-4 backdrop-blur-[2px]">
          <form
            onSubmit={handleDisableSubmit}
            className="w-full max-w-md rounded-2xl border border-rose-200 bg-white p-6 shadow-2xl space-y-4"
          >
            <div className="flex items-start gap-3">
              <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-rose-50 text-rose-600">
                <ShieldAlert className="h-5 w-5" />
              </div>
              <div className="flex-1">
                <h2 className="text-base font-extrabold text-slate-900">Disable Super Admin Account</h2>
                <p className="text-xs text-slate-600 mt-1">
                  Target: <strong>{disableTarget.name}</strong> ({disableTarget.email})
                </p>
              </div>
            </div>

            <div className="rounded-xl border border-rose-100 bg-rose-50/70 p-3 text-xs text-rose-900 leading-relaxed">
              Disabling this account will prevent the administrator from signing in and revoke active sessions.
            </div>

            {disableError && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-800">
                {disableError}
              </div>
            )}

            <label className="block text-xs font-semibold text-slate-700">
              Reason for Disabling *
              <textarea
                rows={3}
                required
                value={disableReason}
                onChange={(e) => setDisableReason(e.target.value)}
                placeholder="Document why this Super Admin account is being disabled..."
                className="mt-1 w-full rounded-xl border border-slate-200 p-2.5 text-xs text-slate-900 outline-none focus:border-rose-500"
              />
            </label>

            <label className="flex items-start gap-2 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={disableConfirmed}
                onChange={(e) => setDisableConfirmed(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-slate-300 text-rose-600"
              />
              <span>I confirm disabling this account and revoking all active sessions.</span>
            </label>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setDisableTarget(null)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={disabling}
                className="rounded-xl bg-rose-600 px-4 py-2 text-xs font-bold text-white hover:bg-rose-700 disabled:opacity-60 cursor-pointer"
              >
                {disabling ? "Disabling..." : "Confirm Disable"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Reactivate Super Admin Modal */}
      {reactivateTarget && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/55 p-4 backdrop-blur-[2px]">
          <form
            onSubmit={handleReactivateSubmit}
            className="w-full max-w-md rounded-2xl border border-teal-200 bg-white p-6 shadow-2xl space-y-4"
          >
            <div className="flex items-start gap-3">
              <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-teal-50 text-teal-700">
                <UserCheck className="h-5 w-5" />
              </div>
              <div className="flex-1">
                <h2 className="text-base font-extrabold text-slate-900">Reactivate Super Admin Account</h2>
                <p className="text-xs text-slate-600 mt-1">
                  Target: <strong>{reactivateTarget.name}</strong> ({reactivateTarget.email})
                </p>
              </div>
            </div>

            <div className="rounded-xl border border-teal-100 bg-teal-50/70 p-3 text-xs text-teal-900 leading-relaxed">
              {reactivateTarget.hasPassword
                ? "This account already has a password and will be reactivated as ACTIVE."
                : "This account has not yet set a password and will be restored to INVITED status."}
            </div>

            {reactivateError && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-800">
                {reactivateError}
              </div>
            )}

            <label className="block text-xs font-semibold text-slate-700">
              Reason (Optional)
              <input
                type="text"
                value={reactivateReason}
                onChange={(e) => setReactivateReason(e.target.value)}
                placeholder="e.g. Returned to duty"
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs text-slate-900 outline-none focus:border-teal-600"
              />
            </label>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setReactivateTarget(null)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={reactivating}
                className="rounded-xl bg-teal-700 px-4 py-2 text-xs font-bold text-white hover:bg-teal-800 disabled:opacity-60 cursor-pointer"
              >
                {reactivating ? "Reactivating..." : "Confirm Reactivate"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
