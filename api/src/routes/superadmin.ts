import { Prisma } from "@prisma/client";
import { Router } from "express";
import { z } from "zod";
import multer from "multer";
import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { config } from "../config.js";
import { writeAudit } from "../lib/audit.js";
import { deleteSchoolAndRecords } from "../lib/deleteSchool.js";
import { prisma } from "../lib/prisma.js";
import { sessionKeyFrom, writeSession } from "../lib/sessionCookie.js";
import { newRefreshToken, signAccessToken } from "../lib/tokens.js";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { HttpError } from "../middleware/error.js";
import { issueSetPasswordLink } from "../lib/accountLink.js";
import { assertPhotoSize, detectImage, cloudinaryEnabled, uploadCloudinary } from "../lib/photos.js";
import { nextAdminPublicId } from "./employeeManagement.js";

const EDUCATION_NETWORK = "Ilays Academy";

async function ensureEducationNetwork() {
  const named = await prisma.organization.findFirst({ where: { name: EDUCATION_NETWORK } });
  if (named) return named;
  const demoOrg = await prisma.organization.findUnique({ where: { id: "org-demo" } });
  if (demoOrg) {
    return prisma.organization.update({
      where: { id: "org-demo" },
      data: { name: EDUCATION_NETWORK, isDemo: false },
    });
  }
  const existing = await prisma.organization.findMany({ orderBy: { createdAt: "asc" } });
  if (existing.length > 0) {
    return existing[0];
  }
  return prisma.organization.create({ data: { id: "org-demo", name: EDUCATION_NETWORK, isDemo: false } });
}

const cookieBase = {
  httpOnly: true,
  sameSite: "lax" as const,
  secure: config.cookieSecure,
  path: "/",
};

const schoolSchema = z.object({
  organizationId: z.string().min(1).optional(),
  organizationName: z.string().trim().min(2).max(120).optional(),
  name: z.string().trim().min(2).max(120),
  type: z.enum(["PRIMARY_ONLY", "SECONDARY_ONLY", "PRIMARY_AND_SECONDARY"]),
  address: z.string().trim().max(240).optional().or(z.literal("")),
  primaryColor: z.string().regex(/^#[0-9A-Fa-f]{6}$/).optional(),
  accentColor: z.string().regex(/^#[0-9A-Fa-f]{6}$/).optional(),
  iconKey: z.enum(["school", "book", "graduation", "building", "star"]).optional(),
  isDemo: z.boolean().optional(),
});

const adminSchema = z.object({
  firstName: z.string().trim().min(2).max(80),
  middleName: z.string().trim().min(2).max(80),
  lastName: z.string().trim().min(2).max(80),
  email: z.string().email(),
  phone: z.string().trim().min(5).max(30),
});

async function nextBranchPublicId(tx: Prisma.TransactionClient, orgId: string): Promise<string> {
  while (true) {
    const rows = await tx.$queryRaw<Array<{ value: number }>>`
      INSERT INTO "IdSequence" ("id", "value") VALUES (${`branch:${orgId}`}, 1)
      ON CONFLICT ("id") DO UPDATE SET "value" = "IdSequence"."value" + 1
      RETURNING "value"
    `;
    const seq = rows[0].value;
    const candidate = `BRAN-${String(seq).padStart(5, "0")}`;
    const exists = await tx.school.findUnique({ where: { publicId: candidate } });
    if (!exists) return candidate;
  }
}

async function availableSchoolCode(organizationId: string, name: string) {
  const words = name.toUpperCase().match(/[A-Z0-9]+/g) ?? [];
  const initials = words.map((word) => word[0]).join("");
  const compact = words.join("").slice(0, 10);
  const base = (initials.length >= 2 ? initials : compact || "SCH").slice(0, 12);
  let code = base;
  let suffix = 2;
  while (await prisma.school.findUnique({ where: { organizationId_code: { organizationId, code } } })) {
    code = `${base.slice(0, 16)}${suffix}`;
    suffix += 1;
  }
  return code;
}

export const superadminRouter = Router();

const adminPhotoUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
});

superadminRouter.post("/superadmin/upload-photo", requireAuth, requireRole("SUPER_ADMIN"), adminPhotoUpload.single("file"), async (req, res, next) => {
  try {
    if (!req.file?.buffer) throw new HttpError(400, "Please select an image file (JPEG, PNG, WebP).");
    assertPhotoSize(req.file.size);
    const detected = detectImage(req.file.buffer);
    if (!detected) throw new HttpError(400, "Photo must be JPEG, PNG, or WebP.");

    if (cloudinaryEnabled()) {
      const uploaded = await uploadCloudinary(req.file.buffer, "emp/admin-avatars");
      return res.json({ ok: true, photoUrl: uploaded.secure_url });
    }

    const hash = createHash("sha256").update(req.file.buffer).digest("hex").slice(0, 16);
    const folder = path.join(process.cwd(), "storage", "photos", "admins");
    await mkdir(folder, { recursive: true });
    const fileName = `admin-${Date.now()}-${hash}.${detected.extension}`;
    await writeFile(path.join(folder, fileName), req.file.buffer);

    res.json({ ok: true, photoUrl: `/api/v1/superadmin/photos/${fileName}` });
  } catch (error) {
    next(error);
  }
});

superadminRouter.get("/superadmin/photos/:fileName", async (req, res, next) => {
  try {
    const rawName = String(req.params.fileName || "").replace(/[^a-zA-Z0-9_.-]/g, "");
    if (!rawName) throw new HttpError(400, "Invalid file name.");
    const filePath = path.join(process.cwd(), "storage", "photos", "admins", rawName);
    const stream = createReadStream(filePath);
    stream.on("error", () => res.status(404).end());
    stream.pipe(res);
  } catch (error) {
    next(error);
  }
});

/** Enter/exit must work while acting as SCHOOL_ADMIN inside a school. */
superadminRouter.post("/superadmin/schools/:id/enter", requireAuth, async (req, res, next) => {
  try {
    const actor = await prisma.user.findUnique({ where: { id: req.authUser!.id } });
    if (!actor || actor.role !== "SUPER_ADMIN") {
      throw new HttpError(403, "Only Super Admin can enter a school.");
    }
    const school = await prisma.school.findUnique({ where: { id: String(req.params.id) } });
    if (!school) throw new HttpError(404, "School was not found.");
    if (!school.isActive) throw new HttpError(400, "Activate the school before entering it.");
    const updated = await prisma.user.update({
      where: { id: actor.id },
      data: { schoolId: school.id },
    });
    const accessToken = signAccessToken({
      sub: updated.id,
      role: "SCHOOL_ADMIN",
      schoolId: school.id,
    });
    const key = sessionKeyFrom(req);
    if (key) writeSession(res, key, accessToken);
    else res.cookie("emp_access", accessToken, { ...cookieBase, maxAge: 15 * 60 * 1000 });
    await writeAudit({
      schoolId: school.id,
      actorUserId: actor.id,
      action: "SCHOOL_ENTER",
      entityType: "School",
      entityId: school.id,
      summary: `Super Admin entered school ${school.name}`,
    });
    res.json({
      id: updated.id,
      email: updated.email,
      role: "SCHOOL_ADMIN",
      firstName: updated.firstName,
      lastName: updated.lastName,
      schoolId: school.id,
      actingFromSuperAdmin: true,
      school: { id: school.id, name: school.name, code: school.code, type: school.type },
    });
  } catch (error) {
    next(error);
  }
});

