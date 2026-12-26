import { Router } from "express";
import { LevelCode, StudentStatus } from "@prisma/client";
import { z } from "zod";
import { levelLabel } from "../lib/levels.js";
import {
  adjustDocumentIssuanceFee,
  createNewBillableDocumentRequest,
  ensureInitialDocumentIssuanceFee,
  getStudentDocumentFinancialSummary,
} from "../lib/documentIssuanceFees.js";
import { writeAudit } from "../lib/audit.js";
import { getBrandingAvailability } from "../lib/branding.js";
import { postJournalEntry } from "../lib/ledger.js";
import {
  buildDefaultEditableFields,
  createDocumentId,
  deleteDraftOfficialDocument,
  DOCUMENT_TYPE_LABELS,
  getOfficialDocumentManifest,
  listStudentOfficialDocuments,
  loadVerifiedStudentDocumentContext,
  OFFICIAL_DOCUMENT_TYPES,
  readGeneratedDocumentFile,
  renderOfficialDocumentDocx,
  renderOfficialDocumentPdf,
  saveGeneratedDocumentFile,
  saveOfficialDocumentManifest,
  type DuplicateCopyRecord,
  type OfficialDocumentManifest,
} from "../lib/officialDocuments.js";
import { prisma } from "../lib/prisma.js";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { HttpError } from "../middleware/error.js";

async function schoolOfAdmin(userId: string) {
  const user = await prisma.user.findUnique({ where: { id: userId }, include: { school: true } });
  if (!user?.school?.isActive) throw new HttpError(403, "You are not allowed to access this record.");
  return { school: user.school, actorName: `${user.firstName} ${user.lastName}`.trim() || "School Admin" };
}

async function nextDocSeq(schoolId: string, prefix: string): Promise<number> {
  const key = `official-doc:${schoolId}:${prefix}`;
  const rows = await prisma.$queryRaw<Array<{ value: number }>>`
    INSERT INTO "IdSequence" ("id", "value") VALUES (${key}, 1)
    ON CONFLICT ("id") DO UPDATE SET "value" = "IdSequence"."value" + 1
    RETURNING "value"
  `;
  return Number(rows[0].value);
}

export function validateDuplicateFeeInput(input: {
  feeMode: "NONE" | "FULL_FEE" | "PARTIAL_WAIVER" | "FULL_WAIVER" | "CUSTOM_FEE";
  amountCents?: number;
  discountCents?: number;
  feeReason?: string;
}): { baseAmountCents: number; discountCents: number; feeReason: string | null } {
  const baseAmountCents = input.amountCents ?? 0;
  const discountCents = input.feeMode === "PARTIAL_WAIVER" ? (input.discountCents ?? 0) : 0;
  const trimmedReason = input.feeReason?.trim() || "";

  if ((input.feeMode === "FULL_FEE" || input.feeMode === "CUSTOM_FEE") && baseAmountCents <= 0) {
    throw new HttpError(400, "A positive fee amount is required for Full Fee or Custom Fee.");
  }
  if (input.feeMode === "CUSTOM_FEE" && trimmedReason.length < 5) {
    throw new HttpError(400, "A mandatory fee reason (min 5 characters) is required for Custom Fee.");
  }
  if (input.feeMode === "PARTIAL_WAIVER") {
    if (baseAmountCents <= 0 || discountCents <= 0 || discountCents >= baseAmountCents) {
      throw new HttpError(400, "Partial waiver requires a positive fee and a discount smaller than the fee.");
    }
    if (trimmedReason.length < 5) {
      throw new HttpError(400, "A mandatory fee waiver reason (min 5 characters) is required.");
    }
  }
  if (input.feeMode === "FULL_WAIVER" && trimmedReason.length < 5) {
    throw new HttpError(400, "A mandatory fee waiver reason (min 5 characters) is required.");
  }

  return {
    baseAmountCents,
    discountCents,
    feeReason: trimmedReason || null,
  };
}

export const officialDocumentsRouter = Router();

officialDocumentsRouter.use("/official-documents", requireAuth, requireRole("SCHOOL_ADMIN"));

