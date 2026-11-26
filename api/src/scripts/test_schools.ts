import { prisma } from "../lib/prisma.js";

async function main() {
  const orgs = await prisma.organization.findMany();
  console.log("Organizations:", JSON.stringify(orgs.map((o) => ({ id: o.id, name: o.name }))));
  const schools = await prisma.school.findMany({ select: { id: true, name: true, organizationId: true } });
  console.log("Schools:", JSON.stringify(schools));
  const teachers = await prisma.teacher.findMany({ take: 3, select: { id: true, publicId: true, organizationId: true } });
  console.log("Teachers:", JSON.stringify(teachers));
  const staff = await prisma.staffMember.findMany({ take: 3, select: { id: true, publicId: true, organizationId: true } });
  console.log("Staff:", JSON.stringify(staff));
}

main().catch(console.error).finally(() => prisma.$disconnect());

