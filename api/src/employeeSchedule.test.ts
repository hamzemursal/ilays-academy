import assert from "node:assert/strict";
import test from "node:test";
import { prisma } from "./lib/prisma.js";
import { createApp } from "./app.js";
import { signAccessToken } from "./lib/tokens.js";

function cookieFor(user: { id: string; role: any; schoolId: string | null }) {
  return `emp_access=${signAccessToken({ sub: user.id, role: user.role, schoolId: user.schoolId })}`;
}

test("Employee Schedule & Shift Management Test Suite", async () => {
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
        email: `adminA.${timestamp}@ilays.test`,
        role: "SCHOOL_ADMIN",
        status: "ACTIVE",
        firstName: "Admin",
        lastName: `BranchA_${timestamp}`,
        schoolId: branchA.id,
      },
    });
    const schoolAdminRecord = await prisma.schoolAdmin.create({
      data: {
        publicId: `ADM-A${String(timestamp).slice(-4)}`,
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

    // 4. Create Multi-Branch Employee (Works as Guard in Branch A, Receptionist in Branch B)
    const empUser = await prisma.user.create({
      data: {
        email: `multibranch.${timestamp}@ilays.test`,
        role: "STAFF",
        status: "ACTIVE",
        firstName: "Mukhtar",
        lastName: `Farah_${timestamp}`,
        schoolId: branchA.id,
      },
    });
    const employee = await prisma.employee.create({
      data: {
        employeeCode: `EMP-M${String(timestamp).slice(-4)}`,
        organizationId: branchA.organizationId,
        firstName: "Mukhtar",
        lastName: `Farah_${timestamp}`,
        phone: `+25261${String(timestamp).slice(-6)}`,
        email: empUser.email,
        status: "ACTIVE",
      },
    });
    const staffMember = await prisma.staffMember.create({
      data: {
        organizationId: branchA.organizationId,
        schoolId: branchA.id,
        userId: empUser.id,
        employeeId: employee.id,
        publicId: `STF-M${String(timestamp).slice(-4)}`,
        phone: employee.phone!,
        designation: "Multi-Role Officer",
        isActive: true,
      },
    });

    // Active assignment at Branch A: GUARD
    const guardAsgn = await prisma.employeeAssignment.create({
      data: {
        employeeId: employee.id,
        schoolId: branchA.id,
        responsibility: "GUARD",
        status: "ACTIVE",
        originalEmployeeCode: employee.employeeCode!,
      },
    });

    // Active assignment at Branch B: RECEPTIONIST
    const recepAsgn = await prisma.employeeAssignment.create({
      data: {
        employeeId: employee.id,
        schoolId: branchB.id,
        responsibility: "RECEPTIONIST",
        status: "ACTIVE",
        originalEmployeeCode: employee.employeeCode!,
      },
    });

    cleanupTasks.push(async () => {
      await prisma.employeeAttendance.deleteMany({ where: { employeeId: employee.id } });
      await prisma.employeeSchedule.deleteMany({ where: { employeeId: employee.id } });
      await prisma.employeeAssignment.deleteMany({ where: { employeeId: employee.id } });
      await prisma.staffMember.deleteMany({ where: { id: staffMember.id } });
      await prisma.employee.deleteMany({ where: { id: employee.id } });
      await prisma.user.deleteMany({ where: { id: empUser.id } });
    });

    const empCookie = cookieFor({ id: empUser.id, role: "STAFF", schoolId: branchA.id });

    // ==========================================
    // TEST 1: School Admin creates Shifts in Branch A
    // ==========================================
    const shiftRes = await fetch(`${base}/api/v1/branches/${branchA.id}/job-times`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: adminCookie },
      body: JSON.stringify({
        title: "Morning Guard Shift",
        daysOfWeek: "SAT,SUN,MON,TUE,WED",
        startTime: "07:00",
        endTime: "13:00",
        breakStartTime: "10:00",
        breakEndTime: "10:30",
        responsibility: "GUARD",
        description: "Primary entrance security shift",
      }),
    });
    assert.strictEqual(shiftRes.status, 201, "School Admin must create shift for Branch A");
    const shiftA = await shiftRes.json();
    assert.strictEqual(shiftA.title, "Morning Guard Shift");
    assert.strictEqual(shiftA.responsibility, "GUARD");

    cleanupTasks.push(async () => {
      await prisma.employeeSchedule.deleteMany({ where: { jobTimeId: shiftA.id } });
      await prisma.branchJobTime.deleteMany({ where: { id: shiftA.id } });
    });

    // Create Shift in Branch B (via Super Admin)
    const shiftBRes = await fetch(`${base}/api/v1/branches/${branchB.id}/job-times`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: superCookie },
      body: JSON.stringify({
        title: "Afternoon Reception Shift",
        daysOfWeek: "THU,FRI",
        startTime: "13:00",
        endTime: "18:00",
        responsibility: "RECEPTIONIST",
      }),
    });
    assert.strictEqual(shiftBRes.status, 201, "Super Admin can create shift for Branch B");
    const shiftB = await shiftBRes.json();

    cleanupTasks.push(async () => {
      await prisma.employeeSchedule.deleteMany({ where: { jobTimeId: shiftB.id } });
      await prisma.branchJobTime.deleteMany({ where: { id: shiftB.id } });
    });

    // ==========================================
    // TEST 2: Assign Schedule to Employee in Branch A
    // ==========================================
    const schedARes = await fetch(`${base}/api/v1/branches/${branchA.id}/schedules`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: adminCookie },
      body: JSON.stringify({
        employeeId: employee.id,
        jobTimeId: shiftA.id,
        assignmentId: guardAsgn.id,
        daysOfWeek: "SAT,SUN,MON,TUE,WED",
        notes: "Assigned as head security officer",
      }),
    });
    assert.strictEqual(schedARes.status, 201, "Schedule created successfully in Branch A");
    const schedA = await schedARes.json();
    assert.strictEqual(schedA.employeeId, employee.id);
    assert.strictEqual(schedA.jobTime.startTime, "07:00");

    // ==========================================
    // TEST 3: Multi-Branch Conflict Detection
    // Attempt to schedule employee at Branch B with overlapping day/time
    // (e.g. MON 09:00 - 15:00 while Branch A is MON 07:00 - 13:00)
    // ==========================================
    const conflictShiftRes = await prisma.branchJobTime.create({
      data: {
        schoolId: branchB.id,
        title: "Conflicting Midday Shift",
        daysOfWeek: "MON,TUE",
        startTime: "10:00",
        endTime: "15:00",
      },
    });
    cleanupTasks.push(async () => {
      await prisma.branchJobTime.deleteMany({ where: { id: conflictShiftRes.id } });
    });

    const conflictRes = await fetch(`${base}/api/v1/branches/${branchB.id}/schedules`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: superCookie },
      body: JSON.stringify({
        employeeId: employee.id,
        jobTimeId: conflictShiftRes.id,
        assignmentId: recepAsgn.id,
        daysOfWeek: "MON,TUE",
      }),
    });
    assert.strictEqual(conflictRes.status, 400, "Must reject conflicting schedule with HTTP 400");
    const conflictData = await conflictRes.json();
    assert.ok(
      conflictData.message.includes("Schedule conflict"),
      "Error message must specify schedule conflict"
    );

    // ==========================================
    // TEST 4: Non-Conflicting Multi-Branch Schedule Succeeds
    // (Branch B on THU, FRI 13:00 - 18:00 does not conflict with Branch A SAT-WED 07:00 - 13:00)
    // ==========================================
    const nonConflictRes = await fetch(`${base}/api/v1/branches/${branchB.id}/schedules`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: superCookie },
      body: JSON.stringify({
        employeeId: employee.id,
        jobTimeId: shiftB.id,
        assignmentId: recepAsgn.id,
        daysOfWeek: "THU,FRI",
      }),
    });
    assert.strictEqual(nonConflictRes.status, 201, "Non-conflicting schedule at Branch B must succeed");

    // ==========================================
    // TEST 5: Branch Isolation & Security
    // School Admin of Branch A cannot create schedule for Branch B
    // ==========================================
    const crossBranchRes = await fetch(`${base}/api/v1/branches/${branchB.id}/schedules`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: adminCookie },
      body: JSON.stringify({
        employeeId: employee.id,
        jobTimeId: shiftB.id,
      }),
    });
    assert.strictEqual(
      crossBranchRes.status,
      403,
      "School Admin A must not access or manage schedules in Branch B"
    );

    // ==========================================
    // TEST 6: Staff Portal View Own Schedule
    // ==========================================
    const mySchedRes = await fetch(`${base}/api/v1/staff-portal/my-schedule`, {
      headers: { Cookie: empCookie },
    });
    assert.strictEqual(mySchedRes.status, 200);
    const mySchedules = await mySchedRes.json();
    assert.strictEqual(mySchedules.length, 2, "Employee should see schedules across both Branch A and Branch B");

    // ==========================================
    // TEST 7: Attendance & Shift Calculations
    // Shift is 07:00 - 13:00 (Break 10:00 - 10:30, 30 min break)
    // Check-in at 07:25 (25 min late -> status LATE)
    // Check-out at 13:00 (on time)
    // Worked duration: 07:25 to 13:00 is 335 min - 30 min break = 305 min worked
    // ==========================================
    const targetDate = "2026-11-22"; // Sunday (in SAT-WED range)
    const attRes = await fetch(`${base}/api/v1/branches/${branchA.id}/employee-attendance`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: adminCookie },
      body: JSON.stringify({
        employeeId: employee.id,
        date: targetDate,
        checkInTime: `${targetDate}T07:25:00.000Z`,
        checkOutTime: `${targetDate}T13:00:00.000Z`,
        notes: "Traffic delay on entry",
      }),
    });
    assert.strictEqual(attRes.status, 201, "Attendance recorded successfully");
    const attRecord = await attRes.json();
    assert.strictEqual(attRecord.status, "LATE");
    assert.strictEqual(attRecord.lateMinutes, 25, "Lateness must be exactly 25 minutes");
    assert.strictEqual(attRecord.earlyMinutes, 0, "No early departure");
    assert.strictEqual(attRecord.workedMinutes, 305, "Worked minutes minus break should be 305");

    // ==========================================
    // TEST 8: Early Departure Calculation
    // Check-in at 07:00, Check-out at 12:15 (45 min early departure)
    // ==========================================
    const targetDate2 = "2026-11-23"; // Monday
    const earlyAttRes = await fetch(`${base}/api/v1/branches/${branchA.id}/employee-attendance`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: adminCookie },
      body: JSON.stringify({
        employeeId: employee.id,
        date: targetDate2,
        checkInTime: `${targetDate2}T07:00:00.000Z`,
        checkOutTime: `${targetDate2}T12:15:00.000Z`,
      }),
    });
    assert.strictEqual(earlyAttRes.status, 201);
    const earlyRecord = await earlyAttRes.json();
    assert.strictEqual(earlyRecord.status, "EARLY_DEPARTURE");
    assert.strictEqual(earlyRecord.lateMinutes, 0);
    assert.strictEqual(earlyRecord.earlyMinutes, 45, "Early departure should be 45 minutes");

    console.log("All Employee Schedule & Shift Management tests passed successfully!");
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
