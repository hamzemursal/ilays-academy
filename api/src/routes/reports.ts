import { Router } from "express";
import { getAcademicExcellenceRankings, type RankingPeriod } from "../lib/academicExcellence.js";
import { prisma } from "../lib/prisma.js";
import { getBranchAnalytics, type AnalyticsPeriod } from "../lib/dashboardAnalytics.js";
import { levelLabel, terminalLevelsForSchool } from "../lib/levels.js";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { HttpError } from "../middleware/error.js";

async function schoolOfUser(userId: string) {
  const user = await prisma.user.findUnique({ where: { id: userId }, include: { school: true } });
  if (!user?.school?.isActive) throw new HttpError(403, "You are not allowed to access this record.");
  return user.school;
}

export const reportsRouter = Router();

reportsRouter.get("/dashboard/school/analytics", requireAuth, requireRole("SCHOOL_ADMIN"), async (req, res, next) => {
  try {
    const school = await schoolOfUser(req.authUser!.id);
    const requestedBranchId =
      (typeof req.query.schoolId === "string" && req.query.schoolId.trim()) ||
      (typeof req.query.branchId === "string" && req.query.branchId.trim()) ||
      "";
    if (requestedBranchId && requestedBranchId !== school.id) {
      throw new HttpError(403, "You are not authorized to access analytics for another branch.");
    }

    const rawPeriod = String(req.query.period || "MONTHLY").toUpperCase();
    const period: AnalyticsPeriod =
      rawPeriod === "QUARTERLY" || rawPeriod === "YEARLY" ? rawPeriod : "MONTHLY";
    const academicYearId = typeof req.query.academicYearId === "string" && req.query.academicYearId.trim()
      ? req.query.academicYearId.trim()
      : undefined;
    const startDate = typeof req.query.startDate === "string" && req.query.startDate.trim()
      ? new Date(req.query.startDate)
      : undefined;
    const endDate = typeof req.query.endDate === "string" && req.query.endDate.trim()
      ? new Date(req.query.endDate)
      : undefined;

    const data = await getBranchAnalytics(school.id, {
      academicYearId,
      period,
      startDate: startDate && !Number.isNaN(startDate.getTime()) ? startDate : undefined,
      endDate: endDate && !Number.isNaN(endDate.getTime()) ? endDate : undefined,
    });
    res.json(data);
  } catch (error) {
    next(error);
  }
});

reportsRouter.get("/dashboard/school/academic-excellence", requireAuth, requireRole("SCHOOL_ADMIN"), async (req, res, next) => {
  try {
    const school = await schoolOfUser(req.authUser!.id);
    const requestedBranchId =
      (typeof req.query.schoolId === "string" && req.query.schoolId.trim()) ||
      (typeof req.query.branchId === "string" && req.query.branchId.trim()) ||
      "";
    if (requestedBranchId && requestedBranchId !== school.id) {
      throw new HttpError(403, "You are not authorized to access academic rankings for another branch.");
    }

    const rawPeriod = String(req.query.period || "TERM_1").toUpperCase();
    const period: RankingPeriod =
      rawPeriod === "TERM_2" || rawPeriod === "FULL_YEAR" ? rawPeriod : "TERM_1";
    const academicYearId = typeof req.query.academicYearId === "string" && req.query.academicYearId.trim()
      ? req.query.academicYearId.trim()
      : undefined;
    const classLevel = typeof req.query.classLevel === "string" && req.query.classLevel.trim()
      ? req.query.classLevel.trim()
      : undefined;
    const includeAll = req.query.all === "true";

    const data = await getAcademicExcellenceRankings({
      scope: "BRANCH",
      schoolId: school.id,
      academicYearId,
      classLevel,
      period,
      includeAll,
    });
    res.json(data);
  } catch (error) {
    next(error);
  }
});

