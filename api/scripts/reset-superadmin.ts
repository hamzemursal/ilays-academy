import { PrismaClient } from "@prisma/client";
import { hashPassword } from "../src/lib/passwords.js";

const prisma = new PrismaClient();

async function main() {
  const args = process.argv.slice(2);
  let targetEmail = "";
  let targetPassword = "";

  for (const arg of args) {
    if (arg.startsWith("email=")) {
      targetEmail = arg.slice(6).trim().toLowerCase();
    } else if (arg.startsWith("password=")) {
      targetPassword = arg.slice(9).trim();
    }
  }

  console.log("\n========================================================");
  console.log("   ILAYS ACADEMY - EMERGENCY SUPER ADMIN RECOVERY TOOL  ");
  console.log("========================================================\n");

  // 1. Locate existing Super Admin in the database
  const existingSuperAdmin = await prisma.user.findFirst({
    where: { role: "SUPER_ADMIN" },
    orderBy: { createdAt: "asc" },
  });

  if (!targetEmail) {
    targetEmail = existingSuperAdmin?.email || "superadmin@ilays.so";
  }

  if (!targetPassword) {
    targetPassword = "AdminPassword#2026";
  }

  const passwordHash = await hashPassword(targetPassword);

  let updatedUser;
  if (existingSuperAdmin) {
    updatedUser = await prisma.user.update({
      where: { id: existingSuperAdmin.id },
      data: {
        email: targetEmail,
        passwordHash,
        status: "ACTIVE",
      },
    });
    console.log("✓ Existing Super Admin account updated successfully!");
  } else {
    updatedUser = await prisma.user.create({
      data: {
        email: targetEmail,
        passwordHash,
        role: "SUPER_ADMIN",
        status: "ACTIVE",
        firstName: "Super",
        lastName: "Admin",
      },
    });
    console.log("✓ New Super Admin account created successfully!");
  }

  // Revoke old active sessions to force fresh login
  await prisma.refreshToken.updateMany({
    where: { userId: updatedUser.id, revokedAt: null },
    data: { revokedAt: new Date() },
  });

  console.log("\n--------------------------------------------------------");
  console.log("SUPER ADMIN CREDENTIALS RESTORED:");
  console.log(`  Role:        SUPER_ADMIN`);
  console.log(`  Name:        ${updatedUser.firstName} ${updatedUser.lastName}`);
  console.log(`  Email:       ${updatedUser.email}`);
  console.log(`  Password:    ${targetPassword}`);
  console.log(`  Status:      ACTIVE`);
  console.log(`  Portal URL:  http://localhost:5173/`);
  console.log("--------------------------------------------------------");
  console.log("Tip: You can change these anytime in Profile Settings once logged in.\n");
}

main()
  .catch((e) => {
    console.error("Error recovering Super Admin:", e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
