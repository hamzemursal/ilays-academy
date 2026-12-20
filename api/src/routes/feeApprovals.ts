import { Router } from "express";
import { z } from "zod";
import { writeAudit } from "../lib/audit.js";
import { notifyCentralAccountants } from "../lib/notifications.js";
import { postJournalEntry } from "../lib/ledger.js";
import { prisma } from "../lib/prisma.js";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { HttpError } from "../middleware/error.js";

export const feeApprovalsRouter = Router();

async function getUserContext(userId: string) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: { school: true },
  });
  if (!user) throw new HttpError(401, "Unauthorized");

  let isCentralAccountant = false;
  let accountantOrgId: string | undefined;
  if (user.role === "ACCOUNTANT") {
    const acct = await prisma.accountant.findFirst({
      where: { userId, status: "ACTIVE" },
      include: { branches: { where: { status: "ACTIVE" }, select: { id: true } } },
    });
    isCentralAccountant = !user.schoolId && (acct?.branches.length ?? 0) === 0;
    accountantOrgId = acct?.organizationId;
  }

  const organizationId =
    user.school?.organizationId ??
    accountantOrgId ??
    (await prisma.organization.findFirst({ select: { id: true } }))?.id;
  if (!organizationId) throw new HttpError(400, "Organization context missing.");

  return { user, organizationId, isCentralAccountant };
}

function initialApprovalStatus(
  requestType: string,
  requesterRole: string
): "PENDING_SCHOOL_ADMIN" | "PENDING_CENTRAL_ACCOUNTANT" {
  if (requestType === "REMAINING_BALANCE_DISCOUNT") {
    return requesterRole === "SCHOOL_ADMIN"
      ? "PENDING_CENTRAL_ACCOUNTANT"
      : "PENDING_SCHOOL_ADMIN";
  }
  if (
    requestType === "INDIVIDUAL_DISCOUNT" &&
    (requesterRole === "ACCOUNTANT" || requesterRole === "STAFF")
  ) {
    return "PENDING_SCHOOL_ADMIN";
  }
  return "PENDING_CENTRAL_ACCOUNTANT";
}

feeApprovalsRouter.get(
  "/fee-approvals",
  requireAuth,
  requireRole("SUPER_ADMIN", "SCHOOL_ADMIN", "ACCOUNTANT"),
  async (req, res, next) => {
    try {
      const { user, organizationId, isCentralAccountant } = await getUserContext(req.authUser!.id);
      const status = req.query.status ? String(req.query.status) : undefined;
      const isGlobal = user.role === "SUPER_ADMIN" || isCentralAccountant;

      const items = await prisma.feeApprovalRequest.findMany({
        where: {
          organizationId,
          ...(!isGlobal && user.schoolId ? { schoolId: user.schoolId } : {}),
          ...(status ? { status: status as any } : {}),
        },
        include: {
          studentFee: {
            select: {
              id: true,
              invoiceNumber: true,
              title: true,
              amountCents: true,
              discountCents: true,
              paidCents: true,
              status: true,
            },
          },
        },
        orderBy: { createdAt: "desc" },
        take: 200,
      });

      const [students, schools] = await Promise.all([
        items.length
          ? prisma.student.findMany({
              where: { id: { in: Array.from(new Set(items.map((i) => i.studentId))) } },
              select: { id: true, firstName: true, fatherName: true, grandfatherName: true, permanentId: true },
            })
          : [],
        items.length
          ? prisma.school.findMany({
              where: { id: { in: Array.from(new Set(items.map((i) => i.schoolId))) } },
              select: { id: true, name: true, code: true },
            })
          : [],
      ]);
      const studentMap = new Map(
        students.map((s) => [
          s.id,
          {
            id: s.id,
            name: [s.firstName, s.fatherName, s.grandfatherName].filter(Boolean).join(" "),
            permanentId: s.permanentId,
          },
        ]),
      );
      const schoolMap = new Map(schools.map((s) => [s.id, s]));

      res.json(
        items.map((item) => ({
          ...item,
          student: studentMap.get(item.studentId) ?? null,
          school: schoolMap.get(item.schoolId) ?? null,
        })),
      );
    } catch (error) {
      next(error);
    }
  }
);

