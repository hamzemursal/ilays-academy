import assert from "node:assert/strict";
import test from "node:test";
import { prisma } from "./lib/prisma.js";
import { createApp } from "./app.js";
import { signAccessToken } from "./lib/tokens.js";
import { nextEmployeeCode } from "./routes/employeeManagement.js";

function cookieFor(user: { id: string; role: any; schoolId: string | null }) {
  return `emp_access=${signAccessToken({ sub: user.id, role: user.role, schoolId: user.schoolId })}`;
}

test("Employee Management — Master End-to-End Lifecycle & Quality Assurance Suite", async (t) => {
  const app = createApp();
  const server = app.listen(0);
  const port = (server.address() as any).port;
  const base = `http://localhost:${port}`;

  const cleanupTasks: Array<() => Promise<void>> = [];

  try {
    // ------------------------------------------------------------------------
    // SETUP: System Super Admin and 2 Independent Branches
    // ------------------------------------------------------------------------
    const superAdmin = await prisma.user.findFirst({
      where: { role: "SUPER_ADMIN", status: "ACTIVE" },
    });
    assert.ok(superAdmin, "Super Admin user required");
    const superCookie = cookieFor({ id: superAdmin.id, role: "SUPER_ADMIN", schoolId: null });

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
    assert.ok(branches.length >= 2, "At least 2 active branches required for multi-branch lifecycle");
    const branchA = branches[0];
    const branchB = branches[1];

    const currentYearA = branchA.academicYears[0];
    assert.ok(currentYearA && currentYearA.classes.length >= 2, "Branch A must have at least 2 classes in current year");
    const classA1 = currentYearA.classes[0];
    const classA2 = currentYearA.classes[1];
    const sectionA1 = classA1.sections[0];
    const sectionA2 = classA2.sections[0];
    assert.ok(sectionA1 && sectionA2, "Branch A sections required");

    const timestamp = Date.now();

    // Create a 3rd temporary branch for strict cross-branch unauthorized tests
    const branchC = await prisma.school.create({
      data: {
        name: `Isolated Branch C ${timestamp}`,
        organizationId: branchA.organizationId,
        code: `BRC-${String(timestamp).slice(-4)}`,
        type: branchA.type || "SECONDARY_ONLY",
        isActive: true,
      },
    });

    // Create School Admin A for Branch A
    const adminUserA = await prisma.user.create({
      data: {
        email: `adminA.e2e.${timestamp}@ilays.test`,
        role: "SCHOOL_ADMIN",
        status: "ACTIVE",
        firstName: "AdminA",
        lastName: `E2E_${timestamp}`,
        schoolId: branchA.id,
      },
    });
    const schoolAdminA = await prisma.schoolAdmin.create({
      data: {
        publicId: `ADM-EA${String(timestamp).slice(-4)}`,
        status: "ACTIVE",
        user: { connect: { id: adminUserA.id } },
        organization: { connect: { id: branchA.organizationId } },
        branches: {
          create: {
            schoolId: branchA.id,
            status: "ACTIVE",
          },
        },
      },
    });

    // Create School Admin B for Branch B (for isolation validation)
    const adminUserB = await prisma.user.create({
      data: {
        email: `adminB.e2e.${timestamp}@ilays.test`,
        role: "SCHOOL_ADMIN",
        status: "ACTIVE",
        firstName: "AdminB",
        lastName: `E2E_${timestamp}`,
        schoolId: branchB.id,
      },
    });
    const schoolAdminB = await prisma.schoolAdmin.create({
      data: {
        publicId: `ADM-EB${String(timestamp).slice(-4)}`,
        status: "ACTIVE",
        user: { connect: { id: adminUserB.id } },
        organization: { connect: { id: branchB.organizationId } },
        branches: {
          create: {
            schoolId: branchB.id,
            status: "ACTIVE",
          },
        },
      },
    });

    cleanupTasks.push(async () => {
      await prisma.school.deleteMany({ where: { id: branchC.id } });
      await prisma.adminSchool.deleteMany({ where: { adminId: { in: [schoolAdminA.id, schoolAdminB.id] } } });
      await prisma.schoolAdmin.deleteMany({ where: { id: { in: [schoolAdminA.id, schoolAdminB.id] } } });
      await prisma.user.deleteMany({ where: { id: { in: [adminUserA.id, adminUserB.id] } } });
    });

    const adminCookieA = cookieFor({ id: adminUserA.id, role: "SCHOOL_ADMIN", schoolId: branchA.id });
    const adminCookieB = cookieFor({ id: adminUserB.id, role: "SCHOOL_ADMIN", schoolId: branchB.id });

    // ------------------------------------------------------------------------
    // STEP 1: Create Employee with Permanent EMP-XXXXX Identifier
    // ------------------------------------------------------------------------
    let empCode = "";
    await prisma.$transaction(async (tx) => {
      empCode = await nextEmployeeCode(tx, branchA.organizationId);
    });
    assert.match(empCode, /^EMP-\d{5}$/, "Permanent EMP-XXXXX format verified");

    const empUser = await prisma.user.create({
      data: {
        email: `hassan.e2e.${timestamp}@ilays.test`,
        role: "STAFF",
        status: "ACTIVE",
        firstName: "Hassan",
        lastName: `E2E_${timestamp}`,
        schoolId: branchA.id,
      },
    });

    const employee = await prisma.employee.create({
      data: {
        employeeCode: empCode,
        organizationId: branchA.organizationId,
        firstName: "Hassan",
        middleName: "Omar",
        lastName: `E2E_${timestamp}`,
        phone: `+25261${String(timestamp).slice(-6)}`,
        email: empUser.email,
        nationalId: `NID-${timestamp}`,
        status: "ACTIVE",
      },
    });

    const staffMember = await prisma.staffMember.create({
      data: {
        organizationId: branchA.organizationId,
        schoolId: branchA.id,
        userId: empUser.id,
        employeeId: employee.id,
        publicId: `STF-E${String(timestamp).slice(-4)}`,
        phone: employee.phone!,
        designation: "Multi-Branch Officer",
        isActive: true,
      },
    });

    let createdVisitorIds: string[] = [];

    cleanupTasks.push(async () => {
      if (createdVisitorIds.length > 0) {
        await prisma.visitorLog.deleteMany({ where: { id: { in: createdVisitorIds } } });
      }
      await prisma.employeeAttendance.deleteMany({ where: { employeeId: employee.id } });
      await prisma.employeeSchedule.deleteMany({ where: { employeeId: employee.id } });
      await prisma.employeeEvaluation.deleteMany({ where: { employeeId: employee.id } });
      await prisma.employeeLeave.deleteMany({ where: { employeeId: employee.id } });
      await prisma.employeeDocument.deleteMany({ where: { employeeId: employee.id } });
      await prisma.employeeAssignment.deleteMany({ where: { employeeId: employee.id } });
      await prisma.staffMember.deleteMany({ where: { id: staffMember.id } });
      await prisma.employee.deleteMany({ where: { id: employee.id } });
      await prisma.user.deleteMany({ where: { id: empUser.id } });
    });

    const empCookie = cookieFor({ id: empUser.id, role: "STAFF", schoolId: branchA.id });

    await t.test("Step 1: Permanent EMP-XXXXX identity consolidation verified", async () => {
      assert.ok(employee.id);
      assert.equal(employee.employeeCode, empCode);
      assert.equal(staffMember.employeeId, employee.id);

      // Verify staff listing displays EMP-XXXXX as primary identifier
      const listRes = await fetch(`${base}/api/v1/staff`, {
        headers: { Cookie: adminCookieA },
      });
      assert.equal(listRes.status, 200);
      const staffList = await listRes.json();
      const myStaff = staffList.find((s: any) => s.id === staffMember.id);
      assert.ok(myStaff, "Staff member found in branch listing");
      assert.equal(myStaff.publicId, empCode, "EMP-XXXXX must be primary displayed ID");
      assert.equal(myStaff.employeeId, employee.id);
    });

    // ------------------------------------------------------------------------
    // STEP 2: Multi-Branch Responsibilities (GUARD in A, RECEPTIONIST in B, ATTENDANCE in A)
    // ------------------------------------------------------------------------
    let guardAsgnId = "";
    let recepAsgnId = "";
    let attendAsgnId = "";

    await t.test("Step 2: Assign Multi-Branch Responsibilities", async () => {
      // 2a. Assign GUARD in Branch A
      const guardRes = await fetch(`${base}/api/v1/branch-assignments`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: adminCookieA },
        body: JSON.stringify({
          employeeId: employee.id,
          schoolId: branchA.id,
          responsibility: "GUARD",
        }),
      });
      assert.equal(guardRes.status, 201, "GUARD assignment creation should succeed");
      const guardData = await guardRes.json();
      guardAsgnId = guardData.id;
      assert.equal(guardData.responsibility, "GUARD");
      assert.equal(guardData.status, "ACTIVE");

      // 2b. Assign RECEPTIONIST in Branch B
      const recepRes = await fetch(`${base}/api/v1/branch-assignments`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: adminCookieB },
        body: JSON.stringify({
          employeeId: employee.id,
          schoolId: branchB.id,
          responsibility: "RECEPTIONIST",
        }),
      });
      assert.equal(recepRes.status, 201, "RECEPTIONIST assignment in Branch B should succeed");
      const recepData = await recepRes.json();
      recepAsgnId = recepData.id;

      // 2c. Assign Scoped ATTENDANCE in Branch A for classA1 only
      const attendRes = await fetch(`${base}/api/v1/branch-assignments`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: adminCookieA },
        body: JSON.stringify({
          employeeId: employee.id,
          schoolId: branchA.id,
          responsibility: "ATTENDANCE",
          allClasses: false,
          assignedClassIds: [classA1.id],
        }),
      });
      assert.equal(attendRes.status, 201, "Scoped ATTENDANCE assignment in Branch A should succeed");
      const attendData = await attendRes.json();
      attendAsgnId = attendData.id;
      assert.equal(attendData.allClasses, false);
      assert.deepEqual(attendData.assignedClassIds, [classA1.id]);
    });

    // ------------------------------------------------------------------------
    // STEP 3: Fine-Grained Module Authorization & Branch Isolation
    // ------------------------------------------------------------------------
    await t.test("Step 3: Module authorization and branch isolation enforcement", async () => {
      // 3a. Guard walk-in registration allowed in Branch A (where employee is assigned GUARD)
      const checkInRes = await fetch(`${base}/api/v1/visitors`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: empCookie },
        body: JSON.stringify({
          schoolId: branchA.id,
          visitorName: "Visitor Alpha",
          phone: "+252615000001",
          purpose: "Parent Teacher Meeting",
          hostPersonName: "Teacher Dahir",
          status: "CHECKED_IN",
        }),
      });
      assert.equal(checkInRes.status, 201, "Guard check-in in Branch A should succeed");
      const visitorLog = await checkInRes.json();
      assert.equal(visitorLog.status, "CHECKED_IN");
      assert.equal(visitorLog.guardInUserId, empUser.id);
      createdVisitorIds.push(visitorLog.id);

      // 3b. Guard/Receptionist action strictly FORBIDDEN in Branch C (where employee has NO assignment)
      const checkInResC = await fetch(`${base}/api/v1/visitors`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: empCookie },
        body: JSON.stringify({
          schoolId: branchC.id,
          visitorName: "Visitor Gamma",
          phone: "+252615000003",
          purpose: "Unapproved Branch Entry",
          status: "CHECKED_IN",
        }),
      });
      assert.equal(checkInResC.status, 403, "Visitor registration in unauthorized Branch C must be rejected with 403");

      // 3c. Employee without FINANCE responsibility cannot access Finance records (403)
      const finRes = await fetch(`${base}/api/v1/fees`, {
        headers: { Cookie: empCookie },
      });
      assert.equal(finRes.status, 403, "Finance access without active FINANCE responsibility must be 403");

      // 3d. Attendance scoping: Class A1 allowed, Class A2 forbidden
      const optionsRes = await fetch(`${base}/api/v1/attendance/options`, {
        headers: { Cookie: empCookie },
      });
      assert.equal(optionsRes.status, 200);
      const optionsData = await optionsRes.json();
      const schoolClasses = optionsData.schools?.find((s: any) => s.id === branchA.id)?.classes || optionsData.schools?.[0]?.classes || [];
      const hasClass1 = schoolClasses.some((c: any) => c.id === classA1.id);
      const hasClass2 = schoolClasses.some((c: any) => c.id === classA2.id);
      assert.ok(hasClass1, "Class A1 must be included in authorized classes");
      assert.ok(!hasClass2, "Class A2 must NOT be included in authorized classes");

      // Verify direct attendance sheet access enforcement
      const sheetA1Res = await fetch(`${base}/api/v1/attendance-sheet?sectionId=${sectionA1.id}&date=2026-11-20&session=MORNING`, {
        headers: { Cookie: empCookie },
      });
      assert.equal(sheetA1Res.status, 200, "Authorized section access should return 200");

      const sheetA2Res = await fetch(`${base}/api/v1/attendance-sheet?sectionId=${sectionA2.id}&date=2026-11-20&session=MORNING`, {
        headers: { Cookie: empCookie },
      });
      assert.equal(sheetA2Res.status, 403, "Unauthorized section access must be rejected with 403");
    });

    // ------------------------------------------------------------------------
    // STEP 4: Shifts & Work Schedules (with Overlap Prevention)
    // ------------------------------------------------------------------------
    let shiftAId = "";
    let shiftBId = "";
    let schedAId = "";

    await t.test("Step 4: Shift creation and schedule assignment with multi-branch conflict check", async () => {
      // 4a. Admin A creates Morning Shift in Branch A (SAT-WED 07:00 - 13:00)
      const shiftARes = await fetch(`${base}/api/v1/branches/${branchA.id}/job-times`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: adminCookieA },
        body: JSON.stringify({
          title: "Morning Security & Operations",
          responsibility: "GUARD",
          startTime: "07:00",
          endTime: "13:00",
          daysOfWeek: "SAT,SUN,MON,TUE,WED",
        }),
      });
      assert.equal(shiftARes.status, 201);
      const shiftAData = await shiftARes.json();
      shiftAId = shiftAData.id;

      // 4b. Admin B creates Shift in Branch B (THU, FRI 13:00 - 18:00)
      const shiftBRes = await fetch(`${base}/api/v1/branches/${branchB.id}/job-times`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: adminCookieB },
        body: JSON.stringify({
          title: "Reception Weekend Shift",
          responsibility: "RECEPTIONIST",
          startTime: "13:00",
          endTime: "18:00",
          daysOfWeek: "THU,FRI",
        }),
      });
      assert.equal(shiftBRes.status, 201);
      const shiftBData = await shiftBRes.json();
      shiftBId = shiftBData.id;

      cleanupTasks.push(async () => {
        await prisma.employeeSchedule.deleteMany({ where: { employeeId: employee.id } });
        await prisma.branchJobTime.deleteMany({ where: { id: { in: [shiftAId, shiftBId] } } });
      });

      // 4c. Assign Schedule A to employee
      const assignSchedResA = await fetch(`${base}/api/v1/branches/${branchA.id}/schedules`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: adminCookieA },
        body: JSON.stringify({
          employeeId: employee.id,
          jobTimeId: shiftAId,
          assignmentId: guardAsgnId,
          daysOfWeek: "SAT,SUN,MON,TUE,WED",
          startDate: "2026-11-01",
        }),
      });
      assert.equal(assignSchedResA.status, 201);
      const schedAData = await assignSchedResA.json();
      schedAId = schedAData.id;

      // 4d. Attempt conflicting schedule assignment in Branch B (overlapping MON 10:00 - 15:00)
      const conflictShift = await prisma.branchJobTime.create({
        data: {
          schoolId: branchB.id,
          title: "Conflicting Midday Shift",
          daysOfWeek: "MON,TUE",
          startTime: "10:00",
          endTime: "15:00",
        },
      });

      const conflictAssignRes = await fetch(`${base}/api/v1/branches/${branchB.id}/schedules`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: adminCookieB },
        body: JSON.stringify({
          employeeId: employee.id,
          jobTimeId: conflictShift.id,
          assignmentId: recepAsgnId,
          daysOfWeek: "MON,TUE",
          startDate: "2026-11-01",
        }),
      });
      assert.equal(conflictAssignRes.status, 400, "Cross-branch overlapping schedule must be rejected with 400");
      const conflictJson = await conflictAssignRes.json();
      assert.ok(conflictJson.message.includes("Schedule conflict"));

      // Clean up the temporary conflicting shift
      await prisma.branchJobTime.delete({ where: { id: conflictShift.id } });

      // 4e. Assign non-conflicting shift in Branch B (THU, FRI) -> Should succeed!
      const assignSchedResB = await fetch(`${base}/api/v1/branches/${branchB.id}/schedules`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: adminCookieB },
        body: JSON.stringify({
          employeeId: employee.id,
          jobTimeId: shiftBId,
          assignmentId: recepAsgnId,
          daysOfWeek: "THU,FRI",
          startDate: "2026-11-01",
        }),
      });
      assert.equal(assignSchedResB.status, 201, "Non-conflicting multi-branch schedule should succeed");
    });

    // ------------------------------------------------------------------------
    // STEP 5: Employee Clock-In & Clock-Out via Portal
    // ------------------------------------------------------------------------
    await t.test("Step 5: Employee Clock-in & Clock-out with attendance metrics", async () => {
      // 5a. Clock In
      const clockInRes = await fetch(`${base}/api/v1/staff-portal/clock-in`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: empCookie },
        body: JSON.stringify({
          schoolId: branchA.id,
          notes: "On-time arrival at Main Gate",
        }),
      });
      assert.equal(clockInRes.status, 200, "Clock-in should succeed");
      const clockInData = await clockInRes.json();
      assert.ok(clockInData.attendance?.checkInTime, "Check-in time must be recorded");
      assert.ok(["PRESENT", "LATE"].includes(clockInData.attendance?.status), "Status should be valid");

      // 5b. Clock Out
      const clockOutRes = await fetch(`${base}/api/v1/staff-portal/clock-out`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: empCookie },
        body: JSON.stringify({
          schoolId: branchA.id,
          notes: "End of shift handover completed",
        }),
      });
      assert.equal(clockOutRes.status, 200, "Clock-out should succeed");
      const clockOutData = await clockOutRes.json();
      assert.ok(clockOutData.attendance?.checkOutTime, "Check-out time must be recorded");
      assert.ok(clockOutData.attendance?.workedMinutes !== undefined, "Worked minutes computed");

      // 5c. School Admin verifies attendance record
      const adminAttRes = await fetch(`${base}/api/v1/branches/${branchA.id}/employee-attendance?employeeId=${employee.id}`, {
        headers: { Cookie: adminCookieA },
      });
      assert.equal(adminAttRes.status, 200);
      const attList = await adminAttRes.json();
      assert.ok(attList.length >= 1, "Admin should see recorded employee shift attendance");
    });

    // ------------------------------------------------------------------------
    // STEP 6: Leave Management (Submit, Review, Portal Check)
    // ------------------------------------------------------------------------
    let leaveId = "";
    await t.test("Step 6: Leave request submission, approval & portal status check", async () => {
      // 6a. Employee submits leave request
      const leaveRes = await fetch(`${base}/api/v1/branches/${branchA.id}/leaves`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: empCookie },
        body: JSON.stringify({
          employeeId: employee.id,
          schoolId: branchA.id,
          leaveType: "ANNUAL",
          startDate: "2026-12-10",
          endDate: "2026-12-14",
          reason: "Annual family holiday",
        }),
      });
      assert.equal(leaveRes.status, 201, "Leave request submission should succeed");
      const leaveData = await leaveRes.json();
      leaveId = leaveData.id;
      assert.equal(leaveData.status, "PENDING");
      assert.equal(leaveData.daysCount, 5);

      // 6b. School Admin A reviews and approves leave
      const reviewRes = await fetch(`${base}/api/v1/branches/${branchA.id}/leaves/${leaveId}/review`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Cookie: adminCookieA },
        body: JSON.stringify({
          status: "APPROVED",
          reviewNotes: "Approved by Principal",
        }),
      });
      assert.equal(reviewRes.status, 200, "Leave approval should succeed");
      const reviewedLeave = await reviewRes.json();
      assert.equal(reviewedLeave.status, "APPROVED");

      // 6c. Employee verifies approved status in portal
      const myLeavesRes = await fetch(`${base}/api/v1/staff-portal/my-leaves`, {
        headers: { Cookie: empCookie },
      });
      assert.equal(myLeavesRes.status, 200);
      const myLeaves = await myLeavesRes.json();
      const targetLeave = myLeaves.find((l: any) => l.id === leaveId);
      assert.ok(targetLeave, "Approved leave found in employee portal");
      assert.equal(targetLeave.status, "APPROVED");
    });

    // ------------------------------------------------------------------------
    // STEP 7: Employee Document Management (Upload, Verify, Portal View)
    // ------------------------------------------------------------------------
    let docId = "";
    await t.test("Step 7: Employee document upload, admin verification, and portal access", async () => {
      const dummyPdf = Buffer.from("%PDF-1.4 E2E Document Verification Sample");
      const form = new FormData();
      form.append("kind", "CONTRACT_AGREEMENT");
      form.append("title", "Employment Contract 2026-2027");
      form.append("file", new Blob([dummyPdf], { type: "application/pdf" }), "contract.pdf");

      const uploadRes = await fetch(`${base}/api/v1/employees/${employee.id}/documents`, {
        method: "POST",
        headers: { Cookie: adminCookieA },
        body: form,
      });
      assert.equal(uploadRes.status, 201, "Document upload should return 201");
      const docData = await uploadRes.json();
      docId = docData.id;
      assert.equal(docData.title, "Employment Contract 2026-2027");
      assert.equal(docData.status, "PENDING");

      // Admin A verifies document
      const verifyRes = await fetch(`${base}/api/v1/employees/${employee.id}/documents/${docId}/verify`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Cookie: adminCookieA },
        body: JSON.stringify({ status: "VERIFIED" }),
      });
      assert.equal(verifyRes.status, 200, "Document verification should succeed");
      const verifiedData = await verifyRes.json();
      assert.equal(verifiedData.status, "VERIFIED");

      // Employee views verified document in portal
      const myDocsRes = await fetch(`${base}/api/v1/staff-portal/my-documents`, {
        headers: { Cookie: empCookie },
      });
      assert.equal(myDocsRes.status, 200);
      const myDocs = await myDocsRes.json();
      const verifiedDoc = myDocs.find((d: any) => d.id === docId);
      assert.ok(verifiedDoc, "Verified document visible to employee");
      assert.equal(verifiedDoc.status, "VERIFIED");
    });

    // ------------------------------------------------------------------------
    // STEP 8: Performance Evaluation & Employee Acknowledgment
    // ------------------------------------------------------------------------
    let evalId = "";
    await t.test("Step 8: Performance appraisal and employee acknowledgment workflow", async () => {
      const evalRes = await fetch(`${base}/api/v1/branches/${branchA.id}/evaluations`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: adminCookieA },
        body: JSON.stringify({
          employeeId: employee.id,
          schoolId: branchA.id,
          period: "Term 1 2026",
          rating: 5,
          strengths: "Exceptional diligence, outstanding punctuality, seamless multi-branch coordination.",
          areasForImprovement: "None at this time.",
          goals: "Lead front-of-house training next term.",
        }),
      });
      assert.equal(evalRes.status, 201, "Performance evaluation creation should succeed");
      const evalData = await evalRes.json();
      evalId = evalData.id;
      assert.equal(evalData.rating, 5);
      assert.equal(evalData.status, "SUBMITTED");

      // Employee acknowledges evaluation in portal
      const ackRes = await fetch(`${base}/api/v1/employees/${employee.id}/evaluations/${evalId}/acknowledge`, {
        method: "PATCH",
        headers: { Cookie: empCookie },
      });
      assert.equal(ackRes.status, 200, "Evaluation acknowledgment should succeed");
      const ackData = await ackRes.json();
      assert.equal(ackData.status, "ACKNOWLEDGED");
      assert.ok(ackData.acknowledgedAt);
    });

    // ------------------------------------------------------------------------
    // STEP 9: Unified Employee Portal Self-Service
    // ------------------------------------------------------------------------
    await t.test("Step 9: Consolidated Employee Portal profile and schedule", async () => {
      const profileRes = await fetch(`${base}/api/v1/staff-portal/my-profile`, {
        headers: { Cookie: empCookie },
      });
      assert.equal(profileRes.status, 200);
      const profileData = await profileRes.json();
      assert.equal(profileData.employeeCode, empCode);
      assert.equal(profileData.email, empUser.email);
      assert.ok(Array.isArray(profileData.assignments));
      assert.ok(profileData.assignments.length >= 2, "Should show active assignments across branches");

      const schedRes = await fetch(`${base}/api/v1/staff-portal/my-schedule`, {
        headers: { Cookie: empCookie },
      });
      assert.equal(schedRes.status, 200);
      const mySchedules = await schedRes.json();
      assert.ok(Array.isArray(mySchedules));
      assert.equal(mySchedules.length, 2, "Employee should see schedules across both Branch A and Branch B");
    });

    // ------------------------------------------------------------------------
    // STEP 10: Multi-Branch Security, Immediate Revocation & Audit Logging
    // ------------------------------------------------------------------------
    await t.test("Step 10: Multi-branch security boundaries, revocation cutoff & audit log trail", async () => {
      // 10a. Admin B cannot modify Branch A employee leaves
      const rogueReview = await fetch(`${base}/api/v1/branches/${branchB.id}/leaves/${leaveId}/review`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Cookie: adminCookieB },
        body: JSON.stringify({ status: "REJECTED" }),
      });
      assert.ok(rogueReview.status === 404 || rogueReview.status === 403, "Branch B Admin cannot touch Branch A leave");

      // 10b. Immediate revocation: Admin A revokes GUARD responsibility at Branch A
      const revokeRes = await fetch(`${base}/api/v1/branch-assignments/${guardAsgnId}`, {
        method: "DELETE",
        headers: { Cookie: adminCookieA },
      });
      assert.equal(revokeRes.status, 200, "Revocation should succeed");
      const revokeData = await revokeRes.json();
      assert.equal(revokeData.assignment.status, "INACTIVE");

      // Verify assignment was NOT deleted from DB, history preserved!
      const dbAssignment = await prisma.employeeAssignment.findUnique({
        where: { id: guardAsgnId },
      });
      assert.ok(dbAssignment, "Revoked assignment must remain in database for historical audit");
      assert.equal(dbAssignment.status, "INACTIVE");

      // 10c. Immediate access cutoff: Guard action in Branch A is now FORBIDDEN (403)
      const postRevokeGuard = await fetch(`${base}/api/v1/visitors`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: empCookie },
        body: JSON.stringify({
          schoolId: branchA.id,
          visitorName: "Visitor Post Revocation",
          phone: "+252615999999",
          purpose: "Testing Cutoff",
          status: "CHECKED_IN",
        }),
      });
      assert.equal(postRevokeGuard.status, 403, "Guard operation must be immediately blocked after responsibility revocation");

      // 10d. Audit Log Trail Verification
      const auditRes = await fetch(`${base}/api/v1/branches/${branchA.id}/audit`, {
        headers: { Cookie: adminCookieA },
      });
      assert.equal(auditRes.status, 200);
      const auditList = await auditRes.json();
      assert.ok(auditList.length > 0, "Audit log trail should contain recorded events");

      // 10e. Super Admin global oversight
      const superAnalyticsRes = await fetch(`${base}/api/v1/reports/employee-analytics?schoolId=${branchA.id}`, {
        headers: { Cookie: superCookie },
      });
      assert.equal(superAnalyticsRes.status, 200);
      const analytics = await superAnalyticsRes.json();
      assert.ok(analytics.workforce.totalActiveEmployees >= 1, "Super Admin should have global visibility of all employees");
    });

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
