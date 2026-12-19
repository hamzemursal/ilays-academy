import assert from "node:assert/strict";
import test from "node:test";
import { createApp } from "./app.js";
import { prisma } from "./lib/prisma.js";
import { signAccessToken } from "./lib/tokens.js";

function cookieFor(user: { id: string; role: any; schoolId: string | null }) {
  return `emp_access=${signAccessToken({ sub: user.id, role: user.role, schoolId: user.schoolId })}`;
}

test("Section-Based Monthly Collection: Annual vs Monthly aggregation, CANCELLED/WAIVED exclusion, billingMonth filtering & partial payment", async (t) => {
  const app = createApp();
  const server = app.listen(0);
  const port = (server.address() as any).port;
  const base = `http://localhost:${port}`;
  const cleanup: Array<() => Promise<void>> = [];

  try {
    const branch = await prisma.school.findFirst({ where: { isActive: true } });
    assert.ok(branch, "Active branch required");

    const ts = Date.now();
    const admin = await prisma.user.create({
      data: {
        email: `sec.monthly.admin.${ts}@ilays.test`,
        role: "SCHOOL_ADMIN",
        status: "ACTIVE",
        firstName: "Collection",
        lastName: "Tester",
        schoolId: branch.id,
      },
    });
    const adminCookie = cookieFor({ id: admin.id, role: "SCHOOL_ADMIN", schoolId: branch.id });
    cleanup.push(async () => {
      await prisma.user.delete({ where: { id: admin.id } }).catch(() => {});
    });

    // Create isolated AcademicYear (Sep 2026 - Nov 2026 -> 3 chronological months), ClassGroup & Section
    const ay = await prisma.academicYear.create({
      data: {
        schoolId: branch.id,
        name: `Test-AY-${ts}`,
        startDate: new Date("2026-09-01T00:00:00.000Z"),
        endDate: new Date("2026-11-30T23:59:59.000Z"),
        isCurrent: false,
      },
    });
    cleanup.push(async () => {
      await prisma.academicYear.delete({ where: { id: ay.id } }).catch(() => {});
    });

    const cg = await prisma.classGroup.create({
      data: {
        schoolId: branch.id,
        academicYearId: ay.id,
        level: "CLASS_1",
      },
    });
    cleanup.push(async () => {
      await prisma.classGroup.delete({ where: { id: cg.id } }).catch(() => {});
    });

    const section = await prisma.section.create({
      data: {
        classGroupId: cg.id,
        name: `TestSec-${ts}`,
      },
    });
    cleanup.push(async () => {
      await prisma.section.delete({ where: { id: section.id } }).catch(() => {});
    });

    const [s1, s2, s3] = await Promise.all([
      prisma.student.create({
        data: {
          organizationId: branch.organizationId,
          permanentId: `STU-SMC-1-${ts}`,
          firstName: "Amina",
          fatherName: "Hassan",
          grandfatherName: "Nur",
          gender: "FEMALE",
          dateOfBirth: new Date("2015-01-01"),
          admissionDate: new Date("2026-09-01"),
        },
      }),
      prisma.student.create({
        data: {
          organizationId: branch.organizationId,
          permanentId: `STU-SMC-2-${ts}`,
          firstName: "Bilal",
          fatherName: "Omar",
          grandfatherName: "Ali",
          gender: "MALE",
          dateOfBirth: new Date("2015-02-01"),
          admissionDate: new Date("2026-09-01"),
        },
      }),
      prisma.student.create({
        data: {
          organizationId: branch.organizationId,
          permanentId: `STU-SMC-3-${ts}`,
          firstName: "Cali",
          fatherName: "Farah",
          grandfatherName: "Yusuf",
          gender: "MALE",
          dateOfBirth: new Date("2015-03-01"),
          admissionDate: new Date("2026-10-01"),
        },
      }),
    ]);
    cleanup.push(async () => {
      await prisma.student.deleteMany({ where: { id: { in: [s1.id, s2.id, s3.id] } } }).catch(() => {});
    });

    const [e1, e2, e3] = await Promise.all([
      prisma.enrollment.create({
        data: { schoolId: branch.id, academicYearId: ay.id, classGroupId: cg.id, sectionId: section.id, studentId: s1.id, rollNumber: 1, studentNumber: `ENR-SMC-1-${ts}`, status: "ACTIVE" },
      }),
      prisma.enrollment.create({
        data: { schoolId: branch.id, academicYearId: ay.id, classGroupId: cg.id, sectionId: section.id, studentId: s2.id, rollNumber: 2, studentNumber: `ENR-SMC-2-${ts}`, status: "ACTIVE" },
      }),
      prisma.enrollment.create({
        data: { schoolId: branch.id, academicYearId: ay.id, classGroupId: cg.id, sectionId: section.id, studentId: s3.id, rollNumber: 3, studentNumber: `ENR-SMC-3-${ts}`, status: "ACTIVE" },
      }),
    ]);
    cleanup.push(async () => {
      await prisma.enrollment.deleteMany({ where: { id: { in: [e1.id, e2.id, e3.id] } } }).catch(() => {});
    });

    // September 2026: s1 ($50 UNPAID), s2 ($50 -> WAIVED), s3 (NO invoice because admitted Oct 1)
    // October 2026: s1 ($50 UNPAID), s2 ($50 CANCELLED), s3 ($40 after $10 discount UNPAID)
    const [sep1, sep2Waived, oct1, oct2Cancelled, oct3Discounted] = await Promise.all([
      prisma.studentFee.create({
        data: {
          schoolId: branch.id,
          collectionOwnerSchoolId: branch.id,
          academicYearId: ay.id,
          enrollmentId: e1.id,
          type: "TUITION",
          title: "September 2026 Tuition",
          billingMonth: "September 2026",
          amount: 50,
          amountCents: 5000,
          discountAmount: 0,
          discountCents: 0,
          paidAmount: 0,
          paidCents: 0,
          status: "UNPAID",
          dueDate: new Date("2026-09-05T00:00:00.000Z"),
        },
      }),
      prisma.studentFee.create({
        data: {
          schoolId: branch.id,
          collectionOwnerSchoolId: branch.id,
          academicYearId: ay.id,
          enrollmentId: e2.id,
          type: "TUITION",
          title: "September 2026 Tuition (Waived)",
          billingMonth: "September 2026",
          amount: 50,
          amountCents: 5000,
          discountAmount: 50,
          discountCents: 5000,
          paidAmount: 0,
          paidCents: 0,
          status: "WAIVED",
          dueDate: new Date("2026-09-05T00:00:00.000Z"),
        },
      }),
      prisma.studentFee.create({
        data: {
          schoolId: branch.id,
          collectionOwnerSchoolId: branch.id,
          academicYearId: ay.id,
          enrollmentId: e1.id,
          type: "TUITION",
          title: "October 2026 Tuition",
          billingMonth: "October 2026",
          amount: 50,
          amountCents: 5000,
          discountAmount: 0,
          discountCents: 0,
          paidAmount: 0,
          paidCents: 0,
          status: "UNPAID",
          dueDate: new Date("2026-10-05T00:00:00.000Z"),
        },
      }),
      prisma.studentFee.create({
        data: {
          schoolId: branch.id,
          collectionOwnerSchoolId: branch.id,
          academicYearId: ay.id,
          enrollmentId: e2.id,
          type: "TUITION",
          title: "October 2026 Tuition (Cancelled)",
          billingMonth: "October 2026",
          amount: 50,
          amountCents: 5000,
          discountAmount: 0,
          discountCents: 0,
          paidAmount: 0,
          paidCents: 0,
          status: "CANCELLED",
          dueDate: new Date("2026-10-05T00:00:00.000Z"),
        },
      }),
      prisma.studentFee.create({
        data: {
          schoolId: branch.id,
          collectionOwnerSchoolId: branch.id,
          academicYearId: ay.id,
          enrollmentId: e3.id,
          type: "TUITION",
          title: "October 2026 Tuition (Discounted)",
          billingMonth: "October 2026",
          amount: 50,
          amountCents: 5000,
          discountAmount: 10,
          discountCents: 1000,
          paidAmount: 0,
          paidCents: 0,
          status: "UNPAID",
          dueDate: new Date("2026-10-05T00:00:00.000Z"),
        },
      }),
    ]);

    cleanup.push(async () => {
      const feeIds = [sep1.id, sep2Waived.id, oct1.id, oct2Cancelled.id, oct3Discounted.id];
      const payments = await prisma.payment.findMany({ where: { studentFeeId: { in: feeIds } }, select: { id: true } });
      const paymentIds = payments.map((p) => p.id);
      if (paymentIds.length > 0) {
        await prisma.paymentAllocation.deleteMany({ where: { paymentId: { in: paymentIds } } }).catch(() => {});
        const journals = await prisma.journalEntry.findMany({ where: { sourceId: { in: paymentIds } }, select: { id: true } });
        const jIds = journals.map((j) => j.id);
        if (jIds.length > 0) {
          await prisma.journalEntryLine.deleteMany({ where: { entryId: { in: jIds } } }).catch(() => {});
          await prisma.journalEntry.deleteMany({ where: { id: { in: jIds } } }).catch(() => {});
        }
        await prisma.payment.deleteMany({ where: { id: { in: paymentIds } } }).catch(() => {});
      }
      await prisma.studentFee.deleteMany({ where: { id: { in: feeIds } } }).catch(() => {});
    });

    await t.test("1. Monthly overview returns chronological months from AcademicYear and accurate annual vs monthly totals", async () => {
      const res = await fetch(`${base}/api/v1/fees/collection/sections/${section.id}/monthly-overview`, {
        headers: { cookie: adminCookie },
      });
      assert.equal(res.status, 200);
      const data = (await res.json()) as any;

      assert.equal(data.monthlyOverview.length, 3);
      assert.deepEqual(
        data.monthlyOverview.map((m: any) => m.billingMonth),
        ["September 2026", "October 2026", "November 2026"],
      );

      // Annual Expected = Sep1 ($50) + Oct1 ($50) + Oct3 ($40) = $140 (14000 cents); WAIVED & CANCELLED excluded
      assert.equal(data.annualSummary.expectedCents, 14000);
      assert.equal(data.annualSummary.collectedCents, 0);
      assert.equal(data.annualSummary.outstandingCents, 14000);
      assert.equal(data.annualSummary.studentsWithObligations, 2); // s1 and s3

      const sep = data.monthlyOverview[0];
      assert.equal(sep.expectedCents, 5000);
      assert.equal(sep.expectedStudents, 1);
      assert.equal(sep.waivedStudents, 1);
      assert.equal(sep.unpaidStudents, 1);

      const oct = data.monthlyOverview[1];
      assert.equal(oct.expectedCents, 9000);
      assert.equal(oct.expectedStudents, 2); // s1 and s3 (s2 was CANCELLED)
      assert.equal(oct.unpaidStudents, 2);

      const nov = data.monthlyOverview[2];
      assert.equal(nov.invoiceCount, 0);
      assert.equal(nov.expectedCents, 0);
    });

    await t.test("2. Filtering students by billingMonth returns only students with non-cancelled invoices in that month", async () => {
      const sepRes = await fetch(
        `${base}/api/v1/fees/collection/sections/${section.id}/students?billingMonth=${encodeURIComponent("September 2026")}`,
        { headers: { cookie: adminCookie } },
      );
      assert.equal(sepRes.status, 200);
      const sepData = (await sepRes.json()) as any;
      assert.equal(sepData.students.length, 2); // s1 (UNPAID) and s2 (WAIVED), s3 excluded
      const s2Row = sepData.students.find((s: any) => s.studentId === s2.id);
      assert.equal(s2Row.feeStatus, "WAIVED");
      assert.equal(s2Row.expectedCents, 0);

      const octRes = await fetch(
        `${base}/api/v1/fees/collection/sections/${section.id}/students?billingMonth=${encodeURIComponent("October 2026")}`,
        { headers: { cookie: adminCookie } },
      );
      assert.equal(octRes.status, 200);
      const octData = (await octRes.json()) as any;
      assert.equal(octData.students.length, 2); // s1 and s3 (s2 CANCELLED excluded)
      const s3Row = octData.students.find((s: any) => s.studentId === s3.id);
      assert.equal(s3Row.grossCents, 5000);
      assert.equal(s3Row.discountCents, 1000);
      assert.equal(s3Row.expectedCents, 4000);
    });

    await t.test("3. Recording partial payment updates student balance and section monthly/annual totals without double counting", async () => {
      const payRes = await fetch(`${base}/api/v1/fees/${sep1.id}/payments`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          cookie: adminCookie,
        },
        body: JSON.stringify({
          allocations: [{ paymentMethod: "ZAAD", amountCents: 2000, transactionRef: `TX-${ts}` }],
          idempotencyKey: `smc-pay-${ts}`,
        }),
      });
      assert.equal(payRes.status, 201);

      const overviewRes = await fetch(`${base}/api/v1/fees/collection/sections/${section.id}/monthly-overview`, {
        headers: { cookie: adminCookie },
      });
      assert.equal(overviewRes.status, 200);
      const overview = (await overviewRes.json()) as any;

      assert.equal(overview.annualSummary.expectedCents, 14000);
      assert.equal(overview.annualSummary.collectedCents, 2000);
      assert.equal(overview.annualSummary.outstandingCents, 12000);

      const sep = overview.monthlyOverview[0];
      assert.equal(sep.collectedCents, 2000);
      assert.equal(sep.outstandingCents, 3000);
      assert.equal(sep.partiallyPaidStudents, 1);
      assert.equal(sep.unpaidStudents, 0);

      // Complete remaining $30 of sep1 -> becomes PAID
      const payRemRes = await fetch(`${base}/api/v1/fees/${sep1.id}/payments`, {
        method: "POST",
        headers: { "content-type": "application/json", cookie: adminCookie },
        body: JSON.stringify({
          allocations: [{ paymentMethod: "CASH", amountCents: 3000 }],
          idempotencyKey: `smc-pay-rem-${ts}`,
        }),
      });
      assert.equal(payRemRes.status, 201);

      const sepStudentsAfter = await fetch(
        `${base}/api/v1/fees/collection/sections/${section.id}/students?billingMonth=${encodeURIComponent("September 2026")}`,
        { headers: { cookie: adminCookie } },
      );
      const sepStudentsData = (await sepStudentsAfter.json()) as any;
      const s1RowAfter = sepStudentsData.students.find((s: any) => s.studentId === s1.id);
      assert.equal(s1RowAfter.feeStatus, "PAID");
      assert.equal(s1RowAfter.paidCents, 5000);
      assert.equal(s1RowAfter.outstandingCents, 0);
    });

    await t.test("4. Mixed payment methods ($20 CASH + $30 ZAAD) creates 2 allocations, receipt, and balanced JournalEntry", async () => {
      const mixRes = await fetch(`${base}/api/v1/fees/${oct1.id}/payments`, {
        method: "POST",
        headers: { "content-type": "application/json", cookie: adminCookie },
        body: JSON.stringify({
          allocations: [
            { paymentMethod: "CASH", amountCents: 2000 },
            { paymentMethod: "ZAAD", amountCents: 3000, transactionRef: `MIX-${ts}` },
          ],
          idempotencyKey: `smc-mix-${ts}`,
        }),
      });
      assert.equal(mixRes.status, 201);
      const mixBody = (await mixRes.json()) as any;
      assert.ok(mixBody.receiptNumber?.startsWith("RCP-"), "Receipt number must start with RCP-");

      const payment = await prisma.payment.findUnique({
        where: { id: mixBody.id },
        include: { allocations: true },
      });
      assert.ok(payment);
      assert.equal(payment.amountCents, 5000);
      assert.equal(payment.allocations.length, 2);

      const journal = await prisma.journalEntry.findFirst({
        where: { sourceId: payment.id },
        include: { lines: true },
      });
      assert.ok(journal, "Balanced JournalEntry must exist");
      const debits = journal.lines.reduce((s, l) => s + l.debitCents, 0);
      const credits = journal.lines.reduce((s, l) => s + l.creditCents, 0);
      assert.equal(debits, 5000);
      assert.equal(credits, 5000);
    });

    await t.test("5. Accountant role: can view collection & collect payment, blocked from sync/setup; cross-branch blocked", async () => {
      const accUser = await prisma.user.create({
        data: {
          email: `smc.accountant.${ts}@ilays.test`,
          role: "ACCOUNTANT",
          status: "ACTIVE",
          firstName: "Accountant",
          lastName: "Tester",
          schoolId: branch.id,
        },
      });
      const accRecord = await prisma.accountant.create({
        data: {
          organizationId: branch.organizationId,
          userId: accUser.id,
          publicId: `ACC-SMC-${ts}`,
          phone: `+25261000${String(ts).slice(-4)}`,
          status: "ACTIVE",
          branches: {
            create: { schoolId: branch.id, status: "ACTIVE" },
          },
        },
      });
      cleanup.push(async () => {
        await prisma.accountantSchool.deleteMany({ where: { accountantId: accRecord.id } }).catch(() => {});
        await prisma.accountant.delete({ where: { id: accRecord.id } }).catch(() => {});
        await prisma.user.delete({ where: { id: accUser.id } }).catch(() => {});
      });

      const accCookie = cookieFor({ id: accUser.id, role: "ACCOUNTANT", schoolId: branch.id });

      const ovRes = await fetch(`${base}/api/v1/fees/collection/sections/${section.id}/monthly-overview`, {
        headers: { cookie: accCookie },
      });
      assert.equal(ovRes.status, 200);

      const syncRes = await fetch(`${base}/api/v1/fees/collection/sections/${section.id}/sync`, {
        method: "POST",
        headers: { cookie: accCookie },
      });
      assert.equal(syncRes.status, 403, "Accountant must be blocked from section sync");

      const payRes = await fetch(`${base}/api/v1/fees/${oct3Discounted.id}/payments`, {
        method: "POST",
        headers: { "content-type": "application/json", cookie: accCookie },
        body: JSON.stringify({
          allocations: [{ paymentMethod: "SAHAL", amountCents: 4000, transactionRef: `ACC-${ts}` }],
          idempotencyKey: `smc-acc-pay-${ts}`,
        }),
      });
      assert.equal(payRes.status, 201);

      // Cross-branch isolation check
      const otherBranch = await prisma.school.findFirst({ where: { id: { not: branch.id }, isActive: true } });
      if (otherBranch) {
        const otherAdmin = await prisma.user.create({
          data: {
            email: `smc.other.${ts}@ilays.test`,
            role: "SCHOOL_ADMIN",
            status: "ACTIVE",
            firstName: "Other",
            lastName: "Admin",
            schoolId: otherBranch.id,
          },
        });
        cleanup.push(async () => {
          await prisma.user.delete({ where: { id: otherAdmin.id } }).catch(() => {});
        });
        const otherCookie = cookieFor({ id: otherAdmin.id, role: "SCHOOL_ADMIN", schoolId: otherBranch.id });
        const crossRes = await fetch(`${base}/api/v1/fees/collection/sections/${section.id}/monthly-overview`, {
          headers: { cookie: otherCookie },
        });
        assert.ok(crossRes.status === 403 || crossRes.status === 404, "Cross-branch access must be denied");
      }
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