feeApprovalsRouter.post(
  "/fee-approvals",
  requireAuth,
  requireRole("SCHOOL_ADMIN", "ACCOUNTANT"),
  async (req, res, next) => {
    try {
      const { user, organizationId, isCentralAccountant } = await getUserContext(req.authUser!.id);
      if (isCentralAccountant) {
        throw new HttpError(403, "Central Accountant reviews requests rather than initiating branch requests.");
      }
      if (!user.schoolId) {
        throw new HttpError(403, "Branch context is required.");
      }

      const body = z.object({
        enrollmentId: z.string().min(1),
        studentFeeId: z.string().min(1).optional(),
        requestType: z.enum([
          "SPECIAL_DISCOUNT",
          "SIBLING_DISCOUNT",
          "FREE_EDUCATION",
          "REMAINING_BALANCE_DISCOUNT",
          "INDIVIDUAL_DISCOUNT",
          "MID_MONTH_WAIVER",
        ]),
        requestedAmountCents: z.number().int().positive().optional(),
        requestedPercent: z.number().int().min(1).max(100).optional(),
        reason: z.string().trim().min(5).max(500),
        effectiveFrom: z.string().optional(),
        expiresAt: z.string().optional(),
      }).safeParse(req.body);

      if (!body.success) {
        throw new HttpError(400, "Valid request type, enrollment, and reason (min 5 chars) are required.");
      }

      if (
        body.data.requestType === "REMAINING_BALANCE_DISCOUNT" &&
        user.role === "SCHOOL_ADMIN"
      ) {
        // School Admin can initiate or confirm, allowed
      }

      const enrollment = await prisma.enrollment.findFirst({
        where: { id: body.data.enrollmentId, schoolId: user.schoolId },
        include: { student: true },
      });
      if (!enrollment) {
        throw new HttpError(404, "Student enrollment not found in your branch.");
      }

      if (body.data.studentFeeId) {
        const fee = await prisma.studentFee.findFirst({
          where: {
            id: body.data.studentFeeId,
            OR: [
              { collectionOwnerSchoolId: user.schoolId },
              { collectionOwnerSchoolId: null, schoolId: user.schoolId },
            ],
          },
        });
        if (!fee) {
          throw new HttpError(404, "Target invoice not found or not owned by this branch.");
        }
      }

      const initialStatus = initialApprovalStatus(body.data.requestType, user.role);
      const created = await prisma.feeApprovalRequest.create({
        data: {
          organizationId,
          schoolId: user.schoolId,
          studentId: enrollment.studentId,
          enrollmentId: enrollment.id,
          studentFeeId: body.data.studentFeeId ?? null,
          requestType: body.data.requestType,
          status: initialStatus,
          requestedAmountCents: body.data.requestedAmountCents ?? null,
          requestedPercent: body.data.requestedPercent ?? null,
          reason: body.data.reason,
          effectiveFrom: body.data.effectiveFrom ? new Date(body.data.effectiveFrom) : new Date(),
          expiresAt: body.data.expiresAt ? new Date(body.data.expiresAt) : null,
          requestedByUserId: user.id,
          requestedByRole: user.role,
          schoolAdminUserId: user.role === "SCHOOL_ADMIN" ? user.id : null,
          schoolAdminAt: user.role === "SCHOOL_ADMIN" ? new Date() : null,
          auditTrail: [
            {
              action: "SUBMITTED",
              byUserId: user.id,
              byRole: user.role,
              at: new Date().toISOString(),
              toStatus: initialStatus,
              note: body.data.reason,
            },
          ],
        },
      });

      await writeAudit({
        schoolId: user.schoolId,
        actorUserId: user.id,
        action: "FEE_APPROVAL_REQUESTED",
        entityType: "FeeApprovalRequest",
        entityId: created.id,
        summary: `Submitted ${created.requestType} request for ${enrollment.student.permanentId} (${initialStatus}): ${body.data.reason}`,
      });

      if (initialStatus === "PENDING_CENTRAL_ACCOUNTANT") {
        await notifyCentralAccountants({
          organizationId,
          schoolId: user.schoolId,
          title: `Fee Approval Request (${created.requestType.replace(/_/g, " ")})`,
          body: `${user.firstName} ${user.lastName} submitted a ${created.requestType.replace(/_/g, " ").toLowerCase()} request for ${enrollment.student.permanentId}.`,
          actionUrl: "/accountant/fees",
          entityType: "FeeApprovalRequest",
          entityId: created.id,
          idempotencyPrefix: `fee-approval-ca:${created.id}`,
        });
      }

      res.status(201).json(created);
    } catch (error) {
      next(error);
    }
  }
);

