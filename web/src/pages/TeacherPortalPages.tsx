import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Link, useSearchParams } from "react-router-dom";
import * as XLSX from "xlsx";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Bell,
  BookOpen,
  Calendar,
  Camera,
  Check,
  CheckCircle2,
  ChevronRight,
  ClipboardCheck,
  ClipboardList,
  Clock,
  Download,
  FileSpreadsheet,
  Filter,
  GraduationCap,
  LayoutGrid,
  List,
  Mail,
  PenTool,
  Phone,
  School,
  Search,
  Shield,
  Sparkles,
  Trash2,
  Upload,
  User,
} from "lucide-react";
import { api } from "../lib/api";
import { formatBranch } from "../lib/branchUtils";

type Profile = {
  name: string;
  firstName: string;
  lastName: string;
  publicId: string;
  email: string;
  phone: string | null;
  qualification: string | null;
  status: string;
  schools: number;
  classes: number;
  subjects: number;
  pendingMarks: number;
  announcements: number;
  photoUrl?: string | null;
};

type SchoolCard = {
  id: string;
  name: string;
  code: string;
  type: string;
  active: boolean;
  classes: Array<{ label: string; year: string; sections: string[] }>;
  subjects: string[];
};

type AssignmentRow = {
  id: string;
  schoolId: string;
  school: string;
  year: string;
  academicYearId: string;
  classLabel: string;
  section: string;
  subject: string;
  status: string;
};

type YearOption = { id: string; name: string; isCurrent: boolean };
type ExamOption = { id: string; name: string; type: string; term: string; termLabel: string; year: string };

type SheetRow = {
  examId: string;
  examSubjectId: string;
  sectionId: string;
  subjectId: string;
  schoolId: string;
  school: string;
  academicYearId: string;
  year: string;
  term: string;
  termLabel: string;
  examName: string;
  examType: string;
  examDate: string | null;
  classLabel: string;
  section: string;
  subject: string;
  students: number;
  maxMarks: number;
  status: string;
};

type MarkRow = {
  enrollmentId: string;
  student: string;
  permanentId: string;
  rollNumber: number;
  marks: number | null;
  isAbsent: boolean;
  comment: string;
  state: string;
  rejectReason: string | null;
  canEdit: boolean;
};

const inputField =
  "h-10 rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 text-sm font-medium text-slate-800 outline-none transition focus:bg-white focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100";

function initials(name: string) {
  return (
    name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() ?? "")
      .join("") || "?"
  );
}

function statusLabel(status: string) {
  switch (status) {
    case "READY":
      return "Ready to Enter";
    case "DRAFT":
      return "Draft";
    case "IN_PROGRESS":
      return "In Progress";
    case "SUBMITTED":
      return "Submitted";
    case "RETURNED":
      return "Returned for Correction";
    case "APPROVED":
      return "Approved";
    case "PUBLISHED":
      return "Published";
    default:
      return status;
  }
}

function statusClass(status: string) {
  switch (status) {
    case "READY":
      return "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-600/20";
    case "DRAFT":
    case "IN_PROGRESS":
      return "bg-amber-50 text-amber-700 ring-1 ring-amber-600/20";
    case "SUBMITTED":
      return "bg-indigo-50 text-indigo-700 ring-1 ring-indigo-600/20";
    case "RETURNED":
      return "bg-rose-50 text-rose-700 ring-1 ring-rose-600/20";
    case "APPROVED":
    case "PUBLISHED":
      return "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-600/20";
    default:
      return "bg-slate-100 text-slate-600";
  }
}

function day(value: string | null) {
  if (!value) return "—";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return "—";
  return parsed.toLocaleDateString("en-US", { day: "numeric", month: "short", year: "numeric" });
}

function rememberSchool(schoolId: string) {
  sessionStorage.setItem("teacherSchoolId", schoolId);
}

function rememberedSchool() {
  return sessionStorage.getItem("teacherSchoolId") ?? "";
}

/* =========================================================================
   Profile Card (Soft UI, Compact & Responsive)
   ========================================================================= */
function ProfileCard({
  profile,
  showLink = true,
  onPhotoUpdated,
}: {
  profile: Profile;
  showLink?: boolean;
  onPhotoUpdated?: () => void;
}) {
  const [uploading, setUploading] = useState(false);
  const [photoMsg, setPhotoMsg] = useState("");

  async function handlePhotoChange(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setPhotoMsg("");
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch("/api/v1/auth/profile/photo", {
        method: "POST",
        body: fd,
        credentials: "include",
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || "Could not upload photo");
      setPhotoMsg("Profile photo updated successfully.");
      onPhotoUpdated?.();
    } catch (e) {
      setPhotoMsg(e instanceof Error ? e.message : "Could not upload photo.");
    } finally {
      setUploading(false);
      event.target.value = "";
    }
  }

  async function handlePhotoDelete() {
    setUploading(true);
    setPhotoMsg("");
    try {
      await api("/api/v1/auth/profile/photo", { method: "DELETE" });
      setPhotoMsg("Profile photo removed.");
      onPhotoUpdated?.();
    } catch (e) {
      setPhotoMsg(e instanceof Error ? e.message : "Could not remove photo.");
    } finally {
      setUploading(false);
    }
  }

  return (
    <section className="relative overflow-hidden rounded-2xl border border-slate-200/90 bg-white p-5 sm:p-6 shadow-xs">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-5">
        <div className="flex items-center gap-4">
          <div className="relative shrink-0">
            {profile.photoUrl ? (
              <img
                src={profile.photoUrl}
                alt={profile.name}
                className="h-16 w-16 sm:h-18 sm:w-18 rounded-2xl object-cover ring-2 ring-indigo-500/10 shadow-sm"
              />
            ) : (
              <div className="grid h-16 w-16 sm:h-18 sm:w-18 place-items-center rounded-2xl bg-gradient-to-tr from-indigo-600 to-indigo-700 text-xl font-bold text-white shadow-sm">
                {initials(profile.name)}
              </div>
            )}
            {!showLink && (
              <label
                className="absolute -bottom-1 -right-1 grid h-7 w-7 cursor-pointer place-items-center rounded-lg bg-indigo-600 text-white shadow-sm hover:bg-indigo-700 transition"
                title="Change profile photo"
              >
                <Camera className="h-3.5 w-3.5" />
                <input
                  type="file"
                  className="hidden"
                  accept="image/jpeg,image/png,image/webp"
                  disabled={uploading}
                  onChange={handlePhotoChange}
                />
              </label>
            )}
          </div>

          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg sm:text-xl font-bold text-slate-900 truncate">{profile.name}</h2>
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700 ring-1 ring-emerald-600/20">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                {profile.status}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
              <span className="font-mono font-medium text-slate-600 bg-slate-100 px-2 py-0.5 rounded-md">
                {profile.publicId}
              </span>
              {profile.qualification && (
                <span className="flex items-center gap-1 text-slate-600">
                  <GraduationCap className="h-3.5 w-3.5 text-indigo-500" />
                  {profile.qualification}
                </span>
              )}
            </div>

            {!showLink && (
              <div className="mt-2.5 flex flex-wrap items-center gap-2 pt-1">
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-2xs hover:bg-slate-50 transition">
                  <Upload className="h-3.5 w-3.5 text-indigo-600" />
                  {uploading ? "Uploading..." : "Change Photo"}
                  <input
                    type="file"
                    className="hidden"
                    accept="image/jpeg,image/png,image/webp"
                    disabled={uploading}
                    onChange={handlePhotoChange}
                  />
                </label>
                {profile.photoUrl && (
                  <button
                    type="button"
                    onClick={handlePhotoDelete}
                    disabled={uploading}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100 transition"
                  >
                    <Trash2 className="h-3.5 w-3.5" /> Remove
                  </button>
                )}
              </div>
            )}
          </div>
        </div>

        {showLink && (
          <Link
            to="/teacher/profile"
            className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200/90 bg-slate-50/70 hover:bg-white hover:border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 shadow-2xs transition"
          >
            <User className="h-3.5 w-3.5 text-slate-500" />
            <span>View Full Profile</span>
          </Link>
        )}
      </div>

      {photoMsg && (
        <p className="mt-4 rounded-xl bg-indigo-50 px-3.5 py-2 text-xs font-medium text-indigo-700 border border-indigo-100">
          {photoMsg}
        </p>
      )}

      {/* Profile Details Chips */}
      <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 border-t border-slate-100 pt-4">
        <div className="flex items-center gap-2.5 rounded-xl bg-slate-50/80 px-3.5 py-2.5 border border-slate-100">
          <Mail className="h-4 w-4 text-slate-400 shrink-0" />
          <div className="min-w-0">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Email Address</div>
            <div className="text-xs font-semibold text-slate-800 truncate">{profile.email}</div>
          </div>
        </div>

        <div className="flex items-center gap-2.5 rounded-xl bg-slate-50/80 px-3.5 py-2.5 border border-slate-100">
          <Phone className="h-4 w-4 text-slate-400 shrink-0" />
          <div className="min-w-0">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Phone Number</div>
            <div className="text-xs font-semibold text-slate-800 truncate">{profile.phone || "Not recorded"}</div>
          </div>
        </div>

        <div className="flex items-center gap-2.5 rounded-xl bg-slate-50/80 px-3.5 py-2.5 border border-slate-100">
          <GraduationCap className="h-4 w-4 text-slate-400 shrink-0" />
          <div className="min-w-0">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Qualification</div>
            <div className="text-xs font-semibold text-slate-800 truncate">{profile.qualification || "Not recorded"}</div>
          </div>
        </div>

        <div className="flex items-center gap-2.5 rounded-xl bg-slate-50/80 px-3.5 py-2.5 border border-slate-100">
          <School className="h-4 w-4 text-slate-400 shrink-0" />
          <div className="min-w-0">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Account Role</div>
            <div className="text-xs font-semibold text-slate-800">Teacher</div>
          </div>
        </div>
      </div>
    </section>
  );
}