superadminRouter.post("/superadmin/exit-school", requireAuth, async (req, res, next) => {
  try {
    const actor = await prisma.user.findUnique({ where: { id: req.authUser!.id } });
    if (!actor || actor.role !== "SUPER_ADMIN") {
      throw new HttpError(403, "Only Super Admin can exit school view.");
    }
    const previousSchoolId = actor.schoolId;
    const updated = await prisma.user.update({
      where: { id: actor.id },
      data: { schoolId: null },
    });
    const accessToken = signAccessToken({
      sub: updated.id,
      role: "SUPER_ADMIN",
      schoolId: null,
    });
    const key = sessionKeyFrom(req);
    if (key) writeSession(res, key, accessToken);
    else res.cookie("emp_access", accessToken, { ...cookieBase, maxAge: 15 * 60 * 1000 });
    if (previousSchoolId) {
      await writeAudit({
        schoolId: previousSchoolId,
        actorUserId: actor.id,
        action: "SCHOOL_EXIT",
        entityType: "School",
        entityId: previousSchoolId,
        summary: "Super Admin left school view",
      });
    }
    res.json({
      id: updated.id,
      email: updated.email,
      role: "SUPER_ADMIN",
      firstName: updated.firstName,
      lastName: updated.lastName,
      schoolId: null,
      actingFromSuperAdmin: false,
      school: null,
    });
  } catch (error) {
    next(error);
  }
});

superadminRouter.use("/superadmin", requireAuth, requireRole("SUPER_ADMIN"));

superadminRouter.get("/superadmin/organizations", async (_req, res, next) => {
  try {
    await ensureEducationNetwork();
    const rows = await prisma.organization.findMany({
      orderBy: { name: "asc" },
      select: { id: true, name: true, isDemo: true, _count: { select: { schools: true } } },
    });
    res.json(rows.map((row) => ({
      id: row.id,
      name: row.name,
      isDemo: row.isDemo,
      schools: row._count.schools,
    })));
  } catch (error) {
    next(error);
  }
});

superadminRouter.post("/superadmin/organizations", async (req, res, next) => {
  try {
    const body = z.object({ name: z.string().trim().min(2).max(120), isDemo: z.boolean().optional() }).safeParse(req.body);
    if (!body.success) throw new HttpError(400, "Organization name is required.");
    const created = await prisma.organization.create({
      data: { name: body.data.name, isDemo: body.data.isDemo ?? false },
    });
    await writeAudit({
      actorUserId: req.authUser!.id,
      action: "ORG_CREATE",
      entityType: "Organization",
      entityId: created.id,
      summary: `Created organization ${created.name}`,
    });
    res.status(201).json(created);
  } catch (error) {
    next(error);
  }
});

// GET PRIMARY ILAYS ACADEMY ORGANIZATION DETAILS WITH PRESENTATION
superadminRouter.get("/superadmin/organization", async (_req, res, next) => {
  try {
    const org = await ensureEducationNetwork();
    const fullOrg = await prisma.organization.findUnique({
      where: { id: org.id },
      include: {
        _count: {
          select: {
            schools: true,
            students: true,
            employees: true,
            schoolAdmins: true,
          },
        },
      },
    });
    res.json(fullOrg);
  } catch (error) {
    next(error);
  }
});

// UPDATE ILAYS ACADEMY ORGANIZATION OVERVIEW, RICH DESCRIPTION & PRESENTATION
superadminRouter.patch("/superadmin/organization", async (req, res, next) => {
  try {
    const org = await ensureEducationNetwork();
    const schema = z.object({
      name: z.string().trim().min(2).max(120).optional(),
      motto: z.string().trim().max(255).optional().nullable(),
      description: z.string().trim().optional().nullable(),
      foundedYear: z.number().int().min(1900).max(2100).optional().nullable(),
      descriptionFont: z.enum(["sans", "serif", "mono"]).optional(),
      descriptionColor: z.enum(["blue", "indigo", "emerald", "slate"]).optional(),
    });
    const body = schema.safeParse(req.body);
    if (!body.success) throw new HttpError(400, "Valid organization details are required.");

    const updated = await prisma.organization.update({
      where: { id: org.id },
      data: {
        ...(body.data.name ? { name: body.data.name } : {}),
        ...(body.data.motto !== undefined ? { motto: body.data.motto } : {}),
        ...(body.data.description !== undefined ? { description: body.data.description } : {}),
        ...(body.data.foundedYear !== undefined ? { foundedYear: body.data.foundedYear } : {}),
        ...(body.data.descriptionFont ? { descriptionFont: body.data.descriptionFont } : {}),
        ...(body.data.descriptionColor ? { descriptionColor: body.data.descriptionColor } : {}),
      },
    });

    await writeAudit({
      actorUserId: req.authUser!.id,
      action: "ORG_UPDATE",
      entityType: "Organization",
      entityId: updated.id,
      summary: `Updated Ilays Academy organization overview, description, and presentation theme`,
    });

    res.json(updated);
  } catch (error) {
    next(error);
  }
});

