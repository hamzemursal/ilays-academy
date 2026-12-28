import { createReadStream } from "node:fs";
import { access } from "node:fs/promises";
import { Prisma } from "@prisma/client";
import { Router } from "express";
import multer from "multer";
import { z } from "zod";
import { issueSetPasswordLink, syncLoginEmail } from "../lib/accountLink.js";
import { writeAudit } from "../lib/audit.js";
import { absoluteStoragePath } from "../lib/files.js";
import { applyExternalTerm1ToExamination, loadExaminations, type PublishedMark, type TermAverage, type YearAverage } from "../lib/examAverages.js";
import { importStudentRows } from "../lib/studentImport.js";
import { readStudentSheet, writeStudentWorkbook } from "../lib/studentSheet.js";
import { levelLabel } from "../lib/levels.js";
import { assertPhotoSize, detectImage, guardianPhotoPath, storeStudentPhoto, studentPhotoPath } from "../lib/photos.js";
import { syncGuardianLifecycle } from "../lib/guardianLifecycle.js";
import { nextGuardianPublicId, nextStudentPermanentId } from "../lib/globalIds.js";
import {
  generateMonthlyInvoicesForEnrollment,
  resolveBillingScheduleForEnrollment,
  resolveEffectiveBaseFee,
  type StudentArrangementInput,
} from "../lib/feesSetup.js";
import { recordInvoicePayment } from "../lib/feesPayment.js";
import { prisma } from "../lib/prisma.js";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { HttpError } from "../middleware/error.js";
import { formatApiBranch } from "../lib/branchUtils.js";

const photoUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
});

const sheetUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 2 * 1024 * 1024, files: 1 },
});

const guardianInput = z.object({
  id: z.string().optional(),
  firstName: z.string().trim().min(2).optional(),
  lastName: z.string().trim().min(2).optional(),
  relationship: z.enum(["FATHER", "MOTHER", "GUARDIAN"]).optional(),
  phone: z.string().trim().max(30).optional().or(z.literal("")),
  email: z.string().email().optional().or(z.literal("")),
  nationalId: z.string().trim().optional().or(z.literal("")),
});

const studentSchema = z.object({
  firstName: z.string().trim().min(2),
  fatherName: z.string().trim().min(2),
  grandfatherName: z.string().trim().min(2),
  motherName: z.string().trim().max(120).optional().or(z.literal("")).nullable(),
  gender: z.enum(["MALE", "FEMALE"]),
  dateOfBirth: z.string().date(),
  admissionDate: z.string().date().optional().or(z.literal("")),
  phone: z.string().trim().optional().or(z.literal("")),
  nationalId: z.string().trim().optional().or(z.literal("")),
  nationality: z.string().trim().max(80).optional().or(z.literal("")),
  placeOfBirth: z.string().trim().max(120).optional().or(z.literal("")),
  address: z.string().trim().max(240).optional().or(z.literal("")),
  emergencyContactName: z.string().trim().max(120).optional().or(z.literal("")),
  emergencyContactPhone: z.string().trim().max(30).optional().or(z.literal("")),
  academicYearId: z.string().min(1),
  sectionId: z.string().min(1),
  guardian: guardianInput.optional().nullable(),
  guardians: z.array(guardianInput).max(5).optional(),
  firstMonthPayment: z.object({
    amountCents: z.number().int().positive(),
    paymentMethod: z.enum(["CASH", "ZAAD", "EDAHAB", "E_DAHAB", "SAHAL", "BANK_TRANSFER", "OTHER"]),
    transactionRef: z.string().trim().max(100).optional(),
    idempotencyKey: z.string().trim().min(4).max(128).optional(),
  }).optional().nullable(),
  previousSchoolId: z.string().trim().optional().or(z.literal("")),
  previousSchoolName: z.string().trim().max(120).optional().or(z.literal("")),
  previousClass: z.string().trim().max(40).optional().or(z.literal("")),
  leavingYear: z.string().trim().max(20).optional().or(z.literal("")),
  transferCertificateNo: z.string().trim().max(40).optional().or(z.literal("")),
  notes: z.string().trim().max(500).optional().or(z.literal("")),
  email: z.string().trim().email().optional().or(z.literal("")),
  feeSetup: z.object({
    arrangementType: z.enum(["NORMAL", "FREE_EDUCATION", "PARTIAL_DISCOUNT", "SPECIAL_FEE"]).optional(),
    discountPercent: z.number().int().min(1).max(100).optional().nullable(),
    discountAmount: z.number().int().min(1).optional().nullable(),
    specialMonthlyFee: z.number().int().min(0).optional().nullable(),
    arrangementReason: z.string().trim().max(300).optional(),
    admissionFeeDecision: z.enum(["UNPAID", "PAID_NOW", "WAIVED"]).optional(),
    admissionPaymentMethod: z.enum(["CASH", "ZAAD", "EDAHAB", "SAHAL", "BANK_TRANSFER", "OTHER"]).optional(),
    admissionTransactionRef: z.string().trim().max(100).optional(),
    firstMonthDecision: z.enum(["CHARGE_FULL", "WAIVE_FIRST_MONTH", "SPECIAL_DISCOUNT"]).optional(),
    firstMonthChargedAmount: z.number().int().min(0).optional().nullable(),
    firstMonthReason: z.string().trim().max(300).optional(),
  }).optional(),
});

const relationshipSchema = z.object({
  relationship: z.enum(["FATHER", "MOTHER", "GUARDIAN"]),
});

async function ensureStudentLoginEmail(
  student: { permanentId: string; firstName: string; fatherName: string },
  schoolId: string,
  email: string,
) {
  const existing = await prisma.user.findFirst({
    where: { role: "STUDENT", personKey: student.permanentId },
    select: { id: true },
  });
  if (existing) {
    await syncLoginEmail(existing.id, email);
    await prisma.user.update({
      where: { id: existing.id },
      data: { firstName: student.firstName, lastName: student.fatherName },
    });
    return;
  }
  const next = email.trim().toLowerCase();
  const taken = await prisma.user.findUnique({ where: { email: next }, select: { id: true } });
  if (taken) throw new HttpError(409, "This email is already used by another account.");
  await prisma.user.create({
    data: {
      email: next,
      role: "STUDENT",
      status: "INVITED",
      firstName: student.firstName,
      lastName: student.fatherName,
      schoolId,
      personKey: student.permanentId,
      isDemo: false,
    },
  });
}

async function schoolOfAdmin(userId: string) {
  const user = await prisma.user.findUnique({ where: { id: userId }, include: { school: true } });
  if (user?.role === "SUPER_ADMIN") {
    if (user.school?.isActive) return user.school;
    const school = await prisma.school.findFirst({ where: { isActive: true }, orderBy: { createdAt: "asc" } });
    if (!school) throw new HttpError(404, "No active school found.");
    return school;
  }
  if (!user?.school?.isActive) throw new HttpError(403, "You are not allowed to access this record.");
  return user.school;
}

async function nextValue(tx: Prisma.TransactionClient, key: string) {
  const rows = await tx.$queryRaw<Array<{ value: number }>>`
    INSERT INTO "IdSequence" ("id", "value") VALUES (${key}, 1)
    ON CONFLICT ("id") DO UPDATE SET "value" = "IdSequence"."value" + 1
    RETURNING "value"
  `;
  return rows[0].value;
}

async function nextStudentNumber(tx: Prisma.TransactionClient, schoolId: string) {
  const rows = await tx.enrollment.findMany({ where: { schoolId }, select: { studentNumber: true } });
  const highest = rows.reduce((max, row) => (/^\d+$/.test(row.studentNumber) ? Math.max(max, Number(row.studentNumber)) : max), 0);
  return String(highest + 1).padStart(5, "0");
}

async function nextRollNumber(tx: Prisma.TransactionClient, sectionId: string) {
  const highest = await tx.enrollment.aggregate({ where: { sectionId }, _max: { rollNumber: true } });
  return (highest._max.rollNumber ?? 0) + 1;
}

export const studentsRouter = Router();
studentsRouter.use("/students", requireAuth, requireRole("SCHOOL_ADMIN", "ACCOUNTANT", "SUPER_ADMIN"));
studentsRouter.use("/placement", requireAuth, requireRole("SCHOOL_ADMIN", "SUPER_ADMIN"));
studentsRouter.use("/guardians", requireAuth, requireRole("SCHOOL_ADMIN", "SUPER_ADMIN"));
studentsRouter.use("/previous-schools", requireAuth, requireRole("SCHOOL_ADMIN", "SUPER_ADMIN"));

studentsRouter.get("/previous-schools", async (req, res, next) => {
  try {
    const school = await schoolOfAdmin(req.authUser!.id);
    const schools = await prisma.school.findMany({
      where: { organizationId: school.organizationId, NOT: { id: school.id } },
      select: { id: true, name: true, code: true },
      orderBy: { name: "asc" },
    });
    res.json(schools);
  } catch (error) {
    next(error);
  }
});

studentsRouter.get("/placement", async (req, res, next) => {
  try {
    const school = await schoolOfAdmin(req.authUser!.id);
    const years = await prisma.academicYear.findMany({
      where: { schoolId: school.id },
      orderBy: { startDate: "desc" },
      include: {
        classes: {
          include: {
            sections: {
              orderBy: { name: "asc" },
              include: {
                subjects: { include: { subject: true } },
                _count: { select: { enrollments: true } },
              },
            },
            subjects: { include: { subject: true } },
          },
          orderBy: { level: "asc" },
        },
      },
    });
    res.json(
      years.map((year) => ({
        id: year.id,
        name: year.name,
        isCurrent: year.isCurrent,
        startDate: year.startDate.toISOString(),
        endDate: year.endDate.toISOString(),
        classes: year.classes.map((item) => ({
          id: item.id,
          level: item.level,
          label: levelLabel(item.level),
          sections: item.sections.map((section) => ({
            id: section.id,
            name: section.name,
            studentsCount: section._count?.enrollments ?? 0,
            subjects: section.subjects.map((row) => ({ id: row.subject.id, name: row.subject.name, code: row.subject.code })),
          })),
          subjects: item.subjects.map((row) => ({ id: row.subject.id, name: row.subject.name, code: row.subject.code })),
        })),
      })),
    );
  } catch (error) {
    next(error);
  }
});

