import { Router } from "express";
import { z } from "zod";
import { writeAudit } from "../lib/audit.js";
import { sendSuperAdminPasswordChangedEmail, sendSuperAdminRecoveryOtpEmail } from "../lib/mailer.js";
import { hashPassword, verifyPassword } from "../lib/passwords.js";
import { prisma } from "../lib/prisma.js";
import {
  generateOtpCode,
  generateOtpSalt,
  generateResetToken,
  hashOtp,
  hashResetToken,
  verifyOtpHash,
} from "../lib/recoveryCrypto.js";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { HttpError } from "../middleware/error.js";
import { enrichRequestForensics } from "../lib/requestForensics.js";

const OTP_TTL_MS = 5 * 60 * 1000; // 5 minutes
const RESET_TOKEN_TTL_MS = 10 * 60 * 1000; // 10 minutes
const ALT_RESET_TOKEN_TTL_MS = 15 * 60 * 1000; // 15 minutes
const OTP_RESEND_COOLDOWN_MS = 60 * 1000; // 60 seconds
const OTP_WINDOW_MS = 15 * 60 * 1000; // 15 minutes
const OTP_MAX_PER_WINDOW = 3;
const OTP_MAX_ATTEMPTS = 5;

const GENERIC_OTP_RESPONSE = {
  ok: true,
  message: "If a matching active Super Admin account exists, a verification code has been sent.",
};

const requestOtpSchema = z.object({
  email: z.string().trim().email(),
});

const verifyOtpSchema = z.object({
  email: z.string().trim().email(),
  otp: z.string().trim().regex(/^\d{6}$/, "Verification code must be 6 digits."),
});

const resetPasswordSchema = z.object({
  resetToken: z.string().trim().min(20),
  newPassword: z.string().min(8).max(128),
});

const altRequestSchema = z.object({
  targetEmail: z.string().trim().email(),
  reason: z.string().trim().min(15, "Provide a clear reason (at least 15 characters).").max(500),
  verificationSummary: z.string().trim().min(15, "Document identity verification details (at least 15 characters).").max(500),
  verifiedContactChannel: z.string().trim().max(160).optional(),
});

const altRejectSchema = z.object({
  rejectionReason: z.string().trim().min(5).max(500),
});

function assertStrictSuperAdmin(req: import("express").Request) {
  if (!req.authUser || req.authUser.role !== "SUPER_ADMIN" || req.authUser.actingFromSuperAdmin) {
    throw new HttpError(403, "Only an authenticated Super Admin in the Super Admin portal can perform this action.");
  }
}

export const superadminRecoveryRouter = Router();

/**
 * 1. Standard Recovery Step 1: Request Email OTP
 * Anti-enumeration: always returns generic 200 OK regardless of email existence/role.
 */
