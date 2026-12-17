import { Prisma } from "@prisma/client";
import { Router } from "express";
import { z } from "zod";
import { writeAudit } from "../lib/audit.js";
import { feeTypeToRevenueCode, methodToAssetAccountCode, postJournalEntry } from "../lib/ledger.js";
import { levelLabel } from "../lib/levels.js";
import { prisma } from "../lib/prisma.js";
import { getLinkedEmployeeId } from "../middleware/assignmentAuth.js";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { HttpError } from "../middleware/error.js";

export const feesExtendedRouter = Router();

async function nextSeq(tx: Prisma.TransactionClient, key: string) {
  const rows = await tx.$queryRaw<Array<{ value: number }>>`
    INSERT INTO "IdSequence" ("id", "value") VALUES (${key}, 1)
    ON CONFLICT ("id") DO UPDATE SET "value" = "IdSequence"."value" + 1
    RETURNING "value"
  `;
  return rows[0].value;
}

export async function resolveBranchAndScope(userId: string) {
  const user = await prisma.user.findUnique({ where: { id: userId }, include: { school: true } });
  if (!user) throw new HttpError(401, "Unauthorized");

  let isCentralAccountant = false;
  let accountantOrgId: string | undefined;
  let assignedClassIds: string[] | null = null;
  let assignedSectionIds: string[] | null = null;

  if (user.role === "ACCOUNTANT") {
    const acct = await prisma.accountant.findFirst({
      where: { userId, status: "ACTIVE" },
      include: { branches: { where: { status: "ACTIVE" } } },
    });
    isCentralAccountant = !user.schoolId && (acct?.branches.length ?? 0) === 0;
    accountantOrgId = acct?.organizationId;
    if (!isCentralAccountant && user.schoolId) {
      const empId = acct?.employeeId || (await getLinkedEmployeeId(userId));
      if (empId) {
        const asgn = await prisma.employeeAssignment.findFirst({
          where: {
            employeeId: empId,
            schoolId: user.schoolId,
            responsibility: { in: ["ACCOUNTING", "FINANCE"] },
            status: "ACTIVE",
          },
        });
        if (asgn && !asgn.allClasses) {
          assignedClassIds = asgn.assignedClassIds.length ? asgn.assignedClassIds : [];
          assignedSectionIds = asgn.assignedSectionIds.length ? asgn.assignedSectionIds : [];
        }
      }
    }
  }

  const organizationId =
    user.school?.organizationId ??
    accountantOrgId ??
    (await prisma.organization.findFirst({ select: { id: true } }))?.id;
  if (!organizationId) throw new HttpError(400, "Organization context missing.");

  return {
    user,
    school: user.school,
    organizationId,
    isCentralAccountant,
    assignedClassIds,
    assignedSectionIds,
  };
}

// ---------------------------------------------------------------------------
// 1. Section-Based Examination Fee Setup (Term 1 & Term 2) + Event Publishing
// ---------------------------------------------------------------------------

export function resolveTermExamFee(
  term: string,
  structure: { term1ExamFeeCents: number; term2ExamFeeCents: number; examFee: number } | null | undefined,
  override: {
    term1ExamFeeCents: number | null;
    term1ExamExcluded: boolean;
    term2ExamFeeCents: number | null;
    term2ExamExcluded: boolean;
  } | null | undefined
): {
  mode: "INHERITED" | "CUSTOM" | "EXCLUDED";
  amountCents: number;
  classDefaultCents: number;
  sectionCustomCents: number | null;
} {
  const isTerm2 = term === "TERM_2";
  const classDefaultCents = isTerm2
    ? (structure?.term2ExamFeeCents ?? 0)
    : ((structure?.term1ExamFeeCents ?? 0) > 0 ? structure!.term1ExamFeeCents : (structure?.examFee ?? 0) * 100);

  if (override) {
    const excluded = isTerm2 ? override.term2ExamExcluded : override.term1ExamExcluded;
    const customCents = isTerm2 ? override.term2ExamFeeCents : override.term1ExamFeeCents;
    if (excluded) {
      return { mode: "EXCLUDED", amountCents: 0, classDefaultCents, sectionCustomCents: 0 };
    }
    if (customCents !== null && customCents !== undefined) {
      return { mode: "CUSTOM", amountCents: customCents, classDefaultCents, sectionCustomCents: customCents };
    }
  }
  return { mode: "INHERITED", amountCents: classDefaultCents, classDefaultCents, sectionCustomCents: null };
}

feesExtendedRouter.get(
  "/fees-setup/exam-sections",
  requireAuth,
  requireRole("SCHOOL_ADMIN", "ACCOUNTANT", "SUPER_ADMIN"),
  async (req, res, next) => {
    try {
      const ctx = await resolveBranchAndScope(req.authUser!.id);
      const academicYearId = String(req.query.academicYearId || "");
      const classGroupId = String(req.query.classGroupId || "");
      const requestedSchoolId = req.query.schoolId ? String(req.query.schoolId) : undefined;
      const schoolId = ctx.user.role === "SUPER_ADMIN" ? (requestedSchoolId || ctx.school?.id) : ctx.school?.id;

      if (!schoolId || !academicYearId || !classGroupId) {
        throw new HttpError(400, "academicYearId and classGroupId are required.");
      }

      const classGroup = await prisma.classGroup.findFirst({
        where: { id: classGroupId, schoolId, academicYearId },
        include: {
          academicYear: { select: { id: true, name: true } },
          sections: { orderBy: { name: "asc" } },
        },
      });
      if (!classGroup) throw new HttpError(404, "Class not found in authorized branch.");

      const [structure, overrides] = await Promise.all([
        prisma.classFeeStructure.findUnique({
          where: {
            schoolId_academicYearId_classGroupId: { schoolId, academicYearId, classGroupId },
          },
        }),
        prisma.sectionFeeOverride.findMany({
          where: { schoolId, academicYearId, classGroupId },
        }),
      ]);

      const overrideMap = new Map(overrides.map((o) => [o.sectionId, o]));

      res.json({
        readOnly: ctx.user.role !== "SCHOOL_ADMIN",
        classGroup: {
          id: classGroup.id,
          label: levelLabel(classGroup.level),
          academicYearId: classGroup.academicYear.id,
          academicYearName: classGroup.academicYear.name,
        },
        classDefaults: {
          term1ExamFeeCents: structure
            ? (structure.term1ExamFeeCents > 0 ? structure.term1ExamFeeCents : structure.examFee * 100)
            : 0,
          term2ExamFeeCents: structure?.term2ExamFeeCents ?? 0,
        },
        sections: classGroup.sections.map((sec) => {
          const ov = overrideMap.get(sec.id);
          return {
            sectionId: sec.id,
            name: sec.name,
            term1: resolveTermExamFee("TERM_1", structure, ov),
            term2: resolveTermExamFee("TERM_2", structure, ov),
          };
        }),
      });
    } catch (error) {
      next(error);
    }
  }
);

feesExtendedRouter.put(
  "/fees-setup/exam-sections/class-default",
  requireAuth,
  requireRole("SCHOOL_ADMIN"),
  async (req, res, next) => {
    try {
      const ctx = await resolveBranchAndScope(req.authUser!.id);
      if (!ctx.school) throw new HttpError(403, "Branch context required.");

      const body = z.object({
        academicYearId: z.string().min(1),
        classGroupId: z.string().optional(),
        applyToAllClasses: z.boolean().default(false),
        term1ExamFeeCents: z.number().int().min(0),
        term2ExamFeeCents: z.number().int().min(0),
      }).safeParse(req.body);
      if (!body.success || (!body.data.applyToAllClasses && !body.data.classGroupId)) {
        throw new HttpError(400, "Valid academicYearId, Term 1/2 amounts, and either classGroupId or applyToAllClasses are required.");
      }

      const targetClasses = body.data.applyToAllClasses
        ? await prisma.classGroup.findMany({
            where: { schoolId: ctx.school.id, academicYearId: body.data.academicYearId },
          })
        : await prisma.classGroup.findMany({
            where: { id: body.data.classGroupId!, schoolId: ctx.school.id, academicYearId: body.data.academicYearId },
          });
      if (targetClasses.length === 0) throw new HttpError(404, "No classes found in your authorized branch for this academic year.");

      const savedList = await prisma.$transaction(
        targetClasses.map((cg) =>
          prisma.classFeeStructure.upsert({
            where: {
              schoolId_academicYearId_classGroupId: {
                schoolId: ctx.school!.id,
                academicYearId: body.data.academicYearId,
                classGroupId: cg.id,
              },
            },
            update: {
              term1ExamFeeCents: body.data.term1ExamFeeCents,
              term2ExamFeeCents: body.data.term2ExamFeeCents,
              examFee: Math.round(body.data.term1ExamFeeCents / 100),
              updatedByUserId: ctx.user.id,
            },
            create: {
              schoolId: ctx.school!.id,
              academicYearId: body.data.academicYearId,
              classGroupId: cg.id,
              monthlyFee: 0,
              term1ExamFeeCents: body.data.term1ExamFeeCents,
              term2ExamFeeCents: body.data.term2ExamFeeCents,
              examFee: Math.round(body.data.term1ExamFeeCents / 100),
              updatedByUserId: ctx.user.id,
            },
          })
        )
      );

      const scopeLabel = body.data.applyToAllClasses
        ? `All ${targetClasses.length} classes`
        : levelLabel(targetClasses[0].level);
      await writeAudit({
        schoolId: ctx.school.id,
        actorUserId: ctx.user.id,
        action: "EXAM_CLASS_DEFAULT_UPDATED",
        entityType: "ClassFeeStructure",
        entityId: savedList[0].id,
        summary: `Updated ${scopeLabel} Exam Defaults: Term 1=$${(body.data.term1ExamFeeCents / 100).toFixed(2)}, Term 2=$${(body.data.term2ExamFeeCents / 100).toFixed(2)}`,
      });

      res.json(body.data.applyToAllClasses ? { ok: true, updatedCount: savedList.length, items: savedList } : savedList[0]);
    } catch (error) {
      next(error);
    }
  }
);

