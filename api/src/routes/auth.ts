import { createReadStream } from "node:fs";
import path from "node:path";
import multer from "multer";
import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { hashPassword, verifyPassword } from "../lib/passwords.js";
import { assertPhotoSize, detectImage, storeUserPhoto } from "../lib/photos.js";
import { clearSession, clearSharedSession, newSessionKey, readRefreshToken, sessionKeyFrom, writeSession } from "../lib/sessionCookie.js";
import { hashRefreshToken, newRefreshToken, signAccessToken } from "../lib/tokens.js";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { HttpError } from "../middleware/error.js";
import { issueSetPasswordLink } from "../lib/accountLink.js";
import { writeAudit } from "../lib/audit.js";
import { enrichRequestForensics } from "../lib/requestForensics.js";

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8),
});

function setSessionCookies(res: import("express").Response, key: string, accessToken: string, refreshToken: string) {

  writeSession(res, key, accessToken, refreshToken);
}

async function buildSessionPayload(baseUser: {
  id: string;
  email: string;
  role: import("@prisma/client").UserRole;
  firstName: string;
  lastName: string;
  schoolId: string | null;
  status: string;
  actingFromSuperAdmin?: boolean;
}) {
  const fullUser = await prisma.user.findUnique({
    where: { id: baseUser.id },
    select: {
      id: true,
      email: true,
      role: true,
      firstName: true,
      lastName: true,
      phone: true,
      photoUrl: true,
      schoolId: true,
      status: true,
      personKey: true,
      school: {
        select: {
          id: true,
          name: true,
          code: true,
          type: true,
          organizationId: true,
          organization: { select: { id: true, name: true } },
        },
      },
    },
  });

  let organizationName: string | null = fullUser?.school?.organization?.name ?? null;
  if (!organizationName && fullUser?.personKey) {
    const student = await prisma.student.findFirst({
      where: {
        OR: [{ permanentId: fullUser.personKey }, { secondaryPermanentId: fullUser.personKey }],
      },
      include: { organization: { select: { name: true } } },
    });
    organizationName = student?.organization?.name ?? null;
  }
  if (!organizationName && baseUser.role === "PARENT") {
    const guardian = await prisma.guardian.findFirst({
      where: { userId: baseUser.id },
      include: { organization: { select: { name: true } } },
    });
    organizationName = guardian?.organization?.name ?? null;
  }
  if (!organizationName && baseUser.schoolId) {
    const sch = await prisma.school.findUnique({
      where: { id: baseUser.schoolId },
      include: { organization: { select: { name: true } } },
    });
    organizationName = sch?.organization?.name ?? null;
  }

  let assignedBranches: Array<{ id: string; name: string; code: string; type: string }> = [];
  if (baseUser.role === "SCHOOL_ADMIN") {
    const adminRecord = await prisma.schoolAdmin.findFirst({
      where: { userId: baseUser.id },
      include: {
        branches: {
          where: { status: "ACTIVE", school: { isActive: true } },
          include: { school: { select: { id: true, name: true, code: true, type: true } } },
        },
      },
    });
    if (adminRecord && adminRecord.branches.length > 0) {
      assignedBranches = adminRecord.branches.map((b) => b.school);
    } else if (fullUser?.school) {
      assignedBranches = [
        {
          id: fullUser.school.id,
          name: fullUser.school.name,
          code: fullUser.school.code,
          type: fullUser.school.type,
        },
      ];
    }
  } else if (baseUser.role === "ACCOUNTANT") {
    const accountantRecord = await prisma.accountant.findFirst({
      where: { userId: baseUser.id },
      include: {
        branches: {
          where: { status: "ACTIVE", school: { isActive: true } },
          include: { school: { select: { id: true, name: true, code: true, type: true } } },
        },
      },
    });
    if (accountantRecord && accountantRecord.branches.length > 0) {
      assignedBranches = accountantRecord.branches.map((b) => b.school);
    } else if (fullUser?.school) {
      assignedBranches = [
        {
          id: fullUser.school.id,
          name: fullUser.school.name,
          code: fullUser.school.code,
          type: fullUser.school.type,
        },
      ];
    }
  }

  const isCentralAccountant =
    baseUser.role === "ACCOUNTANT" && !fullUser?.schoolId && assignedBranches.length === 0;

  return {
    ...baseUser,
    photoUrl: fullUser?.photoUrl ?? null,
    phone: fullUser?.phone ?? null,
    school: fullUser?.school ?? null,
    assignedBranches,
    isCentralAccountant,
    organizationName: organizationName ?? "Ilays Academy",
  };
}

