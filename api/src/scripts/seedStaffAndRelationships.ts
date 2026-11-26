import { prisma } from "../lib/prisma.js";

async function main() {
  console.log("Starting backfill and seeding...");

  // 1. Ensure TeacherSchool status is ACTIVE
  const teachers = await prisma.teacher.findMany({ include: { schools: true } });
  for (const t of teachers) {
    for (const ts of t.schools) {
      if (!ts.status) {
        await prisma.teacherSchool.update({
          where: { teacherId_schoolId: { teacherId: ts.teacherId, schoolId: ts.schoolId } },
          data: { status: "ACTIVE" },
        });
      }
    }
  }
  console.log(`Updated ${teachers.length} teachers.`);

  // 2. Ensure StaffMember has StaffEmployment
  const staff = await prisma.staffMember.findMany({ include: { user: true } });
  for (const s of staff) {
    if (s.user && (!s.firstName || !s.lastName || !s.email)) {
      await prisma.staffMember.update({
        where: { id: s.id },
        data: {
          firstName: s.user.firstName,
          lastName: s.user.lastName,
          email: s.user.email,
        },
      });
    }
    await prisma.staffEmployment.upsert({
      where: { staffMemberId_schoolId: { staffMemberId: s.id, schoolId: s.schoolId } },
      update: {},
      create: {
        staffMemberId: s.id,
        schoolId: s.schoolId,
        designation: s.designation,
        status: s.isActive ? "ACTIVE" : "INACTIVE",
        joinedAt: s.joinedAt,
      },
    });
  }
  console.log(`Updated ${staff.length} staff members.`);

  // 3. Ensure Guardian has GuardianSchool for every school their children attend or where registered
  const guardians = await prisma.guardian.findMany({
    include: {
      students: {
        include: {
          student: {
            include: { enrollments: true },
          },
        },
      },
    },
  });
  for (const g of guardians) {
    const schoolIds = new Set<string>();
    if (g.registeredSchoolId) schoolIds.add(g.registeredSchoolId);
    for (const sg of g.students) {
      for (const enr of sg.student.enrollments) {
        if (enr.schoolId) schoolIds.add(enr.schoolId);
      }
    }
    for (const schoolId of schoolIds) {
      await prisma.guardianSchool.upsert({
        where: { guardianId_schoolId: { guardianId: g.id, schoolId } },
        update: {},
        create: {
          guardianId: g.id,
          schoolId,
          status: g.status === "ACTIVE" ? "ACTIVE" : "INACTIVE",
        },
      });
    }
  }
  console.log(`Updated ${guardians.length} guardians.`);

  // 4. Seed Standard Staff Categories and Job Positions for each organization
  const orgs = await prisma.organization.findMany();
  const defaultCategories = [
    {
      name: "Cleaning & Maintenance",
      description: "School facility cleanliness, groundskeeping, and maintenance operations",
      positions: ["Cleaner", "Maintenance Worker", "Electrician", "Plumber", "Gardener"],
    },
    {
      name: "Security",
      description: "Campus security, access monitoring, and safety operations",
      positions: ["Security Guard", "Gatekeeper", "Security Supervisor"],
    },
    {
      name: "Transport",
      description: "School buses, vehicle maintenance, and transit coordination",
      positions: ["Driver", "Transport Supervisor", "Vehicle Assistant"],
    },
    {
      name: "Administrative Support",
      description: "Front desk, secretarial, documentation, and office assistance",
      positions: ["Receptionist", "Office Assistant", "Secretary", "Records Clerk"],
    },
    {
      name: "Catering & General Services",
      description: "Cafeteria, kitchen, food services, and inventory stores",
      positions: ["Cook", "Kitchen Assistant", "Storekeeper"],
    },
    {
      name: "Technical & IT",
      description: "Computer labs, network infrastructure, and audiovisual support",
      positions: ["IT Support Technician", "Lab Technician", "AV Technician"],
    },
    {
      name: "Student Support",
      description: "Dormitory welfare, infirmary, and library auxiliary support",
      positions: ["Matron / Patron", "Nurse / Health Assistant", "Librarian Assistant"],
    },
    {
      name: "Finance & HR",
      description: "Bookkeeping, fee collection, accounts, and human resources",
      positions: ["Accountant", "Assistant Accountant", "Cashier", "HR Assistant"],
    },
  ];

  for (const org of orgs) {
    for (const cat of defaultCategories) {
      const category = await prisma.staffCategory.upsert({
        where: { organizationId_name: { organizationId: org.id, name: cat.name } },
        update: { description: cat.description },
        create: {
          organizationId: org.id,
          name: cat.name,
          description: cat.description,
          isActive: true,
        },
      });

      for (const posName of cat.positions) {
        await prisma.jobPosition.upsert({
          where: { categoryId_name: { categoryId: category.id, name: posName } },
          update: {},
          create: {
            organizationId: org.id,
            categoryId: category.id,
            name: posName,
            isActive: true,
          },
        });
      }
    }
  }
  console.log(`Seeded standard categories & positions for ${orgs.length} organizations.`);
  console.log("Backfill completed successfully.");
}

main()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });

