import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { HttpError } from "../middleware/error.js";
import { writeAudit } from "../lib/audit.js";

async function schoolOfAdmin(userId: string) {
  const user = await prisma.user.findUnique({ where: { id: userId }, include: { school: true } });
  if (!user?.school?.isActive) throw new HttpError(403, "You are not allowed to access this record.");
  return user.school;
}

export const staffPositionsRouter = Router();

// ==========================================
// 1. PUBLIC/SHARED LOOKUP FOR SCHOOL ADMINS
// ==========================================

async function resolveMainOrg(userSchoolOrgId?: string | null): Promise<string | null> {
  if (userSchoolOrgId) return userSchoolOrgId;
  const orgWithCats = await prisma.organization.findFirst({
    where: { staffCategories: { some: {} } },
  });
  if (orgWithCats) return orgWithCats.id;
  const mainOrg =
    (await prisma.organization.findFirst({ where: { id: "org-demo" } })) ||
    (await prisma.organization.findFirst({ where: { isDemo: false } })) ||
    (await prisma.organization.findFirst());
  return mainOrg?.id ?? null;
}

const DEFAULT_STAFF_CATEGORIES = [
  {
    name: "Administration & Management",
    description: "Executive leadership, campus administration, and office operations",
    positions: [
      { name: "Principal / Headmaster", description: "Overall school leader and academic head" },
      { name: "Deputy Principal", description: "Assistant head of school and administrator" },
      { name: "School Administrator", description: "General school operations and documentation" },
      { name: "Registrar / Admissions Officer", description: "Student admissions and records management" },
      { name: "Secretary / Receptionist", description: "Front desk, communications, and visitor reception" },
      { name: "Human Resources Officer", description: "Staff welfare, contracts, and attendance" },
    ],
  },
  {
    name: "Finance & Accounts",
    description: "Financial control, fee collection, and accounting records",
    positions: [
      { name: "School Accountant", description: "Financial reporting, payroll, and budget management" },
      { name: "Cashier / Bursar", description: "Student fee receipts and cashiering" },
      { name: "Procurement & Storekeeper", description: "Supplies, textbook inventory, and purchasing" },
    ],
  },
  {
    name: "Academic Support & Student Welfare",
    description: "Direct academic support, student discipline, counseling, and library",
    positions: [
      { name: "Librarian", description: "Library cataloging and reading resource management" },
      { name: "Science Lab Technician", description: "Science laboratory maintenance and apparatus" },
      { name: "IT Support / Computer Lab Attendant", description: "School network, computer lab, and digital systems" },
      { name: "Guidance & Student Counselor", description: "Counseling and student emotional support" },
      { name: "Discipline & Welfare Master", description: "Campus conduct and student behavior" },
      { name: "Matron / Boarding Master", description: "Dormitory and student boarding care" },
    ],
  },
  {
    name: "Facilities, Security & Logistics",
    description: "Campus safety, student transport, cleaning, and maintenance",
    positions: [
      { name: "School Bus Driver", description: "Student transit and bus safety" },
      { name: "Security Guard / Watchman", description: "Gate security and campus safety" },
      { name: "Head Chef / Cook", description: "Kitchen meals preparation" },
      { name: "Kitchen Assistant", description: "Dining hall and dish cleaning" },
      { name: "Cleaner / Janitor", description: "Classroom and compound sanitation" },
      { name: "Maintenance & Electrician", description: "Plumbing, electrical, and facility repair" },
      { name: "School Nurse / First Aider", description: "Campus clinic and student health" },
    ],
  },
];

