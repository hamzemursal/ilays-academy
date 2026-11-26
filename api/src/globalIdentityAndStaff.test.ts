import assert from "node:assert/strict";
import test from "node:test";
import { prisma } from "./lib/prisma.js";
import { signAccessToken } from "./lib/tokens.js";

const base = process.env.PORTAL_TEST_API ?? "http://localhost:4000";

function cookieFor(user: { id: string; role: any; schoolId: string | null }) {
  return `emp_access=${signAccessToken({ sub: user.id, role: user.role, schoolId: user.schoolId })}`;
}

test("Global Identity Registry, Cross-School Assignment & Staff Management", async (t) => {
  // 1. Get a Super Admin and two distinct active Schools in the same Organization
  const superAdmin = await prisma.user.findFirst({
    where: { role: "SUPER_ADMIN", status: "ACTIVE" },
  });
  assert.ok(superAdmin, "Super Admin user required");

  const org = await prisma.organization.findFirst({
    where: { schools: { some: {} } },
    include: {
      schools: {
        where: { isActive: true },
        include: { users: { where: { role: "SCHOOL_ADMIN", status: "ACTIVE" } } },
        take: 2,
      },
    },
  });
  assert.ok(org && org.schools.length >= 2, "Organization with at least 2 schools required");

  const schoolA = org.schools[0];
  const schoolB = org.schools[1];
  const adminA = schoolA.users[0];
  const adminB = schoolB.users[0];
  assert.ok(adminA && adminB, "Both schools must have an active School Admin");

  const cookieSuper = cookieFor({ id: superAdmin.id, role: "SUPER_ADMIN", schoolId: null });
  const cookieAdminA = cookieFor({ id: adminA.id, role: "SCHOOL_ADMIN", schoolId: schoolA.id });
  const cookieAdminB = cookieFor({ id: adminB.id, role: "SCHOOL_ADMIN", schoolId: schoolB.id });

  let testTeacherId = "";
  let testStaffId = "";
  let testGuardianId = "";

  await t.test("A. Teacher Global Registry, Cross-School Assignment & Deactivation Isolation", async () => {
    // 1. Create a Teacher at School A
    const resCreate = await fetch(`${base}/api/v1/teachers`, {
      method: "POST",
      headers: { "Content-Type": "application/json", cookie: cookieAdminA },
      body: JSON.stringify({
        firstName: "MultiSchool",
        lastName: "Educator",
        email: `teacher.multi.${Date.now()}@registry.test`,
        phone: "08011223344",
        qualification: "M.Ed Mathematics",
      }),
    });
    assert.equal(resCreate.status, 201, "Teacher should be created");
    const createdTeacher = await resCreate.json();
    testTeacherId = createdTeacher.id;

    // 2. Search Global Registry from School B Admin
    const resSearch = await fetch(`${base}/api/v1/teachers/registry-search?q=MultiSchool`, {
      headers: { cookie: cookieAdminB },
    });
    assert.equal(resSearch.status, 200);
    const searchMatches = await resSearch.json();
    const found = searchMatches.find((m: any) => m.id === testTeacherId);
    assert.ok(found, "Teacher must appear in School B registry search");
    assert.equal(found.isAlreadyAssigned, false, "Should not be assigned to School B yet");

    // 3. School B assigns the existing teacher (reusing identity)
    const resAssign = await fetch(`${base}/api/v1/teachers/assign-existing`, {
      method: "POST",
      headers: { "Content-Type": "application/json", cookie: cookieAdminB },
      body: JSON.stringify({ teacherId: testTeacherId }),
    });
    assert.ok([200, 201].includes(resAssign.status), "Teacher should be assigned to School B");

    // Verify TeacherSchool records: teacher has 2 active assignments
    const memberships = await prisma.teacherSchool.findMany({
      where: { teacherId: testTeacherId },
    });
    assert.equal(memberships.length, 2, "Teacher must have 2 school relationships");
    assert.ok(memberships.every((m) => m.status === "ACTIVE"), "Both school relationships must be ACTIVE");

    // 4. School A Admin deactivates the teacher from School A
    const resDeactA = await fetch(`${base}/api/v1/teachers/${testTeacherId}/school-deactivate`, {
      method: "POST",
      headers: { "Content-Type": "application/json", cookie: cookieAdminA },
      body: JSON.stringify({ reason: "Completed temporary term at School A" }),
    });
    assert.equal(resDeactA.status, 200);

    // Verify Isolation: School A is INACTIVE, School B remains ACTIVE, Global is ACTIVE
    const relA = await prisma.teacherSchool.findUnique({
      where: { teacherId_schoolId: { teacherId: testTeacherId, schoolId: schoolA.id } },
    });
    const relB = await prisma.teacherSchool.findUnique({
      where: { teacherId_schoolId: { teacherId: testTeacherId, schoolId: schoolB.id } },
    });
    const teacherGlobal = await prisma.teacher.findUnique({
      where: { id: testTeacherId },
      include: { user: true },
    });

    assert.equal(relA?.status, "INACTIVE", "School A relationship must be INACTIVE");
    assert.equal(relB?.status, "ACTIVE", "School B relationship must remain ACTIVE");
    assert.equal(teacherGlobal?.isActive, true, "Global Teacher identity must remain ACTIVE");
    assert.notEqual(teacherGlobal?.user.status, "DISABLED", "Global Teacher user status must remain non-disabled for School B");
  });

  await t.test("B. Staff Categories, Position Requests & Non-Teaching Staff (No Login)", async () => {
    // 1. Get Categories
    const resCats = await fetch(`${base}/api/v1/staff-categories`, {
      headers: { cookie: cookieAdminA },
    });
    assert.equal(resCats.status, 200);
    const categories = await resCats.json();
    assert.ok(categories.length > 0, "Staff categories must exist");
    const targetCat = categories[0];

    // 2. School Admin submits Position Request
    const resReq = await fetch(`${base}/api/v1/staff-positions/requests`, {
      method: "POST",
      headers: { "Content-Type": "application/json", cookie: cookieAdminA },
      body: JSON.stringify({
        categoryId: targetCat.id,
        proposedTitle: `Fleet Mechanic ${Date.now()}`,
        reason: "New bus fleet acquired, specialized mechanic needed.",
      }),
    });
    assert.equal(resReq.status, 201, "Position request created");
    const createdReq = await resReq.json();

    // 3. Super Admin approves Position Request
    const resApprove = await fetch(`${base}/api/v1/superadmin/position-requests/${createdReq.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", cookie: cookieSuper },
      body: JSON.stringify({ status: "APPROVED", reviewNotes: "Approved for all campuses." }),
    });
    assert.equal(resApprove.status, 200, "Position request approved");

    // Verify position was created under category
    const createdPos = await prisma.jobPosition.findFirst({
      where: { categoryId: targetCat.id, name: createdReq.proposedTitle },
    });
    assert.ok(createdPos, "Job position must be automatically created upon approval");

    // 4. Create Staff Member without Login (cleaner/driver/guard)
    const resStaffNoLogin = await fetch(`${base}/api/v1/staff`, {
      method: "POST",
      headers: { "Content-Type": "application/json", cookie: cookieAdminA },
      body: JSON.stringify({
        firstName: "Hassan",
        lastName: "SecurityGuard",
        phone: "08055667788",
        positionId: createdPos.id,
        createLogin: false,
      }),
    });
    assert.equal(resStaffNoLogin.status, 201, "Staff without login must be created successfully");
    const staffData = await resStaffNoLogin.json();
    testStaffId = staffData.id;

    // Verify staff record in database has no userId
    const staffDb = await prisma.staffMember.findUnique({
      where: { id: testStaffId },
      include: { employments: true },
    });
    assert.ok(staffDb, "Staff member must exist in DB");
    assert.equal(staffDb.userId, null, "Staff created with createLogin=false must NOT have a userId or User login");
    assert.equal(staffDb.employments.length, 1, "Must have 1 StaffEmployment record");
    assert.equal(staffDb.employments[0].positionId, createdPos.id, "StaffEmployment must link to position");

    // 5. Cross-School Assignment for Staff: School B assigns this staff member
    const resStaffSearch = await fetch(`${base}/api/v1/staff/registry-search?q=Hassan`, {
      headers: { cookie: cookieAdminB },
    });
    assert.equal(resStaffSearch.status, 200);
    const staffMatches = await resStaffSearch.json();
    const foundStaff = staffMatches.find((s: any) => s.id === testStaffId);
    assert.ok(foundStaff, "Staff member must be searchable by School B");

    const resStaffAssign = await fetch(`${base}/api/v1/staff/assign-existing`, {
      method: "POST",
      headers: { "Content-Type": "application/json", cookie: cookieAdminB },
      body: JSON.stringify({
        staffMemberId: testStaffId,
        positionId: createdPos.id,
      }),
    });
    assert.ok([200, 201].includes(resStaffAssign.status), "Staff member must be assigned to School B");

    // Verify staff has 2 employments
    const staffEmployments = await prisma.staffEmployment.findMany({
      where: { staffMemberId: testStaffId },
    });
    assert.equal(staffEmployments.length, 2, "Staff must have 2 independent employments");

    // 6. Grant / Reset Portal Access for Staff (both /access and /invite endpoints)
    const resAccess = await fetch(`${base}/api/v1/staff/${testStaffId}/access`, {
      method: "POST",
      headers: { "Content-Type": "application/json", cookie: cookieAdminA },
      body: JSON.stringify({ email: `hassan.guard.${Date.now()}@registry.test` }),
    });
    assert.equal(resAccess.status, 200, "Staff access link must be generated");
    const accessData = await resAccess.json();
    assert.ok(accessData.setPasswordPath, "Must return setPasswordPath");

    const resInvite = await fetch(`${base}/api/v1/staff/${testStaffId}/invite`, {
      method: "POST",
      headers: { "Content-Type": "application/json", cookie: cookieAdminA },
    });
    assert.equal(resInvite.status, 200, "/invite alias must work identically");

    // 7. Staff views their own profile
    const staffUser = await prisma.user.findFirst({
      where: { staffMember: { id: testStaffId } },
    });
    assert.ok(staffUser, "Staff user account must exist");
    await prisma.user.update({
      where: { id: staffUser.id },
      data: { status: "ACTIVE" },
    });
    const cookieStaff = cookieFor({ id: staffUser.id, role: "STAFF", schoolId: schoolA.id });

    const resMyProf = await fetch(`${base}/api/v1/staff-portal/my-profile`, {
      headers: { cookie: cookieStaff },
    });
    assert.equal(resMyProf.status, 200, "Staff member can view their profile");
    const myProf = await resMyProf.json();
    assert.equal(myProf.id, testStaffId);
    assert.ok(myProf.publicId);

    // 8. Staff updates personal info (phone, birthday, gender, address)
    const resUpdateProf = await fetch(`${base}/api/v1/staff-portal/my-profile`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", cookie: cookieStaff },
      body: JSON.stringify({
        phone: "08099991111",
        dateOfBirth: "1992-06-15",
        gender: "Male",
        address: "Apartment 4B, Central District",
      }),
    });
    assert.equal(resUpdateProf.status, 200, "Staff member can update their profile info");

    // Verify in DB
    const staffUpdatedDb = await prisma.staffMember.findUnique({ where: { id: testStaffId } });
    assert.equal(staffUpdatedDb?.gender, "Male");
    assert.equal(staffUpdatedDb?.address, "Apartment 4B, Central District");
    assert.ok(staffUpdatedDb?.dateOfBirth);
  });

  await t.test("C. Parent Registry & Cross-School Linking", async () => {
    // 1. Create a Parent in the Global Registry at School A
    const resParent = await fetch(`${base}/api/v1/parents`, {
      method: "POST",
      headers: { "Content-Type": "application/json", cookie: cookieAdminA },
      body: JSON.stringify({
        firstName: "GlobalParent",
        lastName: "RegistryTest",
        phone: "08099887766",
        email: `parent.global.${Date.now()}@registry.test`,
        nationalId: `NID-${Date.now()}`,
      }),
    });
    assert.equal(resParent.status, 201, "Parent created");
    const parent = await resParent.json();
    testGuardianId = parent.id;

    // 2. School B searches registry for this parent
    const resParentSearch = await fetch(`${base}/api/v1/parents/registry-search?q=GlobalParent`, {
      headers: { cookie: cookieAdminB },
    });
    assert.equal(resParentSearch.status, 200);
    const parentMatches = await resParentSearch.json();
    const foundParent = parentMatches.find((p: any) => p.id === testGuardianId);
    assert.ok(foundParent, "Parent must be searchable in global registry by School B");

    // 3. School A deactivates parent relationship at School A
    const resDeactParent = await fetch(`${base}/api/v1/parents/${testGuardianId}/school-deactivate`, {
      method: "POST",
      headers: { "Content-Type": "application/json", cookie: cookieAdminA },
      body: JSON.stringify({ reason: "Child completed studies at School A" }),
    });
    assert.equal(resDeactParent.status, 200);

    const guardianSchoolA = await prisma.guardianSchool.findUnique({
      where: { guardianId_schoolId: { guardianId: testGuardianId, schoolId: schoolA.id } },
    });
    const guardianDb = await prisma.guardian.findUnique({
      where: { id: testGuardianId },
    });

    assert.equal(guardianSchoolA?.status, "INACTIVE", "GuardianSchool for School A must be INACTIVE");
    assert.equal(guardianDb?.status, "ACTIVE", "Global Guardian status must remain ACTIVE");
  });

  await t.test("D. Super Admin Global Governance & Complete Deactivation", async () => {
    // Super Admin toggles global status of testTeacherId to INACTIVE
    const resToggle = await fetch(`${base}/api/v1/superadmin/registry/teachers/${testTeacherId}/toggle`, {
      method: "POST",
      headers: { "Content-Type": "application/json", cookie: cookieSuper },
      body: JSON.stringify({ reason: "Organization-wide suspension" }),
    });
    assert.equal(resToggle.status, 200);

    // Verify global deactivation in database
    const teacherAfter = await prisma.teacher.findUnique({
      where: { id: testTeacherId },
      include: { user: true, schools: true },
    });
    assert.equal(teacherAfter?.isActive, false, "Teacher isActive must be false");
    assert.equal(teacherAfter?.user.status, "DISABLED", "Teacher user status must be DISABLED");
    assert.ok(teacherAfter?.schools.every((s) => s.status === "INACTIVE"), "All school assignments must be INACTIVE");

    // Verify excluded from normal registry search
    const resSearchAfter = await fetch(`${base}/api/v1/teachers/registry-search?q=MultiSchool`, {
      headers: { cookie: cookieAdminB },
    });
    const matchesAfter = await resSearchAfter.json();
    const foundAfter = matchesAfter.find((m: any) => m.id === testTeacherId);
    assert.equal(foundAfter, undefined, "Globally INACTIVE teacher must NOT appear in normal registry search!");
  });

  // Cleanup test artifacts
  try {
    if (testTeacherId) {
      await prisma.teacherSchool.deleteMany({ where: { teacherId: testTeacherId } });
      const t = await prisma.teacher.findUnique({ where: { id: testTeacherId } });
      if (t) {
        await prisma.teacher.delete({ where: { id: testTeacherId } });
        await prisma.user.delete({ where: { id: t.userId } }).catch(() => { });
      }
    }
    if (testStaffId) {
      await prisma.staffEmployment.deleteMany({ where: { staffMemberId: testStaffId } });
      await prisma.staffMember.delete({ where: { id: testStaffId } }).catch(() => { });
    }
    if (testGuardianId) {
      await prisma.guardianSchool.deleteMany({ where: { guardianId: testGuardianId } });
      await prisma.guardian.delete({ where: { id: testGuardianId } }).catch(() => { });
    }
  } catch { }
});
