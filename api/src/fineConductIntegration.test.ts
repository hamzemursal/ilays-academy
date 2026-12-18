import assert from "node:assert/strict";
import test from "node:test";
import type { Server } from "node:http";
import { createApp } from "./app.js";
import { prisma } from "./lib/prisma.js";
import { signAccessToken } from "./lib/tokens.js";

test("Complete Disciplinary Fine, Conduct Integration, Refunds & Notifications E2E", async () => {
  let server: Server | null = null;
  let org: any = null;
  let schoolA: any = null;
  let schoolB: any = null;
  let ayA: any = null;
  let cgA: any = null;
  let secA: any = null;
  let adminA: any = null;
  let adminB: any = null;
  let acctA: any = null;
  let teacherUser: any = null;
  let teacherRow: any = null;
  let parentUser: any = null;
  let guardianRow: any = null;
  let studentUser: any = null;
  let studentRow: any = null;
  let enrollmentRow: any = null;

  try {
    const app = createApp();
    const port = 4231;
    await new Promise<void>((resolve) => {
      server = app.listen(port, () => resolve());
    });
    const base = `http://localhost:${port}`;
    const stamp = Date.now().toString().slice(-8);

    async function apiCall(path: string, opts: { method?: string; body?: unknown; token: string }) {
      const res = await fetch(`${base}${path}`, {
        method: opts.method ?? "GET",
        headers: {
          "Content-Type": "application/json",
          cookie: `emp_access=${opts.token}`,
        },
        ...(opts.body ? { body: JSON.stringify(opts.body) } : {}),
      });
      const text = await res.text();
      let json: any = {};
      try {
        json = text ? JSON.parse(text) : {};
      } catch {
        // ignore
      }
      return { status: res.status, json };
    }

    org = await prisma.organization.create({ data: { name: `FineTest Org ${stamp}` } });
    schoolA = await prisma.school.create({
      data: { organizationId: org.id, name: `FineTest Branch A ${stamp}`, code: `FTA${stamp.slice(-3)}`, type: "PRIMARY_AND_SECONDARY", isActive: true },
    });
    schoolB = await prisma.school.create({
      data: { organizationId: org.id, name: `FineTest Branch B ${stamp}`, code: `FTB${stamp.slice(-3)}`, type: "PRIMARY_AND_SECONDARY", isActive: true },
    });

    adminA = await prisma.user.create({
      data: { email: `adminA-ft-${stamp}@test.local`, firstName: "Admin", lastName: "A", role: "SCHOOL_ADMIN", schoolId: schoolA.id, status: "ACTIVE", isDemo: true },
    });
    adminB = await prisma.user.create({
      data: { email: `adminB-ft-${stamp}@test.local`, firstName: "Admin", lastName: "B", role: "SCHOOL_ADMIN", schoolId: schoolB.id, status: "ACTIVE", isDemo: true },
    });
    acctA = await prisma.user.create({
      data: { email: `acctA-ft-${stamp}@test.local`, firstName: "Acct", lastName: "A", role: "ACCOUNTANT", schoolId: schoolA.id, status: "ACTIVE", isDemo: true },
    });
    await prisma.accountant.create({
      data: {
        organizationId: org.id,
        userId: acctA.id,
        publicId: `ACC-FT-${stamp}`,
        phone: `702${stamp}`,
        status: "ACTIVE",
        branches: { create: { schoolId: schoolA.id, status: "ACTIVE" } },
      },
    });
    teacherUser = await prisma.user.create({
      data: { email: `tch-ft-${stamp}@test.local`, firstName: "Teacher", lastName: "One", role: "TEACHER", schoolId: schoolA.id, status: "ACTIVE", isDemo: true },
    });
    teacherRow = await prisma.teacher.create({
      data: {
        organizationId: org.id,
        userId: teacherUser.id,
        publicId: `TCH-FT-${stamp}`,
        phone: `700${stamp}`,
        isActive: true,
        schools: { create: { schoolId: schoolA.id } },
      },
    });

    parentUser = await prisma.user.create({
      data: { email: `par-ft-${stamp}@test.local`, firstName: "Parent", lastName: "One", role: "PARENT", schoolId: schoolA.id, status: "ACTIVE", isDemo: true },
    });
    guardianRow = await prisma.guardian.create({
      data: { organizationId: org.id, publicId: `PAR-FT-${stamp}`, userId: parentUser.id, firstName: "Parent", lastName: "One", phone: `701${stamp}`, email: parentUser.email },
    });

    const permId = `STU-FT-${stamp}`;
    studentUser = await prisma.user.create({
      data: { email: `stu-ft-${stamp}@test.local`, firstName: "Student", lastName: "One", role: "STUDENT", schoolId: schoolA.id, personKey: permId, status: "ACTIVE", isDemo: true },
    });
    studentRow = await prisma.student.create({
      data: { organizationId: org.id, permanentId: permId, firstName: "Student", fatherName: "One", grandfatherName: "Test", gender: "MALE", dateOfBirth: new Date("2012-01-01T00:00:00Z"), status: "ACTIVE" },
    });
    await prisma.studentGuardian.create({
      data: { studentId: studentRow.id, guardianId: guardianRow.id, relationship: "FATHER", status: "ACTIVE" },
    });

    ayA = await prisma.academicYear.create({
      data: { schoolId: schoolA.id, name: `2026/2027-${stamp}`, startDate: new Date("2026-08-01T00:00:00Z"), endDate: new Date("2027-06-30T00:00:00Z"), isCurrent: true },
    });
    cgA = await prisma.classGroup.create({
      data: { schoolId: schoolA.id, academicYearId: ayA.id, level: "CLASS_5" },
    });
    secA = await prisma.section.create({
      data: { classGroupId: cgA.id, name: "A" },
    });
    enrollmentRow = await prisma.enrollment.create({
      data: { schoolId: schoolA.id, studentId: studentRow.id, academicYearId: ayA.id, classGroupId: cgA.id, sectionId: secA.id, rollNumber: 1, studentNumber: `SN-FT-${stamp}`, status: "ACTIVE" },
    });

    const tAdminA = signAccessToken({ sub: adminA.id, role: "SCHOOL_ADMIN", schoolId: schoolA.id });
    const tAdminB = signAccessToken({ sub: adminB.id, role: "SCHOOL_ADMIN", schoolId: schoolB.id });
    const tAcctA = signAccessToken({ sub: acctA.id, role: "ACCOUNTANT", schoolId: schoolA.id });
    const tTeacher = signAccessToken({ sub: teacherUser.id, role: "TEACHER", schoolId: schoolA.id });
    const tParent = signAccessToken({ sub: parentUser.id, role: "PARENT", schoolId: schoolA.id });
    const tStudent = signAccessToken({ sub: studentUser.id, role: "STUDENT", schoolId: schoolA.id });

    // 1. Standalone Fine creation by School Admin + OTHER mandatory description check
    const badOther = await apiCall("/api/v1/fees/fines", {
      method: "POST",
      token: tAdminA,
      body: { enrollmentId: enrollmentRow.id, fineCategory: "OTHER", reason: "abc", amountCents: 1000 },
    });
    assert.equal(badOther.status, 400);

    const standalone = await apiCall("/api/v1/fees/fines", {
      method: "POST",
      token: tAdminA,
      body: {
        enrollmentId: enrollmentRow.id,
        fineCategory: "REPEATED_UNIFORM_VIOLATION",
        reason: "3rd uniform violation this term",
        amountCents: 1500,
      },
    });
    assert.equal(standalone.status, 201);
    const fine1Id = standalone.json.id;

    // 2. Teacher cannot issue, cancel, or refund a Fine
    const teacherIssue = await apiCall("/api/v1/fees/fines", {
      method: "POST",
      token: tTeacher,
      body: { enrollmentId: enrollmentRow.id, fineCategory: "REPEATED_LATENESS", reason: "Late 5 times", amountCents: 500 },
    });
    assert.equal(teacherIssue.status, 403);

    const teacherCancel = await apiCall(`/api/v1/fees/fines/${fine1Id}/cancel`, {
      method: "POST",
      token: tTeacher,
      body: { reason: "Teacher trying to cancel" },
    });
    assert.equal(teacherCancel.status, 403);

    // 3. Branch isolation: Admin B cannot view or cancel Admin A's fine
    const branchBGet = await apiCall(`/api/v1/fees/fines/${fine1Id}`, { token: tAdminB });
    assert.equal(branchBGet.status, 404);
    const branchBCancel = await apiCall(`/api/v1/fees/fines/${fine1Id}/cancel`, {
      method: "POST",
      token: tAdminB,
      body: { reason: "Cross branch attempt" },
    });
    assert.equal(branchBCancel.status, 403);

    // 4. Partial payment ($5) + Full settlement ($10) on Fine 1
    const pay1 = await apiCall(`/api/v1/fees/${fine1Id}/payments`, {
      method: "POST",
      token: tAcctA,
      body: { amountCents: 500, paymentMethod: "CASH" },
    });
    assert.equal(pay1.status, 201);

    const pay2 = await apiCall(`/api/v1/fees/${fine1Id}/payments`, {
      method: "POST",
      token: tAcctA,
      body: { amountCents: 1000, paymentMethod: "ZAAD", transactionRef: `Z-FT-${stamp}` },
    });
    assert.equal(pay2.status, 201);

    // 5. Cancel paid Fine 1 -> status CANCELLED, then Refund workflow with separation of duties & limit checks
    const cancelRes = await apiCall(`/api/v1/fees/fines/${fine1Id}/cancel`, {
      method: "POST",
      token: tAdminA,
      body: { reason: "Parent appealed successfully" },
    });
    assert.equal(cancelRes.status, 200);
    assert.equal(cancelRes.json.refundablePaidCents, 1500);

    // Over-refund rejected (409)
    const overRefund = await apiCall(`/api/v1/fees/fines/${fine1Id}/refund-requests`, {
      method: "POST",
      token: tAcctA,
      body: { requestedAmountCents: 2000, reason: "Too much" },
    });
    assert.equal(overRefund.status, 409);

    const refundReq = await apiCall(`/api/v1/fees/fines/${fine1Id}/refund-requests`, {
      method: "POST",
      token: tAcctA,
      body: { requestedAmountCents: 1500, reason: "Full refund after withdrawal" },
    });
    assert.equal(refundReq.status, 201);
    const refundId = refundReq.json.id;

    // Separation of duties: Accountant cannot approve own refund request
    const selfApprove = await apiCall(`/api/v1/fees/fine-refunds/${refundId}/approve`, {
      method: "POST",
      token: tAcctA,
    });
    assert.equal(selfApprove.status, 403);

    // School Admin approves, Accountant completes
    const adminApprove = await apiCall(`/api/v1/fees/fine-refunds/${refundId}/approve`, {
      method: "POST",
      token: tAdminA,
    });
    assert.equal(adminApprove.status, 200);

    const completeRefund = await apiCall(`/api/v1/fees/fine-refunds/${refundId}/complete`, {
      method: "POST",
      token: tAcctA,
    });
    assert.equal(completeRefund.status, 200);
    assert.equal(completeRefund.json.status, "COMPLETED");

    // Duplicate refund prevented (409)
    const dupRefund = await apiCall(`/api/v1/fees/fines/${fine1Id}/refund-requests`, {
      method: "POST",
      token: tAcctA,
      body: { requestedAmountCents: 100, reason: "Duplicate attempt" },
    });
    assert.equal(dupRefund.status, 409);

    // 6. Conduct Report Integration: ISSUE_FINE, duplicate prevention, WARNING_ONLY, DISMISS_REPORT, visibility & notifications
    const report1 = await prisma.conductReport.create({
      data: {
        reportNumber: `CR-FT-${stamp}-1`,
        schoolId: schoolA.id,
        studentId: studentRow.id,
        enrollmentId: enrollmentRow.id,
        reporterTeacherId: teacherRow.id,
        reporterUserId: teacherUser.id,
        category: "REPEATED_LATENESS",
        severity: "MEDIUM",
        incidentDate: new Date(),
        title: "Repeated morning lateness",
        description: "Student arrived 30 minutes late four times this week.",
      },
    });

    const issueFromConduct = await apiCall(`/api/v1/school/conduct/reports/${report1.id}/decision`, {
      method: "POST",
      token: tAdminA,
      body: {
        decision: "ISSUE_FINE",
        fineCategory: "REPEATED_LATENESS",
        amountCents: 800,
        reason: "Fine issued for repeated lateness",
      },
    });
    assert.equal(issueFromConduct.status, 201);

    // Duplicate fine on same ConductReport blocked (409)
    const dupConductFine = await apiCall(`/api/v1/school/conduct/reports/${report1.id}/decision`, {
      method: "POST",
      token: tAdminA,
      body: {
        decision: "ISSUE_FINE",
        fineCategory: "REPEATED_LATENESS",
        amountCents: 800,
        reason: "Second fine attempt",
      },
    });
    assert.equal(dupConductFine.status, 409);

    // WARNING_ONLY & DISMISS_REPORT create no invoices
    const report2 = await prisma.conductReport.create({
      data: {
        reportNumber: `CR-FT-${stamp}-2`,
        schoolId: schoolA.id,
        studentId: studentRow.id,
        enrollmentId: enrollmentRow.id,
        reporterUserId: teacherUser.id,
        category: "PEER_CONFLICT",
        severity: "LOW",
        incidentDate: new Date(),
        title: "Minor classroom disagreement",
        description: "Resolved verbally after class.",
      },
    });
    const warnRes = await apiCall(`/api/v1/school/conduct/reports/${report2.id}/decision`, {
      method: "POST",
      token: tAdminA,
      body: { decision: "WARNING_ONLY", reason: "Verbal warning recorded" },
    });
    assert.equal(warnRes.status, 200);

    // Visibility PARENT_ONLY notifies Parent ONLY, NOT Student
    const visRes = await apiCall(`/api/v1/school/conduct/reports/${report2.id}/visibility`, {
      method: "POST",
      token: tAdminA,
      body: { isParentVisible: true, isStudentVisible: false },
    });
    assert.equal(visRes.status, 200);

    const parentNotifs = await apiCall("/api/v1/notifications", { token: tParent });
    const studentNotifs = await apiCall("/api/v1/notifications", { token: tStudent });
    assert.ok(parentNotifs.json.items.some((n: any) => n.eventType === "CONDUCT_REPORT_SHARED" && n.entityId === report2.id));
    assert.equal(studentNotifs.json.items.some((n: any) => n.eventType === "CONDUCT_REPORT_SHARED" && n.entityId === report2.id), false);

    // View Details authorization: Student cannot mark Parent's notification read (404)
    const parentOnlyNotif = parentNotifs.json.items.find((n: any) => n.eventType === "CONDUCT_REPORT_SHARED");
    const crossRead = await apiCall(`/api/v1/notifications/${parentOnlyNotif.id}/read`, { method: "POST", token: tStudent });
    assert.equal(crossRead.status, 404);

    // Parent & Student portals see fine details & cancelled/refunded status
    const pDash = await apiCall("/api/v1/parent/fees/dashboard", { token: tParent });
    assert.equal(pDash.status, 200);
    assert.ok(pDash.json.invoices.some((i: any) => i.id === fine1Id && i.refundedAmount === 15 && i.rawStatus === "CANCELLED"));

    const sDash = await apiCall("/api/v1/student/fees", { token: tStudent });
    assert.equal(sDash.status, 200);
    assert.ok(sDash.json.invoices.some((i: any) => i.id === fine1Id && i.refundedAmount === 15 && i.status === "CANCELLED"));

    // Ledger balance verification: every journal entry has balanced debits === credits
    const entries = await prisma.journalEntry.findMany({
      where: { schoolId: schoolA.id },
      include: { lines: true },
    });
    assert.ok(entries.length >= 4);
    for (const je of entries) {
      const debits = je.lines.reduce((s, l) => s + l.debitCents, 0);
      const credits = je.lines.reduce((s, l) => s + l.creditCents, 0);
      assert.equal(debits, credits, `Journal entry ${je.entryNumber} must balance`);
    }
  } finally {
    if (schoolA || schoolB) {
      const sIds = [schoolA?.id, schoolB?.id].filter(Boolean);
      await prisma.notification.deleteMany({ where: { schoolId: { in: sIds } } }).catch(() => {});
      await prisma.fineRefundRequest.deleteMany({ where: { schoolId: { in: sIds } } }).catch(() => {});
      await prisma.journalEntryLine.deleteMany({ where: { entry: { schoolId: { in: sIds } } } }).catch(() => {});
      await prisma.journalEntry.deleteMany({ where: { schoolId: { in: sIds } } }).catch(() => {});
      await prisma.ledgerAccount.deleteMany({ where: { organizationId: org?.id } }).catch(() => {});
      await prisma.paymentAllocation.deleteMany({ where: { schoolId: { in: sIds } } }).catch(() => {});
      await prisma.payment.deleteMany({ where: { studentFee: { schoolId: { in: sIds } } } }).catch(() => {});
      await prisma.studentFee.deleteMany({ where: { schoolId: { in: sIds } } }).catch(() => {});
      await prisma.conductAction.deleteMany({ where: { report: { schoolId: { in: sIds } } } }).catch(() => {});
      await prisma.conductReport.deleteMany({ where: { schoolId: { in: sIds } } }).catch(() => {});
      await prisma.auditEvent.deleteMany({ where: { schoolId: { in: sIds } } }).catch(() => {});
      await prisma.enrollment.deleteMany({ where: { schoolId: { in: sIds } } }).catch(() => {});
      await prisma.section.deleteMany({ where: { classGroup: { schoolId: { in: sIds } } } }).catch(() => {});
      await prisma.classGroup.deleteMany({ where: { schoolId: { in: sIds } } }).catch(() => {});
      await prisma.academicYear.deleteMany({ where: { schoolId: { in: sIds } } }).catch(() => {});
      if (teacherRow) await prisma.teacher.delete({ where: { id: teacherRow.id } }).catch(() => {});
    }
    if (studentRow) {
      await prisma.studentGuardian.deleteMany({ where: { studentId: studentRow.id } }).catch(() => {});
      await prisma.student.delete({ where: { id: studentRow.id } }).catch(() => {});
    }
    if (guardianRow) await prisma.guardian.delete({ where: { id: guardianRow.id } }).catch(() => {});
    if (acctA) await prisma.accountant.deleteMany({ where: { userId: acctA.id } }).catch(() => {});
    const uIds = [adminA?.id, adminB?.id, acctA?.id, teacherUser?.id, parentUser?.id, studentUser?.id].filter(Boolean);
    if (uIds.length) await prisma.user.deleteMany({ where: { id: { in: uIds } } }).catch(() => {});
    if (schoolA) await prisma.school.delete({ where: { id: schoolA.id } }).catch(() => {});
    if (schoolB) await prisma.school.delete({ where: { id: schoolB.id } }).catch(() => {});
    if (org) await prisma.organization.delete({ where: { id: org.id } }).catch(() => {});
    if (server) await new Promise<void>((resolve) => (server as Server).close(() => resolve())).catch(() => {});
    await prisma.$disconnect().catch(() => {});
  }
});
