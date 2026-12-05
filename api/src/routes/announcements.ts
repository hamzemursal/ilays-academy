import type { AnnouncementAudience, UserRole } from "@prisma/client";
import { Router } from "express";
import { z } from "zod";
import { writeAudit } from "../lib/audit.js";
import { prisma } from "../lib/prisma.js";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { HttpError } from "../middleware/error.js";

const createSchema = z.object({
  title: z.string().trim().min(3).max(200),
  body: z.string().trim().min(3).max(20000),
  audience: z.enum(["ALL", "STUDENTS", "PARENTS", "TEACHERS", "STAFF", "ALUMNI"]).optional(),
  audiences: z.array(z.enum(["ALL", "STUDENTS", "PARENTS", "TEACHERS", "STAFF", "ALUMNI"])).min(1).optional(),
  priority: z.enum(["NORMAL", "HIGH", "URGENT"]).optional(),
  pinned: z.boolean().optional(),
  publishAt: z.string().datetime().optional().nullable(),
  expiresAt: z.string().datetime().optional().nullable(),
  publishNow: z.boolean().optional(),
});

const superAdminCreateSchema = createSchema.extend({
  schoolIds: z.union([z.literal("ALL"), z.array(z.string().min(1)).min(1)]),
});

function sanitizeRichText(input: string): string {
  return input
    .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, "")
    .replace(/<style[\s\S]*?>[\s\S]*?<\/style>/gi, "")
    .replace(/\son\w+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, "")
    .replace(/javascript:/gi, "");
}

function audiencesForRole(role: UserRole): AnnouncementAudience[] {
  switch (role) {
    case "SCHOOL_ADMIN":
      return ["ALL", "STUDENTS", "PARENTS", "TEACHERS", "STAFF", "ALUMNI"];
    case "TEACHER":
      return ["ALL", "TEACHERS"];
    case "ACCOUNTANT":
    case "STAFF":
      return ["ALL", "STAFF"];
    case "PARENT":
      return ["ALL", "PARENTS"];
    case "STUDENT":
      return ["ALL", "STUDENTS"];
    default:
      return [];
  }
}

async function schoolIdsForUser(userId: string, role: UserRole, schoolId: string | null) {
  if (role === "PARENT") {
    const guardian = await prisma.guardian.findFirst({
      where: { userId },
      include: {
        students: {
          include: {
            student: {
              include: {
                enrollments: {
                  where: { status: "ACTIVE" },
                  select: { schoolId: true },
                },
              },
            },
          },
        },
      },
    });
    return [...new Set(guardian?.students.flatMap((link) => link.student.enrollments.map((item) => item.schoolId)) ?? [])];
  }
  if (role === "STUDENT") {
    const user = await prisma.user.findUnique({ where: { id: userId }, select: { personKey: true, schoolId: true } });
    if (user?.personKey) {
      const activeEnrollment = await prisma.enrollment.findFirst({
        where: {
          status: "ACTIVE",
          student: { OR: [{ permanentId: user.personKey }, { secondaryPermanentId: user.personKey }] },
        },
        select: { schoolId: true },
      });
      if (activeEnrollment) return [activeEnrollment.schoolId];
    }
    return schoolId ? [schoolId] : [];
  }
  if (schoolId) return [schoolId];
  return [];
}

async function schoolOfAdmin(userId: string) {
  const user = await prisma.user.findUnique({ where: { id: userId }, include: { school: true } });
  if (!user?.school?.isActive) throw new HttpError(403, "You are not allowed to access this record.");
  return user.school;
}

function mapAnnouncement(row: {
  id: string;
  title: string;
  body: string;
  status: string;
  priority: string;
  audience: string;
  pinned: boolean;
  publishAt: Date | null;
  expiresAt: Date | null;
  createdAt: Date;
  reads?: Array<{ userId: string }>;
}, userId?: string) {
  return {
    id: row.id,
    title: row.title,
    body: row.body,
    status: row.status,
    priority: row.priority,
    audience: row.audience,
    pinned: row.pinned,
    publishAt: row.publishAt,
    expiresAt: row.expiresAt,
    createdAt: row.createdAt,
    read: userId ? Boolean(row.reads?.some((item) => item.userId === userId)) : undefined,
    readCount: row.reads?.length,
  };
}

