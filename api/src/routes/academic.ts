import { Router } from "express";
import { z } from "zod";
import type { EnrollmentStatus } from "@prisma/client";
import { prisma } from "../lib/prisma.js";
import { levelLabel, levelsForSchool } from "../lib/levels.js";
import { studentPhotoPath } from "../lib/photos.js";
import { loadExaminations, type PublishedMark } from "../lib/examAverages.js";
import { getAcademicExcellenceRankings, type RankingPeriod } from "../lib/academicExcellence.js";
import { writeAudit } from "../lib/audit.js";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { HttpError } from "../middleware/error.js";
import { syncSubjectTerms } from "./results.js";

const allHistoricalStatuses: EnrollmentStatus[] = ["ACTIVE", "PROMOTED", "RETAINED", "TRANSFERRED", "ALUMNI"];

const yearSchema = z.object({
  name: z.string().trim().min(4).max(40),
  startDate: z.string().date(),
  endDate: z.string().date(),
  isCurrent: z.boolean().optional(),
});

const subjectSchema = z.object({
  name: z.string().trim().min(2).max(80),
});

const classSchema = z.object({
  level: z.enum([
    "CLASS_1",
    "CLASS_2",
    "CLASS_3",
    "CLASS_4",
    "CLASS_5",
    "CLASS_6",
    "CLASS_7",
    "CLASS_8",
    "FORM_1",
    "FORM_2",
    "FORM_3",
    "FORM_4",
  ]),
  subjectIds: z.array(z.string()).default([]),
});

const sectionSchema = z.object({
  name: z.string().trim().min(1).max(20),
  subjectIds: z.array(z.string()).default([]),
  termsScope: z.enum(["BOTH_TERMS", "TERM_1_ONLY", "TERM_2_ONLY"]).optional().default("BOTH_TERMS"),
});

const sectionSubjectsSchema = z.object({
  subjectIds: z.array(z.string().min(1)).min(1),
  termsScope: z.enum(["BOTH_TERMS", "TERM_1_ONLY", "TERM_2_ONLY"]).optional().default("BOTH_TERMS"),
  maxMarks: z.number().int().min(1).max(100).optional().default(100),
  subjectMaxMarks: z.record(z.string(), z.number().int().min(1).max(100)).optional(),
  subjectTermsScope: z.record(z.string(), z.enum(["BOTH_TERMS", "TERM_1_ONLY", "TERM_2_ONLY"])).optional(),
});

async function nextSubjectCode(schoolId: string, name: string) {
  const base = name.replace(/[^a-zA-Z0-9]/g, "").toUpperCase().slice(0, 8) || "SUB";
  const existing = await prisma.subject.findMany({ where: { schoolId }, select: { code: true } });
  const used = new Set(existing.map((row) => row.code));
  if (!used.has(base)) return base;
  for (let index = 2; index < 1000; index += 1) {
    const code = `${base.slice(0, 6)}${index}`;
    if (!used.has(code)) return code;
  }
  throw new HttpError(409, "Could not create a subject code.");
}

async function schoolOfAdmin(userId: string) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: { school: true },
  });
  if (!user?.school || !user.school.isActive) {
    throw new HttpError(403, "You are not allowed to access this record.");
  }
  return user.school;
}

export const academicRouter = Router();
academicRouter.use("/subjects", requireAuth, requireRole("SCHOOL_ADMIN"));
academicRouter.use("/academic-years", requireAuth, requireRole("SCHOOL_ADMIN"));
academicRouter.use("/sections", requireAuth, requireRole("SCHOOL_ADMIN"));
academicRouter.use("/class-groups", requireAuth, requireRole("SCHOOL_ADMIN"));

academicRouter.get("/subjects", async (req, res, next) => {
  try {
    const school = await schoolOfAdmin(req.authUser!.id);
    const subjects = await prisma.subject.findMany({
      where: { schoolId: school.id, isActive: true },
      orderBy: { name: "asc" },
    });
    res.json(subjects);
  } catch (error) {
    next(error);
  }
});

academicRouter.post("/subjects", async (req, res, next) => {
  try {
    const school = await schoolOfAdmin(req.authUser!.id);
    const body = subjectSchema.safeParse(req.body);
    if (!body.success) throw new HttpError(400, "Subject name is required.");
    const code = await nextSubjectCode(school.id, body.data.name);
    const subject = await prisma.subject.create({
      data: { schoolId: school.id, name: body.data.name, code },
    });
    res.status(201).json(subject);
  } catch (error) {
    next(error);
  }
});

academicRouter.patch("/subjects/:id", async (req, res, next) => {
  try {
    const school = await schoolOfAdmin(req.authUser!.id);
    const body = subjectSchema.safeParse(req.body);
    if (!body.success) throw new HttpError(400, "Subject name is required.");
    const subject = await prisma.subject.findFirst({ where: { id: String(req.params.id), schoolId: school.id } });
    if (!subject) throw new HttpError(404, "Subject was not found.");
    const updated = await prisma.subject.update({ where: { id: subject.id }, data: { name: body.data.name } });
    res.json(updated);
  } catch (error) {
    next(error);
  }
});

academicRouter.delete("/subjects/:id", async (req, res, next) => {
  try {
    const school = await schoolOfAdmin(req.authUser!.id);
    const subject = await prisma.subject.findFirst({ where: { id: String(req.params.id), schoolId: school.id } });
    if (!subject) throw new HttpError(404, "Subject was not found.");
    const [sections, exams, teachers] = await Promise.all([
      prisma.sectionSubject.count({ where: { subjectId: subject.id } }),
      prisma.examSubject.count({ where: { subjectId: subject.id } }),
      prisma.teacherAssignment.count({ where: { subjectId: subject.id, schoolId: school.id } }),
    ]);
    if (sections || exams || teachers) {
      throw new HttpError(409, "This subject is already in use and cannot be deleted.");
    }
    await prisma.$transaction([
      prisma.classSubject.deleteMany({ where: { subjectId: subject.id } }),
      prisma.subject.delete({ where: { id: subject.id } }),
    ]);
    res.json({ ok: true });
  } catch (error) {
    next(error);
  }
});

academicRouter.get("/academic-years", async (req, res, next) => {
  try {
    const school = await schoolOfAdmin(req.authUser!.id);
    const years = await prisma.academicYear.findMany({
      where: { schoolId: school.id },
      orderBy: { startDate: "desc" },
      include: {
        terms: true,
        classes: { include: { sections: true, subjects: true } },
      },
    });
    res.json({
      schoolType: school.type,
      levels: levelsForSchool(school.type).map((code) => ({ code, label: levelLabel(code) })),
      years,
    });
  } catch (error) {
    next(error);
  }
});

academicRouter.post("/academic-years", async (req, res, next) => {
  try {
    const school = await schoolOfAdmin(req.authUser!.id);
    const body = yearSchema.safeParse(req.body);
    if (!body.success) throw new HttpError(400, "Name, start date, and end date are required.");
    const startDate = new Date(body.data.startDate);
    const endDate = new Date(body.data.endDate);
    if (endDate <= startDate) throw new HttpError(400, "The end date must be after the start date.");
    const duplicate = await prisma.academicYear.findUnique({
      where: { schoolId_name: { schoolId: school.id, name: body.data.name } },
    });
    if (duplicate) throw new HttpError(409, "This academic year already exists.");
    const overlapping = await prisma.academicYear.findFirst({
      where: {
        schoolId: school.id,
        startDate: { lte: endDate },
        endDate: { gte: startDate },
      },
      select: { name: true },
    });
    if (overlapping) {
      throw new HttpError(409, `Academic year dates overlap with existing year (${overlapping.name}).`);
    }
    const year = await prisma.$transaction(async (tx) => {
      if (body.data.isCurrent) {
        await tx.academicYear.updateMany({ where: { schoolId: school.id }, data: { isCurrent: false } });
      }
      return tx.academicYear.create({
        data: {
          schoolId: school.id,
          name: body.data.name,
          startDate,
          endDate,
          isCurrent: Boolean(body.data.isCurrent),
          terms: { create: [{ code: "TERM_1" }, { code: "TERM_2" }] },
        },
        include: { terms: true },
      });
    });
    res.status(201).json(year);
  } catch (error) {
    next(error);
  }
});

