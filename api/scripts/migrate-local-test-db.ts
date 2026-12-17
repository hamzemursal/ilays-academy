import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  assertConnectedDatabaseIsEducationTest,
  assertLocalEducationTestDb,
} from "../src/lib/localTestDbGuard.js";
import { verifyEmpPostgresClusterIdentity } from "./provision-local-test-db.js";

export function getPrismaJsEntrypoint(apiDir: string): string {
  return path.join(apiDir, "node_modules", "prisma", "build", "index.js");
}

export function countMigrationDirectories(migrationsDir: string): number {
  return fs
    .readdirSync(migrationsDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory()).length;
}

function runPrismaCommand(apiDir: string, validatedUrl: URL, args: string[]): void {
  const prismaEntrypoint = getPrismaJsEntrypoint(apiDir);
  if (!fs.existsSync(prismaEntrypoint)) {
    throw new Error(`ABORT: Prisma JS entrypoint not found at '${prismaEntrypoint}'.`);
  }

  const result = spawnSync(process.execPath, [prismaEntrypoint, ...args], {
    cwd: apiDir,
    env: { ...process.env, DATABASE_URL: validatedUrl.toString() },
    stdio: "inherit",
    shell: false,
  });

  if (result.error) throw result.error;
  if (result.signal) throw new Error(`ABORT: Prisma terminated by signal '${result.signal}'.`);
  if (result.status !== 0) throw new Error(`ABORT: Prisma exited with status ${result.status}.`);
}

export async function main(): Promise<void> {
  const validatedUrl = assertLocalEducationTestDb(process.env);
  const apiDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  const migrationsDir = path.join(apiDir, "prisma", "migrations");
  const expectedMigrationCount = countMigrationDirectories(migrationsDir);

  const { PrismaClient } = await import("@prisma/client");
  const prePrisma = new PrismaClient({
    datasources: { db: { url: validatedUrl.toString() } },
  });
  try {
    await assertConnectedDatabaseIsEducationTest(prePrisma);
    await verifyEmpPostgresClusterIdentity(prePrisma);
  } finally {
    await prePrisma.$disconnect();
  }

  runPrismaCommand(apiDir, validatedUrl, ["migrate", "deploy", "--schema=prisma/schema.prisma"]);
  runPrismaCommand(apiDir, validatedUrl, ["migrate", "status", "--schema=prisma/schema.prisma"]);

  const postPrisma = new PrismaClient({
    datasources: { db: { url: validatedUrl.toString() } },
  });
  try {
    await assertConnectedDatabaseIsEducationTest(postPrisma);
    const countRows = await postPrisma.$queryRawUnsafe<
      Array<{ applied?: number; bad?: number; total?: number }>
    >(
      `SELECT
         count(*) FILTER (WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL)::int AS applied,
         count(*) FILTER (WHERE finished_at IS NULL OR rolled_back_at IS NOT NULL)::int AS bad,
         count(*)::int AS total
       FROM public._prisma_migrations;`,
    );
    const applied = Number(countRows[0]?.applied ?? -1);
    const bad = Number(countRows[0]?.bad ?? -1);
    const total = Number(countRows[0]?.total ?? -1);

    if (bad !== 0) {
      throw new Error(`ABORT: Found ${bad} failed or rolled-back migration rows in _prisma_migrations.`);
    }
    if (applied !== expectedMigrationCount || total !== expectedMigrationCount) {
      throw new Error(
        `ABORT: Applied/total migrations (${applied}/${total}) != expected directory count (${expectedMigrationCount}).`,
      );
    }
    console.log(`SUCCESS: Applied ${applied}/${expectedMigrationCount} migrations to education_test.`);
  } finally {
    await postPrisma.$disconnect();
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