function groupAnnouncements<
  T extends {
    id: string;
    schoolId: string;
    title: string;
    body: string;
    status: string;
    priority: string;
    audience: string;
    pinned: boolean;
    publishAt: Date | null;
    expiresAt: Date | null;
    createdAt: Date;
    createdByUserId: string;
    reads?: Array<{ userId: string }>;
    school?: { id: string; name: string; code: string };
  },
>(rows: T[]) {
  const groups: Array<{
    primary: T;
    audiences: string[];
    siblingIds: string[];
  }> = [];

  for (const row of rows) {
    const match = groups.find(
      (g) =>
        g.primary.schoolId === row.schoolId &&
        g.primary.title === row.title &&
        g.primary.body === row.body &&
        g.primary.status === row.status &&
        g.primary.createdByUserId === row.createdByUserId &&
        Math.abs(g.primary.createdAt.getTime() - row.createdAt.getTime()) < 5000,
    );
    if (match) {
      if (!match.audiences.includes(row.audience)) {
        match.audiences.push(row.audience);
      }
      match.siblingIds.push(row.id);
    } else {
      groups.push({
        primary: row,
        audiences: [row.audience],
        siblingIds: [row.id],
      });
    }
  }

  return groups.map((g) => ({
    ...mapAnnouncement(g.primary),
    audiences: g.audiences,
    siblingIds: g.siblingIds,
    ...(g.primary.school
      ? {
          schoolId: g.primary.schoolId,
          schoolName: g.primary.school.name,
          schoolCode: g.primary.school.code,
        }
      : {}),
  }));
}

export const announcementsRouter = Router();

announcementsRouter.use("/announcements", requireAuth);

announcementsRouter.get("/announcements", requireRole("SCHOOL_ADMIN"), async (req, res, next) => {
  try {
    const school = await schoolOfAdmin(req.authUser!.id);
    const rows = await prisma.announcement.findMany({
      where: { schoolId: school.id },
      include: { reads: true },
      orderBy: [{ pinned: "desc" }, { createdAt: "desc" }],
    });
    res.json(groupAnnouncements(rows));
  } catch (error) {
    next(error);
  }
});

announcementsRouter.post("/announcements", requireRole("SCHOOL_ADMIN"), async (req, res, next) => {
  try {
    const school = await schoolOfAdmin(req.authUser!.id);
    const body = createSchema.safeParse(req.body);
    if (!body.success) throw new HttpError(400, "Title, body, and audience are required.");
    const targetAudiences = body.data.audiences?.length
      ? [...new Set(body.data.audiences)]
      : [body.data.audience ?? "ALL"];
    const publishNow = body.data.publishNow ?? false;
    const cleanBody = sanitizeRichText(body.data.body);

    const createdList = await prisma.$transaction(
      targetAudiences.map((aud) =>
        prisma.announcement.create({
          data: {
            schoolId: school.id,
            title: body.data.title,
            body: cleanBody,
            audience: aud,
            priority: body.data.priority ?? "NORMAL",
            pinned: body.data.pinned ?? false,
            publishAt: body.data.publishAt ? new Date(body.data.publishAt) : publishNow ? new Date() : null,
            expiresAt: body.data.expiresAt ? new Date(body.data.expiresAt) : null,
            status: publishNow ? "PUBLISHED" : "DRAFT",
            createdByUserId: req.authUser!.id,
          },
        }),
      ),
    );
    await writeAudit({
      schoolId: school.id,
      actorUserId: req.authUser!.id,
      action: publishNow ? "ANNOUNCEMENT_PUBLISH" : "ANNOUNCEMENT_DRAFT",
      entityType: "Announcement",
      entityId: createdList[0].id,
      summary: `${publishNow ? "Published" : "Drafted"} announcement (${targetAudiences.join(", ")}): ${createdList[0].title}`,
    });
    res.status(201).json(mapAnnouncement(createdList[0]));
  } catch (error) {
    next(error);
  }
});

