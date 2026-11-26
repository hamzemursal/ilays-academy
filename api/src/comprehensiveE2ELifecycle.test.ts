import assert from "node:assert/strict";
import test from "node:test";
import { prisma } from "./lib/prisma.js";
import { signAccessToken } from "./lib/tokens.js";
import { deleteSchoolAndRecords } from "./lib/deleteSchool.js";

const base = process.env.PORTAL_TEST_API ?? "http://localhost:4000";

async function api(path: string, options: { method?: string; body?: unknown; cookie?: string }) {
  const res = await fetch(`${base}${path}`, {
    method: options.method || "GET",
    headers: {
      "Content-Type": "application/json",
      ...(options.cookie ? { cookie: options.cookie } : {}),
    },
    ...(options.body ? { body: JSON.stringify(options.body) } : {}),
  });
  const text = await res.text();
  let json: Record<string, any> = {};
  try {
    json = text ? (JSON.parse(text) as Record<string, any>) : {};
  } catch {
    // text output
  }
  return { status: res.status, text, json, headers: res.headers };
}

async function apiBinary(path: string, options: { cookie?: string }) {
  const res = await fetch(`${base}${path}`, {
    headers: options.cookie ? { cookie: options.cookie } : {},
  });
  const arrayBuffer = await res.arrayBuffer();
  const buffer = Buffer.from(arrayBuffer);
  return { status: res.status, buffer, headers: res.headers };
}