async function ensureDefaultCategories(orgId: string) {
  for (const catDef of DEFAULT_STAFF_CATEGORIES) {
    let cat = await prisma.staffCategory.findUnique({
      where: { organizationId_name: { organizationId: orgId, name: catDef.name } },
    });
    if (!cat) {
      cat = await prisma.staffCategory.create({
        data: {
          organizationId: orgId,
          name: catDef.name,
          description: catDef.description,
        },
      });
    }
    for (const posDef of catDef.positions) {
      const existing = await prisma.jobPosition.findUnique({
        where: {
          categoryId_name: {
            categoryId: cat.id,
            name: posDef.name,
          },
        },
      });
      if (!existing) {
        await prisma.jobPosition.create({
          data: {
            organizationId: orgId,
            categoryId: cat.id,
            name: posDef.name,
            description: posDef.description,
          },
        });
      }
    }
  }
}

// Get all active categories with their active job positions (for dynamic dropdowns)
staffPositionsRouter.get("/staff-categories", requireAuth, async (req, res, next) => {
  try {
    const user = await prisma.user.findUnique({ where: { id: req.authUser!.id }, include: { school: true } });
    if (!user) throw new HttpError(401, "Authentication required.");

    const orgId = await resolveMainOrg(user.school?.organizationId);

    if (!orgId) {
      res.json([]);
      return;
    }

    let categories = await prisma.staffCategory.findMany({
      where: { organizationId: orgId, isActive: true },
      orderBy: { name: "asc" },
      include: {
        positions: {
          where: { isActive: true },
          orderBy: { name: "asc" },
        },
      },
    });

    if (categories.length === 0) {
      await ensureDefaultCategories(orgId);
      categories = await prisma.staffCategory.findMany({
        where: { organizationId: orgId, isActive: true },
        orderBy: { name: "asc" },
        include: {
          positions: {
            where: { isActive: true },
            orderBy: { name: "asc" },
          },
        },
      });
    }

    res.json(
      categories.map((cat) => ({
        id: cat.id,
        name: cat.name,
        description: cat.description,
        positions: cat.positions.map((pos) => ({
          id: pos.id,
          name: pos.name,
          description: pos.description,
        })),
      })),
    );
  } catch (error) {
    next(error);
  }
});

// ==========================================
// 2. POSITION REQUEST WORKFLOW (School Admin)
// ==========================================

const requestPositionSchema = z.object({
  categoryId: z.string().min(1),
  proposedTitle: z.string().trim().min(2).max(100),
  reason: z.string().trim().min(5).max(500),
});

// Submit a new position request
staffPositionsRouter.post("/staff-positions/requests", requireAuth, requireRole("SCHOOL_ADMIN"), async (req, res, next) => {
  try {
    const school = await schoolOfAdmin(req.authUser!.id);
    const body = requestPositionSchema.safeParse(req.body);
    if (!body.success) throw new HttpError(400, "Category, proposed title, and reason are required.");

    const category = await prisma.staffCategory.findFirst({
      where: { id: body.data.categoryId, organizationId: school.organizationId, isActive: true },
    });
    if (!category) throw new HttpError(404, "Staff category was not found.");

    // Check if position already exists in this category
    const existingPos = await prisma.jobPosition.findFirst({
      where: {
        categoryId: category.id,
        name: { equals: body.data.proposedTitle, mode: "insensitive" },
      },
    });
    if (existingPos) {
      throw new HttpError(409, `The position "${existingPos.name}" already exists in ${category.name}.`);
    }

    // Check for duplicate pending request from this school
    const pending = await prisma.positionRequest.findFirst({
      where: {
        schoolId: school.id,
        categoryId: category.id,
        proposedTitle: { equals: body.data.proposedTitle, mode: "insensitive" },
        status: "PENDING",
      },
    });
    if (pending) {
      throw new HttpError(409, "A pending request for this position already exists.");
    }

    const created = await prisma.positionRequest.create({
      data: {
        organizationId: school.organizationId,
        schoolId: school.id,
        categoryId: category.id,
        proposedTitle: body.data.proposedTitle.trim(),
        reason: body.data.reason.trim(),
        requestedByUserId: req.authUser!.id,
        status: "PENDING",
      },
      include: {
        category: { select: { id: true, name: true } },
      },
    });

    await writeAudit({
      schoolId: school.id,
      actorUserId: req.authUser!.id,
      action: "STAFF_POSITION_REQUEST",
      entityType: "PositionRequest",
      entityId: created.id,
      summary: `Requested new position "${created.proposedTitle}" under ${category.name}`,
    });

    res.status(201).json(created);
  } catch (error) {
    next(error);
  }
});