studentsRouter.get("/placement/fee-preview", requireRole("SCHOOL_ADMIN", "SUPER_ADMIN"), async (req, res, next) => {
  try {
    const school = await schoolOfAdmin(req.authUser!.id);
    const academicYearId = String(req.query.academicYearId ?? "").trim();
    const classGroupId = String(req.query.classGroupId ?? "").trim();
    const sectionId = String(req.query.sectionId ?? "").trim();
    const admissionDateRaw = String(req.query.admissionDate ?? "").trim();
    const arrangementType = String(req.query.arrangementType ?? "NORMAL").trim();
    const discountPercent = req.query.discountPercent ? Number(req.query.discountPercent) : null;
    const discountAmount = req.query.discountAmount ? Number(req.query.discountAmount) : null;
    const specialMonthlyFee = req.query.specialMonthlyFee !== undefined && req.query.specialMonthlyFee !== ""
      ? Number(req.query.specialMonthlyFee)
      : null;

    if (!academicYearId || !sectionId) {
      throw new HttpError(400, "academicYearId and sectionId are required for fee preview.");
    }

    const section = await prisma.section.findFirst({
      where: {
        id: sectionId,
        ...(classGroupId ? { classGroupId } : {}),
        classGroup: { academicYearId, schoolId: school.id },
      },
      include: {
        classGroup: { include: { academicYear: true } },
      },
    });
    if (!section) throw new HttpError(404, "Selected section was not found in this academic year.");

    const [structure, sectionOverride] = await Promise.all([
      prisma.classFeeStructure.findUnique({
        where: {
          schoolId_academicYearId_classGroupId: {
            schoolId: school.id,
            academicYearId,
            classGroupId: section.classGroupId,
          },
        },
      }),
      prisma.sectionFeeOverride.findUnique({
        where: {
          sectionId_academicYearId: {
            sectionId: section.id,
            academicYearId,
          },
        },
      }),
    ]);

    const admittedOnDate = admissionDateRaw
      ? new Date(`${admissionDateRaw}T00:00:00.000Z`)
      : section.classGroup.academicYear.isCurrent
        ? new Date()
        : section.classGroup.academicYear.startDate;

    if (Number.isNaN(admittedOnDate.getTime())) {
      throw new HttpError(400, "Invalid admissionDate for fee preview.");
    }

    const admissionMonthLabel = new Intl.DateTimeFormat("en-US", {
      month: "long",
      year: "numeric",
      timeZone: "UTC",
    }).format(admittedOnDate);

    if (!structure) {
      return res.json({
        configured: false,
        source: null,
        monthlyFee: 0,
        admissionFee: 0,
        chargeAdmissionMonth: true,
        chargeableMonths: [],
        admissionMonthLabel,
        isAdmissionMonthBilled: false,
        requiresApproval: arrangementType !== "NORMAL" && req.authUser!.role !== "SUPER_ADMIN",
        initialSchedule: [],
        initialTuitionTotal: 0,
        approvedSchedule: [],
        approvedTuitionTotal: 0,
      });
    }

    const base = resolveEffectiveBaseFee(structure, sectionOverride);
    const initialSchedule = resolveBillingScheduleForEnrollment(
      structure,
      section.classGroup.academicYear,
      admittedOnDate,
      sectionOverride,
      [],
    );

    const previewArrangements: StudentArrangementInput[] =
      arrangementType !== "NORMAL"
        ? [{
          arrangementType: arrangementType as any,
          discountPercent,
          discountAmount,
          specialMonthlyFee,
          effectiveFrom: admittedOnDate,
          effectiveTo: null,
          isActive: true,
        }]
        : [];

    const approvedSchedule = resolveBillingScheduleForEnrollment(
      structure,
      section.classGroup.academicYear,
      admittedOnDate,
      sectionOverride,
      previewArrangements,
    );

    const isSuper = req.authUser!.role === "SUPER_ADMIN";
    const activeAtRegistrationSchedule = isSuper ? approvedSchedule : initialSchedule;
    const isAdmissionMonthBilled = activeAtRegistrationSchedule.some(
      (slot) => slot.billingMonthLabel.toLowerCase() === admissionMonthLabel.toLowerCase(),
    );

    res.json({
      configured: true,
      source: base.source,
      monthlyFee: base.monthlyFee,
      admissionFee: base.admissionFee,
      chargeAdmissionMonth: base.chargeAdmissionMonth,
      chargeableMonths: base.chargeableMonths,
      dueDayOfMonth: base.dueDayOfMonth,
      admissionMonthLabel,
      isAdmissionMonthBilled,
      requiresApproval: arrangementType !== "NORMAL" && !isSuper,
      initialSchedule: activeAtRegistrationSchedule.map((s) => ({
        monthKey: s.monthKey,
        billingMonthLabel: s.billingMonthLabel,
        dueDate: s.dueDate.toISOString(),
        baseAmount: s.baseAmount,
        discountAmount: s.discountAmount,
        effectiveAmount: s.effectiveAmount,
        precedenceSource: s.precedenceSource,
      })),
      initialTuitionTotal: activeAtRegistrationSchedule.reduce((sum, s) => sum + s.effectiveAmount, 0),
      approvedSchedule: approvedSchedule.map((s) => ({
        monthKey: s.monthKey,
        billingMonthLabel: s.billingMonthLabel,
        dueDate: s.dueDate.toISOString(),
        baseAmount: s.baseAmount,
        discountAmount: s.discountAmount,
        effectiveAmount: s.effectiveAmount,
        precedenceSource: s.precedenceSource,
      })),
      approvedTuitionTotal: approvedSchedule.reduce((sum, s) => sum + s.effectiveAmount, 0),
    });
  } catch (error) {
    next(error);
  }
});

studentsRouter.get("/guardians", async (req, res, next) => {
  try {
    const school = await schoolOfAdmin(req.authUser!.id);
    const q = String(req.query.q ?? "").trim();
    if (q.length < 2) {
      res.json([]);
      return;
    }
    const guardians = await prisma.guardian.findMany({
      where: {
        organizationId: school.organizationId,
        OR: [
          { publicId: { contains: q, mode: "insensitive" } },
          { nationalId: { contains: q, mode: "insensitive" } },
          { firstName: { contains: q, mode: "insensitive" } },
          { lastName: { contains: q, mode: "insensitive" } },
          { phone: { contains: q } },
          { email: { contains: q, mode: "insensitive" } },
        ],
      },
      include: { user: { select: { status: true, email: true } } },
      take: 8,
    });
    res.json(guardians.map((guardian) => ({
      id: guardian.id,
      publicId: guardian.publicId,
      firstName: guardian.firstName,
      lastName: guardian.lastName,
      phone: guardian.phone,
      email: guardian.email ?? guardian.user?.email ?? null,
      portalStatus: guardian.user?.status ?? "NONE",
      photoUrl: guardianPhotoPath(guardian.id, guardian.photoUrl, guardian.photoStorageKey),
    })));
  } catch (error) {
    next(error);
  }
});

studentsRouter.get("/students", async (req, res, next) => {
  try {
    const school = await schoolOfAdmin(req.authUser!.id);
    const academicYearId = String(req.query.academicYearId ?? "").trim() || undefined;
    const sectionId = String(req.query.sectionId ?? "").trim() || undefined;
    const statusQuery = String(req.query.status ?? "").trim();
    const enrollmentFilter: Prisma.EnrollmentWhereInput = {
      schoolId: school.id,
      ...(academicYearId ? { academicYearId } : {}),
      ...(sectionId ? { sectionId } : {}),
      status: statusQuery === "ACTIVE"
        ? "ACTIVE"
        : statusQuery && statusQuery !== "ALL"
          ? (statusQuery as any)
          : academicYearId
            ? { in: ["ACTIVE", "PROMOTED", "RETAINED", "TRANSFERRED"] }
            : { in: ["ACTIVE", "TRANSFERRED"] },
    };
    const students = await prisma.student.findMany({
      where: {
        enrollments: { some: enrollmentFilter },
        ...(statusQuery !== "ALUMNI" ? { status: { not: "ALUMNI" } } : {}),
      },
      orderBy: { createdAt: "desc" },
      include: {
        guardians: { include: { guardian: true }, take: 1 },
        enrollments: {
          where: enrollmentFilter,
          orderBy: { createdAt: "desc" },
          take: 1,
          include: {
            academicYear: true,
            classGroup: true,
            section: { include: { subjects: { include: { subject: true } } } },
            fees: { select: { amount: true, paidAmount: true, status: true } },
          },
        },
      },
    });
    const repeated = academicYearId && students.length
      ? await prisma.promotionDecision.findMany({
        where: {
          studentId: { in: students.map((student) => student.id) },
          outcome: "REPEATED",
          batch: { schoolId: school.id, toYearId: academicYearId },
        },
        select: { studentId: true, toLevel: true },
      })
      : [];
    const repeatedIntoYear = new Set(repeated.map((row) => `${row.studentId}:${row.toLevel ?? ""}`));

    const pendingTransfers = students.length
      ? await prisma.transferRequest.findMany({
        where: {
          studentId: { in: students.map((s) => s.id) },
          fromSchoolId: school.id,
          status: { in: ["PENDING", "WAITING_FOR_SECTION"] },
        },
      })
      : [];
    const destSchoolIds = [...new Set(pendingTransfers.map((t) => t.toSchoolId))];
    const destSchools = destSchoolIds.length
      ? await prisma.school.findMany({
        where: { id: { in: destSchoolIds } },
        select: { id: true, name: true, code: true },
      })
      : [];
    const destSchoolMap = new Map(destSchools.map((s) => [s.id, s]));
    const pendingTransferMap = new Map(
      pendingTransfers.map((t) => [
        t.studentId,
        {
          ...t,
          toSchool: destSchoolMap.get(t.toSchoolId),
        },
      ])
    );

    const rows = students.map((student) => {
      const enrollment = student.enrollments[0];
      const pt = pendingTransferMap.get(student.id);
      const fees = enrollment?.fees ?? [];
      const feeTotal = fees.reduce((sum, fee) => sum + fee.amount, 0);
      const feePaid = fees.reduce((sum, fee) => sum + fee.paidAmount, 0);
      const feeBalance = Math.max(0, feeTotal - feePaid);
      const guardian = student.guardians[0]?.guardian;
      const levelCode = enrollment?.classGroup.level ?? "";
      const listStatus = student.status === "WITHDRAWN" || student.status === "ON_LEAVE"
        ? "INACTIVE"
        : enrollment?.status === "TRANSFERRED"
          ? "TRANSFERRED"
          : enrollment?.status === "RETAINED" || repeatedIntoYear.has(`${student.id}:${levelCode}`)
            ? "RETAINED"
            : enrollment?.status === "PROMOTED"
              ? "PROMOTED"
              : enrollment?.status === "ALUMNI" || student.status === "ALUMNI"
                ? "ALUMNI"
                : "ACTIVE";
      return {
        id: student.id,
        permanentId: student.permanentId,
        name: `${student.firstName} ${student.fatherName} ${student.grandfatherName}`,
        gender: student.gender,
        dateOfBirth: student.dateOfBirth,
        status: student.status,
        enrollmentId: enrollment?.id ?? null,
        academicYearId: enrollment?.academicYearId ?? null,
        classGroupId: enrollment?.classGroupId ?? null,
        sectionId: enrollment?.sectionId ?? null,
        studentNumber: enrollment?.studentNumber ?? null,
        photoUrl: studentPhotoPath(student.id, student.photoUrl, student.photoStorageKey),
        level: enrollment ? levelLabel(enrollment.classGroup.level) : "",
        levelCode,
        section: enrollment?.section.name ?? "",
        year: enrollment?.academicYear.name ?? "",
        rollNumber: enrollment?.rollNumber ?? null,
        enrollmentStatus: enrollment?.status ?? "ACTIVE",
        listStatus,
        parent: guardian ? `${guardian.firstName} ${guardian.lastName}` : null,
        parentEmail: guardian?.email ?? null,
        parentPhone: guardian?.phone ?? null,
        feeTotal,
        feePaid,
        feeBalance,
        feeStatus: feeBalance <= 0 && feeTotal > 0 ? "PAID" : feePaid > 0 ? "PARTIAL" : fees.length ? "UNPAID" : "NONE",
        pendingTransfer: pt
          ? {
            id: pt.id,
            toSchoolName: pt.toSchool?.name || "Partner Campus",
            toSchoolCode: pt.toSchool?.code || "",
            status: pt.status,
          }
          : null,
      };
    });
    res.json({
      total: rows.length,
      male: rows.filter((row) => row.gender === "MALE").length,
      female: rows.filter((row) => row.gender === "FEMALE").length,
      students: rows,
    });
  } catch (error) {
    next(error);
  }
});

studentsRouter.get("/students/export", async (req, res, next) => {
  try {
    const school = await schoolOfAdmin(req.authUser!.id);
    const academicYearId = String(req.query.academicYearId ?? "").trim();
    if (!academicYearId) throw new HttpError(400, "Choose an academic year before exporting.");
    const classGroupId = String(req.query.classGroupId ?? "").trim();
    const sectionId = String(req.query.sectionId ?? "").trim();
    const enrollmentWhere: Prisma.EnrollmentWhereInput = {
      schoolId: school.id,
      academicYearId,
      ...(classGroupId ? { classGroupId } : {}),
      ...(sectionId ? { sectionId } : {}),
      status: { in: ["ACTIVE", "TRANSFERRED", "RETAINED"] },
    };
    const students = await prisma.student.findMany({
      where: { enrollments: { some: enrollmentWhere } },
      orderBy: [{ firstName: "asc" }, { fatherName: "asc" }],
      include: {
        previousSchool: { select: { name: true } },
        guardians: { include: { guardian: true }, take: 1 },
        enrollments: {
          where: enrollmentWhere,
          orderBy: { createdAt: "desc" },
          take: 1,
          include: { academicYear: true, classGroup: true, section: true },
        },
      },
    });
    const buffer = await writeStudentWorkbook(students.map((student) => {
      const enrollment = student.enrollments[0];
      const guardian = student.guardians[0]?.guardian;
      return {
        studentId: student.secondaryPermanentId ?? student.permanentId,
        rollNumber: enrollment?.rollNumber ?? "",
        firstName: student.firstName,
        fatherName: student.fatherName,
        grandfatherName: student.grandfatherName,
        gender: student.gender,
        dateOfBirth: student.dateOfBirth.toISOString().slice(0, 10),
        phone: student.phone ?? "",
        nationalId: student.nationalId ?? "",
        academicYear: enrollment?.academicYear.name ?? "",
        className: enrollment ? levelLabel(enrollment.classGroup.level) : "",
        section: enrollment?.section.name ?? "",
        status: enrollment?.status ?? student.status,
        parentName: guardian ? `${guardian.firstName} ${guardian.lastName}` : "",
        parentPhone: guardian?.phone ?? "",
        parentEmail: guardian?.email ?? "",
        previousSchool: student.previousSchool?.name ?? student.previousSchoolName ?? "",
        previousSchoolName: student.previousSchoolName ?? null,
        previousClass: student.previousClass ?? "",
        leavingYear: student.leavingYear ?? "",
        transferCertificate: student.transferCertificateNo ?? "",
      };
    }), await placementGuide(school.id));
    sendWorkbook(res, buffer, "students.xlsx");
  } catch (error) {
    next(error);
  }
});

