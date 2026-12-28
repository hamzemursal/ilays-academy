import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  ArrowRightLeft,
  Award,
  BadgeCheck,
  BookOpen,
  Calendar,
  CalendarCheck2,
  Check,
  CheckCircle2,
  Clock,
  FileText,
  GraduationCap,
  Hash,
  IdCard,
  Layers,
  Mail,
  Pencil,
  Phone,
  Plus,
  School,
  Settings,
  ShieldCheck,
  Sparkles,
  Trash2,
  UserRound,
  Users,
  X,
} from "lucide-react";
import { api } from "../lib/api";
import { BranchContactCard, type BranchContactInfo } from "../components/BranchContactCard";
import { ConfirmModal } from "../components/ConfirmModal";
import { formatBranch } from "../lib/branchUtils";

type SubjectOption = { id: string; name: string; code: string };
type TeacherOption = { id: string; name: string };
type ClassOption = {
  id: string;
  label: string;
  level: string;
  sections: Array<{ id: string; name: string; studentsCount?: number; subjects: SubjectOption[] }>;
  subjects: SubjectOption[];
};
type Placement = {
  id: string;
  name: string;
  isCurrent: boolean;
  classes: ClassOption[];
};

type ExamSubjectPick = { classGroupId: string; subjectId: string; examDay: string | null; status?: string; removedAt?: string | null };

type Exam = {
  id: string;
  academicYearId: string;
  term: string;
  startDate: string | null;
  endDate: string | null;
  generalMax: number;
  passMark?: number;
  classGroupIds: string[];
  sectionIds: string[];
  classes: Array<{ id: string; label: string }>;
  subjects: ExamSubjectPick[];
  counts: { draft: number; submitted: number; verified: number; published: number; rejected: number };
};

type ReviewRow = {
  id: string | null;
  student: string;
  section: string;
  rollNumber: number;
  marks: number | null;
  isAbsent: boolean;
  comment: string | null;
  state: string;
  rejectReason: string | null;
  submittedAt: string | null;
  issue: string | null;
};

type ReviewSubject = {
  id: string;
  subjectId: string;
  name: string;
  maxMarks: number;
  examDay: string | null;
  status?: string;
  removedAt?: string | null;
  correctionNote?: string | null;
  teacher: string | null;
  teacherId?: string | null;
  termsScope?: "BOTH_TERMS" | "TERM_1_ONLY" | "TERM_2_ONLY";
  inTerm1?: boolean;
  inTerm2?: boolean;
  rows: ReviewRow[];
};

type ReviewClass = {
  id: string;
  label: string;
  sections: string[];
  subjects: ReviewSubject[];
};

type SchoolType = "PRIMARY_ONLY" | "SECONDARY_ONLY" | "PRIMARY_AND_SECONDARY";

function subjectKey(classGroupId: string, subjectId: string) {
  return `${classGroupId}|${subjectId}`;
}

function subjectsOn(classGroup: ClassOption, section: ClassOption["sections"][number]) {
  const rows = section.subjects?.length ? section.subjects : classGroup.subjects;
  return rows.map((subject) => ({ ...subject, classGroupId: classGroup.id, classLabel: classGroup.label }));
}

const field = "rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-800 outline-none focus:border-blue-400 focus:ring-2 focus:ring-blue-100";

function dateValue(value: string | null) {
  if (!value) return "";
  return value.slice(0, 10);
}

function termLabel(term: string) {
  return term === "TERM_2" ? "Term 2" : "Term 1";
}

