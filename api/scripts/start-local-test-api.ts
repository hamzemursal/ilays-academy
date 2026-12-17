import { randomBytes } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  assertConnectedDatabaseIsEducationTest,
  assertLocalEducationTestDb,
} from "../src/lib/localTestDbGuard.js";
import { verifyEmpPostgresClusterIdentity } from "./provision-local-test-db.js";

export function buildIsolatedApiEnv(
  validatedUrl: URL,
  ephemeralJwtSecret = randomBytes(32).toString("hex"),
): Record<string, string> {
  if (ephemeralJwtSecret.length < 32) {
    throw new Error("ABORT: Ephemeral JWT_ACCESS_SECRET must be at least 32 characters.");
  }
  return {
    PORT: "4010",
    NODE_ENV: "production",
    DATABASE_URL: validatedUrl.toString(),
    JWT_ACCESS_SECRET: ephemeralJwtSecret,
    WEB_ORIGIN: "http://localhost:5173",
    COOKIE_SECURE: "false",
    SUPER_ADMIN_EMAIL: "",
    SUPER_ADMIN_PASSWORD: "",
    CLOUDINARY_CLOUD_NAME: "",
    CLOUDINARY_API_KEY: "",
    CLOUDINARY_API_SECRET: "",
  };
}

export async function main(): Promise<void> {
  const validatedUrl = assertLocalEducationTestDb(process.env);
  const isolated = buildIsolatedApiEnv(validatedUrl);
  Object.assign(process.env, isolated);

  const { PrismaClient } = await import("@prisma/client");
  const checkPrisma = new PrismaClient({
    datasources: { db: { url: validatedUrl.toString() } },
  });
  try {
    await assertConnectedDatabaseIsEducationTest(checkPrisma);
    await verifyEmpPostgresClusterIdentity(checkPrisma);
  } finally {
    await checkPrisma.$disconnect();
  }

  await import("../src/index.js");
}

const isMain =
  Boolean(process.argv[1]) && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  main().catch((err) => {
    console.error(err instanceof Error ? err.message : String(err));
    process.exit(1);
  });
}