announcementsRouter.get(
  "/announcements/inbox",
  requireRole("SCHOOL_ADMIN", "TEACHER", "ACCOUNTANT", "STAFF", "PARENT", "STUDENT"),
  async (req, res, next) => {
    try {
      const user = req.authUser!;
      const schoolIds = await schoolIdsForUser(user.id, user.role, user.schoolId);
      if (!schoolIds.length) {
        res.json([]);
        return;
      }
      const now = new Date();
      const audiences = audiencesForRole(user.role);
      const rows = await prisma.announcement.findMany({
        where: {
          schoolId: { in: schoolIds },
          status: "PUBLISHED",
          audience: { in: audiences },
          AND: [
            { OR: [{ publishAt: null }, { publishAt: { lte: now } }] },
            { OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] },
          ],
        },
        include: { reads: { where: { userId: user.id } } },
        orderBy: [{ pinned: "desc" }, { priority: "desc" }, { publishAt: "desc" }, { createdAt: "desc" }],
      });
      res.json(rows.map((row) => mapAnnouncement(row, user.id)));
    } catch (error) {
      next(error);
    }
  },
);

const idsSchema = z.object({ ids: z.array(z.string().min(1)).optional() }).optional();

announcementsRouter.patch("/announcements/:id", requireRole("SCHOOL_ADMIN"), async (req, res, next) => {
  try {
    const school = await schoolOfAdmin(req.authUser!.id);
    const row = await prisma.announcement.findFirst({ where: { id: String(req.params.id), schoolId: school.id } });
    if (!row) throw new HttpError(404, "Announcement was not found.");
    const patchSchema = createSchema.partial().extend({ siblingIds: z.array(z.string().min(1)).optional() });
    const body = patchSchema.safeParse(req.body);
    if (!body.success) throw new HttpError(400, "Invalid announcement data.");

    const siblingIds = body.data.siblingIds?.length ? [...new Set([row.id, ...body.data.siblingIds])] : [row.id];
    const existingSiblings = await prisma.announcement.findMany({
      where: { id: { in: siblingIds }, schoolId: school.id },
    });

    const targetAudiences = body.data.audiences?.length
      ? [...new Set(body.data.audiences)]
      : body.data.audience
        ? [body.data.audience]
        : existingSiblings.map((s) => s.audience);

    const nextTitle = body.data.title ?? row.title;
    const nextBody = body.data.body !== undefined ? sanitizeRichText(body.data.body) : row.body;
    const nextPriority = body.data.priority ?? row.priority;
    const nextPinned = body.data.pinned ?? row.pinned;
    const publishNow = body.data.publishNow;
    const nextStatus = publishNow === true ? "PUBLISHED" : publishNow === false ? "DRAFT" : row.status;
    const nextPublishAt = nextStatus === "PUBLISHED" ? (row.publishAt ?? new Date()) : null;

    await prisma.$transaction(async (tx) => {
      const toDelete = existingSiblings.filter((s) => !targetAudiences.includes(s.audience)).map((s) => s.id);
      if (toDelete.length) {
        await tx.announcementRead.deleteMany({ where: { announcementId: { in: toDelete } } });
        await tx.announcement.deleteMany({ where: { id: { in: toDelete } } });
      }

      for (const aud of targetAudiences) {
        const existingForAud = existingSiblings.find((s) => s.audience === aud);
        if (existingForAud) {
          await tx.announcement.update({
            where: { id: existingForAud.id },
            data: {
              title: nextTitle,
              body: nextBody,
              priority: nextPriority,
              pinned: nextPinned,
              status: nextStatus,
              publishAt: nextPublishAt,
            },
          });
        } else {
          await tx.announcement.create({
            data: {
              schoolId: school.id,
              title: nextTitle,
              body: nextBody,
              audience: aud,
              priority: nextPriority,
              pinned: nextPinned,
              status: nextStatus,
              publishAt: nextPublishAt,
              expiresAt: row.expiresAt,
              createdByUserId: req.authUser!.id,
            },
          });
        }
      }
    });

    res.json({ ok: true });
  } catch (error) {
    next(error);
  }
});

announcementsRouter.post("/announcements/:id/publish", requireRole("SCHOOL_ADMIN"), async (req, res, next) => {
  try {
    const school = await schoolOfAdmin(req.authUser!.id);
    const parsed = idsSchema.safeParse(req.body);
    const targetIds = parsed.success && parsed.data?.ids?.length ? parsed.data.ids : [String(req.params.id)];
    const rows = await prisma.announcement.findMany({ where: { id: { in: targetIds }, schoolId: school.id } });
    if (!rows.length) throw new HttpError(404, "Announcement was not found.");
    if (rows.some((r) => r.status === "ARCHIVED")) throw new HttpError(400, "Archived announcements cannot be published.");
    await prisma.announcement.updateMany({
      where: { id: { in: rows.map((r) => r.id) } },
      data: { status: "PUBLISHED", publishAt: new Date() },
    });
    res.json({ ok: true });
  } catch (error) {
    next(error);
  }
});

