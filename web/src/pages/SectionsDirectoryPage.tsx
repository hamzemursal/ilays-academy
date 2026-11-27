import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  ArrowRight,
  Award,
  BookOpen,
  Calendar,
  Check,
  CheckCircle2,
  ChevronRight,
  GraduationCap,
  Layers,
  Plus,
  School,
  Search,
  Sparkles,
  Users,
  AlertCircle,
  X,
  CalendarDays,
  FileText,
  BadgeCheck,
  ArrowUpRight,
  Filter,
} from "lucide-react";
import { api } from "../lib/api";

type YearCard = {
  id: string;
  name: string;
  startDate: string;
  endDate: string;
  isCurrent: boolean;
  classes?: Array<{ id: string; sections: unknown[]; subjects: unknown[] }>;
};

type Level = { code: string; label: string };
type Subject = { id: string; name: string; code: string };

type ClassItem = {
  id: string;
  level: string;
  label: string;
  band: string;
  sectionCount: number;
  studentCount: number;
  sections: Array<{ id: string; name: string; studentCount: number }>;
  subjects: Array<{ subject: Subject }>;
};

type YearDetail = {
  id: string;
  name: string;
  startDate: string;
  endDate: string;
  isCurrent?: boolean;
  levels: Level[];
  classes: ClassItem[];
};

