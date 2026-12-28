import { Fragment, useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  ArrowLeft,
  BookOpen,
  Calendar,
  Camera,
  Check,
  Eye,
  GraduationCap,
  IdCard,
  Lock,
  Mail,
  MapPin,
  Pencil,
  Phone,
  Plus,
  School,
  ShieldAlert,
  Trash2,
  Unlock,
  Upload,
  UserCheck,
  UserRound,
  UsersRound,
  X,
  Search,
  UserPlus,
  Building2,
  CheckCircle2,
} from "lucide-react";
import { api, type SessionUser } from "../lib/api";
import { PasswordLinkDialog, passwordLinkUrl } from "../components/PasswordLinkDialog";
import { Avatar, DataTable, FilterBar, avatarTone, filterInputClass, initials } from "../components/PeopleList";
import { RoleAvatarIcon } from "../components/AdminAvatar";
import { ConfirmModal } from "../components/ConfirmModal";

type Teacher = {
  id: string;
  publicId: string;
  name: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  photoUrl?: string | null;
  qualification: string | null;
  status: string;
  isActive: boolean;
  assignmentCount: number;
  assignments: Array<{ id: string; academicYearId?: string; year: string; level: string; section: string; subject: string }>;
};

type Placement = {
  id: string;
  name: string;
  isCurrent: boolean;
  classes: Array<{
    id: string;
    label: string;
    band: "Primary" | "Secondary";
    sections: Array<{
      id: string;
      name: string;
      studentCount: number;
      assignedSubjectIds: string[];
      subjects: Array<{ id: string; name: string; code: string }>;
    }>;
    subjects: Array<{ id: string; name: string; code: string }>;
  }>;
};