officialDocumentsRouter.get("/official-documents/students", async (req, res, next) => {
  try {
    const { school } = await schoolOfAdmin(req.authUser!.id);
    const q = String(req.query.q || "").trim();
    const academicYearId = String(req.query.academicYearId || "").trim();
    const level = String(req.query.level || "").trim();
    const sectionName = String(req.query.sectionName || "").trim();
    const status = String(req.query.status || "").trim();

    const enrollmentFilter: Record<string, unknown> = { schoolId: school.id };
    if (academicYearId) enrollmentFilter.academicYearId = academicYearId;
    if (level && Object.values(LevelCode).includes(level as LevelCode)) {
      enrollmentFilter.classGroup = { level: level as LevelCode };
    }
    if (sectionName) enrollmentFilter.section = { name: sectionName };

    const [students, branchYears, branchClassGroups] = await Promise.all([
      prisma.student.findMany({
        where: {
          organizationId: school.organizationId,
          ...(status && Object.values(StudentStatus).includes(status as StudentStatus)
            ? { status: status as StudentStatus }
            : {}),
          enrollments: { some: enrollmentFilter },
          ...(q
            ? {
                OR: [
                  { firstName: { contains: q, mode: "insensitive" } },
                  { fatherName: { contains: q, mode: "insensitive" } },
                  { grandfatherName: { contains: q, mode: "insensitive" } },
                  { permanentId: { contains: q, mode: "insensitive" } },
                ],
              }
            : {}),
        },
        take: 60,
        orderBy: [{ firstName: "asc" }, { fatherName: "asc" }],
        include: {
          enrollments: {
            where: enrollmentFilter,
            orderBy: { academicYear: { startDate: "desc" } },
            take: 1,
            include: {
              academicYear: { select: { id: true, name: true } },
              classGroup: { select: { level: true } },
              section: { select: { name: true } },
            },
          },
        },
      }),
      prisma.academicYear.findMany({
        where: { schoolId: school.id },
        orderBy: { startDate: "desc" },
        select: { id: true, name: true, isCurrent: true },
      }),
      prisma.classGroup.findMany({
        where: { schoolId: school.id, ...(academicYearId ? { academicYearId } : {}) },
        select: { level: true, sections: { select: { name: true }, orderBy: { name: "asc" } } },
      }),
    ]);

    const uniqueLevels = Array.from(new Set(branchClassGroups.map((cg) => cg.level))).map((lvl) => ({
      value: lvl,
      label: levelLabel(lvl),
    }));
    const uniqueSections = Array.from(
      new Set(branchClassGroups.flatMap((cg) => cg.sections.map((sec) => sec.name))),
    ).sort();

    res.json({
      students: students.map((s) => ({
        id: s.id,
        permanentId: s.permanentId,
        fullName: `${s.firstName} ${s.fatherName} ${s.grandfatherName}`.replace(/\s+/g, " ").trim(),
        status: s.status,
        latestClass: s.enrollments[0]
          ? `${levelLabel(s.enrollments[0].classGroup.level)}${s.enrollments[0].section ? ` (Sec ${s.enrollments[0].section.name})` : ""}`
          : "—",
        latestYear: s.enrollments[0]?.academicYear.name ?? "—",
      })),
      filters: {
        years: branchYears,
        levels: uniqueLevels,
        sections: uniqueSections,
      },
    });
  } catch (err) {
    next(err);
  }
});

officialDocumentsRouter.get("/official-documents/student/:studentId", async (req, res, next) => {
  try {
    const { school } = await schoolOfAdmin(req.authUser!.id);
    const studentId = String(req.params.studentId);
    const [context, documents, branding, financialSummary] = await Promise.all([
      loadVerifiedStudentDocumentContext(school.id, studentId),
      listStudentOfficialDocuments(school.id, studentId),
      getBrandingAvailability(),
      getStudentDocumentFinancialSummary(school.id, studentId),
    ]);
    if (!context) throw new HttpError(404, "Student was not found in this branch.");
    res.json({ context, documents, branding, financialSummary });
  } catch (err) {
    next(err);
  }
});

officialDocumentsRouter.get("/official-documents/student/:studentId/financial-summary", async (req, res, next) => {
  try {
    const { school } = await schoolOfAdmin(req.authUser!.id);
    const context = await loadVerifiedStudentDocumentContext(school.id, String(req.params.studentId));
    if (!context) throw new HttpError(404, "Student was not found in this branch.");
    const summary = await getStudentDocumentFinancialSummary(school.id, context.student.id);
    res.json(summary);
  } catch (err) {
    next(err);
  }
});

