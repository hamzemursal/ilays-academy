import assert from "node:assert/strict";
import test from "node:test";
import { prisma } from "./lib/prisma.js";
import { createApp } from "./app.js";
import { signAccessToken } from "./lib/tokens.js";
import { getEmployeeBranchPermissions } from "./lib/employeePermissions.js";

function cookieFor(user: { id: string; role: any; schoolId: string | null }) {
  return `emp_access=${signAccessToken({ sub: user.id, role: user.role, schoolId: user.schoolId })}`;
}

test("Unified EMP Employee Architecture & Multi-Branch Isolation Test Suite", async (t) => {
  const app = createApp();
  const server = app.listen(0);
  const port = (server.address() as any).port;
  const base = `http://localhost:${port}`;
  const cleanup: Array<() => Promise<void>> = [];

  try {
    const superAdmin = await prisma.user.findFirst({ where: { role: "SUPER_ADMIN", status: "ACTIVE" } });
    assert.ok(superAdmin, "Active SUPER_ADMIN required");
    const superCookie = cookieFor({ id: superAdmin.id, role: "SUPER_ADMIN", schoolId: null });

    const branches = await prisma.school.findMany({ where: { isActive: true }, take: 2 });
    assert.ok(branches.length >= 2, "At least 2 active branches required");
    const [branchA, branchB] = branches;

    // Create isolated School Admin for Branch A for cross-branch test
    const ts = Date.now();
    const branchAAdminUser = await prisma.user.create({
      data: {
        email: `brancha.admin.${ts}@ilays.test`,
        role: "SCHOOL_ADMIN",
        status: "ACTIVE",
        firstName: "BranchA",
        lastName: "Admin",
        schoolId: branchA.id,
      },
    });
    const branchACookie = cookieFor({ id: branchAAdminUser.id, role: "SCHOOL_ADMIN", schoolId: branchA.id });
    cleanup.push(async () => {
      await prisma.user.delete({ where: { id: branchAAdminUser.id } }).catch(() => {});
    });

    let departments: any[] = [];
    let createdEmpId = "";
    let createdEmpCode = "";
    let assignmentA1Id = "";
    let assignmentBId = "";

    await t.test("1. Returns exactly 4 approved departments and 12 approved job positions", async () => {
      const res = await fetch(`${base}/api/v1/employee-departments`, {
        headers: { Cookie: superCookie },
      });
      assert.equal(res.status, 200);
      departments = await res.json();
      assert.equal(departments.length, 4);
      const totalPositions = departments.reduce((sum: number, d: any) => sum + d.positions.length, 0);
      assert.equal(totalPositions, 12);
      const deptNames = departments.map((d: any) => d.name).sort();
      assert.deepEqual(deptNames, [
        "Accounting & Finance",
        "Attendance & Administration",
        "Cleaning & Maintenance",
        "Security",
      ]);
    });

    await t.test("2. Registers Employee with one permanent EMP-XXXXX ID and no initial branch", async () => {
      const res = await fetch(`${base}/api/v1/employees`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: superCookie },
        body: JSON.stringify({
          firstName: "Ahmed",
          lastName: `Unified_${ts}`,
          phone: `+25261${String(ts).slice(-6)}`,
          email: `ahmed.unified.${ts}@ilays.test`,
        }),
      });
      assert.equal(res.status, 201);
      const data = await res.json();
      createdEmpId = data.id;
      createdEmpCode = data.employeeCode;
      assert.match(createdEmpCode, /^EMP-\d{5}$/);
      assert.equal(data.assignmentsCount, 0);

      cleanup.push(async () => {
        await prisma.auditEvent.deleteMany({ where: { entityId: createdEmpId } }).catch(() => {});
        await prisma.employeeAssignment.deleteMany({ where: { employeeId: createdEmpId } }).catch(() => {});
        await prisma.employee.delete({ where: { id: createdEmpId } }).catch(() => {});
      });
    });

    await t.test("3. Assigns multiple positions in Branch A and another position in Branch B under same EMP ID", async () => {
      const attAdminDept = departments.find((d: any) => d.name === "Attendance & Administration");
      const finDept = departments.find((d: any) => d.name === "Accounting & Finance");
      const attOfficer = attAdminDept.positions.find((p: any) => p.name === "Attendance Officer");
      const receptionist = attAdminDept.positions.find((p: any) => p.name === "Receptionist");
      const feesOfficer = finDept.positions.find((p: any) => p.name === "Fees Collection Officer");

      const resA = await fetch(`${base}/api/v1/branch-assignments`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: superCookie },
        body: JSON.stringify({
          employeeId: createdEmpId,
          schoolId: branchA.id,
          departmentId: attAdminDept.id,
          positionIds: [attOfficer.id, receptionist.id],
        }),
      });
      assert.equal(resA.status, 201);
      const dataA = await resA.json();
      assert.equal(dataA.assignments.length, 2);
      assignmentA1Id = dataA.assignments[0].id;

      const resB = await fetch(`${base}/api/v1/branch-assignments`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: superCookie },
        body: JSON.stringify({
          employeeId: createdEmpId,
          schoolId: branchB.id,
          departmentId: finDept.id,
          jobPositionId: feesOfficer.id,
        }),
      });
      assert.equal(resB.status, 201);
      const dataB = await resB.json();
      assignmentBId = dataB.id;
      assert.equal(dataB.originalEmployeeCode, createdEmpCode);
    });

    await t.test("4. Enforces School Admin branch isolation on profile & cross-branch assignment revocation", async () => {
      const profRes = await fetch(`${base}/api/v1/employees/${createdEmpId}/profile`, {
        headers: { Cookie: branchACookie },
      });
      assert.equal(profRes.status, 200);
      const prof = await profRes.json();
      // Branch A admin sees only Branch A assignments, never Branch B
      assert.ok(prof.currentAssignments.every((a: any) => a.schoolId === branchA.id));
      assert.equal(prof.currentAssignments.length, 2);

      // Branch A admin cannot end Branch B's assignment
      const forbidRes = await fetch(`${base}/api/v1/branch-assignments/${assignmentBId}`, {
        method: "DELETE",
        headers: { Cookie: branchACookie },
      });
      assert.equal(forbidRes.status, 403);
    });

    await t.test("5. Job-based permissions isolate Fees Collection Officer vs Cleaner vs Attendance", async () => {
      const permsA = await getEmployeeBranchPermissions(createdEmpId, branchA.id);
      assert.ok(permsA.includes("attendance:write"));
      assert.ok(permsA.includes("visitors:write"));
      assert.ok(!permsA.includes("fees:collect"));

      const permsB = await getEmployeeBranchPermissions(createdEmpId, branchB.id);
      assert.ok(permsB.includes("fees:collect"));
      assert.ok(!permsB.includes("accounting:write"));
      assert.ok(!permsB.includes("attendance:write"));
    });

    await t.test("6. Ending one assignment keeps other branch active; deactivation & reactivation preserve EMP ID", async () => {
      // End only assignmentA1Id
      const endRes = await fetch(`${base}/api/v1/branch-assignments/${assignmentA1Id}`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json", Cookie: superCookie },
        body: JSON.stringify({ reason: "Completed temporary rotation" }),
      });
      assert.equal(endRes.status, 200);

      // Branch B assignment remains active
      const permsBStillActive = await getEmployeeBranchPermissions(createdEmpId, branchB.id);
      assert.ok(permsBStillActive.includes("fees:collect"));

      // Deactivate entire employee
      const deactRes = await fetch(`${base}/api/v1/employees/${createdEmpId}/deactivate`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: superCookie },
        body: JSON.stringify({ reason: "Contract paused" }),
      });
      assert.equal(deactRes.status, 200);

      const permsAfterDeact = await getEmployeeBranchPermissions(createdEmpId, branchB.id);
      assert.deepEqual(permsAfterDeact, []);

      // Reactivate preserves original EMP-XXXXX ID
      const reactRes = await fetch(`${base}/api/v1/employees/${createdEmpId}/reactivate`, {
        method: "POST",
        headers: { Cookie: superCookie },
      });
      assert.equal(reactRes.status, 200);
      const reactData = await reactRes.json();
      assert.equal(reactData.employeeCode, createdEmpCode);
      assert.equal(reactData.status, "ACTIVE");

      // Audit events recorded
      const audits = await prisma.auditEvent.findMany({ where: { entityId: createdEmpId } });
      assert.ok(audits.some((a) => a.action === "EMPLOYEE_CREATE"));
      assert.ok(audits.some((a) => a.action === "EMPLOYEE_DEACTIVATE"));
      assert.ok(audits.some((a) => a.action === "EMPLOYEE_REACTIVATE"));
    });
  } finally {
    for (const fn of cleanup.reverse()) {
      await fn();
    }
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