studentsRouter.get("/students/import-template", async (req, res, next) => {
  try {
    const school = await schoolOfAdmin(req.authUser!.id);
    const buffer = await writeStudentWorkbook([], await placementGuide(school.id));
    sendWorkbook(res, buffer, "student-import-template.xlsx");
  } catch (error) {
    next(error);
  }
});

studentsRouter.post("/students/import", requireRole("SCHOOL_ADMIN"), sheetUpload.single("file"), async (req, res, next) => {
  try {
    const school = await schoolOfAdmin(req.authUser!.id);
    if (!req.file) throw new HttpError(400, "Choose an Excel or CSV file.");
    const filename = req.file.originalname || "students.xlsx";
    if (!/\.(xlsx|csv)$/i.test(filename)) throw new HttpError(400, "Upload an Excel (.xlsx) or CSV file.");
    let rows;
    try {
      rows = await readStudentSheet(req.file.buffer, filename);
    } catch (error) {
      throw new HttpError(400, error instanceof Error ? error.message : "Could not read this file. Use the template.");
    }
    if (!rows.length) throw new HttpError(400, "The file has no students to import.");
    const result = await importStudentRows(school, rows, String(req.body?.academicYearId ?? ""));
    if (result.created) {
      await writeAudit({
        schoolId: school.id,
        actorUserId: req.authUser!.id,
        action: "STUDENT_IMPORT",
        entityType: "Student",
        summary: `Imported ${result.accepted} students. ${result.rejected} rows were rejected.`,
      });
    }
    res.json(result);
  } catch (error) {
    next(error);
  }
});

function sendWorkbook(res: import("express").Response, buffer: Buffer, filename: string) {
  res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
  res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
  res.send(buffer);
}

async function placementGuide(schoolId: string) {
  const years = await prisma.academicYear.findMany({
    where: { schoolId },
    orderBy: { startDate: "desc" },
    include: { classes: { include: { sections: { orderBy: { name: "asc" } } } } },
  });
  return years.flatMap((year) => year.classes.flatMap((group) => group.sections.map((section) => ({
    year: year.name,
    className: levelLabel(group.level),
    section: section.name,
  }))));
}

function yearOutcome(status: string) {
  if (status === "RETAINED") return { code: "RETAINED", label: "Retained", detail: "The Term 2 average was below 50%, so this student repeated this class." };
  if (status === "PROMOTED") return { code: "PASSED", label: "Passed", detail: "This student passed and moved to the next class." };
  if (status === "ALUMNI") return { code: "PASSED", label: "Passed", detail: "This student passed and completed this class." };
  if (status === "TRANSFERRED") return { code: "TRANSFERRED", label: "Transferred", detail: "This student left this class for another school." };
  return { code: "ACTIVE", label: "Active", detail: "This is the year the student is in now." };
}

function publicExamination(exam: { term1: TermAverage; term2: TermAverage; overall: YearAverage } | undefined) {
  if (!exam) return null;
  const term = (row: TermAverage) => ({
    average: row.average,
    status: row.status,
    obtained: row.obtained,
    possible: row.possible,
    subjectCount: row.subjects.length,
    source: row.source ?? "SCHOOL",
    originSchool: row.originSchool ?? null,
    gradeOrClass: row.gradeOrClass ?? null,
    notProvided: Boolean(row.notProvided),
    subjects: row.subjects.map((subject) => ({
      name: subject.name,
      marks: subject.marks,
      maxMarks: subject.maxMarks,
      pending: subject.pending,
      absent: subject.absent,
    })),
  });
  return {
    term1: term(exam.term1),
    term2: term(exam.term2),
    overall: {
      average: exam.overall.average,
      status: exam.overall.status,
      obtained: exam.overall.obtained,
      possible: exam.overall.possible,
      evaluationBasis: exam.overall.evaluationBasis ?? "FULL_YEAR",
    },
  };
}