// Get position requests for the current school
staffPositionsRouter.get("/staff-positions/requests", requireAuth, requireRole("SCHOOL_ADMIN"), async (req, res, next) => {
  try {
    const school = await schoolOfAdmin(req.authUser!.id);
    const requests = await prisma.positionRequest.findMany({
      where: { schoolId: school.id },
      orderBy: { createdAt: "desc" },
      include: {
        category: { select: { id: true, name: true } },
      },
    });
    res.json(requests);
  } catch (error) {
    next(error);
  }
});

// ==========================================
// 3. SUPER ADMIN CONFIGURATION
// ==========================================

// Super Admin: List all categories (active & inactive) with position counts
staffPositionsRouter.get("/superadmin/staff-categories", requireAuth, requireRole("SUPER_ADMIN"), async (_req, res, next) => {
  try {
    const orgId = await resolveMainOrg();
    if (!orgId) {
      res.json([]);
      return;
    }

    let categories = await prisma.staffCategory.findMany({
      where: { organizationId: orgId },
      orderBy: { name: "asc" },
      include: {
        positions: {
          orderBy: { name: "asc" },
          include: {
            _count: { select: { employments: true } },
          },
        },
      },
    });

    if (categories.length === 0) {
      await ensureDefaultCategories(orgId);
      categories = await prisma.staffCategory.findMany({
        where: { organizationId: orgId },
        orderBy: { name: "asc" },
        include: {
          positions: {
            orderBy: { name: "asc" },
            include: {
              _count: { select: { employments: true } },
            },
          },
        },
      });
    }

    res.json(
      categories.map((c) => ({
        id: c.id,
        name: c.name,
        description: c.description,
        isActive: c.isActive,
        positionCount: c.positions.length,
        positions: c.positions.map((p) => ({
          id: p.id,
          name: p.name,
          description: p.description,
          isActive: p.isActive,
          activeStaffCount: p._count.employments,
        })),
      })),
    );
  } catch (error) {
    next(error);
  }
});

const categorySchema = z.object({
  name: z.string().trim().min(2).max(100),
  description: z.string().trim().max(300).optional().nullable(),
});

// Super Admin: Create category
staffPositionsRouter.post("/superadmin/staff-categories", requireAuth, requireRole("SUPER_ADMIN"), async (req, res, next) => {
  try {
    const body = categorySchema.safeParse(req.body);
    if (!body.success) throw new HttpError(400, "Valid category name is required.");

    const orgId = await resolveMainOrg();
    if (!orgId) throw new HttpError(404, "Organization was not found.");

    const existing = await prisma.staffCategory.findFirst({
      where: {
        organizationId: orgId,
        name: { equals: body.data.name, mode: "insensitive" },
      },
    });
    if (existing) throw new HttpError(409, "A category with this name already exists.");

    const created = await prisma.staffCategory.create({
      data: {
        organizationId: orgId,
        name: body.data.name,
        description: body.data.description ?? null,
        isActive: true,
      },
    });

    await writeAudit({
      actorUserId: req.authUser!.id,
      action: "CATEGORY_CREATE",
      entityType: "StaffCategory",
      entityId: created.id,
      summary: `Created staff category ${created.name}`,
    });

    res.status(201).json(created);
  } catch (error) {
    next(error);
  }
});