superadminRouter.get("/superadmin/schools", async (req, res, next) => {
  try {
    const q = String(req.query.q || "").trim().toLowerCase();
    const status = String(req.query.status || "").toLowerCase();

    const schools = await prisma.school.findMany({
      orderBy: { createdAt: "asc" },
      include: {
        createdBy: {
          select: { id: true, firstName: true, lastName: true, email: true },
        },
        adminSchools: {
          where: { status: "ACTIVE" },
          include: {
            admin: {
              include: {
                user: {
                  select: { id: true, firstName: true, lastName: true, email: true, phone: true, photoUrl: true, status: true },
                },
              },
            },
          },
        },
        _count: {
          select: {
            enrollments: { where: { status: "ACTIVE" } },
            teacherSchools: { where: { status: "ACTIVE" } },
            staffEmployments: { where: { status: "ACTIVE" } },
            accountantSchools: { where: { status: "ACTIVE" } },
            academicYears: true,
          },
        },
      },
    });

    const mapped = schools.map((school) => {
      const activeAdminSchool = school.adminSchools[0] || null;
      return {
        id: school.id,
        publicId: school.publicId,
        name: school.name,
        code: school.code,
        type: school.type,
        address: school.address,
        contactPhone: school.contactPhone,
        contactEmail: school.contactEmail,
        description: school.description,
        isActive: school.isActive,
        createdAt: school.createdAt,
        createdBy: school.createdBy,
        currentAdmin: activeAdminSchool
          ? {
              id: activeAdminSchool.admin.id,
              publicId: activeAdminSchool.admin.publicId,
              userId: activeAdminSchool.admin.user.id,
              name: `${activeAdminSchool.admin.user.firstName} ${activeAdminSchool.admin.user.lastName}`,
              firstName: activeAdminSchool.admin.user.firstName,
              lastName: activeAdminSchool.admin.user.lastName,
              email: activeAdminSchool.admin.user.email,
              phone: activeAdminSchool.admin.user.phone,
              photoUrl: activeAdminSchool.admin.user.photoUrl,
              assignedAt: activeAdminSchool.assignedAt,
              status: activeAdminSchool.status,
            }
          : null,
        stats: {
          students: school._count.enrollments,
          teachers: school._count.teacherSchools,
          staff: school._count.staffEmployments,
          accountants: school._count.accountantSchools,
          academicYears: school._count.academicYears,
        },
      };
    });

    const filtered = mapped.filter((b) => {
      if (status === "active" && !b.isActive) return false;
      if (status === "inactive" && b.isActive) return false;
      if (status === "with_admin" && !b.currentAdmin) return false;
      if (status === "unassigned_admin" && b.currentAdmin) return false;
      if (q) {
        const text = `${b.name} ${b.publicId || ""} ${b.code} ${b.address || ""} ${b.currentAdmin?.name || ""} ${b.currentAdmin?.publicId || ""}`.toLowerCase();
        return text.includes(q);
      }
      return true;
    });

    res.json(filtered);
  } catch (error) {
    next(error);
  }
});

superadminRouter.get("/superadmin/schools/:id", async (req, res, next) => {
  try {
    const school = await prisma.school.findUnique({
      where: { id: String(req.params.id) },
      include: {
        createdBy: {
          select: { id: true, firstName: true, lastName: true, email: true },
        },
        adminSchools: {
          orderBy: { assignedAt: "desc" },
          include: {
            admin: {
              include: {
                user: {
                  select: { id: true, firstName: true, lastName: true, email: true, phone: true, photoUrl: true, status: true },
                },
              },
            },
            assignedBy: {
              select: { id: true, firstName: true, lastName: true, email: true },
            },
            deactivatedBy: {
              select: { id: true, firstName: true, lastName: true, email: true },
            },
          },
        },
        _count: {
          select: {
            enrollments: { where: { status: "ACTIVE" } },
            teacherSchools: { where: { status: "ACTIVE" } },
            staffEmployments: { where: { status: "ACTIVE" } },
            accountantSchools: { where: { status: "ACTIVE" } },
            academicYears: true,
          },
        },
      },
    });

    if (!school) throw new HttpError(404, "Branch was not found.");

    const activeAdminSchool = school.adminSchools.find((a) => a.status === "ACTIVE") || null;
    const history = school.adminSchools.map((a) => ({
      id: a.id,
      adminId: a.admin.id,
      adminPublicId: a.admin.publicId,
      adminName: `${a.admin.user.firstName} ${a.admin.user.lastName}`,
      adminEmail: a.admin.user.email,
      adminPhone: a.admin.user.phone,
      adminPhotoUrl: a.admin.user.photoUrl,
      status: a.status,
      assignedAt: a.assignedAt,
      assignedBy: a.assignedBy ? `${a.assignedBy.firstName} ${a.assignedBy.lastName}` : null,
      deactivatedAt: a.deactivatedAt,
      deactivatedBy: a.deactivatedBy ? `${a.deactivatedBy.firstName} ${a.deactivatedBy.lastName}` : null,
      deactivationReason: a.deactivationReason,
    }));

    res.json({
      id: school.id,
      publicId: school.publicId,
      name: school.name,
      code: school.code,
      type: school.type,
      address: school.address,
      contactPhone: school.contactPhone,
      contactEmail: school.contactEmail,
      description: school.description,
      isActive: school.isActive,
      primaryColor: school.primaryColor,
      accentColor: school.accentColor,
      iconKey: school.iconKey,
      createdAt: school.createdAt,
      updatedAt: school.updatedAt,
      createdBy: school.createdBy,
      currentAdmin: activeAdminSchool
        ? {
            id: activeAdminSchool.admin.id,
            publicId: activeAdminSchool.admin.publicId,
            userId: activeAdminSchool.admin.user.id,
            name: `${activeAdminSchool.admin.user.firstName} ${activeAdminSchool.admin.user.lastName}`,
            firstName: activeAdminSchool.admin.user.firstName,
            lastName: activeAdminSchool.admin.user.lastName,
            email: activeAdminSchool.admin.user.email,
            phone: activeAdminSchool.admin.user.phone,
            photoUrl: activeAdminSchool.admin.user.photoUrl,
            assignedAt: activeAdminSchool.assignedAt,
            status: activeAdminSchool.status,
          }
        : null,
      adminHistory: history,
      stats: {
        students: school._count.enrollments,
        teachers: school._count.teacherSchools,
        staff: school._count.staffEmployments,
        accountants: school._count.accountantSchools,
        academicYears: school._count.academicYears,
      },
    });
  } catch (error) {
    next(error);
  }
});

