import assert from "node:assert/strict";
import test from "node:test";
import { prisma } from "./lib/prisma.js";
import { signAccessToken } from "./lib/tokens.js";
import { assertAdminBranchAccess } from "./lib/branchAuthorization.js";

const base = process.env.PORTAL_TEST_API ?? "http://localhost:4000";

function cookieFor(user: { id: string; role: any; schoolId: string | null }) {
  return `emp_access=${signAccessToken({ sub: user.id, role: user.role, schoolId: user.schoolId })}`;
}

test("School Admin Management Specification Test Suite", async (t) => {
  // 1. Retrieve Super Admin
  const superAdmin = await prisma.user.findFirst({
    where: { role: "SUPER_ADMIN", status: "ACTIVE" },
  });
  assert.ok(superAdmin, "Super Admin user required in DB");

  // 2. Retrieve Branches
  const branches = await prisma.school.findMany({
    where: { isActive: true },
    take: 3,
  });
  assert.ok(branches.length >= 2, "At least 2 active branches required for test");
  const branchA = branches[0];
  const branchB = branches[1];

  const cookieSuper = cookieFor({ id: superAdmin.id, role: "SUPER_ADMIN", schoolId: null });

  const timestamp = Date.now();
  const testAdminEmail = `spec.admin.${timestamp}@test.school`;
  const testReplacementEmail = `spec.replacement.${timestamp}@test.school`;
  const testTeacherAdminEmail = `spec.teacher.admin.${timestamp}@test.school`;

  let createdAdminId = "";
  let createdAdminPublicId = "";
  let createdAdminUserId = "";
  let linkedEmployeeId = "";

  try {
    // ------------------------------------------------------------------------
    // 1. Super Admin creates a new School Admin
    // ------------------------------------------------------------------------
    await t.test("1. Create new School Admin -> unique ADM-XXXXX & login account", async () => {
      const res = await fetch(`${base}/api/v1/superadmin/admins`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Cookie: cookieSuper,
        },
        body: JSON.stringify({
          firstName: "Jaamac",
          middleName: "Cali",
          lastName: "Farax",
          email: testAdminEmail,
          phone: "+252611998877",
          schoolIds: [branchA.id],
        }),
      });

      assert.equal(res.status, 201, "Should return 201 Created");
      const data = await res.json();
      assert.ok(data.id, "Admin ID must be returned");
      assert.match(data.publicId, /^ADM-\d{5}$/, "Admin ID must follow ADM-XXXXX sequential format");
      assert.equal(data.email, testAdminEmail);
      assert.ok(data.setPasswordPath, "Must generate one-time invite / set-password path");

      createdAdminId = data.id;
      createdAdminPublicId = data.publicId;

      // Verify in DB
      const adminInDb = await prisma.schoolAdmin.findUnique({
        where: { id: data.id },
        include: { user: true, branches: true, employee: true },
      });
      assert.ok(adminInDb);
      assert.equal(adminInDb.user.role, "SCHOOL_ADMIN");
      assert.equal(adminInDb.user.status, "INVITED");
      assert.equal(adminInDb.branches.length, 1);
      assert.equal(adminInDb.branches[0].schoolId, branchA.id);
      assert.equal(adminInDb.branches[0].status, "ACTIVE");

      createdAdminUserId = adminInDb.userId;
    });

    // ------------------------------------------------------------------------
    // 2. Reject Duplicate Email
    // ------------------------------------------------------------------------
    await t.test("2. Rejection of duplicate email", async () => {
      const res = await fetch(`${base}/api/v1/superadmin/admins`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Cookie: cookieSuper,
        },
        body: JSON.stringify({
          firstName: "Duplicate",
          lastName: "Test",
          email: testAdminEmail, // duplicate
          phone: "+252611998800",
        }),
      });

      assert.equal(res.status, 409, "Must reject duplicate email with 409 Conflict");
    });

    // ------------------------------------------------------------------------
    // 3. Linking School Admin to Existing Global Employee Profile
    // ------------------------------------------------------------------------
    await t.test("3. Link School Admin identity to existing Global Employee", async () => {
      // Create an employee who is already a teacher
      const emp = await prisma.employee.create({
        data: {
          organizationId: branchA.organizationId,
          firstName: "Sahra",
          lastName: "Axmed",
          phone: "+252615551122",
          email: "sahra.employee@test.school",
          status: "ACTIVE",
        },
      });
      linkedEmployeeId = emp.id;

      const res = await fetch(`${base}/api/v1/superadmin/admins`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Cookie: cookieSuper,
        },
        body: JSON.stringify({
          firstName: "Sahra",
          lastName: "Axmed",
          email: testTeacherAdminEmail,
          phone: "+252615551122",
          employeeId: emp.id,
        }),
      });

      assert.equal(res.status, 201);
      const data = await res.json();

      const adminWithEmp = await prisma.schoolAdmin.findUnique({
        where: { id: data.id },
      });
      assert.equal(adminWithEmp?.employeeId, emp.id, "Must link to the existing Global Employee");
    });

    // ------------------------------------------------------------------------
    // 4. Multi-Branch Assignment (Single Identity retained)
    // ------------------------------------------------------------------------
    await t.test("4. Multi-Branch Assignment preserves single identity", async () => {
      const res = await fetch(`${base}/api/v1/superadmin/admins/assign-existing`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Cookie: cookieSuper,
        },
        body: JSON.stringify({
          adminId: createdAdminId,
          schoolIds: [branchB.id],
        }),
      });

      assert.ok(res.status === 200 || res.status === 201, "Should return 200 or 201 Created");
      const data = await res.json();
      assert.equal(data.publicId, createdAdminPublicId, "ADM ID must not change when assigning branches");

      const adminRecord = await prisma.schoolAdmin.findUnique({
        where: { id: createdAdminId },
        include: { branches: true },
      });
      assert.equal(adminRecord?.branches.length, 2, "Admin must now manage 2 branches");
      assert.ok(adminRecord?.branches.some((b) => b.schoolId === branchA.id && b.status === "ACTIVE"));
      assert.ok(adminRecord?.branches.some((b) => b.schoolId === branchB.id && b.status === "ACTIVE"));
    });

    // ------------------------------------------------------------------------
    // 5. Branch-Specific Access Control & Authorization Truth
    // ------------------------------------------------------------------------
    await t.test("5. Authorization Truth: access assigned branch, reject unassigned", async () => {
      // Activate admin user for login testing
      await prisma.user.update({
        where: { id: createdAdminUserId },
        data: { status: "ACTIVE" },
      });

      // Assigned branch A: access allowed
      const authorizedSchoolA = await assertAdminBranchAccess(createdAdminUserId, branchA.id);
      assert.equal(authorizedSchoolA.id, branchA.id);

      // Assigned branch B: access allowed
      const authorizedSchoolB = await assertAdminBranchAccess(createdAdminUserId, branchB.id);
      assert.equal(authorizedSchoolB.id, branchB.id);

      // Unassigned branch: access rejected with 403 Forbidden
      // Create a third school that is NOT assigned to this admin
      const unassignedSchool = await prisma.school.create({
        data: {
          name: `Unassigned Branch ${timestamp}`,
          organizationId: branchA.organizationId,
          code: `UNA-${Math.floor(1000 + Math.random() * 9000)}`,
          isActive: true,
          type: "SECONDARY_ONLY",
        },
      });

      try {
        await assertAdminBranchAccess(createdAdminUserId, unassignedSchool.id);
        assert.fail("Should throw 403 for unassigned branch");
      } catch (err: any) {
        assert.equal(err.status, 403, "Must return 403 Forbidden for unassigned branch");
      } finally {
        await prisma.school.delete({ where: { id: unassignedSchool.id } });
      }

      // Super Admin universal access
      const superAccess = await assertAdminBranchAccess(superAdmin.id, branchA.id);
      assert.equal(superAccess.id, branchA.id, "Super Admin must have access to all branches");
    });

    // ------------------------------------------------------------------------
    // 6. Branch Assignment Removal (Preserves historical record)
    // ------------------------------------------------------------------------
    await t.test("6. Remove Branch Assignment preserves history", async () => {
      const res = await fetch(
        `${base}/api/v1/superadmin/admins/${createdAdminId}/branches/${branchB.id}/remove`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Cookie: cookieSuper,
          },
          body: JSON.stringify({ reason: "Reassigned to other responsibilities" }),
        }
      );

      assert.ok(res.status === 200 || res.status === 201, "Should return 200 or 201 Created");

      // Verify assignment marked INACTIVE in DB (not deleted)
      const assignment = await prisma.adminSchool.findFirst({
        where: { adminId: createdAdminId, schoolId: branchB.id },
      });
      assert.ok(assignment, "Historical assignment record must exist");
      assert.equal(assignment.status, "INACTIVE");
      assert.equal(assignment.deactivationReason, "Reassigned to other responsibilities");

      // Verify admin can no longer access Branch B
      try {
        await assertAdminBranchAccess(createdAdminUserId, branchB.id);
        assert.fail("Should throw 403 for removed branch");
      } catch (err: any) {
        assert.equal(err.status, 403);
      }
    });

    // ------------------------------------------------------------------------
    // 7. Admin Replacement Workflow
    // ------------------------------------------------------------------------
    await t.test("7. Admin Replacement Workflow creates new ADM ID and preserves history", async () => {
      const res = await fetch(`${base}/api/v1/superadmin/schools/${branchA.id}/admins/replace`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Cookie: cookieSuper,
        },
        body: JSON.stringify({
          formerAdminId: createdAdminId,
          closeReason: "Transfer of leadership",
          newAdmin: {
            firstName: "Cumar",
            lastName: "Khadar",
            email: testReplacementEmail,
            phone: "+252612349900",
          },
        }),
      });

      assert.ok(res.status === 200 || res.status === 201, "Should return 200 or 201 Created");
      const data = await res.json();
      assert.ok(data.newAdminPublicId, "New Admin ID must be returned");
      assert.notEqual(data.newAdminPublicId, createdAdminPublicId, "Replacement admin must receive new distinct ADM ID");
      assert.match(data.newAdminPublicId, /^ADM-\d{5}$/);
      assert.ok(data.setPasswordPath, "Must provide shareable link for replacement admin");

      // Verify former admin record still exists in DB
      const formerInDb = await prisma.schoolAdmin.findUnique({
        where: { id: createdAdminId },
        include: { branches: true },
      });
      assert.ok(formerInDb, "Former admin must never be deleted from DB");
      const branchAAssignment = formerInDb.branches.find((b) => b.schoolId === branchA.id);
      assert.equal(branchAAssignment?.status, "INACTIVE");
      assert.equal(branchAAssignment?.deactivationReason, "Transfer of leadership");
    });

    // ------------------------------------------------------------------------
    // 8. View Admin Profile with Audits & Past Branches
    // ------------------------------------------------------------------------
    await t.test("8. Admin Profile returns comprehensive history & audits", async () => {
      const res = await fetch(`${base}/api/v1/superadmin/admins/${createdAdminId}`, {
        headers: { Cookie: cookieSuper },
      });

      assert.ok(res.status === 200 || res.status === 201, "Should return 200 or 201 Created");
      const data = await res.json();
      assert.ok(data.admin, "Admin details must be returned");
      assert.equal(data.admin.publicId, createdAdminPublicId);
      assert.ok(Array.isArray(data.admin.branches), "Branch assignments must be returned");
      assert.ok(Array.isArray(data.audits), "Audit history must be returned");
      assert.ok(data.audits.length > 0, "Audit trail must contain recorded actions");
    });
  } finally {
    // Cleanup test data
    const testUsers = await prisma.user.findMany({
      where: { email: { in: [testAdminEmail, testReplacementEmail, testTeacherAdminEmail] } },
      select: { id: true },
    });
    for (const u of testUsers) {
      const adm = await prisma.schoolAdmin.findFirst({ where: { userId: u.id } });
      if (adm) {
        await prisma.adminSchool.deleteMany({ where: { adminId: adm.id } });
        await prisma.schoolAdmin.deleteMany({ where: { id: adm.id } });
      }
      await prisma.inviteToken.deleteMany({ where: { userId: u.id } });
      await prisma.user.deleteMany({ where: { id: u.id } });
    }
    if (linkedEmployeeId) {
      await prisma.employee.deleteMany({ where: { id: linkedEmployeeId } });
    }
  }
});
