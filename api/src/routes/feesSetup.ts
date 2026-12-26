import { Prisma, StudentFeeArrangementType } from "@prisma/client";
import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { HttpError } from "../middleware/error.js";
import { assertAdminBranchAccess } from "../lib/branchAuthorization.js";
import { levelLabel } from "../lib/levels.js";
import { writeAudit } from "../lib/audit.js";
import {
  ACADEMIC_MONTHS,
  generateMonthlyInvoicesForEnrollment,
  resolveEffectiveBaseFee,
} from "../lib/feesSetup.js";
import { getBranchExitFeeConfig, saveBranchExitFeeConfig } from "../lib/exitFeeConfig.js";
import {
  getBranchDocumentIssuanceFeeConfig,
  saveBranchDocumentIssuanceFeeConfig,
} from "../lib/documentIssuanceFeeConfig.js";

export const feesSetupRouter = Router();

async function resolveSetupSchool(userId: string, role: string, requestedSchoolId?: string) {
  if (role === "SUPER_ADMIN") {
    const school = requestedSchoolId
      ? await prisma.school.findUnique({ where: { id: requestedSchoolId } })
      : await prisma.school.findFirst({ where: { isActive: true }, orderBy: { name: "asc" } });
    if (!school) throw new HttpError(404, "Branch not found.");
    return school;
  }

  const user = await prisma.user.findUnique({ where: { id: userId }, select: { schoolId: true } });
  const targetSchoolId = requestedSchoolId || user?.schoolId;
  if (!targetSchoolId) {
    throw new HttpError(403, "No authorized branch assigned to your account.");
  }
  if (role === "ACCOUNTANT") {
    const accBranch = await prisma.accountantSchool.findFirst({
      where: {
        schoolId: targetSchoolId,
        status: "ACTIVE",
        accountant: { userId, status: "ACTIVE" },
      },
      select: { id: true },
    });
    if (!accBranch && user?.schoolId !== targetSchoolId) {
      throw new HttpError(403, "Accountant does not have access to this branch.");
    }
  } else {
    await assertAdminBranchAccess(userId, targetSchoolId);
  }
  const school = await prisma.school.findUnique({ where: { id: targetSchoolId } });
  if (!school || !school.isActive) throw new HttpError(403, "Branch is inactive or not found.");
  return school;
}

const otherFeeItemSchema = z.object({
  title: z.string().trim().min(1).max(60),
  amount: z.number().int().min(0),
});

const upsertFeeStructureSchema = z.object({
  schoolId: z.string().optional(),
  academicYearId: z.string().min(1),
  classGroupId: z.string().min(1),
  monthlyFee: z.number().int().positive("Monthly fee must be a positive amount."),
  admissionFee: z.number().int().min(0).default(0),
  examFee: z.number().int().min(0).default(0),
  otherFees: z.array(otherFeeItemSchema).optional(),
  chargeableMonths: z.array(z.enum(ACADEMIC_MONTHS)).min(1, "Select at least one chargeable month."),
  chargeAdmissionMonth: z.boolean().default(true),
  dueDayOfMonth: z.number().int().min(1).max(28).default(5),
  effectiveFrom: z.string().optional().nullable(),
});

// 1. Get Fees Setup for a Branch & Academic Year
feesSetupRouter.get(
  "/fees-setup",
  requireAuth,
  requireRole("SCHOOL_ADMIN", "SUPER_ADMIN"),
  async (req, res, next) => {
    try {
      const requestedSchoolId = typeof req.query.schoolId === "string" ? req.query.schoolId.trim() : undefined;
      const isSuperAdmin = req.authUser!.role === "SUPER_ADMIN";
      const school = await resolveSetupSchool(req.authUser!.id, req.authUser!.role, requestedSchoolId);

      const branches = isSuperAdmin
        ? await prisma.school.findMany({ where: { isActive: true }, select: { id: true, name: true }, orderBy: { name: "asc" } })
        : [{ id: school.id, name: school.name }];

      let globalOverview: Array<{
        branchId: string;
        branchName: string;
        configuredClasses: number;
        totalClasses: number;
      }> = [];
      if (isSuperAdmin) {
        const [allClasses, allStructures] = await Promise.all([
          prisma.classGroup.groupBy({ by: ["schoolId"], _count: { _all: true } }),
          prisma.classFeeStructure.groupBy({ by: ["schoolId"], _count: { _all: true } }),
        ]);
        const clsMap = new Map(allClasses.map((r) => [r.schoolId, r._count._all]));
        const strMap = new Map(allStructures.map((r) => [r.schoolId, r._count._all]));
        globalOverview = branches.map((b) => ({
          branchId: b.id,
          branchName: b.name,
          configuredClasses: strMap.get(b.id) || 0,
          totalClasses: clsMap.get(b.id) || 0,
        }));
      }

      const academicYears = await prisma.academicYear.findMany({
        where: { schoolId: school.id },
        orderBy: { startDate: "desc" },
        select: { id: true, name: true, startDate: true, endDate: true, isCurrent: true },
      });

      const requestedYearId = typeof req.query.academicYearId === "string" ? req.query.academicYearId.trim() : "";
      const selectedYear =
        (requestedYearId ? academicYears.find((y) => y.id === requestedYearId) : undefined) ||
        academicYears.find((y) => y.isCurrent) ||
        academicYears[0] ||
        null;

      if (!selectedYear) {
        res.json({
          readOnly: isSuperAdmin,
          school: { id: school.id, name: school.name },
          branches,
          globalOverview,
          academicYears: [],
          selectedAcademicYearId: null,
          months: ACADEMIC_MONTHS,
          classes: [],
        });
        return;
      }

      const [classGroups, structures, invoiceCounts, enrollmentCounts] = await Promise.all([
        prisma.classGroup.findMany({
          where: { schoolId: school.id, academicYearId: selectedYear.id },
          orderBy: { level: "asc" },
        }),
        prisma.classFeeStructure.findMany({
          where: { schoolId: school.id, academicYearId: selectedYear.id },
        }),
        prisma.studentFee.groupBy({
          by: ["enrollmentId"],
          where: { schoolId: school.id, academicYearId: selectedYear.id },
          _count: { _all: true },
        }),
        prisma.enrollment.findMany({
          where: { schoolId: school.id, academicYearId: selectedYear.id, status: "ACTIVE" },
          select: { id: true, classGroupId: true },
        }),
      ]);

      const structureMap = new Map(structures.map((s) => [s.classGroupId, s]));
      const invByEnrollment = new Map(invoiceCounts.map((r) => [r.enrollmentId, r._count._all]));

      const classes = classGroups.map((cg) => {
        const st = structureMap.get(cg.id) || null;
        const classEnrollments = enrollmentCounts.filter((e) => e.classGroupId === cg.id);
        const existingInvoicesCount = classEnrollments.reduce((sum, e) => sum + (invByEnrollment.get(e.id) || 0), 0);
        const chargeableMonths = st?.chargeableMonths ?? [...ACADEMIC_MONTHS];
        const monthlyFee = st?.monthlyFee ?? 0;

        return {
          classGroupId: cg.id,
          level: cg.level,
          label: levelLabel(cg.level),
          configured: Boolean(st),
          monthlyFee,
          admissionFee: st?.admissionFee ?? 0,
          examFee: st?.examFee ?? 0,
          otherFees: Array.isArray(st?.otherFees) ? st.otherFees : [],
          chargeableMonths,
          chargeAdmissionMonth: st?.chargeAdmissionMonth ?? true,
          dueDayOfMonth: st?.dueDayOfMonth ?? 5,
          effectiveFrom: st?.effectiveFrom ?? null,
          annualExpected: monthlyFee * chargeableMonths.length,
          activeEnrollmentsCount: classEnrollments.length,
          existingInvoicesCount,
          updatedAt: st?.updatedAt ?? null,
        };
      });

      res.json({
        readOnly: isSuperAdmin,
        school: { id: school.id, name: school.name },
        branches,
        globalOverview,
        academicYears,
        selectedAcademicYearId: selectedYear.id,
        months: ACADEMIC_MONTHS,
        classes,
      });
    } catch (error) {
      next(error);
    }
  },
);