announcementsRouter.post("/announcements/:id/unpublish", requireRole("SCHOOL_ADMIN"), async (req, res, next) => {
  try {
    const school = await schoolOfAdmin(req.authUser!.id);
    const parsed = idsSchema.safeParse(req.body);
    const targetIds = parsed.success && parsed.data?.ids?.length ? parsed.data.ids : [String(req.params.id)];
    const rows = await prisma.announcement.findMany({ where: { id: { in: targetIds }, schoolId: school.id } });
    if (!rows.length) throw new HttpError(404, "Announcement was not found.");
    await prisma.announcement.updateMany({
      where: { id: { in: rows.map((r) => r.id) } },
      data: { status: "DRAFT", publishAt: null, pinned: false },
    });
    res.json({ ok: true });
  } catch (error) {
    next(error);
  }
});

announcementsRouter.post("/announcements/:id/archive", requireRole("SCHOOL_ADMIN"), async (req, res, next) => {
  try {
    const school = await schoolOfAdmin(req.authUser!.id);
    const parsed = idsSchema.safeParse(req.body);
    const targetIds = parsed.success && parsed.data?.ids?.length ? parsed.data.ids : [String(req.params.id)];
    const rows = await prisma.announcement.findMany({ where: { id: { in: targetIds }, schoolId: school.id } });
    if (!rows.length) throw new HttpError(404, "Announcement was not found.");
    await prisma.announcement.updateMany({
      where: { id: { in: rows.map((r) => r.id) } },
      data: { status: "ARCHIVED", pinned: false },
    });
    res.json({ ok: true });
  } catch (error) {
    next(error);
  }
});

announcementsRouter.post("/announcements/:id/pin", requireRole("SCHOOL_ADMIN"), async (req, res, next) => {
  try {
    const school = await schoolOfAdmin(req.authUser!.id);
    const pinned = z.object({ pinned: z.boolean(), ids: z.array(z.string().min(1)).optional() }).safeParse(req.body);
    if (!pinned.success) throw new HttpError(400, "Pinned value is required.");
    const targetIds = pinned.data.ids?.length ? pinned.data.ids : [String(req.params.id)];
    const rows = await prisma.announcement.findMany({ where: { id: { in: targetIds }, schoolId: school.id } });
    if (!rows.length) throw new HttpError(404, "Announcement was not found.");
    await prisma.announcement.updateMany({
      where: { id: { in: rows.map((r) => r.id) } },
      data: { pinned: pinned.data.pinned },
    });
    res.json({ ok: true });
  } catch (error) {
    next(error);
  }
});

announcementsRouter.post(
  "/announcements/:id/read",
  requireRole("SCHOOL_ADMIN", "TEACHER", "ACCOUNTANT", "STAFF", "PARENT", "STUDENT"),
  async (req, res, next) => {
    try {
      const user = req.authUser!;
      const schoolIds = await schoolIdsForUser(user.id, user.role, user.schoolId);
      const row = await prisma.announcement.findFirst({
        where: {
          id: String(req.params.id),
          schoolId: { in: schoolIds },
          status: "PUBLISHED",
          audience: { in: audiencesForRole(user.role) },
        },
      });
      if (!row) throw new HttpError(404, "Announcement was not found.");
      await prisma.announcementRead.upsert({
        where: { announcementId_userId: { announcementId: row.id, userId: user.id } },
        create: { announcementId: row.id, userId: user.id },
        update: { readAt: new Date() },
      });
      res.json({ ok: true });
    } catch (error) {
      next(error);
    }
  },
);

announcementsRouter.delete("/announcements/:id", requireRole("SCHOOL_ADMIN"), async (req, res, next) => {
  try {
    const school = await schoolOfAdmin(req.authUser!.id);
    const parsed = idsSchema.safeParse(req.body);
    const targetIds = parsed.success && parsed.data?.ids?.length ? parsed.data.ids : [String(req.params.id)];
    const rows = await prisma.announcement.findMany({ where: { id: { in: targetIds }, schoolId: school.id } });
    if (!rows.length) throw new HttpError(404, "Announcement was not found.");
    const ids = rows.map((r) => r.id);
    await prisma.announcementRead.deleteMany({ where: { announcementId: { in: ids } } });
    await prisma.announcement.deleteMany({ where: { id: { in: ids } } });
    res.json({ ok: true, id: req.params.id });
  } catch (error) {
    next(error);
  }
});

