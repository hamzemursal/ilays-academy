import assert from "node:assert/strict";
import test from "node:test";
import { prisma } from "./lib/prisma.js";
import { createApp } from "./app.js";
import { signAccessToken } from "./lib/tokens.js";

function cookieFor(user: { id: string; role: any; schoolId: string | null }) {
  return `emp_access=${signAccessToken({ sub: user.id, role: user.role, schoolId: user.schoolId })}`;
}

test("Employee Operations Test Suite (Documents, Leaves, Evaluations, Analytics & Audit)", async () => {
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

    // 2. Fetch 2 Branches
    const branches = await prisma.school.findMany({
      where: { isActive: true },
      take: 2,
    });
    assert.ok(branches.length >= 2, "At least 2 active branches required");
    const branchA = branches[0];
    const branchB = branches[1];

    const timestamp = Date.now();

    // 3. Create School Admin for Branch A
    const adminUser = await prisma.user.create({
      data: {
        email: `admin.ops.${timestamp}@ilays.test`,
        role: "SCHOOL_ADMIN",
        status: "ACTIVE",
        firstName: "AdminOps",
        lastName: `BranchA_${timestamp}`,
        schoolId: branchA.id,
      },
    });
    const schoolAdminRecord = await prisma.schoolAdmin.create({
      data: {
        publicId: `ADM-O${String(timestamp).slice(-4)}`,
        status: "ACTIVE",
        user: { connect: { id: adminUser.id } },
        organization: { connect: { id: branchA.organizationId } },
        branches: {
          create: {
            schoolId: branchA.id,
            status: "ACTIVE",
          },
        },
      },
    });

    cleanupTasks.push(async () => {
      await prisma.adminSchool.deleteMany({ where: { adminId: schoolAdminRecord.id } });
      await prisma.schoolAdmin.deleteMany({ where: { id: schoolAdminRecord.id } });
      await prisma.user.deleteMany({ where: { id: adminUser.id } });
    });

    const adminCookie = cookieFor({ id: adminUser.id, role: "SCHOOL_ADMIN", schoolId: branchA.id });

    // 4. Create Employee at Branch A
    const empUser = await prisma.user.create({
      data: {
        email: `ops.emp.${timestamp}@ilays.test`,
        role: "STAFF",
        status: "ACTIVE",
        firstName: "Khadija",
        lastName: `Ali_${timestamp}`,
        schoolId: branchA.id,
      },
    });
    const employee = await prisma.employee.create({
      data: {
        employeeCode: `EMP-O${String(timestamp).slice(-4)}`,
        organizationId: branchA.organizationId,
        firstName: "Khadija",
        lastName: `Ali_${timestamp}`,
        phone: `+25261${String(timestamp).slice(-6)}`,
        email: empUser.email,
        status: "ACTIVE",
      },
    });
    const staff = await prisma.staffMember.create({
      data: {
        organizationId: branchA.organizationId,
        schoolId: branchA.id,
        userId: empUser.id,
        employeeId: employee.id,
        publicId: `STF-O${String(timestamp).slice(-4)}`,
        phone: employee.phone!,
        designation: "Finance Assistant",
        isActive: true,
      },
    });

    cleanupTasks.push(async () => {
      await prisma.employeeEvaluation.deleteMany({ where: { employeeId: employee.id } });
      await prisma.employeeLeave.deleteMany({ where: { employeeId: employee.id } });
      await prisma.employeeDocument.deleteMany({ where: { employeeId: employee.id } });
      await prisma.staffMember.deleteMany({ where: { id: staff.id } });
      await prisma.employee.deleteMany({ where: { id: employee.id } });
      await prisma.user.deleteMany({ where: { id: empUser.id } });
    });

    const empCookie = cookieFor({ id: empUser.id, role: "STAFF", schoolId: branchA.id });

    // ==========================================
    // TEST 1: Employee Document Upload & Verification
    // ==========================================
    const fakePdf = Buffer.from("%PDF-1.4 Fake PDF Content for Employee Document Test");
    const formData = new FormData();
    formData.append("kind", "ACADEMIC_DEGREE");
    formData.append("title", "Bachelor of Accounting Degree");
    formData.append("file", new Blob([fakePdf], { type: "application/pdf" }), "degree.pdf");

    const uploadRes = await fetch(`${base}/api/v1/employees/${employee.id}/documents`, {
      method: "POST",
      headers: { Cookie: adminCookie },
      body: formData,
    });
    assert.strictEqual(uploadRes.status, 201, "Document upload should succeed");
    const docData = await uploadRes.json();
    assert.strictEqual(docData.title, "Bachelor of Accounting Degree");
    assert.strictEqual(docData.status, "PENDING");
    assert.strictEqual(docData.kind, "ACADEMIC_DEGREE");

    // Admin verifies document
    const verifyRes = await fetch(`${base}/api/v1/employees/${employee.id}/documents/${docData.id}/verify`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Cookie: adminCookie },
      body: JSON.stringify({ status: "VERIFIED" }),
    });
    assert.strictEqual(verifyRes.status, 200, "Verification should succeed");
    const verifiedData = await verifyRes.json();
    assert.strictEqual(verifiedData.status, "VERIFIED");

    // Employee views own documents via staff portal
    const myDocsRes = await fetch(`${base}/api/v1/staff-portal/my-documents`, {
      headers: { Cookie: empCookie },
    });
    assert.strictEqual(myDocsRes.status, 200);
    const myDocs = await myDocsRes.json();
    assert.ok(myDocs.some((d: any) => d.id === docData.id));

    // ==========================================
    // TEST 2: Employee Leave Management
    // ==========================================
    const leaveRes = await fetch(`${base}/api/v1/branches/${branchA.id}/leaves`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: empCookie },
      body: JSON.stringify({
        employeeId: employee.id,
        schoolId: branchA.id,
        leaveType: "ANNUAL",
        startDate: "2026-12-01",
        endDate: "2026-12-05",
        reason: "Family travel and rest",
      }),
    });
    assert.strictEqual(leaveRes.status, 201, "Leave request submission should succeed");
    const leaveData = await leaveRes.json();
    assert.strictEqual(leaveData.status, "PENDING");
    assert.strictEqual(leaveData.daysCount, 5, "5 days count expected");

    // School Admin approves the leave
    const reviewRes = await fetch(`${base}/api/v1/branches/${branchA.id}/leaves/${leaveData.id}/review`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Cookie: adminCookie },
      body: JSON.stringify({
        status: "APPROVED",
        reviewNotes: "Approved by Branch Principal",
      }),
    });
    assert.strictEqual(reviewRes.status, 200, "Leave approval should succeed");
    const reviewedLeave = await reviewRes.json();
    assert.strictEqual(reviewedLeave.status, "APPROVED");

    // Employee checks own leaves via staff portal
    const myLeavesRes = await fetch(`${base}/api/v1/staff-portal/my-leaves`, {
      headers: { Cookie: empCookie },
    });
    assert.strictEqual(myLeavesRes.status, 200);
    const myLeaves = await myLeavesRes.json();
    assert.ok(myLeaves.some((l: any) => l.id === leaveData.id && l.status === "APPROVED"));

    // ==========================================
    // TEST 3: Employee Performance Management
    // ==========================================
    const evalRes = await fetch(`${base}/api/v1/branches/${branchA.id}/evaluations`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: adminCookie },
      body: JSON.stringify({
        employeeId: employee.id,
        schoolId: branchA.id,
        period: "2025-2026 Term 1",
        rating: 5,
        strengths: "Exceptional attention to financial detail and punctuality",
        areasForImprovement: "Expand Excel macro automation skills",
        goals: "Lead internal fee auditing next term",
      }),
    });
    assert.strictEqual(evalRes.status, 201, "Performance appraisal should be created");
    const evalData = await evalRes.json();
    assert.strictEqual(evalData.rating, 5);
    assert.strictEqual(evalData.status, "SUBMITTED");

    // Employee acknowledges the evaluation
    const ackRes = await fetch(`${base}/api/v1/employees/${employee.id}/evaluations/${evalData.id}/acknowledge`, {
      method: "PATCH",
      headers: { Cookie: empCookie },
    });
    assert.strictEqual(ackRes.status, 200, "Employee acknowledgment should succeed");
    const ackData = await ackRes.json();
    assert.strictEqual(ackData.status, "ACKNOWLEDGED");

    // ==========================================
    // TEST 4: Branch Employee Analytics
    // ==========================================
    const analyticsRes = await fetch(`${base}/api/v1/branches/${branchA.id}/employee-analytics`, {
      headers: { Cookie: adminCookie },
    });
    assert.strictEqual(analyticsRes.status, 200, "Analytics query should succeed");
    const analytics = await analyticsRes.json();
    assert.ok(analytics.workforce.totalActiveEmployees >= 1);
    assert.ok("responsibilities" in analytics);
    assert.ok("attendanceToday" in analytics);

    // ==========================================
    // TEST 5: Branch Audit Logs
    // ==========================================
    const auditRes = await fetch(`${base}/api/v1/branches/${branchA.id}/audit`, {
      headers: { Cookie: adminCookie },
    });
    assert.strictEqual(auditRes.status, 200, "Audit logs query should succeed");
    const auditEvents = await auditRes.json();
    assert.ok(Array.isArray(auditEvents));
    assert.ok(auditEvents.some((e: any) => e.entityType === "EmployeeDocument" || e.entityType === "EmployeeLeave"));

    // ==========================================
    // TEST 6: Branch Isolation Enforcement
    // Admin of Branch A cannot access Branch B analytics or leaves
    // ==========================================
    const crossLeavesRes = await fetch(`${base}/api/v1/branches/${branchB.id}/leaves`, {
      headers: { Cookie: adminCookie },
    });
    assert.strictEqual(crossLeavesRes.status, 403, "School Admin A must not access Branch B leaves");

    const crossAnalyticsRes = await fetch(`${base}/api/v1/branches/${branchB.id}/employee-analytics`, {
      headers: { Cookie: adminCookie },
    });
    assert.strictEqual(crossAnalyticsRes.status, 403, "School Admin A must not access Branch B analytics");

    console.log("All Employee Operations tests passed successfully!");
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