academicRouter.post("/academic-years/:id/current", async (req, res, next) => {
  try {
    const school = await schoolOfAdmin(req.authUser!.id);
    const year = await prisma.academicYear.findFirst({ where: { id: req.params.id, schoolId: school.id } });
    if (!year) throw new HttpError(404, "Academic year was not found.");
    await prisma.$transaction([
      prisma.academicYear.updateMany({ where: { schoolId: school.id }, data: { isCurrent: false } }),
      prisma.academicYear.update({ where: { id: year.id }, data: { isCurrent: true } }),
    ]);
    res.json({ ok: true });
  } catch (error) {
    next(error);
  }
});

academicRouter.patch("/academic-years/:id", async (req, res, next) => {
  try {
    const school = await schoolOfAdmin(req.authUser!.id);
    const year = await prisma.academicYear.findFirst({ where: { id: req.params.id, schoolId: school.id } });
    if (!year) throw new HttpError(404, "Academic year was not found.");
    const body = yearSchema.partial().safeParse(req.body);
    if (!body.success) throw new HttpError(400, "Invalid academic year data.");

    const updateData: { name?: string; startDate?: Date; endDate?: Date; isCurrent?: boolean } = {};
    if (body.data.name) updateData.name = body.data.name;
    if (body.data.startDate) updateData.startDate = new Date(body.data.startDate);
    if (body.data.endDate) updateData.endDate = new Date(body.data.endDate);
    if (typeof body.data.isCurrent === "boolean") updateData.isCurrent = body.data.isCurrent;

    const nextStart = updateData.startDate ?? year.startDate;
    const nextEnd = updateData.endDate ?? year.endDate;
    if (nextEnd <= nextStart) {
      throw new HttpError(400, "The end date must be after the start date.");
    }
    if (updateData.startDate || updateData.endDate) {
      const overlapping = await prisma.academicYear.findFirst({
        where: {
          schoolId: school.id,
          id: { not: year.id },
          startDate: { lte: nextEnd },
          endDate: { gte: nextStart },
        },
        select: { name: true },
      });
      if (overlapping) {
        throw new HttpError(409, `Academic year dates overlap with existing year (${overlapping.name}).`);
      }
    }

    const updated = await prisma.$transaction(async (tx) => {
      if (updateData.isCurrent) {
        await tx.academicYear.updateMany({ where: { schoolId: school.id }, data: { isCurrent: false } });
      }
      return tx.academicYear.update({
        where: { id: year.id },
        data: updateData,
        include: { terms: true },
      });
    });
    res.json(updated);
  } catch (error) {
    next(error);
  }
});

academicRouter.delete("/academic-years/:id", async (req, res, next) => {
  try {
    const school = await schoolOfAdmin(req.authUser!.id);
    const year = await prisma.academicYear.findFirst({
      where: { id: req.params.id, schoolId: school.id },
      include: {
        classes: {
          include: {
            sections: true,
          },
        },
      },
    });
    if (!year) throw new HttpError(404, "Academic year was not found.");

    await prisma.$transaction(async (tx) => {
      const enrollments = await tx.enrollment.findMany({
        where: { academicYearId: year.id },
        select: { id: true },
      });
      const enrollmentIds = enrollments.map((e) => e.id);

      if (enrollmentIds.length > 0) {
        const fees = await tx.studentFee.findMany({
          where: { enrollmentId: { in: enrollmentIds } },
          select: { id: true },
        });
        const feeIds = fees.map((f) => f.id);

        if (feeIds.length > 0) {
          await tx.payment.deleteMany({ where: { studentFeeId: { in: feeIds } } });
          await tx.studentFee.deleteMany({ where: { id: { in: feeIds } } });
        }

        await tx.attendanceRecord.deleteMany({ where: { enrollmentId: { in: enrollmentIds } } });
        await tx.subjectResult.deleteMany({ where: { enrollmentId: { in: enrollmentIds } } });
        await tx.promotionDecision.deleteMany({ where: { enrollmentId: { in: enrollmentIds } } });
        await tx.sectionMove.deleteMany({ where: { enrollmentId: { in: enrollmentIds } } });
        await tx.transferRequest.deleteMany({
          where: { OR: [{ fromEnrollmentId: { in: enrollmentIds } }, { toAcademicYearId: year.id }] },
        });
        await tx.enrollment.deleteMany({ where: { id: { in: enrollmentIds } } });
      }

      await tx.promotionBatch.deleteMany({
        where: { OR: [{ fromYearId: year.id }, { toYearId: year.id }] },
      });

      await tx.teacherAssignment.deleteMany({ where: { academicYearId: year.id } });

      const exams = await tx.exam.findMany({ where: { academicYearId: year.id }, select: { id: true } });
      const examIds = exams.map((ex) => ex.id);
      if (examIds.length > 0) {
        await tx.resultPublication.deleteMany({ where: { examId: { in: examIds } } });
        await tx.subjectResult.deleteMany({ where: { examSubject: { examId: { in: examIds } } } });
        await tx.examSubject.deleteMany({ where: { examId: { in: examIds } } });
        await tx.examSection.deleteMany({ where: { examId: { in: examIds } } });
        await tx.examClass.deleteMany({ where: { examId: { in: examIds } } });
        await tx.exam.deleteMany({ where: { id: { in: examIds } } });
      }

      const sectionIds = year.classes.flatMap((c) => c.sections.map((s) => s.id));
      if (sectionIds.length > 0) {
        await tx.sectionSubject.deleteMany({ where: { sectionId: { in: sectionIds } } });
        await tx.section.deleteMany({ where: { id: { in: sectionIds } } });
      }

      const classGroupIds = year.classes.map((c) => c.id);
      if (classGroupIds.length > 0) {
        await tx.classSubject.deleteMany({ where: { classGroupId: { in: classGroupIds } } });
        await tx.classGroup.deleteMany({ where: { id: { in: classGroupIds } } });
      }

      await tx.term.deleteMany({ where: { academicYearId: year.id } });
      await tx.academicYear.delete({ where: { id: year.id } });
    });

    res.json({ ok: true, message: `Academic year ${year.name} was deleted.` });
  } catch (error) {
    next(error);
  }
});

function generateSectionTimetable(
  subjects: Array<{ id: string; name: string; code: string; teacher?: { name: string } | null }>,
  sectionName: string,
) {
  const days = ["Saturday", "Sunday", "Monday", "Tuesday", "Wednesday", "Thursday"];
  const periods = [
    { number: 1, time: "07:30 - 08:15" },
    { number: 2, time: "08:15 - 09:00" },
    { number: 3, time: "09:00 - 09:45" },
    { number: 0, isBreak: true, label: "Recess / Break", time: "09:45 - 10:15" },
    { number: 4, time: "10:15 - 11:00" },
    { number: 5, time: "11:00 - 11:45" },
    { number: 6, time: "11:45 - 12:30" },
  ];

  if (!subjects.length) {
    return { days, periods, schedule: [] };
  }

  const schedule: Array<{
    day: string;
    period: number;
    time: string;
    isBreak?: boolean;
    subject: string;
    subjectCode: string;
    teacher: string | null;
    room: string;
  }> = [];

  let subIdx = 0;
  for (let d = 0; d < days.length; d++) {
    const day = days[d];
    for (const p of periods) {
      if (p.isBreak) {
        schedule.push({
          day,
          period: 0,
          time: p.time,
          isBreak: true,
          subject: p.label || "Break",
          subjectCode: "BREAK",
          teacher: null,
          room: "-",
        });
      } else {
        const sub = subjects[(subIdx + d) % subjects.length];
        subIdx++;
        schedule.push({
          day,
          period: p.number,
          time: p.time,
          isBreak: false,
          subject: sub.name,
          subjectCode: sub.code,
          teacher: sub.teacher?.name ?? "Assigned Faculty",
          room: `Room ${sectionName}`,
        });
      }
    }
  }

  return { days, periods, schedule };
}