feesExtendedRouter.put(
  "/fees-setup/exam-sections/:sectionId",
  requireAuth,
  requireRole("SCHOOL_ADMIN"),
  async (req, res, next) => {
    try {
      const ctx = await resolveBranchAndScope(req.authUser!.id);
      if (!ctx.school) throw new HttpError(403, "Branch context required.");

      const body = z.object({
        academicYearId: z.string().min(1),
        term: z.enum(["TERM_1", "TERM_2"]),
        mode: z.enum(["INHERITED", "CUSTOM", "EXCLUDED"]),
        customAmountCents: z.number().int().min(0).optional().nullable(),
        reason: z.string().trim().max(300).optional(),
      }).safeParse(req.body);
      if (!body.success) throw new HttpError(400, "Valid term and mode (INHERITED, CUSTOM, EXCLUDED) are required.");
      if (body.data.mode === "CUSTOM" && (body.data.customAmountCents === null || body.data.customAmountCents === undefined)) {
        throw new HttpError(400, "customAmountCents is required when mode is CUSTOM.");
      }

      const section = await prisma.section.findFirst({
        where: { id: String(req.params.sectionId), classGroup: { schoolId: ctx.school.id, academicYearId: body.data.academicYearId } },
        include: { classGroup: true },
      });
      if (!section) throw new HttpError(404, "Section not found in your authorized branch.");

      const isTerm2 = body.data.term === "TERM_2";
      const termFields = isTerm2
        ? {
            term2ExamExcluded: body.data.mode === "EXCLUDED",
            term2ExamFeeCents: body.data.mode === "CUSTOM" ? body.data.customAmountCents! : null,
          }
        : {
            term1ExamExcluded: body.data.mode === "EXCLUDED",
            term1ExamFeeCents: body.data.mode === "CUSTOM" ? body.data.customAmountCents! : null,
          };

      const saved = await prisma.sectionFeeOverride.upsert({
        where: {
          sectionId_academicYearId: {
            sectionId: section.id,
            academicYearId: body.data.academicYearId,
          },
        },
        update: {
          ...termFields,
          reason: body.data.reason ?? undefined,
          updatedByUserId: ctx.user.id,
        },
        create: {
          schoolId: ctx.school.id,
          academicYearId: body.data.academicYearId,
          classGroupId: section.classGroupId,
          sectionId: section.id,
          ...termFields,
          reason: body.data.reason ?? null,
          updatedByUserId: ctx.user.id,
        },
      });

      await writeAudit({
        schoolId: ctx.school.id,
        actorUserId: ctx.user.id,
        action: "EXAM_SECTION_FEE_UPDATED",
        entityType: "SectionFeeOverride",
        entityId: saved.id,
        summary: `Updated ${levelLabel(section.classGroup.level)} Section ${section.name} ${body.data.term} exam setup: mode=${body.data.mode}${body.data.mode === "CUSTOM" ? ` ($${(body.data.customAmountCents! / 100).toFixed(2)})` : ""}`,
      });

      res.json(saved);
    } catch (error) {
      next(error);
    }
  }
);

feesExtendedRouter.get(
  "/fees/exam-events",
  requireAuth,
  requireRole("SCHOOL_ADMIN", "ACCOUNTANT", "SUPER_ADMIN"),
  async (req, res, next) => {
    try {
      const ctx = await resolveBranchAndScope(req.authUser!.id);
      const events = await prisma.examFeeEvent.findMany({
        where: {
          organizationId: ctx.organizationId,
          status: "ACTIVE",
          ...(ctx.school ? { schoolId: ctx.school.id } : {}),
        },
        include: {
          exemptions: true,
          _count: { select: { invoices: true } },
        },
        orderBy: { createdAt: "desc" },
      });
      const yearIds = Array.from(new Set(events.map((e) => e.academicYearId)));
      const yearRows = yearIds.length
        ? await prisma.academicYear.findMany({ where: { id: { in: yearIds } }, select: { id: true, name: true } })
        : [];
      const yearMap = new Map(yearRows.map((y) => [y.id, y]));
      res.json(events.map((e) => ({ ...e, academicYear: yearMap.get(e.academicYearId) ?? undefined })));
    } catch (error) {
      next(error);
    }
  }
);

feesExtendedRouter.post(
  "/fees/exam-events",
  requireAuth,
  requireRole("SCHOOL_ADMIN"),
  async (req, res, next) => {
    try {
      const ctx = await resolveBranchAndScope(req.authUser!.id);
      if (!ctx.school) throw new HttpError(403, "Branch context required.");

      const body = z.object({
        academicYearId: z.string().min(1),
        name: z.string().trim().min(2).max(120),
        term: z.enum(["TERM_1", "TERM_2"]).default("TERM_1"),
        examType: z.string().trim().min(2).max(40).default("TERM_EXAM"),
        description: z.string().trim().max(300).optional(),
        useSectionPricing: z.boolean().default(true),
        amountCents: z.number().int().positive().optional().nullable(),
        examDate: z.string().optional(),
        dueDate: z.string().optional(),
        targetClassIds: z.array(z.string()).default([]),
        targetSectionIds: z.array(z.string()).default([]),
        targetStudentIds: z.array(z.string()).default([]),
        exemptions: z
          .array(z.object({ studentId: z.string().min(1), reason: z.string().trim().min(3) }))
          .default([]),
      }).safeParse(req.body);
      if (!body.success) throw new HttpError(400, "Valid exam event name, academic year, and term are required.");
      if (!body.data.useSectionPricing && !body.data.amountCents) {
        throw new HttpError(400, "amountCents is required when useSectionPricing is disabled.");
      }

      const ay = await prisma.academicYear.findFirst({
        where: { id: body.data.academicYearId, schoolId: ctx.school.id },
      });
      if (!ay) throw new HttpError(404, "Academic year not found in your branch.");

      // Prevent accidental duplicate active ExamFeeEvent for the same academic year, term, and overlapping classes
      const existingSameTerm = await prisma.examFeeEvent.findMany({
        where: {
          schoolId: ctx.school.id,
          academicYearId: ay.id,
          term: body.data.term,
          status: "ACTIVE",
        },
        select: { id: true, name: true, targetClassIds: true, targetSectionIds: true },
      });
      const newClasses = new Set(body.data.targetClassIds);
      const hasOverlap = existingSameTerm.some((ev) => {
        if (ev.targetClassIds.length === 0 || newClasses.size === 0) return true;
        return ev.targetClassIds.some((cid) => newClasses.has(cid));
      });
      if (hasOverlap) {
        throw new HttpError(
          409,
          `An active ${body.data.term === "TERM_2" ? "Term 2" : "Term 1"} Exam Event already exists for this academic year and target class(es). Delete the existing event first if you want to recreate it.`
        );
      }

      if (body.data.targetClassIds.length > 0) {
        const validClasses = await prisma.classGroup.findMany({
          where: { id: { in: body.data.targetClassIds }, schoolId: ctx.school.id, academicYearId: ay.id },
          select: { id: true },
        });
        if (validClasses.length !== new Set(body.data.targetClassIds).size) {
          throw new HttpError(400, "One or more selected classes do not belong to the chosen academic year and branch.");
        }
      }

      if (body.data.targetSectionIds.length > 0) {
        const validSections = await prisma.section.findMany({
          where: {
            id: { in: body.data.targetSectionIds },
            classGroup: {
              schoolId: ctx.school.id,
              academicYearId: ay.id,
              ...(body.data.targetClassIds.length ? { id: { in: body.data.targetClassIds } } : {}),
            },
          },
          select: { id: true },
        });
        if (validSections.length !== new Set(body.data.targetSectionIds).size) {
          throw new HttpError(400, "One or more selected sections do not belong to the selected classes, academic year, or branch.");
        }
      }

      const event = await prisma.examFeeEvent.create({
        data: {
          organizationId: ctx.organizationId,
          schoolId: ctx.school.id,
          academicYearId: ay.id,
          name: body.data.name,
          term: body.data.term,
          examType: body.data.examType,
          description: body.data.description ?? null,
          useSectionPricing: body.data.useSectionPricing,
          amountCents: body.data.amountCents ?? null,
          examDate: body.data.examDate ? new Date(body.data.examDate) : null,
          dueDate: body.data.dueDate ? new Date(body.data.dueDate) : null,
          targetClassIds: body.data.targetClassIds,
          targetSectionIds: body.data.targetSectionIds,
          targetStudentIds: body.data.targetStudentIds,
          createdByUserId: ctx.user.id,
          exemptions: body.data.exemptions.length
            ? {
                create: body.data.exemptions.map((ex) => ({
                  studentId: ex.studentId,
                  reason: ex.reason,
                  exemptedByUserId: ctx.user.id,
                })),
              }
            : undefined,
        },
        include: { exemptions: true },
      });

      await writeAudit({
        schoolId: ctx.school.id,
        actorUserId: ctx.user.id,
        action: "EXAM_FEE_EVENT_CREATED",
        entityType: "ExamFeeEvent",
        entityId: event.id,
        summary: `Created ${event.term} exam fee event "${event.name}" (SectionPricing=${event.useSectionPricing})`,
      });

      res.status(201).json(event);
    } catch (error) {
      next(error);
    }
  }
);