const branchCreateSchema = z.object({
  name: z.string().trim().min(2).max(120),
  type: z.enum(["PRIMARY_ONLY", "SECONDARY_ONLY", "PRIMARY_AND_SECONDARY"]).default("PRIMARY_AND_SECONDARY"),
  address: z.string().trim().max(240).optional().or(z.literal("")),
  contactPhone: z.string().trim().max(40).optional().or(z.literal("")),
  contactEmail: z.string().trim().email().max(160).optional().or(z.literal("")),
  description: z.string().trim().max(1000).optional().or(z.literal("")),
  adminId: z.string().optional().nullable(),
  primaryColor: z.string().regex(/^#[0-9A-Fa-f]{6}$/).optional(),
  accentColor: z.string().regex(/^#[0-9A-Fa-f]{6}$/).optional(),
  iconKey: z.enum(["school", "book", "graduation", "building", "star"]).optional(),
  isDemo: z.boolean().optional(),
});

superadminRouter.post("/superadmin/schools", async (req, res, next) => {
  try {
    const body = branchCreateSchema.safeParse(req.body);
    if (!body.success) throw new HttpError(400, "Branch name is required.");
    const network = await ensureEducationNetwork();
    const organizationId = network.id;
    const code = await availableSchoolCode(organizationId, body.data.name);

    let setPasswordPath: string | null = null;

    const school = await prisma.$transaction(async (tx) => {
      const publicId = await nextBranchPublicId(tx, organizationId);

      const created = await tx.school.create({
        data: {
          organizationId,
          publicId,
          name: body.data.name,
          code,
          type: body.data.type || "PRIMARY_AND_SECONDARY",
          address: body.data.address?.trim() || null,
          contactPhone: body.data.contactPhone?.trim() || null,
          contactEmail: body.data.contactEmail?.trim() || null,
          description: body.data.description?.trim() || null,
          createdById: req.authUser!.id,
          primaryColor: body.data.primaryColor ?? "#4f46e5",
          accentColor: body.data.accentColor ?? "#10b981",
          iconKey: body.data.iconKey ?? "school",
          isDemo: body.data.isDemo ?? false,
        },
      });

      // If an Admin was selected (not skipped)
      if (body.data.adminId) {
        const admin = await tx.schoolAdmin.findUnique({
          where: { id: body.data.adminId },
          include: { user: true, branches: { where: { status: "ACTIVE" } } },
        });
        if (!admin) throw new HttpError(404, "Selected School Admin was not found.");
        if (admin.branches.length > 0) {
          throw new HttpError(400, `Admin ${admin.publicId} is already actively assigned to another branch.`);
        }

        await tx.adminSchool.create({
          data: {
            adminId: admin.id,
            schoolId: created.id,
            status: "ACTIVE",
            assignedAt: new Date(),
            assignedByUserId: req.authUser!.id,
          },
        });

        await tx.user.update({
          where: { id: admin.userId },
          data: { schoolId: created.id },
        });
      }

      return created;
    });

    if (body.data.adminId) {
      const admin = await prisma.schoolAdmin.findUnique({ where: { id: body.data.adminId } });
      if (admin) {
        setPasswordPath = await issueSetPasswordLink(admin.userId);
      }
    }

    await writeAudit({
      schoolId: school.id,
      actorUserId: req.authUser!.id,
      action: "BRANCH_CREATE",
      entityType: "School",
      entityId: school.id,
      summary: `Created branch ${school.name} (${school.publicId})`,
    });

    res.status(201).json({ ...school, setPasswordPath });
  } catch (error) {
    next(error);
  }
});

superadminRouter.post("/superadmin/schools/:id/toggle", async (req, res, next) => {
  try {
    const school = await prisma.school.findUnique({ where: { id: String(req.params.id) } });
    if (!school) throw new HttpError(404, "Branch was not found.");
    const updated = await prisma.school.update({
      where: { id: school.id },
      data: { isActive: !school.isActive },
    });
    await writeAudit({
      schoolId: school.id,
      actorUserId: req.authUser!.id,
      action: updated.isActive ? "SCHOOL_ACTIVATE" : "SCHOOL_DEACTIVATE",
      entityType: "School",
      entityId: school.id,
      summary: `${updated.isActive ? "Activated" : "Deactivated"} branch ${school.name}`,
    });
    res.json({ id: updated.id, isActive: updated.isActive });
  } catch (error) {
    next(error);
  }
});

superadminRouter.delete("/superadmin/schools/:id", async (req, res, next) => {
  try {
    const school = await prisma.school.findUnique({ where: { id: String(req.params.id) } });
    if (!school) throw new HttpError(404, "Branch was not found.");
    if (school.isActive) throw new HttpError(400, "Deactivate the branch before deleting it.");
    await deleteSchoolAndRecords(school.id);
    await writeAudit({
      actorUserId: req.authUser!.id,
      action: "SCHOOL_DELETE",
      entityType: "School",
      entityId: school.id,
      summary: `Deleted branch ${school.name} and its records`,
    });
    res.json({ ok: true });
  } catch (error) {
    next(error);
  }
});

superadminRouter.patch("/superadmin/schools/:id", async (req, res, next) => {
  try {
    const body = z.object({
      name: z.string().trim().min(2).max(120),
      address: z.string().trim().max(240).optional().or(z.literal("")),
      contactPhone: z.string().trim().max(40).optional().or(z.literal("")),
      contactEmail: z.string().trim().email().max(160).optional().or(z.literal("")),
      description: z.string().trim().max(1000).optional().or(z.literal("")),
      type: z.enum(["PRIMARY_ONLY", "SECONDARY_ONLY", "PRIMARY_AND_SECONDARY"]),
    }).safeParse(req.body);
    if (!body.success) throw new HttpError(400, "Valid branch name, level, and contact details are required.");
    const school = await prisma.school.findUnique({ where: { id: String(req.params.id) } });
    if (!school) throw new HttpError(404, "Branch was not found.");
    const updated = await prisma.school.update({
      where: { id: school.id },
      data: {
        name: body.data.name,
        address: body.data.address?.trim() || null,
        contactPhone: body.data.contactPhone?.trim() || null,
        contactEmail: body.data.contactEmail?.trim() || null,
        description: body.data.description?.trim() || null,
        type: body.data.type,
      },
    });
    await writeAudit({
      schoolId: school.id,
      actorUserId: req.authUser!.id,
      action: "BRANCH_UPDATE",
      entityType: "School",
      entityId: school.id,
      summary: `Updated branch ${updated.name} (${updated.publicId || updated.code})`,
    });
    res.json(updated);
  } catch (error) {
    next(error);
  }
});

// Assign Admin to Branch (Strict 1:1 validation)
superadminRouter.post("/superadmin/schools/:id/assign-admin", async (req, res, next) => {
  try {
    const schoolId = String(req.params.id);
    const body = z.object({ adminId: z.string().min(1) }).safeParse(req.body);
    if (!body.success) throw new HttpError(400, "Admin ID is required.");

    const result = await prisma.$transaction(async (tx) => {
      const school = await tx.school.findUnique({ where: { id: schoolId } });
      if (!school) throw new HttpError(404, "Branch not found.");

      const existingActive = await tx.adminSchool.findFirst({
        where: { schoolId, status: "ACTIVE" },
        include: { admin: { include: { user: true } } },
      });
      if (existingActive) {
        throw new HttpError(400, `Branch already has an active School Admin (${existingActive.admin.publicId}). Please remove or replace them first.`);
      }

      const admin = await tx.schoolAdmin.findUnique({
        where: { id: body.data.adminId },
        include: { user: true, branches: { where: { status: "ACTIVE" } } },
      });
      if (!admin) throw new HttpError(404, "School Admin not found.");
      if (admin.branches.length > 0) {
        throw new HttpError(400, `Admin ${admin.publicId} is already actively assigned to another branch. One Admin can manage only ONE branch at a time.`);
      }

      const assignment = await tx.adminSchool.create({
        data: {
          adminId: admin.id,
          schoolId: school.id,
          status: "ACTIVE",
          assignedAt: new Date(),
          assignedByUserId: req.authUser!.id,
        },
      });

      await tx.user.update({
        where: { id: admin.userId },
        data: { schoolId: school.id },
      });

      return { admin, assignment, school };
    });

    const setPasswordPath = await issueSetPasswordLink(result.admin.userId);

    await writeAudit({
      schoolId: result.school.id,
      actorUserId: req.authUser!.id,
      action: "BRANCH_ADMIN_ASSIGN",
      entityType: "SchoolAdmin",
      entityId: result.admin.id,
      summary: `Assigned School Admin ${result.admin.publicId} to branch ${result.school.name} (${result.school.publicId})`,
    });

    res.json({
      ok: true,
      assignment: result.assignment,
      setPasswordPath,
      admin: {
        id: result.admin.id,
        publicId: result.admin.publicId,
        name: `${result.admin.user.firstName} ${result.admin.user.lastName}`,
        email: result.admin.user.email,
      },
    });
  } catch (error) {
    next(error);
  }
});

// Remove Admin from Branch
superadminRouter.post("/superadmin/schools/:id/remove-admin", async (req, res, next) => {
  try {
    const schoolId = String(req.params.id);
    const body = z.object({
      adminId: z.string().min(1),
      reason: z.string().trim().min(3).max(500),
    }).safeParse(req.body);
    if (!body.success) throw new HttpError(400, "Admin ID and a valid reason are required.");

    const result = await prisma.$transaction(async (tx) => {
      const school = await tx.school.findUnique({ where: { id: schoolId } });
      if (!school) throw new HttpError(404, "Branch not found.");

      const activeAssignment = await tx.adminSchool.findFirst({
        where: { schoolId, adminId: body.data.adminId, status: "ACTIVE" },
        include: { admin: { include: { user: true } } },
      });
      if (!activeAssignment) {
        throw new HttpError(404, "No active assignment found for this Admin at this Branch.");
      }

      await tx.adminSchool.update({
        where: { id: activeAssignment.id },
        data: {
          status: "INACTIVE",
          deactivatedAt: new Date(),
          deactivatedByUserId: req.authUser!.id,
          deactivationReason: body.data.reason,
        },
      });

      await tx.user.update({
        where: { id: activeAssignment.admin.userId },
        data: { schoolId: null },
      });

      return { activeAssignment, school };
    });

    await writeAudit({
      schoolId: result.school.id,
      actorUserId: req.authUser!.id,
      action: "BRANCH_ADMIN_REMOVE",
      entityType: "SchoolAdmin",
      entityId: body.data.adminId,
      summary: `Removed School Admin ${result.activeAssignment.admin.publicId} from branch ${result.school.name}: ${body.data.reason}`,
    });

    res.json({ ok: true });
  } catch (error) {
    next(error);
  }
});

// Replace Admin at Branch
superadminRouter.post("/superadmin/schools/:id/replace-admin", async (req, res, next) => {
  try {
    const schoolId = String(req.params.id);
    const body = z.object({
      formerAdminId: z.string().min(1),
      reason: z.string().trim().min(3),
      newAdminId: z.string().min(1),
    }).safeParse(req.body);
    if (!body.success) throw new HttpError(400, "Former Admin ID, reason, and New Admin ID are required.");

    const result = await prisma.$transaction(async (tx) => {
      const school = await tx.school.findUnique({ where: { id: schoolId } });
      if (!school) throw new HttpError(404, "Branch not found.");

      const formerAssignment = await tx.adminSchool.findFirst({
        where: { schoolId, adminId: body.data.formerAdminId, status: "ACTIVE" },
        include: { admin: { include: { user: true } } },
      });
      if (formerAssignment) {
        await tx.adminSchool.update({
          where: { id: formerAssignment.id },
          data: {
            status: "INACTIVE",
            deactivatedAt: new Date(),
            deactivatedByUserId: req.authUser!.id,
            deactivationReason: body.data.reason,
          },
        });
        await tx.user.update({
          where: { id: formerAssignment.admin.userId },
          data: { schoolId: null },
        });
      }

      const newAdmin = await tx.schoolAdmin.findUnique({
        where: { id: body.data.newAdminId },
        include: { user: true, branches: { where: { status: "ACTIVE" } } },
      });
      if (!newAdmin) throw new HttpError(404, "New Admin not found.");
      if (newAdmin.branches.length > 0) {
        throw new HttpError(400, `Admin ${newAdmin.publicId} is already actively assigned to another branch.`);
      }

      const newAssignment = await tx.adminSchool.create({
        data: {
          adminId: newAdmin.id,
          schoolId: school.id,
          status: "ACTIVE",
          assignedAt: new Date(),
          assignedByUserId: req.authUser!.id,
        },
      });

      await tx.user.update({
        where: { id: newAdmin.userId },
        data: { schoolId: school.id },
      });

      return { school, formerAdmin: formerAssignment?.admin, newAdmin, newAssignment };
    });

    const setPasswordPath = await issueSetPasswordLink(result.newAdmin.userId);

    await writeAudit({
      schoolId: result.school.id,
      actorUserId: req.authUser!.id,
      action: "BRANCH_ADMIN_REPLACE",
      entityType: "SchoolAdmin",
      entityId: result.newAdmin.id,
      summary: `Replaced Admin ${result.formerAdmin?.publicId || "former"} with Admin ${result.newAdmin.publicId} at branch ${result.school.name}: ${body.data.reason}`,
    });

    res.json({
      ok: true,
      setPasswordPath,
      newAdmin: {
        id: result.newAdmin.id,
        publicId: result.newAdmin.publicId,
        name: `${result.newAdmin.user.firstName} ${result.newAdmin.user.lastName}`,
        email: result.newAdmin.user.email,
      },
    });
  } catch (error) {
    next(error);
  }
});

superadminRouter.patch("/superadmin/schools/:id/admins/:userId", async (req, res, next) => {
  try {
    const body = adminSchema.safeParse(req.body);
    if (!body.success) throw new HttpError(400, "The admin's three names, phone number, and email are required.");
    const school = await prisma.school.findUnique({ where: { id: String(req.params.id) } });
    if (!school) throw new HttpError(404, "School was not found.");
    const paramId = String(req.params.userId);
    const admin = await prisma.user.findFirst({
      where: {
        schoolId: school.id,
        role: "SCHOOL_ADMIN",
        OR: [{ id: paramId }, { schoolAdmin: { id: paramId } }],
      },
    });
    if (!admin) throw new HttpError(404, "School admin was not found.");
    const email = body.data.email.toLowerCase();
    const taken = await prisma.user.findUnique({ where: { email } });
    if (taken && taken.id !== admin.id) throw new HttpError(409, "This email is already used by another account.");
    const updated = await prisma.user.update({
      where: { id: admin.id },
      data: {
        firstName: body.data.firstName,
        lastName: `${body.data.middleName} ${body.data.lastName}`,
        email,
        phone: body.data.phone,
      },
    });
    await writeAudit({
      schoolId: school.id,
      actorUserId: req.authUser!.id,
      action: "SCHOOL_ADMIN_UPDATE",
      entityType: "User",
      entityId: updated.id,
      summary: `Updated school admin ${updated.email} for ${school.name}`,
    });
    res.json({ id: updated.id, email: updated.email, firstName: updated.firstName, lastName: updated.lastName });
  } catch (error) {
    next(error);
  }
});

superadminRouter.post("/superadmin/schools/:id/admins", async (req, res, next) => {
  try {
    const body = adminSchema.safeParse(req.body);
    if (!body.success) throw new HttpError(400, "The admin's three names, phone number, and email are required.");
    const school = await prisma.school.findUnique({ where: { id: String(req.params.id) } });
    if (!school) throw new HttpError(404, "School was not found.");
    const email = body.data.email.toLowerCase();
    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) throw new HttpError(409, "This email is already used by another account.");
    const user = await prisma.$transaction(async (tx) => {
      const activeBranchAdmin = await tx.adminSchool.findFirst({
        where: { schoolId: school.id, status: "ACTIVE" },
      });
      if (activeBranchAdmin) {
        throw new HttpError(400, "This branch already has an active School Admin.");
      }

      const publicId = await nextAdminPublicId(tx, school.organizationId);
      const emp = await tx.employee.create({
        data: {
          organizationId: school.organizationId,
          firstName: body.data.firstName,
          middleName: body.data.middleName || null,
          lastName: body.data.lastName,
          phone: body.data.phone,
          email,
          status: "ACTIVE",
        },
      });
      const created = await tx.user.create({
        data: {
          email,
          role: "SCHOOL_ADMIN",
          status: "INVITED",
          firstName: body.data.firstName,
          lastName: `${body.data.middleName} ${body.data.lastName}`.trim(),
          phone: body.data.phone,
          schoolId: school.id,
          isDemo: false,
        },
      });
      const schoolAdmin = await tx.schoolAdmin.create({
        data: {
          publicId,
          userId: created.id,
          organizationId: school.organizationId,
          employeeId: emp.id,
          status: "ACTIVE",
          joinedAt: new Date(),
        },
      });
      await tx.adminSchool.create({
        data: {
          adminId: schoolAdmin.id,
          schoolId: school.id,
          status: "ACTIVE",
          assignedAt: new Date(),
          assignedByUserId: req.authUser!.id,
        },
      });
      return created;
    });
    const setPasswordPath = await issueSetPasswordLink(user.id);
    await writeAudit({
      schoolId: school.id,
      actorUserId: req.authUser!.id,
      action: "SCHOOL_ADMIN_INVITE",
      entityType: "User",
      entityId: user.id,
      summary: `Invited school admin ${email} for ${school.name}`,
    });
    res.status(201).json({
      id: user.id,
      email: user.email,
      setPasswordPath,
    });
  } catch (error) {
    next(error);
  }
});

// SUPER ADMIN: GLOBAL IDENTITY REGISTRY GOVERNANCE
superadminRouter.get("/superadmin/registry/:type", async (req, res, next) => {
  try {
    const type = req.params.type;
    const q = String(req.query.q || "").trim();
    const statusFilter = String(req.query.status || "").toUpperCase();

    if (type === "teachers") {
      const teachers = await prisma.teacher.findMany({
        where: {
          ...(statusFilter === "ACTIVE"
            ? { isActive: true, user: { status: "ACTIVE" } }
            : statusFilter === "INACTIVE"
            ? { OR: [{ isActive: false }, { user: { status: "DISABLED" } }] }
            : {}),
          ...(q
            ? {
                OR: [
                  { user: { firstName: { contains: q, mode: "insensitive" } } },
                  { user: { lastName: { contains: q, mode: "insensitive" } } },
                  { user: { email: { contains: q, mode: "insensitive" } } },
                  { user: { phone: { contains: q, mode: "insensitive" } } },
                  { phone: { contains: q, mode: "insensitive" } },
                  { publicId: { contains: q, mode: "insensitive" } },
                ],
              }
            : {}),
        },
        include: {
          user: true,
          schools: {
            include: { school: { select: { id: true, name: true } } },
          },
        },
        orderBy: { createdAt: "desc" },
        take: 100,
      });

      res.json(
        teachers.map((t) => {
          const isGloballyActive = t.isActive && t.user.status === "ACTIVE";
          return {
            id: t.id,
            publicId: t.publicId,
            firstName: t.user.firstName,
            lastName: t.user.lastName,
            name: `${t.user.firstName} ${t.user.lastName}`,
            email: t.user.email,
            phone: t.phone || t.user.phone || null,
            nationalId: t.nationalId || null,
            qualification: t.qualification || null,
            photoUrl: t.user.photoUrl || null,
            designation: "Teacher",
            globalStatus: isGloballyActive ? "ACTIVE" : "INACTIVE",
            userStatus: t.user.status,
            schools: (t.schools || []).map((ts) => ({
              schoolId: ts.school?.id || "",
              schoolName: ts.school?.name || "School Branch",
              relationshipStatus: ts.status || "ACTIVE",
              joinedAt: ts.joinedAt,
            })),
            createdAt: t.createdAt,
          };
        }),
      );
      return;
    }

    if (type === "staff") {
      const staffList = await prisma.staffMember.findMany({
        where: {
          ...(statusFilter === "ACTIVE"
            ? { isActive: true }
            : statusFilter === "INACTIVE"
            ? { isActive: false }
            : {}),
          ...(q
            ? {
                OR: [
                  { firstName: { contains: q, mode: "insensitive" } },
                  { lastName: { contains: q, mode: "insensitive" } },
                  { email: { contains: q, mode: "insensitive" } },
                  { phone: { contains: q, mode: "insensitive" } },
                  { publicId: { contains: q, mode: "insensitive" } },
                ],
              }
            : {}),
        },
        include: {
          user: true,
          employments: {
            include: {
              school: { select: { id: true, name: true } },
              position: { include: { category: true } },
            },
          },
        },
        orderBy: { createdAt: "desc" },
        take: 100,
      });

      res.json(
        staffList.map((s) => {
          const isGloballyActive = s.isActive;
          const primaryEmployment = s.employments[0];
          return {
            id: s.id,
            publicId: s.publicId,
            firstName: s.firstName || s.user?.firstName || "",
            lastName: s.lastName || s.user?.lastName || "",
            name: `${s.firstName || s.user?.firstName || ""} ${s.lastName || s.user?.lastName || ""}`.trim(),
            email: s.email || s.user?.email || null,
            phone: s.phone || s.user?.phone || null,
            photoUrl: s.photoUrl || s.user?.photoUrl || null,
            designation: primaryEmployment?.position?.name || primaryEmployment?.designation || s.designation || null,
            category: primaryEmployment?.position?.category?.name || null,
            globalStatus: isGloballyActive ? "ACTIVE" : "INACTIVE",
            userStatus: s.user?.status ?? "NO_LOGIN",
            schools: (s.employments || []).map((emp) => ({
              schoolId: emp.school?.id || "",
              schoolName: emp.school?.name || "School Branch",
              position: emp.position?.name || emp.designation,
              relationshipStatus: emp.status || "ACTIVE",
              joinedAt: emp.joinedAt,
            })),
            employments: (s.employments || []).map((emp) => ({
              schoolId: emp.school?.id || "",
              schoolName: emp.school?.name || "School Branch",
              position: emp.position?.name || emp.designation,
              relationshipStatus: emp.status || "ACTIVE",
              joinedAt: emp.joinedAt,
            })),
            createdAt: s.createdAt,
          };
        }),
      );
      return;
    }

    if (type === "guardians" || type === "parents") {
      const guardians = await prisma.guardian.findMany({
        where: {
          ...(statusFilter === "ACTIVE"
            ? { status: "ACTIVE" }
            : statusFilter === "INACTIVE"
            ? { status: "ARCHIVED" }
            : {}),
          ...(q
            ? {
                OR: [
                  { firstName: { contains: q, mode: "insensitive" } },
                  { lastName: { contains: q, mode: "insensitive" } },
                  { phone: { contains: q, mode: "insensitive" } },
                  { email: { contains: q, mode: "insensitive" } },
                  { nationalId: { contains: q, mode: "insensitive" } },
                  { publicId: { contains: q, mode: "insensitive" } },
                ],
              }
            : {}),
        },
        include: {
          user: true,
          schools: {
            include: { school: { select: { id: true, name: true } } },
          },
          students: {
            include: {
              student: {
                select: {
                  id: true,
                  firstName: true,
                  fatherName: true,
                  enrollments: {
                    select: { school: { select: { id: true, name: true } } },
                    take: 1,
                  },
                },
              },
            },
          },
        },
        orderBy: { createdAt: "desc" },
        take: 100,
      });

      res.json(
        guardians.map((g) => {
          const schoolsMap = new Map<string, { schoolId: string; schoolName: string; status: string }>();
          g.schools.forEach((gs) => {
            schoolsMap.set(gs.school.id, { schoolId: gs.school.id, schoolName: gs.school.name, status: gs.status });
          });
          g.students.forEach((st) => {
            const sc = st.student.enrollments[0]?.school;
            if (sc && !schoolsMap.has(sc.id)) {
              schoolsMap.set(sc.id, { schoolId: sc.id, schoolName: sc.name, status: "ACTIVE" });
            }
          });

          return {
            id: g.id,
            publicId: g.publicId,
            firstName: g.firstName,
            lastName: g.lastName,
            name: `${g.firstName} ${g.lastName}`,
            email: g.email || g.user?.email || null,
            phone: g.phone || null,
            nationalId: g.nationalId || null,
            globalStatus: g.status === "ACTIVE" ? "ACTIVE" : "INACTIVE",
            userStatus: g.user?.status ?? "NO_LOGIN",
            schools: Array.from(schoolsMap.values()),
            childrenCount: g.students.length,
            createdAt: g.createdAt,
          };
        }),
      );
      return;
    }

    throw new HttpError(400, "Invalid registry type. Choose teachers, staff, or parents.");
  } catch (error) {
    next(error);
  }
});

// SUPER ADMIN: TOGGLE GLOBAL STATUS (DEACTIVATE / REACTIVATE)
superadminRouter.post("/superadmin/registry/:type/:id/toggle", async (req, res, next) => {
  try {
    const { type, id } = req.params;
    const reason = String(req.body?.reason || "Global status changed by Super Admin");

    if (type === "teachers") {
      const teacher = await prisma.teacher.findUnique({ where: { id }, include: { user: true } });
      if (!teacher) throw new HttpError(404, "Teacher not found.");

      const isGloballyActive = teacher.isActive && teacher.user.status !== "DISABLED";
      const nextActive = !isGloballyActive;
      const nextUserStatus = nextActive ? "ACTIVE" : "DISABLED";

      await prisma.$transaction(async (tx) => {
        await tx.teacher.update({
          where: { id },
          data: { isActive: nextActive },
        });
        await tx.user.update({
          where: { id: teacher.userId },
          data: { status: nextUserStatus },
        });
        if (!nextActive) {
          await tx.teacherSchool.updateMany({
            where: { teacherId: id },
            data: { status: "INACTIVE", deactivatedAt: new Date(), deactivationReason: reason },
          });
        }
      });

      await writeAudit({
        schoolId: "ORGANIZATION_WIDE",
        actorUserId: req.authUser!.id,
        action: nextActive ? "TEACHER_GLOBAL_REACTIVATED" : "TEACHER_GLOBAL_DEACTIVATED",
        entityType: "Teacher",
        entityId: id,
        summary: `Teacher ${teacher.publicId} global status set to ${nextActive ? "ACTIVE" : "INACTIVE"}. Reason: ${reason}`,
      });

      res.json({
        ok: true,
        globalStatus: nextActive ? "ACTIVE" : "INACTIVE",
        message: `Teacher global status updated to ${nextActive ? "ACTIVE" : "INACTIVE"}.`,
      });
      return;
    }

    if (type === "staff") {
      const staff = await prisma.staffMember.findUnique({ where: { id }, include: { user: true } });
      if (!staff) throw new HttpError(404, "Staff member not found.");

      const nextActive = !staff.isActive;
      const nextUserStatus = nextActive ? "ACTIVE" : "DISABLED";

      await prisma.$transaction(async (tx) => {
        await tx.staffMember.update({
          where: { id },
          data: { isActive: nextActive },
        });
        if (staff.userId) {
          await tx.user.update({
            where: { id: staff.userId },
            data: { status: nextUserStatus },
          });
        }
        if (!nextActive) {
          await tx.staffEmployment.updateMany({
            where: { staffMemberId: id },
            data: { status: "INACTIVE", deactivatedAt: new Date(), deactivationReason: reason },
          });
        }
      });

      await writeAudit({
        schoolId: "ORGANIZATION_WIDE",
        actorUserId: req.authUser!.id,
        action: nextActive ? "STAFF_GLOBAL_REACTIVATED" : "STAFF_GLOBAL_DEACTIVATED",
        entityType: "StaffMember",
        entityId: id,
        summary: `Staff member ${staff.publicId} global status set to ${nextActive ? "ACTIVE" : "INACTIVE"}. Reason: ${reason}`,
      });

      res.json({
        ok: true,
        globalStatus: nextActive ? "ACTIVE" : "INACTIVE",
        message: `Staff member global status updated to ${nextActive ? "ACTIVE" : "INACTIVE"}.`,
      });
      return;
    }

    if (type === "guardians" || type === "parents") {
      const guardian = await prisma.guardian.findUnique({ where: { id }, include: { user: true } });
      if (!guardian) throw new HttpError(404, "Parent not found.");

      const nextStatus = guardian.status === "ACTIVE" ? "ARCHIVED" : "ACTIVE";
      const nextUserStatus = nextStatus === "ACTIVE" ? "ACTIVE" : "DISABLED";

      await prisma.$transaction(async (tx) => {
        await tx.guardian.update({
          where: { id },
          data: { status: nextStatus },
        });
        if (guardian.userId) {
          await tx.user.update({
            where: { id: guardian.userId },
            data: { status: nextUserStatus },
          });
        }
        if (nextStatus === "ARCHIVED") {
          await tx.guardianSchool.updateMany({
            where: { guardianId: id },
            data: { status: "INACTIVE", deactivatedAt: new Date(), deactivationReason: reason },
          });
          await tx.studentGuardian.updateMany({
            where: { guardianId: id },
            data: { status: "INACTIVE" },
          });
        }
      });

      await writeAudit({
        schoolId: "ORGANIZATION_WIDE",
        actorUserId: req.authUser!.id,
        action: nextStatus === "ACTIVE" ? "GUARDIAN_GLOBAL_REACTIVATED" : "GUARDIAN_GLOBAL_DEACTIVATED",
        entityType: "Guardian",
        entityId: id,
        summary: `Guardian ${guardian.publicId} global status set to ${nextStatus}. Reason: ${reason}`,
      });

      res.json({
        ok: true,
        globalStatus: nextStatus === "ACTIVE" ? "ACTIVE" : "INACTIVE",
        message: `Parent global status updated to ${nextStatus === "ACTIVE" ? "ACTIVE" : "INACTIVE"}.`,
      });
      return;
    }

    throw new HttpError(400, "Invalid registry type.");
  } catch (error) {
    next(error);
  }
});

superadminRouter.get("/superadmin/alumni", async (req, res, next) => {
  try {
    const actor = await prisma.user.findUnique({ where: { id: req.authUser!.id } });
    if (!actor || actor.role !== "SUPER_ADMIN") {
      throw new HttpError(403, "Only Super Admin can access centralized alumni directory.");
    }

    const q = String(req.query.q || "").trim().toLowerCase();
    const branchFilter = String(req.query.branch || "ALL");
    const levelFilter = String(req.query.level || "ALL");
    const yearFilter = String(req.query.year || "ALL");

    const rows = await prisma.alumniRecord.findMany({
      include: {
        student: {
          include: {
            enrollments: {
              include: {
                school: { select: { id: true, name: true, code: true } },
                classGroup: true,
                section: true,
                academicYear: { select: { id: true, name: true, startDate: true } },
              },
              orderBy: { academicYear: { startDate: "asc" } },
            },
          },
        },
      },
      orderBy: { createdAt: "desc" },
    });

    const schoolIds = [...new Set(rows.map((r) => r.schoolId))];
    const yearIds = [...new Set(rows.map((r) => r.academicYearId))];

    const [schools, years] = await Promise.all([
      prisma.school.findMany({
        where: { id: { in: schoolIds } },
        select: { id: true, name: true, code: true, type: true },
        orderBy: { name: "asc" },
      }),
      prisma.academicYear.findMany({
        where: { id: { in: yearIds } },
        select: { id: true, name: true },
        orderBy: { startDate: "desc" },
      }),
    ]);

    const schoolMap = new Map(schools.map((s) => [s.id, s]));
    const yearMap = new Map(years.map((y) => [y.id, y.name]));

    const formatLevel = (lvl: string) => {
      if (lvl.startsWith("FORM_")) return `Form ${lvl.replace("FORM_", "")}`;
      if (lvl.startsWith("CLASS_")) return `Class ${lvl.replace("CLASS_", "")}`;
      return lvl.replace(/_/g, " ");
    };

    const alumni = rows.map((row) => {
      const stu = row.student;
      const stuEnrollments = stu.enrollments || [];
      const gradEnrollment =
        stuEnrollments.find(
          (e) =>
            e.schoolId === row.schoolId &&
            (e.academicYearId === row.academicYearId || e.status === "ALUMNI" || e.classGroup.level === row.fromLevel)
        ) || stuEnrollments[stuEnrollments.length - 1];

      const sc = schoolMap.get(row.schoolId) || gradEnrollment?.school;
      const gradYear = yearMap.get(row.academicYearId) || gradEnrollment?.academicYear.name || "—";
      const fullName = [stu.firstName, stu.fatherName, stu.grandfatherName].filter(Boolean).join(" ");
      const levelFormatted = formatLevel(row.fromLevel);

      return {
        id: row.id,
        studentId: stu.id,
        permanentId: stu.permanentId,
        fullName: fullName || stu.firstName,
        firstName: stu.firstName,
        fatherName: stu.fatherName,
        grandfatherName: stu.grandfatherName,
        gender: stu.gender,
        phone: stu.phone || "—",
        dateOfBirth: stu.dateOfBirth,
        schoolId: row.schoolId,
        schoolName:
          sc?.name ||
          (row.reason.includes("Graduated from ")
            ? `${row.reason.split("Graduated from ")[1]?.replace(/\)/g, "").trim()} (Closed Branch)`
            : "Archived Branch"),
        schoolCode: sc?.code || "",
        academicYearId: row.academicYearId,
        graduationYear: gradYear,
        fromLevel: row.fromLevel,
        levelFormatted,
        className: levelFormatted,
        sectionName: gradEnrollment?.section?.name || "—",
        reason: row.reason || `${levelFormatted} completion`,
        completedAt: row.createdAt,
        enrollmentsHistory: stuEnrollments.map((e) => ({
          id: e.id,
          schoolName: e.school.name,
          level: formatLevel(e.classGroup.level),
          className: formatLevel(e.classGroup.level),
          sectionName: e.section?.name || "—",
          yearName: e.academicYear.name,
          status: e.status,
        })),
      };
    });

    const filtered = alumni.filter((item) => {
      const matchesQ =
        !q ||
        item.fullName.toLowerCase().includes(q) ||
        item.permanentId.toLowerCase().includes(q) ||
        item.schoolName.toLowerCase().includes(q);
      const matchesBranch = branchFilter === "ALL" || item.schoolId === branchFilter;
      const matchesLevel = levelFilter === "ALL" || item.fromLevel === levelFilter;
      const matchesYear = yearFilter === "ALL" || item.graduationYear === yearFilter;
      return matchesQ && matchesBranch && matchesLevel && matchesYear;
    });

    const allSchools = await prisma.school.findMany({
      select: { id: true, name: true, code: true },
      orderBy: { name: "asc" },
    });

    res.json({
      total: alumni.length,
      alumni: filtered,
      branches: allSchools,
      years: [...new Set(alumni.map((a) => a.graduationYear).filter(Boolean))],
    });
  } catch (error) {
    next(error);
  }
});
