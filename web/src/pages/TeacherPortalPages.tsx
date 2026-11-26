import { useEffect, useState, type ReactNode } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ArrowLeft, ArrowRight, BookOpen, Calendar, Camera, ClipboardList, GraduationCap, School, Search, Trash2, Upload } from "lucide-react";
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

const field = "h-10 rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 text-sm font-medium text-slate-800 outline-none transition focus:bg-white focus:border-blue-600 focus:ring-2 focus:ring-blue-100";

function initials(name: string) {
  return name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase() ?? "").join("") || "?";
}

function statusLabel(status: string) {
  if (status === "READY") return "Ready to Enter";
  if (status === "DRAFT") return "Draft";
  if (status === "IN_PROGRESS") return "In Progress";
  if (status === "SUBMITTED") return "Submitted";
  if (status === "RETURNED") return "Returned for Correction";
  if (status === "APPROVED") return "Approved";
  if (status === "PUBLISHED") return "Published";
  return status;
}

function statusClass(status: string) {
  if (status === "READY") return "bg-emerald-50 text-emerald-700";
  if (status === "DRAFT" || status === "IN_PROGRESS") return "bg-amber-50 text-amber-700";
  if (status === "SUBMITTED") return "bg-blue-50 text-blue-700";
  if (status === "RETURNED") return "bg-red-50 text-red-700";
  if (status === "APPROVED" || status === "PUBLISHED") return "bg-emerald-50 text-emerald-700";
  return "bg-slate-100 text-slate-600";
}

function day(value: string | null) {
  if (!value) return "—";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return "—";
  return parsed.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}

function rememberSchool(schoolId: string) {
  sessionStorage.setItem("teacherSchoolId", schoolId);
}

function rememberedSchool() {
  return sessionStorage.getItem("teacherSchoolId") ?? "";
}

