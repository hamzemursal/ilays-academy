import assert from "node:assert/strict";
import test from "node:test";
import { prisma } from "./lib/prisma.js";
import { createApp } from "./app.js";
import { signAccessToken } from "./lib/tokens.js";

function cookieFor(user: { id: string; role: any; schoolId: string | null }) {
  return `emp_access=${signAccessToken({ sub: user.id, role: user.role, schoolId: user.schoolId })}`;
}

test("Branch Employee Job Assignment & Permissions Management Test Suite", async (t) => {
  const app = createApp();
  const server = app.listen(0);
  const port = (server.address() as any).port;
  const base = `http://localhost:${port}`;

  const cleanupTasks: Array<() => Promise<void>> = [];

  try {
    // 1. Retrieve Super Admin
    const superAdmin = await prisma.user.findFirst({
      where: { role: "SUPER_ADMIN", status: "ACTIVE" },
    });
    assert.ok(superAdmin, "Super Admin user required in DB");
    const superCookie = cookieFor({ id: superAdmin.id, role: "SUPER_ADMIN", schoolId: null });

    // 2. Retrieve 2 branches
    const branches = await prisma.school.findMany({ take: 2 });
    assert.ok(branches.length >= 2, "At least 2 branches required");
    const branchA = branches[0];
    const branchB = branches[1];

    // 3. Create a test employee
    const timestamp = Date.now();
    const employee = await prisma.employee.create({
      data: {
        organizationId: branchA.organizationId,
        firstName: "Assignment",
        lastName: `Worker_${timestamp}`,
        phone: `+25261${String(timestamp).slice(-6)}`,
        email: `worker.${timestamp}@ilays.test`,
      },
    });
    cleanupTasks.push(async () => {
      await prisma.employeeAssignment.deleteMany({ where: { employeeId: employee.id } });
      await prisma.employee.delete({ where: { id: employee.id } }).catch(() => {});
    });

    let assignmentAId = "";

    await t.test("1. School Admin / Super Admin assigns ATTENDANCE responsibility to Employee", async () => {
      const res = await fetch(`${base}/api/v1/branch-assignments`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Cookie: superCookie,
        },
        body: JSON.stringify({
          employeeId: employee.id,
          schoolId: branchA.id,
          responsibility: "ATTENDANCE",
          allClasses: true,
          assignedClassIds: [],
        }),
      });

      assert.equal(res.status, 201, "Should successfully create assignment");
      const data = await res.json();
      assert.equal(data.responsibility, "ATTENDANCE");
      assert.equal(data.status, "ACTIVE");
      assert.equal(data.schoolId, branchA.id);
      assert.equal(data.employeeId, employee.id);
      assignmentAId = data.id;

      // Verify central audit record for assignment creation
      const audit = await prisma.auditEvent.findFirst({
        where: {
          action: "ASSIGNMENT_CREATE",
          entityType: "EmployeeAssignment",
          entityId: data.id,
        },
      });
      assert.ok(audit, "Audit event must be logged for ASSIGNMENT_CREATE");
      assert.equal(audit.schoolId, branchA.id);
      assert.equal(audit.actorUserId, superAdmin.id);
    });

    await t.test("2. Rejection of duplicate ACTIVE assignment for same responsibility and branch", async () => {
      const res = await fetch(`${base}/api/v1/branch-assignments`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Cookie: superCookie,
        },
        body: JSON.stringify({
          employeeId: employee.id,
          schoolId: branchA.id,
          responsibility: "ATTENDANCE",
          allClasses: true,
        }),
      });

      assert.equal(res.status, 409, "Should reject duplicate active assignment with 409 Conflict");
    });

    await t.test("3. Employee can have multiple different responsibilities across branches", async () => {
      // Assign FINANCE in Branch B
      const res = await fetch(`${base}/api/v1/branch-assignments`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Cookie: superCookie,
        },
        body: JSON.stringify({
          employeeId: employee.id,
          schoolId: branchB.id,
          responsibility: "FINANCE",
          allClasses: true,
        }),
      });

      assert.equal(res.status, 201, "Should allow different responsibility in another branch");
      const data = await res.json();
      assert.equal(data.responsibility, "FINANCE");
      assert.equal(data.schoolId, branchB.id);
    });

    await t.test("4. Revoking an assignment preserves history (sets status: INACTIVE, deactivatedAt)", async () => {
      const res = await fetch(`${base}/api/v1/branch-assignments/${assignmentAId}`, {
        method: "DELETE",
        headers: { Cookie: superCookie },
      });

      assert.equal(res.status, 200);
      const data = await res.json();
      assert.equal(data.assignment.status, "INACTIVE");
      assert.ok(data.assignment.deactivatedAt, "Deactivation timestamp must be preserved");

      // Verify in DB that the historical record still exists
      const found = await prisma.employeeAssignment.findUnique({
        where: { id: assignmentAId },
      });
      assert.ok(found, "Historical assignment must NOT be deleted");
      assert.equal(found.status, "INACTIVE");

      // Verify central audit record for assignment revocation
      const auditRevoke = await prisma.auditEvent.findFirst({
        where: {
          action: "ASSIGNMENT_REVOKE",
          entityType: "EmployeeAssignment",
          entityId: assignmentAId,
        },
      });
      assert.ok(auditRevoke, "Audit event must be logged for ASSIGNMENT_REVOKE");
      assert.equal(auditRevoke.schoolId, branchA.id);
      assert.equal(auditRevoke.actorUserId, superAdmin.id);
    });

    await t.test("5. Can assign the same responsibility again after former one became INACTIVE", async () => {
      // Because previous ATTENDANCE in Branch A is INACTIVE, partial index allows a new ACTIVE one!
      const res = await fetch(`${base}/api/v1/branch-assignments`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Cookie: superCookie,
        },
        body: JSON.stringify({
          employeeId: employee.id,
          schoolId: branchA.id,
          responsibility: "ATTENDANCE",
          allClasses: true,
        }),
      });

      assert.equal(res.status, 201, "Should succeed now that former assignment is INACTIVE");
      const data = await res.json();
      assert.equal(data.status, "ACTIVE");
      assert.notEqual(data.id, assignmentAId, "A new assignment record is created");
    });

    await t.test("6. Permanent employee deletion archives identity and preserves assignment history", async () => {
      const res = await fetch(`${base}/api/v1/superadmin/employees/${employee.id}/permanent`, {
        method: "DELETE",
        headers: {
          "Content-Type": "application/json",
          Cookie: superCookie,
        },
        body: JSON.stringify({ reason: "End of tenure verification test" }),
      });

      assert.equal(res.status, 200);

      // Verify archive was created
      const archive = await prisma.deletedEmployeeArchive.findFirst({
        where: { employeeId: employee.id },
      });
      assert.ok(archive, "Employee must be archived in DeletedEmployeeArchive");
      assert.equal(archive.firstName, employee.firstName);

      // Verify EmployeeAssignment records still exist with null employeeId and originalEmployeeCode intact
      const preservedAssignments = await prisma.employeeAssignment.findMany({
        where: { originalEmployeeCode: employee.id },
      });
      assert.ok(preservedAssignments.length >= 2, "Historical assignments must be kept");
      assert.equal(preservedAssignments[0].employeeId, null, "Foreign key should be set null");
    });

  } finally {
    for (const cleanup of cleanupTasks) {
      await cleanup().catch(() => {});
    }
    server.close();
  }
});