reportsRouter.get("/dashboard/school", requireAuth, requireRole("SCHOOL_ADMIN"), async (req, res, next) => {
  try {
    const school = await schoolOfUser(req.authUser!.id);
    const currentYear =
      (await prisma.academicYear.findFirst({
        where: { schoolId: school.id, isCurrent: true },
        select: { id: true, name: true, startDate: true },
      })) ??
      (await prisma.academicYear.findFirst({
        where: { schoolId: school.id },
        orderBy: { startDate: "desc" },
        select: { id: true, name: true, startDate: true },
      }));

    const [
      students,
      activeEnrollments,
      enrolledThisYear,
      newAdmissionsThisYear,
      teachers,
      staff,
      accountants,
      unpaidFees,
      partialFees,
      paidFees,
      feeOutstanding,
      feeCollected,
      pendingTransfers,
      alumni,
      parents,
      publishedAnnouncements,
      upcomingExams,
      attendancePresent,
      attendanceTotal,
      classesCount,
      sectionsCount,
      yearTrends,
    ] = await Promise.all([
      prisma.student.count({ where: { enrollments: { some: { schoolId: school.id } } } }),
      prisma.enrollment.count({ where: { schoolId: school.id, status: "ACTIVE" } }),
      currentYear
        ? prisma.enrollment.count({ where: { schoolId: school.id, academicYearId: currentYear.id } })
        : Promise.resolve(0),
      currentYear
        ? prisma.enrollment.count({
            where: {
              schoolId: school.id,
              academicYearId: currentYear.id,
              student: {
                enrollments: {
                  none: {
                    schoolId: school.id,
                    academicYear: { startDate: { lt: currentYear.startDate } },
                  },
                },
              },
            },
          })
        : Promise.resolve(0),
      prisma.teacher.count({
        where: {
          organizationId: school.organizationId,
          isActive: true,
          OR: [
            { schools: { some: { schoolId: school.id, status: "ACTIVE" } } },
            { user: { schoolId: school.id } },
            { assignments: { some: { schoolId: school.id } } },
          ],
        },
      }),
      prisma.staffMember.count({
        where: {
          isActive: true,
          OR: [
            { schoolId: school.id },
            { employments: { some: { schoolId: school.id, status: "ACTIVE" } } },
          ],
        },
      }),
      prisma.accountantSchool.count({
        where: { schoolId: school.id, status: "ACTIVE", accountant: { status: "ACTIVE" } },
      }),
      prisma.studentFee.count({ where: { schoolId: school.id, status: "UNPAID" } }),
      prisma.studentFee.count({ where: { schoolId: school.id, status: "PARTIALLY_PAID" } }),
      prisma.studentFee.count({ where: { schoolId: school.id, status: "PAID" } }),
      prisma.studentFee.aggregate({
        where: { schoolId: school.id, status: { in: ["UNPAID", "PARTIALLY_PAID"] } },
        _sum: { amount: true, paidAmount: true },
      }),
      prisma.payment.aggregate({
        where: { voidedAt: null, studentFee: { schoolId: school.id } },
        _sum: { amount: true },
      }),
      prisma.transferRequest.count({ where: { OR: [{ fromSchoolId: school.id }, { toSchoolId: school.id }], status: "PENDING" } }),
      prisma.alumniRecord.findMany({ where: { schoolId: school.id }, select: { studentId: true }, distinct: ["studentId"] }),
      prisma.guardian.count({
        where: {
          students: {
            some: {
              status: "ACTIVE",
              student: { enrollments: { some: { schoolId: school.id } } },
            },
          },
        },
      }),
      prisma.announcement.count({ where: { schoolId: school.id, status: "PUBLISHED" } }),
      prisma.exam.count({ where: { schoolId: school.id } }),
      prisma.attendanceRecord.count({ where: { enrollment: { schoolId: school.id }, status: "PRESENT" } }),
      prisma.attendanceRecord.count({ where: { enrollment: { schoolId: school.id } } }),
      prisma.classGroup.count({ where: { schoolId: school.id } }),
      prisma.section.count({ where: { classGroup: { schoolId: school.id } } }),
      prisma.academicYear.findMany({
        where: { schoolId: school.id },
        orderBy: { startDate: "asc" },
        take: -5,
        select: {
          id: true,
          name: true,
          isCurrent: true,
          _count: { select: { enrollments: true } },
        },
      }),
    ]);

    const [recentPayments, recentEnrollments, recentConduct, attendanceTodayBreakdown] = await Promise.all([
      prisma.payment.findMany({
        where: { voidedAt: null, studentFee: { schoolId: school.id } },
        orderBy: { createdAt: "desc" },
        take: 3,
        include: { studentFee: { include: { enrollment: { include: { student: true } } } } },
      }),
      prisma.enrollment.findMany({
        where: { schoolId: school.id, status: "ACTIVE" },
        orderBy: { createdAt: "desc" },
        take: 3,
        include: { student: true, classGroup: true, section: true },
      }),
      prisma.conductReport.findMany({
        where: { schoolId: school.id },
        orderBy: { createdAt: "desc" },
        take: 3,
        include: { student: true },
      }),
      prisma.attendanceRecord.groupBy({
        by: ["status"],
        where: { enrollment: { schoolId: school.id }, date: { gte: new Date(new Date().setHours(0, 0, 0, 0)) } },
        _count: { _all: true },
      }),
    ]);

    const attMap = new Map(attendanceTodayBreakdown.map((row) => [row.status, row._count._all]));
    const presentToday = attMap.get("PRESENT") ?? 0;
    const absentToday = attMap.get("ABSENT") ?? 0;
    const lateToday = attMap.get("LATE") ?? 0;
    const onLeaveToday = attMap.get("EXCUSED") ?? 0;

    const outstandingAmount = Math.max((feeOutstanding._sum.amount ?? 0) - (feeOutstanding._sum.paidAmount ?? 0), 0);
    res.json({
      school: { id: school.id, name: school.name, code: school.code, type: school.type },
      academicYear: currentYear?.name ?? "No Academic Year",
      students,
      activeEnrollments,
      enrolledThisYear,
      newAdmissionsThisYear,
      teachers,
      parents,
      graduates: alumni.length,
      alumni: alumni.length,
      staff,
      accountants,
      classesCount,
      sectionsCount,
      enrollmentTrends: yearTrends.map((y) => ({
        id: y.id,
        name: y.name,
        isCurrent: y.isCurrent,
        count: y._count.enrollments,
      })),
      fees: {
        unpaid: unpaidFees,
        partial: partialFees,
        paid: paidFees,
        collected: feeCollected._sum.amount ?? 0,
        outstanding: outstandingAmount,
      },
      pendingTransfers,
      publishedAnnouncements,
      exams: upcomingExams,
      attendanceRate: attendanceTotal ? Math.round((attendancePresent / attendanceTotal) * 100) : null,
      attendanceToday: {
        present: presentToday,
        absent: absentToday,
        late: lateToday,
        onLeave: onLeaveToday,
        total: presentToday + absentToday + lateToday + onLeaveToday,
      },
      recentActivities: [
        ...recentEnrollments.map((e) => ({
          id: `enr-${e.id}`,
          type: "ENROLLMENT" as const,
          title: "New student enrolled",
          subtitle: `${e.student.firstName} ${e.student.fatherName} - Section ${e.section.name}`,
          time: e.createdAt.toISOString(),
        })),
        ...recentPayments.map((p) => ({
          id: `pay-${p.id}`,
          type: "PAYMENT" as const,
          title: "Fee payment received",
          subtitle: `$${p.amount} - ${p.studentFee?.enrollment?.student?.firstName ?? "Student"} ${p.studentFee?.enrollment?.student?.fatherName ?? ""}`.trim(),
          time: p.createdAt.toISOString(),
        })),
        ...recentConduct.map((c) => ({
          id: `con-${c.id}`,
          type: "CONDUCT" as const,
          title: c.isPositive ? "Student merit awarded" : "Conduct notice filed",
          subtitle: `${c.student.firstName} ${c.student.fatherName} - ${c.title}`,
          time: c.createdAt.toISOString(),
        })),
      ].sort((a, b) => new Date(b.time).getTime() - new Date(a.time).getTime()).slice(0, 5),
    });
  } catch (error) {
    next(error);
  }
});