feeApprovalsRouter.post(
  "/fee-approvals/:id/advance",
  requireAuth,
  requireRole("SCHOOL_ADMIN", "ACCOUNTANT", "SUPER_ADMIN"),
  async (req, res, next) => {
    try {
      const { user, organizationId, isCentralAccountant } = await getUserContext(req.authUser!.id);
      const body = z.object({
        note: z.string().trim().max(400).optional(),
        expiresAt: z.string().optional(),
      }).safeParse(req.body ?? {});
      if (!body.success) throw new HttpError(400, "Invalid approval payload.");

      const requestId = String(req.params.id);
      const updated = await prisma.$transaction(async (tx) => {
        const reqRow = await tx.feeApprovalRequest.findFirst({
          where: user.role === "SUPER_ADMIN" ? { id: requestId } : { id: requestId, organizationId },
        });
        if (!reqRow) throw new HttpError(404, "Approval request not found.");

        const trail = Array.isArray(reqRow.auditTrail) ? [...(reqRow.auditTrail as any[])] : [];
        const now = new Date();

        if (reqRow.status === "PENDING_SCHOOL_ADMIN") {
          if (user.role !== "SCHOOL_ADMIN" || user.schoolId !== reqRow.schoolId) {
            throw new HttpError(403, "Only the branch School Admin can confirm this stage.");
          }
          trail.push({
            action: "CONFIRMED_SCHOOL_ADMIN",
            byUserId: user.id,
            byRole: user.role,
            at: now.toISOString(),
            toStatus: "PENDING_CENTRAL_ACCOUNTANT",
            note: body.data.note ?? null,
          });
          return tx.feeApprovalRequest.update({
            where: { id: reqRow.id },
            data: {
              status: "PENDING_CENTRAL_ACCOUNTANT",
              schoolAdminUserId: user.id,
              schoolAdminAt: now,
              auditTrail: trail,
            },
          });
        }

        if (reqRow.status === "PENDING_CENTRAL_ACCOUNTANT") {
          if (user.role !== "ACCOUNTANT" || !isCentralAccountant) {
            throw new HttpError(403, "Only Central Accountant can review this stage.");
          }
          trail.push({
            action: "REVIEWED_CENTRAL_ACCOUNTANT",
            byUserId: user.id,
            byRole: "CENTRAL_ACCOUNTANT",
            at: now.toISOString(),
            toStatus: "PENDING_SUPER_ADMIN",
            note: body.data.note ?? null,
          });
          return tx.feeApprovalRequest.update({
            where: { id: reqRow.id },
            data: {
              status: "PENDING_SUPER_ADMIN",
              centralAccountantId: user.id,
              centralAccountantAt: now,
              auditTrail: trail,
            },
          });
        }

        if (reqRow.status === "PENDING_SUPER_ADMIN") {
          if (user.role !== "SUPER_ADMIN" && !isCentralAccountant) {
            throw new HttpError(403, "Only Central Accountant or Super Admin can give final approval.");
          }
          const finalExpiresAt = body.data.expiresAt
            ? new Date(body.data.expiresAt)
            : reqRow.expiresAt;

          if (reqRow.requestType === "FREE_EDUCATION" && !finalExpiresAt) {
            throw new HttpError(400, "Central Accountant or Super Admin must specify an expiry date/duration for Free Education.");
          }

          // Apply financial effect atomically upon final SUPER_ADMIN approval
          if (reqRow.studentFeeId) {
            const fee = await tx.studentFee.findUnique({ where: { id: reqRow.studentFeeId } });
            if (fee && fee.status !== "PAID" && fee.status !== "WAIVED") {
              const amountCents = fee.amountCents > 0 ? fee.amountCents : fee.amount * 100;
              const currentDiscountCents =
                fee.discountCents > 0 ? fee.discountCents : fee.discountAmount * 100;
              const paidCents = fee.paidCents > 0 ? fee.paidCents : fee.paidAmount * 100;
              const remainingCents = Math.max(amountCents - currentDiscountCents - paidCents, 0);

              let applyDiscountCents = reqRow.requestedAmountCents ?? 0;
              if (!applyDiscountCents && reqRow.requestedPercent) {
                applyDiscountCents = Math.round((amountCents * reqRow.requestedPercent) / 100);
              }
              if (reqRow.requestType === "FREE_EDUCATION" || reqRow.requestType === "MID_MONTH_WAIVER") {
                applyDiscountCents = remainingCents;
              }
              applyDiscountCents = Math.min(applyDiscountCents, remainingCents);

              if (applyDiscountCents > 0) {
                const newDiscountCents = currentDiscountCents + applyDiscountCents;
                const netDueCents = Math.max(amountCents - newDiscountCents, 0);
                const newStatus =
                  netDueCents <= paidCents
                    ? paidCents > 0
                      ? "PAID"
                      : "WAIVED"
                    : paidCents > 0
                    ? "PARTIALLY_PAID"
                    : "UNPAID";

                await tx.studentFee.update({
                  where: { id: fee.id },
                  data: {
                    discountCents: newDiscountCents,
                    discountAmount: Math.round(newDiscountCents / 100),
                    status: newStatus as any,
                  },
                });

                const acctCode = reqRow.requestType === "FREE_EDUCATION" ? "4920" : "4910";
                await postJournalEntry(tx, {
                  organizationId: reqRow.organizationId,
                  schoolId: fee.collectionOwnerSchoolId ?? fee.schoolId,
                  sourceType: "FEE_APPROVAL",
                  sourceId: reqRow.id,
                  description: `Approved ${reqRow.requestType} for ${fee.invoiceNumber || fee.id}`,
                  postedByUserId: user.id,
                  lines: [
                    { accountCode: acctCode, debitCents: applyDiscountCents, memo: reqRow.reason },
                    { accountCode: "1100", creditCents: applyDiscountCents, memo: fee.invoiceNumber || fee.id },
                  ],
                });
              }
            }
          } else {
            // Activate pending arrangement matching requestType created at admission, or create new active arrangement
            const expectedArrangementTypes =
              reqRow.requestType === "FREE_EDUCATION"
                ? ["FREE_EDUCATION"]
                : reqRow.requestType === "INDIVIDUAL_DISCOUNT"
                  ? ["PARTIAL_DISCOUNT"]
                  : reqRow.requestType === "SPECIAL_DISCOUNT"
                    ? ["SPECIAL_FEE", "PARTIAL_DISCOUNT"]
                    : ["WAIVER", "PARTIAL_DISCOUNT"];

            const pendingArrangement =
              (await tx.studentFeeArrangement.findFirst({
                where: {
                  enrollmentId: reqRow.enrollmentId,
                  isActive: false,
                  arrangementType: { in: expectedArrangementTypes as any },
                },
                orderBy: { createdAt: "desc" },
              })) ??
              (await tx.studentFeeArrangement.findFirst({
                where: { enrollmentId: reqRow.enrollmentId, isActive: false },
                orderBy: { createdAt: "desc" },
              }));

            let activeArrangement: {
              arrangementType: string;
              discountPercent: number | null;
              discountAmount: number | null;
              specialMonthlyFee: number | null;
              effectiveFrom: Date;
              effectiveTo: Date | null;
            };

            if (pendingArrangement) {
              activeArrangement = await tx.studentFeeArrangement.update({
                where: { id: pendingArrangement.id },
                data: {
                  isActive: true,
                  approvedByUserId: user.id,
                  effectiveTo: finalExpiresAt ?? pendingArrangement.effectiveTo,
                },
              });
            } else {
              const arrangementType =
                reqRow.requestType === "FREE_EDUCATION"
                  ? "FREE_EDUCATION"
                  : reqRow.requestType === "MID_MONTH_WAIVER"
                    ? "WAIVER"
                    : "PARTIAL_DISCOUNT";
              activeArrangement = await tx.studentFeeArrangement.create({
                data: {
                  schoolId: reqRow.schoolId,
                  enrollmentId: reqRow.enrollmentId,
                  studentId: reqRow.studentId,
                  arrangementType: arrangementType as any,
                  discountPercent: reqRow.requestedPercent ?? null,
                  discountAmount: reqRow.requestedAmountCents
                    ? Math.round(reqRow.requestedAmountCents / 100)
                    : null,
                  effectiveFrom: reqRow.effectiveFrom,
                  effectiveTo: finalExpiresAt ?? null,
                  reason: reqRow.reason,
                  approvedByUserId: user.id,
                  isActive: true,
                },
              });
            }

            // Retroactively adjust eligible UNPAID / PARTIALLY_PAID invoices for this enrollment
            // (preserving PAID invoices and all existing payments/receipts)
            const eligibleFees = await tx.studentFee.findMany({
              where: {
                enrollmentId: reqRow.enrollmentId,
                status: { in: ["UNPAID", "PARTIALLY_PAID"] },
                type:
                  activeArrangement.arrangementType === "FREE_EDUCATION"
                    ? { in: ["TUITION", "REGISTRATION"] }
                    : "TUITION",
              },
              orderBy: { dueDate: "asc" },
            });

            const effFromTime = new Date(
              Date.UTC(
                activeArrangement.effectiveFrom.getUTCFullYear(),
                activeArrangement.effectiveFrom.getUTCMonth(),
                1,
              ),
            ).getTime();
            const effToDate = activeArrangement.effectiveTo ?? finalExpiresAt ?? null;
            const effToTime = effToDate
              ? new Date(
                  Date.UTC(
                    effToDate.getUTCFullYear(),
                    effToDate.getUTCMonth() + 1,
                    0,
                    23,
                    59,
                    59,
                    999,
                  ),
                ).getTime()
              : null;

            const acctCode =
              activeArrangement.arrangementType === "FREE_EDUCATION" ? "4920" : "4910";

            for (const fee of eligibleFees) {
              if (fee.type === "TUITION" && fee.dueDate) {
                const dueMs = fee.dueDate.getTime();
                if (dueMs < effFromTime) continue;
                if (effToTime !== null && dueMs > effToTime) continue;
              }

              const amountCents = fee.amountCents > 0 ? fee.amountCents : fee.amount * 100;
              const currentDiscountCents =
                fee.discountCents > 0 ? fee.discountCents : fee.discountAmount * 100;
              const paidCents = fee.paidCents > 0 ? fee.paidCents : fee.paidAmount * 100;
              const remainingCents = Math.max(amountCents - currentDiscountCents - paidCents, 0);
              if (remainingCents <= 0) continue;

              let applyDiscountCents = 0;
              if (activeArrangement.arrangementType === "FREE_EDUCATION") {
                applyDiscountCents = remainingCents;
              } else if (activeArrangement.arrangementType === "PARTIAL_DISCOUNT") {
                const targetDiscountCents =
                  activeArrangement.discountPercent && activeArrangement.discountPercent > 0
                    ? Math.min(
                        amountCents,
                        Math.round((amountCents * activeArrangement.discountPercent) / 100),
                      )
                    : Math.min(amountCents, Math.max(0, (activeArrangement.discountAmount ?? 0) * 100));
                applyDiscountCents = Math.min(
                  Math.max(targetDiscountCents - currentDiscountCents, 0),
                  remainingCents,
                );
              } else if (activeArrangement.arrangementType === "SPECIAL_FEE") {
                const specialCents = Math.max(0, (activeArrangement.specialMonthlyFee ?? 0) * 100);
                const targetDiscountCents = Math.max(amountCents - specialCents, 0);
                applyDiscountCents = Math.min(
                  Math.max(targetDiscountCents - currentDiscountCents, 0),
                  remainingCents,
                );
              }

              if (applyDiscountCents <= 0) continue;

              const newDiscountCents = currentDiscountCents + applyDiscountCents;
              const netDueCents = Math.max(amountCents - newDiscountCents, 0);
              const newStatus =
                netDueCents <= paidCents
                  ? paidCents > 0
                    ? "PAID"
                    : "WAIVED"
                  : paidCents > 0
                    ? "PARTIALLY_PAID"
                    : "UNPAID";

              await tx.studentFee.update({
                where: { id: fee.id },
                data: {
                  discountCents: newDiscountCents,
                  discountAmount: Math.round(newDiscountCents / 100),
                  status: newStatus as any,
                },
              });

              await postJournalEntry(tx, {
                organizationId: reqRow.organizationId,
                schoolId: fee.collectionOwnerSchoolId ?? fee.schoolId,
                sourceType: "FEE_APPROVAL",
                sourceId: `${reqRow.id}:${fee.id}`,
                description: `Approved ${activeArrangement.arrangementType} for ${fee.invoiceNumber || fee.id}`,
                postedByUserId: user.id,
                lines: [
                  { accountCode: acctCode, debitCents: applyDiscountCents, memo: reqRow.reason },
                  {
                    accountCode: "1100",
                    creditCents: applyDiscountCents,
                    memo: fee.invoiceNumber || fee.id,
                  },
                ],
              });
            }
          }

          trail.push({
            action: user.role === "SUPER_ADMIN" ? "APPROVED_SUPER_ADMIN" : "APPROVED_CENTRAL_ACCOUNTANT",
            byUserId: user.id,
            byRole: user.role === "SUPER_ADMIN" ? "SUPER_ADMIN" : "CENTRAL_ACCOUNTANT",
            at: now.toISOString(),
            toStatus: "APPROVED",
            expiresAt: finalExpiresAt?.toISOString() ?? null,
            note: body.data.note ?? null,
          });
          return tx.feeApprovalRequest.update({
            where: { id: reqRow.id },
            data: {
              status: "APPROVED",
              superAdminUserId: user.id,
              superAdminAt: now,
              expiresAt: finalExpiresAt,
              auditTrail: trail,
            },
          });
        }

        throw new HttpError(409, `Request cannot be advanced from status ${reqRow.status}.`);
      });

      await writeAudit({
        schoolId: updated.schoolId,
        actorUserId: user.id,
        action: "FEE_APPROVAL_ADVANCED",
        entityType: "FeeApprovalRequest",
        entityId: updated.id,
        summary: `Advanced ${updated.requestType} to ${updated.status}`,
      });

      res.json(updated);
    } catch (error) {
      next(error);
    }
  }
);