superadminRecoveryRouter.post("/superadmin/recovery/request-otp", async (req, res, next) => {
  try {
    const parsed = requestOtpSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new HttpError(400, "Please enter a valid email address.");
    }

    const email = parsed.data.email.toLowerCase();
    const forensics = await enrichRequestForensics(req);
    const requestIp = forensics.ip;
    const user = await prisma.user.findUnique({ where: { email } });

    if (!user || user.role !== "SUPER_ADMIN" || user.status !== "ACTIVE") {
      res.json(GENERIC_OTP_RESPONSE);
      return;
    }

    const now = new Date();
    const recentChallenges = await prisma.superAdminRecoveryChallenge.findMany({
      where: {
        userId: user.id,
        method: "EMAIL_OTP",
        createdAt: { gte: new Date(now.getTime() - OTP_WINDOW_MS) },
      },
      orderBy: { createdAt: "desc" },
    });

    const latest = recentChallenges[0];
    if (latest && now.getTime() - latest.createdAt.getTime() < OTP_RESEND_COOLDOWN_MS) {
      await writeAudit({
        actorUserId: user.id,
        action: "SUPERADMIN_RECOVERY_OTP_THROTTLED",
        entityType: "User",
        entityId: user.id,
        summary: `Email OTP resend throttled for ${user.firstName} ${user.lastName} (${user.email}) | ${forensics.summaryTag}`,
      });
      res.json(GENERIC_OTP_RESPONSE);
      return;
    }

    if (recentChallenges.length >= OTP_MAX_PER_WINDOW) {
      await writeAudit({
        actorUserId: user.id,
        action: "SUPERADMIN_RECOVERY_OTP_RATE_LIMITED",
        entityType: "User",
        entityId: user.id,
        summary: `Email OTP request blocked (${OTP_MAX_PER_WINDOW} requests in 15m) for ${user.firstName} ${user.lastName} (${user.email}) | ${forensics.summaryTag}`,
      });
      res.json(GENERIC_OTP_RESPONSE);
      return;
    }

    const otp = generateOtpCode();
    const salt = generateOtpSalt();
    const otpHash = hashOtp(otp, salt);
    const expiresAt = new Date(now.getTime() + OTP_TTL_MS);

    await prisma.$transaction(async (tx) => {
      await tx.superAdminRecoveryChallenge.updateMany({
        where: {
          userId: user.id,
          consumedAt: null,
          invalidatedAt: null,
        },
        data: { invalidatedAt: now },
      });

      await tx.superAdminRecoveryChallenge.create({
        data: {
          userId: user.id,
          method: "EMAIL_OTP",
          otpHash,
          otpSalt: salt,
          maxAttempts: OTP_MAX_ATTEMPTS,
          expiresAt,
          requestIp,
        },
      });
    });

    await sendSuperAdminRecoveryOtpEmail({
      to: user.email,
      firstName: user.firstName,
      otp,
      expiresMinutes: 5,
    });

    await writeAudit({
      actorUserId: user.id,
      action: "SUPERADMIN_RECOVERY_OTP_REQUESTED",
      entityType: "User",
      entityId: user.id,
      summary: `Super Admin Email+OTP recovery requested for ${user.firstName} ${user.lastName} (${user.email}) | ${forensics.summaryTag}`,
    });

    res.json(GENERIC_OTP_RESPONSE);
  } catch (error) {
    next(error);
  }
});

/**
 * 2. Standard Recovery Step 2: Verify OTP & issue single-use reset token
 */
superadminRecoveryRouter.post("/superadmin/recovery/verify-otp", async (req, res, next) => {
  try {
    const parsed = verifyOtpSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new HttpError(400, "Valid email and 6-digit verification code are required.");
    }

    const email = parsed.data.email.toLowerCase();
    const forensics = await enrichRequestForensics(req);
    const requestIp = forensics.ip;
    const user = await prisma.user.findUnique({ where: { email } });
    if (!user || user.role !== "SUPER_ADMIN" || user.status !== "ACTIVE") {
      throw new HttpError(400, "Invalid or expired verification code.");
    }

    const now = new Date();
    const challenge = await prisma.superAdminRecoveryChallenge.findFirst({
      where: {
        userId: user.id,
        method: "EMAIL_OTP",
        consumedAt: null,
        invalidatedAt: null,
      },
      orderBy: { createdAt: "desc" },
    });

    if (
      !challenge ||
      !challenge.otpHash ||
      !challenge.otpSalt ||
      challenge.expiresAt.getTime() <= now.getTime() ||
      challenge.attempts >= challenge.maxAttempts
    ) {
      await writeAudit({
        actorUserId: user.id,
        action: "SUPERADMIN_RECOVERY_OTP_FAILED",
        entityType: "User",
        entityId: user.id,
        summary: `Super Admin OTP verification failed (missing, expired, or locked) from IP ${requestIp}.`,
      });
      throw new HttpError(400, "Invalid or expired verification code.");
    }

    const valid = verifyOtpHash(parsed.data.otp, challenge.otpSalt, challenge.otpHash);
    if (!valid) {
      const nextAttempts = challenge.attempts + 1;
      const shouldLock = nextAttempts >= challenge.maxAttempts;
      await prisma.superAdminRecoveryChallenge.update({
        where: { id: challenge.id },
        data: {
          attempts: { increment: 1 },
          ...(shouldLock ? { invalidatedAt: now } : {}),
        },
      });
      await writeAudit({
        actorUserId: user.id,
        action: "SUPERADMIN_RECOVERY_OTP_FAILED",
        entityType: "SuperAdminRecoveryChallenge",
        entityId: challenge.id,
        summary: `Invalid OTP attempt ${nextAttempts}/${challenge.maxAttempts} from IP ${requestIp}.${shouldLock ? " Challenge locked." : ""}`,
      });
      throw new HttpError(400, "Invalid or expired verification code.");
    }

    const { token: resetToken, tokenHash: resetTokenHash } = generateResetToken();
    const resetExpiresAt = new Date(now.getTime() + RESET_TOKEN_TTL_MS);

    const claimed = await prisma.superAdminRecoveryChallenge.updateMany({
      where: {
        id: challenge.id,
        consumedAt: null,
        invalidatedAt: null,
        expiresAt: { gt: now },
      },
      data: {
        consumedAt: now,
        otpHash: null,
        otpSalt: null,
        resetTokenHash,
        resetExpiresAt,
      },
    });

    if (claimed.count !== 1) {
      throw new HttpError(400, "Invalid or expired verification code.");
    }

    await writeAudit({
      actorUserId: user.id,
      action: "SUPERADMIN_RECOVERY_OTP_VERIFIED",
      entityType: "SuperAdminRecoveryChallenge",
      entityId: challenge.id,
      summary: `Super Admin OTP verified from IP ${requestIp}; single-use reset token issued.`,
    });

    res.json({ ok: true, resetToken });
  } catch (error) {
    next(error);
  }
});