reportsRouter.get("/dashboard/teacher", requireAuth, requireRole("TEACHER"), async (req, res, next) => {
  try {
    const teacher = await prisma.teacher.findFirst({
      where: { userId: req.authUser!.id, isActive: true },
    });
    if (!teacher) throw new HttpError(403, "You are not allowed to access this record.");
    const assignments = await prisma.teacherAssignment.findMany({
      where: { teacherId: teacher.id },
    });
    const sectionIds = [...new Set(assignments.map((item) => item.sectionId))];
    const subjectIds = [...new Set(assignments.map((item) => item.subjectId))];
    const schoolIds = [...new Set(assignments.map((item) => item.schoolId))];
    const [sections, subjects, pendingMarks, announcements] = await Promise.all([
      prisma.section.findMany({
        where: { id: { in: sectionIds } },
        include: { classGroup: { include: { academicYear: true } } },
      }),
      prisma.subject.findMany({ where: { id: { in: subjectIds } } }),
      prisma.subjectResult.count({
        where: {
          state: { in: ["DRAFT", "REJECTED"] },
          examSubject: { subjectId: { in: subjectIds } },
          enrollment: { sectionId: { in: sectionIds } },
        },
      }),
      prisma.announcement.count({
        where: {
          schoolId: { in: schoolIds.length ? schoolIds : ["__none__"] },
          status: "PUBLISHED",
          audience: { in: ["ALL", "TEACHERS"] },
        },
      }),
    ]);
    res.json({
      assignmentCount: assignments.length,
      sections: sections.map((section) => ({
        id: section.id,
        name: section.name,
        level: levelLabel(section.classGroup.level),
        year: section.classGroup.academicYear.name,
      })),
      subjects: subjects.map((subject) => ({ id: subject.id, name: subject.name })),
      pendingMarks,
      announcements,
    });
  } catch (error) {
    next(error);
  }
});

