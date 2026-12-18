import { Prisma } from "@prisma/client";
import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { HttpError } from "../middleware/error.js";

async function schoolOfDraftUser(userId: string) {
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

const draftSaveSchema = z.object({
  id: z.string().trim().min(1).optional(),
  title: z.string().trim().min(1).max(120).optional(),
  payload: z.record(z.string(), z.unknown()),
});

export const studentDraftsRouter = Router();
studentDraftsRouter.use("/student-drafts", requireAuth, requireRole("SCHOOL_ADMIN", "SUPER_ADMIN"));

studentDraftsRouter.get("/student-drafts", async (req, res, next) => {
  try {
    const school = await schoolOfDraftUser(req.authUser!.id);
    const isSuper = req.authUser!.role === "SUPER_ADMIN";
    const drafts = await prisma.studentRegistrationDraft.findMany({
      where: {
        organizationId: school.organizationId,
        schoolId: school.id,
        ...(isSuper ? {} : { createdByUserId: req.authUser!.id }),
      },
      orderBy: { updatedAt: "desc" },
      take: 25,
    });
    res.json({ drafts });
  } catch (error) {
    next(error);
  }
});

studentDraftsRouter.post("/student-drafts", async (req, res, next) => {
  try {
    const school = await schoolOfDraftUser(req.authUser!.id);
    const body = draftSaveSchema.safeParse(req.body);
    if (!body.success) throw new HttpError(400, "Invalid registration draft payload.");

    const serializedSize = Buffer.byteLength(JSON.stringify(body.data.payload), "utf8");
    if (serializedSize > 64 * 1024) {
      throw new HttpError(400, "Draft payload exceeds maximum allowed size.");
    }

    const firstName = typeof body.data.payload.firstName === "string" ? body.data.payload.firstName.trim() : "";
    const fatherName = typeof body.data.payload.fatherName === "string" ? body.data.payload.fatherName.trim() : "";
    const derivedTitle =
      body.data.title?.trim() ||
      [firstName, fatherName].filter(Boolean).join(" ") ||
      "Untitled Student Draft";

    const jsonPayload = body.data.payload as Prisma.InputJsonValue;

    if (body.data.id) {
      const existing = await prisma.studentRegistrationDraft.findFirst({
        where: {
          id: body.data.id,
          organizationId: school.organizationId,
          schoolId: school.id,
          ...(req.authUser!.role === "SUPER_ADMIN" ? {} : { createdByUserId: req.authUser!.id }),
        },
      });
      if (!existing) throw new HttpError(404, "Draft was not found.");
      const updated = await prisma.studentRegistrationDraft.update({
        where: { id: existing.id },
        data: { title: derivedTitle, payload: jsonPayload },
      });
      return res.json(updated);
    }

    const created = await prisma.studentRegistrationDraft.create({
      data: {
        organizationId: school.organizationId,
        schoolId: school.id,
        createdByUserId: req.authUser!.id,
        title: derivedTitle,
        payload: jsonPayload,
      },
    });
    res.status(201).json(created);
  } catch (error) {
    next(error);
  }
});

studentDraftsRouter.delete("/student-drafts/:id", async (req, res, next) => {
  try {
    const school = await schoolOfDraftUser(req.authUser!.id);
    const existing = await prisma.studentRegistrationDraft.findFirst({
      where: {
        id: String(req.params.id),
        organizationId: school.organizationId,
        schoolId: school.id,
        ...(req.authUser!.role === "SUPER_ADMIN" ? {} : { createdByUserId: req.authUser!.id }),
      },
    });
    if (!existing) throw new HttpError(404, "Draft was not found.");
    await prisma.studentRegistrationDraft.delete({ where: { id: existing.id } });
    res.json({ ok: true });
  } catch (error) {
    next(error);
  }
});
