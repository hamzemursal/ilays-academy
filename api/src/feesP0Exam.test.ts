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
    headers: { "Content-Type": "application/json", Cookie: cookie },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const json = await res.json().catch(() => ({}));
  return { status: res.status, body: json as any };
}

test("P0 Examination Fee Setup (Term 1 & Term 2 Section-Based) & Event Publishing", async () => {
  const app = createApp();
  const server = app.listen(0);
  const base = `http://localhost:${(server.address() as any).port}`;

  try {
    const ts = Date.now();
    const org = await prisma.organization.create({ data: { name: `Exam P0 Org ${ts}` } });
    const [schoolA, schoolB] = await Promise.all([
      prisma.school.create({
        data: { organizationId: org.id, name: `Exam School A ${ts}`, code: `EA-${String(ts).slice(-4)}`, type: "PRIMARY_ONLY", isActive: true },
      }),
      prisma.school.create({
        data: { organizationId: org.id, name: `Exam School B ${ts}`, code: `EB-${String(ts).slice(-4)}`, type: "PRIMARY_ONLY", isActive: true },
      }),
    ]);

    const [adminA, adminB, acctA] = await Promise.all([
      prisma.user.create({
        data: { email: `exam.adminA.${ts}@test.emp`, firstName: "Admin", lastName: "A", role: "SCHOOL_ADMIN", status: "ACTIVE", schoolId: schoolA.id },
      }),
      prisma.user.create({
        data: { email: `exam.adminB.${ts}@test.emp`, firstName: "Admin", lastName: "B", role: "SCHOOL_ADMIN", status: "ACTIVE", schoolId: schoolB.id },
      }),
      prisma.user.create({
        data: { email: `exam.acctA.${ts}@test.emp`, firstName: "Acct", lastName: "A", role: "ACCOUNTANT", status: "ACTIVE", schoolId: schoolA.id },
      }),
    ]);

    const [saA, saB, accRecA] = await Promise.all([
      prisma.schoolAdmin.create({ data: { organizationId: org.id, userId: adminA.id, publicId: `EXA-${ts}` } }),
      prisma.schoolAdmin.create({ data: { organizationId: org.id, userId: adminB.id, publicId: `EXB-${ts}` } }),
      prisma.accountant.create({ data: { organizationId: org.id, userId: acctA.id, publicId: `EXACC-${ts}`, phone: `+25265${String(ts).slice(-7)}`, status: "ACTIVE" } }),
    ]);
    await Promise.all([
      prisma.adminSchool.create({ data: { adminId: saA.id, schoolId: schoolA.id, status: "ACTIVE" } }),
      prisma.adminSchool.create({ data: { adminId: saB.id, schoolId: schoolB.id, status: "ACTIVE" } }),
      prisma.accountantSchool.create({ data: { accountantId: accRecA.id, schoolId: schoolA.id, status: "ACTIVE" } }),
    ]);

    const yearA = await prisma.academicYear.create({
      data: { schoolId: schoolA.id, name: "2026/2027", startDate: new Date("2026-07-01"), endDate: new Date("2027-06-30"), isCurrent: true },
    });
    const cgA = await prisma.classGroup.create({
      data: { schoolId: schoolA.id, academicYearId: yearA.id, level: "CLASS_5" },
    });
    const [secA, secB, secC] = await Promise.all([
      prisma.section.create({ data: { classGroupId: cgA.id, name: "A" } }),
      prisma.section.create({ data: { classGroupId: cgA.id, name: "B" } }),
      prisma.section.create({ data: { classGroupId: cgA.id, name: "C" } }),
    ]);

    // 4 students: s1 & sEx in Sec A (sEx exempted), s2 in Sec B, s3 in Sec C (excluded)
    const [s1, sEx, s2, s3] = await Promise.all(
      ["StuOne", "StuExempt", "StuTwo", "StuThree"].map((name, i) =>
        prisma.student.create({
          data: {
            organizationId: org.id,
            permanentId: `EX-${ts}-${i}`,
            firstName: name,
            fatherName: "Test",
            grandfatherName: "Family",
            gender: "MALE",
            dateOfBirth: new Date("2015-01-01"),
            status: "ACTIVE",
          },
        })
      )
    );

    const [enr1, enrEx, enr2, enr3] = await Promise.all([
      prisma.enrollment.create({ data: { studentId: s1.id, schoolId: schoolA.id, academicYearId: yearA.id, classGroupId: cgA.id, sectionId: secA.id, studentNumber: `N1-${ts}`, rollNumber: 1, status: "ACTIVE" } }),
      prisma.enrollment.create({ data: { studentId: sEx.id, schoolId: schoolA.id, academicYearId: yearA.id, classGroupId: cgA.id, sectionId: secA.id, studentNumber: `N2-${ts}`, rollNumber: 2, status: "ACTIVE" } }),
      prisma.enrollment.create({ data: { studentId: s2.id, schoolId: schoolA.id, academicYearId: yearA.id, classGroupId: cgA.id, sectionId: secB.id, studentNumber: `N3-${ts}`, rollNumber: 1, status: "ACTIVE" } }),
      prisma.enrollment.create({ data: { studentId: s3.id, schoolId: schoolA.id, academicYearId: yearA.id, classGroupId: cgA.id, sectionId: secC.id, studentNumber: `N4-${ts}`, rollNumber: 1, status: "ACTIVE" } }),
    ]);

    const cAdminA = cookieFor(adminA);
    const cAdminB = cookieFor(adminB);
    const cAcctA = cookieFor(acctA);

    // 1. Set Class Defaults (Term 1 = $20, Term 2 = $30) -> NO invoices created
    const defRes = await apiReq(base, cAdminA, "/api/v1/fees-setup/exam-sections/class-default", "PUT", {
      academicYearId: yearA.id,
      classGroupId: cgA.id,
      term1ExamFeeCents: 2000,
      term2ExamFeeCents: 3000,
    });
    assert.equal(defRes.status, 200);

    // 2. Customize Section B Term 1 ($25), Exclude Section C Term 1
    const ovB = await apiReq(base, cAdminA, `/api/v1/fees-setup/exam-sections/${secB.id}`, "PUT", {
      academicYearId: yearA.id,
      term: "TERM_1",
      mode: "CUSTOM",
      customAmountCents: 2500,
    });
    assert.equal(ovB.status, 200);
    const ovC = await apiReq(base, cAdminA, `/api/v1/fees-setup/exam-sections/${secC.id}`, "PUT", {
      academicYearId: yearA.id,
      term: "TERM_1",
      mode: "EXCLUDED",
    });
    assert.equal(ovC.status, 200);

    // Verify setup GET shows inheritance, custom, excluded, independent Term 1 & 2, and NO invoices exist yet
    const setupView = await apiReq(base, cAcctA, `/api/v1/fees-setup/exam-sections?academicYearId=${yearA.id}&classGroupId=${cgA.id}`);
    assert.equal(setupView.status, 200);
    assert.equal(setupView.body.readOnly, true);
    const rowA = setupView.body.sections.find((x: any) => x.sectionId === secA.id);
    const rowB = setupView.body.sections.find((x: any) => x.sectionId === secB.id);
    const rowC = setupView.body.sections.find((x: any) => x.sectionId === secC.id);
    assert.equal(rowA.term1.amountCents, 2000);
    assert.equal(rowA.term1.mode, "INHERITED");
    assert.equal(rowB.term1.amountCents, 2500);
    assert.equal(rowB.term1.mode, "CUSTOM");
    assert.equal(rowB.term2.amountCents, 3000); // Term 2 independent!
    assert.equal(rowC.term1.mode, "EXCLUDED");
    assert.equal(await prisma.studentFee.count({ where: { academicYearId: yearA.id } }), 0);

    // Branch Accountant CANNOT edit exam setup (403); Branch B CANNOT access Branch A (404)
    const acctEdit = await apiReq(base, cAcctA, "/api/v1/fees-setup/exam-sections/class-default", "PUT", {
      academicYearId: yearA.id,
      classGroupId: cgA.id,
      term1ExamFeeCents: 9900,
      term2ExamFeeCents: 9900,
    });
    assert.equal(acctEdit.status, 403);
    const crossRead = await apiReq(base, cAdminB, `/api/v1/fees-setup/exam-sections?academicYearId=${yearA.id}&classGroupId=${cgA.id}`);
    assert.equal(crossRead.status, 404);

    // 3. Create Term 1 Event + Individual Exemption for sEx, then test Concurrent Publish
    const ev1 = await apiReq(base, cAdminA, "/api/v1/fees/exam-events", "POST", {
      academicYearId: yearA.id,
      name: "Term 1 Midterm Exam",
      term: "TERM_1",
      useSectionPricing: true,
    });
    assert.equal(ev1.status, 201);
    const exRes = await apiReq(base, cAdminA, `/api/v1/fees/exam-events/${ev1.body.id}/exemptions`, "POST", {
      studentId: sEx.id,
      reason: "Medical exemption approved",
    });
    assert.equal(exRes.status, 201);

    // Concurrent publish requests -> total created = 2 (s1=$20, s2=$25), skipped = 2 (sEx exempt, s3 excluded)
    const [p1, p2] = await Promise.all([
      apiReq(base, cAdminA, `/api/v1/fees/exam-events/${ev1.body.id}/publish`, "POST"),
      apiReq(base, cAdminA, `/api/v1/fees/exam-events/${ev1.body.id}/publish`, "POST"),
    ]);
    assert.equal(p1.status, 200);
    assert.equal(p2.status, 200);
    assert.equal(p1.body.createdCount + p2.body.createdCount, 2);

    const [fee1, feeEx, fee2, fee3] = await Promise.all([
      prisma.studentFee.findFirst({ where: { enrollmentId: enr1.id, examFeeEventId: ev1.body.id } }),
      prisma.studentFee.findFirst({ where: { enrollmentId: enrEx.id, examFeeEventId: ev1.body.id } }),
      prisma.studentFee.findFirst({ where: { enrollmentId: enr2.id, examFeeEventId: ev1.body.id } }),
      prisma.studentFee.findFirst({ where: { enrollmentId: enr3.id, examFeeEventId: ev1.body.id } }),
    ]);
    assert.equal(fee1?.amountCents, 2000);
    assert.equal(fee2?.amountCents, 2500);
    assert.equal(feeEx, null);
    assert.equal(fee3, null);

    // 4. Historical invoice preservation: changing Section A Term 1 to $99 does NOT change fee1 ($20)
    await apiReq(base, cAdminA, `/api/v1/fees-setup/exam-sections/${secA.id}`, "PUT", {
      academicYearId: yearA.id,
      term: "TERM_1",
      mode: "CUSTOM",
      customAmountCents: 9900,
    });
    const fee1Reload = await prisma.studentFee.findUnique({ where: { id: fee1!.id } });
    assert.equal(fee1Reload?.amountCents, 2000);

    // 5. Category Separation: create TUITION & REGISTRATION for enr1, pay TUITION -> EXAM & REGISTRATION untouched
    const [tuitionRes, admRes] = await Promise.all([
      apiReq(base, cAdminA, "/api/v1/fees", "POST", { enrollmentId: enr1.id, type: "TUITION", title: "July Tuition", amount: 50 }),
      apiReq(base, cAdminA, "/api/v1/fees", "POST", { enrollmentId: enr1.id, type: "REGISTRATION", title: "Admission Fee", amount: 15 }),
    ]);
    assert.equal(tuitionRes.status, 201);
    assert.equal(admRes.status, 201);
    const dupAdmRes = await apiReq(base, cAdminA, "/api/v1/fees", "POST", { enrollmentId: enr1.id, type: "REGISTRATION", title: "Duplicate Admission Fee", amount: 15 });
    assert.equal(dupAdmRes.status, 409);

    const payTuition = await apiReq(base, cAcctA, `/api/v1/fees/${tuitionRes.body.id}/payments`, "POST", {
      amount: 50,
      paymentMethod: "CASH",
    });
    assert.equal(payTuition.status, 201);

    const [examCheck, admCheck] = await Promise.all([
      prisma.studentFee.findUnique({ where: { id: fee1!.id } }),
      prisma.studentFee.findUnique({ where: { id: admRes.body.id } }),
    ]);
    assert.equal(examCheck?.paidCents, 0);
    assert.equal(admCheck?.paidCents, 0);

    // 6. Term Independence: Term 2 event published independently does NOT touch Term 1 invoices
    const ev2 = await apiReq(base, cAdminA, "/api/v1/fees/exam-events", "POST", {
      academicYearId: yearA.id,
      name: "Term 2 Final Exam",
      term: "TERM_2",
      examType: "FINAL_EXAM",
      useSectionPricing: true,
    });
    assert.equal(ev2.status, 201);
    const pTerm2 = await apiReq(base, cAdminA, `/api/v1/fees/exam-events/${ev2.body.id}/publish`, "POST", {});
    assert.equal(pTerm2.status, 200);
    // secA, secB, secC all have Term 2 default $30 (3000 cents), sEx is NOT exempted on ev2
    assert.equal(pTerm2.body.createdCount, 4);
    const term1Reload = await prisma.studentFee.findUnique({ where: { id: fee1!.id } });
    assert.equal(term1Reload?.amountCents, 2000);
    const term2Fee1 = await prisma.studentFee.findFirst({ where: { enrollmentId: enr1.id, examFeeEventId: ev2.body.id } });
    assert.equal(term2Fee1?.amountCents, 3000);
  } finally {
    server.close();
    (server as any).closeAllConnections?.();
    await prisma.$disconnect();
  }
});