reportsRouter.get("/dashboard/accountant", requireAuth, requireRole("ACCOUNTANT", "SCHOOL_ADMIN"), async (req, res, next) => {
  try {
    const authUser = await prisma.user.findUnique({
      where: { id: req.authUser!.id },
      select: { id: true, role: true, schoolId: true },
    });
    if (!authUser) throw new HttpError(403, "You are not allowed to access this record.");

    if (authUser.role === "ACCOUNTANT" && !authUser.schoolId) {
      const acct = await prisma.accountant.findFirst({
        where: { userId: authUser.id, status: "ACTIVE" },
        include: { branches: { where: { status: "ACTIVE" } } },
      });
      if (acct && acct.branches.length === 0) {
        const orgBranches = await prisma.school.findMany({
          where: { organizationId: acct.organizationId, isActive: true },
          select: { id: true, name: true, code: true },
          orderBy: { name: "asc" },
        });
        const requestedSchoolId =
          typeof req.query.schoolId === "string" && req.query.schoolId.trim() && req.query.schoolId !== "ALL"
            ? req.query.schoolId.trim()
            : null;
        const targetSchoolIds = requestedSchoolId
          ? orgBranches.filter((b) => b.id === requestedSchoolId).map((b) => b.id)
          : orgBranches.map((b) => b.id);

        const [collected, outstandingAgg, payments, waived, unpaid, partial, pendingCentralApprovals, pendingReversals, branchPaidGroups, branchOutstandingRows] =
          await Promise.all([
            prisma.payment.aggregate({
              where: { voidedAt: null, studentFee: { schoolId: { in: targetSchoolIds } } },
              _sum: { amount: true },
              _count: true,
            }),
            prisma.studentFee.aggregate({
              where: { schoolId: { in: targetSchoolIds }, status: { in: ["UNPAID", "PARTIALLY_PAID"] } },
              _sum: { amount: true, paidAmount: true },
            }),
            prisma.payment.findMany({
              where: { voidedAt: null, studentFee: { schoolId: { in: targetSchoolIds } } },
              orderBy: { createdAt: "desc" },
              take: 15,
              include: {
                studentFee: {
                  include: {
                    enrollment: {
                      include: {
                        student: true,
                        school: { select: { id: true, name: true, code: true } },
                      },
                    },
                  },
                },
              },
            }),
            prisma.studentFee.count({ where: { schoolId: { in: targetSchoolIds }, status: "WAIVED" } }),
            prisma.studentFee.count({ where: { schoolId: { in: targetSchoolIds }, status: "UNPAID" } }),
            prisma.studentFee.count({ where: { schoolId: { in: targetSchoolIds }, status: "PARTIALLY_PAID" } }),
            prisma.feeApprovalRequest.count({
              where: {
                organizationId: acct.organizationId,
                ...(requestedSchoolId ? { schoolId: requestedSchoolId } : {}),
                status: "PENDING_CENTRAL_ACCOUNTANT",
              },
            }),
            prisma.paymentReversalRequest.count({
              where: {
                organizationId: acct.organizationId,
                ...(requestedSchoolId ? { schoolId: requestedSchoolId } : {}),
                status: "PENDING_CENTRAL_ACCOUNTANT",
              },
            }),
            prisma.studentFee.groupBy({
              by: ["schoolId"],
              where: { schoolId: { in: orgBranches.map((b) => b.id) }, status: { not: "CANCELLED" } },
              _sum: { paidAmount: true },
            }),
            prisma.studentFee.groupBy({
              by: ["schoolId"],
              where: { schoolId: { in: orgBranches.map((b) => b.id) }, status: { in: ["UNPAID", "PARTIALLY_PAID"] } },
              _sum: { amount: true, paidAmount: true },
              _count: true,
            }),
          ]);

        const paidByBranch = new Map(branchPaidGroups.map((g) => [g.schoolId, g._sum.paidAmount ?? 0]));
        const outByBranch = new Map(
          branchOutstandingRows.map((g) => [
            g.schoolId,
            {
              outstanding: Math.max((g._sum.amount ?? 0) - (g._sum.paidAmount ?? 0), 0),
              openBills: g._count,
            },
          ]),
        );

        res.json({
          isCentralAccountant: true,
          branches: orgBranches,
          selectedSchoolId: requestedSchoolId ?? "ALL",
          collected: collected._sum.amount ?? 0,
          paymentCount: collected._count,
          outstanding: Math.max((outstandingAgg._sum.amount ?? 0) - (outstandingAgg._sum.paidAmount ?? 0), 0),
          waived,
          unpaid,
          partial,
          pendingCentralApprovals,
          pendingReversals,
          branchBreakdown: orgBranches.map((b) => ({
            schoolId: b.id,
            schoolName: b.name,
            schoolCode: b.code,
            collected: paidByBranch.get(b.id) ?? 0,
            outstanding: outByBranch.get(b.id)?.outstanding ?? 0,
            openBills: outByBranch.get(b.id)?.openBills ?? 0,
          })),
          recentPayments: payments.map((payment) => ({
            id: payment.id,
            receiptNumber: payment.receiptNumber,
            amount: payment.amount,
            branchName: payment.studentFee.enrollment.school?.name ?? "",
            student: `${payment.studentFee.enrollment.student.firstName} ${payment.studentFee.enrollment.student.fatherName}`,
            createdAt: payment.createdAt,
          })),
        });
        return;
      }
    }

    const school = await schoolOfUser(req.authUser!.id);
    const [collected, outstandingAgg, payments, waived, unpaid, partial] = await Promise.all([
      prisma.payment.aggregate({
        where: { voidedAt: null, studentFee: { schoolId: school.id } },
        _sum: { amount: true },
        _count: true,
      }),
      prisma.studentFee.aggregate({
        where: { schoolId: school.id, status: { in: ["UNPAID", "PARTIALLY_PAID"] } },
        _sum: { amount: true, paidAmount: true },
      }),
      prisma.payment.findMany({
        where: { voidedAt: null, studentFee: { schoolId: school.id } },
        orderBy: { createdAt: "desc" },
        take: 10,
        include: {
          studentFee: {
            include: { enrollment: { include: { student: true } } },
          },
        },
      }),
      prisma.studentFee.count({ where: { schoolId: school.id, status: "WAIVED" } }),
      prisma.studentFee.count({ where: { schoolId: school.id, status: "UNPAID" } }),
      prisma.studentFee.count({ where: { schoolId: school.id, status: "PARTIALLY_PAID" } }),
    ]);
    res.json({
      isCentralAccountant: false,
      collected: collected._sum.amount ?? 0,
      paymentCount: collected._count,
      outstanding: Math.max((outstandingAgg._sum.amount ?? 0) - (outstandingAgg._sum.paidAmount ?? 0), 0),
      waived,
      unpaid,
      partial,
      recentPayments: payments.map((payment) => ({
        id: payment.id,
        receiptNumber: payment.receiptNumber,
        amount: payment.amount,
        student: `${payment.studentFee.enrollment.student.firstName} ${payment.studentFee.enrollment.student.fatherName}`,
        createdAt: payment.createdAt,
      })),
    });
  } catch (error) {
    next(error);
  }
});