export const authRouter = Router();

const setPasswordSchema = z.object({
  token: z.string().min(20),
  password: z.string().min(8),
});

async function openInvite(token: string) {
  const invite = await prisma.inviteToken.findUnique({
    where: { tokenHash: hashRefreshToken(token.trim()) },
    include: { user: { select: { role: true } } },
  });
  if (!invite || invite.usedAt || invite.expiresAt.getTime() < Date.now()) return null;
  return invite;
}

authRouter.post("/set-password/check", async (req, res, next) => {
  try {
    const token = z.string().min(20).safeParse(req.body?.token);
    if (!token.success) throw new HttpError(400, "This link is no longer valid.");
    let invite: Awaited<ReturnType<typeof openInvite>> = null;
    try {
      invite = await openInvite(token.data);
    } catch (error) {
      const code = error && typeof error === "object" && "code" in error ? String((error as { code: unknown }).code) : "ERR";
      res.setHeader("X-Error-Code", code);
      throw new HttpError(400, "This link is no longer valid.");
    }
    if (!invite) throw new HttpError(400, "This link is no longer valid.");
    res.json({ ok: true, role: invite.user.role });
  } catch (error) {
    next(error);
  }
});

authRouter.post("/set-password", async (req, res, next) => {
  try {
    const body = setPasswordSchema.safeParse(req.body);
    if (!body.success) throw new HttpError(400, "A valid link and a password of at least 8 characters are required.");
    const invite = await openInvite(body.data.token);
    if (!invite) throw new HttpError(400, "This link is no longer valid.");
    const targetUser = await prisma.user.findUnique({ where: { id: invite.userId } });
    if (!targetUser) throw new HttpError(400, "This link is no longer valid.");
    if (targetUser.role === "SCHOOL_ADMIN") {
      const sa = await prisma.schoolAdmin.findUnique({
        where: { userId: targetUser.id },
        include: { branches: { where: { status: "ACTIVE" } } },
      });
      if (!targetUser.schoolId || !sa || sa.status !== "ACTIVE" || sa.branches.length === 0) {
        throw new HttpError(403, "This School Admin account has not been assigned to an active branch yet.");
      }
    }
    if (targetUser.role === "SUPER_ADMIN" && targetUser.status === "DISABLED") {
      throw new HttpError(403, "This Super Admin account is disabled. Contact an active Super Admin.");
    }
    const passwordHash = await hashPassword(body.data.password);
    await prisma.$transaction(async (tx) => {
      const claimed = await tx.inviteToken.updateMany({
        where: { id: invite.id, usedAt: null },
        data: { usedAt: new Date() },
      });
      if (claimed.count !== 1) throw new HttpError(400, "This link is no longer valid.");
      await tx.inviteToken.updateMany({
        where: { userId: invite.userId, usedAt: null },
        data: { usedAt: new Date() },
      });
      await tx.user.update({
        where: { id: invite.userId },
        data: { passwordHash, status: "ACTIVE" },
      });
    });
    if (targetUser.role === "SUPER_ADMIN" && targetUser.status === "INVITED") {
      await writeAudit({
        actorUserId: targetUser.id,
        action: "SUPERADMIN_ACCOUNT_ACTIVATED",
        entityType: "User",
        entityId: targetUser.id,
        summary: `Super Admin ${targetUser.email} activated account via invitation link from IP ${req.ip || "unknown"}.`,
      });
    }
    res.json({ ok: true, role: targetUser.role, schoolId: targetUser.schoolId });
  } catch (error) {
    next(error);
  }
});

