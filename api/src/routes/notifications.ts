import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { requireAuth } from "../middleware/auth.js";
import { HttpError } from "../middleware/error.js";

export const notificationsRouter = Router();

notificationsRouter.use("/notifications", requireAuth);

notificationsRouter.get("/notifications", async (req, res, next) => {
  try {
    const userId = req.authUser!.id;
    const limit = Math.min(Math.max(Number(req.query.limit) || 40, 1), 100);
    const unreadOnly = String(req.query.unreadOnly || "") === "true";

    const [items, unreadCount, pref] = await Promise.all([
      prisma.notification.findMany({
        where: {
          recipientUserId: userId,
          ...(unreadOnly ? { readAt: null } : {}),
        },
        orderBy: { createdAt: "desc" },
        take: limit,
      }),
      prisma.notification.count({
        where: { recipientUserId: userId, readAt: null },
      }),
      prisma.notificationPreference.findUnique({
        where: { userId },
      }),
    ]);

    res.json({
      items,
      unreadCount,
      preferences: pref ?? {
        inAppEnabled: true,
        browserPushEnabled: false,
        soundEnabled: false,
      },
    });
  } catch (error) {
    next(error);
  }
});

notificationsRouter.get("/notifications/unread-count", async (req, res, next) => {
  try {
    const userId = req.authUser!.id;
    const [unreadCount, latest] = await Promise.all([
      prisma.notification.count({
        where: { recipientUserId: userId, readAt: null },
      }),
      prisma.notification.findMany({
        where: { recipientUserId: userId, readAt: null },
        orderBy: { createdAt: "desc" },
        take: 5,
      }),
    ]);
    res.json({ unreadCount, latest });
  } catch (error) {
    next(error);
  }
});

notificationsRouter.post("/notifications/read-all", async (req, res, next) => {
  try {
    const userId = req.authUser!.id;
    const result = await prisma.notification.updateMany({
      where: { recipientUserId: userId, readAt: null },
      data: { readAt: new Date() },
    });
    res.json({ updatedCount: result.count });
  } catch (error) {
    next(error);
  }
});

notificationsRouter.post("/notifications/:id/read", async (req, res, next) => {
  try {
    const userId = req.authUser!.id;
    const id = String(req.params.id);
    const existing = await prisma.notification.findFirst({
      where: { id, recipientUserId: userId },
    });
    if (!existing) throw new HttpError(404, "Notification not found.");

    const updated = await prisma.notification.update({
      where: { id: existing.id },
      data: { readAt: existing.readAt ?? new Date() },
    });
    res.json(updated);
  } catch (error) {
    next(error);
  }
});

notificationsRouter.get("/notifications/preferences", async (req, res, next) => {
  try {
    const userId = req.authUser!.id;
    const pref = await prisma.notificationPreference.findUnique({ where: { userId } });
    res.json(
      pref ?? {
        inAppEnabled: true,
        browserPushEnabled: false,
        soundEnabled: false,
      },
    );
  } catch (error) {
    next(error);
  }
});

notificationsRouter.put("/notifications/preferences", async (req, res, next) => {
  try {
    const userId = req.authUser!.id;
    const body = z.object({
      inAppEnabled: z.boolean().optional(),
      browserPushEnabled: z.boolean().optional(),
      soundEnabled: z.boolean().optional(),
    }).safeParse(req.body);
    if (!body.success) throw new HttpError(400, "Invalid notification preferences payload.");

    const saved = await prisma.notificationPreference.upsert({
      where: { userId },
      create: {
        userId,
        inAppEnabled: body.data.inAppEnabled ?? true,
        browserPushEnabled: body.data.browserPushEnabled ?? false,
        soundEnabled: body.data.soundEnabled ?? false,
      },
      update: {
        ...(body.data.inAppEnabled !== undefined ? { inAppEnabled: body.data.inAppEnabled } : {}),
        ...(body.data.browserPushEnabled !== undefined ? { browserPushEnabled: body.data.browserPushEnabled } : {}),
        ...(body.data.soundEnabled !== undefined ? { soundEnabled: body.data.soundEnabled } : {}),
      },
    });
    res.json(saved);
  } catch (error) {
    next(error);
  }
});

notificationsRouter.post("/notifications/push-subscriptions", async (req, res, next) => {
  try {
    const userId = req.authUser!.id;
    const body = z.object({
      endpoint: z.string().url(),
      keys: z.object({
        p256dh: z.string().min(1),
        auth: z.string().min(1),
      }),
    }).safeParse(req.body);
    if (!body.success) throw new HttpError(400, "Valid push subscription endpoint and keys are required.");

    const sub = await prisma.pushSubscription.upsert({
      where: { endpoint: body.data.endpoint },
      create: {
        userId,
        endpoint: body.data.endpoint,
        p256dh: body.data.keys.p256dh,
        auth: body.data.keys.auth,
        userAgent: typeof req.headers["user-agent"] === "string" ? req.headers["user-agent"].slice(0, 250) : null,
      },
      update: {
        userId,
        p256dh: body.data.keys.p256dh,
        auth: body.data.keys.auth,
      },
    });
    res.status(201).json({ id: sub.id, endpoint: sub.endpoint });
  } catch (error) {
    next(error);
  }
});

notificationsRouter.delete("/notifications/push-subscriptions", async (req, res, next) => {
  try {
    const userId = req.authUser!.id;
    const endpoint = typeof req.body?.endpoint === "string" ? req.body.endpoint : "";
    if (!endpoint) throw new HttpError(400, "endpoint is required.");
    await prisma.pushSubscription.deleteMany({
      where: { userId, endpoint },
    });
    res.json({ deleted: true });
  } catch (error) {
    next(error);
  }
});