function ProfileCard({ profile, showLink = true, onPhotoUpdated }: { profile: Profile; showLink?: boolean; onPhotoUpdated?: () => void }) {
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
      setPhotoMsg("Your profile photo has been updated.");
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
      setPhotoMsg("Your profile photo has been removed.");
      onPhotoUpdated?.();
    } catch (e) {
      setPhotoMsg(e instanceof Error ? e.message : "Could not remove photo.");
    } finally {
      setUploading(false);
    }
  }

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="relative">
            {profile.photoUrl ? (
              <img src={profile.photoUrl} alt={profile.name} className="h-16 w-16 rounded-2xl object-cover ring-2 ring-blue-100 shadow-sm" />
            ) : (
              <span className="grid h-16 w-16 place-items-center rounded-2xl bg-blue-600 text-xl font-bold text-white shadow-sm">
                {initials(profile.name)}
              </span>
            )}
            {!showLink && (
              <label className="absolute -bottom-1 -right-1 grid h-7 w-7 cursor-pointer place-items-center rounded-lg bg-blue-600 text-white shadow hover:bg-blue-700 transition" title="Change profile photo">
                <Camera className="h-3.5 w-3.5" />
                <input type="file" className="hidden" accept="image/jpeg,image/png,image/webp" disabled={uploading} onChange={handlePhotoChange} />
              </label>
            )}
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-xl font-bold text-slate-950">{profile.name}</h2>
              <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
                {profile.status}
              </span>
            </div>
            <p className="font-mono text-sm text-slate-500">{profile.publicId}</p>
            {!showLink && (
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-sm hover:bg-slate-50 transition">
                  <Upload className="h-3.5 w-3.5 text-blue-600" />
                  {uploading ? "Uploading..." : "Change Photo"}
                  <input type="file" className="hidden" accept="image/jpeg,image/png,image/webp" disabled={uploading} onChange={handlePhotoChange} />
                </label>
                {profile.photoUrl && (
                  <button
                    type="button"
                    onClick={handlePhotoDelete}
                    disabled={uploading}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100 transition"
                  >
                    <Trash2 className="h-3.5 w-3.5" /> Remove Photo
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
        {showLink ? <Link to="/teacher/profile" className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 shadow-sm">View my profile</Link> : null}
      </div>

      {photoMsg ? (
        <p className="mt-3 rounded-xl bg-blue-50 px-3.5 py-2 text-xs font-medium text-blue-700">
          {photoMsg}
        </p>
      ) : null}

      <dl className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Fact label="Email" value={profile.email} />
        <Fact label="Phone" value={profile.phone || "Not recorded"} />
        <Fact label="Qualification" value={profile.qualification || "Not recorded"} />
        <Fact label="Account" value={profile.status} />
      </dl>
      <div className="mt-4 grid gap-3 sm:grid-cols-3">
        <Count label="Assigned schools" value={profile.schools} />
        <Count label="Assigned classes" value={profile.classes} />
        <Count label="Assigned subjects" value={profile.subjects} />
      </div>
    </section>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl bg-slate-50 px-4 py-3">
      <dt className="text-xs text-slate-500">{label}</dt>
      <dd className="mt-1 font-medium text-slate-900">{value}</dd>
    </div>
  );
}

function Count({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-xl border border-blue-100 bg-blue-50 px-4 py-3">
      <p className="text-xs text-blue-700">{label}</p>
      <p className="mt-1 text-2xl font-semibold text-slate-950">{value}</p>
    </div>
  );
}

export function TeacherDashboard() {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    api<Profile>("/api/v1/teacher/me")
      .then(setProfile)
      .catch((caught: unknown) => setError(caught instanceof Error ? caught.message : "Could not load your profile."));
  }, []);

  if (error) return <p className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-600">{error}</p>;
  if (!profile) return <p className="text-sm text-slate-500">Loading your dashboard...</p>;

  return (
    <div className="space-y-5">
      <ProfileCard profile={profile} />
      <div className="grid gap-3 sm:grid-cols-3">
        <Count label="Marks still to finish" value={profile.pendingMarks} />
        <Count label="Announcements" value={profile.announcements} />
        <Link to="/teacher/marks" className="rounded-xl bg-blue-600 px-4 py-3 text-white shadow-sm hover:bg-blue-500">
          <p className="text-xs text-blue-100">Next step</p>
          <p className="mt-1 text-lg font-semibold">Enter marks</p>
        </Link>
      </div>
    </div>
  );
}

export function TeacherProfilePage() {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [error, setError] = useState("");

  const load = () => {
    api<Profile>("/api/v1/teacher/me").then(setProfile).catch((caught: unknown) => setError(caught instanceof Error ? caught.message : "Could not load your profile."));
  };

  useEffect(() => {
    load();
  }, []);

  if (error) return <p className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-600">{error}</p>;
  if (!profile) return <p className="text-sm text-slate-500">Loading profile...</p>;
  return <ProfileCard profile={profile} showLink={false} onPhotoUpdated={load} />;
}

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
  if (loading) return <p className="text-sm text-slate-500">Loading your schools...</p>;
  if (error) return <p className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-600">{error}</p>;
  if (!schools.length) return <Empty text="You are not assigned to a school yet." />;
  return (
    <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
      {schools.map((school) => {
        const hasClasses = school.classes && school.classes.length > 0;
        return (
          <article
            key={school.id}
            className="group flex flex-col justify-between rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs hover:border-blue-300 hover:shadow-md transition-all duration-200"
          >
            <div>
              {/* Header */}
              <div className="flex items-start justify-between gap-2.5">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-blue-50 text-blue-600 ring-1 ring-blue-100 group-hover:bg-blue-600 group-hover:text-white transition-colors">
                    <School className="h-4.5 w-4.5" />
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
                  className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                    school.active
                      ? "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200"
                      : "bg-slate-100 text-slate-600"
                  }`}
                >
                  {school.active ? "Active" : "Inactive"}
                </span>
              </div>

              {/* Assignments preview */}
              <div className="mt-3 space-y-2 border-t border-slate-100 pt-3 text-xs">
                {hasClasses ? (
                  <>
                    <div className="flex flex-wrap gap-1">
                      {school.classes.slice(0, 3).map((item) => (
                        <span
                          key={`${item.year}-${item.label}`}
                          className="inline-flex items-center rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700"
                        >
                          {item.label} ({item.sections.join(", ")})
                        </span>
                      ))}
                      {school.classes.length > 3 && (
                        <span className="inline-flex items-center rounded-md bg-slate-50 px-1.5 py-0.5 text-[10px] text-slate-500">
                          +{school.classes.length - 3} more
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5 text-[11px] text-slate-500 truncate">
                      <BookOpen className="h-3 w-3 shrink-0 text-slate-400" />
                      <span className="truncate">
                        {school.subjects.length > 0 ? school.subjects.join(", ") : "No subjects assigned"}
                      </span>
                    </div>
                  </>
                ) : (
                  <p className="text-[11px] text-amber-600/90 bg-amber-50/60 rounded-lg p-2 border border-amber-100/60">
                    No classes or subjects assigned in this branch yet.
                  </p>
                )}
              </div>
            </div>

            {/* Action */}
            <div className="mt-3.5 pt-2.5 border-t border-slate-100">
              <Link
                to={`/teacher/assignments?school=${school.id}`}
                onClick={() => rememberSchool(school.id)}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-slate-50 hover:bg-blue-600 hover:text-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition-colors shadow-2xs group-hover:bg-blue-600 group-hover:text-white"
              >
                <span>View Assignments</span>
                <ArrowRight className="h-3 w-3" />
              </Link>
            </div>
          </article>
        );
      })}
    </div>
  );
}

export function TeacherAssignmentsPage() {
  const [params] = useSearchParams();
  const [rows, setRows] = useState<AssignmentRow[]>([]);
  const [schoolId, setSchoolId] = useState(params.get("school") ?? rememberedSchool());
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    api<AssignmentRow[]>("/api/v1/teacher/assignments")
      .then((data) => {
        setRows(data);
        setSchoolId((current) => current && data.some((row) => row.schoolId === current) ? current : data[0]?.schoolId ?? "");
      })
      .catch((caught: unknown) => setError(caught instanceof Error ? caught.message : "Could not load assignments."))
      .finally(() => setLoading(false));
  }, []);
  const schools = [...new Map(rows.map((row) => [row.schoolId, row.school])).entries()];
  const visible = rows.filter((row) => row.schoolId === schoolId);
  const years = [...new Set(visible.map((row) => row.year))];
  if (loading) return <p className="text-sm text-slate-500">Loading assignments...</p>;
  if (error) return <p className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-600">{error}</p>;
  if (!rows.length) return <Empty text="You have no class or subject assignments yet." />;
  return (
    <div className="space-y-4">
      <label className="block max-w-sm text-sm text-slate-600">School
        <select className={`${field} mt-1.5 w-full`} value={schoolId} onChange={(event) => { setSchoolId(event.target.value); rememberSchool(event.target.value); }}>
          {schools.map(([id, name]) => <option key={id} value={id}>{formatBranch(name).fullTitleSomali}</option>)}
        </select>
      </label>
      {years.map((year) => (
        <section key={year} className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <h2 className="border-b border-slate-100 px-5 py-4 font-semibold text-slate-950">{year}</h2>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[540px] text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3 whitespace-nowrap">Class / form</th>
                  <th className="px-4 py-3 whitespace-nowrap">Section</th>
                  <th className="px-4 py-3 whitespace-nowrap">Subject</th>
                  <th className="px-4 py-3 whitespace-nowrap">Status</th>
                </tr>
              </thead>
              <tbody>
                {visible.filter((row) => row.year === year).map((row) => (
                  <tr key={row.id} className="border-t border-slate-100">
                    <td className="px-4 py-3 font-medium text-slate-900 whitespace-nowrap">{row.classLabel}</td>
                    <td className="px-4 py-3 whitespace-nowrap">{row.section}</td>
                    <td className="px-4 py-3 whitespace-nowrap">{row.subject}</td>
                    <td className="px-4 py-3 whitespace-nowrap"><span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${row.status === "Active" ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-600"}`}>{row.status}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ))}
    </div>
  );
}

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
    api<SchoolCard[]>("/api/v1/teacher/schools").then((rows) => {
      setSchoolCards(rows);
      setSchools(rows.map((row) => ({ id: row.id, name: row.name })));
      setSchoolId((current) => current && rows.some((row) => row.id === current) ? current : rows[0]?.id ?? "");
    }).catch((caught: unknown) => setError(caught instanceof Error ? caught.message : "Could not load schools."))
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
      <div className="rounded-2xl border border-amber-200/80 bg-amber-50/60 p-6 text-center">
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
    <div className="space-y-4">
      <div className="grid gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm md:grid-cols-2">
        <label className="text-sm text-slate-600">School
          <select className={`${field} mt-1.5 w-full`} value={schoolId} onChange={(event) => setSchoolId(event.target.value)}>
            {schools.map((school) => <option key={school.id} value={school.id}>{school.name}</option>)}
          </select>
        </label>
        <label className="text-sm text-slate-600">Academic year
          <select className={`${field} mt-1.5 w-full`} value={yearId} onChange={(event) => setYearId(event.target.value)}>
            {years.map((year) => <option key={year.id} value={year.id}>{year.name}{year.isCurrent ? " · current" : ""}</option>)}
            {!years.length ? <option value="">No academic year</option> : null}
          </select>
        </label>
      </div>
      <p className="text-xs text-slate-500">School exams and marksheets for your assigned classes and subjects.</p>
      {loading ? <p className="text-sm text-slate-500">Loading exams...</p> : null}
      {error ? <p className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-600">{error}</p> : null}
      {!loading && yearId && !sheets.length ? <Empty text="No exam is currently available for this school and academic year." /> : null}
      {sheets.length ? (
        <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
          <table className="w-full min-w-[860px] text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3 whitespace-nowrap">Exam</th>
                <th className="px-4 py-3 whitespace-nowrap">Class</th>
                <th className="px-4 py-3 whitespace-nowrap">Section</th>
                <th className="px-4 py-3 whitespace-nowrap">Subject</th>
                <th className="px-4 py-3 whitespace-nowrap">Date</th>
                <th className="px-4 py-3 whitespace-nowrap">Status</th>
                <th className="px-4 py-3 whitespace-nowrap"></th>
              </tr>
            </thead>
            <tbody>
              {sheets.map((sheet) => (
                <tr key={`${sheet.examSubjectId}-${sheet.sectionId}`} className="border-t border-slate-100">
                  <td className="px-4 py-3 whitespace-nowrap"><p className="font-medium text-slate-900">{sheet.termLabel}</p><p className="text-xs text-slate-500">{sheet.examType}</p></td>
                  <td className="px-4 py-3 whitespace-nowrap">{sheet.classLabel}</td>
                  <td className="px-4 py-3 whitespace-nowrap">{sheet.section}</td>
                  <td className="px-4 py-3 whitespace-nowrap">{sheet.subject}</td>
                  <td className="px-4 py-3 whitespace-nowrap">{day(sheet.examDate)}</td>
                  <td className="px-4 py-3 whitespace-nowrap"><span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${statusClass(sheet.status)}`}>{statusLabel(sheet.status)}</span></td>
                  <td className="px-4 py-3 whitespace-nowrap"><Link className="font-semibold text-blue-700" to={`/teacher/marks?school=${sheet.schoolId}&year=${sheet.academicYearId}&exam=${sheet.examId}&section=${sheet.sectionId}&subject=${sheet.subjectId}&term=${sheet.term}`}>Open</Link></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </div>
  );
}

export function TeacherMarksPage() {
  const [params, setParams] = useSearchParams();
  const [schools, setSchools] = useState<Array<{ id: string; name: string }>>([]);
  const [schoolCards, setSchoolCards] = useState<SchoolCard[]>([]);
  const [schoolId, setSchoolId] = useState(params.get("school") ?? rememberedSchool());
  const [years, setYears] = useState<YearOption[]>([]);
  const [yearId, setYearId] = useState(params.get("year") ?? "");
  const [exams, setExams] = useState<ExamOption[]>([]);
  const [examId, setExamId] = useState(params.get("exam") ?? "");
  const [sheets, setSheets] = useState<SheetRow[] | null>(null);
  const [open, setOpen] = useState<SheetRow | null>(null);
  const [markRows, setMarkRows] = useState<MarkRow[]>([]);
  const [examSubjectId, setExamSubjectId] = useState("");
  const [maxMarks, setMaxMarks] = useState(100);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api<SchoolCard[]>("/api/v1/teacher/schools").then((rows) => {
      setSchoolCards(rows);
      const options = rows.map((row) => ({ id: row.id, name: row.name }));
      setSchools(options);
      setSchoolId((current) => current && options.some((row) => row.id === current) ? current : options[0]?.id ?? "");
    }).catch((caught: unknown) => setError(caught instanceof Error ? caught.message : "Could not load your schools."));
  }, []);

  useEffect(() => {
    if (!schoolId) return;
    rememberSchool(schoolId);
    api<YearOption[]>(`/api/v1/teacher/years?schoolId=${schoolId}`)
      .then((rows) => {
        setYears(rows);
        setYearId((current) => current && rows.some((row) => row.id === current) ? current : rows.find((row) => row.isCurrent)?.id ?? rows[0]?.id ?? "");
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
        setExamId((current) => current && data.exams.some((row) => row.id === current) ? current : data.exams[0]?.id ?? "");
      })
      .catch((caught: unknown) => setError(caught instanceof Error ? caught.message : "Could not load exams."));
  }, [schoolId, yearId]);

  useEffect(() => {
    const section = params.get("section");
    if (!section || !schoolId || !yearId || !examId) return;
    let cancelled = false;
    api<SheetRow[]>(`/api/v1/teacher/marksheets?schoolId=${schoolId}&academicYearId=${yearId}&examId=${examId}`)
      .then((rows) => { if (!cancelled) setSheets(rows); })
      .catch((caught: unknown) => { if (!cancelled) setError(caught instanceof Error ? caught.message : "Could not find marksheets."); });
    return () => { cancelled = true; };
  }, [schoolId, yearId, examId, params]);

  useEffect(() => {
    const section = params.get("section");
    const subject = params.get("subject");
    const term = params.get("term");
    const exam = params.get("exam");
    if (!section || !subject || !term || !exam || !sheets) return;
    const match = sheets.find((sheet) => sheet.sectionId === section && sheet.subjectId === subject && sheet.term === term && sheet.examId === exam);
    if (match) void openSheet(match);
    // The linked sheet opens once. openSheet then removes the section from the address.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sheets, params]);

  async function findSheets() {
    if (!schoolId || !yearId || !examId) return;
    setError("");
    setMessage("");
    setOpen(null);
    setBusy(true);
    try {
      const rows = await api<SheetRow[]>(`/api/v1/teacher/marksheets?schoolId=${schoolId}&academicYearId=${yearId}&examId=${examId}`);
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
      const data = await api<{ examSubjectId: string; maxMarks: number; rows: MarkRow[] }>(`/api/v1/my-marks?sectionId=${sheet.sectionId}&subjectId=${sheet.subjectId}&term=${sheet.term}`);
      setOpen(sheet);
      setExamSubjectId(data.examSubjectId);
      setMaxMarks(data.maxMarks);
      setMarkRows(data.rows);
      setParams({ school: sheet.schoolId, year: sheet.academicYearId, exam: sheet.examId });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not open this marksheet.");
    } finally {
      setBusy(false);
    }
  }

  function update(enrollmentId: string, patch: Partial<MarkRow>) {
    setMarkRows((current) => current.map((row) => row.enrollmentId === enrollmentId ? { ...row, ...patch } : row));
  }

  function invalidRow(row: MarkRow) {
    if (!row.canEdit) return "";
    if (row.isAbsent) return row.comment.trim() ? "" : "An absent student needs a remark.";
    if (row.marks == null || Number.isNaN(row.marks)) return "Enter a mark.";
    if (!Number.isInteger(row.marks) || row.marks < 0) return "Marks cannot be negative.";
    if (row.marks > maxMarks) return `Marks cannot be higher than ${maxMarks}.`;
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
    const draftProblem = markRows.map((row) => {
      if (!row.canEdit || row.marks == null || row.isAbsent) return "";
      if (!Number.isInteger(row.marks) || row.marks < 0 || row.marks > maxMarks) return `Marks must be from 0 to ${maxMarks}.`;
      return "";
    }).find(Boolean);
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
          rows: markRows.filter((row) => row.canEdit).map((row) => ({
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
        setMessage("Marks submitted. The school admin can now review them. They are not published yet.");
        setConfirming(false);
        setOpen(null);
        await findSheets();
        return;
      }
      setMessage("Draft saved. The marks have not been submitted.");
      await openSheet(open);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not save marks.");
    } finally {
      setBusy(false);
    }
  }

  if (open) {
    const reason = markRows.find((row) => row.rejectReason)?.rejectReason;
    return (
      <div className="space-y-4">
        <button type="button" className="inline-flex items-center gap-2 text-sm font-semibold text-slate-600" onClick={() => { setOpen(null); setConfirming(false); setError(""); }}>
          <ArrowLeft className="h-4 w-4" /> Back to marksheets
        </button>
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-wide text-blue-700">{formatBranch(open.school).fullTitleSomali}</p>
          <h2 className="mt-1 text-xl font-semibold text-slate-950">{open.subject}</h2>
          <p className="mt-1 text-sm text-slate-500">{open.year} · {open.termLabel} · {open.classLabel} · Section {open.section} · Maximum {maxMarks}</p>
          {reason ? <p className="mt-3 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">Returned for correction: {reason}</p> : null}
        </section>
        {error ? <p className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-600">{error}</p> : null}
        {message ? <p className="rounded-xl bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{message}</p> : null}
        <div className="overflow-x-auto rounded-2xl border border-slate-200/80 bg-white shadow-xs">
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
                  <td className="px-4 py-3 text-slate-600 whitespace-nowrap">{row.rollNumber ?? "—"}</td>
                  <td className="px-4 py-3 whitespace-nowrap">
                    <input className={`${field} w-24`} type="number" min={0} max={maxMarks} disabled={!row.canEdit || row.isAbsent} value={row.marks ?? ""} onChange={(event) => update(row.enrollmentId, { marks: event.target.value === "" ? null : Number(event.target.value) })} />
                    <label className="mt-1.5 flex items-center gap-2 text-xs text-slate-500">
                      <input type="checkbox" disabled={!row.canEdit} checked={row.isAbsent} onChange={(event) => update(row.enrollmentId, { isAbsent: event.target.checked, marks: null })} /> Absent
                    </label>
                  </td>
                  <td className="px-4 py-3 text-slate-600 whitespace-nowrap">{maxMarks}</td>
                  <td className="px-4 py-3 whitespace-nowrap"><input className={`${field} w-full min-w-[180px]`} disabled={!row.canEdit} value={row.comment} onChange={(event) => update(row.enrollmentId, { comment: event.target.value })} placeholder="Teacher comment..." /></td>
                </tr>
              ))}
              {!markRows.length ? <tr><td className="px-4 py-8 text-center text-slate-500" colSpan={6}>No students are enrolled in this section.</td></tr> : null}
            </tbody>
          </table>
        </div>
        {confirming ? (
          <div className="rounded-2xl border border-blue-200 bg-blue-50 p-4 text-sm text-blue-900">
            <p className="font-semibold">Send these marks to the school admin?</p>
            <p className="mt-1 text-xs text-blue-700">The school admin will review and publish your submitted marks.</p>
            <div className="mt-3 flex gap-2">
              <button type="button" className="rounded-xl border border-blue-200 bg-white px-4 py-2 font-semibold" onClick={() => setConfirming(false)}>Cancel</button>
              <button type="button" disabled={busy} className="rounded-xl bg-blue-600 px-4 py-2 font-semibold text-white disabled:opacity-50" onClick={() => void save(true)}>Confirm submission</button>
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={busy} className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700" onClick={() => void save(false)}>Save draft</button>
            <button type="button" disabled={busy || !markRows.some((row) => row.canEdit)} className="rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50" onClick={() => setConfirming(true)}>Submit marks</button>
          </div>
        )}
      </div>
    );
  }

  const hasAssignedClasses = schoolCards.some((s) => s.classes && s.classes.length > 0);

  if (schoolCards.length > 0 && !hasAssignedClasses) {
    return (
      <div className="rounded-2xl border border-amber-200/80 bg-amber-50/60 p-6 text-center">
        <div className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-amber-100 text-amber-700">
          <GraduationCap className="h-6 w-6" />
        </div>
        <h3 className="mt-3 text-base font-bold text-slate-900">No Teaching Classes Assigned</h3>
        <p className="mt-1 text-sm text-slate-600 max-w-md mx-auto">
          You have not been assigned to any classes or subjects yet. Marks can only be entered once your school administrator assigns you to a class and subject.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex items-start gap-3">
          <span className="grid h-10 w-10 place-items-center rounded-xl bg-blue-50 text-blue-700"><Calendar className="h-5 w-5" /></span>
          <div>
            <h2 className="font-semibold text-slate-950">Select exam to enter marks</h2>
            <p className="mt-1 text-xs text-slate-500">Select school, academic year, and exam to open your assigned marksheets.</p>
          </div>
        </div>
        <div className="mt-5 grid gap-4 lg:grid-cols-[1fr_1fr_1fr_auto] lg:items-end">
          <Step label="1" title="School">
            <select className={`${field} w-full`} value={schoolId} onChange={(event) => { setSchoolId(event.target.value); setSheets(null); setExamId(""); }}>
              {schools.map((school) => <option key={school.id} value={school.id}>{school.name}</option>)}
            </select>
          </Step>
          <Step label="2" title="Academic year">
            <select className={`${field} w-full`} value={yearId} onChange={(event) => { setYearId(event.target.value); setSheets(null); setExamId(""); }}>
              {years.map((year) => <option key={year.id} value={year.id}>{year.name}</option>)}
              {!years.length ? <option value="">No academic year</option> : null}
            </select>
          </Step>
          <Step label="3" title="Exam">
            <select className={`${field} w-full`} value={examId} onChange={(event) => { setExamId(event.target.value); setSheets(null); }}>
              {exams.map((exam) => <option key={exam.id} value={exam.id}>{exam.termLabel}</option>)}
              {!exams.length ? <option value="">No exam</option> : null}
            </select>
          </Step>
          <button type="button" disabled={!examId || busy} className="inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-500 disabled:opacity-50" onClick={() => void findSheets()}>
            <Search className="h-4 w-4" /> Find marksheets
          </button>
        </div>
      </section>
      {error ? <p className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-600">{error}</p> : null}
      {message ? <p className="rounded-xl bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{message}</p> : null}
      {sheets && !sheets.length ? <Empty text="No marksheet is available for this school, year, and exam." /> : null}
      {sheets && sheets.length ? (
        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="flex items-center gap-3 border-b border-slate-100 px-5 py-4">
            <ClipboardList className="h-5 w-5 text-blue-700" />
            <div>
              <h2 className="font-semibold text-slate-950">Available marksheets</h2>
              <p className="text-sm text-slate-500">You can enter marks only for the subjects assigned to you.</p>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[860px] text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3">Year</th>
                  <th className="px-4 py-3">Exam</th>
                  <th className="px-4 py-3">Class</th>
                  <th className="px-4 py-3">Section</th>
                  <th className="px-4 py-3">Subject</th>
                  <th className="px-4 py-3">Students</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3"></th>
                </tr>
              </thead>
              <tbody>
                {sheets.map((sheet) => (
                  <tr key={`${sheet.examSubjectId}-${sheet.sectionId}`} className="border-t border-slate-100">
                    <td className="px-4 py-3">{sheet.year}</td>
                    <td className="px-4 py-3">{sheet.termLabel}</td>
                    <td className="px-4 py-3">{sheet.classLabel}</td>
                    <td className="px-4 py-3">{sheet.section}</td>
                    <td className="px-4 py-3 font-medium text-slate-900">{sheet.subject}</td>
                    <td className="px-4 py-3">{sheet.students}</td>
                    <td className="px-4 py-3"><span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${statusClass(sheet.status)}`}>{statusLabel(sheet.status)}</span></td>
                    <td className="px-4 py-3"><button type="button" className="rounded-xl bg-blue-600 px-3 py-2 text-xs font-semibold text-white hover:bg-blue-500" onClick={() => void openSheet(sheet)}>Open marksheet</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}
    </div>
  );
}

function Step({ label, title, children }: { label: string; title: string; children: ReactNode }) {
  return (
    <label className="text-sm text-slate-600">
      <span className="mb-1.5 flex items-center gap-2 font-medium text-slate-800"><span className="grid h-6 w-6 place-items-center rounded-full bg-blue-600 text-xs text-white">{label}</span>{title}</span>
      {children}
    </label>
  );
}

function Empty({ text }: { text: string }) {
  return (
    <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-4 py-10 text-center">
      <GraduationCap className="mx-auto h-8 w-8 text-slate-300" />
      <p className="mt-3 text-sm text-slate-500">{text}</p>
    </div>
  );
}
