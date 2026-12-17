import { useEffect, useMemo, useRef, useState } from "react";
import * as XLSX from "xlsx";
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  Award,
  BookOpen,
  Check,
  CheckCheck,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  Eye,
  FileCheck2,
  FileSpreadsheet,
  FileText,
  Filter,
  GraduationCap,
  Layers,
  Lock,
  Pencil,
  Plus,
  Printer,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  Unlock,
  Upload,
  User,
  Users,
  X,
} from "lucide-react";
import { api } from "../lib/api";
import { provisionalTotal } from "../lib/examAverages";

type SchoolType = "PRIMARY_ONLY" | "SECONDARY_ONLY" | "PRIMARY_AND_SECONDARY";
type Placement = { id: string; name: string; isCurrent: boolean };
type Exam = { id: string; academicYearId: string; term: string; startDate?: string; endDate?: string; generalMax?: number; passMark?: number };
type BoardStatus = "NOT_SUBMITTED" | "IN_PROGRESS" | "AWAITING" | "APPROVED" | "RETURNED" | "PUBLISHED";

type BoardSubject = {
  id: string;
  name: string;
  teacher: string | null;
  status: BoardStatus;
  students: number;
  submittedStudents: number;
  missingStudents: number;
  errors: number;
  submittedAt: string | null;
};

type BoardRow = {
  classGroupId: string;
  sectionId: string;
  level: string;
  stage: "PRIMARY" | "SECONDARY";
  classLabel: string;
  section: string;
  requiredSubjects: number;
  submittedSubjects: number;
  pendingSubjects: number;
  progress: number;
  status: BoardStatus;
  updatedAt: string | null;
  subjects: BoardSubject[];
};

type Board = { schoolType: SchoolType; examId: string; year: string; term: string; rows: BoardRow[] };

type ReviewStudent = {
  id: string | null;
  enrollmentId: string;
  student: string;
  permanentId: string;
  section: string;
  rollNumber: number;
  marks: number | null;
  isAbsent: boolean;
  comment?: string | null;
  isReExam?: boolean;
  originalMarks?: number | null;
  state: string;
  rejectReason: string | null;
  submittedAt: string | null;
  publishedAt?: string | null;
  issue: string | null;
};

type ReviewSubject = {
  id: string;
  subjectId?: string;
  name: string;
  maxMarks: number;
  minMarks: number;
  examDay: string | null;
  teacher: string | null;
  status?: string;
  termsScope?: "BOTH_TERMS" | "TERM_1_ONLY" | "TERM_2_ONLY";
  inTerm1?: boolean;
  inTerm2?: boolean;
  rows: ReviewStudent[];
};

type ReviewClass = {
  id: string;
  label: string;
  sections?: Array<{ name: string; subjectIds: string[] }>;
  subjects: ReviewSubject[];
};

type PublishScope = {
  exam: string;
  year: string;
  term: string;
  classes: number;
  subjects: number;
  studentResults: number;
  ready: number;
  awaiting: number;
  published?: number;
  publishedAt?: string | null;
};

type SuccessReceipt = {
  isOpen: boolean;
  title: string;
  actionLabel: string;
  referenceNo: string;
  academicYear: string;
  term: string;
  classLabel: string;
  section: string;
  studentsCount: number;
  marksCount: number;
  status: string;
  timestamp: string;
  notes?: string;
};

const inputCls = "rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 outline-none transition-all focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100";

function termLabel(term: string) {
  return term === "TERM_2" ? "Term 2" : "Term 1";
}

function calculateGrade(percent: number | null) {
  if (percent === null) return { grade: "—", color: "text-slate-400 bg-slate-50 border-slate-200" };
  if (percent >= 90) return { grade: "A+", color: "text-emerald-700 bg-emerald-50 border-emerald-200 font-bold" };
  if (percent >= 80) return { grade: "A", color: "text-emerald-700 bg-emerald-50 border-emerald-200 font-semibold" };
  if (percent >= 70) return { grade: "B", color: "text-indigo-700 bg-indigo-50 border-indigo-200 font-semibold" };
  if (percent >= 60) return { grade: "C", color: "text-blue-700 bg-blue-50 border-blue-200 font-medium" };
  if (percent >= 50) return { grade: "D", color: "text-amber-700 bg-amber-50 border-amber-200 font-medium" };
  return { grade: "F", color: "text-rose-700 bg-rose-50 border-rose-200 font-bold" };
}

function sectionScore(subjects: ReviewSubject[], enrollmentId: string) {
  const cells = subjects.map((subject) => {
    const row = subject.rows.find((item) => item.enrollmentId === enrollmentId);
    const approved = Boolean(row && (row.state === "VERIFIED" || row.state === "PUBLISHED"));
    const absent = Boolean(row?.isAbsent);
    const isReExam = Boolean(row?.isReExam || row?.comment?.startsWith("RE_EXAM"));
    return {
      subject,
      row,
      approved,
      absent,
      isReExam,
      originalMarks: row?.originalMarks,
      pending: !approved && !absent && (row?.marks == null),
      maxMarks: subject.maxMarks,
      marks: !absent ? (row?.marks ?? null) : 0,
      counted: true,
    };
  });
  return { cells, ...provisionalTotal(cells) };
}

function validateMarkInput(raw: string, maxMarks: number): { valid: boolean; message?: string } {
  if (raw === "") return { valid: true };
  const cap = Math.min(100, maxMarks || 100);
  const num = Number(raw);
  if (!Number.isFinite(num) || num < 0 || num > cap) {
    return { valid: false, message: `Marks must be between 0 and ${cap}.` };
  }
  return { valid: true };
}