studentsRouter.get("/students/:id", async (req, res, next) => {
  try {
    const isSuperAdmin = req.authUser?.role === "SUPER_ADMIN";
    const school = await schoolOfAdmin(req.authUser!.id);
    const idParam = String(req.params.id);
    const student = await prisma.student.findFirst({
      where: isSuperAdmin
        ? {
          OR: [
            { id: idParam },
            { permanentId: idParam },
            { secondaryPermanentId: idParam },
            { enrollments: { some: { id: idParam } } },
          ],
        }
        : {
          organizationId: school.organizationId,
          AND: [
            {
              OR: [
                { id: idParam },
                { permanentId: idParam },
                { secondaryPermanentId: idParam },
                { enrollments: { some: { id: idParam } } },
              ],
            },
            {
              OR: [
                { enrollments: { some: { schoolId: school.id } } },
                { alumniRecords: { some: { schoolId: school.id } } },
              ],
            },
          ],
        },
      include: {
        guardians: { include: { guardian: { include: { user: { select: { email: true, status: true } } } } } },
        previousSchool: { select: { id: true, name: true, code: true } },
        alumniRecords: { orderBy: { createdAt: "desc" } },
        externalExamRecords: {
          include: {
            revisions: {
              orderBy: { createdAt: "desc" },
            },
          },
          orderBy: { createdAt: "desc" },
        },
        enrollments: {
          where: { school: { organizationId: school.organizationId } },
          include: {
            school: { select: { id: true, name: true, code: true, organization: { select: { name: true } } } },
            academicYear: true,
            section: { include: { subjects: { include: { subject: true } } } },
            attendance: { orderBy: [{ date: "desc" }, { session: "asc" }] },
            fees: {
              include: { payments: { where: { voidedAt: null }, orderBy: { createdAt: "desc" } } },
              orderBy: { createdAt: "desc" },
            },
            classGroup: { include: { subjects: { include: { subject: true } } } },
            externalTransfer: {
              select: {
                id: true,
                certificateNumber: true,
                destinationSchoolName: true,
                reason: true,
                status: true,
                confirmedAt: true,
                reversedAt: true,
                reversalReason: true,
              },
            },
          },
          orderBy: { createdAt: "desc" },
        },
      },
    });
    if (!student) throw new HttpError(404, "Student was not found.");
    const enrollmentIds = student.enrollments.map((item) => item.id);
    const [published, assignments, transfers, sectionMoves, promotionDecisions] = await Promise.all([
      prisma.subjectResult.findMany({
        where: { enrollmentId: { in: enrollmentIds }, state: "PUBLISHED", examSubject: { status: { not: "REMOVED" } } },
        include: { examSubject: { include: { exam: true } } },
      }),
      prisma.teacherAssignment.findMany({
        where: { sectionId: { in: student.enrollments.map((item) => item.sectionId) } },
        include: { teacher: { include: { user: { select: { firstName: true, lastName: true } } } } },
      }),
      prisma.transferRequest.findMany({
        where: { studentId: student.id, OR: [{ fromSchoolId: school.id }, { toSchoolId: school.id }] },
        orderBy: { createdAt: "desc" },
      }),
      prisma.sectionMove.findMany({
        where: { enrollmentId: { in: enrollmentIds } },
        orderBy: { createdAt: "desc" },
      }),
      enrollmentIds.length
        ? prisma.promotionDecision.findMany({ where: { enrollmentId: { in: enrollmentIds } } })
        : Promise.resolve([]),
    ]);
    const decisionByEnrollmentId = new Map(promotionDecisions.map((d) => [d.enrollmentId, d]));
    const historySchoolIds = [
      ...new Set([
        ...student.alumniRecords.map((row) => row.schoolId),
        ...student.enrollments.map((row) => row.schoolId),
      ]),
    ];
    const historySchoolRows = historySchoolIds.length
      ? await prisma.school.findMany({ where: { id: { in: historySchoolIds } }, select: { id: true, name: true } })
      : [];
    const historySchools = new Map(historySchoolRows.map((row) => [row.id, row.name]));
    const attendanceAll = student.enrollments.flatMap((item) => item.attendance);
    const present = attendanceAll.filter((item) => item.status === "PRESENT").length;
    const absent = attendanceAll.filter((item) => item.status === "ABSENT").length;
    const late = attendanceAll.filter((item) => item.status === "LATE").length;
    const excused = attendanceAll.filter((item) => item.status === "EXCUSED").length;
    const attendanceTotal = attendanceAll.length;
    const fees = student.enrollments.flatMap((enrollment) =>
      enrollment.fees.map((fee) => ({
        id: fee.id,
        title: fee.title,
        type: fee.type,
        amount: fee.amount,
        discountAmount: fee.discountAmount,
        paidAmount: fee.paidAmount,
        balance:
          fee.status === "CANCELLED" || fee.status === "WAIVED"
            ? 0
            : Math.max(fee.amount - fee.discountAmount - fee.paidAmount, 0),
        status: fee.status,
        year: enrollment.academicYear.name,
        collectionOwnerSchoolId: fee.collectionOwnerSchoolId ?? fee.schoolId,
        payments: fee.payments.map((payment) => ({
          receiptNumber: payment.receiptNumber,
          amount: payment.amount,
          createdAt: payment.createdAt,
        })),
      })),
    );
    const scopedFeesForSummary = isSuperAdmin
      ? fees
      : fees.filter((f) => f.collectionOwnerSchoolId === school.id);
    const feeSummary = scopedFeesForSummary.reduce(
      (acc, f) => {
        if (f.status === "CANCELLED" || f.status === "WAIVED") return acc;
        const expected = Math.max(f.amount - f.discountAmount, 0);
        acc.totalExpected += expected;
        acc.totalPaid += f.paidAmount;
        acc.outstandingBalance += Math.max(expected - f.paidAmount, 0);
        return acc;
      },
      { totalExpected: 0, totalPaid: 0, outstandingBalance: 0 },
    );
    const activeInThisSchool = student.enrollments.find((item) => item.status === "ACTIVE" && item.schoolId === school.id);
    const active = activeInThisSchool ?? student.enrollments.find((item) => item.status === "ACTIVE") ?? student.enrollments.find((item) => item.schoolId === school.id) ?? student.enrollments[0];
    const activeElsewhere = await prisma.enrollment.findFirst({
      where: { studentId: student.id, status: "ACTIVE", schoolId: { not: school.id } },
      select: { id: true, school: { select: { id: true, name: true } } },
    });
    const withMarks =
      student.enrollments.find((item) => item.schoolId === school.id && published.some((mark) => mark.enrollmentId === item.id && !mark.isAbsent && mark.marks != null)) ??
      student.enrollments.find((item) => published.some((mark) => mark.enrollmentId === item.id && !mark.isAbsent && mark.marks != null));
    const scored = (active && published.some((mark) => mark.enrollmentId === active.id && !mark.isAbsent && mark.marks != null)) ? active : (withMarks ?? active);
    const names = new Map<string, string>();
    for (const enrollment of student.enrollments) {
      for (const row of enrollment.section.subjects) names.set(row.subjectId, row.subject.name);
      for (const row of enrollment.classGroup.subjects) names.set(row.subjectId, row.subject.name);
    }
    const publishedMarks: PublishedMark[] = published
      .filter((item) => {
        const enr = student.enrollments.find((e) => e.id === item.enrollmentId);
        if (!enr) return false;
        const currentSectionSubjectIds = new Set(enr.section.subjects.map((row) => row.subjectId));
        return currentSectionSubjectIds.has(item.examSubject.subjectId);
      })
      .map((item) => ({
        enrollmentId: item.enrollmentId,
        examSubjectId: item.examSubjectId,
        marks: item.isAbsent ? null : item.marks,
        isAbsent: item.isAbsent,
      }));
    const rawExaminations = await loadExaminations(prisma, student.enrollments.map((enrollment) => ({
      id: enrollment.id,
      academicYearId: enrollment.academicYearId,
      classGroupId: enrollment.classGroupId,
      sectionId: enrollment.sectionId,
      sectionSubjectIds: enrollment.section.subjects.map((row) => row.subjectId),
    })), publishedMarks, names);
    const isExternalTransferStudent = Boolean(
      student.previousSchoolName || (student.externalExamRecords?.length ?? 0) > 0,
    );
    const primaryEnrollmentId = active?.id ?? student.enrollments[0]?.id ?? null;
    const examinations = new Map(
      student.enrollments.map((enrollment) => {
        const baseExam = rawExaminations.get(enrollment.id)!;
        const matchingExt = (student.externalExamRecords ?? []).filter(
          (rec) =>
            rec.enrollmentId === enrollment.id ||
            rec.academicYearId === enrollment.academicYearId ||
            (!rec.enrollmentId && !rec.academicYearId && enrollment.id === primaryEnrollmentId),
        );
        return [
          enrollment.id,
          applyExternalTerm1ToExamination(baseExam, matchingExt, isExternalTransferStudent),
        ];
      }),
    );
    const examination = scored ? examinations.get(scored.id) : undefined;
    const scoredOutcome = scored ? yearOutcome(scored.status) : null;
    const placementSections = active
      ? await prisma.section.findMany({
        where: { classGroup: { academicYearId: active.academicYearId, schoolId: school.id } },
        include: {
          classGroup: {
            include: {
              academicYear: { select: { startDate: true, endDate: true, isCurrent: true } },
            },
          },
        },
        orderBy: { name: "asc" },
      })
      : [];
    const timeline = [
      ...student.enrollments.map((enrollment) => ({
        at: enrollment.admittedOn,
        type: "ENROLLMENT",
        label: `Enrolled ${enrollment.school.name} · ${enrollment.academicYear.name} · ${levelLabel(enrollment.classGroup.level)} ${enrollment.section.name} · ${enrollment.status}`,
      })),
      ...sectionMoves.map((move) => ({
        at: move.createdAt,
        type: "SECTION_MOVE",
        label: `Section move · roll ${move.fromRollNumber} → ${move.toRollNumber}`,
      })),
      ...transfers.map((transfer) => ({
        at: transfer.createdAt,
        type: "TRANSFER",
        label: `Transfer ${transfer.status}`,
      })),
      ...student.alumniRecords.map((row) => ({
        at: row.createdAt,
        type: "ALUMNI",
        label: `Alumni · ${levelLabel(row.fromLevel)} · ${row.reason}`,
      })),
      ...fees.flatMap((fee) =>
        fee.payments.map((payment) => ({
          at: payment.createdAt,
          type: "PAYMENT",
          label: `Payment ${payment.receiptNumber} · ${payment.amount} · ${fee.title}`,
        })),
      ),
    ].sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime());
    const portalUser = await prisma.user.findFirst({
      where: { role: "STUDENT", personKey: student.permanentId },
      select: { id: true, email: true, status: true, passwordHash: true },
    });

    const mappedEnrollments = [...student.enrollments]
      .filter((enrollment) => enrollment.schoolId === school.id || enrollment.status !== "TRANSFERRED")
      .sort((left, right) => {
        if (left.status === "ACTIVE" && right.status !== "ACTIVE") return -1;
        if (right.status === "ACTIVE" && left.status !== "ACTIVE") return 1;
        return right.academicYear.startDate.getTime() - left.academicYear.startDate.getTime() || right.createdAt.getTime() - left.createdAt.getTime();
      })
      .map((enrollment) => {
        const branchInfo = formatApiBranch(enrollment.school.name, enrollment.school.organization?.name);
        return {
          id: enrollment.id,
          schoolId: enrollment.school.id,
          schoolName: enrollment.school.name,
          schoolCode: enrollment.school.code,
          branchName: branchInfo.branchName,
          branchNameSomali: branchInfo.branchNameSomali,
          institutionName: branchInfo.institutionName,
          schoolDisplayName: branchInfo.fullTitleSomali,
          isCurrentSchool: enrollment.school.id === school.id,
          status: enrollment.status,
          outcome: yearOutcome(enrollment.status),
          promotionDecision: decisionByEnrollmentId.get(enrollment.id) ?? null,
          examination: publicExamination(examinations.get(enrollment.id)),
          studentNumber: enrollment.studentNumber,
          rollNumber: enrollment.rollNumber,
          admittedOn: enrollment.admittedOn,
          academicYear: enrollment.academicYear,
          section: enrollment.section,
          level: levelLabel(enrollment.classGroup.level),
          externalTransfer: enrollment.externalTransfer,
          attendance: enrollment.attendance,
          subjects: enrollment.section.subjects.map((row) => {
            const assignment = assignments.find(
              (item) => item.sectionId === enrollment.sectionId && item.subjectId === row.subjectId,
            );
            const marks = published.filter(
              (item) => item.enrollmentId === enrollment.id && item.examSubject.subjectId === row.subjectId,
            );
            return {
              id: row.subject.id,
              name: row.subject.name,
              teacher: assignment
                ? `${assignment.teacher.publicId} ${assignment.teacher.user.firstName} ${assignment.teacher.user.lastName}`
                : null,
              terms: (["TERM_1", "TERM_2"] as const).map((term) => {
                const mark = marks.find((item) => item.examSubject.exam.term === term);
                if (!mark) return { term, result: "Not published yet" };
                if (mark.isAbsent) return { term, result: `Absent: ${mark.comment ?? ""}` };
                return { term, result: String(mark.marks) };
              }),
              result: (() => {
                const mark = marks[0];
                if (!mark) return "Not published yet";
                if (mark.isAbsent) return `Absent: ${mark.comment ?? ""}`;
                return String(mark.marks);
              })(),
            };
          }),
        };
      });
    const currentEnrollment = mappedEnrollments.find((item) => item.status === "ACTIVE") ?? null;
    const previousEnrollments = mappedEnrollments.filter((item) => item.id !== currentEnrollment?.id);

    res.json({
      id: student.id,
      permanentId: student.permanentId,
      secondaryPermanentId: activeElsewhere ? null : student.secondaryPermanentId,
      firstName: student.firstName,
      fatherName: student.fatherName,
      grandfatherName: student.grandfatherName,
      motherName: student.motherName,
      gender: student.gender,
      dateOfBirth: student.dateOfBirth,
      admissionDate: student.admissionDate,
      phone: student.phone,
      nationalId: student.nationalId,
      nationality: student.nationality,
      placeOfBirth: student.placeOfBirth,
      address: student.address,
      emergencyContactName: student.emergencyContactName,
      emergencyContactPhone: student.emergencyContactPhone,
      previousSchool: student.previousSchool,
      previousSchoolName: student.previousSchoolName ?? null,
      previousClass: student.previousClass,
      leavingYear: student.leavingYear,
      transferCertificateNo: student.transferCertificateNo,
      staffNotes: student.staffNotes,
      status: student.status,
      school: currentEnrollment ? { id: currentEnrollment.schoolId, name: currentEnrollment.schoolName } : { id: school.id, name: school.name },
      currentEnrollment,
      previousEnrollments,
      currentPlacement: currentEnrollment ? {
        academicYear: currentEnrollment.academicYear.name,
        academicYearId: currentEnrollment.academicYear.id,
        schoolName: currentEnrollment.schoolName,
        schoolId: currentEnrollment.schoolId,
        level: currentEnrollment.level,
        section: currentEnrollment.section.name,
        rollNumber: currentEnrollment.rollNumber,
        studentNumber: currentEnrollment.studentNumber,
        status: currentEnrollment.status,
      } : null,
      historicalEnrollments: previousEnrollments,
      portalStatus: portalUser?.status ?? "NONE",
      hasLogin: Boolean(portalUser?.passwordHash),
      email: portalUser?.email ?? null,
      photoUrl: studentPhotoPath(student.id, student.photoUrl, student.photoStorageKey),
      guardians: student.guardians.map((link) => ({
        relationship: link.relationship,
        guardian: {
          id: link.guardian.id,
          publicId: link.guardian.publicId,
          firstName: link.guardian.firstName,
          lastName: link.guardian.lastName,
          phone: link.guardian.phone,
          email: link.guardian.email,
          nationalId: link.guardian.nationalId,
          dateOfBirth: link.guardian.dateOfBirth,
          photoUrl: guardianPhotoPath(link.guardian.id, link.guardian.photoUrl, link.guardian.photoStorageKey),
          user: link.guardian.user,
        },
      })),
      alumniRecords: student.alumniRecords.map((row) => ({
        fromLevel: levelLabel(row.fromLevel),
        schoolName: historySchools.get(row.schoolId) ?? "",
        reason: row.reason,
        createdAt: row.createdAt,
      })),
      transfers: transfers.map((transfer) => ({
        id: transfer.id,
        status: transfer.status,
        note: transfer.note,
        createdAt: transfer.createdAt,
      })),
      fees,
      feeSummary,
      attendanceStats: {
        present,
        absent,
        late,
        excused,
        total: attendanceTotal,
        rate: attendanceTotal ? Math.round((present / attendanceTotal) * 100) : null,
      },
      averages: {
        term1: examination?.term1.average ?? null,
        term2: examination?.term2.average ?? null,
        combined: examination?.overall.average ?? null,
        term1Status: examination?.term1.status ?? "unavailable",
        term2Status: examination?.term2.status ?? "unavailable",
        combinedStatus: examination?.overall.status ?? "unavailable",
        year: scored?.academicYear.name ?? null,
        level: scored ? levelLabel(scored.classGroup.level) : null,
        section: scored?.section.name ?? null,
        outcome: scoredOutcome?.label ?? null,
      },
      placement: activeInThisSchool ? {
        enrollmentId: activeInThisSchool.id,
        year: activeInThisSchool.academicYear.name,
        sectionId: activeInThisSchool.sectionId,
        sections: placementSections.map((section) => ({
          id: section.id,
          label: `${levelLabel(section.classGroup.level)} · Section ${section.name}`,
        })),
      } : null,
      timeline,
      enrollments: mappedEnrollments,
      externalExamRecords: (student.externalExamRecords ?? []).map((row) => ({
        id: row.id,
        schoolId: row.schoolId ?? null,
        academicYearId: row.academicYearId ?? null,
        term: row.term ?? "TERM_1",
        subject: row.subject,
        originalMarks: row.originalMarks ?? row.marksObtained,
        marksObtained: row.marksObtained,
        maxMarks: row.maxMarks ?? 100,
        gradeOrClass: row.gradeOrClass,
        examYear: row.examYear,
        originSchool: row.originSchool,
        source: row.source ?? "MANUAL",
        isVerified: row.isVerified,
        verifiedAt: row.verifiedAt,
        createdByUserId: row.createdByUserId ?? null,
        updatedByUserId: row.updatedByUserId ?? null,
        notes: row.notes,
        createdAt: row.createdAt,
        updatedAt: row.updatedAt,
        revisions: (row.revisions ?? []).map((rev) => ({
          id: rev.id,
          previousMarks: rev.previousMarks,
          newMarks: rev.newMarks,
          reason: rev.reason,
          editedByUserId: rev.editedByUserId,
          editedByName: rev.editedByName,
          createdAt: rev.createdAt,
        })),
      })),
    });
  } catch (error) {
    next(error);
  }
});

