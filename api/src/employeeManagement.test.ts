import assert from "node:assert/strict";
import test from "node:test";
import { prisma } from "./lib/prisma.js";
import { signAccessToken } from "./lib/tokens.js";

const base = process.env.PORTAL_TEST_API ?? "http://localhost:4000";

function cookieFor(user: { id: string; role: any; schoolId: string | null }) {
  return `emp_access=${signAccessToken({ sub: user.id, role: user.role, schoolId: user.schoolId })}`;
}

test("Employee Management System: Global Profiles, Job Identities, Branch Assignments, Contracts & Payroll", async (t) => {
  // 1. Get Super Admin
  const superAdmin = await prisma.user.findFirst({
    where: { role: "SUPER_ADMIN", status: "ACTIVE" },
  });
  assert.ok(superAdmin, "Super Admin user required");

  // 2. Get primary school (sool school)
  const school = await prisma.school.findFirst({
    where: { name: { contains: "sool", mode: "insensitive" } },
  });
  assert.ok(school, "Primary school (sool school) required");

  const cookieSuper = cookieFor({ id: superAdmin.id, role: "SUPER_ADMIN", schoolId: null });

  let testEmployeeId = "";
  let testAdminId = "";
  let testAccountantId = "";
  let testSecondSchoolId = "";
  let testSalaryContractId = "";
  let testPayrollId = "";

  // Create a temporary second branch for multi-branch tests
  const secondSchool = await prisma.school.create({
    data: {
      name: `Test Branch Sanaag ${Date.now()}`,
      organizationId: school.organizationId,
      code: `SAN-${Math.floor(1000 + Math.random() * 9000)}`,
      isActive: true,
      type: school.type || "SECONDARY_ONLY",
    },
  });
  testSecondSchoolId = secondSchool.id;

  try {
    // ------------------------------------------------------------------------
    // Step 1: Global Employee Profile
    // ------------------------------------------------------------------------
    await t.test("1. Create Global Employee Profile representing a real person", async () => {
      const res = await fetch(`${base}/api/v1/superadmin/employees`, {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie: cookieSuper },
        body: JSON.stringify({
          firstName: "Jaamac",
          middleName: "Cali",
          lastName: "Warsame",
          phone: `+25263${Math.floor(1000000 + Math.random() * 9000000)}`,
          email: `jaamac.${Date.now()}@person.test`,
          nationalId: `NID-${Date.now()}`,
          gender: "MALE",
        }),
      });

      assert.equal(res.status, 201, "Global employee profile should be created");
      const data = await res.json();
      assert.ok(data?.id, "Should return employee id");
      assert.equal(data.status, "ACTIVE");
      testEmployeeId = data.id;
    });

    // ------------------------------------------------------------------------
    // Step 2: School Admin Management (ADM-XXXXX)
    // ------------------------------------------------------------------------
    await t.test("2. Register School Admin with ADM-XXXXX and branch assignment", async () => {
      const adminEmail = `admin.lead.${Date.now()}@emp.test`;
      const res = await fetch(`${base}/api/v1/superadmin/admins`, {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie: cookieSuper },
        body: JSON.stringify({
          employeeId: testEmployeeId,
          firstName: "Jaamac",
          lastName: "Warsame",
          email: adminEmail,
          phone: "+252634455667",
          schoolIds: [school.id],
        }),
      });

      assert.equal(res.status, 201, "School admin should be created");
      const data = await res.json();
      assert.ok(data?.id, "Admin record should exist");
      assert.match(data.publicId, /^ADM-\d{5}$/, "Public ID must match ADM-XXXXX pattern");
      testAdminId = data.id;

      // Verify User account
      const user = await prisma.user.findUnique({ where: { email: adminEmail } });
      assert.ok(user, "User account must be created for School Admin");
      assert.equal(user.role, "SCHOOL_ADMIN");

      // Verify creating admin without branches initially (Step 1 creation, Step 2 assignment workflow)
      const unassignedEmail = `unassigned.admin.${Date.now()}@example.com`;
      const resUnassigned = await fetch(`${base}/api/v1/superadmin/admins`, {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie: cookieSuper },
        body: JSON.stringify({
          firstName: "Sahra",
          lastName: "Cali",
          email: unassignedEmail,
          phone: "+252631122334",
          schoolIds: [], // no branch initially
        }),
      });
      assert.equal(resUnassigned.status, 201, "Admin account should be created without branch");
      const unassignedData = await resUnassigned.json();
      assert.equal(unassignedData.hasBranches, false);
      const unassignedUser = await prisma.user.findUnique({ where: { email: unassignedEmail } });
      assert.equal(unassignedUser?.schoolId, null, "User schoolId should initially be null");

      // Now assign branch in Step 2
      const resAssignStep2 = await fetch(`${base}/api/v1/superadmin/admins/assign-existing`, {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie: cookieSuper },
        body: JSON.stringify({
          adminId: unassignedData.id,
          schoolIds: [school.id],
        }),
      });
      assert.equal(resAssignStep2.status, 200);
      const updatedUnassignedUser = await prisma.user.findUnique({ where: { email: unassignedEmail } });
      assert.equal(updatedUnassignedUser?.schoolId, school.id, "User schoolId should now be set to assigned branch");
    });

    // ------------------------------------------------------------------------
    // Step 3: School Admin Multi-Branch Assignment (Same ADM ID, multiple branches)
    // ------------------------------------------------------------------------
    await t.test("3. Assign existing School Admin to additional branch without duplicating identity", async () => {
      const res = await fetch(`${base}/api/v1/superadmin/admins/assign-existing`, {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie: cookieSuper },
        body: JSON.stringify({
          adminId: testAdminId,
          schoolIds: [testSecondSchoolId],
        }),
      });

      assert.equal(res.status, 200, "Assign existing admin should succeed");
      const data = await res.json();
      assert.equal(data.admin.id, testAdminId, "Admin ID must remain identical");
      assert.equal(data.admin.branches.length, 2, "Admin should now have 2 branches assigned");

      // Verify Admin Profile endpoint
      const resProfile = await fetch(`${base}/api/v1/superadmin/admins/${testAdminId}`, {
        headers: { cookie: cookieSuper },
      });
      assert.equal(resProfile.status, 200, "Should retrieve full admin profile");
      const dataProfile = await resProfile.json();
      assert.equal(dataProfile.admin.id, testAdminId);
      assert.ok(Array.isArray(dataProfile.admin.branches));
      assert.equal(dataProfile.admin.branches.length, 2);

      // Verify Edit Admin endpoint
      const resEdit = await fetch(`${base}/api/v1/superadmin/admins/${testAdminId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", cookie: cookieSuper },
        body: JSON.stringify({ phone: "+252639999999" }),
      });
      assert.equal(resEdit.status, 200, "Should update admin details");

      // Verify Admin Branch Switching & Security
      const adminUser = await prisma.user.findFirst({ where: { schoolAdmin: { id: testAdminId } } });
      assert.ok(adminUser);
      // Activate admin user for testing portal actions
      await prisma.user.update({ where: { id: adminUser.id }, data: { status: "ACTIVE" } });
      const cookieAdmin = cookieFor({ id: adminUser.id, role: "SCHOOL_ADMIN", schoolId: school.id });

      // Authorized switch to assigned second branch
      const resSwitch = await fetch(`${base}/api/v1/school/switch-branch`, {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie: cookieAdmin },
        body: JSON.stringify({ schoolId: testSecondSchoolId }),
      });
      assert.equal(resSwitch.status, 200, "Authorized admin can switch to assigned branch");

      // Unauthorized switch to non-existent or unassigned branch
      const resUnauth = await fetch(`${base}/api/v1/school/switch-branch`, {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie: cookieAdmin },
        body: JSON.stringify({ schoolId: "unassigned-branch-id-999" }),
      });
      assert.equal(resUnauth.status, 404, "Unassigned branch access must be rejected");

      // Verify Remove Branch Assignment endpoint
      const resRemove = await fetch(
        `${base}/api/v1/superadmin/admins/${testAdminId}/branches/${testSecondSchoolId}/remove`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json", cookie: cookieSuper },
          body: JSON.stringify({ reason: "Testing branch removal" }),
        }
      );
      assert.equal(resRemove.status, 200, "Super admin can remove branch assignment");

      // Re-assign back to testSecondSchoolId for subsequent tests
      await fetch(`${base}/api/v1/superadmin/admins/assign-existing`, {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie: cookieSuper },
        body: JSON.stringify({ adminId: testAdminId, schoolIds: [testSecondSchoolId] }),
      });
    });

    // ------------------------------------------------------------------------
    // Step 4: School Admin Replacement Workflow
    // ------------------------------------------------------------------------
    await t.test("4. Replace School Admin at a branch safely without losing historical data", async () => {
      const replacementEmail = `admin.repl.${Date.now()}@emp.test`;
      const res = await fetch(`${base}/api/v1/superadmin/schools/${school.id}/admins/replace`, {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie: cookieSuper },
        body: JSON.stringify({
          formerAdminId: testAdminId,
          closeReason: "Routine leadership rotation",
          newAdmin: {
            firstName: "Sahra",
            lastName: "Maxamed",
            email: replacementEmail,
            phone: "+252639988776",
          },
        }),
      });

      assert.equal(res.status, 201, "Admin replacement should succeed");
      const data = await res.json();
      assert.ok(data.newAdminId, "New admin identity must be created");
      assert.notEqual(data.newAdminId, testAdminId, "New admin must have distinct identity from former admin");
      assert.match(data.newAdminPublicId, /^ADM-\d{5}$/, "New admin must have distinct ADM-XXXXX ID");

      // Verify former admin record is preserved
      const formerAssignment = await prisma.adminSchool.findFirst({
        where: { adminId: testAdminId, schoolId: school.id },
      });
      assert.ok(formerAssignment, "Former assignment record must be preserved");
      assert.equal(formerAssignment.status, "INACTIVE", "Former assignment must be marked INACTIVE");

      // Clean up replacement admin
      await prisma.adminSchool.deleteMany({ where: { adminId: data.newAdminId } });
      const replAdmin = await prisma.schoolAdmin.findUnique({ where: { id: data.newAdminId } });
      if (replAdmin) {
        await prisma.schoolAdmin.delete({ where: { id: data.newAdminId } });
        await prisma.inviteToken.deleteMany({ where: { userId: replAdmin.userId } });
        await prisma.user.deleteMany({ where: { id: replAdmin.userId } });
      }
    });

    // ------------------------------------------------------------------------
    // Step 5: Accountant Management (ACC-XXXXX, separated from Staff)
    // ------------------------------------------------------------------------
    await t.test("5. Register Accountant with ACC-XXXXX, dedicated login, separate from Staff", async () => {
      const accountantEmail = `acc.chief.${Date.now()}@emp.test`;
      const res = await fetch(`${base}/api/v1/superadmin/accountants`, {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie: cookieSuper },
        body: JSON.stringify({
          employeeId: testEmployeeId,
          firstName: "Jaamac",
          lastName: "Warsame",
          email: accountantEmail,
          phone: "+252631122334",
          schoolIds: [school.id],
        }),
      });

      assert.equal(res.status, 201, "Accountant should be created");
      const data = await res.json();
      assert.ok(data?.id, "Accountant record must exist");
      assert.match(data.publicId, /^ACC-\d{5}$/, "Accountant public ID must match ACC-XXXXX");
      testAccountantId = data.id;

      // Verify it is NOT in StaffMember table
      const staffCheck = await prisma.staffMember.findFirst({
        where: { email: accountantEmail },
      });
      assert.equal(staffCheck, null, "Accountant must NEVER be created in StaffMember table");

      // Verify User has ACCOUNTANT role
      const user = await prisma.user.findUnique({ where: { email: accountantEmail } });
      assert.ok(user, "User account must exist");
      assert.equal(user.role, "ACCOUNTANT", "User role must be ACCOUNTANT");
    });

    // ------------------------------------------------------------------------
    // Step 6: Accountant Multi-Branch Assignment (1 ACC ID, multiple branches)
    // ------------------------------------------------------------------------
    await t.test("6. Assign existing Accountant to multiple branches with 1 identity", async () => {
      const res = await fetch(`${base}/api/v1/accountants/assign-existing`, {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie: cookieSuper },
        body: JSON.stringify({
          accountantId: testAccountantId,
          schoolIds: [testSecondSchoolId],
        }),
      });

      assert.equal(res.status, 200, "Multi-branch assignment should succeed");
      const data = await res.json();
      assert.equal(data.accountant.id, testAccountantId, "Accountant ID must not change");
      assert.equal(data.accountant.branches.length, 2, "Accountant must be assigned to 2 branches");
    });

    // ------------------------------------------------------------------------
    // Step 7: Salary Contracts per Job Identity
    // ------------------------------------------------------------------------
    await t.test("7. Issue independent Salary Contracts per job identity", async () => {
      // Create contract for Accountant job
      const res = await fetch(`${base}/api/v1/superadmin/salaries/contracts`, {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie: cookieSuper },
        body: JSON.stringify({
          employeeId: testEmployeeId,
          jobType: "ACCOUNTANT",
          jobIdentityId: testAccountantId,
          schoolId: school.id,
          baseSalary: 1200,
          currency: "USD",
          payFrequency: "MONTHLY",
          startDate: new Date().toISOString().split("T")[0],
          notes: "Chief Accountant monthly contract",
        }),
      });

      assert.equal(res.status, 201, "Salary contract should be created");
      const data = await res.json();
      assert.ok(data?.id, "Contract record must exist");
      assert.equal(data.baseSalary, 1200);
      assert.equal(data.jobType, "ACCOUNTANT");
      testSalaryContractId = data.id;
    });

    // ------------------------------------------------------------------------
    // Step 8: Payroll Generation & Disbursement
    // ------------------------------------------------------------------------
    await t.test("8. Generate monthly payroll and disburse payment voucher", async () => {
      const now = new Date();
      const period = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;

      // Generate payroll
      const resGen = await fetch(`${base}/api/v1/superadmin/payroll/generate`, {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie: cookieSuper },
        body: JSON.stringify({
          period,
          schoolId: school.id,
        }),
      });

      assert.equal(resGen.status, 200, "Payroll generation should succeed");
      const dataGen = await resGen.json();
      assert.ok(dataGen.generatedCount >= 1, "At least 1 payroll voucher should be generated");

      // Find our generated voucher
      const record = await prisma.payrollRecord.findFirst({
        where: { salaryContractId: testSalaryContractId, period },
      });
      assert.ok(record, "Payroll record must exist in DB");
      assert.equal(record.status, "DRAFT", "Initial payroll record must be in DRAFT status");
      testPayrollId = record.id;

      // Disburse voucher
      const resPay = await fetch(`${base}/api/v1/superadmin/payroll/${testPayrollId}/pay`, {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie: cookieSuper },
        body: JSON.stringify({
          paymentMethod: "BANK_TRANSFER",
          paymentReference: `REF-PAY-${Date.now()}`,
          notes: "Approved and transferred via central treasury",
        }),
      });

      assert.equal(resPay.status, 200, "Payroll voucher payment should succeed");
      const dataPay = await resPay.json();
      assert.equal(dataPay.status, "PAID", "Voucher status must become PAID");
      assert.ok(dataPay.paidAt, "paidAt timestamp must be recorded");
    });

    // ------------------------------------------------------------------------
    // Step 9: Branch-Level Job Times
    // ------------------------------------------------------------------------
    await t.test("9. Configure Branch-level Job Times / Work Schedules", async () => {
      const resCreate = await fetch(`${base}/api/v1/superadmin/schools/${school.id}/job-times`, {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie: cookieSuper },
        body: JSON.stringify({
          title: "Standard Afternoon Shift",
          startTime: "12:30",
          endTime: "17:30",
          daysOfWeek: "Saturday to Wednesday",
        }),
      });

      assert.equal(resCreate.status, 201, "Branch shift should be created");
      const dataCreate = await resCreate.json();
      assert.ok(dataCreate?.id, "Job time ID must exist");
      assert.equal(dataCreate.title, "Standard Afternoon Shift");

      // Verify list endpoint
      const resList = await fetch(`${base}/api/v1/schools/${school.id}/job-times`, {
        headers: { cookie: cookieSuper },
      });
      assert.equal(resList.status, 200, "List shifts should succeed");
      const dataList = await resList.json();
      assert.ok(Array.isArray(dataList) && dataList.length >= 1, "Must list branch job times");
    });
  } finally {
    // ------------------------------------------------------------------------
    // Cleanup test records
    // ------------------------------------------------------------------------
    try {
      if (testSalaryContractId) {
        await prisma.payrollRecord.deleteMany({ where: { salaryContractId: testSalaryContractId } });
        await prisma.salaryContract.deleteMany({ where: { employeeId: testEmployeeId } });
      }
      if (testAdminId) {
        await prisma.adminSchool.deleteMany({ where: { adminId: testAdminId } });
        const admin = await prisma.schoolAdmin.findUnique({ where: { id: testAdminId } });
        if (admin) {
          await prisma.schoolAdmin.delete({ where: { id: testAdminId } });
          await prisma.inviteToken.deleteMany({ where: { userId: admin.userId } });
          await prisma.user.deleteMany({ where: { id: admin.userId } });
        }
      }
      if (testAccountantId) {
        await prisma.accountantSchool.deleteMany({ where: { accountantId: testAccountantId } });
        const acc = await prisma.accountant.findUnique({ where: { id: testAccountantId } });
        if (acc) {
          await prisma.accountant.delete({ where: { id: testAccountantId } });
          await prisma.inviteToken.deleteMany({ where: { userId: acc.userId } });
          await prisma.user.deleteMany({ where: { id: acc.userId } });
        }
      }
      if (testEmployeeId) {
        await prisma.employee.delete({ where: { id: testEmployeeId } });
      }
      if (testSecondSchoolId) {
        await prisma.adminSchool.deleteMany({ where: { schoolId: testSecondSchoolId } });
        await prisma.accountantSchool.deleteMany({ where: { schoolId: testSecondSchoolId } });
        await prisma.branchJobTime.deleteMany({ where: { schoolId: testSecondSchoolId } });
        await prisma.school.delete({ where: { id: testSecondSchoolId } });
      }
      // Also clean up any added job times for primary school
      await prisma.branchJobTime.deleteMany({
        where: { schoolId: school.id, title: "Standard Afternoon Shift" },
      });
    } catch (e) {
      console.warn("Cleanup warning:", e);
    }
  }
});
