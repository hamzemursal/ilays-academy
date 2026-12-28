import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  Award,
  Building2,
  Crown,
  GraduationCap,
  Layers,
  Medal,
  RefreshCw,
  Search,
  Sparkles,
  Trophy,
  Users,
  X,
} from "lucide-react";
import { api } from "../lib/api";
import { AdminAvatar } from "./AdminAvatar";

export type RankingPeriod = "TERM_1" | "TERM_2" | "FULL_YEAR";
export type ExcellenceScope = "ORGANIZATION" | "BRANCH" | "SECTION";

export type RankedStudentEntry = {
  rank: number;
  studentId: string;
  enrollmentId: string;
  permanentId: string;
  studentName: string;
  photoUrl: string | null;
  schoolId: string;
  branchName: string;
  branchCode: string;
  academicYearId: string;
  academicYearName: string;
  classGroupId: string;
  classLabel: string;
  sectionId: string;
  sectionName: string;
  average: number;
  status: "final" | "provisional";
  term1Average: number | null;
  term2Average: number | null;
};

export type RankedSectionEntry = {
  rank: number;
  sectionId: string;
  sectionName: string;
  classGroupId: string;
  classLabel: string;
  schoolId: string;
  branchName: string;
  branchCode: string;
  academicYearId: string;
  academicYearName: string;
  eligibleStudentsCount: number;
  sectionAverage: number;
};

export type AcademicExcellenceResponse = {
  scope: ExcellenceScope;
  period: RankingPeriod;
  selectedAcademicYear: string | null;
  twoTermPublishingRequired: boolean;
  summary: {
    eligibleStudentsCount: number;
    totalClasses: number;
    totalSections: number;
    highestAverage: number | null;
    overallAverage: number | null;
    topSection: RankedSectionEntry | null;
  };
  topAchievers: RankedStudentEntry[];
  allAchievers: RankedStudentEntry[];
  totalAchieversCount: number;
  topSections: RankedSectionEntry[];
  allSections: RankedSectionEntry[];
  totalSectionsCount: number;
  filterOptions: {
    academicYears: Array<{ id: string; name: string; isCurrent?: boolean }>;
    branches: Array<{ id: string; name: string; code: string; isActive: boolean }>;
    classes: Array<{ level: string; label: string }>;
  };
};

const PERIOD_LABELS: Record<RankingPeriod, string> = {
  TERM_1: "Term 1",
  TERM_2: "Term 2",
  FULL_YEAR: "Full Academic Year",
};

function podiumTheme(rank: number) {
  if (rank === 1) {
    return {
      card: "border-amber-300 bg-gradient-to-br from-amber-50 via-yellow-50/70 to-white shadow-sm ring-1 ring-amber-200/70",
      badge: "bg-gradient-to-r from-amber-500 to-yellow-500 text-white shadow-xs",
      score: "text-amber-700",
      label: "1st Place · Gold",
      icon: Crown,
    };
  }
  if (rank === 2) {
    return {
      card: "border-slate-300 bg-gradient-to-br from-slate-50 via-white to-slate-50/80 shadow-2xs",
      badge: "bg-gradient-to-r from-slate-500 to-slate-400 text-white shadow-xs",
      score: "text-slate-700",
      label: "2nd Place · Silver",
      icon: Medal,
    };
  }
  return {
    card: "border-orange-200 bg-gradient-to-br from-orange-50/70 via-amber-50/30 to-white shadow-2xs",
    badge: "bg-gradient-to-r from-orange-600 to-amber-700 text-white shadow-xs",
    score: "text-orange-800",
    label: "3rd Place · Bronze",
    icon: Award,
  };
}