feeApprovalsRouter.post(
  "/fee-approvals/:id/reject",
  requireAuth,
  requireRole("SCHOOL_ADMIN", "ACCOUNTANT", "SUPER_ADMIN"),
  async (req, res, next) => {
    try {
      const { user, organizationId, isCentralAccountant } = await getUserContext(req.authUser!.id);
      const body = z.object({ reason: z.string().trim().min(3).max(500) }).safeParse(req.body);
      if (!body.success) throw new HttpError(400, "Rejection reason is required.");

      const reqRow = await prisma.feeApprovalRequest.findFirst({
        where: { id: String(req.params.id), organizationId },
      });
      if (!reqRow) throw new HttpError(404, "Approval request not found.");

      const canReject =
        user.role === "SUPER_ADMIN" ||
        (reqRow.status === "PENDING_CENTRAL_ACCOUNTANT" && isCentralAccountant) ||
        (reqRow.status === "PENDING_SCHOOL_ADMIN" &&
          user.role === "SCHOOL_ADMIN" &&
          user.schoolId === reqRow.schoolId);

      if (!canReject) {
        throw new HttpError(403, "You are not authorized to reject this approval stage.");
      }

      const trail = Array.isArray(reqRow.auditTrail) ? [...(reqRow.auditTrail as any[])] : [];
      trail.push({
        action: "REJECTED",
        byUserId: user.id,
        byRole: isCentralAccountant ? "CENTRAL_ACCOUNTANT" : user.role,
        at: new Date().toISOString(),
        toStatus: "REJECTED",
        note: body.data.reason,
      });

      const updated = await prisma.feeApprovalRequest.update({
        where: { id: reqRow.id },
        data: {
          status: "REJECTED",
          rejectedByUserId: user.id,
          rejectedAt: new Date(),
          rejectionReason: body.data.reason,
          auditTrail: trail,
        },
      });

      await writeAudit({
        schoolId: updated.schoolId,
        actorUserId: user.id,
        action: "FEE_APPROVAL_REJECTED",
        entityType: "FeeApprovalRequest",
        entityId: updated.id,
        summary: `Rejected ${updated.requestType}: ${body.data.reason}`,
      });

      res.json(updated);
    } catch (error) {
      next(error);
    }
  }
);

