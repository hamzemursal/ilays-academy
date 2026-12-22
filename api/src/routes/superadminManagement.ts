import { Router } from "express";
import { z } from "zod";
import { config } from "../config.js";
import { writeAudit } from "../lib/audit.js";
import { sendSuperAdminInvitationEmail } from "../lib/mailer.js";
import { prisma } from "../lib/prisma.js";
import { newRefreshToken } from "../lib/tokens.js";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { HttpError } from "../middleware/error.js";

const INVITE_TTL_HOURS = 48;
const INVITE_TTL_MS = INVITE_TTL_HOURS * 60 * 60 * 1000;
const RESEND_COOLDOWN_MS = 60 * 1000;
const ADMIN_RESEND_MAX_PER_15M = 5;
const SELF_RESEND_MAX_PER_15M = 3;
const RATE_WINDOW_MS = 15 * 60 * 1000;

const inviteSchema = z.object({
  firstName: z.string().trim().min(1, "First name is required.").max(60),
  lastName: z.string().trim().min(1, "Last name is required.").max(60),
  email: z.string().trim().email("A valid email address is required.").max(160),
  phone: z.string().trim().max(30).optional().nullable(),
});

const statusSchema = z.object({
  status: z.enum(["DISABLED", "ACTIVE"]),
  reason: z.string().trim().max(500).optional(),
});

const selfResendSchema = z.object({
  email: z.string().trim().email("A valid email address is required."),
});

const GENERIC_SELF_RESEND_RESPONSE = {
  ok: true,
  message: "If an eligible pending Super Admin invitation exists for this email, a new activation link has been sent.",
};

function assertStrictSuperAdmin(req: import("express").Request) {
  if (!req.authUser || req.authUser.role !== "SUPER_ADMIN" || req.authUser.actingFromSuperAdmin) {
    throw new HttpError(403, "Only an authenticated Super Admin in the Super Admin portal can perform this action.");
  }
}

function buildInviteUrl(rawToken: string): string {
  const origin = config.webOrigin.split(",")[0]?.trim() || "http://localhost:5173";
  return `${origin.replace(/\/+$/, "")}/set-password/${rawToken}`;
}

export const superadminManagementRouter = Router();
export const superadminInvitationPublicRouter = Router();

/**
 * 1. List all Super Admin accounts + recent Super Admin management/recovery audit events
 */
