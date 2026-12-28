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
  firstName: z.string().trim().max(60).optional().nullable(),
  lastName: z.string().trim().max(60).optional().nullable(),
  email: z.string().trim().email("A valid email address is required.").max(160),
  phone: z.string().trim().max(30).optional().nullable(),
  role: z.enum(["SUPER_ADMIN", "RECOVERY_ADMIN"]).optional().default("SUPER_ADMIN"),
});

const updateAdminSchema = z.object({
  firstName: z.string().trim().max(60).optional().nullable(),
  lastName: z.string().trim().max(60).optional().nullable(),
  email: z.string().trim().email("A valid email address is required.").max(160).optional(),
  phone: z.string().trim().max(30).optional().nullable(),
  role: z.enum(["SUPER_ADMIN", "RECOVERY_ADMIN"]).optional(),
  resendLink: z.boolean().optional().default(false),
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

      const firstName = parsed.data.firstName?.trim() || "Recovery";
      const lastName = parsed.data.lastName?.trim() || "Admin";
      const roleLabel = parsed.data.role === "RECOVERY_ADMIN" ? "Recovery Admin" : "Super Admin";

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
            firstName,
            lastName,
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
        summary: `${actorName} (${req.authUser!.email}) invited ${createdUser.email} as ${roleLabel} (status: INVITED) from IP ${req.ip || "unknown"}.`,
      });

      const inviteUrl = buildInviteUrl(invite.token);
      let emailSent = false;
      try {
        await sendSuperAdminInvitationEmail({
          to: createdUser.email,
          firstName: createdUser.firstName,
          invitedByName: actorName,
          inviteUrl,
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
        inviteUrl,
        setPasswordPath: `/set-password/${invite.token}`,
        warning: emailSent
          ? undefined
          : "Account created in INVITED status, but email delivery failed. You can copy the link below or resend the invitation.",
        user: createdUser,
      });
    } catch (error) {
      next(error);
    }
  },
);

/**
 * 3. Resend invitation or issue fresh password reset link for INVITED or ACTIVE Super Admin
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
      if (target.status === "DISABLED") {
        throw new HttpError(400, "Disabled accounts cannot receive an invitation or reset link. Reactivate first.");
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
        throw new HttpError(429, "Please wait 60 seconds before sending another link.");
      }
      if (recentInvites.length >= ADMIN_RESEND_MAX_PER_15M) {
        throw new HttpError(429, "Link resend rate limit reached. Please try again later.");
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
      const inviteUrl = buildInviteUrl(invite.token);
      let emailSent = false;
      try {
        await sendSuperAdminInvitationEmail({
          to: target.email,
          firstName: target.firstName,
          invitedByName: actorName,
          inviteUrl,
          expiresHours: INVITE_TTL_HOURS,
        });
        emailSent = true;
      } catch (mailError) {
        await writeAudit({
          actorUserId: req.authUser!.id,
          action: "SUPERADMIN_INVITATION_EMAIL_FAILED",
          entityType: "User",
          entityId: target.id,
          summary: `Resend link email failed for ${target.email}: ${mailError instanceof Error ? mailError.message : "Mail error"}`,
        });
      }

      await writeAudit({
        actorUserId: req.authUser!.id,
        action: target.status === "ACTIVE" ? "SUPERADMIN_RESET_LINK_ISSUED" : "SUPERADMIN_INVITATION_RESENT",
        entityType: "User",
        entityId: target.id,
        summary: `${actorName} generated a fresh ${target.status === "ACTIVE" ? "password reset" : "activation"} link for ${target.email} (email ${emailSent ? "sent" : "failed"}) from IP ${req.ip || "unknown"}.`,
      });

      res.json({
        ok: true,
        emailSent,
        inviteUrl,
        setPasswordPath: `/set-password/${invite.token}`,
        expiresAt: expiresAt.toISOString(),
        warning: emailSent
          ? undefined
          : "A fresh link was generated, but email delivery failed. Copy and share the link manually.",
      });
    } catch (error) {
      next(error);
    }
  },
);

/**
 * 3b. Edit Super Admin / Recovery Account details (email, name, phone, role label)
 */
