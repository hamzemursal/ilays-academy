import assert from "node:assert/strict";
import test from "node:test";
import { createApp } from "./app.js";
import { prisma } from "./lib/prisma.js";
import { signAccessToken } from "./lib/tokens.js";
import { generateMonthlyInvoicesForEnrollment } from "./lib/feesSetup.js";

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

test("EMP Student Financial Tracking: Admission Date, Monthly Fee Status, Permanent History, External Transfer Fee & Portals", async () => {
  const app = createApp();
  const server = app.listen(0);
  const port = (server.address() as any).port;
  const base = `http://localhost:${port}`;

  try {
    const stamp = Date.now();
    const org = await prisma.organization.create({ data: { name: `Tracking Org ${stamp}` } });
    const school = await prisma.school.create({
      data: {
        organizationId: org.id,
        name: `Tracking Branch ${stamp}`,
        code: `TRK-${String(stamp).slice(-4)}`,
        type: "PRIMARY_ONLY",
        isActive: true,
      },
    });
    const otherSchool = await prisma.school.create({
      data: {
        organizationId: org.id,
        name: `Other Branch ${stamp}`,
        code: `OTH-${String(stamp).slice(-4)}`,
        type: "PRIMARY_ONLY",
        isActive: true,
      },
    });

    const [adminUser, otherAdminUser] = await Promise.all([
      prisma.user.create({
        data: {
          email: `admin-${stamp}@test.local`,
          passwordHash: "hash",
          firstName: "School",
          lastName: "Admin",
          role: "SCHOOL_ADMIN",
          status: "ACTIVE",
          school: { connect: { id: school.id } },
        },
      }),
      prisma.user.create({
        data: {
          email: `other-admin-${stamp}@test.local`,
          passwordHash: "hash",
          firstName: "Other",
          lastName: "Admin",
          role: "SCHOOL_ADMIN",
          status: "ACTIVE",
          school: { connect: { id: otherSchool.id } },
        },
      }),
    ]);

    const ay1 = await prisma.academicYear.create({
      data: {
        schoolId: school.id,
        name: "2019/2020",
        startDate: new Date("2019-07-01T00:00:00Z"),
        endDate: new Date("2020-06-30T23:59:59Z"),
        isCurrent: false,
      },
    });
    const ay2 = await prisma.academicYear.create({
      data: {
        schoolId: school.id,
        name: "2020/2021",
        startDate: new Date("2020-07-01T00:00:00Z"),
        endDate: new Date("2021-06-30T23:59:59Z"),
        isCurrent: true,
      },
    });

    const cg1 = await prisma.classGroup.create({
      data: { schoolId: school.id, academicYearId: ay1.id, level: "CLASS_1" },
    });
    const sec1 = await prisma.section.create({
      data: { classGroupId: cg1.id, name: "A" },
    });
    const cg2 = await prisma.classGroup.create({
      data: { schoolId: school.id, academicYearId: ay2.id, level: "CLASS_2" },
    });
    const sec2 = await prisma.section.create({
      data: { classGroupId: cg2.id, name: "A" },
    });

    await prisma.classFeeStructure.create({
      data: {
        schoolId: school.id,
        academicYearId: ay1.id,
        classGroupId: cg1.id,
        monthlyFee: 50,
        admissionFee: 20,
        examFee: 0,
        chargeableMonths: ["AUGUST", "SEPTEMBER", "OCTOBER"],
        chargeAdmissionMonth: true,
        dueDayOfMonth: 5,
      },
    });

    const cAdmin = cookieFor(adminUser);
    const cOther = cookieFor(otherAdminUser);

    // 1. Admission Date validation: reject before DOB
    const badAdm = await apiReq(base, cAdmin, "/api/v1/students", "POST", {
      firstName: "Bad",
      fatherName: "Date",
      grandfatherName: "Test",
      gender: "MALE",
      dateOfBirth: "2015-05-01",
      admissionDate: "2014-01-01",
      academicYearId: ay1.id,
      sectionId: sec1.id,
    });
    assert.equal(badAdm.status, 400);

    // 2. Create student with historical admissionDate 2019-08-01
    const createdStu = await apiReq(base, cAdmin, "/api/v1/students", "POST", {
      firstName: "Amina",
      fatherName: "Hassan",
      grandfatherName: "Ali",
      gender: "FEMALE",
      dateOfBirth: "2013-01-01",
      admissionDate: "2019-08-01",
      academicYearId: ay1.id,
      sectionId: sec1.id,
    });
    assert.equal(createdStu.status, 201);
    const stuId = createdStu.body.id;

    const enr1 = await prisma.enrollment.findFirstOrThrow({
      where: { studentId: stuId, academicYearId: ay1.id },
    });
    assert.equal(enr1.admittedOn.toISOString().slice(0, 10), "2019-08-01");

    // Generate monthly invoices for ay1 and verify JULY is NOT charged, AUGUST/SEPTEMBER/OCTOBER are billed
    await prisma.$transaction(async (tx) => {
      await generateMonthlyInvoicesForEnrollment(tx, {
        enrollmentId: enr1.id,
        includeAnnualExam: false,
        includeAdmissionFee: true,
        actorUserId: adminUser.id,
      });
    });

    const julyStatus = await apiReq(
      base,
      cAdmin,
      `/api/v1/fees/monthly-status?academicYearId=${ay1.id}&month=JULY&classGroupId=${cg1.id}&sectionId=${sec1.id}`
    );
    assert.equal(julyStatus.status, 200);
    assert.equal(julyStatus.body.items[0].paymentStatus, "NOT_CHARGED");

    const augStatus = await apiReq(
      base,
      cAdmin,
      `/api/v1/fees/monthly-status?academicYearId=${ay1.id}&month=AUGUST&classGroupId=${cg1.id}&sectionId=${sec1.id}`
    );
    assert.equal(augStatus.status, 200);
    assert.equal(augStatus.body.items[0].paymentStatus, "UNPAID");
    assert.equal(augStatus.body.items[0].monthlyTuitionCents, 5000);

    // Pay August invoice
    const augInvId = augStatus.body.items[0].invoiceId;
    const payRes = await apiReq(base, cAdmin, `/api/v1/fees/${augInvId}/payments`, "POST", {
      allocations: [{ paymentMethod: "CASH", amountCents: 5000 }],
      idempotencyKey: `idem-${stamp}`,
    });
    assert.equal(payRes.status, 201);

    const augPaid = await apiReq(
      base,
      cAdmin,
      `/api/v1/fees/monthly-status?academicYearId=${ay1.id}&month=AUGUST&classGroupId=${cg1.id}&sectionId=${sec1.id}`
    );
    assert.equal(augPaid.body.items[0].paymentStatus, "PAID");

    // Branch isolation check
    const crossBranch = await apiReq(
      base,
      cOther,
      `/api/v1/fees/monthly-status?academicYearId=${ay1.id}&month=AUGUST&classGroupId=${cg1.id}&sectionId=${sec1.id}`
    );
    assert.equal(crossBranch.status, 404);

    // 3. Promote student to ay2 & mark ay1 as PROMOTED -> verify ay1 financial history is STILL visible
    await prisma.enrollment.update({ where: { id: enr1.id }, data: { status: "PROMOTED" } });
    const enr2 = await prisma.enrollment.create({
      data: {
        studentId: stuId,
        schoolId: school.id,
        academicYearId: ay2.id,
        classGroupId: cg2.id,
        sectionId: sec2.id,
        studentNumber: `STU-2-${stamp}`,
        rollNumber: 1,
        status: "ACTIVE",
        admittedOn: new Date("2020-07-01T00:00:00Z"),
      },
    });

    const ay1Students = await apiReq(base, cAdmin, `/api/v1/fees/collection/sections/${sec1.id}/students`);
    assert.equal(ay1Students.status, 200);
    assert.equal(ay1Students.body.students.length, 1);
    assert.equal(ay1Students.body.students[0].enrollmentStatus, "PROMOTED");

    const profileAy2 = await apiReq(
      base,
      cAdmin,
      `/api/v1/fees/collection/students/${stuId}/profile?academicYearId=${ay2.id}`
    );
    assert.equal(profileAy2.status, 200);
    assert.ok(profileAy2.body.allYearsSummary.totalPaidCents >= 5000);
    assert.ok(profileAy2.body.allYearsHistory.length >= 1);

    // 4. External Transfer Fee (Charge + Exempt)
    const draftRes = await apiReq(base, cAdmin, "/api/v1/transfers/external/draft", "POST", {
      enrollmentId: enr2.id,
      destinationSchoolName: "External High",
      reason: "Relocation",
    });
    assert.equal(draftRes.status, 201);

    const chargeExt = await apiReq(base, cAdmin, `/api/v1/transfers/external/${enr2.id}/fee`, "POST", {
      action: "CHARGE",
      amountCents: 2500,
      dueDate: "2020-09-01",
      description: "External Transfer Processing Fee",
    });
    assert.equal(chargeExt.status, 201);
    assert.equal(chargeExt.body.fee.type, "EXTERNAL_TRANSFER");

    const exemptExt = await apiReq(base, cAdmin, `/api/v1/transfers/external/${enr2.id}/fee`, "POST", {
      action: "EXEMPT",
      reason: "Approved hardship waiver",
    });
    assert.equal(exemptExt.status, 200);
    assert.equal(exemptExt.body.waived, true);

    // 5. Read-only verification of existing Baaraan 2019/2020 students with 2019-08-01 (no DB writes!)
    const baaraanSchool = await prisma.school.findFirst({
      where: { name: { contains: "Baaraan", mode: "insensitive" } },
    });
    if (baaraanSchool) {
      const baaraan2019 = await prisma.academicYear.findFirst({
        where: { schoolId: baaraanSchool.id, name: { contains: "2019/2020" } },
      });
      if (baaraan2019) {
        const baaraanEnrollments = await prisma.enrollment.findMany({
          where: { schoolId: baaraanSchool.id, academicYearId: baaraan2019.id },
          include: { student: { select: { firstName: true, fatherName: true, permanentId: true } } },
        });
        assert.ok(baaraanEnrollments.length >= 1);
      }
    }

    // 6. Student Portal category labels & exclusion of waived amounts from paid
    const stuUser = await prisma.user.create({
      data: {
        email: `stu-${stamp}@test.local`,
        passwordHash: "hash",
        firstName: "Amina",
        lastName: "Hassan",
        role: "STUDENT",
        status: "ACTIVE",
        personKey: createdStu.body.permanentId,
      },
    });
    const cStu = cookieFor(stuUser);
    const stuFees = await apiReq(base, cStu, `/api/v1/student/fees?academicYearId=${ay2.id}`);
    assert.equal(stuFees.status, 200);
    assert.equal(stuFees.body.summary.totalPaid, 0); // Waived external transfer fee NOT counted as paid
    assert.equal(stuFees.body.invoices[0].category, "EXTERNAL_TRANSFER");
    assert.equal(stuFees.body.invoices[0].categoryLabel, "External Transfer Fee");
  } finally {
    server.close();
  }
});