/**
 * 3. Complete Password Reset (used by both Email+OTP and Approved Alternative Recovery)
 */
superadminRecoveryRouter.post("/superadmin/recovery/reset-password", async (req, res, next) => {
  try {
    const parsed = resetPasswordSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new HttpError(400, "A valid reset token and password of at least 8 characters are required.");
    }

    const now = new Date();
    const tokenHash = hashResetToken(parsed.data.resetToken);
    const challenge = await prisma.superAdminRecoveryChallenge.findUnique({
      where: { resetTokenHash: tokenHash },
      include: { user: true },
    });

    if (
      !challenge ||
      challenge.invalidatedAt ||
      !challenge.resetExpiresAt ||
      challenge.resetExpiresAt.getTime() <= now.getTime() ||
      challenge.user.role !== "SUPER_ADMIN" ||
      challenge.user.status !== "ACTIVE"
    ) {
      throw new HttpError(400, "This password reset token is invalid or has expired.");
    }

    if (challenge.user.passwordHash && (await verifyPassword(challenge.user.passwordHash, parsed.data.newPassword))) {
      throw new HttpError(400, "Please choose a new password that is different from your previous password.");
    }

    const passwordHash = await hashPassword(parsed.data.newPassword);
    const requestIp = req.ip || "unknown";

    const revokedSessionsCount = await prisma.$transaction(async (tx) => {
      const claimed = await tx.superAdminRecoveryChallenge.updateMany({
        where: {
          id: challenge.id,
          invalidatedAt: null,
          resetExpiresAt: { gt: now },
        },
        data: {
          invalidatedAt: now,
          resetTokenHash: null,
        },
      });
      if (claimed.count !== 1) {
        throw new HttpError(400, "This password reset token is invalid or has expired.");
      }

      // Invalidate any other active recovery challenges for this Super Admin
      await tx.superAdminRecoveryChallenge.updateMany({
        where: {
          userId: challenge.userId,
          id: { not: challenge.id },
          invalidatedAt: null,
        },
        data: { invalidatedAt: now },
      });

      await tx.user.update({
        where: { id: challenge.userId },
        data: { passwordHash, status: "ACTIVE" },
      });

      // Mark any linked alternative recovery request as COMPLETED
      if (challenge.method === "ALTERNATIVE_ADMIN") {
        await tx.superAdminAlternativeRecoveryRequest.updateMany({
          where: { challengeId: challenge.id, status: "APPROVED" },
          data: { status: "COMPLETED", completedAt: now },
        });
      }

      const revoked = await tx.refreshToken.updateMany({
        where: { userId: challenge.userId, revokedAt: null },
        data: { revokedAt: now },
      });

      return revoked.count;
    });

    await writeAudit({
      actorUserId: challenge.userId,
      action: "SUPERADMIN_RECOVERY_PASSWORD_RESET_COMPLETED",
      entityType: "User",
      entityId: challenge.userId,
      summary: `Super Admin password reset completed via ${challenge.method} from IP ${requestIp}.`,
    });

    await writeAudit({
      actorUserId: challenge.userId,
      action: "SUPERADMIN_RECOVERY_SESSIONS_REVOKED",
      entityType: "User",
      entityId: challenge.userId,
      summary: `Revoked ${revokedSessionsCount} active Super Admin refresh session(s) after password reset.`,
    });

    try {
      await sendSuperAdminPasswordChangedEmail({
        to: challenge.user.email,
        firstName: challenge.user.firstName,
        method: challenge.method === "ALTERNATIVE_ADMIN" ? "Authorized Alternative Recovery" : "Email + OTP",
        changedAt: now,
      });
    } catch (mailError) {
      console.error("Failed to send Super Admin password change notification:", mailError);
    }

    res.json({
      ok: true,
      message: "Super Admin password has been reset. All previous sessions have been revoked.",
    });
  } catch (error) {
    next(error);
  }
});