export function TeachersPage() {
  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [placement, setPlacement] = useState<Placement[]>([]);
  const [selectedListYearId, setSelectedListYearId] = useState<string>("");
  const [form, setForm] = useState({ firstName: "", lastName: "", email: "", phone: "", qualification: "", nationalId: "", address: "" });
  const [invitePath, setInvitePath] = useState("");
  const [inviteEmail, setInviteEmail] = useState("");
  const [isCreating, setIsCreating] = useState(false);
  const [yearId, setYearId] = useState("");
  const [classId, setClassId] = useState("");
  const [sectionId, setSectionId] = useState("");
  const [assignOnCreate, setAssignOnCreate] = useState(false);
  const [selectedSubjectIds, setSelectedSubjectIds] = useState<string[]>([]);
  const [subjectQuery, setSubjectQuery] = useState("");
  const [error, setError] = useState("");
  const [q, setQ] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [assignFilter, setAssignFilter] = useState("ALL");
  const [deleteTeacher, setDeleteTeacher] = useState<Teacher | null>(null);
  const [toggleTeacher, setToggleTeacher] = useState<Teacher | null>(null);
  const [deleteScope, setDeleteScope] = useState<"SCHOOL_ONLY" | "ALL_ORGANIZATION">("SCHOOL_ONLY");
  const [isSuperAdmin, setIsSuperAdmin] = useState(false);
  const [successMessage, setSuccessMessage] = useState("");

  // Global Registry Search & Assignment state
  const [showAssignModal, setShowAssignModal] = useState(false);
  const [registryQuery, setRegistryQuery] = useState("");
  const [registrySearching, setRegistrySearching] = useState(false);
  const [registryResults, setRegistryResults] = useState<Array<{
    id: string;
    publicId: string;
    firstName: string;
    lastName: string;
    name: string;
    email: string;
    phone: string;
    qualification: string | null;
    isAlreadyAssigned: boolean;
  }>>([]);
  const [selectedRegistryTeacher, setSelectedRegistryTeacher] = useState<{
    id: string;
    publicId: string;
    name: string;
    email: string;
    phone: string;
    qualification: string | null;
  } | null>(null);
  const [assignModalYearId, setAssignModalYearId] = useState("");
  const [assignModalClassId, setAssignModalClassId] = useState("");
  const [assignModalSectionId, setAssignModalSectionId] = useState("");
  const [assignModalSubjectIds, setAssignModalSubjectIds] = useState<string[]>([]);
  const [assignSubmitting, setAssignSubmitting] = useState(false);

  useEffect(() => {
    if (!showAssignModal || !registryQuery.trim() || registryQuery.trim().length < 2) {
      setRegistryResults([]);
      return;
    }
    const timer = setTimeout(async () => {
      setRegistrySearching(true);
      try {
        const results = await api<any[]>(`/api/v1/teachers/registry-search?q=${encodeURIComponent(registryQuery.trim())}`);
        setRegistryResults(results);
      } catch (err) {
        console.error("Registry search error:", err);
      } finally {
        setRegistrySearching(false);
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [registryQuery, showAssignModal]);

  async function handleAssignExistingTeacher() {
    if (!selectedRegistryTeacher) return;
    setAssignSubmitting(true);
    setError("");
    try {
      await api("/api/v1/teachers/assign-existing", {
        method: "POST",
        body: JSON.stringify({
          teacherId: selectedRegistryTeacher.id,
          sectionId: assignModalSectionId || undefined,
          subjectIds: assignModalSubjectIds.length ? assignModalSubjectIds : undefined,
        }),
      });
      setSuccessMessage(`${selectedRegistryTeacher.name} was successfully assigned to your school!`);
      setShowAssignModal(false);
      setSelectedRegistryTeacher(null);
      setAssignModalSubjectIds([]);
      await load();
      setTimeout(() => setSuccessMessage(""), 5000);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not assign teacher to this school.");
    } finally {
      setAssignSubmitting(false);
    }
  }

  useEffect(() => {
    api<SessionUser>("/api/v1/auth/me")
      .then((u) => setIsSuperAdmin(u.role === "SUPER_ADMIN" || Boolean(u.actingFromSuperAdmin)))
      .catch(() => { });
  }, []);

  async function handleConfirmDelete() {
    if (!deleteTeacher) return;
    setError("");
    try {
      await api(`/api/v1/teachers/${deleteTeacher.id}`, {
        method: "DELETE",
        body: JSON.stringify({ scope: deleteScope }),
      });
      setDeleteTeacher(null);
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not delete teacher.");
    }
  }

  async function handleConfirmToggle() {
    if (!toggleTeacher) return;
    setError("");
    try {
      await api(`/api/v1/teachers/${toggleTeacher.id}/toggle-status`, { method: "POST" });
      setToggleTeacher(null);
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not toggle teacher status.");
    }
  }

  async function load() {
    const [teacherRows, years] = await Promise.all([
      api<Teacher[]>("/api/v1/teachers"),
      api<Placement[]>("/api/v1/teacher-placement"),
    ]);
    setTeachers(teacherRows);
    setPlacement(years);
    const year = years.find((y) => y.isCurrent) ?? years[0];
    setYearId((current) => current || year?.id || "");
    setClassId((current) => current || year?.classes[0]?.id || "");
    setSectionId((current) => current || year?.classes[0]?.sections[0]?.id || "");
    setSelectedListYearId((current) => current || year?.id || "ALL");
  }

  useEffect(() => {
    load().catch((caught: unknown) => setError(caught instanceof Error ? caught.message : "Could not load teachers."));
  }, []);

  const selectedPlacementYear = placement.find((item) => item.id === selectedListYearId);

  const getTeacherAssignmentsForYear = (teacher: Teacher) => {
    if (selectedListYearId === "ALL" || !selectedListYearId) return teacher.assignments;
    return teacher.assignments.filter(
      (a) => a.academicYearId === selectedListYearId || (selectedPlacementYear && a.year === selectedPlacementYear.name),
    );
  };

  const year = placement.find((item) => item.id === yearId);
  const classGroup = year?.classes.find((item) => item.id === classId);
  const section = classGroup?.sections.find((item) => item.id === sectionId);
  const availableSubjects = (section?.subjects ?? []).filter(
    (subject) => !section?.assignedSubjectIds.includes(subject.id),
  );
  useEffect(() => {
    const allowed = new Set(availableSubjects.map((s) => s.id));
    setSelectedSubjectIds((curr) => {
      const next = curr.filter((id) => allowed.has(id));
      return next.length === curr.length ? curr : next;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sectionId, classId, yearId, placement]);
  const visibleSubjects = availableSubjects.filter((subject) => {
    const query = subjectQuery.trim().toLowerCase();
    return !query || `${subject.name} ${subject.code}`.toLowerCase().includes(query);
  });
  const filtered = useMemo(() => teachers.filter((teacher) => {
    const hay = `${teacher.name} ${teacher.publicId} ${teacher.email} ${teacher.phone}`.toLowerCase();
    if (q.trim() && !hay.includes(q.trim().toLowerCase())) return false;
    if (statusFilter === "ACTIVE" && (!teacher.isActive || teacher.status !== "ACTIVE")) return false;
    if (statusFilter === "INVITED" && teacher.status !== "INVITED") return false;
    if (statusFilter === "INACTIVE" && teacher.isActive) return false;
    const yearCount = getTeacherAssignmentsForYear(teacher).length;
    if (assignFilter === "ASSIGNED" && yearCount === 0) return false;
    if (assignFilter === "UNASSIGNED" && yearCount > 0) return false;
    return true;
  }), [teachers, q, statusFilter, assignFilter, selectedListYearId, placement]);

  async function createTeacher(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    if (assignOnCreate && (!sectionId || selectedSubjectIds.length === 0)) {
      setError("Choose a section and at least one available subject, or turn off Assign now.");
      return;
    }
    try {
      const created = await api<{ setPasswordPath: string }>("/api/v1/teachers", {
        method: "POST",
        body: JSON.stringify({
          firstName: form.firstName.trim(),
          lastName: form.lastName.trim(),
          email: form.email.trim(),
          phone: form.phone.trim(),
          qualification: form.qualification.trim() || undefined,
          nationalId: form.nationalId.trim() || undefined,
          address: form.address.trim() || undefined,
          assignment: assignOnCreate && sectionId && selectedSubjectIds.length
            ? { sectionId, subjectIds: selectedSubjectIds }
            : undefined,
        }),
      });
      setInviteEmail(form.email);
      setInvitePath(passwordLinkUrl(created.setPasswordPath));
      setForm({ firstName: "", lastName: "", email: "", phone: "", qualification: "", nationalId: "", address: "" });
      setSelectedSubjectIds([]);
      setAssignOnCreate(false);
      await load();
      setIsCreating(false);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not create the teacher.");
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-950">{isCreating ? "Add New Teacher" : "Teachers Dashboard"}</h1>
          <p className="mt-1 text-sm text-slate-500">{isCreating ? "Enter teacher information and optionally assign a section and subjects." : "View and manage your school's teaching team."}</p>
        </div>
        {isCreating ? (
          <button type="button" onClick={() => { setIsCreating(false); setError(""); }} className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 shadow-sm transition">
            <ArrowLeft className="h-4 w-4" /> Back to Teachers
          </button>
        ) : (
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => {
                setShowAssignModal(true);
                setRegistryQuery("");
                setRegistryResults([]);
                setSelectedRegistryTeacher(null);
                setAssignModalYearId(placement[0]?.id || "");
                setAssignModalClassId(placement[0]?.classes[0]?.id || "");
                setAssignModalSectionId(placement[0]?.classes[0]?.sections[0]?.id || "");
                setAssignModalSubjectIds([]);
              }}
              className="inline-flex items-center gap-2 rounded-xl border border-blue-200 bg-blue-50/80 px-4 py-2.5 text-sm font-semibold text-blue-700 shadow-sm hover:bg-blue-100 hover:border-blue-300 transition"
            >
              <UserPlus className="h-4 w-4" />
              Assign Existing Teacher
            </button>
            <button type="button" onClick={() => { setIsCreating(true); setError(""); setInvitePath(""); }} className="inline-flex items-center gap-2 rounded-xl bg-[#2563eb] px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-blue-700 transition">
              <Plus className="h-4 w-4" /> Create New Teacher
            </button>
          </div>
        )}
      </div>

      {successMessage && (
        <div className="flex items-center gap-2 rounded-2xl bg-emerald-50 border border-emerald-200 p-4 text-sm font-medium text-emerald-800">
          <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600" />
          {successMessage}
        </div>
      )}

      <form onSubmit={createTeacher} className={isCreating ? "mx-auto max-w-2xl space-y-5" : "hidden"}>
        <section className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-sm">
          <div className="flex items-center justify-between gap-3 border-b border-slate-100 pb-4">
            <div className="flex items-center gap-3">
              <span className="grid h-10 w-10 place-items-center rounded-xl bg-blue-50 text-[#2563eb]"><UserRound className="h-5 w-5" /></span>
              <div>
                <h2 className="text-base font-bold text-slate-950">Register New Teacher</h2>
                <p className="text-xs text-slate-500">Enter personal, contact, and optional identification details.</p>
              </div>
            </div>
          </div>
          <div className="mt-5 space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <label className="text-xs font-semibold text-slate-700">First Name *
                <input className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20" placeholder="e.g. Hamze" value={form.firstName} onChange={(event) => setForm({ ...form, firstName: event.target.value })} required />
              </label>
              <label className="text-xs font-semibold text-slate-700">Last Name *
                <input className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20" placeholder="e.g. Mursal" value={form.lastName} onChange={(event) => setForm({ ...form, lastName: event.target.value })} required />
              </label>
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <label className="text-xs font-semibold text-slate-700">Email Address *
                <span className="relative mt-1.5 block"><Mail className="absolute left-3 top-3 h-4 w-4 text-slate-400" /><input className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-9 pr-3 text-sm text-slate-900 outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20" placeholder="teacher@example.com" type="email" value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} required /></span>
              </label>
              <label className="text-xs font-semibold text-slate-700">Phone Number *
                <span className="relative mt-1.5 block"><Phone className="absolute left-3 top-3 h-4 w-4 text-slate-400" /><input className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-9 pr-3 text-sm text-slate-900 outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20" placeholder="+252 63..." value={form.phone} onChange={(event) => setForm({ ...form, phone: event.target.value })} required /></span>
              </label>
            </div>
            <label className="block text-xs font-semibold text-slate-700">Qualification <span className="font-normal text-slate-400">(Optional)</span>
              <input className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20" placeholder="e.g. B.Ed in Science & Mathematics" value={form.qualification} onChange={(event) => setForm({ ...form, qualification: event.target.value })} />
            </label>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <label className="text-xs font-semibold text-slate-700">NIRA / National ID <span className="font-normal text-slate-400">(Optional)</span>
                <input className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20" placeholder="Optional NIRA number" value={form.nationalId} onChange={(event) => setForm({ ...form, nationalId: event.target.value })} />
              </label>
              <label className="text-xs font-semibold text-slate-700">Address <span className="font-normal text-slate-400">(Optional)</span>
                <input className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20" placeholder="District / Street" value={form.address} onChange={(event) => setForm({ ...form, address: event.target.value })} />
              </label>
            </div>
          </div>
        </section>

        <section className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <span className="grid h-10 w-10 place-items-center rounded-xl bg-blue-50 text-[#2563eb]"><GraduationCap className="h-5 w-5" /></span>
              <div>
                <h2 className="font-semibold text-slate-950">Class & Subject Assignment</h2>
                <p className="text-sm text-slate-500">Optional — you can assign the teacher later.</p>
              </div>
            </div>
            <label className="flex cursor-pointer items-center gap-2 text-sm font-medium text-slate-700">
              <input type="checkbox" className="h-4 w-4 rounded accent-[#2563eb]" checked={assignOnCreate} onChange={(event) => {
                setAssignOnCreate(event.target.checked);
                if (!event.target.checked) setSelectedSubjectIds([]);
              }} />
              Assign now
            </label>
          </div>

          {assignOnCreate ? (
            <>
              <div className="mt-5 grid gap-4 md:grid-cols-3">
                <label className="text-sm font-medium text-slate-700">Academic year
                  <select className="mt-1.5 w-full rounded-xl border border-slate-200 bg-[#f8fafc] px-3.5 py-2.5 text-sm text-slate-900 outline-none transition focus:border-blue-500 focus:bg-white" value={yearId} onChange={(event) => {
                    const next = placement.find((item) => item.id === event.target.value);
                    setYearId(event.target.value);
                    setClassId(next?.classes[0]?.id ?? "");
                    setSectionId(next?.classes[0]?.sections[0]?.id ?? "");
                    setSelectedSubjectIds([]);
                  }}>
                    {placement.map((item) => <option key={item.id} value={item.id}>{item.name}{item.isCurrent ? " · Current" : ""}</option>)}
                  </select>
                </label>
                <label className="text-sm font-medium text-slate-700">Class / Form
                  <select className="mt-1.5 w-full rounded-xl border border-slate-200 bg-[#f8fafc] px-3.5 py-2.5 text-sm text-slate-900 outline-none transition focus:border-blue-500 focus:bg-white" value={classId} onChange={(event) => {
                    const next = year?.classes.find((item) => item.id === event.target.value);
                    setClassId(event.target.value);
                    setSectionId(next?.sections[0]?.id ?? "");
                    setSelectedSubjectIds([]);
                  }}>
                    {year?.classes.map((item) => <option key={item.id} value={item.id}>{item.band} · {item.label}</option>)}
                  </select>
                </label>
                <label className="text-sm font-medium text-slate-700">Section
                  <select className="mt-1.5 w-full rounded-xl border border-slate-200 bg-[#f8fafc] px-3.5 py-2.5 text-sm text-slate-900 outline-none transition focus:border-blue-500 focus:bg-white" value={sectionId} onChange={(event) => {
                    setSectionId(event.target.value);
                    setSelectedSubjectIds([]);
                  }}>
                    {classGroup?.sections.map((item) => <option key={item.id} value={item.id}>Section {item.name} · {item.studentCount} students</option>)}
                  </select>
                </label>
              </div>

              <div className="mt-5 border-t border-slate-100 pt-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="font-semibold text-slate-900">
                      Available Subjects{" "}
                      <span className="ml-1.5 rounded-full bg-blue-50 px-2 py-0.5 text-xs font-bold text-blue-700 border border-blue-200">
                        {availableSubjects.length} available
                      </span>
                    </h3>
                    <p className="text-sm text-slate-500">Only admin-created subjects without a teacher in this section are shown.</p>
                  </div>
                  <input className="rounded-xl border border-slate-200 bg-[#f8fafc] px-3 py-2 text-sm text-slate-900 outline-none focus:border-blue-500 focus:bg-white" placeholder="Search subjects..." value={subjectQuery} onChange={(event) => setSubjectQuery(event.target.value)} />
                </div>
                {visibleSubjects.length ? (
                  <div className="mt-4 grid gap-3 md:grid-cols-2 lg:grid-cols-3">
                    {visibleSubjects.map((subject) => {
                      const selected = selectedSubjectIds.includes(subject.id);
                      return (
                        <button key={subject.id} type="button" onClick={() => setSelectedSubjectIds((current) => selected ? current.filter((id) => id !== subject.id) : [...current, subject.id])} className={`flex items-center gap-3 rounded-xl border p-3 text-left transition ${selected ? "border-blue-500 bg-blue-50" : "border-slate-200 hover:border-blue-300 bg-white"}`}>
                          <span className={`grid h-5 w-5 place-items-center rounded border ${selected ? "border-[#2563eb] bg-[#2563eb] text-white" : "border-slate-300"}`}>{selected ? <Check className="h-3.5 w-3.5" /> : null}</span>
                          <BookOpen className="h-5 w-5 text-[#2563eb]" />
                          <span><span className="block text-sm font-semibold text-slate-900">{subject.name}</span><span className="text-xs text-slate-500">Code: {subject.code}</span></span>
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <p className="mt-4 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-800">No unassigned subjects are available for this section.</p>
                )}
              </div>
            </>
          ) : null}
        </section>

        <div className="flex justify-end gap-3">
          <button type="button" onClick={() => { setIsCreating(false); setError(""); }} className="rounded-xl border border-slate-200 bg-white px-5 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 transition shadow-sm">
            Cancel
          </button>
          <button className="inline-flex items-center gap-2 rounded-xl bg-[#2563eb] px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-blue-700 transition">
            <Plus className="h-4 w-4" /> Create Teacher{assignOnCreate && selectedSubjectIds.length ? " & Assign Subjects" : ""}
          </button>
        </div>
      </form>
      {invitePath ? <PasswordLinkDialog email={inviteEmail} url={invitePath} onClose={() => setInvitePath("")} /> : null}
      {error ? <p className="rounded-xl bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700 border border-rose-200">{error}</p> : null}
      <div className={isCreating ? "hidden" : "space-y-6"}>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <TeacherStat icon={<UsersRound className="h-5 w-5" />} label="Total Teachers" value={teachers.length} tone="blue" />
          <TeacherStat icon={<UserCheck className="h-5 w-5" />} label="Active Teachers" value={teachers.filter((teacher) => teacher.isActive).length} tone="green" />
          <TeacherStat
            icon={<BookOpen className="h-5 w-5" />}
            label={selectedListYearId === "ALL" ? "Assigned (All)" : `Assigned (${selectedPlacementYear?.name ?? "Year"})`}
            value={teachers.filter((teacher) => getTeacherAssignmentsForYear(teacher).length > 0).length}
            tone="violet"
          />
          <TeacherStat
            icon={<UserRound className="h-5 w-5" />}
            label={selectedListYearId === "ALL" ? "Unassigned (All)" : `Unassigned (${selectedPlacementYear?.name ?? "Year"})`}
            value={teachers.filter((teacher) => getTeacherAssignmentsForYear(teacher).length === 0).length}
            tone="amber"
          />
        </div>

        <FilterBar>
          <input className={filterInputClass()} placeholder="Search name, ID, email..." value={q} onChange={(event) => setQ(event.target.value)} />
          <select className={filterInputClass()} value={selectedListYearId} onChange={(event) => setSelectedListYearId(event.target.value)} title="Filter assignments by academic year">
            <option value="ALL">All Academic Years</option>
            {placement.map((p) => (
              <option key={p.id} value={p.id}>
                Year: {p.name}{p.isCurrent ? " (Current)" : ""}
              </option>
            ))}
          </select>
          <select className={filterInputClass()} value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}>
            <option value="ALL">All status</option>
            <option value="ACTIVE">Active</option>
            <option value="INVITED">Invited</option>
            <option value="INACTIVE">Inactive</option>
          </select>
          <select className={filterInputClass()} value={assignFilter} onChange={(event) => setAssignFilter(event.target.value)}>
            <option value="ALL">All assignments</option>
            <option value="ASSIGNED">Assigned</option>
            <option value="UNASSIGNED">Unassigned</option>
          </select>
          <div className="flex items-center text-sm font-medium text-slate-500">{filtered.length} teachers</div>
        </FilterBar>

        <DataTable
          headers={["Profile", "ID", "Name", "Contact", "Assignments", "Status", ""]}
          empty={filtered.length === 0 ? "No teachers match these filters." : undefined}
        >
          {filtered.map((teacher) => {
            const yearAssignments = getTeacherAssignmentsForYear(teacher);
            const count = yearAssignments.length;
            return (
              <Fragment key={teacher.id}>
                <tr className="border-t border-slate-100 hover:bg-slate-50/80 transition">
                  <td className="px-4 py-3 whitespace-nowrap">
                    <Avatar name={teacher.name} seed={teacher.publicId} photoUrl={teacher.photoUrl} role="TEACHER" />
                  </td>
                  <td className="px-4 py-3 font-mono text-xs font-semibold text-slate-600 whitespace-nowrap">{teacher.publicId}</td>
                  <td className="px-4 py-3 whitespace-nowrap">
                    <div className="font-semibold text-slate-900">{teacher.name}</div>
                    <div className="text-xs text-slate-400">{teacher.qualification || "Qualification not added"}</div>
                  </td>
                  <td className="px-4 py-3 text-slate-600 whitespace-nowrap">
                    <div>{teacher.phone}</div>
                    <div className="text-xs text-slate-400">{teacher.email}</div>
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap">
                    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${count > 0 ? "bg-blue-50 text-blue-700" : "bg-slate-100 text-slate-500"
                      }`}>
                      <BookOpen className="h-3 w-3" />
                      {count} {count === 1 ? "subject" : "subjects"}
                    </span>
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap">
                    <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${teacher.isActive && teacher.status === "ACTIVE" ? "bg-emerald-100 text-emerald-700" : "bg-slate-100 text-slate-600"}`}>
                      {teacher.status}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right whitespace-nowrap">
                    <div className="flex items-center justify-end gap-1.5">
                      <button
                        type="button"
                        onClick={() => setToggleTeacher(teacher)}
                        className={`p-1.5 rounded-lg border border-slate-200 transition ${teacher.isActive ? "text-amber-600 hover:bg-amber-50" : "text-emerald-600 hover:bg-emerald-50"
                          }`}
                        title={teacher.isActive ? "Deactivate Teacher" : "Activate Teacher"}
                      >
                        <ShieldAlert className="h-3.5 w-3.5" />
                      </button>
                      <Link
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:text-blue-600 hover:border-blue-300 transition shadow-sm"
                        to={`/school/teachers/${teacher.id}`}
                      >
                        <Eye className="h-3.5 w-3.5" />
                        View
                      </Link>
                      <button
                        type="button"
                        onClick={() => {
                          setDeleteTeacher(teacher);
                          setDeleteScope("SCHOOL_ONLY");
                        }}
                        className="p-1.5 rounded-lg border border-slate-200 bg-white text-rose-500 hover:bg-rose-50 hover:border-rose-200 transition shadow-sm"
                        title="Delete Teacher"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              </Fragment>
            );
          })}
        </DataTable>
      </div>

      {/* Toggle Teacher Status ConfirmModal */}
      <ConfirmModal
        isOpen={Boolean(toggleTeacher)}
        onClose={() => setToggleTeacher(null)}
        onConfirm={handleConfirmToggle}
        title={toggleTeacher?.isActive ? "Deactivate Teacher from School" : "Activate Teacher"}
        targetName={toggleTeacher?.name}
        targetType="Teacher"
        description={
          toggleTeacher?.isActive
            ? `Deactivating this teacher only revokes their assignments and portal access at THIS school. Their global EMP teacher identity and active status at other schools remain completely preserved.`
            : `Reactivate this teacher's active assignment and portal access at this school.`
        }
        confirmText={toggleTeacher?.isActive ? "Deactivate from School" : "Activate"}
        cancelText="Cancel"
        isDestructive={toggleTeacher?.isActive}
      />

      {/* Delete Teacher ConfirmModal */}
      <ConfirmModal
        isOpen={Boolean(deleteTeacher)}
        onClose={() => setDeleteTeacher(null)}
        onConfirm={handleConfirmDelete}
        title="Delete Teacher"
        targetName={deleteTeacher?.name}
        targetType="Teacher"
        description={`Are you sure you want to delete ${deleteTeacher?.name}? All section and subject assignments in this school will be removed.`}
        confirmText="Yes, Delete Teacher"
        cancelText="Cancel"
        isDestructive={true}
        requireKeyword="DELETE"
        showMultiSchoolScope={isSuperAdmin}
        scope={deleteScope}
        onScopeChange={setDeleteScope}
      />

      {/* Assign Existing Teacher from Global Registry Modal */}
      {showAssignModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs animate-in fade-in duration-150">
          <div className="relative w-full max-w-2xl rounded-3xl border border-slate-100 bg-white p-6 shadow-2xl">
            <button
              type="button"
              onClick={() => {
                setShowAssignModal(false);
                setSelectedRegistryTeacher(null);
              }}
              className="absolute right-5 top-5 rounded-xl p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-600 transition"
            >
              <X className="h-5 w-5" />
            </button>

            <div className="flex items-center gap-3">
              <span className="grid h-12 w-12 place-items-center rounded-2xl bg-blue-50 text-blue-600 shadow-sm">
                <UserPlus className="h-6 w-6" />
              </span>
              <div>
                <h3 className="text-lg font-bold text-slate-900">Assign Existing Teacher</h3>
                <p className="text-xs text-slate-500">
                  Search active teachers in the Global Identity Registry to assign them to your school.
                </p>
              </div>
            </div>

            {!selectedRegistryTeacher ? (
              <div className="mt-5 space-y-4">
                <div className="relative">
                  <Search className="absolute left-3.5 top-3.5 h-4 w-4 text-slate-400" />
                  <input
                    type="text"
                    value={registryQuery}
                    onChange={(e) => setRegistryQuery(e.target.value)}
                    placeholder="Search by teacher name, phone, email, or ID (e.g. TCH-00001)..."
                    className="w-full rounded-2xl border border-slate-200 bg-slate-50/50 py-3 pl-10 pr-4 text-sm text-slate-900 outline-none transition focus:border-blue-500 focus:bg-white focus:ring-2 focus:ring-blue-500/20"
                    autoFocus
                  />
                  {registrySearching && (
                    <span className="absolute right-3.5 top-3.5 text-xs font-semibold text-blue-600 animate-pulse">
                      Searching...
                    </span>
                  )}
                </div>

                <div className="max-h-72 space-y-2.5 overflow-y-auto pr-1">
                  {registryResults.length > 0 ? (
                    registryResults.map((teacher) => (
                      <div
                        key={teacher.id}
                        className="flex items-center justify-between rounded-2xl border border-slate-200/90 bg-white p-3.5 shadow-sm transition hover:border-blue-300 hover:bg-blue-50/20"
                      >
                        <div className="flex items-center gap-3">
                          <Avatar name={teacher.name} seed={teacher.publicId} role="TEACHER" />
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="font-bold text-slate-900">{teacher.name}</span>
                              <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-semibold text-slate-600">
                                {teacher.publicId}
                              </span>
                            </div>
                            <div className="mt-0.5 text-xs text-slate-500">
                              {teacher.phone} · {teacher.email}
                            </div>
                          </div>
                        </div>

                        {teacher.isAlreadyAssigned ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700 border border-emerald-200/80">
                            <Check className="h-3.5 w-3.5" /> Assigned
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedRegistryTeacher(teacher);
                              const y = placement[0];
                              setAssignModalYearId(y?.id || "");
                              setAssignModalClassId(y?.classes[0]?.id || "");
                              setAssignModalSectionId(y?.classes[0]?.sections[0]?.id || "");
                              setAssignModalSubjectIds([]);
                            }}
                            className="rounded-xl bg-blue-600 px-3.5 py-1.5 text-xs font-semibold text-white shadow-sm hover:bg-blue-700 transition"
                          >
                            Select & Assign
                          </button>
                        )}
                      </div>
                    ))
                  ) : registryQuery.trim().length >= 2 && !registrySearching ? (
                    <div className="rounded-2xl border border-slate-200/70 bg-slate-50 p-6 text-center text-sm text-slate-500">
                      No active teachers found matching &quot;{registryQuery}&quot;. Only teachers with Global Status = ACTIVE appear in search.
                    </div>
                  ) : (
                    <div className="rounded-2xl border border-dashed border-slate-200 p-6 text-center text-xs text-slate-400">
                      Type at least 2 characters to search the EMP Global Teacher Registry.
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <div className="mt-5 space-y-4">
                {/* Selected teacher card */}
                <div className="flex items-center justify-between rounded-2xl border border-blue-200 bg-blue-50/50 p-4">
                  <div className="flex items-center gap-3">
                    <Avatar name={selectedRegistryTeacher.name} seed={selectedRegistryTeacher.publicId} role="TEACHER" />
                    <div>
                      <div className="font-bold text-slate-900">{selectedRegistryTeacher.name}</div>
                      <div className="text-xs text-slate-500 font-mono">{selectedRegistryTeacher.publicId} · {selectedRegistryTeacher.email}</div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedRegistryTeacher(null)}
                    className="text-xs font-semibold text-blue-700 hover:underline"
                  >
                    Change Teacher
                  </button>
                </div>

                {/* Optional assignment selector */}
                <div className="rounded-2xl border border-slate-200 bg-slate-50/50 p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                      Section & Subject Assignment (Optional)
                    </span>
                    <span className="text-xs text-slate-400">You can also assign subjects later</span>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-3">
                    <label className="text-xs font-semibold text-slate-700">
                      Academic Year
                      <select
                        value={assignModalYearId}
                        onChange={(e) => {
                          const y = placement.find((item) => item.id === e.target.value);
                          setAssignModalYearId(e.target.value);
                          setAssignModalClassId(y?.classes[0]?.id ?? "");
                          setAssignModalSectionId(y?.classes[0]?.sections[0]?.id ?? "");
                          setAssignModalSubjectIds([]);
                        }}
                        className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-800 focus:border-blue-500 focus:outline-none"
                      >
                        {placement.map((y) => (
                          <option key={y.id} value={y.id}>{y.name}{y.isCurrent ? " (Current)" : ""}</option>
                        ))}
                      </select>
                    </label>

                    <label className="text-xs font-semibold text-slate-700">
                      Class / Form
                      <select
                        value={assignModalClassId}
                        onChange={(e) => {
                          const y = placement.find((item) => item.id === assignModalYearId);
                          const c = y?.classes.find((item) => item.id === e.target.value);
                          setAssignModalClassId(e.target.value);
                          setAssignModalSectionId(c?.sections[0]?.id ?? "");
                          setAssignModalSubjectIds([]);
                        }}
                        className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-800 focus:border-blue-500 focus:outline-none"
                      >
                        {placement
                          .find((y) => y.id === assignModalYearId)
                          ?.classes.map((c) => (
                            <option key={c.id} value={c.id}>{c.band} · {c.label}</option>
                          ))}
                      </select>
                    </label>

                    <label className="text-xs font-semibold text-slate-700">
                      Section
                      <select
                        value={assignModalSectionId}
                        onChange={(e) => {
                          setAssignModalSectionId(e.target.value);
                          setAssignModalSubjectIds([]);
                        }}
                        className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-800 focus:border-blue-500 focus:outline-none"
                      >
                        {placement
                          .find((y) => y.id === assignModalYearId)
                          ?.classes.find((c) => c.id === assignModalClassId)
                          ?.sections.map((s) => (
                            <option key={s.id} value={s.id}>Section {s.name}</option>
                          ))}
                      </select>
                    </label>
                  </div>

                  {/* Available Subjects checkboxes */}
                  {(() => {
                    const currentSection = placement
                      .find((y) => y.id === assignModalYearId)
                      ?.classes.find((c) => c.id === assignModalClassId)
                      ?.sections.find((s) => s.id === assignModalSectionId);
                    const unassignedSubjects = currentSection
                      ? currentSection.subjects.filter((s) => !currentSection.assignedSubjectIds.includes(s.id))
                      : [];

                    if (!unassignedSubjects.length) {
                      return <p className="text-xs text-amber-700">No unassigned subjects in this section. Teacher will be assigned to school roster.</p>;
                    }

                    return (
                      <div className="mt-2 space-y-1.5">
                        <span className="text-xs font-semibold text-slate-700">Assign Subjects:</span>
                        <div className="flex flex-wrap gap-2">
                          {unassignedSubjects.map((sub) => {
                            const isSelected = assignModalSubjectIds.includes(sub.id);
                            return (
                              <button
                                key={sub.id}
                                type="button"
                                onClick={() =>
                                  setAssignModalSubjectIds((prev) =>
                                    isSelected ? prev.filter((id) => id !== sub.id) : [...prev, sub.id]
                                  )
                                }
                                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition ${isSelected
                                  ? "border-blue-500 bg-blue-600 text-white"
                                  : "border-slate-200 bg-white text-slate-700 hover:border-slate-300"
                                  }`}
                              >
                                {isSelected ? <Check className="h-3 w-3" /> : null}
                                {sub.name}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })()}
                </div>

                <div className="flex items-center justify-end gap-2.5 pt-2">
                  <button
                    type="button"
                    onClick={() => setSelectedRegistryTeacher(null)}
                    className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition"
                  >
                    Back
                  </button>
                  <button
                    type="button"
                    disabled={assignSubmitting}
                    onClick={handleAssignExistingTeacher}
                    className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-5 py-2 text-xs font-semibold text-white shadow-sm hover:bg-blue-700 transition disabled:opacity-50"
                  >
                    <UserPlus className="h-4 w-4" />
                    {assignSubmitting ? "Assigning..." : "Assign Teacher to School"}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

type TeacherProfile = {
  id: string;
  publicId: string;
  firstName: string;
  lastName: string;
  name: string;
  email: string;
  phone: string;
  photoUrl?: string | null;
  qualification: string | null;
  status: string;
  hasLogin: boolean;
  isActive: boolean;
  schools: Array<{ id: string; name: string }>;
  createdAt: string;
  nationalId: string | null;
  address: string | null;
  dateOfBirth: string | null;
  assignments: Array<{
    id: string;
    sectionId: string;
    classGroupId: string;
    academicYearId: string;
    year: string;
    isCurrentYear: boolean;
    level: string;
    section: string;
    subject: string;
    school?: string;
    status: string;
    term1: "PUBLISHED" | "NOT_PUBLISHED";
    term2: "PUBLISHED" | "NOT_PUBLISHED";
  }>;
};

const subjectDot = ["bg-amber-400", "bg-teal-500", "bg-rose-500", "bg-blue-500", "bg-violet-500", "bg-orange-400"];

function factDate(value: string | null) {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : date.toLocaleDateString("en-US");
}

export function TeacherProfilePage() {
  const { teacherId } = useParams();
  const navigate = useNavigate();
  const [profile, setProfile] = useState<TeacherProfile | null>(null);
  const [error, setError] = useState("");
  const [isEditMode, setIsEditMode] = useState(false);
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [photoUploading, setPhotoUploading] = useState(false);
  const [confirmDeleteSubject, setConfirmDeleteSubject] = useState<{ id: string; name: string } | null>(null);
  const [editForm, setEditForm] = useState({ firstName: "", lastName: "", email: "", phone: "", qualification: "", dateOfBirth: "", address: "", nationalId: "" });
  const [pickedSubjects, setPickedSubjects] = useState<string[]>([]);
  const [openClass, setOpenClass] = useState("");
  const [yearView, setYearView] = useState("");
  const [removingId, setRemovingId] = useState("");
  const [placement, setPlacement] = useState<Placement[]>([]);
  const [yearId, setYearId] = useState("");
  const [classId, setClassId] = useState("");
  const [sectionId, setSectionId] = useState("");
  const [assigning, setAssigning] = useState(false);
  const [notice, setNotice] = useState("");
  const [passwordLink, setPasswordLink] = useState("");
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [toggleOpen, setToggleOpen] = useState(false);
  const [deleteScope, setDeleteScope] = useState<"SCHOOL_ONLY" | "ALL_ORGANIZATION">("SCHOOL_ONLY");
  const [isSuperAdmin, setIsSuperAdmin] = useState(false);

  useEffect(() => {
    api<SessionUser>("/api/v1/auth/me")
      .then((u) => setIsSuperAdmin(u.role === "SUPER_ADMIN" || Boolean(u.actingFromSuperAdmin)))
      .catch(() => { });
  }, []);

  async function handleConfirmDelete() {
    if (!profile) return;
    setError("");
    try {
      await api(`/api/v1/teachers/${profile.id}`, {
        method: "DELETE",
        body: JSON.stringify({ scope: deleteScope }),
      });
      navigate("/school/teachers");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not delete teacher.");
    }
  }

  async function handleConfirmToggle() {
    if (!profile) return;
    setError("");
    try {
      await api(`/api/v1/teachers/${profile.id}/toggle-status`, { method: "POST" });
      setToggleOpen(false);
      await loadProfile();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not toggle teacher status.");
    }
  }

  async function loadProfile() {
    if (!teacherId) return;
    const data = await api<TeacherProfile>(`/api/v1/teachers/${teacherId}`);
    const schoolIdParam = data.schools?.[0]?.id ? `?schoolId=${data.schools[0].id}` : "";
    const years = await api<Placement[]>(`/api/v1/teacher-placement${schoolIdParam}`);
    setProfile(data);
    setPlacement(years);
    const year = years.find((item) => item.isCurrent) ?? years[0];
    setYearId((current) => current || year?.id || "");
    setClassId((current) => current || year?.classes[0]?.id || "");
    setEditForm({
      firstName: data.firstName,
      lastName: data.lastName,
      email: data.email,
      phone: data.phone,
      qualification: data.qualification ?? "",
      dateOfBirth: data.dateOfBirth ? data.dateOfBirth.slice(0, 10) : "",
      address: data.address ?? "",
      nationalId: data.nationalId ?? "",
    });
    const currentYear = data.assignments.find((item) => item.isCurrentYear)?.academicYearId ?? data.assignments[0]?.academicYearId ?? "";
    setYearView((current) => current || currentYear);
  }

  useEffect(() => {
    loadProfile().catch((caught: unknown) => setError(caught instanceof Error ? caught.message : "Could not load teacher profile."));
  }, [teacherId]);

  async function handlePhotoUpload(file: File | null) {
    if (!file || !teacherId) return;
    setPhotoUploading(true);
    setError("");
    setNotice("");
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch(`/api/v1/teachers/${teacherId}/photo`, {
        method: "POST",
        body: fd,
        credentials: "include",
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || "Could not upload photo");
      await loadProfile();
      setNotice("Teacher photo updated successfully.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not upload photo.");
    } finally {
      setPhotoUploading(false);
    }
  }

  async function handlePhotoDelete() {
    if (!teacherId) return;
    setPhotoUploading(true);
    setError("");
    setNotice("");
    try {
      await api(`/api/v1/teachers/${teacherId}/photo`, { method: "DELETE" });
      await loadProfile();
      setNotice("Teacher photo removed successfully.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not remove photo.");
    } finally {
      setPhotoUploading(false);
    }
  }

  const assignmentsByYear = useMemo(() => {
    const groups = new Map<string, { id: string; year: string; isCurrent: boolean; rows: TeacherProfile["assignments"] }>();
    for (const assignment of profile?.assignments ?? []) {
      const group = groups.get(assignment.academicYearId) ?? {
        id: assignment.academicYearId,
        year: assignment.year,
        isCurrent: assignment.isCurrentYear,
        rows: [],
      };
      group.rows.push(assignment);
      groups.set(assignment.academicYearId, group);
    }
    return [...groups.values()].sort((a, b) => Number(b.isCurrent) - Number(a.isCurrent) || b.year.localeCompare(a.year));
  }, [profile]);

  const assignYear = placement.find((item) => item.id === yearId);
  const assignClass = assignYear?.classes.find((item) => item.id === classId);
  const assignSection = assignClass?.sections.find((item) => item.id === sectionId);
  const openSubjects = (assignSection?.subjects ?? []).filter((subject) => !assignSection?.assignedSubjectIds.includes(subject.id));

  async function assignFromProfile(event: React.FormEvent) {
    event.preventDefault();
    if (!isEditMode) {
      setError("Please enable Edit Mode first to assign subjects.");
      return;
    }
    if (!teacherId || !sectionId || !pickedSubjects.length) return;
    setAssigning(true);
    setError("");
    setNotice("");
    try {
      await api("/api/v1/teacher-assignments", {
        method: "POST",
        body: JSON.stringify({ teacherId, sectionId, subjectIds: pickedSubjects }),
      });
      setNotice("Subjects assigned successfully.");
      setPickedSubjects([]);
      await loadProfile();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not assign the section.");
    } finally {
      setAssigning(false);
    }
  }

  async function saveTeacher(event: React.FormEvent) {
    event.preventDefault();
    if (!teacherId) return;
    setSaving(true);
    setError("");
    try {
      await api(`/api/v1/teachers/${teacherId}`, {
        method: "PATCH",
        body: JSON.stringify({
          ...editForm,
          qualification: editForm.qualification?.trim() || null,
          dateOfBirth: editForm.dateOfBirth || null,
          address: editForm.address?.trim() || null,
          nationalId: editForm.nationalId?.trim() || null,
        }),
      });
      await loadProfile();
      setEditing(false);
      setNotice("Teacher details updated successfully.");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not update teacher.");
    } finally {
      setSaving(false);
    }
  }

  async function removeAssignment(id: string) {
    if (!isEditMode) {
      setError("Cannot remove subjects unless in Edit Mode.");
      return;
    }
    setRemovingId(id);
    setError("");
    try {
      await api(`/api/v1/teacher-assignments/${id}`, { method: "DELETE" });
      setNotice("Subject removed successfully.");
      await loadProfile();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not remove the subject.");
    } finally {
      setRemovingId("");
      setConfirmDeleteSubject(null);
    }
  }

  if (error && !profile) return <p className="text-red-600">{error}</p>;
  if (!profile) return <p className="text-slate-500">Loading teacher profile...</p>;

  const viewed = assignmentsByYear.find((group) => group.id === yearView) ?? assignmentsByYear[0];
  const classGroups = [...(viewed?.rows ?? []).reduce((groups, row) => {
    const classGroup = groups.get(row.classGroupId) ?? { id: row.classGroupId, level: row.level, sections: new Map<string, { id: string; name: string; subjects: TeacherProfile["assignments"] }>() };
    const section = classGroup.sections.get(row.sectionId) ?? { id: row.sectionId, name: row.section, subjects: [] };
    section.subjects.push(row);
    classGroup.sections.set(row.sectionId, section);
    groups.set(row.classGroupId, classGroup);
    return groups;
  }, new Map<string, { id: string; level: string; sections: Map<string, { id: string; name: string; subjects: TeacherProfile["assignments"] }> }>()).values()];
  const shownClass = openClass || classGroups[0]?.id || "";
  const facts = [
    {
      label: "Date of birth",
      value: factDate(profile.dateOfBirth),
      icon: <Calendar className="h-3.5 w-3.5 text-blue-600" />,
      border: "border-blue-200/70",
      bg: "bg-gradient-to-br from-blue-50/60 to-slate-50/50",
      iconBg: "bg-blue-100/80 text-blue-700",
    },
    {
      label: "Phone",
      value: profile.phone || "—",
      icon: <Phone className="h-3.5 w-3.5 text-emerald-600" />,
      border: "border-emerald-200/70",
      bg: "bg-gradient-to-br from-emerald-50/60 to-slate-50/50",
      iconBg: "bg-emerald-100/80 text-emerald-700",
    },
    {
      label: "Specialist",
      value: profile.qualification || "—",
      icon: <GraduationCap className="h-3.5 w-3.5 text-purple-600" />,
      border: "border-purple-200/70",
      bg: "bg-gradient-to-br from-purple-50/60 to-slate-50/50",
      iconBg: "bg-purple-100/80 text-purple-700",
    },
    {
      label: "Address",
      value: profile.address || "—",
      icon: <MapPin className="h-3.5 w-3.5 text-amber-600" />,
      border: "border-amber-200/70",
      bg: "bg-gradient-to-br from-amber-50/60 to-slate-50/50",
      iconBg: "bg-amber-100/80 text-amber-700",
    },
    {
      label: "NIRA",
      value: profile.nationalId || "—",
      icon: <IdCard className="h-3.5 w-3.5 text-indigo-600" />,
      border: "border-indigo-200/70",
      bg: "bg-gradient-to-br from-indigo-50/60 to-slate-50/50",
      iconBg: "bg-indigo-100/80 text-indigo-700",
    },
    {
      label: "Joined",
      value: factDate(profile.createdAt),
      icon: <UserCheck className="h-3.5 w-3.5 text-slate-600" />,
      border: "border-slate-200/80",
      bg: "bg-gradient-to-br from-slate-100/70 to-slate-50/50",
      iconBg: "bg-slate-200/90 text-slate-700",
    },
  ];

  return (
    <div className="space-y-3.5 sm:space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs font-medium text-slate-400">Teachers › Teacher Profile</p>
          <h1 className="mt-0.5 text-lg sm:text-xl font-black tracking-tight text-slate-950">Teacher Profile</h1>
        </div>
        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
          <Link to="/school/teachers" className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition shadow-2xs">
            <ArrowLeft className="h-3.5 w-3.5" /> Back to Teachers
          </Link>

          {isEditMode ? (
            <button
              type="button"
              onClick={() => setIsEditMode(false)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white shadow-2xs hover:bg-emerald-700 transition cursor-pointer"
            >
              <Check className="h-3.5 w-3.5" /> Done Editing
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setIsEditMode(true)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#2563eb] px-3 py-1.5 text-xs font-semibold text-white shadow-2xs hover:bg-blue-700 transition cursor-pointer"
            >
              <Pencil className="h-3.5 w-3.5" /> Edit Mode
            </button>
          )}

          {isEditMode && (
            <button
              type="button"
              onClick={() => setEditing(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-[#2563eb] hover:bg-blue-100 transition shadow-2xs cursor-pointer"
            >
              <Pencil className="h-3.5 w-3.5" /> Edit Details
            </button>
          )}

          <button
            type="button"
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition shadow-2xs cursor-pointer"
            onClick={() => {
              api<{ setPasswordPath: string }>(`/api/v1/teachers/${teacherId}/access`, { method: "POST" })
                .then((result) => setPasswordLink(passwordLinkUrl(result.setPasswordPath)))
                .catch((caught: unknown) => setError(caught instanceof Error ? caught.message : "Could not update login access."));
            }}
          >
            {profile.hasLogin ? "Reset password" : "Invite login"}
          </button>
          <button
            type="button"
            onClick={() => setToggleOpen(true)}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold shadow-2xs transition cursor-pointer ${profile.isActive ? "border border-amber-200 bg-amber-50 text-amber-700 hover:bg-amber-100" : "border border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
              }`}
          >
            <ShieldAlert className="h-3.5 w-3.5" />
            {profile.isActive ? "Deactivate" : "Activate"}
          </button>
          <button
            type="button"
            onClick={() => {
              setDeleteScope("SCHOOL_ONLY");
              setDeleteOpen(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100 shadow-2xs transition cursor-pointer"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Delete
          </button>
        </div>
      </div>

      {isEditMode && (
        <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-blue-200 bg-gradient-to-r from-blue-50 to-indigo-50/60 p-2.5 sm:p-3 shadow-2xs text-xs text-blue-900">
          <div className="flex items-center gap-2">
            <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-blue-600 text-white shadow-2xs">
              <Pencil className="h-3.5 w-3.5" />
            </span>
            <div>
              <p className="font-bold text-blue-950 text-xs">Edit Mode Active</p>
              <p className="text-[11px] text-blue-700">You can update the photo, teacher details, and add or remove assigned subjects.</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setIsEditMode(false)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-1 text-xs font-bold text-white shadow-2xs hover:bg-emerald-700 transition cursor-pointer"
          >
            <Check className="h-3 w-3" /> Done Editing
          </button>
        </div>
      )}

      {notice ? (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-blue-200 bg-blue-50 px-3 py-2 text-xs font-medium text-blue-800 shadow-2xs">
          <div className="flex items-center gap-2">
            <Check className="h-3.5 w-3.5 text-blue-600 shrink-0" />
            <span>{notice}</span>
          </div>
          <button type="button" onClick={() => setNotice("")} className="text-blue-500 hover:text-blue-700">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ) : null}

      {error ? (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 shadow-2xs">
          <div className="flex items-center gap-2">
            <ShieldAlert className="h-3.5 w-3.5 text-rose-600 shrink-0" />
            <span>{error}</span>
          </div>
          <button type="button" onClick={() => setError("")} className="text-rose-500 hover:text-rose-700">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ) : null}

      {/* COMPACT SOFT PROFILE CARD */}
      <section className="rounded-2xl border border-slate-200/90 bg-white p-3.5 sm:p-4 shadow-xs">
        <div className="flex flex-wrap items-center gap-3.5 sm:gap-4">
          <div className="relative shrink-0">
            {profile.photoUrl ? (
              <img
                src={profile.photoUrl}
                alt={profile.name}
                className="h-14 w-14 sm:h-16 sm:w-16 rounded-2xl object-cover ring-2 ring-blue-100 shadow-2xs"
              />
            ) : (
              <div className="h-14 w-14 sm:h-16 sm:w-16 rounded-2xl overflow-hidden shadow-2xs border-2 border-slate-200">
                <RoleAvatarIcon role="TEACHER" className="h-full w-full" />
              </div>
            )}
            {isEditMode && (
              <label
                className="absolute -bottom-1 -right-1 grid h-6 w-6 cursor-pointer place-items-center rounded-lg bg-blue-600 text-white shadow hover:bg-blue-700 transition"
                title="Change teacher photo"
              >
                <Camera className="h-3 w-3" />
                <input
                  type="file"
                  className="hidden"
                  accept="image/jpeg,image/png,image/webp"
                  disabled={photoUploading}
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) void handlePhotoUpload(file);
                    e.target.value = "";
                  }}
                />
              </label>
            )}
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg sm:text-xl font-black tracking-tight text-slate-950">{profile.name}</h2>
              <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${profile.isActive ? "bg-emerald-100 text-emerald-700" : "bg-slate-100 text-slate-600"}`}>
                {profile.isActive ? "Active" : "Inactive"}
              </span>
              <span className="rounded-full bg-blue-50 px-2 py-0.5 text-[10px] font-bold text-blue-700 border border-blue-100">
                {profile.hasLogin ? "Login Active" : "No Login"}
              </span>
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-2 text-xs">
              <span className="font-mono font-semibold text-slate-600 bg-slate-100 px-1.5 py-0.5 rounded text-[11px]">{profile.publicId}</span>
              <span className="font-medium text-blue-600 truncate">{profile.email}</span>
            </div>

            {isEditMode && (
              <div className="mt-2.5 flex flex-wrap items-center gap-2">
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-2.5 py-1 text-xs font-semibold text-blue-700 hover:bg-blue-100 transition shadow-2xs">
                  <Upload className="h-3.5 w-3.5" />
                  {photoUploading ? "Uploading..." : profile.photoUrl ? "Change Photo" : "Upload Photo"}
                  <input
                    type="file"
                    className="hidden"
                    accept="image/jpeg,image/png,image/webp"
                    disabled={photoUploading}
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) void handlePhotoUpload(file);
                      e.target.value = "";
                    }}
                  />
                </label>
                {profile.photoUrl && (
                  <button
                    type="button"
                    disabled={photoUploading}
                    onClick={handlePhotoDelete}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-2.5 py-1 text-xs font-semibold text-rose-700 hover:bg-rose-100 transition shadow-2xs"
                  >
                    <Trash2 className="h-3.5 w-3.5" /> Remove Photo
                  </button>
                )}
              </div>
            )}
          </div>
        </div>

        {/* 6 DELICATE SOFT METRIC CARDS - ALL IN 1 COMPACT ROW ON DESKTOP */}
        <div className="mt-3.5 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6 border-t border-slate-100 pt-3">
          {facts.map((fact) => (
            <div
              key={fact.label}
              className={`rounded-xl border ${fact.border} ${fact.bg} p-2 sm:p-2.5 shadow-2xs hover:shadow-xs transition`}
            >
              <div className="flex items-center justify-between gap-1">
                <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider truncate">
                  {fact.label}
                </span>
                <div className={`grid h-6 w-6 shrink-0 place-items-center rounded-lg ${fact.iconBg}`}>
                  {fact.icon}
                </div>
              </div>
              <div className="mt-1">
                <p className="truncate text-xs sm:text-[13px] font-bold text-slate-900" title={fact.value}>
                  {fact.value}
                </p>
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="rounded-2xl border border-slate-200/90 bg-white p-4 sm:p-5 shadow-xs">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-base sm:text-lg font-bold text-slate-950">Classes, sections & subjects</h3>
              {isEditMode ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-blue-50 border border-blue-200 px-2 py-0.5 text-[11px] font-semibold text-blue-700">
                  <Pencil className="h-3 w-3" /> Edit Mode Active
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600">
                  <Lock className="h-3 w-3" /> Read Only
                </span>
              )}
            </div>
            <p className="mt-0.5 text-xs text-slate-500">View all classes, sections, and subjects assigned to this teacher, organized by school and academic year.</p>
          </div>
          <Link to="/school/teachers" className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition shadow-2xs">
            <Check className="h-3.5 w-3.5" /> Done
          </Link>
        </div>

        {passwordLink ? <PasswordLinkDialog url={passwordLink} onClose={() => setPasswordLink("")} /> : null}

        <p className="mt-4 text-[11px] font-bold uppercase tracking-wider text-slate-400">My school</p>
        <div className="mt-1.5 flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50/80 px-3.5 py-2 text-xs font-semibold text-slate-800">
          <School className="h-4 w-4 text-blue-600" />
          <span>{profile.schools.map((school) => school.name).join(", ") || "This school"}</span>
        </div>

        <div className="mt-4 flex flex-wrap gap-2">
          {assignmentsByYear.map((group) => {
            const isSelected = (viewed?.id ?? "") === group.id;
            return (
              <button
                key={group.id}
                type="button"
                className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition ${isSelected ? "bg-[#2563eb] text-white shadow-sm" : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                  }`}
                onClick={() => { setYearView(group.id); setOpenClass(""); }}
              >
                <span>{group.year}</span>
                <span className={`rounded-full px-2 py-0.5 text-xs ${isSelected ? "bg-white/20 text-white" : "bg-white text-slate-700"}`}>
                  {group.rows.length} {group.rows.length === 1 ? "subject" : "subjects"}
                </span>
              </button>
            );
          })}
        </div>

        <div className="mt-4 grid gap-3 md:grid-cols-2">
          {classGroups.map((classGroup) => {
            const sections = [...classGroup.sections.values()];
            return (
              <article key={classGroup.id} className="rounded-2xl border border-slate-200/90 bg-slate-50/40 p-3.5 shadow-2xs">
                <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-200/70">
                  <span className="inline-flex items-center gap-2 text-sm font-bold text-slate-900">
                    <span className="grid h-7 w-7 place-items-center rounded-lg bg-blue-50 text-blue-600">
                      <GraduationCap className="h-4 w-4" />
                    </span>
                    {classGroup.level}
                  </span>
                  <span className="rounded-full bg-white border border-slate-200 px-2.5 py-0.5 text-[11px] font-semibold text-slate-600">
                    {sections.length} section{sections.length === 1 ? "" : "s"}
                  </span>
                </div>
                <div className="mt-3 space-y-2.5">
                  {sections.map((section) => (
                    <div key={section.id} className="rounded-xl border border-slate-200/80 bg-white p-3">
                      <div className="flex items-center justify-between">
                        <p className="text-xs font-bold text-slate-800">Section {section.name}</p>
                        <p className="text-[11px] font-medium text-slate-400">
                          {section.subjects.length} subject{section.subjects.length === 1 ? "" : "s"}
                        </p>
                      </div>
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {section.subjects.map((subject, index) => (
                          <span
                            key={subject.id}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200/80 bg-[#f8fafc] px-2.5 py-1 text-xs font-semibold text-slate-800"
                          >
                            <span className={`h-2 w-2 rounded-full ${subjectDot[index % subjectDot.length]}`} />
                            <span>{subject.subject}</span>
                            {isEditMode ? (
                              <button
                                type="button"
                                className="ml-1 text-slate-400 hover:text-rose-600 transition cursor-pointer"
                                disabled={removingId === subject.id}
                                onClick={() => setConfirmDeleteSubject({ id: subject.id, name: subject.subject })}
                                title={`Remove ${subject.subject}`}
                              >
                                <X className="h-3 w-3" />
                              </button>
                            ) : null}
                          </span>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </article>
            );
          })}
          {!classGroups.length ? <p className="rounded-xl bg-slate-50 px-4 py-6 text-sm text-slate-500 md:col-span-2">No classes or subjects are assigned yet.</p> : null}
        </div>

        {isEditMode ? (
          <form onSubmit={assignFromProfile} className="mt-6 border-t border-slate-100 pt-5">
            <div className="flex items-center gap-2">
              <span className="grid h-7 w-7 place-items-center rounded-lg bg-blue-50 text-blue-600">
                <Plus className="h-4 w-4" />
              </span>
              <h4 className="text-sm font-bold text-slate-900">Add New Assignment</h4>
            </div>
            <div className="mt-3 grid gap-3 md:grid-cols-3">
              <label className="text-xs font-semibold text-slate-500">Academic year *
                <select className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm font-medium text-slate-800 outline-none focus:border-blue-500" value={yearId} onChange={(event) => {
                  const next = placement.find((item) => item.id === event.target.value);
                  setYearId(event.target.value);
                  setClassId(next?.classes[0]?.id ?? "");
                  setSectionId("");
                  setPickedSubjects([]);
                }}>
                  {placement.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
                </select>
              </label>
              <label className="text-xs font-semibold text-slate-500">Class *
                <select className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm font-medium text-slate-800 outline-none focus:border-blue-500" value={classId} onChange={(event) => { setClassId(event.target.value); setSectionId(""); setPickedSubjects([]); }}>
                  {assignYear?.classes.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
                </select>
              </label>
              <label className="text-xs font-semibold text-slate-500">Section *
                <select className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm font-medium text-slate-800 outline-none focus:border-blue-500" value={sectionId} onChange={(event) => { setSectionId(event.target.value); setPickedSubjects([]); }}>
                  <option value="">Select section</option>
                  {assignClass?.sections.map((item) => <option key={item.id} value={item.id}>Section {item.name}</option>)}
                </select>
              </label>
            </div>
            <div className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
              {openSubjects.map((subject) => (
                <label key={subject.id} className="flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm font-medium text-slate-700 transition hover:border-blue-300">
                  <input type="checkbox" className="h-4 w-4 rounded accent-[#2563eb]" checked={pickedSubjects.includes(subject.id)} onChange={(event) => setPickedSubjects((current) => event.target.checked ? [...current, subject.id] : current.filter((id) => id !== subject.id))} />
                  {subject.name}
                </label>
              ))}
            </div>
            {sectionId && !openSubjects.length ? <p className="mt-3 text-sm text-slate-500">This section has no free subject. Add subjects to the section first.</p> : null}
            <button disabled={assigning || !pickedSubjects.length} className="mt-4 inline-flex items-center gap-2 rounded-xl bg-[#2563eb] px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-blue-700 disabled:opacity-50 transition">
              <Plus className="h-4 w-4" /> {assigning ? "Adding..." : "Add Assignment"}
            </button>
          </form>
        ) : (
          <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-dashed border-slate-200 bg-slate-50/80 p-5 text-sm text-slate-600">
            <div className="flex items-center gap-3.5">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-slate-200/80 text-slate-600 shadow-xs">
                <Lock className="h-5 w-5" />
              </span>
              <div>
                <p className="font-semibold text-slate-800">Assignments Locked</p>
                <p className="text-xs text-slate-500">Subjects cannot be assigned or removed until you enable <strong>Edit Mode</strong>.</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setIsEditMode(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-blue-200 bg-white px-4 py-2 text-xs font-semibold text-[#2563eb] hover:bg-blue-50 shadow-sm transition"
            >
              <Pencil className="h-3.5 w-3.5" /> Enable Edit Mode
            </button>
          </div>
        )}
      </section>

      {/* Confirm Delete Subject Assignment Modal */}
      <ConfirmModal
        isOpen={Boolean(confirmDeleteSubject)}
        onClose={() => setConfirmDeleteSubject(null)}
        onConfirm={() => {
          if (confirmDeleteSubject) void removeAssignment(confirmDeleteSubject.id);
        }}
        title="Remove Subject Assignment"
        targetName={confirmDeleteSubject?.name}
        targetType="Subject"
        description={`Are you sure you want to remove ${confirmDeleteSubject?.name} from this teacher?`}
        confirmText="Yes, Remove Subject"
        cancelText="Cancel"
        isDestructive={true}
      />

      {editing ? (
        <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/40 p-4">
          <form onSubmit={saveTeacher} className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-slate-950">Edit Teacher Details</h3>
              <button type="button" onClick={() => setEditing(false)} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"><X className="h-5 w-5" /></button>
            </div>
            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              <label className="text-sm font-medium text-slate-700">First name<input className="mt-1.5 w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm" value={editForm.firstName} onChange={(event) => setEditForm({ ...editForm, firstName: event.target.value })} required /></label>
              <label className="text-sm font-medium text-slate-700">Last name<input className="mt-1.5 w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm" value={editForm.lastName} onChange={(event) => setEditForm({ ...editForm, lastName: event.target.value })} required /></label>
              <label className="text-sm font-medium text-slate-700 sm:col-span-2">Login email<input className="mt-1.5 w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm" type="email" value={editForm.email} onChange={(event) => setEditForm({ ...editForm, email: event.target.value })} required /></label>
              <label className="text-sm font-medium text-slate-700">Phone<input className="mt-1.5 w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm" value={editForm.phone} onChange={(event) => setEditForm({ ...editForm, phone: event.target.value })} required /></label>
              <label className="text-sm font-medium text-slate-700">Specialist (Qualification)<input className="mt-1.5 w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm" placeholder="e.g. B.Ed, M.Sc (optional)" value={editForm.qualification} onChange={(event) => setEditForm({ ...editForm, qualification: event.target.value })} /></label>
              <label className="text-sm font-medium text-slate-700">Date of birth<input type="date" className="mt-1.5 w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm" value={editForm.dateOfBirth} onChange={(event) => setEditForm({ ...editForm, dateOfBirth: event.target.value })} /></label>
              <label className="text-sm font-medium text-slate-700">NIRA<input className="mt-1.5 w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm" placeholder="National ID" value={editForm.nationalId} onChange={(event) => setEditForm({ ...editForm, nationalId: event.target.value })} /></label>
              <label className="text-sm font-medium text-slate-700 sm:col-span-2">Address<input className="mt-1.5 w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm" placeholder="Residential address" value={editForm.address} onChange={(event) => setEditForm({ ...editForm, address: event.target.value })} /></label>
            </div>
            <div className="mt-6 flex justify-end gap-2.5">
              <button type="button" onClick={() => setEditing(false)} className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 transition">Cancel</button>
              <button disabled={saving} className="rounded-xl bg-[#2563eb] px-5 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50 transition shadow-sm">{saving ? "Saving..." : "Save Changes"}</button>
            </div>
          </form>
        </div>
      ) : null}

      {/* Toggle Teacher Status ConfirmModal */}
      <ConfirmModal
        isOpen={toggleOpen}
        onClose={() => setToggleOpen(false)}
        onConfirm={handleConfirmToggle}
        title={profile.isActive ? "Deactivate Teacher" : "Activate Teacher"}
        targetName={profile.name}
        targetType="Teacher"
        description={
          profile.isActive
            ? `Are you sure you want to deactivate ${profile.name}? The teacher will not be able to log in to the teacher portal.`
            : `Are you sure you want to activate ${profile.name}?`
        }
        confirmText={profile.isActive ? "Deactivate Teacher" : "Activate"}
        cancelText="Cancel"
        isDestructive={profile.isActive}
      />

      {/* Delete Teacher ConfirmModal */}
      <ConfirmModal
        isOpen={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        onConfirm={handleConfirmDelete}
        title="Delete Teacher"
        targetName={profile.name}
        targetType="Teacher"
        description={`Are you sure you want to delete ${profile.name}? All section and subject assignments in this school will be removed.`}
        confirmText="Yes, Delete Teacher"
        cancelText="Cancel"
        isDestructive={true}
        requireKeyword="DELETE"
        showMultiSchoolScope={isSuperAdmin}
        scope={deleteScope}
        onScopeChange={setDeleteScope}
      />
    </div>
  );
}

function TeacherStat({ icon, label, value, tone }: { icon: React.ReactNode; label: string; value: number; tone: "blue" | "green" | "violet" | "amber" }) {
  const tones = {
    blue: "bg-blue-50 text-blue-600",
    green: "bg-emerald-50 text-emerald-600",
    violet: "bg-violet-50 text-violet-600",
    amber: "bg-amber-50 text-amber-600",
  };
  return (
    <div className="flex items-center gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <span className={`grid h-11 w-11 place-items-center rounded-xl ${tones[tone]}`}>{icon}</span>
      <div>
        <p className="text-sm text-slate-500">{label}</p>
        <p className="text-2xl font-bold text-slate-950">{value}</p>
      </div>
    </div>
  );
}

export function SetPasswordPage() {
  const params = useParams();
  const token = (params.token || new URLSearchParams(window.location.search).get("token") || "").trim();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [role, setRole] = useState("");
  const [linkState, setLinkState] = useState<"checking" | "ready" | "invalid" | "saved">("checking");
  const [error, setError] = useState("");
  const portal = loginPortal(role);

  useEffect(() => {
    if (token.length < 20) {
      setLinkState(sessionStorage.getItem("emp_password_saved") === "1" ? "saved" : "invalid");
      const savedRole = sessionStorage.getItem("emp_password_role") ?? "";
      if (savedRole) setRole(savedRole);
      return;
    }
    sessionStorage.removeItem("emp_password_saved");
    sessionStorage.removeItem("emp_password_role");
    fetch("/api/v1/auth/set-password/check", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token }),
    })
      .then(async (response) => {
        if (!response.ok) {
          setLinkState("invalid");
          return;
        }
        const body = (await response.json().catch(() => null)) as { role?: string } | null;
        setRole(body?.role ?? "");
        setLinkState("ready");
      })
      .catch(() => setLinkState("invalid"));
  }, [token]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    if (password !== confirm) {
      setError("The two passwords do not match.");
      return;
    }
    try {
      const response = await fetch("/api/v1/auth/set-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, password }),
      });
      const body = (await response.json().catch(() => null)) as { message?: string } | null;
      if (!response.ok) throw new Error(body?.message ?? "Could not save the password.");
      sessionStorage.setItem("emp_password_saved", "1");
      sessionStorage.setItem("emp_password_role", role);
      window.history.replaceState(null, "", "/set-password");
      setLinkState("saved");
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : "Could not save the password.";
      if (message === "This link is no longer valid.") setLinkState("invalid");
      else setError(message);
    }
  }

  return (
    <main className="grid min-h-screen place-items-center bg-[#f9fafb] px-4">
      <section className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-8 shadow-sm">
        <h1 className="text-3xl font-semibold text-slate-900">Set a new password</h1>
        {portal && linkState === "ready" ? <p className="mt-2 text-sm text-slate-500">This link opens the {portal.label}.</p> : null}
        {linkState === "checking" ? <p className="mt-6 text-sm text-slate-500">Checking this link...</p> : null}
        {linkState === "invalid" ? <p className="mt-6 rounded-xl bg-rose-50 px-3 py-3 text-sm text-rose-700">{token ? "This link is no longer valid. Ask the school for a new one." : "Open the full link copied by the school. The address must include the long code after set-password."}</p> : null}
        {linkState === "saved" ? (
          <div className="mt-6">
            <p className="rounded-xl bg-blue-50 px-3 py-3 text-sm text-blue-700">Password saved. This link has been used and cannot be opened again.</p>
            <a className="mt-4 inline-flex w-full items-center justify-center rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white" href={portal?.href ?? "/login"}>Sign in to the {portal?.label ?? "portal"}</a>
          </div>
        ) : null}
        {linkState === "ready" ? (
          <form onSubmit={submit}>
            <label className="mt-6 block text-sm font-medium text-slate-600">New password
              <span className="relative mt-1.5 block">
                <input className="w-full rounded-xl border border-slate-200 bg-[#f9fafb] px-3 py-2.5 pr-16 text-slate-800" type={showPassword ? "text" : "password"} value={password} onChange={(event) => setPassword(event.target.value)} minLength={8} autoComplete="new-password" required />
                <button type="button" className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg px-2 py-1 text-xs font-semibold text-blue-700" onClick={() => setShowPassword((current) => !current)}>
                  {showPassword ? "Hide" : "Show"}
                </button>
              </span>
            </label>
            <label className="mt-4 block text-sm font-medium text-slate-600">Confirm password
              <input className="mt-1.5 w-full rounded-xl border border-slate-200 bg-[#f9fafb] px-3 py-2.5 text-slate-800" type={showPassword ? "text" : "password"} value={confirm} onChange={(event) => setConfirm(event.target.value)} minLength={8} autoComplete="new-password" required />
            </label>
            <p className="mt-2 text-xs text-slate-500">Use at least 8 characters. The link works once for this {portal?.label ?? "account"}.</p>
            {error ? <p className="mt-4 rounded-xl bg-red-50 px-3 py-2 text-red-600">{error}</p> : null}
            <button className="mt-6 w-full rounded-xl bg-blue-600 px-4 py-2 font-semibold text-white hover:bg-blue-500">Save password</button>
          </form>
        ) : null}
      </section>
    </main>
  );
}

function loginPortal(role: string) {
  const portals: Record<string, { href: string; label: string }> = {
    PARENT: { href: "/parent/login", label: "Parent portal" },
    STUDENT: { href: "/student/login", label: "Student portal" },
    TEACHER: { href: "/teacher/login", label: "Teacher portal" },
    SCHOOL_ADMIN: { href: "/school/login", label: "School portal" },
    SUPER_ADMIN: { href: "/super-admin/login", label: "Super admin portal" },
    ACCOUNTANT: { href: "/login", label: "Accountant sign-in" },
    STAFF: { href: "/staff/login", label: "Staff portal" },
  };
  return portals[role] ?? null;
}