superadminManagementRouter.get(
  "/superadmin/super-admins",
  requireAuth,
  requireRole("SUPER_ADMIN"),
  async (req, res, next) => {
    try {
      assertStrictSuperAdmin(req);

      const [admins, auditEvents] = await Promise.all([
        prisma.user.findMany({
          where: { role: "SUPER_ADMIN" },
          orderBy: { createdAt: "asc" },
          select: {
            id: true,
            email: true,
            firstName: true,
            lastName: true,
            phone: true,
            status: true,
            photoUrl: true,
            passwordHash: true,
            createdAt: true,
            updatedAt: true,
            invites: {
              orderBy: { createdAt: "desc" },
              take: 1,
              select: {
                id: true,
                createdAt: true,
                expiresAt: true,
                usedAt: true,
              },
            },
          },
        }),
        prisma.auditEvent.findMany({
          where: {
            OR: [
              { action: { startsWith: "SUPERADMIN_ACCOUNT_" } },
              { action: { startsWith: "SUPERADMIN_INVITATION_" } },
              { action: { startsWith: "SUPERADMIN_PROFILE_" } },
              { action: { startsWith: "SUPERADMIN_UNAUTHORIZED_" } },
              { action: { startsWith: "SUPERADMIN_RECOVERY_" } },
            ],
          },
          orderBy: { createdAt: "desc" },
          take: 100,
        }),
      ]);

      const actorIds = Array.from(new Set(auditEvents.map((e) => e.actorUserId).filter(Boolean)));
      const actorUsers = actorIds.length
        ? await prisma.user.findMany({
            where: { id: { in: actorIds } },
            select: { id: true, firstName: true, lastName: true, email: true, role: true },
          })
        : [];
      const actorMap = new Map(actorUsers.map((u) => [u.id, u]));

      const latestActivityByUser = new Map<string, string>();
      const invitedByUser = new Map<string, string>();
      const activatedAtByUser = new Map<string, string>();

      for (const ev of auditEvents) {
        if (ev.entityId && !latestActivityByUser.has(ev.entityId)) {
          latestActivityByUser.set(ev.entityId, ev.createdAt.toISOString());
        }
        if (!latestActivityByUser.has(ev.actorUserId)) {
          latestActivityByUser.set(ev.actorUserId, ev.createdAt.toISOString());
        }
        if (ev.action === "SUPERADMIN_ACCOUNT_INVITED" && ev.entityId && !invitedByUser.has(ev.entityId)) {
          const inviter = actorMap.get(ev.actorUserId);
          if (inviter) {
            invitedByUser.set(ev.entityId, `${inviter.firstName} ${inviter.lastName}`.trim() || inviter.email);
          }
        }
        if (ev.action === "SUPERADMIN_ACCOUNT_ACTIVATED" && ev.entityId && !activatedAtByUser.has(ev.entityId)) {
          activatedAtByUser.set(ev.entityId, ev.createdAt.toISOString());
        }
      }

      const formattedAdmins = admins.map((a) => {
        const latestInvite = a.invites[0] ?? null;
        return {
          id: a.id,
          email: a.email,
          firstName: a.firstName,
          lastName: a.lastName,
          name: `${a.firstName} ${a.lastName}`.trim(),
          phone: a.phone,
          status: a.status,
          hasPassword: Boolean(a.passwordHash),
          invitedBy: invitedByUser.get(a.id) ?? (a.status === "ACTIVE" ? "System Bootstrap" : "Super Admin"),
          invitationCreatedAt: latestInvite ? latestInvite.createdAt.toISOString() : null,
          invitationExpiresAt: latestInvite ? latestInvite.expiresAt.toISOString() : null,
          invitationUsedAt: latestInvite?.usedAt ? latestInvite.usedAt.toISOString() : null,
          activatedAt: activatedAtByUser.get(a.id) ?? (a.status === "ACTIVE" ? a.createdAt.toISOString() : null),
          lastActivityAt: latestActivityByUser.get(a.id) ?? a.updatedAt.toISOString(),
          createdAt: a.createdAt.toISOString(),
        };
      });

      const formattedEvents = auditEvents.map((ev) => {
        const actor = actorMap.get(ev.actorUserId);
        return {
          id: ev.id,
          action: ev.action,
          entityType: ev.entityType,
          entityId: ev.entityId,
          summary: ev.summary,
          createdAt: ev.createdAt.toISOString(),
          actor: actor
            ? {
                id: actor.id,
                name: `${actor.firstName} ${actor.lastName}`.trim(),
                email: actor.email,
                role: actor.role,
              }
            : { id: ev.actorUserId, name: "System", email: "", role: "SUPER_ADMIN" },
        };
      });

      res.json({
        superAdmins: formattedAdmins,
        auditEvents: formattedEvents,
      });
    } catch (error) {
      next(error);
    }
  },
);

/**
 * 2. Invite a new Super Admin (creates INVITED account + single-use hashed token + email)
 */