export function ResultsBoardPage() {
  const [years, setYears] = useState<Placement[]>([]);
  const [exams, setExams] = useState<Exam[]>([]);
  const [yearId, setYearId] = useState("");
  const [term, setTerm] = useState("");
  const [board, setBoard] = useState<Board | null>(null);
  const [review, setReview] = useState<ReviewClass[]>([]);

  // Filtering states - strictly separating classes & sections
  const [classId, setClassId] = useState("");
  const [sectionName, setSectionName] = useState("");
  const [activeTab, setActiveTab] = useState<"results_matrix" | "subjects_table">("results_matrix");
  const [allSchoolSubjects, setAllSchoolSubjects] = useState<Array<{ id: string; name: string }>>([]);

  // Multi-subject live matrix drafts: matrixDrafts[enrollmentId][examSubjectId] = { marks, isAbsent }
  const [matrixDrafts, setMatrixDrafts] = useState<Record<string, Record<string, { marks: string; isAbsent: boolean }>>>({});

  // Detailed single subject inspection & marks editing
  const [selectedSubjectId, setSelectedSubjectId] = useState<string | null>(null);
  const [isEditingMarks, setIsEditingMarks] = useState(false);
  const [isMatrixEditing, setIsMatrixEditing] = useState(false);
  const [drafts, setDrafts] = useState<Record<string, { marks: string; isAbsent: boolean }>>({});

  // Modals & triggers
  const [preview, setPreview] = useState<PublishScope | null>(null);
  const [successReceipt, setSuccessReceipt] = useState<SuccessReceipt | null>(null);
  const [clearConfirmOpen, setClearConfirmOpen] = useState(false);
  const [unlockConfirmOpen, setUnlockConfirmOpen] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [tick, setTick] = useState(0);
  const excelInputRef = useRef<HTMLInputElement | null>(null);

  // Search, Selection & Pagination in matrix
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedEnrollmentIds, setSelectedEnrollmentIds] = useState<string[]>([]);
  const [pageSize, setPageSize] = useState<number>(10);
  const [currentPage, setCurrentPage] = useState<number>(1);

  // Re-Exam Modal state
  const [reExamTarget, setReExamTarget] = useState<{
    studentName: string;
    permanentId: string;
    enrollmentId: string;
    subjectId: string;
    subjectName: string;
    maxMarks: number;
    currentMarks: number | null;
    isAbsent: boolean;
  } | null>(null);
  const [reExamMarks, setReExamMarks] = useState<string>("");

  // Remove Subject Modal state
  const [subjectToDelete, setSubjectToDelete] = useState<{
    id: string;
    name: string;
    classLabel: string;
  } | null>(null);

  // Load initial placements & exams
  useEffect(() => {
    Promise.all([
      api<Placement[]>("/api/v1/placement"),
      api<{ exams: Exam[] }>("/api/v1/exams"),
      api<Array<{ id: string; name: string }>>("/api/v1/subjects").catch(() => []),
    ]).then(([yearRows, payload, subjectList]) => {
      setYears(yearRows);
      setExams(payload.exams);
      if (Array.isArray(subjectList)) setAllSchoolSubjects(subjectList);
      setYearId((current) => current || yearRows.find((year) => year.isCurrent)?.id || yearRows[0]?.id || "");
    }).catch((caught: unknown) => {
      setError(caught instanceof Error ? caught.message : "Could not load examination data.");
      setLoading(false);
    });
  }, []);

  const yearExams = exams.filter((item) => item.academicYearId === yearId);
  const exam = yearExams.find((item) => item.term === term) ?? yearExams[0];

  useEffect(() => {
    if (!yearId) return;
    if (yearExams.some((item) => item.term === term)) return;
    setTerm(yearExams[0]?.term ?? "");
  }, [yearId, exams, term]);

  async function loadData(examId: string) {
    const [nextBoard, nextReview] = await Promise.all([
      api<Board>(`/api/v1/exams/${examId}/submissions`),
      api<{ classes: ReviewClass[] }>(`/api/v1/exams/${examId}/review`),
    ]);
    setBoard(nextBoard);
    setReview(nextReview.classes);
  }

  useEffect(() => {
    if (!exam) {
      setBoard(null);
      setReview([]);
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError("");
    loadData(exam.id)
      .catch((caught: unknown) => {
        if (!cancelled) setError(caught instanceof Error ? caught.message : "Could not load marks data.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [exam?.id, tick]);

  // Derived Classes for the selected exam
  const classes = review.map((item) => ({ id: item.id, label: item.label }));

  // Set default class if not set
  useEffect(() => {
    if (!classId && classes.length > 0) {
      setClassId(classes[0].id);
    }
  }, [classes, classId]);

  // Currently selected class group and its specific subjects
  const currentClass = useMemo(() => {
    return review.find((item) => item.id === classId);
  }, [review, classId]);

  // Available sections for the currently selected class ONLY (strictly isolated)
  const sections = useMemo(() => {
    if (!classId) return [];
    const fromReview = currentClass?.sections?.map((s) => s.name) ?? [];
    if (fromReview.length) return fromReview;
    return [...new Set((board?.rows ?? []).filter((row) => row.classGroupId === classId).map((row) => row.section))];
  }, [board, classId, currentClass]);

  // Automatically select first section if not selected or invalid for this class
  useEffect(() => {
    if (sections.length > 0 && (!sectionName || !sections.includes(sectionName))) {
      setSectionName(sections[0]);
    }
  }, [sections, sectionName]);

  const sectionAssignment = useMemo(() => {
    return currentClass?.sections?.find((s) => s.name === sectionName);
  }, [currentClass, sectionName]);

  const sectionSubjects = useMemo(() => {
    if (!currentClass || !sectionAssignment) return [];
    const allowedIds = new Set(sectionAssignment.subjectIds ?? []);
    return (currentClass.subjects ?? []).filter(
      (subject) => subject.status !== "REMOVED" && (subject.subjectId ? allowedIds.has(subject.subjectId) : false)
    );
  }, [currentClass, sectionAssignment]);

  // Total possible marks across all subjects in this section
  const totalMaxMarks = useMemo(() => {
    return sectionSubjects.reduce((sum, s) => sum + (s.maxMarks || 100), 0);
  }, [sectionSubjects]);

  // Missing subjects in school curriculum not yet active in this examination
  const missingExamSubjects = useMemo(() => {
    const sectionCurriculumIds = new Set(sectionAssignment?.subjectIds ?? []);
    const currentSubjectIds = new Set(sectionSubjects.map((s) => s.subjectId));
    return allSchoolSubjects.filter(
      (s) => sectionCurriculumIds.has(s.id) && !currentSubjectIds.has(s.id)
    );
  }, [allSchoolSubjects, sectionSubjects, sectionAssignment]);

  // Students enrolled in this specific class & section
  const sectionPeople = useMemo(() => {
    const people = new Map<string, { name: string; permanentId: string; roll: number }>();
    const sourceSubjects = sectionSubjects.length > 0 ? sectionSubjects : (currentClass?.subjects ?? []);
    sourceSubjects.forEach((subject) => {
      subject.rows.filter((row) => row.section === sectionName).forEach((row) => {
        people.set(row.enrollmentId, { name: row.student, permanentId: row.permanentId, roll: row.rollNumber });
      });
    });
    return [...people.entries()].sort((a, b) => a[1].roll - b[1].roll);
  }, [sectionSubjects, currentClass, sectionName]);

  useEffect(() => {
    setSelectedEnrollmentIds([]);
  }, [classId, sectionName, exam?.id]);

  const pendingApprovalRowIds = useMemo(() => {
    const selectedSet = new Set(selectedEnrollmentIds);
    const filterBySelection = selectedSet.size > 0;
    const ids: string[] = [];
    for (const subj of sectionSubjects) {
      for (const row of subj.rows) {
        if (row.section !== sectionName) continue;
        if (filterBySelection && !selectedSet.has(row.enrollmentId)) continue;
        if (row.state === "SUBMITTED" && row.id && !row.issue) {
          ids.push(row.id);
        }
      }
    }
    return ids;
  }, [sectionSubjects, sectionName, selectedEnrollmentIds]);

  async function handleApproveSelectedOrAll() {
    if (!pendingApprovalRowIds.length) {
      setError("No pending submitted marks found to approve in this selection.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      for (const id of pendingApprovalRowIds) {
        await api(`/api/v1/result-sheets/${id}/verify`, { method: "POST" });
      }
      setNotice(`Approved ${pendingApprovalRowIds.length} mark entry(ies) for ${currentClass?.label ?? "Class"} · Section ${sectionName}. Ready to publish!`);
      setSelectedEnrollmentIds([]);
      setTick((t) => t + 1);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Failed to approve selected marks.");
    } finally {
      setBusy(false);
    }
  }

  const hasExistingMatrixMarks = useMemo(() => {
    return sectionPeople.some(([enrollmentId]) =>
      sectionSubjects.some((subj) => {
        const row = subj.rows.find((r) => r.enrollmentId === enrollmentId && r.section === sectionName);
        return Boolean(row && (row.marks != null || row.isAbsent));
      }),
    );
  }, [sectionPeople, sectionSubjects, sectionName]);

  const allMatrixPublished = useMemo(() => {
    if (!sectionPeople.length || !sectionSubjects.length) return false;
    return sectionPeople.every(([enrollmentId]) =>
      sectionSubjects.every((subj) => {
        const row = subj.rows.find((r) => r.enrollmentId === enrollmentId && r.section === sectionName);
        return row?.state === "PUBLISHED";
      }),
    );
  }, [sectionPeople, sectionSubjects, sectionName]);

  const matrixEditable = !hasExistingMatrixMarks || isMatrixEditing;

  const sectionPublishSummary = useMemo(() => {
    const unpublishedSubjects: Array<{ id: string; name: string; unpublishedCount: number; readyCount: number }> = [];
    const unpublishedStudentIds = new Set<string>();

    sectionSubjects.forEach((subj) => {
      let unpub = 0;
      let ready = 0;
      sectionPeople.forEach(([enrollmentId]) => {
        const row = subj.rows.find((r) => r.enrollmentId === enrollmentId && r.section === sectionName);
        if (row?.state !== "PUBLISHED") {
          unpub += 1;
          unpublishedStudentIds.add(enrollmentId);
          if (row?.state === "VERIFIED") ready += 1;
        }
      });
      if (unpub > 0) {
        unpublishedSubjects.push({ id: subj.id, name: subj.name, unpublishedCount: unpub, readyCount: ready });
      }
    });

    return {
      unpublishedSubjects,
      unpublishedStudentsCount: unpublishedStudentIds.size,
    };
  }, [sectionSubjects, sectionPeople, sectionName]);

  // Clear drafts when switching exam, class, or section
  useEffect(() => {
    setMatrixDrafts({});
    setIsMatrixEditing(false);
  }, [exam?.id, classId, sectionName]);

  // Sync latest backend marks into matrixDrafts without wiping unsubmitted user edits
  useEffect(() => {
    if (!sectionPeople.length || !sectionSubjects.length) return;
    setMatrixDrafts((prev) => {
      const next: Record<string, Record<string, { marks: string; isAbsent: boolean }>> = { ...prev };
      sectionPeople.forEach(([enrollmentId]) => {
        next[enrollmentId] = next[enrollmentId] ? { ...next[enrollmentId] } : {};
        sectionSubjects.forEach((subj) => {
          if (next[enrollmentId][subj.id] === undefined) {
            const studentRow = subj.rows.find((r) => r.enrollmentId === enrollmentId && r.section === sectionName);
            next[enrollmentId][subj.id] = {
              marks: studentRow?.marks != null ? String(studentRow.marks) : "",
              isAbsent: Boolean(studentRow?.isAbsent),
            };
          }
        });
      });
      return next;
    });
  }, [sectionPeople, sectionSubjects, sectionName, review]);

  // Global counts across the entire exam
  const allReviewRows = review.flatMap((item) => item.subjects.filter((s) => s.status !== "REMOVED").flatMap((subject) => subject.rows));
  const readyCount = allReviewRows.filter((row) => row.state === "VERIFIED").length;
  const publishedCount = allReviewRows.filter((row) => row.state === "PUBLISHED").length;
  const pendingCount = allReviewRows.filter((row) => row.state === "SUBMITTED").length;
  const waitingCount = allReviewRows.filter((row) => row.state === "WAITING").length;

  // Selected subject for detailed marksheet
  const activeSubject = sectionSubjects.find((s) => s.id === selectedSubjectId) ?? null;
  const activeSubjectRoster = useMemo(() => {
    if (!activeSubject) return [];
    return activeSubject.rows.filter((row) => row.section === sectionName).sort((a, b) => a.rollNumber - b.rollNumber);
  }, [activeSubject, sectionName]);

  // Initialize drafts when editing single active subject
  useEffect(() => {
    if (!activeSubjectRoster.length) return;
    const next: Record<string, { marks: string; isAbsent: boolean }> = {};
    activeSubjectRoster.forEach((r) => {
      next[r.enrollmentId] = {
        marks: r.marks != null ? String(r.marks) : "",
        isAbsent: Boolean(r.isAbsent),
      };
    });
    setDrafts(next);
  }, [selectedSubjectId, isEditingMarks, activeSubjectRoster]);

  async function handleUnlockPublishedMarks() {
    if (!exam || !classId || !sectionName) return;
    setBusy(true);
    setError("");
    try {
      const res = await api<{ ok: boolean; unlocked: number }>(`/api/v1/exams/${exam.id}/unlock-section-marks`, {
        method: "POST",
        body: JSON.stringify({ classId, sectionName }),
      });
      setUnlockConfirmOpen(false);
      setIsMatrixEditing(true);
      setNotice(`Unlocked ${res.unlocked} mark(s) for editing. Parents and students will not see them until published again.`);
      setTick((t) => t + 1);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Failed to unlock published marks.");
    } finally {
      setBusy(false);
    }
  }

  // Bulk Matrix Marks Save (Save as Draft OR Save & Approve Now)
  async function handleSaveMatrixMarks(approveImmediately = false) {
    if (!exam) return;

    const entries: Array<{
      enrollmentId: string;
      marks: Array<{
        examSubjectId: string;
        marks: number | null;
        isAbsent: boolean;
        comment?: string;
      }>;
    }> = [];

    for (const [enrollmentId] of sectionPeople) {
      const studentDraft = matrixDrafts[enrollmentId] ?? {};
      const marksArr: Array<{ examSubjectId: string; marks: number | null; isAbsent: boolean; comment?: string }> = [];

      for (const subj of sectionSubjects) {
        const cell = studentDraft[subj.id];
        const studentRow = subj.rows.find((r) => r.enrollmentId === enrollmentId && r.section === sectionName);

        const isAbsent = cell?.isAbsent ?? Boolean(studentRow?.isAbsent);
        if (isAbsent) {
          marksArr.push({ examSubjectId: subj.id, marks: null, isAbsent: true });
          continue;
        }

        const rawVal = cell?.marks !== undefined ? cell.marks : (studentRow?.marks != null ? String(studentRow.marks) : "");
        if (rawVal !== "" && rawVal != null) {
          const cap = Math.min(100, subj.maxMarks || 100);
          const num = Number(rawVal);
          if (!Number.isFinite(num) || num < 0 || num > cap) {
            setError(`Marks for ${subj.name} must be between 0 and ${cap}.`);
            return;
          }
          marksArr.push({ examSubjectId: subj.id, marks: Math.round(num), isAbsent: false });
        }
      }

      if (marksArr.length > 0) {
        entries.push({ enrollmentId, marks: marksArr });
      }
    }

    if (entries.length === 0) {
      setError("Please enter valid marks for at least one student before saving.");
      return;
    }

    setBusy(true);
    setError("");
    try {
      const res = await api<{ message: string; saved: number }>(`/api/v1/exams/${exam.id}/bulk-matrix-marks`, {
        method: "POST",
        body: JSON.stringify({ entries, approveImmediately }),
      });

      const actionTitle = approveImmediately ? "Marks Approved & Certified" : "Marks Saved as Draft";
      const refCode = `REC-${new Date().getFullYear()}-${Math.random().toString(36).substring(2, 8).toUpperCase()}`;

      // Open the official confirmation receipt certificate!
      setSuccessReceipt({
        isOpen: true,
        title: actionTitle,
        actionLabel: approveImmediately ? "Immediate Official Approval" : "Draft Submission",
        referenceNo: refCode,
        academicYear: years.find((y) => y.id === yearId)?.name ?? "Current Academic Year",
        term: termLabel(exam.term),
        classLabel: currentClass?.label ?? "Selected Class",
        section: sectionName,
        studentsCount: entries.length,
        marksCount: res.saved,
        status: approveImmediately ? "APPROVED & VERIFIED" : "DRAFT SAVED",
        timestamp: new Date().toLocaleString("en-US", { dateStyle: "full", timeStyle: "medium" }),
        notes: approveImmediately
          ? "All entered student marks have been validated and approved with full administrative authority. They are ready to be published to student and parent portals."
          : "Draft marks have been securely recorded. You can continue reviewing or click 'Save & Approve Now' to finalize.",
      });

      setNotice(approveImmediately ? `Successfully saved and APPROVED ${res.saved} marks!` : `Saved ${res.saved} marks as draft.`);
      setMatrixDrafts({});
      setIsMatrixEditing(false);
      setTick((t) => t + 1);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Failed to save marks matrix.");
    } finally {
      setBusy(false);
    }
  }

  // Action: Save marks for single subject inspection
  async function handleSaveSingleSubjectMarks(approveImmediately = false) {
    if (!exam || !activeSubject) return;
    const rows: Array<{ enrollmentId: string; marks: number | null; isAbsent: boolean; comment: string }> = [];
    for (const row of activeSubjectRoster) {
      const draft = drafts[row.enrollmentId];
      if (!draft) continue;
      if (draft.isAbsent) {
        rows.push({ enrollmentId: row.enrollmentId, marks: null, isAbsent: true, comment: "" });
        continue;
      }
      if (draft.marks === "" || draft.marks == null) continue;
      const num = Number(draft.marks);
      if (!Number.isFinite(num) || num < 0 || num > activeSubject.maxMarks || num > 100) {
        setError(`Marks for ${row.student} must be between 0 and ${activeSubject.maxMarks}.`);
        return;
      }
      rows.push({ enrollmentId: row.enrollmentId, marks: Math.round(num), isAbsent: false, comment: "" });
    }

    if (!rows.length) {
      setError("Please enter valid marks or check Absent for at least one student.");
      return;
    }

    setBusy(true);
    setError("");
    try {
      const result = await api<{ saved: number }>(`/api/v1/exams/${exam.id}/admin-marks`, {
        method: "POST",
        body: JSON.stringify({ examSubjectId: activeSubject.id, rows }),
      });

      if (approveImmediately) {
        const freshReview = await api<{ classes: ReviewClass[] }>(`/api/v1/exams/${exam.id}/review`);
        const freshSubject = freshReview.classes.flatMap((c) => c.subjects).find((s) => s.id === activeSubject.id);
        const submittable = freshSubject?.rows.filter((r) => r.section === sectionName && r.state === "SUBMITTED" && r.id) ?? [];
        for (const item of submittable) {
          if (item.id) await api(`/api/v1/result-sheets/${item.id}/verify`, { method: "POST" });
        }
      }

      const refCode = `REC-${new Date().getFullYear()}-${Math.random().toString(36).substring(2, 8).toUpperCase()}`;
      setSuccessReceipt({
        isOpen: true,
        title: approveImmediately ? "Subject Marks Approved" : "Subject Marks Saved",
        actionLabel: approveImmediately ? "Subject Approval" : "Subject Draft",
        referenceNo: refCode,
        academicYear: years.find((y) => y.id === yearId)?.name ?? "Current Academic Year",
        term: termLabel(exam.term),
        classLabel: currentClass?.label ?? "Selected Class",
        section: sectionName,
        studentsCount: rows.length,
        marksCount: result.saved,
        status: approveImmediately ? "APPROVED & VERIFIED" : "DRAFT SAVED",
        timestamp: new Date().toLocaleString("en-US", { dateStyle: "full", timeStyle: "medium" }),
        notes: `Processed ${result.saved} student marks for subject "${activeSubject.name}".`,
      });

      setNotice(approveImmediately ? `Marks saved and APPROVED for ${activeSubject.name}.` : `Saved ${result.saved} student marks for ${activeSubject.name}.`);
      setIsEditingMarks(false);
      setTick((t) => t + 1);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Failed to save marks.");
    } finally {
      setBusy(false);
    }
  }

  // Action: Approve Entire Subject
  async function handleApproveSubject(subjId: string) {
    const target = currentClass?.subjects.find((s) => s.id === subjId);
    const submittable = target?.rows.filter((r) => r.section === sectionName && r.state === "SUBMITTED" && r.id && !r.issue) ?? [];
    if (!submittable.length) {
      setError("No submitted marks are awaiting approval for this subject.");
      return;
    }

    setBusy(true);
    setError("");
    try {
      for (const row of submittable) {
        if (row.id) await api(`/api/v1/result-sheets/${row.id}/verify`, { method: "POST" });
      }

      const refCode = `REC-${new Date().getFullYear()}-${Math.random().toString(36).substring(2, 8).toUpperCase()}`;
      setSuccessReceipt({
        isOpen: true,
        title: "Subject Approved & Verified",
        actionLabel: "Admin Subject Approval",
        referenceNo: refCode,
        academicYear: years.find((y) => y.id === yearId)?.name ?? "Current Academic Year",
        term: termLabel(exam?.term ?? "TERM_1"),
        classLabel: currentClass?.label ?? "Selected Class",
        section: sectionName,
        studentsCount: submittable.length,
        marksCount: submittable.length,
        status: "APPROVED & VERIFIED",
        timestamp: new Date().toLocaleString("en-US", { dateStyle: "full", timeStyle: "medium" }),
        notes: `Subject "${target?.name}" has been approved. All marks are locked and ready for portal publication.`,
      });

      setNotice(`Approved ${submittable.length} marks for ${target?.name}. Ready for publication!`);
      setTick((t) => t + 1);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Failed to approve subject marks.");
    } finally {
      setBusy(false);
    }
  }

  // Action: Submit Re-Exam Mark
  async function handleSubmitReExam() {
    if (!exam || !reExamTarget) return;
    const score = Number(reExamMarks);
    if (!Number.isFinite(score) || score < 0 || score > reExamTarget.maxMarks) {
      setError(`Re-exam score must be between 0 and ${reExamTarget.maxMarks}.`);
      return;
    }

    setBusy(true);
    setError("");
    try {
      await api(`/api/v1/exams/${exam.id}/re-exam`, {
        method: "POST",
        body: JSON.stringify({
          examSubjectId: reExamTarget.subjectId,
          enrollmentId: reExamTarget.enrollmentId,
          marks: Math.round(score),
        }),
      });

      const refCode = `REX-${new Date().getFullYear()}-${Math.random().toString(36).substring(2, 8).toUpperCase()}`;
      setSuccessReceipt({
        isOpen: true,
        title: "Re-Exam Mark Successfully Recorded",
        actionLabel: "Re-Exam / Makeup Entry",
        referenceNo: refCode,
        academicYear: years.find((y) => y.id === yearId)?.name ?? "Current Academic Year",
        term: termLabel(exam.term),
        classLabel: currentClass?.label ?? "Selected Class",
        section: sectionName,
        studentsCount: 1,
        marksCount: 1,
        status: "APPROVED & UPDATED",
        timestamp: new Date().toLocaleString("en-US", { dateStyle: "full", timeStyle: "medium" }),
        notes: `Recorded re-exam score of ${score}/${reExamTarget.maxMarks} for student ${reExamTarget.studentName} in ${reExamTarget.subjectName}. Totals & averages recalculated!`,
      });

      setNotice(`Re-exam mark of ${score}/${reExamTarget.maxMarks} saved for ${reExamTarget.studentName}.`);
      setReExamTarget(null);
      setReExamMarks("");
      setTick((t) => t + 1);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Failed to save re-exam.");
    } finally {
      setBusy(false);
    }
  }

  // Action: Add Subject to Exam for this Class
  async function handleAddSubjectToExam(subjId: string) {
    if (!exam || !classId) return;
    setBusy(true);
    setError("");
    try {
      await api(`/api/v1/exams/${exam.id}/subjects`, {
        method: "POST",
        body: JSON.stringify({
          classGroupId: classId,
          subjectId: subjId,
          maxMarks: exam.generalMax || 100,
          minMarks: exam.passMark && exam.passMark > 0 ? exam.passMark : Math.round((exam.generalMax || 100) / 2),
          termsScope: "BOTH_TERMS",
        }),
      });
      setNotice("Subject added to this examination successfully!");
      setTick((t) => t + 1);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Failed to add subject to examination.");
    } finally {
      setBusy(false);
    }
  }

  // Action: Remove Subject from Exam
  async function handleRemoveSubject() {
    if (!exam || !subjectToDelete) return;
    setBusy(true);
    setError("");
    try {
      await api(`/api/v1/exams/${exam.id}/subjects/${subjectToDelete.id}`, { method: "DELETE" });
      setNotice(`Subject "${subjectToDelete.name}" removed from exam. Student marks deleted and averages recalculated.`);
      setSubjectToDelete(null);
      if (selectedSubjectId === subjectToDelete.id) {
        setSelectedSubjectId(null);
      }
      setTick((t) => t + 1);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Failed to remove subject from exam.");
    } finally {
      setBusy(false);
    }
  }

  // Action: Confirm Publish
  async function handleConfirmPublish() {
    if (!exam) return;
    setBusy(true);
    setError("");
    try {
      const result = await api<PublishScope>(`/api/v1/exams/${exam.id}/publish-accepted`, { method: "POST" });
      setPreview(null);

      const refCode = `PUB-${new Date().getFullYear()}-${Math.random().toString(36).substring(2, 8).toUpperCase()}`;
      setSuccessReceipt({
        isOpen: true,
        title: "Examination Results Published to Portal",
        actionLabel: "Official Portal Publication",
        referenceNo: refCode,
        academicYear: years.find((y) => y.id === yearId)?.name ?? "Current Academic Year",
        term: termLabel(exam.term),
        classLabel: "All Configured Classes",
        section: "All Sections",
        studentsCount: result.classes,
        marksCount: result.studentResults,
        status: "PUBLISHED LIVE",
        timestamp: new Date().toLocaleString("en-US", { dateStyle: "full", timeStyle: "medium" }),
        notes: "Examination marks, report cards, class rankings, and academic averages are now officially visible on Student and Parent portals.",
      });

      setNotice(result.published ? `Successfully published ${result.studentResults} result records to student & parent portals!` : "All approved marks are already published.");
      setTick((t) => t + 1);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not publish results.");
    } finally {
      setBusy(false);
    }
  }

  // Filter students in Results Matrix
  const filteredPeople = useMemo(() => {
    if (!searchQuery.trim()) return sectionPeople;
    const q = searchQuery.toLowerCase();
    return sectionPeople.filter(([, p]) => p.name.toLowerCase().includes(q) || p.permanentId.toLowerCase().includes(q) || String(p.roll).includes(q));
  }, [sectionPeople, searchQuery]);

  // Paginated students for matrix view
  const totalPages = Math.ceil(filteredPeople.length / pageSize) || 1;
  const paginatedPeople = useMemo(() => {
    if (pageSize >= 100) return filteredPeople;
    const start = (currentPage - 1) * pageSize;
    return filteredPeople.slice(start, start + pageSize);
  }, [filteredPeople, currentPage, pageSize]);

  // Export Section CSV
  function exportSectionCSV() {
    const header = ["Roll", "Student Name", "Student ID", ...sectionSubjects.map((s) => `${s.name} (${s.maxMarks})`), `Total (${totalMaxMarks})`, "Percentage", "Grade", "Status"];
    const lines = sectionPeople.map(([enrollmentId, person]) => {
      const studentDraft = matrixDrafts[enrollmentId] ?? {};
      const subjectCols = sectionSubjects.map((s) => {
        const cell = studentDraft[s.id];
        if (cell?.isAbsent) return "ABS (0)";
        if (cell?.marks !== "" && cell?.marks != null) return String(cell.marks);
        const originalRow = s.rows.find((r) => r.enrollmentId === enrollmentId && r.section === sectionName);
        if (originalRow?.isAbsent) return "ABS (0)";
        if (originalRow?.marks != null) return String(originalRow.marks);
        return "—";
      });

      let totalObt = 0;
      let hasAny = false;
      sectionSubjects.forEach((s) => {
        const cell = studentDraft[s.id];
        if (cell?.isAbsent) {
          hasAny = true;
        } else if (cell?.marks !== "" && cell?.marks != null) {
          totalObt += Number(cell.marks) || 0;
          hasAny = true;
        } else {
          const originalRow = s.rows.find((r) => r.enrollmentId === enrollmentId && r.section === sectionName);
          if (originalRow?.isAbsent) {
            hasAny = true;
          } else if (originalRow?.marks != null) {
            totalObt += originalRow.marks;
            hasAny = true;
          }
        }
      });

      const pct = hasAny && totalMaxMarks > 0 ? (totalObt / totalMaxMarks) * 100 : null;
      const { grade } = calculateGrade(pct);
      const status = pct != null ? (pct >= 50 ? "PASS" : "FAIL") : "Draft";

      return [String(person.roll), person.name, person.permanentId, ...subjectCols, String(totalObt), pct != null ? `${pct.toFixed(1)}%` : "—", grade, status];
    });

    const csvContent = [header, ...lines].map((row) => row.map((cell) => `"${cell.replace(/"/g, '""')}"`).join(",")).join("\n");
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `Exam-Matrix-${currentClass?.label ?? "Class"}-Sec_${sectionName}-${exam?.term ?? "Term"}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  function exportSectionExcel() {
    const header = [
      "Roll",
      "Student Name",
      "Student ID",
      ...sectionSubjects.map((s) => `${s.name} (${Math.min(100, s.maxMarks || 100)})`),
    ];
    const rows = sectionPeople.map(([enrollmentId, person]) => {
      const studentDraft = matrixDrafts[enrollmentId] ?? {};
      const subjectCols = sectionSubjects.map((s) => {
        const cell = studentDraft[s.id];
        if (cell?.isAbsent) return "ABS";
        if (cell?.marks !== "" && cell?.marks != null) return Number(cell.marks);
        const originalRow = s.rows.find((r) => r.enrollmentId === enrollmentId && r.section === sectionName);
        if (originalRow?.isAbsent) return "ABS";
        if (originalRow?.marks != null) return originalRow.marks;
        return "";
      });
      return [person.roll, person.name, person.permanentId, ...subjectCols];
    });
    const worksheet = XLSX.utils.aoa_to_sheet([header, ...rows]);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, `Section ${sectionName}`.slice(0, 31));
    XLSX.writeFile(
      workbook,
      `Marks-Template-${currentClass?.label ?? "Class"}-Sec_${sectionName}-${exam?.term ?? "Term"}.xlsx`,
    );
  }

  async function handleImportExcel(file: File) {
    setError("");
    setNotice("");
    if (!sectionPeople.length || !sectionSubjects.length) {
      setError("Select a class and section with students and subjects first.");
      return;
    }
    try {
      const buffer = await file.arrayBuffer();
      const workbook = XLSX.read(buffer, { type: "array" });
      const firstSheetName = workbook.SheetNames[0];
      if (!firstSheetName) {
        setError("The uploaded Excel file has no sheets.");
        return;
      }
      const sheet = workbook.Sheets[firstSheetName];
      const rawRows = XLSX.utils.sheet_to_json<Array<string | number>>(sheet, { header: 1, defval: "" });
      if (rawRows.length < 2) {
        setError("The Excel file must include a header row and at least one student row.");
        return;
      }

      const normalizeHeader = (val: unknown) =>
        String(val ?? "")
          .trim()
          .replace(/\s*\(\d+\)\s*$/i, "")
          .toLowerCase();

      const headers = rawRows[0].map((cell) => normalizeHeader(cell));
      const idColIdx = headers.findIndex((h) => h === "student id" || h === "permanent id" || h === "id" || h === "studentid");
      const rollColIdx = headers.findIndex((h) => h === "roll" || h === "roll #" || h === "roll number");
      const nameColIdx = headers.findIndex((h) => h === "student name" || h === "name" || h === "student");

      if (idColIdx === -1 && rollColIdx === -1 && nameColIdx === -1) {
        setError("Could not find a 'Student ID', 'Roll', or 'Student Name' column in the Excel header.");
        return;
      }

      const subjectColMap: Array<{ colIdx: number; subject: (typeof sectionSubjects)[number] }> = [];
      sectionSubjects.forEach((subj) => {
        const targetName = subj.name.trim().toLowerCase();
        const colIdx = headers.findIndex((h) => h === targetName);
        if (colIdx !== -1) {
          subjectColMap.push({ colIdx, subject: subj });
        }
      });

      if (!subjectColMap.length) {
        setError("No matching subject columns were found in the Excel header. Download the Excel template first to see the exact column names.");
        return;
      }

      const byPermanentId = new Map(sectionPeople.map(([eid, p]) => [p.permanentId.trim().toLowerCase(), eid]));
      const byRoll = new Map(sectionPeople.map(([eid, p]) => [String(p.roll).trim(), eid]));
      const byName = new Map(sectionPeople.map(([eid, p]) => [p.name.trim().toLowerCase(), eid]));

      const nextDrafts: Record<string, Record<string, { marks: string; isAbsent: boolean }>> = { ...matrixDrafts };
      let importedCells = 0;
      let matchedStudents = 0;
      const warnings: string[] = [];

      for (let r = 1; r < rawRows.length; r += 1) {
        const row = rawRows[r];
        if (!row || row.every((cell) => String(cell ?? "").trim() === "")) continue;

        const rawId = idColIdx !== -1 ? String(row[idColIdx] ?? "").trim().toLowerCase() : "";
        const rawRoll = rollColIdx !== -1 ? String(row[rollColIdx] ?? "").trim() : "";
        const rawName = nameColIdx !== -1 ? String(row[nameColIdx] ?? "").trim().toLowerCase() : "";

        const enrollmentId =
          (rawId ? byPermanentId.get(rawId) : undefined) ??
          (rawRoll ? byRoll.get(rawRoll) : undefined) ??
          (rawName ? byName.get(rawName) : undefined);

        if (!enrollmentId) {
          warnings.push(`Row ${r + 1}: student not matched (${rawId || rawName || rawRoll || "empty"}).`);
          continue;
        }

        matchedStudents += 1;
        nextDrafts[enrollmentId] = { ...(nextDrafts[enrollmentId] ?? {}) };

        for (const { colIdx, subject } of subjectColMap) {
          const rawCell = row[colIdx];
          const text = String(rawCell ?? "").trim();
          if (text === "" || text === "—" || text === "-") continue;

          if (/^(abs|absent|abs\s*\(0\))$/i.test(text)) {
            nextDrafts[enrollmentId][subject.id] = { marks: "", isAbsent: true };
            importedCells += 1;
            continue;
          }

          const num = Number(text);
          const cap = Math.min(100, subject.maxMarks || 100);
          if (!Number.isFinite(num) || num < 0 || num > cap) {
            warnings.push(`Row ${r + 1} (${subject.name}): "${text}" must be 0-${cap}.`);
            continue;
          }

          nextDrafts[enrollmentId][subject.id] = { marks: String(Math.round(num)), isAbsent: false };
          importedCells += 1;
        }
      }

      if (importedCells === 0) {
        setError(warnings[0] ?? "No valid marks found in the uploaded file.");
        return;
      }

      setMatrixDrafts(nextDrafts);
      setIsMatrixEditing(true);
      setNotice(
        `Imported ${importedCells} mark(s) for ${matchedStudents} student(s) from "${file.name}". Review the table and click 'Save as Draft' or 'Save & Approve Now'.${warnings.length ? ` (${warnings.length} skipped: ${warnings.slice(0, 2).join(" ")})` : ""
        }`,
      );
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not read the uploaded Excel file.");
    }
  }

  // Clear all marks in matrix with confirmation
  function handleClearAllMarks() {
    const next: Record<string, Record<string, { marks: string; isAbsent: boolean }>> = {};
    sectionPeople.forEach(([enrollmentId]) => {
      next[enrollmentId] = {};
      sectionSubjects.forEach((s) => {
        next[enrollmentId][s.id] = { marks: "", isAbsent: false };
      });
    });
    setMatrixDrafts(next);
    setClearConfirmOpen(false);
    setNotice("All entered marks in this section grid have been cleared locally. Click 'Save as Draft' or 'Save & Approve' to persist changes.");
  }

  return (
    <div className="space-y-4 pb-14">
      {/* 1. COMPACT RESPONSIVE HEADER & FILTER BAR */}
      <section className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm sm:p-4">
        <div className="flex flex-col justify-between gap-3 border-b border-slate-100 pb-3.5 lg:flex-row lg:items-center">
          <div className="min-w-0">
            <h1 className="text-base font-extrabold text-slate-900 sm:text-lg">
              School Examination Board
            </h1>
            <p className="mt-0.5 text-xs text-slate-500">
              Manage class marks, review entries, and publish verified results.
            </p>
          </div>

          {/* COMPACT VISIBLE PUBLISH RESULTS BUTTON + COUNTS */}
          <div className="flex flex-wrap items-center gap-3 lg:justify-end">
            <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-600">
              <span className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-2 py-0.5 font-semibold text-emerald-700 border border-emerald-200">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                {publishedCount} Published
              </span>
              <span className="inline-flex items-center gap-1 rounded-lg bg-indigo-50 px-2 py-0.5 font-semibold text-indigo-700 border border-indigo-200">
                <span className="h-1.5 w-1.5 rounded-full bg-indigo-500" />
                {readyCount} Ready
              </span>
              <span className="inline-flex items-center gap-1 rounded-lg bg-amber-50 px-2 py-0.5 font-semibold text-amber-700 border border-amber-200">
                <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
                {pendingCount + waitingCount} Pending
              </span>
            </div>

            {pendingApprovalRowIds.length > 0 && (
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleApproveSelectedOrAll()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-blue-500 shadow-sm transition-all disabled:opacity-50 shrink-0"
              >
                <CheckCheck className="h-3.5 w-3.5" />
                <span>{selectedEnrollmentIds.length > 0 ? "Approve Selected" : "Approve All"}</span>
                <span className="rounded-full bg-white/20 px-1.5 py-0.5 text-[10px] font-extrabold">
                  {pendingApprovalRowIds.length}
                </span>
              </button>
            )}

            <button
              type="button"
              disabled={!exam || busy || readyCount === 0}
              onClick={() => {
                if (!exam) return;
                setBusy(true);
                api<PublishScope>(`/api/v1/exams/${exam.id}/publish-preview`)
                  .then(setPreview)
                  .catch((caught: unknown) => setError(caught instanceof Error ? caught.message : "Could not fetch publish scope."))
                  .finally(() => setBusy(false));
              }}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition-all duration-200 shrink-0 ${readyCount > 0
                ? "bg-emerald-600 text-white hover:bg-emerald-500 shadow-sm shadow-emerald-600/25 active:scale-95"
                : "bg-indigo-600 text-white/95 opacity-85 cursor-not-allowed shadow-xs"
                }`}
            >
              <Send className="h-3.5 w-3.5" />
              <span>Publish Results</span>
              <span className={`rounded-full px-1.5 py-0.5 text-[10px] font-extrabold ${readyCount > 0 ? "bg-white text-emerald-700" : "bg-white/20 text-white"
                }`}>
                {readyCount}
              </span>
            </button>
          </div>
        </div>

        {/* COMPACT FILTER BAR WITH 4 SELECTORS AND RIGHT SUMMARY CHIP */}
        <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-5 lg:items-end">
          <div>
            <label className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block">
              1. Academic Year
            </label>
            <select
              className={`${inputCls} mt-1 w-full text-xs font-bold py-1.5`}
              value={yearId}
              onChange={(e) => {
                setYearId(e.target.value);
                setSelectedSubjectId(null);
              }}
            >
              {years.map((item) => (
                <option key={item.id} value={item.id}>{item.name} {item.isCurrent ? "(Active)" : ""}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block">
              2. Exam Term
            </label>
            <select
              className={`${inputCls} mt-1 w-full text-xs font-bold py-1.5`}
              value={exam?.term ?? ""}
              onChange={(e) => {
                setTerm(e.target.value);
                setSelectedSubjectId(null);
              }}
            >
              {yearExams.map((item) => (
                <option key={item.id} value={item.term}>{termLabel(item.term)}</option>
              ))}
              {!yearExams.length && <option value="">No exam created yet</option>}
            </select>
          </div>

          <div>
            <label className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block">
              3. Class / Form
            </label>
            <select
              className={`${inputCls} mt-1 w-full text-xs font-bold py-1.5`}
              value={classId}
              onChange={(e) => {
                setClassId(e.target.value);
                setSectionName("");
                setSelectedSubjectId(null);
              }}
            >
              <option value="">Select Class</option>
              {classes.map((item) => (
                <option key={item.id} value={item.id}>{item.label}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block">
              4. Section
            </label>
            <select
              className={`${inputCls} mt-1 w-full text-xs font-bold py-1.5`}
              value={sectionName}
              onChange={(e) => {
                setSectionName(e.target.value);
                setSelectedSubjectId(null);
              }}
            >
              <option value="">Select Section</option>
              {sections.map((name) => (
                <option key={name} value={name}>Section {name}</option>
              ))}
            </select>
          </div>

          {/* RIGHT SUMMARY PILL CARD */}
          <div className="flex items-center justify-center rounded-xl bg-indigo-50/70 border border-indigo-100 px-3 py-2 text-center sm:col-span-2 lg:col-span-1">
            <div className="flex items-center gap-2 text-xs font-bold text-indigo-950">
              <Users className="h-3.5 w-3.5 text-indigo-600 shrink-0" />
              <span>Students: <strong>{sectionPeople.length}</strong></span>
              <span className="text-indigo-300">|</span>
              <span>Subjects: <strong>{sectionSubjects.length}</strong></span>
            </div>
          </div>
        </div>
      </section>

      {/* FEEDBACK BANNERS */}
      {notice && (
        <div className="flex items-center justify-between rounded-2xl border border-emerald-200 bg-emerald-50 px-5 py-3.5 text-emerald-900 shadow-sm animate-in fade-in">
          <div className="flex items-center gap-3">
            <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0" />
            <p className="text-sm font-semibold">{notice}</p>
          </div>
          <button type="button" onClick={() => setNotice("")} className="text-emerald-700 hover:text-emerald-950 p-1"><X className="h-4 w-4" /></button>
        </div>
      )}
      {error && (
        <div className="flex items-center justify-between rounded-2xl border border-rose-200 bg-rose-50 px-5 py-3.5 text-rose-900 shadow-sm animate-in fade-in">
          <div className="flex items-center gap-3">
            <AlertCircle className="h-5 w-5 text-rose-600 shrink-0" />
            <p className="text-sm font-semibold">{error}</p>
          </div>
          <button type="button" onClick={() => setError("")} className="text-rose-700 hover:text-rose-950 p-1"><X className="h-4 w-4" /></button>
        </div>
      )}

      {/* 2. UNIFIED SECTION TOOLBAR (SINGLE CLEAN VIEW) */}
      {exam && classId && sectionName && (
        <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-sm">
          <div className="flex flex-wrap items-center gap-2.5 text-xs">
            <span className="inline-flex items-center gap-1.5 font-extrabold text-slate-900">
              <BookOpen className="h-4 w-4 text-indigo-600" />
              {currentClass?.label ?? "Class"} · Section {sectionName}
            </span>
            <span className="rounded-lg bg-slate-100 px-2.5 py-1 font-bold text-slate-700">
              Total Students: {sectionPeople.length}
            </span>
            <span className="rounded-lg bg-indigo-50 px-2.5 py-1 font-bold text-indigo-700 border border-indigo-100">
              Subjects: {sectionSubjects.length}
            </span>
            {missingExamSubjects.length > 0 && (
              <select
                defaultValue=""
                disabled={busy}
                onChange={(e) => {
                  if (e.target.value) {
                    void handleAddSubjectToExam(e.target.value);
                    e.target.value = "";
                  }
                }}
                className="rounded-xl border border-indigo-200 bg-indigo-50/50 px-2.5 py-1 text-xs font-bold text-indigo-700 focus:outline-none"
              >
                <option value="" disabled>+ Add Section Subject...</option>
                {missingExamSubjects.map((s) => (
                  <option key={s.id} value={s.id}>+ {s.name}</option>
                ))}
              </select>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {sectionPeople.length > 0 && (
              <button
                type="button"
                onClick={() =>
                  setSelectedEnrollmentIds((prev) =>
                    prev.length === paginatedPeople.length ? [] : paginatedPeople.map(([id]) => id)
                  )
                }
                className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
              >
                {selectedEnrollmentIds.length === paginatedPeople.length && paginatedPeople.length > 0 ? "Deselect All" : "Select All"}
              </button>
            )}
            {exam && sectionSubjects.length > 0 && sectionPeople.length > 0 && (
              hasExistingMatrixMarks && !isMatrixEditing ? (
                <div className="flex items-center gap-2">
                  {allMatrixPublished && (
                    <span className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-700">
                      <CheckCheck className="h-3.5 w-3.5" /> Published
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setError("");
                      setIsMatrixEditing(true);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-1.5 text-xs font-bold text-white shadow-sm hover:bg-indigo-500 transition-colors"
                  >
                    <Pencil className="h-3.5 w-3.5" /> Edit Marks
                  </button>
                </div>
              ) : hasExistingMatrixMarks && isMatrixEditing ? (
                <button
                  type="button"
                  onClick={() => {
                    setIsMatrixEditing(false);
                    setMatrixDrafts({});
                    setError("");
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50 transition-colors"
                >
                  <X className="h-3.5 w-3.5" /> Cancel Edit
                </button>
              ) : null
            )}
          </div>
        </section>
      )}

      {loading ? (
        <div className="grid place-items-center py-20">
          <div className="flex flex-col items-center gap-3">
            <div className="h-10 w-10 animate-spin rounded-full border-4 border-indigo-600 border-t-transparent" />
            <p className="text-sm font-semibold text-slate-600">Loading examination marks...</p>
          </div>
        </div>
      ) : !exam ? (
        <div className="rounded-3xl border border-dashed border-slate-300 bg-white p-12 text-center">
          <ShieldAlert className="mx-auto h-12 w-12 text-slate-400" />
          <h3 className="mt-3 text-lg font-bold text-slate-800">No Exam Created for Selected Term</h3>
          <p className="mt-1 text-sm text-slate-500 max-w-md mx-auto">
            Please configure the exam in the Exams tab first.
          </p>
        </div>
      ) : !classId || !sectionName ? (
        <div className="rounded-3xl border border-dashed border-slate-300 bg-white p-12 text-center">
          <Filter className="mx-auto h-10 w-10 text-slate-400" />
          <h3 className="mt-3 text-lg font-bold text-slate-800">Select Class and Section</h3>
          <p className="mt-1 text-sm text-slate-500 max-w-md mx-auto">
            Please choose a Class / Form and Section from the filters above to inspect its specific subjects and results.
          </p>
        </div>
      ) : selectedSubjectId && activeSubject ? (
        /* 3. DEDICATED SINGLE SUBJECT MARKSHEET (VIEW-ONLY BY DEFAULT, CLICK EDIT TO MODIFY) */
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-5 py-4 shadow-sm">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => {
                  setSelectedSubjectId(null);
                  setIsEditingMarks(false);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
              >
                <ArrowLeft className="h-3.5 w-3.5" /> Back to Matrix
              </button>
              <div>
                <h2 className="text-base sm:text-lg font-bold text-slate-900">
                  {activeSubject.name} <span className="text-slate-400 font-normal">({currentClass?.label} · Section {sectionName})</span>
                </h2>
                <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-slate-600">
                  <span className="rounded-md bg-blue-50 px-2 py-0.5 font-semibold text-blue-700 border border-blue-100">
                    {termLabel(exam.term)}
                  </span>
                  <span className="rounded-md bg-slate-100 px-2 py-0.5 font-semibold text-slate-700">
                    Section {sectionName} · {activeSubjectRoster.length} Students
                  </span>
                  <span className="rounded-md bg-indigo-50 px-2 py-0.5 font-semibold text-indigo-700 border border-indigo-100">
                    Max Marks: {activeSubject.maxMarks}
                  </span>
                  <span>Teacher: <strong className="text-slate-800">{activeSubject.teacher ?? "No teacher assigned"}</strong></span>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {activeSubjectRoster.length > 0 && activeSubjectRoster.every((r) => r.state === "PUBLISHED") && (
                <span className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-bold text-emerald-800">
                  <CheckCheck className="h-3.5 w-3.5 text-emerald-600" /> Published
                </span>
              )}
              {!isEditingMarks ? (
                <>
                  <button
                    type="button"
                    onClick={() => setIsEditingMarks(true)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-bold text-white hover:bg-indigo-500 shadow-sm transition-all cursor-pointer"
                  >
                    <Pencil className="h-3.5 w-3.5" /> Edit Marks
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleApproveSubject(activeSubject.id)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-500 shadow-sm transition-all disabled:opacity-50"
                  >
                    <CheckCheck className="h-3.5 w-3.5" /> Approve Subject Marks
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => setIsEditingMarks(false)}
                    className="rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
                  >
                    Cancel Edit
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleSaveSingleSubjectMarks(false)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3.5 py-2 text-xs font-bold text-indigo-700 hover:bg-indigo-100"
                  >
                    <Save className="h-3.5 w-3.5" /> Save Changes
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleSaveSingleSubjectMarks(true)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-500 shadow-sm"
                  >
                    <CheckCheck className="h-3.5 w-3.5" /> Save & Approve Now
                  </button>
                </>
              )}
            </div>
          </div>

          <div className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
            <div className="overflow-x-auto">
              <table className="min-w-full text-left text-sm">
                <thead className="bg-slate-50 text-xs font-bold uppercase tracking-wider text-slate-600 border-b border-slate-200">
                  <tr className="whitespace-nowrap">
                    <th className="px-4 py-3.5 w-12 whitespace-nowrap">Roll</th>
                    <th className="px-4 py-3.5 min-w-[220px] whitespace-nowrap">Student Details</th>
                    <th className="px-4 py-3.5 text-center whitespace-nowrap">Marks (Max {activeSubject.maxMarks})</th>
                    <th className="px-4 py-3.5 text-center whitespace-nowrap">Absent?</th>
                    <th className="px-4 py-3.5 text-center whitespace-nowrap">Percentage</th>
                    <th className="px-4 py-3.5 text-center whitespace-nowrap">Grade</th>
                    <th className="px-4 py-3.5 text-center whitespace-nowrap">Status</th>
                    <th className="px-4 py-3.5 text-right whitespace-nowrap">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {activeSubjectRoster.map((row) => {
                    const currentDraft = drafts[row.enrollmentId] ?? { marks: row.marks != null ? String(row.marks) : "", isAbsent: Boolean(row.isAbsent) };
                    const isAbsent = isEditingMarks ? currentDraft.isAbsent : row.isAbsent;
                    const displayMarks = isEditingMarks ? (isAbsent ? "" : currentDraft.marks) : (row.isAbsent ? null : row.marks);
                    const num = Number(isEditingMarks ? currentDraft.marks : row.marks);
                    const hasValidNum = !isAbsent && Number.isFinite(num) && (isEditingMarks ? currentDraft.marks !== "" : row.marks != null);
                    const pct = hasValidNum ? Math.round((num / activeSubject.maxMarks) * 100) : null;
                    const { grade, color: gradeColor } = calculateGrade(isAbsent ? 0 : pct);

                    return (
                      <tr key={row.enrollmentId} className="hover:bg-slate-50/50">
                        <td className="px-4 py-3 text-xs font-bold text-slate-400">{row.rollNumber}</td>
                        <td className="px-4 py-3">
                          <p className="font-bold text-slate-900">{row.student}</p>
                          <p className="text-[11px] font-mono text-slate-500">ID: {row.permanentId}</p>
                        </td>

                        <td className="px-4 py-3 text-center">
                          {isEditingMarks ? (
                            <input
                              type="number"
                              min={0}
                              max={activeSubject.maxMarks}
                              disabled={isAbsent}
                              placeholder={isAbsent ? "ABS" : "0"}
                              value={displayMarks ?? ""}
                              onChange={(e) => {
                                const val = e.target.value;
                                const check = validateMarkInput(val, activeSubject.maxMarks);
                                if (!check.valid) {
                                  setError(check.message ?? "Marks must be between 0 and 100.");
                                  return;
                                }
                                setError("");
                                setDrafts((prev) => ({
                                  ...prev,
                                  [row.enrollmentId]: { ...prev[row.enrollmentId], marks: val, isAbsent: false },
                                }));
                              }}
                              className={`w-24 text-center font-bold text-base ${inputCls} ${isAbsent ? "bg-slate-100 cursor-not-allowed text-slate-400" : ""
                                }`}
                            />
                          ) : isAbsent ? (
                            <span className="inline-flex items-center gap-1 rounded-lg bg-rose-50 px-2.5 py-1 text-xs font-bold text-rose-700 border border-rose-200">
                              ABS (0)
                            </span>
                          ) : row.isReExam ? (
                            <span className="inline-flex items-center gap-1 rounded-lg bg-purple-50 px-2.5 py-1 text-xs font-bold text-purple-700 border border-purple-200">
                              <Sparkles className="h-3 w-3 text-purple-600" /> {row.marks} <span className="text-[9px] text-purple-600 font-normal">(Re-Exam)</span>
                            </span>
                          ) : row.marks != null ? (
                            <span className="font-bold text-slate-900 text-base">{row.marks}</span>
                          ) : (
                            <span className="text-xs italic text-slate-400">Not entered</span>
                          )}
                        </td>

                        <td className="px-4 py-3 text-center">
                          {isEditingMarks ? (
                            <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-semibold text-slate-700">
                              <input
                                type="checkbox"
                                checked={isAbsent}
                                onChange={(e) => {
                                  const checked = e.target.checked;
                                  setDrafts((prev) => ({
                                    ...prev,
                                    [row.enrollmentId]: { marks: checked ? "" : prev[row.enrollmentId]?.marks ?? "", isAbsent: checked },
                                  }));
                                }}
                                className="h-4 w-4 rounded accent-rose-600"
                              />
                              <span className={isAbsent ? "text-rose-700 font-bold" : ""}>Absent</span>
                            </label>
                          ) : isAbsent ? (
                            <span className="text-xs font-bold text-rose-600">Yes (0 Marks)</span>
                          ) : (
                            <span className="text-xs text-slate-400">No</span>
                          )}
                        </td>

                        <td className="px-4 py-3 text-center font-bold text-slate-800">
                          {isAbsent ? (
                            <span className="text-xs text-rose-600 font-bold">0%</span>
                          ) : pct != null ? (
                            `${pct}%`
                          ) : (
                            "—"
                          )}
                        </td>

                        <td className="px-4 py-3 text-center">
                          <span className={`inline-block rounded-lg px-2.5 py-0.5 text-xs font-bold border ${gradeColor}`}>
                            {grade}
                          </span>
                        </td>

                        <td className="px-4 py-3 text-center">
                          <span className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold ${row.state === "PUBLISHED" ? "bg-emerald-50 text-emerald-700 border border-emerald-200" :
                            row.state === "VERIFIED" ? "bg-indigo-50 text-indigo-700 border border-indigo-200" :
                              row.state === "SUBMITTED" ? "bg-blue-50 text-blue-700 border border-blue-200" :
                                "bg-slate-100 text-slate-600"
                            }`}>
                            {row.state === "PUBLISHED" ? "Published" : row.state === "VERIFIED" ? "Approved" : row.state === "SUBMITTED" ? "Submitted" : "Draft"}
                          </span>
                        </td>

                        <td className="px-4 py-3 text-right">
                          <button
                            type="button"
                            onClick={() => {
                              setReExamTarget({
                                studentName: row.student,
                                permanentId: row.permanentId,
                                enrollmentId: row.enrollmentId,
                                subjectId: activeSubject.id,
                                subjectName: activeSubject.name,
                                maxMarks: activeSubject.maxMarks,
                                currentMarks: row.marks,
                                isAbsent: row.isAbsent,
                              });
                              setReExamMarks(row.marks != null ? String(row.marks) : "");
                            }}
                            className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-bold text-slate-700 hover:bg-indigo-50 hover:text-indigo-700 transition-colors"
                          >
                            <RotateCcw className="h-3 w-3" /> Re-Exam
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      ) : activeTab === "subjects_table" ? (
        /* 4. SUBJECTS OVERVIEW TABLE */
        <section className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
          <div className="border-b border-slate-100 px-6 py-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Subjects in {currentClass?.label} · Section {sectionName}
              </h2>
              <p className="text-xs text-slate-500">
                Click "Open Marksheet" on any subject to inspect, lock/unlock edit mode, or approve marks individually.
              </p>
            </div>
            <span className="text-xs font-bold text-slate-600 rounded-lg bg-slate-100 px-3 py-1">
              Total: {sectionSubjects.length} Subjects
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="min-w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs font-bold uppercase tracking-wider text-slate-600 border-b border-slate-200">
                <tr>
                  <th className="px-3.5 py-3 w-10">#</th>
                  <th className="px-3.5 py-3 min-w-[140px]">Subject Name</th>
                  <th className="px-3.5 py-3 min-w-[100px]">Term</th>
                  <th className="px-3.5 py-3 min-w-[130px]">Teacher</th>
                  <th className="px-3 py-3 text-center">Max</th>
                  <th className="px-3 py-3 text-center">Entered</th>
                  <th className="px-3 py-3 text-center">Status</th>
                  <th className="px-3.5 py-3 text-right min-w-[160px]">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {sectionSubjects.map((subj, idx) => {
                  const subjectRows = subj.rows.filter((r) => r.section === sectionName);
                  const totalStudents = subjectRows.length;
                  const enteredCount = subjectRows.filter((r) => r.marks != null || r.isAbsent).length;
                  const approvedCount = subjectRows.filter((r) => r.state === "VERIFIED" || r.state === "PUBLISHED").length;
                  const publishedRowsCount = subjectRows.filter((r) => r.state === "PUBLISHED").length;
                  const isFullyApproved = totalStudents > 0 && approvedCount === totalStudents;
                  const isFullyPublished = totalStudents > 0 && publishedRowsCount === totalStudents;
                  const isT1Only = subj.termsScope === "TERM_1_ONLY" || (subj.inTerm1 && !subj.inTerm2);
                  const isT2Only = subj.termsScope === "TERM_2_ONLY" || (!subj.inTerm1 && subj.inTerm2);

                  return (
                    <tr key={subj.id} className="hover:bg-indigo-50/20 transition-colors">
                      <td className="px-3.5 py-3 text-xs font-bold text-slate-400">{idx + 1}</td>
                      <td className="px-3.5 py-3">
                        <span className="font-extrabold text-slate-900 text-sm">{subj.name}</span>
                      </td>
                      <td className="px-3.5 py-3 whitespace-nowrap">
                        {isT1Only ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-sky-50 border border-sky-200 px-2 py-0.5 text-[11px] font-bold text-sky-700">
                            Term 1 Only
                          </span>
                        ) : isT2Only ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-purple-50 border border-purple-200 px-2 py-0.5 text-[11px] font-bold text-purple-700">
                            Term 2 Only
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[11px] font-bold text-emerald-700">
                            T1 & T2
                          </span>
                        )}
                      </td>
                      <td className="px-3.5 py-3">
                        <div className="flex items-center gap-1.5">
                          <span className="grid h-6 w-6 shrink-0 place-items-center rounded-lg bg-indigo-50 text-indigo-700">
                            <User className="h-3 w-3" />
                          </span>
                          <span className="font-semibold text-slate-800 text-xs truncate max-w-[140px]">
                            {subj.teacher ?? <span className="text-slate-400 font-normal italic">Unassigned</span>}
                          </span>
                        </div>
                      </td>
                      <td className="px-3 py-3 text-center font-bold text-slate-700 text-xs">{subj.maxMarks}</td>
                      <td className="px-3 py-3 text-center whitespace-nowrap">
                        <span className="font-bold text-xs text-slate-800">{enteredCount} / {totalStudents}</span>
                        {publishedRowsCount < totalStudents && (
                          <span className="block text-[10px] font-semibold text-amber-600">
                            {totalStudents - publishedRowsCount} unpublished
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-3 text-center whitespace-nowrap">
                        {isFullyPublished ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-emerald-700 border border-emerald-200">
                            <Eye className="h-3 w-3" /> Published
                          </span>
                        ) : isFullyApproved ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2.5 py-1 text-[11px] font-bold text-indigo-700 border border-indigo-200">
                            <CheckCircle2 className="h-3 w-3" /> Approved (Unpublished)
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-1 text-[11px] font-bold text-amber-700 border border-amber-200">
                            <Clock className="h-3 w-3" /> Unpublished ({publishedRowsCount}/{totalStudents})
                          </span>
                        )}
                      </td>
                      <td className="px-3.5 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              const hasSubjectMarks = subj.rows.some(
                                (r) => r.section === sectionName && (r.marks != null || r.isAbsent),
                              );
                              setSelectedSubjectId(subj.id);
                              setIsEditingMarks(!hasSubjectMarks);
                            }}
                            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-50 px-2.5 py-1.5 text-xs font-bold text-indigo-700 hover:bg-indigo-100 border border-indigo-200 transition-colors"
                          >
                            <Eye className="h-3.5 w-3.5" /> Open Marksheet
                          </button>
                          {enteredCount > approvedCount && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleApproveSubject(subj.id)}
                              className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-500 shadow-sm transition-colors"
                            >
                              <Check className="h-3.5 w-3.5" /> Approve
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setSubjectToDelete({ id: subj.id, name: subj.name, classLabel: currentClass?.label ?? "Class" })}
                            title="Remove subject from this exam"
                            className="inline-flex items-center gap-1 rounded-xl border border-rose-200 px-2.5 py-1.5 text-xs font-bold text-rose-600 hover:bg-rose-50 transition-colors"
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
        </section>
      ) : (
        /* 5. PRIMARY WORKSPACE: UNIFIED RESPONSIVE MARKS & RESULTS */
        <section className="space-y-3">
          {/* Mobile Cards View */}
          <div className="grid gap-3 md:hidden">
            {paginatedPeople.map(([enrollmentId, person]) => {
              const studentDraft = matrixDrafts[enrollmentId] ?? {};
              let totalObtained = 0;
              let enteredSubjectsCount = 0;
              let allApproved = true;
              let allPublished = true;
              sectionSubjects.forEach((s) => {
                const cell = studentDraft[s.id];
                const originalRow = s.rows.find((r) => r.enrollmentId === enrollmentId && r.section === sectionName);
                if (originalRow?.state !== "PUBLISHED") allPublished = false;
                if (originalRow?.state !== "VERIFIED" && originalRow?.state !== "PUBLISHED") allApproved = false;
                if (cell?.isAbsent) enteredSubjectsCount++;
                else if (cell?.marks !== "" && cell?.marks != null) {
                  const num = Number(cell.marks);
                  if (Number.isFinite(num)) { totalObtained += num; enteredSubjectsCount++; }
                } else if (originalRow?.isAbsent) enteredSubjectsCount++;
                else if (originalRow?.marks != null) { totalObtained += originalRow.marks; enteredSubjectsCount++; }
              });
              const pct = enteredSubjectsCount > 0 && totalMaxMarks > 0 ? (totalObtained / totalMaxMarks) * 100 : null;
              const { grade, color: gradeColor } = calculateGrade(pct);
              const checked = selectedEnrollmentIds.includes(enrollmentId);
              return (
                <div key={enrollmentId} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <label className="flex items-start gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) =>
                          setSelectedEnrollmentIds((prev) =>
                            e.target.checked ? [...prev, enrollmentId] : prev.filter((id) => id !== enrollmentId)
                          )
                        }
                        className="mt-1 h-4 w-4 rounded accent-indigo-600"
                      />
                      <div>
                        <p className="font-extrabold text-slate-900 text-sm">{person.name}</p>
                        <p className="text-[11px] font-mono text-slate-500">ID: {person.permanentId} · Roll {person.roll}</p>
                      </div>
                    </label>
                    <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold border ${allPublished && enteredSubjectsCount === sectionSubjects.length ? "bg-emerald-50 text-emerald-700 border-emerald-200" : allApproved && enteredSubjectsCount === sectionSubjects.length ? "bg-indigo-50 text-indigo-700 border-indigo-200" : "bg-amber-50 text-amber-800 border-amber-200"}`}>
                      {allPublished && enteredSubjectsCount === sectionSubjects.length ? "Published" : allApproved && enteredSubjectsCount === sectionSubjects.length ? "Approved" : "Pending"}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    {sectionSubjects.map((s) => {
                      const cell = studentDraft[s.id];
                      const originalRow = s.rows.find((r) => r.enrollmentId === enrollmentId && r.section === sectionName);
                      const isAbsent = cell?.isAbsent ?? Boolean(originalRow?.isAbsent);
                      const val = cell?.marks !== undefined ? cell.marks : (originalRow?.marks != null ? String(originalRow.marks) : "");
                      const maxCap = Math.min(100, s.maxMarks || 100);
                      return (
                        <div key={s.id} className="rounded-xl border border-slate-100 bg-slate-50/70 p-2">
                          <div className="text-[10px] font-bold text-slate-500 truncate">{s.name} ({s.maxMarks})</div>
                          {matrixEditable ? (
                            <input
                              type="number"
                              min={0}
                              max={maxCap}
                              disabled={isAbsent}
                              value={isAbsent ? "" : val}
                              onChange={(e) => {
                                const text = e.target.value;
                                const check = validateMarkInput(text, maxCap);
                                if (!check.valid) { setError(check.message ?? `Marks must be 0-${maxCap}`); return; }
                                setError("");
                                setMatrixDrafts((prev) => ({ ...prev, [enrollmentId]: { ...(prev[enrollmentId] ?? {}), [s.id]: { marks: text, isAbsent: false } } }));
                              }}
                              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2 py-1 text-center text-xs font-bold"
                            />
                          ) : (
                            <div className="mt-0.5 text-sm font-black text-slate-900">{isAbsent ? "ABS" : val || "—"}</div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                  <div className="flex items-center justify-between border-t border-slate-100 pt-2 text-xs">
                    <span>Total: <strong>{enteredSubjectsCount > 0 ? `${totalObtained}/${totalMaxMarks}` : "—"}</strong> ({pct != null ? `${pct.toFixed(1)}%` : "—"})</span>
                    <span className={`rounded-lg px-2 py-0.5 font-bold border ${gradeColor}`}>{grade}</span>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="hidden md:block overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
            <div className="overflow-x-auto">
              <table className="min-w-full text-left text-sm">
                <thead className="bg-slate-50 text-xs font-bold uppercase tracking-wider text-slate-600 border-b border-slate-200">
                  <tr>
                    <th className="px-3 py-3.5 w-10 text-center">
                      <input
                        type="checkbox"
                        aria-label="Select all students"
                        checked={paginatedPeople.length > 0 && selectedEnrollmentIds.length === paginatedPeople.length}
                        onChange={(e) =>
                          setSelectedEnrollmentIds(e.target.checked ? paginatedPeople.map(([id]) => id) : [])
                        }
                        className="h-4 w-4 rounded accent-indigo-600"
                      />
                    </th>
                    <th className="px-3 py-3.5 w-12 text-slate-400">#</th>
                    <th className="px-4 py-3.5 min-w-[200px]">Student Details</th>
                    {sectionSubjects.map((s) => {
                      const isBoth = s.termsScope === "BOTH_TERMS" || (!s.termsScope && s.inTerm1 && s.inTerm2);
                      const isT1 = s.termsScope === "TERM_1_ONLY" || (s.inTerm1 && !s.inTerm2);
                      const isT2 = s.termsScope === "TERM_2_ONLY" || (!s.inTerm1 && s.inTerm2);
                      const hasUnpublishedInSubject = sectionPeople.some(([eid]) => {
                        const r = s.rows.find((row) => row.enrollmentId === eid && row.section === sectionName);
                        return r?.state !== "PUBLISHED";
                      });

                      return (
                        <th key={s.id} className="px-3 py-3 text-center min-w-[125px] whitespace-nowrap">
                          <span className="font-extrabold text-slate-900 block truncate max-w-[140px] mx-auto">{s.name}</span>
                          <div className="flex items-center justify-center gap-1 mt-1 whitespace-nowrap">
                            <span className="text-[10px] text-slate-500 font-semibold">Max {s.maxMarks}</span>
                            <span
                              className={`rounded px-1.5 py-0.5 text-[9px] font-bold whitespace-nowrap ${isBoth
                                ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                                : isT1
                                  ? "bg-sky-50 text-sky-700 border border-sky-200"
                                  : isT2
                                    ? "bg-purple-50 text-purple-700 border border-purple-200"
                                    : "bg-slate-100 text-slate-600"
                                }`}
                            >
                              {isBoth ? "T1 & T2" : isT1 ? "T1" : isT2 ? "T2" : ""}
                            </span>
                            {hasUnpublishedInSubject && (
                              <span
                                title="This subject has unpublished marks"
                                className="h-2 w-2 rounded-full bg-amber-500 inline-block"
                              />
                            )}
                          </div>
                        </th>
                      );
                    })}
                    <th className="px-3 py-3.5 text-center font-bold text-slate-800">
                      Total <span className="text-[10px] text-slate-400 font-normal">({totalMaxMarks})</span>
                    </th>
                    <th className="px-3 py-3.5 text-center font-bold text-slate-800">Percentage</th>
                    <th className="px-3 py-3.5 text-center font-bold text-slate-800">Grade</th>
                    <th className="px-3 py-3.5 text-center font-bold text-slate-800">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {paginatedPeople.map(([enrollmentId, person], idx) => {
                    const studentDraft = matrixDrafts[enrollmentId] ?? {};

                    // Calculate live totals for this student
                    let totalObtained = 0;
                    let enteredSubjectsCount = 0;
                    let allApproved = true;
                    let allPublished = true;

                    sectionSubjects.forEach((s) => {
                      const cell = studentDraft[s.id];
                      const originalRow = s.rows.find((r) => r.enrollmentId === enrollmentId && r.section === sectionName);
                      if (originalRow?.state !== "PUBLISHED") allPublished = false;
                      if (originalRow?.state !== "VERIFIED" && originalRow?.state !== "PUBLISHED") allApproved = false;

                      if (cell?.isAbsent) {
                        enteredSubjectsCount++;
                      } else if (cell?.marks !== "" && cell?.marks != null) {
                        const num = Number(cell.marks);
                        if (Number.isFinite(num)) {
                          totalObtained += num;
                          enteredSubjectsCount++;
                        }
                      } else if (originalRow?.isAbsent) {
                        enteredSubjectsCount++;
                      } else if (originalRow?.marks != null) {
                        totalObtained += originalRow.marks;
                        enteredSubjectsCount++;
                      }
                    });

                    const percentage = enteredSubjectsCount > 0 && totalMaxMarks > 0
                      ? (totalObtained / totalMaxMarks) * 100
                      : null;
                    const { grade, color: gradeColor } = calculateGrade(percentage);
                    const rowNumber = (currentPage - 1) * pageSize + idx + 1;

                    return (
                      <tr key={enrollmentId} className="hover:bg-indigo-50/20 transition-colors">
                        <td className="px-3 py-3.5 text-center">
                          <input
                            type="checkbox"
                            aria-label={`Select ${person.name}`}
                            checked={selectedEnrollmentIds.includes(enrollmentId)}
                            onChange={(e) =>
                              setSelectedEnrollmentIds((prev) =>
                                e.target.checked ? [...prev, enrollmentId] : prev.filter((id) => id !== enrollmentId)
                              )
                            }
                            className="h-4 w-4 rounded accent-indigo-600"
                          />
                        </td>
                        <td className="px-3 py-3.5 text-xs font-bold text-slate-400">{person.roll || rowNumber}</td>
                        <td className="px-4 py-3.5">
                          <p className="font-extrabold text-slate-900">{person.name}</p>
                          <p className="text-[11px] font-mono text-slate-500">ID: {person.permanentId} {person.roll ? `· Roll: ${person.roll}` : ""}</p>
                        </td>

                        {/* LIVE INPUT CELLS FOR EVERY SUBJECT */}
                        {sectionSubjects.map((s) => {
                          const cell = studentDraft[s.id];
                          const originalRow = s.rows.find((r) => r.enrollmentId === enrollmentId && r.section === sectionName);
                          const isAbsent = cell?.isAbsent ?? Boolean(originalRow?.isAbsent);
                          const val = cell?.marks !== undefined ? cell.marks : (originalRow?.marks != null ? String(originalRow.marks) : "");
                          const cellEditable = matrixEditable;
                          const maxCap = Math.min(100, s.maxMarks || 100);

                          return (
                            <td key={s.id} className="px-2.5 py-3 text-center">
                              {cellEditable ? (
                                <input
                                  type="number"
                                  min={0}
                                  max={maxCap}
                                  placeholder={isAbsent ? "ABS" : "0"}
                                  title={`Click to enter marks for ${s.name} (0 - ${maxCap})`}
                                  disabled={isAbsent}
                                  value={isAbsent ? "" : val}
                                  onChange={(e) => {
                                    const text = e.target.value;
                                    const check = validateMarkInput(text, maxCap);
                                    if (!check.valid) {
                                      setError(check.message ?? `Marks for ${s.name} must be between 0 and ${maxCap}.`);
                                      return;
                                    }
                                    setError("");
                                    setMatrixDrafts((prev) => ({
                                      ...prev,
                                      [enrollmentId]: {
                                        ...(prev[enrollmentId] ?? {}),
                                        [s.id]: { marks: text, isAbsent: false },
                                      },
                                    }));
                                  }}
                                  className={`w-20 text-center font-bold text-sm py-1.5 px-2 rounded-xl border border-slate-300 bg-white transition-all hover:border-indigo-400 focus:border-indigo-600 focus:ring-2 focus:ring-indigo-100 outline-none shadow-2xs cursor-text ${isAbsent ? "bg-rose-50/80 text-rose-700 font-bold border-rose-200 cursor-not-allowed" : ""
                                    }`}
                                />
                              ) : isAbsent ? (
                                <span className="inline-block rounded-lg bg-rose-50 px-2.5 py-1 text-xs font-bold text-rose-700 border border-rose-200">
                                  ABS
                                </span>
                              ) : val !== "" ? (
                                <span
                                  title={originalRow?.state === "PUBLISHED" ? "Published" : "Not yet published"}
                                  className={`inline-block min-w-[3.25rem] rounded-xl border px-3 py-1.5 text-sm font-bold ${originalRow?.state === "PUBLISHED"
                                    ? "border-emerald-200 bg-emerald-50/40 text-slate-800"
                                    : "border-amber-200 bg-amber-50/60 text-amber-900"
                                    }`}
                                >
                                  {val}
                                </span>
                              ) : (
                                <span title="Not entered / Unpublished" className="text-xs italic text-amber-600/80">Unpub</span>
                              )}
                            </td>
                          );
                        })}

                        {/* LIVE TOTAL MARKS */}
                        <td className="px-3 py-3.5 text-center font-extrabold text-slate-900">
                          {enteredSubjectsCount > 0 ? totalObtained : "—"}
                        </td>

                        {/* LIVE PERCENTAGE */}
                        <td className="px-3 py-3.5 text-center font-bold text-slate-800">
                          {percentage != null ? `${percentage.toFixed(1)}%` : "—"}
                        </td>

                        {/* GRADE BADGE */}
                        <td className="px-3 py-3.5 text-center">
                          <span className={`inline-block rounded-lg px-2.5 py-0.5 text-xs font-bold border ${gradeColor}`}>
                            {grade}
                          </span>
                        </td>

                        {/* STATUS BADGE */}
                        <td className="px-3 py-3.5 text-center whitespace-nowrap">
                          <span className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold ${allPublished && enteredSubjectsCount === sectionSubjects.length
                            ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                            : allApproved && enteredSubjectsCount === sectionSubjects.length
                              ? "bg-indigo-50 text-indigo-700 border border-indigo-200"
                              : "bg-amber-50 text-amber-800 border border-amber-200"
                            }`}>
                            {allPublished && enteredSubjectsCount === sectionSubjects.length
                              ? "Published"
                              : allApproved && enteredSubjectsCount === sectionSubjects.length
                                ? "Approved (Unpub)"
                                : "Unpublished"}
                          </span>
                        </td>
                      </tr>
                    );
                  })}

                  {!paginatedPeople.length && (
                    <tr>
                      <td colSpan={sectionSubjects.length + 6} className="px-6 py-12 text-center text-slate-400">
                        No students enrolled in this section.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            {/* TABLE FOOTER / PAGINATION BAR (MATCHES MOCKUP IMAGE 2) */}
            <div className="flex flex-wrap items-center justify-between border-t border-slate-100 px-6 py-3.5 text-xs text-slate-500">
              <div className="flex items-center gap-2">
                <span>Show</span>
                <select
                  value={pageSize}
                  onChange={(e) => {
                    setPageSize(Number(e.target.value));
                    setCurrentPage(1);
                  }}
                  className="rounded-lg border border-slate-200 bg-white px-2 py-1 font-semibold text-slate-700 outline-none"
                >
                  <option value={10}>10</option>
                  <option value={25}>25</option>
                  <option value={50}>50</option>
                  <option value={100}>All</option>
                </select>
                <span>per page · Showing {paginatedPeople.length} of {filteredPeople.length} Students</span>
              </div>

              {totalPages > 1 && (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={currentPage <= 1}
                    onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                    className="grid h-7 w-7 place-items-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 disabled:opacity-40"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  {Array.from({ length: totalPages }).map((_, i) => (
                    <button
                      key={i + 1}
                      type="button"
                      onClick={() => setCurrentPage(i + 1)}
                      className={`grid h-7 w-7 place-items-center rounded-lg text-xs font-bold transition-all ${currentPage === i + 1
                        ? "bg-blue-600 text-white shadow-sm"
                        : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                        }`}
                    >
                      {i + 1}
                    </button>
                  ))}
                  <button
                    type="button"
                    disabled={currentPage >= totalPages}
                    onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                    className="grid h-7 w-7 place-items-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 disabled:opacity-40"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* 6. BOTTOM ACTION BAR (MATCHES MOCKUP IMAGE 2) */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="flex flex-wrap items-center gap-2.5">
              {matrixEditable && (
                <button
                  type="button"
                  onClick={() => setClearConfirmOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50/50 px-3.5 py-2 text-xs font-bold text-rose-700 hover:bg-rose-100/70 transition-colors"
                >
                  <Trash2 className="h-3.5 w-3.5" /> Clear All Marks
                </button>
              )}
              <input
                ref={excelInputRef}
                type="file"
                accept=".xlsx,.xls,.csv"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) {
                    void handleImportExcel(file);
                  }
                  e.target.value = "";
                }}
              />
              <button
                type="button"
                onClick={exportSectionExcel}
                className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50/70 px-3.5 py-2 text-xs font-bold text-emerald-800 hover:bg-emerald-100 transition-colors shadow-sm"
              >
                <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-600" /> Export Excel
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => excelInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50/70 px-3.5 py-2 text-xs font-bold text-indigo-800 hover:bg-indigo-100 transition-colors shadow-sm"
              >
                <Upload className="h-3.5 w-3.5 text-indigo-600" /> Import Excel
              </button>
              <button
                type="button"
                onClick={exportSectionCSV}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 transition-colors shadow-sm"
              >
                <Download className="h-3.5 w-3.5 text-slate-500" /> Export CSV
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 transition-colors shadow-sm"
              >
                <Printer className="h-3.5 w-3.5 text-slate-500" /> Print Broadsheet
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              {!matrixEditable ? (
                <>
                  {allMatrixPublished && (
                    <span className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-bold text-emerald-700">
                      <CheckCheck className="h-3.5 w-3.5" /> Published
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setError("");
                      setIsMatrixEditing(true);
                    }}
                    className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-xs font-bold text-white hover:bg-indigo-500 shadow-md shadow-indigo-600/20 active:scale-95 transition-all"
                  >
                    <Pencil className="h-3.5 w-3.5" /> Edit Marks
                  </button>
                </>
              ) : (
                <>
                  {isMatrixEditing && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        setIsMatrixEditing(false);
                        setMatrixDrafts({});
                        setError("");
                      }}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50 shadow-sm transition-all"
                    >
                      <X className="h-3.5 w-3.5" /> Cancel
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleSaveMatrixMarks(false)}
                    className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50 shadow-sm transition-all"
                  >
                    <Save className="h-3.5 w-3.5 text-slate-500" /> Save as Draft
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleSaveMatrixMarks(true)}
                    className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-xs font-bold text-white hover:bg-emerald-500 shadow-md shadow-emerald-600/20 active:scale-95 transition-all"
                  >
                    <CheckCheck className="h-4 w-4" /> Save & Approve Now
                  </button>
                </>
              )}
            </div>
          </div>
        </section>
      )}

      {/* 7. MARKS CONFIRMATION MODAL */}
      {unlockConfirmOpen && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-6 shadow-xl space-y-4">
            <div className="flex items-center gap-3">
              <div className="grid h-11 w-11 place-items-center rounded-2xl border border-amber-200 bg-amber-50 text-amber-700">
                <Unlock className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900">Unlock Published Marks?</h3>
                <p className="text-xs text-slate-500">{currentClass?.label} · {sectionName}</p>
              </div>
            </div>
            <p className="text-sm text-slate-600 leading-relaxed">
              Unlocking will temporarily unpublish these marks so you can edit them. Parents and students will not see these marks until you publish them again.
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => setUnlockConfirmOpen(false)}
                className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleUnlockPublishedMarks()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-amber-600 px-4 py-2 text-xs font-bold text-white hover:bg-amber-500"
              >
                <Unlock className="h-3.5 w-3.5" /> Unlock & Edit
              </button>
            </div>
          </div>
        </div>
      )}

      {successReceipt && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/60 p-4 backdrop-blur-xs animate-in fade-in">
          <div className="w-full max-w-md rounded-3xl bg-white p-6 shadow-xl border border-slate-200 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="grid h-11 w-11 place-items-center rounded-2xl bg-emerald-50 text-emerald-600 border border-emerald-100">
                  <CheckCircle2 className="h-6 w-6 text-emerald-600" />
                </div>
                <div>
                  <h3 className="font-bold text-slate-900 text-lg">
                    {successReceipt.status.includes("PUBLISH")
                      ? "Results Published"
                      : successReceipt.status.includes("DRAFT")
                        ? "Marks Saved as Draft"
                        : "Marks Approved"}
                  </h3>
                  <p className="text-xs text-slate-500">
                    {successReceipt.status.includes("PUBLISH")
                      ? "Exam marks are now published to student portals."
                      : successReceipt.status.includes("DRAFT")
                        ? "Draft marks have been saved. Click 'Save & Approve Now' when ready to approve."
                        : "Student marks have been approved successfully."}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSuccessReceipt(null)}
                className="rounded-xl p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 transition cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2.5 rounded-2xl bg-slate-50/80 p-3.5 border border-slate-100 text-xs">
              <div>
                <span className="text-slate-400 font-medium block">Class & Section</span>
                <span className="font-bold text-slate-800">{successReceipt.classLabel} · {successReceipt.section}</span>
              </div>
              <div>
                <span className="text-slate-400 font-medium block">Term</span>
                <span className="font-bold text-slate-800">{successReceipt.term}</span>
              </div>
              <div>
                <span className="text-slate-400 font-medium block">Students</span>
                <span className="font-bold text-slate-800">{successReceipt.studentsCount} Students</span>
              </div>
              <div>
                <span className="text-slate-400 font-medium block">Marks Saved</span>
                <span className="font-bold text-emerald-700">{successReceipt.marksCount} Marks</span>
              </div>
            </div>

            <div className="flex justify-end pt-2">
              <button
                type="button"
                onClick={() => setSuccessReceipt(null)}
                className="inline-flex items-center justify-center rounded-xl bg-slate-900 hover:bg-slate-800 text-white px-5 py-2.5 text-xs font-bold transition shadow-xs cursor-pointer w-full"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 8. PUBLISH RESULTS PREVIEW MODAL */}
      {preview && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/60 p-4 backdrop-blur-xs animate-in fade-in">
          <div className="w-full max-w-md rounded-3xl bg-white p-6 shadow-xl border border-slate-200 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="grid h-11 w-11 place-items-center rounded-2xl bg-blue-50 text-blue-700 border border-blue-100">
                  <Send className="h-5 w-5 text-blue-600" />
                </div>
                <div>
                  <h3 className="font-bold text-slate-900 text-lg">Publish Results</h3>
                  <p className="text-xs text-slate-500">Make marks visible to students & parents</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPreview(null)}
                className="rounded-xl p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 transition cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <dl className="grid grid-cols-2 gap-2.5 rounded-2xl bg-slate-50 p-3.5 border border-slate-100 text-xs">
              <div>
                <dt className="text-slate-400 font-medium">Academic Year</dt>
                <dd className="font-bold text-slate-900 mt-0.5">{preview.year}</dd>
              </div>
              <div>
                <dt className="text-slate-400 font-medium">Exam Term</dt>
                <dd className="font-bold text-slate-900 mt-0.5">{preview.term}</dd>
              </div>
              <div className="col-span-2 border-t border-slate-200/60 pt-2 flex items-center justify-between">
                <dt className="text-blue-700 font-bold">Ready to Publish:</dt>
                <dd className="text-sm font-extrabold text-blue-700">{preview.ready} marks</dd>
              </div>
              {preview.awaiting > 0 && (
                <div className="col-span-2 text-amber-700 text-[11px] font-semibold bg-amber-50 p-2 rounded-lg border border-amber-200/60">
                  {preview.awaiting} marks are pending approval and will stay unreleased.
                </div>
              )}
            </dl>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setPreview(null)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 transition cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busy || preview.ready === 0}
                onClick={() => void handleConfirmPublish()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white px-5 py-2 text-xs font-bold transition shadow-xs disabled:opacity-50 cursor-pointer"
              >
                <Send className="h-3.5 w-3.5" />
                <span>{busy ? "Publishing..." : "Confirm & Publish"}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 9. CLEAR CONFIRMATION MODAL */}
      {clearConfirmOpen && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/60 p-4 backdrop-blur-sm animate-in fade-in">
          <div className="w-full max-w-md rounded-3xl bg-white p-6 shadow-2xl border border-slate-200">
            <div className="flex items-center gap-3 text-rose-600">
              <div className="grid h-11 w-11 place-items-center rounded-2xl bg-rose-50 border border-rose-200">
                <AlertTriangle className="h-6 w-6 text-rose-600" />
              </div>
              <div>
                <h3 className="font-extrabold text-slate-900 text-lg">Clear All Marks in Grid?</h3>
                <p className="text-xs text-rose-600 font-semibold">Section Grid Reset</p>
              </div>
            </div>

            <p className="mt-4 text-sm text-slate-600">
              Are you sure you want to clear all entered marks for <strong className="text-slate-900">{currentClass?.label} · Section {sectionName}</strong>? This resets the draft values on this screen.
            </p>

            <div className="mt-6 flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setClearConfirmOpen(false)}
                className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-bold text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleClearAllMarks}
                className="inline-flex items-center gap-2 rounded-xl bg-rose-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-rose-500 shadow-md shadow-rose-600/20"
              >
                <Trash2 className="h-4 w-4" /> Yes, Clear All
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 10. RE-EXAM MODAL */}
      {reExamTarget && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/60 p-4 backdrop-blur-sm animate-in fade-in">
          <div className="w-full max-w-md rounded-3xl bg-white p-6 shadow-2xl border border-slate-200">
            <div className="flex items-center justify-between border-b border-slate-100 pb-4">
              <div className="flex items-center gap-2.5">
                <div className="grid h-10 w-10 place-items-center rounded-2xl bg-purple-50 text-purple-700 border border-purple-100">
                  <RotateCcw className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="font-extrabold text-slate-900 text-lg">Record Re-Exam Mark</h3>
                  <p className="text-xs text-slate-500">Makeup / improvement exam entry</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setReExamTarget(null)}
                className="rounded-xl p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-5 space-y-4">
              <div className="rounded-2xl bg-slate-50 p-4 border border-slate-200 space-y-2">
                <div className="flex justify-between text-xs">
                  <span className="text-slate-500 font-medium">Student:</span>
                  <span className="font-bold text-slate-900">{reExamTarget.studentName}</span>
                </div>
                <div className="flex justify-between text-xs">
                  <span className="text-slate-500 font-medium">Student ID:</span>
                  <span className="font-mono text-slate-700">{reExamTarget.permanentId}</span>
                </div>
                <div className="flex justify-between text-xs">
                  <span className="text-slate-500 font-medium">Subject:</span>
                  <span className="font-bold text-slate-900">{reExamTarget.subjectName} (Max: {reExamTarget.maxMarks})</span>
                </div>
              </div>

              <div>
                <label className="text-xs font-bold uppercase tracking-wider text-slate-600">
                  New Re-Exam Marks Obtained
                  <div className="relative mt-1.5">
                    <input
                      type="number"
                      autoFocus
                      min={0}
                      max={reExamTarget.maxMarks}
                      placeholder={`0 - ${reExamTarget.maxMarks}`}
                      value={reExamMarks}
                      onChange={(e) => setReExamMarks(e.target.value)}
                      className={`w-full text-lg font-bold ${inputCls}`}
                    />
                    <span className="absolute right-3 top-2.5 text-xs font-bold text-slate-400">
                      / {reExamTarget.maxMarks}
                    </span>
                  </div>
                </label>
              </div>
            </div>

            <div className="mt-6 flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setReExamTarget(null)}
                className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-bold text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busy || reExamMarks === ""}
                onClick={() => void handleSubmitReExam()}
                className="inline-flex items-center gap-2 rounded-xl bg-purple-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-purple-500 shadow-md shadow-purple-600/20 disabled:opacity-50"
              >
                <Check className="h-4 w-4" /> Save Re-Exam Mark
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 11. REMOVE SUBJECT MODAL */}
      {subjectToDelete && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/60 p-4 backdrop-blur-sm animate-in fade-in">
          <div className="w-full max-w-md rounded-3xl bg-white p-6 shadow-2xl border border-slate-200">
            <div className="flex items-center gap-3 text-rose-600">
              <div className="grid h-11 w-11 place-items-center rounded-2xl bg-rose-50 border border-rose-200">
                <AlertTriangle className="h-6 w-6 text-rose-600" />
              </div>
              <div>
                <h3 className="font-extrabold text-slate-900 text-lg">Remove Subject from Exam?</h3>
                <p className="text-xs text-rose-600 font-semibold">Admin Authority Removal Action</p>
              </div>
            </div>

            <div className="mt-4 space-y-3 text-sm text-slate-600">
              <p>
                Are you sure you want to remove <strong className="text-slate-900">{subjectToDelete.name}</strong> from this examination in <strong className="text-slate-900">{subjectToDelete.classLabel}</strong>?
              </p>
              <div className="rounded-2xl bg-rose-50/80 p-4 border border-rose-200 text-xs text-rose-900 leading-relaxed">
                <strong>Warning:</strong> All entered and published marks for this subject will be cleared from this exam. The students' totals, averages, and ranks will be immediately recalculated without this subject.
              </div>
            </div>

            <div className="mt-6 flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setSubjectToDelete(null)}
                className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-bold text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleRemoveSubject()}
                className="inline-flex items-center gap-2 rounded-xl bg-rose-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-rose-500 shadow-md shadow-rose-600/20 disabled:opacity-50"
              >
                <Trash2 className="h-4 w-4" /> Yes, Remove Subject
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export function MarksSubmissionPage() {
  return <ResultsBoardPage />;
}