studentsRouter.post("/students/:id/placement", requireRole("SCHOOL_ADMIN"), async (req, res, next) => {
  try {
    const school = await schoolOfAdmin(req.authUser!.id);
    const body = z.object({ sectionId: z.string().min(1) }).safeParse(req.body);
    if (!body.success) throw new HttpError(400, "Choose a class and section.");
    const enrollment = await prisma.enrollment.findFirst({
      where: { studentId: String(req.params.id), schoolId: school.id, status: "ACTIVE" },
      include: { classGroup: true, section: true, student: true },
    });
    if (!enrollment) throw new HttpError(404, "This student has no active enrollment to correct.");
    const section = await prisma.section.findFirst({
      where: { id: body.data.sectionId, classGroup: { schoolId: school.id, academicYearId: enrollment.academicYearId } },
      include: {
        classGroup: {
          include: {
            academicYear: { select: { startDate: true, endDate: true, isCurrent: true } },
          },
        },
      },
    });
    if (!section) throw new HttpError(400, "Choose a class in this student's current academic year. Create the class and section first.");
    if (section.id === enrollment.sectionId) {
      res.json({ ok: true });
      return;
    }
    const rolls = await prisma.enrollment.findMany({ where: { sectionId: section.id }, select: { rollNumber: true } });
    const rollNumber = Math.max(0, ...rolls.map((row) => row.rollNumber)) + 1;
    await prisma.enrollment.update({
      where: { id: enrollment.id },
      data: { classGroupId: section.classGroupId, sectionId: section.id, rollNumber },
    });
    await writeAudit({
      schoolId: school.id,
      actorUserId: req.authUser!.id,
      action: "PLACEMENT_CORRECTED",
      entityType: "Enrollment",
      entityId: enrollment.id,
      summary: `${enrollment.student.permanentId} moved from ${levelLabel(enrollment.classGroup.level)} ${enrollment.section.name} to ${levelLabel(section.classGroup.level)} ${section.name}`,
    });
    res.json({ ok: true });
  } catch (error) {
    next(error);
  }
});

studentsRouter.get("/students/:id/photo", async (req, res, next) => {
  try {
    const school = await schoolOfAdmin(req.authUser!.id);
    const student = await prisma.student.findFirst({
      where: {
        id: String(req.params.id),
        organizationId: school.organizationId,
        enrollments: { some: { schoolId: school.id } },
      },
    });
    if (!student) throw new HttpError(404, "Student was not found.");
    if (student.photoUrl) {
      res.redirect(student.photoUrl);
      return;
    }
    if (!student.photoStorageKey || !student.photoMimeType) throw new HttpError(404, "No photo uploaded.");
    const absolute = absoluteStoragePath(student.photoStorageKey);
    await access(absolute);
    res.setHeader("Content-Type", student.photoMimeType);
    res.setHeader("Cache-Control", "private, max-age=3600");
    createReadStream(absolute).pipe(res);
  } catch (error) {
    next(error);
  }
});

studentsRouter.post("/students/:id/photo", requireRole("SCHOOL_ADMIN", "SUPER_ADMIN"), photoUpload.single("file"), async (req, res, next) => {
  try {
    const isSuperAdmin = req.authUser?.role === "SUPER_ADMIN";
    const school = await schoolOfAdmin(req.authUser!.id);
    if (!req.file?.buffer) throw new HttpError(400, "Choose a JPEG, PNG, or WEBP photo.");
    assertPhotoSize(req.file.size);
    const detected = detectImage(req.file.buffer);
    if (!detected) throw new HttpError(400, "Only JPEG, PNG, and WEBP photos are allowed.");
    const student = await prisma.student.findFirst({
      where: isSuperAdmin
        ? { id: String(req.params.id) }
        : {
          id: String(req.params.id),
          organizationId: school.organizationId,
          OR: [
            { enrollments: { some: { schoolId: school.id } } },
            { alumniRecords: { some: { schoolId: school.id } } },
          ],
        },
    });
    if (!student) throw new HttpError(404, "Student was not found.");
    const stored = await storeStudentPhoto(school.id, student.id, req.file.buffer, detected.extension);
    const updated = await prisma.student.update({
      where: { id: student.id },
      data: {
        photoUrl: stored.photoUrl,
        photoPublicId: stored.photoPublicId,
        photoStorageKey: stored.photoStorageKey,
        photoMimeType: detected.mimeType,
      },
    });
    await writeAudit({
      schoolId: school.id,
      actorUserId: req.authUser!.id,
      action: "STUDENT_PHOTO_UPLOAD",
      entityType: "Student",
      entityId: student.id,
      summary: `Updated photo for ${student.permanentId}`,
    });
    res.json({
      ok: true,
      photoUrl: studentPhotoPath(updated.id, updated.photoUrl, updated.photoStorageKey),
    });
  } catch (error) {
    if (error instanceof Error && error.message.includes("5 MB")) {
      next(new HttpError(400, error.message));
      return;
    }
    next(error);
  }
});

studentsRouter.post("/students/:studentId/guardians", requireRole("SCHOOL_ADMIN", "SUPER_ADMIN"), async (req, res, next) => {
  try {
    const isSuperAdmin = req.authUser?.role === "SUPER_ADMIN";
    const school = await schoolOfAdmin(req.authUser!.id);
    const body = z.object({
      guardianId: z.string().min(1).optional(),
      firstName: z.string().trim().min(2).optional(),
      lastName: z.string().trim().min(2).optional(),
      phone: z.string().trim().max(30).optional().or(z.literal("")),
      email: z.string().email().optional().or(z.literal("")),
      nationalId: z.string().trim().optional().or(z.literal("")),
      relationship: z.enum(["FATHER", "MOTHER", "GUARDIAN"]),
    }).safeParse(req.body);
    if (!body.success || (!body.data.guardianId && (!body.data.firstName || !body.data.lastName))) {
      throw new HttpError(400, "Choose an existing parent or enter the new parent's first and last name and relationship.");
    }
    const student = await prisma.student.findFirst({
      where: isSuperAdmin
        ? { id: String(req.params.studentId) }
        : {
          id: String(req.params.studentId),
          organizationId: school.organizationId,
          OR: [
            { enrollments: { some: { schoolId: school.id } } },
            { alumniRecords: { some: { schoolId: school.id } } },
          ],
        },
    });
    if (!student) throw new HttpError(404, "Student was not found.");
    const guardian = await prisma.$transaction(async (tx) => {
      if (body.data.guardianId) {
        const existing = await tx.guardian.findFirst({
          where: isSuperAdmin
            ? { id: body.data.guardianId }
            : { id: body.data.guardianId, organizationId: school.organizationId },
        });
        if (!existing) throw new HttpError(404, "Parent was not found.");
        return existing;
      }
      return resolveGuardian(tx, student.organizationId, {
        firstName: body.data.firstName,
        lastName: body.data.lastName,
        phone: body.data.phone,
        email: body.data.email,
        nationalId: body.data.nationalId,
        relationship: body.data.relationship,
      });
    });
    await prisma.studentGuardian.upsert({
      where: { studentId_guardianId: { studentId: student.id, guardianId: guardian.id } },
      update: { relationship: body.data.relationship },
      create: { studentId: student.id, guardianId: guardian.id, relationship: body.data.relationship },
    });
    await syncGuardianLifecycle(prisma, guardian.id, { actorUserId: req.authUser!.id });
    res.status(201).json({ ok: true, guardianId: guardian.id });
  } catch (error) {
    next(error);
  }
});

studentsRouter.patch("/students/:studentId/guardians/:guardianId", requireRole("SCHOOL_ADMIN", "SUPER_ADMIN"), async (req, res, next) => {
  try {
    const isSuperAdmin = req.authUser?.role === "SUPER_ADMIN";
    const school = await schoolOfAdmin(req.authUser!.id);
    const body = relationshipSchema.safeParse(req.body);
    if (!body.success) throw new HttpError(400, "Choose Father, Mother, or Guardian.");
    const link = await prisma.studentGuardian.findFirst({
      where: {
        studentId: String(req.params.studentId),
        guardianId: String(req.params.guardianId),
        ...(isSuperAdmin
          ? {}
          : {
            student: {
              organizationId: school.organizationId,
              OR: [
                { enrollments: { some: { schoolId: school.id } } },
                { alumniRecords: { some: { schoolId: school.id } } },
              ],
            },
          }),
      },
    });
    if (!link) throw new HttpError(404, "Student guardian relationship was not found.");
    const updated = await prisma.studentGuardian.update({
      where: {
        studentId_guardianId: {
          studentId: link.studentId,
          guardianId: link.guardianId,
        },
      },
      data: { relationship: body.data.relationship },
    });
    res.json(updated);
  } catch (error) {
    next(error);
  }
});

studentsRouter.delete("/students/:studentId/guardians/:guardianId", requireRole("SCHOOL_ADMIN", "SUPER_ADMIN"), async (req, res, next) => {
  try {
    const isSuperAdmin = req.authUser?.role === "SUPER_ADMIN";
    const school = await schoolOfAdmin(req.authUser!.id);
    const link = await prisma.studentGuardian.findFirst({
      where: {
        studentId: String(req.params.studentId),
        guardianId: String(req.params.guardianId),
        ...(isSuperAdmin
          ? {}
          : {
            student: {
              organizationId: school.organizationId,
              OR: [
                { enrollments: { some: { schoolId: school.id } } },
                { alumniRecords: { some: { schoolId: school.id } } },
              ],
            },
          }),
      },
    });
    if (!link) throw new HttpError(404, "Student guardian relationship was not found.");
    await prisma.studentGuardian.delete({
      where: { studentId_guardianId: { studentId: link.studentId, guardianId: link.guardianId } },
    });
    await syncGuardianLifecycle(prisma, link.guardianId, { actorUserId: req.authUser!.id });
    res.json({ ok: true });
  } catch (error) {
    next(error);
  }
});

studentsRouter.post("/students/:id/toggle-status", requireRole("SCHOOL_ADMIN"), async (req, res, next) => {
  try {
    const school = await schoolOfAdmin(req.authUser!.id);
    const student = await prisma.student.findFirst({
      where: {
        id: String(req.params.id),
        organizationId: school.organizationId,
        enrollments: { some: { schoolId: school.id } },
      },
    });
    if (!student) throw new HttpError(404, "Student was not found.");

    const newStatus = student.status === "ACTIVE" ? "WITHDRAWN" : "ACTIVE";
    const enrollmentStatus = newStatus === "ACTIVE" ? "ACTIVE" : "TRANSFERRED";

    await prisma.$transaction(async (tx) => {
      await tx.student.update({
        where: { id: student.id },
        data: { status: newStatus },
      });
      await tx.enrollment.updateMany({
        where: { studentId: student.id, schoolId: school.id },
        data: { status: enrollmentStatus },
      });
      await tx.user.updateMany({
        where: { role: "STUDENT", personKey: student.permanentId },
        data: { status: newStatus === "ACTIVE" ? "ACTIVE" : "DISABLED" },
      });
    });

    res.json({ ok: true, status: newStatus });
  } catch (error) {
    next(error);
  }
});

studentsRouter.delete("/students/:id", requireRole("SCHOOL_ADMIN"), async (req, res, next) => {
  try {
    const school = await schoolOfAdmin(req.authUser!.id);
    const student = await prisma.student.findFirst({
      where: {
        id: String(req.params.id),
        organizationId: school.organizationId,
        enrollments: { some: { schoolId: school.id } },
      },
    });
    if (!student) throw new HttpError(404, "Student was not found.");

    await prisma.$transaction(async (tx) => {
      const enrollments = await tx.enrollment.findMany({
        where: { studentId: student.id },
        select: { id: true },
      });
      const enrollmentIds = enrollments.map((e) => e.id);

      if (enrollmentIds.length > 0) {
        const [activeFeesCount, paymentsCount] = await Promise.all([
          tx.studentFee.count({
            where: { enrollmentId: { in: enrollmentIds }, status: { not: "CANCELLED" } },
          }),
          tx.payment.count({
            where: { studentFee: { enrollmentId: { in: enrollmentIds } } },
          }),
        ]);
        if (activeFeesCount > 0 || paymentsCount > 0) {
          throw new HttpError(
            409,
            "Students with financial invoices or payment records cannot be permanently deleted. Use Deactivate / Withdraw to preserve financial and ledger history.",
          );
        }
        await tx.studentFee.deleteMany({ where: { enrollmentId: { in: enrollmentIds } } });
        await tx.attendanceRecord.deleteMany({ where: { enrollmentId: { in: enrollmentIds } } });
        await tx.subjectResult.deleteMany({ where: { enrollmentId: { in: enrollmentIds } } });
        await tx.enrollment.deleteMany({ where: { studentId: student.id } });
      }

      await tx.studentDocument.deleteMany({ where: { studentId: student.id } });
      await tx.alumniRecord.deleteMany({ where: { studentId: student.id } });
      await tx.studentGuardian.deleteMany({ where: { studentId: student.id } });
      await tx.user.deleteMany({ where: { role: "STUDENT", personKey: student.permanentId } });
      await tx.student.delete({ where: { id: student.id } });
    });

    res.json({ ok: true, message: `Student ${student.firstName} ${student.fatherName} was deleted.` });
  } catch (error) {
    next(error);
  }
});