// 10. Branch-Specific Primary & Secondary Student Exit Fee Configuration
feesSetupRouter.get(
  "/fees/setup/exit-fee",
  requireAuth,
  requireRole("SCHOOL_ADMIN", "SUPER_ADMIN"),
  async (req, res, next) => {
    try {
      const requestedSchoolId = typeof req.query.schoolId === "string" ? req.query.schoolId : undefined;
      const school = await resolveSetupSchool(req.authUser!.id, req.authUser!.role, requestedSchoolId);
      const config = await getBranchExitFeeConfig(school.id);
      res.json({
        school: { id: school.id, name: school.name, code: school.code, type: school.type },
        config,
      });
    } catch (error) {
      next(error);
    }
  },
);

feesSetupRouter.put(
  "/fees/setup/exit-fee",
  requireAuth,
  requireRole("SCHOOL_ADMIN", "SUPER_ADMIN"),
  async (req, res, next) => {
    try {
      const body = z
        .object({
          schoolId: z.string().optional(),
          primaryExitFeeCents: z.number().int().min(0).max(100_000_00),
          secondaryExitFeeCents: z.number().int().min(0).max(100_000_00),
          currency: z.string().trim().min(1).max(10).default("USD"),
        })
        .safeParse(req.body);

      if (!body.success) {
        throw new HttpError(400, body.error.issues[0]?.message || "Invalid exit fee configuration.");
      }

      const school = await resolveSetupSchool(req.authUser!.id, req.authUser!.role, body.data.schoolId);
      const actor = await prisma.user.findUnique({
        where: { id: req.authUser!.id },
        select: { firstName: true, lastName: true },
      });
      const actorName = actor ? `${actor.firstName} ${actor.lastName}`.trim() : req.authUser!.role;

      const updated = await saveBranchExitFeeConfig({
        schoolId: school.id,
        primaryExitFeeCents: body.data.primaryExitFeeCents,
        secondaryExitFeeCents: body.data.secondaryExitFeeCents,
        currency: body.data.currency,
        updatedAt: new Date().toISOString(),
        updatedByUserId: req.authUser!.id,
        updatedByName: actorName,
      });

      await writeAudit({
        schoolId: school.id,
        actorUserId: req.authUser!.id,
        action: "EXIT_FEE_CONFIG_UPDATED",
        entityType: "School",
        entityId: school.id,
        summary: `Updated branch exit fee defaults for ${school.name}: Primary=$${(updated.primaryExitFeeCents / 100).toFixed(2)}, Secondary=$${(updated.secondaryExitFeeCents / 100).toFixed(2)}.`,
      });

      res.json({
        school: { id: school.id, name: school.name, code: school.code, type: school.type },
        config: updated,
      });
    } catch (error) {
      next(error);
    }
  },
);

// 2. Save / Update Class Fee Structure — SCHOOL_ADMIN ONLY for their authorized branch
feesSetupRouter.put(
  "/fees-setup",
  requireAuth,
  requireRole("SCHOOL_ADMIN"),
  async (req, res, next) => {
    try {
      const parsed = upsertFeeStructureSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new HttpError(400, parsed.error.errors.map((e) => e.message).join(", "));
      }

      const d = parsed.data;
      const school = await resolveSetupSchool(req.authUser!.id, req.authUser!.role, d.schoolId);

      const classGroup = await prisma.classGroup.findFirst({
        where: { id: d.classGroupId, schoolId: school.id, academicYearId: d.academicYearId },
        include: { academicYear: { select: { name: true } } },
      });
      if (!classGroup) {
        throw new HttpError(404, "Class not found for this branch and academic year.");
      }

      const uniqueMonths = [...new Set(d.chargeableMonths)];
      const effectiveFromDate = d.effectiveFrom ? new Date(d.effectiveFrom) : null;
      const otherFeesJson = d.otherFees && d.otherFees.length > 0 ? d.otherFees : Prisma.JsonNull;

      const existing = await prisma.classFeeStructure.findUnique({
        where: {
          schoolId_academicYearId_classGroupId: {
            schoolId: school.id,
            academicYearId: d.academicYearId,
            classGroupId: d.classGroupId,
          },
        },
      });

      const saved = await prisma.classFeeStructure.upsert({
        where: {
          schoolId_academicYearId_classGroupId: {
            schoolId: school.id,
            academicYearId: d.academicYearId,
            classGroupId: d.classGroupId,
          },
        },
        create: {
          schoolId: school.id,
          academicYearId: d.academicYearId,
          classGroupId: d.classGroupId,
          monthlyFee: d.monthlyFee,
          admissionFee: d.admissionFee,
          examFee: d.examFee,
          otherFees: otherFeesJson,
          chargeableMonths: uniqueMonths,
          chargeAdmissionMonth: d.chargeAdmissionMonth,
          dueDayOfMonth: d.dueDayOfMonth,
          effectiveFrom: effectiveFromDate && !Number.isNaN(effectiveFromDate.getTime()) ? effectiveFromDate : null,
          updatedByUserId: req.authUser!.id,
        },
        update: {
          monthlyFee: d.monthlyFee,
          admissionFee: d.admissionFee,
          examFee: d.examFee,
          otherFees: otherFeesJson,
          chargeableMonths: uniqueMonths,
          chargeAdmissionMonth: d.chargeAdmissionMonth,
          dueDayOfMonth: d.dueDayOfMonth,
          effectiveFrom: effectiveFromDate && !Number.isNaN(effectiveFromDate.getTime()) ? effectiveFromDate : null,
          updatedByUserId: req.authUser!.id,
        },
      });

      await writeAudit({
        schoolId: school.id,
        actorUserId: req.authUser!.id,
        action: "FEES_STRUCTURE_UPDATE",
        entityType: "ClassFeeStructure",
        entityId: saved.id,
        summary: `${levelLabel(classGroup.level)} (${classGroup.academicYear.name}): monthlyFee ${existing ? `${existing.monthlyFee} -> ` : ""}${saved.monthlyFee} USD, admissionFee=${saved.admissionFee}, examFee=${saved.examFee}, ${uniqueMonths.length} chargeable months`,
      });

      res.json({
        ...saved,
        annualExpected: saved.monthlyFee * saved.chargeableMonths.length,
      });
    } catch (error) {
      next(error);
    }
  },
);

