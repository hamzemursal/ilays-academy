import { Prisma } from "@prisma/client";
import { Router } from "express";
import { z } from "zod";
import { writeAudit } from "../lib/audit.js";
import { feeTypeToRevenueCode, methodToAssetAccountCode, postJournalEntry, reverseJournalEntry } from "../lib/ledger.js";
import { recordInvoicePayment } from "../lib/feesPayment.js";
import { generateMonthlyInvoicesForEnrollment } from "../lib/feesSetup.js";
import { levelLabel } from "../lib/levels.js";
import { runMonthlyFeeBilling } from "../jobs/monthlyFeeBilling.js";
import { prisma } from "../lib/prisma.js";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { HttpError } from "../middleware/error.js";
import { getLinkedEmployeeId } from "../middleware/assignmentAuth.js";
import { resolveBranchAndScope } from "./feesExtended.js";

async function schoolStaff(
  userId: string,
  roles: Array<"SCHOOL_ADMIN" | "ACCOUNTANT" | "STAFF">,
  requestedSchoolId?: string,
) {
  const user = await prisma.user.findUnique({ where: { id: userId }, include: { school: true } });
  if (!user) {
    throw new HttpError(403, "You are not allowed to access this record.");
  }

  // 0. Central Accountant (no fixed branch; must select a branch in the same organization)
  if (user.role === "ACCOUNTANT" && roles.includes("ACCOUNTANT") && !user.schoolId) {
    const accountant = await prisma.accountant.findFirst({
      where: { userId, status: "ACTIVE" },
      include: { branches: { where: { status: "ACTIVE" } } },
    });
    if (accountant && accountant.branches.length === 0) {
      if (!requestedSchoolId) {
        throw new HttpError(400, "Please select a school branch first.");
      }
      const targetSchool = await prisma.school.findFirst({
        where: { id: requestedSchoolId, organizationId: accountant.organizationId, isActive: true },
      });
      if (!targetSchool) {
        throw new HttpError(404, "Selected school branch was not found.");
      }
      return targetSchool;
    }
  }

  // 0b. Super Admin with explicit branch query
  if (user.role === "SUPER_ADMIN" && requestedSchoolId) {
    const targetSchool = await prisma.school.findFirst({
      where: { id: requestedSchoolId, isActive: true },
    });
    if (!targetSchool) {
      throw new HttpError(404, "Selected school branch was not found.");
    }
    return targetSchool;
  }

  if (!user.school?.isActive) {
    throw new HttpError(403, "You are not allowed to access this record.");
  }

  // 1. Super Admin with branch scope
  if (user.role === "SUPER_ADMIN" && Boolean(user.schoolId)) {
    return user.school;
  }

  // 2. School Admin (restricted to their assigned branch)
  if (user.role === "SCHOOL_ADMIN") {
    const adminAssoc = await prisma.adminSchool.findFirst({
      where: { admin: { userId }, schoolId: user.schoolId!, status: "ACTIVE" },
    });
    if (adminAssoc || user.schoolId === user.school.id) {
      return user.school;
    }
  }

  // 3. Accountant (check active branch membership or active ACCOUNTING / FINANCE assignment)
  if (user.role === "ACCOUNTANT") {
    const accountant = await prisma.accountant.findFirst({
      where: { userId, status: "ACTIVE" },
      include: { branches: { where: { status: "ACTIVE", schoolId: user.school.id } } },
    });
    if (accountant && accountant.branches.length > 0) {
      return user.school;
    }
    // Also check employee assignment for ACCOUNTING or FINANCE
    const empId = accountant?.employeeId || await getLinkedEmployeeId(userId);
    if (empId) {
      const activeAsgn = await prisma.employeeAssignment.findFirst({
        where: {
          employeeId: empId,
          schoolId: user.school.id,
          responsibility: { in: ["ACCOUNTING", "FINANCE"] },
          status: "ACTIVE",
        },
      });
      if (activeAsgn) return user.school;
    }
  }

  // 4. Staff / Other Employee: MUST have active FINANCE or ACCOUNTING assignment at the target branch
  if (user.role === "STAFF") {
    const empId = await getLinkedEmployeeId(userId);
    const targetSchoolId = requestedSchoolId || user.school?.id;
    if (empId && targetSchoolId) {
      const activeAsgn = await prisma.employeeAssignment.findFirst({
        where: {
          employeeId: empId,
          schoolId: targetSchoolId,
          responsibility: { in: ["FINANCE", "ACCOUNTING"] },
          status: "ACTIVE",
        },
      });
      if (activeAsgn) {
        const targetSchool = await prisma.school.findFirst({
          where: { id: targetSchoolId, isActive: true },
        });
        if (targetSchool) return targetSchool;
      }
    }
  }

  throw new HttpError(403, "You do not have an active FINANCE or ACCOUNTING assignment for this branch.");
}

async function nextValue(tx: Prisma.TransactionClient, key: string) {
  const rows = await tx.$queryRaw<Array<{ value: number }>>`
    INSERT INTO "IdSequence" ("id", "value") VALUES (${key}, 1)
    ON CONFLICT ("id") DO UPDATE SET "value" = "IdSequence"."value" + 1
    RETURNING "value"
  `;
  return rows[0].value;
}

function feeStatus(amount: number, paidAmount: number, waived: boolean): "UNPAID" | "PARTIALLY_PAID" | "PAID" | "WAIVED" {
  if (waived) return "WAIVED";
  if (paidAmount <= 0) return "UNPAID";
  if (paidAmount >= amount) return "PAID";
  return "PARTIALLY_PAID";
}

export const feesRouter = Router();

feesRouter.get(
  "/fees/branches",
  requireAuth,
  requireRole("SUPER_ADMIN", "SCHOOL_ADMIN", "ACCOUNTANT"),
  async (req, res, next) => {
    try {
      const scope = await resolveBranchAndScope(req.authUser!.id);
      if (scope.user.role === "SUPER_ADMIN" || scope.isCentralAccountant) {
        const schools = await prisma.school.findMany({
          where: { organizationId: scope.organizationId, isActive: true },
          orderBy: { name: "asc" },
          select: { id: true, name: true, code: true },
        });
        res.json(schools);
        return;
      }
      if (scope.school) {
        res.json([{ id: scope.school.id, name: scope.school.name, code: scope.school.code }]);
        return;
      }
      res.json([]);
    } catch (error) {
      next(error);
    }
  },
);

feesRouter.get("/fees", requireAuth, requireRole("SCHOOL_ADMIN", "ACCOUNTANT", "STAFF"), async (req, res, next) => {
  try {
    const requestedSchoolId = req.query.schoolId ? String(req.query.schoolId) : undefined;
    const school = await schoolStaff(req.authUser!.id, ["SCHOOL_ADMIN", "ACCOUNTANT", "STAFF"], requestedSchoolId);
    const scope = String(req.query.scope || "collectible");
    const page = Math.max(1, Number(req.query.page || 1));
    const pageSize = Math.min(100, Math.max(1, Number(req.query.pageSize || 25)));
    const academicYearId = req.query.academicYearId ? String(req.query.academicYearId) : undefined;
    const status = req.query.status ? String(req.query.status) : undefined;
    const feeType = req.query.type ? String(req.query.type) : undefined;
    const search = req.query.search ? String(req.query.search).trim() : "";

    const where: Prisma.StudentFeeWhereInput = {
      ...(scope === "origin"
        ? { OR: [{ originSchoolId: school.id }, { originSchoolId: null, schoolId: school.id }] }
        : { OR: [{ collectionOwnerSchoolId: school.id }, { collectionOwnerSchoolId: null, schoolId: school.id }] }),
      ...(academicYearId ? { academicYearId } : {}),
      ...(status ? { status: status as any } : {}),
      ...(feeType ? { type: feeType as any } : {}),
      ...(search
        ? {
            OR: [
              { invoiceNumber: { contains: search, mode: "insensitive" } },
              {
                enrollment: {
                  student: {
                    OR: [
                      { firstName: { contains: search, mode: "insensitive" } },
                      { fatherName: { contains: search, mode: "insensitive" } },
                      { permanentId: { contains: search, mode: "insensitive" } },
                    ],
                  },
                },
              },
            ],
          }
        : {}),
    };

    const [total, fees] = await Promise.all([
      prisma.studentFee.count({ where }),
      prisma.studentFee.findMany({
        where,
        skip: (page - 1) * pageSize,
        take: pageSize,
        include: {
          enrollment: { include: { student: true, academicYear: true, section: { include: { classGroup: true } } } },
          payments: {
            where: { voidedAt: null },
            include: { allocations: true },
            orderBy: { createdAt: "desc" },
          },
        },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      }),
    ]);

    const items = fees.map((fee) => {
      const amountCents = fee.amountCents > 0 ? fee.amountCents : fee.amount * 100;
      const discountCents = fee.discountCents > 0 ? fee.discountCents : fee.discountAmount * 100;
      const paidCents = fee.paidCents > 0 ? fee.paidCents : fee.paidAmount * 100;
      const netDueCents = Math.max(amountCents - discountCents, 0);
      const balanceCents = fee.status === "WAIVED" ? 0 : Math.max(netDueCents - paidCents, 0);
      return {
        id: fee.id,
        invoiceNumber: fee.invoiceNumber,
        title: fee.title,
        type: fee.type,
        billingMonth: fee.billingMonth,
        dueDate: fee.dueDate,
        amount: fee.amount,
        discountAmount: fee.discountAmount,
        paidAmount: fee.paidAmount,
        balance: Math.round(balanceCents / 100),
        amountCents,
        discountCents,
        paidCents,
        balanceCents,
        status: fee.status,
        originSchoolId: fee.originSchoolId ?? fee.schoolId,
        collectionOwnerSchoolId: fee.collectionOwnerSchoolId ?? fee.schoolId,
        year: fee.enrollment.academicYear.name,
        academicYearId: fee.academicYearId,
        className: fee.enrollment.section?.classGroup?.level ?? null,
        sectionName: fee.enrollment.section?.name ?? null,
        student: `${fee.enrollment.student.firstName} ${fee.enrollment.student.fatherName}`,
        permanentId: fee.enrollment.student.permanentId,
        payments: fee.payments,
      };
    });

    res.json({
      items,
      total,
      page,
      pageSize,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
    });
  } catch (error) {
    next(error);
  }
});

