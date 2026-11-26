import assert from "node:assert/strict";
import test from "node:test";
import type { Server } from "node:http";
import { prisma } from "./lib/prisma.js";
import { signAccessToken } from "./lib/tokens.js";
import { createApp } from "./app.js";

test("Complete Historical Academic Year & Section Archive Integration Test", async () => {
  const app = createApp();
  let server!: Server;
  const port = 4310;
  await new Promise<void>((resolve) => {
    server = app.listen(port, () => resolve());
  });

  const base = `http://localhost:${port}`;

  async function apiCall(path: string, options: { method?: string; body?: unknown; cookie?: string }) {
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
      json = text ? JSON.parse(text) : {};
    } catch {
      // ignore
    }
    return { status: res.status, text, json };
  }

  const stamp = Date.now().toString().slice(-8);

  try {
    // 1. Setup School & Admin User
    const org = await prisma.organization.create({
      data: { name: `Archive Org ${stamp}`, isDemo: true },
    });

    const school = await prisma.school.create({
      data: {
        name: `Archive High School ${stamp}`,
        code: `AHS${stamp.slice(-4)}`,
        type: "SECONDARY_ONLY",
        organizationId: org.id,
      },
    });

    const user = await prisma.user.create({
      data: {
        email: `archive-admin-${stamp}@school.test`,
        passwordHash: "hash",
        firstName: "Archive",
        lastName: "Administrator",
        role: "SCHOOL_ADMIN",
        status: "ACTIVE",
        schoolId: school.id,
      },
    });

    const token = signAccessToken({
      sub: user.id,
      role: user.role,
      schoolId: school.id,
    });
    const cookie = `emp_access=${token}`;

    // 2. Setup Academic Years: Historical (2023-2024) and Current (2024-2025)
    const histYear = await prisma.academicYear.create({
      data: {
        name: `2023-2024 Historical ${stamp}`,
        startDate: new Date("2023-09-01"),
        endDate: new Date("2024-06-30"),
        isCurrent: false,
        schoolId: school.id,
      },
    });

    const currYear = await prisma.academicYear.create({
      data: {
        name: `2024-2025 Current ${stamp}`,
        startDate: new Date("2024-09-01"),
        endDate: new Date("2025-06-30"),
        isCurrent: true,
        schoolId: school.id,
      },
    });

    // 3. Setup Class & Section for Historical Year
    const histClass = await prisma.classGroup.create({
      data: {
        schoolId: school.id,
        academicYearId: histYear.id,
        level: "FORM_1",
      },
    });

    const histSection = await prisma.section.create({
      data: {
        classGroupId: histClass.id,
        name: "A",
      },
    });

    // 4. Setup Class & Section for Current Year (to test strict boundary isolation)
    const currClass = await prisma.classGroup.create({
      data: {
        schoolId: school.id,
        academicYearId: currYear.id,
        level: "FORM_2",
      },
    });

    const currSection = await prisma.section.create({
      data: {
        classGroupId: currClass.id,
        name: "A",
      },
    });

    // 5. Create Students with Historical (PROMOTED) and Current (ACTIVE) Enrollments
    const s1 = await prisma.student.create({
      data: {
        organizationId: org.id,
        permanentId: `STD-${stamp}-01`,
        firstName: "Guled",
        fatherName: "Farah",
        grandfatherName: "Ali",
        gender: "MALE",
        dateOfBirth: new Date("2008-01-15"),
        status: "ACTIVE",
      },
    });

    const s2 = await prisma.student.create({
      data: {
        organizationId: org.id,
        permanentId: `STD-${stamp}-02`,
        firstName: "Amina",
        fatherName: "Hassan",
        grandfatherName: "Warsame",
        gender: "FEMALE",
        dateOfBirth: new Date("2008-05-20"),
        status: "ACTIVE",
      },
    });

    // Historical enrollments (marked PROMOTED)
    const histEnr1 = await prisma.enrollment.create({
      data: {
        studentId: s1.id,
        schoolId: school.id,
        academicYearId: histYear.id,
        classGroupId: histClass.id,
        sectionId: histSection.id,
        studentNumber: `SN-HIST-${stamp}-01`,
        rollNumber: 1,
        status: "PROMOTED",
      },
    });

    const histEnr2 = await prisma.enrollment.create({
      data: {
        studentId: s2.id,
        schoolId: school.id,
        academicYearId: histYear.id,
        classGroupId: histClass.id,
        sectionId: histSection.id,
        studentNumber: `SN-HIST-${stamp}-02`,
        rollNumber: 2,
        status: "PROMOTED",
      },
    });

    // Current enrollments (marked ACTIVE)
    await prisma.enrollment.create({
      data: {
        studentId: s1.id,
        schoolId: school.id,
        academicYearId: currYear.id,
        classGroupId: currClass.id,
        sectionId: currSection.id,
        studentNumber: `SN-CURR-${stamp}-01`,
        rollNumber: 1,
        status: "ACTIVE",
      },
    });

    await prisma.enrollment.create({
      data: {
        studentId: s2.id,
        schoolId: school.id,
        academicYearId: currYear.id,
        classGroupId: currClass.id,
        sectionId: currSection.id,
        studentNumber: `SN-CURR-${stamp}-02`,
        rollNumber: 2,
        status: "ACTIVE",
      },
    });

    // 6. Setup Subjects and Section Subject Assignments
    const subMath = await prisma.subject.create({
      data: {
        code: `MATH-${stamp.slice(-3)}`,
        name: "Mathematics",
        schoolId: school.id,
      },
    });

    const subEng = await prisma.subject.create({
      data: {
        code: `ENG-${stamp.slice(-3)}`,
        name: "English",
        schoolId: school.id,
      },
    });

    await prisma.sectionSubject.createMany({
      data: [
        { sectionId: histSection.id, subjectId: subMath.id },
        { sectionId: histSection.id, subjectId: subEng.id },
      ],
    });

    // 7. Setup Historical Examinations (Term 1 & Term 2) with Published Results
    const examTerm1 = await prisma.exam.create({
      data: {
        schoolId: school.id,
        academicYearId: histYear.id,
        term: "TERM_1",
        generalMax: 100,
      },
    });

    const examTerm2 = await prisma.exam.create({
      data: {
        schoolId: school.id,
        academicYearId: histYear.id,
        term: "TERM_2",
        generalMax: 100,
      },
    });

    await prisma.examSection.createMany({
      data: [
        { examId: examTerm1.id, sectionId: histSection.id },
        { examId: examTerm2.id, sectionId: histSection.id },
      ],
    });

    await prisma.examClass.createMany({
      data: [
        { examId: examTerm1.id, classGroupId: histClass.id },
        { examId: examTerm2.id, classGroupId: histClass.id },
      ],
    });

    // Exam subjects
    const esMathT1 = await prisma.examSubject.create({
      data: { examId: examTerm1.id, classGroupId: histClass.id, subjectId: subMath.id, maxMarks: 100, minMarks: 50 },
    });
    const esEngT1 = await prisma.examSubject.create({
      data: { examId: examTerm1.id, classGroupId: histClass.id, subjectId: subEng.id, maxMarks: 100, minMarks: 50 },
    });
    const esMathT2 = await prisma.examSubject.create({
      data: { examId: examTerm2.id, classGroupId: histClass.id, subjectId: subMath.id, maxMarks: 100, minMarks: 50 },
    });
    const esEngT2 = await prisma.examSubject.create({
      data: { examId: examTerm2.id, classGroupId: histClass.id, subjectId: subEng.id, maxMarks: 100, minMarks: 50 },
    });

    // Marks for student 1: Term 1 = 80 & 70, Term 2 = 90 & 80
    await prisma.subjectResult.createMany({
      data: [
        {
          enrollmentId: histEnr1.id,
          examSubjectId: esMathT1.id,
          marks: 80,
          state: "PUBLISHED",
        },
        {
          enrollmentId: histEnr1.id,
          examSubjectId: esEngT1.id,
          marks: 70,
          state: "PUBLISHED",
        },
        {
          enrollmentId: histEnr1.id,
          examSubjectId: esMathT2.id,
          marks: 90,
          state: "PUBLISHED",
        },
        {
          enrollmentId: histEnr1.id,
          examSubjectId: esEngT2.id,
          marks: 80,
          state: "PUBLISHED",
        },
      ],
    });

    // Record publication
    await prisma.resultPublication.createMany({
      data: [
        { examId: examTerm1.id, schoolId: school.id, publishedByUserId: user.id, publishedCount: 2, classCount: 1, subjectCount: 2 },
        { examId: examTerm2.id, schoolId: school.id, publishedByUserId: user.id, publishedCount: 2, classCount: 1, subjectCount: 2 },
      ],
    });

    // 8. Setup Historical Attendance Records
    await prisma.attendanceRecord.createMany({
      data: [
        {
          enrollmentId: histEnr1.id,
          date: new Date("2023-10-15"),
          session: "MORNING",
          status: "PRESENT",
          markedByUserId: user.id,
        },
        {
          enrollmentId: histEnr1.id,
          date: new Date("2023-10-15"),
          session: "AFTERNOON",
          status: "PRESENT",
          markedByUserId: user.id,
        },
        {
          enrollmentId: histEnr2.id,
          date: new Date("2023-10-15"),
          session: "MORNING",
          status: "LATE",
          markedByUserId: user.id,
        },
        {
          enrollmentId: histEnr2.id,
          date: new Date("2023-10-15"),
          session: "AFTERNOON",
          status: "ABSENT",
          markedByUserId: user.id,
        },
      ],
    });

    // 9. Setup Archived Student Document
    await prisma.studentDocument.create({
      data: {
        schoolId: school.id,
        studentId: s1.id,
        kind: "EDUCATION_CERTIFICATE",
        title: "Primary Leaving Certificate",
        originalName: "ple-certificate.pdf",
        storageKey: `ple-cert-${stamp}`,
        mimeType: "application/pdf",
        sizeBytes: 2048,
        status: "VERIFIED",
        uploadedByUserId: user.id,
      },
    });

    // --- TEST 1: Historical Academic Year Endpoint ---
    const histYearRes = await apiCall(`/api/v1/academic-years/${histYear.id}`, { cookie });
    assert.equal(histYearRes.status, 200, "Academic year API should return 200");
    assert.equal(histYearRes.json.isCurrent, false, "Must be flagged as historical");
    assert.equal(histYearRes.json.classes.length, 1, "Should return 1 class");
    assert.equal(histYearRes.json.classes[0].studentCount, 2, "Historical academic year should count the 2 promoted students");
    assert.equal(histYearRes.json.classes[0].sectionCount, 1, "Should count the 1 section");

    // --- TEST 2: Historical Class Group Endpoint ---
    const histClassRes = await apiCall(`/api/v1/class-groups/${histClass.id}`, { cookie });
    assert.equal(histClassRes.status, 200, "Class group API should return 200");
    assert.equal(histClassRes.json.sections[0].studentCount, 2, "Section should count 2 historical students");

    // --- TEST 3: Historical Section Archive Dashboard Endpoint ---
    const sectionRes = await apiCall(`/api/v1/sections/${histSection.id}`, { cookie });
    assert.equal(sectionRes.status, 200, "Historical section should return 200");
    const secData = sectionRes.json;

    // Archive & Read-only flags
    assert.equal(secData.isHistorical, true, "isHistorical flag must be true");
    assert.equal(secData.readOnly, true, "readOnly flag must be true");

    // Historical Students Roster
    assert.equal(secData.students.length, 2, "Should return 2 historical students");
    const names = secData.students.map((s: any) => s.name);
    assert.ok(names.includes("Guled Farah Ali"), "Guled Farah Ali must be in historical roster");
    assert.ok(names.includes("Amina Hassan Warsame"), "Amina Hassan Warsame must be in historical roster");
    assert.equal(secData.students[0].enrollmentStatus, "PROMOTED", "Roster must preserve PROMOTED status");

    // Historical Subjects & Term Assignments
    assert.equal(secData.subjects.length, 2, "Should return 2 subjects");
    const mathSub = secData.subjects.find((s: any) => s.name === "Mathematics");
    assert.ok(mathSub, "Mathematics subject exists");
    assert.equal(mathSub.inTerm1, true, "Mathematics was in Term 1");
    assert.equal(mathSub.inTerm2, true, "Mathematics was in Term 2");

    // Historical Examinations & Results
    assert.equal(secData.examinations.length, 2, "Should have Term 1 and Term 2 exams");
    const t1Exam = secData.examinations.find((e: any) => e.term === "TERM_1");
    const t2Exam = secData.examinations.find((e: any) => e.term === "TERM_2");
    assert.ok(t1Exam && t2Exam, "Both term exams must be present");
    assert.equal(t1Exam.isPublished, true, "Term 1 exam should be published");
    assert.equal(t2Exam.isPublished, true, "Term 2 exam should be published");
    assert.ok(secData.annualAverage !== null, "Annual average must be computed");

    // Historical Attendance Archive
    assert.ok(secData.attendance, "Attendance summary must be present");
    assert.equal(secData.attendance.totalRecords, 4, "Total attendance records should be 4");
    assert.equal(secData.attendance.presentCount, 2, "Present records should be 2");
    assert.equal(secData.attendance.lateCount, 1, "Late records should be 1");
    assert.equal(secData.attendance.absentCount, 1, "Absent records should be 1");
    assert.ok(secData.attendance.rate > 0, "Attendance rate should be calculated");
    assert.ok(secData.attendance.recentSessions.length > 0, "Recent session logs should be provided");

    // Historical Weekly Timetable Matrix
    assert.ok(secData.timetable, "Timetable matrix must be provided");
    assert.ok(secData.timetable.schedule.length > 0, "Schedule days should be populated");
    assert.ok(secData.timetable.periods.length >= 6, "Periods should include morning to afternoon schedule");

    // Historical Documents Archive
    assert.ok(secData.documents.length >= 1, "Archived documents should be retrieved");
    assert.equal(secData.documents[0].title, "Primary Leaving Certificate");

    // --- TEST 4: Boundary Check - Current Section Must NOT be Historical ---
    const currSecRes = await apiCall(`/api/v1/sections/${currSection.id}`, { cookie });
    assert.equal(currSecRes.status, 200);
    assert.equal(currSecRes.json.isHistorical, false, "Current section must not be flagged historical");
    assert.equal(currSecRes.json.readOnly, false, "Current section must not be read-only");

  } finally {
    server.close();
  }
});