// 10. Branch-Specific Primary & Secondary Student Exit Fee Configuration
feesSetupRouter.get(
  "/fees/setup/exit-fee",
  requireAuth,
  requireRole("SCHOOL_ADMIN", "SUPER_ADMIN"),
  async (req, res, next) => {
    try {
      const requestedSchoolId = typeof req.query.schoolId === "string" ? req.query.schoolId : undefined;
      const school = await resolveSetupSchool(req.authUser!.id, req.authUser!.role, requestedSchoolId);
      const config = await getBranchExitFeeConfig(school.id);
      res.json({
        school: { id: school.id, name: school.name, code: school.code, type: school.type },
        config,
      });
    } catch (error) {
      next(error);
    }
  },
);

feesSetupRouter.put(
  "/fees/setup/exit-fee",
  requireAuth,
  requireRole("SCHOOL_ADMIN", "SUPER_ADMIN"),
  async (req, res, next) => {
    try {
      const body = z
        .object({
          schoolId: z.string().optional(),
          primaryExitFeeCents: z.number().int().min(0).max(100_000_00),
          secondaryExitFeeCents: z.number().int().min(0).max(100_000_00),
          currency: z.string().trim().min(1).max(10).default("USD"),
        })
        .safeParse(req.body);

      if (!body.success) {
        throw new HttpError(400, body.error.issues[0]?.message || "Invalid exit fee configuration.");
      }

      const school = await resolveSetupSchool(req.authUser!.id, req.authUser!.role, body.data.schoolId);
      const actor = await prisma.user.findUnique({
        where: { id: req.authUser!.id },
        select: { firstName: true, lastName: true },
      });
      const actorName = actor ? `${actor.firstName} ${actor.lastName}`.trim() : req.authUser!.role;

      const updated = await saveBranchExitFeeConfig({
        schoolId: school.id,
        primaryExitFeeCents: body.data.primaryExitFeeCents,
        secondaryExitFeeCents: body.data.secondaryExitFeeCents,
        currency: body.data.currency,
        updatedAt: new Date().toISOString(),
        updatedByUserId: req.authUser!.id,
        updatedByName: actorName,
      });

      await writeAudit({
        schoolId: school.id,
        actorUserId: req.authUser!.id,
        action: "EXIT_FEE_CONFIG_UPDATED",
        entityType: "School",
        entityId: school.id,
        summary: `Updated branch exit fee defaults for ${school.name}: Primary=$${(updated.primaryExitFeeCents / 100).toFixed(2)}, Secondary=$${(updated.secondaryExitFeeCents / 100).toFixed(2)}.`,
      });

      res.json({
        school: { id: school.id, name: school.name, code: school.code, type: school.type },
        config: updated,
      });
    } catch (error) {
      next(error);
    }
  },
);