feesExtendedRouter.post(
  "/fees/exam-events/:id/exemptions",
  requireAuth,
  requireRole("SCHOOL_ADMIN"),
  async (req, res, next) => {
    try {
      const ctx = await resolveBranchAndScope(req.authUser!.id);
      if (!ctx.school) throw new HttpError(403, "Branch context required.");

      const body = z.object({
        studentId: z.string().min(1),
        reason: z.string().trim().min(5).max(300),
      }).safeParse(req.body);
      if (!body.success) throw new HttpError(400, "Student ID and exemption reason (min 5 chars) are required.");

      const event = await prisma.examFeeEvent.findFirst({
        where: { id: String(req.params.id), schoolId: ctx.school.id },
      });
      if (!event) throw new HttpError(404, "Exam fee event not found in your branch.");

      const exemption = await prisma.examFeeExemption.upsert({
        where: { eventId_studentId: { eventId: event.id, studentId: body.data.studentId } },
        update: { reason: body.data.reason, exemptedByUserId: ctx.user.id },
        create: {
          eventId: event.id,
          studentId: body.data.studentId,
          reason: body.data.reason,
          exemptedByUserId: ctx.user.id,
        },
      });

      await writeAudit({
        schoolId: ctx.school.id,
        actorUserId: ctx.user.id,
        action: "EXAM_FEE_EXEMPTION_ADDED",
        entityType: "ExamFeeExemption",
        entityId: exemption.id,
        summary: `Exempted student ${body.data.studentId} from "${event.name}": ${body.data.reason}`,
      });

      res.status(201).json(exemption);
    } catch (error) {
      next(error);
    }
  }
);

feesExtendedRouter.post(
  "/fees/exam-events/:id/publish",
  requireAuth,
  requireRole("SCHOOL_ADMIN"),
  async (req, res, next) => {
    try {
      const ctx = await resolveBranchAndScope(req.authUser!.id);
      if (!ctx.school) throw new HttpError(403, "Branch context required.");
      const eventId = String(req.params.id);

      let createdCount = 0;
      let skippedCount = 0;

      const publishedEvent = await prisma.$transaction(async (tx) => {
        // Serialize concurrent publish calls on the same ExamFeeEvent
        const locked = await tx.$queryRaw<Array<{ id: string }>>`
          SELECT "id" FROM "ExamFeeEvent" WHERE "id" = ${eventId} AND "schoolId" = ${ctx.school!.id} FOR UPDATE
        `;
        if (!locked[0]) throw new HttpError(404, "Exam fee event not found in your branch.");

        const event = await tx.examFeeEvent.findUnique({
          where: { id: eventId },
          include: { exemptions: true },
        });
        if (!event) throw new HttpError(404, "Exam fee event not found.");

        const now = new Date();
        const exemptSet = new Set(event.exemptions.map((e) => e.studentId));
        const enrollments = await tx.enrollment.findMany({
          where: {
            schoolId: ctx.school!.id,
            academicYearId: event.academicYearId,
            status: "ACTIVE",
            ...(event.targetClassIds.length ? { classGroupId: { in: event.targetClassIds } } : {}),
            ...(event.targetSectionIds.length ? { sectionId: { in: event.targetSectionIds } } : {}),
            ...(event.targetStudentIds.length ? { studentId: { in: event.targetStudentIds } } : {}),
          },
          include: {
            feeArrangements: {
              where: {
                isActive: true,
                arrangementType: "FREE_EDUCATION",
                approvedByUserId: { not: "PENDING_APPROVAL" },
                effectiveFrom: { lte: now },
                OR: [{ effectiveTo: null }, { effectiveTo: { gte: now } }],
              },
            },
          },
        });

        // Verify that active FREE_EDUCATION arrangements are genuinely approved
        // (either approved by an active SUPER_ADMIN or backed by an APPROVED FeeApprovalRequest)
        const candidateApproverIds = Array.from(
          new Set(enrollments.flatMap((e) => e.feeArrangements.map((a) => a.approvedByUserId)))
        );
        const candidateEnrollmentIds = enrollments
          .filter((e) => e.feeArrangements.length > 0)
          .map((e) => e.id);

        const [superAdminApprovers, approvedFreeRequests] = candidateEnrollmentIds.length
          ? await Promise.all([
              tx.user.findMany({
                where: { id: { in: candidateApproverIds }, role: "SUPER_ADMIN", status: "ACTIVE" },
                select: { id: true },
              }),
              tx.feeApprovalRequest.findMany({
                where: {
                  enrollmentId: { in: candidateEnrollmentIds },
                  requestType: "FREE_EDUCATION",
                  status: "APPROVED",
                  OR: [{ expiresAt: null }, { expiresAt: { gte: now } }],
                },
                select: { enrollmentId: true },
              }),
            ])
          : [[], []];

        const superAdminIdSet = new Set(superAdminApprovers.map((u) => u.id));
        const approvedRequestEnrollmentSet = new Set(approvedFreeRequests.map((r) => r.enrollmentId));

        const [structures, overrides] = await Promise.all([
          tx.classFeeStructure.findMany({
            where: { schoolId: ctx.school!.id, academicYearId: event.academicYearId },
          }),
          tx.sectionFeeOverride.findMany({
            where: { schoolId: ctx.school!.id, academicYearId: event.academicYearId },
          }),
        ]);
        const structureByClass = new Map(structures.map((s) => [s.classGroupId, s]));
        const overrideBySection = new Map(overrides.map((o) => [o.sectionId, o]));

        for (const enr of enrollments) {
          const hasApprovedFreeEducation = enr.feeArrangements.some(
            (arr) => superAdminIdSet.has(arr.approvedByUserId) || approvedRequestEnrollmentSet.has(enr.id)
          );
          if (exemptSet.has(enr.studentId) || hasApprovedFreeEducation) {
            skippedCount += 1;
            continue;
          }

          const existing = await tx.studentFee.findFirst({
            where: { examFeeEventId: event.id, enrollmentId: enr.id },
            select: { id: true },
          });
          if (existing) {
            skippedCount += 1;
            continue;
          }

          let invoiceAmountCents = 0;
          let snapshot: Record<string, unknown>;

          if (event.useSectionPricing) {
            const resolved = resolveTermExamFee(
              event.term,
              structureByClass.get(enr.classGroupId),
              overrideBySection.get(enr.sectionId)
            );
            if (resolved.mode === "EXCLUDED" || resolved.amountCents <= 0) {
              skippedCount += 1;
              continue;
            }
            invoiceAmountCents = resolved.amountCents;
            snapshot = {
              term: event.term,
              source: resolved.mode === "CUSTOM" ? "SECTION_CUSTOM" : "CLASS_DEFAULT",
              classDefaultCents: resolved.classDefaultCents,
              sectionCustomCents: resolved.sectionCustomCents,
              resolvedCents: resolved.amountCents,
            };
          } else {
            invoiceAmountCents = event.amountCents ?? 0;
            if (invoiceAmountCents <= 0) {
              skippedCount += 1;
              continue;
            }
            snapshot = {
              term: event.term,
              source: "EVENT_FLAT",
              resolvedCents: invoiceAmountCents,
            };
          }

          const seq = await nextSeq(tx, `invoice:${ctx.school!.id}`);
          const invoiceNumber = `INV-${ctx.school!.code}-${String(seq).padStart(5, "0")}`;
          const amountDollars = Math.round(invoiceAmountCents / 100);

          const fee = await tx.studentFee.create({
            data: {
              organizationId: ctx.organizationId,
              schoolId: ctx.school!.id,
              originSchoolId: ctx.school!.id,
              collectionOwnerSchoolId: ctx.school!.id,
              enrollmentId: enr.id,
              academicYearId: event.academicYearId,
              examFeeEventId: event.id,
              feeConfigSnapshot: snapshot as any,
              invoiceNumber,
              type: "EXAM",
              title: `${event.name} (${event.term === "TERM_2" ? "Term 2" : "Term 1"})`,
              amount: amountDollars,
              amountCents: invoiceAmountCents,
              dueDate: event.dueDate,
              status: "UNPAID",
            },
          });

          await postJournalEntry(tx, {
            organizationId: ctx.organizationId,
            schoolId: ctx.school!.id,
            sourceType: "INVOICE",
            sourceId: fee.id,
            description: `Exam Event Invoice ${invoiceNumber}: ${event.name}`,
            postedByUserId: ctx.user.id,
            lines: [
              { accountCode: "1100", debitCents: invoiceAmountCents, memo: invoiceNumber },
              { accountCode: feeTypeToRevenueCode("EXAM"), creditCents: invoiceAmountCents, memo: event.name },
            ],
          });
          createdCount += 1;
        }

        return tx.examFeeEvent.update({
          where: { id: event.id },
          data: {
            publishedAt: event.publishedAt ?? new Date(),
            publishedByUserId: event.publishedByUserId ?? ctx.user.id,
          },
        });
      });

      await writeAudit({
        schoolId: ctx.school.id,
        actorUserId: ctx.user.id,
        action: "EXAM_FEE_EVENT_PUBLISHED",
        entityType: "ExamFeeEvent",
        entityId: publishedEvent.id,
        summary: `Published ${publishedEvent.term} exam event "${publishedEvent.name}": ${createdCount} invoice(s) created, ${skippedCount} skipped`,
      });

      res.json({ ok: true, eventId: publishedEvent.id, createdCount, skippedCount });
    } catch (error) {
      next(error);
    }
  }
);