reportsRouter.get("/dashboard/parent", requireAuth, requireRole("PARENT"), async (req, res, next) => {
  try {
    const guardian = await prisma.guardian.findFirst({
      where: { userId: req.authUser!.id },
      include: {
        students: {
          include: {
            student: {
              include: {
                enrollments: {
                  orderBy: { createdAt: "desc" },
                  include: { school: true },
                },
              },
            },
          },
        },
      },
    });
    if (!guardian) throw new HttpError(403, "You are not allowed to access this record.");
    const studentIds = guardian.students.map((link) => link.student.id);
    const schoolIds = [...new Set(guardian.students.flatMap((link) => link.student.enrollments.map((item) => item.schoolId)))];
    const [feeOutstanding, announcements, attendanceAbsent] = await Promise.all([
      prisma.studentFee.aggregate({
        where: {
          enrollment: { studentId: { in: studentIds } },
          status: { in: ["UNPAID", "PARTIALLY_PAID"] },
        },
        _sum: { amount: true, paidAmount: true },
      }),
      prisma.announcement.count({
        where: {
          schoolId: { in: schoolIds },
          status: "PUBLISHED",
          audience: { in: ["ALL", "PARENTS"] },
        },
      }),
      prisma.attendanceRecord.count({
        where: {
          enrollment: { studentId: { in: studentIds } },
          status: "ABSENT",
        },
      }),
    ]);
    res.json({
      children: guardian.students.map((link) => {
        const current = link.student.enrollments.find((item) => item.status === "ACTIVE") ?? link.student.enrollments[0];
        return {
          id: link.student.id,
          name: `${link.student.firstName} ${link.student.fatherName}`,
          permanentId: link.student.permanentId,
          school: current?.school.name ?? "",
        };
      }),
      outstandingFees: Math.max((feeOutstanding._sum.amount ?? 0) - (feeOutstanding._sum.paidAmount ?? 0), 0),
      announcements,
      absentSessions: attendanceAbsent,
    });
  } catch (error) {
    next(error);
  }
});