/**
 * 4. Alternative Recovery (Email Unavailable) – Strictly Authorized Super Admin Only
 */
superadminRecoveryRouter.post(
  "/superadmin/recovery/alternative/request",
  requireAuth,
  requireRole("SUPER_ADMIN"),
  async (req, res, next) => {
    try {
      assertStrictSuperAdmin(req);
      const parsed = altRequestSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new HttpError(400, parsed.error.issues[0]?.message || "Invalid alternative recovery request.");
      }

      const targetUser = await prisma.user.findUnique({
        where: { email: parsed.data.targetEmail.toLowerCase() },
      });
      if (!targetUser || targetUser.role !== "SUPER_ADMIN") {
        throw new HttpError(404, "Target Super Admin account was not found.");
      }

      const created = await prisma.superAdminAlternativeRecoveryRequest.create({
        data: {
          targetUserId: targetUser.id,
          requestedByUserId: req.authUser!.id,
          reason: parsed.data.reason,
          verificationSummary: parsed.data.verificationSummary,
          verifiedContactChannel: parsed.data.verifiedContactChannel?.trim() || targetUser.phone || null,
          status: "PENDING",
        },
      });

      await writeAudit({
        actorUserId: req.authUser!.id,
        action: "SUPERADMIN_RECOVERY_ALT_REQUESTED",
        entityType: "SuperAdminAlternativeRecoveryRequest",
        entityId: created.id,
        summary: `Alternative Super Admin recovery requested for ${targetUser.email}. Reason: ${parsed.data.reason}`,
      });

      res.status(201).json(created);
    } catch (error) {
      next(error);
    }
  },
);

