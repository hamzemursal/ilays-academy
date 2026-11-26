import assert from "node:assert/strict";
import test from "node:test";
import type { Server } from "node:http";
import { prisma } from "./lib/prisma.js";
import { signAccessToken } from "./lib/tokens.js";
import { createApp } from "./app.js";
import { summarizeSubjects, summarizeYear } from "./lib/examAverages.js";

test("Subject Management, Dynamic Average Recalculation, Soft-Removal & Historical Directory", async () => {
  const app = createApp();
  let server!: Server;
  const port = 4299;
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
    // 1. Organization & School
    const org = await prisma.organization.create({
      data: { name: `SubjMgmt Org ${stamp}`, isDemo: true },
    });

    const school = await prisma.school.create({
      data: {
        name: `SubjMgmt School ${stamp}`,
        code: `SS${stamp.slice(-4)}`,
        type: "PRIMARY_AND_SECONDARY",
        organizationId: org.id,
      },
    });

    const adminUser = await prisma.user.create({
      data: {
        email: `admin_${stamp}@demo.school`,
        role: "SCHOOL_ADMIN",
        status: "ACTIVE",
        schoolId: school.id,
        firstName: "Admin",
        lastName: "Subj",
      },
    });

    const adminToken = signAccessToken({ sub: adminUser.id, role: adminUser.role, schoolId: school.id });
    const adminCookie = `emp_access=${adminToken}`;

    // 2. Academic Years: Past Year (2025-2026) and Current Year (2026-2027)
    const pastYear = await prisma.academicYear.create({
      data: {
        schoolId: school.id,
        name: `2025-2026`,
        startDate: new Date("2025-08-01"),
        endDate: new Date("2026-06-30"),
        isCurrent: false,
      },
    });

    const currentYear = await prisma.academicYear.create({
      data: {
        schoolId: school.id,
        name: `2026-2027`,
        startDate: new Date("2026-08-01"),
        endDate: new Date("2027-06-30"),
        isCurrent: true,
      },
    });

    // 3. Classes and Sections
    const class6Past = await prisma.classGroup.create({
      data: { schoolId: school.id, academicYearId: pastYear.id, level: "CLASS_6" },
    });

    const section6APast = await prisma.section.create({
      data: { classGroupId: class6Past.id, name: "A" },
    });

    const section6BPast = await prisma.section.create({
      data: { classGroupId: class6Past.id, name: "B" },
    });

    const class7Current = await prisma.classGroup.create({
      data: { schoolId: school.id, academicYearId: currentYear.id, level: "CLASS_7" },
    });

    const section7BCurrent = await prisma.section.create({
      data: { classGroupId: class7Current.id, name: "B" },
    });

    // 4. Subjects Master: English, Math, Science, Somali, Arabic, Computer Studies
    const subjects = await Promise.all([
      prisma.subject.create({ data: { schoolId: school.id, name: "English", code: `ENG${stamp.slice(-3)}` } }),
      prisma.subject.create({ data: { schoolId: school.id, name: "Mathematics", code: `MAT${stamp.slice(-3)}` } }),
      prisma.subject.create({ data: { schoolId: school.id, name: "Science", code: `SCI${stamp.slice(-3)}` } }),
      prisma.subject.create({ data: { schoolId: school.id, name: "Somali", code: `SOM${stamp.slice(-3)}` } }),
      prisma.subject.create({ data: { schoolId: school.id, name: "Arabic", code: `ARA${stamp.slice(-3)}` } }),
      prisma.subject.create({ data: { schoolId: school.id, name: "Computer Studies", code: `CMP${stamp.slice(-3)}` } }),
    ]);

    const [eng, math, sci, som, ara, comp] = subjects;

    // TEST 1: Subject Master created without automatic Section assignment
    const initialSectionSubjects = await prisma.sectionSubject.findMany({
      where: { sectionId: section6APast.id },
    });
    assert.equal(initialSectionSubjects.length, 0, "Subject Master must not automatically assign to any section");

    // TEST 2: Assign initial 5 subjects to Section A only
    const assign5Res = await apiCall(`/api/v1/sections/${section6APast.id}/subjects`, {
      method: "POST",
      body: { subjectIds: [eng.id, math.id, sci.id, som.id, ara.id] },
      cookie: adminCookie,
    });
    assert.equal(assign5Res.status, 201);

    const secASubjects = await prisma.sectionSubject.findMany({ where: { sectionId: section6APast.id } });
    const secBSubjects = await prisma.sectionSubject.findMany({ where: { sectionId: section6BPast.id } });
    assert.equal(secASubjects.length, 5);
    assert.equal(secBSubjects.length, 0, "Section B must remain completely unaffected");

    // TEST 3: Create Student Ahmed in past year Section A, then promoted to current year Section B
    const student = await prisma.student.create({
      data: {
        organizationId: org.id,
        permanentId: `STD-${stamp}`,
        firstName: "Ahmed",
        fatherName: "Mohamed",
        grandfatherName: "Ali",
        gender: "MALE",
        dateOfBirth: new Date("2012-05-10"),
        status: "ACTIVE",
      },
    });

    const pastEnrollment = await prisma.enrollment.create({
      data: {
        studentId: student.id,
        schoolId: school.id,
        academicYearId: pastYear.id,
        classGroupId: class6Past.id,
        sectionId: section6APast.id,
        studentNumber: `SN-PAST-${stamp}`,
        rollNumber: 105,
        status: "PROMOTED",
      },
    });

    const currentEnrollment = await prisma.enrollment.create({
      data: {
        studentId: student.id,
        schoolId: school.id,
        academicYearId: currentYear.id,
        classGroupId: class7Current.id,
        sectionId: section7BCurrent.id,
        studentNumber: `SN-CURR-${stamp}`,
        rollNumber: 82,
        status: "ACTIVE",
      },
    });

    // TEST 4: Create Term 1 Exam with 5 subjects for Section A
    const examRes = await apiCall("/api/v1/exams", {
      method: "POST",
      body: {
        academicYearId: pastYear.id,
        term: "TERM_1",
        generalMax: 100,
        passMark: 50,
        startDate: "2025-11-01",
        endDate: "2025-11-15",
        sectionIds: [section6APast.id],
        subjects: [
          { classGroupId: class6Past.id, subjectId: eng.id },
          { classGroupId: class6Past.id, subjectId: math.id },
          { classGroupId: class6Past.id, subjectId: sci.id },
          { classGroupId: class6Past.id, subjectId: som.id },
          { classGroupId: class6Past.id, subjectId: ara.id },
        ],
      },
      cookie: adminCookie,
    });
    assert.equal(examRes.status, 201);
    const examId = examRes.json.id;

    // Enter marks for the 5 subjects: 70, 80, 60, 75, 65 (Total: 350 / 500 = 70%)
    const examSubjects = await prisma.examSubject.findMany({ where: { examId } });
    const markMap: Record<string, number> = {
      [eng.id]: 70,
      [math.id]: 80,
      [sci.id]: 60,
      [som.id]: 75,
      [ara.id]: 65,
    };

    for (const es of examSubjects) {
      await prisma.subjectResult.create({
        data: {
          enrollmentId: pastEnrollment.id,
          examSubjectId: es.id,
          marks: markMap[es.subjectId],
          state: "PUBLISHED",
          publishedAt: new Date(),
        },
      });
    }

    // Verify initial Term 1 average = 350 / 500 = 70%
    const studentProfileRes1 = await apiCall(`/api/v1/students/${student.id}`, { cookie: adminCookie });
    assert.equal(studentProfileRes1.status, 200);
    const pastEnrData1 = studentProfileRes1.json.enrollments.find((e: any) => e.id === pastEnrollment.id);
    assert.equal(pastEnrData1.examination.term1.obtained, 350);
    assert.equal(pastEnrData1.examination.term1.possible, 500);
    assert.equal(pastEnrData1.examination.term1.average, 70);

    // TEST 5: Admin adds Computer Studies to Section A, and edits Term 1 Exam to add it!
    await apiCall(`/api/v1/sections/${section6APast.id}/subjects`, {
      method: "POST",
      body: { subjectIds: [comp.id] },
      cookie: adminCookie,
    });

    const editExamRes = await apiCall(`/api/v1/exams/${examId}`, {
      method: "PATCH",
      body: {
        generalMax: 100,
        passMark: 50,
        startDate: "2025-11-01",
        endDate: "2025-11-20",
        sectionIds: [section6APast.id],
        subjects: [
          { classGroupId: class6Past.id, subjectId: eng.id },
          { classGroupId: class6Past.id, subjectId: math.id },
          { classGroupId: class6Past.id, subjectId: sci.id },
          { classGroupId: class6Past.id, subjectId: som.id },
          { classGroupId: class6Past.id, subjectId: ara.id },
          { classGroupId: class6Past.id, subjectId: comp.id }, // Newly added 6th subject!
        ],
      },
      cookie: adminCookie,
    });
    assert.equal(editExamRes.status, 200);

    // Verify existing published marks remained intact!
    const existingEngResult = await prisma.subjectResult.findFirst({
      where: { enrollmentId: pastEnrollment.id, examSubject: { subjectId: eng.id } },
    });
    assert.equal(existingEngResult?.marks, 70, "Existing published marks must not be wiped");

    // Enter and publish marks for Computer Studies: 90
    const compExamSubj = await prisma.examSubject.findFirst({
      where: { examId, subjectId: comp.id },
    });
    assert.ok(compExamSubj);
    assert.equal(compExamSubj.status, "ACTIVE");

    await prisma.subjectResult.create({
      data: {
        enrollmentId: pastEnrollment.id,
        examSubjectId: compExamSubj.id,
        marks: 90,
        state: "PUBLISHED",
        publishedAt: new Date(),
      },
    });

    // TEST 6: Verify Automatic Recalculation of Term 1 Average:
    // Total marks: 350 + 90 = 440 out of 600.
    // Average: 440 / 600 = 73.33%
    const studentProfileRes2 = await apiCall(`/api/v1/students/${student.id}`, { cookie: adminCookie });
    const pastEnrData2 = studentProfileRes2.json.enrollments.find((e: any) => e.id === pastEnrollment.id);
    assert.equal(pastEnrData2.examination.term1.subjectCount, 6);
    assert.equal(pastEnrData2.examination.term1.obtained, 440);
    assert.equal(pastEnrData2.examination.term1.possible, 600);
    assert.equal(pastEnrData2.examination.term1.average, 73.33);

    // TEST 7: Soft-remove Computer Studies from exam
    const removeRes = await apiCall(`/api/v1/exams/${examId}/subjects/${comp.id}/remove`, {
      method: "POST",
      cookie: adminCookie,
    });
    assert.equal(removeRes.status, 200);

    const compDbRecord = await prisma.examSubject.findFirst({ where: { examId, subjectId: comp.id } });
    assert.equal(compDbRecord?.status, "REMOVED");

    // The marks in DB still exist!
    const compResultDb = await prisma.subjectResult.findFirst({ where: { examSubjectId: compExamSubj.id } });
    assert.equal(compResultDb?.marks, 90, "Marks must be preserved in database during soft removal");

    // Average recalculates without the removed subject: back to 5 subjects, 350 / 500 = 70%
    const studentProfileRes3 = await apiCall(`/api/v1/students/${student.id}`, { cookie: adminCookie });
    const pastEnrData3 = studentProfileRes3.json.enrollments.find((e: any) => e.id === pastEnrollment.id);
    assert.equal(pastEnrData3.examination.term1.subjectCount, 5);
    assert.equal(pastEnrData3.examination.term1.obtained, 350);
    assert.equal(pastEnrData3.examination.term1.possible, 500);
    assert.equal(pastEnrData3.examination.term1.average, 70);

    // TEST 8: Restore soft-removed subject
    const restoreRes = await apiCall(`/api/v1/exams/${examId}/subjects/${comp.id}/restore`, {
      method: "POST",
      cookie: adminCookie,
    });
    assert.equal(restoreRes.status, 200);

    const restoredDb = await prisma.examSubject.findFirst({ where: { examId, subjectId: comp.id } });
    assert.equal(restoredDb?.status, "ACTIVE");

    // TEST 9: Historical Student Directory includes PROMOTED student Ahmed
    const histDirRes = await apiCall(`/api/v1/students?academicYearId=${pastYear.id}`, {
      cookie: adminCookie,
    });
    assert.equal(histDirRes.status, 200);
    const ahmedHistRow = histDirRes.json.students.find((s: any) => s.id === student.id);
    assert.ok(ahmedHistRow, "Historical directory must include promoted students");
    assert.equal(ahmedHistRow.rollNumber, 105, "Must display historical roll number");
    assert.equal(ahmedHistRow.section, "A", "Must display historical section");
    assert.equal(ahmedHistRow.level, "Class 6", "Must display historical class");
    assert.equal(ahmedHistRow.enrollmentStatus, "PROMOTED");

    // TEST 10: Student Profile distinction of Current Placement vs Historical Enrollment
    assert.ok(studentProfileRes3.json.currentPlacement);
    assert.equal(studentProfileRes3.json.currentPlacement.level, "Class 7");
    assert.equal(studentProfileRes3.json.currentPlacement.section, "B");
    assert.equal(studentProfileRes3.json.currentPlacement.rollNumber, 82);
    assert.equal(studentProfileRes3.json.currentPlacement.status, "ACTIVE");

    // Historical enrollment is intact
    assert.ok(studentProfileRes3.json.historicalEnrollments.length >= 1);
    const histEnr = studentProfileRes3.json.historicalEnrollments.find((e: any) => e.academicYear.id === pastYear.id);
    assert.equal(histEnr.rollNumber, 105);
    assert.equal(histEnr.level, "Class 6");

    console.log("All Subject Management, Dynamic Recalculation & Historical Directory Tests PASSED!");
  } finally {
    if (server) await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