feesExtendedRouter.patch(
  "/fees/exam-events/:id",
  requireAuth,
  requireRole("SCHOOL_ADMIN"),
  async (req, res, next) => {
    try {
      const ctx = await resolveBranchAndScope(req.authUser!.id);
      if (!ctx.school) throw new HttpError(403, "Branch context required.");
      const eventId = String(req.params.id);

      const body = z.object({
        name: z.string().trim().min(2).max(120).optional(),
        examType: z.string().trim().min(2).max(40).optional(),
        examDate: z.string().nullable().optional(),
        dueDate: z.string().nullable().optional(),
        targetClassIds: z.array(z.string()).optional(),
        targetSectionIds: z.array(z.string()).optional(),
      }).safeParse(req.body);
      if (!body.success) throw new HttpError(400, "Invalid exam event update payload.");

      const existing = await prisma.examFeeEvent.findFirst({
        where: { id: eventId, schoolId: ctx.school.id, status: "ACTIVE" },
      });
      if (!existing) throw new HttpError(404, "Active exam fee event not found in your branch.");

      const nextClasses = body.data.targetClassIds ?? existing.targetClassIds;
      const nextSections = body.data.targetSectionIds ?? existing.targetSectionIds;

      if (nextClasses.length > 0) {
        const validClasses = await prisma.classGroup.findMany({
          where: { id: { in: nextClasses }, schoolId: ctx.school.id, academicYearId: existing.academicYearId },
          select: { id: true },
        });
        if (validClasses.length !== new Set(nextClasses).size) {
          throw new HttpError(400, "One or more selected classes do not belong to this academic year and branch.");
        }
      }
      if (nextSections.length > 0) {
        const validSections = await prisma.section.findMany({
          where: {
            id: { in: nextSections },
            classGroup: {
              schoolId: ctx.school.id,
              academicYearId: existing.academicYearId,
              ...(nextClasses.length ? { id: { in: nextClasses } } : {}),
            },
          },
          select: { id: true },
        });
        if (validSections.length !== new Set(nextSections).size) {
          throw new HttpError(400, "One or more selected sections do not belong to the selected classes.");
        }
      }

      const updated = await prisma.examFeeEvent.update({
        where: { id: existing.id },
        data: {
          ...(body.data.name !== undefined ? { name: body.data.name } : {}),
          ...(body.data.examType !== undefined ? { examType: body.data.examType } : {}),
          ...(body.data.examDate !== undefined ? { examDate: body.data.examDate ? new Date(body.data.examDate) : null } : {}),
          ...(body.data.dueDate !== undefined ? { dueDate: body.data.dueDate ? new Date(body.data.dueDate) : null } : {}),
          ...(body.data.targetClassIds !== undefined ? { targetClassIds: body.data.targetClassIds } : {}),
          ...(body.data.targetSectionIds !== undefined ? { targetSectionIds: body.data.targetSectionIds } : {}),
        },
        include: { exemptions: true, _count: { select: { invoices: true } } },
      });

      await writeAudit({
        schoolId: ctx.school.id,
        actorUserId: ctx.user.id,
        action: "EXAM_FEE_EVENT_UPDATED",
        entityType: "ExamFeeEvent",
        entityId: updated.id,
        summary: `Updated Exam Fee Event "${updated.name}"`,
      });

      res.json(updated);
    } catch (error) {
      next(error);
    }
  }
);

feesExtendedRouter.delete(
  "/fees/exam-events/:id",
  requireAuth,
  requireRole("SCHOOL_ADMIN"),
  async (req, res, next) => {
    try {
      const ctx = await resolveBranchAndScope(req.authUser!.id);
      if (!ctx.school) throw new HttpError(403, "Branch context required.");
      const eventId = String(req.params.id);

      const deleted = await prisma.$transaction(async (tx) => {
        const locked = await tx.$queryRaw<Array<{ id: string }>>`
          SELECT "id" FROM "ExamFeeEvent" WHERE "id" = ${eventId} AND "schoolId" = ${ctx.school!.id} FOR UPDATE
        `;
        if (!locked[0]) throw new HttpError(404, "Exam fee event not found in your branch.");

        const event = await tx.examFeeEvent.findUnique({
          where: { id: eventId },
          include: {
            invoices: {
              include: { payments: { select: { id: true } } },
            },
          },
        });
        if (!event || event.status !== "ACTIVE") {
          throw new HttpError(404, "Active exam fee event not found.");
        }

        const hasPayments = event.invoices.some((inv) => inv.paidCents > 0 || inv.paidAmount > 0 || inv.payments.length > 0);
        if (hasPayments) {
          throw new HttpError(409, "Cannot delete an examination event that already has collected payments.");
        }

        for (const inv of event.invoices) {
          const revCents = inv.amountCents > 0 ? inv.amountCents : inv.amount * 100;
          if (revCents > 0 && inv.status !== "WAIVED") {
            await postJournalEntry(tx, {
              organizationId: ctx.organizationId,
              schoolId: ctx.school!.id,
              sourceType: "REVERSAL",
              sourceId: `event-cancel-${inv.id}`,
              description: `Cancelled Exam Event "${event.name}" (${inv.invoiceNumber || inv.id})`,
              postedByUserId: ctx.user.id,
              lines: [
                { accountCode: feeTypeToRevenueCode("EXAM"), debitCents: revCents, memo: event.name },
                { accountCode: "1100", creditCents: revCents, memo: inv.invoiceNumber || inv.id },
              ],
            });
          }
        }

        await tx.studentFee.deleteMany({ where: { examFeeEventId: event.id } });
        await tx.examFeeExemption.deleteMany({ where: { eventId: event.id } });
        await tx.examFeeEvent.update({
          where: { id: event.id },
          data: { status: "CANCELLED" },
        });
        return { id: event.id, name: event.name, removedInvoices: event.invoices.length };
      });

      await writeAudit({
        schoolId: ctx.school.id,
        actorUserId: ctx.user.id,
        action: "EXAM_FEE_EVENT_CANCELLED",
        entityType: "ExamFeeEvent",
        entityId: deleted.id,
        summary: `Cancelled exam fee event "${deleted.name}" and removed ${deleted.removedInvoices} unpaid invoice(s)`,
      });

      res.json({ ok: true, ...deleted });
    } catch (error) {
      next(error);
    }
  }
);

// ---------------------------------------------------------------------------
// 2. Disciplinary Fines (DISCIPLINARY_FINE)
// ---------------------------------------------------------------------------