feesRouter.post("/fees", requireAuth, requireRole("SCHOOL_ADMIN", "ACCOUNTANT", "STAFF"), async (req, res, next) => {
  try {
    const school = await schoolStaff(req.authUser!.id, ["SCHOOL_ADMIN", "ACCOUNTANT", "STAFF"]);
    const body = z.object({
      enrollmentId: z.string(),
      type: z.enum(["TUITION", "REGISTRATION", "TRANSPORT", "EXAM", "UNIFORM", "BOOKS", "OTHER"]),
      title: z.string().trim().min(2),
      amount: z.number().int().positive(),
      discountAmount: z.number().int().min(0).optional(),
      billingMonth: z.string().trim().max(40).optional(),
      dueDate: z.string().optional(),
    }).safeParse(req.body);
    if (!body.success) throw new HttpError(400, "Choose a student enrollment, fee type, title, and amount.");
    const discountAmount = body.data.discountAmount ?? 0;
    if (discountAmount > body.data.amount) {
      throw new HttpError(400, "Discount cannot exceed fee amount.");
    }
    const enrollment = await prisma.enrollment.findFirst({
      where: { id: body.data.enrollmentId, schoolId: school.id },
    });
    if (!enrollment) throw new HttpError(404, "Enrollment was not found.");
    const fee = await prisma.$transaction(async (tx) => {
      if (body.data.type === "REGISTRATION") {
        const existingAdmission = await tx.studentFee.findFirst({
          where: {
            type: "REGISTRATION",
            enrollment: { studentId: enrollment.studentId },
          },
          select: { id: true },
        });
        if (existingAdmission) {
          throw new HttpError(409, "Admission fee is a one-time charge and already exists for this student.");
        }
      }
      const seq = await nextValue(tx, `invoice:${school.id}`);
      const invoiceNumber = `INV-${school.code}-${String(seq).padStart(5, "0")}`;
      const due = body.data.dueDate ? new Date(body.data.dueDate) : null;
      const amountCents = body.data.amount * 100;
      const discountCents = discountAmount * 100;
      const created = await tx.studentFee.create({
        data: {
          organizationId: school.organizationId,
          schoolId: school.id,
          originSchoolId: school.id,
          collectionOwnerSchoolId: school.id,
          enrollmentId: enrollment.id,
          academicYearId: enrollment.academicYearId,
          invoiceNumber,
          type: body.data.type,
          title: body.data.title,
          billingMonth: body.data.billingMonth || null,
          amount: body.data.amount,
          discountAmount,
          amountCents,
          discountCents,
          dueDate: due && !Number.isNaN(due.getTime()) ? due : null,
        },
      });
      const netCents = Math.max(amountCents - discountCents, 0);
      if (netCents > 0) {
        await postJournalEntry(tx, {
          organizationId: school.organizationId,
          schoolId: school.id,
          sourceType: "INVOICE",
          sourceId: created.id,
          description: `Invoice ${invoiceNumber}: ${created.title}`,
          postedByUserId: req.authUser!.id,
          lines: [
            { accountCode: "1100", debitCents: netCents, memo: invoiceNumber },
            { accountCode: feeTypeToRevenueCode(created.type), creditCents: netCents, memo: created.title },
          ],
        });
      }
      return created;
    });
    await writeAudit({
      schoolId: school.id,
      actorUserId: req.authUser!.id,
      action: "FEE_CREATE",
      entityType: "StudentFee",
      entityId: fee.id,
      summary: `Created fee ${fee.invoiceNumber || fee.id} (${fee.title}) amount ${fee.amount}${discountAmount > 0 ? `, approved discount ${discountAmount}` : ""}`,
    });
    res.status(201).json(fee);
  } catch (error) {
    next(error);
  }
});

feesRouter.post("/fees/:id/payments", requireAuth, requireRole("SCHOOL_ADMIN", "ACCOUNTANT", "STAFF"), async (req, res, next) => {
  try {
    const school = await schoolStaff(req.authUser!.id, ["SCHOOL_ADMIN", "ACCOUNTANT", "STAFF"]);
    const allocationSchema = z.object({
      paymentMethod: z.enum(["CASH", "ZAAD", "EDAHAB", "E_DAHAB", "SAHAL", "BANK_TRANSFER", "OTHER"]),
      amountCents: z.number().int().positive(),
      transactionRef: z.string().trim().max(100).optional().nullable(),
    });
    const body = z.object({
      amount: z.number().int().positive().optional(),
      amountCents: z.number().int().positive().optional(),
      paymentMethod: z.enum(["CASH", "ZAAD", "EDAHAB", "E_DAHAB", "SAHAL", "BANK_TRANSFER", "OTHER"]).optional(),
      transactionRef: z.string().trim().max(100).optional(),
      note: z.string().optional(),
      idempotencyKey: z.string().trim().min(4).max(128).optional(),
      allocations: z.array(allocationSchema).min(1).max(10).optional(),
    }).safeParse(req.body);
    if (!body.success) throw new HttpError(400, "Valid payment amount or allocations are required.");

    const allocations = (
      body.data.allocations && body.data.allocations.length > 0
        ? body.data.allocations.map((a) => ({
          paymentMethod: (a.paymentMethod === "E_DAHAB" ? "EDAHAB" : a.paymentMethod) as "CASH" | "ZAAD" | "EDAHAB" | "SAHAL" | "BANK_TRANSFER" | "OTHER",
          amountCents: a.amountCents,
          transactionRef: a.transactionRef?.trim() || null,
        }))
        : [{
          paymentMethod: ((body.data.paymentMethod === "E_DAHAB" ? "EDAHAB" : body.data.paymentMethod) || "CASH") as "CASH" | "ZAAD" | "EDAHAB" | "SAHAL" | "BANK_TRANSFER" | "OTHER",
          amountCents: body.data.amountCents ?? ((body.data.amount ?? 0) * 100),
          transactionRef: body.data.transactionRef?.trim() || null,
        }]
    );

    const totalPaymentCents = allocations.reduce((sum, a) => sum + a.amountCents, 0);
    if (totalPaymentCents <= 0) {
      throw new HttpError(400, "Payment amount must be greater than zero.");
    }

    const idempotencyKey =
      body.data.idempotencyKey ||
      (typeof req.headers["idempotency-key"] === "string" ? req.headers["idempotency-key"].trim() : undefined);

    const feeId = String(req.params.id);
    const { payment, idempotentReplay } = await prisma.$transaction((tx) =>
      recordInvoicePayment(tx, {
        feeId,
        school: { id: school.id, code: school.code, organizationId: school.organizationId },
        actorUserId: req.authUser!.id,
        allocations,
        note: body.data.note,
        idempotencyKey,
      }),
    );

    if (idempotentReplay) {
      return res.status(200).json({ ...payment, idempotentReplay: true });
    }

    await writeAudit({
      schoolId: school.id,
      actorUserId: req.authUser!.id,
      action: "FEE_PAYMENT",
      entityType: "Payment",
      entityId: payment.id,
      summary: `Recorded payment ${payment.receiptNumber} amount $${(totalPaymentCents / 100).toFixed(2)} (${payment.paymentMethod})`,
    });
    res.status(201).json(payment);
  } catch (error: any) {
    if (error?.code === "P2002" || String(error?.message || "").includes("payment_alloc_live_ref_uniq")) {
      return next(new HttpError(409, "Duplicate provider transaction reference or idempotency conflict."));
    }
    next(error);
  }
});

feesRouter.post("/fees/:id/waive", requireAuth, requireRole("SUPER_ADMIN"), async (req, res, next) => {
  try {
    const body = z.object({ reason: z.string().trim().min(5) }).safeParse(req.body);
    if (!body.success) throw new HttpError(400, "A detailed emergency waiver reason (min 5 chars) is required.");
    const feeId = String(req.params.id);
    const result = await prisma.$transaction(async (tx) => {
      const fee = await tx.studentFee.findUnique({
        where: { id: feeId },
        include: { enrollment: true },
      });
      if (!fee) throw new HttpError(404, "Fee was not found.");
      if (fee.status === "PAID" || fee.status === "WAIVED") {
        throw new HttpError(400, `Cannot waive a fee that is already ${fee.status}.`);
      }
      const ownerSchoolId = fee.collectionOwnerSchoolId ?? fee.schoolId;
      const orgId = fee.organizationId ?? (await tx.school.findUnique({ where: { id: ownerSchoolId }, select: { organizationId: true } }))?.organizationId;
      if (!orgId) throw new HttpError(400, "Organization context missing for fee.");

      const amountCents = fee.amountCents > 0 ? fee.amountCents : fee.amount * 100;
      const discountCents = fee.discountCents > 0 ? fee.discountCents : fee.discountAmount * 100;
      const paidCents = fee.paidCents > 0 ? fee.paidCents : fee.paidAmount * 100;
      const remainingCents = Math.max(amountCents - discountCents - paidCents, 0);

      await tx.studentFee.update({
        where: { id: fee.id },
        data: { status: "WAIVED" },
      });

      const override = await tx.emergencyFeeOverride.create({
        data: {
          organizationId: orgId,
          schoolId: ownerSchoolId,
          studentId: fee.enrollment.studentId,
          studentFeeId: fee.id,
          overrideType: "EMERGENCY_WAIVER",
          amountCents: remainingCents,
          reason: body.data.reason,
          overriddenByUserId: req.authUser!.id,
        },
      });

      if (remainingCents > 0) {
        const je = await postJournalEntry(tx, {
          organizationId: orgId,
          schoolId: ownerSchoolId,
          sourceType: "EMERGENCY_WAIVER",
          sourceId: override.id,
          description: `Emergency waiver for ${fee.invoiceNumber || fee.id}: ${body.data.reason}`,
          postedByUserId: req.authUser!.id,
          lines: [
            { accountCode: "4910", debitCents: remainingCents, memo: body.data.reason },
            { accountCode: "1100", creditCents: remainingCents, memo: fee.invoiceNumber || fee.id },
          ],
        });
        await tx.emergencyFeeOverride.update({
          where: { id: override.id },
          data: { journalEntryId: je.id },
        });
      }

      return { fee, ownerSchoolId, override };
    });

    await writeAudit({
      schoolId: result.ownerSchoolId,
      actorUserId: req.authUser!.id,
      action: "EMERGENCY_FEE_WAIVE",
      entityType: "StudentFee",
      entityId: result.fee.id,
      summary: `SUPER_ADMIN emergency waiver for ${result.fee.invoiceNumber || result.fee.id}: ${body.data.reason}`,
    });
    res.json({ ok: true, reason: body.data.reason, overrideId: result.override.id });
  } catch (error) {
    next(error);
  }
});