officialDocumentsRouter.post("/official-documents/student/:studentId/new-billable-request", async (req, res, next) => {
  try {
    const { school } = await schoolOfAdmin(req.authUser!.id);
    const context = await loadVerifiedStudentDocumentContext(school.id, String(req.params.studentId));
    if (!context) throw new HttpError(404, "Student was not found in this branch.");
    const fee = await createNewBillableDocumentRequest(school.id, context.student.id, req.authUser!.id);
    const summary = await getStudentDocumentFinancialSummary(school.id, context.student.id);
    res.status(201).json({ fee, financialSummary: summary });
  } catch (err) {
    next(err);
  }
});

officialDocumentsRouter.post("/official-documents/student/:studentId/issuance-fee/adjust", async (req, res, next) => {
  try {
    const { school } = await schoolOfAdmin(req.authUser!.id);
    const body = z
      .object({
        mode: z.enum(["FULL_FEE", "PARTIAL_WAIVER", "FULL_WAIVER", "CUSTOM_FEE"]),
        discountCents: z.number().int().min(0).optional(),
        customAmountCents: z.number().int().min(0).optional(),
        reason: z.string().max(400).optional(),
      })
      .safeParse(req.body);
    if (!body.success) throw new HttpError(400, "Invalid fee adjustment payload.");

    const context = await loadVerifiedStudentDocumentContext(school.id, String(req.params.studentId));
    if (!context) throw new HttpError(404, "Student was not found in this branch.");

    const fee = await adjustDocumentIssuanceFee({
      schoolId: school.id,
      studentId: context.student.id,
      actorUserId: req.authUser!.id,
      mode: body.data.mode,
      discountCents: body.data.discountCents,
      customAmountCents: body.data.customAmountCents,
      reason: body.data.reason,
    });
    const summary = await getStudentDocumentFinancialSummary(school.id, context.student.id);
    res.json({ fee, financialSummary: summary });
  } catch (err) {
    next(err);
  }
});

officialDocumentsRouter.post("/official-documents/draft", async (req, res, next) => {
  try {
    const { school, actorName } = await schoolOfAdmin(req.authUser!.id);
    const body = z
      .object({
        studentId: z.string().min(1),
        documentType: z.enum(OFFICIAL_DOCUMENT_TYPES),
      })
      .safeParse(req.body);
    if (!body.success) throw new HttpError(400, "Valid studentId and documentType are required.");

    const context = await loadVerifiedStudentDocumentContext(school.id, body.data.studentId);
    if (!context) throw new HttpError(404, "Student was not found in this branch.");

    // Reuse an existing DRAFT of the same documentType for this student to prevent accidental duplicate drafts
    const existingDocs = await listStudentOfficialDocuments(school.id, context.student.id);
    const existingDraft = existingDocs.find(
      (d) => d.documentType === body.data.documentType && d.status === "DRAFT",
    );
    if (existingDraft) {
      return res.status(200).json(existingDraft);
    }

    const meta = DOCUMENT_TYPE_LABELS[body.data.documentType];
    const seq = await nextDocSeq(school.id, meta.prefix);
    const documentNumber = `${meta.prefix}-${school.code.toUpperCase()}-${String(seq).padStart(5, "0")}`;
    const now = new Date().toISOString();
    const docId = createDocumentId();

    const manifest: OfficialDocumentManifest = {
      id: docId,
      schoolId: school.id,
      studentId: context.student.id,
      enrollmentId: context.currentEnrollment?.enrollmentId ?? null,
      documentType: body.data.documentType,
      documentNumber,
      status: "DRAFT",
      version: 1,
      editableFields: buildDefaultEditableFields(body.data.documentType, context),
      snapshot: context,
      versions: [
        {
          version: 1,
          status: "DRAFT",
          updatedAt: now,
          updatedByName: actorName,
        },
      ],
      createdByUserId: req.authUser!.id,
      createdByName: actorName,
      approvedByUserId: null,
      approvedByName: null,
      approvedAt: null,
      createdAt: now,
      updatedAt: now,
    };

    await saveOfficialDocumentManifest(manifest);
    await ensureInitialDocumentIssuanceFee(school.id, context.student.id, req.authUser!.id);
    await writeAudit({
      schoolId: school.id,
      actorUserId: req.authUser!.id,
      action: "OFFICIAL_DOCUMENT_DRAFT_CREATED",
      entityType: "OfficialDocument",
      entityId: manifest.id,
      summary: `Created ${meta.title} draft (${documentNumber}) for ${context.student.fullName}.`,
    });

    res.status(201).json(manifest);
  } catch (err) {
    next(err);
  }
});