test("Admission Date preservation, Promotion enrollmentStartDate & historical billing eligibility", async () => {
  const app = createApp();
  const server = app.listen(0);
  const port = (server.address() as any).port;
  const base = `http://localhost:${port}`;

  try {
    const stamp = Date.now();
    const org = await prisma.organization.create({ data: { name: `PromoDate Org ${stamp}` } });
    const school = await prisma.school.create({
      data: {
        organizationId: org.id,
        name: `PromoDate Branch ${stamp}`,
        code: `PD-${String(stamp).slice(-4)}`,
        type: "PRIMARY_ONLY",
        isActive: true,
      },
    });
    const adminUser = await prisma.user.create({
      data: {
        email: `pd-admin-${stamp}@test.local`,
        passwordHash: "hash",
        firstName: "Promo",
        lastName: "Admin",
        role: "SCHOOL_ADMIN",
        status: "ACTIVE",
        school: { connect: { id: school.id } },
      },
    });
    const cAdmin = cookieFor(adminUser);

    const ay1 = await prisma.academicYear.create({
      data: {
        schoolId: school.id,
        name: "2019/2020",
        startDate: new Date("2019-08-01T00:00:00Z"),
        endDate: new Date("2020-05-31T23:59:59Z"),
        isCurrent: false,
      },
    });
    const ay2 = await prisma.academicYear.create({
      data: {
        schoolId: school.id,
        name: "2020/2021",
        startDate: new Date("2020-08-01T00:00:00Z"),
        endDate: new Date("2021-05-31T23:59:59Z"),
        isCurrent: true,
      },
    });
    const cg1 = await prisma.classGroup.create({
      data: { schoolId: school.id, academicYearId: ay1.id, level: "CLASS_1" },
    });
    const sec1 = await prisma.section.create({ data: { classGroupId: cg1.id, name: "A" } });
    const cg2 = await prisma.classGroup.create({
      data: { schoolId: school.id, academicYearId: ay2.id, level: "CLASS_2" },
    });
    const sec2 = await prisma.section.create({ data: { classGroupId: cg2.id, name: "A" } });

    await prisma.classFeeStructure.create({
      data: {
        schoolId: school.id,
        academicYearId: ay2.id,
        classGroupId: cg2.id,
        monthlyFee: 40,
        admissionFee: 10,
        examFee: 0,
        chargeableMonths: ["AUGUST", "SEPTEMBER", "OCTOBER"],
        chargeAdmissionMonth: true,
        dueDayOfMonth: 5,
      },
    });

    const createdStu = await apiReq(base, cAdmin, "/api/v1/students", "POST", {
      firstName: "Hodan",
      fatherName: "Farah",
      grandfatherName: "Nur",
      gender: "FEMALE",
      dateOfBirth: "2012-03-01",
      admissionDate: "2019-08-01",
      academicYearId: ay1.id,
      sectionId: sec1.id,
    });
    assert.equal(createdStu.status, 201);
    const stuId = createdStu.body.id;

    const enr1 = await prisma.enrollment.findFirstOrThrow({ where: { studentId: stuId, academicYearId: ay1.id } });
    // Create a paid invoice + journal entry in ay1 to verify immutability across promotion & ay2 billing
    const ay1Fee = await prisma.studentFee.create({
      data: {
        organizationId: org.id,
        schoolId: school.id,
        originSchoolId: school.id,
        collectionOwnerSchoolId: school.id,
        enrollmentId: enr1.id,
        academicYearId: ay1.id,
        invoiceNumber: `INV-HIST-${stamp}`,
        type: "TUITION",
        title: "August 2019 Tuition",
        billingMonth: "August 2019",
        amount: 50,
        amountCents: 5000,
        status: "UNPAID",
      },
    });
    const payAy1 = await apiReq(base, cAdmin, `/api/v1/fees/${ay1Fee.id}/payments`, "POST", {
      allocations: [{ paymentMethod: "CASH", amountCents: 5000 }],
      idempotencyKey: `hist-pay-${stamp}`,
    });
    assert.equal(payAy1.status, 201);

    const jeBeforeCount = await prisma.journalEntry.count({ where: { schoolId: school.id } });

    const subject = await prisma.subject.create({
      data: { schoolId: school.id, name: `Math ${stamp}`, code: `M-${String(stamp).slice(-4)}` },
    });
    const exam = await prisma.exam.create({
      data: { schoolId: school.id, academicYearId: ay1.id, term: "TERM_2", generalMax: 100 },
    });
    const examSub = await prisma.examSubject.create({
      data: { examId: exam.id, classGroupId: cg1.id, subjectId: subject.id, maxMarks: 100, minMarks: 50 },
    });
    await prisma.subjectResult.create({
      data: { examSubjectId: examSub.id, enrollmentId: enr1.id, marks: 85, state: "PUBLISHED" },
    });

    // Promote into historical ay2 (2020/2021) via promotion commit API
    const promoRes = await apiReq(base, cAdmin, "/api/v1/promotions", "POST", {
      fromYearId: ay1.id,
      toYearId: ay2.id,
      sectionId: sec1.id,
      decisions: [{ enrollmentId: enr1.id, action: "PROMOTE", targetSectionId: sec2.id }],
    });
    assert.equal(promoRes.status, 200, JSON.stringify(promoRes.body));

    // 1. Original Student.admissionDate is preserved permanently as 2019-08-01
    const stuAfter = await prisma.student.findUniqueOrThrow({ where: { id: stuId } });
    assert.equal(stuAfter.admissionDate?.toISOString().slice(0, 10), "2019-08-01");

    // 2. New enrollment in ay2 uses ay2.startDate (2020-08-01), NOT today's date
    const enr2 = await prisma.enrollment.findFirstOrThrow({ where: { studentId: stuId, academicYearId: ay2.id } });
    assert.equal(enr2.enrollmentStartDate?.toISOString().slice(0, 10), "2020-08-01");
    assert.equal(enr2.admittedOn.toISOString().slice(0, 10), "2020-08-01");

    // 3. Monthly billing eligibility generates the 3 chargeable months for ay2 (not skipped!)
    const firstGen = await prisma.$transaction((tx) =>
      generateMonthlyInvoicesForEnrollment(tx, {
        enrollmentId: enr2.id,
        includeAnnualExam: false,
        includeAdmissionFee: false,
        actorUserId: adminUser.id,
      })
    );
    assert.equal(firstGen.length, 3);

    // 4. Duplicate-invoice prevention: running again generates 0 invoices
    const secondGen = await prisma.$transaction((tx) =>
      generateMonthlyInvoicesForEnrollment(tx, {
        enrollmentId: enr2.id,
        includeAnnualExam: false,
        includeAdmissionFee: false,
        actorUserId: adminUser.id,
      })
    );
    assert.equal(secondGen.length, 0);

    // 5. Existing ay1 paid invoice, payment, and prior journal entries remain intact
    const ay1FeeAfter = await prisma.studentFee.findUniqueOrThrow({ where: { id: ay1Fee.id } });
    assert.equal(ay1FeeAfter.status, "PAID");
    assert.equal(ay1FeeAfter.paidCents, 5000);
    const jeAfterCount = await prisma.journalEntry.count({ where: { schoolId: school.id } });
    assert.ok(jeAfterCount >= jeBeforeCount);
  } finally {
    server.close();
  }
});