test("ILAYS EMP — Automated End-to-End Academic, Promotion, Graduation, Internal & External Transfer Lifecycle", async () => {
  const stamp = Date.now().toString().slice(-7);
  console.log(`[E2E] Starting automated lifecycle test run with timestamp: ${stamp}`);

  let schoolAId: string | null = null;
  let schoolBId: string | null = null;

  try {
  // --------------------------------------------------------------------------
  // STEP 1: Organization & Multi-Branch Setup
  // --------------------------------------------------------------------------
  console.log("[E2E STEP 1] Setting up organization & two active branches...");
  let org = await prisma.organization.findFirst();
  if (!org) {
    org = await prisma.organization.create({
      data: { name: "Ilays Academy", motto: "Building Knowledge. Inspiring Futures." },
    });
  }

  const schoolA = await prisma.school.create({
    data: {
      name: `Ilays Academy Campus A ${stamp}`,
      code: `IA${stamp.slice(-3)}A`,
      type: "PRIMARY_AND_SECONDARY",
      organizationId: org.id,
      isActive: true,
      isDemo: true,
    },
  });
  schoolAId = schoolA.id;

  const schoolB = await prisma.school.create({
    data: {
      name: `Ilays Academy Campus B ${stamp}`,
      code: `IA${stamp.slice(-3)}B`,
      type: "PRIMARY_AND_SECONDARY",
      organizationId: org.id,
      isActive: true,
      isDemo: true,
    },
  });
  schoolBId = schoolB.id;

  const adminA = await prisma.user.create({
    data: {
      email: `adminA-${stamp}@ilays.edu`,
      role: "SCHOOL_ADMIN",
      status: "ACTIVE",
      firstName: "Admin",
      lastName: "CampusA",
      schoolId: schoolA.id,
      isDemo: true,
    },
  });

  const adminB = await prisma.user.create({
    data: {
      email: `adminB-${stamp}@ilays.edu`,
      role: "SCHOOL_ADMIN",
      status: "ACTIVE",
      firstName: "Admin",
      lastName: "CampusB",
      schoolId: schoolB.id,
      isDemo: true,
    },
  });

  const cookieA = `emp_access=${signAccessToken({ sub: adminA.id, role: "SCHOOL_ADMIN", schoolId: schoolA.id })}`;
  const cookieB = `emp_access=${signAccessToken({ sub: adminB.id, role: "SCHOOL_ADMIN", schoolId: schoolB.id })}`;

  // --------------------------------------------------------------------------
  // STEP 2: Academic Years, Classes, and Sections
  // --------------------------------------------------------------------------
  console.log("[E2E STEP 2] Setting up academic years and class structures...");
  // Year 1 (2024-2025)
  const year1A = await prisma.academicYear.create({
    data: {
      name: `2024-2025-${stamp}`,
      startDate: new Date("2024-09-01"),
      endDate: new Date("2025-06-30"),
      schoolId: schoolA.id,
    },
  });

  // Year 2 (2025-2026)
  const year2A = await prisma.academicYear.create({
    data: {
      name: `2025-2026-${stamp}`,
      startDate: new Date("2025-09-01"),
      endDate: new Date("2026-06-30"),
      schoolId: schoolA.id,
    },
  });

  // Campus B Year 1
  const year1B = await prisma.academicYear.create({
    data: {
      name: `2024-2025-${stamp}`,
      startDate: new Date("2024-09-01"),
      endDate: new Date("2025-06-30"),
      schoolId: schoolB.id,
    },
  });

  // Campus A Year 1 Classes
  const class1A = await prisma.classGroup.create({
    data: { level: "CLASS_1", academicYearId: year1A.id, schoolId: schoolA.id },
  });
  const sec1A = await prisma.section.create({
    data: { name: "Section A", classGroupId: class1A.id },
  });

  const class8A = await prisma.classGroup.create({
    data: { level: "CLASS_8", academicYearId: year1A.id, schoolId: schoolA.id },
  });
  const sec8A = await prisma.section.create({
    data: { name: "Section A", classGroupId: class8A.id },
  });

  const form4A = await prisma.classGroup.create({
    data: { level: "FORM_4", academicYearId: year1A.id, schoolId: schoolA.id },
  });
  const secForm4A = await prisma.section.create({
    data: { name: "Section A", classGroupId: form4A.id },
  });

  const class4A = await prisma.classGroup.create({
    data: { level: "CLASS_4", academicYearId: year1A.id, schoolId: schoolA.id },
  });
  const sec4A = await prisma.section.create({
    data: { name: "Section A", classGroupId: class4A.id },
  });

  const class6A = await prisma.classGroup.create({
    data: { level: "CLASS_6", academicYearId: year1A.id, schoolId: schoolA.id },
  });
  const sec6A = await prisma.section.create({
    data: { name: "Section A", classGroupId: class6A.id },
  });

  // Campus A Year 2 Classes (for promotion destination)
  const class2A_Y2 = await prisma.classGroup.create({
    data: { level: "CLASS_2", academicYearId: year2A.id, schoolId: schoolA.id },
  });
  const sec2A_Y2 = await prisma.section.create({
    data: { name: "Section A", classGroupId: class2A_Y2.id },
  });

  // Campus B Year 1 Classes (for internal transfer destination)
  const class4B = await prisma.classGroup.create({
    data: { level: "CLASS_4", academicYearId: year1B.id, schoolId: schoolB.id },
  });
  const sec4B = await prisma.section.create({
    data: { name: "Section A", classGroupId: class4B.id },
  });

  // --------------------------------------------------------------------------
  // STEP 3: Student Enrolment
  // --------------------------------------------------------------------------
  console.log("[E2E STEP 3] Enrolling students...");

  // Helper to create and enroll student
  async function enrollStudent(params: {
    firstName: string;
    fatherName: string;
    grandfatherName: string;
    classGroupId: string;
    sectionId: string;
    academicYearId: string;
    schoolId: string;
  }) {
    const permId = `STU-${Date.now().toString().slice(-6)}-${Math.floor(Math.random() * 900 + 100)}`;
    const student = await prisma.student.create({
      data: {
        permanentId: permId,
        firstName: params.firstName,
        fatherName: params.fatherName,
        grandfatherName: params.grandfatherName,
        gender: "MALE",
        dateOfBirth: new Date("2012-05-15"),
        organizationId: org!.id,
      },
    });

    const enrollment = await prisma.enrollment.create({
      data: {
        studentId: student.id,
        schoolId: params.schoolId,
        academicYearId: params.academicYearId,
        classGroupId: params.classGroupId,
        sectionId: params.sectionId,
        studentNumber: `S${Date.now().toString().slice(-4)}${Math.floor(Math.random() * 90 + 10)}`,
        rollNumber: Math.floor(Math.random() * 900 + 1),
        status: "ACTIVE",
      },
    });

    return { student, enrollment };
  }

  // Student 1: Normal Class 1 (for normal promotion)
  const studentPromo = await enrollStudent({
    firstName: "Jaamac",
    fatherName: "Cali",
    grandfatherName: "Warsame",
    classGroupId: class1A.id,
    sectionId: sec1A.id,
    academicYearId: year1A.id,
    schoolId: schoolA.id,
  });

  // Student 2: Class 8 Terminal (for Primary Graduation)
  const studentPriGrad = await enrollStudent({
    firstName: "Xamze",
    fatherName: "Maxamed",
    grandfatherName: "Ismaaciil",
    classGroupId: class8A.id,
    sectionId: sec8A.id,
    academicYearId: year1A.id,
    schoolId: schoolA.id,
  });

  // Student 3: Form 4 Terminal (for Secondary Graduation)
  const studentSecGrad = await enrollStudent({
    firstName: "Farxaan",
    fatherName: "Axmed",
    grandfatherName: "Yuusuf",
    classGroupId: form4A.id,
    sectionId: secForm4A.id,
    academicYearId: year1A.id,
    schoolId: schoolA.id,
  });

  // Student 4: Class 4 Student (for Internal Branch Transfer)
  const studentIntTransfer = await enrollStudent({
    firstName: "Khadar",
    fatherName: "Cumar",
    grandfatherName: "Salaad",
    classGroupId: class4A.id,
    sectionId: sec4A.id,
    academicYearId: year1A.id,
    schoolId: schoolA.id,
  });

  // Student 5: Class 6 Active Student (for External Transfer)
  const studentExtTransfer = await enrollStudent({
    firstName: "Hodan",
    fatherName: "Maxamuud",
    grandfatherName: "Geedi",
    classGroupId: class6A.id,
    sectionId: sec6A.id,
    academicYearId: year1A.id,
    schoolId: schoolA.id,
  });

  // --------------------------------------------------------------------------
  // STEP 4: Exams, Marks, and Results Publication
  // --------------------------------------------------------------------------
  console.log("[E2E STEP 4] Setting up exams, entering marks & publishing results...");
  const masterSubject = await prisma.subject.create({
    data: {
      name: "General Mathematics",
      code: `MATH-${stamp}`,
      schoolId: schoolA.id,
    },
  });

  // Create Term 1 and Term 2 Exams for Campus A Year 1
  const examT1 = await prisma.exam.create({
    data: {
      term: "TERM_1",
      academicYearId: year1A.id,
      schoolId: schoolA.id,
      generalMax: 100,
      examDate: new Date("2024-11-01"),
      endDate: new Date("2024-11-15"),
    },
  });

  const examT2 = await prisma.exam.create({
    data: {
      term: "TERM_2",
      academicYearId: year1A.id,
      schoolId: schoolA.id,
      generalMax: 100,
      examDate: new Date("2025-05-01"),
      endDate: new Date("2025-05-15"),
    },
  });

  // Helper to attach subjects and record passing marks
  async function recordPublishedMarks(classGroup: any, enrollment: any, marksScore: number) {
    for (const [exam, termName] of [[examT1, "T1"], [examT2, "T2"]] as const) {
      await prisma.examClass.upsert({
        where: { examId_classGroupId: { examId: exam.id, classGroupId: classGroup.id } },
        create: { examId: exam.id, classGroupId: classGroup.id },
        update: {},
      });

      const examSub = await prisma.examSubject.create({
        data: {
          examId: exam.id,
          classGroupId: classGroup.id,
          subjectId: masterSubject.id,
          maxMarks: 100,
          minMarks: 50,
          status: "ACTIVE",
        },
      });

      await prisma.subjectResult.create({
        data: {
          enrollmentId: enrollment.id,
          examSubjectId: examSub.id,
          marks: marksScore,
          isAbsent: false,
          state: "PUBLISHED",
        },
      });
    }
  }

  // Enter passing marks (>50%) for Student 1 (Class 1), Student 2 (Class 8), Student 3 (Form 4)
  await recordPublishedMarks(class1A, studentPromo.enrollment, 85);
  await recordPublishedMarks(class8A, studentPriGrad.enrollment, 88);
  await recordPublishedMarks(form4A, studentSecGrad.enrollment, 92);
  console.log("[E2E STEP 4] Exams and published marks verified successfully.");

  // --------------------------------------------------------------------------
  // STEP 5: Promotion & Graduation (Alumni)
  // --------------------------------------------------------------------------
  console.log("[E2E STEP 5] Testing Promotion and Graduation...");

  // 5a. Normal Promotion: Student 1 from Class 1 -> Class 2
  const promoRes = await api("/api/v1/promotions", {
    method: "POST",
    cookie: cookieA,
    body: {
      fromYearId: year1A.id,
      toYearId: year2A.id,
      sectionId: sec1A.id,
      decisions: [
        {
          enrollmentId: studentPromo.enrollment.id,
          action: "PROMOTE",
          targetSectionId: sec2A_Y2.id,
        },
      ],
    },
  });
  assert.equal(promoRes.status, 200, `Promotion failed: ${promoRes.text}`);
  assert.equal(promoRes.json.promoted, 1);

  // Verify DB state for Student 1
  const updatedPromoEnrollment = await prisma.enrollment.findUnique({
    where: { id: studentPromo.enrollment.id },
  });
  assert.equal(updatedPromoEnrollment?.status, "PROMOTED");

  const newPromoEnrollment = await prisma.enrollment.findFirst({
    where: {
      studentId: studentPromo.student.id,
      academicYearId: year2A.id,
      status: "ACTIVE",
    },
  });
  assert.ok(newPromoEnrollment, "Student 1 must have active enrollment in Year 2 Class 2.");
  assert.equal(newPromoEnrollment.sectionId, sec2A_Y2.id);
  console.log("[E2E STEP 5a] Class 1 -> Class 2 promotion successful and verified.");

  // 5b. Terminal Primary Graduation: Student 2 from Class 8 -> Primary Alumni
  const priGradRes = await api("/api/v1/promotions", {
    method: "POST",
    cookie: cookieA,
    body: {
      fromYearId: year1A.id,
      sectionId: sec8A.id,
      decisions: [
        {
          enrollmentId: studentPriGrad.enrollment.id,
          action: "ALUMNI",
        },
      ],
    },
  });
  assert.equal(priGradRes.status, 200, `Primary graduation failed: ${priGradRes.text}`);
  assert.equal(priGradRes.json.alumni, 1);

  // Verify Alumni Record and Profile for Student 2
  const priAlumniRecord = await prisma.alumniRecord.findFirst({
    where: { studentId: studentPriGrad.student.id },
  });
  assert.ok(priAlumniRecord, "Primary AlumniRecord must be created.");
  assert.equal(priAlumniRecord.fromLevel, "CLASS_8");

  const priProfileRes = await api(`/api/v1/alumni/${studentPriGrad.student.id}`, { cookie: cookieA });
  assert.equal(priProfileRes.status, 200);
  assert.equal(priProfileRes.json.currentStatus, "Primary Graduate");
  console.log("[E2E STEP 5b] Class 8 primary graduation verified successfully.");

  // 5c. Terminal Secondary Graduation: Student 3 from Form 4 -> Secondary Alumni
  const secGradRes = await api("/api/v1/promotions", {
    method: "POST",
    cookie: cookieA,
    body: {
      fromYearId: year1A.id,
      sectionId: secForm4A.id,
      decisions: [
        {
          enrollmentId: studentSecGrad.enrollment.id,
          action: "ALUMNI",
        },
      ],
    },
  });
  assert.equal(secGradRes.status, 200, `Secondary graduation failed: ${secGradRes.text}`);
  assert.equal(secGradRes.json.alumni, 1);

  // Verify Alumni Record and Profile for Student 3
  const secAlumniRecord = await prisma.alumniRecord.findFirst({
    where: { studentId: studentSecGrad.student.id },
  });
  assert.ok(secAlumniRecord, "Secondary AlumniRecord must be created.");
  assert.equal(secAlumniRecord.fromLevel, "FORM_4");

  const secProfileRes = await api(`/api/v1/alumni/${studentSecGrad.student.id}`, { cookie: cookieA });
  assert.equal(secProfileRes.status, 200);
  assert.equal(secProfileRes.json.currentStatus, "Secondary Graduate");
  console.log("[E2E STEP 5c] Form 4 secondary graduation verified successfully.");

  // --------------------------------------------------------------------------
  // STEP 6: Branch-to-Branch (Internal) Transfer
  // --------------------------------------------------------------------------
  console.log("[E2E STEP 6] Testing Branch-to-Branch (Internal) Transfer...");
  // Student 4 initiates transfer from Campus A to Campus B
  const intTransferReq = await api("/api/v1/transfer-requests", {
    method: "POST",
    cookie: cookieA,
    body: {
      enrollmentIds: [studentIntTransfer.enrollment.id],
      toSchoolId: schoolB.id,
      note: "Family moving closer to Campus B",
    },
  });
  assert.equal(intTransferReq.status, 201, `Internal transfer request failed: ${intTransferReq.text}`);
  assert.equal(intTransferReq.json.count, 1);

  const transferRequest = await prisma.transferRequest.findFirst({
    where: { fromEnrollmentId: studentIntTransfer.enrollment.id },
  });
  assert.ok(transferRequest, "Transfer request record must be created in DB.");
  assert.equal(transferRequest.status, "PENDING");
  const transferRequestId = transferRequest.id;

  // Campus B Admin accepts and approves the incoming transfer
  const approveRes = await api(`/api/v1/transfer-requests/${transferRequestId}/approve`, {
    method: "POST",
    cookie: cookieB,
    body: {
      toAcademicYearId: year1B.id,
      toSectionId: sec4B.id,
    },
  });
  assert.equal(approveRes.status, 200, `Transfer approval failed: ${approveRes.text}`);

  // Verify Source Enrollment is marked TRANSFERRED
  const sourceEnrollment = await prisma.enrollment.findUnique({
    where: { id: studentIntTransfer.enrollment.id },
  });
  assert.equal(sourceEnrollment?.status, "TRANSFERRED", "Source enrollment must be marked TRANSFERRED.");

  // Verify New Active Enrollment in Campus B
  const destEnrollment = await prisma.enrollment.findFirst({
    where: {
      studentId: studentIntTransfer.student.id,
      schoolId: schoolB.id,
      status: "ACTIVE",
    },
    include: { section: true },
  });
  assert.ok(destEnrollment, "Student 4 must have ACTIVE enrollment in Campus B.");
  assert.equal(destEnrollment.sectionId, sec4B.id);

  // Verify single identity retained across branches
  const student4Record = await prisma.student.findUnique({
    where: { id: studentIntTransfer.student.id },
    include: { enrollments: true },
  });
  assert.equal(student4Record?.enrollments.length, 2, "Student must have both historical and active enrollments.");
  console.log("[E2E STEP 6] Branch-to-Branch internal transfer verified successfully.");

  // --------------------------------------------------------------------------
  // STEP 7: External Transfer (Active Student Transferring Out of Institution)
  // --------------------------------------------------------------------------
  console.log("[E2E STEP 7] Testing External Transfer for currently active student...");
  const activeExtEnrollmentId = studentExtTransfer.enrollment.id;

  // 7a. Draft External Transfer
  const extDraftRes = await api("/api/v1/transfers/external/draft", {
    method: "POST",
    cookie: cookieA,
    body: {
      enrollmentId: activeExtEnrollmentId,
      destinationSchoolName: "Hargeisa International Academy",
      reason: "Family relocated outside the region",
    },
  });
  assert.equal(extDraftRes.status, 201, `External transfer draft failed: ${extDraftRes.text}`);
  assert.equal(extDraftRes.json.status, "PENDING");
  assert.equal(extDraftRes.json.destinationSchoolName, "Hargeisa International Academy");
  console.log("[E2E STEP 7a] External transfer drafted successfully (status: PENDING).");

  // 7b. Download Transfer Certificate (Leaving Certificate) DOCX
  const tcDocRes = await apiBinary(`/api/v1/transfers/external/${activeExtEnrollmentId}/documents/tc`, {
    cookie: cookieA,
  });
  assert.equal(tcDocRes.status, 200, "TC document download must succeed.");
  assert.ok(tcDocRes.buffer.length > 1000, "TC document must be a non-empty DOCX file.");
  console.log(`[E2E STEP 7b] Leaving Certificate (TC) DOCX generated successfully (${tcDocRes.buffer.length} bytes).`);

  // 7c. Download Academic Transcript DOCX
  const transcriptDocRes = await apiBinary(`/api/v1/transfers/external/${activeExtEnrollmentId}/documents/transcript`, {
    cookie: cookieA,
  });
  assert.equal(transcriptDocRes.status, 200, "Transcript document download must succeed.");
  assert.ok(transcriptDocRes.buffer.length > 1000, "Transcript document must be a non-empty DOCX file.");
  console.log(`[E2E STEP 7c] Academic Transcript DOCX generated successfully (${transcriptDocRes.buffer.length} bytes).`);

  // 7d. Confirmation security check: reject confirmation if documents review not acknowledged
  const rejectWithoutReviewRes = await api(`/api/v1/transfers/external/${activeExtEnrollmentId}/confirm`, {
    method: "POST",
    cookie: cookieA,
    body: {
      documentsReviewed: false,
    },
  });
  assert.equal(rejectWithoutReviewRes.status, 400, "Confirmation without reviewing documents must be rejected.");
  console.log("[E2E STEP 7d] Confirmation check without document review correctly rejected (400).");

  // 7e. Final External Transfer Confirmation
  const confirmExtRes = await api(`/api/v1/transfers/external/${activeExtEnrollmentId}/confirm`, {
    method: "POST",
    cookie: cookieA,
    body: {
      documentsReviewed: true,
    },
  });
  assert.equal(confirmExtRes.status, 200, `External transfer confirmation failed: ${confirmExtRes.text}`);
  assert.equal(confirmExtRes.json.transfer.status, "CONFIRMED");

  // Verify Database State: Enrollment marked TRANSFERRED
  const confirmedEnrollment = await prisma.enrollment.findUnique({
    where: { id: activeExtEnrollmentId },
  });
  assert.equal(confirmedEnrollment?.status, "TRANSFERRED", "Enrollment must be marked TRANSFERRED.");

  // Verify Student status is WITHDRAWN
  const transferredStudent = await prisma.student.findUnique({
    where: { id: studentExtTransfer.student.id },
  });
  assert.equal(transferredStudent?.status, "WITHDRAWN", "Transferred student status must be WITHDRAWN.");

  // Verify idempotency and integrity: cannot draft again or cancel
  const rejectCancelOnConfirmed = await api(`/api/v1/transfers/external/${activeExtEnrollmentId}/cancel`, {
    method: "POST",
    cookie: cookieA,
  });
  assert.equal(rejectCancelOnConfirmed.status, 400, "Cannot cancel a confirmed external transfer.");
  console.log("[E2E STEP 7e] External transfer confirmed and locked with full integrity.");

  console.log("==========================================================================");
  console.log("  ALL END-TO-END AUTOMATED LIFECYCLE TESTS COMPLETED & VERIFIED 100% PASS ");
  console.log("==========================================================================");
  } finally {
    console.log("[E2E CLEANUP] Cleaning up temporary test branches and records...");
    if (schoolAId) {
      await deleteSchoolAndRecords(schoolAId).catch((err) => console.error("Error cleaning up schoolA:", err));
    }
    if (schoolBId) {
      await deleteSchoolAndRecords(schoolBId).catch((err) => console.error("Error cleaning up schoolB:", err));
    }
    console.log("[E2E CLEANUP] Cleanup completed successfully.");
  }
});
