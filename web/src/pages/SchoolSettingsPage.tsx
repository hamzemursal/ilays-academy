import { useEffect, useState } from "react";
import {
  AlertCircle,
  Award,
  Building2,
  Calendar,
  Camera,
  CheckCircle2,
  Clock,
  CreditCard,
  DollarSign,
  GraduationCap,
  Info,
  Lock,
  Mail,
  MapPin,
  Phone,
  RefreshCw,
  Shield,
  ShieldCheck,
  Sparkles,
  User,
  Users,
} from "lucide-react";
import { api } from "../lib/api";
import { formatRichText } from "../components/OrganizationHeritageEditor";

type SchoolSettingsPayload = {
  school: {
    id: string;
    publicId: string | null;
    name: string;
    code: string;
    type: string;
    address: string;
    createdAt: string;
    primaryColor?: string;
    accentColor?: string;
    operatingTenure: {
      years: number;
      months: number;
      totalDays: number;
      label: string;
      establishedDateFormatted: string;
    };
    counts: {
      students: number;
      teachers: number;
      staff: number;
    };
  };
  organization: {
    id: string;
    name: string;
    motto: string;
    description: string;
    foundedYear: number;
    descriptionFont: "sans" | "serif" | "mono";
    descriptionColor: "blue" | "indigo" | "emerald" | "slate";
    yearsOfExcellence: number;
  };
  admin: {
    id: string;
    publicId: string;
    name: string;
    firstName: string;
    middleName?: string | null;
    lastName: string;
    email: string;
    phone: string;
    photoUrl?: string | null;
    dateOfBirth?: string | null;
    nationalId?: string | null;
    address?: string | null;
    joinedAt?: string | null;
    appointmentDate?: string | null;
    assignedAt?: string | null;
    description?: string | null;
    salaryContract?: {
      baseSalary: number;
      currency: string;
      payFrequency: string;
      startDate?: string | null;
      jobType?: string;
    } | null;
  };
};