superadminRecoveryRouter.post(
  "/superadmin/recovery/alternative/:id/approve",
  requireAuth,
  requireRole("SUPER_ADMIN"),
  async (req, res, next) => {
    try {
      assertStrictSuperAdmin(req);
      const requestRow = await prisma.superAdminAlternativeRecoveryRequest.findUnique({
        where: { id: String(req.params.id) },
        include: { targetUser: true },
      });
      if (!requestRow || requestRow.status !== "PENDING") {
        throw new HttpError(404, "Pending alternative recovery request was not found.");
      }
      if (requestRow.targetUser.role !== "SUPER_ADMIN") {
        throw new HttpError(403, "Alternative recovery is restricted strictly to Super Admin accounts.");
      }

      const now = new Date();
      const expiresAt = new Date(now.getTime() + ALT_RESET_TOKEN_TTL_MS);
      const { token: resetToken, tokenHash: resetTokenHash } = generateResetToken();

      const updated = await prisma.$transaction(async (tx) => {
        await tx.superAdminRecoveryChallenge.updateMany({
          where: { userId: requestRow.targetUserId, invalidatedAt: null },
          data: { invalidatedAt: now },
        });

        const challenge = await tx.superAdminRecoveryChallenge.create({
          data: {
            userId: requestRow.targetUserId,
            method: "ALTERNATIVE_ADMIN",
            resetTokenHash,
            consumedAt: now,
            expiresAt,
            resetExpiresAt: expiresAt,
            requestIp: req.ip || "unknown",
          },
        });

        return tx.superAdminAlternativeRecoveryRequest.update({
          where: { id: requestRow.id },
          data: {
            status: "APPROVED",
            approvedByUserId: req.authUser!.id,
            decidedAt: now,
            expiresAt,
            challengeId: challenge.id,
          },
        });
      });

      await writeAudit({
        actorUserId: req.authUser!.id,
        action: "SUPERADMIN_RECOVERY_ALT_APPROVED",
        entityType: "SuperAdminAlternativeRecoveryRequest",
        entityId: updated.id,
        summary: `Alternative Super Admin recovery approved for ${requestRow.targetUser.email}. Time-limited 15m reset issued.`,
      });

      res.json({
        ok: true,
        request: updated,
        resetPath: `/superadmin/recover?token=${resetToken}`,
        verifiedContactChannel: updated.verifiedContactChannel,
      });
    } catch (error) {
      next(error);
    }
  },
);

superadminRecoveryRouter.post(
  "/superadmin/recovery/alternative/:id/reject",
  requireAuth,
  requireRole("SUPER_ADMIN"),
  async (req, res, next) => {
    try {
      assertStrictSuperAdmin(req);
      const parsed = altRejectSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new HttpError(400, "A rejection reason (at least 5 characters) is required.");
      }
      const requestRow = await prisma.superAdminAlternativeRecoveryRequest.findUnique({
        where: { id: String(req.params.id) },
      });
      if (!requestRow || requestRow.status !== "PENDING") {
        throw new HttpError(404, "Pending alternative recovery request was not found.");
      }

      const updated = await prisma.superAdminAlternativeRecoveryRequest.update({
        where: { id: requestRow.id },
        data: {
          status: "REJECTED",
          approvedByUserId: req.authUser!.id,
          rejectionReason: parsed.data.rejectionReason,
          decidedAt: new Date(),
        },
      });

      await writeAudit({
        actorUserId: req.authUser!.id,
        action: "SUPERADMIN_RECOVERY_ALT_REJECTED",
        entityType: "SuperAdminAlternativeRecoveryRequest",
        entityId: updated.id,
        summary: `Alternative Super Admin recovery rejected. Reason: ${parsed.data.rejectionReason}`,
      });

      res.json({ ok: true, request: updated });
    } catch (error) {
      next(error);
    }
  },
);

superadminRecoveryRouter.get(
  "/superadmin/recovery/audit",
  requireAuth,
  requireRole("SUPER_ADMIN"),
  async (req, res, next) => {
    try {
      assertStrictSuperAdmin(req);
      const [events, alternativeRequests, superAdmins] = await Promise.all([
        prisma.auditEvent.findMany({
          where: {
            OR: [
              { action: { startsWith: "SUPERADMIN_RECOVERY_" } },
              { action: { startsWith: "AUTH_LOGIN_" } },
            ],
          },
          orderBy: { createdAt: "desc" },
          take: 100,
        }),
        prisma.superAdminAlternativeRecoveryRequest.findMany({
          include: {
            targetUser: { select: { id: true, email: true, firstName: true, lastName: true, phone: true } },
            requestedBy: { select: { id: true, email: true, firstName: true, lastName: true } },
            approvedBy: { select: { id: true, email: true, firstName: true, lastName: true } },
          },
          orderBy: { createdAt: "desc" },
          take: 50,
        }),
        prisma.user.findMany({
          where: { role: "SUPER_ADMIN", status: "ACTIVE" },
          select: { id: true, email: true, firstName: true, lastName: true, phone: true },
          orderBy: { createdAt: "asc" },
        }),
      ]);

      res.json({ events, alternativeRequests, superAdmins });
    } catch (error) {
      next(error);
    }
  },
);
