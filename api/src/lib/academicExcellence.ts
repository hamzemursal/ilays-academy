import type { Prisma } from "@prisma/client";
import { loadExaminations, type PublishedMark, type TermAverage, type YearAverage } from "./examAverages.js";
import { levelLabel } from "./levels.js";
import { studentPhotoPath } from "./photos.js";
import { prisma } from "./prisma.js";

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

export function computeCompetitionRanks<T extends { average: number; studentName: string }>(
  items: T[],
): Array<T & { rank: number }> {
  const sorted = [...items].sort((a, b) => {
    if (b.average !== a.average) return b.average - a.average;
    return a.studentName.localeCompare(b.studentName);
  });

  let currentRank = 0;
  let lastAvg: number | null = null;
  return sorted.map((item, idx) => {
    if (lastAvg === null || item.average !== lastAvg) {
      currentRank = idx + 1;
      lastAvg = item.average;
    }
    return { ...item, rank: currentRank };
  });
}

export function computeSectionCompetitionRanks<T extends { sectionAverage: number; sectionName: string; branchName: string }>(
  items: T[],
): Array<T & { rank: number }> {
  const sorted = [...items].sort((a, b) => {
    if (b.sectionAverage !== a.sectionAverage) return b.sectionAverage - a.sectionAverage;
    const branchCmp = a.branchName.localeCompare(b.branchName);
    if (branchCmp !== 0) return branchCmp;
    return a.sectionName.localeCompare(b.sectionName);
  });

  let currentRank = 0;
  let lastAvg: number | null = null;
  return sorted.map((item, idx) => {
    if (lastAvg === null || item.sectionAverage !== lastAvg) {
      currentRank = idx + 1;
      lastAvg = item.sectionAverage;
    }
    return { ...item, rank: currentRank };
  });
}

export function selectTopWithTieCutoff<T extends { rank: number }>(ranked: T[], topN = 10): T[] {
  if (ranked.length <= topN) return ranked;
  const cutoffRank = ranked[topN - 1]?.rank ?? topN;
  return ranked.filter((item) => item.rank <= cutoffRank);
}

export function computeOfficialPeriodResult(
  exam: { term1: TermAverage; term2: TermAverage; overall: YearAverage } | undefined,
  period: RankingPeriod,
): { average: number; status: "final" | "provisional" } | null {
  if (!exam) return null;

  if (period === "TERM_1") {
    if (exam.term1.publishedCount <= 0 || exam.term1.average === null || exam.term1.status === "unavailable") {
      return null;
    }
    return {
      average: exam.term1.average,
      status: exam.term1.status === "final" ? "final" : "provisional",
    };
  }

  if (period === "TERM_2") {
    if (exam.term2.publishedCount <= 0 || exam.term2.average === null || exam.term2.status === "unavailable") {
      return null;
    }
    return {
      average: exam.term2.average,
      status: exam.term2.status === "final" ? "final" : "provisional",
    };
  }

  // FULL_YEAR: strictly requires BOTH Term 1 AND Term 2 to have published results
  const t1Ready = exam.term1.publishedCount > 0 && exam.term1.average !== null && exam.term1.status !== "unavailable";
  const t2Ready = exam.term2.publishedCount > 0 && exam.term2.average !== null && exam.term2.status !== "unavailable";
  if (!t1Ready || !t2Ready || exam.term1.average === null || exam.term2.average === null) {
    return null;
  }

  const annualAverage = Math.round(((exam.term1.average + exam.term2.average) / 2) * 100) / 100;
  return {
    average: annualAverage,
    status: exam.term1.status === "final" && exam.term2.status === "final" ? "final" : "provisional",
  };
}