officialDocumentsRouter.delete("/official-documents/:docId", async (req, res, next) => {
  try {
    const { school } = await schoolOfAdmin(req.authUser!.id);
    const studentId = String(req.query.studentId || "");
    if (!studentId) throw new HttpError(400, "studentId query parameter is required.");

    const manifest = await getOfficialDocumentManifest(school.id, studentId, String(req.params.docId));
    if (!manifest) throw new HttpError(404, "Official document was not found.");
    if (manifest.status !== "DRAFT") {
      throw new HttpError(409, "Approved official documents are immutable and cannot be deleted.");
    }

    await deleteDraftOfficialDocument(manifest);
    await writeAudit({
      schoolId: school.id,
      actorUserId: req.authUser!.id,
      action: "OFFICIAL_DOCUMENT_DRAFT_DELETED",
      entityType: "OfficialDocument",
      entityId: manifest.id,
      summary: `Deleted unused draft ${manifest.documentNumber} for ${manifest.snapshot.student.fullName}.`,
    });

    res.json({ deleted: true, id: manifest.id, documentNumber: manifest.documentNumber });
  } catch (err) {
    next(err);
  }
});

const editableFieldsSchema = z.object({
  recipientName: z.string().max(200),
  salutation: z.string().max(200),
  openingParagraph: z.string().max(3000),
  bodyParagraph: z.string().max(4000),
  closingParagraph: z.string().max(3000),
  conductRemarks: z.string().max(1000),
  destinationSchool: z.string().max(300),
  transferReason: z.string().max(1000),
  signatoryName: z.string().max(200),
  signatoryTitle: z.string().max(200),
  motherName: z.string().max(160).optional(),
  fatherName: z.string().max(160).optional(),
  placeOfBirth: z.string().max(160).optional(),
  dateOfBirth: z.string().max(40).optional(),
  textAlign: z.enum(["left", "center", "right", "justify"]).optional(),
  fontSize: z.enum(["sm", "md", "lg"]).optional(),
});

officialDocumentsRouter.patch("/official-documents/:docId", async (req, res, next) => {
  try {
    const { school, actorName } = await schoolOfAdmin(req.authUser!.id);
    const body = z
      .object({
        studentId: z.string().min(1),
        editableFields: editableFieldsSchema,
      })
      .safeParse(req.body);
    if (!body.success) throw new HttpError(400, "Invalid document edit payload.");

    const manifest = await getOfficialDocumentManifest(school.id, body.data.studentId, String(req.params.docId));
    if (!manifest) throw new HttpError(404, "Official document was not found.");

    const now = new Date().toISOString();
    const nextVersion = manifest.status === "APPROVED" ? manifest.version + 1 : manifest.version;
    manifest.editableFields = body.data.editableFields;
    manifest.status = "DRAFT";
    manifest.version = nextVersion;
    manifest.approvedAt = null;
    manifest.approvedByName = null;
    manifest.approvedByUserId = null;
    manifest.updatedAt = now;

    const existingV = manifest.versions.find((v) => v.version === nextVersion);
    if (existingV) {
      existingV.status = "DRAFT";
      existingV.updatedAt = now;
      existingV.updatedByName = actorName;
    } else {
      manifest.versions.push({
        version: nextVersion,
        status: "DRAFT",
        updatedAt: now,
        updatedByName: actorName,
      });
    }

    const nextMotherName = body.data.editableFields.motherName?.trim();
    if (nextMotherName) {
      manifest.snapshot.student.motherName = nextMotherName;
      await prisma.$executeRaw`UPDATE "Student" SET "motherName" = ${nextMotherName} WHERE "id" = ${manifest.studentId} AND ("motherName" IS NULL OR "motherName" = '')`;
    }
    if (body.data.editableFields.fatherName?.trim()) {
      manifest.snapshot.student.fatherName = body.data.editableFields.fatherName.trim();
    }
    const nextPob = body.data.editableFields.placeOfBirth?.trim();
    if (nextPob) {
      manifest.snapshot.student.placeOfBirth = nextPob;
      await prisma.$executeRaw`UPDATE "Student" SET "placeOfBirth" = ${nextPob} WHERE "id" = ${manifest.studentId} AND ("placeOfBirth" IS NULL OR "placeOfBirth" = '')`;
    }
    if (body.data.editableFields.dateOfBirth?.trim()) {
      manifest.snapshot.student.dateOfBirth = body.data.editableFields.dateOfBirth.trim();
    }

    await saveOfficialDocumentManifest(manifest);
    await writeAudit({
      schoolId: school.id,
      actorUserId: req.authUser!.id,
      action: "OFFICIAL_DOCUMENT_DRAFT_UPDATED",
      entityType: "OfficialDocument",
      entityId: manifest.id,
      summary: `Updated ${manifest.documentNumber} (v${manifest.version}).`,
    });

    res.json(manifest);
  } catch (err) {
    next(err);
  }
});