superadminManagementRouter.post(
  "/superadmin/super-admins/invite",
  requireAuth,
  requireRole("SUPER_ADMIN"),
  async (req, res, next) => {
    try {
      assertStrictSuperAdmin(req);
      const parsed = inviteSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new HttpError(400, parsed.error.issues[0]?.message || "Valid Super Admin details are required.");
      }

      const email = parsed.data.email.toLowerCase();
      const existing = await prisma.user.findUnique({ where: { email } });
      if (existing) {
        throw new HttpError(409, "This email address is already registered.");
      }

      const invite = newRefreshToken();
      const now = new Date();
      const expiresAt = new Date(now.getTime() + INVITE_TTL_MS);

      const createdUser = await prisma.$transaction(async (tx) => {
        const user = await tx.user.create({
          data: {
            email,
            role: "SUPER_ADMIN",
            schoolId: null,
            status: "INVITED",
            firstName: parsed.data.firstName,
            lastName: parsed.data.lastName,
            phone: parsed.data.phone?.trim() || null,
            isDemo: false,
          },
          select: {
            id: true,
            email: true,
            firstName: true,
            lastName: true,
            phone: true,
            status: true,
            createdAt: true,
          },
        });

        await tx.inviteToken.create({
          data: {
            userId: user.id,
            tokenHash: invite.tokenHash,
            expiresAt,
          },
        });

        return user;
      });

      const actorName = `${req.authUser!.firstName} ${req.authUser!.lastName}`.trim() || req.authUser!.email;
      await writeAudit({
        actorUserId: req.authUser!.id,
        action: "SUPERADMIN_ACCOUNT_INVITED",
        entityType: "User",
        entityId: createdUser.id,
        summary: `${actorName} (${req.authUser!.email}) invited ${createdUser.email} as SUPER_ADMIN (status: INVITED) from IP ${req.ip || "unknown"}.`,
      });

      let emailSent = false;
      try {
        await sendSuperAdminInvitationEmail({
          to: createdUser.email,
          firstName: createdUser.firstName,
          invitedByName: actorName,
          inviteUrl: buildInviteUrl(invite.token),
          expiresHours: INVITE_TTL_HOURS,
        });
        emailSent = true;
        await writeAudit({
          actorUserId: req.authUser!.id,
          action: "SUPERADMIN_INVITATION_EMAIL_SENT",
          entityType: "User",
          entityId: createdUser.id,
          summary: `Super Admin invitation email delivered to ${createdUser.email}.`,
        });
      } catch (mailError) {
        await writeAudit({
          actorUserId: req.authUser!.id,
          action: "SUPERADMIN_INVITATION_EMAIL_FAILED",
          entityType: "User",
          entityId: createdUser.id,
          summary: `Failed to deliver Super Admin invitation email to ${createdUser.email}: ${mailError instanceof Error ? mailError.message : "Mail error"}`,
        });
      }

      res.status(201).json({
        ok: true,
        emailSent,
        warning: emailSent
          ? undefined
          : "Account created in INVITED status, but email delivery failed. You can resend the invitation.",
        user: createdUser,
      });
    } catch (error) {
      next(error);
    }
  },
);

/**
 * 3. Resend invitation to an eligible INVITED Super Admin
 */
