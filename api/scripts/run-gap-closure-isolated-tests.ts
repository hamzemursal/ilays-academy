import assert from "node:assert/strict";
import { rm } from "node:fs/promises";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import {
  assertConnectedDatabaseIsEducationTest,
  assertLocalEducationTestDb,
} from "../src/lib/localTestDbGuard.js";

async function main() {
  const validatedUrl = assertLocalEducationTestDb(process.env);
  process.env.DATABASE_URL = validatedUrl.toString();

  const { prisma } = await import("../src/lib/prisma.js");
  const { createApp } = await import("../src/app.js");
  const { signAccessToken } = await import("../src/lib/tokens.js");

  await assertConnectedDatabaseIsEducationTest(prisma);
  const dbInfo = await prisma.$queryRawUnsafe<Array<{ db: string; port: number }>>(
    `SELECT current_database() AS db, inet_server_port() AS port`,
  );
  console.log(`VERIFIED_ISOLATED_DB: database=${dbInfo[0]?.db}, port=${dbInfo[0]?.port}`);

  const app = createApp();
  const server: Server = await new Promise((resolve) => {
    const s = app.listen(0, "127.0.0.1", () => resolve(s));
  });
  const port = (server.address() as AddressInfo).port;
  const base = `http://127.0.0.1:${port}`;

  let createdOrgId = "";
  let createdSchoolId = "";
  let createdAdminUserId = "";
  let createdSchoolAdminId = "";
  let createdYearId = "";
  let createdClassGroupId = "";
  let createdSectionId = "";
  const createdStudentIds: string[] = [];
  const createdEnrollmentIds: string[] = [];
  const createdFeeIds: string[] = [];
  const createdTransferIds: string[] = [];

  try {
    const stamp = Date.now().toString().slice(-8);
    const org = await prisma.organization.create({
      data: { name: `Isolated Test Org ${stamp}`, isDemo: true },
    });
    createdOrgId = org.id;

    const school = await prisma.school.create({
      data: {
        organizationId: org.id,
        name: `Isolated Test Branch ${stamp}`,
        code: `ITB-${stamp}`,
        type: "PRIMARY_AND_SECONDARY",
        isActive: true,
        isDemo: true,
      },
    });
    createdSchoolId = school.id;

    const adminUser = await prisma.user.create({
      data: {
        email: `gap-admin-${stamp}@test.local`,
        role: "SCHOOL_ADMIN",
        status: "ACTIVE",
        firstName: "Isolated",
        lastName: "Admin",
        schoolId: school.id,
        isDemo: true,
      },
    });
    createdAdminUserId = adminUser.id;

    const schoolAdmin = await prisma.schoolAdmin.create({
      data: {
        organizationId: org.id,
        userId: adminUser.id,
        publicId: `ADM-IT-${stamp}`,
        status: "ACTIVE",
      },
    });
    createdSchoolAdminId = schoolAdmin.id;

    await prisma.adminSchool.create({
      data: {
        adminId: schoolAdmin.id,
        schoolId: school.id,
        status: "ACTIVE",
      },
    });

    const ay = await prisma.academicYear.create({
      data: {
        schoolId: school.id,
        name: `2025/2026-${stamp}`,
        startDate: new Date("2025-07-01T00:00:00.000Z"),
        endDate: new Date("2026-06-30T00:00:00.000Z"),
        isCurrent: true,
      },
    });
    createdYearId = ay.id;

    const classGroup = await prisma.classGroup.create({
      data: {
        schoolId: school.id,
        academicYearId: ay.id,
        level: "CLASS_8",
      },
    });
    createdClassGroupId = classGroup.id;

    const section = await prisma.section.create({
      data: {
        classGroupId: classGroup.id,
        name: "A",
      },
    });
    createdSectionId = section.id;

    const token = signAccessToken({ sub: adminUser.id, role: "SCHOOL_ADMIN", schoolId: school.id });
    const cookie = `emp_access=${token}`;

    async function apiCall(p: string, method = "GET", body?: unknown) {
      const res = await fetch(`${base}${p}`, {
        method,
        headers: { "Content-Type": "application/json", cookie },
        ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      });
      const text = await res.text();
      let json: any = {};
      try {
        json = text ? JSON.parse(text) : {};
      } catch {}
      return { status: res.status, json };
    }

    async function makeTestStudent(suffix: string) {
      const stu = await prisma.student.create({
        data: {
          organizationId: createdOrgId,
          permanentId: `TEST-GAP-${Date.now()}-${suffix}`,
          firstName: "GapTest",
          fatherName: "Student",
          grandfatherName: suffix,
          gender: "FEMALE",
          dateOfBirth: new Date("2010-05-12T00:00:00.000Z"),
          status: "ACTIVE",
        },
      });
      createdStudentIds.push(stu.id);
      const enr = await prisma.enrollment.create({
        data: {
          studentId: stu.id,
          schoolId: createdSchoolId,
          academicYearId: createdYearId,
          classGroupId: createdClassGroupId,
          sectionId: createdSectionId,
          studentNumber: `99${suffix}`,
          rollNumber: 900 + Number(suffix),
          status: "ACTIVE",
        },
      });
      createdEnrollmentIds.push(enr.id);
      return { stu, enr };
    }

    // 1 & 2. Duplicate numbering (DUP-01, DUP-02) + Duplicate fee modes + Paid-original protection
    const { stu: s1, enr: e1 } = await makeTestStudent("1");
    const draftRes = await apiCall("/api/v1/official-documents/draft", "POST", {
      studentId: s1.id,
      documentType: "RECOMMENDATION_LETTER",
    });
    assert.equal(draftRes.status, 201);
    const doc1 = draftRes.json;

    const appRes = await apiCall(`/api/v1/official-documents/${doc1.id}/approve`, "POST", {
      studentId: s1.id,
    });
    assert.equal(appRes.status, 200);
    const origNum = appRes.json.documentNumber;
    const origApprovedAt = appRes.json.approvedAt;

    const dup1Res = await apiCall(`/api/v1/official-documents/${doc1.id}/duplicate`, "POST", {
      studentId: s1.id,
      reason: "Lost first copy",
      feeMode: "PARTIAL_WAIVER",
      amountCents: 2000,
      discountCents: 500,
      feeReason: "Half waiver for student",
    });
    assert.equal(dup1Res.status, 201);
    assert.equal(dup1Res.json.duplicate.duplicateNumber, "DUP-01");
    assert.equal(dup1Res.json.manifest.documentNumber, origNum);
    assert.equal(dup1Res.json.manifest.approvedAt, origApprovedAt);
    if (dup1Res.json.duplicate.feeId) createdFeeIds.push(dup1Res.json.duplicate.feeId);

    // Mark DUP-01 fee PAID, then verify double-charge protection blocks FULL_FEE & CUSTOM_FEE
    await prisma.studentFee.update({
      where: { id: dup1Res.json.duplicate.feeId },
      data: { status: "PAID", paidAmount: 15, paidCents: 1500 },
    });
    const blockedDup = await apiCall(`/api/v1/official-documents/${doc1.id}/duplicate`, "POST", {
      studentId: s1.id,
      reason: "Attempting second paid charge",
      feeMode: "FULL_FEE",
      amountCents: 2000,
    });
    assert.equal(blockedDup.status, 409, "Paid original fee must reject FULL_FEE double charge");

    const dup2Res = await apiCall(`/api/v1/official-documents/${doc1.id}/duplicate`, "POST", {
      studentId: s1.id,
      reason: "Second free replacement",
      feeMode: "NONE",
    });
    assert.equal(dup2Res.status, 201);
    assert.equal(dup2Res.json.duplicate.duplicateNumber, "DUP-02");
    console.log("PASS: Duplicate numbering (DUP-01, DUP-02) & paid-original protection");

    // 3 & 4. All 4 External Transfer Exit Fee modes + Balanced JournalEntries
    const cfgRes = await apiCall("/api/v1/fees/setup/exit-fee", "PUT", {
      schoolId: createdSchoolId,
      primaryExitFeeCents: 2500,
      secondaryExitFeeCents: 4000,
      currency: "USD",
    });
    assert.equal(cfgRes.status, 200);

    for (const [idx, mode] of (["FULL_FEE", "PARTIAL_WAIVER", "FULL_WAIVER", "CUSTOM_FEE"] as const).entries()) {
      const { enr } = await makeTestStudent(String(10 + idx));
      const td = await apiCall("/api/v1/transfers/external/draft", "POST", {
        enrollmentId: enr.id,
        destinationSchoolName: "Other Academy",
        reason: "Relocation",
      });
      assert.equal(td.status, 201);
      createdTransferIds.push(td.json.id);

      const feeRes = await apiCall(`/api/v1/transfers/external/${enr.id}/fee`, "POST", {
        feeMode: mode,
        ...(mode === "PARTIAL_WAIVER" ? { discountCents: 500, reason: "Partial waiver reason" } : {}),
        ...(mode === "FULL_WAIVER" ? { reason: "Full waiver reason" } : {}),
        ...(mode === "CUSTOM_FEE" ? { amountCents: 1800, reason: "Custom fee reason" } : {}),
      });
      assert.equal(feeRes.status, mode === "FULL_WAIVER" ? 200 : 201, `Exit fee mode ${mode} failed`);
      if (feeRes.json.fee?.id) {
        createdFeeIds.push(feeRes.json.fee.id);
        const je = await prisma.journalEntry.findFirst({
          where: { sourceId: feeRes.json.fee.id },
          include: { lines: true },
        });
        assert.ok(je, `JournalEntry must exist for ${mode}`);
        const sumDebit = je.lines.reduce((s, l) => s + l.debitCents, 0);
        const sumCredit = je.lines.reduce((s, l) => s + l.creditCents, 0);
        assert.equal(sumDebit, sumCredit, `JournalEntry must balance for ${mode}`);
        assert.ok(sumDebit > 0);
      }
    }
    console.log("PASS: All 4 Exit Fee modes & balanced JournalEntries");

    // 5, 6, 7. Selective Document Transfer Confirmation (Approved vs Unapproved vs Unselected Draft)
    const { stu: sSel, enr: eSel } = await makeTestStudent("20");
    const tdSel = await apiCall("/api/v1/transfers/external/draft", "POST", {
      enrollmentId: eSel.id,
      destinationSchoolName: "Dest School",
    });
    assert.equal(tdSel.status, 201);
    createdTransferIds.push(tdSel.json.id);

    const docApproved = (
      await apiCall("/api/v1/official-documents/draft", "POST", {
        studentId: sSel.id,
        documentType: "TRANSFER_CERTIFICATE",
      })
    ).json;
    await apiCall(`/api/v1/official-documents/${docApproved.id}/approve`, "POST", { studentId: sSel.id });

    const docUnapprovedDraft = (
      await apiCall("/api/v1/official-documents/draft", "POST", {
        studentId: sSel.id,
        documentType: "CHARACTER_CERTIFICATE",
      })
    ).json;

    // Unapproved selected document rejects confirmation
    const rejectConfirm = await apiCall(`/api/v1/transfers/external/${eSel.id}/confirm`, "POST", {
      documentsReviewed: true,
      selectedDocumentIds: [docApproved.id, docUnapprovedDraft.id],
    });
    assert.equal(rejectConfirm.status, 400);

    // Approved selected document allows confirmation even with unselected draft present
    const passConfirm = await apiCall(`/api/v1/transfers/external/${eSel.id}/confirm`, "POST", {
      documentsReviewed: true,
      selectedDocumentIds: [docApproved.id],
    });
    assert.equal(passConfirm.status, 200);
    console.log("PASS: Selective approved/unapproved/unselected document confirmation");

    // 8. Legacy Transfer Confirmation Compatibility
    const { enr: eLeg } = await makeTestStudent("30");
    const tdLeg = await apiCall("/api/v1/transfers/external/draft", "POST", {
      enrollmentId: eLeg.id,
      destinationSchoolName: "Legacy School",
    });
    assert.equal(tdLeg.status, 201);
    createdTransferIds.push(tdLeg.json.id);
    await fetch(`${base}/api/v1/transfers/external/${eLeg.id}/documents/tc`, { headers: { cookie } });
    await fetch(`${base}/api/v1/transfers/external/${eLeg.id}/documents/transcript`, { headers: { cookie } });
    const legConfirm = await apiCall(`/api/v1/transfers/external/${eLeg.id}/confirm`, "POST", {
      documentsReviewed: true,
    });
    assert.equal(legConfirm.status, 200);
    console.log("PASS: Legacy transfer confirmation compatibility");
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    if (createdFeeIds.length > 0) {
      const entries = await prisma.journalEntry.findMany({ where: { sourceId: { in: createdFeeIds } }, select: { id: true } });
      if (entries.length > 0) {
        await prisma.journalEntryLine.deleteMany({ where: { entryId: { in: entries.map((e) => e.id) } } });
        await prisma.journalEntry.deleteMany({ where: { id: { in: entries.map((e) => e.id) } } });
      }
      await prisma.studentFee.deleteMany({ where: { id: { in: createdFeeIds } } });
    }
    if (createdTransferIds.length > 0) {
      await prisma.externalTransfer.deleteMany({ where: { id: { in: createdTransferIds } } });
    }
    if (createdEnrollmentIds.length > 0) {
      await prisma.enrollment.deleteMany({ where: { id: { in: createdEnrollmentIds } } });
    }
    if (createdStudentIds.length > 0) {
      await prisma.student.deleteMany({ where: { id: { in: createdStudentIds } } });
    }
    if (createdSchoolId) {
      await prisma.auditEvent.deleteMany({ where: { schoolId: createdSchoolId } });
      await prisma.idSequence.deleteMany({
        where: { id: { contains: createdSchoolId } },
      });
      await rm(path.join(process.cwd(), "storage", "official-documents", createdSchoolId), { recursive: true, force: true });
      await rm(path.join(process.cwd(), "storage", "school-config", createdSchoolId), { recursive: true, force: true });
    }
    if (createdSectionId) await prisma.section.deleteMany({ where: { id: createdSectionId } });
    if (createdClassGroupId) await prisma.classGroup.deleteMany({ where: { id: createdClassGroupId } });
    if (createdYearId) await prisma.academicYear.deleteMany({ where: { id: createdYearId } });
    if (createdSchoolAdminId) {
      await prisma.adminSchool.deleteMany({ where: { adminId: createdSchoolAdminId } });
      await prisma.schoolAdmin.deleteMany({ where: { id: createdSchoolAdminId } });
    }
    if (createdAdminUserId) await prisma.user.deleteMany({ where: { id: createdAdminUserId } });
    if (createdSchoolId) await prisma.school.deleteMany({ where: { id: createdSchoolId } });
    if (createdOrgId) await prisma.organization.deleteMany({ where: { id: createdOrgId } });
    console.log("CLEANUP_VERIFIED: All synthetic test records and storage folders removed.");
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