feesExtendedRouter.post(
  "/fees/fines",
  requireAuth,
  requireRole("SCHOOL_ADMIN"),
  async (req, res, next) => {
    try {
      const ctx = await resolveBranchAndScope(req.authUser!.id);
      if (!ctx.school) throw new HttpError(403, "Branch context required.");

      const body = z.object({
        enrollmentId: z.string().min(1),
        title: z.string().trim().min(3).max(120),
        reason: z.string().trim().min(5).max(400),
        amountCents: z.number().int().positive(),
        dueDate: z.string().optional(),
      }).safeParse(req.body);
      if (!body.success) throw new HttpError(400, "Valid student enrollment, title, mandatory reason, and positive amount are required.");

      const enrollment = await prisma.enrollment.findFirst({
        where: { id: body.data.enrollmentId, schoolId: ctx.school.id },
        include: { student: true },
      });
      if (!enrollment) throw new HttpError(404, "Student enrollment not found in your branch.");

      const fine = await prisma.$transaction(async (tx) => {
        const seq = await nextSeq(tx, `invoice:${ctx.school!.id}`);
        const invoiceNumber = `INV-${ctx.school!.code}-${String(seq).padStart(5, "0")}`;
        const created = await tx.studentFee.create({
          data: {
            organizationId: ctx.organizationId,
            schoolId: ctx.school!.id,
            originSchoolId: ctx.school!.id,
            collectionOwnerSchoolId: ctx.school!.id,
            enrollmentId: enrollment.id,
            academicYearId: enrollment.academicYearId,
            invoiceNumber,
            type: "DISCIPLINARY_FINE",
            title: `${body.data.title} — ${body.data.reason}`,
            amount: Math.round(body.data.amountCents / 100),
            amountCents: body.data.amountCents,
            dueDate: body.data.dueDate ? new Date(body.data.dueDate) : null,
            status: "UNPAID",
          },
        });

        await postJournalEntry(tx, {
          organizationId: ctx.organizationId,
          schoolId: ctx.school!.id,
          sourceType: "INVOICE",
          sourceId: created.id,
          description: `Disciplinary Fine ${invoiceNumber}: ${body.data.reason}`,
          postedByUserId: ctx.user.id,
          lines: [
            { accountCode: "1100", debitCents: body.data.amountCents, memo: invoiceNumber },
            { accountCode: "4040", creditCents: body.data.amountCents, memo: body.data.title },
          ],
        });
        return created;
      });

      await writeAudit({
        schoolId: ctx.school.id,
        actorUserId: ctx.user.id,
        action: "DISCIPLINARY_FINE_CREATED",
        entityType: "StudentFee",
        entityId: fine.id,
        summary: `Issued disciplinary fine ${fine.invoiceNumber} ($${(body.data.amountCents / 100).toFixed(2)}) for ${enrollment.student.permanentId}: ${body.data.reason}`,
      });

      res.status(201).json(fine);
    } catch (error) {
      next(error);
    }
  }
);

// ---------------------------------------------------------------------------
// 3. Full & Partial Payment Reversal Approval Workflow (Decision 1)
// ---------------------------------------------------------------------------

feesExtendedRouter.get(
  "/fees/reversal-requests",
  requireAuth,
  requireRole("SCHOOL_ADMIN", "ACCOUNTANT", "SUPER_ADMIN"),
  async (req, res, next) => {
    try {
      const ctx = await resolveBranchAndScope(req.authUser!.id);
      const isGlobal = ctx.user.role === "SUPER_ADMIN" || ctx.isCentralAccountant;
      const items = await prisma.paymentReversalRequest.findMany({
        where: {
          organizationId: ctx.organizationId,
          ...(!isGlobal && ctx.school ? { schoolId: ctx.school.id } : {}),
        },
        orderBy: { createdAt: "desc" },
        take: 150,
      });
      res.json(items);
    } catch (error) {
      next(error);
    }
  }
);

feesExtendedRouter.post(
  "/fees/reversal-requests",
  requireAuth,
  requireRole("SCHOOL_ADMIN", "ACCOUNTANT"),
  async (req, res, next) => {
    try {
      const ctx = await resolveBranchAndScope(req.authUser!.id);
      if (ctx.isCentralAccountant || !ctx.school) {
        throw new HttpError(403, "Branch context is required to submit a reversal request.");
      }

      const body = z.object({
        paymentId: z.string().min(1),
        requestedAmountCents: z.number().int().positive(),
        allocationId: z.string().min(1).optional().nullable(),
        reason: z.string().trim().min(5).max(500),
      }).safeParse(req.body);
      if (!body.success) throw new HttpError(400, "Valid payment, positive reversal amount, and reason (min 5 chars) are required.");

      const payment = await prisma.payment.findFirst({
        where: {
          id: body.data.paymentId,
          studentFee: {
            OR: [
              { collectionOwnerSchoolId: ctx.school.id },
              { collectionOwnerSchoolId: null, schoolId: ctx.school.id },
            ],
          },
        },
        include: { studentFee: true, allocations: true },
      });
      if (!payment) throw new HttpError(404, "Payment not found in your authorized branch.");

      const originalCents = payment.amountCents > 0 ? payment.amountCents : payment.amount * 100;
      const postedPrior = await prisma.paymentReversalRequest.aggregate({
        where: { paymentId: payment.id, status: "POSTED" },
        _sum: { requestedAmountCents: true },
      });
      const legacyReversed = payment.voidedAt ? originalCents : 0;
      const previouslyReversedCents = Math.max(postedPrior._sum.requestedAmountCents ?? 0, legacyReversed);
      const remainingReversible = Math.max(originalCents - previouslyReversedCents, 0);

      if (body.data.requestedAmountCents > remainingReversible) {
        throw new HttpError(
          409,
          `Requested reversal ($${(body.data.requestedAmountCents / 100).toFixed(2)}) exceeds remaining reversible amount ($${(remainingReversible / 100).toFixed(2)}).`
        );
      }

      if (body.data.allocationId) {
        const alloc = payment.allocations.find((a) => a.id === body.data.allocationId);
        if (!alloc) throw new HttpError(404, "Target payment allocation not found.");
        const allocRemaining = Math.max(alloc.amountCents - alloc.reversedCents, 0);
        if (body.data.requestedAmountCents > allocRemaining) {
          throw new HttpError(409, "Requested reversal exceeds remaining amount on selected payment allocation.");
        }
      }

      const initialStatus =
        ctx.user.role === "SCHOOL_ADMIN" ? "PENDING_CENTRAL_ACCOUNTANT" : "PENDING_SCHOOL_ADMIN";

      const created = await prisma.paymentReversalRequest.create({
        data: {
          organizationId: ctx.organizationId,
          schoolId: ctx.school.id,
          paymentId: payment.id,
          studentFeeId: payment.studentFeeId,
          allocationId: body.data.allocationId ?? null,
          originalPaymentCents: originalCents,
          previouslyReversedCents,
          requestedAmountCents: body.data.requestedAmountCents,
          reason: body.data.reason,
          status: initialStatus,
          requestedByUserId: ctx.user.id,
          requestedByRole: ctx.user.role,
          schoolAdminUserId: ctx.user.role === "SCHOOL_ADMIN" ? ctx.user.id : null,
          schoolAdminAt: ctx.user.role === "SCHOOL_ADMIN" ? new Date() : null,
          auditTrail: [
            {
              action: "REVERSAL_REQUESTED",
              byUserId: ctx.user.id,
              byRole: ctx.user.role,
              at: new Date().toISOString(),
              toStatus: initialStatus,
              amountCents: body.data.requestedAmountCents,
              note: body.data.reason,
            },
          ],
        },
      });

      await writeAudit({
        schoolId: ctx.school.id,
        actorUserId: ctx.user.id,
        action: "PAYMENT_REVERSAL_REQUESTED",
        entityType: "PaymentReversalRequest",
        entityId: created.id,
        summary: `Requested reversal of $${(created.requestedAmountCents / 100).toFixed(2)} for receipt ${payment.receiptNumber}: ${created.reason}`,
      });

      res.status(201).json(created);
    } catch (error) {
      next(error);
    }
  }
);