academicRouter.get("/academic-years/:id", async (req, res, next) => {
  try {
    const school = await schoolOfAdmin(req.authUser!.id);
    const yearBase = await prisma.academicYear.findFirst({
      where: { id: req.params.id, schoolId: school.id },
      select: { id: true, isCurrent: true },
    });
    if (!yearBase) throw new HttpError(404, "Academic year was not found.");
    const statusFilter = { status: { in: allHistoricalStatuses } };

    const year = await prisma.academicYear.findFirst({
      where: { id: req.params.id, schoolId: school.id },
      include: {
        terms: { orderBy: { code: "asc" } },
        classes: {
          include: {
            sections: {
              orderBy: { name: "asc" },
              include: { _count: { select: { enrollments: { where: statusFilter } } } },
            },
            subjects: { include: { subject: true } },
          },
          orderBy: { level: "asc" },
        },
      },
    });
    if (!year) throw new HttpError(404, "Academic year was not found.");
    res.json({
      ...year,
      levels: levelsForSchool(school.type).map((code) => ({ code, label: levelLabel(code) })),
      classes: year.classes.map((item) => ({
        ...item,
        label: levelLabel(item.level),
        band: item.level.startsWith("CLASS_") ? "Primary" : "Secondary",
        sectionCount: item.sections.length,
        studentCount: item.sections.reduce((sum, section) => sum + section._count.enrollments, 0),
        sections: item.sections.map((section) => ({
          id: section.id,
          name: section.name,
          studentCount: section._count.enrollments,
        })),
      })),
    });
  } catch (error) {
    next(error);
  }
});

academicRouter.get("/class-groups/:id", async (req, res, next) => {
  try {
    const school = await schoolOfAdmin(req.authUser!.id);
    const groupBase = await prisma.classGroup.findFirst({
      where: { id: String(req.params.id), schoolId: school.id },
      include: { academicYear: { select: { isCurrent: true } } },
    });
    if (!groupBase) throw new HttpError(404, "Class was not found.");
    const statusFilter = { status: { in: allHistoricalStatuses } };

    const classGroup = await prisma.classGroup.findFirst({
      where: { id: String(req.params.id), schoolId: school.id },
      include: {
        academicYear: true,
        subjects: { include: { subject: true } },
        sections: {
          orderBy: { name: "asc" },
          include: { _count: { select: { enrollments: { where: statusFilter } } } },
        },
      },
    });
    if (!classGroup) throw new HttpError(404, "Class was not found.");
    res.json({
      id: classGroup.id,
      level: classGroup.level,
      label: levelLabel(classGroup.level),
      band: classGroup.level.startsWith("CLASS_") ? "Primary" : "Secondary",
      academicYear: { id: classGroup.academicYear.id, name: classGroup.academicYear.name, isCurrent: classGroup.academicYear.isCurrent },
      subjects: classGroup.subjects.map((row) => row.subject),
      sections: classGroup.sections.map((section) => ({
        id: section.id,
        name: section.name,
        studentCount: section._count.enrollments,
      })),
    });
  } catch (error) {
    next(error);
  }
});

academicRouter.post("/class-groups/:id/sections", async (req, res, next) => {
  try {
    const school = await schoolOfAdmin(req.authUser!.id);
    const body = sectionSchema.safeParse(req.body);
    if (!body.success) throw new HttpError(400, "Enter a section name.");
    const classGroup = await prisma.classGroup.findFirst({
      where: { id: String(req.params.id), schoolId: school.id },
    });
    if (!classGroup) throw new HttpError(404, "Class was not found.");
    const name = body.data.name.toUpperCase();
    const existing = await prisma.section.findUnique({
      where: { classGroupId_name: { classGroupId: classGroup.id, name } },
    });
    if (existing) throw new HttpError(409, "This section already exists.");
    const subjects = body.data.subjectIds.length
      ? await prisma.subject.findMany({
        where: { schoolId: school.id, isActive: true, id: { in: body.data.subjectIds } },
        select: { id: true },
      })
      : [];
    if (subjects.length !== new Set(body.data.subjectIds).size) {
      throw new HttpError(400, "Choose subjects created by this school.");
    }
    const section = await prisma.$transaction(async (tx) => {
      const created = await tx.section.create({
        data: {
          classGroupId: classGroup.id,
          name,
          subjects: { create: subjects.map((subject) => ({ subjectId: subject.id })) },
        },
      });
      if (subjects.length) {
        await tx.classSubject.createMany({
          data: subjects.map((subject) => ({ classGroupId: classGroup.id, subjectId: subject.id })),
          skipDuplicates: true,
        });
      }
      return created;
    });

    if (subjects.length) {
      const termsScope = body.data.termsScope || "BOTH_TERMS";
      for (const subject of subjects) {
        await syncSubjectTerms({
          schoolId: school.id,
          academicYearId: classGroup.academicYearId,
          classGroupId: classGroup.id,
          subjectId: subject.id,
          termsScope,
          maxMarks: 100,
          minMarks: 50,
          actorUserId: req.authUser!.id,
        });
      }
    }

    res.status(201).json({ id: section.id, name: section.name });
  } catch (error) {
    next(error);
  }
});

academicRouter.get("/sections/:id/top-achievers", async (req, res, next) => {
  try {
    const school = await schoolOfAdmin(req.authUser!.id);
    const section = await prisma.section.findFirst({
      where: { id: String(req.params.id), classGroup: { schoolId: school.id } },
      select: { id: true, name: true, classGroup: { select: { academicYearId: true, level: true } } },
    });
    if (!section) throw new HttpError(404, "Section was not found.");

    const rawPeriod = String(req.query.period || "TERM_1").toUpperCase();
    const period: RankingPeriod =
      rawPeriod === "TERM_2" || rawPeriod === "FULL_YEAR" ? rawPeriod : "TERM_1";
    const academicYearId = typeof req.query.academicYearId === "string" && req.query.academicYearId.trim()
      ? req.query.academicYearId.trim()
      : section.classGroup.academicYearId;
    const includeAll = req.query.all === "true";

    const data = await getAcademicExcellenceRankings({
      scope: "SECTION",
      schoolId: school.id,
      sectionId: section.id,
      academicYearId,
      period,
      includeAll,
    });
    res.json({
      ...data,
      section: {
        id: section.id,
        name: section.name,
        classLabel: levelLabel(section.classGroup.level),
      },
    });
  } catch (error) {
    next(error);
  }
});