feesRouter.post("/payments/:id/void", requireAuth, requireRole("SUPER_ADMIN"), async (req, res, next) => {
  try {
    const superAdmin = await prisma.user.findUnique({ where: { id: req.authUser!.id } });
    if (!superAdmin) throw new HttpError(401, "Unauthorized");
    const reason = z.object({ reason: z.string().trim().min(5, "A detailed emergency void reason (min 5 chars) is required.") }).safeParse(req.body);
    if (!reason.success) throw new HttpError(400, reason.error.issues[0]?.message || "A detailed emergency void reason (min 5 chars) is required.");

    const paymentId = String(req.params.id);
    const reversal = await prisma.$transaction(async (tx) => {
      const payment = await tx.payment.findFirst({
        where: {
          id: paymentId,
          voidedAt: null,
        },
        include: { studentFee: true, reversal: true },
      });
      if (!payment) throw new HttpError(404, "Active payment was not found.");
      if (payment.reversal) throw new HttpError(409, "Payment has already been reversed.");

      const targetSchoolId = payment.studentFee.collectionOwnerSchoolId ?? payment.studentFee.schoolId;

      const paymentCents = payment.amountCents > 0 ? payment.amountCents : payment.amount * 100;
      const now = new Date();

      await tx.payment.update({
        where: { id: payment.id },
        data: { voidedAt: now, voidReason: reason.data.reason },
      });
      await tx.paymentAllocation.updateMany({
        where: { paymentId: payment.id },
        data: { isVoided: true },
      });

      const currentPaidCents =
        payment.studentFee.paidCents > 0 ? payment.studentFee.paidCents : payment.studentFee.paidAmount * 100;
      const feeAmountCents =
        payment.studentFee.amountCents > 0 ? payment.studentFee.amountCents : payment.studentFee.amount * 100;
      const feeDiscountCents =
        payment.studentFee.discountCents > 0 ? payment.studentFee.discountCents : payment.studentFee.discountAmount * 100;

      const newPaidCents = Math.max(currentPaidCents - paymentCents, 0);
      const netDueCents = Math.max(feeAmountCents - feeDiscountCents, 0);

      await tx.studentFee.update({
        where: { id: payment.studentFeeId },
        data: {
          paidCents: newPaidCents,
          paidAmount: Math.round(newPaidCents / 100),
          status: feeStatus(netDueCents, newPaidCents, payment.studentFee.status === "WAIVED"),
        },
      });

      const originalJe = await tx.journalEntry.findFirst({
        where: { sourceType: "PAYMENT", sourceId: payment.id, status: "POSTED" },
      });
      let reversalJeId: string | null = null;
      if (originalJe) {
        const revJe = await reverseJournalEntry(tx, {
          originalEntryId: originalJe.id,
          reversedByUserId: req.authUser!.id,
          reason: reason.data.reason,
          sourceType: "PAYMENT_REVERSAL",
          sourceId: payment.id,
        });
        reversalJeId = revJe.id;
      }

      return tx.paymentReversal.create({
        data: {
          organizationId: payment.studentFee.organizationId ?? "",
          schoolId: targetSchoolId,
          paymentId: payment.id,
          studentFeeId: payment.studentFeeId,
          reversedCents: paymentCents,
          reason: reason.data.reason,
          reversedByUserId: req.authUser!.id,
          journalEntryId: reversalJeId,
        },
      });
    });

    await writeAudit({
      schoolId: reversal.schoolId,
      actorUserId: req.authUser!.id,
      action: "EMERGENCY_PAYMENT_VOID",
      entityType: "Payment",
      entityId: paymentId,
      summary: `Emergency Super Admin void of payment ${paymentId} (reversal ${reversal.id}, $${(reversal.reversedCents / 100).toFixed(2)}): ${reason.data.reason}`,
    });
    res.json({ ok: true, reversal });
  } catch (error) {
    next(error);
  }
});

feesRouter.get("/fees/billing/runs", requireAuth, requireRole("SUPER_ADMIN", "SCHOOL_ADMIN", "ACCOUNTANT"), async (req, res, next) => {
  try {
    const user = await prisma.user.findUnique({
      where: { id: req.authUser!.id },
      include: { school: { select: { organizationId: true } } },
    });
    if (!user) throw new HttpError(401, "Unauthorized");
    const orgId = user.school?.organizationId ?? (await prisma.organization.findFirst({ select: { id: true } }))?.id;
    if (!orgId) throw new HttpError(400, "Organization not found.");
    const runs = await prisma.feeBillingRun.findMany({
      where: {
        organizationId: orgId,
        ...(user.role !== "SUPER_ADMIN" && user.schoolId ? { schoolId: user.schoolId } : {}),
      },
      orderBy: { startedAt: "desc" },
      take: 30,
    });
    res.json(runs);
  } catch (error) {
    next(error);
  }
});

feesRouter.post("/fees/billing/run", requireAuth, requireRole("SUPER_ADMIN", "SCHOOL_ADMIN"), async (req, res, next) => {
  try {
    const user = await prisma.user.findUnique({ where: { id: req.authUser!.id } });
    if (!user) throw new HttpError(401, "Unauthorized");
    const body = z.object({
      targetMonthLabel: z.string().trim().max(40).optional(),
      catchUp: z.boolean().optional(),
      includeAnnualExam: z.boolean().optional(),
    }).safeParse(req.body ?? {});
    if (!body.success) throw new HttpError(400, "Invalid billing run parameters.");

    const runs = await runMonthlyFeeBilling({
      schoolId: user.role === "SCHOOL_ADMIN" ? user.schoolId ?? undefined : undefined,
      targetMonthLabel: body.data.targetMonthLabel,
      catchUp: body.data.catchUp ?? true,
      includeAnnualExam: body.data.includeAnnualExam ?? true,
      actorUserId: user.id,
    });
    res.json({ ok: true, runs });
  } catch (error) {
    next(error);
  }
});

feesRouter.post("/fees/mid-month-decision", requireAuth, requireRole("SCHOOL_ADMIN"), async (req, res, next) => {
  try {
    const school = await schoolStaff(req.authUser!.id, ["SCHOOL_ADMIN"]);
    const body = z.object({
      enrollmentId: z.string().min(1),
      billingMonth: z.string().trim().min(3).max(40),
      decision: z.enum(["CHARGE_FULL", "WAIVE_FIRST_MONTH", "SPECIAL_DISCOUNT"]),
      chargedAmountCents: z.number().int().min(0),
      originalAmountCents: z.number().int().positive(),
      reason: z.string().trim().min(5).max(500),
    }).safeParse(req.body);
    if (!body.success) throw new HttpError(400, "Valid mid-month decision details are required.");

    const enrollment = await prisma.enrollment.findFirst({
      where: { id: body.data.enrollmentId, schoolId: school.id },
      include: { student: true },
    });
    if (!enrollment) throw new HttpError(404, "Enrollment not found in your branch.");

    const waivedAmountCents = Math.max(body.data.originalAmountCents - body.data.chargedAmountCents, 0);
    const result = await prisma.$transaction(async (tx) => {
      let approvalRequestId: string | null = null;
      if (body.data.decision !== "CHARGE_FULL" && waivedAmountCents > 0) {
        const approval = await tx.feeApprovalRequest.create({
          data: {
            organizationId: school.organizationId,
            schoolId: school.id,
            studentId: enrollment.studentId,
            enrollmentId: enrollment.id,
            requestType: body.data.decision === "WAIVE_FIRST_MONTH" ? "MID_MONTH_WAIVER" : "SPECIAL_DISCOUNT",
            status: "PENDING_CENTRAL_ACCOUNTANT",
            requestedAmountCents: waivedAmountCents,
            reason: body.data.reason,
            requestedByUserId: req.authUser!.id,
            requestedByRole: "SCHOOL_ADMIN",
            schoolAdminUserId: req.authUser!.id,
            schoolAdminAt: new Date(),
            auditTrail: [
              {
                action: "MID_MONTH_DECISION_SUBMITTED",
                byUserId: req.authUser!.id,
                byRole: "SCHOOL_ADMIN",
                at: new Date().toISOString(),
                toStatus: "PENDING_CENTRAL_ACCOUNTANT",
                note: body.data.reason,
              },
            ],
          },
        });
        approvalRequestId = approval.id;
      }

      const decisionRecord = await tx.midMonthAdmissionDecision.upsert({
        where: { enrollmentId: enrollment.id },
        update: {
          billingMonth: body.data.billingMonth,
          decision: body.data.decision,
          originalAmountCents: body.data.originalAmountCents,
          chargedAmountCents: body.data.chargedAmountCents,
          waivedAmountCents,
          reason: body.data.reason,
          decidedByUserId: req.authUser!.id,
          approvalRequestId,
        },
        create: {
          organizationId: school.organizationId,
          schoolId: school.id,
          enrollmentId: enrollment.id,
          studentId: enrollment.studentId,
          academicYearId: enrollment.academicYearId,
          billingMonth: body.data.billingMonth,
          decision: body.data.decision,
          originalAmountCents: body.data.originalAmountCents,
          chargedAmountCents: body.data.chargedAmountCents,
          waivedAmountCents,
          reason: body.data.reason,
          decidedByUserId: req.authUser!.id,
          approvalRequestId,
        },
      });
      return decisionRecord;
    });

    await writeAudit({
      schoolId: school.id,
      actorUserId: req.authUser!.id,
      action: "MID_MONTH_ADMISSION_DECISION",
      entityType: "MidMonthAdmissionDecision",
      entityId: result.id,
      summary: `Recorded mid-month decision ${result.decision} for ${enrollment.student.permanentId} (${result.billingMonth})`,
    });

    res.status(201).json(result);
  } catch (error) {
    next(error);
  }
});

// ---------------------------------------------------------------------------
// Guided Fee Collection Workflow (School Admin & Branch Accountant)
// Academic Year -> Class -> Section -> Student -> Financial Profile
// ---------------------------------------------------------------------------

function computeInvoiceCents(fee: {
  amount: number;
  discountAmount: number;
  paidAmount: number;
  amountCents: number;
  discountCents: number;
  paidCents: number;
  status: string;
}) {
  const grossCents = fee.amountCents > 0 ? fee.amountCents : fee.amount * 100;
  const discountCents = fee.discountCents > 0 ? fee.discountCents : fee.discountAmount * 100;
  const paidCents = fee.paidCents > 0 ? fee.paidCents : fee.paidAmount * 100;
  const isNonCollectible = fee.status === "WAIVED" || fee.status === "CANCELLED";
  const netExpectedCents = isNonCollectible ? 0 : Math.max(grossCents - discountCents, 0);
  const paidOrZeroCents = fee.status === "WAIVED" ? 0 : paidCents;
  const outstandingCents = isNonCollectible ? 0 : Math.max(netExpectedCents - paidOrZeroCents, 0);
  return { grossCents, discountCents, netExpectedCents, paidCents: paidOrZeroCents, outstandingCents };
}