authRouter.post("/login", async (req, res, next) => {
  try {
    const body = loginSchema.safeParse(req.body);
    if (!body.success) {
      throw new HttpError(400, "Email and password are required.");
    }
    const email = body.data.email.toLowerCase();
    const logLoginAudit = async (
      action: "AUTH_LOGIN_SUCCESS" | "AUTH_LOGIN_FAILED",
      targetUser: { id: string; email: string; role: string; firstName: string; lastName: string; schoolId?: string | null } | null,
      reason?: string,
    ) => {
      try {
        const forensics = await enrichRequestForensics(req);
        let actorId = targetUser?.id;
        if (!actorId) {
          const fallbackAdmin = await prisma.user.findFirst({
            where: { role: "SUPER_ADMIN", status: "ACTIVE" },
            select: { id: true },
          });
          actorId = fallbackAdmin?.id;
        }
        if (!actorId) return;
        const userDesc = targetUser
          ? `${targetUser.firstName} ${targetUser.lastName}`.trim() + ` (${targetUser.email}, ${targetUser.role})`
          : `Unknown account (${email})`;
        await writeAudit({
          schoolId: targetUser?.schoolId ?? null,
          actorUserId: actorId,
          action,
          entityType: "AuthLogin",
          entityId: targetUser?.id ?? null,
          summary: `${action === "AUTH_LOGIN_SUCCESS" ? "Successful login" : "Failed login attempt"} for ${userDesc}${reason ? ` — ${reason}` : ""} | ${forensics.summaryTag}`,
        });
      } catch {
        // Audit logging must not block auth response
      }
    };

    const user = await prisma.user.findUnique({ where: { email } });
    if (!user || user.status !== "ACTIVE") {
      void logLoginAudit("AUTH_LOGIN_FAILED", user, user ? `Account status: ${user.status}` : "Email not found");
      throw new HttpError(401, "Incorrect email or password.");
    }
    if (!user.passwordHash) {
      void logLoginAudit("AUTH_LOGIN_FAILED", user, "Password not set yet");
      throw new HttpError(401, "Incorrect email or password.");
    }
    const valid = await verifyPassword(user.passwordHash, body.data.password);
    if (!valid) {
      void logLoginAudit("AUTH_LOGIN_FAILED", user, "Incorrect password");
      throw new HttpError(401, "Incorrect email or password.");
    }

    // Strict rule for School Admin:
    // A School Admin MUST have an active branch assignment to log in to the School Portal.
    // If unassigned or terminated, access is denied with a generic error message.
    if (user.role === "SCHOOL_ADMIN") {
      if (!user.schoolId) {
        void logLoginAudit("AUTH_LOGIN_FAILED", user, "School Admin has no schoolId");
        throw new HttpError(401, "Incorrect email or password.");
      }
      const schoolAdmin = await prisma.schoolAdmin.findUnique({
        where: { userId: user.id },
        include: { branches: { where: { status: "ACTIVE" } } },
      });
      if (!schoolAdmin || schoolAdmin.status !== "ACTIVE" || schoolAdmin.branches.length === 0) {
        void logLoginAudit("AUTH_LOGIN_FAILED", user, "School Admin not assigned to active branch");
        throw new HttpError(401, "Incorrect email or password.");
      }
    }
    void logLoginAudit("AUTH_LOGIN_SUCCESS", user);
    const sessionUser =
      user.role === "SUPER_ADMIN" && user.schoolId
        ? await prisma.user.update({ where: { id: user.id }, data: { schoolId: null } })
        : user;
    const accessToken = signAccessToken({
      sub: sessionUser.id,
      role: sessionUser.role,
      schoolId: sessionUser.schoolId,
    });
    const refresh = newRefreshToken();
    await prisma.refreshToken.create({
      data: {
        userId: sessionUser.id,
        tokenHash: refresh.tokenHash,
        expiresAt: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000),
      },
    });
    const sessionKey = newSessionKey();
    setSessionCookies(res, sessionKey, accessToken, refresh.token);
    const sessionPayload = await buildSessionPayload({
      id: sessionUser.id,
      email: sessionUser.email,
      role: sessionUser.role,
      firstName: sessionUser.firstName,
      lastName: sessionUser.lastName,
      schoolId: sessionUser.schoolId,
      status: sessionUser.status,
    });
    res.json({
      ...sessionPayload,
      sessionKey,
    });
  } catch (error) {
    next(error);
  }
});

