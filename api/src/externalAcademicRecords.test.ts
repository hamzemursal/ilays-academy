import assert from "node:assert/strict";
import test from "node:test";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { prisma } from "./lib/prisma.js";
import { signAccessToken } from "./lib/tokens.js";
import { createApp } from "./app.js";

test("External Academic Records — Previous School Term 1 isolation, auditability, Excel import, and Student Portal separation", async () => {
  let server: Server | null = null;
  let adminA: any = null;
  let adminB: any = null;
  let teacherA: any = null;
  let studentUserA: any = null;
  let studentA: any = null;
  let studentPeer: any = null;
  let enrollmentA: any = null;
  let enrollmentPeer: any = null;
  let schoolB: any = null;
  let createdSchoolB = false;

  try {
    const app = createApp();
    await new Promise<void>((resolve) => {
      server = app.listen(0, () => resolve());
    });
    const { port } = server!.address() as AddressInfo;
    const base = `http://localhost:${port}`;

    async function apiCall(path: string, options: { method?: string; body?: unknown; cookie?: string } = {}) {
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
        // ignore non-json
      }
      return { status: res.status, text, json };
    }

    // Locate an active school with an active enrollment & section
    const activeEnrollment = await prisma.enrollment.findFirst({
      where: { status: "ACTIVE", school: { isActive: true } },
      include: { school: true, academicYear: true, section: { include: { classGroup: true } } },
    });
    assert.ok(activeEnrollment, "An active enrollment in an active school is required for testing.");

    const schoolA = activeEnrollment.school;
    const stamp = Date.now().toString().slice(-8);

    schoolB = await prisma.school.findFirst({
      where: { isActive: true, id: { not: schoolA.id } },
    });
    if (!schoolB) {
      schoolB = await prisma.school.create({
        data: {
          name: `Iso School B ${stamp}`,
          code: `ISB${stamp.slice(-3)}`,
          type: "PRIMARY_AND_SECONDARY",
          organizationId: schoolA.organizationId,
          isActive: true,
        },
      });
      createdSchoolB = true;
    }

    adminA = await prisma.user.create({
      data: {
        email: `ext-admin-a-${stamp}@example.com`,
        firstName: "Admin",
        lastName: `A ${stamp}`,
        role: "SCHOOL_ADMIN",
        schoolId: schoolA.id,
        status: "ACTIVE",
        passwordHash: "test-hash",
        isDemo: true,
      },
    });
    adminB = await prisma.user.create({
      data: {
        email: `ext-admin-b-${stamp}@example.com`,
        firstName: "Admin",
        lastName: `B ${stamp}`,
        role: "SCHOOL_ADMIN",
        schoolId: schoolB.id,
        status: "ACTIVE",
        passwordHash: "test-hash",
        isDemo: true,
      },
    });
    teacherA = await prisma.user.create({
      data: {
        email: `ext-teacher-a-${stamp}@example.com`,
        firstName: "Teacher",
        lastName: `A ${stamp}`,
        role: "TEACHER",
        schoolId: schoolA.id,
        status: "ACTIVE",
        passwordHash: "test-hash",
        isDemo: true,
      },
    });

    const cookieAdminA = `emp_access=${signAccessToken({
      sub: adminA.id,
      role: "SCHOOL_ADMIN",
      schoolId: schoolA.id,
    })}`;
    const cookieAdminB = `emp_access=${signAccessToken({
      sub: adminB.id,
      role: "SCHOOL_ADMIN",
      schoolId: schoolB.id,
    })}`;
    const cookieTeacherA = `emp_access=${signAccessToken({
      sub: teacherA.id,
      role: "TEACHER",
      schoolId: schoolA.id,
    })}`;

    // Snapshot global Subject, SectionSubject, ExamSubject, and SubjectResult counts before any external operations
    const [
      beforeGlobalSubjects,
      beforeSectionSubjects,
      beforeExamSubjects,
      beforeSubjectResults,
    ] = await Promise.all([
      prisma.subject.count({ where: { schoolId: schoolA.id } }),
      prisma.sectionSubject.count({ where: { sectionId: activeEnrollment.sectionId } }),
      prisma.examSubject.count(),
      prisma.subjectResult.count(),
    ]);

    // Create transferred student A and peer student in the same section
    studentUserA = await prisma.user.create({
      data: {
        email: `ext-student-a-${stamp}@example.com`,
        firstName: "Amina",
        lastName: "Hassan",
        role: "STUDENT",
        schoolId: schoolA.id,
        personKey: `EXT-A-${stamp}`,
        status: "ACTIVE",
        passwordHash: "test-hash",
        isDemo: true,
      },
    });
    studentA = await prisma.student.create({
      data: {
        organizationId: schoolA.organizationId,
        permanentId: `EXT-A-${stamp}`,
        firstName: "Amina",
        fatherName: "Hassan",
        grandfatherName: "Ali",
        gender: "FEMALE",
        dateOfBirth: new Date("2012-03-15"),
        previousSchoolName: "Al-Noor External Academy",
        previousClass: "Class 5",
        leavingYear: "2025",
        status: "ACTIVE",
        isDemo: true,
      },
    });
    const cookieStudentA = `emp_access=${signAccessToken({
      sub: studentUserA.id,
      role: "STUDENT",
      schoolId: schoolA.id,
    })}`;
    enrollmentA = await prisma.enrollment.create({
      data: {
        studentId: studentA.id,
        schoolId: schoolA.id,
        academicYearId: activeEnrollment.academicYearId,
        classGroupId: activeEnrollment.classGroupId,
        sectionId: activeEnrollment.sectionId,
        studentNumber: `EXT-SN-A-${stamp}`,
        rollNumber: 991,
        status: "ACTIVE",
      },
    });

    studentPeer = await prisma.student.create({
      data: {
        organizationId: schoolA.organizationId,
        permanentId: `EXT-PEER-${stamp}`,
        firstName: "Yusuf",
        fatherName: "Omar",
        grandfatherName: "Farah",
        gender: "MALE",
        dateOfBirth: new Date("2012-06-10"),
        status: "ACTIVE",
        isDemo: true,
      },
    });
    enrollmentPeer = await prisma.enrollment.create({
      data: {
        studentId: studentPeer.id,
        schoolId: schoolA.id,
        academicYearId: activeEnrollment.academicYearId,
        classGroupId: activeEnrollment.classGroupId,
        sectionId: activeEnrollment.sectionId,
        studentNumber: `EXT-SN-P-${stamp}`,
        rollNumber: 992,
        status: "ACTIVE",
      },
    });

    // 1 & 2. Create student-specific external Term 1 subject & mark via Manual Entry
    const uniqueExtSubject = `Somali Ext ${stamp}`;
    const createRes = await apiCall(`/api/v1/students/${studentA.id}/external-marks`, {
      method: "POST",
      cookie: cookieAdminA,
      body: {
        originSchool: "Al-Noor External Academy",
        subject: uniqueExtSubject,
        marksObtained: 75,
        maxMarks: 100,
        term: "TERM_1",
        gradeOrClass: "Class 5",
        examYear: activeEnrollment.academicYear.name,
        isVerified: true,
        notes: "Official Term 1 transfer transcript",
      },
    });
    assert.equal(createRes.status, 201, `Expected 201 creating external mark, got ${createRes.status}: ${createRes.text}`);
    const createdMarkId = createRes.json.id as string;
    assert.equal(createRes.json.subject, uniqueExtSubject);
    assert.equal(createRes.json.marksObtained, 75);
    assert.equal(createRes.json.originalMarks, 75);
    assert.equal(createRes.json.term, "TERM_1");

    // 3, 4, 5. Verify strict isolation: global Subject, SectionSubject, ExamSubject, SubjectResult unchanged
    const [
      afterGlobalSubjects,
      afterSectionSubjects,
      afterExamSubjects,
      afterSubjectResults,
      matchingGlobalSubject,
    ] = await Promise.all([
      prisma.subject.count({ where: { schoolId: schoolA.id } }),
      prisma.sectionSubject.count({ where: { sectionId: activeEnrollment.sectionId } }),
      prisma.examSubject.count(),
      prisma.subjectResult.count(),
      prisma.subject.findFirst({ where: { schoolId: schoolA.id, name: uniqueExtSubject } }),
    ]);
    assert.equal(afterGlobalSubjects, beforeGlobalSubjects, "Global Subject count must NOT change");
    assert.equal(afterSectionSubjects, beforeSectionSubjects, "SectionSubject count must NOT change");
    assert.equal(afterExamSubjects, beforeExamSubjects, "ExamSubject count must NOT change");
    assert.equal(afterSubjectResults, beforeSubjectResults, "SubjectResult count must NOT change");
    assert.equal(matchingGlobalSubject, null, "External subject must NOT appear in global subjects");

    // 6. Peer student in the exact same section must have 0 external marks
    const peerProfileRes = await apiCall(`/api/v1/students/${studentPeer.id}`, { cookie: cookieAdminA });
    assert.equal(peerProfileRes.status, 200);
    assert.equal(peerProfileRes.json.externalExamRecords.length, 0, "Peer student must NOT receive external records");

    // 7. Student Portal displays Previous School Academic Records separated from Current School Academic Records
    const portalRes = await apiCall("/api/v1/student/results", { cookie: cookieStudentA });
    assert.equal(portalRes.status, 200, `Expected 200 from student portal, got ${portalRes.status}: ${portalRes.text}`);
    assert.ok(Array.isArray(portalRes.json.externalAcademicRecords), "externalAcademicRecords array must be present");
    assert.equal(portalRes.json.externalAcademicRecords.length, 1);
    assert.equal(portalRes.json.externalAcademicRecords[0].subject, uniqueExtSubject);
    assert.equal(portalRes.json.externalAcademicRecords[0].marksObtained, 75);
    assert.equal(portalRes.json.externalAcademicRecords[0].originSchool, "Al-Noor External Academy");
    // Ensure current school terms do NOT contain the external subject
    const allCurrentTermSubjects = (portalRes.json.terms ?? []).flatMap((t: any) =>
      (t.subjects ?? []).map((s: any) => s.subject)
    );
    assert.equal(allCurrentTermSubjects.includes(uniqueExtSubject), false, "External subject must stay separated from current school terms");

    // 8. Authorization: Teacher & Cross-School Admin B cannot create/edit School A's external records
    const teacherAttempt = await apiCall(`/api/v1/students/${studentA.id}/external-marks`, {
      method: "POST",
      cookie: cookieTeacherA,
      body: { originSchool: "Hack School", subject: "Unauthorized", marksObtained: 90, maxMarks: 100 },
    });
    assert.equal(teacherAttempt.status, 403, "Teacher must be rejected from creating external marks");

    const crossSchoolAttempt = await apiCall(`/api/v1/students/${studentA.id}/external-marks`, {
      method: "POST",
      cookie: cookieAdminB,
      body: { originSchool: "Hack School", subject: "CrossSchool", marksObtained: 90, maxMarks: 100 },
    });
    assert.equal(crossSchoolAttempt.status, 403, "Cross-school admin must be rejected from School A student");

    const crossSchoolEdit = await apiCall(`/api/v1/students/${studentA.id}/external-marks/${createdMarkId}`, {
      method: "PATCH",
      cookie: cookieAdminB,
      body: { marksObtained: 99, maxMarks: 100, reason: "Cross school attempt" },
    });
    assert.equal(crossSchoolEdit.status, 403, "Cross-school admin must be rejected from editing School A external mark");

    // Cross-student markId manipulation must be rejected
    const crossStudentEdit = await apiCall(`/api/v1/students/${studentPeer.id}/external-marks/${createdMarkId}`, {
      method: "PATCH",
      cookie: cookieAdminA,
      body: { marksObtained: 99, maxMarks: 100, reason: "Cross student attempt" },
    });
    assert.equal(crossStudentEdit.status, 404, "Editing studentA's markId under studentPeer's URL must fail");

    // 9. Editing external mark preserves originalMarks, creates ExternalExamRevision + AuditEvent
    const missingReasonEdit = await apiCall(`/api/v1/students/${studentA.id}/external-marks/${createdMarkId}`, {
      method: "PATCH",
      cookie: cookieAdminA,
      body: { marksObtained: 78, maxMarks: 100, reason: "" },
    });
    assert.equal(missingReasonEdit.status, 400, "Editing without a reason must fail validation");

    const validEdit = await apiCall(`/api/v1/students/${studentA.id}/external-marks/${createdMarkId}`, {
      method: "PATCH",
      cookie: cookieAdminA,
      body: { marksObtained: 78, maxMarks: 100, reason: "Rechecked stamped transcript" },
    });
    assert.equal(validEdit.status, 200, `Expected 200 editing external mark, got ${validEdit.status}: ${validEdit.text}`);
    assert.equal(validEdit.json.marksObtained, 78);
    assert.equal(validEdit.json.originalMarks, 75, "originalMarks must remain 75");
    assert.equal(validEdit.json.revisions.length, 1);
    assert.equal(validEdit.json.revisions[0].previousMarks, 75);
    assert.equal(validEdit.json.revisions[0].newMarks, 78);
    assert.equal(validEdit.json.revisions[0].reason, "Rechecked stamped transcript");

    const auditEvent = await prisma.auditEvent.findFirst({
      where: { action: "EXTERNAL_EXAM_MARK_EDITED", entityId: createdMarkId },
    });
    assert.ok(auditEvent, "AuditEvent EXTERNAL_EXAM_MARK_EDITED must be recorded");

    // 10 & 11. Excel import creates student-specific records & blocks duplicate imports
    const dupImportRes = await apiCall(`/api/v1/students/${studentA.id}/external-marks/import`, {
      method: "POST",
      cookie: cookieAdminA,
      body: {
        originSchool: "Al-Noor External Academy",
        term: "TERM_1",
        rows: [
          { subject: uniqueExtSubject, marksObtained: 80, maxMarks: 100 },
          { subject: `Mathematics Ext ${stamp}`, marksObtained: 82, maxMarks: 100 },
        ],
      },
    });
    assert.equal(dupImportRes.status, 409, "Excel import containing an already-existing subject must be rejected");

    const validImportRes = await apiCall(`/api/v1/students/${studentA.id}/external-marks/import`, {
      method: "POST",
      cookie: cookieAdminA,
      body: {
        originSchool: "Al-Noor External Academy",
        term: "TERM_1",
        gradeOrClass: "Class 5",
        examYear: activeEnrollment.academicYear.name,
        rows: [
          { subject: `Mathematics Ext ${stamp}`, marksObtained: 80, maxMarks: 100 },
          { subject: `English Ext ${stamp}`, marksObtained: 65, maxMarks: 100 },
        ],
      },
    });
    assert.equal(validImportRes.status, 201, `Expected 201 from Excel import, got ${validImportRes.status}: ${validImportRes.text}`);
    assert.equal(validImportRes.json.importedCount, 2);

    // Final non-regression check on global/section tables after Excel import
    const [finalGlobalSubjects, finalSectionSubjects, finalExamSubjects] = await Promise.all([
      prisma.subject.count({ where: { schoolId: schoolA.id } }),
      prisma.sectionSubject.count({ where: { sectionId: activeEnrollment.sectionId } }),
      prisma.examSubject.count(),
    ]);
    assert.equal(finalGlobalSubjects, beforeGlobalSubjects);
    assert.equal(finalSectionSubjects, beforeSectionSubjects);
    assert.equal(finalExamSubjects, beforeExamSubjects);
  } finally {
    if (server) {
      await new Promise<void>((resolve) => server!.close(() => resolve()));
    }
    if (studentA) {
      await prisma.externalExamRecord.deleteMany({ where: { studentId: studentA.id } }).catch(() => {});
    }
    if (enrollmentA) {
      await prisma.enrollment.delete({ where: { id: enrollmentA.id } }).catch(() => {});
    }
    if (enrollmentPeer) {
      await prisma.enrollment.delete({ where: { id: enrollmentPeer.id } }).catch(() => {});
    }
    if (studentA) {
      await prisma.student.delete({ where: { id: studentA.id } }).catch(() => {});
    }
    if (studentPeer) {
      await prisma.student.delete({ where: { id: studentPeer.id } }).catch(() => {});
    }
    for (const u of [adminA, adminB, teacherA, studentUserA]) {
      if (u) {
        await prisma.auditEvent.deleteMany({ where: { actorUserId: u.id } }).catch(() => {});
        await prisma.user.delete({ where: { id: u.id } }).catch(() => {});
      }
    }
    if (createdSchoolB && schoolB) {
      await prisma.school.delete({ where: { id: schoolB.id } }).catch(() => {});
    }
    await prisma.$disconnect();
  }
});