feesRouter.get(
  "/fees/collection/hierarchy",
  requireAuth,
  requireRole("SCHOOL_ADMIN", "ACCOUNTANT", "STAFF"),
  async (req, res, next) => {
    try {
      const requestedSchoolId = req.query.schoolId ? String(req.query.schoolId) : undefined;
      const [school, scope] = await Promise.all([
        schoolStaff(req.authUser!.id, ["SCHOOL_ADMIN", "ACCOUNTANT", "STAFF"], requestedSchoolId),
        resolveBranchAndScope(req.authUser!.id),
      ]);
      const todayStart = new Date();
      todayStart.setHours(0, 0, 0, 0);

      const [academicYears, classGroups, branchFees, todaysPayments] = await Promise.all([
        prisma.academicYear.findMany({
          where: { schoolId: school.id },
          orderBy: { startDate: "desc" },
        }),
        prisma.classGroup.findMany({
          where: {
            schoolId: school.id,
            ...(scope.assignedClassIds && scope.assignedClassIds.length
              ? { id: { in: scope.assignedClassIds } }
              : {}),
          },
          orderBy: { level: "asc" },
          include: {
            sections: {
              where: scope.assignedSectionIds && scope.assignedSectionIds.length
                ? { id: { in: scope.assignedSectionIds } }
                : undefined,
              orderBy: { name: "asc" },
              select: { id: true, name: true },
            },
          },
        }),
        prisma.studentFee.findMany({
          where: {
            OR: [
              { collectionOwnerSchoolId: school.id },
              { collectionOwnerSchoolId: null, schoolId: school.id },
            ],
          },
          select: {
            amount: true,
            discountAmount: true,
            paidAmount: true,
            amountCents: true,
            discountCents: true,
            paidCents: true,
            status: true,
          },
        }),
        prisma.paymentAllocation.findMany({
          where: {
            schoolId: school.id,
            isVoided: false,
            payment: { voidedAt: null },
            createdAt: { gte: todayStart },
          },
          select: { amountCents: true, reversedCents: true },
        }),
      ]);

      let totalExpectedCents = 0;
      let totalCollectedCents = 0;
      let outstandingBalanceCents = 0;
      for (const f of branchFees) {
        const c = computeInvoiceCents(f);
        totalExpectedCents += c.netExpectedCents;
        totalCollectedCents += c.paidCents;
        outstandingBalanceCents += c.outstandingCents;
      }
      const todaysCollectionCents = todaysPayments.reduce(
        (s, p) => s + Math.max(p.amountCents - p.reversedCents, 0),
        0
      );

      res.json({
        branch: { id: school.id, name: school.name, code: school.code },
        summary: {
          totalExpectedCents,
          totalCollectedCents,
          outstandingBalanceCents,
          todaysCollectionCents,
        },
        academicYears: academicYears.map((ay) => {
          const ayClasses = classGroups.filter((cg) => cg.academicYearId === ay.id);
          return {
            id: ay.id,
            name: ay.name,
            isCurrent: ay.isCurrent,
            startDate: ay.startDate,
            endDate: ay.endDate,
            classes: ayClasses.map((cg) => ({
              id: cg.id,
              level: cg.level,
              label: levelLabel(cg.level),
              sectionCount: cg.sections.length,
              sections: cg.sections,
            })),
          };
        }),
      });
    } catch (error) {
      next(error);
    }
  }
);

feesRouter.get(
  "/fees/collection/classes/:classGroupId/sections",
  requireAuth,
  requireRole("SCHOOL_ADMIN", "ACCOUNTANT", "STAFF"),
  async (req, res, next) => {
    try {
      const requestedSchoolId = req.query.schoolId ? String(req.query.schoolId) : undefined;
      const [school, scope] = await Promise.all([
        schoolStaff(req.authUser!.id, ["SCHOOL_ADMIN", "ACCOUNTANT", "STAFF"], requestedSchoolId),
        resolveBranchAndScope(req.authUser!.id),
      ]);
      if (scope.assignedClassIds && scope.assignedClassIds.length && !scope.assignedClassIds.includes(String(req.params.classGroupId))) {
        throw new HttpError(403, "You are not assigned to this class.");
      }
      const classGroup = await prisma.classGroup.findFirst({
        where: { id: String(req.params.classGroupId), schoolId: school.id },
        include: {
          academicYear: { select: { id: true, name: true } },
          sections: {
            where: scope.assignedSectionIds && scope.assignedSectionIds.length
              ? { id: { in: scope.assignedSectionIds } }
              : undefined,
            orderBy: { name: "asc" },
            include: {
              enrollments: {
                where: { status: { in: ["ACTIVE", "PROMOTED", "RETAINED", "ALUMNI", "TRANSFERRED"] }, schoolId: school.id },
                include: {
                  fees: {
                    where: {
                      OR: [
                        { collectionOwnerSchoolId: school.id },
                        { collectionOwnerSchoolId: null, schoolId: school.id },
                      ],
                    },
                  },
                  feeArrangements: { where: { isActive: true } },
                },
              },
            },
          },
        },
      });
      if (!classGroup) {
        throw new HttpError(404, "Class not found in your authorized branch.");
      }

      const sections = classGroup.sections.map((sec) => {
        let expectedCents = 0;
        let collectedCents = 0;
        let outstandingCents = 0;
        let paidCount = 0;
        let partialCount = 0;
        let unpaidCount = 0;
        let freeCount = 0;

        for (const enr of sec.enrollments) {
          let stuExpected = 0;
          let stuPaid = 0;
          let stuOut = 0;
          for (const f of enr.fees) {
            const c = computeInvoiceCents(f);
            stuExpected += c.netExpectedCents;
            stuPaid += c.paidCents;
            stuOut += c.outstandingCents;
          }
          expectedCents += stuExpected;
          collectedCents += stuPaid;
          outstandingCents += stuOut;

          const hasFree = enr.feeArrangements.some((a) => a.arrangementType === "FREE_EDUCATION");
          if (hasFree || (enr.fees.length > 0 && stuExpected === 0)) {
            freeCount += 1;
          } else if (enr.fees.length === 0) {
            // No invoices yet
          } else if (stuOut === 0 && stuPaid > 0) {
            paidCount += 1;
          } else if (stuPaid > 0 && stuOut > 0) {
            partialCount += 1;
          } else {
            unpaidCount += 1;
          }
        }

        const progressPercent = expectedCents > 0 ? Math.min(100, Math.round((collectedCents / expectedCents) * 100)) : 0;
        return {
          sectionId: sec.id,
          name: sec.name,
          studentCount: sec.enrollments.length,
          expectedCents,
          collectedCents,
          outstandingCents,
          paidCount,
          partialCount,
          unpaidCount,
          freeCount,
          progressPercent,
        };
      });

      res.json({
        classGroup: {
          id: classGroup.id,
          level: classGroup.level,
          label: levelLabel(classGroup.level),
          academicYearId: classGroup.academicYear.id,
          academicYearName: classGroup.academicYear.name,
        },
        sections,
      });
    } catch (error) {
      next(error);
    }
  }
);

const COLLECTION_MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
] as const;

const COLLECTION_MONTH_SHORT = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
] as const;

interface AcademicMonthSlot {
  key: string; // e.g. "2026-09"
  billingMonth: string; // e.g. "September 2026"
  shortLabel: string; // e.g. "Sep 2026"
  year: number;
  monthIndex: number; // 0..11
}

function buildAcademicYearMonths(startDate: Date, endDate: Date): AcademicMonthSlot[] {
  const slots: AcademicMonthSlot[] = [];
  let y = startDate.getUTCFullYear();
  let m = startDate.getUTCMonth();
  const endY = endDate.getUTCFullYear();
  const endM = endDate.getUTCMonth();
  let guard = 0;
  while ((y < endY || (y === endY && m <= endM)) && guard < 24) {
    slots.push({
      key: `${y}-${String(m + 1).padStart(2, "0")}`,
      billingMonth: `${COLLECTION_MONTH_NAMES[m]} ${y}`,
      shortLabel: `${COLLECTION_MONTH_SHORT[m]} ${y}`,
      year: y,
      monthIndex: m,
    });
    m += 1;
    if (m >= 12) {
      m = 0;
      y += 1;
    }
    guard += 1;
  }
  return slots;
}

function parseBillingMonthSlot(
  billingMonth: string | null | undefined,
  dueDate: Date | null | undefined,
  knownSlots: AcademicMonthSlot[],
): AcademicMonthSlot | null {
  const raw = (billingMonth || "").trim();
  if (raw) {
    const parts = raw.split(/\s+/);
    const monthToken = parts[0]?.toLowerCase() ?? "";
    const monthIdx = COLLECTION_MONTH_NAMES.findIndex(
      (n, idx) => n.toLowerCase() === monthToken || COLLECTION_MONTH_SHORT[idx].toLowerCase() === monthToken,
    );
    if (monthIdx >= 0) {
      const explicitYear = parts[1] && /^\d{4}$/.test(parts[1]) ? Number(parts[1]) : null;
      if (explicitYear !== null) {
        return {
          key: `${explicitYear}-${String(monthIdx + 1).padStart(2, "0")}`,
          billingMonth: `${COLLECTION_MONTH_NAMES[monthIdx]} ${explicitYear}`,
          shortLabel: `${COLLECTION_MONTH_SHORT[monthIdx]} ${explicitYear}`,
          year: explicitYear,
          monthIndex: monthIdx,
        };
      }
      const matched = knownSlots.find((s) => s.monthIndex === monthIdx);
      if (matched) return matched;
    }
  }
  if (dueDate) {
    const y = dueDate.getUTCFullYear();
    const m = dueDate.getUTCMonth();
    return {
      key: `${y}-${String(m + 1).padStart(2, "0")}`,
      billingMonth: `${COLLECTION_MONTH_NAMES[m]} ${y}`,
      shortLabel: `${COLLECTION_MONTH_SHORT[m]} ${y}`,
      year: y,
      monthIndex: m,
    };
  }
  return null;
}