// Super Admin Organization-Wide & Branch-Targeted Announcements
announcementsRouter.use("/superadmin/announcements", requireAuth, requireRole("SUPER_ADMIN"));
announcementsRouter.get("/superadmin/announcement-branches", requireAuth, requireRole("SUPER_ADMIN"), async (_req, res, next) => {
  try {
    const schools = await prisma.school.findMany({
      where: { isActive: true },
      select: { id: true, name: true, code: true, organization: { select: { name: true } } },
      orderBy: { name: "asc" },
    });
    res.json(schools.map((s) => ({ id: s.id, name: s.name, code: s.code, orgName: s.organization.name })));
  } catch (error) {
    next(error);
  }
});

announcementsRouter.get("/superadmin/announcements", async (_req, res, next) => {
  try {
    const rows = await prisma.announcement.findMany({
      include: { school: { select: { id: true, name: true, code: true } }, reads: true },
      orderBy: [{ pinned: "desc" }, { createdAt: "desc" }],
      take: 200,
    });
    res.json(groupAnnouncements(rows));
  } catch (error) {
    next(error);
  }
});

announcementsRouter.post("/superadmin/announcements", async (req, res, next) => {
  try {
    const body = superAdminCreateSchema.safeParse(req.body);
    if (!body.success) throw new HttpError(400, "Title, body, branches, and audience are required.");

    const targetSchools =
      body.data.schoolIds === "ALL"
        ? await prisma.school.findMany({ where: { isActive: true }, select: { id: true, name: true } })
        : await prisma.school.findMany({
          where: { id: { in: body.data.schoolIds }, isActive: true },
          select: { id: true, name: true },
        });

    if (!targetSchools.length) throw new HttpError(400, "No active branches selected.");

    const targetAudiences = body.data.audiences?.length
      ? [...new Set(body.data.audiences)]
      : [body.data.audience ?? "ALL"];
    const publishNow = body.data.publishNow ?? false;
    const cleanBody = sanitizeRichText(body.data.body);

    const created = await prisma.$transaction(
      targetSchools.flatMap((school) =>
        targetAudiences.map((aud) =>
          prisma.announcement.create({
            data: {
              schoolId: school.id,
              title: body.data.title,
              body: cleanBody,
              audience: aud,
              priority: body.data.priority ?? "NORMAL",
              pinned: body.data.pinned ?? false,
              publishAt: body.data.publishAt ? new Date(body.data.publishAt) : publishNow ? new Date() : null,
              expiresAt: body.data.expiresAt ? new Date(body.data.expiresAt) : null,
              status: publishNow ? "PUBLISHED" : "DRAFT",
              createdByUserId: req.authUser!.id,
            },
          }),
        ),
      ),
    );

    res.status(201).json({ ok: true, count: created.length });
  } catch (error) {
    next(error);
  }
});

