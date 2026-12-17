import { randomBytes } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  assertConnectedDatabaseIsEducationTest,
  assertLocalEducationTestDb,
} from "../src/lib/localTestDbGuard.js";
import { verifyEmpPostgresClusterIdentity } from "./provision-local-test-db.js";

export const SYNTHETIC_TEST_EMAILS = {
  userA: "test-user-a@test.local",
  userB: "test-user-b@test.local",
  invited: "test-invited@test.local",
} as const;

export async function main(): Promise<void> {
  const validatedUrl = assertLocalEducationTestDb(process.env);

  const { PrismaClient } = await import("@prisma/client");
  const { hashPassword } = await import("../src/lib/passwords.js");
  const { newRefreshToken } = await import("../src/lib/tokens.js");

  const prisma = new PrismaClient({
    datasources: { db: { url: validatedUrl.toString() } },
  });

  try {
    await assertConnectedDatabaseIsEducationTest(prisma);
    await verifyEmpPostgresClusterIdentity(prisma);

    const throwawayPass = randomBytes(18).toString("base64url");
    const passwordHash = await hashPassword(throwawayPass);

    await prisma.user.upsert({
      where: { email: SYNTHETIC_TEST_EMAILS.userA },
      update: {
        role: "TEACHER",
        status: "ACTIVE",
        firstName: "Test",
        lastName: "UserA",
        passwordHash,
        isDemo: true,
      },
      create: {
        email: SYNTHETIC_TEST_EMAILS.userA,
        role: "TEACHER",
        status: "ACTIVE",
        firstName: "Test",
        lastName: "UserA",
        passwordHash,
        isDemo: true,
      },
    });

    await prisma.user.upsert({
      where: { email: SYNTHETIC_TEST_EMAILS.userB },
      update: {
        role: "TEACHER",
        status: "ACTIVE",
        firstName: "Test",
        lastName: "UserB",
        passwordHash,
        isDemo: true,
      },
      create: {
        email: SYNTHETIC_TEST_EMAILS.userB,
        role: "TEACHER",
        status: "ACTIVE",
        firstName: "Test",
        lastName: "UserB",
        passwordHash,
        isDemo: true,
      },
    });

    const invitedUser = await prisma.user.upsert({
      where: { email: SYNTHETIC_TEST_EMAILS.invited },
      update: {
        role: "TEACHER",
        status: "INVITED",
        firstName: "Test",
        lastName: "Invited",
        passwordHash: null,
        isDemo: true,
      },
      create: {
        email: SYNTHETIC_TEST_EMAILS.invited,
        role: "TEACHER",
        status: "INVITED",
        firstName: "Test",
        lastName: "Invited",
        passwordHash: null,
        isDemo: true,
      },
    });

    await prisma.inviteToken.updateMany({
      where: { userId: invitedUser.id, usedAt: null },
      data: { usedAt: new Date() },
    });

    const throwawayInvite = newRefreshToken();
    await prisma.inviteToken.create({
      data: {
        userId: invitedUser.id,
        tokenHash: throwawayInvite.tokenHash,
        expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
        usedAt: null,
      },
    });

    console.log("SUCCESS: Seeded synthetic @test.local fixtures into education_test.");
  } finally {
    await prisma.$disconnect();
  }
}

const isMain =
  Boolean(process.argv[1]) && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  main().catch((err) => {
    console.error(err instanceof Error ? err.message : String(err));
    process.exit(1);
  });
}
