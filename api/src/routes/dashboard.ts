import { Router } from "express";
import { getAcademicExcellenceRankings, type RankingPeriod } from "../lib/academicExcellence.js";
import { prisma } from "../lib/prisma.js";
import { getSuperAdminAnalytics, type AnalyticsPeriod } from "../lib/dashboardAnalytics.js";
import { requireAuth, requireRole } from "../middleware/auth.js";

export const dashboardRouter = Router();

// Official About Ilays Academy Institutional Stats (Accessible by all authenticated users)
dashboardRouter.get("/about-institution", requireAuth, async (req, res, next) => {
  try {
    const totalBranches = await prisma.school.count();
    res.json({
      institutionName: "Ilays Academy",
      established: 2017,
      totalBranches,
    });
  } catch (err) {
    next(err);
  }
});

dashboardRouter.get("/summary", requireAuth, requireRole("SUPER_ADMIN"), async (_req, res) => {
  type SummaryScalars = {
    organizations: number;
    schools: number;
    users: number;
    students: number;
    maleStudents: number;
    femaleStudents: number;
    teachers: number;
    staff: number;
    accountants: number;
    activeEnrollments: number;
    enrolledThisYear: number;
    newAdmissionsThisYear: number;
    parents: number;
    paymentsAmount: number;
    pendingTransfers: number;
    totalSchoolAdmins: number;
    assignedSchoolAdmins: number;
    totalEmployees: number;
    classesCount: number;
    sectionsCount: number;
  };

  // Phase 1A: Consolidated 15 scalar count & sum queries into 1 raw SQL query.
  // Preserves graduateRows and feeTotals as relational queries.
  const [
    scalarRows,
    graduateRows,
    feeTotals,
  ] = await Promise.all([
    prisma.$queryRaw<SummaryScalars[]>`
      SELECT
        (SELECT COUNT(*)::int FROM "Organization") AS "organizations",
        (SELECT COUNT(*)::int FROM "School") AS "schools",
        (SELECT COUNT(*)::int FROM "User") AS "users",
        (SELECT COUNT(*)::int FROM "Student") AS "students",
        (SELECT COUNT(*)::int FROM "Student" WHERE "gender"::text = 'MALE') AS "maleStudents",
        (SELECT COUNT(*)::int FROM "Student" WHERE "gender"::text = 'FEMALE') AS "femaleStudents",
        (SELECT COUNT(*)::int FROM "Teacher" WHERE "isActive" = true) AS "teachers",
        (SELECT COUNT(*)::int FROM "StaffMember" WHERE "isActive" = true) AS "staff",
        (SELECT COUNT(*)::int FROM "Accountant" WHERE "status"::text = 'ACTIVE') AS "accountants",
        (SELECT COUNT(*)::int FROM "Enrollment" WHERE "status"::text = 'ACTIVE') AS "activeEnrollments",
        (SELECT COUNT(*)::int FROM "Enrollment" e JOIN "AcademicYear" ay ON ay.id = e."academicYearId" WHERE ay."isCurrent" = true) AS "enrolledThisYear",
        (SELECT COUNT(DISTINCT e."studentId")::int FROM "Enrollment" e JOIN "AcademicYear" ay ON ay.id = e."academicYearId" WHERE ay."isCurrent" = true AND NOT EXISTS (SELECT 1 FROM "Enrollment" e2 JOIN "AcademicYear" ay2 ON ay2.id = e2."academicYearId" WHERE e2."studentId" = e."studentId" AND ay2."startDate" < ay."startDate")) AS "newAdmissionsThisYear",
        (SELECT COUNT(*)::int FROM "Guardian") AS "parents",
        (SELECT COALESCE(SUM("amount"), 0)::int FROM "Payment" WHERE "voidedAt" IS NULL) AS "paymentsAmount",
        (SELECT COUNT(*)::int FROM "TransferRequest" WHERE "status"::text IN ('PENDING', 'WAITING_FOR_SECTION')) AS "pendingTransfers",
        (SELECT COUNT(*)::int FROM "SchoolAdmin") AS "totalSchoolAdmins",
        (SELECT COUNT(*)::int FROM "AdminSchool" WHERE "status"::text = 'ACTIVE') AS "assignedSchoolAdmins",
        (SELECT COUNT(*)::int FROM "Employee") AS "totalEmployees",
        (SELECT COUNT(*)::int FROM "ClassGroup") AS "classesCount",
        (SELECT COUNT(*)::int FROM "Section") AS "sectionsCount"
    `,
    prisma.alumniRecord.findMany({ select: { schoolId: true, studentId: true }, distinct: ["schoolId", "studentId"] }),
    prisma.studentFee.groupBy({ by: ["schoolId"], _sum: { amount: true, paidAmount: true } }),
  ]);

  const scalars = scalarRows[0] ?? {
    organizations: 0,
    schools: 0,
    users: 0,
    students: 0,
    maleStudents: 0,
    femaleStudents: 0,
    teachers: 0,
    staff: 0,
    accountants: 0,
    activeEnrollments: 0,
    enrolledThisYear: 0,
    newAdmissionsThisYear: 0,
    parents: 0,
    paymentsAmount: 0,
    pendingTransfers: 0,
    totalSchoolAdmins: 0,
    assignedSchoolAdmins: 0,
    totalEmployees: 0,
    classesCount: 0,
    sectionsCount: 0,
  };

  const organizations = Number(scalars.organizations);
  const schools = Number(scalars.schools);
  const users = Number(scalars.users);
  const students = Number(scalars.students);
  const maleStudents = Number(scalars.maleStudents);
  const femaleStudents = Number(scalars.femaleStudents);
  const teachers = Number(scalars.teachers);
  const staff = Number(scalars.staff);
  const accountants = Number(scalars.accountants);
  const activeEnrollments = Number(scalars.activeEnrollments);
  const enrolledThisYear = Number(scalars.enrolledThisYear);
  const newAdmissionsThisYear = Number(scalars.newAdmissionsThisYear);
  const parents = Number(scalars.parents);
  const pendingTransfers = Number(scalars.pendingTransfers);
  const totalSchoolAdmins = Number(scalars.totalSchoolAdmins);
  const assignedSchoolAdmins = Number(scalars.assignedSchoolAdmins);
  const totalEmployees = Number(scalars.totalEmployees);
  const classesCount = Number(scalars.classesCount);
  const sectionsCount = Number(scalars.sectionsCount);
  const feesCollected = Number(scalars.paymentsAmount);

  const [schoolList, schoolRoles, activeAdminSchools] = await Promise.all([
    prisma.school.findMany({
      orderBy: { name: "asc" },
      select: {
        id: true,
        publicId: true,
        name: true,
        code: true,
        type: true,
        address: true,
        primaryColor: true,
        accentColor: true,
        iconKey: true,
        isActive: true,
        isDemo: true,
        organization: { select: { name: true } },
        _count: {
          select: {
            enrollments: { where: { status: "ACTIVE" } },
            guardianSchools: { where: { status: "ACTIVE" } },
            users: true,
          },
        },
      },
    }),
    prisma.user.groupBy({
      by: ["schoolId", "role"],
      where: { schoolId: { not: null } },
      _count: { _all: true },
    }),
    prisma.adminSchool.findMany({
      where: { status: "ACTIVE" },
      include: {
        admin: {
          include: {
            user: { select: { id: true, firstName: true, lastName: true, email: true, phone: true, photoUrl: true } },
            employee: { select: { photoUrl: true, phone: true } },
          },
        },
      },
    }),
  ]);

  const adminBySchool = new Map<string, (typeof activeAdminSchools)[number]>();
  for (const as of activeAdminSchools) {
    if (as.schoolId && !adminBySchool.has(as.schoolId)) {
      adminBySchool.set(as.schoolId, as);
    }
  }

  const roleCount = (schoolId: string, roles: string[]) =>
    schoolRoles
      .filter((row) => row.schoolId === schoolId && roles.includes(row.role))
      .reduce((total, row) => total + row._count._all, 0);

  const graduatesBySchool = new Map<string, number>();
  for (const row of graduateRows) {
    graduatesBySchool.set(row.schoolId, (graduatesBySchool.get(row.schoolId) ?? 0) + 1);
  }

  const feesBySchool = new Map(
    feeTotals.map((row) => [
      row.schoolId,
      {
        collected: row._sum.paidAmount ?? 0,
        outstanding: Math.max((row._sum.amount ?? 0) - (row._sum.paidAmount ?? 0), 0),
      },
    ])
  );
  const feesOutstanding = [...feesBySchool.values()].reduce((total, row) => total + row.outstanding, 0);

  const activeSchools = schoolList.filter((s) => s.isActive).length;

  res.json({
    organizations,
    schools,
    activeSchools,
    users,
    students,
    maleStudents,
    femaleStudents,
    teachers,
    staff,
    accountants,
    totalEmployees: Math.max(totalEmployees, staff),
    schoolAdminsTotal: totalSchoolAdmins,
    schoolAdminsAssigned: assignedSchoolAdmins,
    schoolAdminsUnassigned: Math.max(0, totalSchoolAdmins - assignedSchoolAdmins),
    parents,
    graduates: new Set(graduateRows.map((row) => row.studentId)).size,
    activeEnrollments,
    enrolledThisYear,
    newAdmissionsThisYear,
    classesCount,
    sectionsCount,
    pendingTransfers,
    feesCollected,
    feesOutstanding,
    schoolList: schoolList.map((school) => {
      const activeAdmin = adminBySchool.get(school.id);
      return {
        id: school.id,
        publicId: school.publicId,
        name: school.name,
        code: school.code,
        type: school.type,
        address: school.address,
        primaryColor: school.primaryColor,
        accentColor: school.accentColor,
        iconKey: school.iconKey,
        isActive: school.isActive,
        isDemo: school.isDemo,
        organization: school.organization?.name || "Ilays Academy",
        activeEnrollments: school._count.enrollments,
        parents: school._count.guardianSchools,
        users: school._count.users,
        teachers: roleCount(school.id, ["TEACHER"]),
        staff: roleCount(school.id, ["SCHOOL_ADMIN", "ACCOUNTANT", "STAFF"]),
        alumni: graduatesBySchool.get(school.id) ?? 0,
        feesCollected: feesBySchool.get(school.id)?.collected ?? 0,
        feesOutstanding: feesBySchool.get(school.id)?.outstanding ?? 0,
        admin: activeAdmin
          ? {
            id: activeAdmin.admin.id,
            publicId: activeAdmin.admin.publicId,
            userId: activeAdmin.admin.user.id,
            firstName: activeAdmin.admin.user.firstName,
            lastName: activeAdmin.admin.user.lastName,
            name: `${activeAdmin.admin.user.firstName} ${activeAdmin.admin.user.lastName}`.trim(),
            email: activeAdmin.admin.user.email,
            phone: activeAdmin.admin.user.phone || activeAdmin.admin.employee?.phone || "",
            photoUrl: activeAdmin.admin.user.photoUrl || activeAdmin.admin.employee?.photoUrl || null,
          }
          : null,
      };
    }),
  });
});

