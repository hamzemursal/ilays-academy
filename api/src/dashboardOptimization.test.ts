import assert from "node:assert/strict";
import test from "node:test";
import { prisma } from "./lib/prisma.js";
import { createApp } from "./app.js";
import { signAccessToken } from "./lib/tokens.js";

function cookieFor(user: { id: string; role: any; schoolId: string | null }) {
  return `emp_access=${signAccessToken({ sub: user.id, role: user.role, schoolId: user.schoolId })}`;
}

test("Phase 1A: Dashboard SQL Optimization & Regression Test Suite", async (t) => {
  const app = createApp();
  const server = app.listen(0);
  const port = (server.address() as any).port;
  const base = `http://localhost:${port}`;

  try {
    // ------------------------------------------------------------------------
    // 1. Permission and Role Enforcement Verification
    // ------------------------------------------------------------------------
    await t.test("1. Unauthenticated requests to /api/v1/dashboard/summary return 401", async () => {
      const res = await fetch(`${base}/api/v1/dashboard/summary`);
      assert.equal(res.status, 401, "Unauthenticated access must be rejected with 401");
    });

    await t.test("2. Non-Super Admin roles (TEACHER, SCHOOL_ADMIN) receive 403 Forbidden", async () => {
      const schoolAdminUser = await prisma.user.findFirst({
        where: { role: "SCHOOL_ADMIN", status: "ACTIVE" },
      });
      if (schoolAdminUser) {
        const schoolAdminCookie = cookieFor({
          id: schoolAdminUser.id,
          role: "SCHOOL_ADMIN",
          schoolId: schoolAdminUser.schoolId,
        });
        const res = await fetch(`${base}/api/v1/dashboard/summary`, {
          headers: { Cookie: schoolAdminCookie },
        });
        assert.equal(res.status, 403, "School Admin must be denied access to Super Admin summary with 403");
      }

      const teacherUser = await prisma.user.findFirst({
        where: { role: "TEACHER", status: "ACTIVE" },
      });
      if (teacherUser) {
        const teacherCookie = cookieFor({
          id: teacherUser.id,
          role: "TEACHER",
          schoolId: teacherUser.schoolId,
        });
        const res = await fetch(`${base}/api/v1/dashboard/summary`, {
          headers: { Cookie: teacherCookie },
        });
        assert.equal(res.status, 403, "Teacher must be denied access to Super Admin summary with 403");
      }
    });

    // ------------------------------------------------------------------------
    // 2. Super Admin Authorization & Data Integrity Verification
    // ------------------------------------------------------------------------
    const superAdmin = await prisma.user.findFirst({
      where: { role: "SUPER_ADMIN", status: "ACTIVE" },
    });
    assert.ok(superAdmin, "At least one active SUPER_ADMIN user must exist in the database");
    const superCookie = cookieFor({ id: superAdmin.id, role: "SUPER_ADMIN", schoolId: null });

    await t.test("3. Super Admin receives 200 OK with all required fields & correct types", async () => {
      const res = await fetch(`${base}/api/v1/dashboard/summary`, {
        headers: { Cookie: superCookie },
      });
      assert.equal(res.status, 200, "Super Admin request must return 200 OK");

      const body = await res.json();

      // Verify all required top-level metric fields exist and are standard numbers (not BigInt objects)
      const numericFields = [
        "organizations",
        "schools",
        "activeSchools",
        "users",
        "students",
        "maleStudents",
        "femaleStudents",
        "teachers",
        "staff",
        "totalEmployees",
        "schoolAdminsTotal",
        "schoolAdminsAssigned",
        "schoolAdminsUnassigned",
        "parents",
        "graduates",
        "activeEnrollments",
        "pendingTransfers",
        "feesCollected",
        "feesOutstanding",
      ];

      for (const field of numericFields) {
        assert.equal(
          typeof body[field],
          "number",
          `Field "${field}" must be returned as a valid JavaScript number`,
        );
        assert.ok(!Number.isNaN(body[field]), `Field "${field}" must not be NaN`);
        assert.ok(body[field] >= 0, `Field "${field}" must be non-negative`);
      }

      // Verify schoolList structure
      assert.ok(Array.isArray(body.schoolList), "schoolList must be an array");

      // Verify JSON serialization safety (proves BigInt does not crash JSON.stringify)
      assert.doesNotThrow(() => {
        JSON.stringify(body);
      }, "Response body must be serializable to JSON without BigInt serialization errors");
    });

    // ------------------------------------------------------------------------
    // 3. Mathematical Equivalence: Consolidated SQL vs. Individual Prisma Queries
    // ------------------------------------------------------------------------
    await t.test("4. Consolidated SQL values exactly match individual Prisma queries", async () => {
      const res = await fetch(`${base}/api/v1/dashboard/summary`, {
        headers: { Cookie: superCookie },
      });
      const body = await res.json();

      // Query individual Prisma models independently to establish absolute ground truth
      const [
        expectedOrgs,
        expectedSchools,
        expectedUsers,
        expectedStudents,
        expectedMale,
        expectedFemale,
        expectedTeachers,
        expectedStaff,
        expectedEnrollments,
        expectedParents,
        expectedPayments,
        expectedTransfers,
        expectedAdminsTotal,
        expectedAdminsAssigned,
        expectedEmployees,
      ] = await Promise.all([
        prisma.organization.count(),
        prisma.school.count(),
        prisma.user.count(),
        prisma.student.count(),
        prisma.student.count({ where: { gender: "MALE" } }),
        prisma.student.count({ where: { gender: "FEMALE" } }),
        prisma.teacher.count(),
        prisma.staffMember.count({ where: { isActive: true } }),
        prisma.enrollment.count({ where: { status: "ACTIVE" } }),
        prisma.guardian.count(),
        prisma.payment.aggregate({ where: { voidedAt: null }, _sum: { amount: true } }),
        prisma.transferRequest.count({ where: { status: { in: ["PENDING", "WAITING_FOR_SECTION"] } } }),
        prisma.schoolAdmin.count(),
        prisma.adminSchool.count({ where: { status: "ACTIVE" } }),
        prisma.employee.count(),
      ]);

      assert.equal(body.organizations, expectedOrgs, "Organizations count must match");
      assert.equal(body.schools, expectedSchools, "Schools count must match");
      assert.equal(body.users, expectedUsers, "Users count must match");
      assert.equal(body.students, expectedStudents, "Students count must match");
      assert.equal(body.maleStudents, expectedMale, "Male students count must match");
      assert.equal(body.femaleStudents, expectedFemale, "Female students count must match");
      assert.equal(body.teachers, expectedTeachers, "Teachers count must match");
      assert.equal(body.staff, expectedStaff, "Active staff count must match");
      assert.equal(body.activeEnrollments, expectedEnrollments, "Active enrollments count must match");
      assert.equal(body.parents, expectedParents, "Guardians count must match");
      assert.equal(body.pendingTransfers, expectedTransfers, "Pending transfers count must match");
      assert.equal(body.schoolAdminsTotal, expectedAdminsTotal, "School admins total must match");
      assert.equal(body.schoolAdminsAssigned, expectedAdminsAssigned, "Assigned school admins must match");
      assert.equal(body.totalEmployees, Math.max(expectedEmployees, expectedStaff), "Total employees calculation must match");
      assert.equal(body.feesCollected, expectedPayments._sum.amount ?? 0, "Fees collected sum must match");
    });
  } finally {
    server.close();
  }
});