const studentUpdateSchema = z.object({
  firstName: z.string().trim().min(2).max(80),
  fatherName: z.string().trim().min(2).max(80),
  grandfatherName: z.string().trim().min(2).max(80),
  motherName: z.string().trim().max(120).optional().or(z.literal("")).nullable(),
  phone: z.string().trim().max(30).optional().or(z.literal("")),
  nationalId: z.string().trim().max(50).optional().or(z.literal("")),
  nationality: z.string().trim().max(80).optional().or(z.literal("")),
  placeOfBirth: z.string().trim().max(120).optional().or(z.literal("")),
  address: z.string().trim().max(240).optional().or(z.literal("")),
  emergencyContactName: z.string().trim().max(120).optional().or(z.literal("")),
  emergencyContactPhone: z.string().trim().max(30).optional().or(z.literal("")),
  gender: z.enum(["MALE", "FEMALE"]),
  dateOfBirth: z.string().date(),
  admissionDate: z.string().date().optional().or(z.literal("")),
  notes: z.string().trim().max(500).optional().or(z.literal("")),
  previousClass: z.string().trim().max(40).optional().or(z.literal("")),
  leavingYear: z.string().trim().max(20).optional().or(z.literal("")),
  transferCertificateNo: z.string().trim().max(40).optional().or(z.literal("")),
  previousSchoolId: z.string().trim().optional().or(z.literal("")),
  previousSchoolName: z.string().trim().max(120).optional().or(z.literal("")),
  email: z.string().trim().email().optional().or(z.literal("")),
});

studentsRouter.patch("/students/:id", requireRole("SCHOOL_ADMIN", "SUPER_ADMIN"), async (req, res, next) => {
  try {
    const isSuperAdmin = req.authUser?.role === "SUPER_ADMIN";
    const school = await schoolOfAdmin(req.authUser!.id);
    const body = studentUpdateSchema.safeParse(req.body);
    if (!body.success) throw new HttpError(400, "Enter the student's name, gender, and date of birth.");
    const student = await prisma.student.findFirst({
      where: isSuperAdmin
        ? { id: String(req.params.id) }
        : {
          id: String(req.params.id),
          organizationId: school.organizationId,
          OR: [
            { enrollments: { some: { schoolId: school.id } } },
            { alumniRecords: { some: { schoolId: school.id } } },
          ],
        },
    });
    if (!student) throw new HttpError(404, "Student was not found.");
    const studentNira = body.data.nationalId || null;
    if (studentNira && studentNira !== student.nationalId) {
      const taken = await prisma.student.findUnique({ where: { nationalId: studentNira } });
      if (taken) throw new HttpError(409, "This student NIRA is already registered. NIRA is optional, so leave it empty.");
    }
    let previousSchoolId: string | null = null;
    if (body.data.previousSchoolId) {
      const previousSchool = await prisma.school.findFirst({
        where: { id: body.data.previousSchoolId, organizationId: school.organizationId, NOT: { id: school.id } },
      });
      if (!previousSchool) throw new HttpError(400, "Choose a previous school from the list, or leave it empty.");
      previousSchoolId = previousSchool.id;
    }
    let nextAdmissionDate: Date | undefined;
    if (body.data.admissionDate) {
      const parsedAdmitted = new Date(`${body.data.admissionDate}T00:00:00.000Z`);
      const dob = new Date(body.data.dateOfBirth);
      if (Number.isNaN(parsedAdmitted.getTime()) || parsedAdmitted.getTime() < dob.getTime()) {
        throw new HttpError(400, "Admission date must be a valid date on or after the student's date of birth.");
      }
      nextAdmissionDate = parsedAdmitted;
    }

    const updated = await prisma.student.update({
      where: { id: student.id },
      data: {
        firstName: body.data.firstName,
        fatherName: body.data.fatherName,
        grandfatherName: body.data.grandfatherName,
        motherName: body.data.motherName?.trim() || null,
        gender: body.data.gender,
        dateOfBirth: new Date(body.data.dateOfBirth),
        ...(nextAdmissionDate ? { admissionDate: nextAdmissionDate } : {}),
        phone: body.data.phone || null,
        nationalId: studentNira,
        nationality: body.data.nationality?.trim() || null,
        placeOfBirth: body.data.placeOfBirth?.trim() || null,
        address: body.data.address?.trim() || null,
        emergencyContactName: body.data.emergencyContactName?.trim() || null,
        emergencyContactPhone: body.data.emergencyContactPhone?.trim() || null,
        staffNotes: body.data.notes || null,
        previousClass: body.data.previousClass || null,
        leavingYear: body.data.leavingYear || null,
        transferCertificateNo: body.data.transferCertificateNo || null,
        previousSchoolId,
        previousSchoolName: previousSchoolId ? null : (body.data.previousSchoolName?.trim() || null),
      },
    });
    if (nextAdmissionDate) {
      const earliestEnrollment = await prisma.enrollment.findFirst({
        where: { studentId: student.id, schoolId: school.id },
        orderBy: { createdAt: "asc" },
      });
      if (earliestEnrollment) {
        await prisma.enrollment.update({
          where: { id: earliestEnrollment.id },
          data: {
            admittedOn: nextAdmissionDate,
            enrollmentStartDate: nextAdmissionDate,
          },
        });
      }
    }
    if (body.data.email) {
      await ensureStudentLoginEmail(updated, school.id, body.data.email);
    } else if (body.data.email === "") {
      const portal = await prisma.user.findFirst({
        where: { role: "STUDENT", personKey: student.permanentId },
        select: { id: true },
      });
      if (portal) throw new HttpError(400, "This student signs in with an email. Enter the login email, or leave the current one.");
    }
    await writeAudit({
      schoolId: school.id,
      actorUserId: req.authUser!.id,
      action: "STUDENT_UPDATED",
      entityType: "Student",
      entityId: updated.id,
      summary: `Updated student profile ${updated.permanentId} (${updated.firstName} ${updated.fatherName})`,
    });
    res.json({ id: updated.id, permanentId: updated.permanentId });
  } catch (error) {
    next(error);
  }
});

studentsRouter.post("/students/:id/access", requireRole("SCHOOL_ADMIN", "SUPER_ADMIN"), async (req, res, next) => {
  try {
    const isSuperAdmin = req.authUser?.role === "SUPER_ADMIN";
    const school = await schoolOfAdmin(req.authUser!.id);
    const student = await prisma.student.findFirst({
      where: isSuperAdmin
        ? { id: String(req.params.id) }
        : {
          id: String(req.params.id),
          organizationId: school.organizationId,
          OR: [
            { enrollments: { some: { schoolId: school.id } } },
            { alumniRecords: { some: { schoolId: school.id } } },
          ],
        },
    });
    if (!student) throw new HttpError(404, "Student was not found.");
    const existing = await prisma.user.findFirst({
      where: {
        role: "STUDENT",
        personKey: {
          in: [
            student.permanentId,
            ...(student.secondaryPermanentId ? [student.secondaryPermanentId] : []),
          ],
        },
      },
    });
    if (existing) {
      const requested = z.string().email().safeParse(req.body?.email);
      if (requested.success) await syncLoginEmail(existing.id, requested.data);
      const setPasswordPath = await issueSetPasswordLink(existing.id);
      res.json({ kind: existing.passwordHash ? "reset" : "invite", setPasswordPath });
      return;
    }
    const email = z.string().email().safeParse(req.body?.email);
    if (!email.success) throw new HttpError(400, "A student email is required for the portal.");
    const taken = await prisma.user.findUnique({ where: { email: email.data.toLowerCase() } });
    if (taken) {
      if (taken.role === "STUDENT" && (!taken.personKey || taken.personKey === student.permanentId)) {
        await prisma.user.update({
          where: { id: taken.id },
          data: { personKey: student.permanentId, schoolId: school.id },
        });
        const setPasswordPath = await issueSetPasswordLink(taken.id);
        res.json({ kind: taken.passwordHash ? "reset" : "invite", setPasswordPath });
        return;
      }
      throw new HttpError(409, "This email is already used by another account.");
    }
    const user = await prisma.user.create({
      data: {
        email: email.data.toLowerCase(),
        role: "STUDENT",
        status: "INVITED",
        firstName: student.firstName,
        lastName: student.fatherName,
        schoolId: school.id,
        personKey: student.permanentId,
        isDemo: false,
      },
    });
    const setPasswordPath = await issueSetPasswordLink(user.id);
    res.status(201).json({ kind: "invite", setPasswordPath });
  } catch (error) {
    next(error);
  }
});

