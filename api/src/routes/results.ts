import { Router } from "express";
import { z } from "zod";
import { writeAudit } from "../lib/audit.js";
import { applyExternalTerm1ToExamination, loadExaminations, type PublishedMark } from "../lib/examAverages.js";
import { levelLabel } from "../lib/levels.js";
import { prisma } from "../lib/prisma.js";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { HttpError } from "../middleware/error.js";
import { formatApiBranch, serializeBranchContact } from "../lib/branchUtils.js";
import { emitNotifications } from "../lib/notifications.js";

async function notifyTeachersForExam(
  examId: string,
  schoolId: string,
  organizationId: string,
  yearName: string,
  term: string,
  sectionIds: string[],
) {
  if (!sectionIds.length) return;
  const assignments = await prisma.teacherAssignment.findMany({
    where: { schoolId, sectionId: { in: sectionIds } },
    select: { teacher: { select: { userId: true } } },
  });
  const recipientUserIds = assignments.map((a) => a.teacher.userId).filter(Boolean);
  if (!recipientUserIds.length) return;
  const termLabel = term === "TERM_2" ? "Term 2" : "Term 1";
  await emitNotifications({
    organizationId,
    schoolId,
    recipientUserIds,
    eventType: "GENERAL",
    title: `Exam Scheduled — Enter Marks (${termLabel})`,
    body: `${termLabel} exam (${yearName}) is now open. Please open Marks Entry to submit your students' marks.`,
    actionUrl: "/teacher/marks",
    entityType: "Exam",
    entityId: examId,
    idempotencyPrefix: `exam-open:${examId}`,
  });
}

const subjectPickSchema = z.object({
  classGroupId: z.string().min(1),
  subjectId: z.string().min(1),
  examDay: z.string().nullable().optional(),
  teacherId: z.string().nullable().optional(),
});

const examSchema = z.object({
  academicYearId: z.string().min(1),
  term: z.enum(["TERM_1", "TERM_2"]),
  generalMax: z.union([z.literal(50), z.literal(100)]),
  startDate: z.string().min(8),
  endDate: z.string().min(8),
  passMark: z.number().int().min(0).max(100).optional(),
  sectionIds: z.array(z.string().min(1)).min(1),
  subjects: z.array(subjectPickSchema).min(1),
});

const examSubjectSchema = z.object({
  classGroupId: z.string().min(1),
  subjectId: z.string().min(1),
  maxMarks: z.number().int().positive().optional(),
  minMarks: z.number().int().min(0).optional(),
  examDay: z.string().nullable().optional(),
  teacherId: z.string().nullable().optional(),
  termsScope: z.enum(["BOTH_TERMS", "TERM_1_ONLY", "TERM_2_ONLY"]).optional(),
});

const saveSchema = z.object({
  examSubjectId: z.string().min(1),
  rows: z.array(
    z.object({
      enrollmentId: z.string(),
      marks: z.number().int().min(0).max(100).nullable(),
      isAbsent: z.boolean(),
      comment: z.string().optional(),
      isReExam: z.boolean().optional(),
      originalMarks: z.number().int().min(0).max(100).nullable().optional(),
    }),
  ),
});

async function schoolOfAdmin(userId: string) {
  const user = await prisma.user.findUnique({ where: { id: userId }, include: { school: true } });
  if (!user?.school?.isActive) throw new HttpError(403, "You are not allowed to access this record.");
  return user.school;
}