feesRouter.get(
  "/fees/collection/sections/:sectionId/monthly-overview",
  requireAuth,
  requireRole("SCHOOL_ADMIN", "ACCOUNTANT", "STAFF"),
  async (req, res, next) => {
    try {
      const requestedSchoolId = req.query.schoolId ? String(req.query.schoolId) : undefined;
      const [school, scope] = await Promise.all([
        schoolStaff(req.authUser!.id, ["SCHOOL_ADMIN", "ACCOUNTANT", "STAFF"], requestedSchoolId),
        resolveBranchAndScope(req.authUser!.id),
      ]);
      const section = await prisma.section.findFirst({
        where: { id: String(req.params.sectionId), classGroup: { schoolId: school.id } },
        include: {
          classGroup: {
            include: {
              academicYear: { select: { id: true, name: true, startDate: true, endDate: true } },
            },
          },
        },
      });
      if (!section) {
        throw new HttpError(404, "Section not found in your authorized branch.");
      }
      if (
        (scope.assignedClassIds && scope.assignedClassIds.length && !scope.assignedClassIds.includes(section.classGroupId)) ||
        (scope.assignedSectionIds && scope.assignedSectionIds.length && !scope.assignedSectionIds.includes(section.id))
      ) {
        throw new HttpError(403, "You are not assigned to this class or section.");
      }

      const categoryFilter = typeof req.query.category === "string" && req.query.category.trim() !== "" && req.query.category !== "ALL"
        ? req.query.category.trim().toUpperCase()
        : null;

      const enrollments = await prisma.enrollment.findMany({
        where: {
          sectionId: section.id,
          schoolId: school.id,
          status: { in: ["ACTIVE", "PROMOTED", "RETAINED", "ALUMNI", "TRANSFERRED"] },
        },
        select: {
          id: true,
          studentId: true,
          fees: {
            where: {
              OR: [
                { collectionOwnerSchoolId: school.id },
                { collectionOwnerSchoolId: null, schoolId: school.id },
              ],
              status: { not: "CANCELLED" },
              ...(categoryFilter ? { type: categoryFilter as any } : {}),
            },
            select: {
              id: true,
              type: true,
              billingMonth: true,
              dueDate: true,
              status: true,
              amount: true,
              discountAmount: true,
              paidAmount: true,
              amountCents: true,
              discountCents: true,
              paidCents: true,
            },
          },
        },
      });

      const ay = section.classGroup.academicYear;
      const baseSlots = buildAcademicYearMonths(ay.startDate, ay.endDate);
      const slotMap = new Map<string, AcademicMonthSlot>(baseSlots.map((s) => [s.key, s]));

      const now = Date.now();
      let annualExpectedCents = 0;
      let annualCollectedCents = 0;
      let annualOutstandingCents = 0;
      let annualTotalInvoices = 0;
      const obligationStudentIds = new Set<string>();

      // Per-month per-student accumulator so student counts never double-count multiple invoices in the same month
      type StudentMonthAgg = { expectedCents: number; paidCents: number; outstandingCents: number; hasWaived: boolean; hasOverdue: boolean; invoiceCount: number };
      const monthBuckets = new Map<string, {
        slot: AcademicMonthSlot;
        expectedCents: number;
        collectedCents: number;
        outstandingCents: number;
        invoiceCount: number;
        students: Map<string, StudentMonthAgg>;
      }>();

      for (const slot of baseSlots) {
        monthBuckets.set(slot.key, {
          slot,
          expectedCents: 0,
          collectedCents: 0,
          outstandingCents: 0,
          invoiceCount: 0,
          students: new Map(),
        });
      }

      for (const enr of enrollments) {
        for (const f of enr.fees) {
          const c = computeInvoiceCents(f);
          annualTotalInvoices += 1;
          annualExpectedCents += c.netExpectedCents;
          annualCollectedCents += c.paidCents;
          annualOutstandingCents += c.outstandingCents;
          if (c.netExpectedCents > 0 || c.paidCents > 0) {
            obligationStudentIds.add(enr.studentId);
          }

          const slot = parseBillingMonthSlot(f.billingMonth, f.dueDate, baseSlots);
          if (!slot) continue;

          if (!slotMap.has(slot.key)) {
            slotMap.set(slot.key, slot);
          }
          let bucket = monthBuckets.get(slot.key);
          if (!bucket) {
            bucket = {
              slot,
              expectedCents: 0,
              collectedCents: 0,
              outstandingCents: 0,
              invoiceCount: 0,
              students: new Map(),
            };
            monthBuckets.set(slot.key, bucket);
          }

          bucket.expectedCents += c.netExpectedCents;
          bucket.collectedCents += c.paidCents;
          bucket.outstandingCents += c.outstandingCents;
          bucket.invoiceCount += 1;

          const curStu = bucket.students.get(enr.studentId) ?? {
            expectedCents: 0,
            paidCents: 0,
            outstandingCents: 0,
            hasWaived: false,
            hasOverdue: false,
            invoiceCount: 0,
          };
          curStu.expectedCents += c.netExpectedCents;
          curStu.paidCents += c.paidCents;
          curStu.outstandingCents += c.outstandingCents;
          curStu.invoiceCount += 1;
          if (f.status === "WAIVED") curStu.hasWaived = true;
          if (c.outstandingCents > 0 && f.dueDate && f.dueDate.getTime() < now) curStu.hasOverdue = true;
          bucket.students.set(enr.studentId, curStu);
        }
      }

      const monthlyOverview = [...monthBuckets.values()]
        .sort((a, b) => a.slot.key.localeCompare(b.slot.key))
        .map((b) => {
          let expectedStudents = 0;
          let fullyPaidStudents = 0;
          let partiallyPaidStudents = 0;
          let unpaidStudents = 0;
          let waivedStudents = 0;
          let overdueStudents = 0;

          for (const st of b.students.values()) {
            if (st.expectedCents === 0 && st.hasWaived) {
              waivedStudents += 1;
              continue;
            }
            if (st.expectedCents > 0) {
              expectedStudents += 1;
              if (st.outstandingCents === 0) {
                fullyPaidStudents += 1;
              } else if (st.paidCents > 0) {
                partiallyPaidStudents += 1;
              } else {
                unpaidStudents += 1;
              }
              if (st.hasOverdue) overdueStudents += 1;
            }
          }

          return {
            key: b.slot.key,
            billingMonth: b.slot.billingMonth,
            shortLabel: b.slot.shortLabel,
            expectedCents: b.expectedCents,
            collectedCents: b.collectedCents,
            outstandingCents: b.outstandingCents,
            expectedStudents,
            fullyPaidStudents,
            partiallyPaidStudents,
            unpaidStudents,
            waivedStudents,
            overdueStudents,
            invoiceCount: b.invoiceCount,
          };
        });

      res.json({
        section: {
          id: section.id,
          name: section.name,
          classGroupId: section.classGroup.id,
          classLabel: levelLabel(section.classGroup.level),
          academicYearId: ay.id,
          academicYearName: ay.name,
          academicYearStartDate: ay.startDate,
          academicYearEndDate: ay.endDate,
        },
        annualSummary: {
          expectedCents: annualExpectedCents,
          collectedCents: annualCollectedCents,
          outstandingCents: annualOutstandingCents,
          studentsWithObligations: obligationStudentIds.size,
          totalEnrollments: enrollments.length,
          totalInvoices: annualTotalInvoices,
        },
        monthlyOverview,
      });
    } catch (error) {
      next(error);
    }
  }
);

feesRouter.get(
  "/fees/collection/sections/:sectionId/students",
  requireAuth,
  requireRole("SCHOOL_ADMIN", "ACCOUNTANT", "STAFF"),
  async (req, res, next) => {
    try {
      const requestedSchoolId = req.query.schoolId ? String(req.query.schoolId) : undefined;
      const [school, scope] = await Promise.all([
        schoolStaff(req.authUser!.id, ["SCHOOL_ADMIN", "ACCOUNTANT", "STAFF"], requestedSchoolId),
        resolveBranchAndScope(req.authUser!.id),
      ]);
      const section = await prisma.section.findFirst({
        where: { id: String(req.params.sectionId), classGroup: { schoolId: school.id } },
        include: {
          classGroup: { include: { academicYear: { select: { id: true, name: true } } } },
        },
      });
      if (!section) {
        throw new HttpError(404, "Section not found in your authorized branch.");
      }
      if (
        (scope.assignedClassIds && scope.assignedClassIds.length && !scope.assignedClassIds.includes(section.classGroupId)) ||
        (scope.assignedSectionIds && scope.assignedSectionIds.length && !scope.assignedSectionIds.includes(section.id))
      ) {
        throw new HttpError(403, "You are not assigned to this class or section.");
      }

      const page = Math.max(1, Number(req.query.page || 1));
      const pageSize = Math.min(200, Math.max(1, Number(req.query.pageSize || 50)));
      const search = req.query.search ? String(req.query.search).trim() : "";
      const billingMonthFilter = typeof req.query.billingMonth === "string" && req.query.billingMonth.trim() !== "" && req.query.billingMonth !== "ALL"
        ? req.query.billingMonth.trim()
        : null;
      const categoryFilter = typeof req.query.category === "string" && req.query.category.trim() !== "" && req.query.category !== "ALL"
        ? req.query.category.trim().toUpperCase()
        : null;

      let billingMonthWhere: Prisma.StudentFeeWhereInput | null = null;
      if (billingMonthFilter) {
        const parsedSlot = parseBillingMonthSlot(billingMonthFilter, null, []);
        if (parsedSlot) {
          const monthStart = new Date(Date.UTC(parsedSlot.year, parsedSlot.monthIndex, 1, 0, 0, 0, 0));
          const monthEnd = new Date(Date.UTC(parsedSlot.year, parsedSlot.monthIndex + 1, 1, 0, 0, 0, 0));
          const monthShort = COLLECTION_MONTH_NAMES[parsedSlot.monthIndex];
          billingMonthWhere = {
            OR: [
              { billingMonth: { equals: billingMonthFilter, mode: "insensitive" } },
              { billingMonth: { equals: parsedSlot.billingMonth, mode: "insensitive" } },
              { billingMonth: { equals: monthShort, mode: "insensitive" } },
              {
                billingMonth: null,
                dueDate: { gte: monthStart, lt: monthEnd },
              },
            ],
          };
        } else {
          billingMonthWhere = { billingMonth: { equals: billingMonthFilter, mode: "insensitive" } };
        }
      }

      const feeScopeFilter: Prisma.StudentFeeWhereInput = {
        AND: [
          {
            OR: [
              { collectionOwnerSchoolId: school.id },
              { collectionOwnerSchoolId: null, schoolId: school.id },
            ],
          },
          { status: { not: "CANCELLED" } },
          ...(categoryFilter ? [{ type: categoryFilter as any }] : []),
          ...(billingMonthWhere ? [billingMonthWhere] : []),
        ],
      };

      const enrWhere: Prisma.EnrollmentWhereInput = {
        sectionId: section.id,
        schoolId: school.id,
        status: { in: ["ACTIVE", "PROMOTED", "RETAINED", "ALUMNI", "TRANSFERRED"] },
        ...(billingMonthFilter ? { fees: { some: feeScopeFilter } } : {}),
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
      };

      const [total, enrollments] = await Promise.all([
        prisma.enrollment.count({ where: enrWhere }),
        prisma.enrollment.findMany({
          where: enrWhere,
          orderBy: { rollNumber: "asc" },
          skip: (page - 1) * pageSize,
          take: pageSize,
          include: {
            student: {
              include: {
                guardians: {
                  where: { status: "ACTIVE" },
                  include: {
                    guardian: { select: { id: true, publicId: true, firstName: true, lastName: true, phone: true } },
                  },
                  take: 1,
                },
              },
            },
            fees: {
              where: feeScopeFilter,
            },
            feeArrangements: { where: { isActive: true } },
          },
        }),
      ]);

      const now = Date.now();
      const students = enrollments.map((enr) => {
        let grossCents = 0;
        let discountCents = 0;
        let expectedCents = 0;
        let paidCents = 0;
        let outstandingCents = 0;
        let hasOverdue = false;
        let allWaived = enr.fees.length > 0;
        for (const f of enr.fees) {
          const c = computeInvoiceCents(f);
          grossCents += c.grossCents;
          discountCents += c.discountCents;
          expectedCents += c.netExpectedCents;
          paidCents += c.paidCents;
          outstandingCents += c.outstandingCents;
          if (f.status !== "WAIVED") allWaived = false;
          if (c.outstandingCents > 0 && f.dueDate && f.dueDate.getTime() < now) hasOverdue = true;
        }
        const hasFree = enr.feeArrangements.some((a) => a.arrangementType === "FREE_EDUCATION");
        let feeStatus: "PAID" | "PARTIAL" | "UNPAID" | "FREE" | "NO_FEES" | "WAIVED" | "OVERDUE" = "NO_FEES";
        if (allWaived && enr.fees.length > 0) {
          feeStatus = "WAIVED";
        } else if (hasFree || (enr.fees.length > 0 && expectedCents === 0)) {
          feeStatus = "FREE";
        } else if (enr.fees.length > 0) {
          if (outstandingCents === 0 && (paidCents > 0 || expectedCents === 0)) feeStatus = "PAID";
          else if (hasOverdue) feeStatus = "OVERDUE";
          else if (paidCents > 0) feeStatus = "PARTIAL";
          else feeStatus = "UNPAID";
        }
        const g = enr.student.guardians[0]?.guardian;
        return {
          studentId: enr.student.id,
          enrollmentId: enr.id,
          enrollmentStatus: enr.status,
          permanentId: enr.student.permanentId,
          rollNumber: enr.rollNumber,
          name: `${enr.student.firstName} ${enr.student.fatherName} ${enr.student.grandfatherName}`.trim(),
          photoUrl: enr.student.photoUrl,
          guardianName: g ? `${g.firstName} ${g.lastName}`.trim() : null,
          guardianPublicId: g?.publicId ?? null,
          guardianPhone: g?.phone ?? enr.student.phone ?? null,
          grossCents,
          discountCents,
          expectedCents,
          paidCents,
          outstandingCents,
          feeStatus,
          invoiceCount: enr.fees.length,
          invoices: enr.fees.map((f) => {
            const c = computeInvoiceCents(f);
            return {
              id: f.id,
              invoiceNumber: f.invoiceNumber || f.id,
              type: f.type,
              title: f.title,
              billingMonth: f.billingMonth,
              dueDate: f.dueDate,
              status: f.status,
              isCollectibleHere: true,
              grossCents: c.grossCents,
              discountCents: c.discountCents,
              netExpectedCents: c.netExpectedCents,
              paidCents: c.paidCents,
              outstandingCents: c.outstandingCents,
            };
          }),
        };
      });

      res.json({
        section: {
          id: section.id,
          name: section.name,
          classGroupId: section.classGroup.id,
          classLabel: levelLabel(section.classGroup.level),
          academicYearId: section.classGroup.academicYear.id,
          academicYearName: section.classGroup.academicYear.name,
        },
        total,
        page,
        pageSize,
        students,
      });
    } catch (error) {
      next(error);
    }
  }
);