feesExtendedRouter.post(
  "/fees/reversal-requests/:id/advance",
  requireAuth,
  requireRole("SCHOOL_ADMIN", "ACCOUNTANT", "SUPER_ADMIN"),
  async (req, res, next) => {
    try {
      const ctx = await resolveBranchAndScope(req.authUser!.id);
      const reqId = String(req.params.id);

      const updated = await prisma.$transaction(async (tx) => {
        const revReq = await tx.paymentReversalRequest.findFirst({
          where: ctx.user.role === "SUPER_ADMIN" ? { id: reqId } : { id: reqId, organizationId: ctx.organizationId },
        });
        if (!revReq) throw new HttpError(404, "Reversal request not found.");

        if (revReq.requestedByUserId === ctx.user.id && ctx.user.role !== "SUPER_ADMIN") {
          throw new HttpError(403, "Separation of duties: you cannot approve your own reversal request.");
        }

        const trail = Array.isArray(revReq.auditTrail) ? [...(revReq.auditTrail as any[])] : [];
        const now = new Date();

        if (revReq.status === "PENDING_SCHOOL_ADMIN") {
          if (ctx.user.role !== "SCHOOL_ADMIN" || ctx.school?.id !== revReq.schoolId) {
            throw new HttpError(403, "Only the branch School Admin can confirm this reversal stage.");
          }
          trail.push({
            action: "CONFIRMED_SCHOOL_ADMIN",
            byUserId: ctx.user.id,
            byRole: ctx.user.role,
            at: now.toISOString(),
            toStatus: "PENDING_CENTRAL_ACCOUNTANT",
          });
          return tx.paymentReversalRequest.update({
            where: { id: revReq.id },
            data: {
              status: "PENDING_CENTRAL_ACCOUNTANT",
              schoolAdminUserId: ctx.user.id,
              schoolAdminAt: now,
              auditTrail: trail,
            },
          });
        }

        if (revReq.status === "PENDING_CENTRAL_ACCOUNTANT" || revReq.status === "APPROVED") {
          if (ctx.user.role !== "SUPER_ADMIN" && !(ctx.user.role === "ACCOUNTANT" && ctx.isCentralAccountant)) {
            throw new HttpError(403, "Only Central Accountant or Super Admin can approve and post this reversal.");
          }

          // Lock Payment row FOR UPDATE to prevent concurrent reversal race
          const lockedPayments = await tx.$queryRaw<Array<{ id: string; amount: number; amountCents: number; studentFeeId: string; receiptNumber: string }>>`
            SELECT "id", "amount", "amountCents", "studentFeeId", "receiptNumber"
            FROM "Payment" WHERE "id" = ${revReq.paymentId} FOR UPDATE
          `;
          const payment = lockedPayments[0];
          if (!payment) throw new HttpError(404, "Original payment not found.");

          const originalCents = payment.amountCents > 0 ? payment.amountCents : payment.amount * 100;
          const priorPosted = await tx.paymentReversalRequest.aggregate({
            where: { paymentId: payment.id, status: "POSTED" },
            _sum: { requestedAmountCents: true },
          });
          const alreadyReversed = priorPosted._sum.requestedAmountCents ?? 0;
          if (alreadyReversed + revReq.requestedAmountCents > originalCents) {
            throw new HttpError(409, "Cumulative reversals cannot exceed the original payment amount.");
          }

          const allocations = await tx.paymentAllocation.findMany({
            where: { paymentId: payment.id },
            orderBy: { createdAt: "asc" },
          });

          // Build credit lines per allocation being reversed (exact allocation or proportional)
          const creditLines: Array<{ accountCode: string; creditCents: number; memo: string }> = [];
          if (revReq.allocationId) {
            const targetAlloc = allocations.find((a) => a.id === revReq.allocationId);
            if (!targetAlloc) throw new HttpError(404, "Target allocation missing.");
            const newAllocRev = targetAlloc.reversedCents + revReq.requestedAmountCents;
            if (newAllocRev > targetAlloc.amountCents) {
              throw new HttpError(409, "Reversal exceeds allocation remaining amount.");
            }
            await tx.paymentAllocation.update({
              where: { id: targetAlloc.id },
              data: { reversedCents: newAllocRev, isVoided: newAllocRev >= targetAlloc.amountCents },
            });
            creditLines.push({
              accountCode: methodToAssetAccountCode(targetAlloc.paymentMethod),
              creditCents: revReq.requestedAmountCents,
              memo: `Partial/Full reversal ${payment.receiptNumber} (${targetAlloc.paymentMethod})`,
            });
          } else {
            let remainingToAllocate = revReq.requestedAmountCents;
            for (const alloc of allocations) {
              if (remainingToAllocate <= 0) break;
              const avail = Math.max(alloc.amountCents - alloc.reversedCents, 0);
              if (avail <= 0) continue;
              const take = Math.min(avail, remainingToAllocate);
              await tx.paymentAllocation.update({
                where: { id: alloc.id },
                data: {
                  reversedCents: alloc.reversedCents + take,
                  isVoided: alloc.reversedCents + take >= alloc.amountCents,
                },
              });
              creditLines.push({
                accountCode: methodToAssetAccountCode(alloc.paymentMethod),
                creditCents: take,
                memo: `Reversal ${payment.receiptNumber} (${alloc.paymentMethod})`,
              });
              remainingToAllocate -= take;
            }
            if (creditLines.length === 0) {
              creditLines.push({
                accountCode: "1010",
                creditCents: revReq.requestedAmountCents,
                memo: `Reversal ${payment.receiptNumber}`,
              });
            }
          }

          const isNowFullyReversed = alreadyReversed + revReq.requestedAmountCents >= originalCents;
          if (isNowFullyReversed) {
            await tx.payment.update({
              where: { id: payment.id },
              data: { voidedAt: now, voidReason: revReq.reason },
            });
          }

          const fee = await tx.studentFee.findUnique({ where: { id: payment.studentFeeId } });
          if (fee) {
            const feeAmt = fee.amountCents > 0 ? fee.amountCents : fee.amount * 100;
            const feeDisc = fee.discountCents > 0 ? fee.discountCents : fee.discountAmount * 100;
            const feePaid = fee.paidCents > 0 ? fee.paidCents : fee.paidAmount * 100;
            const newPaidCents = Math.max(feePaid - revReq.requestedAmountCents, 0);
            const netDue = Math.max(feeAmt - feeDisc, 0);
            const newStatus =
              fee.status === "WAIVED"
                ? "WAIVED"
                : newPaidCents <= 0
                ? "UNPAID"
                : newPaidCents >= netDue
                ? "PAID"
                : "PARTIALLY_PAID";
            await tx.studentFee.update({
              where: { id: fee.id },
              data: {
                paidCents: newPaidCents,
                paidAmount: Math.round(newPaidCents / 100),
                status: newStatus as any,
              },
            });
          }

          const je = await postJournalEntry(tx, {
            organizationId: revReq.organizationId,
            schoolId: revReq.schoolId,
            sourceType: "PAYMENT_REVERSAL_REQ",
            sourceId: revReq.id,
            description: `Approved ${isNowFullyReversed ? "Full" : "Partial"} Reversal of ${payment.receiptNumber}`,
            postedByUserId: ctx.user.id,
            lines: [
              { accountCode: "1100", debitCents: revReq.requestedAmountCents, memo: `AR restored ${payment.receiptNumber}` },
              ...creditLines,
            ],
          });

          trail.push({
            action: "POSTED_REVERSAL",
            byUserId: ctx.user.id,
            byRole: ctx.isCentralAccountant ? "CENTRAL_ACCOUNTANT" : ctx.user.role,
            at: now.toISOString(),
            toStatus: "POSTED",
            journalEntryId: je.id,
          });

          return tx.paymentReversalRequest.update({
            where: { id: revReq.id },
            data: {
              status: "POSTED",
              centralAccountantId: ctx.isCentralAccountant ? ctx.user.id : revReq.centralAccountantId,
              centralAccountantAt: ctx.isCentralAccountant ? now : revReq.centralAccountantAt,
              postedByUserId: ctx.user.id,
              postedAt: now,
              journalEntryId: je.id,
              auditTrail: trail,
            },
          });
        }

        throw new HttpError(409, `Reversal request cannot be advanced from ${revReq.status}.`);
      });

      await writeAudit({
        schoolId: updated.schoolId,
        actorUserId: ctx.user.id,
        action: "PAYMENT_REVERSAL_ADVANCED",
        entityType: "PaymentReversalRequest",
        entityId: updated.id,
        summary: `Advanced reversal request ($${(updated.requestedAmountCents / 100).toFixed(2)}) to ${updated.status}`,
      });

      res.json(updated);
    } catch (error) {
      next(error);
    }
  }
);