academicRouter.get("/sections/:id", async (req, res, next) => {
  try {
    const school = await schoolOfAdmin(req.authUser!.id);
    const sectionBase = await prisma.section.findFirst({
      where: { id: String(req.params.id), classGroup: { schoolId: school.id } },
      include: { classGroup: { include: { academicYear: true } } },
    });
    if (!sectionBase) throw new HttpError(404, "Section was not found.");

    const isYearHistorical = !sectionBase.classGroup.academicYear.isCurrent;
    const hasActiveStudents = (await prisma.enrollment.count({
      where: { sectionId: sectionBase.id, status: "ACTIVE" },
    })) > 0;
    const isHistorical = isYearHistorical || !hasActiveStudents;
    const enrollmentFilter = { status: { in: allHistoricalStatuses } };

    const section = await prisma.section.findFirst({
      where: { id: sectionBase.id },
      include: {
        subjects: { include: { subject: true } },
        classGroup: {
          include: {
            academicYear: true,
          },
        },
        enrollments: {
          where: enrollmentFilter,
          orderBy: { rollNumber: "asc" },
          include: {
            student: {
              include: { guardians: { include: { guardian: true }, take: 1 } },
            },
            externalTransfer: {
              select: {
                id: true,
                status: true,
                confirmedAt: true,
                destinationSchoolName: true,
                certificateNumber: true,
              },
            },
          },
        },
      },
    });
    if (!section) throw new HttpError(404, "Section was not found.");

    const assignments = await prisma.teacherAssignment.findMany({
      where: { sectionId: section.id, schoolId: school.id },
      include: {
        teacher: { include: { user: { select: { firstName: true, lastName: true, email: true } } } },
      },
    });

    // Query historical exams for this section in this academic year
    const exams = await prisma.exam.findMany({
      where: {
        schoolId: school.id,
        academicYearId: section.classGroup.academicYearId,
        classes: { some: { classGroupId: section.classGroupId } },
      },
      include: {
        subjects: {
          include: {
            results: {
              where: { enrollment: { sectionId: section.id } },
              select: { marks: true, isAbsent: true, state: true },
            },
          },
        },
        publications: true,
      },
      orderBy: { term: "asc" },
    });

    const schoolAllSubjects = await prisma.subject.findMany({
      where: { schoolId: school.id },
      select: { id: true, name: true, code: true },
    });
    const subMap = new Map(schoolAllSubjects.map((s) => [s.id, s]));

    const term1Exam = exams.find((e) => e.term === "TERM_1");
    const term2Exam = exams.find((e) => e.term === "TERM_2");
    const term1SubIds = new Set(term1Exam?.subjects.filter((s) => s.status === "ACTIVE").map((s) => s.subjectId) ?? []);
    const term2SubIds = new Set(term2Exam?.subjects.filter((s) => s.status === "ACTIVE").map((s) => s.subjectId) ?? []);

    const subjects = section.subjects.map((row) => {
      const assignment = assignments.find((item) => item.subjectId === row.subjectId);
      const savedScope = (row.termsScope || "BOTH_TERMS") as "BOTH_TERMS" | "TERM_1_ONLY" | "TERM_2_ONLY";
      const inTerm1 = term1Exam
        ? term1SubIds.has(row.subjectId)
        : savedScope === "BOTH_TERMS" || savedScope === "TERM_1_ONLY";
      const inTerm2 = term2Exam
        ? term2SubIds.has(row.subjectId)
        : savedScope === "BOTH_TERMS" || savedScope === "TERM_2_ONLY";
      const termsScope: "BOTH_TERMS" | "TERM_1_ONLY" | "TERM_2_ONLY" | "NONE" =
        term1Exam || term2Exam
          ? (inTerm1 && inTerm2 ? "BOTH_TERMS" : inTerm1 ? "TERM_1_ONLY" : inTerm2 ? "TERM_2_ONLY" : savedScope)
          : savedScope;
      return {
        id: row.subject.id,
        name: row.subject.name,
        code: row.subject.code,
        maxMarks: row.maxMarks ?? 100,
        inTerm1,
        inTerm2,
        termsScope,
        teacher: assignment
          ? {
              id: assignment.teacher.id,
              publicId: assignment.teacher.publicId,
              name: `${assignment.teacher.user.firstName} ${assignment.teacher.user.lastName}`,
              phone: assignment.teacher.phone,
            }
          : null,
      };
    });

    const teachers = [...new Map(
      assignments.map((item) => [
        item.teacher.id,
        {
          id: item.teacher.id,
          publicId: item.teacher.publicId,
          name: `${item.teacher.user.firstName} ${item.teacher.user.lastName}`,
          phone: item.teacher.phone,
          email: item.teacher.user.email,
          subjects: assignments
            .filter((row) => row.teacherId === item.teacherId)
            .map((row) => subjects.find((subject) => subject.id === row.subjectId)?.name)
            .filter(Boolean),
        },
      ]),
    ).values()];

    const availableSubjects = await prisma.subject.findMany({
      where: {
        schoolId: school.id,
        isActive: true,
        id: { notIn: section.subjects.map((row) => row.subjectId) },
      },
      orderBy: { name: "asc" },
      select: { id: true, name: true, code: true },
    });

    const currentSectionSubjectIds = new Set(section.subjects.map((row) => row.subjectId));

    // Compute examinations details
    const examinations = exams.map((exam) => {
      const activeSectionSubjects = exam.subjects.filter(
        (s) => s.status === "ACTIVE" && currentSectionSubjectIds.has(s.subjectId)
      );
      const isPub = exam.publications.length > 0 ||
        activeSectionSubjects.some((s) => s.results.some((r) => r.state === "PUBLISHED"));
      const publishedMarks = activeSectionSubjects.flatMap((s) =>
        s.results.filter((r) => r.state === "PUBLISHED" && !r.isAbsent && r.marks != null)
      );
      const avg = publishedMarks.length
        ? Math.round((publishedMarks.reduce((sum, r) => sum + (r.marks ?? 0), 0) / publishedMarks.length) * 100) / 100
        : null;
      return {
        id: exam.id,
        term: exam.term,
        name: exam.term === "TERM_1" ? "Term 1 Examination" : "Term 2 Examination",
        generalMax: exam.generalMax,
        isPublished: isPub,
        subjectCount: activeSectionSubjects.length,
        average: avg,
        subjects: activeSectionSubjects.map((es) => {
          const subObj = subMap.get(es.subjectId);
          return {
            id: es.subjectId,
            name: subObj?.name ?? es.subjectId,
            code: subObj?.code ?? "",
            maxMarks: es.maxMarks,
            minMarks: es.minMarks,
            status: es.status,
            publishedCount: es.results.filter((r) => r.state === "PUBLISHED").length,
          };
        }),
      };
    });

    const t1Avg = examinations.find((e) => e.term === "TERM_1")?.average;
    const t2Avg = examinations.find((e) => e.term === "TERM_2")?.average;
    const annualAverage = t1Avg != null && t2Avg != null ? Math.round(((t1Avg + t2Avg) / 2) * 100) / 100 : null;

    // Attendance breakdown & recent logs
    const attendanceGroup = await prisma.attendanceRecord.groupBy({
      by: ["status"],
      where: { enrollment: { sectionId: section.id, academicYearId: section.classGroup.academicYearId } },
      _count: { _all: true },
    });
    const totalAttendance = attendanceGroup.reduce((sum, item) => sum + item._count._all, 0);
    const presentCount = attendanceGroup.find((s) => s.status === "PRESENT")?._count._all ?? 0;
    const lateCount = attendanceGroup.find((s) => s.status === "LATE")?._count._all ?? 0;
    const absentCount = attendanceGroup.find((s) => s.status === "ABSENT")?._count._all ?? 0;
    const excusedCount = attendanceGroup.find((s) => s.status === "EXCUSED")?._count._all ?? 0;
    const attendanceRate = totalAttendance > 0
      ? Math.round(((presentCount + lateCount) / totalAttendance) * 1000) / 10
      : null;

    const recentAttendance = await prisma.attendanceRecord.findMany({
      where: { enrollment: { sectionId: section.id, academicYearId: section.classGroup.academicYearId } },
      select: {
        id: true,
        date: true,
        session: true,
        status: true,
        enrollment: {
          select: {
            rollNumber: true,
            student: { select: { firstName: true, fatherName: true } },
          },
        },
      },
      orderBy: { date: "desc" },
      take: 40,
    });

    // Timetable Schedule
    const timetable = generateSectionTimetable(subjects, section.name);

    // Section Documents
    const studentIds = section.enrollments.map((e) => e.studentId);
    const documents = studentIds.length
      ? await prisma.studentDocument.findMany({
          where: { studentId: { in: studentIds }, schoolId: school.id },
          select: {
            id: true,
            title: true,
            kind: true,
            originalName: true,
            sizeBytes: true,
            createdAt: true,
            student: { select: { firstName: true, fatherName: true } },
          },
          take: 20,
        })
      : [];

    // Compute Student-Level Examination Results & Broadsheet
    const enrollmentIds = section.enrollments.map((e) => e.id);
    const publishedMarks: PublishedMark[] = enrollmentIds.length
      ? await prisma.subjectResult.findMany({
          where: {
            enrollmentId: { in: enrollmentIds },
            state: "PUBLISHED",
          },
          select: {
            enrollmentId: true,
            examSubjectId: true,
            marks: true,
            isAbsent: true,
          },
        })
      : [];

    const examMap = await loadExaminations(
      prisma as any,
      section.enrollments.map((e) => ({
        id: e.id,
        academicYearId: section.classGroup.academicYearId,
        classGroupId: section.classGroupId,
        sectionId: section.id,
        sectionSubjectIds: section.subjects.map((s) => s.subjectId),
      })),
      publishedMarks,
      new Map(schoolAllSubjects.map((s) => [s.id, s.name])),
    );

    const studentResultsList = section.enrollments.map((enrollment) => {
      const exam = examMap.get(enrollment.id);
      const t1 = exam?.term1;
      const t2 = exam?.term2;
      const ov = exam?.overall;
      const guardian = enrollment.student.guardians[0]?.guardian;
      const isRetained = ov?.average != null ? ov.average < 50 : false;
      const outcomeLabel = isRetained
        ? "Retained"
        : enrollment.status === "ALUMNI" || enrollment.status === "PROMOTED"
          ? "Passed"
          : ov?.average != null
            ? (ov.average >= 50 ? "Passed" : "Failed")
            : "In Progress";

      return {
        studentId: enrollment.student.id,
        enrollmentId: enrollment.id,
        permanentId: enrollment.student.permanentId,
        name: `${enrollment.student.firstName} ${enrollment.student.fatherName} ${enrollment.student.grandfatherName}`,
        rollNumber: enrollment.rollNumber,
        enrollmentStatus: enrollment.status,
        parent: guardian ? `${guardian.firstName} ${guardian.lastName}` : null,
        parentPhone: guardian?.phone ?? null,
        term1: {
          average: t1?.average ?? null,
          status: t1?.status ?? "unavailable",
          obtained: t1?.obtained ?? 0,
          possible: t1?.possible ?? 0,
          subjects: t1?.subjects ?? [],
        },
        term2: {
          average: t2?.average ?? null,
          status: t2?.status ?? "unavailable",
          obtained: t2?.obtained ?? 0,
          possible: t2?.possible ?? 0,
          subjects: t2?.subjects ?? [],
        },
        overall: {
          average: ov?.average ?? null,
          status: ov?.status ?? "unavailable",
          obtained: ov?.obtained ?? 0,
          possible: ov?.possible ?? 0,
        },
        outcome: outcomeLabel,
      };
    });

    const activeStudentsCount = section.enrollments.filter((e) => e.status === "ACTIVE").length;
    const transferredOutStudentsCount = section.enrollments.filter(
      (e) => e.status === "TRANSFERRED" && e.externalTransfer?.status === "CONFIRMED",
    ).length;
    const totalHistoricalCount = section.enrollments.length;

    res.json({
      id: section.id,
      name: section.name,
      label: `${levelLabel(section.classGroup.level)} · Section ${section.name}`,
      classLabel: levelLabel(section.classGroup.level),
      academicYear: {
        id: section.classGroup.academicYear.id,
        name: section.classGroup.academicYear.name,
        isCurrent: section.classGroup.academicYear.isCurrent,
      },
      classGroupId: section.classGroupId,
      isHistorical,
      readOnly: isHistorical,
      totals: {
        students: activeStudentsCount,
        activeStudents: activeStudentsCount,
        transferredOutStudents: transferredOutStudentsCount,
        totalHistorical: totalHistoricalCount,
        teachers: teachers.length,
        subjects: subjects.length,
        attendanceRate,
        annualAverage,
      },
      studentResults: studentResultsList,
      students: section.enrollments.map((enrollment) => {
        const guardian = enrollment.student.guardians[0]?.guardian;
        const exam = examMap.get(enrollment.id);
        const t1 = exam?.term1;
        const t2 = exam?.term2;
        const ov = exam?.overall;
        const confirmedExternalTransfer =
          enrollment.status === "TRANSFERRED" && enrollment.externalTransfer?.status === "CONFIRMED"
            ? enrollment.externalTransfer
            : null;
        return {
          id: enrollment.student.id,
          enrollmentId: enrollment.id,
          permanentId: enrollment.student.permanentId,
          name: `${enrollment.student.firstName} ${enrollment.student.fatherName} ${enrollment.student.grandfatherName}`,
          gender: enrollment.student.gender,
          photoUrl: studentPhotoPath(enrollment.student.id, enrollment.student.photoUrl, enrollment.student.photoStorageKey),
          rollNumber: enrollment.rollNumber,
          studentNumber: enrollment.studentNumber,
          enrollmentStatus: enrollment.status,
          status: enrollment.status,
          isExternalTransfer: Boolean(confirmedExternalTransfer),
          externalTransfer: confirmedExternalTransfer
            ? {
                transferDate: confirmedExternalTransfer.confirmedAt
                  ? confirmedExternalTransfer.confirmedAt.toISOString()
                  : null,
                destinationSchoolName: confirmedExternalTransfer.destinationSchoolName ?? null,
                certificateNumber: confirmedExternalTransfer.certificateNumber,
              }
            : null,
          parent: guardian ? `${guardian.firstName} ${guardian.lastName}` : null,
          parentPhone: guardian?.phone ?? null,
          term1Average: t1?.average ?? null,
          term2Average: t2?.average ?? null,
          annualAverage: ov?.average ?? null,
          outcome: ov?.average != null ? (ov.average >= 50 ? "Passed" : "Retained") : "In Progress",
        };
      }),
      teachers,
      subjects,
      availableSubjects,
      examinations,
      annualAverage,
      attendance: {
        totalRecords: totalAttendance,
        presentCount,
        absentCount,
        lateCount,
        excusedCount,
        rate: attendanceRate,
        recentSessions: recentAttendance.map((a) => ({
          id: a.id,
          date: a.date.toISOString().slice(0, 10),
          session: a.session,
          status: a.status,
          studentName: `${a.enrollment.student.firstName} ${a.enrollment.student.fatherName}`,
          rollNumber: a.enrollment.rollNumber,
        })),
      },
      timetable,
      documents: documents.map((d) => ({
        id: d.id,
        title: d.title,
        kind: d.kind,
        originalName: d.originalName,
        sizeBytes: d.sizeBytes,
        studentName: `${d.student.firstName} ${d.student.fatherName}`,
        createdAt: d.createdAt.toISOString().slice(0, 10),
      })),
    });
  } catch (error) {
    next(error);
  }
});