feesRouter.post(
  "/fees/collection/sections/:sectionId/sync",
  requireAuth,
  requireRole("SCHOOL_ADMIN"),
  async (req, res, next) => {
    try {
      const school = await schoolStaff(req.authUser!.id, ["SCHOOL_ADMIN"]);
      const section = await prisma.section.findFirst({
        where: { id: String(req.params.sectionId), classGroup: { schoolId: school.id } },
      });
      if (!section) throw new HttpError(404, "Section not found in your authorized branch.");

      const enrollments = await prisma.enrollment.findMany({
        where: { sectionId: section.id, schoolId: school.id, status: "ACTIVE" },
        select: { id: true },
      });

      let invoicesCreated = 0;
      await prisma.$transaction(async (tx) => {
        for (const enr of enrollments) {
          const created = await generateMonthlyInvoicesForEnrollment(tx, {
            enrollmentId: enr.id,
            includeAnnualExam: false,
            includeAdmissionFee: true,
            actorUserId: req.authUser!.id,
          });
          invoicesCreated += created.length;
        }
      });

      res.json({ ok: true, studentsChecked: enrollments.length, invoicesCreated });
    } catch (error) {
      next(error);
    }
  }
);

feesRouter.get(
  "/fees/collection/students/:studentId/profile",
  requireAuth,
  requireRole("SCHOOL_ADMIN", "ACCOUNTANT", "STAFF"),
  async (req, res, next) => {
    try {
      const requestedSchoolId = req.query.schoolId ? String(req.query.schoolId) : undefined;
      const school = await schoolStaff(req.authUser!.id, ["SCHOOL_ADMIN", "ACCOUNTANT", "STAFF"], requestedSchoolId);
      const studentId = String(req.params.studentId);
      const academicYearId = req.query.academicYearId ? String(req.query.academicYearId) : undefined;

      const candidateEnrollments = await prisma.enrollment.findMany({
        where: {
          studentId,
          schoolId: school.id,
          ...(academicYearId ? { academicYearId } : {}),
        },
        orderBy: [{ status: "asc" }, { createdAt: "desc" }],
        include: {
          student: {
            include: {
              guardians: {
                where: { status: "ACTIVE" },
                include: {
                  guardian: { select: { id: true, publicId: true, firstName: true, lastName: true, phone: true } },
                },
                take: 1,
              },
            },
          },
          academicYear: { select: { id: true, name: true } },
          classGroup: { select: { id: true, level: true } },
          section: { select: { id: true, name: true } },
          feeArrangements: { where: { isActive: true }, orderBy: { createdAt: "desc" } },
          fees: {
            where: { status: { not: "CANCELLED" } },
            select: { status: true, amountCents: true, discountCents: true, paidCents: true, amount: true, discountAmount: true, paidAmount: true },
          },
        },
      });

      const enrollment =
        (!academicYearId
          ? candidateEnrollments.find((enr) =>
              enr.fees.some((f) => {
                if (f.status === "WAIVED" || f.status === "PAID") return false;
                const net = (f.amountCents || f.amount * 100) - (f.discountCents || f.discountAmount * 100);
                const paid = f.paidCents || f.paidAmount * 100;
                return net - paid > 0;
              }),
            )
          : undefined) ?? candidateEnrollments[0];

      if (!enrollment) {
        throw new HttpError(404, "Student enrollment not found in your authorized branch.");
      }

      const [structure, sectionOverride, invoices] = await Promise.all([
        prisma.classFeeStructure.findUnique({
          where: {
            schoolId_academicYearId_classGroupId: {
              schoolId: school.id,
              academicYearId: enrollment.academicYearId,
              classGroupId: enrollment.classGroupId,
            },
          },
        }),
        prisma.sectionFeeOverride.findUnique({
          where: {
            sectionId_academicYearId: {
              sectionId: enrollment.sectionId,
              academicYearId: enrollment.academicYearId,
            },
          },
        }),
        prisma.studentFee.findMany({
          where: {
            enrollment: { studentId, academicYear: { name: enrollment.academicYear.name } },
            OR: [
              { collectionOwnerSchoolId: school.id },
              { collectionOwnerSchoolId: null, schoolId: school.id },
              { originSchoolId: school.id },
            ],
          },
          include: {
            payments: {
              include: {
                allocations: true,
                reversal: true,
              },
              orderBy: { createdAt: "desc" },
            },
          },
          orderBy: { createdAt: "desc" },
        }),
      ]);

      // Fetch collector names
      const collectorIds = Array.from(
        new Set(invoices.flatMap((inv) => inv.payments.map((p) => p.recordedByUserId)))
      );
      const collectors = collectorIds.length
        ? await prisma.user.findMany({
          where: { id: { in: collectorIds } },
          select: { id: true, firstName: true, lastName: true, role: true },
        })
        : [];
      const collectorMap = new Map(
        collectors.map((u) => [u.id, `${u.firstName} ${u.lastName}`.trim()])
      );

      let totalExpectedCents = 0;
      let totalPaidCents = 0;
      let outstandingBalanceCents = 0;

      const mappedInvoices = invoices.map((inv) => {
        const c = computeInvoiceCents(inv);
        const isCollectibleHere = (inv.collectionOwnerSchoolId ?? inv.schoolId) === school.id;
        if (isCollectibleHere) {
          totalExpectedCents += c.netExpectedCents;
          totalPaidCents += c.paidCents;
          outstandingBalanceCents += c.outstandingCents;
        }
        return {
          id: inv.id,
          invoiceNumber: inv.invoiceNumber,
          type: inv.type,
          title: inv.title,
          billingMonth: inv.billingMonth,
          dueDate: inv.dueDate,
          status: inv.status,
          originSchoolId: inv.originSchoolId ?? inv.schoolId,
          collectionOwnerSchoolId: inv.collectionOwnerSchoolId ?? inv.schoolId,
          isCollectibleHere,
          grossCents: c.grossCents,
          discountCents: c.discountCents,
          netExpectedCents: c.netExpectedCents,
          paidCents: c.paidCents,
          outstandingCents: c.outstandingCents,
        };
      });

      const payments = invoices.flatMap((inv) =>
        inv.payments.map((p) => ({
          id: p.id,
          receiptNumber: p.receiptNumber,
          invoiceId: inv.id,
          invoiceNumber: inv.invoiceNumber || inv.id,
          feeTitle: inv.title,
          amountCents: p.amountCents > 0 ? p.amountCents : p.amount * 100,
          paymentMethod: p.paymentMethod,
          transactionRef: p.transactionRef,
          note: p.note,
          collectorName: collectorMap.get(p.recordedByUserId) ?? "Staff",
          voidedAt: p.voidedAt,
          voidReason: p.voidReason,
          reversal: p.reversal,
          allocations: p.allocations,
          createdAt: p.createdAt,
        }))
      );

      const g = enrollment.student.guardians[0]?.guardian;
      const hasFree = enrollment.feeArrangements.some((a) => a.arrangementType === "FREE_EDUCATION");
      let paymentStatus: "PAID" | "PARTIAL" | "UNPAID" | "FREE" | "NO_FEES" = "NO_FEES";
      if (hasFree || (mappedInvoices.length > 0 && totalExpectedCents === 0)) {
        paymentStatus = "FREE";
      } else if (mappedInvoices.length > 0) {
        if (outstandingBalanceCents === 0 && totalPaidCents > 0) paymentStatus = "PAID";
        else if (totalPaidCents > 0) paymentStatus = "PARTIAL";
        else paymentStatus = "UNPAID";
      }

      const allStudentInvoices = await prisma.studentFee.findMany({
        where: {
          enrollment: { studentId },
          OR: [
            { collectionOwnerSchoolId: school.id },
            { collectionOwnerSchoolId: null, schoolId: school.id },
            { originSchoolId: school.id },
          ],
        },
        include: {
          enrollment: {
            include: {
              academicYear: { select: { id: true, name: true, startDate: true } },
              classGroup: { select: { level: true } },
              section: { select: { name: true } },
              school: { select: { id: true, name: true } },
            },
          },
          payments: {
            include: { allocations: true, reversal: true },
            orderBy: { createdAt: "desc" },
          },
        },
        orderBy: [{ enrollment: { academicYear: { startDate: "desc" } } }, { createdAt: "desc" }],
      });

      let allYearsExpectedCents = 0;
      let allYearsPaidCents = 0;
      let allYearsOutstandingCents = 0;
      const yearHistoryMap = new Map<
        string,
        {
          academicYearId: string;
          academicYearName: string;
          schoolName: string;
          classLabel: string;
          sectionName: string;
          enrollmentStatus: string;
          expectedCents: number;
          paidCents: number;
          outstandingCents: number;
          invoices: Array<{
            id: string;
            invoiceNumber: string | null;
            type: string;
            title: string;
            billingMonth: string | null;
            status: string;
            netExpectedCents: number;
            paidCents: number;
            outstandingCents: number;
            dueDate: Date | null;
          }>;
          payments: Array<{
            id: string;
            receiptNumber: string;
            invoiceTitle: string;
            amountCents: number;
            paymentMethod: string;
            voidedAt: Date | null;
            createdAt: Date;
          }>;
        }
      >();

      for (const inv of allStudentInvoices) {
        const c = computeInvoiceCents(inv);
        const isCollectibleHere = (inv.collectionOwnerSchoolId ?? inv.schoolId) === school.id;
        if (isCollectibleHere) {
          allYearsExpectedCents += c.netExpectedCents;
          allYearsPaidCents += c.paidCents;
          allYearsOutstandingCents += c.outstandingCents;
        }
        const key = `${inv.academicYearId}__${inv.enrollmentId}`;
        if (!yearHistoryMap.has(key)) {
          yearHistoryMap.set(key, {
            academicYearId: inv.academicYearId,
            academicYearName: inv.enrollment.academicYear.name,
            schoolName: inv.enrollment.school.name,
            classLabel: levelLabel(inv.enrollment.classGroup.level),
            sectionName: inv.enrollment.section.name,
            enrollmentStatus: inv.enrollment.status,
            expectedCents: 0,
            paidCents: 0,
            outstandingCents: 0,
            invoices: [],
            payments: [],
          });
        }
        const bucket = yearHistoryMap.get(key)!;
        if (isCollectibleHere) {
          bucket.expectedCents += c.netExpectedCents;
          bucket.paidCents += c.paidCents;
          bucket.outstandingCents += c.outstandingCents;
        }
        bucket.invoices.push({
          id: inv.id,
          invoiceNumber: inv.invoiceNumber,
          type: inv.type,
          title: inv.title,
          billingMonth: inv.billingMonth,
          status: inv.status,
          netExpectedCents: c.netExpectedCents,
          paidCents: c.paidCents,
          outstandingCents: c.outstandingCents,
          dueDate: inv.dueDate,
        });
        for (const p of inv.payments) {
          bucket.payments.push({
            id: p.id,
            receiptNumber: p.receiptNumber,
            invoiceTitle: inv.title,
            amountCents: p.amountCents > 0 ? p.amountCents : p.amount * 100,
            paymentMethod: p.paymentMethod,
            voidedAt: p.voidedAt,
            createdAt: p.createdAt,
          });
        }
      }

      res.json({
        student: {
          id: enrollment.student.id,
          permanentId: enrollment.student.permanentId,
          status: enrollment.student.status,
          name: `${enrollment.student.firstName} ${enrollment.student.fatherName} ${enrollment.student.grandfatherName}`.trim(),
          photoUrl: enrollment.student.photoUrl,
          gender: enrollment.student.gender,
          guardianName: g ? `${g.firstName} ${g.lastName}`.trim() : null,
          guardianPublicId: g?.publicId ?? null,
          guardianPhone: g?.phone ?? enrollment.student.phone ?? null,
        },
        enrollment: {
          id: enrollment.id,
          status: enrollment.status,
          rollNumber: enrollment.rollNumber,
          academicYearId: enrollment.academicYear.id,
          academicYearName: enrollment.academicYear.name,
          classGroupId: enrollment.classGroup.id,
          classLabel: levelLabel(enrollment.classGroup.level),
          sectionId: enrollment.section.id,
          sectionName: enrollment.section.name,
        },
        effectiveFeeStructure: structure
          ? {
            monthlyFee: sectionOverride?.monthlyFee ?? structure.monthlyFee,
            admissionFee: sectionOverride?.admissionFee ?? structure.admissionFee,
            examFee: sectionOverride?.examFee ?? structure.examFee,
            hasSectionOverride: Boolean(sectionOverride),
          }
          : null,
        arrangements: enrollment.feeArrangements,
        summary: {
          totalExpectedCents,
          totalPaidCents,
          outstandingBalanceCents,
          paymentStatus,
        },
        allYearsSummary: {
          totalExpectedCents: allYearsExpectedCents,
          totalPaidCents: allYearsPaidCents,
          outstandingBalanceCents: allYearsOutstandingCents,
          totalInvoices: allStudentInvoices.length,
        },
        allYearsHistory: Array.from(yearHistoryMap.values()),
        invoices: mappedInvoices,
        payments,
      });
    } catch (error) {
      next(error);
    }
  }
);