feesExtendedRouter.post(
  "/fees/reversal-requests/:id/reject",
  requireAuth,
  requireRole("SCHOOL_ADMIN", "ACCOUNTANT", "SUPER_ADMIN"),
  async (req, res, next) => {
    try {
      const ctx = await resolveBranchAndScope(req.authUser!.id);
      const body = z.object({ reason: z.string().trim().min(3).max(400) }).safeParse(req.body);
      if (!body.success) throw new HttpError(400, "Rejection reason is required.");

      const revReq = await prisma.paymentReversalRequest.findFirst({
        where: { id: String(req.params.id), organizationId: ctx.organizationId },
      });
      if (!revReq) throw new HttpError(404, "Reversal request not found.");
      if (revReq.status === "POSTED" || revReq.status === "REJECTED") {
        throw new HttpError(409, `Cannot reject request in ${revReq.status} state.`);
      }

      const trail = Array.isArray(revReq.auditTrail) ? [...(revReq.auditTrail as any[])] : [];
      trail.push({
        action: "REJECTED",
        byUserId: ctx.user.id,
        byRole: ctx.isCentralAccountant ? "CENTRAL_ACCOUNTANT" : ctx.user.role,
        at: new Date().toISOString(),
        toStatus: "REJECTED",
        note: body.data.reason,
      });

      const updated = await prisma.paymentReversalRequest.update({
        where: { id: revReq.id },
        data: {
          status: "REJECTED",
          rejectedByUserId: ctx.user.id,
          rejectedAt: new Date(),
          rejectionReason: body.data.reason,
          auditTrail: trail,
        },
      });
      res.json(updated);
    } catch (error) {
      next(error);
    }
  }
);

// ---------------------------------------------------------------------------
// 4. Central Outstanding Fees (Paginated & Category-Grouped, Sec 5)
// ---------------------------------------------------------------------------

feesExtendedRouter.get(
  "/fees/outstanding",
  requireAuth,
  requireRole("SCHOOL_ADMIN", "ACCOUNTANT", "SUPER_ADMIN"),
  async (req, res, next) => {
    try {
      const ctx = await resolveBranchAndScope(req.authUser!.id);
      const isGlobal = ctx.user.role === "SUPER_ADMIN" || ctx.isCentralAccountant;
      const requestedSchoolId = req.query.schoolId ? String(req.query.schoolId) : undefined;
      const schoolFilterId = isGlobal ? requestedSchoolId : ctx.school?.id;
      if (!isGlobal && !schoolFilterId) throw new HttpError(403, "Branch context required.");

      const page = Math.max(1, Number(req.query.page || 1));
      const pageSize = Math.min(100, Math.max(1, Number(req.query.pageSize || 25)));
      const academicYearId = req.query.academicYearId ? String(req.query.academicYearId) : undefined;
      const classGroupId = req.query.classGroupId ? String(req.query.classGroupId) : undefined;
      const sectionId = req.query.sectionId ? String(req.query.sectionId) : undefined;
      const feeType = req.query.type ? String(req.query.type) : undefined;
      const status = req.query.status ? String(req.query.status) : undefined;
      const overdueOnly = req.query.overdueOnly === "true";
      const search = req.query.search ? String(req.query.search).trim() : "";

      const now = new Date();
      const where: Prisma.StudentFeeWhereInput = {
        ...(schoolFilterId
          ? {
              OR: [
                { collectionOwnerSchoolId: schoolFilterId },
                { collectionOwnerSchoolId: null, schoolId: schoolFilterId },
              ],
            }
          : { organizationId: ctx.organizationId }),
        ...(academicYearId ? { academicYearId } : {}),
        ...(feeType ? { type: feeType as any } : {}),
        ...(status
          ? { status: status as any }
          : { status: { in: ["UNPAID", "PARTIALLY_PAID"] } }),
        ...(overdueOnly ? { dueDate: { lt: now } } : {}),
        enrollment: {
          ...(classGroupId ? { classGroupId } : {}),
          ...(sectionId ? { sectionId } : {}),
          ...(ctx.assignedClassIds && ctx.assignedClassIds.length
            ? { classGroupId: { in: ctx.assignedClassIds } }
            : {}),
          ...(ctx.assignedSectionIds && ctx.assignedSectionIds.length
            ? { sectionId: { in: ctx.assignedSectionIds } }
            : {}),
          ...(search
            ? {
                student: {
                  OR: [
                    { firstName: { contains: search, mode: "insensitive" } },
                    { fatherName: { contains: search, mode: "insensitive" } },
                    { permanentId: { contains: search, mode: "insensitive" } },
                  ],
                },
              }
            : {}),
        },
      };

      const [total, rows, allMatchingForTotals] = await Promise.all([
        prisma.studentFee.count({ where }),
        prisma.studentFee.findMany({
          where,
          skip: (page - 1) * pageSize,
          take: pageSize,
          orderBy: [{ dueDate: "asc" }, { createdAt: "desc" }],
          include: {
            enrollment: {
              include: {
                student: { select: { id: true, permanentId: true, firstName: true, fatherName: true, grandfatherName: true } },
                academicYear: { select: { id: true, name: true } },
                classGroup: { select: { id: true, level: true } },
                section: { select: { id: true, name: true } },
              },
            },
          },
        }),
        prisma.studentFee.findMany({
          where,
          select: { type: true, amount: true, discountAmount: true, paidAmount: true, amountCents: true, discountCents: true, paidCents: true, status: true },
        }),
      ]);

      const categoryMap = new Map<string, { type: string; totalCents: number; paidCents: number; outstandingCents: number; count: number }>();
      for (const f of allMatchingForTotals) {
        const gross = f.amountCents > 0 ? f.amountCents : f.amount * 100;
        const disc = f.discountCents > 0 ? f.discountCents : f.discountAmount * 100;
        const paid = f.paidCents > 0 ? f.paidCents : f.paidAmount * 100;
        const net = f.status === "WAIVED" ? 0 : Math.max(gross - disc, 0);
        const out = Math.max(net - paid, 0);
        const cur = categoryMap.get(f.type) ?? { type: f.type, totalCents: 0, paidCents: 0, outstandingCents: 0, count: 0 };
        cur.totalCents += net;
        cur.paidCents += paid;
        cur.outstandingCents += out;
        cur.count += 1;
        categoryMap.set(f.type, cur);
      }

      res.json({
        total,
        page,
        pageSize,
        categoryTotals: Array.from(categoryMap.values()),
        items: rows.map((f) => {
          const gross = f.amountCents > 0 ? f.amountCents : f.amount * 100;
          const disc = f.discountCents > 0 ? f.discountCents : f.discountAmount * 100;
          const paid = f.paidCents > 0 ? f.paidCents : f.paidAmount * 100;
          const net = f.status === "WAIVED" ? 0 : Math.max(gross - disc, 0);
          return {
            id: f.id,
            invoiceNumber: f.invoiceNumber,
            type: f.type,
            title: f.title,
            dueDate: f.dueDate,
            status: f.status,
            isOverdue: Boolean(f.dueDate && f.dueDate < now && net > paid),
            netAmountCents: net,
            paidCents: paid,
            outstandingCents: Math.max(net - paid, 0),
            studentId: f.enrollment.student.id,
            permanentId: f.enrollment.student.permanentId,
            studentName: `${f.enrollment.student.firstName} ${f.enrollment.student.fatherName} ${f.enrollment.student.grandfatherName}`.trim(),
            rollNumber: f.enrollment.rollNumber,
            academicYear: f.enrollment.academicYear.name,
            classLabel: levelLabel(f.enrollment.classGroup.level),
            sectionName: f.enrollment.section.name,
          };
        }),
      });
    } catch (error) {
      next(error);
    }
  }
);

// ---------------------------------------------------------------------------
// 5. Read-Only Historical Ledger Reconciliation Dry-Run (Decision 2)
// ---------------------------------------------------------------------------

feesExtendedRouter.get(
  "/fees/ledger/reconciliation-dry-run",
  requireAuth,
  requireRole("SUPER_ADMIN", "ACCOUNTANT"),
  async (req, res, next) => {
    try {
      const ctx = await resolveBranchAndScope(req.authUser!.id);
      if (ctx.user.role !== "SUPER_ADMIN" && !ctx.isCentralAccountant) {
        throw new HttpError(403, "Only Super Admin or Central Accountant can run the reconciliation audit.");
      }

      const [feeCount, feesMissingJe, paymentCount, paymentsMissingAlloc, paymentsMissingJe, lineTotals] =
        await Promise.all([
          prisma.studentFee.count({ where: { organizationId: ctx.organizationId } }),
          prisma.$queryRaw<Array<{ count: number }>>`
            SELECT COUNT(*)::int AS count FROM "StudentFee" sf
            WHERE sf."organizationId" = ${ctx.organizationId}
              AND sf."status" <> 'WAIVED'
              AND NOT EXISTS (SELECT 1 FROM "JournalEntry" je WHERE je."sourceType" = 'INVOICE' AND je."sourceId" = sf."id")
          `,
          prisma.payment.count({ where: { organizationId: ctx.organizationId } }),
          prisma.$queryRaw<Array<{ count: number }>>`
            SELECT COUNT(*)::int AS count FROM "Payment" p
            WHERE p."organizationId" = ${ctx.organizationId}
              AND NOT EXISTS (SELECT 1 FROM "PaymentAllocation" pa WHERE pa."paymentId" = p."id")
          `,
          prisma.$queryRaw<Array<{ count: number }>>`
            SELECT COUNT(*)::int AS count FROM "Payment" p
            WHERE p."organizationId" = ${ctx.organizationId}
              AND NOT EXISTS (SELECT 1 FROM "JournalEntry" je WHERE je."sourceType" = 'PAYMENT' AND je."sourceId" = p."id")
          `,
          prisma.journalEntryLine.aggregate({
            where: { entry: { organizationId: ctx.organizationId } },
            _sum: { debitCents: true, creditCents: true },
          }),
        ]);

      const totalDebitCents = lineTotals._sum.debitCents ?? 0;
      const totalCreditCents = lineTotals._sum.creditCents ?? 0;

      res.json({
        organizationId: ctx.organizationId,
        feeCount,
        feesMissingInvoiceJournal: feesMissingJe[0]?.count ?? 0,
        paymentCount,
        paymentsMissingAllocation: paymentsMissingAlloc[0]?.count ?? 0,
        paymentsMissingPaymentJournal: paymentsMissingJe[0]?.count ?? 0,
        totalDebitCents,
        totalCreditCents,
        isLedgerBalanced: totalDebitCents === totalCreditCents,
        readyForCutover:
          totalDebitCents === totalCreditCents &&
          (paymentsMissingAlloc[0]?.count ?? 0) === 0,
      });
    } catch (error) {
      next(error);
    }
  }
);