reportsRouter.get("/reports/fee-defaulters", requireAuth, requireRole("SCHOOL_ADMIN", "ACCOUNTANT"), async (req, res, next) => {
  try {
    const school = await schoolOfUser(req.authUser!.id);
    const fees = await prisma.studentFee.findMany({
      where: { schoolId: school.id, status: { in: ["UNPAID", "PARTIALLY_PAID"] } },
      include: {
        enrollment: { include: { student: true, academicYear: true, classGroup: true, section: true } },
      },
      orderBy: { createdAt: "desc" },
    });
    res.json(fees.map((fee) => ({
      student: `${fee.enrollment.student.firstName} ${fee.enrollment.student.fatherName}`,
      permanentId: fee.enrollment.student.permanentId,
      year: fee.enrollment.academicYear.name,
      level: levelLabel(fee.enrollment.classGroup.level),
      section: fee.enrollment.section.name,
      title: fee.title,
      type: fee.type,
      amount: fee.amount,
      paidAmount: fee.paidAmount,
      balance: Math.max(fee.amount - fee.paidAmount, 0),
      status: fee.status,
    })));
  } catch (error) {
    next(error);
  }
});

reportsRouter.get("/reports/attendance-summary", requireAuth, requireRole("SCHOOL_ADMIN"), async (req, res, next) => {
  try {
    const school = await schoolOfUser(req.authUser!.id);
    const sections = await prisma.section.findMany({
      where: { classGroup: { schoolId: school.id } },
      include: {
        classGroup: { include: { academicYear: true } },
        enrollments: {
          where: { status: "ACTIVE" },
          include: { attendance: true },
        },
      },
    });
    res.json(sections.map((section) => {
      const records = section.enrollments.flatMap((enrollment) => enrollment.attendance);
      const present = records.filter((item) => item.status === "PRESENT").length;
      const absent = records.filter((item) => item.status === "ABSENT").length;
      const late = records.filter((item) => item.status === "LATE").length;
      const total = records.length;
      return {
        year: section.classGroup.academicYear.name,
        level: levelLabel(section.classGroup.level),
        section: section.name,
        students: section.enrollments.length,
        present,
        absent,
        late,
        total,
        rate: total ? Math.round((present / total) * 100) : null,
      };
    }));
  } catch (error) {
    next(error);
  }
});