export function SectionsDirectoryPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const queryYearId = searchParams.get("yearId");

  const [years, setYears] = useState<YearCard[]>([]);
  const [selectedYearId, setSelectedYearId] = useState<string>("");
  const [yearDetail, setYearDetail] = useState<YearDetail | null>(null);
  const [allSubjects, setAllSubjects] = useState<Subject[]>([]);
  const [loadingYears, setLoadingYears] = useState(true);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [error, setError] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [bandFilter, setBandFilter] = useState<"ALL" | "Primary" | "Secondary">("ALL");

  // Add Section Modal State
  const [showAddSectionModal, setShowAddSectionModal] = useState(false);
  const [targetClassGroupId, setTargetClassGroupId] = useState<string>("");
  const [newSectionName, setNewSectionName] = useState("");
  const [selectedSubjectIds, setSelectedSubjectIds] = useState<string[]>([]);
  const [sectionTermsScope, setSectionTermsScope] = useState<"BOTH_TERMS" | "TERM_1_ONLY" | "TERM_2_ONLY">("BOTH_TERMS");
  const [savingSection, setSavingSection] = useState(false);
  const [sectionModalError, setSectionModalError] = useState("");

  // Create Class Modal State
  const [showCreateClassModal, setShowCreateClassModal] = useState(false);
  const [newClassLevel, setNewClassLevel] = useState("");
  const [savingClass, setSavingClass] = useState(false);
  const [classModalError, setClassModalError] = useState("");

  // Load All Academic Years & Subjects
  useEffect(() => {
    async function init() {
      try {
        setLoadingYears(true);
        const [yearRes, subjectList] = await Promise.all([
          api<{ years: YearCard[] }>("/api/v1/academic-years"),
          api<Subject[]>("/api/v1/subjects"),
        ]);
        setYears(yearRes.years);
        setAllSubjects(subjectList);

        // Pick initial year: URL query param, current year, or first year
        const initialYear =
          (queryYearId && yearRes.years.find((y) => y.id === queryYearId)?.id) ||
          yearRes.years.find((y) => y.isCurrent)?.id ||
          yearRes.years[0]?.id ||
          "";

        setSelectedYearId(initialYear);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Could not load academic years.");
      } finally {
        setLoadingYears(false);
      }
    }
    init();
  }, [queryYearId]);

  // Load Year Details when selectedYearId changes
  useEffect(() => {
    if (!selectedYearId) {
      setYearDetail(null);
      return;
    }

    async function fetchYearDetail() {
      try {
        setLoadingDetail(true);
        setError("");
        const detail = await api<YearDetail>(`/api/v1/academic-years/${selectedYearId}`);
        setYearDetail(detail);

        // Update default level for new class
        const taken = new Set(detail.classes.map((c) => c.level));
        const available = detail.levels.filter((l) => !taken.has(l.code));
        if (available.length > 0) {
          setNewClassLevel(available[0].code);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to load classes and sections for this academic year.");
      } finally {
        setLoadingDetail(false);
      }
    }

    fetchYearDetail();
  }, [selectedYearId]);

  // Handle Year Change
  function handleYearChange(newYearId: string) {
    setSelectedYearId(newYearId);
    setSearchParams({ yearId: newYearId });
  }

  // Filtered Classes and Sections
  const filteredClasses = useMemo(() => {
    if (!yearDetail) return [];

    let list = yearDetail.classes;

    // Filter by band
    if (bandFilter !== "ALL") {
      list = list.filter((c) => c.band === bandFilter);
    }

    // Filter by search query
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      list = list
        .map((c) => {
          const classMatches = c.label.toLowerCase().includes(q) || c.band.toLowerCase().includes(q);
          const matchedSections = c.sections.filter((s) => s.name.toLowerCase().includes(q) || `${c.label} ${s.name}`.toLowerCase().includes(q));

          if (classMatches) return c; // keep all sections if class matches
          if (matchedSections.length > 0) {
            return { ...c, sections: matchedSections };
          }
          return null;
        })
        .filter((c): c is ClassItem => c !== null);
    }

    return list;
  }, [yearDetail, bandFilter, searchQuery]);

  // Totals for this selected year
  const totalClasses = yearDetail?.classes.length ?? 0;
  const totalSections = yearDetail?.classes.reduce((acc, c) => acc + c.sectionCount, 0) ?? 0;
  const totalStudents = yearDetail?.classes.reduce((acc, c) => acc + c.studentCount, 0) ?? 0;

  // Uncreated levels for this year
  const remainingLevels = useMemo(() => {
    if (!yearDetail) return [];
    const taken = new Set(yearDetail.classes.map((c) => c.level));
    return yearDetail.levels.filter((l) => !taken.has(l.code));
  }, [yearDetail]);

  // Create New Section Handler
  async function handleAddSectionSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!targetClassGroupId) {
      setSectionModalError("Please select a target class.");
      return;
    }
    if (!newSectionName.trim()) {
      setSectionModalError("Please enter a section name (e.g. Section A, Section B).");
      return;
    }

    setSavingSection(true);
    setSectionModalError("");
    try {
      await api(`/api/v1/class-groups/${targetClassGroupId}/sections`, {
        method: "POST",
        body: JSON.stringify({
          name: newSectionName.trim(),
          subjectIds: selectedSubjectIds,
          termsScope: sectionTermsScope,
        }),
      });

      // Reload year detail
      const refreshed = await api<YearDetail>(`/api/v1/academic-years/${selectedYearId}`);
      setYearDetail(refreshed);

      setShowAddSectionModal(false);
      setNewSectionName("");
      setSelectedSubjectIds([]);
      setTargetClassGroupId("");
    } catch (err) {
      setSectionModalError(err instanceof Error ? err.message : "Failed to create section.");
    } finally {
      setSavingSection(false);
    }
  }

  // Create Class / Form Handler
  async function handleCreateClassSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!newClassLevel) {
      setClassModalError("Please select a class level.");
      return;
    }

    setSavingClass(true);
    setClassModalError("");
    try {
      await api(`/api/v1/academic-years/${selectedYearId}/classes`, {
        method: "POST",
        body: JSON.stringify({ level: newClassLevel }),
      });

      // Reload year detail
      const refreshed = await api<YearDetail>(`/api/v1/academic-years/${selectedYearId}`);
      setYearDetail(refreshed);

      setShowCreateClassModal(false);
    } catch (err) {
      setClassModalError(err instanceof Error ? err.message : "Failed to create class.");
    } finally {
      setSavingClass(false);
    }
  }

  function openAddSectionForClass(classId: string) {
    setTargetClassGroupId(classId);
    setNewSectionName("");
    // Default select subjects from that class if available
    const cls = yearDetail?.classes.find((c) => c.id === classId);
    if (cls && cls.subjects.length > 0) {
      setSelectedSubjectIds(cls.subjects.map((s) => s.subject.id));
    } else {
      setSelectedSubjectIds(allSubjects.map((s) => s.id));
    }
    setSectionModalError("");
    setShowAddSectionModal(true);
  }

  if (loadingYears) {
    return (
      <div className="flex h-96 items-center justify-center">
        <div className="flex items-center gap-3 rounded-2xl bg-white px-6 py-4 shadow-sm border border-slate-100">
          <div className="h-5 w-5 animate-spin rounded-full border-2 border-blue-600 border-t-transparent" />
          <span className="text-sm font-semibold text-slate-600">Loading academic sessions...</span>
        </div>
      </div>
    );
  }

  const selectedYear = years.find((y) => y.id === selectedYearId);

  return (
    <div className="space-y-6 pb-12">
      {/* Top Header Card */}
      <div className="rounded-3xl border border-slate-100 bg-white p-6 sm:p-7 shadow-sm">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="grid h-10 w-10 place-items-center rounded-2xl bg-blue-50 text-blue-600 ring-1 ring-blue-100/60">
                <Layers className="h-5 w-5" />
              </span>
              <div>
                <h1 className="text-2xl font-bold tracking-tight text-slate-900">
                  Classes & Sections Directory
                </h1>
                <p className="text-xs text-slate-500">
                  Browse and manage classes, sections, and students by academic year.
                </p>
              </div>
            </div>
          </div>

          {/* Academic Year Dropdown + Fast Actions */}
          <div className="flex flex-wrap items-center gap-3">
            {/* Year Selector */}
            <div className="flex items-center gap-2 rounded-2xl border border-slate-200 bg-slate-50/70 p-1.5 shadow-2xs">
              <span className="pl-2 text-xs font-bold text-slate-500 flex items-center gap-1.5">
                <CalendarDays className="h-4 w-4 text-blue-600" />
                Year:
              </span>
              <select
                value={selectedYearId}
                onChange={(e) => handleYearChange(e.target.value)}
                className="rounded-xl border-0 bg-white px-3 py-1.5 text-xs font-bold text-slate-900 shadow-2xs focus:ring-2 focus:ring-blue-500 focus:outline-none cursor-pointer"
              >
                {years.map((y) => (
                  <option key={y.id} value={y.id}>
                    {y.name} {y.isCurrent ? "★ (Active)" : ""}
                  </option>
                ))}
              </select>
            </div>

            {/* Quick Action: New Section */}
            <button
              type="button"
              onClick={() => {
                if (yearDetail?.classes[0]) {
                  openAddSectionForClass(yearDetail.classes[0].id);
                } else {
                  setShowAddSectionModal(true);
                }
              }}
              disabled={!yearDetail?.classes.length}
              className="inline-flex items-center gap-2 rounded-2xl bg-blue-600 px-4 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-blue-500 disabled:opacity-50 transition cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              <span>Add Section</span>
            </button>

            {/* Quick Action: Create Class */}
            {remainingLevels.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setClassModalError("");
                  setShowCreateClassModal(true);
                }}
                className="inline-flex items-center gap-2 rounded-2xl border border-slate-200/90 bg-white px-4 py-2.5 text-xs font-bold text-slate-700 shadow-2xs hover:bg-slate-50 transition cursor-pointer"
              >
                <GraduationCap className="h-4 w-4 text-blue-600" />
                <span>+ Add Class / Form</span>
              </button>
            )}

            {/* Quick Action: Exams Link */}
            <Link
              to={`/school/exams?yearId=${selectedYearId}`}
              className="inline-flex items-center gap-2 rounded-2xl border border-blue-200/80 bg-blue-50/50 px-4 py-2.5 text-xs font-bold text-blue-700 hover:bg-blue-100/60 transition"
            >
              <Award className="h-4 w-4 text-blue-600" />
              <span>Exams Setup</span>
            </Link>
          </div>
        </div>

        {/* 4 Summary Metrics */}
        <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4 border-t border-slate-100 pt-5">
          <div className="rounded-2xl border border-slate-200/80 bg-slate-50/50 p-3.5 sm:p-4 hover:bg-white hover:shadow-xs transition">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-500">Academic Year</span>
              {selectedYear?.isCurrent ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100/80 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
                  Active
                </span>
              ) : (
                <span className="rounded-full bg-slate-200/70 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                  Historical
                </span>
              )}
            </div>
            <div className="mt-2 text-xl sm:text-2xl font-bold tracking-tight text-slate-900">
              {selectedYear?.name || "—"}
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200/80 bg-slate-50/50 p-3.5 sm:p-4 hover:bg-white hover:shadow-xs transition">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-500">Classes & Forms</span>
              <span className="grid h-8 w-8 place-items-center rounded-xl bg-blue-50 text-blue-600 ring-1 ring-blue-100/60">
                <GraduationCap className="h-4 w-4" />
              </span>
            </div>
            <div className="mt-2 text-xl sm:text-2xl font-bold tracking-tight text-slate-900">
              {totalClasses}
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200/80 bg-slate-50/50 p-3.5 sm:p-4 hover:bg-white hover:shadow-xs transition">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-500">Total Sections</span>
              <span className="grid h-8 w-8 place-items-center rounded-xl bg-purple-50 text-purple-600 ring-1 ring-purple-100/60">
                <Layers className="h-4 w-4" />
              </span>
            </div>
            <div className="mt-2 text-xl sm:text-2xl font-bold tracking-tight text-purple-700">
              {totalSections}
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200/80 bg-slate-50/50 p-3.5 sm:p-4 hover:bg-white hover:shadow-xs transition">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-500">Enrolled Students</span>
              <span className="grid h-8 w-8 place-items-center rounded-xl bg-emerald-50 text-emerald-600 ring-1 ring-emerald-100/60">
                <Users className="h-4 w-4" />
              </span>
            </div>
            <div className="mt-2 text-xl sm:text-2xl font-bold tracking-tight text-emerald-700">
              {totalStudents}
            </div>
          </div>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        {/* Search */}
        <div className="relative flex-1 max-w-md">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search class or section (e.g. Class 7, Section A)..."
            className="w-full rounded-2xl border border-slate-200 bg-white pl-10 pr-4 py-2.5 text-xs font-semibold text-slate-900 shadow-2xs placeholder:text-slate-400 focus:border-blue-500 focus:outline-none"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery("")}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        {/* Level Filters */}
        <div className="flex items-center gap-1.5 self-start sm:self-auto bg-slate-100/80 p-1 rounded-2xl border border-slate-200/80">
          <button
            type="button"
            onClick={() => setBandFilter("ALL")}
            className={`rounded-xl px-3 py-1.5 text-xs font-bold transition cursor-pointer ${
              bandFilter === "ALL"
                ? "bg-white text-slate-900 shadow-2xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            All Classes
          </button>
          <button
            type="button"
            onClick={() => setBandFilter("Primary")}
            className={`rounded-xl px-3 py-1.5 text-xs font-bold transition cursor-pointer ${
              bandFilter === "Primary"
                ? "bg-white text-blue-700 shadow-2xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            Primary
          </button>
          <button
            type="button"
            onClick={() => setBandFilter("Secondary")}
            className={`rounded-xl px-3 py-1.5 text-xs font-bold transition cursor-pointer ${
              bandFilter === "Secondary"
                ? "bg-white text-purple-700 shadow-2xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            Secondary
          </button>
        </div>
      </div>

      {/* Error Notice */}
      {error && (
        <div className="flex items-center gap-2.5 rounded-2xl bg-rose-50 border border-rose-200 p-4 text-xs font-semibold text-rose-700">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Loading Detail Spinner */}
      {loadingDetail ? (
        <div className="flex h-64 items-center justify-center">
          <div className="flex items-center gap-2.5 text-xs font-semibold text-slate-500">
            <div className="h-4 w-4 animate-spin rounded-full border-2 border-blue-600 border-t-transparent" />
            <span>Loading sections for {selectedYear?.name}...</span>
          </div>
        </div>
      ) : filteredClasses.length === 0 ? (
        /* Empty State */
        <div className="rounded-3xl border border-dashed border-slate-200 bg-white p-12 text-center shadow-xs">
          <div className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-slate-100 text-slate-400">
            <Layers className="h-6 w-6" />
          </div>
          <h3 className="mt-4 text-base font-bold text-slate-900">
            {searchQuery ? "No matching classes or sections found" : "No classes registered for this academic year"}
          </h3>
          <p className="mt-1 text-xs text-slate-500 max-w-md mx-auto">
            {searchQuery
              ? `No classes or sections match "${searchQuery}". Clear your search query to see all.`
              : "Start by creating classes and sections for this academic calendar session."}
          </p>
          <div className="mt-5 flex justify-center gap-3">
            {searchQuery ? (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                className="rounded-2xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
              >
                Clear Search Filter
              </button>
            ) : remainingLevels.length > 0 ? (
              <button
                type="button"
                onClick={() => {
                  setClassModalError("");
                  setShowCreateClassModal(true);
                }}
                className="inline-flex items-center gap-2 rounded-2xl bg-blue-600 px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-blue-500"
              >
                <Plus className="h-4 w-4" />
                <span>Create First Class / Form</span>
              </button>
            ) : null}
          </div>
        </div>
      ) : (
        /* Class & Section Cards List */
        <div className="space-y-6">
          {filteredClasses.map((cls) => (
            <div
              key={cls.id}
              className="rounded-3xl border border-slate-200/90 bg-white shadow-2xs overflow-hidden transition-all hover:border-slate-300"
            >
              {/* Class Header Bar */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 bg-slate-50/70 px-5 py-3.5 sm:px-6">
                <div className="flex items-center gap-3">
                  <span className="grid h-8 w-8 place-items-center rounded-xl bg-blue-600 text-white font-bold text-xs shadow-2xs">
                    {cls.label.split(" ")[1] || cls.label[0]}
                  </span>
                  <div>
                    <div className="flex items-center gap-2">
                      <h2 className="text-base font-bold text-slate-900">{cls.label}</h2>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          cls.band === "Primary"
                            ? "bg-blue-50 text-blue-700 ring-1 ring-blue-200/60"
                            : "bg-purple-50 text-purple-700 ring-1 ring-purple-200/60"
                        }`}
                      >
                        {cls.band}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500">
                      {cls.sections.length} {cls.sections.length === 1 ? "Section" : "Sections"} · {cls.studentCount} Students Enrolled
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => openAddSectionForClass(cls.id)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-white border border-slate-200/90 px-3 py-1.5 text-xs font-bold text-slate-700 shadow-2xs hover:bg-slate-50 transition cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5 text-blue-600" />
                    <span>Add Section</span>
                  </button>
                  <Link
                    to={`/school/classes/${cls.id}`}
                    className="inline-flex items-center gap-1 rounded-xl bg-white border border-slate-200/90 px-3 py-1.5 text-xs font-bold text-slate-600 shadow-2xs hover:bg-slate-50 transition"
                  >
                    <span>Manage Class</span>
                    <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
                  </Link>
                </div>
              </div>

              {/* Sections Grid inside Class */}
              <div className="p-5 sm:p-6">
                {cls.sections.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50/50 p-6 text-center">
                    <p className="text-xs font-semibold text-slate-500">
                      No sections created for {cls.label} yet.
                    </p>
                    <button
                      type="button"
                      onClick={() => openAddSectionForClass(cls.id)}
                      className="mt-2 inline-flex items-center gap-1.5 text-xs font-bold text-blue-600 hover:text-blue-700 cursor-pointer"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>Add Section A</span>
                    </button>
                  </div>
                ) : (
                  <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                    {cls.sections.map((section) => (
                      <div
                        key={section.id}
                        className="group relative flex flex-col justify-between rounded-2xl border border-slate-200/80 bg-white p-4 shadow-2xs transition-all duration-150 hover:border-blue-400 hover:shadow-md"
                      >
                        <div>
                          {/* Card Top: Section Title & Badge */}
                          <div className="flex items-center justify-between gap-2 mb-3">
                            <div className="flex items-center gap-2">
                              <span className="grid h-7 w-7 place-items-center rounded-lg bg-blue-50 text-blue-700 font-black text-xs">
                                {section.name.replace(/Section\s*/i, "")}
                              </span>
                              <h3 className="font-bold text-slate-900 text-sm">
                                {section.name.startsWith("Section") ? section.name : `Section ${section.name}`}
                              </h3>
                            </div>
                            <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700 ring-1 ring-emerald-200/60">
                              Active
                            </span>
                          </div>

                          {/* Stats info */}
                          <div className="space-y-1.5 py-1 text-xs text-slate-600">
                            <div className="flex items-center justify-between">
                              <span className="text-slate-500 flex items-center gap-1.5">
                                <Users className="h-3.5 w-3.5 text-slate-400" /> Students
                              </span>
                              <span className="font-bold text-slate-900">
                                {section.studentCount}
                              </span>
                            </div>
                            <div className="flex items-center justify-between">
                              <span className="text-slate-500 flex items-center gap-1.5">
                                <BookOpen className="h-3.5 w-3.5 text-slate-400" /> Class Level
                              </span>
                              <span className="font-semibold text-slate-700">
                                {cls.label}
                              </span>
                            </div>
                          </div>
                        </div>

                        {/* Card Actions */}
                        <div className="mt-4 pt-3 border-t border-slate-100 flex items-center gap-2">
                          <Link
                            to={`/school/sections/${section.id}`}
                            className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-blue-600 px-3 py-2 text-xs font-bold text-white shadow-2xs hover:bg-blue-500 transition"
                          >
                            <span>View Students</span>
                            <ArrowRight className="h-3.5 w-3.5" />
                          </Link>
                          <Link
                            to={`/school/exams?yearId=${selectedYearId}&sectionId=${section.id}`}
                            title="Schedule or View Exams"
                            className="grid h-8.5 w-8.5 place-items-center rounded-xl border border-slate-200/80 bg-slate-50 text-slate-600 hover:bg-blue-50 hover:text-blue-600 hover:border-blue-200 transition"
                          >
                            <Award className="h-4 w-4" />
                          </Link>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Modal: Add Section */}
      {showAddSectionModal && (
        <div
          className="fixed inset-0 z-50 grid place-items-center bg-slate-900/40 backdrop-blur-xs p-4"
          onClick={() => setShowAddSectionModal(false)}
        >
          <form
            onSubmit={handleAddSectionSubmit}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg rounded-3xl bg-white p-6 sm:p-7 shadow-xl space-y-4"
          >
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <div className="flex items-center gap-2.5">
                <span className="grid h-9 w-9 place-items-center rounded-2xl bg-blue-50 text-blue-600">
                  <Layers className="h-4 w-4" />
                </span>
                <div>
                  <h3 className="text-base font-bold text-slate-900">Add New Section</h3>
                  <p className="text-xs text-slate-500">Create a section cohort and assign curriculum subjects.</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowAddSectionModal(false)}
                className="text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-3.5">
              {/* Target Class Selection */}
              <label className="block text-xs font-bold text-slate-700">
                Class / Form *
                <select
                  value={targetClassGroupId}
                  onChange={(e) => setTargetClassGroupId(e.target.value)}
                  className="mt-1.5 w-full rounded-2xl border border-slate-200 bg-slate-50/50 px-3.5 py-2.5 text-xs font-bold text-slate-900 focus:bg-white focus:border-blue-500 focus:outline-none"
                  required
                >
                  <option value="">Select Class...</option>
                  {yearDetail?.classes.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.label} ({c.band})
                    </option>
                  ))}
                </select>
              </label>

              {/* Section Name */}
              <label className="block text-xs font-bold text-slate-700">
                Section Name *
                <input
                  type="text"
                  placeholder="e.g. Section A, Section B, Section F"
                  value={newSectionName}
                  onChange={(e) => setNewSectionName(e.target.value)}
                  className="mt-1.5 w-full rounded-2xl border border-slate-200 bg-slate-50/50 px-3.5 py-2.5 text-xs font-semibold text-slate-900 focus:bg-white focus:border-blue-500 focus:outline-none"
                  required
                />
              </label>

              {/* Term Scope */}
              <label className="block text-xs font-bold text-slate-700">
                Curriculum Terms Scope
                <select
                  value={sectionTermsScope}
                  onChange={(e) => setSectionTermsScope(e.target.value as any)}
                  className="mt-1.5 w-full rounded-2xl border border-slate-200 bg-slate-50/50 px-3.5 py-2.5 text-xs font-semibold text-slate-900 focus:bg-white focus:border-blue-500 focus:outline-none"
                >
                  <option value="BOTH_TERMS">Both Terms (Term 1 & Term 2)</option>
                  <option value="TERM_1_ONLY">Term 1 Only</option>
                  <option value="TERM_2_ONLY">Term 2 Only</option>
                </select>
              </label>

              {/* Subjects Checklist */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-bold text-slate-700">
                    Assign Subjects ({selectedSubjectIds.length} of {allSubjects.length})
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      if (selectedSubjectIds.length === allSubjects.length) {
                        setSelectedSubjectIds([]);
                      } else {
                        setSelectedSubjectIds(allSubjects.map((s) => s.id));
                      }
                    }}
                    className="text-[11px] font-bold text-blue-600 hover:text-blue-700 cursor-pointer"
                  >
                    {selectedSubjectIds.length === allSubjects.length ? "Deselect All" : "Select All"}
                  </button>
                </div>
                <div className="max-h-40 overflow-y-auto rounded-2xl border border-slate-200 p-2.5 space-y-1 custom-scrollbar">
                  {allSubjects.map((subject) => {
                    const isChecked = selectedSubjectIds.includes(subject.id);
                    return (
                      <label
                        key={subject.id}
                        className={`flex items-center justify-between rounded-xl px-2.5 py-1.5 text-xs font-semibold cursor-pointer transition ${
                          isChecked ? "bg-blue-50/70 text-blue-900" : "text-slate-600 hover:bg-slate-50"
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={() => {
                              setSelectedSubjectIds((prev) =>
                                prev.includes(subject.id)
                                  ? prev.filter((id) => id !== subject.id)
                                  : [...prev, subject.id]
                              );
                            }}
                            className="h-4 w-4 rounded-md border-slate-300 text-blue-600 focus:ring-blue-500"
                          />
                          <span>{subject.name}</span>
                        </div>
                        <span className="font-mono text-[10px] text-slate-400">{subject.code}</span>
                      </label>
                    );
                  })}
                  {allSubjects.length === 0 && (
                    <p className="text-center py-2 text-xs text-slate-400">No curriculum subjects found.</p>
                  )}
                </div>
              </div>
            </div>

            {sectionModalError && (
              <p className="text-xs font-semibold text-rose-600 bg-rose-50 p-2.5 rounded-xl border border-rose-200">
                {sectionModalError}
              </p>
            )}

            <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setShowAddSectionModal(false)}
                className="rounded-2xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingSection}
                className="rounded-2xl bg-blue-600 px-5 py-2 text-xs font-bold text-white shadow-sm hover:bg-blue-500 disabled:opacity-50 transition cursor-pointer"
              >
                {savingSection ? "Creating Section..." : "Create Section"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal: Create Class / Form */}
      {showCreateClassModal && (
        <div
          className="fixed inset-0 z-50 grid place-items-center bg-slate-900/40 backdrop-blur-xs p-4"
          onClick={() => setShowCreateClassModal(false)}
        >
          <form
            onSubmit={handleCreateClassSubmit}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-3xl bg-white p-6 shadow-xl space-y-4"
          >
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <div className="flex items-center gap-2.5">
                <span className="grid h-9 w-9 place-items-center rounded-2xl bg-blue-50 text-blue-600">
                  <GraduationCap className="h-4 w-4" />
                </span>
                <div>
                  <h3 className="text-base font-bold text-slate-900">Add Class / Form</h3>
                  <p className="text-xs text-slate-500">For academic year {selectedYear?.name}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowCreateClassModal(false)}
                className="text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-3">
              <label className="block text-xs font-bold text-slate-700">
                Select Class Level *
                <select
                  value={newClassLevel}
                  onChange={(e) => setNewClassLevel(e.target.value)}
                  className="mt-1.5 w-full rounded-2xl border border-slate-200 bg-slate-50/50 px-3.5 py-2.5 text-xs font-bold text-slate-900 focus:bg-white focus:border-blue-500 focus:outline-none"
                  required
                >
                  {remainingLevels.map((lvl) => (
                    <option key={lvl.code} value={lvl.code}>
                      {lvl.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            {classModalError && (
              <p className="text-xs font-semibold text-rose-600 bg-rose-50 p-2.5 rounded-xl border border-rose-200">
                {classModalError}
              </p>
            )}

            <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setShowCreateClassModal(false)}
                className="rounded-2xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingClass}
                className="rounded-2xl bg-blue-600 px-5 py-2 text-xs font-bold text-white shadow-sm hover:bg-blue-500 disabled:opacity-50 transition cursor-pointer"
              >
                {savingClass ? "Adding Class..." : "Add Class"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
