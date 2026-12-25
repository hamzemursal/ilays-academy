import assert from "node:assert/strict";
import { rm } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { getBrandingAvailability, getBrandingAssetBuffer } from "./lib/branding.js";
import { validateDuplicateFeeInput } from "./routes/officialDocuments.js";
import {
  getBranchDocumentIssuanceFeeConfig,
  saveBranchDocumentIssuanceFeeConfig,
} from "./lib/documentIssuanceFeeConfig.js";
import {
  getBranchExitFeeConfig,
  resolveStandardExitFeeCents,
  saveBranchExitFeeConfig,
} from "./lib/exitFeeConfig.js";
import {
  buildDefaultEditableFields,
  createDocumentId,
  OFFICIAL_DOCUMENT_TYPES,
  readGeneratedDocumentFile,
  renderOfficialDocumentDocx,
  renderOfficialDocumentPdf,
  saveGeneratedDocumentFile,
  saveOfficialDocumentManifest,
  getOfficialDocumentManifest,
  type DuplicateCopyRecord,
  type OfficialDocumentManifest,
  type VerifiedStudentDocumentContext,
} from "./lib/officialDocuments.js";

function makeSampleContext(): VerifiedStudentDocumentContext {
  return {
    school: {
      id: "__test_school_docs__",
      name: "Ilays Academy Baaraan",
      code: "BAR-01",
      address: "Laascaanood, Sool",
      contactPhone: "+252-63-0000000",
      contactEmail: "baaraan@ilays.edu",
    },
    student: {
      id: "__test_student_docs__",
      permanentId: "STU-26-P-000999",
      secondaryPermanentId: null,
      fullName: "Amina Hassan Ali",
      gender: "FEMALE",
      dateOfBirth: "2010-05-12T00:00:00.000Z",
      status: "ACTIVE",
      guardianName: "Hassan Ali",
      guardianPhone: "+252-63-1111111",
      guardianRelationship: "FATHER",
    },
    currentEnrollment: {
      enrollmentId: "enr-1",
      academicYearId: "ay-1",
      academicYearName: "2025/2026",
      isCurrentYear: true,
      schoolName: "Ilays Academy Baaraan",
      classLevel: "FORM_4",
      classLabel: "Form 4",
      sectionName: "A",
      enrollmentStatus: "ACTIVE",
      rollNumber: 1,
      studentNumber: "00099",
      term1: {
        term: "TERM_1",
        label: "Term 1",
        published: true,
        average: 88,
        obtained: 176,
        possible: 200,
        subjects: [
          { subject: "Mathematics", marks: 90, maxMarks: 100, percentage: 90, isAbsent: false },
          { subject: "English", marks: 86, maxMarks: 100, percentage: 86, isAbsent: false },
        ],
      },
      term2: {
        term: "TERM_2",
        label: "Term 2",
        published: true,
        average: 92,
        obtained: 184,
        possible: 200,
        subjects: [
          { subject: "Mathematics", marks: 94, maxMarks: 100, percentage: 94, isAbsent: false },
          { subject: "English", marks: 90, maxMarks: 100, percentage: 90, isAbsent: false },
        ],
      },
      annualAverage: 90,
    },
    academicHistory: [],
    financialClearance: {
      totalInvoiced: 600,
      totalPaid: 600,
      outstandingBalance: 0,
      isCleared: true,
    },
  };
}

test("Branding asset ilays-academy-logo.png loads and caches cleanly", async () => {
  const availability = await getBrandingAvailability();
  assert.equal(availability.logo, true, "Horizontal logo must be available");
  const logoBuf = await getBrandingAssetBuffer("logo");
  assert.ok(logoBuf && logoBuf.length === 842481, "Expected exact 842,481 byte PNG buffer");
  assert.equal(logoBuf.subarray(0, 4).toString("hex"), "89504e47");
});

