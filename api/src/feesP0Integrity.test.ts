import assert from "node:assert/strict";
import test from "node:test";
import { createApp } from "./app.js";
import { prisma } from "./lib/prisma.js";
import { signAccessToken } from "./lib/tokens.js";

function cookieFor(user: { id: string; role: any; schoolId: string | null }) {
  return `emp_access=${signAccessToken({ sub: user.id, role: user.role, schoolId: user.schoolId })}`;
}

async function apiReq(base: string, cookie: string, path: string, method = "GET", body?: unknown) {
  const res = await fetch(`${base}${path}`, {
    method,
    headers: {
      "Content-Type": "application/json",
      Cookie: cookie,
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const json = await res.json().catch(() => ({}));
  return { status: res.status, body: json as any };
}

test("EMP Fees P0/P1 Integrity: concurrency, idempotency, multi-tender, ledger immutability, transfer debt, approvals & emergency override", async () => {
  const app = createApp();
  const server = app.listen(0);
  const port = (server.address() as any).port;
  const base = `http://localhost:${port}`;

  try {
    const stamp = Date.now();
    const org = await prisma.organization.create({
      data: { name: `Integrity Org ${stamp}` },
    });

    const [branchA, branchB] = await Promise.all([
      prisma.school.create({
        data: {
          organizationId: org.id,
          name: `Branch A ${stamp}`,
          code: `BRA-${String(stamp).slice(-4)}`,
          type: "PRIMARY_ONLY",
          isActive: true,
        },
      }),
      prisma.school.create({
        data: {
          organizationId: org.id,
          name: `Branch B ${stamp}`,
          code: `BRB-${String(stamp).slice(-4)}`,
          type: "PRIMARY_ONLY",
          isActive: true,
        },
      }),
    ]);

    const [superAdmin, adminA, adminB, centralUser] = await Promise.all([
      prisma.user.create({
        data: {
          email: `super-${stamp}@test.emp`,
          firstName: "Super",
          lastName: "Admin",
          role: "SUPER_ADMIN",
          status: "ACTIVE",
        },
      }),
      prisma.user.create({
        data: {
          email: `adminA-${stamp}@test.emp`,
          firstName: "Admin",
          lastName: "A",
          role: "SCHOOL_ADMIN",
          status: "ACTIVE",
          schoolId: branchA.id,
        },
      }),
      prisma.user.create({
        data: {
          email: `adminB-${stamp}@test.emp`,
          firstName: "Admin",
          lastName: "B",
          role: "SCHOOL_ADMIN",
          status: "ACTIVE",
          schoolId: branchB.id,
        },
      }),
      prisma.user.create({
        data: {
          email: `central-${stamp}@test.emp`,
          firstName: "Central",
          lastName: "Acct",
          role: "ACCOUNTANT",
          status: "ACTIVE",
        },
      }),
    ]);

    const [saRecA, saRecB] = await Promise.all([
      prisma.schoolAdmin.create({
        data: {
          organizationId: org.id,
          userId: adminA.id,
          publicId: `ADM-A-${stamp}`,
        },
      }),
      prisma.schoolAdmin.create({
        data: {
          organizationId: org.id,
          userId: adminB.id,
          publicId: `ADM-B-${stamp}`,
        },
      }),
      prisma.accountant.create({
        data: {
          organizationId: org.id,
          userId: centralUser.id,
          publicId: `ACC-C-${stamp}`,
          phone: `+25263${String(stamp).slice(-7)}`,
          status: "ACTIVE",
        },
      }),
    ]);

    await Promise.all([
      prisma.adminSchool.create({ data: { adminId: saRecA.id, schoolId: branchA.id, status: "ACTIVE" } }),
      prisma.adminSchool.create({ data: { adminId: saRecB.id, schoolId: branchB.id, status: "ACTIVE" } }),
    ]);

    const [yearA, yearB] = await Promise.all([
      prisma.academicYear.create({
        data: {
          schoolId: branchA.id,
          name: "2026/2027",
          startDate: new Date("2026-07-01"),
          endDate: new Date("2027-06-30"),
          isCurrent: true,
        },
      }),
      prisma.academicYear.create({
        data: {
          schoolId: branchB.id,
          name: "2026/2027",
          startDate: new Date("2026-07-01"),
          endDate: new Date("2027-06-30"),
          isCurrent: true,
        },
      }),
    ]);

    const [cgA, cgB] = await Promise.all([
      prisma.classGroup.create({
        data: { schoolId: branchA.id, academicYearId: yearA.id, level: "CLASS_6" },
      }),
      prisma.classGroup.create({
        data: { schoolId: branchB.id, academicYearId: yearB.id, level: "CLASS_6" },
      }),
    ]);

    const [secA, secB] = await Promise.all([
      prisma.section.create({ data: { classGroupId: cgA.id, name: "A" } }),
      prisma.section.create({ data: { classGroupId: cgB.id, name: "A" } }),
    ]);

    const student = await prisma.student.create({
      data: {
        organizationId: org.id,
        permanentId: `STU-INT-${stamp}`,
        firstName: "Amina",
        fatherName: "Hassan",
        grandfatherName: "Ali",
        gender: "FEMALE",
        dateOfBirth: new Date("2014-05-01"),
        status: "ACTIVE",
      },
    });

    const enrollmentA = await prisma.enrollment.create({
      data: {
        studentId: student.id,
        schoolId: branchA.id,
        academicYearId: yearA.id,
        classGroupId: cgA.id,
        sectionId: secA.id,
        studentNumber: `STN-${stamp}`,
        rollNumber: 1,
        status: "ACTIVE",
      },
    });

    const cSuper = cookieFor(superAdmin);
    const cA = cookieFor(adminA);
    const cB = cookieFor(adminB);
    const cCentral = cookieFor(centralUser);

    // 1. Create a $100 invoice at Branch A -> posts balanced INVOICE JournalEntry
    const feeRes = await apiReq(base, cA, "/api/v1/fees", "POST", {
      enrollmentId: enrollmentA.id,
      type: "TUITION",
      title: "July 2026 Tuition",
      billingMonth: "July 2026",
      amount: 100,
    });
    assert.equal(feeRes.status, 201, `Create fee failed: ${JSON.stringify(feeRes.body)}`);
    const feeId = feeRes.body.id as string;

    // 2. Concurrent payment race test ($50 + $50 simultaneously -> only 1 succeeds!)
    const fee2Res = await apiReq(base, cA, "/api/v1/fees", "POST", {
      enrollmentId: enrollmentA.id,
      type: "OTHER",
      title: "Concurrency Test Fee",
      amount: 50,
    });
    assert.equal(fee2Res.status, 201);
    const fee2Id = fee2Res.body.id as string;

    const [c1, c2] = await Promise.all([
      apiReq(base, cA, `/api/v1/fees/${fee2Id}/payments`, "POST", { amount: 50, paymentMethod: "CASH" }),
      apiReq(base, cA, `/api/v1/fees/${fee2Id}/payments`, "POST", { amount: 50, paymentMethod: "CASH" }),
    ]);
    const statuses = [c1.status, c2.status].sort();
    assert.deepEqual(statuses, [201, 409], `Concurrent race allowed overpayment: ${c1.status}, ${c2.status}`);

    // 3. Idempotency + Multi-Tender ($10 Cash + $5 ZAAD + $5 E-Dahab = $20) on feeId, then another $20 => total $40 paid, $60 remaining
    const idemKey = `idem-${stamp}`;
    const multi1 = await apiReq(base, cA, `/api/v1/fees/${feeId}/payments`, "POST", {
      idempotencyKey: idemKey,
      allocations: [
        { paymentMethod: "CASH", amountCents: 1000 },
        { paymentMethod: "ZAAD", amountCents: 500, transactionRef: `ZAAD-${stamp}` },
        { paymentMethod: "EDAHAB", amountCents: 500, transactionRef: `EDA-${stamp}` },
      ],
    });
    assert.equal(multi1.status, 201, `Multi-tender failed: ${JSON.stringify(multi1.body)}`);
    assert.equal(multi1.body.allocations.length, 3);

    const replay = await apiReq(base, cA, `/api/v1/fees/${feeId}/payments`, "POST", {
      idempotencyKey: idemKey,
      allocations: [{ paymentMethod: "CASH", amountCents: 2000 }],
    });
    assert.equal(replay.status, 200);
    assert.equal(replay.body.idempotentReplay, true);
    assert.equal(replay.body.id, multi1.body.id);

    // Pay another $20 Cash so Branch A has collected $40 total ($60 remaining)
    const p2 = await apiReq(base, cA, `/api/v1/fees/${feeId}/payments`, "POST", {
      amount: 20,
      paymentMethod: "CASH",
    });
    assert.equal(p2.status, 201);

    // 4. Test Payment Void / Reversal on fee2Id's winning payment: SCHOOL_ADMIN is blocked (403), SUPER_ADMIN emergency void succeeds, then verify PostgreSQL immutability trigger
    const winningId = c1.status === 201 ? c1.body.id : c2.body.id;
    const voidBlockedRes = await apiReq(base, cA, `/api/v1/payments/${winningId}/void`, "POST", {
      reason: "Cashier entered wrong fee item",
    });
    assert.equal(voidBlockedRes.status, 403);

    const voidRes = await apiReq(base, cSuper, `/api/v1/payments/${winningId}/void`, "POST", {
      reason: "Cashier entered wrong fee item",
    });
    assert.equal(voidRes.status, 200);
    assert.equal(voidRes.body.reversal.reversedCents, 5000);

    // Duplicate void is rejected (404/409)
    const dupVoidRes = await apiReq(base, cSuper, `/api/v1/payments/${winningId}/void`, "POST", {
      reason: "Duplicate void attempt",
    });
    assert.ok(dupVoidRes.status === 404 || dupVoidRes.status === 409);

    // Verify GET /fees pagination & filtering
    const feesPageRes = await apiReq(base, cA, "/api/v1/fees?page=1&pageSize=1&type=TUITION", "GET");
    assert.equal(feesPageRes.status, 200);
    assert.equal(feesPageRes.body.page, 1);
    assert.equal(feesPageRes.body.pageSize, 1);
    assert.ok(Array.isArray(feesPageRes.body.items));
    assert.ok(feesPageRes.body.items.length <= 1);
    assert.ok(typeof feesPageRes.body.total === "number");

    // Verify GET /fees/reports/summary & /fees/reports/summary.csv
    const reportRes = await apiReq(base, cA, "/api/v1/fees/reports/summary", "GET");
    assert.equal(reportRes.status, 200);
    assert.ok(typeof reportRes.body.totals?.invoiceCount === "number");
    assert.ok(Array.isArray(reportRes.body.byCategory));
    assert.ok(Array.isArray(reportRes.body.byPaymentMethod));

    const csvRes = await fetch(`${base}/api/v1/fees/reports/summary.csv`, {
      headers: { Cookie: cA },
    });
    assert.equal(csvRes.status, 200);
    const csvText = await csvRes.text();
    assert.ok(csvText.includes("Section,Key,Count,GrossUSD"));

    const someJe = await prisma.journalEntry.findFirst({ where: { organizationId: org.id } });
    assert.ok(someJe);
    await assert.rejects(
      () => prisma.$executeRawUnsafe(`DELETE FROM "JournalEntry" WHERE id = '${someJe.id}'`),
      /immutable/i
    );

    // 5. Internal Branch Transfer ($100 invoice, $40 paid at Branch A, $60 debt transfers to Branch B)
    const trCreate = await apiReq(base, cA, "/api/v1/transfer-requests", "POST", {
      enrollmentIds: [enrollmentA.id],
      toSchoolId: branchB.id,
      note: "Family relocated near Branch B",
    });
    assert.equal(trCreate.status, 201, `Transfer create failed: ${JSON.stringify(trCreate.body)}`);
    const trRow = await prisma.transferRequest.findFirst({
      where: { fromEnrollmentId: enrollmentA.id, status: "PENDING" },
    });
    assert.ok(trRow, "TransferRequest row should exist");
    const trId = trRow.id;

    const trApprove = await apiReq(base, cB, `/api/v1/transfer-requests/${trId}/approve`, "POST", {
      toAcademicYearId: yearB.id,
      toSectionId: secB.id,
    });
    assert.equal(trApprove.status, 200, `Transfer approve failed: ${JSON.stringify(trApprove.body)}`);

    const feeAfterTransfer = await prisma.studentFee.findUnique({ where: { id: feeId } });
    assert.equal(feeAfterTransfer?.originSchoolId, branchA.id);
    assert.equal(feeAfterTransfer?.collectionOwnerSchoolId, branchB.id);

    const transferRecord = await prisma.feeTransferRecord.findFirst({ where: { studentFeeId: feeId } });
    assert.equal(transferRecord?.originalAmountCents, 10000);
    assert.equal(transferRecord?.paidAtSourceCents, 4000);
    assert.equal(transferRecord?.transferredDebtCents, 6000);

    // Branch A MUST be blocked (403) from collecting the transferred $60
    const branchACollect = await apiReq(base, cA, `/api/v1/fees/${feeId}/payments`, "POST", {
      amount: 10,
      paymentMethod: "CASH",
    });
    assert.equal(branchACollect.status, 403);

    // Branch B CAN collect the remaining $60
    const branchBCollect = await apiReq(base, cB, `/api/v1/fees/${feeId}/payments`, "POST", {
      amount: 60,
      paymentMethod: "ZAAD",
      transactionRef: `ZAAD-BRB-${stamp}`,
    });
    assert.equal(branchBCollect.status, 201, `Branch B collect failed: ${JSON.stringify(branchBCollect.body)}`);

    // 6. Multi-Stage Approval Workflow & Super Admin Emergency Override (on transferred fee2Id now owned by Branch B)
    const enrollmentBId = trApprove.body.enrollment.id as string;
    const appReq = await apiReq(base, cB, "/api/v1/fee-approvals", "POST", {
      enrollmentId: enrollmentBId,
      studentFeeId: fee2Id,
      requestType: "SPECIAL_DISCOUNT",
      requestedAmountCents: 1000,
      reason: "Hardship partial scholarship",
    });
    assert.equal(appReq.status, 201, `Fee approval create failed: ${JSON.stringify(appReq.body)}`);
    assert.equal(appReq.body.status, "PENDING_CENTRAL_ACCOUNTANT");

    // School Admin B cannot self-approve Central Accountant stage
    const selfAdvance = await apiReq(base, cB, `/api/v1/fee-approvals/${appReq.body.id}/advance`, "POST", {});
    assert.equal(selfAdvance.status, 403);

    // Central Accountant advances -> PENDING_SUPER_ADMIN
    const centralAdv = await apiReq(base, cCentral, `/api/v1/fee-approvals/${appReq.body.id}/advance`, "POST", {
      note: "Verified financial hardship",
    });
    assert.equal(centralAdv.status, 200);
    assert.equal(centralAdv.body.status, "PENDING_SUPER_ADMIN");

    // Super Admin gives final approval -> APPROVED
    const superAdv = await apiReq(base, cSuper, `/api/v1/fee-approvals/${appReq.body.id}/advance`, "POST", {});
    assert.equal(superAdv.status, 200);
    assert.equal(superAdv.body.status, "APPROVED");

    // Super Admin Emergency Override on fee2Id ($5 additional discount)
    const emergencyRes = await apiReq(base, cSuper, "/api/v1/fee-overrides/emergency", "POST", {
      studentFeeId: fee2Id,
      overrideType: "EMERGENCY_DISCOUNT",
      amountCents: 500,
      reason: "Emergency board-approved relief",
    });
    assert.equal(emergencyRes.status, 201);

    // Verify Trial Balance for Branch A and Branch B are both strictly balanced (Debit === Credit)
    const [tbA, tbB] = await Promise.all([
      apiReq(base, cA, "/api/v1/ledger/trial-balance"),
      apiReq(base, cB, "/api/v1/ledger/trial-balance"),
    ]);
    assert.equal(tbA.status, 200);
    assert.equal(tbA.body.isBalanced, true);
    assert.ok(tbA.body.totalDebitCents > 0);
    assert.equal(tbB.status, 200);
    assert.equal(tbB.body.isBalanced, true);
    assert.ok(tbB.body.totalDebitCents > 0);

    // 7. Guided Fee Collection Workflow (School Admin B + Branch Accountant B + Cross-Branch Isolation)
    const branchBAcctUser = await prisma.user.create({
      data: {
        email: `branchAcctB-${stamp}@test.emp`,
        firstName: "Branch",
        lastName: "Accountant",
        role: "ACCOUNTANT",
        status: "ACTIVE",
        schoolId: branchB.id,
      },
    });
    const branchBAcct = await prisma.accountant.create({
      data: {
        organizationId: org.id,
        userId: branchBAcctUser.id,
        publicId: `ACC-B-${stamp}`,
        phone: `+25264${String(stamp).slice(-7)}`,
        status: "ACTIVE",
      },
    });
    await prisma.accountantSchool.create({
      data: { accountantId: branchBAcct.id, schoolId: branchB.id, status: "ACTIVE" },
    });
    const cBranchAcctB = cookieFor(branchBAcctUser);

    for (const actorCookie of [cB, cBranchAcctB]) {
      const hRes = await apiReq(base, actorCookie, "/api/v1/fees/collection/hierarchy");
      assert.equal(hRes.status, 200);
      assert.equal(hRes.body.branch.id, branchB.id);
      assert.ok(hRes.body.academicYears.some((ay: any) => ay.id === yearB.id));

      const secRes = await apiReq(base, actorCookie, `/api/v1/fees/collection/classes/${cgB.id}/sections`);
      assert.equal(secRes.status, 200);
      assert.equal(secRes.body.sections.length, 1);
      assert.equal(secRes.body.sections[0].studentCount, 1);

      const stuRes = await apiReq(base, actorCookie, `/api/v1/fees/collection/sections/${secB.id}/students`);
      assert.equal(stuRes.status, 200);
      assert.equal(stuRes.body.students.length, 1);
      assert.equal(stuRes.body.students[0].studentId, student.id);

      const profRes = await apiReq(
        base,
        actorCookie,
        `/api/v1/fees/collection/students/${student.id}/profile?academicYearId=${yearB.id}`
      );
      assert.equal(profRes.status, 200);
      assert.equal(profRes.body.student.permanentId, student.permanentId);
      assert.ok(profRes.body.invoices.length >= 1);
    }

    // Branch A admin MUST NOT access Branch B's class, section, or student in Guided Collection
    const [crossClass, crossSec, crossStu] = await Promise.all([
      apiReq(base, cA, `/api/v1/fees/collection/classes/${cgB.id}/sections`),
      apiReq(base, cA, `/api/v1/fees/collection/sections/${secB.id}/students`),
      apiReq(base, cA, `/api/v1/fees/collection/students/${student.id}/profile?academicYearId=${yearB.id}`),
    ]);
    assert.equal(crossClass.status, 404);
    assert.equal(crossSec.status, 404);
    assert.equal(crossStu.status, 404);

    // Branch Accountant CANNOT access Fees Setup write endpoints
    const acctSetupAttempt = await apiReq(base, cBranchAcctB, "/api/v1/fees-setup", "PUT", {
      schoolId: branchB.id,
      academicYearId: yearB.id,
      classGroupId: cgB.id,
      monthlyFee: 99,
      chargeableMonths: ["JULY"],
    });
    assert.equal(acctSetupAttempt.status, 403);

    // 8. Event-Based Exam Fee, Disciplinary Fine, Partial Reversal Approval & Central Outstanding
    const examEvRes = await apiReq(base, cB, "/api/v1/fees/exam-events", "POST", {
      academicYearId: yearB.id,
      name: "Final Term Exam 2027",
      examType: "FINAL_EXAM",
      useSectionPricing: false,
      amountCents: 2500,
    });
    assert.equal(examEvRes.status, 201);
    const pubRes = await apiReq(base, cB, `/api/v1/fees/exam-events/${examEvRes.body.id}/publish`, "POST");
    assert.equal(pubRes.status, 200);
    assert.equal(pubRes.body.createdCount, 1);

    // Republishing same Exam Event must NOT duplicate invoices
    const pubDup = await apiReq(base, cB, `/api/v1/fees/exam-events/${examEvRes.body.id}/publish`, "POST");
    assert.equal(pubDup.status, 200);
    assert.equal(pubDup.body.createdCount, 0);

    // Disciplinary Fine requires reason & posts DISCIPLINARY_FINE invoice
    const fineRes = await apiReq(base, cB, "/api/v1/fees/fines", "POST", {
      enrollmentId: enrollmentBId,
      title: "Broken Desk",
      reason: "Damaged classroom desk during break",
      amountCents: 1500,
    });
    assert.equal(fineRes.status, 201);
    assert.equal(fineRes.body.type, "DISCIPLINARY_FINE");

    // Partial Reversal Approval Workflow on Branch B's $60 payment (branchBCollect)
    const revReqRes = await apiReq(base, cBranchAcctB, "/api/v1/fees/reversal-requests", "POST", {
      paymentId: branchBCollect.body.id,
      requestedAmountCents: 1000,
      reason: "Over-collected $10 in ZAAD transfer",
    });
    assert.equal(revReqRes.status, 201);
    assert.equal(revReqRes.body.status, "PENDING_SCHOOL_ADMIN");

    // Branch Accountant cannot self-approve
    const revSelf = await apiReq(base, cBranchAcctB, `/api/v1/fees/reversal-requests/${revReqRes.body.id}/advance`, "POST");
    assert.equal(revSelf.status, 403);

    // School Admin B confirms -> PENDING_CENTRAL_ACCOUNTANT
    const revAdmin = await apiReq(base, cB, `/api/v1/fees/reversal-requests/${revReqRes.body.id}/advance`, "POST");
    assert.equal(revAdmin.status, 200);
    assert.equal(revAdmin.body.status, "PENDING_CENTRAL_ACCOUNTANT");

    // Central Accountant posts partial reversal -> POSTED
    const revCentral = await apiReq(base, cCentral, `/api/v1/fees/reversal-requests/${revReqRes.body.id}/advance`, "POST");
    assert.equal(revCentral.status, 200);
    assert.equal(revCentral.body.status, "POSTED");

    // Attempting to reverse more than remaining ($55 > $50) is blocked (409)
    const revExceed = await apiReq(base, cBranchAcctB, "/api/v1/fees/reversal-requests", "POST", {
      paymentId: branchBCollect.body.id,
      requestedAmountCents: 5500,
      reason: "Exceeds remaining reversible",
    });
    assert.equal(revExceed.status, 409);

    // Central Outstanding Fees returns paginated category breakdown
    const outRes = await apiReq(base, cB, "/api/v1/fees/outstanding?page=1&pageSize=10");
    assert.equal(outRes.status, 200);
    assert.ok(outRes.body.total >= 2);
    assert.ok(outRes.body.categoryTotals.some((c: any) => c.type === "DISCIPLINARY_FINE"));
  } finally {
    server.close();
    (server as any).closeAllConnections?.();
    await prisma.$disconnect();
  }
});