function prettyDate(value: string | null | undefined) {
  if (!value) return "—";
  const parsed = new Date(`${value.slice(0, 10)}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return value.slice(0, 10);
  return parsed.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}

function PickList({
  title,
  icon: Icon,
  count,
  total,
  empty,
  onAll,
  onClear,
  variant = "list",
  children,
}: {
  title: string;
  icon?: React.ComponentType<{ className?: string }>;
  count: number;
  total: number;
  empty: string;
  onAll: () => void;
  onClear: () => void;
  variant?: "list" | "grid";
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-2xl border border-slate-200/90 bg-white p-4 sm:p-5 shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3.5">
        <div className="flex items-center gap-2.5">
          {Icon ? (
            <span className="grid h-7 w-7 place-items-center rounded-lg bg-blue-50 text-blue-600">
              <Icon className="h-4 w-4" />
            </span>
          ) : null}
          <h3 className="font-bold text-slate-900 text-sm sm:text-base">{title}</h3>
          <span className="rounded-full bg-blue-50 border border-blue-200/70 px-2.5 py-0.5 text-xs font-bold text-blue-700">
            {count} selected
          </span>
          <span className="rounded-full bg-slate-100 border border-slate-200/60 px-2.5 py-0.5 text-xs font-medium text-slate-500">
            {total} available
          </span>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            className="rounded-lg px-2.5 py-1 text-xs font-semibold text-slate-600 hover:text-blue-700 hover:bg-blue-50 transition cursor-pointer"
            onClick={onAll}
          >
            Select all
          </button>
          <span className="text-slate-300">·</span>
          <button
            type="button"
            className="rounded-lg px-2.5 py-1 text-xs font-semibold text-slate-600 hover:text-rose-600 hover:bg-rose-50 transition cursor-pointer"
            onClick={onClear}
          >
            Clear all
          </button>
        </div>
      </div>
      <div className="mt-3.5">
        {!total ? (
          <div className="rounded-xl border border-dashed border-slate-200 p-6 text-center text-xs text-slate-400">
            {empty}
          </div>
        ) : variant === "list" ? (
          <div className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200/80">
            {children}
          </div>
        ) : (
          children
        )}
      </div>
    </section>
  );
}

function PickRow({
  checked,
  label,
  badge,
  onChange,
}: {
  checked: boolean;
  label: string;
  badge: string;
  onChange: () => void;
}) {
  return (
    <label
      className={`flex cursor-pointer items-center justify-between gap-3 px-4 py-3 transition ${
        checked ? "bg-blue-50/60 text-blue-900 font-semibold" : "bg-white hover:bg-slate-50/80 text-slate-800"
      }`}
    >
      <div className="flex items-center gap-3 min-w-0">
        <input
          type="checkbox"
          className="h-4 w-4 rounded-md border-slate-300 text-blue-600 focus:ring-blue-500 cursor-pointer transition"
          checked={checked}
          onChange={onChange}
        />
        <span className="text-sm font-semibold truncate">{label}</span>
      </div>
      <span className="rounded-md bg-slate-100 border border-slate-200/60 px-2 py-0.5 text-[11px] font-bold text-slate-500 tracking-wide uppercase shrink-0">
        {badge}
      </span>
    </label>
  );
}

export function ExamsPage() {
  const [searchParams] = useSearchParams();
  const queryYearId = searchParams.get("yearId");
  const queryTerm = searchParams.get("term");
  const querySectionId = searchParams.get("sectionId");

  const [placement, setPlacement] = useState<Placement[]>([]);
  const [exams, setExams] = useState<Exam[]>([]);
  const [allSubjects, setAllSubjects] = useState<SubjectOption[]>([]);
  const [allTeachers, setAllTeachers] = useState<TeacherOption[]>([]);
  const [yearId, setYearId] = useState("");
  const [term, setTerm] = useState("TERM_1");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [generalMax, setGeneralMax] = useState(100);
  const [passMark, setPassMark] = useState(50);
  const [createSectionIds, setCreateSectionIds] = useState<string[]>([]);
  const [sectionSubjectMap, setSectionSubjectMap] = useState<Record<string, string[]>>({});
  const [review, setReview] = useState<ReviewClass[]>([]);
  const [schoolType, setSchoolType] = useState<SchoolType>("SECONDARY_ONLY");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  // Modals & workflows
  const [selectedClassTab, setSelectedClassTab] = useState<string>("ALL");
  const [modalClassTab, setModalClassTab] = useState<string>("ALL");
  const [showAddSectionsModal, setShowAddSectionsModal] = useState(false);
  const [selectedNewSectionIds, setSelectedNewSectionIds] = useState<string[]>([]);
  const [showEditPeriodModal, setShowEditPeriodModal] = useState(false);
  const [subjectToRemove, setSubjectToRemove] = useState<ReviewSubject | null>(null);
  const [editingSubject, setEditingSubject] = useState<{
    classGroupId: string;
    classLabel: string;
    subjectId: string;
    subjectName: string;
    examDay: string;
    teacherId: string;
    maxMarks: number;
    termsScope: "BOTH_TERMS" | "TERM_1_ONLY" | "TERM_2_ONLY";
    isNew?: boolean;
  } | null>(null);

  async function load() {
    const [years, payload, subjects, teachers] = await Promise.all([
      api<Placement[]>("/api/v1/placement"),
      api<{ schoolType: SchoolType; exams: Exam[] }>("/api/v1/exams"),
      api<SubjectOption[]>("/api/v1/subjects"),
      api<any[]>("/api/v1/teachers"),
    ]);
    setPlacement(years);
    setSchoolType(payload.schoolType);
    setExams(payload.exams);
    setAllSubjects(subjects);
    setAllTeachers(
      teachers.map((t) => ({
        id: t.id,
        name: `${t.user?.firstName ?? ""} ${t.user?.lastName ?? ""}`.trim() || t.publicId || "Teacher",
      }))
    );
    const initialYear = queryYearId || years.find((year) => year.isCurrent)?.id || years[0]?.id || "";
    setYearId((current) => current || initialYear);
    if (queryTerm === "TERM_2" || queryTerm === "TERM_1") {
      setTerm(queryTerm);
    }
  }

  useEffect(() => {
    load().catch((caught: unknown) => setError(caught instanceof Error ? caught.message : "Could not load exams."));
  }, []);

  const year = placement.find((item) => item.id === yearId);
  const exam = exams.find((item) => item.academicYearId === yearId && item.term === term);

  useEffect(() => {
    if (!exam) {
      setStartDate("");
      setEndDate("");
      setGeneralMax(100);
      setPassMark(50);
      setReview([]);
      if (year?.classes) {
        setCreateSectionIds(year.classes.flatMap((c) => c.sections.map((s) => s.id)));
      }
      return;
    }
    setStartDate(dateValue(exam.startDate));
    setEndDate(dateValue(exam.endDate));
    setGeneralMax(exam.generalMax);
    setPassMark(exam.passMark && exam.passMark > 0 ? exam.passMark : Math.round(exam.generalMax / 2));

    api<{ classes: ReviewClass[] }>(`/api/v1/exams/${exam.id}/review`)
      .then((data) => {
        setReview(data.classes);
      })
      .catch((caught: unknown) => setError(caught instanceof Error ? caught.message : "Could not load exam details."));
  }, [exam?.id, exam?.startDate, exam?.endDate, exam?.generalMax, exam?.passMark, yearId, term]);

  // All sections belonging to the current year
  const allYearSections = (year?.classes ?? []).flatMap((c) =>
    c.sections.map((s) => ({ ...s, classLabel: c.label, classGroupId: c.id }))
  );
  const scheduledSectionIdSet = new Set(exam?.sectionIds ?? []);
  const unassignedSections = allYearSections.filter((s) => !scheduledSectionIdSet.has(s.id));

  async function handleAddSections(sectionIds: string[]) {
    if (!exam || !sectionIds.length) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const res = await api<{ ok: boolean; addedCount: number }>(`/api/v1/exams/${exam.id}/sections`, {
        method: "POST",
        body: JSON.stringify({ sectionIds }),
      });
      setMessage(`Successfully scheduled ${res.addedCount} section(s) into ${termLabel(term)} examination! Prior results are preserved.`);
      setShowAddSectionsModal(false);
      setSelectedNewSectionIds([]);
      await load();
      const updatedReview = await api<{ classes: ReviewClass[] }>(`/api/v1/exams/${exam.id}/review`);
      setReview(updatedReview.classes);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Failed to add section(s) to exam.");
    } finally {
      setBusy(false);
    }
  }

  async function handleRemoveSection(sectionId: string, sectionName: string) {
    if (!exam) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await api(`/api/v1/exams/${exam.id}/sections/${sectionId}`, { method: "DELETE" });
      setMessage(`Section ${sectionName} removed from ${termLabel(term)} exam.`);
      await load();
      const updatedReview = await api<{ classes: ReviewClass[] }>(`/api/v1/exams/${exam.id}/review`);
      setReview(updatedReview.classes);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not remove section from exam.");
    } finally {
      setBusy(false);
    }
  }

  async function handleSavePeriod(e: React.FormEvent) {
    e.preventDefault();
    if (!exam) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await api(`/api/v1/exams/${exam.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          startDate,
          endDate,
          generalMax,
          passMark,
          sectionIds: exam.sectionIds,
          subjects: exam.subjects.filter((s) => s.status !== "REMOVED").map((s) => ({
            classGroupId: s.classGroupId,
            subjectId: s.subjectId,
            examDay: s.examDay || undefined,
          })),
        }),
      });
      setMessage("Exam period and scoring limits updated successfully.");
      setShowEditPeriodModal(false);
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not update exam period.");
    } finally {
      setBusy(false);
    }
  }

  async function handleCreateExam(e: React.FormEvent) {
    e.preventDefault();
    if (!createSectionIds.length) {
      setError("Please select at least one section for this examination.");
      return;
    }
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const selectedClasses = (year?.classes ?? []).filter((c) =>
        c.sections.some((s) => createSectionIds.includes(s.id))
      );
      const subjects: Array<{ classGroupId: string; subjectId: string; examDay?: string }> = [];
      const added = new Set<string>();

      for (const classGroup of selectedClasses) {
        for (const sec of classGroup.sections) {
          if (!createSectionIds.includes(sec.id)) continue;
          const available = subjectsOn(classGroup, sec);
          const chosenIds = sectionSubjectMap[sec.id] ?? available.map((s) => s.id);
          for (const sId of chosenIds) {
            const key = `${classGroup.id}|${sId}`;
            if (!added.has(key)) {
              added.add(key);
              subjects.push({
                classGroupId: classGroup.id,
                subjectId: sId,
                examDay: startDate || undefined,
              });
            }
          }
        }
      }

      if (subjects.length === 0) {
        setError("Please select at least one subject for the participating sections.");
        setBusy(false);
        return;
      }

      await api("/api/v1/exams", {
        method: "POST",
        body: JSON.stringify({
          academicYearId: yearId,
          term,
          startDate,
          endDate,
          generalMax,
          passMark,
          sectionIds: createSectionIds,
          subjects,
        }),
      });
      setMessage(`Successfully scheduled ${termLabel(term)} examination! You can now view sections and assign instructors.`);
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not create examination.");
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveEditingSubject(e: React.FormEvent) {
    e.preventDefault();
    if (!exam || !editingSubject) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      if (editingSubject.isNew) {
        await api(`/api/v1/exams/${exam.id}/subjects`, {
          method: "POST",
          body: JSON.stringify({
            classGroupId: editingSubject.classGroupId,
            subjectId: editingSubject.subjectId,
            examDay: editingSubject.examDay || undefined,
            teacherId: editingSubject.teacherId || undefined,
            maxMarks: editingSubject.maxMarks,
            minMarks: Math.round(editingSubject.maxMarks / 2),
            termsScope: editingSubject.termsScope,
          }),
        });
        setMessage(`Subject "${editingSubject.subjectName}" added to examination.`);
      } else {
        await api(`/api/v1/exams/${exam.id}/subjects/${editingSubject.subjectId}`, {
          method: "PATCH",
          body: JSON.stringify({
            classGroupId: editingSubject.classGroupId,
            examDay: editingSubject.examDay || null,
            teacherId: editingSubject.teacherId || null,
            maxMarks: editingSubject.maxMarks,
            termsScope: editingSubject.termsScope,
          }),
        });
        setMessage(`Exam details for "${editingSubject.subjectName}" updated.`);
      }
      setEditingSubject(null);
      await load();
      const reviewData = await api<{ classes: ReviewClass[] }>(`/api/v1/exams/${exam.id}/review`);
      setReview(reviewData.classes);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Failed to save subject settings.");
    } finally {
      setBusy(false);
    }
  }

  async function toggleSubjectStatus(subject: ReviewSubject) {
    if (!exam) return;
    setError("");
    setMessage("");
    try {
      const isRemoved = subject.status === "REMOVED";
      const action = isRemoved ? "restore" : "remove";
      await api(`/api/v1/exams/${exam.id}/subjects/${subject.subjectId}/${action}`, { method: "POST" });
      setMessage(isRemoved ? `Subject "${subject.name}" restored.` : `Subject "${subject.name}" removed from calculations.`);
      await load();
      const reviewData = await api<{ classes: ReviewClass[] }>(`/api/v1/exams/${exam.id}/review`);
      setReview(reviewData.classes);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not update subject status.");
    }
  }

  return (
    <div className="max-w-7xl mx-auto space-y-6">
      {/* 1. TOP HEADER & TERM SWITCHER BAR */}
      <div className="rounded-2xl border border-slate-200/90 bg-white p-4 sm:p-5 shadow-xs">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-md bg-blue-50 px-2 py-0.5 text-[11px] font-bold text-blue-700 border border-blue-200/60 uppercase tracking-wide">
                <Award className="h-3.5 w-3.5" /> Examination Hub
              </span>
              {exam ? (
                <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 px-2 py-0.5 text-[11px] font-bold text-emerald-700 border border-emerald-200">
                  <CheckCircle2 className="h-3 w-3" /> Scheduled
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 rounded-md bg-amber-50 px-2 py-0.5 text-[11px] font-bold text-amber-700 border border-amber-200">
                  <Clock className="h-3 w-3" /> Needs Setup
                </span>
              )}
            </div>
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900">
              Examinations & Assessments
            </h1>
            <p className="text-xs text-slate-500">
              Schedule term examination windows, manage participating sections safely, and assign instructors.
            </p>
          </div>

          {/* Quick Academic Year & Term Segmented Bar */}
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="min-w-[170px]">
              <select
                className={`${field} w-full text-xs font-semibold py-2`}
                value={yearId}
                onChange={(e) => setYearId(e.target.value)}
              >
                {placement.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name} {item.isCurrent ? "· Current" : ""}
                  </option>
                ))}
              </select>
            </div>

            {/* Segmented Term Switcher */}
            <div className="inline-flex rounded-xl border border-slate-200 bg-slate-100 p-1 text-xs font-bold">
              <button
                type="button"
                onClick={() => setTerm("TERM_1")}
                className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition cursor-pointer ${
                  term === "TERM_1"
                    ? "bg-white text-blue-700 shadow-2xs font-extrabold"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <span>Term 1</span>
                {exams.some((e) => e.academicYearId === yearId && e.term === "TERM_1") && (
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                )}
              </button>
              <button
                type="button"
                onClick={() => setTerm("TERM_2")}
                className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition cursor-pointer ${
                  term === "TERM_2"
                    ? "bg-white text-blue-700 shadow-2xs font-extrabold"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <span>Term 2</span>
                {exams.some((e) => e.academicYearId === yearId && e.term === "TERM_2") && (
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                )}
              </button>
            </div>

            {exam && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedNewSectionIds([]);
                    setModalClassTab("ALL");
                    setShowAddSectionsModal(true);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-bold text-white shadow-2xs hover:bg-blue-500 transition cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Schedule Sections</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowEditPeriodModal(true)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 transition shadow-2xs cursor-pointer"
                  title="Edit Exam Dates and Scoring Standards"
                >
                  <Settings className="h-3.5 w-3.5 text-slate-500" />
                  <span>Period & Rules</span>
                </button>
                <Link
                  to={`/school/results?yearId=${yearId}&term=${term}`}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-3 py-2 text-xs font-bold text-blue-700 hover:bg-blue-100 transition shadow-2xs"
                >
                  <FileText className="h-3.5 w-3.5" />
                  <span>Results Board →</span>
                </Link>
              </div>
            )}
          </div>
        </div>
      </div>

      {message ? (
        <div className="flex items-center gap-2 rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-3 text-xs font-semibold text-emerald-800 animate-in fade-in">
          <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
          <span>{message}</span>
        </div>
      ) : null}

      {error ? (
        <div className="flex items-center gap-2 rounded-xl bg-rose-50 border border-rose-200 px-4 py-3 text-xs font-semibold text-rose-700 animate-in fade-in">
          <AlertCircle className="h-4 w-4 text-rose-600 shrink-0" />
          <span>{error}</span>
        </div>
      ) : null}

      {/* 2. IF EXAM EXISTS: MODERN EXAM HUB */}
      {exam ? (
        <section className="space-y-6">
          {/* Exam Summary Metrics Card */}
          <div className="rounded-2xl border border-slate-200/90 bg-white p-4 sm:p-5 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3.5">
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Official Exam Record</span>
                <h2 className="text-base sm:text-lg font-bold text-slate-900">
                  {year?.name} · {termLabel(term)} Examination Window
                </h2>
              </div>
              <div className="flex items-center gap-2">
                <span className="rounded-full bg-blue-50 border border-blue-200 px-2.5 py-0.5 text-[11px] font-bold text-blue-700">
                  {exam.sectionIds.length} Sections Participating
                </span>
                <span className="rounded-full bg-slate-100 border border-slate-200 px-2.5 py-0.5 text-[11px] font-bold text-slate-700">
                  {exam.classes.length} Classes
                </span>
              </div>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                  <Calendar className="h-3.5 w-3.5 text-blue-600" /> Examination Window
                </span>
                <p className="mt-1.5 text-xs font-black text-slate-900 truncate">
                  {prettyDate(exam.startDate)}
                </p>
                <p className="text-[10px] text-slate-400 font-medium truncate">Until {prettyDate(exam.endDate)}</p>
              </div>

              <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                  <Award className="h-3.5 w-3.5 text-purple-600" /> Scoring Standard
                </span>
                <div className="mt-1.5 flex items-baseline gap-1.5">
                  <span className="text-xs font-black text-slate-900">{exam.generalMax} Marks</span>
                  <span className="text-[10px] text-slate-400">Max</span>
                </div>
                <p className="text-[10px] text-slate-400 font-medium">
                  Pass Mark: <span className="font-bold text-slate-700">{exam.passMark || 50}</span>
                </p>
              </div>

              <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                  <Layers className="h-3.5 w-3.5 text-emerald-600" /> Scheduled Cohort
                </span>
                <p className="mt-1.5 text-xs font-black text-slate-900">
                  {exam.sectionIds.length} of {allYearSections.length} Sections
                </p>
                <p className="text-[10px] text-slate-400 font-medium">
                  {unassignedSections.length ? `${unassignedSections.length} pending schedule` : "All sections scheduled"}
                </p>
              </div>

              <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                  <BookOpen className="h-3.5 w-3.5 text-amber-600" /> Exam Curriculum
                </span>
                <p className="mt-1.5 text-xs font-black text-slate-900">
                  {exam.subjects.filter((s: any) => s.status !== "REMOVED").length} Active Subjects
                </p>
                <p className="text-[10px] text-slate-400 font-medium">Evaluated for results</p>
              </div>
            </div>
          </div>

          {/* 3. SECTION-BY-SECTION SCHEDULING MATRIX (Addresses User Request Directly) */}
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base sm:text-lg font-bold text-slate-900 flex items-center gap-2">
                  <Layers className="h-4 w-4 text-blue-600" /> Section Participation & Scheduling Matrix
                </h2>
                <p className="text-xs text-slate-500">
                  Conduct exams section by section. Add or schedule new sections anytime without losing existing results.
                </p>
              </div>
              {unassignedSections.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedNewSectionIds(unassignedSections.map((s) => s.id));
                    setShowAddSectionsModal(true);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-bold text-blue-700 hover:bg-blue-100 transition shadow-2xs cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Schedule All Remaining Sections ({unassignedSections.length})</span>
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4.5">
              {(year?.classes ?? []).map((classGroup) => {
                const classSections = classGroup.sections;
                const scheduledInClass = classSections.filter((s) => scheduledSectionIdSet.has(s.id));
                const unscheduledInClass = classSections.filter((s) => !scheduledSectionIdSet.has(s.id));
                const isAllClassScheduled = scheduledInClass.length === classSections.length && classSections.length > 0;

                return (
                  <div
                    key={classGroup.id}
                    className="rounded-2xl border border-slate-200/90 bg-white p-4 sm:p-5 shadow-xs space-y-3.5 flex flex-col justify-between"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                      <div className="flex items-center gap-2.5">
                        <span className="grid h-7 w-7 place-items-center rounded-lg bg-blue-50 text-blue-700 text-xs font-black border border-blue-200/60">
                          {classGroup.level.slice(0, 2)}
                        </span>
                        <div>
                          <div className="flex items-center gap-2">
                            <h3 className="font-bold text-slate-900 text-sm sm:text-base">{classGroup.label}</h3>
                            <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                              isAllClassScheduled
                                ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                                : scheduledInClass.length > 0
                                ? "bg-blue-50 text-blue-700 border border-blue-200"
                                : "bg-slate-100 text-slate-600 border border-slate-200"
                            }`}>
                              {scheduledInClass.length} of {classSections.length} in Exam
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-400 mt-0.5">
                            {classGroup.subjects.length} Curriculum Subjects
                          </p>
                        </div>
                      </div>

                      {unscheduledInClass.length > 0 && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleAddSections(unscheduledInClass.map((s) => s.id))}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1 text-xs font-bold text-blue-700 hover:bg-blue-100 transition shadow-2xs cursor-pointer"
                        >
                          <Plus className="h-3 w-3" />
                          <span>Schedule {classGroup.label} ({unscheduledInClass.length})</span>
                        </button>
                      )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {classSections.map((section) => {
                        const isScheduled = scheduledSectionIdSet.has(section.id);
                        return (
                          <div
                            key={section.id}
                            className={`rounded-xl border p-3.5 transition flex flex-col justify-between gap-3 ${
                              isScheduled
                                ? "border-emerald-200 bg-gradient-to-br from-white to-emerald-50/20 shadow-2xs"
                                : "border-dashed border-slate-300 bg-slate-50/60 hover:bg-white hover:border-blue-400"
                            }`}
                          >
                            <div>
                              <div className="flex items-center justify-between gap-2">
                                <h4 className="font-bold text-slate-900 text-sm">
                                  Section {section.name}
                                </h4>
                                {isScheduled ? (
                                  <span className="inline-flex items-center gap-1 rounded-md bg-emerald-100 text-emerald-800 px-2 py-0.5 text-[10px] font-bold">
                                    <CheckCircle2 className="h-3 w-3" /> Scheduled
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-1 rounded-md bg-slate-200/80 text-slate-600 px-2 py-0.5 text-[10px] font-semibold">
                                    Not in Exam
                                  </span>
                                )}
                              </div>
                              <p className="text-[11px] text-slate-500 mt-1">
                                {isScheduled
                                  ? "Active in this term exam. Student results and marks are protected."
                                  : "Omitted from this examination. Can be scheduled anytime."}
                              </p>
                            </div>

                            <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100 text-[11px]">
                              <span className="font-semibold text-slate-500">
                                {section.studentsCount ?? 0} students · {section.subjects?.length ?? classGroup.subjects.length} subjects
                              </span>

                              {isScheduled ? (
                                <Link
                                  to={`/school/results?yearId=${yearId}&classGroupId=${classGroup.id}&sectionId=${section.id}`}
                                  className="inline-flex items-center gap-1 rounded-lg bg-blue-50 border border-blue-200 px-2.5 py-1 text-xs font-bold text-blue-700 hover:bg-blue-100 transition shadow-2xs"
                                >
                                  <span>Marks Matrix</span>
                                  <ArrowRight className="h-3 w-3" />
                                </Link>
                              ) : (
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => handleAddSections([section.id])}
                                  className="inline-flex items-center gap-1 rounded-lg bg-blue-600 px-2.5 py-1 text-xs font-bold text-white hover:bg-blue-500 disabled:opacity-50 transition shadow-2xs cursor-pointer"
                                >
                                  <Plus className="h-3 w-3" />
                                  <span>Schedule Section</span>
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* 4. SUBJECT ROSTER & EXAMINATION TIMETABLE */}
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base sm:text-lg font-bold text-slate-900 flex items-center gap-2">
                  <BookOpen className="h-4 w-4 text-purple-600" /> Subject Schedules & Faculty Assignments
                </h2>
                <p className="text-xs text-slate-500">
                  Assign examination days, target terms, and teachers who will enter student marks.
                </p>
              </div>
            </div>

            {(review.length ? review : exam.classes.map((item) => ({ id: item.id, label: item.label, sections: [] as any[], subjects: [] as ReviewSubject[] }))).map((item) => {
              const missingSubjects = allSubjects.filter(
                (s) => !item.subjects.some((sub) => sub.subjectId === s.id && sub.status !== "REMOVED")
              );

              return (
                <article key={item.id} className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-xs">
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-4 py-3 bg-slate-50/50">
                    <div>
                      <div className="flex items-center gap-2">
                        <h4 className="font-bold text-slate-950 text-sm sm:text-base">{item.label}</h4>
                        <span className="rounded-md bg-blue-50 border border-blue-200/60 px-2 py-0.5 text-[11px] font-bold text-blue-700">
                          {item.subjects.filter((s) => s.status !== "REMOVED").length} Active Subjects
                        </span>
                      </div>
                      <p className="text-xs font-medium text-slate-500 mt-0.5">
                        {item.sections.length
                          ? item.sections
                              .map((sec: any) => {
                                const name = typeof sec === "object" && sec ? sec.name : String(sec);
                                return name.startsWith("Section") ? name : `Section ${name}`;
                              })
                              .join(" · ")
                          : "Scheduled sections"}
                      </p>
                    </div>

                    {missingSubjects.length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingSubject({
                            classGroupId: item.id,
                            classLabel: item.label,
                            subjectId: missingSubjects[0].id,
                            subjectName: missingSubjects[0].name,
                            examDay: startDate || "",
                            teacherId: "",
                            maxMarks: exam.generalMax || 100,
                            termsScope: "BOTH_TERMS",
                            isNew: true,
                          });
                        }}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-bold text-blue-700 hover:bg-blue-100 shadow-2xs transition cursor-pointer"
                      >
                        <Plus className="h-3.5 w-3.5" /> + Add Subject to Exam
                      </button>
                    )}
                  </div>

                  {item.subjects.length ? (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-sm">
                        <thead className="bg-slate-50/80 text-[11px] uppercase tracking-wider text-slate-500 border-b border-slate-100">
                          <tr>
                            <th className="px-4 py-2.5">Subject</th>
                            <th className="px-4 py-2.5">Term Assignment</th>
                            <th className="px-4 py-2.5">Status</th>
                            <th className="px-4 py-2.5">Teacher</th>
                            <th className="px-4 py-2.5">Exam Day</th>
                            <th className="px-4 py-2.5">Maximum</th>
                            <th className="px-4 py-2.5 text-right">Actions</th>
                          </tr>
                        </thead>
                        <tbody>
                          {item.subjects.map((subject) => {
                            const isRemoved = subject.status === "REMOVED";
                            const isT1Only = subject.termsScope === "TERM_1_ONLY" || (subject.inTerm1 && !subject.inTerm2);
                            const isT2Only = subject.termsScope === "TERM_2_ONLY" || (!subject.inTerm1 && subject.inTerm2);

                            return (
                              <tr key={subject.id} className={`border-t border-slate-100 ${isRemoved ? "bg-slate-50/60 opacity-75" : "hover:bg-slate-50/40"}`}>
                                <td className="px-4 py-2.5 font-bold text-slate-900 capitalize">{subject.name}</td>
                                <td className="px-4 py-2.5">
                                  {isT1Only ? (
                                    <span className="inline-flex items-center gap-1 rounded-full bg-sky-50 border border-sky-200 px-2 py-0.5 text-[11px] font-bold text-sky-700">
                                      📘 Term 1 Only
                                    </span>
                                  ) : isT2Only ? (
                                    <span className="inline-flex items-center gap-1 rounded-full bg-purple-50 border border-purple-200 px-2 py-0.5 text-[11px] font-bold text-purple-700">
                                      📗 Term 2 Only
                                    </span>
                                  ) : (
                                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[11px] font-bold text-emerald-700">
                                      🌟 Both Terms (T1 & T2)
                                    </span>
                                  )}
                                </td>
                                <td className="px-4 py-2.5">
                                  <span className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-bold ${isRemoved ? "bg-amber-100 text-amber-900 border border-amber-200" : "bg-emerald-100 text-emerald-900 border border-emerald-200"}`}>
                                    {isRemoved ? "Removed" : "Active"}
                                  </span>
                                </td>
                                <td className="px-4 py-2.5 text-xs">
                                  {subject.teacher ? (
                                    <span className="font-semibold text-slate-800">{subject.teacher}</span>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setEditingSubject({
                                          classGroupId: item.id,
                                          classLabel: item.label,
                                          subjectId: subject.subjectId,
                                          subjectName: subject.name,
                                          examDay: dateValue(subject.examDay) || startDate || "",
                                          teacherId: subject.teacherId || "",
                                          maxMarks: subject.maxMarks || 100,
                                          termsScope: subject.termsScope || (isT1Only ? "TERM_1_ONLY" : isT2Only ? "TERM_2_ONLY" : "BOTH_TERMS"),
                                          isNew: false,
                                        });
                                      }}
                                      className="inline-flex items-center gap-1 rounded-md bg-amber-50 border border-amber-200/80 px-2 py-0.5 text-[11px] font-bold text-amber-700 hover:bg-amber-100 cursor-pointer"
                                    >
                                      + Assign Teacher
                                    </button>
                                  )}
                                </td>
                                <td className="px-4 py-2.5 text-xs font-mono">
                                  {subject.examDay ? (
                                    <span className="font-semibold text-slate-800">{prettyDate(subject.examDay)}</span>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setEditingSubject({
                                          classGroupId: item.id,
                                          classLabel: item.label,
                                          subjectId: subject.subjectId,
                                          subjectName: subject.name,
                                          examDay: startDate || "",
                                          teacherId: subject.teacherId || "",
                                          maxMarks: subject.maxMarks || 100,
                                          termsScope: subject.termsScope || (isT1Only ? "TERM_1_ONLY" : isT2Only ? "TERM_2_ONLY" : "BOTH_TERMS"),
                                          isNew: false,
                                        });
                                      }}
                                      className="inline-flex items-center gap-1 rounded-md bg-purple-50 border border-purple-200/80 px-2 py-0.5 text-[11px] font-bold text-purple-700 hover:bg-purple-100 cursor-pointer"
                                    >
                                      + Set Date
                                    </button>
                                  )}
                                </td>
                                <td className="px-4 py-2.5 text-xs font-bold text-slate-800">{subject.maxMarks}</td>
                                <td className="px-4 py-2.5 text-right">
                                  <div className="flex items-center justify-end gap-1.5">
                                    {!isRemoved && (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setEditingSubject({
                                            classGroupId: item.id,
                                            classLabel: item.label,
                                            subjectId: subject.subjectId,
                                            subjectName: subject.name,
                                            examDay: dateValue(subject.examDay) || startDate || "",
                                            teacherId: subject.teacherId || "",
                                            maxMarks: subject.maxMarks || 100,
                                            termsScope: subject.termsScope || (isT1Only ? "TERM_1_ONLY" : isT2Only ? "TERM_2_ONLY" : "BOTH_TERMS"),
                                            isNew: false,
                                          });
                                        }}
                                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200/90 bg-white px-2.5 py-1 text-xs font-bold text-slate-700 hover:bg-slate-50 transition shadow-2xs cursor-pointer"
                                        title="Edit Date, Teacher, or Maximum Marks"
                                      >
                                        <Pencil className="h-3 w-3 text-slate-500" /> Edit
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      onClick={() => {
                                        if (isRemoved) {
                                          void toggleSubjectStatus(subject);
                                        } else {
                                          setSubjectToRemove(subject);
                                        }
                                      }}
                                      className={`rounded-lg px-2.5 py-1 text-xs font-bold transition shadow-2xs cursor-pointer ${
                                        isRemoved
                                          ? "bg-emerald-50 text-emerald-700 hover:bg-emerald-100 border border-emerald-200"
                                          : "bg-rose-50 text-rose-700 hover:bg-rose-100 border border-rose-200"
                                      }`}
                                    >
                                      {isRemoved ? "Restore" : "Remove"}
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <p className="px-5 py-4 text-sm text-slate-500">No subjects scheduled for this class yet.</p>
                  )}
                </article>
              );
            })}
          </div>
        </section>
      ) : (
        /* 5. IF NO EXAM EXISTS YET: MODERN, INTUITIVE EXAM SCHEDULER */
        <form onSubmit={handleCreateExam} className="rounded-2xl border border-slate-200/90 bg-white p-5 sm:p-6 shadow-xs space-y-6">
          <div className="border-b border-slate-100 pb-4">
            <span className="inline-flex items-center gap-1 rounded-md bg-blue-50 px-2 py-0.5 text-[11px] font-bold text-blue-700 border border-blue-200/60 uppercase">
              ✨ Schedule New Examination
            </span>
            <h2 className="mt-1 text-lg sm:text-xl font-bold text-slate-900">
              Schedule {termLabel(term)} Examination · {year?.name}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Select examination window dates, passing standard, and check which sections will participate.
            </p>
          </div>

          {/* Section 1: Dates & Standards */}
          <div className="rounded-xl border border-slate-200/80 bg-slate-50/50 p-4 space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
              <Calendar className="h-4 w-4 text-blue-600" /> 1. Examination Period & Grading Standard
            </h3>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <label className="text-xs font-semibold text-slate-700">
                Start Date
                <span className="relative mt-1 block">
                  <Calendar className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                  <input
                    className={`${field} w-full pl-9 text-xs`}
                    type="date"
                    required
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                  />
                </span>
              </label>

              <label className="text-xs font-semibold text-slate-700">
                End Date
                <span className="relative mt-1 block">
                  <Calendar className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                  <input
                    className={`${field} w-full pl-9 text-xs`}
                    type="date"
                    required
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                  />
                </span>
              </label>

              <label className="text-xs font-semibold text-slate-700">
                Maximum Marks
                <select
                  className={`${field} mt-1 w-full text-xs font-semibold`}
                  value={generalMax}
                  onChange={(e) => {
                    const next = Number(e.target.value);
                    setGeneralMax(next);
                    setPassMark((current) => (current > next ? Math.round(next / 2) : current));
                  }}
                >
                  <option value={100}>100 Marks</option>
                  <option value={50}>50 Marks</option>
                </select>
              </label>

              <label className="text-xs font-semibold text-slate-700">
                Pass Mark
                <input
                  className={`${field} mt-1 w-full text-xs font-semibold`}
                  type="number"
                  min={0}
                  max={generalMax}
                  required
                  value={passMark}
                  onChange={(e) => setPassMark(Number(e.target.value))}
                />
              </label>
            </div>
          </div>

          {/* Section 2: Choose Participating Sections by Class */}
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <Layers className="h-4 w-4 text-blue-600" />
                  <span>2. Select Participating Classes & Sections</span>
                  <span className="rounded-full bg-blue-50 border border-blue-200 px-2.5 py-0.5 text-xs font-bold text-blue-700">
                    {createSectionIds.length} of {allYearSections.length} Sections Selected
                  </span>
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Select which classes and sections will participate in this examination. You can customize subjects for each section below.
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setCreateSectionIds(allYearSections.map((s) => s.id))}
                  className="rounded-xl border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-bold text-blue-700 hover:bg-blue-100 transition shadow-2xs cursor-pointer"
                >
                  Select All ({allYearSections.length})
                </button>
                <button
                  type="button"
                  onClick={() => setCreateSectionIds([])}
                  className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-600 hover:bg-slate-50 transition shadow-2xs cursor-pointer"
                >
                  Clear All
                </button>
              </div>
            </div>

            {/* Class Navigation Pills / Filter Bar */}
            <div className="flex flex-wrap items-center gap-1.5 p-1.5 rounded-xl bg-slate-100/80 border border-slate-200/70">
              <button
                type="button"
                onClick={() => setSelectedClassTab("ALL")}
                className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition cursor-pointer ${
                  selectedClassTab === "ALL"
                    ? "bg-white text-blue-700 shadow-2xs font-extrabold"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <span>All Classes</span>
                <span className="rounded-full bg-blue-100/70 px-1.5 py-0.2 text-[10px] font-black text-blue-800">
                  {createSectionIds.length}/{allYearSections.length}
                </span>
              </button>

              {(year?.classes ?? []).map((c) => {
                const secIds = c.sections.map((s) => s.id);
                const selectedCount = secIds.filter((id) => createSectionIds.includes(id)).length;
                const isAllSelected = selectedCount === secIds.length && secIds.length > 0;
                const isNoneSelected = selectedCount === 0;

                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setSelectedClassTab(c.id)}
                    className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition cursor-pointer ${
                      selectedClassTab === c.id
                        ? "bg-white text-blue-700 shadow-2xs font-extrabold"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    <span>{c.label}</span>
                    <span
                      className={`rounded-full px-1.5 py-0.2 text-[10px] font-black ${
                        isAllSelected
                          ? "bg-emerald-100 text-emerald-800"
                          : !isNoneSelected
                          ? "bg-blue-100 text-blue-800"
                          : "bg-slate-200 text-slate-600"
                      }`}
                    >
                      {selectedCount}/{secIds.length}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Reassurance Info Callout */}
            <div className="flex items-center gap-2.5 rounded-xl border border-blue-200/80 bg-blue-50/60 p-3 text-xs text-blue-900 shadow-2xs">
              <ShieldCheck className="h-4 w-4 text-blue-600 shrink-0" />
              <p className="text-blue-800 text-[11px] sm:text-xs font-medium">
                Tip: Sections or subjects omitted now can be scheduled later at any time without losing results.
              </p>
            </div>

            {/* Display Classes & Section Selection Cards */}
            <div className="space-y-3.5">
              {(year?.classes ?? [])
                .filter((c) => selectedClassTab === "ALL" || selectedClassTab === c.id)
                .map((c) => {
                  const secIds = c.sections.map((s) => s.id);
                  const selectedInClass = secIds.filter((id) => createSectionIds.includes(id));
                  const isAllSelected = selectedInClass.length === secIds.length && secIds.length > 0;

                  return (
                    <div
                      key={c.id}
                      className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs space-y-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
                        <div className="flex items-center gap-2">
                          <span className="grid h-6 w-6 place-items-center rounded-lg bg-blue-50 text-blue-600 text-xs font-black">
                            {c.level.slice(0, 2)}
                          </span>
                          <h4 className="font-bold text-slate-900 text-sm">{c.label}</h4>
                          <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                            isAllSelected
                              ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                              : selectedInClass.length > 0
                              ? "bg-blue-50 text-blue-700 border border-blue-200"
                              : "bg-slate-100 text-slate-600 border border-slate-200"
                          }`}>
                            {selectedInClass.length} of {c.sections.length} Sections Selected
                          </span>
                        </div>

                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              if (isAllSelected) {
                                setCreateSectionIds((prev) => prev.filter((id) => !secIds.includes(id)));
                              } else {
                                setCreateSectionIds((prev) => [...new Set([...prev, ...secIds])]);
                              }
                            }}
                            className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-bold text-blue-600 hover:bg-blue-50 transition cursor-pointer"
                          >
                            <span>{isAllSelected ? "Clear" : "Select All"} {c.label}</span>
                          </button>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                        {c.sections.map((sec) => {
                          const isChecked = createSectionIds.includes(sec.id);
                          const availableSubjects = subjectsOn(c, sec);
                          const chosenSubjIds = sectionSubjectMap[sec.id] ?? availableSubjects.map((s) => s.id);

                          return (
                            <div
                              key={sec.id}
                              onClick={() => {
                                setCreateSectionIds((prev) =>
                                  isChecked ? prev.filter((id) => id !== sec.id) : [...prev, sec.id]
                                );
                              }}
                              className={`relative rounded-xl border p-3.5 cursor-pointer transition select-none flex flex-col justify-between gap-2.5 ${
                                isChecked
                                  ? "border-blue-500 bg-blue-50/40 shadow-2xs ring-1 ring-blue-500/20"
                                  : "border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/50"
                              }`}
                            >
                              <div className="flex items-start justify-between gap-2">
                                <div className="flex items-center gap-2.5">
                                  <input
                                    type="checkbox"
                                    checked={isChecked}
                                    readOnly
                                    className="h-4 w-4 rounded text-blue-600 focus:ring-blue-500 cursor-pointer pointer-events-none"
                                  />
                                  <div>
                                    <h5 className="font-bold text-slate-900 text-sm">
                                      Section {sec.name}
                                    </h5>
                                    <span className="text-[11px] font-medium text-slate-500">
                                      {c.label}
                                    </span>
                                  </div>
                                </div>

                                {isChecked ? (
                                  <span className="inline-flex items-center gap-1 rounded-md bg-blue-100 text-blue-800 px-2 py-0.5 text-[10px] font-bold">
                                    <CheckCircle2 className="h-3 w-3 text-blue-600" /> Selected
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 text-slate-500 px-2 py-0.5 text-[10px] font-medium">
                                    Omitted
                                  </span>
                                )}
                              </div>

                              <div className="flex items-center justify-between border-t border-slate-100/80 pt-2 text-[11px] text-slate-500">
                                <span className="flex items-center gap-1 font-semibold text-slate-600">
                                  <Users className="h-3 w-3 text-slate-400" />
                                  <span>{sec.studentsCount ?? 0} Students</span>
                                </span>
                                <span className="flex items-center gap-1 font-medium text-slate-500">
                                  <BookOpen className="h-3 w-3 text-slate-400" />
                                  <span>{isChecked ? `${chosenSubjIds.length}/` : ""}{availableSubjects.length} Subjects</span>
                                </span>
                              </div>

                              {/* Custom Subject Selection per Section */}
                              {isChecked && availableSubjects.length > 0 && (
                                <div
                                  className="mt-1 border-t border-blue-200/60 pt-2 space-y-1.5"
                                  onClick={(e) => e.stopPropagation()}
                                >
                                  <div className="flex items-center justify-between text-[11px]">
                                    <span className="font-bold text-slate-700">Subjects to Test:</span>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        const allIds = availableSubjects.map((s) => s.id);
                                        setSectionSubjectMap((prev) => ({
                                          ...prev,
                                          [sec.id]: chosenSubjIds.length === allIds.length ? [] : allIds,
                                        }));
                                      }}
                                      className="text-[10px] text-blue-600 hover:text-blue-800 font-bold"
                                    >
                                      {chosenSubjIds.length === availableSubjects.length ? "Clear" : "All"}
                                    </button>
                                  </div>
                                  <div className="flex flex-wrap gap-1">
                                    {availableSubjects.map((subj) => {
                                      const isSubjSelected = chosenSubjIds.includes(subj.id);
                                      return (
                                        <button
                                          key={subj.id}
                                          type="button"
                                          onClick={() => {
                                            setSectionSubjectMap((prev) => {
                                              const current = prev[sec.id] ?? availableSubjects.map((s) => s.id);
                                              const next = isSubjSelected
                                                ? current.filter((id) => id !== subj.id)
                                                : [...current, subj.id];
                                              return { ...prev, [sec.id]: next };
                                            });
                                          }}
                                          className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-semibold border transition cursor-pointer ${
                                            isSubjSelected
                                              ? "bg-blue-600 text-white border-blue-600 shadow-2xs"
                                              : "bg-white text-slate-600 border-slate-200 hover:border-slate-300"
                                          }`}
                                        >
                                          <span>{subj.name}</span>
                                          {isSubjSelected && <Check className="h-2.5 w-2.5" />}
                                        </button>
                                      );
                                    })}
                                  </div>
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
            </div>
          </div>

          {/* Section 3: Submit */}
          <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-100">
            <button
              type="submit"
              disabled={busy || !startDate || !endDate || !createSectionIds.length}
              className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-6 py-2.5 text-xs font-bold text-white hover:bg-blue-500 disabled:opacity-50 transition shadow-sm cursor-pointer"
            >
              <span>Schedule & Launch {termLabel(term)} Exam</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </form>
      )}

      {/* MODAL 1: ADD SECTIONS MODAL (Section-by-Section Workflow) */}
      {showAddSectionsModal && exam && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-xs p-4 animate-in fade-in">
          <div className="w-full max-w-2xl rounded-2xl bg-white p-5 sm:p-6 shadow-xl border border-slate-100 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                  <Layers className="h-4 w-4 text-blue-600" />
                  <span>Ku Dar Qaybo Kale (Schedule Sections into Exam)</span>
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Dooro qaybaha aad hadda ku darayso imtixaanka {termLabel(term)}. Buundooyinkii qaybihii hore 100% waa badbaado.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowAddSectionsModal(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {unassignedSections.length === 0 ? (
              <div className="rounded-xl border border-dashed border-emerald-200 bg-emerald-50/40 p-6 text-center text-xs font-semibold text-emerald-800 space-y-1">
                <CheckCircle2 className="h-6 w-6 text-emerald-600 mx-auto" />
                <p className="text-sm font-bold">Dhammaan Qaybaha Waa La Diyaariyey!</p>
                <p className="text-xs text-emerald-700 font-normal">All sections for this academic year are already scheduled in this exam.</p>
              </div>
            ) : (
              <div className="space-y-3.5 max-h-[60vh] overflow-y-auto pr-1">
                {/* Modal Class Filter Bar */}
                <div className="flex flex-wrap items-center gap-1.5 p-1 rounded-xl bg-slate-100/80 border border-slate-200/70">
                  <button
                    type="button"
                    onClick={() => setModalClassTab("ALL")}
                    className={`flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-bold transition cursor-pointer ${
                      modalClassTab === "ALL"
                        ? "bg-white text-blue-700 shadow-2xs font-extrabold"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    <span>Dhammaan Fasallada</span>
                    <span className="rounded-full bg-blue-100 px-1.5 py-0.2 text-[10px] font-black text-blue-800">
                      {selectedNewSectionIds.length}/{unassignedSections.length}
                    </span>
                  </button>

                  {Array.from(new Set(unassignedSections.map((s) => s.classLabel))).map((clsLabel) => {
                    const secsInClass = unassignedSections.filter((s) => s.classLabel === clsLabel);
                    const selectedCount = secsInClass.filter((s) => selectedNewSectionIds.includes(s.id)).length;
                    return (
                      <button
                        key={clsLabel}
                        type="button"
                        onClick={() => setModalClassTab(clsLabel)}
                        className={`flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-bold transition cursor-pointer ${
                          modalClassTab === clsLabel
                            ? "bg-white text-blue-700 shadow-2xs font-extrabold"
                            : "text-slate-600 hover:text-slate-900"
                        }`}
                      >
                        <span>{clsLabel}</span>
                        <span className="rounded-full bg-slate-200 px-1.5 py-0.2 text-[10px] font-bold text-slate-700">
                          {selectedCount}/{secsInClass.length}
                        </span>
                      </button>
                    );
                  })}
                </div>

                <div className="flex items-center justify-between px-1">
                  <span className="text-xs font-bold text-slate-700">
                    {selectedNewSectionIds.length} of {unassignedSections.length} Sections Selected
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setSelectedNewSectionIds(unassignedSections.map((s) => s.id))}
                      className="text-xs font-bold text-blue-600 hover:underline cursor-pointer"
                    >
                      Select All ({unassignedSections.length})
                    </button>
                    <span className="text-slate-300">·</span>
                    <button
                      type="button"
                      onClick={() => setSelectedNewSectionIds([])}
                      className="text-xs font-bold text-slate-500 hover:underline cursor-pointer"
                    >
                      Clear
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {unassignedSections
                    .filter((s) => modalClassTab === "ALL" || s.classLabel === modalClassTab)
                    .map((sec) => {
                      const isChecked = selectedNewSectionIds.includes(sec.id);
                      return (
                        <div
                          key={sec.id}
                          onClick={() => {
                            setSelectedNewSectionIds((prev) =>
                              isChecked ? prev.filter((id) => id !== sec.id) : [...prev, sec.id]
                            );
                          }}
                          className={`rounded-xl border p-3 cursor-pointer transition select-none flex flex-col justify-between gap-2 ${
                            isChecked
                              ? "border-blue-500 bg-blue-50/50 shadow-2xs ring-1 ring-blue-500/20"
                              : "border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/50"
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2.5">
                              <input
                                type="checkbox"
                                checked={isChecked}
                                readOnly
                                className="h-4 w-4 rounded text-blue-600 focus:ring-blue-500 cursor-pointer pointer-events-none"
                              />
                              <div>
                                <span className="text-xs font-bold block text-slate-900">
                                  {sec.classLabel} · Section {sec.name}
                                </span>
                                <span className="text-[10px] text-slate-500">
                                  {sec.studentsCount ?? 0} Students · Curriculum will be linked
                                </span>
                              </div>
                            </div>
                            <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-600 uppercase">
                              {sec.classLabel}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                </div>
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setShowAddSectionsModal(false)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busy || !selectedNewSectionIds.length}
                onClick={() => handleAddSections(selectedNewSectionIds)}
                className="rounded-xl bg-blue-600 px-4 py-2 text-xs font-bold text-white hover:bg-blue-500 disabled:opacity-50 shadow-sm cursor-pointer"
              >
                Ku Dar {selectedNewSectionIds.length} Section(s) Imtixaanka
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 2: EDIT PERIOD & RULES MODAL */}
      {showEditPeriodModal && exam && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-xs p-4 animate-in fade-in">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl border border-slate-100">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Edit Exam Period & Scoring Rules
                </h3>
                <p className="text-xs text-slate-500">
                  {year?.name} · {termLabel(term)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowEditPeriodModal(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSavePeriod} className="mt-4 space-y-3.5">
              <div>
                <label className="text-xs font-bold uppercase tracking-wider text-slate-600 block mb-1">
                  Start Date
                </label>
                <input
                  type="date"
                  required
                  className={`${field} w-full text-xs font-semibold`}
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                />
              </div>

              <div>
                <label className="text-xs font-bold uppercase tracking-wider text-slate-600 block mb-1">
                  End Date
                </label>
                <input
                  type="date"
                  required
                  className={`${field} w-full text-xs font-semibold`}
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-bold uppercase tracking-wider text-slate-600 block mb-1">
                    Maximum Marks
                  </label>
                  <select
                    className={`${field} w-full text-xs font-semibold`}
                    value={generalMax}
                    onChange={(e) => {
                      const next = Number(e.target.value);
                      setGeneralMax(next);
                      setPassMark((current) => (current > next ? Math.round(next / 2) : current));
                    }}
                  >
                    <option value={100}>100 Marks</option>
                    <option value={50}>50 Marks</option>
                  </select>
                </div>

                <div>
                  <label className="text-xs font-bold uppercase tracking-wider text-slate-600 block mb-1">
                    Pass Mark
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={generalMax}
                    required
                    className={`${field} w-full text-xs font-semibold`}
                    value={passMark}
                    onChange={(e) => setPassMark(Number(e.target.value))}
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-4 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowEditPeriodModal(false)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busy || !startDate || !endDate}
                  className="rounded-xl bg-blue-600 px-4 py-2 text-xs font-bold text-white hover:bg-blue-500 disabled:opacity-50 shadow-sm cursor-pointer"
                >
                  Save Rules
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 3: QUICK ADD / EDIT SUBJECT MODAL */}
      {editingSubject && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-xs p-4 animate-in fade-in">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl border border-slate-100">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  {editingSubject.isNew ? "Add Subject to Examination" : "Edit Subject Exam Details"}
                </h3>
                <p className="text-xs text-slate-500">
                  {editingSubject.classLabel} · {editingSubject.subjectName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingSubject(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveEditingSubject} className="mt-4 space-y-3.5">
              {editingSubject.isNew && (
                <div>
                  <label className="text-xs font-bold uppercase tracking-wider text-slate-600 block mb-1">
                    Select Subject
                  </label>
                  <select
                    className={`${field} w-full text-xs font-bold`}
                    value={editingSubject.subjectId}
                    onChange={(e) => {
                      const s = allSubjects.find((x) => x.id === e.target.value);
                      setEditingSubject((prev) =>
                        prev
                          ? {
                              ...prev,
                              subjectId: e.target.value,
                              subjectName: s?.name ?? prev.subjectName,
                            }
                          : null
                      );
                    }}
                  >
                    {allSubjects.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} ({s.code})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label className="text-xs font-bold uppercase tracking-wider text-slate-600 block mb-1.5">
                  Term Assignment (Term Scope)
                </label>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  <button
                    type="button"
                    onClick={() => setEditingSubject((prev) => (prev ? { ...prev, termsScope: "BOTH_TERMS" } : null))}
                    className={`p-2.5 rounded-xl border text-left transition cursor-pointer ${
                      editingSubject.termsScope === "BOTH_TERMS"
                        ? "border-emerald-500 bg-emerald-50/70 ring-1 ring-emerald-500 text-emerald-950"
                        : "border-slate-200 bg-white hover:bg-slate-50 text-slate-700"
                    }`}
                  >
                    <div className="font-bold text-xs flex items-center gap-1">
                      <span>🌟 Both Terms</span>
                    </div>
                    <p className="text-[10px] text-slate-500 mt-0.5">Term 1 & Term 2</p>
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingSubject((prev) => (prev ? { ...prev, termsScope: "TERM_1_ONLY" } : null))}
                    className={`p-2.5 rounded-xl border text-left transition cursor-pointer ${
                      editingSubject.termsScope === "TERM_1_ONLY"
                        ? "border-sky-500 bg-sky-50/70 ring-1 ring-sky-500 text-sky-950"
                        : "border-slate-200 bg-white hover:bg-slate-50 text-slate-700"
                    }`}
                  >
                    <div className="font-bold text-xs flex items-center gap-1">
                      <span>📘 Term 1 Only</span>
                    </div>
                    <p className="text-[10px] text-slate-500 mt-0.5">Excluded from T2</p>
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingSubject((prev) => (prev ? { ...prev, termsScope: "TERM_2_ONLY" } : null))}
                    className={`p-2.5 rounded-xl border text-left transition cursor-pointer ${
                      editingSubject.termsScope === "TERM_2_ONLY"
                        ? "border-purple-500 bg-purple-50/70 ring-1 ring-purple-500 text-purple-950"
                        : "border-slate-200 bg-white hover:bg-slate-50 text-slate-700"
                    }`}
                  >
                    <div className="font-bold text-xs flex items-center gap-1">
                      <span>📗 Term 2 Only</span>
                    </div>
                    <p className="text-[10px] text-slate-500 mt-0.5">Excluded from T1</p>
                  </button>
                </div>
                <p className="mt-1 text-[11px] text-slate-400">
                  Select whether this subject is evaluated across both terms or restricted to a specific term.
                </p>
              </div>

              <div>
                <label className="text-xs font-bold uppercase tracking-wider text-slate-600 block mb-1">
                  Exam Day / Date
                </label>
                <div className="relative">
                  <Calendar className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                  <input
                    type="date"
                    className={`${field} w-full pl-9 text-xs`}
                    min={startDate || undefined}
                    max={endDate || undefined}
                    value={editingSubject.examDay}
                    onChange={(e) => setEditingSubject((prev) => (prev ? { ...prev, examDay: e.target.value } : null))}
                  />
                </div>
                <p className="mt-1 text-[11px] text-slate-400">
                  Must fall between {prettyDate(exam?.startDate)} and {prettyDate(exam?.endDate)}.
                </p>
              </div>

              <div>
                <label className="text-xs font-bold uppercase tracking-wider text-slate-600 block mb-1">
                  Assigned Teacher
                </label>
                <select
                  className={`${field} w-full text-xs font-bold`}
                  value={editingSubject.teacherId}
                  onChange={(e) => setEditingSubject((prev) => (prev ? { ...prev, teacherId: e.target.value } : null))}
                >
                  <option value="">No teacher assigned</option>
                  {allTeachers.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
                <p className="mt-1 text-[11px] text-slate-400">
                  The assigned teacher can immediately view this exam and enter marks for this subject.
                </p>
              </div>

              <div>
                <label className="text-xs font-bold uppercase tracking-wider text-slate-600 block mb-1">
                  Maximum Marks (From Section Setup)
                </label>
                <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-700 flex items-center justify-between">
                  <span>{editingSubject.maxMarks} Marks</span>
                  <span className="text-[10px] font-medium text-slate-500">Edit inside Section → Subjects</span>
                </div>
              </div>

              <div className="mt-5 flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setEditingSubject(null)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busy || !editingSubject.subjectId}
                  className="rounded-xl bg-blue-600 px-4 py-2 text-xs font-bold text-white hover:bg-blue-500 disabled:opacity-50 shadow-sm cursor-pointer"
                >
                  {editingSubject.isNew ? "Add to Exam" : "Save Changes"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* CONFIRM REMOVE MODAL */}
      <ConfirmModal
        isOpen={Boolean(subjectToRemove)}
        onClose={() => setSubjectToRemove(null)}
        onConfirm={async () => {
          if (subjectToRemove) {
            await toggleSubjectStatus(subjectToRemove);
            setSubjectToRemove(null);
          }
        }}
        title="Remove Subject from Examination?"
        description={`Are you sure you want to remove "${subjectToRemove?.name}" from this examination? It will be excluded from student evaluations and final grade calculations.`}
        confirmText="Yes, Remove Subject"
        cancelText="Cancel"
        isDestructive={true}
      />
    </div>
  );
}

type StudentSubject = {
  subject: string;
  maxMarks: number;
  marks: number | null;
  isAbsent: boolean;
  pending?: boolean;
  percentage: number | null;
};

type StudentTerm = {
  term: "TERM_1" | "TERM_2";
  label: string;
  examConfigured: boolean;
  published: boolean;
  publishedAt: string | null;
  examLabel: string | null;
  source?: "SCHOOL" | "EXTERNAL";
  originSchool?: string | null;
  gradeOrClass?: string | null;
  notProvided?: boolean;
  average: number | null;
  status?: "final" | "provisional" | "unavailable";
  subjectCount: number;
  publishedCount?: number;
  pendingCount?: number;
  obtained?: number;
  possible?: number;
  subjects: StudentSubject[];
};

type StudentDashboard = {
  currentBranchContact?: BranchContactInfo | null;
  student: {
    name: string;
    permanentId: string;
    photoUrl: string | null;
    initials: string;
    dateOfBirth?: string;
    email?: string;
    phone?: string | null;
    motherName?: string | null;
    nationalId?: string | null;
    gender?: string | null;
    status?: string;
    isTransferred?: boolean;
    isReenrolled?: boolean;
    reenrollmentMessage?: string | null;
    isAlumni?: boolean;
    alumniDetails?: {
      graduatedAt?: string | null;
      graduationYear?: string;
      institutionName?: string;
      divisionName?: string;
      divisionNameSomali?: string;
      branchName?: string;
      branchNameSomali?: string;
      schoolName?: string;
      schoolCode?: string;
      fullGraduationTitle?: string;
      fullGraduationTitleSomali?: string;
      level?: string;
      reason?: string | null;
    } | null;
    alumniMessage?: string | null;
    transferDetails?: {
      destinationSchool: string | null;
      certificateNumber: string;
      transferredAt: string | null;
      reason: string | null;
    } | null;
    rollNumber?: number | null;
    guardians?: Array<{
      relationship: string;
      name: string;
      phone: string;
      email?: string | null;
      nationalId?: string | null;
    }>;
  } | null;
  years: Array<{ id: string; name: string; isCurrent: boolean }>;
  year: {
    id: string;
    name: string;
    isCurrent: boolean;
    school: string;
    level: string;
    section: string;
    status: string;
    teachers: string[];
  } | null;
  terms: StudentTerm[];
  yearAverage: number | null;
  yearStatus?: "final" | "provisional" | "unavailable";
  yearObtained?: number;
  yearPossible?: number;
  yearSubjectCount: number;
  yearPublishedCount?: number;
  yearPendingCount?: number;
  evaluationBasis?: "FULL_YEAR" | "TERM_2_ONLY";
  promotionDecision?: {
    outcome: string;
    isSpecialDecision?: boolean;
    evaluationBasis?: string | null;
    decisionReason?: string | null;
    authorizedByName?: string | null;
    decidedAt?: string | null;
  } | null;
  externalAcademicRecords?: Array<{
    id: string;
    originSchool: string | null;
    gradeOrClass: string | null;
    examYear: string | null;
    term: "TERM_1" | "TERM_2";
    subject: string;
    marksObtained: number;
    maxMarks: number | null;
    isVerified: boolean;
  }>;
};

function ageFrom(value: string | undefined) {
  if (!value) return null;
  const born = new Date(value);
  if (Number.isNaN(born.getTime())) return null;
  const today = new Date();
  let age = today.getFullYear() - born.getFullYear();
  const month = today.getMonth() - born.getMonth();
  if (month < 0 || (month === 0 && today.getDate() < born.getDate())) age -= 1;
  return age < 0 ? null : age;
}

function formatPercent(value: number | null) {
  if (value === null) return "—";
  return `${Math.round(value * 100) / 100}%`;
}

function formatPublishedOn(value: string | null) {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

function AverageRing({ value, color }: { value: number | null; color: string }) {
  const portion = value === null ? 0 : Math.max(0, Math.min(100, value));
  return (
    <div className="relative grid h-11 w-11 sm:h-12 sm:w-12 shrink-0 place-items-center">
      <div className="absolute inset-0 rounded-full" style={{ background: `conic-gradient(${color} ${portion * 3.6}deg, #e2e8f0 0deg)` }} />
      <div className="absolute inset-[4px] rounded-full bg-white" />
      <span className="relative text-[10px] font-bold text-slate-700">{value === null ? "—" : formatPercent(Math.round(value))}</span>
    </div>
  );
}

function SummaryMetric({
  term,
  tone,
  detail,
}: {
  term: StudentTerm | { label: string; average: number | null; subjectCount: number; published: boolean; examConfigured: boolean; status?: "final" | "provisional" | "unavailable"; publishedCount?: number; pendingCount?: number; obtained?: number; possible?: number };
  tone: "sky" | "amber" | "emerald";
  detail?: string;
}) {
  const styles = {
    sky: {
      card: "border-sky-100/90 bg-gradient-to-br from-white via-sky-50/40 to-blue-50/25 shadow-2xs hover:shadow-sm transition-shadow",
      icon: "bg-blue-600 text-white shadow-2xs shadow-blue-200",
      ring: "#2563eb",
    },
    amber: {
      card: "border-amber-100/90 bg-gradient-to-br from-white via-amber-50/40 to-orange-50/25 shadow-2xs hover:shadow-sm transition-shadow",
      icon: "bg-amber-500 text-white shadow-2xs shadow-amber-200",
      ring: "#d97706",
    },
    emerald: {
      card: "border-emerald-100/90 bg-gradient-to-br from-white via-emerald-50/40 to-teal-50/25 shadow-2xs hover:shadow-sm transition-shadow",
      icon: "bg-emerald-600 text-white shadow-2xs shadow-emerald-200",
      ring: "#059669",
    },
  }[tone];
  const waiting = term.subjectCount === 0;
  return (
    <article className={`flex h-full items-center justify-between gap-2.5 rounded-xl border p-3 ${styles.card}`}>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5">
          <span className={`grid h-6 w-6 shrink-0 place-items-center rounded-md ${styles.icon}`}>
            <GraduationCap className="h-3.5 w-3.5" />
          </span>
          <p className="text-[11px] font-bold text-slate-700 truncate">{term.label} Average</p>
        </div>
        {waiting ? (
          <>
            <p className={`mt-1.5 text-xs sm:text-sm font-bold tracking-tight ${term.examConfigured ? "text-amber-700" : "text-slate-700"}`}>
              {term.examConfigured ? "Not Yet Published" : "Not available"}
            </p>
            <p className="mt-0.5 text-[10px] text-slate-500 truncate">{term.examConfigured ? "Results will appear once published" : "This exam has not been set up"}</p>
          </>
        ) : (
          <>
            <p className="mt-1.5 text-lg sm:text-xl font-extrabold tracking-tight text-slate-900">{formatPercent(term.average)}</p>
            <p className="mt-0.5 text-[10px] text-slate-500 truncate">{detail ?? `${term.status === "final" ? "Final" : "Provisional"} · ${term.publishedCount ?? term.subjectCount}/${term.subjectCount} published${term.possible ? ` · ${term.obtained ?? 0}/${term.possible}` : ""}`}</p>
          </>
        )}
      </div>
      <div className="shrink-0">
        <AverageRing value={waiting ? null : term.average} color={styles.ring} />
      </div>
    </article>
  );
}

export function StudentResultsPage() {
  const [yearId, setYearId] = useState("");
  const [data, setData] = useState<StudentDashboard | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    const query = yearId ? `?academicYearId=${encodeURIComponent(yearId)}` : "";
    api<StudentDashboard>(`/api/v1/student/results${query}`)
      .then((payload) => {
        if (cancelled) return;
        setData(payload);
        setError("");
      })
      .catch((caught: unknown) => {
        if (!cancelled) setError(caught instanceof Error ? caught.message : "Could not load results.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [yearId]);

  const t1 = (data?.terms ?? []).find((t) => t.term === "TERM_1");
  const t2 = (data?.terms ?? []).find((t) => t.term === "TERM_2");
  const yearAverageTerm = {
    label: "Academic Year",
    average: data?.yearAverage ?? (t1?.average != null && t2?.average != null ? Math.round(((t1.average + t2.average) / 2) * 100) / 100 : null),
    subjectCount: data?.yearSubjectCount ?? 0,
    publishedCount: data?.yearPublishedCount ?? 0,
    pendingCount: data?.yearPendingCount ?? 0,
    obtained: data?.yearObtained ?? 0,
    possible: data?.yearPossible ?? 0,
    status: data?.yearStatus,
    published: (data?.yearPublishedCount ?? data?.yearSubjectCount ?? 0) > 0,
    examConfigured: (data?.terms ?? []).some((term) => term.examConfigured),
  };

  const primaryGuardian = data?.student?.guardians?.[0];

  return (
    <div className="space-y-3">
      {error ? <p className="rounded-xl bg-red-50 px-3.5 py-2.5 text-xs sm:text-sm text-red-600">{error}</p> : null}
      {loading && !data ? <p className="rounded-xl border border-slate-200 bg-white px-4 py-8 text-center text-xs sm:text-sm text-slate-500">Loading your profile & results…</p> : null}

      {/* 1. Student Profile & Parent Details Section */}
      {data?.student ? (
        <div className="space-y-3">
          {/* Top Compact Hero Banner */}
          <section className="rounded-2xl border border-blue-100/90 bg-gradient-to-r from-white via-white to-blue-50/35 p-3 sm:p-4 shadow-2xs">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                {data.student.photoUrl ? (
                  <img
                    src={data.student.photoUrl}
                    alt={data.student.name}
                    className="h-12 w-12 sm:h-14 sm:w-14 rounded-xl object-cover ring-2 ring-blue-100 shadow-2xs shrink-0"
                  />
                ) : (
                  <div className="grid h-12 w-12 sm:h-14 sm:w-14 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-blue-600 to-indigo-600 text-white font-bold shadow-2xs ring-2 ring-blue-100">
                    <UserRound className="h-6 w-6 text-white" />
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  {/* Line 1: Name and status badge */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    <h1 className="text-base sm:text-lg font-extrabold tracking-tight text-slate-900 truncate">
                      {data.student.name}
                    </h1>
                    {data.student.isTransferred || data.student.status === "TRANSFERRED" ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-700 ring-1 ring-inset ring-amber-600/20">
                        <ArrowRightLeft className="h-2.5 w-2.5 text-amber-600" />
                        Transferred
                      </span>
                    ) : data.student.isAlumni || data.student.status === "ALUMNI" ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-purple-50 px-2 py-0.5 text-[10px] font-bold text-purple-700 ring-1 ring-inset ring-purple-600/20">
                        <GraduationCap className="h-3 w-3 text-purple-600" />
                        Alumni (Graduate)
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold ring-1 ring-inset bg-emerald-50 text-emerald-700 ring-emerald-600/20">
                        <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
                        {data.student.status ?? data.year?.status ?? "ACTIVE"}
                      </span>
                    )}
                  </div>

                  {/* Line 2: Compact ID + Class/Branch metadata */}
                  <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-600">
                    {data.student.permanentId && (
                      <span className="inline-flex items-center gap-1 rounded-md bg-blue-50/90 px-2 py-0.5 font-mono font-bold text-blue-700 ring-1 ring-blue-200/80">
                        <Hash className="h-2.5 w-2.5 text-blue-500" />
                        {data.student.permanentId}
                      </span>
                    )}
                    {data.student.rollNumber != null ? (
                      <span className="inline-flex items-center gap-1 rounded-md bg-slate-50 px-2 py-0.5 font-semibold text-slate-700 ring-1 ring-slate-200/70">
                        Roll #{data.student.rollNumber}
                      </span>
                    ) : null}
                    {data.year?.school ? (
                      <span className="inline-flex items-center gap-1 rounded-md bg-slate-50 px-2 py-0.5 font-semibold text-slate-700 ring-1 ring-slate-200/70 truncate max-w-[220px] sm:max-w-none" title={formatBranch(data.year.school, data.student.alumniDetails?.institutionName).fullTitleSomali}>
                        <School className="h-3 w-3 text-blue-600 shrink-0" />
                        <span className="truncate">
                          {data.student.alumniDetails?.branchNameSomali
                            ? `${data.student.alumniDetails.branchNameSomali} (${data.student.alumniDetails.institutionName})`
                            : `${formatBranch(data.year.school).branchNameSomali} (${formatBranch(data.year.school).institution})`}
                        </span>
                      </span>
                    ) : null}
                    {data.year ? (
                      <span className="inline-flex items-center gap-1 rounded-md bg-blue-50 px-2 py-0.5 font-semibold text-blue-700 ring-1 ring-blue-100">
                        <GraduationCap className="h-3 w-3 shrink-0" />
                        {data.year.level} · Sec {data.year.section}
                      </span>
                    ) : null}
                    {data.student.isTransferred && data.student.transferDetails?.certificateNumber ? (
                      <span className="inline-flex items-center gap-1 rounded-md bg-amber-50 px-2 py-0.5 font-bold text-amber-800 ring-1 ring-amber-200">
                        TC #{data.student.transferDetails.certificateNumber}
                      </span>
                    ) : null}
                  </div>
                </div>
              </div>

              {/* Controls: Attendance Link & Year Switcher */}
              <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 shrink-0">
                <Link
                  to="/student/attendance"
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 shadow-2xs hover:bg-slate-50 transition-colors"
                >
                  <CalendarCheck2 className="h-3.5 w-3.5 text-blue-600 shrink-0" />
                  <span className="truncate">My Attendance</span>
                </Link>

                {/* Academic Year Switcher */}
                <label className="flex items-center justify-between sm:justify-start gap-1.5 rounded-lg border border-slate-200 bg-slate-50/80 px-2.5 py-1.5 text-xs font-semibold text-slate-700 shadow-2xs cursor-pointer">
                  <Calendar className="h-3.5 w-3.5 text-blue-600 shrink-0" />
                  <select
                    aria-label="Academic Year"
                    className="bg-transparent font-bold text-slate-900 outline-none cursor-pointer min-w-0 w-full sm:w-auto"
                    value={yearId || data?.year?.id || ""}
                    onChange={(event) => setYearId(event.target.value)}
                  >
                    {(data?.years ?? []).map((year) => (
                      <option key={year.id} value={year.id}>
                        {year.name}
                        {year.isCurrent ? " (Current)" : ""}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            </div>
          </section>

          {/* Approved Re-enrollment Banner for Returning Student */}
          {!data.student.isTransferred && data.student.isReenrolled ? (
            <section className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 rounded-2xl border border-emerald-200 bg-emerald-50/90 p-4 text-emerald-950 shadow-xs">
              <div className="flex items-start gap-3">
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-emerald-100 text-emerald-700 ring-1 ring-emerald-200">
                  <CheckCircle2 className="h-5 w-5" />
                </span>
                <div>
                  <h2 className="text-sm font-bold text-emerald-950">Re-enrollment Approved</h2>
                  <p className="mt-1 text-xs text-emerald-800">
                    {data.student.reenrollmentMessage ??
                      "Your re-enrollment has been approved. You can now access your current academic information and previous academic records."}
                  </p>
                </div>
              </div>
            </section>
          ) : null}

          {/* Transferred Notification Banner for Student (shown only when currently transferred out) */}
          {data.student.isTransferred ? (
            <section className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50/90 p-4 text-amber-900 shadow-xs">
              <div className="flex items-start gap-3">
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-amber-100 text-amber-700 ring-1 ring-amber-200">
                  <ArrowRightLeft className="h-5 w-5" />
                </span>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-sm font-bold text-amber-950">Enrollment Transferred</h2>
                    {data.student.transferDetails?.certificateNumber ? (
                      <span className="rounded-md bg-white/80 px-2 py-0.5 font-mono text-[11px] font-bold text-amber-800 ring-1 ring-amber-300">
                        TC #{data.student.transferDetails.certificateNumber}
                      </span>
                    ) : null}
                  </div>
                  <p className="mt-1 text-xs text-amber-800">
                    Your enrollment at this school has been transferred{" "}
                    {data.student.transferDetails?.destinationSchool ? (
                      <>
                        waxaana laguu wareejiyey <strong>{data.student.transferDetails.destinationSchool}</strong>.
                      </>
                    ) : (
                      "dugsi kale."
                    )}{" "}

                    You can still access your account to view all your previous academic
                    records, including grades, examination results, and attendance.
                    These records will be preserved for future reference
                  </p>
                </div>
              </div>
            </section>
          ) : null}

          {/* Alumni / Graduate Celebration Notice Banner */}
          {data.student.isAlumni || data.student.status === "ALUMNI" ? (
            <section className="relative overflow-hidden rounded-2xl border border-purple-200/90 bg-gradient-to-br from-purple-50/90 via-indigo-50/60 to-amber-50/50 p-4 sm:p-6 text-purple-950 shadow-sm space-y-4">
              {/* Background watermark / decorative seal */}
              <div className="pointer-events-none absolute -right-6 -bottom-6 opacity-5 text-purple-950">
                <GraduationCap className="h-44 w-44" />
              </div>

              <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 border-b border-purple-200/70 pb-3">
                <div className="flex items-center gap-3">
                  <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-gradient-to-tr from-purple-600 to-indigo-600 text-white shadow-sm shadow-purple-300">
                    <GraduationCap className="h-6 w-6" />
                  </span>
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center gap-1 rounded-md bg-purple-100/90 px-2 py-0.5 text-[10px] font-black uppercase tracking-wider text-purple-800 border border-purple-200">
                        <Award className="h-3 w-3 text-purple-600" /> Qalin-Jebiye Rasmi Ah
                      </span>
                      {data.student.alumniDetails?.graduationYear ? (
                        <span className="rounded-md bg-white/90 px-2 py-0.5 font-bold text-xs text-purple-800 ring-1 ring-purple-200 shadow-2xs">
                          Cohort {data.student.alumniDetails.graduationYear}
                        </span>
                      ) : null}
                    </div>
                    <h2 className="mt-0.5 text-base sm:text-lg font-black text-purple-950 tracking-tight">
                      🎓 {data.student.alumniDetails?.institutionName ?? "Ilays Academy"} — Alumni
                    </h2>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 self-start sm:self-center">
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-3 py-1 text-xs font-bold text-emerald-800 shadow-2xs">
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                    <span>Dhammaystay Waxbarashada</span>
                  </span>
                </div>
              </div>

              {/* Congratulatory message */}
              <p className="text-xs sm:text-sm text-purple-900 leading-relaxed font-medium">
                {data.student.alumniMessage ??
                  `Hambalyo! Waxaad si guul leh waxbarashadaada kaga dhammaysatay ${data.student.alumniDetails?.institutionName ?? "Ilays Academy"} — ${data.student.alumniDetails?.divisionNameSomali ?? "Dugsiga Sare"} (${data.student.alumniDetails?.branchNameSomali ?? "Laanta Sool"}). Waxaad hadda tahay Alumni (Qalin-jebiye) rasmi ah. Dhammaan diiwaannadaadii hore ee waxbarashada, buundooyinkaaga, imtixaanaadka iyo natiijooyinkaaga halkan ayey si ammaan ah kuugu xafidan yihiin.`}
              </p>

              {/* Credential 3-Box Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1">
                {/* 1. Main School / Organization */}
                <div className="rounded-xl border border-purple-200/80 bg-white/80 p-3 shadow-2xs backdrop-blur-2xs">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-purple-600 flex items-center gap-1">
                    <School className="h-3.5 w-3.5 text-purple-600" /> Dugsiga Guud (Academy)
                  </span>
                  <p className="mt-1 text-xs sm:text-sm font-black text-slate-900 truncate">
                    {data.student.alumniDetails?.institutionName ?? "Ilays Academy"}
                  </p>
                  <p className="text-[10px] text-slate-500 font-medium">Main Educational Network</p>
                </div>

                {/* 2. Division / Stage */}
                <div className="rounded-xl border border-indigo-200/80 bg-white/80 p-3 shadow-2xs backdrop-blur-2xs">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-indigo-600 flex items-center gap-1">
                    <Award className="h-3.5 w-3.5 text-indigo-600" /> Qaybta (Division)
                  </span>
                  <p className="mt-1 text-xs sm:text-sm font-black text-slate-900 truncate">
                    {data.student.alumniDetails?.divisionNameSomali ?? "Dugsiga Sare"} ({data.student.alumniDetails?.divisionName ?? "High School"})
                  </p>
                  <p className="text-[10px] text-slate-500 font-medium">
                    {data.student.alumniDetails?.level ?? "Form 4"} · {data.student.alumniDetails?.reason ?? "Form 4 Completion"}
                  </p>
                </div>

                {/* 3. Branch / Campus */}
                <div className="rounded-xl border border-amber-200/80 bg-white/80 p-3 shadow-2xs backdrop-blur-2xs">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-amber-700 flex items-center gap-1">
                    <School className="h-3.5 w-3.5 text-amber-600" /> Laanta (Branch Campus)
                  </span>
                  <p className="mt-1 text-xs sm:text-sm font-black text-slate-900 truncate">
                    {data.student.alumniDetails?.branchNameSomali ?? "Laanta Sool"} ({data.student.alumniDetails?.branchName ?? "Sool Branch"})
                  </p>
                  <p className="text-[10px] text-slate-500 font-medium">
                    Official Branch Campus
                  </p>
                </div>
              </div>

              {/* Full Title Highlight Footer */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-purple-100/70 border border-purple-200 px-3.5 py-2 text-xs text-purple-900">
                <span className="font-semibold text-purple-800">
                  Shahaadada Qalin-jebinta:
                </span>
                <span className="font-black text-purple-950 text-xs sm:text-sm">
                  {data.student.alumniDetails?.fullGraduationTitleSomali ?? `${data.student.alumniDetails?.institutionName ?? "Ilays Academy"} — Dugsiga Sare (Laanta Sool)`}
                </span>
              </div>
            </section>
          ) : null}

          {/* Side-by-Side Compact Info Cards: Student & Parent */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-2.5">
            {/* Card 1: Student Information */}
            <section className="rounded-xl border border-blue-200/80 bg-gradient-to-br from-blue-50/45 via-slate-50/70 to-white p-2.5 shadow-2xs">
              <div className="flex items-center justify-between pb-2">
                <div className="flex items-center gap-1.5">
                  <span className="grid h-5 w-5 place-items-center rounded-md bg-blue-600 text-white shadow-2xs">
                    <UserRound className="h-3 w-3" />
                  </span>
                  <h2 className="text-[11px] font-extrabold text-slate-900 uppercase tracking-wide">Student Information</h2>
                </div>
                <span className="rounded-md bg-white px-1.5 py-0.5 text-[10px] font-semibold text-blue-700 border border-blue-100 shadow-2xs">Personal Details</span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                {/* Birthday */}
                <div className="rounded-lg border border-blue-100/90 bg-white px-2.5 py-1.5 shadow-2xs">
                  <div className="flex items-center gap-1 text-[10px] font-semibold text-blue-700/80">
                    <Calendar className="h-3 w-3 text-blue-600 shrink-0" />
                    Date of Birth
                  </div>
                  <p className="mt-0.5 text-xs font-bold text-slate-900 truncate">
                    {data.student.dateOfBirth ? prettyDate(data.student.dateOfBirth) : "—"}
                  </p>
                </div>

                {/* Student Mobile Phone */}
                <div className="rounded-lg border border-emerald-100/90 bg-white px-2.5 py-1.5 shadow-2xs">
                  <div className="flex items-center gap-1 text-[10px] font-semibold text-emerald-700/80">
                    <Phone className="h-3 w-3 text-emerald-600 shrink-0" />
                    Mobile / Phone
                  </div>
                  <p className="mt-0.5 text-xs font-bold text-slate-900 truncate" title={data.student.phone || "—"}>
                    {data.student.phone || "—"}
                  </p>
                </div>

                {/* Gender */}
                <div className="rounded-lg border border-amber-100/90 bg-white px-2.5 py-1.5 shadow-2xs">
                  <div className="flex items-center gap-1 text-[10px] font-semibold text-amber-700/80">
                    <UserRound className="h-3 w-3 text-amber-600 shrink-0" />
                    Gender
                  </div>
                  <p className="mt-0.5 text-xs font-bold text-slate-900 truncate">
                    {data.student.gender
                      ? data.student.gender === "MALE"
                        ? "Male"
                        : data.student.gender === "FEMALE"
                          ? "Female"
                          : data.student.gender
                      : "—"}
                  </p>
                </div>

                {/* Email */}
                <div className="col-span-2 sm:col-span-1 rounded-lg border border-violet-100/90 bg-white px-2.5 py-1.5 shadow-2xs">
                  <div className="flex items-center gap-1 text-[10px] font-semibold text-violet-700/80">
                    <Mail className="h-3 w-3 text-violet-600 shrink-0" />
                    Email
                  </div>
                  <p className="mt-0.5 text-xs font-bold text-slate-900 truncate" title={data.student.email ?? "—"}>
                    {data.student.email ?? "—"}
                  </p>
                </div>

                {/* Mother's Name */}
                <div className="col-span-2 sm:col-span-1 rounded-lg border border-rose-100/90 bg-white px-2.5 py-1.5 shadow-2xs">
                  <div className="flex items-center gap-1 text-[10px] font-semibold text-rose-700/80">
                    <UserRound className="h-3 w-3 text-rose-600 shrink-0" />
                    Mother&apos;s Name
                  </div>
                  <p className="mt-0.5 text-xs font-bold text-slate-900 truncate" title={data.student.motherName ?? "—"}>
                    {data.student.motherName || "—"}
                  </p>
                </div>

                {/* Student NIRA */}
                <div className="col-span-2 sm:col-span-1 rounded-lg border border-sky-100/90 bg-white px-2.5 py-1.5 shadow-2xs">
                  <div className="flex items-center gap-1 text-[10px] font-semibold text-sky-700/80">
                    <ShieldCheck className="h-3 w-3 text-sky-600 shrink-0" />
                    National ID / NIRA
                  </div>
                  <p className="mt-0.5 text-xs font-bold text-slate-900 truncate">
                    {data.student.nationalId || "—"}
                  </p>
                </div>
              </div>
            </section>

            {/* Card 2: Linked Parent / Guardian Information (Non-private details only) */}
            <section className="rounded-xl border border-indigo-200/80 bg-gradient-to-br from-indigo-50/45 via-slate-50/70 to-white p-2.5 shadow-2xs">
              <div className="flex items-center justify-between pb-2">
                <div className="flex items-center gap-1.5">
                  <span className="grid h-5 w-5 place-items-center rounded-md bg-indigo-600 text-white shadow-2xs">
                    <Users className="h-3 w-3" />
                  </span>
                  <h2 className="text-[11px] font-extrabold text-slate-900 uppercase tracking-wide">Linked Parent / Guardian</h2>
                </div>
                {primaryGuardian?.relationship ? (
                  <span className="rounded-md bg-white px-1.5 py-0.5 text-[10px] font-bold text-indigo-700 border border-indigo-200 shadow-2xs">
                    {primaryGuardian.relationship}
                  </span>
                ) : null}
              </div>

              {(data.student.guardians ?? []).length === 0 ? (
                <div className="rounded-lg border border-dashed border-indigo-200/80 bg-white/80 px-3 py-4 text-center text-xs font-medium text-slate-500">
                  No linked parent or guardian recorded yet.
                </div>
              ) : (
                <div className="space-y-1.5">
                  {(data.student.guardians ?? []).map((guardian, idx) => (
                    <div
                      key={`${guardian.name}-${idx}`}
                      className="grid grid-cols-1 sm:grid-cols-3 gap-1.5 rounded-lg border border-indigo-100/90 bg-white px-2.5 py-2 shadow-2xs"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 text-[10px] font-semibold text-indigo-700/80">
                          <UserRound className="h-3 w-3 text-indigo-600 shrink-0" />
                          <span>Parent / Guardian Name</span>
                          {guardian.relationship && (
                            <span className="rounded bg-indigo-50 px-1.5 py-0.5 text-[9px] font-bold text-indigo-700 border border-indigo-200/70">
                              {guardian.relationship}
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 text-xs font-bold text-slate-900 truncate" title={guardian.name ?? "—"}>
                          {guardian.name || "—"}
                        </p>
                      </div>

                      <div className="min-w-0">
                        <div className="flex items-center gap-1 text-[10px] font-semibold text-emerald-700/80">
                          <Phone className="h-3 w-3 text-emerald-600 shrink-0" />
                          <span>Contact Phone</span>
                        </div>
                        <p className="mt-0.5 text-xs font-bold text-slate-900 truncate" title={guardian.phone ?? "—"}>
                          {guardian.phone || "—"}
                        </p>
                      </div>

                      <div className="min-w-0">
                        <div className="flex items-center gap-1 text-[10px] font-semibold text-violet-700/80">
                          <Mail className="h-3 w-3 text-violet-600 shrink-0" />
                          <span>Parent Email</span>
                        </div>
                        <p className="mt-0.5 text-xs font-bold text-slate-900 truncate" title={guardian.email ?? "—"}>
                          {guardian.email || "—"}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>

          {/* Current Active Branch Contact Card */}
          <BranchContactCard
            contact={data.currentBranchContact}
            title="Current Branch Contact"
            subtitle="Direct contact for your current active branch"
            emptyMessage="No active branch enrollment is linked to your account."
          />
        </div>
      ) : null}


      {/* 2B. Previous School Academic Records (Term 1 — Transferred External Marks) */}
      {data?.externalAcademicRecords && data.externalAcademicRecords.length > 0 ? (
        <section className="overflow-hidden rounded-xl border border-indigo-200/90 bg-gradient-to-br from-indigo-50/60 via-white to-blue-50/30 shadow-2xs">
          <header className="flex flex-wrap items-center justify-between gap-2 border-b border-indigo-100 bg-indigo-50/60 px-3.5 py-2.5">
            <div className="flex items-center gap-2 min-w-0">
              <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-indigo-600 text-white shadow-2xs">
                <GraduationCap className="h-3.5 w-3.5" />
              </span>
              <div className="min-w-0">
                <h2 className="text-xs sm:text-sm font-bold text-indigo-950 truncate">
                  Previous School Academic Records
                </h2>
                <p className="text-[10px] sm:text-[11px] text-indigo-800/80 truncate">
                  {data.externalAcademicRecords[0]?.originSchool || "Previous School"}
                  {data.externalAcademicRecords[0]?.gradeOrClass ? ` · ${data.externalAcademicRecords[0].gradeOrClass}` : ""}
                  {data.externalAcademicRecords[0]?.examYear ? ` · ${data.externalAcademicRecords[0].examYear}` : ""}
                  {" · Kept separate from your current school subjects"}
                </p>
              </div>
            </div>
            <span className="rounded-full bg-indigo-100 px-2.5 py-0.5 text-[10px] font-bold text-indigo-800 ring-1 ring-indigo-200">
              {data.externalAcademicRecords.length} Subject{data.externalAcademicRecords.length === 1 ? "" : "s"}
            </span>
          </header>
          <div className="overflow-x-auto bg-white px-2.5 py-1.5">
            <table className="w-full border-separate border-spacing-0 text-xs">
              <thead>
                <tr className="text-left text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  <th className="border-b border-slate-100 px-2 py-1.5 w-7">#</th>
                  <th className="border-b border-slate-100 px-2 py-1.5">Subject</th>
                  <th className="border-b border-slate-100 px-2 py-1.5">Previous School</th>
                  <th className="border-b border-slate-100 px-2 py-1.5">Term</th>
                  <th className="border-b border-slate-100 px-2 py-1.5 text-right">Marks</th>
                  <th className="border-b border-slate-100 px-2 py-1.5 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-50">
                {data.externalAcademicRecords.map((rec, index) => {
                  const max = rec.maxMarks ?? 100;
                  const pct = max > 0 ? Math.round((rec.marksObtained / max) * 100) : null;
                  return (
                    <tr key={rec.id} className="hover:bg-indigo-50/30 transition-colors">
                      <td className="px-2 py-2 text-[11px] text-slate-400">{index + 1}</td>
                      <td className="px-2 py-2 font-semibold text-slate-900">{rec.subject}</td>
                      <td className="px-2 py-2 text-slate-600">{rec.originSchool || "External School"}</td>
                      <td className="px-2 py-2">
                        <span className="inline-flex rounded-md bg-indigo-50 px-1.5 py-0.5 text-[10px] font-bold text-indigo-700">
                          {rec.term === "TERM_2" ? "Term 2" : "Term 1"}
                        </span>
                      </td>
                      <td className="px-2 py-2 text-right font-mono font-bold text-indigo-700">
                        {rec.marksObtained}/{max}{pct !== null ? ` (${pct}%)` : ""}
                      </td>
                      <td className="px-2 py-2 text-right">
                        <span className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          rec.isVerified ? "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200" : "bg-amber-50 text-amber-700 ring-1 ring-amber-200"
                        }`}>
                          {rec.isVerified ? "Verified" : "Pending"}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}

      {/* 3. Current School Academic Records — Term 1 & Term 2 Results Cards */}
      {data?.terms.length ? (
        <div className="space-y-2">
          {data?.externalAcademicRecords && data.externalAcademicRecords.length > 0 ? (
            <div className="flex items-center gap-2 px-0.5">
              <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-600">
                Current School Academic Records {data.year ? `— ${data.year.school}` : ""}
              </h2>
            </div>
          ) : null}
          <div className="grid gap-3 lg:grid-cols-2 items-start">
          {data.terms.map((term) => {
            const publishedOn = formatPublishedOn(term.publishedAt);
            if (!term.subjects.length) {
              return (
                <div
                  key={term.term}
                  className="rounded-xl border border-slate-200/80 bg-white p-3 shadow-2xs hover:shadow-sm transition-shadow flex items-center justify-between gap-2.5"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-blue-50 text-blue-600 ring-1 ring-blue-100/60">
                      <FileText className="h-3.5 w-3.5" />
                    </span>
                    <div className="min-w-0">
                      <h3 className="text-xs font-bold text-slate-900 truncate">{term.label} Results</h3>
                      <p className="text-[10px] text-slate-500 truncate">
                        {term.notProvided ? "No Term 1 Marks Recorded" : (term.examLabel ?? "No exam configured")}
                      </p>
                    </div>
                  </div>
                  <span
                    className={`shrink-0 rounded-md px-2 py-0.5 text-[10px] font-semibold ring-1 ring-inset ${
                      term.notProvided
                        ? "bg-slate-100 text-slate-600 ring-slate-200/80"
                        : term.examConfigured
                        ? "bg-amber-50 text-amber-700 ring-amber-600/20"
                        : "bg-slate-100 text-slate-500 ring-slate-200/70"
                    }`}
                  >
                    {term.notProvided ? "Not Provided" : term.examConfigured ? "Not Yet Published" : "Not available"}
                  </span>
                </div>
              );
            }

            return (
              <section key={term.term} className="flex flex-col rounded-xl border border-slate-200/80 bg-white shadow-2xs hover:shadow-sm transition-shadow overflow-hidden">
                <header className="flex items-center justify-between gap-2.5 border-b border-slate-100 bg-slate-50/50 px-3 py-2">
                  <div className="flex min-w-0 items-center gap-2">
                    <span className="grid h-6 w-6 shrink-0 place-items-center rounded-md bg-blue-50 text-blue-600 ring-1 ring-blue-100">
                      <FileText className="h-3.5 w-3.5" />
                    </span>
                    <div className="min-w-0">
                      <h3 className="text-xs font-bold text-slate-900 truncate">{term.label} Results</h3>
                      <p className="text-[10px] text-slate-500 truncate">{term.examLabel ?? "Term exam"}</p>
                    </div>
                  </div>
                  <div className="shrink-0 text-right">
                    {term.published ? (
                      <div className="flex flex-col items-end">
                        <span className="inline-flex rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 ring-1 ring-inset ring-emerald-600/20">
                          Published
                        </span>
                        {publishedOn ? (
                          <p className="text-[10px] text-slate-400 mt-0.5">{publishedOn}</p>
                        ) : null}
                      </div>
                    ) : (
                      <span className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-semibold ring-1 ring-inset ${term.examConfigured ? "bg-amber-50 text-amber-700 ring-amber-600/20" : "bg-slate-100 text-slate-600 ring-slate-200"}`}>
                        {term.examConfigured ? "Not Yet Published" : "Not available"}
                      </span>
                    )}
                  </div>
                </header>
                <div className="overflow-x-auto px-2 py-1">
                  <table className="w-full border-separate border-spacing-0 text-xs">
                    <thead>
                      <tr className="text-left text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                        <th className="border-b border-slate-100 px-2 py-1 w-7">#</th>
                        <th className="border-b border-slate-100 px-2 py-1">Subject</th>
                        <th className="border-b border-slate-100 px-2 py-1 text-right">Percentage</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-50">
                      {term.subjects.map((row, index) => (
                        <tr key={`${row.subject}-${index}`} className="hover:bg-slate-50/80 transition-colors">
                          <td className="px-2 py-1.5 text-[11px] text-slate-400">{index + 1}</td>
                          <td className="px-2 py-1.5 font-medium text-slate-800">{row.subject}</td>
                          <td className="px-2 py-1.5 text-right">
                            {row.isAbsent ? (
                              <span className="inline-flex rounded-md bg-rose-50 px-1.5 py-0.5 text-[10px] font-semibold text-rose-700">Absent</span>
                            ) : row.pending ? (
                              <span className="inline-flex rounded-md bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-700">Pending</span>
                            ) : (
                              <span className="inline-flex rounded-md bg-blue-50 px-2 py-0.5 text-[11px] font-bold text-blue-700 ring-1 ring-inset ring-blue-600/10">
                                {formatPercent(row.percentage)}
                              </span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {term.average !== null ? (
                  <footer className="flex items-center justify-between border-t border-slate-100 bg-slate-50/60 px-3 py-1.5 text-xs font-semibold text-slate-700">
                    <span className="text-[10px] uppercase tracking-wider text-slate-500 font-medium">{term.label} Average</span>
                    <span className="text-xs font-bold text-blue-700 bg-white px-2 py-0.5 rounded-md border border-slate-200/80 shadow-2xs">
                      {formatPercent(term.average)}
                    </span>
                  </footer>
                ) : null}
              </section>
            );
          })}
          </div>
        </div>
      ) : null}

      {/* 4. Academic Year Summary (Bottom card) */}
      {data?.year && data.terms.length ? (
        <section className="rounded-xl border border-slate-200/80 bg-white p-3 sm:p-3.5 shadow-2xs">
          <div className="flex items-center gap-2">
            <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-blue-600 text-white shadow-2xs">
              <GraduationCap className="h-3.5 w-3.5" />
            </span>
            <div className="min-w-0">
              <h3 className="text-xs sm:text-sm font-bold text-slate-900 truncate">Academic Year Summary ({data.year.name})</h3>
              <p className="text-[10px] sm:text-[11px] text-slate-500 truncate">
                {data.yearStatus === "final" ? "Final average. Every assigned subject is published." : "Provisional average. Unpublished subjects stay in the maximum marks."}
              </p>
            </div>
          </div>
          <div className="mt-2.5 grid gap-2.5 grid-cols-1 sm:grid-cols-2 lg:grid-cols-3">
            {data.terms.map((term) => (
              <SummaryMetric key={`summary-${term.term}`} term={term} tone={term.term === "TERM_1" ? "sky" : "amber"} />
            ))}
            <SummaryMetric
              term={yearAverageTerm}
              tone="emerald"
              detail={data.evaluationBasis === "TERM_2_ONLY" ? "Term 2 Only (No Term 1 recorded)" : undefined}
            />
          </div>
          {data.promotionDecision ? (
            <div className={`mt-3 rounded-xl border px-3.5 py-2.5 text-xs ${
              data.promotionDecision.isSpecialDecision
                ? "border-indigo-200 bg-indigo-50/70 text-indigo-950"
                : "border-emerald-200 bg-emerald-50/70 text-emerald-950"
            }`}>
              <p className="font-bold">
                {data.promotionDecision.isSpecialDecision
                  ? "Promotion Result: Promoted — Special Approval (Term 2 Only)"
                  : `Promotion Result: ${data.promotionDecision.outcome}`}
              </p>
              {data.promotionDecision.decisionReason ? (
                <p className="mt-0.5 text-[11px] opacity-90">Reason: {data.promotionDecision.decisionReason}</p>
              ) : null}
            </div>
          ) : null}
        </section>
      ) : null}

      {data && !data.student && !loading ? (
        <p className="rounded-2xl border border-dashed border-slate-300 bg-white px-5 py-10 text-center text-sm text-slate-500">
          No student record is linked to this account.
        </p>
      ) : null}
    </div>
  );
}

export function StudentBranchContactPage() {
  const [data, setData] = useState<{
    student: {
      name: string;
      permanentId: string;
      academicYear?: string | null;
      level?: string | null;
      section?: string | null;
    } | null;
    branchContact: BranchContactInfo | null;
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    api<{
      student: {
        name: string;
        permanentId: string;
        academicYear?: string | null;
        level?: string | null;
        section?: string | null;
      } | null;
      branchContact: BranchContactInfo | null;
    }>("/api/v1/student/branch-contact")
      .then((res) => {
        if (!cancelled) {
          setData(res);
          setError("");
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof Error ? err.message : "Could not load branch contact.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div className="space-y-3">
      <div className="rounded-2xl border border-blue-100/90 bg-gradient-to-r from-white via-white to-blue-50/40 p-3 sm:p-4 shadow-2xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h1 className="text-base sm:text-lg font-extrabold tracking-tight text-slate-900">Branch Contact</h1>
            <p className="text-xs text-slate-500">
              Official contact details for your current active branch campus.
            </p>
          </div>
          {data?.student ? (
            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
              <span className="rounded-md bg-blue-50 px-2 py-0.5 font-mono font-bold text-blue-700 ring-1 ring-blue-200/80">
                {data.student.permanentId}
              </span>
              {data.student.level ? (
                <span className="rounded-md bg-slate-100 px-2 py-0.5 font-semibold text-slate-700">
                  {data.student.level} · Sec {data.student.section}
                </span>
              ) : null}
            </div>
          ) : null}
        </div>
      </div>

      {error ? <p className="rounded-xl bg-red-50 px-3.5 py-2.5 text-xs sm:text-sm text-red-600">{error}</p> : null}

      {loading && !data ? (
        <div className="rounded-xl border border-slate-200 bg-white px-4 py-8 text-center text-xs sm:text-sm text-slate-500">
          Loading branch contact information…
        </div>
      ) : (
        <BranchContactCard
          contact={data?.branchContact}
          title="Current Active Branch Contact"
          subtitle="Automatically resolved from your current active enrollment"
          emptyMessage="No active enrollment branch found for your account."
        />
      )}
    </div>
  );
}