test("All 7 Official Document Types generate valid A4 PDF and DOCX with logo and versioning", async () => {
  const ctx = makeSampleContext();
  ctx.academicHistory = [ctx.currentEnrollment!];

  const tempRoot = path.join(process.cwd(), "storage", "official-documents", ctx.school.id);
  try {
    for (const docType of OFFICIAL_DOCUMENT_TYPES) {
      const docId = createDocumentId();
      const manifest: OfficialDocumentManifest = {
        id: docId,
        schoolId: ctx.school.id,
        studentId: ctx.student.id,
        enrollmentId: ctx.currentEnrollment?.enrollmentId ?? null,
        documentType: docType,
        documentNumber: `TEST-${docType}-00001`,
        status: "DRAFT",
        version: 1,
        editableFields: buildDefaultEditableFields(docType, ctx),
        snapshot: ctx,
        versions: [{ version: 1, status: "DRAFT", updatedAt: new Date().toISOString(), updatedByName: "Test Admin" }],
        createdByUserId: "u-1",
        createdByName: "Test Admin",
        approvedByUserId: null,
        approvedByName: null,
        approvedAt: null,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };

      const draftPdf = await renderOfficialDocumentPdf(manifest);
      assert.equal(draftPdf.subarray(0, 5).toString("ascii"), "%PDF-", `${docType} PDF must start with %PDF-`);

      const draftDocx = await renderOfficialDocumentDocx(manifest);
      assert.equal(draftDocx.subarray(0, 2).toString("ascii"), "PK", `${docType} DOCX must be a valid OOXML ZIP`);
      assert.ok(draftDocx.includes(Buffer.from("word/media/")), `${docType} DOCX must embed the PNG logo media`);

      // Simulate approval & persistence
      manifest.status = "APPROVED";
      manifest.approvedByName = "Test Admin";
      manifest.approvedAt = new Date().toISOString();
      const pdfFile = await saveGeneratedDocumentFile(manifest, "pdf", draftPdf);
      const docxFile = await saveGeneratedDocumentFile(manifest, "docx", draftDocx);
      await saveOfficialDocumentManifest(manifest);

      const loaded = await getOfficialDocumentManifest(ctx.school.id, ctx.student.id, docId);
      assert.ok(loaded && loaded.status === "APPROVED");
      const persistedPdf = await readGeneratedDocumentFile(loaded, pdfFile);
      const persistedDocx = await readGeneratedDocumentFile(loaded, docxFile);
      assert.ok(persistedPdf && persistedPdf.length === draftPdf.length);
      assert.ok(persistedDocx && persistedDocx.length === draftDocx.length);

      // Test Duplicate Copy rendering & metadata preservation on first doc
      if (docType === "TRANSFER_CERTIFICATE") {
        const dupRecord: DuplicateCopyRecord = {
          id: "dup-1",
          duplicateNumber: "DUP-01",
          originalDocumentNumber: manifest.documentNumber,
          originalApprovedAt: manifest.approvedAt!,
          duplicateIssuedAt: new Date().toISOString(),
          operatorUserId: "u-1",
          operatorName: "Test Admin",
          reason: "Student lost original copy",
          feeMode: "NONE",
          feeId: null,
          invoiceNumber: null,
          feeAmountCents: 0,
          discountCents: 0,
          feeWaived: false,
          feeReason: null,
          pdfFile: "DUP-01.pdf",
          docxFile: "DUP-01.docx",
        };
        const dupPdf = await renderOfficialDocumentPdf(manifest, dupRecord);
        const dupDocx = await renderOfficialDocumentDocx(manifest, dupRecord);
        assert.equal(dupPdf.subarray(0, 5).toString("ascii"), "%PDF-");
        assert.equal(dupDocx.subarray(0, 2).toString("ascii"), "PK");
        assert.equal(manifest.documentNumber, `TEST-${docType}-00001`);
      }
    }
  } finally {
    await rm(tempRoot, { recursive: true, force: true });
  }
});

test("Branch-specific Primary & Secondary Exit Fee config saves atomically and resolves by level", async () => {
  const testSchoolA = "__test_exit_cfg_a__";
  const testSchoolB = "__test_exit_cfg_b__";
  const dirA = path.join(process.cwd(), "storage", "school-config", testSchoolA);
  const dirB = path.join(process.cwd(), "storage", "school-config", testSchoolB);
  try {
    await saveBranchExitFeeConfig({
      schoolId: testSchoolA,
      primaryExitFeeCents: 1500,
      secondaryExitFeeCents: 3000,
      currency: "USD",
      updatedAt: new Date().toISOString(),
      updatedByUserId: "u-1",
      updatedByName: "Admin A",
    });
    const loadedA = await getBranchExitFeeConfig(testSchoolA);
    const loadedB = await getBranchExitFeeConfig(testSchoolB);
    assert.equal(resolveStandardExitFeeCents(loadedA, "CLASS_8"), 1500);
    assert.equal(resolveStandardExitFeeCents(loadedA, "FORM_4"), 3000);
    assert.equal(loadedB.primaryExitFeeCents, 0, "School B config must stay isolated from School A");
  } finally {
    await rm(dirA, { recursive: true, force: true });
    await rm(dirB, { recursive: true, force: true });
  }
});

test("Duplicate CUSTOM_FEE requires mandatory feeReason (min 5 chars)", () => {
  assert.throws(
    () => validateDuplicateFeeInput({ feeMode: "CUSTOM_FEE", amountCents: 1500 }),
    /mandatory fee reason/i,
  );
  assert.throws(
    () => validateDuplicateFeeInput({ feeMode: "CUSTOM_FEE", amountCents: 1500, feeReason: "abcd" }),
    /mandatory fee reason/i,
  );
  const valid = validateDuplicateFeeInput({
    feeMode: "CUSTOM_FEE",
    amountCents: 1500,
    feeReason: "Approved custom replacement fee",
  });
  assert.equal(valid.baseAmountCents, 1500);
  assert.equal(valid.feeReason, "Approved custom replacement fee");
});

test("Branch-specific Official Document Issuance Fee config saves atomically and defaults to 0", async () => {
  const schoolA = `test-docfee-a-${Date.now()}`;
  const schoolB = `test-docfee-b-${Date.now()}`;
  const dirA = path.join(process.cwd(), "storage", "school-config", schoolA);
  try {
    const defB = await getBranchDocumentIssuanceFeeConfig(schoolB);
    assert.equal(defB.amountCents, 0);

    await saveBranchDocumentIssuanceFeeConfig({
      schoolId: schoolA,
      amountCents: 1000,
      currency: "USD",
      updatedAt: new Date().toISOString(),
      updatedByUserId: "u1",
      updatedByName: "Admin A",
    });

    const loadedA = await getBranchDocumentIssuanceFeeConfig(schoolA);
    assert.equal(loadedA.amountCents, 1000);
    assert.equal(loadedA.currency, "USD");
  } finally {
    await rm(dirA, { recursive: true, force: true });
  }
});