feeApprovalsRouter.get(
  "/sibling-policies",
  requireAuth,
  requireRole("SUPER_ADMIN", "SCHOOL_ADMIN", "ACCOUNTANT"),
  async (req, res, next) => {
    try {
      const { organizationId } = await getUserContext(req.authUser!.id);
      const policies = await prisma.siblingDiscountPolicy.findMany({
        where: { organizationId },
        orderBy: { minSiblings: "asc" },
      });
      res.json(policies);
    } catch (error) {
      next(error);
    }
  }
);

feeApprovalsRouter.put(
  "/sibling-policies",
  requireAuth,
  requireRole("SUPER_ADMIN"),
  async (req, res, next) => {
    try {
      const { user, organizationId } = await getUserContext(req.authUser!.id);
      const body = z.object({
        minSiblings: z.number().int().min(2).max(10),
        discountPercent: z.number().int().min(1).max(100),
        maxDiscountCents: z.number().int().positive().optional().nullable(),
        isActive: z.boolean().optional(),
        notes: z.string().max(300).optional(),
      }).safeParse(req.body);
      if (!body.success) throw new HttpError(400, "Valid sibling policy parameters are required.");

      const policy = await prisma.siblingDiscountPolicy.upsert({
        where: {
          organizationId_minSiblings: {
            organizationId,
            minSiblings: body.data.minSiblings,
          },
        },
        update: {
          discountPercent: body.data.discountPercent,
          maxDiscountCents: body.data.maxDiscountCents ?? null,
          isActive: body.data.isActive ?? true,
          notes: body.data.notes ?? null,
          updatedByUserId: user.id,
        },
        create: {
          organizationId,
          minSiblings: body.data.minSiblings,
          discountPercent: body.data.discountPercent,
          maxDiscountCents: body.data.maxDiscountCents ?? null,
          isActive: body.data.isActive ?? true,
          notes: body.data.notes ?? null,
          updatedByUserId: user.id,
        },
      });

      res.json(policy);
    } catch (error) {
      next(error);
    }
  }
);