function parseDay(value: string, label: string) {
  const date = new Date(`${value.slice(0, 10)}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime())) throw new HttpError(400, `${label} is not a valid date.`);
  return date;
}

function hasEnteredMarks() {
  return {
    OR: [{ marks: { not: null } }, { isAbsent: true }, { state: { not: "DRAFT" as const } }],
  };
}

async function syncExamScope(
  examId: string,
  schoolId: string,
  academicYearId: string,
  generalMax: number,
  start: Date,
  end: Date,
  sectionIds: string[],
  subjects: Array<{ classGroupId: string; subjectId: string; examDay?: string | null; teacherId?: string | null }>,
  passMark: number,
) {
  const uniqueSections = [...new Set(sectionIds)];
  const sections = await prisma.section.findMany({
    where: { id: { in: uniqueSections }, classGroup: { schoolId, academicYearId } },
    include: { classGroup: { include: { subjects: true } }, subjects: true },
  });
  if (sections.length !== uniqueSections.length) throw new HttpError(400, "Choose sections from the selected academic year.");
  const classIds = [...new Set(sections.map((section) => section.classGroupId))];

  // Validate that all subjects belong to this school
  const schoolSubjects = await prisma.subject.findMany({ where: { schoolId, isActive: true } });
  const schoolSubjectIds = new Set(schoolSubjects.map((s) => s.id));

  const uniqueSubjects = new Map<string, { classGroupId: string; subjectId: string; examDay?: string | null; teacherId?: string | null }>();
  for (const subject of subjects) {
    const key = `${subject.classGroupId}|${subject.subjectId}`;
    if (!classIds.includes(subject.classGroupId) || !schoolSubjectIds.has(subject.subjectId)) {
      throw new HttpError(400, "Choose subjects that belong to the school and selected classes.");
    }
    if (subject.examDay) {
      const day = parseDay(subject.examDay, "Subject day");
      if (day < start || day > end) throw new HttpError(400, "Each subject day must fall between the exam start and end.");
    }
    uniqueSubjects.set(key, subject);
  }
  if (!uniqueSubjects.size) throw new HttpError(400, "Choose at least one subject.");

  const existingSections = await prisma.examSection.findMany({ where: { examId } });
  const keepSections = new Set(uniqueSections);
  for (const row of existingSections) {
    if (keepSections.has(row.sectionId)) continue;
    // Check if section has recorded marks or attendance or non-draft marks
    const marksCount = await prisma.subjectResult.count({
      where: {
        enrollment: { sectionId: row.sectionId },
        examSubject: { examId },
        OR: [{ marks: { not: null } }, { isAbsent: true }, { state: { not: "DRAFT" as const } }],
      },
    });
    if (marksCount > 0) {
      // PRESERVE section and marks - never delete recorded examination data!
      keepSections.add(row.sectionId);
      continue;
    }
    await prisma.subjectResult.deleteMany({
      where: { enrollment: { sectionId: row.sectionId }, examSubject: { examId } },
    });
    await prisma.examSection.delete({ where: { examId_sectionId: { examId, sectionId: row.sectionId } } });
  }
  for (const sectionId of keepSections) {
    await prisma.examSection.upsert({
      where: { examId_sectionId: { examId, sectionId } },
      update: {},
      create: { examId, sectionId },
    });
  }

  // Determine all class groups from both newly passed sections and preserved sections
  const retainedSections = await prisma.section.findMany({
    where: { id: { in: [...keepSections] } },
    select: { classGroupId: true },
  });
  const allClassIds = [...new Set([...classIds, ...retainedSections.map((s) => s.classGroupId)])];

  const existingClasses = await prisma.examClass.findMany({ where: { examId } });
  for (const row of existingClasses) {
    if (allClassIds.includes(row.classGroupId)) continue;
    const marksCount = await prisma.subjectResult.count({
      where: {
        examSubject: { examId, classGroupId: row.classGroupId },
        OR: [{ marks: { not: null } }, { isAbsent: true }, { state: { not: "DRAFT" as const } }],
      },
    });
    if (marksCount > 0) {
      allClassIds.push(row.classGroupId);
      continue;
    }
    await prisma.subjectResult.deleteMany({
      where: { examSubject: { examId, classGroupId: row.classGroupId } },
    });
    await prisma.examSubject.deleteMany({ where: { examId, classGroupId: row.classGroupId } });
    await prisma.examClass.delete({ where: { examId_classGroupId: { examId, classGroupId: row.classGroupId } } });
  }
  for (const classGroupId of allClassIds) {
    await prisma.examClass.upsert({
      where: { examId_classGroupId: { examId, classGroupId } },
      update: {},
      create: { examId, classGroupId },
    });
  }

  const existingSubjects = await prisma.examSubject.findMany({ where: { examId } });
  for (const row of existingSubjects) {
    if (uniqueSubjects.has(`${row.classGroupId}|${row.subjectId}`)) continue;
    const resultCount = await prisma.subjectResult.count({
      where: {
        examSubjectId: row.id,
        OR: [{ marks: { not: null } }, { isAbsent: true }, { state: { not: "DRAFT" as const } }],
      },
    });
    if (resultCount > 0) {
      await prisma.examSubject.update({
        where: { id: row.id },
        data: { status: "REMOVED", removedAt: new Date() },
      });
    } else {
      await prisma.subjectResult.deleteMany({ where: { examSubjectId: row.id } });
      await prisma.examSubject.delete({ where: { id: row.id } });
    }
  }
  for (const subject of uniqueSubjects.values()) {
    const examDay = subject.examDay ? parseDay(subject.examDay, "Subject day") : null;

    // Link ClassSubject if missing
    await prisma.classSubject.upsert({
      where: { classGroupId_subjectId: { classGroupId: subject.classGroupId, subjectId: subject.subjectId } },
      update: {},
      create: { classGroupId: subject.classGroupId, subjectId: subject.subjectId },
    });

    // Resolve maxMarks from existing SectionSubject(s) without auto-assigning subjects to sections
    const classSections = sections.filter((s) => s.classGroupId === subject.classGroupId);
    let subjectMaxMarks = Math.min(100, Math.max(1, generalMax));
    for (const cs of classSections) {
      const existingSectionSub = cs.subjects.find((ss) => ss.subjectId === subject.subjectId);
      if (existingSectionSub) {
        subjectMaxMarks = Math.min(100, Math.max(1, existingSectionSub.maxMarks ?? 100));
      }
    }

    const subjectMinMarks = Math.round(subjectMaxMarks / 2);

    await prisma.examSubject.upsert({
      where: {
        examId_classGroupId_subjectId: {
          examId,
          classGroupId: subject.classGroupId,
          subjectId: subject.subjectId,
        },
      },
      update: { examDay, maxMarks: subjectMaxMarks, minMarks: subjectMinMarks, status: "ACTIVE", removedAt: null },
      create: {
        examId,
        classGroupId: subject.classGroupId,
        subjectId: subject.subjectId,
        maxMarks: subjectMaxMarks,
        minMarks: subjectMinMarks,
        examDay,
        status: "ACTIVE",
      },
    });
  }
}

export const resultsRouter = Router();

resultsRouter.post("/exams", requireAuth, requireRole("SCHOOL_ADMIN"), async (req, res, next) => {
  try {
    const school = await schoolOfAdmin(req.authUser!.id);
    const body = examSchema.safeParse(req.body);
    if (!body.success) throw new HttpError(400, "Choose the year, start, end, sections, and subjects.");
    const startDate = parseDay(body.data.startDate, "Start date");
    const endDate = parseDay(body.data.endDate, "End date");
    if (endDate < startDate) throw new HttpError(400, "The exam end must be on or after the start.");
    const year = await prisma.academicYear.findFirst({ where: { id: body.data.academicYearId, schoolId: school.id } });
    if (!year) throw new HttpError(404, "Academic year was not found.");
    const existing = await prisma.exam.findUnique({
      where: { academicYearId_term: { academicYearId: year.id, term: body.data.term } },
    });
    const passMark = body.data.passMark ?? Math.round(body.data.generalMax / 2);
    if (passMark > body.data.generalMax) throw new HttpError(400, "The pass mark cannot be higher than the maximum.");

    if (existing) {
      // Seamlessly merge and schedule sections without losing existing sections or entered results
      await prisma.exam.update({
        where: { id: existing.id },
        data: {
          generalMax: body.data.generalMax,
          examDate: startDate,
          endDate,
        },
      });
      const existingExamSections = await prisma.examSection.findMany({ where: { examId: existing.id } });
      const mergedSectionIds = [...new Set([...existingExamSections.map((s) => s.sectionId), ...body.data.sectionIds])];

      await syncExamScope(existing.id, school.id, year.id, body.data.generalMax, startDate, endDate, mergedSectionIds, body.data.subjects, passMark);
      await notifyTeachersForExam(existing.id, school.id, school.organizationId, year.name, body.data.term, mergedSectionIds);
      return res.status(200).json(existing);
    }

    const exam = await prisma.exam.create({
      data: {
        schoolId: school.id,
        academicYearId: year.id,
        term: body.data.term,
        generalMax: body.data.generalMax,
        examDate: startDate,
        endDate,
      },
    });
    await syncExamScope(exam.id, school.id, year.id, body.data.generalMax, startDate, endDate, body.data.sectionIds, body.data.subjects, passMark);
    await notifyTeachersForExam(exam.id, school.id, school.organizationId, year.name, body.data.term, body.data.sectionIds);
    res.status(201).json(exam);
  } catch (error) {
    next(error);
  }
});

const addSectionsSchema = z.object({
  sectionIds: z.array(z.string().min(1)).min(1),
});

resultsRouter.post("/exams/:id/sections", requireAuth, requireRole("SCHOOL_ADMIN"), async (req, res, next) => {
  try {
    const school = await schoolOfAdmin(req.authUser!.id);
    const body = addSectionsSchema.safeParse(req.body);
    if (!body.success) throw new HttpError(400, "Provide valid section IDs to add.");
    const exam = await prisma.exam.findFirst({
      where: { id: String(req.params.id), schoolId: school.id },
      include: { sections: true, classes: true },
    });
    if (!exam) throw new HttpError(404, "Exam was not found.");

    const sections = await prisma.section.findMany({
      where: { id: { in: body.data.sectionIds }, classGroup: { schoolId: school.id, academicYearId: exam.academicYearId } },
      include: { classGroup: { include: { subjects: true } }, subjects: true },
    });
    if (!sections.length) throw new HttpError(400, "No valid sections found for this academic year.");

    for (const section of sections) {
      // Upsert ExamClass
      await prisma.examClass.upsert({
        where: { examId_classGroupId: { examId: exam.id, classGroupId: section.classGroupId } },
        update: {},
        create: { examId: exam.id, classGroupId: section.classGroupId },
      });

      // Upsert ExamSection
      await prisma.examSection.upsert({
        where: { examId_sectionId: { examId: exam.id, sectionId: section.id } },
        update: {},
        create: { examId: exam.id, sectionId: section.id },
      });

      // Auto-provision exam subjects for this section's curriculum respecting each subject's termsScope
      const sectionSubjects = await prisma.sectionSubject.findMany({
        where: { sectionId: section.id },
      });
      for (const ss of sectionSubjects) {
        if (ss.termsScope === "TERM_1_ONLY" && exam.term === "TERM_2") continue;
        if (ss.termsScope === "TERM_2_ONLY" && exam.term === "TERM_1") continue;
        const ssMax = Math.min(100, Math.max(1, ss.maxMarks ?? exam.generalMax));
        const ssMin = Math.round(ssMax / 2);
        await prisma.examSubject.upsert({
          where: {
            examId_classGroupId_subjectId: {
              examId: exam.id,
              classGroupId: section.classGroupId,
              subjectId: ss.subjectId,
            },
          },
          update: { status: "ACTIVE", removedAt: null },
          create: {
            examId: exam.id,
            classGroupId: section.classGroupId,
            subjectId: ss.subjectId,
            maxMarks: ssMax,
            minMarks: ssMin,
            status: "ACTIVE",
          },
        });
      }
    }

    await writeAudit({
      schoolId: school.id,
      actorUserId: req.authUser!.id,
      action: "EXAM_SECTIONS_ADDED",
      entityType: "Exam",
      entityId: exam.id,
      summary: `Added ${sections.length} sections to exam ${exam.id}.`,
    });

    res.json({ ok: true, addedCount: sections.length });
  } catch (error) {
    next(error);
  }
});

resultsRouter.delete("/exams/:id/sections/:sectionId", requireAuth, requireRole("SCHOOL_ADMIN"), async (req, res, next) => {
  try {
    const school = await schoolOfAdmin(req.authUser!.id);
    const exam = await prisma.exam.findFirst({
      where: { id: String(req.params.id), schoolId: school.id },
    });
    if (!exam) throw new HttpError(404, "Exam was not found.");
    const sectionId = String(req.params.sectionId);

    // Guard: Prevent removing a section that already has recorded marks or student results
    const marksCount = await prisma.subjectResult.count({
      where: {
        enrollment: { sectionId },
        examSubject: { examId: exam.id },
        OR: [{ marks: { not: null } }, { isAbsent: true }, { state: { not: "DRAFT" as const } }],
      },
    });
    if (marksCount > 0) {
      throw new HttpError(400, "Cannot remove section that already has recorded or published examination marks.");
    }

    await prisma.subjectResult.deleteMany({
      where: { enrollment: { sectionId }, examSubject: { examId: exam.id } },
    });
    await prisma.examSection.deleteMany({
      where: { examId: exam.id, sectionId },
    });

    res.json({ ok: true });
  } catch (error) {
    next(error);
  }
});

export async function syncSubjectTerms(params: {
  schoolId: string;
  academicYearId: string;
  classGroupId: string;
  sectionId?: string;
  subjectId: string;
  termsScope: "BOTH_TERMS" | "TERM_1_ONLY" | "TERM_2_ONLY";
  maxMarks: number;
  minMarks: number;
  examDayParsed?: Date | null;
  teacherId?: string | null;
  actorUserId: string;
}) {
  const {
    schoolId,
    academicYearId,
    classGroupId,
    sectionId,
    subjectId,
    termsScope,
    maxMarks,
    minMarks,
    examDayParsed,
    teacherId,
    actorUserId,
  } = params;

  // Ensure ClassSubject exists
  await prisma.classSubject.upsert({
    where: { classGroupId_subjectId: { classGroupId, subjectId } },
    update: {},
    create: { classGroupId, subjectId },
  });

  // Ensure SectionSubject exists only for targeted section(s)
  const classSections = await prisma.section.findMany({
    where: { classGroupId },
    select: { id: true },
  });
  const targetSections = sectionId
    ? [{ id: sectionId }]
    : await prisma.sectionSubject
      .findMany({
        where: { section: { classGroupId }, subjectId },
        select: { sectionId: true },
      })
      .then((rows) => rows.map((r) => ({ id: r.sectionId })));

  for (const cs of targetSections) {
    await prisma.sectionSubject.upsert({
      where: { sectionId_subjectId: { sectionId: cs.id, subjectId } },
      update: {},
      create: { sectionId: cs.id, subjectId },
    });
    if (teacherId !== undefined) {
      if (teacherId) {
        await prisma.teacherAssignment.upsert({
          where: { sectionId_subjectId: { sectionId: cs.id, subjectId } },
          update: { teacherId },
          create: {
            teacherId,
            schoolId,
            academicYearId,
            sectionId: cs.id,
            subjectId,
          },
        });
      } else {
        await prisma.teacherAssignment.deleteMany({
          where: { sectionId: cs.id, subjectId },
        });
      }
    }
  }

  // Find all exams for this school and year
  const yearExams = await prisma.exam.findMany({
    where: { schoolId, academicYearId },
    include: { sections: true, classes: true },
  });
  let t1Exam = yearExams.find((e) => e.term === "TERM_1");
  let t2Exam = yearExams.find((e) => e.term === "TERM_2");

  const templateExam = t1Exam || t2Exam;
  const academicYear = await prisma.academicYear.findUnique({ where: { id: academicYearId } });

  if (templateExam && !t1Exam && (termsScope === "BOTH_TERMS" || termsScope === "TERM_1_ONLY")) {
    const examDate = templateExam?.examDate ?? academicYear?.startDate ?? new Date();
    const endDate = templateExam?.endDate ?? academicYear?.endDate ?? new Date();
    const generalMax = templateExam?.generalMax || 100;
    t1Exam = await prisma.exam.create({
      data: {
        schoolId,
        academicYearId,
        term: "TERM_1",
        generalMax,
        examDate,
        endDate,
        classes: {
          create: templateExam
            ? templateExam.classes.map((c) => ({ classGroupId: c.classGroupId }))
            : [{ classGroupId }],
        },
        sections: {
          create: templateExam
            ? templateExam.sections.map((s) => ({ sectionId: s.sectionId }))
            : classSections.map((s) => ({ sectionId: s.id })),
        },
      },
      include: { sections: true, classes: true },
    });
  }

  if (templateExam && !t2Exam && (termsScope === "BOTH_TERMS" || termsScope === "TERM_2_ONLY")) {
    const examDate = templateExam?.examDate ?? academicYear?.startDate ?? new Date();
    const endDate = templateExam?.endDate ?? academicYear?.endDate ?? new Date();
    const generalMax = templateExam?.generalMax || 100;
    t2Exam = await prisma.exam.create({
      data: {
        schoolId,
        academicYearId,
        term: "TERM_2",
        generalMax,
        examDate,
        endDate,
        classes: {
          create: templateExam
            ? templateExam.classes.map((c) => ({ classGroupId: c.classGroupId }))
            : [{ classGroupId }],
        },
        sections: {
          create: templateExam
            ? templateExam.sections.map((s) => ({ sectionId: s.sectionId }))
            : classSections.map((s) => ({ sectionId: s.id })),
        },
      },
      include: { sections: true, classes: true },
    });
  }

  // Term 1 exam sync
  if (t1Exam) {
    await prisma.examClass.upsert({
      where: { examId_classGroupId: { examId: t1Exam.id, classGroupId } },
      update: {},
      create: { examId: t1Exam.id, classGroupId },
    });
    for (const cs of classSections) {
      await prisma.examSection.upsert({
        where: { examId_sectionId: { examId: t1Exam.id, sectionId: cs.id } },
        update: {},
        create: { examId: t1Exam.id, sectionId: cs.id },
      });
    }

    if (termsScope === "BOTH_TERMS" || termsScope === "TERM_1_ONLY") {
      await prisma.examSubject.upsert({
        where: { examId_classGroupId_subjectId: { examId: t1Exam.id, classGroupId, subjectId } },
        update: {
          status: "ACTIVE",
          removedAt: null,
          removedByUserId: null,
          maxMarks,
          minMarks,
          ...(examDayParsed !== undefined ? { examDay: examDayParsed } : {}),
        },
        create: {
          examId: t1Exam.id,
          classGroupId,
          subjectId,
          status: "ACTIVE",
          maxMarks,
          minMarks,
          examDay: examDayParsed ?? null,
        },
      });
    } else if (termsScope === "TERM_2_ONLY") {
      await prisma.examSubject.updateMany({
        where: { examId: t1Exam.id, classGroupId, subjectId },
        data: { status: "REMOVED", removedAt: new Date(), removedByUserId: actorUserId },
      });
    }
  }

  // Term 2 exam sync
  if (t2Exam) {
    await prisma.examClass.upsert({
      where: { examId_classGroupId: { examId: t2Exam.id, classGroupId } },
      update: {},
      create: { examId: t2Exam.id, classGroupId },
    });
    for (const cs of classSections) {
      await prisma.examSection.upsert({
        where: { examId_sectionId: { examId: t2Exam.id, sectionId: cs.id } },
        update: {},
        create: { examId: t2Exam.id, sectionId: cs.id },
      });
    }

    if (termsScope === "BOTH_TERMS" || termsScope === "TERM_2_ONLY") {
      await prisma.examSubject.upsert({
        where: { examId_classGroupId_subjectId: { examId: t2Exam.id, classGroupId, subjectId } },
        update: {
          status: "ACTIVE",
          removedAt: null,
          removedByUserId: null,
          maxMarks,
          minMarks,
          ...(examDayParsed !== undefined ? { examDay: examDayParsed } : {}),
        },
        create: {
          examId: t2Exam.id,
          classGroupId,
          subjectId,
          status: "ACTIVE",
          maxMarks,
          minMarks,
          examDay: examDayParsed ?? null,
        },
      });
    } else if (termsScope === "TERM_1_ONLY") {
      await prisma.examSubject.updateMany({
        where: { examId: t2Exam.id, classGroupId, subjectId },
        data: { status: "REMOVED", removedAt: new Date(), removedByUserId: actorUserId },
      });
    }
  }
}

resultsRouter.post("/exams/:id/subjects", requireAuth, requireRole("SCHOOL_ADMIN"), async (req, res, next) => {
  try {
    const school = await schoolOfAdmin(req.authUser!.id);
    const body = examSubjectSchema.safeParse(req.body);
    if (!body.success) throw new HttpError(400, "Valid subject data is required.");
    const exam = await prisma.exam.findFirst({
      where: { id: String(req.params.id), schoolId: school.id },
      include: { sections: { include: { section: true } }, classes: true },
    });
    if (!exam) throw new HttpError(404, "Exam was not found.");
    const maxMarks = body.data.maxMarks ?? exam.generalMax;
    const minMarks = body.data.minMarks ?? Math.round(maxMarks / 2);
    if (maxMarks > exam.generalMax || minMarks > maxMarks) {
      throw new HttpError(400, `Marks must stay within 0 and the exam maximum of ${exam.generalMax}.`);
    }

    const examDayParsed = body.data.examDay ? parseDay(body.data.examDay, "Exam day") : null;
    const termsScope = body.data.termsScope ?? "BOTH_TERMS";

    await syncSubjectTerms({
      schoolId: school.id,
      academicYearId: exam.academicYearId,
      classGroupId: body.data.classGroupId,
      subjectId: body.data.subjectId,
      termsScope,
      maxMarks,
      minMarks,
      examDayParsed,
      teacherId: body.data.teacherId,
      actorUserId: req.authUser!.id,
    });

    const row = await prisma.examSubject.findFirst({
      where: {
        examId: exam.id,
        classGroupId: body.data.classGroupId,
        subjectId: body.data.subjectId,
      },
    });

    res.status(201).json(row ?? { ok: true });
  } catch (error) {
    next(error);
  }
});

resultsRouter.patch("/exams/:id/subjects/:subjectId", requireAuth, requireRole("SCHOOL_ADMIN"), async (req, res, next) => {
  try {
    const school = await schoolOfAdmin(req.authUser!.id);
    const exam = await prisma.exam.findFirst({
      where: { id: String(req.params.id), schoolId: school.id },
      include: { sections: { include: { section: true } }, classes: true },
    });
    if (!exam) throw new HttpError(404, "Exam was not found.");
    const subjectId = String(req.params.subjectId);

    const patchSchema = z.object({
      classGroupId: z.string().optional(),
      examDay: z.string().nullable().optional(),
      teacherId: z.string().nullable().optional(),
      maxMarks: z.number().int().positive().optional(),
      minMarks: z.number().int().min(0).optional(),
      termsScope: z.enum(["BOTH_TERMS", "TERM_1_ONLY", "TERM_2_ONLY"]).optional(),
    });
    const body = patchSchema.safeParse(req.body);
    if (!body.success) throw new HttpError(400, "Invalid subject update data.");

    const examSubject = await prisma.examSubject.findFirst({
      where: {
        examId: exam.id,
        subjectId,
        ...(body.data.classGroupId ? { classGroupId: body.data.classGroupId } : {}),
      },
    });
    if (!examSubject) throw new HttpError(404, "Exam subject was not found.");

    const maxMarks = body.data.maxMarks ?? examSubject.maxMarks;
    const minMarks = body.data.minMarks ?? examSubject.minMarks;
    if (maxMarks > exam.generalMax || minMarks > maxMarks) {
      throw new HttpError(400, `Marks must stay within 0 and the exam maximum of ${exam.generalMax}.`);
    }
    if (body.data.maxMarks !== undefined) {
      const highestMark = await prisma.subjectResult.findFirst({
        where: { examSubjectId: examSubject.id, isAbsent: false, marks: { gt: body.data.maxMarks } },
        select: { marks: true },
      });
      if (highestMark && highestMark.marks !== null) {
        throw new HttpError(400, `Cannot set maximum marks to ${body.data.maxMarks} because an existing student already scored ${highestMark.marks}.`);
      }
    }
    const examDayParsed = body.data.examDay !== undefined
      ? (body.data.examDay ? parseDay(body.data.examDay, "Exam day") : null)
      : examSubject.examDay;

    const classGroupId = body.data.classGroupId ?? examSubject.classGroupId;

    if (body.data.termsScope) {
      await syncSubjectTerms({
        schoolId: school.id,
        academicYearId: exam.academicYearId,
        classGroupId,
        subjectId,
        termsScope: body.data.termsScope,
        maxMarks,
        minMarks,
        examDayParsed,
        teacherId: body.data.teacherId,
        actorUserId: req.authUser!.id,
      });
    } else {
      await prisma.examSubject.update({
        where: { id: examSubject.id },
        data: {
          ...(examDayParsed !== undefined ? { examDay: examDayParsed } : {}),
          ...(body.data.maxMarks !== undefined ? { maxMarks: body.data.maxMarks } : {}),
          ...(body.data.minMarks !== undefined ? { minMarks: body.data.minMarks } : {}),
        },
      });

      if (body.data.teacherId !== undefined) {
        const matchingSections = exam.sections.filter((s) => s.section.classGroupId === examSubject.classGroupId);
        for (const es of matchingSections) {
          if (body.data.teacherId) {
            await prisma.teacherAssignment.upsert({
              where: { sectionId_subjectId: { sectionId: es.sectionId, subjectId } },
              update: { teacherId: body.data.teacherId },
              create: {
                teacherId: body.data.teacherId,
                schoolId: school.id,
                academicYearId: exam.academicYearId,
                sectionId: es.sectionId,
                subjectId,
              },
            });
          } else {
            await prisma.teacherAssignment.deleteMany({
              where: { sectionId: es.sectionId, subjectId },
            });
          }
        }
      }
    }

    res.json({ ok: true });
  } catch (error) {
    next(error);
  }
});

resultsRouter.get("/exams", requireAuth, requireRole("SCHOOL_ADMIN"), async (req, res, next) => {
  try {
    const school = await schoolOfAdmin(req.authUser!.id);
    const exams = await prisma.exam.findMany({
      where: { schoolId: school.id },
      include: {
        classes: { include: { classGroup: true } },
        sections: true,
        subjects: { include: { results: { select: { state: true } } } },
      },
      orderBy: { createdAt: "desc" },
    });
    res.json({
      schoolType: school.type,
      exams: exams.map((exam) => {
        const counts = { draft: 0, submitted: 0, verified: 0, published: 0, rejected: 0 };
        for (const subject of exam.subjects) {
          for (const result of subject.results) {
            if (result.state === "DRAFT") counts.draft += 1;
            else if (result.state === "SUBMITTED") counts.submitted += 1;
            else if (result.state === "VERIFIED") counts.verified += 1;
            else if (result.state === "PUBLISHED") counts.published += 1;
            else if (result.state === "REJECTED") counts.rejected += 1;
          }
        }
        return {
          id: exam.id,
          academicYearId: exam.academicYearId,
          term: exam.term,
          startDate: exam.examDate,
          endDate: exam.endDate,
          generalMax: exam.generalMax,
          passMark: exam.subjects[0]?.minMarks ?? Math.round(exam.generalMax / 2),
          classGroupIds: exam.classes.map((row) => row.classGroupId),
          sectionIds: exam.sections.map((row) => row.sectionId),
          classes: exam.classes.map((row) => ({ id: row.classGroupId, label: levelLabel(row.classGroup.level) })),
          subjects: exam.subjects.map((row) => ({
            id: row.id,
            classGroupId: row.classGroupId,
            subjectId: row.subjectId,
            examDay: row.examDay,
            status: row.status,
            removedAt: row.removedAt,
          })),
          counts,
        };
      }),
    });
  } catch (error) {
    next(error);
  }
});

resultsRouter.patch("/exams/:id", requireAuth, requireRole("SCHOOL_ADMIN"), async (req, res, next) => {
  try {
    const school = await schoolOfAdmin(req.authUser!.id);
    const body = examSchema.omit({ academicYearId: true, term: true }).safeParse(req.body);
    if (!body.success) throw new HttpError(400, "Choose the start, end, sections, and subjects.");
    const startDate = parseDay(body.data.startDate, "Start date");
    const endDate = parseDay(body.data.endDate, "End date");
    if (endDate < startDate) throw new HttpError(400, "The exam end must be on or after the start.");
    const exam = await prisma.exam.findFirst({ where: { id: String(req.params.id), schoolId: school.id } });
    if (!exam) throw new HttpError(404, "Exam was not found.");
    await prisma.exam.update({
      where: { id: exam.id },
      data: { examDate: startDate, endDate, generalMax: body.data.generalMax },
    });
    const passMark = body.data.passMark ?? Math.round(body.data.generalMax / 2);
    if (passMark > body.data.generalMax) throw new HttpError(400, "The pass mark cannot be higher than the maximum.");
    await syncExamScope(exam.id, school.id, exam.academicYearId, body.data.generalMax, startDate, endDate, body.data.sectionIds, body.data.subjects, passMark);
    res.json({ ok: true });
  } catch (error) {
    next(error);
  }
});

resultsRouter.post("/exams/:id/subjects/:subjectId/remove", requireAuth, requireRole("SCHOOL_ADMIN"), async (req, res, next) => {
  try {
    const school = await schoolOfAdmin(req.authUser!.id);
    const exam = await prisma.exam.findFirst({ where: { id: String(req.params.id), schoolId: school.id } });
    if (!exam) throw new HttpError(404, "Exam was not found.");
    const examSubject = await prisma.examSubject.findFirst({
      where: { examId: exam.id, subjectId: String(req.params.subjectId) },
    });
    if (!examSubject) throw new HttpError(404, "Subject is not part of this exam.");

    const updated = await prisma.examSubject.update({
      where: { id: examSubject.id },
      data: {
        status: "REMOVED",
        removedAt: new Date(),
        removedByUserId: req.authUser!.id,
      },
    });

    await writeAudit({
      schoolId: school.id,
      actorUserId: req.authUser!.id,
      action: "MARKS_SUBJECT_REMOVED",
      entityType: "ExamSubject",
      entityId: examSubject.id,
      summary: `Soft-removed subject ${examSubject.subjectId} from exam ${exam.id}.`,
    });

    res.json({ ok: true, examSubject: updated });
  } catch (error) {
    next(error);
  }
});

resultsRouter.post("/exams/:id/subjects/:subjectId/restore", requireAuth, requireRole("SCHOOL_ADMIN"), async (req, res, next) => {
  try {
    const school = await schoolOfAdmin(req.authUser!.id);
    const exam = await prisma.exam.findFirst({ where: { id: String(req.params.id), schoolId: school.id } });
    if (!exam) throw new HttpError(404, "Exam was not found.");
    const examSubject = await prisma.examSubject.findFirst({
      where: { examId: exam.id, subjectId: String(req.params.subjectId) },
    });
    if (!examSubject) throw new HttpError(404, "Subject is not part of this exam.");

    const updated = await prisma.examSubject.update({
      where: { id: examSubject.id },
      data: {
        status: "ACTIVE",
        removedAt: null,
        removedByUserId: null,
      },
    });

    await writeAudit({
      schoolId: school.id,
      actorUserId: req.authUser!.id,
      action: "MARKS_SUBJECT_RESTORED",
      entityType: "ExamSubject",
      entityId: examSubject.id,
      summary: `Restored subject ${examSubject.subjectId} on exam ${exam.id}.`,
    });

    res.json({ ok: true, examSubject: updated });
  } catch (error) {
    next(error);
  }
});

const correctSubjectSchema = z.object({
  classGroupId: z.string().min(1),
  oldSubjectId: z.string().min(1),
  newSubjectId: z.string().min(1),
  note: z.string().optional(),
});

resultsRouter.post("/exams/:id/subjects/correct", requireAuth, requireRole("SCHOOL_ADMIN"), async (req, res, next) => {
  try {
    const school = await schoolOfAdmin(req.authUser!.id);
    const body = correctSubjectSchema.safeParse(req.body);
    if (!body.success) throw new HttpError(400, "Old and new subject IDs and classGroupId are required.");
    const exam = await prisma.exam.findFirst({ where: { id: String(req.params.id), schoolId: school.id } });
    if (!exam) throw new HttpError(404, "Exam was not found.");

    const oldExamSubject = await prisma.examSubject.findFirst({
      where: { examId: exam.id, classGroupId: body.data.classGroupId, subjectId: body.data.oldSubjectId },
    });
    if (!oldExamSubject) throw new HttpError(404, "Original subject is not part of this exam.");

    await prisma.examSubject.update({
      where: { id: oldExamSubject.id },
      data: {
        status: "REMOVED",
        removedAt: new Date(),
        removedByUserId: req.authUser!.id,
        correctionNote: body.data.note ?? `Corrected to subject ${body.data.newSubjectId}`,
      },
    });

    const passMark = oldExamSubject.minMarks;
    const newExamSubject = await prisma.examSubject.upsert({
      where: {
        examId_classGroupId_subjectId: {
          examId: exam.id,
          classGroupId: body.data.classGroupId,
          subjectId: body.data.newSubjectId,
        },
      },
      update: {
        status: "ACTIVE",
        removedAt: null,
        removedByUserId: null,
        maxMarks: exam.generalMax,
        minMarks: passMark,
      },
      create: {
        examId: exam.id,
        classGroupId: body.data.classGroupId,
        subjectId: body.data.newSubjectId,
        maxMarks: exam.generalMax,
        minMarks: passMark,
        status: "ACTIVE",
      },
    });

    await writeAudit({
      schoolId: school.id,
      actorUserId: req.authUser!.id,
      action: "MARKS_SUBJECT_CORRECTED",
      entityType: "ExamSubject",
      entityId: newExamSubject.id,
      summary: `Corrected subject ${body.data.oldSubjectId} to ${body.data.newSubjectId} on exam ${exam.id}.`,
    });

    res.json({ ok: true, oldExamSubjectId: oldExamSubject.id, newExamSubject });
  } catch (error) {
    next(error);
  }
});

resultsRouter.get("/exams/:id/review", requireAuth, requireRole("SCHOOL_ADMIN"), async (req, res, next) => {
  try {
    const school = await schoolOfAdmin(req.authUser!.id);
    let exam = await prisma.exam.findFirst({
      where: { id: String(req.params.id), schoolId: school.id },
      include: {
        sections: true,
        classes: { include: { classGroup: { include: { sections: { orderBy: { name: "asc" } } } } } },
        subjects: { include: { results: { include: { enrollment: { include: { student: true, section: true } } } } } },
      },
    });
    if (!exam) throw new HttpError(404, "Exam was not found.");

    // Auto-ensure all curriculum subjects from all selected sections are active in the exam
    const selectedSections = new Set(exam.sections.map((row) => row.sectionId));
    const allSecSubjects = await prisma.sectionSubject.findMany({
      where: { sectionId: { in: [...selectedSections] } },
      include: { section: true },
    });

    let hadChanges = false;
    for (const ss of allSecSubjects) {
      const match = exam.subjects.find(
        (es) => es.classGroupId === ss.section.classGroupId && es.subjectId === ss.subjectId
      );
      if (!match) {
        await prisma.examSubject.create({
          data: {
            examId: exam.id,
            classGroupId: ss.section.classGroupId,
            subjectId: ss.subjectId,
            maxMarks: exam.generalMax || 100,
            minMarks: Math.round((exam.generalMax || 100) / 2),
            status: "ACTIVE",
          },
        });
        hadChanges = true;
      }
    }

    if (hadChanges) {
      exam = await prisma.exam.findFirst({
        where: { id: String(req.params.id), schoolId: school.id },
        include: {
          sections: true,
          classes: { include: { classGroup: { include: { sections: { orderBy: { name: "asc" } } } } } },
          subjects: { include: { results: { include: { enrollment: { include: { student: true, section: true } } } } } },
        },
      });
      if (!exam) throw new HttpError(404, "Exam was not found.");
    }

    const peerExams = await prisma.exam.findMany({
      where: { schoolId: school.id, academicYearId: exam.academicYearId },
      include: { subjects: true },
    });
    const term1Exam = peerExams.find((e) => e.term === "TERM_1");
    const term2Exam = peerExams.find((e) => e.term === "TERM_2");

    const subjectIds = [...new Set(exam.subjects.map((row) => row.subjectId))];
    const subjects = await prisma.subject.findMany({ where: { id: { in: subjectIds } } });
    const subjectName = new Map(subjects.map((row) => [row.id, row.name]));
    const sectionSubjects = await prisma.sectionSubject.findMany({
      where: { sectionId: { in: [...selectedSections] } },
      select: { sectionId: true, subjectId: true },
    });
    const sectionSubjectSet = new Set(sectionSubjects.map((item) => `${item.sectionId}:${item.subjectId}`));
    const teachers = await prisma.teacherAssignment.findMany({
      where: { schoolId: school.id, sectionId: { in: [...selectedSections] }, subjectId: { in: subjectIds } },
      include: { teacher: { include: { user: { select: { firstName: true, lastName: true } } } } },
    });
    const enrollments = await prisma.enrollment.findMany({
      where: {
        schoolId: school.id,
        academicYearId: exam.academicYearId,
        status: { in: ["ACTIVE", "PROMOTED", "RETAINED", "ALUMNI"] },
        sectionId: { in: [...selectedSections] },
      },
      include: { student: true, section: true },
      orderBy: [{ section: { name: "asc" } }, { rollNumber: "asc" }],
    });
    res.json({
      classes: exam.classes.map((row) => ({
        id: row.classGroupId,
        label: levelLabel(row.classGroup.level),
        sections: row.classGroup.sections.filter((section) => selectedSections.has(section.id)).map((section) => ({
          id: section.id,
          name: section.name,
          subjectIds: sectionSubjects.filter((item) => item.sectionId === section.id).map((item) => item.subjectId),
        })),
        subjects: exam.subjects
          .filter((subject) => subject.classGroupId === row.classGroupId)
          .map((subject) => {
            const inTerm1 = Boolean(
              term1Exam?.subjects.some(
                (s) => s.classGroupId === row.classGroupId && s.subjectId === subject.subjectId && s.status === "ACTIVE"
              )
            );
            const inTerm2 = Boolean(
              term2Exam?.subjects.some(
                (s) => s.classGroupId === row.classGroupId && s.subjectId === subject.subjectId && s.status === "ACTIVE"
              )
            );
            const termsScope: "BOTH_TERMS" | "TERM_1_ONLY" | "TERM_2_ONLY" =
              inTerm1 && inTerm2 ? "BOTH_TERMS" : inTerm1 && !inTerm2 ? "TERM_1_ONLY" : !inTerm1 && inTerm2 ? "TERM_2_ONLY" : "BOTH_TERMS";

            return {
              id: subject.id,
              subjectId: subject.subjectId,
              name: subjectName.get(subject.subjectId) ?? "Subject",
              maxMarks: subject.maxMarks,
              minMarks: subject.minMarks,
              examDay: subject.examDay,
              status: subject.status,
              removedAt: subject.removedAt,
              correctionNote: subject.correctionNote,
              teacher: teacherName(teachers, [...selectedSections], subject.subjectId),
              teacherId: teachers.find((t) => t.subjectId === subject.subjectId && selectedSections.has(t.sectionId))?.teacherId ?? null,
              inTerm1,
              inTerm2,
              termsScope,
              rows: enrollments
                .filter(
                  (enrollment) =>
                    enrollment.classGroupId === row.classGroupId &&
                    sectionSubjectSet.has(`${enrollment.sectionId}:${subject.subjectId}`)
                )
                .map((enrollment) => {
                  const result = subject.results.find((item) => item.enrollmentId === enrollment.id);
                  const state = result?.state ?? "WAITING";
                  const isReExam = Boolean(result?.comment?.startsWith("RE_EXAM"));
                  const origRaw = result?.comment?.startsWith("RE_EXAM:") ? result.comment.split(":")[1] : null;
                  const originalMarks = origRaw ? Number(origRaw) : null;
                  return {
                    id: result?.id ?? null,
                    enrollmentId: enrollment.id,
                    student: `${enrollment.student.firstName} ${enrollment.student.fatherName}`,
                    permanentId: enrollment.student.permanentId,
                    section: enrollment.section.name,
                    rollNumber: enrollment.rollNumber,
                    marks: result?.marks ?? null,
                    isAbsent: result?.isAbsent ?? false,
                    comment: result?.comment ?? null,
                    isReExam,
                    originalMarks,
                    state,
                    rejectReason: result?.rejectReason ?? null,
                    submittedAt: result?.submittedAt ?? null,
                    publishedAt: result?.publishedAt ?? null,
                    issue: markIssue(result, subject.minMarks, subject.maxMarks),
                  };
                }),
            };
          }),
      })),
    });
  } catch (error) {
    next(error);
  }
});

resultsRouter.post("/exams/:id/admin-marks", requireAuth, requireRole("SCHOOL_ADMIN"), async (req, res, next) => {
  try {
    const school = await schoolOfAdmin(req.authUser!.id);
    const body = saveSchema.safeParse(req.body);
    if (!body.success) throw new HttpError(400, "Marks could not be saved.");
    const exam = await prisma.exam.findFirst({ where: { id: String(req.params.id), schoolId: school.id } });
    if (!exam) throw new HttpError(404, "Exam was not found.");
    const examSubject = await prisma.examSubject.findFirst({ where: { id: body.data.examSubjectId, examId: exam.id, status: { not: "REMOVED" } } });
    if (!examSubject) throw new HttpError(404, "This subject is not on the exam or has been removed.");
    let saved = 0;
    for (const row of body.data.rows) {
      const enrollment = await prisma.enrollment.findFirst({
        where: {
          id: row.enrollmentId,
          schoolId: school.id,
          academicYearId: exam.academicYearId,
          classGroupId: examSubject.classGroupId,
          status: { in: ["ACTIVE", "PROMOTED", "RETAINED", "ALUMNI"] },
        },
      });
      if (!enrollment) continue;
      const isSubjectAssigned = await prisma.sectionSubject.findFirst({
        where: { sectionId: enrollment.sectionId, subjectId: examSubject.subjectId },
      });
      if (!isSubjectAssigned) continue;
      const current = await prisma.subjectResult.findUnique({
        where: { enrollmentId_examSubjectId: { enrollmentId: enrollment.id, examSubjectId: examSubject.id } },
      });
      const maxAllowed = Math.min(100, examSubject.maxMarks);
      if (!row.isAbsent && row.marks !== null && (row.marks < 0 || row.marks > maxAllowed)) {
        throw new HttpError(400, `Marks must be from 0 to ${maxAllowed}.`);
      }
      const isReExam = Boolean(row.isReExam);
      const commentValue = isReExam
        ? `RE_EXAM:${row.originalMarks ?? current?.marks ?? ""}`
        : (row.comment !== undefined ? row.comment : current?.comment);
      const nextState = current?.state === "PUBLISHED" ? "PUBLISHED" : "SUBMITTED";
      await prisma.subjectResult.upsert({
        where: { enrollmentId_examSubjectId: { enrollmentId: enrollment.id, examSubjectId: examSubject.id } },
        create: {
          enrollmentId: enrollment.id,
          examSubjectId: examSubject.id,
          marks: row.isAbsent ? null : row.marks,
          isAbsent: row.isAbsent,
          comment: commentValue,
          state: "SUBMITTED",
          submittedAt: new Date(),
        },
        update: {
          marks: row.isAbsent ? null : row.marks,
          isAbsent: row.isAbsent,
          comment: commentValue,
          state: nextState,
          submittedAt: new Date(),
          publishedAt: current?.publishedAt,
          editAllowed: false,
        },
      });
      saved += 1;
    }
    await writeAudit({
      schoolId: school.id,
      actorUserId: req.authUser!.id,
      action: "MARKS_ENTERED",
      entityType: "Exam",
      entityId: exam.id,
      summary: `School admin entered ${saved} mark${saved === 1 ? "" : "s"}`,
    });
    res.json({ saved });
  } catch (error) {
    next(error);
  }
});

const bulkMatrixMarksSchema = z.object({
  approveImmediately: z.boolean().default(false),
  entries: z.array(
    z.object({
      enrollmentId: z.string().min(1),
      marks: z.array(
        z.object({
          examSubjectId: z.string().min(1),
          marks: z.number().int().min(0).max(100).nullable(),
          isAbsent: z.boolean().default(false),
          comment: z.string().optional(),
        })
      ),
    })
  ).min(1),
});

resultsRouter.post("/exams/:id/bulk-matrix-marks", requireAuth, requireRole("SCHOOL_ADMIN"), async (req, res, next) => {
  try {
    const school = await schoolOfAdmin(req.authUser!.id);
    const body = bulkMatrixMarksSchema.safeParse(req.body);
    if (!body.success) throw new HttpError(400, "Invalid multi-subject marks data.");
    const exam = await prisma.exam.findFirst({ where: { id: String(req.params.id), schoolId: school.id } });
    if (!exam) throw new HttpError(404, "Exam was not found.");

    const examSubjects = await prisma.examSubject.findMany({
      where: { examId: exam.id, status: { not: "REMOVED" } },
    });
    const subById = new Map(examSubjects.map((s) => [s.id, s]));

    let saved = 0;
    for (const entry of body.data.entries) {
      const enrollment = await prisma.enrollment.findFirst({
        where: {
          id: entry.enrollmentId,
          schoolId: school.id,
          academicYearId: exam.academicYearId,
          status: { in: ["ACTIVE", "PROMOTED", "RETAINED", "ALUMNI"] },
        },
      });
      if (!enrollment) continue;

      for (const item of entry.marks) {
        const es = subById.get(item.examSubjectId);
        if (!es) continue;

        const isSubjectAssigned = await prisma.sectionSubject.findFirst({
          where: { sectionId: enrollment.sectionId, subjectId: es.subjectId },
        });
        if (!isSubjectAssigned) continue;

        const maxAllowed = Math.min(100, es.maxMarks);
        if (!item.isAbsent && item.marks !== null && (item.marks < 0 || item.marks > maxAllowed)) {
          throw new HttpError(400, `Marks must be between 0 and ${maxAllowed}.`);
        }

        const current = await prisma.subjectResult.findUnique({
          where: { enrollmentId_examSubjectId: { enrollmentId: enrollment.id, examSubjectId: es.id } },
        });

        const nextState = body.data.approveImmediately
          ? (current?.state === "PUBLISHED" ? "PUBLISHED" : "VERIFIED")
          : "SUBMITTED";

        await prisma.subjectResult.upsert({
          where: { enrollmentId_examSubjectId: { enrollmentId: enrollment.id, examSubjectId: es.id } },
          create: {
            enrollmentId: enrollment.id,
            examSubjectId: es.id,
            marks: item.isAbsent ? null : item.marks,
            isAbsent: item.isAbsent,
            comment: item.comment ?? (body.data.approveImmediately ? "Approved by School Admin" : "Draft entered by School Admin"),
            state: nextState,
            submittedAt: new Date(),
            reviewedByUserId: body.data.approveImmediately ? req.authUser!.id : null,
            reviewedAt: body.data.approveImmediately ? new Date() : null,
          },
          update: {
            marks: item.isAbsent ? null : item.marks,
            isAbsent: item.isAbsent,
            comment: item.comment !== undefined ? item.comment : current?.comment,
            state: nextState,
            submittedAt: new Date(),
            publishedAt: nextState === "PUBLISHED" ? current?.publishedAt : null,
            publishedByUserId: nextState === "PUBLISHED" ? current?.publishedByUserId : null,
            reviewedByUserId: body.data.approveImmediately ? req.authUser!.id : current?.reviewedByUserId,
            reviewedAt: body.data.approveImmediately ? new Date() : current?.reviewedAt,
            editAllowed: false,
          },
        });
        saved += 1;
      }
    }

    await writeAudit({
      schoolId: school.id,
      actorUserId: req.authUser!.id,
      action: body.data.approveImmediately ? "MARKS_APPROVE" : "MARKS_ENTERED",
      entityType: "Exam",
      entityId: exam.id,
      summary: `School admin entered & ${body.data.approveImmediately ? "approved" : "saved draft for"} ${saved} marks across multiple subjects.`,
    });

    res.json({
      ok: true,
      saved,
      studentsCount: body.data.entries.length,
      approved: body.data.approveImmediately,
    });
  } catch (error) {
    next(error);
  }
});

const unlockSectionMarksSchema = z.object({
  classId: z.string().min(1),
  sectionName: z.string().min(1),
});

resultsRouter.post("/exams/:id/unlock-section-marks", requireAuth, requireRole("SCHOOL_ADMIN"), async (req, res, next) => {
  try {
    const school = await schoolOfAdmin(req.authUser!.id);
    const body = unlockSectionMarksSchema.safeParse(req.body);
    if (!body.success) throw new HttpError(400, "Class and section are required to unlock marks.");
    const exam = await prisma.exam.findFirst({ where: { id: String(req.params.id), schoolId: school.id } });
    if (!exam) throw new HttpError(404, "Exam was not found.");

    const updated = await prisma.subjectResult.updateMany({
      where: {
        state: "PUBLISHED",
        examSubject: { examId: exam.id, status: { not: "REMOVED" } },
        enrollment: {
          schoolId: school.id,
          academicYearId: exam.academicYearId,
          classGroupId: body.data.classId,
          section: { name: body.data.sectionName },
        },
      },
      data: {
        state: "VERIFIED",
        publishedAt: null,
        publishedByUserId: null,
      },
    });

    await writeAudit({
      schoolId: school.id,
      actorUserId: req.authUser!.id,
      action: "MARKS_UNLOCKED_FOR_EDIT",
      entityType: "Exam",
      entityId: exam.id,
      summary: `School admin unlocked ${updated.count} published mark(s) for editing in section ${body.data.sectionName}.`,
    });

    res.json({ ok: true, unlocked: updated.count });
  } catch (error) {
    next(error);
  }
});

resultsRouter.delete("/exams/:id/subjects/:examSubjectId", requireAuth, requireRole("SCHOOL_ADMIN"), async (req, res, next) => {
  try {
    const school = await schoolOfAdmin(req.authUser!.id);
    const exam = await prisma.exam.findFirst({ where: { id: String(req.params.id), schoolId: school.id } });
    if (!exam) throw new HttpError(404, "Exam was not found.");
    const examSubject = await prisma.examSubject.findFirst({
      where: { id: String(req.params.examSubjectId), examId: exam.id },
    });
    if (!examSubject) throw new HttpError(404, "Subject is not on this exam.");
    await prisma.subjectResult.deleteMany({ where: { examSubjectId: examSubject.id } });
    await prisma.examSubject.delete({ where: { id: examSubject.id } });
    await writeAudit({
      schoolId: school.id,
      actorUserId: req.authUser!.id,
      action: "EXAM_SUBJECT_REMOVED",
      entityType: "ExamSubject",
      entityId: examSubject.id,
      summary: `Admin removed subject from exam ${exam.id} and deleted associated marks.`,
    });
    res.json({ ok: true, removedSubjectId: examSubject.id });
  } catch (error) {
    next(error);
  }
});

resultsRouter.post("/exams/:id/re-exam", requireAuth, requireRole("SCHOOL_ADMIN"), async (req, res, next) => {
  try {
    const school = await schoolOfAdmin(req.authUser!.id);
    const body = z.object({
      examSubjectId: z.string().min(1),
      enrollmentId: z.string().min(1),
      marks: z.number().int().min(0),
    }).safeParse(req.body);
    if (!body.success) throw new HttpError(400, "Valid marks and enrollment are required for re-exam.");
    const exam = await prisma.exam.findFirst({ where: { id: String(req.params.id), schoolId: school.id } });
    if (!exam) throw new HttpError(404, "Exam was not found.");
    const examSubject = await prisma.examSubject.findFirst({
      where: { id: body.data.examSubjectId, examId: exam.id },
    });
    if (!examSubject) throw new HttpError(404, "Subject is not on this exam.");
    const maxAllowed = Math.min(100, examSubject.maxMarks);
    if (body.data.marks < 0 || body.data.marks > maxAllowed) {
      throw new HttpError(400, `Marks cannot exceed ${maxAllowed}.`);
    }
    const current = await prisma.subjectResult.findUnique({
      where: { enrollmentId_examSubjectId: { enrollmentId: body.data.enrollmentId, examSubjectId: examSubject.id } },
    });
    const originalMarks = current?.marks ?? null;
    const comment = `RE_EXAM:${originalMarks ?? ""}`;
    const updated = await prisma.subjectResult.upsert({
      where: { enrollmentId_examSubjectId: { enrollmentId: body.data.enrollmentId, examSubjectId: examSubject.id } },
      create: {
        enrollmentId: body.data.enrollmentId,
        examSubjectId: examSubject.id,
        marks: body.data.marks,
        isAbsent: false,
        comment,
        state: "VERIFIED",
        submittedAt: new Date(),
        reviewedByUserId: req.authUser!.id,
        reviewedAt: new Date(),
      },
      update: {
        marks: body.data.marks,
        isAbsent: false,
        comment,
        state: current?.state === "PUBLISHED" ? "PUBLISHED" : "VERIFIED",
        submittedAt: new Date(),
        reviewedByUserId: req.authUser!.id,
        reviewedAt: new Date(),
        publishedAt: current?.state === "PUBLISHED" ? new Date() : current?.publishedAt,
      },
    });
    await writeAudit({
      schoolId: school.id,
      actorUserId: req.authUser!.id,
      action: "RE_EXAM_ENTERED",
      entityType: "SubjectResult",
      entityId: updated.id,
      summary: `Entered re-exam mark (${body.data.marks}/${examSubject.maxMarks}) for enrollment ${body.data.enrollmentId}`,
    });
    res.json({ ok: true, result: updated });
  } catch (error) {
    next(error);
  }
});

resultsRouter.get("/exams/:id/submissions", requireAuth, requireRole("SCHOOL_ADMIN"), async (req, res, next) => {
  try {
    const school = await schoolOfAdmin(req.authUser!.id);
    const exam = await prisma.exam.findFirst({
      where: { id: String(req.params.id), schoolId: school.id },
      include: {
        sections: { include: { section: { include: { classGroup: true } } } },
        subjects: true,
      },
    });
    if (!exam) throw new HttpError(404, "Exam was not found.");
    const sectionIds = exam.sections.map((row) => row.sectionId);
    const subjectIds = [...new Set(exam.subjects.map((row) => row.subjectId))];
    const [subjects, teachers, enrollments, results] = await Promise.all([
      prisma.subject.findMany({ where: { id: { in: subjectIds } } }),
      prisma.teacherAssignment.findMany({
        where: { schoolId: school.id, sectionId: { in: sectionIds }, subjectId: { in: subjectIds } },
        include: { teacher: { include: { user: { select: { firstName: true, lastName: true } } } } },
      }),
      prisma.enrollment.findMany({
        where: { schoolId: school.id, academicYearId: exam.academicYearId, status: { in: ["ACTIVE", "PROMOTED", "RETAINED", "ALUMNI"] }, sectionId: { in: sectionIds } },
        select: { id: true, sectionId: true, classGroupId: true },
      }),
      prisma.subjectResult.findMany({
        where: { examSubject: { examId: exam.id }, enrollment: { sectionId: { in: sectionIds }, status: { in: ["ACTIVE", "PROMOTED", "RETAINED", "ALUMNI"] } } },
        include: { examSubject: true, enrollment: true },
      }),
    ]);
    const subjectName = new Map(subjects.map((row) => [row.id, row.name]));
    const rows = exam.sections.map((examSection) => {
      const section = examSection.section;
      const level = section.classGroup.level;
      const students = enrollments.filter((row) => row.sectionId === section.id);
      const subjectRows = exam.subjects
        .filter((subject) => subject.classGroupId === section.classGroupId && subject.status !== "REMOVED")
        .map((subject) => {
          const marks = results.filter((row) => row.examSubjectId === subject.id && row.enrollment.sectionId === section.id);
          const byStudent = new Map(marks.map((row) => [row.enrollmentId, row]));
          const studentRows = students.map((student) => byStudent.get(student.id));
          const submittedStudents = studentRows.filter((row) => row && ["SUBMITTED", "VERIFIED", "PUBLISHED", "REJECTED"].includes(row.state)).length;
          const errors = studentRows.filter((row) => row && markIssue(row, subject.minMarks, subject.maxMarks) && row.state !== "DRAFT" && row.state !== "PUBLISHED").length;
          const status = subjectBoardStatus(studentRows.map((row) => row?.state ?? "WAITING"));
          const latest = marks
            .map((row) => row.publishedAt ?? row.reviewedAt ?? row.submittedAt)
            .filter((value): value is Date => Boolean(value))
            .sort((a, b) => b.getTime() - a.getTime())[0] ?? null;
          const teacher = teachers.find((row) => row.sectionId === section.id && row.subjectId === subject.subjectId);
          return {
            id: subject.id,
            name: subjectName.get(subject.subjectId) ?? "Subject",
            teacher: teacher ? `${teacher.teacher.user.firstName} ${teacher.teacher.user.lastName}` : null,
            status,
            students: students.length,
            submittedStudents,
            missingStudents: Math.max(students.length - submittedStudents, 0),
            errors,
            submittedAt: latest?.toISOString() ?? null,
          };
        });
      const required = subjectRows.length;
      const submittedSubjects = subjectRows.filter((row) => row.status !== "NOT_SUBMITTED" && row.status !== "IN_PROGRESS").length;
      return {
        classGroupId: section.classGroupId,
        sectionId: section.id,
        level,
        stage: level.startsWith("FORM") ? "SECONDARY" : "PRIMARY",
        classLabel: levelLabel(level),
        section: section.name,
        requiredSubjects: required,
        submittedSubjects,
        pendingSubjects: Math.max(required - submittedSubjects, 0),
        progress: required ? Math.round((submittedSubjects / required) * 100) : 0,
        status: sectionBoardStatus(subjectRows.map((row) => row.status)),
        updatedAt: subjectRows.map((row) => row.submittedAt).filter((value): value is string => Boolean(value)).sort().at(-1) ?? null,
        subjects: subjectRows,
      };
    }).sort((a, b) => a.classLabel.localeCompare(b.classLabel) || a.section.localeCompare(b.section));
    const year = await prisma.academicYear.findUnique({ where: { id: exam.academicYearId } });
    res.json({
      schoolType: school.type,
      examId: exam.id,
      year: year?.name ?? "",
      term: exam.term,
      rows,
    });
  } catch (error) {
    next(error);
  }
});

resultsRouter.get("/exams/:id/published", requireAuth, requireRole("SCHOOL_ADMIN"), async (req, res, next) => {
  try {
    const school = await schoolOfAdmin(req.authUser!.id);
    const exam = await prisma.exam.findFirst({ where: { id: String(req.params.id), schoolId: school.id } });
    if (!exam) throw new HttpError(404, "Exam was not found.");
    const rows = await prisma.subjectResult.findMany({
      where: {
        state: "PUBLISHED",
        examSubject: { examId: exam.id, exam: { schoolId: school.id } },
        enrollment: { schoolId: school.id, status: { in: ["ACTIVE", "PROMOTED", "RETAINED", "ALUMNI"] } },
      },
      include: { enrollment: { include: { student: true, section: true, classGroup: true } }, examSubject: true },
      orderBy: [{ enrollment: { classGroupId: "asc" } }, { enrollment: { rollNumber: "asc" } }],
    });
    const subjects = await prisma.subject.findMany({ where: { id: { in: rows.map((row) => row.examSubject.subjectId) } } });
    const names = new Map(subjects.map((row) => [row.id, row.name]));
    res.json(rows.map((row) => ({
      classLabel: levelLabel(row.enrollment.classGroup.level),
      stage: row.enrollment.classGroup.level.startsWith("FORM") ? "SECONDARY" : "PRIMARY",
      section: row.enrollment.section.name,
      student: `${row.enrollment.student.firstName} ${row.enrollment.student.fatherName}`,
      permanentId: row.enrollment.student.permanentId,
      subject: names.get(row.examSubject.subjectId) ?? "Subject",
      marks: row.isAbsent ? null : row.marks,
      isAbsent: row.isAbsent,
      maxMarks: row.examSubject.maxMarks,
      publishedAt: row.publishedAt,
    })));
  } catch (error) {
    next(error);
  }
});

resultsRouter.post("/exams/:id/accept-submitted", requireAuth, requireRole("SCHOOL_ADMIN"), async (req, res, next) => {
  try {
    const school = await schoolOfAdmin(req.authUser!.id);
    const exam = await prisma.exam.findFirst({ where: { id: String(req.params.id), schoolId: school.id } });
    if (!exam) throw new HttpError(404, "Exam was not found.");
    const rows = await prisma.subjectResult.findMany({
      where: { examSubject: { examId: exam.id }, state: "SUBMITTED" },
      include: { examSubject: true },
    });
    const valid = rows.filter((row) => markIsValid(row, row.examSubject));
    const reviewedAt = new Date();
    if (valid.length) {
      await prisma.subjectResult.updateMany({
        where: { id: { in: valid.map((row) => row.id) }, state: "SUBMITTED" },
        data: { state: "VERIFIED", reviewedByUserId: req.authUser!.id, reviewedAt, editAllowed: false },
      });
      await writeAudit({
        schoolId: school.id,
        actorUserId: req.authUser!.id,
        action: "MARKS_APPROVE",
        entityType: "Exam",
        entityId: exam.id,
        summary: `Approved ${valid.length} submitted mark${valid.length === 1 ? "" : "s"}. ${rows.length - valid.length} incomplete mark${rows.length - valid.length === 1 ? "" : "s"} left for review.`,
      });
    }
    res.json({ accepted: valid.length, skipped: rows.length - valid.length });
  } catch (error) {
    next(error);
  }
});

resultsRouter.get("/exams/:id/publish-preview", requireAuth, requireRole("SCHOOL_ADMIN"), async (req, res, next) => {
  try {
    const school = await schoolOfAdmin(req.authUser!.id);
    const exam = await ownedExam(school.id, String(req.params.id));
    res.json(await publicationScope(exam.id));
  } catch (error) {
    next(error);
  }
});

resultsRouter.post("/exams/:id/publish-accepted", requireAuth, requireRole("SCHOOL_ADMIN"), async (req, res, next) => {
  try {
    const school = await schoolOfAdmin(req.authUser!.id);
    const exam = await prisma.exam.findFirst({ where: { id: String(req.params.id), schoolId: school.id } });
    if (!exam) throw new HttpError(404, "Exam was not found.");
    const published = await publishApprovedMarks(school.id, exam.id, req.authUser!.id);
    res.json(published);
  } catch (error) {
    next(error);
  }
});

const enrollmentStatusLabel: Record<string, string> = {
  ACTIVE: "Active Student",
  PROMOTED: "Promoted",
  RETAINED: "Retained",
  ALUMNI: "Alumni",
  TRANSFERRED: "Transferred",
};


resultsRouter.get("/student/branch-contact", requireAuth, requireRole("STUDENT"), async (req, res, next) => {
  try {
    const user = await prisma.user.findUnique({ where: { id: req.authUser!.id } });
    if (!user) throw new HttpError(403, "You are not allowed to access this record.");
    if (!user.personKey && !user.phone) {
      res.json({ student: null, branchContact: null });
      return;
    }

    const student = await prisma.student.findFirst({
      where: {
        OR: [
          ...(user.personKey ? [{ permanentId: user.personKey }, { secondaryPermanentId: user.personKey }] : []),
          ...(user.phone ? [{ phone: user.phone }] : []),
        ],
      },
      include: {
        enrollments: {
          where: { status: { in: ["ACTIVE", "ALUMNI"] } },
          orderBy: [{ academicYear: { startDate: "desc" } }, { createdAt: "desc" }],
          include: {
            school: {
              include: {
                organization: true,
                adminSchools: {
                  where: { status: "ACTIVE" },
                  take: 1,
                  include: {
                    admin: {
                      include: {
                        user: { select: { email: true, phone: true } },
                        employee: { select: { phone: true } },
                      },
                    },
                  },
                },
              },
            },
            academicYear: true,
            classGroup: true,
            section: true,
          },
        },
      },
    });

    if (!student) {
      res.json({ student: null, branchContact: null });
      return;
    }

    const activeEnrollment =
      student.enrollments.find((e) => e.status === "ACTIVE") ??
      (student.status === "ALUMNI" ? student.enrollments.find((e) => e.status === "ALUMNI") : undefined) ??
      null;
    res.json({
      student: {
        name: `${student.firstName} ${student.fatherName} ${student.grandfatherName}`.replace(/\s+/g, " ").trim(),
        permanentId: student.secondaryPermanentId ?? student.permanentId,
        academicYear: activeEnrollment?.academicYear?.name ?? null,
        level: activeEnrollment ? levelLabel(activeEnrollment.classGroup.level) : null,
        section: activeEnrollment?.section?.name ?? null,
      },
      branchContact: activeEnrollment ? serializeBranchContact(activeEnrollment.school) : null,
    });
  } catch (error) {
    next(error);
  }
});

resultsRouter.get("/student/results", requireAuth, requireRole("STUDENT"), async (req, res, next) => {
  try {
    const user = await prisma.user.findUnique({ where: { id: req.authUser!.id } });
    if (!user) throw new HttpError(403, "You are not allowed to access this record.");
    const empty = { student: null, currentBranchContact: null, years: [], year: null, terms: [], yearAverage: null, yearSubjectCount: 0 };
    if (!user.personKey && !user.phone) {
      res.json(empty);
      return;
    }
    const student = await prisma.student.findFirst({
      where: {
        OR: [
          ...(user.personKey ? [{ permanentId: user.personKey }, { secondaryPermanentId: user.personKey }] : []),
          ...(user.phone ? [{ phone: user.phone }] : []),
        ],
      },
      include: {
        organization: true,
        externalTransfers: {
          where: { status: "CONFIRMED" },
          orderBy: { confirmedAt: "desc" },
          take: 1,
        },
        alumniRecords: {
          orderBy: { createdAt: "desc" },
          take: 1,
        },
        externalExamRecords: {
          orderBy: [{ examYear: "desc" }, { createdAt: "desc" }],
        },
        guardians: {
          include: {
            guardian: {
              select: {
                firstName: true,
                lastName: true,
                phone: true,
                email: true,
                nationalId: true,
              },
            },
          },
        },
        enrollments: {
          include: {
            school: {
              include: {
                organization: true,
                adminSchools: {
                  where: { status: "ACTIVE" },
                  take: 1,
                  include: {
                    admin: {
                      include: {
                        user: { select: { email: true, phone: true } },
                        employee: { select: { phone: true } },
                      },
                    },
                  },
                },
              },
            },
            academicYear: true,
            classGroup: { include: { subjects: { include: { subject: { select: { id: true, name: true } } } } } },
            section: { include: { subjects: { include: { subject: { select: { id: true, name: true } } } } } },
            results: {
              where: { state: "PUBLISHED", examSubject: { status: { not: "REMOVED" } } },
              include: { examSubject: { include: { exam: true } } },
            },
          },
          orderBy: [{ academicYear: { startDate: "desc" } }, { createdAt: "desc" }],
        },
      },
    });
    if (!student) {
      res.json(empty);
      return;
    }
    const requestedEnrollmentId = typeof req.query.enrollmentId === "string" ? req.query.enrollmentId : "";
    const requestedYear = typeof req.query.academicYearId === "string" ? req.query.academicYearId : "";
    const activeEnrollment = student.enrollments.find((row) => row.status === "ACTIVE") ?? null;
    const enrollment =
      (requestedEnrollmentId ? student.enrollments.find((row) => row.id === requestedEnrollmentId) : undefined)
      ?? (requestedYear
        ? (student.enrollments.find((row) => row.academicYearId === requestedYear && row.status === "ACTIVE")
          ?? student.enrollments.find((row) => row.id === requestedYear)
          ?? student.enrollments.find((row) => row.academicYearId === requestedYear))
        : undefined)
      ?? activeEnrollment
      ?? student.enrollments.find((row) => row.academicYear.isCurrent)
      ?? student.enrollments[0];
    if (!enrollment) {
      const rec = student.alumniRecords?.[0] ?? null;
      const isAlum = student.status === "ALUMNI" || Boolean(rec);
      res.json({
        ...empty,
        student: {
          name: `${student.firstName} ${student.fatherName} ${student.grandfatherName}`.replace(/\s+/g, " ").trim(),
          firstName: student.firstName,
          fatherName: student.fatherName,
          grandfatherName: student.grandfatherName,
          motherName: student.motherName ?? null,
          permanentId: student.secondaryPermanentId ?? student.permanentId,
          photoUrl: student.photoUrl,
          dateOfBirth: student.dateOfBirth,
          email: user.email,
          phone: student.phone ?? user.phone ?? null,
          nationalId: student.nationalId ?? null,
          gender: student.gender ?? null,
          status: isAlum ? "ALUMNI" : (student.status ?? "ACTIVE"),
          isAlumni: isAlum,
          alumniDetails: isAlum ? {
            graduatedAt: rec?.createdAt?.toISOString() ?? null,
            graduationYear: "",
            institutionName: student.organization?.name || "Ilays Academy",
            divisionName: rec?.fromLevel === "FORM_4" ? "High School" : "Primary School",
            divisionNameSomali: rec?.fromLevel === "FORM_4" ? "Dugsiga Sare" : "Dugsiga Dhexe / Hoose",
            branchName: "Main Campus",
            branchNameSomali: "Laanta Koowaad",
            schoolName: "",
            schoolCode: "",
            fullGraduationTitle: `${student.organization?.name || "Ilays Academy"} — ${rec?.fromLevel === "FORM_4" ? "High School" : "Primary School"}`,
            fullGraduationTitleSomali: `${student.organization?.name || "Ilays Academy"} — ${rec?.fromLevel === "FORM_4" ? "Dugsiga Sare" : "Dugsiga Dhexe"}`,
            level: rec?.fromLevel ? levelLabel(rec.fromLevel) : "Graduation",
            reason: rec?.reason ?? "Graduated",
          } : null,
          alumniMessage: isAlum ? `Hambalyo! Waxaad si guul leh waxbarashadaada kaga dhammaysatay ${student.organization?.name || "Ilays Academy"}. Waxaad hadda tahay Alumni (Qalin-jebiye) rasmi ah.` : null,
          rollNumber: null,
          initials: `${student.firstName[0] ?? ""}${student.grandfatherName[0] ?? student.fatherName[0] ?? ""}`.toUpperCase(),
          guardians: (student.guardians ?? []).map((g) => ({
            relationship: g.relationship,
            name: `${g.guardian.firstName} ${g.guardian.lastName}`.trim(),
            phone: g.guardian.phone,
            email: g.guardian.email,
          })),
        },
        externalAcademicRecords: (student.externalExamRecords ?? []).map((rec) => ({
          id: rec.id,
          originSchool: rec.originSchool ?? student.previousSchoolName ?? "Previous School",
          gradeOrClass: rec.gradeOrClass ?? student.previousClass ?? "",
          examYear: rec.examYear ?? student.leavingYear ?? "",
          term: rec.term ?? "TERM_1",
          subject: rec.subject,
          marksObtained: rec.marksObtained,
          maxMarks: rec.maxMarks ?? 100,
          isVerified: rec.isVerified,
        })),
      });
      return;
    }
    const names = new Map<string, string>();
    for (const row of enrollment.section.subjects) names.set(row.subjectId, row.subject.name);
    for (const row of enrollment.classGroup.subjects) names.set(row.subjectId, row.subject.name);
    const hasExplicit = enrollment.section.subjects.length > 0;
    const currentSectionSubjectIds = hasExplicit ? new Set(enrollment.section.subjects.map((row) => row.subjectId)) : null;
    const publishedMarks: PublishedMark[] = enrollment.results
      .filter((row) => !currentSectionSubjectIds || currentSectionSubjectIds.has(row.examSubject.subjectId))
      .map((row) => ({
        enrollmentId: enrollment.id,
        examSubjectId: row.examSubjectId,
        marks: row.isAbsent ? null : row.marks,
        isAbsent: row.isAbsent,
      }));
    const [assignments, examinations, promotionDecision] = await Promise.all([
      prisma.teacherAssignment.findMany({
        where: {
          schoolId: enrollment.schoolId,
          academicYearId: enrollment.academicYearId,
          sectionId: enrollment.sectionId,
        },
        include: { teacher: { include: { user: { select: { firstName: true, lastName: true } } } } },
      }),
      loadExaminations(prisma, [{
        id: enrollment.id,
        academicYearId: enrollment.academicYearId,
        classGroupId: enrollment.classGroupId,
        sectionId: enrollment.sectionId,
        sectionSubjectIds: enrollment.section.subjects.map((row) => row.subjectId),
      }], publishedMarks, names),
      prisma.promotionDecision.findUnique({ where: { enrollmentId: enrollment.id } }),
    ]);
    const isExternalTransferStudent = Boolean(
      student.previousSchoolName || (student.externalExamRecords?.length ?? 0) > 0,
    );
    const matchingExtForEnrollment = (student.externalExamRecords ?? []).filter(
      (rec) =>
        rec.enrollmentId === enrollment.id ||
        rec.academicYearId === enrollment.academicYearId ||
        (!rec.enrollmentId && !rec.academicYearId),
    );
    const rawExam = examinations.get(enrollment.id);
    const examination = rawExam
      ? applyExternalTerm1ToExamination(rawExam, matchingExtForEnrollment, isExternalTransferStudent)
      : undefined;
    const teachers = [...new Set(assignments.map((row) => `${row.teacher.user.firstName} ${row.teacher.user.lastName}`.trim()).filter(Boolean))];
    const terms = (["TERM_1", "TERM_2"] as const).map((term) => {
      const summary = term === "TERM_1" ? examination?.term1 : examination?.term2;
      const published = enrollment.results.filter(
        (row) =>
          (!currentSectionSubjectIds || currentSectionSubjectIds.has(row.examSubject.subjectId)) &&
          row.examSubject.exam.term === term &&
          row.examSubject.exam.academicYearId === enrollment.academicYearId
      );
      const publishedAt = published.reduce<Date | null>((latest, row) => {
        if (!row.publishedAt) return latest;
        if (!latest || row.publishedAt > latest) return row.publishedAt;
        return latest;
      }, null);
      return {
        term,
        label: summary?.label ?? (term === "TERM_1" ? "Term 1" : "Term 2"),
        examConfigured: (summary?.subjectCount ?? 0) > 0,
        published: (summary?.publishedCount ?? 0) > 0,
        publishedAt: publishedAt ? publishedAt.toISOString() : null,
        examLabel: summary?.source === "EXTERNAL"
          ? `Previous School · ${summary.originSchool ?? student.previousSchoolName ?? "External"}`
          : (summary?.subjectCount ?? 0) > 0 ? "Term exam" : null,
        source: summary?.source ?? "SCHOOL",
        originSchool: summary?.originSchool ?? null,
        gradeOrClass: summary?.gradeOrClass ?? null,
        notProvided: Boolean(summary?.notProvided),
        average: summary?.average ?? null,
        status: summary?.status ?? "unavailable",
        subjectCount: summary?.subjectCount ?? 0,
        publishedCount: summary?.publishedCount ?? 0,
        pendingCount: summary?.pendingCount ?? 0,
        obtained: summary?.obtained ?? 0,
        possible: summary?.possible ?? 0,
        subjects: (summary?.subjects ?? []).map((row) => ({
          subject: row.name,
          maxMarks: row.maxMarks,
          marks: row.marks,
          isAbsent: row.absent,
          pending: row.pending,
          percentage: row.percentage,
        })),
      };
    });
    const overall = examination?.overall;
    const latestTransfer = student.externalTransfers?.[0] ?? null;
    const latestAlumniRecord = student.alumniRecords?.[0] ?? null;
    const isAlumni =
      student.status === "ALUMNI" ||
      Boolean(latestAlumniRecord) ||
      enrollment?.status === "ALUMNI" ||
      student.enrollments.some((e) => e.status === "ALUMNI");

    let alumniSchool: { name: string; code: string; type: string; organization?: { name: string } | null } | null = null;
    let alumniYearName: string | null = null;
    if (latestAlumniRecord) {
      const [recSchool, recYear] = await Promise.all([
        prisma.school.findUnique({
          where: { id: latestAlumniRecord.schoolId },
          select: { name: true, code: true, type: true, organization: { select: { name: true } } },
        }),
        prisma.academicYear.findUnique({ where: { id: latestAlumniRecord.academicYearId }, select: { name: true } }),
      ]);
      alumniSchool = recSchool;
      alumniYearName = recYear?.name ?? null;
    }

    const institutionName =
      alumniSchool?.organization?.name ||
      student.organization?.name ||
      enrollment?.school?.organization?.name ||
      "Ilays Academy";

    const graduationLevel = latestAlumniRecord?.fromLevel || enrollment?.classGroup?.level;
    const isHighSchool =
      graduationLevel === "FORM_4" ||
      (typeof graduationLevel === "string" && graduationLevel.startsWith("FORM")) ||
      alumniSchool?.type === "SECONDARY_ONLY" ||
      enrollment?.school?.type === "SECONDARY_ONLY";

    const divisionName = isHighSchool ? "High School" : "Primary School";
    const divisionNameSomali = isHighSchool ? "Dugsiga Sare" : "Dugsiga Dhexe / Hoose";
    const rawSchoolName = (alumniSchool?.name ?? enrollment?.school?.name ?? "").trim();
    const branchInfo = formatApiBranch(rawSchoolName, institutionName);
    const branchName = branchInfo.branchName;
    const branchNameSomali = branchInfo.branchNameSomali;

    const alumniDetails = isAlumni
      ? {
        graduatedAt: latestAlumniRecord?.createdAt ? latestAlumniRecord.createdAt.toISOString() : null,
        graduationYear: alumniYearName ?? enrollment?.academicYear?.name ?? "",
        institutionName,
        divisionName,
        divisionNameSomali,
        branchName,
        branchNameSomali,
        schoolName: rawSchoolName,
        schoolCode: alumniSchool?.code ?? enrollment?.school?.code ?? "",
        fullGraduationTitle: `${institutionName} — ${divisionName} (${branchName})`,
        fullGraduationTitleSomali: `${institutionName} — ${divisionNameSomali} (${branchNameSomali})`,
        level: graduationLevel ? levelLabel(graduationLevel) : (isHighSchool ? "Form 4" : "Class 8"),
        reason: latestAlumniRecord?.reason ?? (isHighSchool ? "Form 4 completion" : "Class 8 completion"),
      }
      : null;
    const alumniMessage = isAlumni
      ? `Hambalyo! Waxaad si guul leh waxbarashadaada kaga dhammaysatay ${institutionName} — ${divisionNameSomali} (${branchNameSomali}). Waxaad hadda tahay Alumni (Qalin-jebiye) rasmi ah. Dhammaan diiwaannadaadii hore ee waxbarashada, buundooyinkaaga, imtixaanaadka iyo natiijooyinkaaga halkan ayey si ammaan ah kuugu xafidan yihiin.`
      : null;

    const hasActiveEnrollment = Boolean(activeEnrollment);
    const hasHistoricalTransfer =
      student.enrollments.some((e) => e.status === "TRANSFERRED") || Boolean(latestTransfer);
    const isTransferred = !hasActiveEnrollment && (student.status === "WITHDRAWN" || hasHistoricalTransfer);
    const isReenrolled = hasActiveEnrollment && student.status === "ACTIVE" && hasHistoricalTransfer;
    const reenrollmentMessage = isReenrolled
      ? "Your re-enrollment has been approved. You can now access your current academic information and previous academic records."
      : null;

    const yearIdCounts = new Map<string, number>();
    for (const row of student.enrollments) {
      yearIdCounts.set(row.academicYearId, (yearIdCounts.get(row.academicYearId) ?? 0) + 1);
    }

    const contactEnrollment =
      activeEnrollment ??
      (!isTransferred && isAlumni ? student.enrollments.find((row) => row.status === "ALUMNI") : undefined) ??
      null;

    res.json({
      student: {
        name: `${student.firstName} ${student.fatherName} ${student.grandfatherName}`.replace(/\s+/g, " ").trim(),
        firstName: student.firstName,
        fatherName: student.fatherName,
        grandfatherName: student.grandfatherName,
        motherName: student.motherName ?? null,
        permanentId: student.secondaryPermanentId ?? student.permanentId,
        photoUrl: student.photoUrl,
        dateOfBirth: student.dateOfBirth,
        email: user.email,
        phone: student.phone ?? user.phone ?? null,
        nationalId: student.nationalId ?? null,
        gender: student.gender ?? null,
        status: isTransferred ? "TRANSFERRED" : isAlumni ? "ALUMNI" : (student.status ?? "ACTIVE"),
        isTransferred,
        isReenrolled,
        reenrollmentMessage,
        isAlumni,
        alumniDetails,
        alumniMessage,
        transferDetails: latestTransfer
          ? {
            destinationSchool: latestTransfer.destinationSchoolName ?? null,
            certificateNumber: latestTransfer.certificateNumber,
            transferredAt: latestTransfer.confirmedAt,
            reason: latestTransfer.reason,
          }
          : null,
        rollNumber: enrollment.rollNumber,
        initials: `${student.firstName[0] ?? ""}${student.grandfatherName[0] ?? student.fatherName[0] ?? ""}`.toUpperCase(),
        guardians: (student.guardians ?? []).map((g) => ({
          relationship: g.relationship,
          name: `${g.guardian.firstName} ${g.guardian.lastName}`.trim(),
          phone: g.guardian.phone,
          email: g.guardian.email,
        })),
      },
      years: student.enrollments.map((row) => {
        const hasMultipleSameYear = (yearIdCounts.get(row.academicYearId) ?? 0) > 1;
        return {
          id: hasMultipleSameYear ? row.id : row.academicYearId,
          academicYearId: row.academicYearId,
          enrollmentId: row.id,
          name: hasMultipleSameYear
            ? `${row.academicYear.name} (${row.school.name} · ${row.status === "ACTIVE" ? "Current" : "Previous"})`
            : row.academicYear.name,
          school: row.school.name,
          status: row.status,
          isCurrent: row.status === "ACTIVE" || (row.academicYear.isCurrent && !hasActiveEnrollment),
        };
      }),
      year: {
        id: (yearIdCounts.get(enrollment.academicYearId) ?? 0) > 1 ? enrollment.id : enrollment.academicYearId,
        academicYearId: enrollment.academicYearId,
        enrollmentId: enrollment.id,
        name: enrollment.academicYear.name,
        isCurrent: enrollment.status === "ACTIVE" || (enrollment.academicYear.isCurrent && !hasActiveEnrollment),
        school: enrollment.school.name,
        level: levelLabel(enrollment.classGroup.level),
        section: enrollment.section.name,
        status: enrollmentStatusLabel[enrollment.status] ?? enrollment.status,
        teachers,
      },
      terms,
      externalAcademicRecords: (student.externalExamRecords ?? []).map((rec) => ({
        id: rec.id,
        originSchool: rec.originSchool ?? student.previousSchoolName ?? "Previous School",
        gradeOrClass: rec.gradeOrClass ?? student.previousClass ?? "",
        examYear: rec.examYear ?? student.leavingYear ?? "",
        term: rec.term ?? "TERM_1",
        subject: rec.subject,
        marksObtained: rec.marksObtained,
        maxMarks: rec.maxMarks ?? 100,
        isVerified: rec.isVerified,
      })),
      currentBranchContact: contactEnrollment ? serializeBranchContact(contactEnrollment.school) : null,
      yearAverage: overall?.average ?? null,
      yearStatus: overall?.status ?? "unavailable",
      evaluationBasis: overall?.evaluationBasis ?? "FULL_YEAR",
      promotionDecision: promotionDecision
        ? {
            outcome: promotionDecision.outcome,
            isSpecialDecision: promotionDecision.isSpecialDecision,
            evaluationBasis: promotionDecision.evaluationBasis ?? "FULL_YEAR",
            decisionReason: promotionDecision.decisionReason,
            authorizedByName: promotionDecision.authorizedByName,
            decidedAt: promotionDecision.decidedAt,
          }
        : null,
      yearObtained: overall?.obtained ?? 0,
      yearPossible: overall?.possible ?? 0,
      yearSubjectCount: overall?.subjectCount ?? 0,
      yearPublishedCount: overall?.publishedCount ?? 0,
      yearPendingCount: overall?.pendingCount ?? 0,
    });
  } catch (error) {
    next(error);
  }
});

resultsRouter.get("/result-sheets", requireAuth, requireRole("SCHOOL_ADMIN"), async (req, res, next) => {
  try {
    const school = await schoolOfAdmin(req.authUser!.id);
    const sectionId = String(req.query.sectionId ?? "");
    const subjectId = String(req.query.subjectId ?? "");
    const examId = String(req.query.examId ?? "");
    const section = await prisma.section.findFirst({ where: { id: sectionId, classGroup: { schoolId: school.id } } });
    if (!section) throw new HttpError(404, "Section was not found.");
    const examSubject = await prisma.examSubject.findFirst({
      where: { examId, subjectId, classGroupId: section.classGroupId, status: { not: "REMOVED" }, exam: { schoolId: school.id } },
    });
    if (!examSubject) {
      res.json([]);
      return;
    }
    const rows = await prisma.subjectResult.findMany({
      where: {
        examSubjectId: examSubject.id,
        enrollment: {
          sectionId,
          status: { not: "TRANSFERRED" },
        },
      },
      include: { enrollment: { include: { student: true } } },
      orderBy: { enrollment: { rollNumber: "asc" } },
    });
    res.json(rows.map((row) => ({
      id: row.id,
      student: `${row.enrollment.student.firstName} ${row.enrollment.student.fatherName}`,
      rollNumber: row.enrollment.rollNumber,
      marks: row.marks,
      isAbsent: row.isAbsent,
      comment: row.comment,
      state: row.state,
      rejectReason: row.rejectReason,
    })));
  } catch (error) {
    next(error);
  }
});

resultsRouter.post("/result-sheets/:id/publish", requireAuth, requireRole("SCHOOL_ADMIN"), async (req, res, next) => {
  try {
    if (String(req.params.id) === "publish") {
      next("route");
      return;
    }
    const school = await schoolOfAdmin(req.authUser!.id);
    const row = await ownedResult(school.id, String(req.params.id));
    if (row.state !== "VERIFIED") throw new HttpError(400, "Approve the mark before publishing it.");
    const examSubject = await prisma.examSubject.findUnique({ where: { id: row.examSubjectId } });
    if (!examSubject || !markIsValid(row, examSubject)) throw new HttpError(400, "This mark is incomplete and cannot be published.");
    await prisma.subjectResult.update({
      where: { id: row.id, state: "VERIFIED" },
      data: { state: "PUBLISHED", publishedByUserId: req.authUser!.id, publishedAt: new Date() },
    });
    res.json({ ok: true });
  } catch (error) {
    next(error);
  }
});

resultsRouter.post("/exam-subjects/:id/publish", requireAuth, requireRole("SCHOOL_ADMIN"), async (req, res, next) => {
  try {
    const school = await schoolOfAdmin(req.authUser!.id);
    const examSubject = await prisma.examSubject.findFirst({
      where: { id: String(req.params.id), exam: { schoolId: school.id } },
    });
    if (!examSubject) throw new HttpError(404, "Exam subject was not found.");
    const ready = await prisma.subjectResult.findMany({
      where: { examSubjectId: examSubject.id, state: "VERIFIED" },
    });
    const validIds = ready.filter((row) => markIsValid(row, examSubject)).map((row) => row.id);
    const updated = validIds.length
      ? await prisma.subjectResult.updateMany({
        where: { id: { in: validIds }, state: "VERIFIED" },
        data: { state: "PUBLISHED", publishedByUserId: req.authUser!.id, publishedAt: new Date() },
      })
      : { count: 0 };
    res.json({ published: updated.count });
  } catch (error) {
    next(error);
  }
});

resultsRouter.post("/result-sheets/:id/verify", requireAuth, requireRole("SCHOOL_ADMIN"), async (req, res, next) => {
  try {
    const school = await schoolOfAdmin(req.authUser!.id);
    const row = await ownedResult(school.id, String(req.params.id));
    if (row.state !== "SUBMITTED") throw new HttpError(400, "Only a submitted mark can be approved.");
    const examSubject = await prisma.examSubject.findUnique({ where: { id: row.examSubjectId } });
    if (!examSubject || !markIsValid(row, examSubject)) throw new HttpError(400, "This mark is incomplete and cannot be approved.");
    await prisma.subjectResult.update({
      where: { id: row.id, state: "SUBMITTED" },
      data: { state: "VERIFIED", reviewedByUserId: req.authUser!.id, reviewedAt: new Date(), editAllowed: false },
    });
    await writeAudit({
      schoolId: school.id,
      actorUserId: req.authUser!.id,
      action: "MARKS_APPROVE",
      entityType: "SubjectResult",
      entityId: row.id,
      summary: "Approved one submitted mark.",
    });
    res.json({ ok: true });
  } catch (error) {
    next(error);
  }
});

resultsRouter.post("/result-sheets/:id/reject", requireAuth, requireRole("SCHOOL_ADMIN"), async (req, res, next) => {
  try {
    const reason = z.object({ reason: z.string().trim().min(3) }).safeParse(req.body);
    if (!reason.success) throw new HttpError(400, "A reason is required.");
    const school = await schoolOfAdmin(req.authUser!.id);
    const row = await ownedResult(school.id, String(req.params.id));
    if (row.state !== "SUBMITTED") throw new HttpError(400, "Only a submitted mark can be rejected.");
    await prisma.$transaction(async (tx) => {
      await tx.subjectResult.update({
        where: { id: row.id },
        data: {
          state: "REJECTED",
          rejectReason: reason.data.reason,
          editAllowed: true,
          reviewedByUserId: req.authUser!.id,
          reviewedAt: new Date(),
        },
      });
      await tx.announcement.create({
        data: {
          schoolId: school.id,
          title: "Marks returned for correction",
          body: `A submitted mark was returned. Reason: ${reason.data.reason}`,
          audience: "TEACHERS",
          status: "PUBLISHED",
          publishAt: new Date(),
          createdByUserId: req.authUser!.id,
        },
      });
    });
    await writeAudit({
      schoolId: school.id,
      actorUserId: req.authUser!.id,
      action: "MARKS_RETURN",
      entityType: "SubjectResult",
      entityId: row.id,
      summary: `Returned a mark for correction: ${reason.data.reason}`,
    });
    res.json({ ok: true });
  } catch (error) {
    next(error);
  }
});

resultsRouter.post("/result-sheets/:id/allow-edit", requireAuth, requireRole("SCHOOL_ADMIN"), async (req, res, next) => {
  try {
    const school = await schoolOfAdmin(req.authUser!.id);
    const row = await ownedResult(school.id, String(req.params.id));
    if (row.state !== "REJECTED" && row.state !== "PUBLISHED") {
      throw new HttpError(400, "Editing is allowed after a rejection.");
    }
    await prisma.subjectResult.update({ where: { id: row.id }, data: { editAllowed: true } });
    res.json({ ok: true });
  } catch (error) {
    next(error);
  }
});

resultsRouter.post("/result-sheets/publish", requireAuth, requireRole("SCHOOL_ADMIN"), async (req, res, next) => {
  try {
    const school = await schoolOfAdmin(req.authUser!.id);
    const body = z.object({ sectionId: z.string(), subjectId: z.string(), examId: z.string() }).safeParse(req.body);
    if (!body.success) throw new HttpError(400, "Choose a section, subject, and exam.");
    const examSubject = await prisma.examSubject.findFirst({
      where: { examId: body.data.examId, subjectId: body.data.subjectId, exam: { schoolId: school.id } },
    });
    if (!examSubject) throw new HttpError(404, "Exam subject was not found.");
    const ready = await prisma.subjectResult.findMany({
      where: { examSubjectId: examSubject.id, enrollment: { sectionId: body.data.sectionId, status: "ACTIVE" }, state: "VERIFIED" },
    });
    const validIds = ready.filter((row) => markIsValid(row, examSubject)).map((row) => row.id);
    const updated = validIds.length
      ? await prisma.subjectResult.updateMany({
        where: { id: { in: validIds }, state: "VERIFIED" },
        data: { state: "PUBLISHED", publishedByUserId: req.authUser!.id, publishedAt: new Date() },
      })
      : { count: 0 };
    res.json({ published: updated.count });
  } catch (error) {
    next(error);
  }
});

resultsRouter.get("/my-assignments", requireAuth, requireRole("TEACHER"), async (req, res, next) => {
  try {
    const account = await prisma.user.findUnique({ where: { id: req.authUser!.id }, include: { school: true } });
    const school = account?.school;
    if (!account?.schoolId || !school || !school.isActive) throw new HttpError(403, "You are not allowed to access this record.");
    const schoolName = school.name;
    const teacher = await prisma.teacher.findFirst({
      where: { userId: req.authUser!.id, isActive: true },
      include: { assignments: { where: { schoolId: account.schoolId } } },
    });
    if (!teacher) throw new HttpError(403, "You are not allowed to access this record.");
    const sections = await prisma.section.findMany({
      where: { id: { in: teacher.assignments.map((item) => item.sectionId) }, classGroup: { schoolId: account.schoolId } },
      include: { classGroup: { include: { academicYear: true } } },
    });
    const subjects = await prisma.subject.findMany({
      where: { id: { in: teacher.assignments.map((item) => item.subjectId) } },
    });
    const examSections = await prisma.examSection.findMany({
      where: { sectionId: { in: sections.map((section) => section.id) }, exam: { schoolId: account.schoolId } },
      include: { exam: { include: { subjects: { where: { status: { not: "REMOVED" } } } } } },
    });
    const sectionSubjects = await prisma.sectionSubject.findMany({
      where: { sectionId: { in: sections.map((section) => section.id) } },
      select: { sectionId: true, subjectId: true, termsScope: true },
    });
    res.json(
      teacher.assignments.flatMap((item) => {
        const section = sections.find((row) => row.id === item.sectionId);
        const subject = subjects.find((row) => row.id === item.subjectId);
        const ss = sectionSubjects.find((row) => row.sectionId === item.sectionId && row.subjectId === item.subjectId);
        if (!section || !subject || !ss) return [];
        return examSections.flatMap((examSection) => {
          if (examSection.sectionId !== item.sectionId) return [];
          if (ss.termsScope === "TERM_1_ONLY" && examSection.exam.term === "TERM_2") return [];
          if (ss.termsScope === "TERM_2_ONLY" && examSection.exam.term === "TERM_1") return [];
          const onExam = examSection.exam.subjects.some((row) => row.classGroupId === section.classGroupId && row.subjectId === item.subjectId && row.status !== "REMOVED");
          if (!onExam) return [];
          const termName = examSection.exam.term === "TERM_2" ? "Term 2" : "Term 1";
          return [{
            sectionId: item.sectionId,
            subjectId: item.subjectId,
            term: examSection.exam.term,
            schoolName,
            label: `${section.classGroup.academicYear.name} · ${termName} · ${levelLabel(section.classGroup.level)} · Section ${section.name} · ${subject.name}`,
          }];
        });
      }),
    );
  } catch (error) {
    next(error);
  }
});

resultsRouter.get("/my-marks", requireAuth, requireRole("TEACHER"), async (req, res, next) => {
  try {
    const sheet = await teacherSheet(req.authUser!.id, String(req.query.sectionId ?? ""), String(req.query.subjectId ?? ""), String(req.query.term ?? ""));
    const enrollments = await prisma.enrollment.findMany({
      where: { sectionId: sheet.sectionId, status: "ACTIVE" },
      include: { student: true },
      orderBy: { rollNumber: "asc" },
    });
    for (const enrollment of enrollments) {
      await prisma.subjectResult.upsert({
        where: { enrollmentId_examSubjectId: { enrollmentId: enrollment.id, examSubjectId: sheet.examSubject.id } },
        update: {},
        create: { enrollmentId: enrollment.id, examSubjectId: sheet.examSubject.id },
      });
    }
    const rows = await prisma.subjectResult.findMany({
      where: {
        examSubjectId: sheet.examSubject.id,
        enrollment: {
          sectionId: sheet.sectionId,
          status: "ACTIVE",
        },
      },
      include: { enrollment: { include: { student: true } } },
      orderBy: { enrollment: { rollNumber: "asc" } },
    });
    res.json({
      examSubjectId: sheet.examSubject.id,
      maxMarks: sheet.examSubject.maxMarks,
      minMarks: sheet.examSubject.minMarks,
      rows: rows.map((row) => ({
        enrollmentId: row.enrollmentId,
        student: `${row.enrollment.student.firstName} ${row.enrollment.student.fatherName}`,
        permanentId: row.enrollment.student.permanentId,
        rollNumber: row.enrollment.rollNumber,
        marks: row.marks,
        isAbsent: row.isAbsent,
        comment: row.comment ?? "",
        state: row.state,
        rejectReason: row.rejectReason,
        canEdit: row.state === "DRAFT" || (row.state === "REJECTED" && row.editAllowed),
      })),
    });
  } catch (error) {
    next(error);
  }
});

resultsRouter.put("/my-marks", requireAuth, requireRole("TEACHER"), async (req, res, next) => {
  try {
    const body = saveSchema.safeParse(req.body);
    if (!body.success) throw new HttpError(400, "Marks could not be saved.");
    const examSubject = await prisma.examSubject.findUnique({ where: { id: body.data.examSubjectId }, include: { exam: true } });
    if (!examSubject || examSubject.status === "REMOVED") throw new HttpError(404, "Exam subject was not found or has been removed.");
    const sheet = await teacherSheet(req.authUser!.id, String(req.query.sectionId ?? ""), examSubject.subjectId, examSubject.exam.term);
    for (const row of body.data.rows) {
      const current = await prisma.subjectResult.findUnique({
        where: { enrollmentId_examSubjectId: { enrollmentId: row.enrollmentId, examSubjectId: examSubject.id } },
      });
      if (!current) continue;
      const enrollment = await prisma.enrollment.findFirst({
        where: { id: row.enrollmentId, sectionId: sheet.sectionId, status: "ACTIVE", schoolId: sheet.schoolId },
      });
      if (!enrollment) continue;
      const editable = current.state === "DRAFT" || (current.state === "REJECTED" && current.editAllowed);
      if (!editable) continue;
      const maxAllowed = Math.min(100, examSubject.maxMarks);
      if (!row.isAbsent && row.marks !== null && (row.marks < 0 || row.marks > maxAllowed)) {
        throw new HttpError(400, `Marks must be from 0 to ${maxAllowed}.`);
      }
      await prisma.subjectResult.update({
        where: { id: current.id },
        data: {
          marks: row.isAbsent ? null : row.marks,
          isAbsent: row.isAbsent,
          comment: row.comment ?? null,
        },
      });
    }
    res.json({ ok: true });
  } catch (error) {
    next(error);
  }
});

resultsRouter.post("/my-marks/submit", requireAuth, requireRole("TEACHER"), async (req, res, next) => {
  try {
    const examSubjectId = z.object({ examSubjectId: z.string() }).safeParse(req.body);
    if (!examSubjectId.success) throw new HttpError(400, "Choose the mark sheet first.");
    const examSubject = await prisma.examSubject.findUnique({ where: { id: examSubjectId.data.examSubjectId }, include: { exam: true } });
    if (!examSubject || examSubject.status === "REMOVED") throw new HttpError(404, "Exam subject was not found or has been removed.");
    const sheet = await teacherSheet(req.authUser!.id, String(req.query.sectionId ?? ""), examSubject.subjectId, examSubject.exam.term);
    if (sheet.examSubject.id !== examSubject.id || examSubject.exam.schoolId !== sheet.schoolId) {
      throw new HttpError(403, "You are not allowed to access this record.");
    }
    const enrollments = await prisma.enrollment.findMany({
      where: { sectionId: sheet.sectionId, schoolId: sheet.schoolId, status: "ACTIVE" },
      select: { id: true },
    });
    const rows = await prisma.subjectResult.findMany({
      where: { examSubjectId: examSubject.id, enrollmentId: { in: enrollments.map((item) => item.id) } },
    });
    const byStudent = new Map(rows.map((row) => [row.enrollmentId, row]));
    const incomplete = enrollments.some((enrollment) => {
      const row = byStudent.get(enrollment.id);
      if (!row) return true;
      if (row.state === "SUBMITTED" || row.state === "VERIFIED" || row.state === "PUBLISHED") return false;
      return !markIsValid(row, examSubject);
    });
    if (!enrollments.length || incomplete) throw new HttpError(400, "Every student needs a mark, or an absence with a comment, before you submit.");
    await prisma.subjectResult.updateMany({
      where: {
        examSubjectId: examSubject.id,
        enrollment: { sectionId: sheet.sectionId },
        OR: [{ state: "DRAFT" }, { state: "REJECTED", editAllowed: true }],
      },
      data: { state: "SUBMITTED", editAllowed: false, submittedAt: new Date() },
    });
    res.json({ ok: true });
  } catch (error) {
    next(error);
  }
});

function subjectBoardStatus(states: string[]) {
  const submitted = states.filter((state) => ["SUBMITTED", "VERIFIED", "PUBLISHED", "REJECTED"].includes(state));
  if (!submitted.length) return "NOT_SUBMITTED";
  if (submitted.length < states.length) return "IN_PROGRESS";
  if (states.includes("SUBMITTED")) return "AWAITING";
  if (states.includes("REJECTED")) return "RETURNED";
  if (states.includes("VERIFIED")) return "APPROVED";
  return "PUBLISHED";
}

function sectionBoardStatus(statuses: string[]) {
  if (!statuses.length || statuses.every((status) => status === "NOT_SUBMITTED")) return "NOT_SUBMITTED";
  if (statuses.some((status) => status === "NOT_SUBMITTED" || status === "IN_PROGRESS")) return "IN_PROGRESS";
  if (statuses.includes("AWAITING")) return "AWAITING";
  if (statuses.includes("RETURNED")) return "RETURNED";
  if (statuses.includes("APPROVED")) return "APPROVED";
  return "PUBLISHED";
}

function markIsValid(row: { marks: number | null; isAbsent: boolean; comment: string | null }, bounds: { minMarks: number; maxMarks: number }) {
  if (row.isAbsent) return true;
  return row.marks !== null && row.marks >= 0 && row.marks <= bounds.maxMarks;
}

function markIssue(row: { marks: number | null; isAbsent: boolean; comment: string | null; state: string } | undefined, minMarks: number, maxMarks: number) {
  if (!row || row.state === "WAITING") return "Missing mark";
  if (row.state === "PUBLISHED" || row.state === "VERIFIED") return markIsValid(row, { minMarks, maxMarks }) ? null : "Approved mark is incomplete";
  if (row.isAbsent) return null;
  if (!row.isAbsent && row.marks === null) return "Mark is missing";
  if (!row.isAbsent && row.marks !== null && (row.marks < 0 || row.marks > maxMarks)) return `Mark must be from 0 to ${maxMarks}`;
  return null;
}

function teacherName(rows: Array<{ sectionId: string; subjectId: string; teacher: { user: { firstName: string; lastName: string } } }>, sectionIds: string[], subjectId: string) {
  const match = rows.find((row) => row.subjectId === subjectId && sectionIds.includes(row.sectionId));
  return match ? `${match.teacher.user.firstName} ${match.teacher.user.lastName}` : null;
}

async function ownedExam(schoolId: string, examId: string) {
  const exam = await prisma.exam.findFirst({
    where: { id: examId, schoolId },
    include: { sections: true },
  });
  if (!exam) throw new HttpError(404, "Exam was not found.");
  return exam;
}

async function publicationScope(examId: string) {
  const exam = await prisma.exam.findUnique({
    where: { id: examId },
    include: {
      sections: true,
      classes: true,
      subjects: true,
    },
  });
  if (!exam) throw new HttpError(404, "Exam was not found.");
  const year = await prisma.academicYear.findUnique({ where: { id: exam.academicYearId } });
  const selected = new Set(exam.sections.map((row) => row.sectionId));
  const rows = await prisma.subjectResult.findMany({
    where: { examSubject: { examId }, enrollment: { sectionId: { in: [...selected] }, status: { in: ["ACTIVE", "PROMOTED", "RETAINED", "ALUMNI"] } } },
    include: { examSubject: true, enrollment: true },
  });
  const ready = rows.filter((row) => row.state === "VERIFIED" && markIsValid(row, row.examSubject));
  const awaiting = rows.filter((row) => row.state === "SUBMITTED").length;
  const term = exam.term === "TERM_2" ? "Term 2" : "Term 1";
  return {
    year: year?.name ?? "",
    term,
    exam: `${year?.name ?? "Exam"} · ${term}`,
    classes: new Set(ready.map((row) => row.enrollment.classGroupId)).size,
    subjects: new Set(ready.map((row) => row.examSubjectId)).size,
    studentResults: ready.length,
    ready: ready.length,
    awaiting,
    examClasses: exam.classes.length,
    examSubjects: exam.subjects.length,
  };
}

async function publishApprovedMarks(schoolId: string, examId: string, actorUserId: string) {
  const exam = await ownedExam(schoolId, examId);
  const selected = new Set(exam.sections.map((row) => row.sectionId));
  const rows = await prisma.subjectResult.findMany({
    where: {
      state: "VERIFIED",
      examSubject: { examId: exam.id, exam: { schoolId } },
      enrollment: { sectionId: { in: [...selected] }, status: { in: ["ACTIVE", "PROMOTED", "RETAINED", "ALUMNI"] }, schoolId },
    },
    include: { examSubject: true, enrollment: true },
  });
  const ready = rows.filter((row) => markIsValid(row, row.examSubject));
  const publishedAt = new Date();
  const scopeBefore = await publicationScope(exam.id);
  const published = await prisma.$transaction(async (tx) => {
    if (!ready.length) return 0;
    const updated = await tx.subjectResult.updateMany({
      where: { id: { in: ready.map((row) => row.id) }, state: "VERIFIED" },
      data: { state: "PUBLISHED", publishedByUserId: actorUserId, publishedAt },
    });
    if (!updated.count) return 0;
    const classCount = new Set(ready.map((row) => row.enrollment.classGroupId)).size;
    const subjectCount = new Set(ready.map((row) => row.examSubjectId)).size;
    await tx.resultPublication.create({
      data: {
        examId: exam.id,
        schoolId,
        publishedByUserId: actorUserId,
        publishedCount: updated.count,
        classCount,
        subjectCount,
      },
    });
    const body = `<p><strong>${scopeBefore.year} · ${scopeBefore.term}</strong></p><hr/><p>${updated.count} approved exam result${updated.count === 1 ? "" : "s"} have been published and are now visible in your Results portal.</p>`;
    await tx.announcement.createMany({
      data: (["PARENTS", "STUDENTS"] as const).map((audience) => ({
        schoolId,
        title: "Exam results published",
        body,
        audience,
        status: "PUBLISHED" as const,
        publishAt: publishedAt,
        createdByUserId: actorUserId,
      })),
    });
    return updated.count;
  });
  if (published) {
    await writeAudit({
      schoolId,
      actorUserId,
      action: "MARKS_PUBLISH",
      entityType: "Exam",
      entityId: exam.id,
      summary: `Published ${published} approved mark${published === 1 ? "" : "s"} for ${scopeBefore.year} ${scopeBefore.term}. ${scopeBefore.awaiting} submission${scopeBefore.awaiting === 1 ? "" : "s"} still await approval.`,
    });
  }
  return {
    ...scopeBefore,
    published,
    classes: published ? new Set(ready.map((row) => row.enrollment.classGroupId)).size : 0,
    subjects: published ? new Set(ready.map((row) => row.examSubjectId)).size : 0,
    studentResults: published,
    publishedAt: published ? publishedAt.toISOString() : null,
    awaiting: scopeBefore.awaiting,
  };
}

async function ownedResult(schoolId: string, resultId: string) {
  const row = await prisma.subjectResult.findFirst({
    where: { id: resultId, examSubject: { exam: { schoolId } } },
  });
  if (!row) throw new HttpError(404, "Mark was not found.");
  return row;
}

async function teacherSheet(userId: string, sectionId: string, subjectId: string, term: string) {
  if (term !== "TERM_1" && term !== "TERM_2") throw new HttpError(400, "Choose Term 1 or Term 2.");
  const teacher = await prisma.teacher.findFirst({
    where: { userId, isActive: true, assignments: { some: { sectionId, subjectId } } },
    include: { assignments: { where: { sectionId, subjectId } } },
  });
  if (!teacher) throw new HttpError(403, "You are not allowed to access this record.");
  const section = await prisma.section.findUnique({ where: { id: sectionId }, include: { classGroup: true } });
  if (!section) throw new HttpError(404, "Section was not found.");
  const assignment = teacher.assignments.find((item) => item.schoolId === section.classGroup.schoolId && item.academicYearId === section.classGroup.academicYearId);
  if (!assignment) throw new HttpError(403, "You are not allowed to access this record.");
  const examSubject = await prisma.examSubject.findFirst({
    where: {
      classGroupId: section.classGroupId,
      subjectId,
      status: { not: "REMOVED" },
      exam: { term, academicYearId: section.classGroup.academicYearId, schoolId: assignment.schoolId },
    },
  });
  if (!examSubject) throw new HttpError(404, "The exam for this subject is not ready.");
  const included = await prisma.examSection.findFirst({ where: { examId: examSubject.examId, sectionId } });
  if (!included) throw new HttpError(404, "This section is not part of the exam.");
  return { sectionId, schoolId: assignment.schoolId, examSubject };
}