const updateStudentMarksSchema = z.object({
  enrollmentId: z.string().min(1),
  term: z.enum(["TERM_1", "TERM_2"]),
  marks: z.array(
    z.object({
      subjectId: z.string().min(1),
      marks: z.number().min(0).max(100).nullable(),
      isAbsent: z.boolean().default(false),
      comment: z.string().optional(),
    })
  ).min(1),
});

academicRouter.post(
  "/sections/:id/student-marks",
  requireAuth,
  requireRole("SCHOOL_ADMIN", "SUPER_ADMIN"),
  async (req, res, next) => {
    try {
      const school = await schoolOfAdmin(req.authUser!.id);
      const body = updateStudentMarksSchema.safeParse(req.body);
      if (!body.success) throw new HttpError(400, "Invalid marks data provided.");

      const section = await prisma.section.findFirst({
        where: { id: String(req.params.id), classGroup: { schoolId: school.id } },
        include: { classGroup: { include: { academicYear: true } } },
      });
      if (!section) throw new HttpError(404, "Section was not found.");

      const enrollment = await prisma.enrollment.findFirst({
        where: { id: body.data.enrollmentId, sectionId: section.id },
        include: { student: true },
      });
      if (!enrollment) throw new HttpError(404, "Student enrollment not found in this section.");

      // Find or create Exam for this term and academic year
      let exam = await prisma.exam.findFirst({
        where: {
          schoolId: school.id,
          academicYearId: section.classGroup.academicYearId,
          term: body.data.term,
        },
      });
      if (!exam) {
        exam = await prisma.exam.create({
          data: {
            schoolId: school.id,
            academicYearId: section.classGroup.academicYearId,
            term: body.data.term,
            generalMax: 100,
          },
        });
      }

      // Ensure ExamClass & ExamSection links
      await prisma.examClass.upsert({
        where: { examId_classGroupId: { examId: exam.id, classGroupId: section.classGroupId } },
        update: {},
        create: { examId: exam.id, classGroupId: section.classGroupId },
      });
      await prisma.examSection.upsert({
        where: { examId_sectionId: { examId: exam.id, sectionId: section.id } },
        update: {},
        create: { examId: exam.id, sectionId: section.id },
      });

      let updatedCount = 0;
      for (const item of body.data.marks) {
        const sectionSubject = await prisma.sectionSubject.findUnique({
          where: { sectionId_subjectId: { sectionId: section.id, subjectId: item.subjectId } },
          select: { maxMarks: true },
        });
        const configuredMax = Math.min(
          100,
          Math.max(1, sectionSubject?.maxMarks ?? exam.generalMax ?? 100),
        );

        let examSubject = await prisma.examSubject.findFirst({
          where: {
            examId: exam.id,
            classGroupId: section.classGroupId,
            subjectId: item.subjectId,
          },
        });
        if (!examSubject) {
          examSubject = await prisma.examSubject.create({
            data: {
              examId: exam.id,
              classGroupId: section.classGroupId,
              subjectId: item.subjectId,
              maxMarks: configuredMax,
              minMarks: Math.round(configuredMax / 2),
              status: "ACTIVE",
            },
          });
        } else if (examSubject.status !== "ACTIVE") {
          examSubject = await prisma.examSubject.update({
            where: { id: examSubject.id },
            data: { status: "ACTIVE", removedAt: null, removedByUserId: null },
          });
        }

        const effectiveMax = Math.min(100, sectionSubject?.maxMarks ?? examSubject.maxMarks ?? 100);
        const validMarks = item.isAbsent ? null : item.marks;
        if (!item.isAbsent && validMarks !== null && (validMarks < 0 || validMarks > effectiveMax)) {
          throw new HttpError(400, `Marks for subject must be between 0 and ${effectiveMax}.`);
        }

        await prisma.subjectResult.upsert({
          where: {
            enrollmentId_examSubjectId: {
              enrollmentId: enrollment.id,
              examSubjectId: examSubject.id,
            },
          },
          update: {
            marks: validMarks,
            isAbsent: item.isAbsent,
            state: "PUBLISHED",
            publishedAt: new Date(),
            publishedByUserId: req.authUser!.id,
            comment: item.comment ?? "Updated by School Admin",
          },
          create: {
            enrollmentId: enrollment.id,
            examSubjectId: examSubject.id,
            marks: validMarks,
            isAbsent: item.isAbsent,
            state: "PUBLISHED",
            publishedAt: new Date(),
            publishedByUserId: req.authUser!.id,
            comment: item.comment ?? "Recorded by School Admin",
          },
        });
        updatedCount++;
      }

      // Ensure publication record exists for this exam
      const existingPub = await prisma.resultPublication.findFirst({
        where: { examId: exam.id },
      });
      if (!existingPub) {
        await prisma.resultPublication.create({
          data: {
            examId: exam.id,
            schoolId: school.id,
            publishedByUserId: req.authUser!.id,
            publishedCount: updatedCount,
            classCount: 1,
            subjectCount: 1,
          },
        });
      }

      await writeAudit({
        schoolId: school.id,
        actorUserId: req.authUser!.id,
        action: "EXAM_MARKS_UPDATED",
        entityType: "Section",
        entityId: section.id,
        summary: `Updated ${updatedCount} subject marks for student ${enrollment.student.firstName} ${enrollment.student.fatherName} (${body.data.term}).`,
      });

      res.json({ ok: true, updatedCount });
    } catch (error) {
      next(error);
    }
  }
);

