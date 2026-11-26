import assert from "node:assert/strict";
import test from "node:test";
import { prisma } from "./lib/prisma.js";
import { createApp } from "./app.js";
import { signAccessToken } from "./lib/tokens.js";

function cookieFor(user: { id: string; role: any; schoolId: string | null }) {
  return `emp_access=${signAccessToken({ sub: user.id, role: user.role, schoolId: user.schoolId })}`;
}

test("Guard & Receptionist Visitor Workflow Test Suite", async () => {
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

    // 2. Retrieve 2 Branches
    const branches = await prisma.school.findMany({
      where: { isActive: true },
      take: 2,
    });
    assert.ok(branches.length >= 2, "At least 2 active branches required");
    const branchA = branches[0];
    const branchB = branches[1];

    const timestamp = Date.now();

    // 3. Create Guard Staff in Branch A
    const guardUser = await prisma.user.create({
      data: {
        email: `guard.${timestamp}@ilays.test`,
        role: "STAFF",
        status: "ACTIVE",
        firstName: "Ahmed",
        lastName: `Guard_${timestamp}`,
        schoolId: branchA.id,
      },
    });
    const guardEmployee = await prisma.employee.create({
      data: {
        employeeCode: `EMP-G${String(timestamp).slice(-4)}`,
        organizationId: branchA.organizationId,
        firstName: "Ahmed",
        lastName: `Guard_${timestamp}`,
        phone: `+25261${String(timestamp).slice(-6)}`,
        email: guardUser.email,
        status: "ACTIVE",
      },
    });
    const guardStaff = await prisma.staffMember.create({
      data: {
        organizationId: branchA.organizationId,
        schoolId: branchA.id,
        userId: guardUser.id,
        employeeId: guardEmployee.id,
        publicId: `STF-G${String(timestamp).slice(-4)}`,
        phone: guardEmployee.phone!,
        designation: "Security Officer",
        isActive: true,
      },
    });
    const guardAssignment = await prisma.employeeAssignment.create({
      data: {
        employeeId: guardEmployee.id,
        schoolId: branchA.id,
        responsibility: "GUARD",
        status: "ACTIVE",
        originalEmployeeCode: guardEmployee.employeeCode!,
      },
    });

    cleanupTasks.push(async () => {
      await prisma.employeeAssignment.deleteMany({ where: { employeeId: guardEmployee.id } });
      await prisma.staffMember.deleteMany({ where: { id: guardStaff.id } });
      await prisma.employee.deleteMany({ where: { id: guardEmployee.id } });
      await prisma.user.deleteMany({ where: { id: guardUser.id } });
    });

    const guardCookie = cookieFor({ id: guardUser.id, role: "STAFF", schoolId: branchA.id });

    // 4. Create Receptionist Staff in Branch A
    const recepUser = await prisma.user.create({
      data: {
        email: `recep.${timestamp}@ilays.test`,
        role: "STAFF",
        status: "ACTIVE",
        firstName: "Fadumo",
        lastName: `Recep_${timestamp}`,
        schoolId: branchA.id,
      },
    });
    const recepEmployee = await prisma.employee.create({
      data: {
        employeeCode: `EMP-R${String(timestamp).slice(-4)}`,
        organizationId: branchA.organizationId,
        firstName: "Fadumo",
        lastName: `Recep_${timestamp}`,
        phone: `+25262${String(timestamp).slice(-6)}`,
        email: recepUser.email,
        status: "ACTIVE",
      },
    });
    const recepStaff = await prisma.staffMember.create({
      data: {
        organizationId: branchA.organizationId,
        schoolId: branchA.id,
        userId: recepUser.id,
        employeeId: recepEmployee.id,
        publicId: `STF-R${String(timestamp).slice(-4)}`,
        phone: recepEmployee.phone!,
        designation: "Front Desk Officer",
        isActive: true,
      },
    });
    const recepAssignment = await prisma.employeeAssignment.create({
      data: {
        employeeId: recepEmployee.id,
        schoolId: branchA.id,
        responsibility: "RECEPTIONIST",
        status: "ACTIVE",
        originalEmployeeCode: recepEmployee.employeeCode!,
      },
    });

    cleanupTasks.push(async () => {
      await prisma.employeeAssignment.deleteMany({ where: { employeeId: recepEmployee.id } });
      await prisma.staffMember.deleteMany({ where: { id: recepStaff.id } });
      await prisma.employee.deleteMany({ where: { id: recepEmployee.id } });
      await prisma.user.deleteMany({ where: { id: recepUser.id } });
    });

    const recepCookie = cookieFor({ id: recepUser.id, role: "STAFF", schoolId: branchA.id });

    // 5. Create Staff without Guard or Receptionist assignment
    const plainStaffUser = await prisma.user.create({
      data: {
        email: `plain.${timestamp}@ilays.test`,
        role: "STAFF",
        status: "ACTIVE",
        firstName: "General",
        lastName: `Staff_${timestamp}`,
        schoolId: branchA.id,
      },
    });
    const plainEmployee = await prisma.employee.create({
      data: {
        employeeCode: `EMP-P${String(timestamp).slice(-4)}`,
        organizationId: branchA.organizationId,
        firstName: "General",
        lastName: `Staff_${timestamp}`,
        phone: `+25261${String(timestamp).slice(-6)}`,
        email: plainStaffUser.email,
        status: "ACTIVE",
      },
    });
    const plainStaff = await prisma.staffMember.create({
      data: {
        organizationId: branchA.organizationId,
        schoolId: branchA.id,
        userId: plainStaffUser.id,
        employeeId: plainEmployee.id,
        publicId: `STF-P${String(timestamp).slice(-4)}`,
        phone: `+25261${String(timestamp).slice(-6)}`,
        designation: "General Assistant",
        isActive: true,
      },
    });

    cleanupTasks.push(async () => {
      await prisma.staffMember.deleteMany({ where: { id: plainStaff.id } });
      await prisma.employee.deleteMany({ where: { id: plainEmployee.id } });
      await prisma.user.deleteMany({ where: { id: plainStaffUser.id } });
    });

    const plainStaffCookie = cookieFor({ id: plainStaffUser.id, role: "STAFF", schoolId: branchA.id });

    // ==========================================
    // TEST 1: Receptionist registers EXPECTED visitor (Appointment)
    // ==========================================
    const expectedRes = await fetch(`${base}/api/v1/visitors`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: recepCookie },
      body: JSON.stringify({
        schoolId: branchA.id,
        visitorName: "Hassan Mohamed",
        phone: "+252615551122",
        nationalId: "SOM-998877",
        purpose: "Parent-Teacher Meeting with Principal",
        hostPersonName: "Principal Dahir",
        status: "EXPECTED",
        expectedAt: new Date(Date.now() + 3600000).toISOString(),
        notes: "Scheduled appointment for Grade 9 transfer inquiry",
      }),
    });
    assert.strictEqual(expectedRes.status, 201, "Expected appointment should be created");
    const expectedData = await expectedRes.json();
    assert.strictEqual(expectedData.status, "EXPECTED");
    assert.strictEqual(expectedData.visitorName, "Hassan Mohamed");
    assert.strictEqual(expectedData.schoolId, branchA.id);
    const expectedVisitorId = expectedData.id;

    // Track for cleanup
    cleanupTasks.push(async () => {
      await prisma.visitorLog.deleteMany({ where: { id: expectedVisitorId } });
    });

    // ==========================================
    // TEST 2: Guard registers Walk-in visitor (CHECKED_IN directly)
    // ==========================================
    const walkInRes = await fetch(`${base}/api/v1/visitors`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: guardCookie },
      body: JSON.stringify({
        schoolId: branchA.id,
        visitorName: "Ali Warsame",
        phone: "+252615553344",
        purpose: "Maintenance Inspection",
        hostPersonName: "Operations Manager",
        status: "CHECKED_IN",
        notes: "Electrician for main generator inspection",
      }),
    });
    assert.strictEqual(walkInRes.status, 201, "Walk-in visitor should be checked in directly");
    const walkInData = await walkInRes.json();
    assert.strictEqual(walkInData.status, "CHECKED_IN");
    assert.strictEqual(walkInData.guardInUserId, guardUser.id, "Guard user id must be logged on check-in");
    assert.ok(walkInData.checkInAt, "checkInAt timestamp must be recorded");
    const walkInVisitorId = walkInData.id;

    cleanupTasks.push(async () => {
      await prisma.visitorLog.deleteMany({ where: { id: walkInVisitorId } });
    });

    // ==========================================
    // TEST 3: Guard checks in the EXPECTED visitor
    // ==========================================
    const checkInRes = await fetch(`${base}/api/v1/visitors/${expectedVisitorId}/check-in`, {
      method: "POST",
      headers: { Cookie: guardCookie },
    });
    assert.strictEqual(checkInRes.status, 200, "Guard should successfully check-in expected visitor");
    const checkInData = await checkInRes.json();
    assert.strictEqual(checkInData.visitor.status, "CHECKED_IN");
    assert.strictEqual(checkInData.visitor.guardInUserId, guardUser.id);
    assert.ok(checkInData.visitor.checkInAt);

    // ==========================================
    // TEST 4: Receptionist checks out the visitor
    // ==========================================
    const checkOutRes = await fetch(`${base}/api/v1/visitors/${expectedVisitorId}/check-out`, {
      method: "POST",
      headers: { Cookie: recepCookie },
    });
    assert.strictEqual(checkOutRes.status, 200, "Receptionist should check out the visitor");
    const checkOutData = await checkOutRes.json();
    assert.strictEqual(checkOutData.visitor.status, "CHECKED_OUT");
    assert.strictEqual(checkOutData.visitor.guardOutUserId, recepUser.id);
    assert.ok(checkOutData.visitor.checkOutAt);

    // Cannot check out again
    const doubleCheckOutRes = await fetch(`${base}/api/v1/visitors/${expectedVisitorId}/check-out`, {
      method: "POST",
      headers: { Cookie: guardCookie },
    });
    assert.strictEqual(doubleCheckOutRes.status, 400, "Cannot check out an already checked-out visitor");

    // ==========================================
    // TEST 5: Receptionist schedules and cancels an appointment
    // ==========================================
    const toCancelRes = await fetch(`${base}/api/v1/visitors`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: recepCookie },
      body: JSON.stringify({
        schoolId: branchA.id,
        visitorName: "Khadra Yusuf",
        phone: "+252615559988",
        purpose: "Document Collection",
        status: "EXPECTED",
      }),
    });
    const toCancelData = await toCancelRes.json();
    const cancelTargetId = toCancelData.id;

    cleanupTasks.push(async () => {
      await prisma.visitorLog.deleteMany({ where: { id: cancelTargetId } });
    });

    const cancelRes = await fetch(`${base}/api/v1/visitors/${cancelTargetId}/cancel`, {
      method: "POST",
      headers: { Cookie: recepCookie },
    });
    assert.strictEqual(cancelRes.status, 200, "Appointment should be cancelled successfully");
    const cancelData = await cancelRes.json();
    assert.strictEqual(cancelData.visitor.status, "CANCELLED");

    // ==========================================
    // TEST 6: Search & Filter Visitors
    // ==========================================
    const searchRes = await fetch(
      `${base}/api/v1/visitors?schoolId=${branchA.id}&q=Hassan&status=CHECKED_OUT`,
      { headers: { Cookie: guardCookie } }
    );
    assert.strictEqual(searchRes.status, 200);
    const searchData = await searchRes.json();
    assert.ok(Array.isArray(searchData));
    assert.ok(searchData.some((v: any) => v.visitorName.includes("Hassan")));

    // ==========================================
    // TEST 7: Branch Isolation
    // Guard of Branch A tries to access Branch B visitor logs
    // ==========================================
    const crossBranchRes = await fetch(
      `${base}/api/v1/visitors?schoolId=${branchB.id}`,
      { headers: { Cookie: guardCookie } }
    );
    assert.strictEqual(
      crossBranchRes.status,
      403,
      "Guard from Branch A must not access Branch B visitor logs"
    );

    // Guard of Branch A tries to register visitor in Branch B
    const crossRegisterRes = await fetch(`${base}/api/v1/visitors`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: guardCookie },
      body: JSON.stringify({
        schoolId: branchB.id,
        visitorName: "Unauthorized Visitor",
        phone: "+252610000000",
        purpose: "Cross branch test",
      }),
    });
    assert.strictEqual(
      crossRegisterRes.status,
      403,
      "Guard from Branch A must not register visitors in Branch B"
    );

    // ==========================================
    // TEST 8: Unauthorized staff access rejection
    // ==========================================
    const unauthRes = await fetch(
      `${base}/api/v1/visitors?schoolId=${branchA.id}`,
      { headers: { Cookie: plainStaffCookie } }
    );
    assert.strictEqual(
      unauthRes.status,
      403,
      "Staff without active GUARD or RECEPTIONIST assignment must be denied"
    );

    // ==========================================
    // TEST 9: Revocation Enforcement
    // Revoking Guard's assignment immediately revokes access
    // ==========================================
    await prisma.employeeAssignment.update({
      where: { id: guardAssignment.id },
      data: { status: "INACTIVE" },
    });

    const revokedRes = await fetch(
      `${base}/api/v1/visitors?schoolId=${branchA.id}`,
      { headers: { Cookie: guardCookie } }
    );
    assert.strictEqual(
      revokedRes.status,
      403,
      "Immediately denied after assignment is revoked/marked INACTIVE"
    );

    // ==========================================
    // TEST 10: Super Admin global access
    // ==========================================
    const superListRes = await fetch(
      `${base}/api/v1/visitors?schoolId=${branchA.id}`,
      { headers: { Cookie: superCookie } }
    );
    assert.strictEqual(superListRes.status, 200, "Super Admin retains global access to visitor logs");

    console.log("All Guard & Receptionist visitor tests passed successfully!");
  } finally {
    for (const cleanup of cleanupTasks.reverse()) {
      try {
        await cleanup();
      } catch (err) {
        console.error("Cleanup error:", err);
      }
    }
    server.close();
  }
});