authRouter.post("/refresh", async (req, res, next) => {
  try {
    const current = readRefreshToken(req);
    if (!current) {
      throw new HttpError(401, "Authentication is required.");
    }
    const tokenHash = hashRefreshToken(current);
    const stored = await prisma.refreshToken.findUnique({
      where: { tokenHash },
      include: { user: true },
    });
    if (!stored || stored.revokedAt || stored.expiresAt < new Date() || stored.user.status !== "ACTIVE") {
      throw new HttpError(401, "Authentication is required.");
    }
    await prisma.refreshToken.update({
      where: { id: stored.id },
      data: { revokedAt: new Date() },
    });
    const refresh = newRefreshToken();
    await prisma.refreshToken.create({
      data: {
        userId: stored.userId,
        tokenHash: refresh.tokenHash,
        expiresAt: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000),
      },
    });
    const actingFromSuperAdmin = stored.user.role === "SUPER_ADMIN" && Boolean(stored.user.schoolId);
    const accessToken = signAccessToken({
      sub: stored.user.id,
      role: actingFromSuperAdmin ? "SCHOOL_ADMIN" : stored.user.role,
      schoolId: stored.user.schoolId,
    });
    const sessionKey = sessionKeyFrom(req) || newSessionKey();
    setSessionCookies(res, sessionKey, accessToken, refresh.token);
    res.json({ ok: true, sessionKey });
  } catch (error) {
    next(error);
  }
});

authRouter.post("/logout", async (req, res, next) => {
  try {
    const current = readRefreshToken(req);
    if (current) {
      await prisma.refreshToken.updateMany({
        where: { tokenHash: hashRefreshToken(current), revokedAt: null },
        data: { revokedAt: new Date() },
      });
    }
    clearSession(res, sessionKeyFrom(req));
    res.json({ ok: true });
  } catch (error) {
    next(error);
  }
});

authRouter.get("/me", requireAuth, async (req, res) => {
  const payload = await buildSessionPayload(req.authUser!);
  res.json(payload);
});

const updateProfileSchema = z.object({
  firstName: z.string().trim().min(1).max(50).optional(),
  lastName: z.string().trim().min(1).max(50).optional(),
  email: z.string().trim().email("Please provide a valid email address.").optional(),
  phone: z.string().trim().max(30).optional().nullable(),
  currentPassword: z.string().optional(),
  newPassword: z.string().min(8).optional(),
});

authRouter.get("/profile", requireAuth, async (req, res, next) => {
  try {
    const user = await prisma.user.findUnique({
      where: { id: req.authUser!.id },
      select: {
        id: true,
        email: true,
        role: true,
        firstName: true,
        lastName: true,
        phone: true,
        photoUrl: true,
        schoolId: true,
        school: {
          select: { id: true, name: true, code: true, type: true },
        },
      },
    });
    if (!user) throw new HttpError(404, "User not found.");
    res.json(user);
  } catch (error) {
    next(error);
  }
});