export async function getAcademicExcellenceRankings(params: {
  scope: ExcellenceScope;
  schoolId?: string;
  sectionId?: string;
  academicYearId?: string;
  academicYearName?: string;
  classLevel?: string;
  period: RankingPeriod;
  includeAll?: boolean;
}) {
  const { scope, schoolId, sectionId, academicYearId, academicYearName, classLevel, period, includeAll = false } = params;

  // 1. Load filter options & resolve target academic years
  const allSchools =
    scope === "ORGANIZATION"
      ? await prisma.school.findMany({
          orderBy: { name: "asc" },
          select: { id: true, name: true, code: true, isActive: true },
        })
      : [];

  const academicYearsScope = await prisma.academicYear.findMany({
    where: schoolId ? { schoolId } : undefined,
    orderBy: [{ isCurrent: "desc" }, { startDate: "desc" }],
    select: { id: true, name: true, isCurrent: true, startDate: true, schoolId: true },
  });

  // Determine default academic year if none specified
  let targetYearIds: string[] = [];
  let selectedYearLabel = "";
  if (scope === "ORGANIZATION") {
    const yearNames = Array.from(new Set(academicYearsScope.map((y) => y.name)));
    const targetName =
      academicYearName ||
      academicYearsScope.find((y) => y.isCurrent)?.name ||
      yearNames[0] ||
      "";
    selectedYearLabel = targetName;
    if (targetName) {
      targetYearIds = academicYearsScope.filter((y) => y.name === targetName).map((y) => y.id);
    }
  } else if (scope === "SECTION" && sectionId) {
    const sec = await prisma.section.findUnique({
      where: { id: sectionId },
      select: { classGroup: { select: { academicYearId: true, academicYear: { select: { name: true } } } } },
    });
    const resolvedId = academicYearId || sec?.classGroup.academicYearId;
    if (resolvedId) {
      targetYearIds = [resolvedId];
      selectedYearLabel =
        academicYearsScope.find((y) => y.id === resolvedId)?.name ?? sec?.classGroup.academicYear.name ?? "";
    }
  } else {
    const targetYr =
      (academicYearId ? academicYearsScope.find((y) => y.id === academicYearId) : undefined) ??
      academicYearsScope.find((y) => y.isCurrent) ??
      academicYearsScope[0];
    if (targetYr) {
      targetYearIds = [targetYr.id];
      selectedYearLabel = targetYr.name;
    }
  }

  // 2. Load enrollments in scope
  const enrollmentWhere: Prisma.EnrollmentWhereInput = {
    ...(schoolId ? { schoolId } : {}),
    ...(sectionId ? { sectionId } : {}),
    ...(targetYearIds.length > 0 ? { academicYearId: { in: targetYearIds } } : {}),
    ...(classLevel ? { classGroup: { level: classLevel as any } } : {}),
  };

  const enrollments =
    targetYearIds.length === 0 && scope !== "SECTION"
      ? []
      : await prisma.enrollment.findMany({
          where: enrollmentWhere,
          select: {
            id: true,
            studentId: true,
            schoolId: true,
            academicYearId: true,
            classGroupId: true,
            sectionId: true,
            status: true,
            student: {
              select: {
                id: true,
                permanentId: true,
                firstName: true,
                fatherName: true,
                grandfatherName: true,
                photoUrl: true,
                photoStorageKey: true,
              },
            },
            school: { select: { id: true, name: true, code: true } },
            academicYear: { select: { id: true, name: true } },
            classGroup: { select: { id: true, level: true } },
            section: {
              select: {
                id: true,
                name: true,
                subjects: { select: { subjectId: true } },
              },
            },
          },
        });

  if (enrollments.length === 0) {
    return {
      scope,
      period,
      selectedAcademicYear: selectedYearLabel || null,
      twoTermPublishingRequired: period === "FULL_YEAR",
      summary: {
        eligibleStudentsCount: 0,
        totalClasses: 0,
        totalSections: 0,
        highestAverage: null,
        overallAverage: null,
        topSection: null,
      },
      topAchievers: [] as RankedStudentEntry[],
      allAchievers: [] as RankedStudentEntry[],
      totalAchieversCount: 0,
      topSections: [] as RankedSectionEntry[],
      allSections: [] as RankedSectionEntry[],
      totalSectionsCount: 0,
      filterOptions: {
        academicYears:
          scope === "ORGANIZATION"
            ? Array.from(new Set(academicYearsScope.map((y) => y.name))).map((name) => ({ id: name, name }))
            : academicYearsScope.map((y) => ({ id: y.id, name: y.name, isCurrent: y.isCurrent })),
        branches: allSchools,
        classes: [] as Array<{ level: string; label: string }>,
      },
    };
  }

  // 3. Batch-load published marks and subject names (zero N+1)
  const enrollmentIds = enrollments.map((e) => e.id);
  const subjectIds = Array.from(new Set(enrollments.flatMap((e) => e.section.subjects.map((s) => s.subjectId))));

  const [publishedMarksRaw, subjectsRaw] = await Promise.all([
    prisma.subjectResult.findMany({
      where: { enrollmentId: { in: enrollmentIds }, state: "PUBLISHED" },
      select: { enrollmentId: true, examSubjectId: true, marks: true, isAbsent: true },
    }),
    subjectIds.length > 0
      ? prisma.subject.findMany({ where: { id: { in: subjectIds } }, select: { id: true, name: true } })
      : Promise.resolve([]),
  ]);

  const publishedMarks: PublishedMark[] = publishedMarksRaw;
  const subjectNameMap = new Map(subjectsRaw.map((s) => [s.id, s.name]));

  const examMap = await loadExaminations(
    prisma as any,
    enrollments.map((e) => ({
      id: e.id,
      academicYearId: e.academicYearId,
      classGroupId: e.classGroupId,
      sectionId: e.sectionId,
      sectionSubjectIds: e.section.subjects.map((s) => s.subjectId),
    })),
    publishedMarks,
    subjectNameMap,
  );

  // 4. Compute eligible student scores for the requested period
  const eligibleItems: Array<Omit<RankedStudentEntry, "rank">> = [];
  const classSet = new Set<string>();
  const sectionSet = new Set<string>();
  const availableLevelsMap = new Map<string, string>();

  // Also track section averages across all eligible students in each section
  const sectionBuckets = new Map<
    string,
    {
      sectionId: string;
      sectionName: string;
      classGroupId: string;
      classLabel: string;
      schoolId: string;
      branchName: string;
      branchCode: string;
      academicYearId: string;
      academicYearName: string;
      sumAverages: number;
      count: number;
    }
  >();

  let anyTerm1Published = false;
  let anyTerm2Published = false;

  for (const enr of enrollments) {
    classSet.add(enr.classGroupId);
    sectionSet.add(enr.sectionId);
    availableLevelsMap.set(enr.classGroup.level, levelLabel(enr.classGroup.level));

    const exam = examMap.get(enr.id);
    if (exam?.term1.publishedCount && exam.term1.average !== null) anyTerm1Published = true;
    if (exam?.term2.publishedCount && exam.term2.average !== null) anyTerm2Published = true;

    const periodResult = computeOfficialPeriodResult(exam, period);
    if (!periodResult) continue;

    const studentName = [enr.student.firstName, enr.student.fatherName, enr.student.grandfatherName]
      .filter(Boolean)
      .join(" ");
    const photoUrl = studentPhotoPath(enr.student.id, enr.student.photoUrl, enr.student.photoStorageKey);
    const cLabel = levelLabel(enr.classGroup.level);

    eligibleItems.push({
      studentId: enr.student.id,
      enrollmentId: enr.id,
      permanentId: enr.student.permanentId,
      studentName,
      photoUrl,
      schoolId: enr.school.id,
      branchName: enr.school.name,
      branchCode: enr.school.code,
      academicYearId: enr.academicYear.id,
      academicYearName: enr.academicYear.name,
      classGroupId: enr.classGroupId,
      classLabel: cLabel,
      sectionId: enr.sectionId,
      sectionName: enr.section.name,
      average: periodResult.average,
      status: periodResult.status,
      term1Average: exam?.term1.average ?? null,
      term2Average: exam?.term2.average ?? null,
    });

    const secBucket = sectionBuckets.get(enr.sectionId) ?? {
      sectionId: enr.sectionId,
      sectionName: enr.section.name,
      classGroupId: enr.classGroupId,
      classLabel: cLabel,
      schoolId: enr.school.id,
      branchName: enr.school.name,
      branchCode: enr.school.code,
      academicYearId: enr.academicYear.id,
      academicYearName: enr.academicYear.name,
      sumAverages: 0,
      count: 0,
    };
    secBucket.sumAverages += periodResult.average;
    secBucket.count += 1;
    sectionBuckets.set(enr.sectionId, secBucket);
  }

  const rankedStudents = computeCompetitionRanks(eligibleItems);
  const topAchievers = selectTopWithTieCutoff(rankedStudents, 10);

  const sectionEntries = [...sectionBuckets.values()].map((b) => ({
    sectionId: b.sectionId,
    sectionName: b.sectionName,
    classGroupId: b.classGroupId,
    classLabel: b.classLabel,
    schoolId: b.schoolId,
    branchName: b.branchName,
    branchCode: b.branchCode,
    academicYearId: b.academicYearId,
    academicYearName: b.academicYearName,
    eligibleStudentsCount: b.count,
    sectionAverage: Math.round((b.sumAverages / b.count) * 100) / 100,
  }));
  const rankedSections = computeSectionCompetitionRanks(sectionEntries);
  const topSections = selectTopWithTieCutoff(rankedSections, 10);

  const overallAverage =
    rankedStudents.length > 0
      ? Math.round((rankedStudents.reduce((s, r) => s + r.average, 0) / rankedStudents.length) * 100) / 100
      : null;

  return {
    scope,
    period,
    selectedAcademicYear: selectedYearLabel || null,
    twoTermPublishingRequired: period === "FULL_YEAR" && (!anyTerm1Published || !anyTerm2Published),
    summary: {
      eligibleStudentsCount: rankedStudents.length,
      totalClasses: classSet.size,
      totalSections: sectionSet.size,
      highestAverage: rankedStudents[0]?.average ?? null,
      overallAverage,
      topSection: rankedSections[0] ?? null,
    },
    topAchievers,
    allAchievers: includeAll ? rankedStudents : [],
    totalAchieversCount: rankedStudents.length,
    topSections,
    allSections: includeAll ? rankedSections : [],
    totalSectionsCount: rankedSections.length,
    filterOptions: {
      academicYears:
        scope === "ORGANIZATION"
          ? Array.from(new Set(academicYearsScope.map((y) => y.name))).map((name) => ({ id: name, name }))
          : academicYearsScope.map((y) => ({ id: y.id, name: y.name, isCurrent: y.isCurrent })),
      branches: allSchools,
      classes: [...availableLevelsMap.entries()].map(([level, label]) => ({ level, label })),
    },
  };
}