studentsRouter.post("/students", requireRole("SCHOOL_ADMIN"), async (req, res, next) => {
  try {
    const school = await schoolOfAdmin(req.authUser!.id);
    const body = studentSchema.safeParse(req.body);
    if (!body.success) throw new HttpError(400, "Check the student name, dates, and class.");
    const section = await prisma.section.findFirst({
      where: {
        id: body.data.sectionId,
        classGroup: { academicYearId: body.data.academicYearId, schoolId: school.id },
      },
      include: {
        classGroup: {
          include: {
            academicYear: { select: { startDate: true, endDate: true, isCurrent: true } },
          },
        },
      },
    });
    if (!section) throw new HttpError(400, "Choose a section from the selected academic year.");
    const studentNira = body.data.nationalId || null;
    if (studentNira) {
      const taken = await prisma.student.findUnique({ where: { nationalId: studentNira } });
      if (taken) throw new HttpError(409, "This student NIRA is already registered. NIRA is optional, so leave it empty.");
    }
    const existingDuplicate = await prisma.student.findFirst({
      where: {
        organizationId: school.organizationId,
        firstName: { equals: body.data.firstName, mode: "insensitive" },
        fatherName: { equals: body.data.fatherName, mode: "insensitive" },
        grandfatherName: { equals: body.data.grandfatherName, mode: "insensitive" },
        dateOfBirth: new Date(body.data.dateOfBirth),
      },
    });
    if (existingDuplicate) {
      throw new HttpError(
        409,
        `A student master record for ${existingDuplicate.firstName} ${existingDuplicate.fatherName} ${existingDuplicate.grandfatherName} (${existingDuplicate.permanentId}) already exists in your organization. Please reuse the existing student record via the Return / Re-enroll or Transfer workflow instead of creating a duplicate.`,
      );
    }
    let previousSchoolId: string | null = null;
    if (body.data.previousSchoolId) {
      const previousSchool = await prisma.school.findFirst({
        where: { id: body.data.previousSchoolId, organizationId: school.organizationId, NOT: { id: school.id } },
      });
      if (!previousSchool) throw new HttpError(400, "Choose a previous school from the list, or leave it empty.");
      previousSchoolId = previousSchool.id;
    }
    const band = section.classGroup.level.startsWith("CLASS_") ? "P" : "S";
    const yearMark = String(new Date().getFullYear()).slice(2);
    const created = await prisma.$transaction(async (tx) => {
      const permanentId = await nextStudentPermanentId(tx, yearMark, band);
      const studentNumber = await nextStudentNumber(tx, school.id);
      const rollNumber = await nextRollNumber(tx, section.id);
      const dobDate = new Date(body.data.dateOfBirth);
      const admittedOnDate = body.data.admissionDate
        ? new Date(`${body.data.admissionDate}T00:00:00.000Z`)
        : section.classGroup.academicYear.isCurrent
          ? new Date()
          : section.classGroup.academicYear.startDate;
      if (Number.isNaN(admittedOnDate.getTime()) || admittedOnDate.getTime() < dobDate.getTime()) {
        throw new HttpError(400, "Admission date must be a valid date on or after the student's date of birth.");
      }

      const student = await tx.student.create({
        data: {
          organizationId: school.organizationId,
          permanentId,
          firstName: body.data.firstName,
          fatherName: body.data.fatherName,
          grandfatherName: body.data.grandfatherName,
          motherName: body.data.motherName?.trim() || null,
          gender: body.data.gender,
          dateOfBirth: new Date(body.data.dateOfBirth),
          phone: body.data.phone || null,
          nationalId: studentNira,
          nationality: body.data.nationality?.trim() || null,
          placeOfBirth: body.data.placeOfBirth?.trim() || null,
          address: body.data.address?.trim() || null,
          emergencyContactName: body.data.emergencyContactName?.trim() || null,
          emergencyContactPhone: body.data.emergencyContactPhone?.trim() || null,
          previousSchoolId,
          previousSchoolName: previousSchoolId ? null : (body.data.previousSchoolName?.trim() || null),
          previousClass: (previousSchoolId || body.data.previousSchoolName) ? body.data.previousClass || null : null,
          leavingYear: (previousSchoolId || body.data.previousSchoolName) ? body.data.leavingYear || null : null,
          transferCertificateNo: (previousSchoolId || body.data.previousSchoolName) ? body.data.transferCertificateNo || null : null,
          staffNotes: body.data.notes || null,
          admissionDate: admittedOnDate,
        },
      });
      const enrollment = await tx.enrollment.create({
        data: {
          studentId: student.id,
          schoolId: school.id,
          academicYearId: body.data.academicYearId,
          classGroupId: section.classGroupId,
          sectionId: section.id,
          studentNumber,
          rollNumber,
          admittedOn: admittedOnDate,
          enrollmentStartDate: admittedOnDate,
        },
      });
      const fs = body.data.feeSetup;
      if (fs?.arrangementType && fs.arrangementType !== "NORMAL") {
        const isSuper = req.authUser!.role === "SUPER_ADMIN";
        const reason = fs.arrangementReason?.trim() || `${fs.arrangementType.replace(/_/g, " ")} requested at admission`;
        await tx.studentFeeArrangement.create({
          data: {
            schoolId: school.id,
            enrollmentId: enrollment.id,
            studentId: student.id,
            arrangementType: fs.arrangementType,
            discountPercent: fs.discountPercent ?? null,
            discountAmount: fs.discountAmount ?? null,
            specialMonthlyFee: fs.specialMonthlyFee ?? null,
            effectiveFrom: admittedOnDate,
            reason,
            approvedByUserId: isSuper ? req.authUser!.id : "PENDING_APPROVAL",
            isActive: isSuper,
          },
        });
        if (!isSuper) {
          const reqType =
            fs.arrangementType === "FREE_EDUCATION"
              ? "FREE_EDUCATION"
              : fs.arrangementType === "PARTIAL_DISCOUNT"
                ? "INDIVIDUAL_DISCOUNT"
                : "SPECIAL_DISCOUNT";
          await tx.feeApprovalRequest.create({
            data: {
              organizationId: school.organizationId,
              schoolId: school.id,
              studentId: student.id,
              enrollmentId: enrollment.id,
              requestType: reqType,
              status: "PENDING_CENTRAL_ACCOUNTANT",
              requestedPercent: fs.discountPercent ?? null,
              requestedAmountCents: fs.discountAmount ? fs.discountAmount * 100 : null,
              effectiveFrom: admittedOnDate,
              reason,
              requestedByUserId: req.authUser!.id,
              requestedByRole: req.authUser!.role,
              schoolAdminUserId: req.authUser!.id,
              schoolAdminAt: new Date(),
              auditTrail: [
                {
                  action: "SUBMITTED_AT_ADMISSION",
                  byUserId: req.authUser!.id,
                  byRole: req.authUser!.role,
                  at: new Date().toISOString(),
                  toStatus: "PENDING_CENTRAL_ACCOUNTANT",
                  note: reason,
                },
              ],
            },
          });
        }
      }
      const generatedFees = await generateMonthlyInvoicesForEnrollment(tx, {
        enrollmentId: enrollment.id,
        includeAnnualExam: false,
        includeAdmissionFee: true,
        admissionFeeDecision: fs?.admissionFeeDecision ?? "UNPAID",
        admissionPaymentMethod: fs?.admissionPaymentMethod,
        admissionTransactionRef: fs?.admissionTransactionRef,
        actorUserId: req.authUser!.id,
      });

      const admissionMonthLabel = new Intl.DateTimeFormat("en-US", {
        month: "long",
        year: "numeric",
        timeZone: "UTC",
      }).format(admittedOnDate);

      // Strictly match the calendar admission month TUITION invoice (never shift to a later month)
      const admissionMonthTuition = generatedFees.find(
        (f) =>
          f.type === "TUITION" &&
          (f.billingMonth || "").trim().toLowerCase() === admissionMonthLabel.toLowerCase(),
      );

      if (fs?.firstMonthDecision && fs.firstMonthDecision !== "CHARGE_FULL") {
        if (admissionMonthTuition) {
          const origCents =
            admissionMonthTuition.amountCents || admissionMonthTuition.amount * 100;
          const chargedCents =
            fs.firstMonthDecision === "WAIVE_FIRST_MONTH"
              ? 0
              : Math.min(origCents, (fs.firstMonthChargedAmount ?? 0) * 100);
          const waivedCents = Math.max(origCents - chargedCents, 0);
          const fmReason =
            fs.firstMonthReason?.trim() ||
            `${fs.firstMonthDecision.replace(/_/g, " ")} at registration`;

          let approvalReqId: string | null = null;
          if (waivedCents > 0) {
            const appr = await tx.feeApprovalRequest.create({
              data: {
                organizationId: school.organizationId,
                schoolId: school.id,
                studentId: student.id,
                enrollmentId: enrollment.id,
                studentFeeId: admissionMonthTuition.id,
                requestType:
                  fs.firstMonthDecision === "WAIVE_FIRST_MONTH"
                    ? "MID_MONTH_WAIVER"
                    : "SPECIAL_DISCOUNT",
                status: "PENDING_CENTRAL_ACCOUNTANT",
                requestedAmountCents: waivedCents,
                reason: fmReason,
                requestedByUserId: req.authUser!.id,
                requestedByRole: req.authUser!.role,
                schoolAdminUserId: req.authUser!.id,
                schoolAdminAt: new Date(),
                auditTrail: [
                  {
                    action: "FIRST_MONTH_DECISION_AT_ADMISSION",
                    byUserId: req.authUser!.id,
                    byRole: req.authUser!.role,
                    at: new Date().toISOString(),
                    toStatus: "PENDING_CENTRAL_ACCOUNTANT",
                    note: fmReason,
                  },
                ],
              },
            });
            approvalReqId = appr.id;
          }

          await tx.midMonthAdmissionDecision.create({
            data: {
              organizationId: school.organizationId,
              schoolId: school.id,
              enrollmentId: enrollment.id,
              studentId: student.id,
              academicYearId: enrollment.academicYearId,
              billingMonth: admissionMonthLabel,
              decision: fs.firstMonthDecision,
              originalAmountCents: origCents,
              chargedAmountCents: chargedCents,
              waivedAmountCents: waivedCents,
              reason: fmReason,
              decidedByUserId: req.authUser!.id,
              approvalRequestId: approvalReqId,
            },
          });
        }
      }

      if (body.data.firstMonthPayment) {
        if (!admissionMonthTuition) {
          throw new HttpError(
            400,
            `First-month tuition payment cannot be recorded because ${admissionMonthLabel} is not a chargeable month for this section.`,
          );
        }
        if (fs?.firstMonthDecision === "WAIVE_FIRST_MONTH") {
          throw new HttpError(
            400,
            "Cannot record a first-month tuition payment while requesting a full first-month waiver.",
          );
        }
        const fmp = body.data.firstMonthPayment;
        await recordInvoicePayment(tx, {
          feeId: admissionMonthTuition.id,
          school: { id: school.id, code: school.code, organizationId: school.organizationId },
          actorUserId: req.authUser!.id,
          allocations: [
            {
              paymentMethod: fmp.paymentMethod === "E_DAHAB" ? "EDAHAB" : fmp.paymentMethod,
              amountCents: fmp.amountCents,
              transactionRef: fmp.transactionRef?.trim() || null,
            },
          ],
          note: `First-month tuition payment at admission (${admissionMonthLabel})`,
          idempotencyKey: fmp.idempotencyKey,
        });
      }

      const allGuardianInputs = [
        ...(body.data.guardians ?? []),
        ...(body.data.guardian ? [body.data.guardian] : []),
      ];
      const linkedGuardianIds = new Set<string>();
      for (const guardianInputData of allGuardianInputs) {
        const hasGuardian =
          guardianInputData &&
          (guardianInputData.id ||
            (guardianInputData.firstName && guardianInputData.lastName));
        if (!hasGuardian) continue;
        const guardian = await resolveGuardian(tx, school.organizationId, {
          ...guardianInputData,
          relationship: guardianInputData.relationship || "GUARDIAN",
        });
        if (linkedGuardianIds.has(guardian.id)) continue;
        linkedGuardianIds.add(guardian.id);
        await tx.studentGuardian.create({
          data: {
            studentId: student.id,
            guardianId: guardian.id,
            relationship: guardianInputData.relationship || "GUARDIAN",
          },
        });
        await syncGuardianLifecycle(tx, guardian.id);
      }
      return student;
    });
    if (body.data.email) await ensureStudentLoginEmail(created, school.id, body.data.email);
    res.status(201).json({ id: created.id, permanentId: created.permanentId });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      const target = Array.isArray(error.meta?.target) ? error.meta.target.join(" ") : String(error.meta?.target ?? "");
      if (target.toLowerCase().includes("nationalid")) {
        next(new HttpError(409, "This NIRA is already registered. NIRA is optional, so leave it empty."));
        return;
      }
      next(new HttpError(409, "Could not save the student. Try again."));
      return;
    }
    next(error);
  }
});

async function resolveGuardian(
  tx: Prisma.TransactionClient,
  organizationId: string,
  input: z.infer<typeof guardianInput>,
) {
  if (input.id) {
    const existing = await tx.guardian.findFirst({ where: { id: input.id, organizationId } });
    if (!existing) throw new HttpError(404, "Guardian was not found.");
    return existing;
  }
  if (input.nationalId) {
    const byNira = await tx.guardian.findFirst({ where: { nationalId: input.nationalId } });
    if (byNira) {
      if (byNira.organizationId !== organizationId) {
        throw new HttpError(409, "This parent NIRA is already registered. NIRA is optional, so leave it empty or search for the parent.");
      }
      return byNira;
    }
  }
  if (!input.firstName || !input.lastName) {
    throw new HttpError(400, "Parent first name and last name are needed only when you add a parent. You can skip the parent.");
  }
  const publicId = await nextGuardianPublicId(tx);
  return tx.guardian.create({
    data: {
      organizationId,
      publicId,
      firstName: input.firstName,
      lastName: input.lastName,
      phone: input.phone?.trim() || "",
      email: input.email || null,
      nationalId: input.nationalId || null,
    },
  });
}

const externalMarkInputSchema = z.object({
  enrollmentId: z.string().optional(),
  academicYearId: z.string().optional(),
  term: z.enum(["TERM_1", "TERM_2"]).default("TERM_1"),
  originSchool: z.string().trim().min(1, "Previous school name is required.").max(120),
  subject: z.string().trim().min(1, "Subject name is required.").max(100),
  marksObtained: z.number().min(0).max(1000),
  maxMarks: z.number().min(1).max(1000).default(100),
  gradeOrClass: z.string().trim().max(40).optional(),
  examYear: z.string().trim().max(30).optional(),
  isVerified: z.boolean().default(false),
  notes: z.string().trim().max(500).optional(),
});

const externalMarkImportSchema = z.object({
  academicYearId: z.string().optional(),
  term: z.enum(["TERM_1", "TERM_2"]).default("TERM_1"),
  originSchool: z.string().trim().min(1, "Previous school name is required.").max(120),
  gradeOrClass: z.string().trim().max(40).optional(),
  examYear: z.string().trim().max(30).optional(),
  isVerified: z.boolean().default(false),
  rows: z.array(z.object({
    subject: z.string().trim().min(1).max(100),
    marksObtained: z.number().min(0).max(1000),
    maxMarks: z.number().min(1).max(1000).default(100),
    notes: z.string().trim().max(500).optional(),
  })).min(1).max(40),
});

