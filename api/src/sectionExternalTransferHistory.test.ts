import assert from "node:assert/strict";
import test from "node:test";
import type { Server } from "node:http";
import { createApp } from "./app.js";
import { prisma } from "./lib/prisma.js";
import { signAccessToken } from "./lib/tokens.js";

test("Section Students API returns active counts, external transfer details, and separates internal transfers", async () => {
  let server: Server | null = null;
  let adminUser: any = null;
  let org: any = null;
  let school: any = null;
  let academicYear: any = null;
  let classGroup: any = null;
  let section: any = null;
  const studentIds: string[] = [];
  const enrollmentIds: string[] = [];

  try {
    const app = createApp();
    const port = 4217;
    await new Promise<void>((resolve) => {
      server = app.listen(port, () => resolve());
    });

    const stamp = Date.now().toString().slice(-8);

    org = await prisma.organization.create({
      data: {
        name: `ExtTransfer SecHist Org ${stamp}`,
      },
    });

    school = await prisma.school.create({
      data: {
        organizationId: org.id,
        name: `ExtTransfer SecHist School ${stamp}`,
        code: `ESH${stamp.slice(-4)}`,
        type: "PRIMARY_AND_SECONDARY",
        isActive: true,
      },
    });

    adminUser = await prisma.user.create({
      data: {
        email: `admin-ext-sechist-${stamp}@example.com`,
        passwordHash: "not-used",
        firstName: "Test",
        lastName: "Admin",
        role: "SCHOOL_ADMIN",
        schoolId: school.id,
        status: "ACTIVE",
        isDemo: true,
      },
    });

    academicYear = await prisma.academicYear.create({
      data: {
        schoolId: school.id,
        name: `2026-2027-${stamp}`,
        startDate: new Date("2026-08-01T00:00:00Z"),
        endDate: new Date("2027-06-30T00:00:00Z"),
        isCurrent: true,
      },
    });

    classGroup = await prisma.classGroup.create({
      data: {
        schoolId: school.id,
        academicYearId: academicYear.id,
        level: "CLASS_3",
      },
    });

    section = await prisma.section.create({
      data: {
        classGroupId: classGroup.id,
        name: "A",
      },
    });

    // 1. Active student
    const sActive = await prisma.student.create({
      data: {
        organizationId: org.id,
        permanentId: `STU-ACT-${stamp}`,
        firstName: "Amina",
        fatherName: "Hassan",
        grandfatherName: "Ali",
        gender: "FEMALE",
        dateOfBirth: new Date("2014-01-01T00:00:00Z"),
        status: "ACTIVE",
      },
    });
    studentIds.push(sActive.id);

    const eActive = await prisma.enrollment.create({
      data: {
        schoolId: school.id,
        studentId: sActive.id,
        academicYearId: academicYear.id,
        classGroupId: classGroup.id,
        sectionId: section.id,
        rollNumber: 1,
        studentNumber: `SN-ACT-${stamp}`,
        status: "ACTIVE",
      },
    });
    enrollmentIds.push(eActive.id);

    // 2. Externally transferred student (CONFIRMED ExternalTransfer)
    const sExternal = await prisma.student.create({
      data: {
        organizationId: org.id,
        permanentId: `STU-EXT-${stamp}`,
        firstName: "Khadra",
        fatherName: "Omar",
        grandfatherName: "Nur",
        gender: "FEMALE",
        dateOfBirth: new Date("2014-02-01T00:00:00Z"),
        status: "WITHDRAWN",
      },
    });
    studentIds.push(sExternal.id);

    const eExternal = await prisma.enrollment.create({
      data: {
        schoolId: school.id,
        studentId: sExternal.id,
        academicYearId: academicYear.id,
        classGroupId: classGroup.id,
        sectionId: section.id,
        rollNumber: 2,
        studentNumber: `SN-EXT-${stamp}`,
        status: "TRANSFERRED",
      },
    });
    enrollmentIds.push(eExternal.id);

    const confirmedDate = new Date("2026-10-15T10:30:00.000Z");
    await prisma.externalTransfer.create({
      data: {
        schoolId: school.id,
        studentId: sExternal.id,
        enrollmentId: eExternal.id,
        destinationSchoolName: "Al-Nour Academy",
        reason: "Family relocation",
        certificateNumber: `TC-TEST-${stamp}`,
        status: "CONFIRMED",
        initiatedByUserId: adminUser.id,
        confirmedByUserId: adminUser.id,
        confirmedAt: confirmedDate,
      },
    });

    // 3. Internally transferred student (status TRANSFERRED, no ExternalTransfer)
    const sInternal = await prisma.student.create({
      data: {
        organizationId: org.id,
        permanentId: `STU-INT-${stamp}`,
        firstName: "Yusuf",
        fatherName: "Farah",
        grandfatherName: "Abdi",
        gender: "MALE",
        dateOfBirth: new Date("2014-03-01T00:00:00Z"),
        status: "ACTIVE",
      },
    });
    studentIds.push(sInternal.id);

    const eInternal = await prisma.enrollment.create({
      data: {
        schoolId: school.id,
        studentId: sInternal.id,
        academicYearId: academicYear.id,
        classGroupId: classGroup.id,
        sectionId: section.id,
        rollNumber: 3,
        studentNumber: `SN-INT-${stamp}`,
        status: "TRANSFERRED",
      },
    });
    enrollmentIds.push(eInternal.id);

    const token = signAccessToken({
      sub: adminUser.id,
      role: "SCHOOL_ADMIN",
      schoolId: school.id,
    });

    const res = await fetch(`http://localhost:${port}/api/v1/sections/${section.id}`, {
      headers: {
        cookie: `emp_access=${token}`,
      },
    });
    assert.equal(res.status, 200);
    const body = (await res.json()) as Record<string, any>;

    assert.equal(body.totals.students, 1, "totals.students must reflect ACTIVE count only");
    assert.equal(body.totals.activeStudents, 1);
    assert.equal(body.totals.transferredOutStudents, 1);
    assert.equal(body.totals.totalHistorical, 3);

    const activeRow = body.students.find((s: any) => s.id === sActive.id);
    assert.ok(activeRow);
    assert.equal(activeRow.enrollmentStatus, "ACTIVE");
    assert.equal(activeRow.isExternalTransfer, false);
    assert.equal(activeRow.externalTransfer, null);

    const externalRow = body.students.find((s: any) => s.id === sExternal.id);
    assert.ok(externalRow);
    assert.equal(externalRow.enrollmentStatus, "TRANSFERRED");
    assert.equal(externalRow.isExternalTransfer, true);
    assert.equal(externalRow.externalTransfer.destinationSchoolName, "Al-Nour Academy");
    assert.equal(externalRow.externalTransfer.certificateNumber, `TC-TEST-${stamp}`);
    assert.equal(externalRow.externalTransfer.transferDate, confirmedDate.toISOString());

    const internalRow = body.students.find((s: any) => s.id === sInternal.id);
    assert.ok(internalRow);
    assert.equal(internalRow.enrollmentStatus, "TRANSFERRED");
    assert.equal(internalRow.isExternalTransfer, false);
    assert.equal(internalRow.externalTransfer, null);
  } finally {
    if (enrollmentIds.length) {
      await prisma.externalTransfer.deleteMany({ where: { enrollmentId: { in: enrollmentIds } } }).catch(() => {});
      await prisma.enrollment.deleteMany({ where: { id: { in: enrollmentIds } } }).catch(() => {});
    }
    if (studentIds.length) {
      await prisma.student.deleteMany({ where: { id: { in: studentIds } } }).catch(() => {});
    }
    if (section) {
      await prisma.section.delete({ where: { id: section.id } }).catch(() => {});
    }
    if (classGroup) {
      await prisma.classGroup.delete({ where: { id: classGroup.id } }).catch(() => {});
    }
    if (academicYear) {
      await prisma.academicYear.delete({ where: { id: academicYear.id } }).catch(() => {});
    }
    if (adminUser) {
      await prisma.user.delete({ where: { id: adminUser.id } }).catch(() => {});
    }
    if (school) {
      await prisma.school.delete({ where: { id: school.id } }).catch(() => {});
    }
    if (org) {
      await prisma.organization.delete({ where: { id: org.id } }).catch(() => {});
    }
    if (server) {
      await new Promise<void>((resolve) => (server as Server).close(() => resolve())).catch(() => {});
    }
    await prisma.$disconnect().catch(() => {});
  }
});