feesRouter.get(
  "/fees/monthly-status",
  requireAuth,
  requireRole("SCHOOL_ADMIN", "ACCOUNTANT", "STAFF"),
  async (req, res, next) => {
    try {
      const requestedSchoolId = req.query.schoolId ? String(req.query.schoolId) : undefined;
      const [school, scope] = await Promise.all([
        schoolStaff(req.authUser!.id, ["SCHOOL_ADMIN", "ACCOUNTANT", "STAFF"], requestedSchoolId),
        resolveBranchAndScope(req.authUser!.id),
      ]);
      const academicYearId = String(req.query.academicYearId || "").trim();
      const month = String(req.query.month || "").trim().toUpperCase();
      const classGroupId = String(req.query.classGroupId || "").trim();
      const sectionId = String(req.query.sectionId || "").trim();
      const search = String(req.query.search || "").trim().toLowerCase();
      const statusFilter = String(req.query.status || "ALL").trim().toUpperCase();
      const page = Math.max(1, Number(req.query.page || 1));
      const pageSize = Math.min(200, Math.max(1, Number(req.query.pageSize || 25)));

      if (!academicYearId || !month || !classGroupId || !sectionId) {
        throw new HttpError(400, "academicYearId, month, classGroupId, and sectionId are required.");
      }

      if (
        (scope.assignedClassIds && scope.assignedClassIds.length && !scope.assignedClassIds.includes(classGroupId)) ||
        (scope.assignedSectionIds && scope.assignedSectionIds.length && !scope.assignedSectionIds.includes(sectionId))
      ) {
        throw new HttpError(403, "You are not assigned to this class or section.");
      }

      const [section, structure, sectionOverride, enrollments] = await Promise.all([
        prisma.section.findFirst({
          where: { id: sectionId, classGroupId, classGroup: { schoolId: school.id, academicYearId } },
          include: {
            classGroup: { include: { academicYear: { select: { id: true, name: true, startDate: true, endDate: true } } } },
          },
        }),
        prisma.classFeeStructure.findUnique({
          where: { schoolId_academicYearId_classGroupId: { schoolId: school.id, academicYearId, classGroupId } },
        }),
        prisma.sectionFeeOverride.findUnique({
          where: { sectionId_academicYearId: { sectionId, academicYearId } },
        }),
        prisma.enrollment.findMany({
          where: {
            schoolId: school.id,
            academicYearId,
            classGroupId,
            sectionId,
            status: { in: ["ACTIVE", "PROMOTED", "RETAINED", "ALUMNI", "TRANSFERRED"] },
          },
          include: {
            student: { select: { id: true, permanentId: true, firstName: true, fatherName: true, grandfatherName: true, status: true, admissionDate: true } },
            feeArrangements: { where: { isActive: true } },
            fees: {
              where: {
                type: "TUITION",
                billingMonth: { startsWith: month, mode: "insensitive" },
                OR: [
                  { collectionOwnerSchoolId: school.id },
                  { collectionOwnerSchoolId: null, schoolId: school.id },
                ],
              },
            },
          },
          orderBy: { rollNumber: "asc" },
        }),
      ]);

      if (!section) {
        throw new HttpError(404, "Section not found for the selected class and academic year.");
      }

      const chargeableMonths = structure?.chargeableMonths ?? [];
      const isMonthChargeable = chargeableMonths.includes(month);
      const baseMonthlyCents = (sectionOverride?.monthlyFee ?? structure?.monthlyFee ?? 0) * 100;
      const now = new Date();
      const monthOrder = ["JULY", "AUGUST", "SEPTEMBER", "OCTOBER", "NOVEMBER", "DECEMBER", "JANUARY", "FEBRUARY", "MARCH", "APRIL", "MAY", "JUNE"];
      const targetMonthIdx = monthOrder.indexOf(month);
      const ayStartYear = section.classGroup.academicYear.startDate.getUTCFullYear();
      const targetCalYear = targetMonthIdx >= 6 ? ayStartYear + 1 : ayStartYear;
      const targetCalMonth = (targetMonthIdx + 6) % 12;
      const targetMonthEnd = new Date(Date.UTC(targetCalYear, targetCalMonth + 1, 0, 23, 59, 59));

      const allRows = enrollments.map((enr) => {
        const studentName = `${enr.student.firstName} ${enr.student.fatherName} ${enr.student.grandfatherName}`.replace(/\s+/g, " ").trim();
        const inv = enr.fees[0] ?? null;
        const hasFreeEducation = enr.feeArrangements.some((a) => a.arrangementType === "FREE_EDUCATION");
        const enrStart = enr.enrollmentStartDate ?? enr.admittedOn;
        const effectiveStart = enr.student.admissionDate && enr.student.admissionDate.getTime() > enrStart.getTime() ? enr.student.admissionDate : enrStart;
        const admittedAfterTargetMonth = effectiveStart.getTime() > targetMonthEnd.getTime();

        let monthlyTuitionCents = baseMonthlyCents;
        let amountPaidCents = 0;
        let outstandingBalanceCents = 0;
        let paymentStatus: "PAID" | "PARTIALLY_PAID" | "UNPAID" | "WAIVED" | "FREE_EDUCATION" | "NOT_CHARGED" | "NOT_YET_DUE" = "NOT_CHARGED";

        if (inv) {
          const c = computeInvoiceCents(inv);
          monthlyTuitionCents = c.netExpectedCents;
          amountPaidCents = c.paidCents;
          outstandingBalanceCents = c.outstandingCents;
          if (inv.status === "WAIVED") {
            paymentStatus = "WAIVED";
          } else if (hasFreeEducation && c.netExpectedCents === 0) {
            paymentStatus = "FREE_EDUCATION";
          } else if (c.outstandingCents === 0 && c.paidCents > 0) {
            paymentStatus = "PAID";
          } else if (c.paidCents > 0 && c.outstandingCents > 0) {
            paymentStatus = "PARTIALLY_PAID";
          } else if (inv.dueDate && inv.dueDate.getTime() > now.getTime()) {
            paymentStatus = "NOT_YET_DUE";
          } else {
            paymentStatus = "UNPAID";
          }
        } else if (hasFreeEducation) {
          monthlyTuitionCents = 0;
          paymentStatus = "FREE_EDUCATION";
        } else if (!structure || !isMonthChargeable || admittedAfterTargetMonth) {
          monthlyTuitionCents = 0;
          paymentStatus = "NOT_CHARGED";
        } else {
          outstandingBalanceCents = baseMonthlyCents;
          paymentStatus = targetMonthEnd.getTime() > now.getTime() ? "NOT_YET_DUE" : "UNPAID";
        }

        return {
          studentId: enr.student.id,
          enrollmentId: enr.id,
          enrollmentStatus: enr.status,
          studentStatus: enr.student.status,
          studentName,
          permanentId: enr.student.permanentId,
          rollNumber: enr.rollNumber,
          classLabel: levelLabel(section.classGroup.level),
          sectionName: section.name,
          monthlyTuitionCents,
          amountPaidCents,
          outstandingBalanceCents,
          paymentStatus,
          invoiceId: inv?.id ?? null,
          invoiceNumber: inv?.invoiceNumber ?? null,
        };
      });

      const statusCounts = {
        PAID: allRows.filter((r) => r.paymentStatus === "PAID").length,
        PARTIALLY_PAID: allRows.filter((r) => r.paymentStatus === "PARTIALLY_PAID").length,
        UNPAID: allRows.filter((r) => r.paymentStatus === "UNPAID").length,
        WAIVED: allRows.filter((r) => r.paymentStatus === "WAIVED").length,
        FREE_EDUCATION: allRows.filter((r) => r.paymentStatus === "FREE_EDUCATION").length,
        NOT_CHARGED: allRows.filter((r) => r.paymentStatus === "NOT_CHARGED").length,
        NOT_YET_DUE: allRows.filter((r) => r.paymentStatus === "NOT_YET_DUE").length,
      };

      const filtered = allRows.filter((r) => {
        if (statusFilter !== "ALL" && r.paymentStatus !== statusFilter) return false;
        if (search) {
          const hay = `${r.studentName} ${r.permanentId}`.toLowerCase();
          if (!hay.includes(search)) return false;
        }
        return true;
      });

      const total = filtered.length;
      const start = (page - 1) * pageSize;
      const items = filtered.slice(start, start + pageSize);

      res.json({
        academicYear: section.classGroup.academicYear,
        month,
        isMonthChargeable,
        classLabel: levelLabel(section.classGroup.level),
        sectionName: section.name,
        statusCounts,
        total,
        page,
        pageSize,
        items,
      });
    } catch (error) {
      next(error);
    }
  }
);