/* =========================================================================
   Teacher Dashboard (Soft UI, Modern Metrics & Quick Actions)
   ========================================================================= */
export function TeacherDashboard() {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [assignments, setAssignments] = useState<AssignmentRow[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([
      api<Profile>("/api/v1/teacher/me"),
      api<AssignmentRow[]>("/api/v1/teacher/assignments").catch(() => []),
    ])
      .then(([prof, assign]) => {
        setProfile(prof);
        setAssignments(assign);
      })
      .catch((caught: unknown) => {
        setError(caught instanceof Error ? caught.message : "Could not load dashboard.");
      })
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return (
      <div className="max-w-6xl mx-auto space-y-4 animate-pulse">
        <div className="h-48 rounded-2xl bg-slate-100" />
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-24 rounded-2xl bg-slate-100" />
          ))}
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="max-w-6xl mx-auto rounded-2xl bg-rose-50 border border-rose-200/80 p-5 text-sm text-rose-700 flex items-center gap-3">
        <AlertCircle className="h-5 w-5 shrink-0" />
        <span>{error}</span>
      </div>
    );
  }

  if (!profile) return null;

  return (
    <div className="max-w-6xl mx-auto space-y-6 pb-12">
      {/* Teacher Profile Summary */}
      <ProfileCard profile={profile} />

      {/* 4 Soft Metric Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="rounded-2xl border border-slate-200/80 bg-white p-4.5 shadow-2xs hover:shadow-xs transition">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">Assigned Schools</span>
            <div className="grid h-8 w-8 place-items-center rounded-xl bg-blue-50 text-blue-600">
              <School className="h-4 w-4" />
            </div>
          </div>
          <div className="mt-2 text-2xl font-bold text-slate-900">{profile.schools}</div>
          <Link
            to="/teacher/schools"
            className="mt-2 inline-flex items-center gap-1 text-[11px] font-semibold text-blue-600 hover:text-blue-700"
          >
            <span>View campuses</span>
            <ChevronRight className="h-3 w-3" />
          </Link>
        </div>

        <div className="rounded-2xl border border-slate-200/80 bg-white p-4.5 shadow-2xs hover:shadow-xs transition">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">Assigned Classes</span>
            <div className="grid h-8 w-8 place-items-center rounded-xl bg-indigo-50 text-indigo-600">
              <GraduationCap className="h-4 w-4" />
            </div>
          </div>
          <div className="mt-2 text-2xl font-bold text-slate-900">{profile.classes}</div>
          <Link
            to="/teacher/assignments"
            className="mt-2 inline-flex items-center gap-1 text-[11px] font-semibold text-indigo-600 hover:text-indigo-700"
          >
            <span>View classes</span>
            <ChevronRight className="h-3 w-3" />
          </Link>
        </div>

        <div className="rounded-2xl border border-slate-200/80 bg-white p-4.5 shadow-2xs hover:shadow-xs transition">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">Assigned Subjects</span>
            <div className="grid h-8 w-8 place-items-center rounded-xl bg-violet-50 text-violet-600">
              <BookOpen className="h-4 w-4" />
            </div>
          </div>
          <div className="mt-2 text-2xl font-bold text-slate-900">{profile.subjects}</div>
          <span className="mt-2 block text-[11px] text-slate-400">Teaching subjects</span>
        </div>

        <div className="rounded-2xl border border-slate-200/80 bg-white p-4.5 shadow-2xs hover:shadow-xs transition">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">Pending Marks</span>
            <div className="grid h-8 w-8 place-items-center rounded-xl bg-amber-50 text-amber-600">
              <ClipboardList className="h-4 w-4" />
            </div>
          </div>
          <div className="mt-2 text-2xl font-bold text-slate-900">{profile.pendingMarks}</div>
          <Link
            to="/teacher/marks"
            className="mt-2 inline-flex items-center gap-1 text-[11px] font-semibold text-amber-600 hover:text-amber-700"
          >
            <span>Enter marks</span>
            <ChevronRight className="h-3 w-3" />
          </Link>
        </div>
      </div>

      {/* Quick Action Hub (Soft Elevated Buttons) */}
      <section className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs">
        <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-3.5">
          Quick Action Shortcuts
        </h3>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <Link
            to="/teacher/marks"
            className="group flex flex-col p-3.5 rounded-xl border border-slate-200/80 bg-slate-50/50 hover:bg-indigo-50/50 hover:border-indigo-200 transition"
          >
            <div className="grid h-9 w-9 place-items-center rounded-lg bg-indigo-100/70 text-indigo-700 group-hover:bg-indigo-600 group-hover:text-white transition">
              <PenTool className="h-4.5 w-4.5" />
            </div>
            <div className="mt-3 text-sm font-bold text-slate-900 group-hover:text-indigo-900">Marks Entry</div>
            <p className="mt-0.5 text-[11px] text-slate-500 line-clamp-1">Submit exam marks & drafts</p>
          </Link>

          <Link
            to="/teacher/attendance"
            className="group flex flex-col p-3.5 rounded-xl border border-slate-200/80 bg-slate-50/50 hover:bg-emerald-50/50 hover:border-emerald-200 transition"
          >
            <div className="grid h-9 w-9 place-items-center rounded-lg bg-emerald-100/70 text-emerald-700 group-hover:bg-emerald-600 group-hover:text-white transition">
              <ClipboardCheck className="h-4.5 w-4.5" />
            </div>
            <div className="mt-3 text-sm font-bold text-slate-900 group-hover:text-emerald-900">Daily Attendance</div>
            <p className="mt-0.5 text-[11px] text-slate-500 line-clamp-1">Mark student attendance</p>
          </Link>

          <Link
            to="/teacher/conduct"
            className="group flex flex-col p-3.5 rounded-xl border border-slate-200/80 bg-slate-50/50 hover:bg-violet-50/50 hover:border-violet-200 transition"
          >
            <div className="grid h-9 w-9 place-items-center rounded-lg bg-violet-100/70 text-violet-700 group-hover:bg-violet-600 group-hover:text-white transition">
              <Shield className="h-4.5 w-4.5" />
            </div>
            <div className="mt-3 text-sm font-bold text-slate-900 group-hover:text-violet-900">Conduct & Welfare</div>
            <p className="mt-0.5 text-[11px] text-slate-500 line-clamp-1">Report student incidents or merits</p>
          </Link>

          <Link
            to="/teacher/assignments"
            className="group flex flex-col p-3.5 rounded-xl border border-slate-200/80 bg-slate-50/50 hover:bg-blue-50/50 hover:border-blue-200 transition"
          >
            <div className="grid h-9 w-9 place-items-center rounded-lg bg-blue-100/70 text-blue-700 group-hover:bg-blue-600 group-hover:text-white transition">
              <GraduationCap className="h-4.5 w-4.5" />
            </div>
            <div className="mt-3 text-sm font-bold text-slate-900 group-hover:text-blue-900">My Classes</div>
            <p className="mt-0.5 text-[11px] text-slate-500 line-clamp-1">View class and subject timetable</p>
          </Link>
        </div>
      </section>

      {/* Teaching Classes Overview (Soft UI Preview on Dashboard) */}
      <section className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs">
        <div className="flex items-center justify-between pb-3.5 border-b border-slate-100">
          <div>
            <h3 className="text-sm font-bold text-slate-900">Assigned Classes & Subjects</h3>
            <p className="text-xs text-slate-500">Your current teaching assignments</p>
          </div>
          <Link
            to="/teacher/assignments"
            className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 hover:text-indigo-700"
          >
            <span>View All ({assignments.length})</span>
            <ChevronRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        {assignments.length === 0 ? (
          <div className="py-8 text-center text-xs text-slate-500">
            No teaching assignments recorded yet. Contact your School Administrator to assign classes.
          </div>
        ) : (
          <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {assignments.slice(0, 6).map((assign) => (
              <div
                key={assign.id}
                className="flex flex-col justify-between p-3.5 rounded-xl border border-slate-200/80 bg-slate-50/40 hover:bg-white hover:border-indigo-200 hover:shadow-2xs transition"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-sm text-slate-900">{assign.subject}</span>
                    <span className="rounded-md bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700 ring-1 ring-emerald-600/20">
                      {assign.status}
                    </span>
                  </div>
                  <div className="mt-1 text-xs font-medium text-slate-600">
                    {assign.classLabel} · Section {assign.section}
                  </div>
                  <div className="mt-0.5 text-[11px] text-slate-400">
                    {formatBranch(assign.school).branchName} · {assign.year}
                  </div>
                </div>

                <div className="mt-3 pt-2.5 border-t border-slate-100 flex items-center justify-between gap-2">
                  <Link
                    to="/teacher/marks"
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-indigo-600 hover:text-indigo-700"
                  >
                    <PenTool className="h-3 w-3" />
                    <span>Enter Marks</span>
                  </Link>
                  <Link
                    to="/teacher/attendance"
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-600 hover:text-slate-800"
                  >
                    <ClipboardCheck className="h-3 w-3" />
                    <span>Attendance</span>
                  </Link>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

/* =========================================================================
   Teacher Profile Page
   ========================================================================= */
export function TeacherProfilePage() {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [error, setError] = useState("");

  const load = () => {
    api<Profile>("/api/v1/teacher/me")
      .then(setProfile)
      .catch((caught: unknown) => setError(caught instanceof Error ? caught.message : "Could not load profile."));
  };

  useEffect(() => {
    load();
  }, []);

  if (error) {
    return (
      <div className="max-w-4xl mx-auto rounded-2xl bg-rose-50 border border-rose-200 p-5 text-sm text-rose-700">
        {error}
      </div>
    );
  }

  if (!profile) return <p className="text-sm text-slate-500 max-w-4xl mx-auto">Loading profile...</p>;

  return (
    <div className="max-w-4xl mx-auto space-y-6 pb-12">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-slate-900">My Teacher Profile</h1>
          <p className="text-xs text-slate-500">View and update your personal teaching profile details.</p>
        </div>
        <Link
          to="/teacher/dashboard"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Back to Dashboard</span>
        </Link>
      </div>

      <ProfileCard profile={profile} showLink={false} onPhotoUpdated={load} />
    </div>
  );
}

/* =========================================================================
   Teacher Schools Page (Campuses)
   ========================================================================= */
export function TeacherSchoolsPage() {
  const [schools, setSchools] = useState<SchoolCard[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api<SchoolCard[]>("/api/v1/teacher/schools")
      .then(setSchools)
      .catch((caught: unknown) => setError(caught instanceof Error ? caught.message : "Could not load schools."))
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <p className="text-sm text-slate-500 max-w-6xl mx-auto">Loading your schools...</p>;
  if (error) return <p className="max-w-6xl mx-auto rounded-xl bg-rose-50 p-4 text-sm text-rose-600">{error}</p>;
  if (!schools.length) return <Empty text="You are not assigned to any school or campus yet." />;

  return (
    <div className="max-w-6xl mx-auto space-y-6 pb-12">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Assigned Campuses & Schools</h1>
          <p className="text-xs text-slate-500">Schools where you have teaching or administrative assignments.</p>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {schools.map((school) => {
          const hasClasses = school.classes && school.classes.length > 0;
          return (
            <article
              key={school.id}
              className="group flex flex-col justify-between rounded-2xl border border-slate-200/90 bg-white p-5 shadow-2xs hover:border-indigo-300 hover:shadow-xs transition duration-200"
            >
              <div>
                <div className="flex items-start justify-between gap-2.5">
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-indigo-50 text-indigo-600 group-hover:bg-indigo-600 group-hover:text-white transition-colors">
                      <School className="h-5 w-5" />
                    </span>
                    <div className="min-w-0">
                      <h2 className="text-sm font-bold text-slate-900 truncate" title={school.name}>
                        {school.name}
                      </h2>
                      <p className="text-[11px] font-medium text-slate-500 truncate">
                        {school.code} · {formatBranch(school.name).branchName}
                      </p>
                    </div>
                  </div>
                  <span
                    className={`shrink-0 rounded-full px-2.5 py-0.5 text-[10px] font-bold ${school.active
                      ? "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-600/20"
                      : "bg-slate-100 text-slate-600"
                      }`}
                  >
                    {school.active ? "Active" : "Inactive"}
                  </span>
                </div>

                {/* Assignments preview */}
                <div className="mt-4 space-y-2 border-t border-slate-100 pt-3 text-xs">
                  {hasClasses ? (
                    <div className="flex flex-wrap gap-1.5">
                      {school.classes.slice(0, 4).map((item) => (
                        <span
                          key={`${item.year}-${item.label}`}
                          className="inline-flex items-center rounded-lg bg-slate-100 px-2.5 py-1 text-[11px] font-medium text-slate-700"
                        >
                          {item.label} ({item.sections.join(", ")})
                        </span>
                      ))}
                      {school.classes.length > 4 && (
                        <span className="inline-flex items-center rounded-lg bg-slate-50 px-2 py-0.5 text-[10px] font-medium text-slate-500">
                          +{school.classes.length - 4} more
                        </span>
                      )}
                    </div>
                  ) : (
                    <p className="text-[11px] text-slate-400">No active teaching classes assigned yet.</p>
                  )}
                </div>
              </div>

              <div className="mt-4 pt-3 border-t border-slate-100">
                <Link
                  to={`/teacher/assignments?school=${school.id}`}
                  onClick={() => rememberSchool(school.id)}
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-slate-50 hover:bg-indigo-600 hover:text-white px-3 py-2 text-xs font-semibold text-slate-700 transition shadow-2xs group-hover:bg-indigo-600 group-hover:text-white"
                >
                  <span>View Assignments</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}

/* =========================================================================
   Teacher Assignments Page (CLASSES VIEW DESIGN)
   ========================================================================= */
type GroupedAssignment = {
  key: string;
  year: string;
  classLabel: string;
  section: string;
  schoolId: string;
  school: string;
  subjects: string[];
  status: string;
};

export function TeacherAssignmentsPage() {
  const [params] = useSearchParams();
  const [rows, setRows] = useState<AssignmentRow[]>([]);
  const [schoolId, setSchoolId] = useState(params.get("school") ?? rememberedSchool());
  const [searchTerm, setSearchTerm] = useState("");
  const [viewLayout, setViewLayout] = useState<"GRID" | "TABLE">("GRID");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api<AssignmentRow[]>("/api/v1/teacher/assignments")
      .then((data) => {
        setRows(data);
        setSchoolId((current) =>
          current && data.some((row) => row.schoolId === current) ? current : data[0]?.schoolId ?? ""
        );
      })
      .catch((caught: unknown) => setError(caught instanceof Error ? caught.message : "Could not load assignments."))
      .finally(() => setLoading(false));
  }, []);

  const schools = [...new Map(rows.map((row) => [row.schoolId, row.school])).entries()];
  const visible = rows.filter((row) => row.schoolId === schoolId);

  // Group assignments by year + classLabel + section
  const groupedAssignments = useMemo<GroupedAssignment[]>(() => {
    const map = new Map<string, GroupedAssignment>();
    for (const row of visible) {
      const key = `${row.year}:::${row.classLabel}:::${row.section}`;
      const existing = map.get(key);
      if (existing) {
        if (!existing.subjects.includes(row.subject)) {
          existing.subjects.push(row.subject);
        }
        if (row.status === "Active") {
          existing.status = "Active";
        }
      } else {
        map.set(key, {
          key,
          year: row.year,
          classLabel: row.classLabel,
          section: row.section,
          schoolId: row.schoolId,
          school: row.school,
          subjects: [row.subject],
          status: row.status,
        });
      }
    }
    return [...map.values()];
  }, [visible]);

  // Search filter across class, section, year, and assigned subjects
  const filteredGroups = useMemo<GroupedAssignment[]>(() => {
    if (!searchTerm.trim()) return groupedAssignments;
    const q = searchTerm.toLowerCase();
    return groupedAssignments.filter(
      (group) =>
        group.classLabel.toLowerCase().includes(q) ||
        group.section.toLowerCase().includes(q) ||
        group.year.toLowerCase().includes(q) ||
        group.subjects.some((subj) => subj.toLowerCase().includes(q))
    );
  }, [groupedAssignments, searchTerm]);

  const years: string[] = [...new Set(filteredGroups.map((group) => group.year))];

  if (loading) return <p className="text-sm text-slate-500 max-w-6xl mx-auto">Loading assignments...</p>;
  if (error) return <p className="max-w-6xl mx-auto rounded-xl bg-rose-50 p-4 text-sm text-rose-600">{error}</p>;
  if (!rows.length) return <Empty text="You have no class or subject assignments yet." />;

  return (
    <div className="max-w-6xl mx-auto space-y-6 pb-12">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">My Classes & Subjects</h1>
          <p className="text-xs text-slate-500">
            View all classes, sections, and subjects assigned to you across your school branches.
          </p>
        </div>

        {/* View Toggle */}
        <div className="flex items-center gap-1 rounded-xl bg-slate-100 p-1 border border-slate-200/80">
          <button
            type="button"
            onClick={() => setViewLayout("GRID")}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${viewLayout === "GRID"
              ? "bg-white text-indigo-700 shadow-2xs"
              : "text-slate-600 hover:text-slate-900"
              }`}
          >
            <LayoutGrid className="h-3.5 w-3.5" />
            <span>Cards</span>
          </button>
          <button
            type="button"
            onClick={() => setViewLayout("TABLE")}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${viewLayout === "TABLE"
              ? "bg-white text-indigo-700 shadow-2xs"
              : "text-slate-600 hover:text-slate-900"
              }`}
          >
            <List className="h-3.5 w-3.5" />
            <span>Table</span>
          </button>
        </div>
      </div>

      {/* Multi-Campus Quick Switcher (when assigned to multiple schools) */}
      {schools.length > 1 && (
        <div className="flex flex-wrap items-center gap-2 rounded-2xl bg-white border border-slate-200/80 p-2.5 shadow-2xs">
          <span className="text-xs font-bold uppercase tracking-wider text-slate-400 px-2">Campuses:</span>
          {schools.map(([id, name]) => {
            const isSelected = id === schoolId;
            const count = rows.filter((r) => r.schoolId === id).length;
            return (
              <button
                key={id}
                type="button"
                onClick={() => {
                  setSchoolId(id);
                  rememberSchool(id);
                }}
                className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-1.5 text-xs font-bold transition cursor-pointer ${isSelected
                  ? "bg-indigo-600 text-white shadow-xs"
                  : "bg-slate-50 text-slate-700 hover:bg-slate-100 border border-slate-200/70"
                  }`}
              >
                <School className={`h-3.5 w-3.5 ${isSelected ? "text-white" : "text-slate-400"}`} />
                <span>{formatBranch(name).branchName}</span>
                <span
                  className={`rounded-full px-1.5 py-0.2 text-[10px] font-mono ${isSelected ? "bg-indigo-500 text-white" : "bg-white text-slate-600 border border-slate-200"
                    }`}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {/* Filter Toolbar (Soft UI) */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white p-3.5 shadow-2xs">
        <div className="flex flex-wrap items-center gap-3">
          {/* School Selector */}
          <div className="flex items-center gap-2">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-400">Campus:</span>
            <select
              className="h-9 rounded-xl border border-slate-200 bg-slate-50/80 px-3 text-xs font-semibold text-slate-800 outline-none focus:bg-white focus:border-indigo-500"
              value={schoolId}
              onChange={(event) => {
                setSchoolId(event.target.value);
                rememberSchool(event.target.value);
              }}
            >
              {schools.map(([id, name]) => (
                <option key={id} value={id}>
                  {formatBranch(name).branchName}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Search */}
        <div className="relative min-w-[220px]">
          <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
          <input
            type="text"
            placeholder="Search class, section, or subject..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="h-9 w-full rounded-xl border border-slate-200 bg-slate-50/80 pl-8 pr-3 text-xs text-slate-800 outline-none focus:bg-white focus:border-indigo-500"
          />
        </div>
      </div>

      {/* Classes Display: 1 Card per Academic Year (sorted Class 1..8, Form 1..4) */}
      {filteredGroups.length === 0 ? (
        <Empty text="No matching class or subject assignments found." />
      ) : (
        years.map((year) => {
          const rankClassLabel = (label: string) => {
            const m = label.match(/(class|form)\s*(\d+)/i);
            if (!m) return 999;
            const kind = m[1].toLowerCase() === "class" ? 0 : 100;
            return kind + Number(m[2]);
          };
          const yearGroups = filteredGroups
            .filter((g) => g.year === year)
            .sort((a, b) => {
              const cmp = rankClassLabel(a.classLabel) - rankClassLabel(b.classLabel);
              if (cmp !== 0) return cmp;
              return a.section.localeCompare(b.section);
            });
          const branchLabel = yearGroups[0] ? formatBranch(yearGroups[0].school).branchName : "";

          return (
            <section key={year} className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
                <div className="flex items-center gap-2.5">
                  <div className="grid h-9 w-9 place-items-center rounded-xl bg-indigo-50 text-indigo-600">
                    <Calendar className="h-4 w-4" />
                  </div>
                  <div>
                    <div className="text-sm font-extrabold text-slate-900">Academic Year: {year}</div>
                    {branchLabel && (
                      <div className="text-[11px] font-semibold text-slate-500 flex items-center gap-1">
                        <School className="h-3 w-3 text-slate-400" />
                        {branchLabel}
                      </div>
                    )}
                  </div>
                </div>
                <span className="rounded-full bg-indigo-50 border border-indigo-100 px-3 py-1 text-[11px] font-bold text-indigo-700">
                  {yearGroups.length} {yearGroups.length === 1 ? "Class" : "Classes"}
                </span>
              </div>

              {viewLayout === "GRID" ? (
                /* 1 Card per Academic Year containing ordered Class 1..8 & Form 1..4 items */
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {yearGroups.map((group) => (
                    <article
                      key={group.key}
                      className="group flex flex-col justify-between rounded-xl border border-slate-200/80 bg-slate-50/40 p-4 hover:border-indigo-300 hover:bg-white transition duration-200"
                    >
                      <div>
                        {/* Header */}
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-2.5">
                            <div className="grid h-8 w-8 place-items-center rounded-lg bg-indigo-50 text-indigo-600 group-hover:bg-indigo-600 group-hover:text-white transition">
                              <GraduationCap className="h-4 w-4" />
                            </div>
                            <div>
                              <h3 className="font-bold text-sm text-slate-900 group-hover:text-indigo-900 transition">
                                {group.classLabel} — Section {group.section}
                              </h3>
                            </div>
                          </div>
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                              group.status === "Active"
                                ? "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-600/20"
                                : "bg-slate-100 text-slate-600"
                            }`}
                          >
                            {group.status}
                          </span>
                        </div>

                        {/* Assigned Subjects Clean List */}
                        <div className="mt-3 pt-2.5 border-t border-slate-200/60 space-y-1.5">
                          <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-slate-400">
                            <span>Assigned Subjects</span>
                            <span className="font-mono text-slate-500 font-semibold">
                              {group.subjects.length} {group.subjects.length === 1 ? "Subject" : "Subjects"}
                            </span>
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            {group.subjects.map((subj) => (
                              <span
                                key={subj}
                                className="inline-flex items-center gap-1 rounded-lg bg-white border border-indigo-100 px-2 py-0.5 text-xs font-semibold text-indigo-800 capitalize"
                              >
                                <BookOpen className="h-3 w-3 text-indigo-500" />
                                {subj}
                              </span>
                            ))}
                          </div>
                        </div>
                      </div>
                    </article>
                  ))}
                </div>
              ) : (
                /* Table View */
                <div className="overflow-x-auto rounded-2xl border border-slate-200/90 bg-white shadow-2xs">
                  <table className="w-full min-w-[640px] text-left text-sm">
                    <thead className="bg-slate-50/80 text-xs font-semibold uppercase tracking-wider text-slate-500 border-b border-slate-100">
                      <tr>
                        <th className="px-5 py-3.5">Class / Form</th>
                        <th className="px-4 py-3.5">Section</th>
                        <th className="px-5 py-3.5">Assigned Subjects</th>
                        <th className="px-4 py-3.5">Campus</th>
                        <th className="px-4 py-3.5 text-right">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {yearGroups.map((group) => (
                        <tr key={group.key} className="hover:bg-slate-50/60 transition">
                          <td className="px-5 py-3.5 font-bold text-slate-900">{group.classLabel}</td>
                          <td className="px-4 py-3.5 font-semibold text-slate-700 font-mono text-xs">Section {group.section}</td>
                          <td className="px-5 py-3.5">
                            <div className="flex flex-wrap gap-1.5">
                              {group.subjects.map((subj) => (
                                <span
                                  key={subj}
                                  className="inline-flex items-center gap-1 rounded-lg bg-indigo-50/80 border border-indigo-100 px-2 py-0.5 text-xs font-semibold text-indigo-700 capitalize"
                                >
                                  <BookOpen className="h-3 w-3 text-indigo-500" />
                                  {subj}
                                </span>
                              ))}
                            </div>
                          </td>
                          <td className="px-4 py-3.5 text-xs text-slate-500 font-medium">{formatBranch(group.school).branchName}</td>
                          <td className="px-4 py-3.5 text-right">
                            <span
                              className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${group.status === "Active"
                                ? "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-600/20"
                                : "bg-slate-100 text-slate-600"
                                }`}
                            >
                              {group.status}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          );
        })
      )}
    </div>
  );
}

/* =========================================================================
   Teacher Exams & Results Page
   ========================================================================= */
export function TeacherExamsPage() {
  const [schools, setSchools] = useState<Array<{ id: string; name: string }>>([]);
  const [schoolCards, setSchoolCards] = useState<SchoolCard[]>([]);
  const [schoolId, setSchoolId] = useState(rememberedSchool());
  const [years, setYears] = useState<YearOption[]>([]);
  const [yearId, setYearId] = useState("");
  const [sheets, setSheets] = useState<SheetRow[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api<SchoolCard[]>("/api/v1/teacher/schools")
      .then((rows) => {
        setSchoolCards(rows);
        setSchools(rows.map((row) => ({ id: row.id, name: row.name })));
        setSchoolId((current) =>
          current && rows.some((row) => row.id === current) ? current : rows[0]?.id ?? ""
        );
      })
      .catch((caught: unknown) => setError(caught instanceof Error ? caught.message : "Could not load schools."))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (!schoolId) return;
    rememberSchool(schoolId);
    setYearId("");
    api<YearOption[]>(`/api/v1/teacher/years?schoolId=${schoolId}`)
      .then((rows) => {
        setYears(rows);
        setYearId(rows.find((row) => row.isCurrent)?.id ?? rows[0]?.id ?? "");
      })
      .catch((caught: unknown) => setError(caught instanceof Error ? caught.message : "Could not load academic years."));
  }, [schoolId]);

  useEffect(() => {
    if (!schoolId || !yearId) {
      setSheets([]);
      return;
    }
    api<{ sheets: SheetRow[] }>(`/api/v1/teacher/exams?schoolId=${schoolId}&academicYearId=${yearId}`)
      .then((data) => setSheets(data.sheets))
      .catch((caught: unknown) => setError(caught instanceof Error ? caught.message : "Could not load exams."));
  }, [schoolId, yearId]);

  const hasAssignedClasses = schoolCards.some((s) => s.classes && s.classes.length > 0);

  if (!loading && schoolCards.length > 0 && !hasAssignedClasses) {
    return (
      <div className="max-w-4xl mx-auto rounded-2xl border border-amber-200/80 bg-amber-50/60 p-6 text-center">
        <div className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-amber-100 text-amber-700">
          <GraduationCap className="h-6 w-6" />
        </div>
        <h3 className="mt-3 text-base font-bold text-slate-900">No Teaching Classes Assigned</h3>
        <p className="mt-1 text-sm text-slate-600 max-w-md mx-auto">
          You have not been assigned to any classes or subjects yet. Please contact your school administrator to assign your classes before viewing exams.
        </p>
      </div>
    );
  }

  return (
    <div className="max-w-6xl mx-auto space-y-6 pb-12">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Exams & Marksheets</h1>
          <p className="text-xs text-slate-500">School exams and marksheets for your assigned classes and subjects.</p>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="grid gap-3 rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs md:grid-cols-2">
        <label className="text-xs font-bold uppercase tracking-wider text-slate-500">
          Campus / School
          <select
            className={`${inputField} mt-1.5 w-full`}
            value={schoolId}
            onChange={(event) => setSchoolId(event.target.value)}
          >
            {schools.map((school) => (
              <option key={school.id} value={school.id}>
                {formatBranch(school.name).branchName}
              </option>
            ))}
          </select>
        </label>
        <label className="text-xs font-bold uppercase tracking-wider text-slate-500">
          Academic Year
          <select
            className={`${inputField} mt-1.5 w-full`}
            value={yearId}
            onChange={(event) => setYearId(event.target.value)}
          >
            {years.map((year) => (
              <option key={year.id} value={year.id}>
                {year.name}
                {year.isCurrent ? " · Current" : ""}
              </option>
            ))}
            {!years.length ? <option value="">No academic year</option> : null}
          </select>
        </label>
      </div>

      {loading && <p className="text-sm text-slate-500">Loading exams...</p>}
      {error && <p className="rounded-xl bg-rose-50 p-4 text-sm text-rose-600">{error}</p>}
      {!loading && yearId && !sheets.length && (
        <Empty text="No exam marksheets currently available for this school and academic year." />
      )}

      {sheets.length > 0 && (
        <div className="overflow-x-auto rounded-2xl border border-slate-200/90 bg-white shadow-2xs">
          <table className="w-full min-w-[860px] text-left text-sm">
            <thead className="bg-slate-50/80 text-xs font-semibold uppercase tracking-wider text-slate-500 border-b border-slate-100">
              <tr>
                <th className="px-4 py-3">Exam</th>
                <th className="px-4 py-3">Class</th>
                <th className="px-4 py-3">Section</th>
                <th className="px-4 py-3">Subject</th>
                <th className="px-4 py-3">Students</th>
                <th className="px-4 py-3">Max Marks</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {sheets.map((sheet) => (
                <tr key={`${sheet.examSubjectId}-${sheet.sectionId}`} className="hover:bg-slate-50/60 transition">
                  <td className="px-4 py-3 font-semibold text-slate-900">{sheet.examName}</td>
                  <td className="px-4 py-3 text-slate-700">{sheet.classLabel}</td>
                  <td className="px-4 py-3 font-mono text-xs text-slate-600">{sheet.section}</td>
                  <td className="px-4 py-3 font-bold text-slate-900">{sheet.subject}</td>
                  <td className="px-4 py-3 text-slate-600">{sheet.students}</td>
                  <td className="px-4 py-3 text-slate-600 font-mono text-xs">{sheet.maxMarks}</td>
                  <td className="px-4 py-3">
                    <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${statusClass(sheet.status)}`}>
                      {statusLabel(sheet.status)}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <Link
                      to={`/teacher/marks?section=${sheet.sectionId}&subject=${sheet.subjectId}&term=${sheet.term}&exam=${sheet.examId}`}
                      className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 px-3 py-1.5 text-xs font-semibold text-white shadow-2xs transition"
                    >
                      <PenTool className="h-3 w-3" />
                      <span>Open</span>
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

/* =========================================================================
   Teacher Marks Entry Page
   ========================================================================= */
export function TeacherMarksPage() {
  const [params, setParams] = useSearchParams();
  const [schools, setSchools] = useState<Array<{ id: string; name: string }>>([]);
  const [, setSchoolCards] = useState<SchoolCard[]>([]);
  const [schoolId, setSchoolId] = useState(rememberedSchool());
  const [years, setYears] = useState<YearOption[]>([]);
  const [yearId, setYearId] = useState("");
  const [exams, setExams] = useState<ExamOption[]>([]);
  const [examId, setExamId] = useState("");
  const [sheets, setSheets] = useState<SheetRow[] | null>(null);
  const [open, setOpen] = useState<SheetRow | null>(null);
  const [markRows, setMarkRows] = useState<MarkRow[]>([]);
  const [examSubjectId, setExamSubjectId] = useState("");
  const [maxMarks, setMaxMarks] = useState(100);
  const [isEditing, setIsEditing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const teacherFileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    api<SchoolCard[]>("/api/v1/teacher/schools")
      .then((rows) => {
        setSchoolCards(rows);
        const options = rows.map((row) => ({ id: row.id, name: row.name }));
        setSchools(options);
        setSchoolId((current) =>
          current && options.some((row) => row.id === current) ? current : options[0]?.id ?? ""
        );
      })
      .catch((caught: unknown) => setError(caught instanceof Error ? caught.message : "Could not load your schools."));
  }, []);

  useEffect(() => {
    if (!schoolId) return;
    rememberSchool(schoolId);
    api<YearOption[]>(`/api/v1/teacher/years?schoolId=${schoolId}`)
      .then((rows) => {
        setYears(rows);
        setYearId((current) =>
          current && rows.some((row) => row.id === current)
            ? current
            : rows.find((row) => row.isCurrent)?.id ?? rows[0]?.id ?? ""
        );
      })
      .catch((caught: unknown) => setError(caught instanceof Error ? caught.message : "Could not load academic years."));
  }, [schoolId]);

  useEffect(() => {
    if (!schoolId || !yearId) {
      setExams([]);
      return;
    }
    api<{ exams: ExamOption[] }>(`/api/v1/teacher/exams?schoolId=${schoolId}&academicYearId=${yearId}`)
      .then((data) => {
        setExams(data.exams);
        setExamId((current) =>
          current && data.exams.some((row) => row.id === current) ? current : data.exams[0]?.id ?? ""
        );
      })
      .catch((caught: unknown) => setError(caught instanceof Error ? caught.message : "Could not load exams."));
  }, [schoolId, yearId]);

  useEffect(() => {
    if (!schoolId || !yearId || !examId) return;
    let cancelled = false;
    setOpen(null);
    setBusy(true);
    setError("");
    api<SheetRow[]>(`/api/v1/teacher/marksheets?schoolId=${schoolId}&academicYearId=${yearId}&examId=${examId}`)
      .then((rows) => {
        if (!cancelled) setSheets(rows);
      })
      .catch((caught: unknown) => {
        if (!cancelled) setError(caught instanceof Error ? caught.message : "Could not find marksheets.");
      })
      .finally(() => {
        if (!cancelled) setBusy(false);
      });
    return () => {
      cancelled = true;
    };
  }, [schoolId, yearId, examId]);

  useEffect(() => {
    const section = params.get("section");
    const subject = params.get("subject");
    const term = params.get("term");
    const exam = params.get("exam");
    if (!section || !subject || !term || !exam || !sheets) return;
    const match = sheets.find(
      (sheet) => sheet.sectionId === section && sheet.subjectId === subject && sheet.term === term && sheet.examId === exam
    );
    if (match) void openSheet(match);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sheets, params]);

  async function findSheets() {
    if (!schoolId || !yearId || !examId) return;
    setError("");
    setMessage("");
    setOpen(null);
    setBusy(true);
    try {
      const rows = await api<SheetRow[]>(
        `/api/v1/teacher/marksheets?schoolId=${schoolId}&academicYearId=${yearId}&examId=${examId}`
      );
      setSheets(rows);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not find marksheets.");
    } finally {
      setBusy(false);
    }
  }

  async function openSheet(sheet: SheetRow) {
    setError("");
    setBusy(true);
    try {
      const data = await api<{ examSubjectId: string; maxMarks: number; rows: MarkRow[] }>(
        `/api/v1/my-marks?sectionId=${sheet.sectionId}&subjectId=${sheet.subjectId}&term=${sheet.term}`
      );
      setOpen(sheet);
      setExamSubjectId(data.examSubjectId);
      setMaxMarks(data.maxMarks);
      setMarkRows(data.rows);
      const hasAnySavedMarks = data.rows.some((r) => r.marks != null || r.isAbsent);
      setIsEditing(!hasAnySavedMarks && data.rows.some((r) => r.canEdit));
      setParams({ school: sheet.schoolId, year: sheet.academicYearId, exam: sheet.examId });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not open this marksheet.");
    } finally {
      setBusy(false);
    }
  }

  function update(enrollmentId: string, patch: Partial<MarkRow>) {
    setMarkRows((current) =>
      current.map((row) => (row.enrollmentId === enrollmentId ? { ...row, ...patch } : row))
    );
  }

  function invalidRow(row: MarkRow) {
    if (!row.canEdit) return "";
    if (row.isAbsent) return "";
    if (row.marks == null || Number.isNaN(row.marks)) return "Enter a mark.";
    if (!Number.isInteger(row.marks) || row.marks < 0) return "Marks cannot be negative.";
    if (row.marks > maxMarks || row.marks > 100) return `Marks cannot be higher than ${Math.min(100, maxMarks)}.`;
    return "";
  }

  async function save(submit: boolean) {
    if (!open) return;
    const problem = markRows.map(invalidRow).find(Boolean);
    if (submit && problem) {
      setError(problem);
      setConfirming(false);
      return;
    }
    const draftProblem = markRows
      .map((row) => {
        if (!row.canEdit || row.marks == null || row.isAbsent) return "";
        if (!Number.isInteger(row.marks) || row.marks < 0 || row.marks > maxMarks)
          return `Marks must be from 0 to ${maxMarks}.`;
        return "";
      })
      .find(Boolean);
    if (draftProblem) {
      setError(draftProblem);
      return;
    }
    setBusy(true);
    setError("");
    try {
      await api(`/api/v1/my-marks?sectionId=${open.sectionId}`, {
        method: "PUT",
        body: JSON.stringify({
          examSubjectId,
          rows: markRows
            .filter((row) => row.canEdit)
            .map((row) => ({
              enrollmentId: row.enrollmentId,
              marks: row.isAbsent ? null : row.marks,
              isAbsent: row.isAbsent,
              comment: row.comment,
            })),
        }),
      });
      if (submit) {
        await api(`/api/v1/my-marks/submit?sectionId=${open.sectionId}`, {
          method: "POST",
          body: JSON.stringify({ examSubjectId }),
        });
        setMessage("Marks submitted successfully! The school administration can now review and approve them.");
        setConfirming(false);
        setOpen(null);
        await findSheets();
        return;
      }
      setMessage("Draft saved. The marks have not been submitted yet.");
      await openSheet(open);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not save marks.");
    } finally {
      setBusy(false);
    }
  }

  if (open) {
    const reason = markRows.find((row) => row.rejectReason)?.rejectReason;
    const anyEditable = markRows.some((r) => r.canEdit);
    const allPublished = markRows.length > 0 && markRows.every((r) => r.state === "PUBLISHED");
    return (
      <div className="max-w-6xl mx-auto space-y-4 pb-12">
        <button
          type="button"
          className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-600 hover:text-slate-900 cursor-pointer"
          onClick={() => {
            setOpen(null);
            setIsEditing(false);
            setConfirming(false);
            setError("");
          }}
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Back to marksheets</span>
        </button>

        <section className="rounded-2xl border border-blue-200/80 bg-gradient-to-r from-white via-white to-blue-50/40 p-4 sm:p-5 shadow-2xs flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-blue-600">
              {formatBranch(open.school).branchName}
            </p>
            <h2 className="mt-0.5 text-lg sm:text-xl font-extrabold text-slate-950">{open.subject}</h2>
            <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-600">
              <span className="rounded-md bg-blue-50 px-2 py-0.5 font-bold text-blue-700 border border-blue-100">
                {open.termLabel}
              </span>
              <span className="rounded-md bg-slate-100 px-2 py-0.5 font-semibold text-slate-700">
                {open.classLabel} · Section {open.section}
              </span>
              <span className="rounded-md bg-indigo-50 px-2 py-0.5 font-semibold text-indigo-700 border border-indigo-100">
                Total Students: {markRows.length}
              </span>
              <span className="rounded-md bg-emerald-50 px-2 py-0.5 font-bold text-emerald-700 border border-emerald-100">
                Max Marks: {maxMarks}
              </span>
            </div>
            {reason && (
              <p className="mt-2.5 rounded-xl bg-rose-50 px-3.5 py-2 text-xs font-semibold text-rose-700 border border-rose-200">
                Returned for correction: {reason}
              </p>
            )}
          </div>

          <div className="shrink-0">
            {allPublished ? (
              <span className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-800">
                Published · Locked
              </span>
            ) : !anyEditable ? (
              <span className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-100 px-3 py-2 text-xs font-bold text-slate-600">
                Submitted · Locked
              </span>
            ) : !isEditing ? (
              <button
                type="button"
                onClick={() => setIsEditing(true)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 px-4 py-2 text-xs font-bold text-white shadow-2xs transition cursor-pointer"
              >
                Edit Marks
              </button>
            ) : (
              <span className="inline-flex items-center rounded-xl bg-amber-50 border border-amber-200 px-3 py-1.5 text-xs font-bold text-amber-800">
                Editing Enabled
              </span>
            )}
          </div>
        </section>

        {error && <p className="rounded-xl bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-700">{error}</p>}
        {message && <p className="rounded-xl bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-800">{message}</p>}

        <div className="overflow-x-auto rounded-2xl border border-slate-200/90 bg-white shadow-2xs">
          <table className="w-full min-w-[720px] text-left text-sm text-slate-700">
            <thead className="bg-slate-50/80 text-xs uppercase tracking-wider font-semibold text-slate-500 border-b border-slate-100">
              <tr>
                <th className="px-4 py-3 whitespace-nowrap">Student ID</th>
                <th className="px-4 py-3 whitespace-nowrap">Student</th>
                <th className="px-4 py-3 whitespace-nowrap">Roll</th>
                <th className="px-4 py-3 whitespace-nowrap">Marks</th>
                <th className="px-4 py-3 whitespace-nowrap">Maximum</th>
                <th className="px-4 py-3 whitespace-nowrap">Remarks</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {markRows.map((row) => (
                <tr key={row.enrollmentId} className="hover:bg-slate-50/70 transition">
                  <td className="px-4 py-3 font-mono text-xs text-slate-500 whitespace-nowrap">{row.permanentId}</td>
                  <td className="px-4 py-3 font-semibold text-slate-900 whitespace-nowrap">{row.student}</td>
                  <td className="px-4 py-3 text-slate-600 whitespace-nowrap font-mono text-xs">{row.rollNumber ?? "—"}</td>
                  <td className="px-4 py-3 whitespace-nowrap">
                    <input
                      className={`${inputField} w-24`}
                      type="number"
                      min={0}
                      max={Math.min(100, maxMarks)}
                      disabled={!isEditing || !row.canEdit || row.isAbsent}
                      value={row.marks ?? ""}
                      onChange={(event) => {
                        const raw = event.target.value;
                        if (raw === "") {
                          update(row.enrollmentId, { marks: null });
                          return;
                        }
                        const num = Number(raw);
                        const cap = Math.min(100, maxMarks);
                        if (!Number.isFinite(num) || num < 0 || num > cap) {
                          setError(`Marks for ${row.student} must be between 0 and ${cap}.`);
                          return;
                        }
                        setError("");
                        update(row.enrollmentId, { marks: Math.round(num) });
                      }}
                    />
                    <label className="mt-1.5 flex items-center gap-2 text-xs text-slate-500 cursor-pointer">
                      <input
                        type="checkbox"
                        disabled={!isEditing || !row.canEdit}
                        checked={row.isAbsent}
                        onChange={(event) =>
                          update(row.enrollmentId, { isAbsent: event.target.checked, marks: null })
                        }
                      />
                      <span>Absent</span>
                    </label>
                  </td>
                  <td className="px-4 py-3 text-slate-500 font-mono text-xs whitespace-nowrap">/ {maxMarks}</td>
                  <td className="px-4 py-3 whitespace-nowrap">
                    <input
                      className={`${inputField} w-64`}
                      type="text"
                      disabled={!isEditing || !row.canEdit}
                      placeholder={row.isAbsent ? "Optional absent note..." : "Optional comment..."}
                      value={row.comment}
                      onChange={(event) => update(row.enrollmentId, { comment: event.target.value })}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Export / Import & Action Controls */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={teacherFileInputRef}
              type="file"
              accept=".xlsx,.xls,.csv"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file && open) {
                  void (async () => {
                    setError("");
                    setMessage("");
                    try {
                      const buffer = await file.arrayBuffer();
                      const wb = XLSX.read(buffer, { type: "array" });
                      const sheetName = wb.SheetNames[0];
                      if (!sheetName) {
                        setError("The uploaded file has no sheets.");
                        return;
                      }
                      const rawRows = XLSX.utils.sheet_to_json<Array<string | number>>(wb.Sheets[sheetName], {
                        header: 1,
                        defval: "",
                      });
                      if (rawRows.length < 2) {
                        setError("The uploaded file must include a header row and student rows.");
                        return;
                      }
                      const norm = (v: unknown) =>
                        String(v ?? "")
                          .trim()
                          .replace(/\s*\(\d+\)\s*$/i, "")
                          .toLowerCase();
                      const headers = rawRows[0].map(norm);
                      const idIdx = headers.findIndex((h) => h === "student id" || h === "permanent id" || h === "id");
                      const rollIdx = headers.findIndex((h) => h === "roll" || h === "roll number");
                      const nameIdx = headers.findIndex((h) => h === "student name" || h === "student" || h === "name");
                      const marksIdx = headers.findIndex(
                        (h) => h === "marks" || h === open.subject.trim().toLowerCase(),
                      );
                      const absentIdx = headers.findIndex((h) => h === "absent" || h === "is absent");
                      const remarksIdx = headers.findIndex((h) => h === "remarks" || h === "comment" || h === "note");

                      if (marksIdx === -1) {
                        setError(`Could not find a 'Marks' or '${open.subject}' column in the file header.`);
                        return;
                      }
                      if (idIdx === -1 && rollIdx === -1 && nameIdx === -1) {
                        setError("Could not find 'Student ID', 'Roll', or 'Student' column.");
                        return;
                      }

                      const cap = Math.min(100, maxMarks);
                      const byId = new Map(markRows.map((r) => [r.permanentId.trim().toLowerCase(), r.enrollmentId]));
                      const byRoll = new Map(
                        markRows.filter((r) => r.rollNumber != null).map((r) => [String(r.rollNumber).trim(), r.enrollmentId]),
                      );
                      const byName = new Map(markRows.map((r) => [r.student.trim().toLowerCase(), r.enrollmentId]));

                      const patchMap = new Map<string, Partial<MarkRow>>();
                      let imported = 0;
                      const warnings: string[] = [];

                      for (let i = 1; i < rawRows.length; i += 1) {
                        const r = rawRows[i];
                        if (!r || r.every((c) => String(c ?? "").trim() === "")) continue;
                        const eid =
                          (idIdx !== -1 ? byId.get(String(r[idIdx] ?? "").trim().toLowerCase()) : undefined) ??
                          (rollIdx !== -1 ? byRoll.get(String(r[rollIdx] ?? "").trim()) : undefined) ??
                          (nameIdx !== -1 ? byName.get(String(r[nameIdx] ?? "").trim().toLowerCase()) : undefined);
                        if (!eid) continue;
                        const rowObj = markRows.find((m) => m.enrollmentId === eid);
                        if (!rowObj || !rowObj.canEdit) continue;

                        const rawMark = String(r[marksIdx] ?? "").trim();
                        const rawAbsent = absentIdx !== -1 ? String(r[absentIdx] ?? "").trim().toLowerCase() : "";
                        const isAbs =
                          /^(abs|absent|abs\s*\(0\))$/i.test(rawMark) ||
                          ["yes", "true", "1", "abs", "absent"].includes(rawAbsent);
                        const note = remarksIdx !== -1 ? String(r[remarksIdx] ?? "").trim() : undefined;

                        if (isAbs) {
                          patchMap.set(eid, {
                            isAbsent: true,
                            marks: null,
                            ...(note !== undefined ? { comment: note } : {}),
                          });
                          imported += 1;
                          continue;
                        }
                        if (rawMark === "" || rawMark === "—") continue;
                        const num = Number(rawMark);
                        if (!Number.isFinite(num) || num < 0 || num > cap) {
                          warnings.push(`Row ${i + 1}: "${rawMark}" must be 0-${cap}.`);
                          continue;
                        }
                        patchMap.set(eid, {
                          isAbsent: false,
                          marks: Math.round(num),
                          ...(note !== undefined ? { comment: note } : {}),
                        });
                        imported += 1;
                      }

                      if (!imported) {
                        setError(warnings[0] ?? "No editable marks were imported from the file.");
                        return;
                      }

                      setMarkRows((prev) =>
                        prev.map((row) => (patchMap.has(row.enrollmentId) ? { ...row, ...patchMap.get(row.enrollmentId) } : row)),
                      );
                      setIsEditing(true);
                      setMessage(
                        `Imported ${imported} mark(s) from "${file.name}". Review and click 'Save Draft' or 'Submit for Review'.${warnings.length ? ` (${warnings.length} skipped)` : ""
                        }`,
                      );
                    } catch (err) {
                      setError(err instanceof Error ? err.message : "Could not read the uploaded file.");
                    }
                  })();
                }
                e.target.value = "";
              }}
            />
            <button
              type="button"
              onClick={() => {
                if (!open) return;
                const cap = Math.min(100, maxMarks);
                const header = ["Student ID", "Student Name", "Roll", `Marks (${cap})`, "Absent", "Remarks"];
                const rows = markRows.map((r) => [
                  r.permanentId,
                  r.student,
                  r.rollNumber ?? "",
                  r.isAbsent ? "ABS" : r.marks ?? "",
                  r.isAbsent ? "YES" : "",
                  r.comment ?? "",
                ]);
                const ws = XLSX.utils.aoa_to_sheet([header, ...rows]);
                const wb = XLSX.utils.book_new();
                XLSX.utils.book_append_sheet(wb, ws, open.subject.slice(0, 31));
                XLSX.writeFile(wb, `${open.subject}-${open.level}-Sec_${open.section}.xlsx`);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50/70 hover:bg-emerald-100 px-3.5 py-2 text-xs font-bold text-emerald-800 shadow-2xs transition cursor-pointer"
            >
              <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-600" /> Export Excel
            </button>
            <button
              type="button"
              onClick={() => {
                if (!open) return;
                const cap = Math.min(100, maxMarks);
                const header = ["Student ID", "Student Name", "Roll", `Marks (${cap})`, "Absent", "Remarks"];
                const rows = markRows.map((r) => [
                  r.permanentId,
                  r.student,
                  String(r.rollNumber ?? ""),
                  r.isAbsent ? "ABS" : r.marks != null ? String(r.marks) : "",
                  r.isAbsent ? "YES" : "",
                  r.comment ?? "",
                ]);
                const csv = [header, ...rows]
                  .map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(","))
                  .join("\n");
                const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
                const url = URL.createObjectURL(blob);
                const a = document.createElement("a");
                a.href = url;
                a.download = `${open.subject}-${open.level}-Sec_${open.section}.csv`;
                a.click();
                URL.revokeObjectURL(url);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 px-3.5 py-2 text-xs font-bold text-slate-700 shadow-2xs transition cursor-pointer"
            >
              <Download className="h-3.5 w-3.5 text-slate-500" /> Export CSV
            </button>
            {anyEditable && (
              <button
                type="button"
                disabled={busy}
                onClick={() => teacherFileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50/70 hover:bg-indigo-100 px-3.5 py-2 text-xs font-bold text-indigo-800 shadow-2xs transition cursor-pointer"
              >
                <Upload className="h-3.5 w-3.5 text-indigo-600" /> Import Excel / CSV
              </button>
            )}
          </div>

          {isEditing && anyEditable && (
            <div className="flex flex-wrap items-center justify-end gap-3">
              <button
                type="button"
                disabled={busy}
                onClick={() => void save(false)}
                className="rounded-xl border border-slate-200 bg-white hover:bg-slate-50 px-4 py-2.5 text-xs font-semibold text-slate-700 shadow-2xs transition cursor-pointer"
              >
                Save Draft
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => setConfirming(true)}
                className="rounded-xl bg-blue-600 hover:bg-blue-700 px-5 py-2.5 text-xs font-bold text-white shadow-xs transition cursor-pointer"
              >
                Submit for Review
              </button>
            </div>
          )}
        </div>

        {confirming && (
          <div className="rounded-2xl border border-amber-200 bg-amber-50/80 p-5 shadow-xs">
            <h4 className="text-sm font-bold text-amber-950">Confirm Marks Submission</h4>
            <p className="mt-1 text-xs text-amber-800 leading-relaxed">
              Once submitted, these marks are routed to the School Administration for review and approval. You will not be able to edit them unless the administrator returns them for correction.
            </p>
            <div className="mt-4 flex items-center gap-3">
              <button
                type="button"
                disabled={busy}
                onClick={() => void save(true)}
                className="rounded-xl bg-indigo-600 hover:bg-indigo-700 px-4 py-2 text-xs font-bold text-white transition"
              >
                Yes, Submit Marks
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => setConfirming(false)}
                className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 transition"
              >
                Cancel
              </button>
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="max-w-6xl mx-auto space-y-6 pb-12">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Marks Entry</h1>
          <p className="text-xs text-slate-500">Select campus, academic year, and exam to open your assigned marksheets.</p>
        </div>
      </div>

      {/* Stepped Selector (Soft UI) */}
      <section className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs">
        <div className="grid gap-4 sm:grid-cols-3">
          <Step label="1" title="Campus / School">
            <select
              className={`${inputField} w-full mt-1.5`}
              value={schoolId}
              onChange={(event) => {
                setSchoolId(event.target.value);
                setSheets(null);
                setExamId("");
              }}
            >
              {schools.map((school) => (
                <option key={school.id} value={school.id}>
                  {formatBranch(school.name).branchName}
                </option>
              ))}
            </select>
          </Step>

          <Step label="2" title="Academic Year">
            <select
              className={`${inputField} w-full mt-1.5`}
              value={yearId}
              onChange={(event) => {
                setYearId(event.target.value);
                setSheets(null);
                setExamId("");
              }}
            >
              {years.map((year) => (
                <option key={year.id} value={year.id}>
                  {year.name}
                </option>
              ))}
              {!years.length ? <option value="">No academic year</option> : null}
            </select>
          </Step>

          <Step label="3" title="Exam / Term">
            <select
              className={`${inputField} w-full mt-1.5`}
              value={examId}
              onChange={(event) => {
                setExamId(event.target.value);
                setSheets(null);
              }}
            >
              {exams.map((exam) => (
                <option key={exam.id} value={exam.id}>
                  {exam.termLabel}
                </option>
              ))}
              {!exams.length ? <option value="">No exam available</option> : null}
            </select>
          </Step>
        </div>

        <div className="mt-4 pt-3 border-t border-slate-100 flex justify-end">
          <button
            type="button"
            disabled={!examId || busy}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 px-5 py-2.5 text-xs font-bold text-white shadow-2xs transition disabled:opacity-50"
            onClick={() => void findSheets()}
          >
            <Search className="h-3.5 w-3.5" />
            <span>Find Marksheets</span>
          </button>
        </div>
      </section>

      {error && <p className="rounded-xl bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-700">{error}</p>}
      {message && <p className="rounded-xl bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-800">{message}</p>}

      {sheets && !sheets.length && (
        <Empty text="No marksheet is available for this school, year, and exam combination." />
      )}

      {sheets && sheets.length > 0 && (
        <section className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-2xs">
          <div className="flex items-center gap-3 border-b border-slate-100 px-5 py-3.5">
            <ClipboardList className="h-4 w-4 text-indigo-600" />
            <div>
              <h2 className="text-sm font-bold text-slate-900">Available Marksheets</h2>
              <p className="text-[11px] text-slate-500">You can enter marks only for your assigned subjects.</p>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[860px] text-left text-sm">
              <thead className="bg-slate-50/80 text-xs font-semibold uppercase tracking-wider text-slate-500 border-b border-slate-100">
                <tr>
                  <th className="px-4 py-3">Year</th>
                  <th className="px-4 py-3">Exam</th>
                  <th className="px-4 py-3">Class</th>
                  <th className="px-4 py-3">Section</th>
                  <th className="px-4 py-3">Subject</th>
                  <th className="px-4 py-3">Students</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {sheets.map((sheet) => (
                  <tr key={`${sheet.examSubjectId}-${sheet.sectionId}`} className="hover:bg-slate-50/60 transition">
                    <td className="px-4 py-3 text-slate-600">{sheet.year}</td>
                    <td className="px-4 py-3 font-semibold text-slate-800">{sheet.termLabel}</td>
                    <td className="px-4 py-3 text-slate-700">{sheet.classLabel}</td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-600">{sheet.section}</td>
                    <td className="px-4 py-3 font-bold text-slate-900">{sheet.subject}</td>
                    <td className="px-4 py-3 text-slate-600">{sheet.students}</td>
                    <td className="px-4 py-3">
                      <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${statusClass(sheet.status)}`}>
                        {statusLabel(sheet.status)}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        className="rounded-xl bg-indigo-600 hover:bg-indigo-700 px-3.5 py-1.5 text-xs font-bold text-white shadow-2xs transition"
                        onClick={() => void openSheet(sheet)}
                      >
                        Open Marksheet
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}

function Step({ label, title, children }: { label: string; title: string; children: ReactNode }) {
  return (
    <label className="text-xs font-bold text-slate-700">
      <span className="mb-1 flex items-center gap-1.5 uppercase tracking-wider text-slate-400">
        <span className="grid h-4 w-4 place-items-center rounded-full bg-indigo-600 text-[10px] font-bold text-white">
          {label}
        </span>
        {title}
      </span>
      {children}
    </label>
  );
}

function Empty({ text }: { text: string }) {
  return (
    <div className="rounded-2xl border border-dashed border-slate-200 bg-white px-4 py-10 text-center shadow-2xs">
      <div className="mx-auto grid h-10 w-10 place-items-center rounded-xl bg-slate-50 text-slate-400">
        <GraduationCap className="h-5 w-5" />
      </div>
      <p className="mt-2 text-xs font-medium text-slate-500">{text}</p>
    </div>
  );
}