export function SchoolSettingsPage() {
  const [data, setData] = useState<SchoolSettingsPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [uploadingPhoto, setUploadingPhoto] = useState(false);

  async function load() {
    setLoading(true);
    try {
      const res = await api<SchoolSettingsPayload>("/api/v1/school/settings");
      setData(res);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not load school settings.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function handlePhotoUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setError("");
    setMessage("");
    setUploadingPhoto(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      const res = await api<{ ok: boolean; photoUrl: string }>("/api/v1/profile/photo", {
        method: "POST",
        body: formData,
      });
      setMessage("Profile photo updated successfully!");
      if (data) {
        setData({
          ...data,
          admin: {
            ...data.admin,
            photoUrl: res.photoUrl,
          },
        });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error uploading photo.");
    } finally {
      setUploadingPhoto(false);
    }
  }

  if (loading) {
    return (
      <div className="flex h-72 items-center justify-center">
        <div className="flex items-center gap-2.5 text-xs font-semibold text-slate-500">
          <RefreshCw className="h-4 w-4 animate-spin text-blue-600" />
          <span>Loading branch details & institutional overview...</span>
        </div>
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="rounded-2xl border border-rose-200 bg-rose-50 p-6 text-xs text-rose-700 space-y-2">
        <div className="flex items-center gap-2 font-bold text-sm">
          <AlertCircle className="h-5 w-5 text-rose-600 shrink-0" />
          <span>Error Loading Branch Settings</span>
        </div>
        <p>{error}</p>
        <button
          type="button"
          onClick={load}
          className="mt-2 inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-3 py-1.5 font-semibold text-white shadow-xs hover:bg-rose-500 transition"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          <span>Retry</span>
        </button>
      </div>
    );
  }

  if (!data) return null;

  const { school, organization, admin } = data;

  // Font family mapping based on Super Admin customization
  const fontClass =
    organization.descriptionFont === "serif"
      ? "font-serif"
      : organization.descriptionFont === "mono"
      ? "font-mono"
      : "font-sans";

  // Color theme mapping based on Super Admin customization
  const colorTheme =
    organization.descriptionColor === "emerald"
      ? {
          bannerBg: "from-emerald-950 via-teal-950 to-slate-900 border-emerald-900/50",
          accentBadge: "bg-emerald-500/10 text-emerald-300 border-emerald-400/30",
          cardBorder: "border-emerald-200/80 bg-emerald-50/30",
          textColor: "text-emerald-950",
          highlightBadge: "bg-emerald-100 text-emerald-800 border-emerald-200",
        }
      : organization.descriptionColor === "indigo"
      ? {
          bannerBg: "from-indigo-950 via-slate-950 to-purple-950 border-indigo-900/50",
          accentBadge: "bg-indigo-500/10 text-indigo-300 border-indigo-400/30",
          cardBorder: "border-indigo-200/80 bg-indigo-50/30",
          textColor: "text-indigo-950",
          highlightBadge: "bg-indigo-100 text-indigo-800 border-indigo-200",
        }
      : organization.descriptionColor === "slate"
      ? {
          bannerBg: "from-slate-950 via-slate-900 to-zinc-950 border-slate-800",
          accentBadge: "bg-slate-800 text-slate-300 border-slate-700",
          cardBorder: "border-slate-200 bg-slate-50/40",
          textColor: "text-slate-950",
          highlightBadge: "bg-slate-200 text-slate-800 border-slate-300",
        }
      : {
          bannerBg: "from-slate-950 via-blue-950 to-slate-900 border-blue-900/50",
          accentBadge: "bg-blue-500/10 text-blue-300 border-blue-400/30",
          cardBorder: "border-blue-200/80 bg-blue-50/30",
          textColor: "text-blue-950",
          highlightBadge: "bg-blue-100 text-blue-800 border-blue-200",
        };

  return (
    <div className="space-y-6 max-w-5xl mx-auto pb-12">
      {/* Messages */}
      {message && (
        <div className="flex items-center gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-xs font-semibold text-emerald-800 shadow-2xs">
          <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
          <span>{message}</span>
        </div>
      )}
      {error && (
        <div className="flex items-center gap-2 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-xs font-semibold text-rose-700 shadow-2xs">
          <AlertCircle className="h-4 w-4 text-rose-600 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* 1. BRANCH EXECUTIVE HERO BANNER */}
      <section className={`relative overflow-hidden rounded-3xl border bg-gradient-to-br ${colorTheme.bannerBg} p-6 sm:p-8 text-white shadow-lg`}>
        <div className="pointer-events-none absolute -right-16 -top-16 h-64 w-64 rounded-full bg-blue-500/10 blur-3xl" />
        <div className="pointer-events-none absolute right-1/3 -bottom-20 h-56 w-56 rounded-full bg-indigo-500/15 blur-3xl" />

        <div className="relative flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-2 max-w-2xl">
            <div className="flex flex-wrap items-center gap-2">
              <span className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-bold uppercase tracking-wider backdrop-blur-xs ${colorTheme.accentBadge}`}>
                <Building2 className="h-3.5 w-3.5" />
                <span>{organization.name} · Branch Overview</span>
              </span>
              {school.publicId && (
                <span className="font-mono text-xs font-bold text-white/90 bg-white/10 px-2.5 py-0.5 rounded-full border border-white/15">
                  {school.publicId}
                </span>
              )}
            </div>

            <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-white">
              {school.name}
            </h1>

            <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
              Official campus of <strong>{organization.name}</strong>. Operating under the unified educational standards, ethical guidelines, and institutional policies of the central organization.
            </p>

            {/* Quick Live Stats */}
            <div className="pt-2 flex flex-wrap gap-2 text-xs">
              <div className="inline-flex items-center gap-2 rounded-xl bg-white/10 border border-white/15 px-3 py-1.5 backdrop-blur-xs">
                <GraduationCap className="h-4 w-4 text-emerald-400" />
                <span className="font-bold text-white">{school.counts.students}</span>
                <span className="text-slate-300">Enrolled Students</span>
              </div>
              <div className="inline-flex items-center gap-2 rounded-xl bg-white/10 border border-white/15 px-3 py-1.5 backdrop-blur-xs">
                <Users className="h-4 w-4 text-blue-400" />
                <span className="font-bold text-white">{school.counts.teachers}</span>
                <span className="text-slate-300">Faculty Members</span>
              </div>
              <div className="inline-flex items-center gap-2 rounded-xl bg-white/10 border border-white/15 px-3 py-1.5 backdrop-blur-xs">
                <ShieldCheck className="h-4 w-4 text-amber-400" />
                <span className="font-bold text-white">{school.counts.staff}</span>
                <span className="text-slate-300">Staff Members</span>
              </div>
            </div>
          </div>

          {/* Operational Tenure Box */}
          <div className="rounded-2xl border border-white/20 bg-white/10 p-4 sm:p-5 backdrop-blur-md text-left lg:text-right shrink-0">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-300 block mb-1">
              Campus Operating Tenure
            </span>
            <div className="text-xl sm:text-2xl font-black text-white flex items-center lg:justify-end gap-2">
              <Clock className="h-5 w-5 text-emerald-400 shrink-0" />
              <span>{school.operatingTenure.label}</span>
            </div>
            <p className="text-[11px] text-slate-300 mt-1">
              Established on <strong className="text-white">{school.operatingTenure.establishedDateFormatted}</strong>
            </p>
          </div>
        </div>
      </section>

      {/* 2. ILAYS ACADEMY INSTITUTIONAL HERITAGE & PRESENTATION (CUSTOMIZED BY SUPER ADMIN) */}
      <section className={`rounded-3xl border ${colorTheme.cardBorder} p-6 sm:p-7 shadow-xs space-y-4`}>
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/70 pb-4">
          <div className="flex items-center gap-2.5">
            <div className="grid h-9 w-9 place-items-center rounded-xl bg-blue-600 text-white shadow-2xs">
              <Award className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-black tracking-tight text-slate-900">
                {organization.name} — Institutional Identity
              </h2>
              <p className="text-xs text-slate-500">
                Universal identity and core principles formulated by Super Admin for all campuses.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-bold ${colorTheme.highlightBadge}`}>
              <Sparkles className="h-3.5 w-3.5" />
              <span>Founded {organization.foundedYear} · {organization.yearsOfExcellence} Years of Excellence</span>
            </span>
          </div>
        </div>

        {/* Motto Callout */}
        {organization.motto && (
          <div className="rounded-2xl border border-blue-200/70 bg-white/90 p-3.5 flex items-center gap-3">
            <span className="rounded-lg bg-blue-50 px-2 py-1 text-[11px] font-bold text-blue-700 uppercase tracking-wider shrink-0">
              Institutional Motto
            </span>
            <blockquote className="text-sm font-semibold italic text-slate-800">
              &ldquo;{organization.motto}&rdquo;
            </blockquote>
          </div>
        )}

        {/* Rich Description */}
        <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-2xs">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-2">
            Institutional Overview & Vision
          </h3>
          <div className={`text-sm sm:text-base leading-relaxed text-slate-700 ${fontClass}`}>
            {formatRichText(organization.description, organization.descriptionColor || "blue")}
          </div>
        </div>

        <div className="flex items-center gap-2 text-[11px] text-slate-500 pt-1">
          <Info className="h-3.5 w-3.5 text-blue-500 shrink-0" />
          <span>This institutional heritage presentation is synchronized across all active branches of Ilays Academy.</span>
        </div>
      </section>

      {/* 3. ASSIGNED SCHOOL ADMINISTRATOR EMPLOYMENT PROFILE (READ-ONLY EXCEPT PHOTO) */}
      <section className="rounded-3xl border border-slate-200/80 bg-white p-6 sm:p-7 shadow-xs space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div className="flex items-center gap-2.5">
            <div className="grid h-9 w-9 place-items-center rounded-xl bg-emerald-600 text-white shadow-2xs">
              <Shield className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-black tracking-tight text-slate-900">
                School Administrator Profile
              </h2>
              <p className="text-xs text-slate-500">
                Official personal, appointment, and employment details for this campus.
              </p>
            </div>
          </div>

          <div className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-bold text-slate-600">
            <Lock className="h-3.5 w-3.5 text-slate-400" />
            <span>Managed Exclusively by Super Admin</span>
          </div>
        </div>

        {/* Admin Card */}
        <div className="flex flex-col sm:flex-row items-start sm:items-center gap-5 rounded-2xl border border-slate-200/90 bg-slate-50/60 p-5">
          {/* Avatar with Interactive Upload Overlay */}
          <div className="relative group shrink-0">
            {admin.photoUrl ? (
              <img
                src={admin.photoUrl}
                alt={admin.name}
                className="h-20 w-20 rounded-2xl object-cover ring-2 ring-white shadow-md"
              />
            ) : (
              <div className="grid h-20 w-20 place-items-center rounded-2xl bg-gradient-to-tr from-blue-600 to-indigo-600 text-2xl font-black text-white shadow-md">
                {admin.name
                  .split(" ")
                  .map((p) => p[0])
                  .slice(0, 2)
                  .join("")}
              </div>
            )}

            {/* Photo upload trigger */}
            <label
              className="absolute inset-0 flex flex-col items-center justify-center rounded-2xl bg-slate-950/60 opacity-0 group-hover:opacity-100 transition cursor-pointer text-white text-[10px] font-semibold backdrop-blur-2xs"
              title="Click to update your profile photo"
            >
              <Camera className="h-5 w-5 mb-0.5" />
              <span>{uploadingPhoto ? "Saving..." : "Change"}</span>
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                disabled={uploadingPhoto}
                onChange={handlePhotoUpload}
              />
            </label>
          </div>

          <div className="flex-1 min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-xs font-black text-emerald-800 bg-emerald-50 px-2.5 py-0.5 rounded-lg border border-emerald-200">
                {admin.publicId}
              </span>
              <span className="rounded-full bg-blue-100 px-2 py-0.5 text-[10px] font-bold text-blue-800 uppercase tracking-wider">
                Active School Admin
              </span>
            </div>

            <h3 className="text-lg font-black text-slate-900 leading-tight">
              {admin.name}
            </h3>

            <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600 pt-1">
              <div className="flex items-center gap-1.5 font-mono">
                <Mail className="h-3.5 w-3.5 text-slate-400" />
                <span>{admin.email}</span>
              </div>
              {admin.phone && (
                <div className="flex items-center gap-1.5">
                  <Phone className="h-3.5 w-3.5 text-slate-400" />
                  <span>{admin.phone}</span>
                </div>
              )}
              {admin.nationalId && (
                <div className="flex items-center gap-1.5">
                  <span className="font-semibold text-slate-400">NIRA:</span>
                  <span className="font-mono">{admin.nationalId}</span>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Read-Only Details Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          <div className="rounded-2xl border border-slate-200 bg-white p-3.5 space-y-1">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
              Assigned School Branch
            </span>
            <div className="flex items-center gap-1.5 font-semibold text-xs text-slate-800">
              <Building2 className="h-3.5 w-3.5 text-blue-600" />
              <span>{school.name}</span>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-3.5 space-y-1">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
              Joined Organization Date
            </span>
            <div className="flex items-center gap-1.5 font-semibold text-xs text-slate-800">
              <Calendar className="h-3.5 w-3.5 text-slate-500" />
              <span>{admin.joinedAt ? new Date(admin.joinedAt).toLocaleDateString() : "—"}</span>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-3.5 space-y-1">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
              Branch Assignment Date
            </span>
            <div className="flex items-center gap-1.5 font-semibold text-xs text-slate-800">
              <Calendar className="h-3.5 w-3.5 text-emerald-600" />
              <span>{admin.assignedAt ? new Date(admin.assignedAt).toLocaleDateString() : "—"}</span>
            </div>
          </div>
        </div>

        {/* Description / Bio Written by Super Admin */}
        {admin.description && (
          <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 space-y-1">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block">
              Administrative Biography & Notes (Recorded by Super Admin)
            </span>
            <p className="text-xs text-slate-700 leading-relaxed italic">
              &ldquo;{admin.description}&rdquo;
            </p>
          </div>
        )}

        {/* Salary & Compensation Section (If configured) */}
        {admin.salaryContract ? (
          <div className="rounded-2xl border border-emerald-200 bg-emerald-50/50 p-4 space-y-2">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="grid h-7 w-7 place-items-center rounded-lg bg-emerald-100 text-emerald-700">
                  <DollarSign className="h-4 w-4" />
                </div>
                <span className="text-xs font-bold text-emerald-950 uppercase tracking-wider">
                  Compensation & Salary Contract
                </span>
              </div>
              <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                Active Contract
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 text-xs">
              <div>
                <span className="text-slate-500 block text-[10px] uppercase font-bold">Base Salary</span>
                <span className="font-mono text-sm font-black text-emerald-700">
                  ${admin.salaryContract.baseSalary.toLocaleString()} {admin.salaryContract.currency}
                </span>
              </div>
              <div>
                <span className="text-slate-500 block text-[10px] uppercase font-bold">Payment Frequency</span>
                <span className="font-semibold text-slate-800">{admin.salaryContract.payFrequency}</span>
              </div>
              <div>
                <span className="text-slate-500 block text-[10px] uppercase font-bold">Position Designation</span>
                <span className="font-semibold text-slate-800">{admin.salaryContract.jobType || "School Admin"}</span>
              </div>
              <div>
                <span className="text-slate-500 block text-[10px] uppercase font-bold">Contract Effective</span>
                <span className="font-semibold text-slate-800">
                  {admin.salaryContract.startDate ? new Date(admin.salaryContract.startDate).toLocaleDateString() : "Active"}
                </span>
              </div>
            </div>
          </div>
        ) : null}

        <div className="rounded-2xl border border-slate-200/90 bg-white p-3.5 flex items-center justify-between text-xs text-slate-500">
          <div className="flex items-center gap-2">
            <Lock className="h-3.5 w-3.5 text-slate-400" />
            <span>Profile and employment credentials can only be edited by Super Admin.</span>
          </div>
          <span className="text-[11px] font-semibold text-blue-600">
            Hover over your avatar above to change photo
          </span>
        </div>
      </section>

      {/* 4. CAMPUS PHYSICAL LOCATION */}
      <section className="rounded-3xl border border-slate-200/80 bg-white p-6 shadow-xs space-y-3">
        <div className="flex items-center gap-2">
          <MapPin className="h-4 w-4 text-rose-500" />
          <h3 className="text-sm font-bold text-slate-900">Campus Physical Location</h3>
        </div>
        <p className="text-xs text-slate-600 leading-relaxed">
          {school.address || "Institutional campus address not yet specified by administration."}
        </p>
      </section>
    </div>
  );
}