const bulkStudentMarksSchema = z.object({
  term: z.enum(["TERM_1", "TERM_2"]),
  records: z.array(
    z.object({
      enrollmentId: z.string().min(1),
      marks: z.array(
        z.object({
          subjectId: z.string().min(1),
          marks: z.number().min(0).max(100).nullable(),
          isAbsent: z.boolean().default(false),
          comment: z.string().optional(),
        })
      ),
    })
  ).min(1),
});

academicRouter.post(
  "/sections/:id/bulk-student-marks",
  requireAuth,
  requireRole("SCHOOL_ADMIN", "SUPER_ADMIN"),
  async (req, res, next) => {
    try {
      const school = await schoolOfAdmin(req.authUser!.id);
      const body = bulkStudentMarksSchema.safeParse(req.body);
      if (!body.success) throw new HttpError(400, "Invalid bulk marks payload.");

      const section = await prisma.section.findFirst({
        where: { id: String(req.params.id), classGroup: { schoolId: school.id } },
        include: { classGroup: { include: { academicYear: true } } },
      });
      if (!section) throw new HttpError(404, "Section was not found.");

      let exam = await prisma.exam.findFirst({
        where: {
          schoolId: school.id,
          academicYearId: section.classGroup.academicYearId,
          term: body.data.term,
        },
      });
      if (!exam) {
        exam = await prisma.exam.create({
          data: {
            schoolId: school.id,
            academicYearId: section.classGroup.academicYearId,
            term: body.data.term,
            generalMax: 100,
          },
        });
      }

      await prisma.examClass.upsert({
        where: { examId_classGroupId: { examId: exam.id, classGroupId: section.classGroupId } },
        update: {},
        create: { examId: exam.id, classGroupId: section.classGroupId },
      });
      await prisma.examSection.upsert({
        where: { examId_sectionId: { examId: exam.id, sectionId: section.id } },
        update: {},
        create: { examId: exam.id, sectionId: section.id },
      });

      let totalMarksSaved = 0;
      for (const rec of body.data.records) {
        const enrollment = await prisma.enrollment.findFirst({
          where: { id: rec.enrollmentId, sectionId: section.id },
        });
        if (!enrollment) continue;

        for (const item of rec.marks) {
          const sectionSubject = await prisma.sectionSubject.findUnique({
            where: { sectionId_subjectId: { sectionId: section.id, subjectId: item.subjectId } },
            select: { maxMarks: true },
          });
          const configuredMax = Math.min(
            100,
            Math.max(1, sectionSubject?.maxMarks ?? exam.generalMax ?? 100),
          );

          let examSubject = await prisma.examSubject.findFirst({
            where: {
              examId: exam.id,
              classGroupId: section.classGroupId,
              subjectId: item.subjectId,
            },
          });
          if (!examSubject) {
            examSubject = await prisma.examSubject.create({
              data: {
                examId: exam.id,
                classGroupId: section.classGroupId,
                subjectId: item.subjectId,
                maxMarks: configuredMax,
                minMarks: Math.round(configuredMax / 2),
                status: "ACTIVE",
              },
            });
          } else if (examSubject.status !== "ACTIVE") {
            examSubject = await prisma.examSubject.update({
              where: { id: examSubject.id },
              data: { status: "ACTIVE", removedAt: null, removedByUserId: null },
            });
          }

          const effectiveMax = Math.min(100, sectionSubject?.maxMarks ?? examSubject.maxMarks ?? 100);
          const validMarks = item.isAbsent ? null : item.marks;
          if (!item.isAbsent && validMarks !== null && (validMarks < 0 || validMarks > effectiveMax)) {
            throw new HttpError(400, `Marks must be between 0 and ${effectiveMax}.`);
          }

          await prisma.subjectResult.upsert({
            where: {
              enrollmentId_examSubjectId: {
                enrollmentId: enrollment.id,
                examSubjectId: examSubject.id,
              },
            },
            update: {
              marks: validMarks,
              isAbsent: item.isAbsent,
              state: "PUBLISHED",
              publishedAt: new Date(),
              publishedByUserId: req.authUser!.id,
              comment: item.comment ?? "Bulk updated on broadsheet",
            },
            create: {
              enrollmentId: enrollment.id,
              examSubjectId: examSubject.id,
              marks: validMarks,
              isAbsent: item.isAbsent,
              state: "PUBLISHED",
              publishedAt: new Date(),
              publishedByUserId: req.authUser!.id,
              comment: item.comment ?? "Bulk recorded on broadsheet",
            },
          });
          totalMarksSaved++;
        }
      }

      const existingPub = await prisma.resultPublication.findFirst({
        where: { examId: exam.id },
      });
      if (!existingPub) {
        await prisma.resultPublication.create({
          data: {
            examId: exam.id,
            schoolId: school.id,
            publishedByUserId: req.authUser!.id,
            publishedCount: totalMarksSaved,
            classCount: 1,
            subjectCount: 1,
          },
        });
      }

      await writeAudit({
        schoolId: school.id,
        actorUserId: req.authUser!.id,
        action: "EXAM_MARKS_UPDATED",
        entityType: "Section",
        entityId: section.id,
        summary: `Bulk updated ${totalMarksSaved} marks for ${body.data.records.length} students in Section ${section.name} (${body.data.term}).`,
      });

      res.json({ ok: true, totalMarksSaved, studentCount: body.data.records.length });
    } catch (error) {
      next(error);
    }
  }
);

