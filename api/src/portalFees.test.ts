import assert from "node:assert/strict";
import test from "node:test";
import { prisma } from "./lib/prisma.js";
import { createApp } from "./app.js";
import { signAccessToken } from "./lib/tokens.js";

function cookieFor(user: { id: string; role: any; schoolId: string | null }) {
  return `emp_access=${signAccessToken({ sub: user.id, role: user.role, schoolId: user.schoolId })}`;
}

test("Parent & Student Fees Dashboard, Security & Financial Logic Test Suite", async (t) => {
  const app = createApp();
  const server = app.listen(0);
  const port = (server.address() as any).port;
  const base = `http://localhost:${port}`;
  const cleanup: Array<() => Promise<void>> = [];

  try {
    const branch = await prisma.school.findFirst({ where: { isActive: true } });
    assert.ok(branch, "Active branch required");

    const academicYear = await prisma.academicYear.findFirst({ where: { schoolId: branch.id } });
    assert.ok(academicYear, "AcademicYear required");

    const section = await prisma.section.findFirst({
      where: { classGroup: { schoolId: branch.id, academicYearId: academicYear.id } },
      include: { classGroup: true },
    });
    assert.ok(section, "Section required");

    const adminUser = await prisma.user.findFirst({ where: { role: "SUPER_ADMIN", status: "ACTIVE" } });
    assert.ok(adminUser, "Super Admin required");
    // Ensure admin has branch context for /fees endpoint test or use a branch school admin
    const branchAdmin = await prisma.user.create({
      data: {
        email: `fees.admin.${Date.now()}@ilays.test`,
        role: "SCHOOL_ADMIN",
        status: "ACTIVE",
        firstName: "Fees",
        lastName: "Admin",
        schoolId: branch.id,
      },
    });
    const adminCookie = cookieFor({ id: branchAdmin.id, role: "SCHOOL_ADMIN", schoolId: branch.id });
    cleanup.push(async () => {
      await prisma.user.delete({ where: { id: branchAdmin.id } }).catch(() => {});
    });

    const ts = Date.now();
    const child1Perm = `STU-FEES-1-${ts}`;
    const child2Perm = `STU-FEES-2-${ts}`;
    const otherPerm = `STU-FEES-3-${ts}`;

    const [child1, child2, otherStudent] = await Promise.all([
      prisma.student.create({
        data: {
          organizationId: branch.organizationId,
          permanentId: child1Perm,
          firstName: "Hodan",
          fatherName: "Ali",
          grandfatherName: "Hassan",
          dateOfBirth: new Date("2012-01-01"),
          gender: "FEMALE",
        },
      }),
      prisma.student.create({
        data: {
          organizationId: branch.organizationId,
          permanentId: child2Perm,
          firstName: "Yusuf",
          fatherName: "Ali",
          grandfatherName: "Hassan",
          dateOfBirth: new Date("2013-02-02"),
          gender: "MALE",
        },
      }),
      prisma.student.create({
        data: {
          organizationId: branch.organizationId,
          permanentId: otherPerm,
          firstName: "Other",
          fatherName: "Student",
          grandfatherName: "Test",
          dateOfBirth: new Date("2012-05-05"),
          gender: "MALE",
        },
      }),
    ]);

    const [enr1, enr2, enrOther] = await Promise.all([
      prisma.enrollment.create({
        data: {
          schoolId: branch.id,
          studentId: child1.id,
          academicYearId: academicYear.id,
          classGroupId: section.classGroupId,
          sectionId: section.id,
          studentNumber: `SN-1-${ts}`,
          rollNumber: 1000 + (ts % 80000) + 1,
          status: "ACTIVE",
        },
      }),
      prisma.enrollment.create({
        data: {
          schoolId: branch.id,
          studentId: child2.id,
          academicYearId: academicYear.id,
          classGroupId: section.classGroupId,
          sectionId: section.id,
          studentNumber: `SN-2-${ts}`,
          rollNumber: 1000 + (ts % 80000) + 2,
          status: "ACTIVE",
        },
      }),
      prisma.enrollment.create({
        data: {
          schoolId: branch.id,
          studentId: otherStudent.id,
          academicYearId: academicYear.id,
          classGroupId: section.classGroupId,
          sectionId: section.id,
          studentNumber: `SN-3-${ts}`,
          rollNumber: 1000 + (ts % 80000) + 3,
          status: "ACTIVE",
        },
      }),
    ]);

    const parentUser = await prisma.user.create({
      data: {
        email: `parent.fees.${ts}@ilays.test`,
        role: "PARENT",
        status: "ACTIVE",
        firstName: "Ali",
        lastName: "Hassan",
      },
    });
    const guardian = await prisma.guardian.create({
      data: {
        organizationId: branch.organizationId,
        publicId: `PAR-FEES-${ts}`,
        userId: parentUser.id,
        firstName: "Ali",
        lastName: "Hassan",
        phone: `+25261${String(ts).slice(-6)}`,
      },
    });
    await prisma.studentGuardian.createMany({
      data: [
        { guardianId: guardian.id, studentId: child1.id, relationship: "Father" },
        { guardianId: guardian.id, studentId: child2.id, relationship: "Father" },
      ],
    });

    const studentUser = await prisma.user.create({
      data: {
        email: `student.fees.${ts}@ilays.test`,
        role: "STUDENT",
        status: "ACTIVE",
        firstName: "Hodan",
        lastName: "Ali",
        personKey: child1Perm,
      },
    });

    const parentCookie = cookieFor({ id: parentUser.id, role: "PARENT", schoolId: null });
    const studentCookie = cookieFor({ id: studentUser.id, role: "STUDENT", schoolId: null });

    cleanup.push(async () => {
      await prisma.paymentReversal.deleteMany({
        where: { payment: { studentFee: { enrollmentId: { in: [enr1.id, enr2.id, enrOther.id] } } } },
      });
      await prisma.emergencyFeeOverride.deleteMany({
        where: { studentFee: { enrollmentId: { in: [enr1.id, enr2.id, enrOther.id] } } },
      });
      await prisma.payment.deleteMany({
        where: { studentFee: { enrollmentId: { in: [enr1.id, enr2.id, enrOther.id] } } },
      });
      await prisma.studentFee.deleteMany({
        where: { enrollmentId: { in: [enr1.id, enr2.id, enrOther.id] } },
      });
      await prisma.studentGuardian.deleteMany({ where: { guardianId: guardian.id } });
      await prisma.guardian.delete({ where: { id: guardian.id } }).catch(() => {});
      await prisma.enrollment.deleteMany({ where: { id: { in: [enr1.id, enr2.id, enrOther.id] } } });
      await prisma.student.deleteMany({ where: { id: { in: [child1.id, child2.id, otherStudent.id] } } });
      await prisma.user.deleteMany({ where: { id: { in: [parentUser.id, studentUser.id] } } });
    });

    let fee1Id = "";
    let fee2OverdueId = "";
    let payment1Id = "";

    await t.test("1. Financial logic: discounts, mixed payments (Cash + ZAAD), overdue & waiver calculations", async () => {
      // Invoice 1 for child1: $100 original, $20 discount -> $80 net due
      const inv1Res = await fetch(`${base}/api/v1/fees`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: adminCookie },
        body: JSON.stringify({
          enrollmentId: enr1.id,
          type: "TUITION",
          title: "September Tuition",
          billingMonth: "September 2025",
          amount: 100,
          discountAmount: 20,
        }),
      });
      assert.equal(inv1Res.status, 201);
      const inv1 = await inv1Res.json();
      fee1Id = inv1.id;

      // Mixed payment 1: $30 Cash
      const pay1Res = await fetch(`${base}/api/v1/fees/${fee1Id}/payments`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: adminCookie },
        body: JSON.stringify({ amount: 30, paymentMethod: "CASH" }),
      });
      assert.equal(pay1Res.status, 201);
      const pay1 = await pay1Res.json();
      payment1Id = pay1.id;

      // Mixed payment 2: $20 ZAAD with ref
      const pay2Res = await fetch(`${base}/api/v1/fees/${fee1Id}/payments`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: adminCookie },
        body: JSON.stringify({ amount: 20, paymentMethod: "ZAAD", transactionRef: `ZAAD-${ts}` }),
      });
      assert.equal(pay2Res.status, 201);

      // Overdue invoice for child1: $50 due in the past
      const overdueFee = await prisma.studentFee.create({
        data: {
          schoolId: branch.id,
          enrollmentId: enr1.id,
          academicYearId: academicYear.id,
          invoiceNumber: `INV-OD-${ts}`,
          type: "EXAM",
          title: "Midterm Exam Fee",
          billingMonth: "October 2025",
          amount: 50,
          dueDate: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000),
        },
      });
      fee2OverdueId = overdueFee.id;

      // Waived invoice for child2: $40
      await prisma.studentFee.create({
        data: {
          schoolId: branch.id,
          enrollmentId: enr2.id,
          academicYearId: academicYear.id,
          invoiceNumber: `INV-WV-${ts}`,
          type: "TRANSPORT",
          title: "Transport Fee",
          amount: 40,
          status: "WAIVED",
        },
      });
    });

    await t.test("2. Parent Dashboard returns accurate 6 KPIs, mixed payments, receipts, and child switching", async () => {
      const res = await fetch(`${base}/api/v1/parent/fees/dashboard?studentId=${child1.id}`, {
        headers: { Cookie: parentCookie },
      });
      assert.equal(res.status, 200);
      const body = await res.json();

      assert.equal(body.children.length, 2);
      assert.equal(body.selectedChildId, child1.id);
      // Expected: $80 (net) + $50 (overdue) = $130; Paid: $50; Balance: $80; Overdue: $50
      assert.equal(body.summary.totalExpected, 130);
      assert.equal(body.summary.totalPaid, 50);
      assert.equal(body.summary.outstandingBalance, 80);
      assert.equal(body.summary.overdueFees, 50);
      assert.equal(body.summary.totalDiscounts, 20);
      assert.equal(body.payments.length, 2);

      // Switch to child2 (waived $40 -> expected 0, waivers 40)
      const res2 = await fetch(`${base}/api/v1/parent/fees/dashboard?studentId=${child2.id}`, {
        headers: { Cookie: parentCookie },
      });
      assert.equal(res2.status, 200);
      const body2 = await res2.json();
      assert.equal(body2.summary.totalExpected, 0);
      assert.equal(body2.summary.totalWaivers, 40);

      // Receipt access for linked child succeeds
      const rcpRes = await fetch(`${base}/api/v1/parent/fees/receipts/${payment1Id}`, {
        headers: { Cookie: parentCookie },
      });
      assert.equal(rcpRes.status, 200);
      const rcp = await rcpRes.json();
      assert.equal(rcp.amount, 30);
      assert.equal(rcp.paymentMethod, "Cash (USD)");
    });

    await t.test("3. Parent security: 403 on unlinked student & cannot modify payments", async () => {
      const idorRes = await fetch(`${base}/api/v1/parent/fees/dashboard?studentId=${otherStudent.id}`, {
        headers: { Cookie: parentCookie },
      });
      assert.equal(idorRes.status, 403);

      const mutateRes = await fetch(`${base}/api/v1/fees/${fee1Id}/payments`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: parentCookie },
        body: JSON.stringify({ amount: 10 }),
      });
      assert.equal(mutateRes.status, 403);
    });

    await t.test("4. Student Portal: returns itemized read-only view and blocks parent/admin routes", async () => {
      const stuRes = await fetch(`${base}/api/v1/student/fees`, {
        headers: { Cookie: studentCookie },
      });
      assert.equal(stuRes.status, 200);
      const stuBody = await stuRes.json();
      assert.equal(stuBody.summary.totalFees, 130);
      assert.equal(stuBody.summary.totalPaid, 50);
      assert.equal(stuBody.summary.remainingBalance, 80);
      assert.equal(stuBody.summary.overdueBalance, 50);
      assert.equal(stuBody.summary.paymentStatus, "PARTIAL");
      assert.ok(Array.isArray(stuBody.categories) && stuBody.categories.length >= 2);
      assert.ok(Array.isArray(stuBody.invoices) && stuBody.invoices.length === 2);
      assert.ok(Array.isArray(stuBody.payments) && stuBody.payments.length >= 1);

      // Student cannot access Parent Dashboard or Admin Fees
      const parentRouteRes = await fetch(`${base}/api/v1/parent/fees/dashboard`, {
        headers: { Cookie: studentCookie },
      });
      assert.equal(parentRouteRes.status, 403);

      const adminRouteRes = await fetch(`${base}/api/v1/fees/${fee2OverdueId}/waive`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: studentCookie },
        body: JSON.stringify({ reason: "Self waive attempt" }),
      });
      assert.equal(adminRouteRes.status, 403);
    });

    await t.test("5. Shared phone cannot leak fees, empty fees return NO_FEES, and waiver/reversal write audits", async () => {
      // Shared phone user without verified personKey must NOT see child1's fees
      const sharedPhone = `+2526199${String(ts).slice(-4)}`;
      await prisma.student.update({ where: { id: child1.id }, data: { phone: sharedPhone } });
      const phoneOnlyUser = await prisma.user.create({
        data: {
          email: `phone.only.${ts}@ilays.test`,
          role: "STUDENT",
          status: "ACTIVE",
          firstName: "Phone",
          lastName: "Only",
          phone: sharedPhone,
          personKey: null,
        },
      });
      cleanup.push(async () => {
        await prisma.user.delete({ where: { id: phoneOnlyUser.id } }).catch(() => {});
      });

      const phoneCookie = cookieFor({ id: phoneOnlyUser.id, role: "STUDENT", schoolId: null });
      const leakRes = await fetch(`${base}/api/v1/student/fees`, { headers: { Cookie: phoneCookie } });
      assert.equal(leakRes.status, 200);
      const leakBody = await leakRes.json();
      assert.equal(leakBody.summary.totalFees, 0);
      assert.equal(leakBody.summary.paymentStatus, "NO_FEES");

      // Direct void bypass by SCHOOL_ADMIN is blocked (403); SUPER_ADMIN emergency void preserves original Payment + writes EMERGENCY_PAYMENT_VOID audit
      const superAdminForVoid = await prisma.user.findFirst({ where: { role: "SUPER_ADMIN", status: "ACTIVE" } });
      assert.ok(superAdminForVoid, "Super Admin required for emergency void/waive");
      const superVoidCookie = cookieFor({ id: superAdminForVoid.id, role: "SUPER_ADMIN", schoolId: null });

      const voidBlockedRes = await fetch(`${base}/api/v1/payments/${payment1Id}/void`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: adminCookie },
        body: JSON.stringify({ reason: "Duplicate cash entry" }),
      });
      assert.equal(voidBlockedRes.status, 403);

      const voidRes = await fetch(`${base}/api/v1/payments/${payment1Id}/void`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: superVoidCookie },
        body: JSON.stringify({ reason: "Duplicate cash entry" }),
      });
      assert.equal(voidRes.status, 200);
      const voidedPayment = await prisma.payment.findUnique({ where: { id: payment1Id } });
      assert.ok(voidedPayment?.voidedAt);
      assert.equal(voidedPayment?.voidReason, "Duplicate cash entry");

      // Direct waiver bypass by SCHOOL_ADMIN is blocked (403); SUPER_ADMIN emergency waiver succeeds and writes audit
      const schoolAdminWaiveRes = await fetch(`${base}/api/v1/fees/${fee2OverdueId}/waive`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: adminCookie },
        body: JSON.stringify({ reason: "Scholarship approval" }),
      });
      assert.equal(schoolAdminWaiveRes.status, 403);

      const superAdminUser = await prisma.user.create({
        data: {
          email: `super.portal.${ts}@ilays.test`,
          role: "SUPER_ADMIN",
          status: "ACTIVE",
          firstName: "Super",
          lastName: "Tester",
        },
      });
      cleanup.push(async () => {
        await prisma.user.delete({ where: { id: superAdminUser.id } }).catch(() => {});
      });
      const superCookie = cookieFor({ id: superAdminUser.id, role: "SUPER_ADMIN", schoolId: null });
      const waiveRes = await fetch(`${base}/api/v1/fees/${fee2OverdueId}/waive`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: superCookie },
        body: JSON.stringify({ reason: "Emergency scholarship approval" }),
      });
      assert.equal(waiveRes.status, 200);

      const audits = await prisma.auditEvent.findMany({
        where: { entityId: { in: [payment1Id, fee2OverdueId] } },
      });
      assert.ok(audits.some((a) => a.action === "EMERGENCY_PAYMENT_VOID"));
      assert.ok(audits.some((a) => a.action === "EMERGENCY_FEE_WAIVE"));
    });

    await t.test("6. Parent Portal paymentBreakdown aggregates 6-method allocations, legacy fallback & excludes voided records", async () => {
      // Create a fresh fee for child2 (linked to parentUser) and test 6-method $40 split + legacy $15 + voided $20
      const fee6 = await prisma.studentFee.create({
        data: {
          schoolId: branch.id,
          enrollmentId: enr2.id,
          academicYearId: academicYear.id,
          invoiceNumber: `INV-6M-${ts}`,
          type: "TUITION",
          title: "Six Method Breakdown Tuition",
          billingMonth: "October 2026",
          amount: 75,
          amountCents: 7500,
          paidAmount: 55,
          paidCents: 5500,
          status: "PARTIALLY_PAID",
        },
      });
      cleanup.push(async () => {
        await prisma.paymentAllocation.deleteMany({ where: { payment: { studentFeeId: fee6.id } } }).catch(() => {});
        await prisma.payment.deleteMany({ where: { studentFeeId: fee6.id } }).catch(() => {});
        await prisma.studentFee.delete({ where: { id: fee6.id } }).catch(() => {});
      });

      const [p6, pLegacy, pVoided] = await Promise.all([
        prisma.payment.create({
          data: {
            studentFeeId: fee6.id,
            receiptNumber: `RCT-6M-${ts}`,
            amount: 40,
            amountCents: 4000,
            paymentMethod: "CASH",
            recordedByUserId: adminUser.id,
            allocations: {
              create: [
                { organizationId: branch.organizationId, schoolId: branch.id, paymentMethod: "CASH", amountCents: 1000 },
                { organizationId: branch.organizationId, schoolId: branch.id, paymentMethod: "ZAAD", amountCents: 1000 },
                { organizationId: branch.organizationId, schoolId: branch.id, paymentMethod: "EDAHAB", amountCents: 500 },
                { organizationId: branch.organizationId, schoolId: branch.id, paymentMethod: "SAHAL", amountCents: 500 },
                { organizationId: branch.organizationId, schoolId: branch.id, paymentMethod: "BANK_TRANSFER", amountCents: 500 },
                { organizationId: branch.organizationId, schoolId: branch.id, paymentMethod: "OTHER", amountCents: 500 },
                { organizationId: branch.organizationId, schoolId: branch.id, paymentMethod: "CASH", amountCents: 900, isVoided: true },
              ],
            },
          },
        }),
        prisma.payment.create({
          data: {
            studentFeeId: fee6.id,
            receiptNumber: `RCT-LEG-${ts}`,
            amount: 15,
            amountCents: 1500,
            paymentMethod: "ZAAD",
            recordedByUserId: adminUser.id,
          },
        }),
        prisma.payment.create({
          data: {
            studentFeeId: fee6.id,
            receiptNumber: `RCT-VOID-${ts}`,
            amount: 20,
            amountCents: 2000,
            paymentMethod: "CASH",
            recordedByUserId: adminUser.id,
            voidedAt: new Date(),
            voidReason: "Voided test payment",
          },
        }),
      ]);
      assert.ok(p6 && pLegacy && pVoided);

      const res = await fetch(`${base}/api/v1/parent/fees/dashboard?studentId=${child2.id}`, {
        headers: { Cookie: parentCookie },
      });
      assert.equal(res.status, 200);
      const body = await res.json();
      const byRaw = new Map<string, number>((body.paymentBreakdown ?? []).map((b: any) => [b.rawMethod, b.amount]));
      assert.equal(byRaw.get("CASH"), 10);
      assert.equal(byRaw.get("ZAAD"), 25); // 10 from 6-method split + 15 legacy fallback
      assert.equal(byRaw.get("EDAHAB"), 5);
      assert.equal(byRaw.get("SAHAL"), 5);
      assert.equal(byRaw.get("BANK_TRANSFER"), 5);
      assert.equal(byRaw.get("OTHER"), 5);
      const totalBreakdown = (body.paymentBreakdown ?? []).reduce((s: number, b: any) => s + b.amount, 0);
      assert.equal(totalBreakdown, 55); // $40 split + $15 legacy (voided $20 & voided $9 alloc excluded)
    });
  } finally {
    for (const fn of cleanup.reverse()) {
      await fn();
    }
    await new Promise<void>((resolve) => server.close(() => resolve()));
    (server as any).closeAllConnections?.();
    await prisma.$disconnect();
  }
});