superadminManagementRouter.post(
  "/superadmin/super-admins/:id/resend-invite",
  requireAuth,
  requireRole("SUPER_ADMIN"),
  async (req, res, next) => {
    try {
      assertStrictSuperAdmin(req);
      const targetId = String(req.params.id);
      const target = await prisma.user.findUnique({ where: { id: targetId } });
      if (!target || target.role !== "SUPER_ADMIN") {
        throw new HttpError(404, "Super Admin account was not found.");
      }
      if (target.status !== "INVITED") {
        throw new HttpError(400, "Only INVITED Super Admin accounts can receive a new invitation.");
      }

      const now = new Date();
      const recentInvites = await prisma.inviteToken.findMany({
        where: {
          userId: target.id,
          createdAt: { gte: new Date(now.getTime() - RATE_WINDOW_MS) },
        },
        orderBy: { createdAt: "desc" },
      });

      const latest = recentInvites[0];
      if (latest && now.getTime() - latest.createdAt.getTime() < RESEND_COOLDOWN_MS) {
        throw new HttpError(429, "Please wait 60 seconds before resending another invitation.");
      }
      if (recentInvites.length >= ADMIN_RESEND_MAX_PER_15M) {
        throw new HttpError(429, "Invitation resend rate limit reached. Please try again later.");
      }

      const invite = newRefreshToken();
      const expiresAt = new Date(now.getTime() + INVITE_TTL_MS);

      await prisma.$transaction([
        prisma.inviteToken.updateMany({
          where: { userId: target.id, usedAt: null },
          data: { usedAt: now },
        }),
        prisma.inviteToken.create({
          data: {
            userId: target.id,
            tokenHash: invite.tokenHash,
            expiresAt,
          },
        }),
      ]);

      const actorName = `${req.authUser!.firstName} ${req.authUser!.lastName}`.trim() || req.authUser!.email;
      let emailSent = false;
      try {
        await sendSuperAdminInvitationEmail({
          to: target.email,
          firstName: target.firstName,
          invitedByName: actorName,
          inviteUrl: buildInviteUrl(invite.token),
          expiresHours: INVITE_TTL_HOURS,
        });
        emailSent = true;
      } catch (mailError) {
        await writeAudit({
          actorUserId: req.authUser!.id,
          action: "SUPERADMIN_INVITATION_EMAIL_FAILED",
          entityType: "User",
          entityId: target.id,
          summary: `Resend invitation email failed for ${target.email}: ${mailError instanceof Error ? mailError.message : "Mail error"}`,
        });
        throw new HttpError(502, "Invitation token refreshed, but email delivery failed.");
      }

      await writeAudit({
        actorUserId: req.authUser!.id,
        action: "SUPERADMIN_INVITATION_RESENT",
        entityType: "User",
        entityId: target.id,
        summary: `${actorName} resent Super Admin invitation to ${target.email} from IP ${req.ip || "unknown"}.`,
      });

      res.json({
        ok: true,
        emailSent,
        expiresAt: expiresAt.toISOString(),
      });
    } catch (error) {
      next(error);
    }
  },
);

/**
 * 4. Disable or Reactivate an eligible Super Admin account
 */
superadminManagementRouter.patch(
  "/superadmin/super-admins/:id/status",
  requireAuth,
  requireRole("SUPER_ADMIN"),
  async (req, res, next) => {
    try {
      assertStrictSuperAdmin(req);
      const parsed = statusSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new HttpError(400, "Valid target status (DISABLED or ACTIVE) is required.");
      }

      const targetId = String(req.params.id);
      const target = await prisma.user.findUnique({ where: { id: targetId } });
      if (!target || target.role !== "SUPER_ADMIN") {
        throw new HttpError(404, "Super Admin account was not found.");
      }

      const actorName = `${req.authUser!.firstName} ${req.authUser!.lastName}`.trim() || req.authUser!.email;
      const now = new Date();

      if (parsed.data.status === "DISABLED") {
        if (target.id === req.authUser!.id) {
          throw new HttpError(400, "You cannot disable your own Super Admin account.");
        }
        if (target.status === "DISABLED") {
          throw new HttpError(400, "This Super Admin account is already disabled.");
        }
        const reason = (parsed.data.reason || "").trim();
        if (reason.length < 3) {
          throw new HttpError(400, "A clear reason (at least 3 characters) is required to disable a Super Admin account.");
        }
        if (target.status === "ACTIVE") {
          const activeCount = await prisma.user.count({
            where: { role: "SUPER_ADMIN", status: "ACTIVE" },
          });
          if (activeCount <= 1) {
            throw new HttpError(400, "Cannot disable the last active Super Admin account.");
          }
        }

        const prevStatus = target.status;
        await prisma.$transaction([
          prisma.user.update({
            where: { id: target.id },
            data: { status: "DISABLED" },
          }),
          prisma.refreshToken.updateMany({
            where: { userId: target.id, revokedAt: null },
            data: { revokedAt: now },
          }),
          prisma.inviteToken.updateMany({
            where: { userId: target.id, usedAt: null },
            data: { usedAt: now },
          }),
          prisma.superAdminRecoveryChallenge.updateMany({
            where: { userId: target.id, invalidatedAt: null },
            data: { invalidatedAt: now },
          }),
        ]);

        await writeAudit({
          actorUserId: req.authUser!.id,
          action: "SUPERADMIN_ACCOUNT_DISABLED",
          entityType: "User",
          entityId: target.id,
          summary: `${actorName} disabled Super Admin ${target.email} (${prevStatus} -> DISABLED). Reason: ${reason}. IP: ${req.ip || "unknown"}.`,
        });

        res.json({ ok: true, status: "DISABLED" });
        return;
      }

      // Reactivation path
      if (target.status !== "DISABLED") {
        throw new HttpError(400, "Only disabled Super Admin accounts can be reactivated.");
      }

      const nextStatus = target.passwordHash ? "ACTIVE" : "INVITED";
      const reason = (parsed.data.reason || "Reactivated by Super Admin").trim();
      await prisma.user.update({
        where: { id: target.id },
        data: { status: nextStatus },
      });

      await writeAudit({
        actorUserId: req.authUser!.id,
        action: "SUPERADMIN_ACCOUNT_REACTIVATED",
        entityType: "User",
        entityId: target.id,
        summary: `${actorName} reactivated Super Admin ${target.email} (DISABLED -> ${nextStatus}). Reason: ${reason}. IP: ${req.ip || "unknown"}.`,
      });

      res.json({ ok: true, status: nextStatus });
    } catch (error) {
      next(error);
    }
  },
);