authRouter.patch("/profile", requireAuth, async (req, res, next) => {
  try {
    const parsed = updateProfileSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new HttpError(400, parsed.error.errors.map((e) => e.message).join(", "));
    }

    const { firstName, lastName, email, phone, currentPassword, newPassword } = parsed.data;
    const user = await prisma.user.findUnique({ where: { id: req.authUser!.id } });
    if (!user) throw new HttpError(404, "User not found.");

    // If changing password or email, require current password verification (including Super Admin)
    const isEmailChanging = Boolean(email && email.toLowerCase() !== user.email.toLowerCase());
    if (newPassword || isEmailChanging) {
      if (!currentPassword) {
        throw new HttpError(400, "Current password is required to change email or password.");
      }
      if (user.passwordHash) {
        const matches = await verifyPassword(user.passwordHash, currentPassword);
        if (!matches) {
          throw new HttpError(400, "Current password is not correct.");
        }
      }
    }

    if (isEmailChanging && email) {
      const existing = await prisma.user.findUnique({ where: { email: email.toLowerCase() } });
      if (existing && existing.id !== user.id) {
        throw new HttpError(409, "This email address is already in use by another account.");
      }
    }

    let newPasswordHash: string | undefined;
    if (newPassword) {
      if (user.passwordHash && (await verifyPassword(user.passwordHash, newPassword))) {
        throw new HttpError(400, "Please choose a new password that is different from your previous password.");
      }
      newPasswordHash = await hashPassword(newPassword);
    }

    const updated = await prisma.user.update({
      where: { id: user.id },
      data: {
        ...(firstName ? { firstName } : {}),
        ...(lastName ? { lastName } : {}),
        ...(isEmailChanging && email ? { email: email.toLowerCase() } : {}),
        ...(phone !== undefined ? { phone } : {}),
        ...(newPasswordHash ? { passwordHash: newPasswordHash } : {}),
      },
      select: {
        id: true,
        email: true,
        role: true,
        firstName: true,
        lastName: true,
        phone: true,
        photoUrl: true,
        schoolId: true,
      },
    });

    if (user.role === "SUPER_ADMIN" && (isEmailChanging || newPassword)) {
      const changes = [
        isEmailChanging ? `email changed to ${updated.email}` : null,
        newPassword ? "password updated" : null,
      ].filter(Boolean).join(" and ");
      await writeAudit({
        actorUserId: user.id,
        action: "SUPERADMIN_PROFILE_SECURITY_UPDATED",
        entityType: "User",
        entityId: user.id,
        summary: `Super Admin ${user.email} updated profile security (${changes}) from IP ${req.ip || "unknown"}.`,
      });
    }

    res.json({ ok: true, user: updated });
  } catch (error) {
    next(error);
  }
});