export function AcademicExcellencePanel({
  scope,
  sectionId,
  initialAcademicYearId,
}: {
  scope: ExcellenceScope;
  sectionId?: string;
  initialAcademicYearId?: string;
}) {
  const [period, setPeriod] = useState<RankingPeriod>("TERM_1");
  const [academicYear, setAcademicYear] = useState(initialAcademicYearId ?? "");
  const [branchId, setBranchId] = useState("");
  const [classLevel, setClassLevel] = useState("");

  const [data, setData] = useState<AcademicExcellenceResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // View All Modals
  const [viewAllStudentsOpen, setViewAllStudentsOpen] = useState(false);
  const [viewAllSectionsOpen, setViewAllSectionsOpen] = useState(false);
  const [allData, setAllData] = useState<AcademicExcellenceResponse | null>(null);
  const [loadingAll, setLoadingAll] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");

  const buildUrl = useCallback(
    (includeAll: boolean) => {
      const qs = new URLSearchParams({ period });
      if (includeAll) qs.set("all", "true");
      if (scope === "ORGANIZATION") {
        if (academicYear) qs.set("academicYear", academicYear);
        if (branchId) qs.set("branchId", branchId);
        if (classLevel) qs.set("classLevel", classLevel);
        return `/api/v1/dashboard/superadmin/academic-excellence?${qs.toString()}`;
      }
      if (scope === "BRANCH") {
        if (academicYear) qs.set("academicYearId", academicYear);
        if (classLevel) qs.set("classLevel", classLevel);
        return `/api/v1/dashboard/school/academic-excellence?${qs.toString()}`;
      }
      if (academicYear) qs.set("academicYearId", academicYear);
      return `/api/v1/sections/${sectionId}/top-achievers?${qs.toString()}`;
    },
    [scope, sectionId, period, academicYear, branchId, classLevel],
  );

  const loadTop = useCallback(async () => {
    if (scope === "SECTION" && !sectionId) return;
    setLoading(true);
    setError("");
    try {
      const res = await api<AcademicExcellenceResponse>(buildUrl(false));
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load academic rankings.");
    } finally {
      setLoading(false);
    }
  }, [scope, sectionId, buildUrl]);

  useEffect(() => {
    void loadTop();
  }, [loadTop]);

  async function openViewAll(kind: "students" | "sections") {
    setSearchQuery("");
    if (kind === "students") setViewAllStudentsOpen(true);
    else setViewAllSectionsOpen(true);
    setLoadingAll(true);
    try {
      const res = await api<AcademicExcellenceResponse>(buildUrl(true));
      setAllData(res);
    } catch {
      setAllData(data);
    } finally {
      setLoadingAll(false);
    }
  }

  const filteredAllStudents = useMemo(() => {
    const list = allData?.allAchievers ?? data?.topAchievers ?? [];
    const q = searchQuery.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (s) =>
        s.studentName.toLowerCase().includes(q) ||
        s.permanentId.toLowerCase().includes(q) ||
        s.branchName.toLowerCase().includes(q) ||
        s.classLabel.toLowerCase().includes(q),
    );
  }, [allData, data, searchQuery]);

  const filteredAllSections = useMemo(() => {
    const list = allData?.allSections ?? data?.topSections ?? [];
    const q = searchQuery.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (s) =>
        s.sectionName.toLowerCase().includes(q) ||
        s.classLabel.toLowerCase().includes(q) ||
        s.branchName.toLowerCase().includes(q),
    );
  }, [allData, data, searchQuery]);

  const topThree = (data?.topAchievers ?? []).filter((s) => s.rank <= 3);
  const restTopTen = (data?.topAchievers ?? []).filter((s) => s.rank > 3);

  const headingTitle =
    scope === "ORGANIZATION"
      ? "Organization Academic Excellence"
      : scope === "BRANCH"
        ? "Branch Academic Excellence"
        : "Section Top Achievers";

  const headingSubtitle =
    scope === "ORGANIZATION"
      ? "Highest-performing students and top classes across all ILAYS ACADEMY branches."
      : scope === "BRANCH"
        ? "Top-performing students across all classes and sections in your branch."
        : "Official published ranking for students enrolled in this section.";

  return (
    <section className="rounded-3xl border border-slate-200/80 bg-white p-5 sm:p-6 shadow-xs space-y-5">
      {/* Header & Period Switcher */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 rounded-full bg-teal-50 border border-teal-200/80 px-3 py-0.5 text-[11px] font-bold text-[#0F766E]">
            <Trophy className="h-3.5 w-3.5" />
            ACADEMIC EXCELLENCE &amp; TOP ACHIEVERS
          </div>
          <h2 className="mt-2 text-lg sm:text-xl font-black tracking-tight text-slate-950">{headingTitle}</h2>
          <p className="mt-0.5 text-xs text-slate-500">{headingSubtitle}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl bg-slate-100 p-1">
            {(["TERM_1", "TERM_2", "FULL_YEAR"] as RankingPeriod[]).map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => setPeriod(p)}
                className={`rounded-lg px-3 py-1.5 text-xs font-bold transition cursor-pointer ${period === p ? "bg-[#0F766E] text-white shadow-xs" : "text-slate-600 hover:text-slate-900"
                  }`}
              >
                {PERIOD_LABELS[p]}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => void loadTop()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </button>
        </div>
      </div>

      {/* Filters Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 rounded-2xl border border-slate-100 bg-slate-50/70 p-3">
        <div>
          <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">
            Academic Year
          </label>
          <select
            value={academicYear}
            onChange={(e) => setAcademicYear(e.target.value)}
            className="h-9 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-800 outline-none focus:border-blue-500"
          >
            <option value="">{data?.selectedAcademicYear ? `Default (${data.selectedAcademicYear})` : "Current Academic Year"}</option>
            {(data?.filterOptions.academicYears ?? []).map((yr) => (
              <option key={yr.id} value={yr.id}>
                {yr.name}
              </option>
            ))}
          </select>
        </div>

        {scope === "ORGANIZATION" && (
          <div>
            <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">
              Branch
            </label>
            <select
              value={branchId}
              onChange={(e) => setBranchId(e.target.value)}
              className="h-9 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-800 outline-none focus:border-blue-500"
            >
              <option value="">All Branches</option>
              {(data?.filterOptions.branches ?? []).map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name} ({b.code})
                </option>
              ))}
            </select>
          </div>
        )}

        {scope !== "SECTION" && (
          <div>
            <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">
              Class
            </label>
            <select
              value={classLevel}
              onChange={(e) => setClassLevel(e.target.value)}
              className="h-9 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-800 outline-none focus:border-blue-500"
            >
              <option value="">All Classes</option>
              {(data?.filterOptions.classes ?? []).map((c) => (
                <option key={c.level} value={c.level}>
                  {c.label}
                </option>
              ))}
            </select>
          </div>
        )}

        <div className="flex items-end justify-end">
          {data && data.totalAchieversCount > 0 && (
            <button
              type="button"
              onClick={() => void openViewAll("students")}
              className="h-9 w-full sm:w-auto inline-flex items-center justify-center gap-1.5 rounded-xl bg-blue-600 px-4 text-xs font-bold text-white hover:bg-blue-500 transition shadow-xs cursor-pointer"
            >
              <Users className="h-3.5 w-3.5" />
              View All ({data.totalAchieversCount})
            </button>
          )}
        </div>
      </div>

      {/* Branch Academic Overview Strip */}
      {scope === "BRANCH" && data && (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
          <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3">
            <div className="text-[10px] font-bold uppercase text-slate-400">Eligible Students</div>
            <div className="mt-0.5 text-lg font-black text-slate-900">{data.summary.eligibleStudentsCount}</div>
          </div>
          <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3">
            <div className="text-[10px] font-bold uppercase text-slate-400">Classes</div>
            <div className="mt-0.5 text-lg font-black text-slate-900">{data.summary.totalClasses}</div>
          </div>
          <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3">
            <div className="text-[10px] font-bold uppercase text-slate-400">Sections</div>
            <div className="mt-0.5 text-lg font-black text-slate-900">{data.summary.totalSections}</div>
          </div>
          <div className="rounded-xl border border-amber-200/80 bg-amber-50/60 p-3">
            <div className="text-[10px] font-bold uppercase text-amber-700">Highest Average</div>
            <div className="mt-0.5 text-lg font-black text-amber-800">
              {data.summary.highestAverage !== null ? `${data.summary.highestAverage}%` : "—"}
            </div>
          </div>
          <div className="rounded-xl border border-teal-200/80 bg-teal-50/60 p-3">
            <div className="text-[10px] font-bold uppercase text-[#0F766E]">Branch Average</div>
            <div className="mt-0.5 text-lg font-black text-[#0F766E]">
              {data.summary.overallAverage !== null ? `${data.summary.overallAverage}%` : "—"}
            </div>
          </div>
          <div className="rounded-xl border border-blue-200/80 bg-blue-50/60 p-3">
            <div className="text-[10px] font-bold uppercase text-blue-700">Top Section</div>
            <div className="mt-0.5 text-xs font-black text-blue-900 truncate">
              {data.summary.topSection
                ? `${data.summary.topSection.classLabel} Sec ${data.summary.topSection.sectionName} (${data.summary.topSection.sectionAverage}%)`
                : "—"}
            </div>
          </div>
        </div>
      )}

      {error && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-xs font-semibold text-rose-700 flex items-center gap-2">
          <AlertCircle className="h-4 w-4 shrink-0" />
          {error}
        </div>
      )}

      {data?.twoTermPublishingRequired && data.topAchievers.length === 0 && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-4 text-xs font-semibold text-amber-900 flex items-start gap-2.5">
          <Sparkles className="h-4 w-4 shrink-0 text-amber-600 mt-0.5" />
          <div>
            <div className="font-bold">Full Academic Year Ranking Pending Two-Term Publication</div>
            <p className="mt-0.5 text-amber-800 font-normal">
              Official annual rankings require published results for <strong>both Term 1 and Term 2</strong> (Annual Average = (Term 1 + Term 2) / 2). Switch to Term 1 or Term 2 to view published term rankings.
            </p>
          </div>
        </div>
      )}

      {loading ? (
        <div className="py-10 text-center text-xs text-slate-400">Calculating official published rankings...</div>
      ) : !data || data.topAchievers.length === 0 ? (
        !data?.twoTermPublishingRequired && (
          <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50/60 p-8 text-center text-xs text-slate-400">
            <GraduationCap className="h-6 w-6 mx-auto mb-1.5 text-slate-300" />
            No published results available for {PERIOD_LABELS[period]} in the selected scope.
          </div>
        )
      ) : (
        <div className="space-y-5">
          {/* Top 3 Podium */}
          {topThree.length > 0 && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {topThree.map((student) => {
                const theme = podiumTheme(student.rank);
                const MedalIcon = theme.icon;
                return (
                  <div
                    key={student.enrollmentId}
                    className={`rounded-2xl border p-4 transition-all ${theme.card} ${student.rank === 1 ? "md:-translate-y-1" : ""
                      }`}
                  >
                    <div className="flex items-center justify-between gap-2 mb-3">
                      <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${theme.badge}`}>
                        <MedalIcon className="h-3 w-3" />
                        #{student.rank} · {theme.label}
                      </span>
                      <span className={`text-xl font-black ${theme.score}`}>{student.average.toFixed(2)}%</span>
                    </div>

                    <div className="flex items-center gap-3">
                      <AdminAvatar
                        photoUrl={student.photoUrl}
                        name={student.studentName}
                        role="STUDENT"
                        size="md"
                        className="h-12 w-12 rounded-2xl shrink-0 border-2 border-white shadow-xs"
                      />
                      <div className="min-w-0">
                        <h3 className="text-sm font-black text-slate-950 truncate">{student.studentName}</h3>
                        <p className="text-[11px] font-mono text-slate-500">{student.permanentId}</p>
                        <p className="text-[11px] font-semibold text-slate-600 truncate mt-0.5">
                          {student.classLabel} · Sec {student.sectionName}
                          {scope === "ORGANIZATION" ? ` · ${student.branchName}` : ""}
                        </p>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Remaining Top 10 (Ranks 4-10) */}
          {restTopTen.length > 0 && (
            <div className="rounded-2xl border border-slate-200/80 divide-y divide-slate-100 overflow-hidden">
              {restTopTen.map((student) => (
                <div
                  key={student.enrollmentId}
                  className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 hover:bg-slate-50/70 transition"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-slate-100 text-xs font-black text-slate-700">
                      #{student.rank}
                    </span>
                    <AdminAvatar
                      photoUrl={student.photoUrl}
                      name={student.studentName}
                      role="STUDENT"
                      size="sm"
                      className="h-9 w-9 rounded-xl shrink-0 border border-slate-200/70"
                    />
                    <div className="min-w-0">
                      <div className="text-xs sm:text-sm font-bold text-slate-900 truncate">{student.studentName}</div>
                      <div className="text-[11px] text-slate-500 truncate">
                        <span className="font-mono">{student.permanentId}</span> · {student.classLabel} Sec {student.sectionName}
                        {scope === "ORGANIZATION" ? ` · ${student.branchName}` : ""}
                      </div>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-sm font-black text-[#0F766E]">{student.average.toFixed(2)}%</div>
                    <div className="text-[10px] text-slate-400">{student.academicYearName}</div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Organization-Level Top Performing Sections */}
      {scope === "ORGANIZATION" && data && (
        <div className="pt-4 border-t border-slate-100 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-black text-slate-950 flex items-center gap-2">
                <Layers className="h-4 w-4 text-blue-600" />
                Top Performing Sections
              </h3>
              <p className="text-xs text-slate-500">
                Ranked by official section average across eligible students in {PERIOD_LABELS[period]}.
              </p>
            </div>
            {data.totalSectionsCount > 0 && (
              <button
                type="button"
                onClick={() => void openViewAll("sections")}
                className="inline-flex items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-bold text-blue-700 hover:bg-blue-100 cursor-pointer"
              >
                View All Sections ({data.totalSectionsCount})
              </button>
            )}
          </div>

          {data.topSections.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50/60 p-6 text-center text-xs text-slate-400">
              No section averages available for this period.
            </div>
          ) : (
            <div className="overflow-x-auto rounded-2xl border border-slate-200/80">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50/80 text-[11px] font-bold uppercase text-slate-500 border-b border-slate-100">
                  <tr>
                    <th className="px-4 py-2.5">Rank</th>
                    <th className="px-4 py-2.5">Section &amp; Class</th>
                    <th className="px-4 py-2.5">Branch</th>
                    <th className="px-4 py-2.5">Eligible Students</th>
                    <th className="px-4 py-2.5 text-right">Section Average</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.topSections.map((sec) => (
                    <tr key={sec.sectionId} className="hover:bg-slate-50/70">
                      <td className="px-4 py-2.5 font-black text-slate-900">#{sec.rank}</td>
                      <td className="px-4 py-2.5 font-bold text-slate-800">
                        {sec.classLabel} · Section {sec.sectionName}
                      </td>
                      <td className="px-4 py-2.5 text-slate-600">
                        <span className="inline-flex items-center gap-1">
                          <Building2 className="h-3 w-3 text-blue-600" />
                          {sec.branchName}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 text-slate-600">{sec.eligibleStudentsCount} students</td>
                      <td className="px-4 py-2.5 text-right font-black text-[#0F766E]">
                        {sec.sectionAverage.toFixed(2)}%
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* View All Students Modal */}
      {viewAllStudentsOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setViewAllStudentsOpen(false)}
        >
          <div
            className="w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3 bg-gradient-to-r from-[#1E3A8A] via-[#1D4ED8] to-[#0F766E] px-6 py-4 text-white">
              <div>
                <h3 className="text-lg font-black">
                  All Ranked Students · {PERIOD_LABELS[period]}
                </h3>
                <p className="text-xs text-blue-100">
                  {data?.selectedAcademicYear ?? "Academic Year"} · {filteredAllStudents.length} eligible students
                </p>
              </div>
              <button
                type="button"
                onClick={() => setViewAllStudentsOpen(false)}
                className="rounded-xl p-1.5 text-blue-100 hover:bg-white/15 hover:text-white cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="p-4 border-b border-slate-100 bg-slate-50/70">
              <div className="relative">
                <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                <input
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search by student name, Student ID, class, or branch..."
                  className="h-9 w-full rounded-xl border border-slate-200 bg-white pl-9 pr-3 text-xs outline-none focus:border-blue-500"
                />
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-4">
              {loadingAll ? (
                <div className="py-10 text-center text-xs text-slate-400">Loading full ranking...</div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 text-[11px] font-bold uppercase text-slate-500 border-b border-slate-100">
                      <tr>
                        <th className="px-3 py-2.5">Rank</th>
                        <th className="px-3 py-2.5">Student</th>
                        <th className="px-3 py-2.5">Class &amp; Section</th>
                        {scope === "ORGANIZATION" && <th className="px-3 py-2.5">Branch</th>}
                        <th className="px-3 py-2.5 text-right">Average</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredAllStudents.map((s) => (
                        <tr key={s.enrollmentId} className="hover:bg-slate-50/70">
                          <td className="px-3 py-2.5 font-black text-slate-900">#{s.rank}</td>
                          <td className="px-3 py-2.5">
                            <div className="flex items-center gap-2.5">
                              <AdminAvatar photoUrl={s.photoUrl} name={s.studentName} role="STUDENT" size="sm" className="h-8 w-8 rounded-lg" />
                              <div>
                                <div className="font-bold text-slate-900">{s.studentName}</div>
                                <div className="font-mono text-[10px] text-slate-500">{s.permanentId}</div>
                              </div>
                            </div>
                          </td>
                          <td className="px-3 py-2.5 text-slate-700">
                            {s.classLabel} · Sec {s.sectionName}
                          </td>
                          {scope === "ORGANIZATION" && <td className="px-3 py-2.5 text-slate-600">{s.branchName}</td>}
                          <td className="px-3 py-2.5 text-right font-black text-[#0F766E]">{s.average.toFixed(2)}%</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* View All Sections Modal */}
      {viewAllSectionsOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setViewAllSectionsOpen(false)}
        >
          <div
            className="w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3 bg-gradient-to-r from-[#1E3A8A] via-[#1D4ED8] to-[#0F766E] px-6 py-4 text-white">
              <div>
                <h3 className="text-lg font-black">All Top Performing Sections · {PERIOD_LABELS[period]}</h3>
                <p className="text-xs text-blue-100">{filteredAllSections.length} sections ranked</p>
              </div>
              <button
                type="button"
                onClick={() => setViewAllSectionsOpen(false)}
                className="rounded-xl p-1.5 text-blue-100 hover:bg-white/15 hover:text-white cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="p-4 border-b border-slate-100 bg-slate-50/70">
              <div className="relative">
                <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                <input
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search by section, class, or branch..."
                  className="h-9 w-full rounded-xl border border-slate-200 bg-white pl-9 pr-3 text-xs outline-none focus:border-blue-500"
                />
              </div>
            </div>
            <div className="flex-1 overflow-y-auto p-4">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-[11px] font-bold uppercase text-slate-500 border-b border-slate-100">
                    <tr>
                      <th className="px-3 py-2.5">Rank</th>
                      <th className="px-3 py-2.5">Section &amp; Class</th>
                      <th className="px-3 py-2.5">Branch</th>
                      <th className="px-3 py-2.5">Eligible Students</th>
                      <th className="px-3 py-2.5 text-right">Section Average</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredAllSections.map((sec) => (
                      <tr key={sec.sectionId} className="hover:bg-slate-50/70">
                        <td className="px-3 py-2.5 font-black text-slate-900">#{sec.rank}</td>
                        <td className="px-3 py-2.5 font-bold text-slate-800">
                          {sec.classLabel} · Section {sec.sectionName}
                        </td>
                        <td className="px-3 py-2.5 text-slate-600">{sec.branchName}</td>
                        <td className="px-3 py-2.5 text-slate-600">{sec.eligibleStudentsCount} students</td>
                        <td className="px-3 py-2.5 text-right font-black text-[#0F766E]">
                          {sec.sectionAverage.toFixed(2)}%
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