// Super Admin: Update / toggle category
staffPositionsRouter.patch("/superadmin/staff-categories/:id", requireAuth, requireRole("SUPER_ADMIN"), async (req, res, next) => {
  try {
    const body = z.object({
      name: z.string().trim().min(2).max(100).optional(),
      description: z.string().trim().max(300).nullable().optional(),
      isActive: z.boolean().optional(),
    }).safeParse(req.body);
    if (!body.success) throw new HttpError(400, "Valid update payload is required.");

    const category = await prisma.staffCategory.findUnique({ where: { id: String(req.params.id) } });
    if (!category) throw new HttpError(404, "Category was not found.");

    if (body.data.name && body.data.name.toLowerCase() !== category.name.toLowerCase()) {
      const taken = await prisma.staffCategory.findFirst({
        where: {
          organizationId: category.organizationId,
          name: { equals: body.data.name, mode: "insensitive" },
          NOT: { id: category.id },
        },
      });
      if (taken) throw new HttpError(409, "A category with this name already exists.");
    }

    const updated = await prisma.staffCategory.update({
      where: { id: category.id },
      data: {
        name: body.data.name ?? undefined,
        description: body.data.description !== undefined ? body.data.description : undefined,
        isActive: body.data.isActive ?? undefined,
      },
    });

    res.json(updated);
  } catch (error) {
    next(error);
  }
});

// Super Admin: Create job position under category
staffPositionsRouter.post("/superadmin/job-positions", requireAuth, requireRole("SUPER_ADMIN"), async (req, res, next) => {
  try {
    const body = z.object({
      categoryId: z.string().min(1),
      name: z.string().trim().min(2).max(100),
      description: z.string().trim().max(300).optional().nullable(),
    }).safeParse(req.body);
    if (!body.success) throw new HttpError(400, "Category and valid position name are required.");

    const category = await prisma.staffCategory.findUnique({ where: { id: body.data.categoryId } });
    if (!category) throw new HttpError(404, "Category was not found.");

    const existing = await prisma.jobPosition.findFirst({
      where: {
        categoryId: category.id,
        name: { equals: body.data.name, mode: "insensitive" },
      },
    });
    if (existing) throw new HttpError(409, `Position "${body.data.name}" already exists in this category.`);

    const created = await prisma.jobPosition.create({
      data: {
        organizationId: category.organizationId,
        categoryId: category.id,
        name: body.data.name,
        description: body.data.description ?? null,
        isActive: true,
      },
    });

    res.status(201).json(created);
  } catch (error) {
    next(error);
  }
});

// Super Admin: Update / toggle job position
staffPositionsRouter.patch("/superadmin/job-positions/:id", requireAuth, requireRole("SUPER_ADMIN"), async (req, res, next) => {
  try {
    const body = z.object({
      name: z.string().trim().min(2).max(100).optional(),
      description: z.string().trim().max(300).nullable().optional(),
      isActive: z.boolean().optional(),
    }).safeParse(req.body);
    if (!body.success) throw new HttpError(400, "Valid update payload is required.");

    const position = await prisma.jobPosition.findUnique({ where: { id: String(req.params.id) } });
    if (!position) throw new HttpError(404, "Job position was not found.");

    if (body.data.name && body.data.name.toLowerCase() !== position.name.toLowerCase()) {
      const taken = await prisma.jobPosition.findFirst({
        where: {
          categoryId: position.categoryId,
          name: { equals: body.data.name, mode: "insensitive" },
          NOT: { id: position.id },
        },
      });
      if (taken) throw new HttpError(409, `Position "${body.data.name}" already exists in this category.`);
    }

    const updated = await prisma.jobPosition.update({
      where: { id: position.id },
      data: {
        name: body.data.name ?? undefined,
        description: body.data.description !== undefined ? body.data.description : undefined,
        isActive: body.data.isActive ?? undefined,
      },
    });

    res.json(updated);
  } catch (error) {
    next(error);
  }
});