// SUPER ADMIN: SELF-SERVICE PASSWORD RESET (CROSS-ADMIN OVERWRITE BLOCKED)
authRouter.post("/superadmin/reset-password", requireAuth, requireRole("SUPER_ADMIN"), async (req, res, next) => {
  try {
    if (req.authUser!.actingFromSuperAdmin) {
      throw new HttpError(403, "Exit branch view to perform Super Admin account security actions.");
    }
    const { newPassword, currentPassword, targetUserId } = req.body || {};
    if (targetUserId && targetUserId !== req.authUser!.id) {
      await writeAudit({
        actorUserId: req.authUser!.id,
        action: "SUPERADMIN_UNAUTHORIZED_PASSWORD_RESET_ATTEMPT",
        entityType: "User",
        entityId: String(targetUserId),
        summary: `Blocked cross-admin password reset attempt by ${req.authUser!.email} targeting user ${targetUserId}.`,
      });
      throw new HttpError(403, "You cannot overwrite another Super Admin's password. Use the invitation or recovery workflow.");
    }
    const targetId = req.authUser!.id;
    const targetUser = await prisma.user.findUnique({ where: { id: targetId } });
    if (!targetUser || targetUser.role !== "SUPER_ADMIN") {
      throw new HttpError(404, "Super Admin account was not found.");
    }

    if (newPassword) {
      if (typeof newPassword !== "string" || newPassword.length < 8) {
        throw new HttpError(400, "Password must be at least 8 characters.");
      }
      if (targetUser.passwordHash) {
        if (!currentPassword || typeof currentPassword !== "string") {
          throw new HttpError(400, "Current password is required to set a new password.");
        }
        const matches = await verifyPassword(targetUser.passwordHash, currentPassword);
        if (!matches) {
          throw new HttpError(400, "Current password is not correct.");
        }
        if (await verifyPassword(targetUser.passwordHash, newPassword)) {
          throw new HttpError(400, "Please choose a new password that is different from your previous password.");
        }
      }
      const passwordHash = await hashPassword(newPassword);
      const now = new Date();
      await prisma.$transaction([
        prisma.user.update({
          where: { id: targetId },
          data: { passwordHash, status: "ACTIVE" },
        }),
        prisma.refreshToken.updateMany({
          where: { userId: targetId, revokedAt: null },
          data: { revokedAt: now },
        }),
      ]);
      await writeAudit({
        actorUserId: req.authUser!.id,
        action: "SUPERADMIN_RECOVERY_DIRECT_RESET",
        entityType: "User",
        entityId: targetId,
        summary: `Super Admin direct password reset completed for ${targetUser.email}; active sessions revoked.`,
      });
      res.json({ ok: true, message: "Super Admin password reset successfully." });
      return;
    }

    // If no password provided, generate a one-time set-password link
    const setPasswordPath = await issueSetPasswordLink(targetId);
    await writeAudit({
      actorUserId: req.authUser!.id,
      action: "SUPERADMIN_RECOVERY_DIRECT_LINK_ISSUED",
      entityType: "User",
      entityId: targetId,
      summary: `Super Admin one-time password setup link issued for ${targetUser.email}.`,
    });
    res.json({ ok: true, setPasswordPath });
  } catch (err) {
    next(err);
  }
});

const profileUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
});

authRouter.post("/profile/photo", requireAuth, profileUpload.single("file"), async (req, res, next) => {
  try {
    if (!req.file) throw new HttpError(400, "No photo file uploaded.");
    assertPhotoSize(req.file.size);
    const detected = detectImage(req.file.buffer);
    if (!detected) throw new HttpError(400, "Photo must be JPEG, PNG, or WebP.");

    const stored = await storeUserPhoto(req.authUser!.id, req.file.buffer, detected.extension);

    const updated = await prisma.user.update({
      where: { id: req.authUser!.id },
      data: {
        photoUrl: stored.photoUrl,
        photoStorageKey: stored.photoStorageKey,
      },
      select: { id: true, photoUrl: true },
    });

    res.json({ ok: true, photoUrl: updated.photoUrl });
  } catch (error) {
    next(error);
  }
});

authRouter.delete("/profile/photo", requireAuth, async (req, res, next) => {
  try {
    await prisma.user.update({
      where: { id: req.authUser!.id },
      data: {
        photoUrl: null,
        photoStorageKey: null,
      },
    });
    res.json({ ok: true });
  } catch (error) {
    next(error);
  }
});

authRouter.get("/profile/photo/:userId", async (req, res, next) => {
  try {
    const user = await prisma.user.findUnique({
      where: { id: String(req.params.userId) },
      select: { photoStorageKey: true },
    });
    if (!user?.photoStorageKey) throw new HttpError(404, "Photo not found.");

    const filePath = path.join(process.cwd(), "storage", user.photoStorageKey);
    const stream = createReadStream(filePath);
    stream.on("error", () => res.status(404).end());
    stream.pipe(res);
  } catch (error) {
    next(error);
  }
});