feesRouter.get(
  "/fees/financial-summary",
  requireAuth,
  requireRole("SCHOOL_ADMIN", "ACCOUNTANT", "STAFF"),
  async (req, res, next) => {
    try {
      const requestedSchoolId = req.query.schoolId ? String(req.query.schoolId) : undefined;
      const [school, scope] = await Promise.all([
        schoolStaff(req.authUser!.id, ["SCHOOL_ADMIN", "ACCOUNTANT", "STAFF"], requestedSchoolId),
        resolveBranchAndScope(req.authUser!.id),
      ]);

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

      const MONTH_NAMES = [
        "JULY",
        "AUGUST",
        "SEPTEMBER",
        "OCTOBER",
        "NOVEMBER",
        "DECEMBER",
        "JANUARY",
        "FEBRUARY",
        "MARCH",
        "APRIL",
        "MAY",
        "JUNE",
      ] as const;
      const CAL_MONTH_TO_NAME = [
        "JANUARY",
        "FEBRUARY",
        "MARCH",
        "APRIL",
        "MAY",
        "JUNE",
        "JULY",
        "AUGUST",
        "SEPTEMBER",
        "OCTOBER",
        "NOVEMBER",
        "DECEMBER",
      ];
      const requestedMonth = typeof req.query.month === "string" ? req.query.month.trim().toUpperCase() : "";
      const defaultMonth = CAL_MONTH_TO_NAME[new Date().getUTCMonth()] || "SEPTEMBER";
      const selectedMonth = (MONTH_NAMES as readonly string[]).includes(requestedMonth) ? requestedMonth : defaultMonth;

      if (!selectedYear) {
        res.json({
          academicYears: [],
          selectedAcademicYear: null,
          selectedMonth,
          yearlySummary: { totalExpectedCents: 0, totalCollectedCents: 0, outstandingBalanceCents: 0, collectionRatePct: 0 },
          selectedMonthSummary: {
            month: selectedMonth,
            expectedCents: 0,
            collectedCents: 0,
            cashCollectedInMonthCents: 0,
            outstandingCents: 0,
            collectionRatePct: 0,
          },
          paymentMethodBreakdown: [],
          monthlyTable: [],
        });
        return;
      }

      const enrollmentScopeFilter: Prisma.EnrollmentWhereInput = {
        ...(scope.assignedClassIds && scope.assignedClassIds.length ? { classGroupId: { in: scope.assignedClassIds } } : {}),
        ...(scope.assignedSectionIds && scope.assignedSectionIds.length ? { sectionId: { in: scope.assignedSectionIds } } : {}),
      };

      const yearInvoices = await prisma.studentFee.findMany({
        where: {
          academicYearId: selectedYear.id,
          OR: [
            { collectionOwnerSchoolId: school.id },
            { collectionOwnerSchoolId: null, schoolId: school.id },
          ],
          ...(Object.keys(enrollmentScopeFilter).length > 0 ? { enrollment: enrollmentScopeFilter } : {}),
        },
        include: {
          payments: {
            where: { voidedAt: null },
            include: {
              allocations: {
                where: { isVoided: false, schoolId: school.id },
              },
            },
          },
        },
      });

      const resolveInvoiceMonth = (inv: (typeof yearInvoices)[number]): string => {
        if (inv.billingMonth) {
          const upper = inv.billingMonth.trim().toUpperCase();
          const matched = MONTH_NAMES.find((m) => upper.startsWith(m));
          if (matched) return matched;
        }
        const refDate = inv.dueDate ?? inv.createdAt;
        return CAL_MONTH_TO_NAME[refDate.getUTCMonth()] || "SEPTEMBER";
      };

      const monthBuckets = new Map<string, { expectedCents: number; collectedCents: number; outstandingCents: number }>();
      for (const m of MONTH_NAMES) {
        monthBuckets.set(m, { expectedCents: 0, collectedCents: 0, outstandingCents: 0 });
      }

      const METHODS = ["CASH", "ZAAD", "EDAHAB", "SAHAL", "BANK_TRANSFER", "OTHER"] as const;
      const methodAllocatedToSelectedMonth = new Map<string, number>(METHODS.map((m) => [m, 0]));
      const methodCashInSelectedMonth = new Map<string, number>(METHODS.map((m) => [m, 0]));

      // Determine calendar window for selectedMonth within selectedYear
      const selIdx = MONTH_NAMES.indexOf(selectedMonth as (typeof MONTH_NAMES)[number]);
      const ayStartYear = selectedYear.startDate.getUTCFullYear();
      const selCalYear = selIdx >= 6 ? ayStartYear + 1 : ayStartYear;
      const selCalMonth = (selIdx + 6) % 12;

      let yearlyExpectedCents = 0;
      let yearlyCollectedCents = 0;
      let yearlyOutstandingCents = 0;
      let cashCollectedInSelectedMonthCents = 0;

      for (const inv of yearInvoices) {
        const c = computeInvoiceCents(inv);
        const invMonth = resolveInvoiceMonth(inv);
        const bucket = monthBuckets.get(invMonth) ?? monthBuckets.get("SEPTEMBER")!;

        // Compute net collected from active non-voided payments/allocations (with fallback to StudentFee.paidCents if legacy)
        let invNetCollectedCents = 0;
        for (const p of inv.payments) {
          const pDate = p.createdAt;
          const isInSelectedCalMonth =
            pDate.getUTCFullYear() === selCalYear && pDate.getUTCMonth() === selCalMonth;

          if (p.allocations && p.allocations.length > 0) {
            for (const a of p.allocations) {
              const netAlloc = Math.max(a.amountCents - a.reversedCents, 0);
              if (netAlloc <= 0) continue;
              invNetCollectedCents += netAlloc;
              const methodKey = (METHODS as readonly string[]).includes(a.paymentMethod) ? a.paymentMethod : "OTHER";
              if (invMonth === selectedMonth) {
                methodAllocatedToSelectedMonth.set(
                  methodKey,
                  (methodAllocatedToSelectedMonth.get(methodKey) ?? 0) + netAlloc
                );
              }
              if (isInSelectedCalMonth) {
                cashCollectedInSelectedMonthCents += netAlloc;
                methodCashInSelectedMonth.set(
                  methodKey,
                  (methodCashInSelectedMonth.get(methodKey) ?? 0) + netAlloc
                );
              }
            }
          } else {
            const netPmt = p.amountCents > 0 ? p.amountCents : p.amount * 100;
            invNetCollectedCents += netPmt;
            const methodKey = (METHODS as readonly string[]).includes(p.paymentMethod) ? p.paymentMethod : "OTHER";
            if (invMonth === selectedMonth) {
              methodAllocatedToSelectedMonth.set(
                methodKey,
                (methodAllocatedToSelectedMonth.get(methodKey) ?? 0) + netPmt
              );
            }
            if (isInSelectedCalMonth) {
              cashCollectedInSelectedMonthCents += netPmt;
              methodCashInSelectedMonth.set(
                methodKey,
                (methodCashInSelectedMonth.get(methodKey) ?? 0) + netPmt
              );
            }
          }
        }

        const effectiveCollected = inv.status === "WAIVED" ? 0 : Math.min(c.netExpectedCents, invNetCollectedCents);
        const effectiveOutstanding = inv.status === "WAIVED" ? 0 : Math.max(c.netExpectedCents - effectiveCollected, 0);

        yearlyExpectedCents += c.netExpectedCents;
        yearlyCollectedCents += effectiveCollected;
        yearlyOutstandingCents += effectiveOutstanding;

        bucket.expectedCents += c.netExpectedCents;
        bucket.collectedCents += effectiveCollected;
        bucket.outstandingCents += effectiveOutstanding;
      }

      const monthlyTable = MONTH_NAMES.map((m) => {
        const b = monthBuckets.get(m)!;
        const rate = b.expectedCents > 0 ? Math.min(100, Math.round((b.collectedCents / b.expectedCents) * 100)) : 0;
        return {
          month: m,
          expectedCents: b.expectedCents,
          collectedCents: b.collectedCents,
          outstandingCents: b.outstandingCents,
          collectionRatePct: rate,
        };
      });

      const selBucket = monthBuckets.get(selectedMonth) ?? { expectedCents: 0, collectedCents: 0, outstandingCents: 0 };
      const selRate =
        selBucket.expectedCents > 0 ? Math.min(100, Math.round((selBucket.collectedCents / selBucket.expectedCents) * 100)) : 0;
      const yearlyRate =
        yearlyExpectedCents > 0 ? Math.min(100, Math.round((yearlyCollectedCents / yearlyExpectedCents) * 100)) : 0;

      res.json({
        academicYears,
        selectedAcademicYear: selectedYear,
        selectedMonth,
        yearlySummary: {
          totalExpectedCents: yearlyExpectedCents,
          totalCollectedCents: yearlyCollectedCents,
          outstandingBalanceCents: yearlyOutstandingCents,
          collectionRatePct: yearlyRate,
        },
        selectedMonthSummary: {
          month: selectedMonth,
          expectedCents: selBucket.expectedCents,
          collectedCents: selBucket.collectedCents,
          cashCollectedInMonthCents: cashCollectedInSelectedMonthCents,
          outstandingCents: selBucket.outstandingCents,
          collectionRatePct: selRate,
        },
        paymentMethodBreakdown: METHODS.map((method) => ({
          method,
          allocatedToMonthCents: methodAllocatedToSelectedMonth.get(method) ?? 0,
          cashInMonthCents: methodCashInSelectedMonth.get(method) ?? 0,
        })),
        monthlyTable,
      });
    } catch (error) {
      next(error);
    }
  }
);
