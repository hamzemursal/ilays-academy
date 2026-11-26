import assert from "node:assert/strict";
import test from "node:test";
import { prisma } from "./lib/prisma.js";
import { createApp } from "./app.js";
import { signAccessToken } from "./lib/tokens.js";

function cookieFor(user: { id: string; role: any; schoolId: string | null }) {
  return `emp_access=${signAccessToken({ sub: user.id, role: user.role, schoolId: user.schoolId })}`;
}

test("Fine-Grained Module Access Enforcement Test Suite", async (t) => {
  const app = createApp();
  const server = app.listen(0);
  const port = (server.address() as any).port;
  const base = `http://localhost:${port}`;

  const cleanupTasks: Array<() => Promise<void>> = [];

  try {
    // 1. Super Admin
    const superAdmin = await prisma.user.findFirst({
      where: { role: "SUPER_ADMIN", status: "ACTIVE" },
    });
    assert.ok(superAdmin, "Super Admin required");
    const superCookie = cookieFor({ id: superAdmin.id, role: "SUPER_ADMIN", schoolId: null });

    // 2. Retrieve Branches with classes
    const branches = await prisma.school.findMany({
      where: { isActive: true },
      include: {
        academicYears: {
          where: { isCurrent: true },
          include: {
            classes: {
              include: { sections: true },
            },
          },
        },
      },
      take: 2,
    });
    assert.ok(branches.length >= 2, "At least 2 branches required");
    const branchA = branches[0];
    const branchB = branches[1];

    const currentYearA = branchA.academicYears[0];
    assert.ok(currentYearA && currentYearA.classes.length >= 2, "Branch A must have at least 2 classes in current year");
    const classA1 = currentYearA.classes[0];
    const classA2 = currentYearA.classes[1];
    const sectionA1 = classA1.sections[0];
    const sectionA2 = classA2.sections[0];
    assert.ok(sectionA1 && sectionA2, "Sections required for classes");

    // 3. Create a test employee with user account and StaffMember
    const timestamp = Date.now();
    const testUser = await prisma.user.create({
      data: {
        email: `finegrained.${timestamp}@ilays.test`,
        role: "STAFF",
        status: "ACTIVE",
        firstName: "FineGrained",
        lastName: `Staff_${timestamp}`,
        schoolId: branchA.id,
      },
    });
    const testEmployee = await prisma.employee.create({
      data: {
        employeeCode: `EMP-${String(timestamp).slice(-5)}`,
        organizationId: branchA.organizationId,
        firstName: "FineGrained",
        lastName: `Staff_${timestamp}`,
        phone: `+25261${String(timestamp).slice(-6)}`,
        email: testUser.email,
        status: "ACTIVE",
      },
    });
    const testStaff = await prisma.staffMember.create({
      data: {
        organizationId: branchA.organizationId,
        schoolId: branchA.id,
        userId: testUser.id,
        employeeId: testEmployee.id,
        publicId: `STF-${String(timestamp).slice(-5)}`,
        firstName: "FineGrained",
        lastName: `Staff_${timestamp}`,
        phone: testEmployee.phone,
        isActive: true,
      },
    });

    cleanupTasks.push(async () => {
      await prisma.employeeAssignment.deleteMany({ where: { employeeId: testEmployee.id } });
      await prisma.staffMember.delete({ where: { id: testStaff.id } }).catch(() => {});
      await prisma.employee.delete({ where: { id: testEmployee.id } }).catch(() => {});
      await prisma.user.delete({ where: { id: testUser.id } }).catch(() => {});
    });

    const staffCookie = cookieFor({ id: testUser.id, role: "STAFF", schoolId: branchA.id });

    // ------------------------------------------------------------------------
    // TEST A1: Unauthorized employee cannot access attendance
    // ------------------------------------------------------------------------
    await t.test("A1. Employee without active ATTENDANCE assignment is rejected from attendance", async () => {
      const res = await fetch(`${base}/api/v1/attendance-sheet?sectionId=${sectionA1.id}&date=2026-11-20&session=MORNING`, {
        headers: { Cookie: staffCookie },
      });
      assert.equal(res.status, 403, "Should be refused with 403 Forbidden");
    });

    // ------------------------------------------------------------------------
    // TEST A2: Scope-restricted assignment (allClasses = false)
    // ------------------------------------------------------------------------
    let assignmentId = "";
    await t.test("A2. Employee with scoped assignment (only classA1) can access classA1 but is rejected from classA2", async () => {
      // Assign ONLY classA1 to employee
      const asgnRes = await fetch(`${base}/api/v1/branch-assignments`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: superCookie },
        body: JSON.stringify({
          employeeId: testEmployee.id,
          schoolId: branchA.id,
          responsibility: "ATTENDANCE",
          allClasses: false,
          assignedClassIds: [classA1.id],
        }),
      });
      assert.equal(asgnRes.status, 201);
      const asgnData = await asgnRes.json();
      assignmentId = asgnData.id;

      // Access classA1 (sectionA1) -> SUCCESS (200)
      const allowedRes = await fetch(`${base}/api/v1/attendance-sheet?sectionId=${sectionA1.id}&date=2026-11-20&session=MORNING`, {
        headers: { Cookie: staffCookie },
      });
      assert.equal(allowedRes.status, 200, "Should be allowed access to assigned class A1");

      // Access classA2 (sectionA2) -> REJECTED (403)
      const deniedRes = await fetch(`${base}/api/v1/attendance-sheet?sectionId=${sectionA2.id}&date=2026-11-20&session=MORNING`, {
        headers: { Cookie: staffCookie },
      });
      assert.equal(deniedRes.status, 403, "Should be denied access to unassigned class A2");

      // Verify options endpoint returns ONLY classA1
      const optionsRes = await fetch(`${base}/api/v1/attendance/options`, {
        headers: { Cookie: staffCookie },
      });
      assert.equal(optionsRes.status, 200);
      const optionsData = await optionsRes.json();
      const schoolClasses = optionsData.schools[0].classes;
      assert.equal(schoolClasses.length, 1, "Should filter attendance options to only 1 allowed class");
      assert.equal(schoolClasses[0].id, classA1.id);
    });

    // ------------------------------------------------------------------------
    // TEST A3: Revocation immediately denies access
    // ------------------------------------------------------------------------
    await t.test("A3. Immediate access revocation when assignment is revoked", async () => {
      const revokeRes = await fetch(`${base}/api/v1/branch-assignments/${assignmentId}`, {
        method: "DELETE",
        headers: { Cookie: superCookie },
      });
      assert.equal(revokeRes.status, 200);

      // Attempting to access classA1 now -> REJECTED (403)
      const res = await fetch(`${base}/api/v1/attendance-sheet?sectionId=${sectionA1.id}&date=2026-11-20&session=MORNING`, {
        headers: { Cookie: staffCookie },
      });
      assert.equal(res.status, 403, "Revoked assignment must immediately stop granting access");
    });

    // ------------------------------------------------------------------------
    // TEST A4: Cross-Branch Rejection
    // ------------------------------------------------------------------------
    await t.test("A4. Cross-Branch access rejection", async () => {
      // Assign ATTENDANCE in Branch B
      const asgnB = await fetch(`${base}/api/v1/branch-assignments`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: superCookie },
        body: JSON.stringify({
          employeeId: testEmployee.id,
          schoolId: branchB.id,
          responsibility: "ATTENDANCE",
          allClasses: true,
        }),
      });
      assert.equal(asgnB.status, 201);

      // Employee attempts to access section in Branch A with Branch B assignment -> REJECTED (403)
      const res = await fetch(`${base}/api/v1/attendance-sheet?sectionId=${sectionA1.id}&date=2026-11-20&session=MORNING`, {
        headers: { Cookie: staffCookie },
      });
      assert.equal(res.status, 403, "Branch B assignment must not authorize Branch A attendance");
    });

    // ------------------------------------------------------------------------
    // TEST B & C: Finance and Accounting Authorization
    // ------------------------------------------------------------------------
    await t.test("B1. Employee without active FINANCE assignment cannot access fees", async () => {
      const res = await fetch(`${base}/api/v1/fees`, {
        headers: { Cookie: staffCookie },
      });
      assert.equal(res.status, 403, "Must reject without active FINANCE assignment");
    });

    await t.test("B2. Employee with active FINANCE assignment can access fees", async () => {
      // Assign FINANCE in Branch A
      const asgnFin = await fetch(`${base}/api/v1/branch-assignments`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: superCookie },
        body: JSON.stringify({
          employeeId: testEmployee.id,
          schoolId: branchA.id,
          responsibility: "FINANCE",
          allClasses: true,
        }),
      });
      assert.equal(asgnFin.status, 201);

      const res = await fetch(`${base}/api/v1/fees`, {
        headers: { Cookie: staffCookie },
      });
      assert.equal(res.status, 200, "Should allow fees access with active FINANCE assignment");
    });

  } finally {
    for (const cleanup of cleanupTasks) {
      await cleanup().catch(() => {});
    }
    server.close();
  }
});