// 3. Apply Class Fee Structure to Active Enrollments — SCHOOL_ADMIN ONLY
feesSetupRouter.post(
  "/fees-setup/apply",
  requireAuth,
  requireRole("SCHOOL_ADMIN"),
  async (req, res, next) => {
    try {
      const schema = z.object({
        schoolId: z.string().optional(),
        academicYearId: z.string().min(1),
        classGroupId: z.string().min(1),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) throw new HttpError(400, "academicYearId and classGroupId are required.");

      const d = parsed.data;
      const school = await resolveSetupSchool(req.authUser!.id, req.authUser!.role, d.schoolId);

      const enrollments = await prisma.enrollment.findMany({
        where: { schoolId: school.id, academicYearId: d.academicYearId, classGroupId: d.classGroupId, status: "ACTIVE" },
        select: { id: true },
      });

      let invoicesCreated = 0;
      await prisma.$transaction(async (tx) => {
        for (const enr of enrollments) {
          const created = await generateMonthlyInvoicesForEnrollment(tx, {
            enrollmentId: enr.id,
            includeAdmissionFee: true,
          });
          invoicesCreated += created.length;
        }
      });

      await writeAudit({
        schoolId: school.id,
        actorUserId: req.authUser!.id,
        action: "FEES_STRUCTURE_APPLY",
        entityType: "ClassGroup",
        entityId: d.classGroupId,
        summary: `Applied fee structure to ${enrollments.length} active enrollment(s), generated ${invoicesCreated} new monthly invoice(s)`,
      });

      res.json({
        ok: true,
        enrollmentsProcessed: enrollments.length,
        invoicesCreated,
      });
    } catch (error) {
      next(error);
    }
  },
);

// 10. Branch-Specific Primary & Secondary Student Exit Fee Configuration
feesSetupRouter.get(
  "/fees/setup/exit-fee",
  requireAuth,
  requireRole("SCHOOL_ADMIN", "SUPER_ADMIN"),
  async (req, res, next) => {
    try {
      const requestedSchoolId = typeof req.query.schoolId === "string" ? req.query.schoolId : undefined;
      const school = await resolveSetupSchool(req.authUser!.id, req.authUser!.role, requestedSchoolId);
      const config = await getBranchExitFeeConfig(school.id);
      res.json({
        school: { id: school.id, name: school.name, code: school.code, type: school.type },
        config,
      });
    } catch (error) {
      next(error);
    }
  },
);

feesSetupRouter.put(
  "/fees/setup/exit-fee",
  requireAuth,
  requireRole("SCHOOL_ADMIN", "SUPER_ADMIN"),
  async (req, res, next) => {
    try {
      const body = z
        .object({
          schoolId: z.string().optional(),
          primaryExitFeeCents: z.number().int().min(0).max(100_000_00),
          secondaryExitFeeCents: z.number().int().min(0).max(100_000_00),
          currency: z.string().trim().min(1).max(10).default("USD"),
        })
        .safeParse(req.body);

      if (!body.success) {
        throw new HttpError(400, body.error.issues[0]?.message || "Invalid exit fee configuration.");
      }

      const school = await resolveSetupSchool(req.authUser!.id, req.authUser!.role, body.data.schoolId);
      const actor = await prisma.user.findUnique({
        where: { id: req.authUser!.id },
        select: { firstName: true, lastName: true },
      });
      const actorName = actor ? `${actor.firstName} ${actor.lastName}`.trim() : req.authUser!.role;

      const updated = await saveBranchExitFeeConfig({
        schoolId: school.id,
        primaryExitFeeCents: body.data.primaryExitFeeCents,
        secondaryExitFeeCents: body.data.secondaryExitFeeCents,
        currency: body.data.currency,
        updatedAt: new Date().toISOString(),
        updatedByUserId: req.authUser!.id,
        updatedByName: actorName,
      });

      await writeAudit({
        schoolId: school.id,
        actorUserId: req.authUser!.id,
        action: "EXIT_FEE_CONFIG_UPDATED",
        entityType: "School",
        entityId: school.id,
        summary: `Updated branch exit fee defaults for ${school.name}: Primary=$${(updated.primaryExitFeeCents / 100).toFixed(2)}, Secondary=$${(updated.secondaryExitFeeCents / 100).toFixed(2)}.`,
      });

      res.json({
        school: { id: school.id, name: school.name, code: school.code, type: school.type },
        config: updated,
      });
    } catch (error) {
      next(error);
    }
  },
);

// 4. Class Fee Overview (Auto-retrieves existing Class Fee Setup for ClassGroupPage)
feesSetupRouter.get(
  "/fees-setup/classes/:classGroupId",
  requireAuth,
  requireRole("SCHOOL_ADMIN", "SUPER_ADMIN"),
  async (req, res, next) => {
    try {
      const classGroupId = String(req.params.classGroupId);
      const classGroup = await prisma.classGroup.findUnique({
        where: { id: classGroupId },
        include: {
          academicYear: { select: { id: true, name: true, startDate: true, endDate: true } },
          sections: { orderBy: { name: "asc" } },
        },
      });
      if (!classGroup) throw new HttpError(404, "Class not found.");

      await resolveSetupSchool(req.authUser!.id, req.authUser!.role, classGroup.schoolId);

      const [structure, overrides] = await Promise.all([
        prisma.classFeeStructure.findUnique({
          where: {
            schoolId_academicYearId_classGroupId: {
              schoolId: classGroup.schoolId,
              academicYearId: classGroup.academicYearId,
              classGroupId: classGroup.id,
            },
          },
        }),
        prisma.sectionFeeOverride.findMany({
          where: { classGroupId: classGroup.id, academicYearId: classGroup.academicYearId },
        }),
      ]);

      const overrideMap = new Map(overrides.map((o) => [o.sectionId, o]));

      res.json({
        readOnly: req.authUser!.role === "SUPER_ADMIN",
        classGroup: {
          id: classGroup.id,
          schoolId: classGroup.schoolId,
          academicYearId: classGroup.academicYearId,
          academicYearName: classGroup.academicYear.name,
          level: classGroup.level,
          label: levelLabel(classGroup.level),
        },
        classFeeSetup: structure
          ? {
              ...structure,
              annualExpected: structure.monthlyFee * structure.chargeableMonths.length,
            }
          : null,
        sections: classGroup.sections.map((sec) => {
          const ov = overrideMap.get(sec.id) || null;
          return {
            sectionId: sec.id,
            name: sec.name,
            hasOverride: Boolean(ov),
            effectiveMonthlyFee: ov?.monthlyFee ?? structure?.monthlyFee ?? 0,
            override: ov,
          };
        }),
      });
    } catch (error) {
      next(error);
    }
  },
);

// 10. Branch-Specific Primary & Secondary Student Exit Fee Configuration
feesSetupRouter.get(
  "/fees/setup/exit-fee",
  requireAuth,
  requireRole("SCHOOL_ADMIN", "SUPER_ADMIN"),
  async (req, res, next) => {
    try {
      const requestedSchoolId = typeof req.query.schoolId === "string" ? req.query.schoolId : undefined;
      const school = await resolveSetupSchool(req.authUser!.id, req.authUser!.role, requestedSchoolId);
      const config = await getBranchExitFeeConfig(school.id);
      res.json({
        school: { id: school.id, name: school.name, code: school.code, type: school.type },
        config,
      });
    } catch (error) {
      next(error);
    }
  },
);

feesSetupRouter.put(
  "/fees/setup/exit-fee",
  requireAuth,
  requireRole("SCHOOL_ADMIN", "SUPER_ADMIN"),
  async (req, res, next) => {
    try {
      const body = z
        .object({
          schoolId: z.string().optional(),
          primaryExitFeeCents: z.number().int().min(0).max(100_000_00),
          secondaryExitFeeCents: z.number().int().min(0).max(100_000_00),
          currency: z.string().trim().min(1).max(10).default("USD"),
        })
        .safeParse(req.body);

      if (!body.success) {
        throw new HttpError(400, body.error.issues[0]?.message || "Invalid exit fee configuration.");
      }

      const school = await resolveSetupSchool(req.authUser!.id, req.authUser!.role, body.data.schoolId);
      const actor = await prisma.user.findUnique({
        where: { id: req.authUser!.id },
        select: { firstName: true, lastName: true },
      });
      const actorName = actor ? `${actor.firstName} ${actor.lastName}`.trim() : req.authUser!.role;

      const updated = await saveBranchExitFeeConfig({
        schoolId: school.id,
        primaryExitFeeCents: body.data.primaryExitFeeCents,
        secondaryExitFeeCents: body.data.secondaryExitFeeCents,
        currency: body.data.currency,
        updatedAt: new Date().toISOString(),
        updatedByUserId: req.authUser!.id,
        updatedByName: actorName,
      });

      await writeAudit({
        schoolId: school.id,
        actorUserId: req.authUser!.id,
        action: "EXIT_FEE_CONFIG_UPDATED",
        entityType: "School",
        entityId: school.id,
        summary: `Updated branch exit fee defaults for ${school.name}: Primary=$${(updated.primaryExitFeeCents / 100).toFixed(2)}, Secondary=$${(updated.secondaryExitFeeCents / 100).toFixed(2)}.`,
      });

      res.json({
        school: { id: school.id, name: school.name, code: school.code, type: school.type },
        config: updated,
      });
    } catch (error) {
      next(error);
    }
  },
);

// 5. Section Financial Overview (Auto-retrieves Class Setup + Section Override + Enrolled Students Financial Table)
feesSetupRouter.get(
  "/fees-setup/sections/:sectionId",
  requireAuth,
  requireRole("SCHOOL_ADMIN", "SUPER_ADMIN"),
  async (req, res, next) => {
    try {
      const sectionId = String(req.params.sectionId);
      const section = await prisma.section.findUnique({
        where: { id: sectionId },
        include: {
          classGroup: {
            include: {
              academicYear: { select: { id: true, name: true, startDate: true, endDate: true, isCurrent: true } },
            },
          },
        },
      });
      if (!section) throw new HttpError(404, "Section not found.");

      const { classGroup } = section;
      await resolveSetupSchool(req.authUser!.id, req.authUser!.role, classGroup.schoolId);

      const [structure, sectionOverride, enrollments] = await Promise.all([
        prisma.classFeeStructure.findUnique({
          where: {
            schoolId_academicYearId_classGroupId: {
              schoolId: classGroup.schoolId,
              academicYearId: classGroup.academicYearId,
              classGroupId: classGroup.id,
            },
          },
        }),
        prisma.sectionFeeOverride.findUnique({
          where: {
            sectionId_academicYearId: {
              sectionId: section.id,
              academicYearId: classGroup.academicYearId,
            },
          },
        }),
        prisma.enrollment.findMany({
          where: classGroup.academicYear.isCurrent
            ? { sectionId: section.id, status: "ACTIVE" }
            : { sectionId: section.id, status: { in: ["ACTIVE", "PROMOTED", "RETAINED", "ALUMNI", "TRANSFERRED"] } },
          orderBy: { rollNumber: "asc" },
          include: {
            student: {
              include: {
                guardians: {
                  where: { status: "ACTIVE" },
                  include: {
                    guardian: {
                      select: { id: true, firstName: true, lastName: true, phone: true },
                    },
                  },
                  take: 1,
                },
              },
            },
            fees: {
              include: {
                payments: { where: { voidedAt: null }, orderBy: { createdAt: "desc" } },
              },
              orderBy: { createdAt: "desc" },
            },
            feeArrangements: {
              where: { isActive: true },
              orderBy: { createdAt: "desc" },
            },
          },
        }),
      ]);

      const effectiveConfig = structure
        ? resolveEffectiveBaseFee(structure, sectionOverride)
        : null;

      const students = enrollments.map((enr) => {
        const activeArr = enr.feeArrangements[0] || null;
        let applicableMonthlyFee = effectiveConfig?.monthlyFee ?? 0;
        let precedenceSource: "STUDENT_ARRANGEMENT" | "SECTION_OVERRIDE" | "CLASS_DEFAULT" =
          effectiveConfig?.source ?? "CLASS_DEFAULT";

        if (activeArr) {
          precedenceSource = "STUDENT_ARRANGEMENT";
          if (
            activeArr.arrangementType === "FREE_EDUCATION" ||
            activeArr.arrangementType === "TEMP_FREE" ||
            activeArr.arrangementType === "WAIVER"
          ) {
            applicableMonthlyFee = 0;
          } else if (activeArr.arrangementType === "PARTIAL_DISCOUNT") {
            const disc = activeArr.discountPercent
              ? Math.round((applicableMonthlyFee * activeArr.discountPercent) / 100)
              : (activeArr.discountAmount ?? 0);
            applicableMonthlyFee = Math.max(applicableMonthlyFee - disc, 0);
          } else if (activeArr.arrangementType === "SPECIAL_FEE") {
            applicableMonthlyFee = activeArr.specialMonthlyFee ?? applicableMonthlyFee;
          }
        }

        let totalExpected = 0;
        let totalPaid = 0;
        for (const f of enr.fees) {
          const net = f.status === "WAIVED" ? 0 : Math.max(f.amount - f.discountAmount, 0);
          totalExpected += net;
          totalPaid += f.paidAmount;
        }
        const outstandingBalance = Math.max(totalExpected - totalPaid, 0);
        const paymentStatus =
          enr.fees.length === 0
            ? "NO_FEES"
            : outstandingBalance === 0
              ? "PAID"
              : totalPaid > 0
                ? "PARTIAL"
                : "UNPAID";

        const primaryGuardian = enr.student.guardians[0];

        return {
          enrollmentId: enr.id,
          studentId: enr.student.id,
          permanentId: enr.student.secondaryPermanentId ?? enr.student.permanentId,
          name: `${enr.student.firstName} ${enr.student.fatherName} ${enr.student.grandfatherName}`.replace(/\s+/g, " ").trim(),
          rollNumber: enr.rollNumber,
          guardian: primaryGuardian
            ? {
                name: `${primaryGuardian.guardian.firstName} ${primaryGuardian.guardian.lastName}`.trim(),
                phone: primaryGuardian.guardian.phone,
                relationship: primaryGuardian.relationship,
              }
            : null,
          applicableMonthlyFee,
          precedenceSource,
          adjustment: activeArr,
          totalExpected,
          totalPaid,
          outstandingBalance,
          paymentStatus,
          invoicesCount: enr.fees.length,
          paymentsCount: enr.fees.reduce((sum, f) => sum + f.payments.length, 0),
          invoices: enr.fees.map((f) => {
            const amountCents = f.amountCents > 0 ? f.amountCents : f.amount * 100;
            const discountCents = f.discountCents > 0 ? f.discountCents : f.discountAmount * 100;
            const paidCents = f.paidCents > 0 ? f.paidCents : f.paidAmount * 100;
            const netCents = f.status === "WAIVED" ? 0 : Math.max(amountCents - discountCents, 0);
            const outstandingCents = Math.max(netCents - paidCents, 0);
            return {
              id: f.id,
              invoiceNumber: f.invoiceNumber || f.id,
              type: f.type,
              title: f.title,
              billingMonth: f.billingMonth,
              dueDate: f.dueDate,
              status: f.status,
              netCents,
              paidCents,
              outstandingCents,
            };
          }),
        };
      });

      res.json({
        readOnly: req.authUser!.role === "SUPER_ADMIN",
        section: {
          id: section.id,
          name: section.name,
          classGroupId: classGroup.id,
          classLabel: levelLabel(classGroup.level),
          schoolId: classGroup.schoolId,
          academicYearId: classGroup.academicYearId,
          academicYearName: classGroup.academicYear.name,
          academicYearStartDate: classGroup.academicYear.startDate.toISOString(),
          academicYearEndDate: classGroup.academicYear.endDate.toISOString(),
        },
        classFeeSetup: structure,
        sectionOverride,
        effectiveConfig,
        students,
      });
    } catch (error) {
      next(error);
    }
  },
);

// 10. Branch-Specific Primary & Secondary Student Exit Fee Configuration
feesSetupRouter.get(
  "/fees/setup/exit-fee",
  requireAuth,
  requireRole("SCHOOL_ADMIN", "SUPER_ADMIN"),
  async (req, res, next) => {
    try {
      const requestedSchoolId = typeof req.query.schoolId === "string" ? req.query.schoolId : undefined;
      const school = await resolveSetupSchool(req.authUser!.id, req.authUser!.role, requestedSchoolId);
      const config = await getBranchExitFeeConfig(school.id);
      res.json({
        school: { id: school.id, name: school.name, code: school.code, type: school.type },
        config,
      });
    } catch (error) {
      next(error);
    }
  },
);

feesSetupRouter.put(
  "/fees/setup/exit-fee",
  requireAuth,
  requireRole("SCHOOL_ADMIN", "SUPER_ADMIN"),
  async (req, res, next) => {
    try {
      const body = z
        .object({
          schoolId: z.string().optional(),
          primaryExitFeeCents: z.number().int().min(0).max(100_000_00),
          secondaryExitFeeCents: z.number().int().min(0).max(100_000_00),
          currency: z.string().trim().min(1).max(10).default("USD"),
        })
        .safeParse(req.body);

      if (!body.success) {
        throw new HttpError(400, body.error.issues[0]?.message || "Invalid exit fee configuration.");
      }

      const school = await resolveSetupSchool(req.authUser!.id, req.authUser!.role, body.data.schoolId);
      const actor = await prisma.user.findUnique({
        where: { id: req.authUser!.id },
        select: { firstName: true, lastName: true },
      });
      const actorName = actor ? `${actor.firstName} ${actor.lastName}`.trim() : req.authUser!.role;

      const updated = await saveBranchExitFeeConfig({
        schoolId: school.id,
        primaryExitFeeCents: body.data.primaryExitFeeCents,
        secondaryExitFeeCents: body.data.secondaryExitFeeCents,
        currency: body.data.currency,
        updatedAt: new Date().toISOString(),
        updatedByUserId: req.authUser!.id,
        updatedByName: actorName,
      });

      await writeAudit({
        schoolId: school.id,
        actorUserId: req.authUser!.id,
        action: "EXIT_FEE_CONFIG_UPDATED",
        entityType: "School",
        entityId: school.id,
        summary: `Updated branch exit fee defaults for ${school.name}: Primary=$${(updated.primaryExitFeeCents / 100).toFixed(2)}, Secondary=$${(updated.secondaryExitFeeCents / 100).toFixed(2)}.`,
      });

      res.json({
        school: { id: school.id, name: school.name, code: school.code, type: school.type },
        config: updated,
      });
    } catch (error) {
      next(error);
    }
  },
);

// 6. Save / Reset Optional Section-Specific Fee Override — SCHOOL_ADMIN ONLY
feesSetupRouter.put(
  "/fees-setup/sections/:sectionId",
  requireAuth,
  requireRole("SCHOOL_ADMIN"),
  async (req, res, next) => {
    try {
      const sectionId = String(req.params.sectionId);
      const section = await prisma.section.findUnique({
        where: { id: sectionId },
        include: { classGroup: true },
      });
      if (!section) throw new HttpError(404, "Section not found.");

      const school = await resolveSetupSchool(req.authUser!.id, req.authUser!.role, section.classGroup.schoolId);

      const schema = z.object({
        resetToClassDefault: z.boolean().optional(),
        monthlyFee: z.number().int().positive().nullable().optional(),
        admissionFee: z.number().int().min(0).nullable().optional(),
        examFee: z.number().int().min(0).nullable().optional(),
        useCustomMonths: z.boolean().default(false),
        chargeableMonths: z.array(z.enum(ACADEMIC_MONTHS)).optional(),
        chargeAdmissionMonth: z.boolean().nullable().optional(),
        effectiveFrom: z.string().optional().nullable(),
        reason: z.string().trim().max(250).optional(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) throw new HttpError(400, "Invalid section fee override values.");

      const d = parsed.data;
      if (d.resetToClassDefault) {
        await prisma.sectionFeeOverride.deleteMany({
          where: { sectionId: section.id, academicYearId: section.classGroup.academicYearId },
        });
        await writeAudit({
          schoolId: school.id,
          actorUserId: req.authUser!.id,
          action: "SECTION_FEE_OVERRIDE_RESET",
          entityType: "Section",
          entityId: section.id,
          summary: `Reset Section ${section.name} fee override back to Class default`,
        });
        res.json({ ok: true, reset: true });
        return;
      }

      const effectiveDate = d.effectiveFrom ? new Date(d.effectiveFrom) : null;
      const saved = await prisma.sectionFeeOverride.upsert({
        where: {
          sectionId_academicYearId: {
            sectionId: section.id,
            academicYearId: section.classGroup.academicYearId,
          },
        },
        create: {
          schoolId: school.id,
          academicYearId: section.classGroup.academicYearId,
          classGroupId: section.classGroupId,
          sectionId: section.id,
          monthlyFee: d.monthlyFee ?? null,
          admissionFee: d.admissionFee ?? null,
          examFee: d.examFee ?? null,
          useCustomMonths: d.useCustomMonths,
          chargeableMonths: d.useCustomMonths && d.chargeableMonths ? [...new Set(d.chargeableMonths)] : [],
          chargeAdmissionMonth: d.chargeAdmissionMonth ?? null,
          effectiveFrom: effectiveDate && !Number.isNaN(effectiveDate.getTime()) ? effectiveDate : null,
          reason: d.reason || null,
          updatedByUserId: req.authUser!.id,
        },
        update: {
          monthlyFee: d.monthlyFee ?? null,
          admissionFee: d.admissionFee ?? null,
          examFee: d.examFee ?? null,
          useCustomMonths: d.useCustomMonths,
          chargeableMonths: d.useCustomMonths && d.chargeableMonths ? [...new Set(d.chargeableMonths)] : [],
          chargeAdmissionMonth: d.chargeAdmissionMonth ?? null,
          effectiveFrom: effectiveDate && !Number.isNaN(effectiveDate.getTime()) ? effectiveDate : null,
          reason: d.reason || null,
          updatedByUserId: req.authUser!.id,
        },
      });

      await writeAudit({
        schoolId: school.id,
        actorUserId: req.authUser!.id,
        action: "SECTION_FEE_OVERRIDE",
        entityType: "SectionFeeOverride",
        entityId: saved.id,
        summary: `Updated Section ${section.name} fee override (monthlyFee=${saved.monthlyFee ?? "inherited"}): ${d.reason || "No reason specified"}`,
      });

      res.json(saved);
    } catch (error) {
      next(error);
    }
  },
);

// 7. Create Individual Student Fee Arrangement — SCHOOL_ADMIN ONLY
feesSetupRouter.post(
  "/enrollments/:enrollmentId/fee-arrangement",
  requireAuth,
  requireRole("SCHOOL_ADMIN"),
  async (req, res, next) => {
    try {
      const enrollmentId = String(req.params.enrollmentId);
      const enrollment = await prisma.enrollment.findUnique({
        where: { id: enrollmentId },
        include: { student: { select: { id: true, firstName: true, fatherName: true, permanentId: true } } },
      });
      if (!enrollment) throw new HttpError(404, "Enrollment not found.");

      const school = await resolveSetupSchool(req.authUser!.id, req.authUser!.role, enrollment.schoolId);

      const schema = z.object({
        arrangementType: z.enum(["FREE_EDUCATION", "PARTIAL_DISCOUNT", "SPECIAL_FEE", "TEMP_FREE", "WAIVER"]),
        discountPercent: z.number().int().min(1).max(100).nullable().optional(),
        discountAmount: z.number().int().min(1).nullable().optional(),
        specialMonthlyFee: z.number().int().min(0).nullable().optional(),
        respectNonChargeableMonths: z.boolean().default(true),
        effectiveFrom: z.string().optional(),
        effectiveTo: z.string().optional().nullable(),
        reason: z.string().trim().min(3, "Reason is required for student fee arrangements."),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) throw new HttpError(400, parsed.error.errors.map((e) => e.message).join(", "));

      const d = parsed.data;
      if (d.arrangementType === "PARTIAL_DISCOUNT" && !d.discountPercent && !d.discountAmount) {
        throw new HttpError(400, "Provide either discountPercent or discountAmount for Partial Discount.");
      }
      if (d.arrangementType === "SPECIAL_FEE" && (d.specialMonthlyFee === null || d.specialMonthlyFee === undefined)) {
        throw new HttpError(400, "Provide specialMonthlyFee for Special Fee arrangement.");
      }

      const effFrom = d.effectiveFrom ? new Date(d.effectiveFrom) : new Date();
      const effTo = d.effectiveTo ? new Date(d.effectiveTo) : null;
      if (effTo && effTo < effFrom) {
        throw new HttpError(400, "Effective To date cannot be before Effective From date.");
      }

      // FREE_EDUCATION requires Central Accountant + Super Admin approval via FeeApprovalRequest
      if (d.arrangementType === "FREE_EDUCATION" && req.authUser!.role !== "SUPER_ADMIN") {
        const pending = await prisma.$transaction(async (tx) => {
          const arrangement = await tx.studentFeeArrangement.create({
            data: {
              schoolId: school.id,
              enrollmentId: enrollment.id,
              studentId: enrollment.studentId,
              arrangementType: "FREE_EDUCATION",
              discountPercent: d.discountPercent ?? null,
              discountAmount: d.discountAmount ?? null,
              specialMonthlyFee: d.specialMonthlyFee ?? null,
              respectNonChargeableMonths: d.respectNonChargeableMonths,
              effectiveFrom: effFrom,
              effectiveTo: effTo,
              reason: d.reason,
              approvedByUserId: "PENDING_APPROVAL",
              isActive: false,
            },
          });

          const approvalRequest = await tx.feeApprovalRequest.create({
            data: {
              organizationId: school.organizationId,
              schoolId: school.id,
              studentId: enrollment.studentId,
              enrollmentId: enrollment.id,
              requestType: "FREE_EDUCATION",
              status: "PENDING_CENTRAL_ACCOUNTANT",
              requestedPercent: d.discountPercent ?? null,
              requestedAmountCents: d.discountAmount ? d.discountAmount * 100 : null,
              reason: d.reason,
              effectiveFrom: effFrom,
              expiresAt: effTo,
              requestedByUserId: req.authUser!.id,
              requestedByRole: req.authUser!.role,
              schoolAdminUserId: req.authUser!.id,
              schoolAdminAt: new Date(),
              auditTrail: [
                {
                  action: "SUBMITTED_BY_SCHOOL_ADMIN",
                  byUserId: req.authUser!.id,
                  byRole: req.authUser!.role,
                  at: new Date().toISOString(),
                  toStatus: "PENDING_CENTRAL_ACCOUNTANT",
                  note: d.reason,
                },
              ],
            },
          });

          return { arrangement, approvalRequest };
        });

        await writeAudit({
          schoolId: school.id,
          actorUserId: req.authUser!.id,
          action: "FEE_APPROVAL_REQUESTED",
          entityType: "FeeApprovalRequest",
          entityId: pending.approvalRequest.id,
          summary: `Requested FREE_EDUCATION approval for ${enrollment.student.firstName} ${enrollment.student.fatherName} (${enrollment.student.permanentId}): ${d.reason}`,
        });

        res.status(202).json({
          ...pending.arrangement,
          pendingApproval: true,
          approvalRequestId: pending.approvalRequest.id,
          approvalStatus: pending.approvalRequest.status,
        });
        return;
      }

      const arrangement = await prisma.$transaction(async (tx) => {
        await tx.studentFeeArrangement.updateMany({
          where: { enrollmentId: enrollment.id, isActive: true },
          data: { isActive: false },
        });
        return tx.studentFeeArrangement.create({
          data: {
            schoolId: school.id,
            enrollmentId: enrollment.id,
            studentId: enrollment.studentId,
            arrangementType: d.arrangementType as StudentFeeArrangementType,
            discountPercent: d.discountPercent ?? null,
            discountAmount: d.discountAmount ?? null,
            specialMonthlyFee: d.specialMonthlyFee ?? null,
            respectNonChargeableMonths: d.respectNonChargeableMonths,
            effectiveFrom: effFrom,
            effectiveTo: effTo,
            reason: d.reason,
            approvedByUserId: req.authUser!.id,
            isActive: true,
          },
        });
      });

      await writeAudit({
        schoolId: school.id,
        actorUserId: req.authUser!.id,
        action: "STUDENT_FEE_ARRANGEMENT_CREATE",
        entityType: "StudentFeeArrangement",
        entityId: arrangement.id,
        summary: `Approved ${d.arrangementType} for ${enrollment.student.firstName} ${enrollment.student.fatherName} (${enrollment.student.permanentId}): ${d.reason}`,
      });

      res.status(201).json(arrangement);
    } catch (error) {
      next(error);
    }
  },
);

// 8. Deactivate Individual Student Fee Arrangement — SCHOOL_ADMIN ONLY
feesSetupRouter.patch(
  "/fee-arrangements/:id/deactivate",
  requireAuth,
  requireRole("SCHOOL_ADMIN"),
  async (req, res, next) => {
    try {
      const id = String(req.params.id);
      const arr = await prisma.studentFeeArrangement.findUnique({ where: { id } });
      if (!arr) throw new HttpError(404, "Student fee arrangement not found.");
      const school = await resolveSetupSchool(req.authUser!.id, req.authUser!.role, arr.schoolId);

      const updated = await prisma.studentFeeArrangement.update({
        where: { id },
        data: { isActive: false },
      });

      await writeAudit({
        schoolId: school.id,
        actorUserId: req.authUser!.id,
        action: "STUDENT_FEE_ARRANGEMENT_DEACTIVATE",
        entityType: "StudentFeeArrangement",
        entityId: id,
        summary: `Deactivated ${arr.arrangementType} arrangement for student ${arr.studentId}`,
      });

      res.json(updated);
    } catch (error) {
      next(error);
    }
  },
);

// 9. Student Financial Profile (for School Admin & Super Admin oversight)
feesSetupRouter.get(
  "/students/:studentId/financial-profile",
  requireAuth,
  requireRole("SCHOOL_ADMIN", "SUPER_ADMIN"),
  async (req, res, next) => {
    try {
      const studentId = String(req.params.studentId);
      const student = await prisma.student.findUnique({
        where: { id: studentId },
        include: {
          enrollments: {
            orderBy: { createdAt: "desc" },
            include: {
              school: { select: { id: true, name: true } },
              academicYear: { select: { id: true, name: true } },
              classGroup: { select: { id: true, level: true } },
              section: { select: { id: true, name: true } },
              fees: {
                include: { payments: { where: { voidedAt: null }, orderBy: { createdAt: "desc" } } },
                orderBy: { createdAt: "desc" },
              },
              feeArrangements: { orderBy: { createdAt: "desc" } },
            },
          },
        },
      });
      if (!student) throw new HttpError(404, "Student not found.");

      const currentEnr = student.enrollments.find((e) => e.status === "ACTIVE") || student.enrollments[0];
      if (!currentEnr) {
        res.json({ student, enrollment: null, effectiveConfig: null, arrangements: [], invoices: [], payments: [], summary: { totalExpected: 0, totalPaid: 0, outstandingBalance: 0 } });
        return;
      }

      if (req.authUser!.role === "SCHOOL_ADMIN") {
        await assertAdminBranchAccess(req.authUser!.id, currentEnr.schoolId);
      }

      const [structure, sectionOverride] = await Promise.all([
        prisma.classFeeStructure.findUnique({
          where: {
            schoolId_academicYearId_classGroupId: {
              schoolId: currentEnr.schoolId,
              academicYearId: currentEnr.academicYearId,
              classGroupId: currentEnr.classGroupId,
            },
          },
        }),
        prisma.sectionFeeOverride.findUnique({
          where: {
            sectionId_academicYearId: {
              sectionId: currentEnr.sectionId,
              academicYearId: currentEnr.academicYearId,
            },
          },
        }),
      ]);

      const effectiveConfig = structure ? resolveEffectiveBaseFee(structure, sectionOverride) : null;
      const allInvoices = student.enrollments.flatMap((e) => e.fees);
      const invoices =
        req.authUser!.role === "SUPER_ADMIN"
          ? allInvoices
          : allInvoices.filter((f) => (f.collectionOwnerSchoolId ?? f.schoolId) === currentEnr.schoolId);

      const payments = invoices.flatMap((f) =>
        f.payments.map((p) => ({
          ...p,
          invoiceNumber: f.invoiceNumber || f.id,
          feeTitle: f.title,
        })),
      );

      let totalExpected = 0;
      let totalPaid = 0;
      for (const f of invoices) {
        if (f.status === "CANCELLED" || f.status === "WAIVED") continue;
        totalExpected += Math.max(f.amount - f.discountAmount, 0);
        totalPaid += f.paidAmount;
      }

      res.json({
        readOnly: req.authUser!.role === "SUPER_ADMIN",
        student: {
          id: student.id,
          permanentId: student.secondaryPermanentId ?? student.permanentId,
          name: `${student.firstName} ${student.fatherName} ${student.grandfatherName}`.replace(/\s+/g, " ").trim(),
        },
        enrollment: {
          id: currentEnr.id,
          schoolId: currentEnr.schoolId,
          schoolName: currentEnr.school.name,
          academicYearName: currentEnr.academicYear.name,
          classLabel: levelLabel(currentEnr.classGroup.level),
          sectionName: currentEnr.section.name,
          rollNumber: currentEnr.rollNumber,
        },
        effectiveConfig,
        arrangements: currentEnr.feeArrangements,
        invoices,
        payments,
        summary: {
          totalExpected,
          totalPaid,
          outstandingBalance: Math.max(totalExpected - totalPaid, 0),
        },
      });
    } catch (error) {
      next(error);
    }
  },
);

// 10. Branch-Specific Primary & Secondary Student Exit Fee Configuration
feesSetupRouter.get(
  "/fees/setup/exit-fee",
  requireAuth,
  requireRole("SCHOOL_ADMIN", "SUPER_ADMIN"),
  async (req, res, next) => {
    try {
      const requestedSchoolId = typeof req.query.schoolId === "string" ? req.query.schoolId : undefined;
      const school = await resolveSetupSchool(req.authUser!.id, req.authUser!.role, requestedSchoolId);
      const config = await getBranchExitFeeConfig(school.id);
      res.json({
        school: { id: school.id, name: school.name, code: school.code, type: school.type },
        config,
      });
    } catch (error) {
      next(error);
    }
  },
);

feesSetupRouter.put(
  "/fees/setup/exit-fee",
  requireAuth,
  requireRole("SCHOOL_ADMIN", "SUPER_ADMIN"),
  async (req, res, next) => {
    try {
      const body = z
        .object({
          schoolId: z.string().optional(),
          primaryExitFeeCents: z.number().int().min(0).max(100_000_00),
          secondaryExitFeeCents: z.number().int().min(0).max(100_000_00),
          currency: z.string().trim().min(1).max(10).default("USD"),
        })
        .safeParse(req.body);

      if (!body.success) {
        throw new HttpError(400, body.error.issues[0]?.message || "Invalid exit fee configuration.");
      }

      const school = await resolveSetupSchool(req.authUser!.id, req.authUser!.role, body.data.schoolId);
      const actor = await prisma.user.findUnique({
        where: { id: req.authUser!.id },
        select: { firstName: true, lastName: true },
      });
      const actorName = actor ? `${actor.firstName} ${actor.lastName}`.trim() : req.authUser!.role;

      const updated = await saveBranchExitFeeConfig({
        schoolId: school.id,
        primaryExitFeeCents: body.data.primaryExitFeeCents,
        secondaryExitFeeCents: body.data.secondaryExitFeeCents,
        currency: body.data.currency,
        updatedAt: new Date().toISOString(),
        updatedByUserId: req.authUser!.id,
        updatedByName: actorName,
      });

      await writeAudit({
        schoolId: school.id,
        actorUserId: req.authUser!.id,
        action: "EXIT_FEE_CONFIG_UPDATED",
        entityType: "School",
        entityId: school.id,
        summary: `Updated branch exit fee defaults for ${school.name}: Primary=$${(updated.primaryExitFeeCents / 100).toFixed(2)}, Secondary=$${(updated.secondaryExitFeeCents / 100).toFixed(2)}.`,
      });

      res.json({
        school: { id: school.id, name: school.name, code: school.code, type: school.type },
        config: updated,
      });
    } catch (error) {
      next(error);
    }
  },
);

// 11. Branch-Specific Official Document Issuance Fee Configuration (One Common Price for All 7 Documents)
feesSetupRouter.get(
  "/fees/setup/document-issuance-fee",
  requireAuth,
  requireRole("SCHOOL_ADMIN", "SUPER_ADMIN", "ACCOUNTANT"),
  async (req, res, next) => {
    try {
      const requestedSchoolId = typeof req.query.schoolId === "string" ? req.query.schoolId : undefined;
      const school = await resolveSetupSchool(req.authUser!.id, req.authUser!.role, requestedSchoolId);
      const config = await getBranchDocumentIssuanceFeeConfig(school.id);
      res.json({
        school: { id: school.id, name: school.name, code: school.code, type: school.type },
        config,
        readOnly: req.authUser!.role === "ACCOUNTANT" || req.authUser!.role === "SUPER_ADMIN",
      });
    } catch (error) {
      next(error);
    }
  },
);

feesSetupRouter.put(
  "/fees/setup/document-issuance-fee",
  requireAuth,
  requireRole("SCHOOL_ADMIN", "SUPER_ADMIN"),
  async (req, res, next) => {
    try {
      const body = z
        .object({
          schoolId: z.string().optional(),
          amountCents: z.number().int().min(0).max(100_000_00),
          currency: z.string().trim().min(1).max(10).default("USD"),
        })
        .safeParse(req.body);

      if (!body.success) {
        throw new HttpError(400, body.error.issues[0]?.message || "Invalid document issuance fee configuration.");
      }

      const school = await resolveSetupSchool(req.authUser!.id, req.authUser!.role, body.data.schoolId);
      const actor = await prisma.user.findUnique({
        where: { id: req.authUser!.id },
        select: { firstName: true, lastName: true },
      });
      const actorName = actor ? `${actor.firstName} ${actor.lastName}`.trim() : req.authUser!.role;

      const saved = await saveBranchDocumentIssuanceFeeConfig({
        schoolId: school.id,
        amountCents: body.data.amountCents,
        currency: body.data.currency,
        updatedAt: new Date().toISOString(),
        updatedByUserId: req.authUser!.id,
        updatedByName: actorName,
      });

      await writeAudit({
        schoolId: school.id,
        actorUserId: req.authUser!.id,
        action: "DOCUMENT_ISSUANCE_FEE_CONFIG_UPDATED",
        entityType: "School",
        entityId: school.id,
        summary: `Updated branch Official Document Issuance Fee to $${(saved.amountCents / 100).toFixed(2)} (${saved.currency}).`,
      });

      res.json({ school: { id: school.id, name: school.name, code: school.code, type: school.type }, config: saved });
    } catch (error) {
      next(error);
    }
  },
);