superadminManagementRouter.patch(
  "/superadmin/super-admins/:id",
  requireAuth,
  requireRole("SUPER_ADMIN"),
  async (req, res, next) => {
    try {
      assertStrictSuperAdmin(req);
      const parsed = updateAdminSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new HttpError(400, parsed.error.issues[0]?.message || "Valid account details are required.");
      }

      const targetId = String(req.params.id);
      const target = await prisma.user.findUnique({ where: { id: targetId } });
      if (!target || target.role !== "SUPER_ADMIN") {
        throw new HttpError(404, "Super Admin account was not found.");
      }

      const nextEmail = parsed.data.email ? parsed.data.email.toLowerCase() : target.email;
      if (nextEmail !== target.email) {
        const conflict = await prisma.user.findUnique({ where: { email: nextEmail } });
        if (conflict && conflict.id !== target.id) {
          throw new HttpError(409, "This email address is already registered to another account.");
        }
      }

      const nextFirstName =
        parsed.data.firstName !== undefined
          ? parsed.data.firstName?.trim() || "Recovery"
          : target.firstName;
      const nextLastName =
        parsed.data.lastName !== undefined
          ? parsed.data.lastName?.trim() || "Admin"
          : target.lastName;
      const nextPhone =
        parsed.data.phone !== undefined ? parsed.data.phone?.trim() || null : target.phone;

      const updated = await prisma.user.update({
        where: { id: target.id },
        data: {
          email: nextEmail,
          firstName: nextFirstName,
          lastName: nextLastName,
          phone: nextPhone,
        },
        select: {
          id: true,
          email: true,
          firstName: true,
          lastName: true,
          phone: true,
          status: true,
        },
      });

      const actorName = `${req.authUser!.firstName} ${req.authUser!.lastName}`.trim() || req.authUser!.email;
      const changes: string[] = [];
      if (nextEmail !== target.email) changes.push(`email: ${target.email} -> ${nextEmail}`);
      if (nextFirstName !== target.firstName || nextLastName !== target.lastName) {
        changes.push(`name: ${target.firstName} ${target.lastName} -> ${nextFirstName} ${nextLastName}`);
      }
      if (nextPhone !== target.phone) changes.push(`phone updated`);
      if (parsed.data.role) {
        changes.push(`role: ${parsed.data.role === "RECOVERY_ADMIN" ? "Recovery Admin" : "Super Admin"}`);
      }

      await writeAudit({
        actorUserId: req.authUser!.id,
        action: "SUPERADMIN_ACCOUNT_UPDATED",
        entityType: "User",
        entityId: updated.id,
        summary: `${actorName} updated ${updated.email}${changes.length ? ` (${changes.join(", ")})` : ""} from IP ${req.ip || "unknown"}.`,
      });

      let inviteUrl: string | undefined;
      let setPasswordPath: string | undefined;
      let emailSent = false;
      let warning: string | undefined;

      if (parsed.data.resendLink && updated.status !== "DISABLED") {
        const now = new Date();
        const invite = newRefreshToken();
        const expiresAt = new Date(now.getTime() + INVITE_TTL_MS);
        await prisma.$transaction([
          prisma.inviteToken.updateMany({
            where: { userId: updated.id, usedAt: null },
            data: { usedAt: now },
          }),
          prisma.inviteToken.create({
            data: {
              userId: updated.id,
              tokenHash: invite.tokenHash,
              expiresAt,
            },
          }),
        ]);
        inviteUrl = buildInviteUrl(invite.token);
        setPasswordPath = `/set-password/${invite.token}`;
        try {
          await sendSuperAdminInvitationEmail({
            to: updated.email,
            firstName: updated.firstName,
            invitedByName: actorName,
            inviteUrl,
            expiresHours: INVITE_TTL_HOURS,
          });
          emailSent = true;
        } catch (mailError) {
          warning = "Account updated and link generated, but email delivery failed. Copy the link below.";
          await writeAudit({
            actorUserId: req.authUser!.id,
            action: "SUPERADMIN_INVITATION_EMAIL_FAILED",
            entityType: "User",
            entityId: updated.id,
            summary: `Updated account link email failed for ${updated.email}: ${mailError instanceof Error ? mailError.message : "Mail error"}`,
          });
        }
      }

      res.json({
        ok: true,
        user: updated,
        inviteUrl,
        setPasswordPath,
        emailSent,
        warning,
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