// Super Admin: View all position requests across all schools
staffPositionsRouter.get("/superadmin/position-requests", requireAuth, requireRole("SUPER_ADMIN"), async (req, res, next) => {
  try {
    const statusFilter = String(req.query.status ?? "").toUpperCase();
    const requests = await prisma.positionRequest.findMany({
      where: {
        ...(statusFilter === "PENDING" || statusFilter === "APPROVED" || statusFilter === "REJECTED"
          ? { status: statusFilter as "PENDING" | "APPROVED" | "REJECTED" }
          : {}),
      },
      orderBy: { createdAt: "desc" },
      include: {
        school: { select: { id: true, name: true, code: true } },
        category: { select: { id: true, name: true } },
      },
    });
    res.json(requests);
  } catch (error) {
    next(error);
  }
});

// Super Admin: Review position request (Approve or Reject)
staffPositionsRouter.patch("/superadmin/position-requests/:id", requireAuth, requireRole("SUPER_ADMIN"), async (req, res, next) => {
  try {
    const body = z
      .object({
        action: z.enum(["APPROVE", "REJECT"]).optional(),
        status: z.enum(["APPROVED", "REJECTED"]).optional(),
        reviewNotes: z.string().trim().max(500).optional().nullable(),
      })
      .refine((d) => d.action || d.status, {
        message: "Action or status must be specified (APPROVE/APPROVED or REJECT/REJECTED).",
      })
      .safeParse(req.body);
    if (!body.success) throw new HttpError(400, "Action must be APPROVE/APPROVED or REJECT/REJECTED.");

    const effectiveAction = body.data.action ?? (body.data.status === "APPROVED" ? "APPROVE" : "REJECT");

    const request = await prisma.positionRequest.findUnique({
      where: { id: String(req.params.id) },
      include: { category: true, school: true },
    });
    if (!request) throw new HttpError(404, "Position request was not found.");
    if (request.status !== "PENDING") {
      throw new HttpError(400, `This request has already been ${request.status.toLowerCase()}.`);
    }

    const reviewerId = req.authUser!.id;

    if (effectiveAction === "APPROVE") {
      // Ensure JobPosition exists or create it
      let position = await prisma.jobPosition.findFirst({
        where: {
          categoryId: request.categoryId,
          name: { equals: request.proposedTitle, mode: "insensitive" },
        },
      });

      if (!position) {
        position = await prisma.jobPosition.create({
          data: {
            organizationId: request.organizationId,
            categoryId: request.categoryId,
            name: request.proposedTitle,
            description: `Requested by ${request.school.name}: ${request.reason}`,
            isActive: true,
          },
        });
      }

      const updated = await prisma.positionRequest.update({
        where: { id: request.id },
        data: {
          status: "APPROVED",
          reviewedByUserId: reviewerId,
          reviewNotes: body.data.reviewNotes ?? "Approved by administrator.",
        },
        include: { category: true, school: true },
      });

      await writeAudit({
        actorUserId: reviewerId,
        schoolId: request.schoolId,
        action: "POSITION_REQUEST_APPROVE",
        entityType: "PositionRequest",
        entityId: request.id,
        summary: `Approved position request "${request.proposedTitle}" under ${request.category.name}`,
      });

      res.json({ ok: true, request: updated, createdPosition: position });
      return;
    }

    // Rejection
    const updated = await prisma.positionRequest.update({
      where: { id: request.id },
      data: {
        status: "REJECTED",
        reviewedByUserId: reviewerId,
        reviewNotes: body.data.reviewNotes ?? "Declined by administrator.",
      },
      include: { category: true, school: true },
    });

    await writeAudit({
      actorUserId: reviewerId,
      schoolId: request.schoolId,
      action: "POSITION_REQUEST_REJECT",
      entityType: "PositionRequest",
      entityId: request.id,
      summary: `Rejected position request "${request.proposedTitle}": ${body.data.reviewNotes || "No notes"}`,
    });

    res.json({ ok: true, request: updated });
  } catch (error) {
    next(error);
  }
});