announcementsRouter.patch("/superadmin/announcements/:id", async (req, res, next) => {
  try {
    const id = String(req.params.id);
    const row = await prisma.announcement.findUnique({ where: { id } });
    if (!row) throw new HttpError(404, "Announcement was not found.");
    const patchSchema = createSchema.partial().extend({ siblingIds: z.array(z.string().min(1)).optional() });
    const body = patchSchema.safeParse(req.body);
    if (!body.success) throw new HttpError(400, "Invalid announcement data.");

    const siblingIds = body.data.siblingIds?.length ? [...new Set([row.id, ...body.data.siblingIds])] : [row.id];
    const existingSiblings = await prisma.announcement.findMany({
      where: { id: { in: siblingIds }, schoolId: row.schoolId },
    });

    const targetAudiences = body.data.audiences?.length
      ? [...new Set(body.data.audiences)]
      : body.data.audience
        ? [body.data.audience]
        : existingSiblings.map((s) => s.audience);

    const nextTitle = body.data.title ?? row.title;
    const nextBody = body.data.body !== undefined ? sanitizeRichText(body.data.body) : row.body;
    const nextPriority = body.data.priority ?? row.priority;
    const nextPinned = body.data.pinned ?? row.pinned;
    const publishNow = body.data.publishNow;
    const nextStatus = publishNow === true ? "PUBLISHED" : publishNow === false ? "DRAFT" : row.status;
    const nextPublishAt = nextStatus === "PUBLISHED" ? (row.publishAt ?? new Date()) : null;

    await prisma.$transaction(async (tx) => {
      const toDelete = existingSiblings.filter((s) => !targetAudiences.includes(s.audience)).map((s) => s.id);
      if (toDelete.length) {
        await tx.announcementRead.deleteMany({ where: { announcementId: { in: toDelete } } });
        await tx.announcement.deleteMany({ where: { id: { in: toDelete } } });
      }

      for (const aud of targetAudiences) {
        const existingForAud = existingSiblings.find((s) => s.audience === aud);
        if (existingForAud) {
          await tx.announcement.update({
            where: { id: existingForAud.id },
            data: {
              title: nextTitle,
              body: nextBody,
              priority: nextPriority,
              pinned: nextPinned,
              status: nextStatus,
              publishAt: nextPublishAt,
            },
          });
        } else {
          await tx.announcement.create({
            data: {
              schoolId: row.schoolId,
              title: nextTitle,
              body: nextBody,
              audience: aud,
              priority: nextPriority,
              pinned: nextPinned,
              status: nextStatus,
              publishAt: nextPublishAt,
              expiresAt: row.expiresAt,
              createdByUserId: req.authUser!.id,
            },
          });
        }
      }
    });
    res.json({ ok: true });
  } catch (error) {
    next(error);
  }
});

announcementsRouter.post("/superadmin/announcements/:id/publish", async (req, res, next) => {
  try {
    const parsed = idsSchema.safeParse(req.body);
    const targetIds = parsed.success && parsed.data?.ids?.length ? parsed.data.ids : [String(req.params.id)];
    await prisma.announcement.updateMany({
      where: { id: { in: targetIds } },
      data: { status: "PUBLISHED", publishAt: new Date() },
    });
    res.json({ ok: true });
  } catch (error) {
    next(error);
  }
});

announcementsRouter.post("/superadmin/announcements/:id/unpublish", async (req, res, next) => {
  try {
    const parsed = idsSchema.safeParse(req.body);
    const targetIds = parsed.success && parsed.data?.ids?.length ? parsed.data.ids : [String(req.params.id)];
    await prisma.announcement.updateMany({
      where: { id: { in: targetIds } },
      data: { status: "DRAFT", publishAt: null, pinned: false },
    });
    res.json({ ok: true });
  } catch (error) {
    next(error);
  }
});

announcementsRouter.post("/superadmin/announcements/:id/archive", async (req, res, next) => {
  try {
    const parsed = idsSchema.safeParse(req.body);
    const targetIds = parsed.success && parsed.data?.ids?.length ? parsed.data.ids : [String(req.params.id)];
    await prisma.announcement.updateMany({
      where: { id: { in: targetIds } },
      data: { status: "ARCHIVED", pinned: false },
    });
    res.json({ ok: true });
  } catch (error) {
    next(error);
  }
});

announcementsRouter.post("/superadmin/announcements/:id/pin", async (req, res, next) => {
  try {
    const pinned = z.object({ pinned: z.boolean(), ids: z.array(z.string().min(1)).optional() }).safeParse(req.body);
    if (!pinned.success) throw new HttpError(400, "Pinned value is required.");
    const targetIds = pinned.data.ids?.length ? pinned.data.ids : [String(req.params.id)];
    await prisma.announcement.updateMany({
      where: { id: { in: targetIds } },
      data: { pinned: pinned.data.pinned },
    });
    res.json({ ok: true });
  } catch (error) {
    next(error);
  }
});

announcementsRouter.delete("/superadmin/announcements/:id", async (req, res, next) => {
  try {
    const parsed = idsSchema.safeParse(req.body);
    const targetIds = parsed.success && parsed.data?.ids?.length ? parsed.data.ids : [String(req.params.id)];
    await prisma.announcementRead.deleteMany({ where: { announcementId: { in: targetIds } } });
    await prisma.announcement.deleteMany({ where: { id: { in: targetIds } } });
    res.json({ ok: true, id: req.params.id });
  } catch (error) {
    next(error);
  }
});