dashboardRouter.get("/superadmin/analytics", requireAuth, requireRole("SUPER_ADMIN"), async (req, res, next) => {
  try {
    const rawPeriod = String(req.query.period || "MONTHLY").toUpperCase();
    const period: AnalyticsPeriod =
      rawPeriod === "QUARTERLY" || rawPeriod === "YEARLY" ? rawPeriod : "MONTHLY";
    const schoolId = typeof req.query.branchId === "string" && req.query.branchId.trim()
      ? req.query.branchId.trim()
      : undefined;
    const academicYearName = typeof req.query.academicYear === "string" && req.query.academicYear.trim()
      ? req.query.academicYear.trim()
      : undefined;
    const startDate = typeof req.query.startDate === "string" && req.query.startDate.trim()
      ? new Date(req.query.startDate)
      : undefined;
    const endDate = typeof req.query.endDate === "string" && req.query.endDate.trim()
      ? new Date(req.query.endDate)
      : undefined;

    const data = await getSuperAdminAnalytics({
      schoolId,
      academicYearName,
      period,
      startDate: startDate && !Number.isNaN(startDate.getTime()) ? startDate : undefined,
      endDate: endDate && !Number.isNaN(endDate.getTime()) ? endDate : undefined,
    });
    res.json(data);
  } catch (error) {
    next(error);
  }
});

dashboardRouter.get("/superadmin/academic-excellence", requireAuth, requireRole("SUPER_ADMIN"), async (req, res, next) => {
  try {
    const rawPeriod = String(req.query.period || "TERM_1").toUpperCase();
    const period: RankingPeriod =
      rawPeriod === "TERM_2" || rawPeriod === "FULL_YEAR" ? rawPeriod : "TERM_1";
    const schoolId = typeof req.query.branchId === "string" && req.query.branchId.trim()
      ? req.query.branchId.trim()
      : undefined;
    const academicYearName = typeof req.query.academicYear === "string" && req.query.academicYear.trim()
      ? req.query.academicYear.trim()
      : undefined;
    const classLevel = typeof req.query.classLevel === "string" && req.query.classLevel.trim()
      ? req.query.classLevel.trim()
      : undefined;
    const includeAll = req.query.all === "true";

    const data = await getAcademicExcellenceRankings({
      scope: "ORGANIZATION",
      schoolId,
      academicYearName,
      classLevel,
      period,
      includeAll,
    });
    res.json(data);
  } catch (error) {
    next(error);
  }
});