reportsRouter.get("/reports/alumni", requireAuth, requireRole("SCHOOL_ADMIN"), async (req, res, next) => {
  try {
    const school = await schoolOfUser(req.authUser!.id);
    const rows = await prisma.alumniRecord.findMany({
      where: { schoolId: school.id, fromLevel: { in: terminalLevelsForSchool(school.type) } },
      include: { student: true },
      orderBy: { createdAt: "desc" },
    });
    res.json(rows.map((row) => ({
      permanentId: row.student.permanentId,
      name: `${row.student.firstName} ${row.student.fatherName} ${row.student.grandfatherName}`,
      fromLevel: levelLabel(row.fromLevel),
      reason: row.reason,
      createdAt: row.createdAt,
    })));
  } catch (error) {
    next(error);
  }
});

reportsRouter.get("/reports/fee-defaulters.csv", requireAuth, requireRole("SCHOOL_ADMIN", "ACCOUNTANT"), async (req, res, next) => {
  try {
    const school = await schoolOfUser(req.authUser!.id);
    const fees = await prisma.studentFee.findMany({
      where: { schoolId: school.id, status: { in: ["UNPAID", "PARTIALLY_PAID"] } },
      include: { enrollment: { include: { student: true, academicYear: true, section: true, classGroup: true } } },
      orderBy: { createdAt: "desc" },
    });
    const lines = [
      "permanentId,student,year,level,section,title,amount,paid,balance,status",
      ...fees.map((fee) => {
        const balance = Math.max(fee.amount - fee.paidAmount, 0);
        const name = `${fee.enrollment.student.firstName} ${fee.enrollment.student.fatherName}`.replaceAll(",", " ");
        return [
          fee.enrollment.student.permanentId,
          name,
          fee.enrollment.academicYear.name,
          levelLabel(fee.enrollment.classGroup.level),
          fee.enrollment.section.name,
          fee.title.replaceAll(",", " "),
          fee.amount,
          fee.paidAmount,
          balance,
          fee.status,
        ].join(",");
      }),
    ];
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="fee-defaulters-${school.code}.csv"`);
    res.send(lines.join("\n"));
  } catch (error) {
    next(error);
  }
});

reportsRouter.get("/reports/attendance-summary.csv", requireAuth, requireRole("SCHOOL_ADMIN"), async (req, res, next) => {
  try {
    const school = await schoolOfUser(req.authUser!.id);
    const sections = await prisma.section.findMany({
      where: { classGroup: { schoolId: school.id } },
      include: {
        classGroup: { include: { academicYear: true } },
        enrollments: {
          where: { status: "ACTIVE" },
          include: { attendance: true },
        },
      },
    });
    const lines = [
      "academicYear,level,section,students,present,absent,late,total,ratePercent",
      ...sections.map((section) => {
        const records = section.enrollments.flatMap((enrollment) => enrollment.attendance);
        const present = records.filter((item) => item.status === "PRESENT").length;
        const absent = records.filter((item) => item.status === "ABSENT").length;
        const late = records.filter((item) => item.status === "LATE").length;
        const total = records.length;
        const rate = total ? Math.round((present / total) * 100) : 0;
        return [
          section.classGroup.academicYear.name.replaceAll(",", " "),
          levelLabel(section.classGroup.level),
          section.name,
          section.enrollments.length,
          present,
          absent,
          late,
          total,
          `${rate}%`,
        ].join(",");
      }),
    ];
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="attendance-summary-${school.code}.csv"`);
    res.send(lines.join("\n"));
  } catch (error) {
    next(error);
  }
});