test("Monthly & Yearly Financial Summary reconciles 12-month table, 6 payment methods, partial reversals, voided & waived invoices", async () => {
  const app = createApp();
  const server = app.listen(0);
  const port = (server.address() as any).port;
  const base = `http://localhost:${port}`;

  try {
    const stamp = Date.now();
    const org = await prisma.organization.create({ data: { name: `Summary Org ${stamp}` } });
    const [school, otherSchool] = await Promise.all([
      prisma.school.create({
        data: { organizationId: org.id, name: `Summary Branch ${stamp}`, code: `SUM-${String(stamp).slice(-4)}`, type: "PRIMARY_ONLY", isActive: true },
      }),
      prisma.school.create({
        data: { organizationId: org.id, name: `Other Summary ${stamp}`, code: `OSU-${String(stamp).slice(-4)}`, type: "PRIMARY_ONLY", isActive: true },
      }),
    ]);

    const [adminUser, otherAdminUser] = await Promise.all([
      prisma.user.create({
        data: {
          email: `sum-admin-${stamp}@test.local`,
          passwordHash: "hash",
          firstName: "Sum",
          lastName: "Admin",
          role: "SCHOOL_ADMIN",
          status: "ACTIVE",
          school: { connect: { id: school.id } },
        },
      }),
      prisma.user.create({
        data: {
          email: `sum-other-${stamp}@test.local`,
          passwordHash: "hash",
          firstName: "Other",
          lastName: "Admin",
          role: "SCHOOL_ADMIN",
          status: "ACTIVE",
          school: { connect: { id: otherSchool.id } },
        },
      }),
    ]);

    const ay = await prisma.academicYear.create({
      data: {
        schoolId: school.id,
        name: "2026/2027",
        startDate: new Date("2026-07-01T00:00:00Z"),
        endDate: new Date("2027-06-30T23:59:59Z"),
        isCurrent: true,
      },
    });
    const cg = await prisma.classGroup.create({ data: { schoolId: school.id, academicYearId: ay.id, level: "CLASS_1" } });
    const sec = await prisma.section.create({ data: { classGroupId: cg.id, name: "A" } });

    const cAdmin = cookieFor(adminUser);
    const cOther = cookieFor(otherAdminUser);

    const stuRes = await apiReq(base, cAdmin, "/api/v1/students", "POST", {
      firstName: "Nadia",
      fatherName: "Omar",
      grandfatherName: "Yusuf",
      gender: "FEMALE",
      dateOfBirth: "2016-01-01",
      admissionDate: "2026-07-01",
      academicYearId: ay.id,
      sectionId: sec.id,
    });
    assert.equal(stuRes.status, 201);
    const enr = await prisma.enrollment.findFirstOrThrow({ where: { studentId: stuRes.body.id, academicYearId: ay.id } });

    // Create 3 invoices: August ($60), September ($50), October ($40 WAIVED)
    const [invAug, invSep, invOctWaived] = await Promise.all([
      prisma.studentFee.create({
        data: {
          organizationId: org.id,
          schoolId: school.id,
          originSchoolId: school.id,
          collectionOwnerSchoolId: school.id,
          enrollmentId: enr.id,
          academicYearId: ay.id,
          invoiceNumber: `INV-AUG-${stamp}`,
          type: "TUITION",
          title: "August 2026 Tuition",
          billingMonth: "August 2026",
          amount: 60,
          amountCents: 6000,
          dueDate: new Date("2026-08-05T00:00:00Z"),
          status: "UNPAID",
        },
      }),
      prisma.studentFee.create({
        data: {
          organizationId: org.id,
          schoolId: school.id,
          originSchoolId: school.id,
          collectionOwnerSchoolId: school.id,
          enrollmentId: enr.id,
          academicYearId: ay.id,
          invoiceNumber: `INV-SEP-${stamp}`,
          type: "TUITION",
          title: "September 2026 Tuition",
          billingMonth: "September 2026",
          amount: 50,
          amountCents: 5000,
          dueDate: new Date("2026-09-05T00:00:00Z"),
          status: "UNPAID",
        },
      }),
      prisma.studentFee.create({
        data: {
          organizationId: org.id,
          schoolId: school.id,
          originSchoolId: school.id,
          collectionOwnerSchoolId: school.id,
          enrollmentId: enr.id,
          academicYearId: ay.id,
          invoiceNumber: `INV-OCT-${stamp}`,
          type: "TUITION",
          title: "October 2026 Tuition",
          billingMonth: "October 2026",
          amount: 40,
          amountCents: 4000,
          discountAmount: 40,
          discountCents: 4000,
          dueDate: new Date("2026-10-05T00:00:00Z"),
          status: "WAIVED",
        },
      }),
    ]);

    // Pay August with 6 payment methods ($10 each = $60)
    const payAug = await apiReq(base, cAdmin, `/api/v1/fees/${invAug.id}/payments`, "POST", {
      allocations: [
        { paymentMethod: "CASH", amountCents: 1000 },
        { paymentMethod: "ZAAD", amountCents: 1000 },
        { paymentMethod: "EDAHAB", amountCents: 1000 },
        { paymentMethod: "SAHAL", amountCents: 1000 },
        { paymentMethod: "BANK_TRANSFER", amountCents: 1000 },
        { paymentMethod: "OTHER", amountCents: 1000 },
      ],
      idempotencyKey: `sum-aug-${stamp}`,
    });
    assert.equal(payAug.status, 201);

    // Partially reverse CASH allocation by $5 (500 cents) -> net August collected = $55 (5500 cents)
    const cashAlloc = await prisma.paymentAllocation.findFirstOrThrow({
      where: { paymentId: payAug.body.id, paymentMethod: "CASH" },
    });
    await prisma.paymentAllocation.update({
      where: { id: cashAlloc.id },
      data: { reversedCents: 500 },
    });

    // Pay September $30 (partial) + a voided $20 payment (must be excluded!)
    const paySep = await apiReq(base, cAdmin, `/api/v1/fees/${invSep.id}/payments`, "POST", {
      allocations: [{ paymentMethod: "ZAAD", amountCents: 3000 }],
      idempotencyKey: `sum-sep-${stamp}`,
    });
    assert.equal(paySep.status, 201);
    await prisma.payment.create({
      data: {
        organizationId: org.id,
        studentFeeId: invSep.id,
        amount: 20,
        amountCents: 2000,
        receiptNumber: `VOID-${stamp}`,
        paymentMethod: "CASH",
        recordedByUserId: adminUser.id,
        voidedAt: new Date(),
        voidReason: "Voided duplicate",
      },
    });

    // Query financial-summary for August
    const resAug = await apiReq(base, cAdmin, `/api/v1/fees/financial-summary?academicYearId=${ay.id}&month=AUGUST`);
    assert.equal(resAug.status, 200);
    assert.equal(resAug.body.selectedMonthSummary.expectedCents, 6000);
    assert.equal(resAug.body.selectedMonthSummary.collectedCents, 5500); // $60 - $5 reversed
    assert.equal(resAug.body.selectedMonthSummary.outstandingCents, 500);
    assert.equal(resAug.body.selectedMonthSummary.collectionRatePct, 92);

    // Verify all 6 payment methods in August breakdown (CASH=500, others=1000)
    const byMethod = new Map(resAug.body.paymentMethodBreakdown.map((m: any) => [m.method, m.allocatedToMonthCents]));
    assert.equal(byMethod.get("CASH"), 500);
    assert.equal(byMethod.get("ZAAD"), 1000);
    assert.equal(byMethod.get("EDAHAB"), 1000);
    assert.equal(byMethod.get("SAHAL"), 1000);
    assert.equal(byMethod.get("BANK_TRANSFER"), 1000);
    assert.equal(byMethod.get("OTHER"), 1000);

    // Yearly totals: Expected = $60 + $50 + $0(waived) = $110 (11000), Collected = $55 + $30 = $85 (8500), Outstanding = $25 (2500)
    assert.equal(resAug.body.yearlySummary.totalExpectedCents, 11000);
    assert.equal(resAug.body.yearlySummary.totalCollectedCents, 8500);
    assert.equal(resAug.body.yearlySummary.outstandingBalanceCents, 2500);

    // 12-month table sums MUST reconcile 100% with yearlySummary
    const sumExp = resAug.body.monthlyTable.reduce((s: number, r: any) => s + r.expectedCents, 0);
    const sumCol = resAug.body.monthlyTable.reduce((s: number, r: any) => s + r.collectedCents, 0);
    const sumOut = resAug.body.monthlyTable.reduce((s: number, r: any) => s + r.outstandingCents, 0);
    assert.equal(sumExp, resAug.body.yearlySummary.totalExpectedCents);
    assert.equal(sumCol, resAug.body.yearlySummary.totalCollectedCents);
    assert.equal(sumOut, resAug.body.yearlySummary.outstandingBalanceCents);

    // Branch isolation: otherSchool admin sees 0
    const resOther = await apiReq(base, cOther, `/api/v1/fees/financial-summary?academicYearId=${ay.id}&month=AUGUST`);
    assert.equal(resOther.status, 200);
    assert.equal(resOther.body.yearlySummary.totalExpectedCents, 0);
  } finally {
    server.close();
  }
});