/**
 * 5. Self-service resend invitation for INVITED Super Admins (anti-enumeration)
 */
superadminInvitationPublicRouter.post("/superadmin/invitation/resend", async (req, res, next) => {
  try {
    const parsed = selfResendSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new HttpError(400, "Please enter a valid email address.");
    }

    const email = parsed.data.email.toLowerCase();
    const user = await prisma.user.findUnique({ where: { email } });

    if (!user || user.role !== "SUPER_ADMIN" || user.status !== "INVITED") {
      res.json(GENERIC_SELF_RESEND_RESPONSE);
      return;
    }

    const now = new Date();
    const recentInvites = await prisma.inviteToken.findMany({
      where: {
        userId: user.id,
        createdAt: { gte: new Date(now.getTime() - RATE_WINDOW_MS) },
      },
      orderBy: { createdAt: "desc" },
    });

    const latest = recentInvites[0];
    if (latest && now.getTime() - latest.createdAt.getTime() < RESEND_COOLDOWN_MS) {
      res.json(GENERIC_SELF_RESEND_RESPONSE);
      return;
    }
    if (recentInvites.length >= SELF_RESEND_MAX_PER_15M) {
      res.json(GENERIC_SELF_RESEND_RESPONSE);
      return;
    }

    const invite = newRefreshToken();
    const expiresAt = new Date(now.getTime() + INVITE_TTL_MS);

    await prisma.$transaction([
      prisma.inviteToken.updateMany({
        where: { userId: user.id, usedAt: null },
        data: { usedAt: now },
      }),
      prisma.inviteToken.create({
        data: {
          userId: user.id,
          tokenHash: invite.tokenHash,
          expiresAt,
        },
      }),
    ]);

    try {
      await sendSuperAdminInvitationEmail({
        to: user.email,
        firstName: user.firstName,
        invitedByName: "EMP Administration",
        inviteUrl: buildInviteUrl(invite.token),
        expiresHours: INVITE_TTL_HOURS,
      });
      await writeAudit({
        actorUserId: user.id,
        action: "SUPERADMIN_INVITATION_SELF_RESENT",
        entityType: "User",
        entityId: user.id,
        summary: `Invited Super Admin ${user.email} requested a new activation email from IP ${req.ip || "unknown"}.`,
      });
    } catch (mailError) {
      await writeAudit({
        actorUserId: user.id,
        action: "SUPERADMIN_INVITATION_EMAIL_FAILED",
        entityType: "User",
        entityId: user.id,
        summary: `Self-service invitation email failed for ${user.email}: ${mailError instanceof Error ? mailError.message : "Mail error"}`,
      });
    }

    res.json(GENERIC_SELF_RESEND_RESPONSE);
  } catch (error) {
    next(error);
  }
});