officialDocumentsRouter.post("/official-documents/:docId/approve", async (req, res, next) => {
  try {
    const { school, actorName } = await schoolOfAdmin(req.authUser!.id);
    const body = z
      .object({
        studentId: z.string().min(1),
        editableFields: editableFieldsSchema.optional(),
      })
      .safeParse(req.body);
    if (!body.success) throw new HttpError(400, "studentId is required.");

    const manifest = await getOfficialDocumentManifest(school.id, body.data.studentId, String(req.params.docId));
    if (!manifest) throw new HttpError(404, "Official document was not found.");

    const now = new Date().toISOString();
    if (body.data.editableFields) {
      const nextVersion = manifest.status === "APPROVED" ? manifest.version + 1 : manifest.version;
      manifest.editableFields = body.data.editableFields;
      manifest.version = nextVersion;
      const existingV = manifest.versions.find((v) => v.version === nextVersion);
      if (existingV) {
        existingV.updatedAt = now;
        existingV.updatedByName = actorName;
      } else {
        manifest.versions.push({
          version: nextVersion,
          status: "APPROVED",
          updatedAt: now,
          updatedByName: actorName,
        });
      }
      const nextMotherName = body.data.editableFields.motherName?.trim();
      if (nextMotherName) {
        manifest.snapshot.student.motherName = nextMotherName;
        await prisma.$executeRaw`UPDATE "Student" SET "motherName" = ${nextMotherName} WHERE "id" = ${manifest.studentId} AND ("motherName" IS NULL OR "motherName" = '')`;
      }
      if (body.data.editableFields.fatherName?.trim()) {
        manifest.snapshot.student.fatherName = body.data.editableFields.fatherName.trim();
      }
      const nextPob = body.data.editableFields.placeOfBirth?.trim();
      if (nextPob) {
        manifest.snapshot.student.placeOfBirth = nextPob;
        await prisma.$executeRaw`UPDATE "Student" SET "placeOfBirth" = ${nextPob} WHERE "id" = ${manifest.studentId} AND ("placeOfBirth" IS NULL OR "placeOfBirth" = '')`;
      }
      if (body.data.editableFields.dateOfBirth?.trim()) {
        manifest.snapshot.student.dateOfBirth = body.data.editableFields.dateOfBirth.trim();
      }
    }

    manifest.status = "APPROVED";
    manifest.approvedByUserId = req.authUser!.id;
    manifest.approvedByName = actorName;
    manifest.approvedAt = now;
    manifest.updatedAt = now;

    const [pdfBuf, docxBuf] = await Promise.all([
      renderOfficialDocumentPdf(manifest),
      renderOfficialDocumentDocx(manifest),
    ]);

    const [pdfFile, docxFile] = await Promise.all([
      saveGeneratedDocumentFile(manifest, "pdf", pdfBuf),
      saveGeneratedDocumentFile(manifest, "docx", docxBuf),
    ]);

    const ver = manifest.versions.find((v) => v.version === manifest.version);
    if (ver) {
      ver.status = "APPROVED";
      ver.approvedAt = now;
      ver.approvedByName = actorName;
      ver.pdfFile = pdfFile;
      ver.docxFile = docxFile;
    }

    await saveOfficialDocumentManifest(manifest);
    await writeAudit({
      schoolId: school.id,
      actorUserId: req.authUser!.id,
      action: "OFFICIAL_DOCUMENT_APPROVED",
      entityType: "OfficialDocument",
      entityId: manifest.id,
      summary: `Approved ${manifest.documentNumber} (v${manifest.version}) for ${manifest.snapshot.student.fullName}.`,
    });

    res.json(manifest);
  } catch (err) {
    next(err);
  }
});