test("P0 Exam Polish: FREE_EDUCATION effective-date/status validation & Class/Section Event Targeting", async () => {
  const app = createApp();
  const server = app.listen(0);
  const base = `http://localhost:${(server.address() as any).port}`;

  try {
    const ts = Date.now() + 1;
    const org = await prisma.organization.create({ data: { name: `Exam Polish Org ${ts}` } });
    const school = await prisma.school.create({
      data: { organizationId: org.id, name: `Polish School ${ts}`, code: `EP-${String(ts).slice(-4)}`, type: "PRIMARY_ONLY", isActive: true },
    });
    const [admin, centralAcct, superAdmin] = await Promise.all([
      prisma.user.create({
        data: { email: `polish.admin.${ts}@test.emp`, firstName: "Admin", lastName: "P", role: "SCHOOL_ADMIN", status: "ACTIVE", schoolId: school.id },
      }),
      prisma.user.create({
        data: { email: `polish.central.${ts}@test.emp`, firstName: "Central", lastName: "Acct", role: "ACCOUNTANT", status: "ACTIVE", schoolId: null },
      }),
      prisma.user.create({
        data: { email: `polish.super.${ts}@test.emp`, firstName: "Super", lastName: "Admin", role: "SUPER_ADMIN", status: "ACTIVE", schoolId: null },
      }),
    ]);
    const sa = await prisma.schoolAdmin.create({ data: { organizationId: org.id, userId: admin.id, publicId: `EP-${ts}` } });
    await Promise.all([
      prisma.adminSchool.create({ data: { adminId: sa.id, schoolId: school.id, status: "ACTIVE" } }),
      prisma.accountant.create({ data: { organizationId: org.id, userId: centralAcct.id, publicId: `EPCA-${ts}`, phone: `+25263${String(ts).slice(-7)}`, status: "ACTIVE" } }),
    ]);

    const [year1, year2] = await Promise.all([
      prisma.academicYear.create({ data: { schoolId: school.id, name: "2026/2027", startDate: new Date("2026-07-01"), endDate: new Date("2027-06-30"), isCurrent: true } }),
      prisma.academicYear.create({ data: { schoolId: school.id, name: "2027/2028", startDate: new Date("2027-07-01"), endDate: new Date("2028-06-30"), isCurrent: false } }),
    ]);

    const [cg1, cg2, cgOtherYear] = await Promise.all([
      prisma.classGroup.create({ data: { schoolId: school.id, academicYearId: year1.id, level: "CLASS_1" } }),
      prisma.classGroup.create({ data: { schoolId: school.id, academicYearId: year1.id, level: "CLASS_2" } }),
      prisma.classGroup.create({ data: { schoolId: school.id, academicYearId: year2.id, level: "CLASS_1" } }),
    ]);

    const [sec1A, sec1B, sec2A, secOtherYear] = await Promise.all([
      prisma.section.create({ data: { classGroupId: cg1.id, name: "A" } }),
      prisma.section.create({ data: { classGroupId: cg1.id, name: "B" } }),
      prisma.section.create({ data: { classGroupId: cg2.id, name: "A" } }),
      prisma.section.create({ data: { classGroupId: cgOtherYear.id, name: "A" } }),
    ]);

    // 6 students in sec1A (5 FREE_EDUCATION approval states + 1 unapproved rogue active record) + 1 in sec1B + 1 in sec2A
    const names = ["ValidFree", "PendingFree", "RejectedFree", "ExpiredFree", "FutureFree", "Sec1BStu", "Sec2AStu", "RogueFree"];
    const students = await Promise.all(
      names.map((firstName, idx) =>
        prisma.student.create({
          data: {
            organizationId: org.id,
            permanentId: `EP-${ts}-${idx}`,
            firstName,
            fatherName: "Test",
            grandfatherName: "User",
            gender: "FEMALE",
            dateOfBirth: new Date("2015-01-01"),
            status: "ACTIVE",
          },
        })
      )
    );

    const enrollments = await Promise.all([
      ...students.slice(0, 5).map((st, idx) =>
        prisma.enrollment.create({ data: { studentId: st.id, schoolId: school.id, academicYearId: year1.id, classGroupId: cg1.id, sectionId: sec1A.id, studentNumber: `EP1-${ts}-${idx}`, rollNumber: idx + 1, status: "ACTIVE" } })
      ),
      prisma.enrollment.create({ data: { studentId: students[5].id, schoolId: school.id, academicYearId: year1.id, classGroupId: cg1.id, sectionId: sec1B.id, studentNumber: `EP1B-${ts}`, rollNumber: 1, status: "ACTIVE" } }),
      prisma.enrollment.create({ data: { studentId: students[6].id, schoolId: school.id, academicYearId: year1.id, classGroupId: cg2.id, sectionId: sec2A.id, studentNumber: `EP2A-${ts}`, rollNumber: 1, status: "ACTIVE" } }),
      prisma.enrollment.create({ data: { studentId: students[7].id, schoolId: school.id, academicYearId: year1.id, classGroupId: cg1.id, sectionId: sec1A.id, studentNumber: `EP1R-${ts}`, rollNumber: 6, status: "ACTIVE" } }),
    ]);

    const cAdmin = cookieFor(admin);
    const cCentral = cookieFor(centralAcct);
    const cSuper = cookieFor(superAdmin);

    const now = new Date();
    const past = new Date(now.getTime() - 10 * 24 * 60 * 60 * 1000);
    const yesterday = new Date(now.getTime() - 24 * 60 * 60 * 1000);
    const tomorrow = new Date(now.getTime() + 24 * 60 * 60 * 1000);
    const nextMonth = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);

    async function requestFreeViaSchoolAdmin(enrollmentId: string, reason: string, effectiveFrom: Date, effectiveTo?: Date) {
      const res = await apiReq(base, cAdmin, `/api/v1/enrollments/${enrollmentId}/fee-arrangement`, "POST", {
        arrangementType: "FREE_EDUCATION",
        effectiveFrom: effectiveFrom.toISOString(),
        effectiveTo: effectiveTo ? effectiveTo.toISOString() : null,
        reason,
      });
      assert.equal(res.status, 202);
      assert.equal(res.body.isActive, false);
      assert.equal(res.body.pendingApproval, true);
      assert.equal(res.body.approvedByUserId, "PENDING_APPROVAL");
      assert.ok(res.body.approvalRequestId);
      return res.body.approvalRequestId as string;
    }

    async function approveFully(approvalRequestId: string, expiresAt?: Date) {
      // School Admin cannot approve their own PENDING_CENTRAL_ACCOUNTANT request
      const selfAttempt = await apiReq(base, cAdmin, `/api/v1/fee-approvals/${approvalRequestId}/advance`, "POST", {});
      assert.equal(selfAttempt.status, 403);

      const caRes = await apiReq(base, cCentral, `/api/v1/fee-approvals/${approvalRequestId}/advance`, "POST", { note: "Reviewed by CA" });
      assert.equal(caRes.status, 200);
      assert.equal(caRes.body.status, "PENDING_SUPER_ADMIN");

      const saRes = await apiReq(base, cSuper, `/api/v1/fee-approvals/${approvalRequestId}/advance`, "POST", {
        note: "Approved by Super Admin",
        ...(expiresAt ? { expiresAt: expiresAt.toISOString() } : {}),
      });
      assert.equal(saRes.status, 200);
      assert.equal(saRes.body.status, "APPROVED");
    }

    // 0: ValidFree -> requested by School Admin, approved by Central Accountant & Super Admin -> MUST exempt
    const reqValidId = await requestFreeViaSchoolAdmin(enrollments[0].id, "Valid approved free education", past, nextMonth);
    await approveFully(reqValidId, nextMonth);

    // 1: PendingFree -> requested by School Admin, left PENDING_CENTRAL_ACCOUNTANT -> MUST NOT exempt
    const reqPendingId = await requestFreeViaSchoolAdmin(enrollments[1].id, "Pending free education", past, nextMonth);

    // 2: RejectedFree -> requested by School Admin, rejected by Central Accountant -> MUST NOT exempt
    const reqRejectedId = await requestFreeViaSchoolAdmin(enrollments[2].id, "Rejected free education", past, nextMonth);
    const rejRes = await apiReq(base, cCentral, `/api/v1/fee-approvals/${reqRejectedId}/reject`, "POST", { reason: "Insufficient documentation" });
    assert.equal(rejRes.status, 200);
    assert.equal(rejRes.body.status, "REJECTED");

    // 3: ExpiredFree -> approved through real workflow, but expiresAt is yesterday -> MUST NOT exempt
    const reqExpiredId = await requestFreeViaSchoolAdmin(enrollments[3].id, "Expired free education", past, yesterday);
    await approveFully(reqExpiredId, yesterday);

    // 4: FutureFree -> approved through real workflow, but effectiveFrom is tomorrow -> MUST NOT exempt
    const reqFutureId = await requestFreeViaSchoolAdmin(enrollments[4].id, "Future free education", tomorrow, nextMonth);
    await approveFully(reqFutureId, nextMonth);

    // 7: RogueFree -> unapproved DB row with isActive: true and non-SUPER_ADMIN approver -> MUST NOT exempt
    await prisma.studentFeeArrangement.create({
      data: {
        studentId: students[7].id,
        schoolId: school.id,
        enrollmentId: enrollments[7].id,
        arrangementType: "FREE_EDUCATION",
        isActive: true,
        effectiveFrom: past,
        effectiveTo: nextMonth,
        reason: "Unapproved rogue active record",
        approvedByUserId: admin.id,
      },
    });
    await apiReq(base, cAdmin, "/api/v1/fees-setup/exam-sections/class-default", "PUT", {
      academicYearId: year1.id,
      classGroupId: cg1.id,
      term1ExamFeeCents: 2000,
      term2ExamFeeCents: 2000,
    });
    await apiReq(base, cAdmin, "/api/v1/fees-setup/exam-sections/class-default", "PUT", {
      academicYearId: year1.id,
      classGroupId: cg2.id,
      term1ExamFeeCents: 2500,
      term2ExamFeeCents: 2500,
    });

    // Reject invalid cross-class / cross-year section targeting
    const badCrossClass = await apiReq(base, cAdmin, "/api/v1/fees/exam-events", "POST", {
      academicYearId: year1.id,
      name: "Invalid Target",
      term: "TERM_1",
      targetClassIds: [cg1.id],
      targetSectionIds: [sec2A.id],
    });
    assert.equal(badCrossClass.status, 400);

    const badCrossYear = await apiReq(base, cAdmin, "/api/v1/fees/exam-events", "POST", {
      academicYearId: year1.id,
      name: "Invalid Year Target",
      term: "TERM_1",
      targetClassIds: [cg1.id],
      targetSectionIds: [secOtherYear.id],
    });
    assert.equal(badCrossYear.status, 400);

    // Section-targeted event: only sec1A (6 students; ValidFree is exempt -> 5 invoices)
    const evSecOnly = await apiReq(base, cAdmin, "/api/v1/fees/exam-events", "POST", {
      academicYearId: year1.id,
      name: "Sec 1A Only",
      term: "TERM_1",
      useSectionPricing: true,
      targetClassIds: [cg1.id],
      targetSectionIds: [sec1A.id],
    });
    assert.equal(evSecOnly.status, 201);
    const pubSecOnly = await apiReq(base, cAdmin, `/api/v1/fees/exam-events/${evSecOnly.body.id}/publish`, "POST", {});
    assert.equal(pubSecOnly.status, 200);
    assert.equal(pubSecOnly.body.createdCount, 5);

    const secInvoices = await prisma.studentFee.findMany({ where: { examFeeEventId: evSecOnly.body.id } });
    const invoicedEnrollmentIds = new Set(secInvoices.map((f) => f.enrollmentId));
    assert.equal(invoicedEnrollmentIds.has(enrollments[0].id), false); // ValidFree exempt
    assert.equal(invoicedEnrollmentIds.has(enrollments[1].id), true);  // Pending NOT exempt
    assert.equal(invoicedEnrollmentIds.has(enrollments[2].id), true);  // Rejected NOT exempt
    assert.equal(invoicedEnrollmentIds.has(enrollments[3].id), true);  // Expired NOT exempt
    assert.equal(invoicedEnrollmentIds.has(enrollments[4].id), true);  // Future NOT exempt
    assert.equal(invoicedEnrollmentIds.has(enrollments[7].id), true);  // Rogue unapproved active NOT exempt
    assert.equal(invoicedEnrollmentIds.has(enrollments[5].id), false); // Sec1B outside target
    assert.equal(invoicedEnrollmentIds.has(enrollments[6].id), false); // Sec2A outside target

    // Approve PendingFree now -> eligibility changes so Term 2 event exempts PendingFree
    await approveFully(reqPendingId, nextMonth);
    const evSecTerm2 = await apiReq(base, cAdmin, "/api/v1/fees/exam-events", "POST", {
      academicYearId: year1.id,
      name: "Sec 1A Term 2 After Approval",
      term: "TERM_2",
      useSectionPricing: true,
      targetClassIds: [cg1.id],
      targetSectionIds: [sec1A.id],
    });
    assert.equal(evSecTerm2.status, 201);
    const pubSecTerm2 = await apiReq(base, cAdmin, `/api/v1/fees/exam-events/${evSecTerm2.body.id}/publish`, "POST", {});
    assert.equal(pubSecTerm2.status, 200);
    // ValidFree (0) AND newly approved PendingFree (1) are now exempt -> 4 invoices (2, 3, 4, 7)
    assert.equal(pubSecTerm2.body.createdCount, 4);
    const term2InvIds = new Set(
      (await prisma.studentFee.findMany({ where: { examFeeEventId: evSecTerm2.body.id } })).map((f) => f.enrollmentId)
    );
    assert.equal(term2InvIds.has(enrollments[1].id), false);

    // Class-targeted event (cg2 only -> only Sec2AStu receives invoice)
    const evClassOnly = await apiReq(base, cAdmin, "/api/v1/fees/exam-events", "POST", {
      academicYearId: year1.id,
      name: "Class 2 Only",
      term: "TERM_2",
      useSectionPricing: true,
      targetClassIds: [cg2.id],
    });
    assert.equal(evClassOnly.status, 201);
    const pubClassOnly = await apiReq(base, cAdmin, `/api/v1/fees/exam-events/${evClassOnly.body.id}/publish`, "POST", {});
    assert.equal(pubClassOnly.status, 200);
    assert.equal(pubClassOnly.body.createdCount, 1);
    const c2Inv = await prisma.studentFee.findFirst({ where: { examFeeEventId: evClassOnly.body.id } });
    assert.equal(c2Inv?.enrollmentId, enrollments[6].id);
    assert.equal(c2Inv?.amountCents, 2500);
  } finally {
    server.close();
    (server as any).closeAllConnections?.();
    await prisma.$disconnect();
  }
});