academicRouter.post("/sections/:id/subjects", async (req, res, next) => {
  try {
    const school = await schoolOfAdmin(req.authUser!.id);
    const body = sectionSubjectsSchema.safeParse(req.body);
    if (!body.success) throw new HttpError(400, "Choose at least one subject.");
    const section = await prisma.section.findFirst({
      where: { id: String(req.params.id), classGroup: { schoolId: school.id } },
      include: { classGroup: true },
    });
    if (!section) throw new HttpError(404, "Section was not found.");
    const subjects = await prisma.subject.findMany({
      where: { schoolId: school.id, isActive: true, id: { in: body.data.subjectIds } },
      select: { id: true },
    });
    if (subjects.length !== new Set(body.data.subjectIds).size) {
      throw new HttpError(400, "Choose subjects created by this school.");
    }
    const defaultMaxMarks = body.data.maxMarks ?? 100;
    const defaultTermsScope = body.data.termsScope || "BOTH_TERMS";
    const subjectMaxMap = body.data.subjectMaxMarks ?? {};
    const subjectTermsMap = body.data.subjectTermsScope ?? {};
    await prisma.$transaction([
      ...subjects.map((subject) => {
        const subjectMax = Math.min(100, Math.max(1, subjectMaxMap[subject.id] ?? defaultMaxMarks));
        const subjectScope = subjectTermsMap[subject.id] ?? defaultTermsScope;
        return prisma.sectionSubject.upsert({
          where: { sectionId_subjectId: { sectionId: section.id, subjectId: subject.id } },
          create: { sectionId: section.id, subjectId: subject.id, maxMarks: subjectMax, termsScope: subjectScope },
          update: { maxMarks: subjectMax, termsScope: subjectScope },
        });
      }),
      prisma.classSubject.createMany({
        data: subjects.map((subject) => ({ classGroupId: section.classGroupId, subjectId: subject.id })),
        skipDuplicates: true,
      }),
    ]);

    for (const subject of subjects) {
      const subjectMax = Math.min(100, Math.max(1, subjectMaxMap[subject.id] ?? defaultMaxMarks));
      const subjectMin = Math.round(subjectMax / 2);
      const subjectScope = subjectTermsMap[subject.id] ?? defaultTermsScope;
      await syncSubjectTerms({
        schoolId: school.id,
        academicYearId: section.classGroup.academicYearId,
        classGroupId: section.classGroupId,
        sectionId: section.id,
        subjectId: subject.id,
        termsScope: subjectScope,
        maxMarks: subjectMax,
        minMarks: subjectMin,
        actorUserId: req.authUser!.id,
      });
    }

    res.status(201).json({ ok: true });
  } catch (error) {
    next(error);
  }
});

academicRouter.patch("/sections/:id/subjects/:subjectId", async (req, res, next) => {
  try {
    const school = await schoolOfAdmin(req.authUser!.id);
    const body = z.object({
      maxMarks: z.number().int().min(1).max(100),
    }).safeParse(req.body);
    if (!body.success) throw new HttpError(400, "Max marks must be between 1 and 100.");

    const section = await prisma.section.findFirst({
      where: { id: String(req.params.id), classGroup: { schoolId: school.id } },
      include: { classGroup: true },
    });
    if (!section) throw new HttpError(404, "Section was not found.");

    const subjectId = String(req.params.subjectId);
    const existing = await prisma.sectionSubject.findUnique({
      where: { sectionId_subjectId: { sectionId: section.id, subjectId } },
    });
    if (!existing) throw new HttpError(404, "Subject is not assigned to this section.");

    const maxMarks = body.data.maxMarks;
    const minMarks = Math.round(maxMarks / 2);

    const highestMark = await prisma.subjectResult.findFirst({
      where: {
        examSubject: { classGroupId: section.classGroupId, subjectId, exam: { schoolId: school.id } },
        enrollment: { sectionId: section.id },
        isAbsent: false,
        marks: { gt: maxMarks },
      },
      select: { marks: true },
    });
    if (highestMark && highestMark.marks !== null) {
      throw new HttpError(400, `Cannot lower max marks to ${maxMarks} because a student already scored ${highestMark.marks}.`);
    }

    await prisma.sectionSubject.update({
      where: { sectionId_subjectId: { sectionId: section.id, subjectId } },
      data: { maxMarks },
    });

    await prisma.examSubject.updateMany({
      where: {
        classGroupId: section.classGroupId,
        subjectId,
        exam: { schoolId: school.id, academicYearId: section.classGroup.academicYearId },
        status: { not: "REMOVED" },
      },
      data: { maxMarks, minMarks },
    });

    res.json({ ok: true, maxMarks, minMarks });
  } catch (error) {
    next(error);
  }
});

academicRouter.put("/sections/:id/subjects/:subjectId/terms", async (req, res, next) => {
  try {
    const school = await schoolOfAdmin(req.authUser!.id);
    const body = z.object({
      termsScope: z.enum(["BOTH_TERMS", "TERM_1_ONLY", "TERM_2_ONLY"]),
    }).safeParse(req.body);
    if (!body.success) throw new HttpError(400, "Valid termsScope is required.");

    const section = await prisma.section.findFirst({
      where: { id: String(req.params.id), classGroup: { schoolId: school.id } },
      include: { classGroup: true },
    });
    if (!section) throw new HttpError(404, "Section was not found.");

    const subjectId = String(req.params.subjectId);
    const existing = await prisma.sectionSubject.findUnique({
      where: { sectionId_subjectId: { sectionId: section.id, subjectId } },
    });
    if (!existing) throw new HttpError(404, "Subject is not assigned to this section.");

    await prisma.sectionSubject.update({
      where: { sectionId_subjectId: { sectionId: section.id, subjectId } },
      data: { termsScope: body.data.termsScope },
    });

    const maxMarks = existing.maxMarks ?? 100;
    const minMarks = Math.round(maxMarks / 2);

    await syncSubjectTerms({
      schoolId: school.id,
      academicYearId: section.classGroup.academicYearId,
      classGroupId: section.classGroupId,
      sectionId: section.id,
      subjectId,
      termsScope: body.data.termsScope,
      maxMarks,
      minMarks,
      actorUserId: req.authUser!.id,
    });

    res.json({ ok: true, termsScope: body.data.termsScope });
  } catch (error) {
    next(error);
  }
});

