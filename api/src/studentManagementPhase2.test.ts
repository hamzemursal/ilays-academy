import assert from "node:assert/strict";
import test from "node:test";
import type { Server } from "node:http";
import { createApp } from "./app.js";
import { prisma } from "./lib/prisma.js";
import { signAccessToken } from "./lib/tokens.js";

test("Phase 2: Student Registration, Payments, Approvals, Fee Preview, Drafts, Audit & Document Preview", async () => {
  let server: Server | null = null;
  let org: any = null;
  let schoolA: any = null;
  let schoolB: any = null;
  let ayA: any = null;
  let cgA: any = null;
  let secA: any = null;
  let adminA: any = null;
  let adminB: any = null;
  let centralAcct: any = null;
  let superAdmin: any = null;
  let teacherUser: any = null;

  const createdStudentIds: string[] = [];
  const createdGuardianIds: string[] = [];

  try {
    const app = createApp();
    const port = 4233;
    await new Promise<void>((resolve) => {
      server = app.listen(port, () => resolve());
    });
    const base = `http://localhost:${port}`;
    const stamp = Date.now().toString().slice(-8);

    org = await prisma.organization.create({ data: { name: `Phase2 Org ${stamp}`, isDemo: true } });
    schoolA = await prisma.school.create({
      data: {
        organizationId: org.id,
        name: `Phase2 School A ${stamp}`,
        code: `P2A${stamp.slice(-3)}`,
        type: "PRIMARY_AND_SECONDARY",
        isActive: true,
        isDemo: true,
      },
    });
    schoolB = await prisma.school.create({
      data: {
        organizationId: org.id,
        name: `Phase2 School B ${stamp}`,
        code: `P2B${stamp.slice(-3)}`,
        type: "PRIMARY_AND_SECONDARY",
        isActive: true,
        isDemo: true,
      },
    });

    ayA = await prisma.academicYear.create({
      data: {
        schoolId: schoolA.id,
        name: `P2-${stamp}`,
        startDate: new Date("2026-07-01T00:00:00.000Z"),
        endDate: new Date("2027-06-30T00:00:00.000Z"),
        isCurrent: true,
      },
    });
    cgA = await prisma.classGroup.create({
      data: { schoolId: schoolA.id, academicYearId: ayA.id, level: "CLASS_5" },
    });
    secA = await prisma.section.create({
      data: { classGroupId: cgA.id, name: "A" },
    });

    // Monthly tuition $50, admission $25, chargeable Aug..May (July non-chargeable)
    await prisma.classFeeStructure.create({
      data: {
        schoolId: schoolA.id,
        academicYearId: ayA.id,
        classGroupId: cgA.id,
        monthlyFee: 50,
        admissionFee: 25,
        examFee: 0,
        chargeableMonths: [
          "AUGUST",
          "SEPTEMBER",
          "OCTOBER",
          "NOVEMBER",
          "DECEMBER",
          "JANUARY",
          "FEBRUARY",
          "MARCH",
          "APRIL",
          "MAY",
        ],
        chargeAdmissionMonth: true,
        dueDayOfMonth: 5,
      },
    });

    adminA = await prisma.user.create({
      data: {
        email: `p2-adminA-${stamp}@test.local`,
        firstName: "Admin",
        lastName: "A",
        role: "SCHOOL_ADMIN",
        schoolId: schoolA.id,
        status: "ACTIVE",
        isDemo: true,
      },
    });
    const saA = await prisma.schoolAdmin.create({
      data: {
        organizationId: org.id,
        userId: adminA.id,
        publicId: `SA-P2-${stamp}`,
        status: "ACTIVE",
      },
    });
    await prisma.adminSchool.create({
      data: { adminId: saA.id, schoolId: schoolA.id, status: "ACTIVE" },
    });
    adminB = await prisma.user.create({
      data: {
        email: `p2-adminB-${stamp}@test.local`,
        firstName: "Admin",
        lastName: "B",
        role: "SCHOOL_ADMIN",
        schoolId: schoolB.id,
        status: "ACTIVE",
        isDemo: true,
      },
    });
    centralAcct = await prisma.user.create({
      data: {
        email: `p2-acct-${stamp}@test.local`,
        firstName: "Central",
        lastName: "Acct",
        role: "ACCOUNTANT",
        schoolId: null,
        status: "ACTIVE",
        isDemo: true,
      },
    });
    await prisma.accountant.create({
      data: {
        organizationId: org.id,
        userId: centralAcct.id,
        publicId: `ACC-P2-${stamp}`,
        phone: "+252610000001",
        status: "ACTIVE",
      },
    });
    superAdmin = await prisma.user.create({
      data: {
        email: `p2-super-${stamp}@test.local`,
        firstName: "Super",
        lastName: "Admin",
        role: "SUPER_ADMIN",
        schoolId: schoolA.id,
        status: "ACTIVE",
        isDemo: true,
      },
    });
    teacherUser = await prisma.user.create({
      data: {
        email: `p2-teacher-${stamp}@test.local`,
        firstName: "Teacher",
        lastName: "One",
        role: "TEACHER",
        schoolId: schoolA.id,
        status: "ACTIVE",
        isDemo: true,
      },
    });

    const tAdminA = signAccessToken({ sub: adminA.id, role: "SCHOOL_ADMIN", schoolId: schoolA.id });
    const tAdminB = signAccessToken({ sub: adminB.id, role: "SCHOOL_ADMIN", schoolId: schoolB.id });
    const tAcct = signAccessToken({ sub: centralAcct.id, role: "ACCOUNTANT", schoolId: schoolA.id });
    const tSuper = signAccessToken({ sub: superAdmin.id, role: "SUPER_ADMIN", schoolId: schoolA.id });
    const tTeacher = signAccessToken({ sub: teacherUser.id, role: "TEACHER", schoolId: schoolA.id });

    async function reqJson(path: string, token: string, init: RequestInit = {}) {
      const res = await fetch(`${base}${path}`, {
        ...init,
        headers: {
          "Content-Type": "application/json",
          Cookie: `emp_access=${token}`,
          ...(init.headers ?? {}),
        },
      });
      const json = await res.json().catch(() => null);
      return { status: res.status, json };
    }

    // 1. DRAFTS: save, retrieve, cross-branch isolation, zero Student/Fee/Journal side effects, delete
    const draftSave = await reqJson("/api/v1/student-drafts", tAdminA, {
      method: "POST",
      body: JSON.stringify({
        title: "Halima Draft",
        payload: { firstName: "Halima", fatherName: "Warsame", nationality: "Somali" },
      }),
    });
    assert.equal(draftSave.status, 201);
    const draftId = draftSave.json.id;

    const draftListA = await reqJson("/api/v1/student-drafts", tAdminA);
    assert.equal(draftListA.status, 200);
    assert.equal(draftListA.json.drafts.length, 1);

    const draftListB = await reqJson("/api/v1/student-drafts", tAdminB);
    assert.equal(draftListB.status, 200);
    assert.equal(draftListB.json.drafts.length, 0);

    const delByB = await reqJson(`/api/v1/student-drafts/${draftId}`, tAdminB, { method: "DELETE" });
    assert.equal(delByB.status, 404);

    assert.equal(await prisma.student.count({ where: { organizationId: org.id } }), 0);

    const delByA = await reqJson(`/api/v1/student-drafts/${draftId}`, tAdminA, { method: "DELETE" });
    assert.equal(delByA.status, 200);

    // 2. FEE PREVIEW: Read-only parity + non-chargeable admission month check
    const previewSep = await reqJson(
      `/api/v1/placement/fee-preview?academicYearId=${ayA.id}&classGroupId=${cgA.id}&sectionId=${secA.id}&admissionDate=2026-09-15&arrangementType=FREE_EDUCATION`,
      tAdminA,
    );
    assert.equal(previewSep.status, 200);
    assert.equal(previewSep.json.configured, true);
    assert.equal(previewSep.json.monthlyFee, 50);
    assert.equal(previewSep.json.admissionFee, 25);
    assert.equal(previewSep.json.admissionMonthLabel, "September 2026");
    assert.equal(previewSep.json.isAdmissionMonthBilled, true);
    assert.equal(previewSep.json.requiresApproval, true);
    assert.equal(previewSep.json.initialSchedule.length, 9); // Sep..May
    assert.equal(previewSep.json.initialTuitionTotal, 450);
    assert.equal(previewSep.json.approvedTuitionTotal, 0);

    const previewJul = await reqJson(
      `/api/v1/placement/fee-preview?academicYearId=${ayA.id}&classGroupId=${cgA.id}&sectionId=${secA.id}&admissionDate=2026-07-15`,
      tAdminA,
    );
    assert.equal(previewJul.status, 200);
    assert.equal(previewJul.json.admissionMonthLabel, "July 2026");
    assert.equal(previewJul.json.isAdmissionMonthBilled, false);

    // 3. PARTIAL FIRST-MONTH PAYMENT ($20 of $50 -> $30 remaining, receipt + balanced JournalEntry)
    const regPartial = await reqJson("/api/v1/students", tAdminA, {
      method: "POST",
      body: JSON.stringify({
        firstName: "Amina",
        fatherName: "Hassan",
        grandfatherName: "Nur",
        gender: "FEMALE",
        dateOfBirth: "2014-05-01",
        admissionDate: "2026-09-15",
        nationality: "Somali",
        placeOfBirth: "Hargeisa",
        address: "26 June District",
        emergencyContactName: "Hassan Nur",
        emergencyContactPhone: "+252634000001",
        academicYearId: ayA.id,
        sectionId: secA.id,
        feeSetup: { arrangementType: "NORMAL", admissionFeeDecision: "UNPAID", firstMonthDecision: "CHARGE_FULL" },
        firstMonthPayment: {
          amountCents: 2000,
          paymentMethod: "ZAAD",
          transactionRef: `ZAAD-${stamp}`,
          idempotencyKey: `fmp-${stamp}`,
        },
      }),
    });
    assert.equal(regPartial.status, 201);
    createdStudentIds.push(regPartial.json.id);

    const sepFee = await prisma.studentFee.findFirst({
      where: { enrollment: { studentId: regPartial.json.id }, type: "TUITION", billingMonth: "September 2026" },
      include: { payments: { include: { allocations: true } } },
    });
    assert.ok(sepFee);
    assert.equal(sepFee.status, "PARTIALLY_PAID");
    assert.equal(sepFee.paidCents, 2000);
    assert.equal(sepFee.amountCents - sepFee.paidCents, 3000);
    assert.equal(sepFee.payments.length, 1);
    assert.match(sepFee.payments[0].receiptNumber, /^RCP-/);
    assert.equal(sepFee.payments[0].allocations[0].paymentMethod, "ZAAD");

    const jLines = await prisma.journalEntryLine.findMany({
      where: { entry: { sourceType: "PAYMENT", sourceId: sepFee.payments[0].id } },
    });
    const deb = jLines.reduce((s, l) => s + l.debitCents, 0);
    const cred = jLines.reduce((s, l) => s + l.creditCents, 0);
    assert.equal(deb, 2000);
    assert.equal(cred, 2000);

    // Overpayment, zero payment, idempotency replay & unauthorized payment checks
    const zeroPay = await reqJson(`/api/v1/fees/${sepFee.id}/payments`, tAdminA, {
      method: "POST",
      body: JSON.stringify({ amountCents: 0, paymentMethod: "CASH" }),
    });
    assert.equal(zeroPay.status, 400);

    const overPay = await reqJson(`/api/v1/fees/${sepFee.id}/payments`, tAdminA, {
      method: "POST",
      body: JSON.stringify({ amountCents: 4000, paymentMethod: "CASH" }),
    });
    assert.equal(overPay.status, 409);

    const replayPay = await reqJson(`/api/v1/fees/${sepFee.id}/payments`, tAdminA, {
      method: "POST",
      body: JSON.stringify({ amountCents: 1000, paymentMethod: "CASH", idempotencyKey: `idem-pay-${stamp}` }),
    });
    assert.equal(replayPay.status, 201);
    const replayPay2 = await reqJson(`/api/v1/fees/${sepFee.id}/payments`, tAdminA, {
      method: "POST",
      body: JSON.stringify({ amountCents: 1000, paymentMethod: "CASH", idempotencyKey: `idem-pay-${stamp}` }),
    });
    assert.equal(replayPay2.status, 200);
    assert.equal(replayPay2.json.idempotentReplay, true);

    const teacherPay = await reqJson(`/api/v1/fees/${sepFee.id}/payments`, tTeacher, {
      method: "POST",
      body: JSON.stringify({ amountCents: 500, paymentMethod: "CASH" }),
    });
    assert.equal(teacherPay.status, 403);

    const branchBPay = await reqJson(`/api/v1/fees/${sepFee.id}/payments`, tAdminB, {
      method: "POST",
      body: JSON.stringify({ amountCents: 500, paymentMethod: "CASH" }),
    });
    assert.equal(branchBPay.status, 403);

    // 4. NON-CHARGEABLE ADMISSION MONTH: WAIVE_FIRST_MONTH must NOT shift to August 2026
    const regJul = await reqJson("/api/v1/students", tAdminA, {
      method: "POST",
      body: JSON.stringify({
        firstName: "Bilal",
        fatherName: "Omar",
        grandfatherName: "Ali",
        gender: "MALE",
        dateOfBirth: "2014-02-01",
        admissionDate: "2026-07-15",
        academicYearId: ayA.id,
        sectionId: secA.id,
        feeSetup: {
          arrangementType: "NORMAL",
          admissionFeeDecision: "UNPAID",
          firstMonthDecision: "WAIVE_FIRST_MONTH",
          firstMonthReason: "July attempt",
        },
      }),
    });
    assert.equal(regJul.status, 201);
    createdStudentIds.push(regJul.json.id);
    const julMidDecisions = await prisma.midMonthAdmissionDecision.count({
      where: { studentId: regJul.json.id },
    });
    assert.equal(julMidDecisions, 0);

    // 5. APPROVAL RETROACTIVE ADJUSTMENTS (PARTIAL_DISCOUNT 50% with 1 PAID invoice untouched)
    const regDisc = await reqJson("/api/v1/students", tAdminA, {
      method: "POST",
      body: JSON.stringify({
        firstName: "Khadija",
        fatherName: "Abdi",
        grandfatherName: "Farah",
        gender: "FEMALE",
        dateOfBirth: "2014-03-01",
        admissionDate: "2026-09-01",
        academicYearId: ayA.id,
        sectionId: secA.id,
        feeSetup: {
          arrangementType: "PARTIAL_DISCOUNT",
          discountPercent: 50,
          arrangementReason: "Sibling scholarship",
          admissionFeeDecision: "UNPAID",
          firstMonthDecision: "CHARGE_FULL",
        },
        firstMonthPayment: { amountCents: 5000, paymentMethod: "CASH" }, // Sep fully PAID before approval
      }),
    });
    assert.equal(regDisc.status, 201);
    createdStudentIds.push(regDisc.json.id);

    const discReq = await prisma.feeApprovalRequest.findFirst({
      where: { studentId: regDisc.json.id, requestType: "INDIVIDUAL_DISCOUNT" },
    });
    assert.ok(discReq);
    assert.equal(discReq.status, "PENDING_CENTRAL_ACCOUNTANT");

    // Pending approval: Oct 2026 must still be $50 UNPAID
    const octBefore = await prisma.studentFee.findFirst({
      where: { enrollment: { studentId: regDisc.json.id }, billingMonth: "October 2026" },
    });
    assert.equal(octBefore?.discountCents, 0);

    // Advance Central Accountant -> PENDING_SUPER_ADMIN
    const advAcct = await reqJson(`/api/v1/fee-approvals/${discReq.id}/advance`, tAcct, {
      method: "POST",
      body: JSON.stringify({ note: "Verified" }),
    });
    assert.equal(advAcct.status, 200);
    assert.equal(advAcct.json.status, "PENDING_SUPER_ADMIN");

    // Final Super Admin Approval -> Oct..May adjusted to $25 discount, Sep PAID untouched!
    const advSuper = await reqJson(`/api/v1/fee-approvals/${discReq.id}/advance`, tSuper, {
      method: "POST",
      body: JSON.stringify({ note: "Approved 50%" }),
    });
    assert.equal(advSuper.status, 200);
    assert.equal(advSuper.json.status, "APPROVED");

    const sepAfter = await prisma.studentFee.findFirst({
      where: { enrollment: { studentId: regDisc.json.id }, billingMonth: "September 2026" },
    });
    const octAfter = await prisma.studentFee.findFirst({
      where: { enrollment: { studentId: regDisc.json.id }, billingMonth: "October 2026" },
    });
    assert.equal(sepAfter?.status, "PAID");
    assert.equal(sepAfter?.discountCents, 0);
    assert.equal(octAfter?.discountCents, 2500);
    assert.equal(octAfter?.status, "UNPAID");

    // Repeated approval must fail (409)
    const repeatAdv = await reqJson(`/api/v1/fee-approvals/${discReq.id}/advance`, tSuper, {
      method: "POST",
      body: JSON.stringify({}),
    });
    assert.equal(repeatAdv.status, 409);

    // 6. BALANCE CONSISTENCY, UPDATE AUDIT, GUARDIAN CREATE+LINK, HARD-DELETE GUARD & DOC PREVIEW
    const profRes = await reqJson(`/api/v1/students/${regPartial.json.id}`, tAdminA);
    const finProfRes = await reqJson(`/api/v1/students/${regPartial.json.id}/financial-profile`, tAdminA);
    assert.equal(profRes.status, 200);
    assert.equal(finProfRes.status, 200);
    assert.deepEqual(profRes.json.feeSummary, finProfRes.json.summary);

    const patchRes = await reqJson(`/api/v1/students/${regPartial.json.id}`, tAdminA, {
      method: "PATCH",
      body: JSON.stringify({
        firstName: "Amina",
        fatherName: "Hassan",
        grandfatherName: "Nur",
        gender: "FEMALE",
        dateOfBirth: "2014-05-01",
        nationality: "Somali",
        placeOfBirth: "Hargeisa",
        address: "Updated District",
        emergencyContactName: "Hassan Nur",
        emergencyContactPhone: "+252634000001",
        notes: "Updated staff notes",
      }),
    });
    assert.equal(patchRes.status, 200);
    assert.equal(patchRes.json.permanentId, profRes.json.permanentId);

    const updateAudit = await prisma.auditEvent.findFirst({
      where: { entityId: regPartial.json.id, action: "STUDENT_UPDATED" },
    });
    assert.ok(updateAudit);

    const hardDel = await reqJson(`/api/v1/students/${regPartial.json.id}`, tAdminA, { method: "DELETE" });
    assert.equal(hardDel.status, 409);

    const newGuardian = await reqJson(`/api/v1/students/${regPartial.json.id}/guardians`, tAdminA, {
      method: "POST",
      body: JSON.stringify({
        firstName: "Fadumo",
        lastName: "Geele",
        phone: "+252634111111",
        relationship: "MOTHER",
      }),
    });
    assert.equal(newGuardian.status, 201);
    createdGuardianIds.push(newGuardian.json.guardianId);

    // 7. DOCUMENT UPLOAD & SECURE PREVIEW (200 inline for School A, 404 for School B)
    const pngBytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52]);
    const form = new FormData();
    form.append("kind", "BIRTH_CERTIFICATE");
    form.append("title", "Birth Cert");
    form.append("file", new Blob([pngBytes], { type: "image/png" }), "birth.png");
    const uploadRes = await fetch(`${base}/api/v1/students/${regPartial.json.id}/documents`, {
      method: "POST",
      headers: { Cookie: `emp_access=${tAdminA}` },
      body: form,
    });
    assert.equal(uploadRes.status, 201);
    const uploadedDoc = (await uploadRes.json()) as { id: string };

    const previewA = await fetch(`${base}/api/v1/documents/${uploadedDoc.id}/preview`, {
      headers: { Cookie: `emp_access=${tAdminA}` },
    });
    assert.equal(previewA.status, 200);
    assert.match(previewA.headers.get("content-disposition") ?? "", /^inline;/);

    const previewB = await fetch(`${base}/api/v1/documents/${uploadedDoc.id}/preview`, {
      headers: { Cookie: `emp_access=${tAdminB}` },
    });
    assert.equal(previewB.status, 404);
  } finally {
    if (server) {
      await new Promise<void>((resolve) => server!.close(() => resolve()));
    }
    if (org) {
      await prisma.auditEvent.deleteMany({ where: { schoolId: { in: [schoolA?.id, schoolB?.id].filter(Boolean) } } }).catch(() => {});
      await prisma.journalEntryLine.deleteMany({ where: { entry: { organizationId: org.id } } }).catch(() => {});
      await prisma.journalEntry.deleteMany({ where: { organizationId: org.id } }).catch(() => {});
      await prisma.paymentAllocation.deleteMany({ where: { organizationId: org.id } }).catch(() => {});
      await prisma.payment.deleteMany({ where: { organizationId: org.id } }).catch(() => {});
      await prisma.midMonthAdmissionDecision.deleteMany({ where: { organizationId: org.id } }).catch(() => {});
      await prisma.feeApprovalRequest.deleteMany({ where: { organizationId: org.id } }).catch(() => {});
      await prisma.studentFeeArrangement.deleteMany({ where: { studentId: { in: createdStudentIds } } }).catch(() => {});
      await prisma.studentFee.deleteMany({ where: { organizationId: org.id } }).catch(() => {});
      await prisma.studentGuardian.deleteMany({ where: { studentId: { in: createdStudentIds } } }).catch(() => {});
      await prisma.guardianSchool.deleteMany({ where: { guardianId: { in: createdGuardianIds } } }).catch(() => {});
      await prisma.guardian.deleteMany({ where: { id: { in: createdGuardianIds } } }).catch(() => {});
      await prisma.studentDocument.deleteMany({ where: { studentId: { in: createdStudentIds } } }).catch(() => {});
      await prisma.enrollment.deleteMany({ where: { studentId: { in: createdStudentIds } } }).catch(() => {});
      await prisma.student.deleteMany({ where: { id: { in: createdStudentIds } } }).catch(() => {});
      await prisma.studentRegistrationDraft.deleteMany({ where: { organizationId: org.id } }).catch(() => {});
      await prisma.classFeeStructure.deleteMany({ where: { schoolId: schoolA.id } }).catch(() => {});
      await prisma.section.deleteMany({ where: { classGroup: { schoolId: schoolA.id } } }).catch(() => {});
      await prisma.classGroup.deleteMany({ where: { schoolId: schoolA.id } }).catch(() => {});
      await prisma.academicYear.deleteMany({ where: { schoolId: schoolA.id } }).catch(() => {});
      await prisma.adminSchool.deleteMany({ where: { schoolId: schoolA.id } }).catch(() => {});
      await prisma.schoolAdmin.deleteMany({ where: { organizationId: org.id } }).catch(() => {});
      await prisma.accountant.deleteMany({ where: { organizationId: org.id } }).catch(() => {});
      await prisma.user.deleteMany({
        where: {
          OR: [
            { schoolId: { in: [schoolA?.id, schoolB?.id].filter(Boolean) } },
            ...(centralAcct ? [{ id: centralAcct.id }] : []),
          ],
        },
      }).catch(() => {});
      await prisma.school.deleteMany({ where: { organizationId: org.id } }).catch(() => {});
      await prisma.organization.delete({ where: { id: org.id } }).catch(() => {});
    }
    await prisma.$disconnect();
  }
});