officialDocumentsRouter.get("/official-documents/:docId/download", async (req, res, next) => {
  try {
    const { school } = await schoolOfAdmin(req.authUser!.id);
    const studentId = String(req.query.studentId || "");
    const format = String(req.query.format || "pdf").toLowerCase() === "docx" ? "docx" : "pdf";
    if (!studentId) throw new HttpError(400, "studentId query parameter is required.");

    const manifest = await getOfficialDocumentManifest(school.id, studentId, String(req.params.docId));
    if (!manifest) throw new HttpError(404, "Official document was not found.");

    const ver = manifest.versions.find((v) => v.version === manifest.version);
    const storedName = format === "pdf" ? ver?.pdfFile : ver?.docxFile;
    let buf = storedName ? await readGeneratedDocumentFile(manifest, storedName) : null;
    if (!buf) {
      buf = format === "pdf" ? await renderOfficialDocumentPdf(manifest) : await renderOfficialDocumentDocx(manifest);
    }

    await writeAudit({
      schoolId: school.id,
      actorUserId: req.authUser!.id,
      action: "OFFICIAL_DOCUMENT_DOWNLOADED",
      entityType: "OfficialDocument",
      entityId: manifest.id,
      summary: `Downloaded ${manifest.documentNumber} (${format.toUpperCase()}, v${manifest.version}).`,
    });

    const safeNum = manifest.documentNumber.replace(/[^a-zA-Z0-9_-]/g, "_");
    res.setHeader(
      "Content-Type",
      format === "pdf"
        ? "application/pdf"
        : "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    );
    res.setHeader("Content-Disposition", `attachment; filename="${safeNum}_v${manifest.version}.${format}"`);
    res.setHeader("Content-Length", buf.length);
    res.send(buf);
  } catch (err) {
    next(err);
  }
});

// Duplicate / Replacement Official Document Workflow
officialDocumentsRouter.post("/official-documents/:docId/duplicate", async (req, res, next) => {
  try {
    const { school, actorName } = await schoolOfAdmin(req.authUser!.id);
    const body = z
      .object({
        studentId: z.string().min(1),
        reason: z.string().trim().min(3, "A reason is required to issue a duplicate copy.").max(500),
        feeMode: z.enum(["NONE", "FULL_FEE", "PARTIAL_WAIVER", "FULL_WAIVER", "CUSTOM_FEE"]).default("NONE"),
        amountCents: z.number().int().min(0).max(100_000_00).optional(),
        discountCents: z.number().int().min(0).max(100_000_00).optional(),
        feeReason: z.string().trim().max(300).optional(),
      })
      .safeParse(req.body);

    if (!body.success) {
      throw new HttpError(400, body.error.issues[0]?.message || "Invalid duplicate document request.");
    }

    const manifest = await getOfficialDocumentManifest(school.id, body.data.studentId, String(req.params.docId));
    if (!manifest) throw new HttpError(404, "Official document was not found.");
    if (manifest.status !== "APPROVED") {
      throw new HttpError(400, "Only an APPROVED official document can have a duplicate copy issued.");
    }

    const { feeMode, reason } = body.data;
    const { baseAmountCents, discountCents, feeReason: validatedFeeReason } = validateDuplicateFeeInput({
      feeMode,
      amountCents: body.data.amountCents,
      discountCents: body.data.discountCents,
      feeReason: body.data.feeReason,
    });

    // Task 1: Server-side protection against double-charging an already-paid original document
    if (feeMode === "FULL_FEE" || feeMode === "CUSTOM_FEE") {
      const priorDupFeeIds = (manifest.duplicates || [])
        .map((d) => d.feeId)
        .filter((id): id is string => Boolean(id));

      const paidOriginalFee = await prisma.studentFee.findFirst({
        where: {
          schoolId: school.id,
          status: "PAID",
          cancelledAt: null,
          OR: [
            ...(priorDupFeeIds.length > 0 ? [{ id: { in: priorDupFeeIds } }] : []),
            ...(manifest.enrollmentId
              ? [
                  {
                    enrollmentId: manifest.enrollmentId,
                    type: "EXTERNAL_TRANSFER" as const,
                  },
                ]
              : []),
            {
              schoolId: school.id,
              type: "OTHER" as const,
              title: { contains: manifest.documentNumber },
            },
          ],
        },
        select: { id: true, invoiceNumber: true, title: true },
      });

      if (paidOriginalFee) {
        await writeAudit({
          schoolId: school.id,
          actorUserId: req.authUser!.id,
          action: "OFFICIAL_DOCUMENT_DUPLICATE_DOUBLE_CHARGE_BLOCKED",
          entityType: "OfficialDocument",
          entityId: manifest.id,
          summary: `Blocked duplicate charge (${feeMode}) for ${manifest.documentNumber}: original fee ${paidOriginalFee.invoiceNumber ?? paidOriginalFee.id} is already PAID.`,
        });
        throw new HttpError(
          409,
          `Original document fee (${paidOriginalFee.invoiceNumber ?? paidOriginalFee.title}) is already PAID. Use NONE or FULL_WAIVER to issue a replacement without double-charging.`,
        );
      }
    }

    // Concurrency-safe duplicate sequence number
    const dupSeq = await nextDocSeq(school.id, `dup:${manifest.id}`);
    const duplicateNumber = `DUP-${String(dupSeq).padStart(2, "0")}`;
    const now = new Date().toISOString();

    let createdFeeId: string | null = null;
    let createdInvoiceNumber: string | null = null;
    const netAmountCents =
      feeMode === "FULL_FEE" || feeMode === "CUSTOM_FEE"
        ? baseAmountCents
        : feeMode === "PARTIAL_WAIVER"
          ? baseAmountCents - discountCents
          : 0;

    if (netAmountCents > 0 && manifest.enrollmentId) {
      const feeCreated = await prisma.$transaction(async (tx) => {
        const seqRows = await tx.$queryRaw<Array<{ value: number }>>`
          INSERT INTO "IdSequence" ("id", "value") VALUES (${`invoice:dup:${school.id}`}, 1)
          ON CONFLICT ("id") DO UPDATE SET "value" = "IdSequence"."value" + 1
          RETURNING "value"
        `;
        const invSeq = Number(seqRows[0].value);
        const invoiceNumber = `DUP-INV-${school.code.toUpperCase()}-${String(invSeq).padStart(5, "0")}`;
        const enr = await tx.enrollment.findUnique({
          where: { id: manifest.enrollmentId! },
          select: { academicYearId: true },
        });
        if (!enr) throw new HttpError(404, "Enrollment not found for fee billing.");

        const feeTitle = `Duplicate Document Fee (${manifest.documentNumber} / ${duplicateNumber})`;
        const fee = await tx.studentFee.create({
          data: {
            organizationId: school.organizationId,
            schoolId: school.id,
            originSchoolId: school.id,
            collectionOwnerSchoolId: school.id,
            enrollmentId: manifest.enrollmentId!,
            academicYearId: enr.academicYearId,
            invoiceNumber,
            type: "OTHER",
            title: feeTitle,
            amount: Math.round(baseAmountCents / 100),
            amountCents: baseAmountCents,
            discountAmount: Math.round(discountCents / 100),
            discountCents,
            dueDate: new Date(),
            status: "UNPAID",
          },
        });

        await postJournalEntry(tx, {
          organizationId: school.organizationId,
          schoolId: school.id,
          sourceType: "INVOICE",
          sourceId: fee.id,
          description: `${feeTitle} (${invoiceNumber})`,
          postedByUserId: req.authUser!.id,
          lines: [
            { accountCode: "1100", debitCents: netAmountCents, memo: invoiceNumber },
            { accountCode: "4040", creditCents: netAmountCents, memo: feeTitle },
          ],
        });

        return fee;
      });
      createdFeeId = feeCreated.id;
      createdInvoiceNumber = feeCreated.invoiceNumber;
    }

    const dupId = createDocumentId();
    const dupRecord: DuplicateCopyRecord = {
      id: dupId,
      duplicateNumber,
      originalDocumentNumber: manifest.documentNumber,
      originalApprovedAt: manifest.approvedAt || manifest.updatedAt,
      duplicateIssuedAt: now,
      operatorUserId: req.authUser!.id,
      operatorName: actorName,
      reason,
      feeMode,
      feeId: createdFeeId,
      invoiceNumber: createdInvoiceNumber,
      feeAmountCents: baseAmountCents,
      discountCents,
      feeWaived: feeMode === "FULL_WAIVER",
      feeReason: validatedFeeReason,
      pdfFile: `${duplicateNumber}.pdf`,
      docxFile: `${duplicateNumber}.docx`,
    };

    const [pdfBuf, docxBuf] = await Promise.all([
      renderOfficialDocumentPdf(manifest, dupRecord),
      renderOfficialDocumentDocx(manifest, dupRecord),
    ]);

    await Promise.all([
      saveGeneratedDocumentFile(manifest, "pdf", pdfBuf, dupRecord.pdfFile),
      saveGeneratedDocumentFile(manifest, "docx", docxBuf, dupRecord.docxFile),
    ]);

    manifest.duplicates = [...(manifest.duplicates || []), dupRecord];
    manifest.updatedAt = now;
    await saveOfficialDocumentManifest(manifest);

    await writeAudit({
      schoolId: school.id,
      actorUserId: req.authUser!.id,
      action: "OFFICIAL_DOCUMENT_DUPLICATE_ISSUED",
      entityType: "OfficialDocument",
      entityId: manifest.id,
      summary: `Issued DUPLICATE COPY (${duplicateNumber}) of ${manifest.documentNumber} for ${manifest.snapshot.student.fullName}. Reason: ${reason}. FeeMode: ${feeMode}.`,
    });

    res.status(201).json({ manifest, duplicate: dupRecord });
  } catch (err) {
    next(err);
  }
});

officialDocumentsRouter.get("/official-documents/:docId/duplicate-download", async (req, res, next) => {
  try {
    const { school } = await schoolOfAdmin(req.authUser!.id);
    const studentId = String(req.query.studentId || "");
    const duplicateId = String(req.query.duplicateId || "");
    const format = String(req.query.format || "pdf").toLowerCase() === "docx" ? "docx" : "pdf";
    if (!studentId || !duplicateId) throw new HttpError(400, "studentId and duplicateId query parameters are required.");

    const manifest = await getOfficialDocumentManifest(school.id, studentId, String(req.params.docId));
    if (!manifest) throw new HttpError(404, "Official document was not found.");

    const dup = (manifest.duplicates || []).find((d) => d.id === duplicateId);
    if (!dup) throw new HttpError(404, "Duplicate copy record was not found.");

    const filename = format === "pdf" ? dup.pdfFile : dup.docxFile;
    let buf = await readGeneratedDocumentFile(manifest, filename);
    if (!buf) {
      buf = format === "pdf" ? await renderOfficialDocumentPdf(manifest, dup) : await renderOfficialDocumentDocx(manifest, dup);
    }

    await writeAudit({
      schoolId: school.id,
      actorUserId: req.authUser!.id,
      action: "OFFICIAL_DOCUMENT_DUPLICATE_DOWNLOADED",
      entityType: "OfficialDocument",
      entityId: manifest.id,
      summary: `Downloaded DUPLICATE COPY ${dup.duplicateNumber} of ${manifest.documentNumber} (${format.toUpperCase()}).`,
    });

    const safeNum = `${manifest.documentNumber}_${dup.duplicateNumber}`.replace(/[^a-zA-Z0-9_-]/g, "_");
    res.setHeader(
      "Content-Type",
      format === "pdf"
        ? "application/pdf"
        : "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    );
    res.setHeader("Content-Disposition", `attachment; filename="${safeNum}.${format}"`);
    res.setHeader("Content-Length", buf.length);
    res.send(buf);
  } catch (err) {
    next(err);
  }
});
