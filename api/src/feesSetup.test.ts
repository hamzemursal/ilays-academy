import assert from "node:assert/strict";
import test from "node:test";
import { prisma } from "./lib/prisma.js";
import { createApp } from "./app.js";
import { signAccessToken } from "./lib/tokens.js";
import { resolveBillingScheduleForEnrollment } from "./lib/feesSetup.js";

function cookieFor(user: { id: string; role: any; schoolId: string | null }) {
  return `emp_access=${signAccessToken({ sub: user.id, role: user.role, schoolId: user.schoolId })}`;
}

test("Student Fees Setup & Admission Billing Test Suite", async (t) => {
  const app = createApp();
  const server = app.listen(0);
  const port = (server.address() as any).port;
  const base = `http://localhost:${port}`;
  const cleanup: Array<() => Promise<void>> = [];

  try {
    const branches = await prisma.school.findMany({ where: { isActive: true }, take: 2 });
    assert.ok(branches.length >= 2, "At least 2 active branches required");
    const [branchA, branchB] = branches;

    const ts = Date.now();
    const adminA = await prisma.user.create({
      data: {
        email: `setup.admin.a.${ts}@ilays.test`,
        role: "SCHOOL_ADMIN",
        status: "ACTIVE",
        firstName: "Setup",
        lastName: "AdminA",
        schoolId: branchA.id,
      },
    });
    const empA = await prisma.employee.create({
      data: {
        organizationId: branchA.organizationId,
        firstName: "Setup",
        lastName: "AdminA",
        phone: `+2526190${String(ts).slice(-4)}`,
        email: adminA.email,
      },
    });
    const schoolAdminA = await prisma.schoolAdmin.create({
      data: {
        publicId: `ADM-SETUP-${ts}`,
        userId: adminA.id,
        organizationId: branchA.organizationId,
        employeeId: empA.id,
        status: "ACTIVE",
      },
    });
    const adminSchoolA = await prisma.adminSchool.create({
      data: {
        adminId: schoolAdminA.id,
        schoolId: branchA.id,
        status: "ACTIVE",
      },
    });
    const adminACookie = cookieFor({ id: adminA.id, role: "SCHOOL_ADMIN", schoolId: branchA.id });
    cleanup.push(async () => {
      await prisma.adminSchool.delete({ where: { id: adminSchoolA.id } }).catch(() => {});
      await prisma.schoolAdmin.delete({ where: { id: schoolAdminA.id } }).catch(() => {});
      await prisma.employee.delete({ where: { id: empA.id } }).catch(() => {});
      await prisma.user.delete({ where: { id: adminA.id } }).catch(() => {});
    });

    // Create dedicated future Academic Year (July 2026 - June 2027) on Branch A
    let yearId = "";
    let class1Id = "";
    let class2Id = "";
    let section1Id = "";

    await t.test("1. Creates July 2026 - June 2027 academic year and rejects invalid/overlapping dates", async () => {
      const invalidRes = await fetch(`${base}/api/v1/academic-years`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: adminACookie },
        body: JSON.stringify({
          name: `Invalid Year ${ts}`,
          startDate: "2027-06-30",
          endDate: "2026-07-01",
        }),
      });
      assert.equal(invalidRes.status, 400);

      const okRes = await fetch(`${base}/api/v1/academic-years`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: adminACookie },
        body: JSON.stringify({
          name: `2026/2027 Setup ${ts}`,
          startDate: "2026-07-01",
          endDate: "2027-06-30",
          isCurrent: false,
        }),
      });
      assert.equal(okRes.status, 201);
      const year = await okRes.json();
      yearId = year.id;

      // Overlapping date range must be rejected
      const overlapRes = await fetch(`${base}/api/v1/academic-years`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: adminACookie },
        body: JSON.stringify({
          name: `2026/2027 Overlap ${ts}`,
          startDate: "2026-09-01",
          endDate: "2027-05-30",
        }),
      });
      assert.equal(overlapRes.status, 409);

      const cg1 = await prisma.classGroup.create({
        data: { schoolId: branchA.id, academicYearId: yearId, level: "CLASS_1" },
      });
      const cg2 = await prisma.classGroup.create({
        data: { schoolId: branchA.id, academicYearId: yearId, level: "CLASS_2" },
      });
      const sec1 = await prisma.section.create({
        data: { classGroupId: cg1.id, name: "A" },
      });
      class1Id = cg1.id;
      class2Id = cg2.id;
      section1Id = sec1.id;

      cleanup.push(async () => {
        await prisma.studentFee.deleteMany({ where: { academicYearId: yearId } }).catch(() => {});
        await prisma.enrollment.deleteMany({ where: { academicYearId: yearId } }).catch(() => {});
        await prisma.classFeeStructure.deleteMany({ where: { academicYearId: yearId } }).catch(() => {});
        await prisma.section.deleteMany({ where: { classGroupId: { in: [class1Id, class2Id] } } }).catch(() => {});
        await prisma.classGroup.deleteMany({ where: { id: { in: [class1Id, class2Id] } } }).catch(() => {});
        await prisma.term.deleteMany({ where: { academicYearId: yearId } }).catch(() => {});
        await prisma.academicYear.delete({ where: { id: yearId } }).catch(() => {});
      });
    });

    await t.test("2. Different classes have independent monthly fees & chargeable months; invalid amounts rejected", async () => {
      const badAmount = await fetch(`${base}/api/v1/fees-setup`, {
        method: "PUT",
        headers: { "Content-Type": "application/json", Cookie: adminACookie },
        body: JSON.stringify({
          academicYearId: yearId,
          classGroupId: class1Id,
          monthlyFee: 0,
          chargeableMonths: ["SEPTEMBER"],
        }),
      });
      assert.equal(badAmount.status, 400);

      const res1 = await fetch(`${base}/api/v1/fees-setup`, {
        method: "PUT",
        headers: { "Content-Type": "application/json", Cookie: adminACookie },
        body: JSON.stringify({
          academicYearId: yearId,
          classGroupId: class1Id,
          monthlyFee: 40,
          chargeableMonths: ["SEPTEMBER", "OCTOBER", "NOVEMBER", "DECEMBER", "JANUARY", "FEBRUARY", "MARCH", "APRIL", "MAY", "JUNE"],
          chargeAdmissionMonth: true,
        }),
      });
      assert.equal(res1.status, 200);
      const data1 = await res1.json();
      assert.equal(data1.annualExpected, 400);

      const res2 = await fetch(`${base}/api/v1/fees-setup`, {
        method: "PUT",
        headers: { "Content-Type": "application/json", Cookie: adminACookie },
        body: JSON.stringify({
          academicYearId: yearId,
          classGroupId: class2Id,
          monthlyFee: 60,
          chargeableMonths: ["JULY", "AUGUST", "SEPTEMBER", "OCTOBER", "NOVEMBER", "DECEMBER", "JANUARY", "FEBRUARY", "MARCH", "APRIL", "MAY", "JUNE"],
          chargeAdmissionMonth: false,
        }),
      });
      assert.equal(res2.status, 200);
      const data2 = await res2.json();
      assert.equal(data2.annualExpected, 720);
    });

    await t.test("3. Admission-month & pre-admission rules exclude months prior to admission", async () => {
      const yr = { startDate: new Date("2026-07-01T00:00:00Z"), endDate: new Date("2027-06-30T00:00:00Z") };
      const allMonths = ["JULY", "AUGUST", "SEPTEMBER", "OCTOBER", "NOVEMBER", "DECEMBER", "JANUARY", "FEBRUARY", "MARCH", "APRIL", "MAY", "JUNE"];
      const admittedOct = new Date("2026-10-15T00:00:00Z");

      const withAdmissionMonth = resolveBillingScheduleForEnrollment(
        { monthlyFee: 50, chargeableMonths: allMonths, chargeAdmissionMonth: true, dueDayOfMonth: 5 },
        yr,
        admittedOct,
      );
      // Oct 2026 through Jun 2027 = 9 months (Jul, Aug, Sep excluded)
      assert.equal(withAdmissionMonth.length, 9);
      assert.equal(withAdmissionMonth[0].billingMonthLabel, "October 2026");

      const withoutAdmissionMonth = resolveBillingScheduleForEnrollment(
        { monthlyFee: 50, chargeableMonths: allMonths, chargeAdmissionMonth: false, dueDayOfMonth: 5 },
        yr,
        admittedOct,
      );
      // Nov 2026 through Jun 2027 = 8 months (Oct also skipped)
      assert.equal(withoutAdmissionMonth.length, 8);
      assert.equal(withoutAdmissionMonth[0].billingMonthLabel, "November 2026");
    });

    await t.test("4. Cross-branch isolation: Branch A admin cannot access or modify Branch B setup", async () => {
      const getOther = await fetch(`${base}/api/v1/fees-setup?schoolId=${branchB.id}`, {
        headers: { Cookie: adminACookie },
      });
      assert.equal(getOther.status, 403);
    });

    await t.test("5. Historical invoices remain unchanged after fee structure update", async () => {
      const student = await prisma.student.create({
        data: {
          organizationId: branchA.organizationId,
          permanentId: `STU-HIST-${ts}`,
          firstName: "Tariq",
          fatherName: "Omar",
          grandfatherName: "Ali",
          dateOfBirth: new Date("2015-01-01"),
          gender: "MALE",
        },
      });
      const enr = await prisma.enrollment.create({
        data: {
          schoolId: branchA.id,
          studentId: student.id,
          academicYearId: yearId,
          classGroupId: class1Id,
          sectionId: section1Id,
          studentNumber: `SN-HIST-${ts}`,
          rollNumber: 1,
          admittedOn: new Date("2026-09-10T00:00:00Z"),
        },
      });
      cleanup.push(async () => {
        await prisma.studentFee.deleteMany({ where: { enrollmentId: enr.id } }).catch(() => {});
        await prisma.enrollment.delete({ where: { id: enr.id } }).catch(() => {});
        await prisma.student.delete({ where: { id: student.id } }).catch(() => {});
      });

      const applyRes = await fetch(`${base}/api/v1/fees-setup/apply`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: adminACookie },
        body: JSON.stringify({ academicYearId: yearId, classGroupId: class1Id }),
      });
      assert.equal(applyRes.status, 200);
      const applyData = await applyRes.json();
      assert.equal(applyData.invoicesCreated, 10);

      // Update fee structure from $40 -> $75
      const updateRes = await fetch(`${base}/api/v1/fees-setup`, {
        method: "PUT",
        headers: { "Content-Type": "application/json", Cookie: adminACookie },
        body: JSON.stringify({
          academicYearId: yearId,
          classGroupId: class1Id,
          monthlyFee: 75,
          chargeableMonths: ["SEPTEMBER", "OCTOBER", "NOVEMBER", "DECEMBER", "JANUARY", "FEBRUARY", "MARCH", "APRIL", "MAY", "JUNE"],
          chargeAdmissionMonth: true,
        }),
      });
      assert.equal(updateRes.status, 200);

      // Existing historical invoices must still be $40!
      const existingFees = await prisma.studentFee.findMany({ where: { enrollmentId: enr.id } });
      assert.equal(existingFees.length, 10);
      assert.ok(existingFees.every((f) => f.amount === 40));
    });

    await t.test("6. School Admin B manages Branch B independently; Super Admin has read-only oversight; Accountants blocked from editing", async () => {
      // School Admin B for Branch B
      const adminB = await prisma.user.create({
        data: {
          email: `setup.admin.b.${ts}@ilays.test`,
          role: "SCHOOL_ADMIN",
          status: "ACTIVE",
          firstName: "Setup",
          lastName: "AdminB",
          schoolId: branchB.id,
        },
      });
      const empB = await prisma.employee.create({
        data: {
          organizationId: branchB.organizationId,
          firstName: "Setup",
          lastName: "AdminB",
          phone: `+2526191${String(ts).slice(-4)}`,
          email: adminB.email,
        },
      });
      const schoolAdminB = await prisma.schoolAdmin.create({
        data: {
          publicId: `ADM-SETUP-B-${ts}`,
          userId: adminB.id,
          organizationId: branchB.organizationId,
          employeeId: empB.id,
          status: "ACTIVE",
        },
      });
      const adminSchoolB = await prisma.adminSchool.create({
        data: { adminId: schoolAdminB.id, schoolId: branchB.id, status: "ACTIVE" },
      });
      const yearB = await prisma.academicYear.create({
        data: {
          schoolId: branchB.id,
          name: `2026/2027 BranchB ${ts}`,
          startDate: new Date("2026-07-01T00:00:00Z"),
          endDate: new Date("2027-06-30T00:00:00Z"),
          isCurrent: false,
        },
      });
      const classB = await prisma.classGroup.create({
        data: { schoolId: branchB.id, academicYearId: yearB.id, level: "CLASS_1" },
      });

      // Branch Accountant & Central Accountant
      const branchAccUser = await prisma.user.create({
        data: {
          email: `branch.acc.${ts}@ilays.test`,
          role: "ACCOUNTANT",
          status: "ACTIVE",
          firstName: "Branch",
          lastName: "Accountant",
          schoolId: branchA.id,
        },
      });
      const centralAccUser = await prisma.user.create({
        data: {
          email: `central.acc.${ts}@ilays.test`,
          role: "ACCOUNTANT",
          status: "ACTIVE",
          firstName: "Central",
          lastName: "Accountant",
          schoolId: null,
        },
      });

      const superAdmin = await prisma.user.findFirst({ where: { role: "SUPER_ADMIN", status: "ACTIVE" } });
      assert.ok(superAdmin, "Active SUPER_ADMIN required");

      cleanup.push(async () => {
        await prisma.user.deleteMany({ where: { id: { in: [branchAccUser.id, centralAccUser.id] } } }).catch(() => {});
        await prisma.classFeeStructure.deleteMany({ where: { academicYearId: yearB.id } }).catch(() => {});
        await prisma.classGroup.delete({ where: { id: classB.id } }).catch(() => {});
        await prisma.academicYear.delete({ where: { id: yearB.id } }).catch(() => {});
        await prisma.adminSchool.delete({ where: { id: adminSchoolB.id } }).catch(() => {});
        await prisma.schoolAdmin.delete({ where: { id: schoolAdminB.id } }).catch(() => {});
        await prisma.employee.delete({ where: { id: empB.id } }).catch(() => {});
        await prisma.user.delete({ where: { id: adminB.id } }).catch(() => {});
      });

      const adminBCookie = cookieFor({ id: adminB.id, role: "SCHOOL_ADMIN", schoolId: branchB.id });
      const superCookie = cookieFor({ id: superAdmin.id, role: "SUPER_ADMIN", schoolId: null });
      const branchAccCookie = cookieFor({ id: branchAccUser.id, role: "ACCOUNTANT", schoolId: branchA.id });
      const centralAccCookie = cookieFor({ id: centralAccUser.id, role: "ACCOUNTANT", schoolId: null });

      // 1. School Admin A cannot modify Branch B class fees
      const crossWrite = await fetch(`${base}/api/v1/fees-setup`, {
        method: "PUT",
        headers: { "Content-Type": "application/json", Cookie: adminACookie },
        body: JSON.stringify({
          schoolId: branchB.id,
          academicYearId: yearB.id,
          classGroupId: classB.id,
          monthlyFee: 99,
          chargeableMonths: ["SEPTEMBER"],
        }),
      });
      assert.equal(crossWrite.status, 403);

      // 2. School Admin B independently creates Branch B class fees
      const writeB = await fetch(`${base}/api/v1/fees-setup`, {
        method: "PUT",
        headers: { "Content-Type": "application/json", Cookie: adminBCookie },
        body: JSON.stringify({
          academicYearId: yearB.id,
          classGroupId: classB.id,
          monthlyFee: 85,
          chargeableMonths: ["SEPTEMBER", "OCTOBER"],
        }),
      });
      assert.equal(writeB.status, 200);

      // 3. Super Admin can view Branch A & Branch B fee structures (readOnly: true), but cannot mutate
      const superViewA = await fetch(`${base}/api/v1/fees-setup?schoolId=${branchA.id}&academicYearId=${yearId}`, {
        headers: { Cookie: superCookie },
      });
      assert.equal(superViewA.status, 200);
      const superDataA = await superViewA.json();
      assert.equal(superDataA.readOnly, true);
      assert.ok(Array.isArray(superDataA.globalOverview) && superDataA.globalOverview.length >= 2);

      const superViewB = await fetch(`${base}/api/v1/fees-setup?schoolId=${branchB.id}&academicYearId=${yearB.id}`, {
        headers: { Cookie: superCookie },
      });
      assert.equal(superViewB.status, 200);
      const superDataB = await superViewB.json();
      assert.equal(superDataB.classes[0].monthlyFee, 85);

      const superMutate = await fetch(`${base}/api/v1/fees-setup`, {
        method: "PUT",
        headers: { "Content-Type": "application/json", Cookie: superCookie },
        body: JSON.stringify({
          schoolId: branchB.id,
          academicYearId: yearB.id,
          classGroupId: classB.id,
          monthlyFee: 120,
          chargeableMonths: ["SEPTEMBER"],
        }),
      });
      assert.equal(superMutate.status, 403);

      // 4. Branch Accountant & Central Accountant cannot modify Class Fees
      const branchAccMutate = await fetch(`${base}/api/v1/fees-setup`, {
        method: "PUT",
        headers: { "Content-Type": "application/json", Cookie: branchAccCookie },
        body: JSON.stringify({
          academicYearId: yearId,
          classGroupId: class1Id,
          monthlyFee: 99,
          chargeableMonths: ["SEPTEMBER"],
        }),
      });
      assert.equal(branchAccMutate.status, 403);

      const centralAccMutate = await fetch(`${base}/api/v1/fees-setup`, {
        method: "PUT",
        headers: { "Content-Type": "application/json", Cookie: centralAccCookie },
        body: JSON.stringify({
          schoolId: branchA.id,
          academicYearId: yearId,
          classGroupId: class1Id,
          monthlyFee: 99,
          chargeableMonths: ["SEPTEMBER"],
        }),
      });
      assert.equal(centralAccMutate.status, 403);
    });

    await t.test("7. Precedence (Student > Section > Class), non-chargeable months, and Class/Section overview APIs", async () => {
      // Create second student in section1Id (no student arrangement)
      const st2 = await prisma.student.create({
        data: {
          organizationId: branchA.organizationId,
          permanentId: `STU-PREC-${ts}`,
          firstName: "Fadumo",
          fatherName: "Hassan",
          grandfatherName: "Nur",
          dateOfBirth: new Date("2015-03-03"),
          gender: "FEMALE",
        },
      });
      const enr2 = await prisma.enrollment.create({
        data: {
          schoolId: branchA.id,
          studentId: st2.id,
          academicYearId: yearId,
          classGroupId: class1Id,
          sectionId: section1Id,
          studentNumber: `SN-PREC-${ts}`,
          rollNumber: 2,
          admittedOn: new Date("2026-09-01T00:00:00Z"),
        },
      });
      cleanup.push(async () => {
        await prisma.studentFeeArrangement.deleteMany({ where: { enrollmentId: enr2.id } }).catch(() => {});
        await prisma.studentFee.deleteMany({ where: { enrollmentId: enr2.id } }).catch(() => {});
        await prisma.enrollment.delete({ where: { id: enr2.id } }).catch(() => {});
        await prisma.student.delete({ where: { id: st2.id } }).catch(() => {});
      });

      // Class Fee Overview auto-retrieves existing setup
      const classRes = await fetch(`${base}/api/v1/fees-setup/classes/${class1Id}`, {
        headers: { Cookie: adminACookie },
      });
      assert.equal(classRes.status, 200);
      const classBody = await classRes.json();
      assert.equal(classBody.classFeeSetup.monthlyFee, 75);

      // Section Override sets monthlyFee = 90
      const ovRes = await fetch(`${base}/api/v1/fees-setup/sections/${section1Id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json", Cookie: adminACookie },
        body: JSON.stringify({ monthlyFee: 90, reason: "Lab-equipped section" }),
      });
      assert.equal(ovRes.status, 200);

      // Student 2 gets 50% Partial Discount (90 -> 45)
      const arrRes = await fetch(`${base}/api/v1/enrollments/${enr2.id}/fee-arrangement`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: adminACookie },
        body: JSON.stringify({
          arrangementType: "PARTIAL_DISCOUNT",
          discountPercent: 50,
          reason: "Sibling partial scholarship",
        }),
      });
      assert.equal(arrRes.status, 201);

      // Section Financial Overview reflects precedence
      const secRes = await fetch(`${base}/api/v1/fees-setup/sections/${section1Id}`, {
        headers: { Cookie: adminACookie },
      });
      assert.equal(secRes.status, 200);
      const secBody = await secRes.json();
      const row2 = secBody.students.find((s: any) => s.enrollmentId === enr2.id);
      assert.ok(row2);
      assert.equal(row2.precedenceSource, "STUDENT_ARRANGEMENT");
      assert.equal(row2.applicableMonthlyFee, 45);

      // Non-chargeable months (Jul, Aug) remain excluded even with active arrangement
      const yr = { startDate: new Date("2026-07-01T00:00:00Z"), endDate: new Date("2027-06-30T00:00:00Z") };
      const slots = resolveBillingScheduleForEnrollment(
        {
          monthlyFee: 75,
          chargeableMonths: ["SEPTEMBER", "OCTOBER", "NOVEMBER", "DECEMBER", "JANUARY", "FEBRUARY", "MARCH", "APRIL", "MAY", "JUNE"],
          chargeAdmissionMonth: true,
          dueDayOfMonth: 5,
        },
        yr,
        new Date("2026-07-01T00:00:00Z"),
        { monthlyFee: 90 },
        [
          {
            arrangementType: "PARTIAL_DISCOUNT",
            discountPercent: 50,
            effectiveFrom: new Date("2026-07-01T00:00:00Z"),
            isActive: true,
          },
        ],
      );
      assert.equal(slots.length, 10);
      assert.equal(slots[0].billingMonthLabel, "September 2026");
      assert.equal(slots[0].effectiveAmount, 45);
    });
  } finally {
    for (const fn of cleanup.reverse()) {
      await fn();
    }
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