academicRouter.delete("/sections/:id/subjects/:subjectId", async (req, res, next) => {
  try {
    const school = await schoolOfAdmin(req.authUser!.id);
    const section = await prisma.section.findFirst({
      where: { id: String(req.params.id), classGroup: { schoolId: school.id } },
      include: { classGroup: true },
    });
    if (!section) throw new HttpError(404, "Section was not found.");

    const subjectId = String(req.params.subjectId);
    await prisma.sectionSubject.deleteMany({
      where: { sectionId: section.id, subjectId },
    });
    await prisma.teacherAssignment.deleteMany({
      where: { sectionId: section.id, subjectId },
    });

    // Delete any student marks for this section and subject across all exams so they don't leak into results
    const sectionEnrollments = await prisma.enrollment.findMany({
      where: { sectionId: section.id },
      select: { id: true },
    });
    const sectionEnrollmentIds = sectionEnrollments.map((e) => e.id);
    if (sectionEnrollmentIds.length > 0) {
      await prisma.subjectResult.deleteMany({
        where: {
          enrollmentId: { in: sectionEnrollmentIds },
          examSubject: { subjectId },
        },
      });
    }

    const otherSectionWithSubject = await prisma.sectionSubject.findFirst({
      where: {
        section: { classGroupId: section.classGroupId },
        subjectId,
      },
    });

    if (!otherSectionWithSubject) {
      await prisma.classSubject.deleteMany({
        where: { classGroupId: section.classGroupId, subjectId },
      });
      await prisma.examSubject.updateMany({
        where: { classGroupId: section.classGroupId, subjectId },
        data: { status: "REMOVED", removedAt: new Date(), removedByUserId: req.authUser!.id },
      });
    }

    res.json({ ok: true });
  } catch (error) {
    next(error);
  }
});

academicRouter.patch("/sections/:id", async (req, res, next) => {
  try {
    const school = await schoolOfAdmin(req.authUser!.id);
    const section = await prisma.section.findFirst({
      where: { id: String(req.params.id), classGroup: { schoolId: school.id } },
      include: { classGroup: true, subjects: true },
    });
    if (!section) throw new HttpError(404, "Section was not found.");

    const updateSectionSchema = z.object({
      name: z.string().trim().min(1).max(20).optional(),
      subjectIds: z.array(z.string()).optional(),
    });
    const body = updateSectionSchema.safeParse(req.body);
    if (!body.success) throw new HttpError(400, "Invalid section update payload.");

    const updated = await prisma.$transaction(async (tx) => {
      let nextName = section.name;
      if (body.data.name && body.data.name.toUpperCase() !== section.name) {
        nextName = body.data.name.toUpperCase();
        const duplicate = await tx.section.findUnique({
          where: { classGroupId_name: { classGroupId: section.classGroupId, name: nextName } },
        });
        if (duplicate) throw new HttpError(409, `Section ${nextName} already exists in this class.`);
      }

      if (body.data.subjectIds) {
        const subjects = await tx.subject.findMany({
          where: { schoolId: school.id, isActive: true, id: { in: body.data.subjectIds } },
          select: { id: true },
        });
        await tx.sectionSubject.deleteMany({ where: { sectionId: section.id } });
        if (subjects.length > 0) {
          await tx.sectionSubject.createMany({
            data: subjects.map((s) => ({ sectionId: section.id, subjectId: s.id })),
          });
          await tx.classSubject.createMany({
            data: subjects.map((s) => ({ classGroupId: section.classGroupId, subjectId: s.id })),
            skipDuplicates: true,
          });
        }
      }

      return tx.section.update({
        where: { id: section.id },
        data: { name: nextName },
      });
    });

    res.json(updated);
  } catch (error) {
    next(error);
  }
});

academicRouter.delete("/sections/:id", async (req, res, next) => {
  try {
    const school = await schoolOfAdmin(req.authUser!.id);
    const section = await prisma.section.findFirst({
      where: { id: String(req.params.id), classGroup: { schoolId: school.id } },
    });
    if (!section) throw new HttpError(404, "Section was not found.");

    await prisma.$transaction(async (tx) => {
      const enrollments = await tx.enrollment.findMany({
        where: { sectionId: section.id },
        select: { id: true },
      });
      const enrollmentIds = enrollments.map((e) => e.id);

      if (enrollmentIds.length > 0) {
        const fees = await tx.studentFee.findMany({
          where: { enrollmentId: { in: enrollmentIds } },
          select: { id: true },
        });
        const feeIds = fees.map((f) => f.id);

        if (feeIds.length > 0) {
          await tx.payment.deleteMany({ where: { studentFeeId: { in: feeIds } } });
          await tx.studentFee.deleteMany({ where: { id: { in: feeIds } } });
        }

        await tx.attendanceRecord.deleteMany({ where: { enrollmentId: { in: enrollmentIds } } });
        await tx.subjectResult.deleteMany({ where: { enrollmentId: { in: enrollmentIds } } });
        await tx.promotionDecision.deleteMany({ where: { enrollmentId: { in: enrollmentIds } } });
        await tx.sectionMove.deleteMany({
          where: { OR: [{ enrollmentId: { in: enrollmentIds } }, { fromSectionId: section.id }, { toSectionId: section.id }] },
        });
        await tx.transferRequest.deleteMany({
          where: { OR: [{ fromEnrollmentId: { in: enrollmentIds } }, { toSectionId: section.id }] },
        });
        await tx.enrollment.deleteMany({ where: { id: { in: enrollmentIds } } });
      }

      await tx.teacherAssignment.deleteMany({ where: { sectionId: section.id } });
      await tx.examSection.deleteMany({ where: { sectionId: section.id } });
      await tx.sectionSubject.deleteMany({ where: { sectionId: section.id } });
      await tx.section.delete({ where: { id: section.id } });
    });

    res.json({ ok: true, message: `Section ${section.name} was deleted.` });
  } catch (error) {
    next(error);
  }
});

academicRouter.post("/academic-years/:id/classes", async (req, res, next) => {
  try {
    const school = await schoolOfAdmin(req.authUser!.id);
    const body = classSchema.safeParse(req.body);
    if (!body.success) throw new HttpError(400, "Choose a class.");
    const allowed = levelsForSchool(school.type);
    if (!allowed.includes(body.data.level)) {
      throw new HttpError(400, "That class is not available for this school.");
    }
    const year = await prisma.academicYear.findFirst({ where: { id: req.params.id, schoolId: school.id } });
    if (!year) throw new HttpError(404, "Academic year was not found.");
    const already = await prisma.classGroup.findUnique({
      where: { academicYearId_level: { academicYearId: year.id, level: body.data.level } },
    });
    if (already) throw new HttpError(409, `${levelLabel(body.data.level)} already exists for this academic year.`);
    const subjects = await prisma.subject.findMany({
      where: { schoolId: school.id, id: { in: body.data.subjectIds }, isActive: true },
    });
    if (subjects.length !== body.data.subjectIds.length) {
      throw new HttpError(400, "Choose subjects that already exist for this school.");
    }
    const created = await prisma.classGroup.create({
      data: {
        schoolId: school.id,
        academicYearId: year.id,
        level: body.data.level,
        subjects: { create: subjects.map((subject) => ({ subjectId: subject.id })) },
      },
    });
    res.status(201).json(created);
  } catch (error) {
    next(error);
  }
});