feeApprovalsRouter.get(
  "/fee-overrides/emergency",
  requireAuth,
  requireRole("SUPER_ADMIN", "ACCOUNTANT"),
  async (req, res, next) => {
    try {
      const { user, organizationId, isCentralAccountant } = await getUserContext(req.authUser!.id);
      if (user.role !== "SUPER_ADMIN" && !isCentralAccountant) {
        throw new HttpError(403, "Only Super Admin and Central Accountant can view emergency overrides.");
      }
      const overrides = await prisma.emergencyFeeOverride.findMany({
        where: { organizationId },
        orderBy: { createdAt: "desc" },
        take: 100,
      });
      res.json(overrides);
    } catch (error) {
      next(error);
    }
  }
);

feeApprovalsRouter.post(
  "/fee-overrides/emergency",
  requireAuth,
  requireRole("SUPER_ADMIN"),
  async (req, res, next) => {
    try {
      const { user, organizationId } = await getUserContext(req.authUser!.id);
      const body = z.object({
        studentFeeId: z.string().min(1),
        overrideType: z.enum(["EMERGENCY_DISCOUNT", "EMERGENCY_WAIVER", "EMERGENCY_FREE_EDUCATION"]),
        amountCents: z.number().int().positive(),
        reason: z.string().trim().min(5).max(500),
        expiresAt: z.string().optional(),
      }).safeParse(req.body);
      if (!body.success) throw new HttpError(400, "Valid invoice, override type, amount, and reason are required.");

      const result = await prisma.$transaction(async (tx) => {
        const fee = await tx.studentFee.findUnique({
          where: { id: body.data.studentFeeId },
          include: { enrollment: true },
        });
        if (!fee) throw new HttpError(404, "Target invoice not found.");
        if (fee.status === "PAID" || fee.status === "WAIVED") {
          throw new HttpError(409, `Cannot override an invoice that is already ${fee.status}.`);
        }

        const ownerSchoolId = fee.collectionOwnerSchoolId ?? fee.schoolId;
        const feeOrgId =
          fee.organizationId ??
          (await tx.school.findUnique({ where: { id: ownerSchoolId }, select: { organizationId: true } }))?.organizationId ??
          organizationId;
        const amountCents = fee.amountCents > 0 ? fee.amountCents : fee.amount * 100;
        const currentDiscountCents =
          fee.discountCents > 0 ? fee.discountCents : fee.discountAmount * 100;
        const paidCents = fee.paidCents > 0 ? fee.paidCents : fee.paidAmount * 100;
        const remainingCents = Math.max(amountCents - currentDiscountCents - paidCents, 0);
        const applyCents = Math.min(body.data.amountCents, remainingCents);
        if (applyCents <= 0) throw new HttpError(409, "No remaining balance to override.");

        const newDiscountCents = currentDiscountCents + applyCents;
        const netDueCents = Math.max(amountCents - newDiscountCents, 0);
        const newStatus =
          body.data.overrideType === "EMERGENCY_WAIVER" || netDueCents <= paidCents
            ? paidCents > 0
              ? "PAID"
              : "WAIVED"
            : paidCents > 0
            ? "PARTIALLY_PAID"
            : "UNPAID";

        await tx.studentFee.update({
          where: { id: fee.id },
          data: {
            discountCents: newDiscountCents,
            discountAmount: Math.round(newDiscountCents / 100),
            status: newStatus as any,
          },
        });

        const override = await tx.emergencyFeeOverride.create({
          data: {
            organizationId: feeOrgId,
            schoolId: ownerSchoolId,
            studentId: fee.enrollment.studentId,
            studentFeeId: fee.id,
            overrideType: body.data.overrideType,
            amountCents: applyCents,
            reason: body.data.reason,
            expiresAt: body.data.expiresAt ? new Date(body.data.expiresAt) : null,
            overriddenByUserId: user.id,
          },
        });

        const acctCode = body.data.overrideType === "EMERGENCY_FREE_EDUCATION" ? "4920" : "4910";
        const je = await postJournalEntry(tx, {
          organizationId: feeOrgId,
          schoolId: ownerSchoolId,
          sourceType: "EMERGENCY_OVERRIDE",
          sourceId: override.id,
          description: `Emergency override (${body.data.overrideType}) for ${fee.invoiceNumber || fee.id}`,
          postedByUserId: user.id,
          lines: [
            { accountCode: acctCode, debitCents: applyCents, memo: body.data.reason },
            { accountCode: "1100", creditCents: applyCents, memo: fee.invoiceNumber || fee.id },
          ],
        });

        return tx.emergencyFeeOverride.update({
          where: { id: override.id },
          data: { journalEntryId: je.id },
        });
      });

      await writeAudit({
        schoolId: result.schoolId,
        actorUserId: user.id,
        action: "EMERGENCY_FEE_OVERRIDE",
        entityType: "EmergencyFeeOverride",
        entityId: result.id,
        summary: `SUPER_ADMIN emergency override (${result.overrideType}) $${(result.amountCents / 100).toFixed(2)}: ${result.reason}`,
      });

      res.status(201).json(result);
    } catch (error) {
      next(error);
    }
  }
);