const externalMarkEditSchema = z.object({
  marksObtained: z.number().min(0).max(1000),
  maxMarks: z.number().min(1).max(1000).optional(),
  reason: z.string().trim().min(3, "A clear reason is required to edit an external mark.").max(500),
  notes: z.string().trim().max(500).optional(),
});

async function findAuthorizedStudentForExternalRecord(studentId: string, schoolId: string, organizationId: string) {
  return prisma.student.findFirst({
    where: {
      id: studentId,
      organizationId,
      OR: [
        { enrollments: { some: { schoolId } } },
        { alumniRecords: { some: { schoolId } } },
      ],
    },
  });
}

studentsRouter.post("/students/:id/external-marks", requireRole("SCHOOL_ADMIN"), async (req, res, next) => {
  try {
    const school = await schoolOfAdmin(req.authUser!.id);
    const student = await findAuthorizedStudentForExternalRecord(String(req.params.id), school.id, school.organizationId);
    if (!student) throw new HttpError(404, "Student was not found in your authorized school.");

    const body = externalMarkInputSchema.safeParse(req.body ?? {});
    if (!body.success) {
      throw new HttpError(400, body.error.issues[0]?.message || "Invalid examination mark details.");
    }
    if (body.data.marksObtained > body.data.maxMarks) {
      throw new HttpError(400, `Marks (${body.data.marksObtained}) cannot exceed maximum marks (${body.data.maxMarks}).`);
    }

    const existingDup = await prisma.externalExamRecord.findFirst({
      where: {
        studentId: student.id,
        term: body.data.term,
        subject: { equals: body.data.subject.trim(), mode: "insensitive" },
        ...(body.data.examYear ? { examYear: body.data.examYear } : {}),
      },
    });
    if (existingDup) {
      throw new HttpError(409, `Subject "${body.data.subject}" already exists in this student's external ${body.data.term} record.`);
    }

    const resolvedEnrollment = !body.data.enrollmentId || !body.data.academicYearId
      ? await prisma.enrollment.findFirst({
        where: {
          studentId: student.id,
          schoolId: school.id,
          ...(body.data.examYear ? { academicYear: { name: body.data.examYear } } : {}),
        },
        orderBy: [{ status: "asc" }, { createdAt: "desc" }],
        select: { id: true, academicYearId: true },
      }) ?? await prisma.enrollment.findFirst({
        where: { studentId: student.id, schoolId: school.id },
        orderBy: [{ createdAt: "desc" }],
        select: { id: true, academicYearId: true },
      })
      : null;

    const created = await prisma.externalExamRecord.create({
      data: {
        studentId: student.id,
        schoolId: school.id,
        enrollmentId: body.data.enrollmentId || resolvedEnrollment?.id || null,
        academicYearId: body.data.academicYearId || resolvedEnrollment?.academicYearId || null,
        term: body.data.term,
        originSchool: body.data.originSchool.trim(),
        subject: body.data.subject.trim(),
        originalMarks: body.data.marksObtained,
        marksObtained: body.data.marksObtained,
        maxMarks: body.data.maxMarks,
        gradeOrClass: body.data.gradeOrClass || null,
        examYear: body.data.examYear || null,
        source: "MANUAL",
        isVerified: Boolean(body.data.isVerified),
        verifiedByUserId: body.data.isVerified ? req.authUser!.id : null,
        verifiedAt: body.data.isVerified ? new Date() : null,
        createdByUserId: req.authUser!.id,
        updatedByUserId: req.authUser!.id,
        notes: body.data.notes || null,
      },
    });

    await writeAudit({
      schoolId: school.id,
      actorUserId: req.authUser!.id,
      action: "EXTERNAL_EXAM_MARK_RECORDED",
      entityType: "ExternalExamRecord",
      entityId: created.id,
      summary: `Recorded student-specific external ${created.term} mark for ${student.permanentId} from ${created.originSchool}: ${created.subject} (${created.marksObtained}/${created.maxMarks}) via MANUAL.`,
    });

    res.status(201).json(created);
  } catch (error) {
    next(error);
  }
});

studentsRouter.post("/students/:id/external-marks/import", requireRole("SCHOOL_ADMIN"), async (req, res, next) => {
  try {
    const school = await schoolOfAdmin(req.authUser!.id);
    const student = await findAuthorizedStudentForExternalRecord(String(req.params.id), school.id, school.organizationId);
    if (!student) throw new HttpError(404, "Student was not found in your authorized school.");

    const body = externalMarkImportSchema.safeParse(req.body ?? {});
    if (!body.success) {
      throw new HttpError(400, body.error.issues[0]?.message || "Invalid Excel import payload.");
    }

    const seenInFile = new Set<string>();
    for (let i = 0; i < body.data.rows.length; i += 1) {
      const row = body.data.rows[i];
      const key = row.subject.trim().toLowerCase();
      if (seenInFile.has(key)) {
        throw new HttpError(400, `Duplicate subject "${row.subject}" found in uploaded file (row ${i + 1}).`);
      }
      seenInFile.add(key);
      if (row.marksObtained > row.maxMarks) {
        throw new HttpError(400, `Row ${i + 1} (${row.subject}): marks (${row.marksObtained}) exceed maximum marks (${row.maxMarks}).`);
      }
    }

    const existingRecords = await prisma.externalExamRecord.findMany({
      where: {
        studentId: student.id,
        term: body.data.term,
        ...(body.data.examYear ? { examYear: body.data.examYear } : {}),
      },
      select: { subject: true },
    });
    const existingSet = new Set(existingRecords.map((r) => r.subject.trim().toLowerCase()));
    for (const row of body.data.rows) {
      if (existingSet.has(row.subject.trim().toLowerCase())) {
        throw new HttpError(409, `Duplicate import blocked: "${row.subject}" already exists in this student's external ${body.data.term} record.`);
      }
    }

    const resolvedImportEnrollment = !body.data.academicYearId
      ? await prisma.enrollment.findFirst({
        where: {
          studentId: student.id,
          schoolId: school.id,
          ...(body.data.examYear ? { academicYear: { name: body.data.examYear } } : {}),
        },
        orderBy: [{ status: "asc" }, { createdAt: "desc" }],
        select: { id: true, academicYearId: true },
      }) ?? await prisma.enrollment.findFirst({
        where: { studentId: student.id, schoolId: school.id },
        orderBy: [{ createdAt: "desc" }],
        select: { id: true, academicYearId: true },
      })
      : null;

    const now = new Date();
    const createdRows = await prisma.$transaction(
      body.data.rows.map((row) =>
        prisma.externalExamRecord.create({
          data: {
            studentId: student.id,
            schoolId: school.id,
            enrollmentId: resolvedImportEnrollment?.id || null,
            academicYearId: body.data.academicYearId || resolvedImportEnrollment?.academicYearId || null,
            term: body.data.term,
            originSchool: body.data.originSchool.trim(),
            subject: row.subject.trim(),
            originalMarks: row.marksObtained,
            marksObtained: row.marksObtained,
            maxMarks: row.maxMarks,
            gradeOrClass: body.data.gradeOrClass || null,
            examYear: body.data.examYear || null,
            source: "EXCEL_IMPORT",
            isVerified: Boolean(body.data.isVerified),
            verifiedByUserId: body.data.isVerified ? req.authUser!.id : null,
            verifiedAt: body.data.isVerified ? now : null,
            createdByUserId: req.authUser!.id,
            updatedByUserId: req.authUser!.id,
            notes: row.notes || null,
          },
        }),
      ),
    );

    await writeAudit({
      schoolId: school.id,
      actorUserId: req.authUser!.id,
      action: "EXTERNAL_EXAM_MARKS_IMPORTED",
      entityType: "Student",
      entityId: student.id,
      summary: `Imported ${createdRows.length} external ${body.data.term} subject mark(s) for ${student.permanentId} from ${body.data.originSchool} via EXCEL_IMPORT.`,
    });

    res.status(201).json({ ok: true, count: createdRows.length, records: createdRows });
  } catch (error) {
    next(error);
  }
});

studentsRouter.patch("/students/:id/external-marks/:markId", requireRole("SCHOOL_ADMIN"), async (req, res, next) => {
  try {
    const school = await schoolOfAdmin(req.authUser!.id);
    const student = await findAuthorizedStudentForExternalRecord(String(req.params.id), school.id, school.organizationId);
    if (!student) throw new HttpError(404, "Student was not found in your authorized school.");

    const body = externalMarkEditSchema.safeParse(req.body ?? {});
    if (!body.success) {
      throw new HttpError(400, body.error.issues[0]?.message || "Valid marks and edit reason are required.");
    }

    const record = await prisma.externalExamRecord.findFirst({
      where: {
        id: String(req.params.markId),
        studentId: student.id,
        OR: [{ schoolId: school.id }, { schoolId: null }],
      },
    });
    if (!record) throw new HttpError(404, "External examination record not found.");

    const nextMax = body.data.maxMarks ?? record.maxMarks ?? 100;
    if (body.data.marksObtained > nextMax) {
      throw new HttpError(400, `Marks (${body.data.marksObtained}) cannot exceed maximum marks (${nextMax}).`);
    }

    const editorName = `${req.authUser!.firstName} ${req.authUser!.lastName}`.trim();
    const updated = await prisma.$transaction(async (tx) => {
      await tx.externalExamRevision.create({
        data: {
          recordId: record.id,
          previousMarks: record.marksObtained,
          newMarks: body.data.marksObtained,
          reason: body.data.reason,
          editedByUserId: req.authUser!.id,
          editedByName: editorName || req.authUser!.email,
        },
      });

      return tx.externalExamRecord.update({
        where: { id: record.id },
        data: {
          originalMarks: record.originalMarks ?? record.marksObtained,
          marksObtained: body.data.marksObtained,
          maxMarks: nextMax,
          updatedByUserId: req.authUser!.id,
          ...(body.data.notes !== undefined ? { notes: body.data.notes || null } : {}),
        },
        include: { revisions: { orderBy: { createdAt: "desc" } } },
      });
    });

    await writeAudit({
      schoolId: school.id,
      actorUserId: req.authUser!.id,
      action: "EXTERNAL_EXAM_MARK_EDITED",
      entityType: "ExternalExamRecord",
      entityId: updated.id,
      summary: `Edited external mark for ${student.permanentId} (${updated.subject}): ${record.marksObtained} -> ${updated.marksObtained}/${nextMax}. Reason: ${body.data.reason}`,
    });

    res.json(updated);
  } catch (error) {
    next(error);
  }
});

studentsRouter.patch("/students/:id/external-marks/:markId/verify", requireRole("SCHOOL_ADMIN"), async (req, res, next) => {
  try {
    const school = await schoolOfAdmin(req.authUser!.id);
    const student = await findAuthorizedStudentForExternalRecord(String(req.params.id), school.id, school.organizationId);
    if (!student) throw new HttpError(404, "Student was not found in your authorized school.");

    const body = z.object({ isVerified: z.boolean().default(true) }).safeParse(req.body ?? {});
    const isVerified = body.success ? body.data.isVerified : true;

    const record = await prisma.externalExamRecord.findFirst({
      where: {
        id: String(req.params.markId),
        studentId: student.id,
        OR: [{ schoolId: school.id }, { schoolId: null }],
      },
    });
    if (!record) throw new HttpError(404, "External examination record not found.");

    const updated = await prisma.externalExamRecord.update({
      where: { id: record.id },
      data: {
        isVerified,
        verifiedByUserId: isVerified ? req.authUser!.id : null,
        verifiedAt: isVerified ? new Date() : null,
        updatedByUserId: req.authUser!.id,
      },
    });

    await writeAudit({
      schoolId: school.id,
      actorUserId: req.authUser!.id,
      action: isVerified ? "EXTERNAL_EXAM_MARK_VERIFIED" : "EXTERNAL_EXAM_MARK_UNVERIFIED",
      entityType: "ExternalExamRecord",
      entityId: updated.id,
      summary: `${isVerified ? "Verified" : "Unverified"} external examination mark for subject ${updated.subject}.`,
    });

    res.json(updated);
  } catch (error) {
    next(error);
  }
});
