import assert from "node:assert/strict";
import test from "node:test";
import { prisma } from "./lib/prisma.js";
import { createApp } from "./app.js";
import { signAccessToken } from "./lib/tokens.js";

function cookieFor(user: { id: string; role: any; schoolId: string | null }) {
  return `emp_access=${signAccessToken({ sub: user.id, role: user.role, schoolId: user.schoolId })}`;
}

test("ILAYS EMP — Assignment History, Registration, Editable Positions & Multi-Branch Isolation", async (t) => {
  const app = createApp();
  const server = app.listen(0);
  const port = (server.address() as any).port;
  const base = `http://localhost:${port}`;

  const cleanupTasks: Array<() => Promise<void>> = [];

  try {
    // 1. Setup Actors & Branches
    const superAdmin = await prisma.user.findFirst({
      where: { role: "SUPER_ADMIN", status: "ACTIVE" },
    });
    assert.ok(superAdmin, "Super Admin required");
    const superCookie = cookieFor({ id: superAdmin.id, role: "SUPER_ADMIN", schoolId: null });

    const branches = await prisma.school.findMany({ where: { isActive: true }, take: 2 });
    assert.ok(branches.length >= 2, "At least 2 active branches required");
    const branchA = branches[0];
    const branchB = branches[1];

    // Find or create School Admin for Branch A
    let adminAUser = await prisma.user.findFirst({
      where: { role: "SCHOOL_ADMIN", schoolId: branchA.id, status: "ACTIVE" },
    });
    if (!adminAUser) {
      adminAUser = await prisma.user.create({
        data: {
          email: `adminA_${Date.now()}@test.ilays.edu`,
          firstName: "Admin",
          lastName: "BranchA",
          role: "SCHOOL_ADMIN",
          status: "ACTIVE",
          schoolId: branchA.id,
          passwordHash: "dummyhash",
        },
      });
      const adminRecord = await prisma.schoolAdmin.create({
        data: {
          publicId: `ADM-${Date.now()}`,
          organizationId: branchA.organizationId,
          userId: adminAUser.id,
          status: "ACTIVE",
        },
      });
      await prisma.adminSchool.create({
        data: {
          adminId: adminRecord.id,
          schoolId: branchA.id,
          status: "ACTIVE",
        },
      });
      cleanupTasks.push(async () => {
        await prisma.adminSchool.deleteMany({ where: { adminId: adminRecord.id } });
        await prisma.schoolAdmin.delete({ where: { id: adminRecord.id } }).catch(() => {});
        await prisma.user.delete({ where: { id: adminAUser!.id } }).catch(() => {});
      });
    }
    const adminACookie = cookieFor({ id: adminAUser.id, role: "SCHOOL_ADMIN", schoolId: branchA.id });

    // Retrieve database job position
    const labTechPos = await prisma.jobPosition.findFirst({
      where: { name: "Lab Technician" },
    });
    assert.ok(labTechPos, "Lab Technician position must exist");

    let emp1Id = "";
    let emp1PublicId = "";
    let emp2Id = "";
    let emp3Id = "";
    let emp4Id = "";

    // Test 1: School Admin registers employee and immediately assigns Job Position
    await t.test("1. School Admin registers an employee and immediately assigns a Job Position", async () => {
      const res = await fetch(`${base}/api/v1/staff`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: adminACookie },
        body: JSON.stringify({
          firstName: "Farah",
          lastName: "TesterOne",
          phone: `+25261${String(Date.now()).slice(-6)}`,
          positionId: labTechPos.id,
          designation: "Lab Technician",
        }),
      });
      assert.equal(res.status, 201);
      const data = await res.json();
      emp1Id = data.id;
      emp1PublicId = data.publicId;
      assert.ok(emp1Id, "Staff member ID returned");

      const created = await prisma.staffMember.findUnique({
        where: { id: emp1Id },
        include: { employments: true, employee: true },
      });
      assert.equal(created?.designation, "Lab Technician");
      assert.equal(created?.employments.length, 1);
      assert.equal(created?.employments[0].schoolId, branchA.id);
      assert.equal(created?.employments[0].designation, "Lab Technician");
      assert.ok(created?.employee?.employeeCode?.startsWith("EMP-"), "EMP permanent code created");

      cleanupTasks.push(async () => {
        await prisma.staffEmployment.deleteMany({ where: { staffMemberId: emp1Id } });
        await prisma.staffMember.delete({ where: { id: emp1Id } }).catch(() => {});
        if (created?.employeeId) {
          await prisma.employee.delete({ where: { id: created.employeeId } }).catch(() => {});
        }
      });
    });

    // Test 2: School Admin registers employee without assigning Job Position
    await t.test("2. School Admin registers an employee without assigning a Job Position", async () => {
      const res = await fetch(`${base}/api/v1/staff`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: adminACookie },
        body: JSON.stringify({
          firstName: "Hassan",
          lastName: "TesterTwo",
          phone: `+25261${String(Date.now() + 1).slice(-6)}`,
          positionId: null,
          designation: "",
        }),
      });
      assert.equal(res.status, 201);
      const data = await res.json();
      emp2Id = data.id;

      const created = await prisma.staffMember.findUnique({
        where: { id: emp2Id },
        include: { employments: true, employee: true },
      });
      assert.equal(created?.designation, null, "Designation should be null (not fake default)");
      assert.equal(created?.employments[0].positionId, null);
      assert.equal(created?.employments[0].designation, null);
      assert.ok(created?.employee?.employeeCode?.startsWith("EMP-"));

      // Verify GET /staff/:id displays "Not Assigned"
      const getRes = await fetch(`${base}/api/v1/staff/${emp2Id}`, {
        headers: { Cookie: adminACookie },
      });
      const getData = await getRes.json();
      assert.equal(getData.designation, "Not Assigned", "UI receives 'Not Assigned' for unassigned employee");

      cleanupTasks.push(async () => {
        await prisma.staffEmployment.deleteMany({ where: { staffMemberId: emp2Id } });
        await prisma.staffMember.delete({ where: { id: emp2Id } }).catch(() => {});
        if (created?.employeeId) {
          await prisma.employee.delete({ where: { id: created.employeeId } }).catch(() => {});
        }
      });
    });

    // Test 3: School Admin cannot register or assign employees outside authorized branch
    await t.test("3. School Admin cannot register or assign employees outside their authorized branch", async () => {
      const res = await fetch(`${base}/api/v1/staff`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: adminACookie },
        body: JSON.stringify({
          firstName: "Intruder",
          lastName: "Attempt",
          phone: "+252619999999",
          schoolId: branchB.id, // Attempting Branch B when authorized only for Branch A!
        }),
      });
      assert.equal(res.status, 403, "Must reject cross-branch registration with HTTP 403");
    });

    // Test 4: Super Admin registers an employee without selecting a branch (Central Registry Only)
    await t.test("4. Super Admin registers an employee without selecting a branch (Central Registry Only)", async () => {
      const res = await fetch(`${base}/api/v1/staff`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: superCookie },
        body: JSON.stringify({
          firstName: "Global",
          lastName: "CentralWorker",
          phone: `+25261${String(Date.now() + 2).slice(-6)}`,
          schoolId: "NONE", // Central registry only
          positionId: null,
          designation: null,
        }),
      });
      assert.equal(res.status, 201);
      const data = await res.json();
      emp3Id = data.id;

      const created = await prisma.staffMember.findUnique({
        where: { id: emp3Id },
        include: { employments: true, employee: true },
      });
      assert.equal(created?.employments.length, 0, "No branch employment created initially");
      assert.ok(created?.employee?.employeeCode?.startsWith("EMP-"), "Central EMP code created");

      cleanupTasks.push(async () => {
        await prisma.staffEmployment.deleteMany({ where: { staffMemberId: emp3Id } });
        await prisma.staffMember.delete({ where: { id: emp3Id } }).catch(() => {});
        if (created?.employeeId) {
          await prisma.employee.delete({ where: { id: created.employeeId } }).catch(() => {});
        }
      });
    });

    // Test 5: Super Admin registers employee and immediately assigns a branch and Job Position
    await t.test("5. Super Admin registers an employee and immediately assigns a branch and Job Position", async () => {
      const res = await fetch(`${base}/api/v1/staff`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: superCookie },
        body: JSON.stringify({
          firstName: "Amina",
          lastName: "SuperAssigned",
          phone: `+25261${String(Date.now() + 3).slice(-6)}`,
          schoolId: branchA.id,
          positionId: labTechPos.id,
          designation: "Lab Technician",
        }),
      });
      assert.equal(res.status, 201);
      const data = await res.json();
      emp4Id = data.id;

      const created = await prisma.staffMember.findUnique({
        where: { id: emp4Id },
        include: { employments: true },
      });
      assert.equal(created?.employments.length, 1);
      assert.equal(created?.employments[0].schoolId, branchA.id);

      cleanupTasks.push(async () => {
        await prisma.staffEmployment.deleteMany({ where: { staffMemberId: emp4Id } });
        await prisma.staffMember.delete({ where: { id: emp4Id } }).catch(() => {});
        if (created?.employeeId) {
          await prisma.employee.delete({ where: { id: created.employeeId } }).catch(() => {});
        }
      });
    });

    // Test 6 & 7: Super Admin assigns existing employee to another branch later (retaining 1 permanent EMP ID)
    await t.test("6 & 7. Assign existing employee to Branch B retaining 1 permanent Employee ID", async () => {
      const beforeStaff = await prisma.staffMember.findUnique({
        where: { id: emp1Id },
        include: { employee: true },
      });
      const permanentEmpCode = beforeStaff?.employee?.employeeCode;
      const permanentEmpId = beforeStaff?.employeeId;

      const res = await fetch(`${base}/api/v1/staff/assign-existing`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: superCookie },
        body: JSON.stringify({
          staffMemberId: emp1Id,
          schoolId: branchB.id,
          positionId: labTechPos.id,
          designation: "Senior Lab Technician",
        }),
      });
      assert.equal(res.status, 200);

      const afterStaff = await prisma.staffMember.findUnique({
        where: { id: emp1Id },
        include: { employments: true, employee: true },
      });
      assert.equal(afterStaff?.employeeId, permanentEmpId, "Employee ID remains exactly the same");
      assert.equal(afterStaff?.employee?.employeeCode, permanentEmpCode, "Permanent EMP code preserved");
      assert.equal(afterStaff?.employments.length, 2, "Employee now has 2 branch employments");
    });

    // Test 8 & 9 & 10: Editing a selected database Job Position allows adding employee-specific text without altering master JobPosition
    await t.test("8, 9 & 10. Editable position allows custom text without altering master JobPosition", async () => {
      const originalMasterPos = await prisma.jobPosition.findUnique({ where: { id: labTechPos.id } });
      assert.equal(originalMasterPos?.name, "Lab Technician");

      // Edit employee 1's position at Branch A to "Lab Technician (Technical & IT)"
      const res = await fetch(`${base}/api/v1/staff/${emp1Id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Cookie: adminACookie },
        body: JSON.stringify({
          firstName: "Farah",
          lastName: "TesterOne",
          phone: "+252618888888",
          positionId: labTechPos.id,
          designation: "Lab Technician (Technical & IT)",
        }),
      });
      assert.equal(res.status, 200);

      // Verify employee 1 has the extended employee-specific designation
      const getRes = await fetch(`${base}/api/v1/staff/${emp1Id}`, {
        headers: { Cookie: adminACookie },
      });
      const data = await getRes.json();
      assert.equal(data.designation, "Lab Technician (Technical & IT)", "Custom employee text saved and returned");

      // Verify master JobPosition is untouched!
      const afterMasterPos = await prisma.jobPosition.findUnique({ where: { id: labTechPos.id } });
      assert.equal(afterMasterPos?.name, "Lab Technician", "Shared database option was NOT overwritten");
    });

    // Test 11, 14 & 15: School A and School B assignments and responsibilities remain independent
    await t.test("11, 14 & 15. Branch A and Branch B responsibilities and attendance remain independent", async () => {
      const staff = await prisma.staffMember.findUnique({ where: { id: emp1Id } });
      assert.ok(staff?.employeeId);

      // Assign ATTENDANCE in Branch A
      const resA = await fetch(`${base}/api/v1/branch-assignments`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: superCookie },
        body: JSON.stringify({
          employeeId: staff.employeeId,
          schoolId: branchA.id,
          responsibility: "ATTENDANCE",
          allClasses: true,
        }),
      });
      assert.equal(resA.status, 201);
      const asgnA = await resA.json();

      // Assign GUARD in Branch B
      const resB = await fetch(`${base}/api/v1/branch-assignments`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: superCookie },
        body: JSON.stringify({
          employeeId: staff.employeeId,
          schoolId: branchB.id,
          responsibility: "GUARD",
        }),
      });
      assert.equal(resB.status, 201);
      const asgnB = await resB.json();

      // End assignment in Branch A
      const deleteA = await fetch(`${base}/api/v1/branch-assignments/${asgnA.id}`, {
        method: "DELETE",
        headers: { Cookie: superCookie },
      });
      assert.equal(deleteA.status, 200);

      // Verify Branch B assignment is STILL ACTIVE!
      const checkB = await prisma.employeeAssignment.findUnique({ where: { id: asgnB.id } });
      assert.equal(checkB?.status, "ACTIVE", "Branch B assignment unaffected by Branch A revocation");

      // Verify Branch A assignment status is INACTIVE (Ended) preserving history
      const checkA = await prisma.employeeAssignment.findUnique({ where: { id: asgnA.id } });
      assert.equal(checkA?.status, "INACTIVE", "Branch A assignment soft-revoked (history preserved)");
      assert.ok(checkA?.deactivatedAt, "Deactivation timestamp recorded");

      cleanupTasks.push(async () => {
        await prisma.employeeAssignment.deleteMany({ where: { employeeId: staff.employeeId } });
      });
    });

    // Test 12 & 13: Strict Branch Isolation - School A admin cannot access School B data (HTTP 403)
    await t.test("12 & 13. Direct API attempt to access unauthorized branch returns HTTP 403", async () => {
      // Admin A tries to assign an employee to Branch B
      const res = await fetch(`${base}/api/v1/staff/assign-existing`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: adminACookie },
        body: JSON.stringify({
          staffMemberId: emp1Id,
          schoolId: branchB.id, // Unauthorized!
          positionId: labTechPos.id,
        }),
      });
      assert.equal(res.status, 403, "Direct cross-branch assignment attempt must return HTTP 403");

      // Admin A tries to assign responsibility for Branch B
      const resAsgn = await fetch(`${base}/api/v1/branch-assignments`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: adminACookie },
        body: JSON.stringify({
          employeeId: emp1Id,
          schoolId: branchB.id, // Unauthorized!
          responsibility: "ATTENDANCE",
          allClasses: true,
        }),
      });
      assert.equal(resAsgn.status, 403, "Cross-branch responsibility assignment returns HTTP 403");
    });

    // Test 16: Audit logging preserved
    await t.test("16. Assignment history and central audit logs remain preserved", async () => {
      const audits = await prisma.auditEvent.findMany({
        where: {
          action: { in: ["STAFF_CREATE", "STAFF_POSITION_CHANGE", "ASSIGNMENT_REVOKE"] },
        },
        take: 5,
      });
      assert.ok(audits.length > 0, "Audit events properly logged and preserved");
    });

  } finally {
    for (const task of cleanupTasks) {
      await task().catch(() => {});
    }
    server.close();
  }
});
