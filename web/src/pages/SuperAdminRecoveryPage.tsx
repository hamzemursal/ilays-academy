import { useEffect, useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Mail,
  Shield,
  ShieldAlert,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import { api } from "../lib/api";

type RecoveryAuditEvent = {
  id: string;
  actorUserId: string;
  action: string;
  entityType: string;
  entityId: string | null;
  summary: string;
  createdAt: string;
};

type AlternativeRecoveryRow = {
  id: string;
  reason: string;
  verificationSummary: string;
  verifiedContactChannel: string | null;
  status: "PENDING" | "APPROVED" | "REJECTED" | "COMPLETED" | "EXPIRED" | string;
  rejectionReason: string | null;
  expiresAt: string | null;
  decidedAt: string | null;
  completedAt: string | null;
  createdAt: string;
  targetUser: { id: string; email: string; firstName: string; lastName: string; phone: string | null };
  requestedBy: { id: string; email: string; firstName: string; lastName: string };
  approvedBy: { id: string; email: string; firstName: string; lastName: string } | null;
};

type SuperAdminAccountOption = {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  phone: string | null;
};

export function SuperAdminRecoveryPage() {
  const [params] = useSearchParams();
  const urlToken = params.get("token")?.trim() ?? "";

  const [step, setStep] = useState<"EMAIL" | "OTP" | "RESET" | "DONE">(urlToken ? "RESET" : "EMAIL");
  const [mode, setMode] = useState<"STANDARD" | "ALTERNATIVE">("STANDARD");
  const [email, setEmail] = useState("");
  const [otp, setOtp] = useState("");
  const [resetToken, setResetToken] = useState(urlToken);
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    if (urlToken) {
      setResetToken(urlToken);
      setStep("RESET");
    }
  }, [urlToken]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setInterval(() => setCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => window.clearInterval(timer);
  }, [cooldown]);

  async function requestOtp(e?: FormEvent) {
    if (e) e.preventDefault();
    setError("");
    setNotice("");
    setBusy(true);
    try {
      const res = await api<{ ok: boolean; message: string }>("/api/v1/auth/superadmin/recovery/request-otp", {
        method: "POST",
        body: JSON.stringify({ email: email.trim() }),
      });
      setNotice(res.message);
      setCooldown(60);
      setStep("OTP");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not request verification code.");
    } finally {
      setBusy(false);
    }
  }

  async function verifyOtp(e: FormEvent) {
    e.preventDefault();
    setError("");
    setNotice("");
    setBusy(true);
    try {
      const res = await api<{ ok: boolean; resetToken: string }>("/api/v1/auth/superadmin/recovery/verify-otp", {
        method: "POST",
        body: JSON.stringify({ email: email.trim(), otp: otp.trim() }),
      });
      setResetToken(res.resetToken);
      setOtp("");
      setStep("RESET");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Invalid or expired verification code.");
    } finally {
      setBusy(false);
    }
  }

  async function submitReset(e: FormEvent) {
    e.preventDefault();
    setError("");
    setNotice("");
    if (newPassword.length < 8) {
      setError("Password must be at least 8 characters long.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }
    setBusy(true);
    try {
      const res = await api<{ ok: boolean; message: string }>("/api/v1/auth/superadmin/recovery/reset-password", {
        method: "POST",
        body: JSON.stringify({ resetToken, newPassword }),
      });
      setNotice(res.message);
      setNewPassword("");
      setConfirmPassword("");
      setResetToken("");
      setStep("DONE");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not reset password.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="relative min-h-screen overflow-hidden bg-slate-100">
      <div className="pointer-events-none absolute -left-24 -top-28 h-72 w-[28rem] rounded-full bg-white/80 blur-2xl" />
      <div className="pointer-events-none absolute -right-20 top-8 h-64 w-64 rounded-full bg-indigo-200/60 blur-3xl" />

      <div className="relative grid min-h-screen place-items-center px-4 py-10">
        <div className="w-full max-w-[460px] rounded-[28px] bg-white px-7 py-8 shadow-[0_24px_60px_-28px_rgba(15,23,42,0.45)] sm:px-9">
          <div className="flex items-center justify-between">
            <Link
              to="/super-admin/login"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-slate-800"
            >
              <ArrowLeft className="h-3.5 w-3.5" /> Back to Sign In
            </Link>
            <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-700">
              <Shield className="h-3 w-3 text-indigo-600" /> Super Admin Only
            </span>
          </div>

          <div className="mt-5 text-center">
            <div className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-indigo-50 text-indigo-600">
              <KeyRound className="h-6 w-6" />
            </div>
            <h1 className="mt-3 text-xl font-bold text-slate-900">Super Admin Account Recovery</h1>
            <p className="mt-1 text-xs text-slate-500">
              Securely recover access to your Super Admin account.
            </p>
          </div>

          {step !== "RESET" && step !== "DONE" && (
            <div className="mt-5 grid grid-cols-2 gap-1.5 rounded-xl bg-slate-100 p-1 text-xs font-semibold">
              <button
                type="button"
                onClick={() => {
                  setMode("STANDARD");
                  setError("");
                }}
                className={`rounded-lg py-2 transition ${
                  mode === "STANDARD" ? "bg-white text-slate-900 shadow-xs" : "text-slate-500 hover:text-slate-800"
                }`}
              >
                Email + OTP
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode("ALTERNATIVE");
                  setError("");
                }}
                className={`rounded-lg py-2 transition ${
                  mode === "ALTERNATIVE" ? "bg-white text-slate-900 shadow-xs" : "text-slate-500 hover:text-slate-800"
                }`}
              >
                Email Unavailable
              </button>
            </div>
          )}

          {error && (
            <div className="mt-4 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-800">
              <AlertTriangle className="h-4 w-4 shrink-0 text-rose-500 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {notice && (
            <div className="mt-4 flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-semibold text-emerald-800">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 mt-0.5" />
              <span>{notice}</span>
            </div>
          )}

          {mode === "ALTERNATIVE" && step !== "RESET" && step !== "DONE" ? (
            <div className="mt-5 space-y-3 rounded-2xl border border-amber-200 bg-amber-50/70 p-4 text-xs text-amber-950 leading-relaxed">
              <div className="flex items-center gap-2 font-bold text-amber-900">
                <ShieldAlert className="h-4 w-4 shrink-0 text-amber-700" />
                <span>Registered Email Unavailable?</span>
              </div>
              <p>
                For strict security isolation, School Admins, Accountants, Teachers, Staff, and developers cannot reset a Super Admin password.
              </p>
              <p>
                Only an explicitly authorized Recovery Administrator (another active Super Admin) can initiate and approve an identity-verified alternative recovery request inside the{" "}
                <Link to="/superadmin/recovery-admin" className="font-bold underline text-indigo-700">
                  Super Admin Recovery Console
                </Link>
                , which issues a single-use 15-minute reset link.
              </p>
            </div>
          ) : step === "EMAIL" ? (
            <form onSubmit={requestOtp} className="mt-5 space-y-4">
              <label className="block text-xs font-semibold text-slate-600">
                Registered Super Admin Email
                <span className="relative mt-1.5 block">
                  <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="superadmin@organization.com"
                    className="w-full rounded-xl border border-slate-200 bg-white py-3 pl-10 pr-3 text-sm text-slate-800 outline-none focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100"
                  />
                </span>
              </label>
              <button
                type="submit"
                disabled={busy}
                className="w-full rounded-xl bg-slate-900 hover:bg-slate-800 px-4 py-3 text-sm font-semibold text-white shadow-sm disabled:opacity-60 transition"
              >
                {busy ? "Sending Verification Code..." : "Send 6-Digit Verification Code"}
              </button>
            </form>
          ) : step === "OTP" ? (
            <form onSubmit={verifyOtp} className="mt-5 space-y-4">
              <p className="text-xs text-slate-500">
                Enter the 6-digit verification code sent to <strong className="text-slate-700">{email}</strong>. Code expires in 5 minutes.
              </p>
              <label className="block text-xs font-semibold text-slate-600">
                Verification Code (OTP)
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  required
                  value={otp}
                  onChange={(e) => setOtp(e.target.value.replace(/\D/g, ""))}
                  placeholder="000000"
                  className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white py-3 px-4 text-center font-mono text-lg font-bold tracking-[0.4em] text-slate-900 outline-none focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100"
                />
              </label>
              <button
                type="submit"
                disabled={busy || otp.length !== 6}
                className="w-full rounded-xl bg-slate-900 hover:bg-slate-800 px-4 py-3 text-sm font-semibold text-white shadow-sm disabled:opacity-60 transition"
              >
                {busy ? "Verifying Code..." : "Verify Code"}
              </button>
              <div className="flex items-center justify-between text-xs">
                <button
                  type="button"
                  onClick={() => {
                    setStep("EMAIL");
                    setOtp("");
                    setError("");
                  }}
                  className="font-semibold text-slate-500 hover:text-slate-800"
                >
                  Change Email
                </button>
                <button
                  type="button"
                  disabled={busy || cooldown > 0}
                  onClick={() => void requestOtp()}
                  className="font-semibold text-indigo-600 hover:text-indigo-800 disabled:text-slate-400"
                >
                  {cooldown > 0 ? `Resend in ${cooldown}s` : "Resend Code"}
                </button>
              </div>
            </form>
          ) : step === "RESET" ? (
            <form onSubmit={submitReset} className="mt-5 space-y-4">
              <p className="rounded-xl border border-indigo-100 bg-indigo-50/70 px-3 py-2 text-xs font-medium text-indigo-900">
                Please create a new password that is different from your previous Super Admin password.
              </p>
              <label className="block text-xs font-semibold text-slate-600">
                New Password (minimum 8 characters)
                <span className="relative mt-1.5 block">
                  <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    type={showNewPassword ? "text" : "password"}
                    required
                    minLength={8}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-white py-3 pl-10 pr-11 text-sm text-slate-800 outline-none focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100"
                  />
                  <button
                    type="button"
                    onClick={() => setShowNewPassword((prev) => !prev)}
                    aria-label={showNewPassword ? "Hide password" : "Show password"}
                    className="absolute right-2 top-1/2 grid h-8 w-8 -translate-y-1/2 place-items-center rounded-lg text-slate-400 hover:text-slate-600"
                  >
                    {showNewPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </span>
              </label>
              <label className="block text-xs font-semibold text-slate-600">
                Confirm New Password
                <span className="relative mt-1.5 block">
                  <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    type={showConfirmPassword ? "text" : "password"}
                    required
                    minLength={8}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-white py-3 pl-10 pr-11 text-sm text-slate-800 outline-none focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100"
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirmPassword((prev) => !prev)}
                    aria-label={showConfirmPassword ? "Hide password" : "Show password"}
                    className="absolute right-2 top-1/2 grid h-8 w-8 -translate-y-1/2 place-items-center rounded-lg text-slate-400 hover:text-slate-600"
                  >
                    {showConfirmPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </span>
              </label>
              <button
                type="submit"
                disabled={busy}
                className="w-full rounded-xl bg-emerald-600 hover:bg-emerald-700 px-4 py-3 text-sm font-semibold text-white shadow-sm disabled:opacity-60 transition"
              >
                {busy ? "Resetting Password..." : "Set New Super Admin Password"}
              </button>
            </form>
          ) : (
            <div className="mt-6 space-y-4 text-center">
              <p className="text-xs text-slate-600">
                Your password has been updated and all previous sessions have been revoked.
              </p>
              <Link
                to="/super-admin/login"
                className="inline-flex w-full items-center justify-center rounded-xl bg-slate-900 hover:bg-slate-800 px-4 py-3 text-sm font-semibold text-white shadow-sm transition"
              >
                Sign In with New Password
              </Link>
            </div>
          )}
        </div>
      </div>
    </main>
  );
}

export function SuperAdminRecoveryConsolePage() {
  const [events, setEvents] = useState<RecoveryAuditEvent[]>([]);
  const [requests, setRequests] = useState<AlternativeRecoveryRow[]>([]);
  const [superAdmins, setSuperAdmins] = useState<SuperAdminAccountOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [issuedResetPath, setIssuedResetPath] = useState("");
  const [auditFilter, setAuditFilter] = useState<"ALL" | "FAILED_LOGIN" | "SUCCESS_LOGIN" | "RECOVERY">("ALL");

  const [targetEmail, setTargetEmail] = useState("");
  const [reason, setReason] = useState("");
  const [verificationSummary, setVerificationSummary] = useState("");
  const [verifiedContactChannel, setVerifiedContactChannel] = useState("");

  async function load() {
    setLoading(true);
    try {
      const data = await api<{
        events: RecoveryAuditEvent[];
        alternativeRequests: AlternativeRecoveryRow[];
        superAdmins: SuperAdminAccountOption[];
      }>("/api/v1/auth/superadmin/recovery/audit");
      setEvents(data.events);
      setRequests(data.alternativeRequests);
      setSuperAdmins(data.superAdmins);
      if (!targetEmail && data.superAdmins[0]) {
        setTargetEmail(data.superAdmins[0].email);
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not load recovery console.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function submitAlternativeRequest(e: FormEvent) {
    e.preventDefault();
    setError("");
    setMessage("");
    setIssuedResetPath("");
    setBusy(true);
    try {
      await api("/api/v1/auth/superadmin/recovery/alternative/request", {
        method: "POST",
        body: JSON.stringify({
          targetEmail,
          reason,
          verificationSummary,
          verifiedContactChannel: verifiedContactChannel.trim() || undefined,
        }),
      });
      setReason("");
      setVerificationSummary("");
      setVerifiedContactChannel("");
      setMessage("Alternative recovery request logged and awaiting approval.");
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not create alternative recovery request.");
    } finally {
      setBusy(false);
    }
  }

  async function approveRequest(id: string) {
    setError("");
    setMessage("");
    setBusy(true);
    try {
      const res = await api<{ ok: boolean; resetPath: string; verifiedContactChannel: string | null }>(
        `/api/v1/auth/superadmin/recovery/alternative/${id}/approve`,
        { method: "POST" },
      );
      const fullUrl = `${window.location.origin}${res.resetPath}`;
      setIssuedResetPath(fullUrl);
      setMessage(
        `Approved! Time-limited 15-minute reset link generated.${
          res.verifiedContactChannel ? ` Notify verified contact: ${res.verifiedContactChannel}` : ""
        }`,
      );
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not approve request.");
    } finally {
      setBusy(false);
    }
  }

  async function rejectRequest(id: string) {
    const rejectionReason = window.prompt("Enter reason for rejecting this recovery request:");
    if (!rejectionReason || rejectionReason.trim().length < 5) return;
    setError("");
    setBusy(true);
    try {
      await api(`/api/v1/auth/superadmin/recovery/alternative/${id}/reject`, {
        method: "POST",
        body: JSON.stringify({ rejectionReason: rejectionReason.trim() }),
      });
      setMessage("Alternative recovery request rejected.");
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not reject request.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="flex items-center gap-3">
          <div className="grid h-11 w-11 place-items-center rounded-xl bg-indigo-50 text-indigo-600">
            <ShieldCheck className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-lg font-bold text-slate-900">Super Admin Recovery & Audit Console</h1>
            <p className="text-xs text-slate-500">
              Authorized alternative recovery (when registered email is unavailable) and immutable recovery audit log.
            </p>
          </div>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-800">
          {error}
        </div>
      )}
      {message && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-800 space-y-2">
          <p>{message}</p>
          {issuedResetPath && (
            <div className="flex flex-wrap items-center gap-2 rounded-lg bg-white p-2 border border-emerald-200">
              <code className="text-[11px] font-mono text-slate-800 break-all flex-1">{issuedResetPath}</code>
              <button
                type="button"
                onClick={() => void navigator.clipboard?.writeText(issuedResetPath)}
                className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-bold text-white"
              >
                <Copy className="h-3 w-3" /> Copy Link
              </button>
            </div>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <form onSubmit={submitAlternativeRequest} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-3.5">
          <h2 className="text-sm font-bold text-slate-900">Initiate Alternative Recovery Request</h2>
          <p className="text-xs text-slate-500">
            Use only when the Super Admin cannot access their registered email. Identity verification and reason are mandatory.
          </p>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">Target Super Admin Account *</label>
            <select
              value={targetEmail}
              onChange={(e) => setTargetEmail(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-800"
            >
              {superAdmins.map((sa) => (
                <option key={sa.id} value={sa.email}>
                  {sa.firstName} {sa.lastName} ({sa.email})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">Recovery Reason *</label>
            <textarea
              rows={2}
              required
              minLength={15}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Explain why registered email is unavailable (min 15 chars)..."
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">Documented Identity Verification *</label>
            <textarea
              rows={2}
              required
              minLength={15}
              value={verificationSummary}
              onChange={(e) => setVerificationSummary(e.target.value)}
              placeholder="e.g. Verified National ID & in-person/video confirmation with board..."
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">Previously Verified Contact Channel</label>
            <input
              type="text"
              value={verifiedContactChannel}
              onChange={(e) => setVerifiedContactChannel(e.target.value)}
              placeholder="Optional verified phone or backup channel"
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800"
            />
          </div>

          <button
            type="submit"
            disabled={busy || !targetEmail}
            className="rounded-xl bg-indigo-600 hover:bg-indigo-700 px-4 py-2 text-xs font-bold text-white disabled:opacity-60"
          >
            Submit Alternative Recovery Request
          </button>
        </form>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-3">
          <h2 className="text-sm font-bold text-slate-900">Alternative Recovery Requests ({requests.length})</h2>
          {loading ? (
            <p className="text-xs text-slate-400">Loading...</p>
          ) : requests.length === 0 ? (
            <p className="text-xs text-slate-400">No alternative recovery requests recorded.</p>
          ) : (
            <div className="space-y-2.5 max-h-[360px] overflow-y-auto pr-1">
              {requests.map((r) => (
                <div key={r.id} className="rounded-xl border border-slate-200 p-3 text-xs space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-slate-900">{r.targetUser.email}</span>
                    <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-700">
                      {r.status}
                    </span>
                  </div>
                  <p className="text-slate-600"><strong>Reason:</strong> {r.reason}</p>
                  <p className="text-slate-600"><strong>Verification:</strong> {r.verificationSummary}</p>
                  {r.verifiedContactChannel && (
                    <p className="text-slate-500"><strong>Contact:</strong> {r.verifiedContactChannel}</p>
                  )}
                  {r.status === "PENDING" && (
                    <div className="flex items-center gap-2 pt-1">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void approveRequest(r.id)}
                        className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-emerald-700"
                      >
                        <CheckCircle2 className="h-3 w-3" /> Approve & Issue 15m Link
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void rejectRequest(r.id)}
                        className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-[11px] font-bold text-rose-700 hover:bg-rose-100"
                      >
                        <XCircle className="h-3 w-3" /> Reject
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-slate-900">Immutable Security &amp; Recovery Audit Trail</h2>
            <p className="text-[11px] text-slate-500">
              Tracks login attempts (failed &amp; successful), public IP, location, ISP, device, and recovery actions.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: "ALL", label: "All Events" },
                { id: "FAILED_LOGIN", label: "Failed Logins" },
                { id: "SUCCESS_LOGIN", label: "Successful Logins" },
                { id: "RECOVERY", label: "Recovery" },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setAuditFilter(tab.id)}
                className={`rounded-lg px-2.5 py-1 text-[11px] font-bold transition cursor-pointer ${
                  auditFilter === tab.id
                    ? "bg-indigo-700 text-white"
                    : "border border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="min-w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-bold uppercase text-slate-600">
              <tr>
                <th className="px-3 py-2.5">Timestamp</th>
                <th className="px-3 py-2.5">Event</th>
                <th className="px-3 py-2.5">User, IP, Location, ISP &amp; Device Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {events
                .filter((ev) => {
                  if (auditFilter === "FAILED_LOGIN") return ev.action === "AUTH_LOGIN_FAILED";
                  if (auditFilter === "SUCCESS_LOGIN") return ev.action === "AUTH_LOGIN_SUCCESS";
                  if (auditFilter === "RECOVERY") return ev.action.startsWith("SUPERADMIN_RECOVERY_");
                  return true;
                })
                .map((ev) => {
                  const parts = ev.summary.split(" | ");
                  const headline = parts[0] || ev.summary;
                  const metaTags = parts.slice(1);
                  const badgeClass =
                    ev.action === "AUTH_LOGIN_FAILED" || ev.action.includes("FAILED") || ev.action.includes("REJECTED")
                      ? "bg-rose-50 text-rose-700 border-rose-200"
                      : ev.action === "AUTH_LOGIN_SUCCESS" || ev.action.includes("APPROVED") || ev.action.includes("COMPLETED")
                        ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                        : ev.action.includes("THROTTLED") || ev.action.includes("RATE_LIMITED")
                          ? "bg-amber-50 text-amber-700 border-amber-200"
                          : "bg-indigo-50 text-indigo-700 border-indigo-200";
                  const actionLabel =
                    ev.action === "AUTH_LOGIN_FAILED"
                      ? "Login Failed"
                      : ev.action === "AUTH_LOGIN_SUCCESS"
                        ? "Login Success"
                        : ev.action.replace(/^SUPERADMIN_RECOVERY_/, "").replace(/_/g, " ");
                  return (
                    <tr key={ev.id} className="hover:bg-slate-50/70">
                      <td className="px-3 py-2.5 whitespace-nowrap text-slate-500 align-top">
                        <span className="inline-flex items-center gap-1">
                          <Clock className="h-3 w-3" />
                          {new Date(ev.createdAt).toLocaleString()}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap align-top">
                        <span className={`inline-flex rounded-full border px-2.5 py-0.5 text-[10px] font-bold ${badgeClass}`}>
                          {actionLabel}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 text-slate-800 space-y-1.5">
                        <div className="font-semibold text-slate-900">{headline}</div>
                        {metaTags.length > 0 && (
                          <div className="flex flex-wrap gap-1.5">
                            {metaTags.map((tag, idx) => {
                              const isVpn = tag.includes("VPN/Proxy");
                              return (
                                <span
                                  key={idx}
                                  className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[10px] font-semibold ${
                                    isVpn
                                      ? "border-rose-200 bg-rose-50 text-rose-700"
                                      : "border-slate-200 bg-slate-50 text-slate-600"
                                  }`}
                                >
                                  {tag}
                                </span>
                              );
                            })}
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              {!events.length && (
                <tr>
                  <td colSpan={3} className="px-3 py-6 text-center text-slate-400">
                    No security or recovery events recorded yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