async function buildFeesFinancialSummary(params: {
  organizationId: string;
  schoolFilterId?: string;
  academicYearId?: string;
  assignedClassIds?: string[];
  assignedSectionIds?: string[];
}) {
  const feeWhere: Prisma.StudentFeeWhereInput = {
    ...(params.schoolFilterId
      ? {
          OR: [
            { collectionOwnerSchoolId: params.schoolFilterId },
            { collectionOwnerSchoolId: null, schoolId: params.schoolFilterId },
          ],
        }
      : { organizationId: params.organizationId }),
    ...(params.academicYearId ? { academicYearId: params.academicYearId } : {}),
    ...(params.assignedClassIds?.length || params.assignedSectionIds?.length
      ? {
          enrollment: {
            ...(params.assignedClassIds?.length ? { classGroupId: { in: params.assignedClassIds } } : {}),
            ...(params.assignedSectionIds?.length ? { sectionId: { in: params.assignedSectionIds } } : {}),
          },
        }
      : {}),
  };

  const [fees, allocations, reversals] = await Promise.all([
    prisma.studentFee.findMany({
      where: feeWhere,
      select: {
        type: true,
        status: true,
        amount: true,
        discountAmount: true,
        paidAmount: true,
        amountCents: true,
        discountCents: true,
        paidCents: true,
      },
    }),
    prisma.paymentAllocation.findMany({
      where: {
        isVoided: false,
        payment: {
          voidedAt: null,
          studentFee: feeWhere,
        },
      },
      select: { paymentMethod: true, amountCents: true },
    }),
    prisma.paymentReversal.findMany({
      where: {
        ...(params.schoolFilterId ? { schoolId: params.schoolFilterId } : { organizationId: params.organizationId }),
      },
      select: { reversedCents: true },
    }),
  ]);

  const byCategory = new Map<string, { type: string; grossCents: number; discountCents: number; waivedCents: number; paidCents: number; outstandingCents: number; count: number }>();
  let totalGrossCents = 0;
  let totalDiscountCents = 0;
  let totalWaivedCents = 0;
  let totalPaidCents = 0;
  let totalOutstandingCents = 0;

  for (const f of fees) {
    const gross = f.amountCents > 0 ? f.amountCents : f.amount * 100;
    const disc = f.discountCents > 0 ? f.discountCents : f.discountAmount * 100;
    const paid = f.paidCents > 0 ? f.paidCents : f.paidAmount * 100;
    const waived = f.status === "WAIVED" ? Math.max(gross - disc, 0) : 0;
    const net = f.status === "WAIVED" ? 0 : Math.max(gross - disc, 0);
    const out = Math.max(net - paid, 0);

    totalGrossCents += gross;
    totalDiscountCents += disc;
    totalWaivedCents += waived;
    totalPaidCents += paid;
    totalOutstandingCents += out;

    const cur = byCategory.get(f.type) ?? { type: f.type, grossCents: 0, discountCents: 0, waivedCents: 0, paidCents: 0, outstandingCents: 0, count: 0 };
    cur.grossCents += gross;
    cur.discountCents += disc;
    cur.waivedCents += waived;
    cur.paidCents += paid;
    cur.outstandingCents += out;
    cur.count += 1;
    byCategory.set(f.type, cur);
  }

  const byMethodMap = new Map<string, { paymentMethod: string; amountCents: number; count: number }>();
  for (const a of allocations) {
    const cur = byMethodMap.get(a.paymentMethod) ?? { paymentMethod: a.paymentMethod, amountCents: 0, count: 0 };
    cur.amountCents += a.amountCents;
    cur.count += 1;
    byMethodMap.set(a.paymentMethod, cur);
  }

  const totalReversedCents = reversals.reduce((s, r) => s + r.reversedCents, 0);

  return {
    totals: {
      invoiceCount: fees.length,
      grossCents: totalGrossCents,
      discountCents: totalDiscountCents,
      waivedCents: totalWaivedCents,
      paidCents: totalPaidCents,
      outstandingCents: totalOutstandingCents,
      reversalCount: reversals.length,
      reversedCents: totalReversedCents,
    },
    byCategory: Array.from(byCategory.values()),
    byPaymentMethod: Array.from(byMethodMap.values()),
  };
}

feesExtendedRouter.get(
  "/fees/reports/summary",
  requireAuth,
  requireRole("SCHOOL_ADMIN", "ACCOUNTANT", "SUPER_ADMIN"),
  async (req, res, next) => {
    try {
      const ctx = await resolveBranchAndScope(req.authUser!.id);
      const isGlobal = ctx.user.role === "SUPER_ADMIN" || ctx.isCentralAccountant;
      const requestedSchoolId = req.query.schoolId ? String(req.query.schoolId) : undefined;
      const schoolFilterId = isGlobal ? requestedSchoolId : ctx.school?.id;
      if (!isGlobal && !schoolFilterId) throw new HttpError(403, "Branch context required.");

      const academicYearId = req.query.academicYearId ? String(req.query.academicYearId) : undefined;
      const summary = await buildFeesFinancialSummary({
        organizationId: ctx.organizationId,
        schoolFilterId,
        academicYearId,
        assignedClassIds: ctx.assignedClassIds ?? undefined,
        assignedSectionIds: ctx.assignedSectionIds ?? undefined,
      });
      res.json(summary);
    } catch (error) {
      next(error);
    }
  }
);

feesExtendedRouter.get(
  "/fees/reports/summary.csv",
  requireAuth,
  requireRole("SCHOOL_ADMIN", "ACCOUNTANT", "SUPER_ADMIN"),
  async (req, res, next) => {
    try {
      const ctx = await resolveBranchAndScope(req.authUser!.id);
      const isGlobal = ctx.user.role === "SUPER_ADMIN" || ctx.isCentralAccountant;
      const requestedSchoolId = req.query.schoolId ? String(req.query.schoolId) : undefined;
      const schoolFilterId = isGlobal ? requestedSchoolId : ctx.school?.id;
      if (!isGlobal && !schoolFilterId) throw new HttpError(403, "Branch context required.");

      const academicYearId = req.query.academicYearId ? String(req.query.academicYearId) : undefined;
      const summary = await buildFeesFinancialSummary({
        organizationId: ctx.organizationId,
        schoolFilterId,
        academicYearId,
        assignedClassIds: ctx.assignedClassIds ?? undefined,
        assignedSectionIds: ctx.assignedSectionIds ?? undefined,
      });

      const lines = [
        "Section,Key,Count,GrossUSD,DiscountUSD,WaivedUSD,PaidUSD,OutstandingUSD",
        ...summary.byCategory.map(
          (c) =>
            `CATEGORY,${c.type},${c.count},${(c.grossCents / 100).toFixed(2)},${(c.discountCents / 100).toFixed(2)},${(c.waivedCents / 100).toFixed(2)},${(c.paidCents / 100).toFixed(2)},${(c.outstandingCents / 100).toFixed(2)}`
        ),
        ...summary.byPaymentMethod.map(
          (m) => `PAYMENT_METHOD,${m.paymentMethod},${m.count},0.00,0.00,0.00,${(m.amountCents / 100).toFixed(2)},0.00`
        ),
        `REVERSALS,TOTAL,${summary.totals.reversalCount},0.00,0.00,0.00,${(summary.totals.reversedCents / 100).toFixed(2)},0.00`,
      ];

      res.setHeader("Content-Type", "text/csv; charset=utf-8");
      res.setHeader("Content-Disposition", `attachment; filename="fees-financial-summary.csv"`);
      res.send(lines.join("\n"));
    } catch (error) {
      next(error);
    }
  }
);
