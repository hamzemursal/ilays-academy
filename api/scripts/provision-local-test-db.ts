import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  assertLocalEducationTestDb,
  type QueryCapableClient,
} from "../src/lib/localTestDbGuard.js";

/**
 * Administrative URL Exception:
 * The A1 guard accepts only /education_test. Provisioning must connect to /postgres
 * to check cluster identity, role privileges, database non-existence, and then
 * trigger literal `CREATE DATABASE education_test;`. This helper derives /postgres
 * strictly from an already-validated /education_test URL and must NEVER be passed
 * to app, migration, or seed operations.
 */
export function deriveAdminPostgresUrl(validatedEducationTestUrl: URL): URL {
  if (validatedEducationTestUrl.pathname !== "/education_test") {
    throw new Error("ABORT: Expected pre-validated '/education_test' URL.");
  }
  const adminUrl = new URL(validatedEducationTestUrl.toString());
  adminUrl.pathname = "/postgres";
  return adminUrl;
}

export async function verifyEmpPostgresClusterIdentity(
  client: QueryCapableClient,
): Promise<string> {
  const portMapping = execFileSync("docker", ["port", "emp-postgres", "5432"], {
    encoding: "utf8",
  }).trim();
  if (portMapping !== "127.0.0.1:5435") {
    throw new Error(`ABORT: Unexpected emp-postgres port mapping '${portMapping}'.`);
  }

  const containerClusterId = execFileSync(
    "docker",
    [
      "exec",
      "emp-postgres",
      "psql",
      "-U",
      "emp",
      "-d",
      "postgres",
      "-t",
      "-A",
      "-c",
      "SELECT system_identifier::text FROM pg_control_system();",
    ],
    { encoding: "utf8" },
  ).trim();

  if (!/^\d+$/.test(containerClusterId)) {
    throw new Error("ABORT: Could not read valid system_identifier from emp-postgres.");
  }

  const tcpClusterRows = await client.$queryRawUnsafe<Array<{ id?: string }>>(
    "SELECT system_identifier::text AS id FROM pg_control_system();",
  );
  const tcpClusterId = tcpClusterRows[0]?.id ?? "";
  if (tcpClusterId !== containerClusterId) {
    throw new Error(
      `ABORT: Cluster mismatch (container='${containerClusterId}', tcp='${tcpClusterId}').`,
    );
  }

  return containerClusterId;
}

export async function main(): Promise<void> {
  const validatedUrl = assertLocalEducationTestDb(process.env);
  const adminUrl = deriveAdminPostgresUrl(validatedUrl);

  const { PrismaClient } = await import("@prisma/client");
  const adminPrisma = new PrismaClient({
    datasources: { db: { url: adminUrl.toString() } },
  });

  try {
    await verifyEmpPostgresClusterIdentity(adminPrisma);

    const privRows = await adminPrisma.$queryRawUnsafe<
      Array<{ rolcreatedb?: boolean; can_ctrl?: boolean }>
    >(
      "SELECT rolcreatedb, has_function_privilege('emp', 'pg_control_system()', 'EXECUTE') AS can_ctrl FROM pg_roles WHERE rolname = 'emp';",
    );
    if (!privRows[0]?.rolcreatedb || !privRows[0]?.can_ctrl) {
      throw new Error("ABORT: Role 'emp' lacks required CREATEDB or pg_control_system() privilege.");
    }

    const existingRows = await adminPrisma.$queryRawUnsafe<Array<{ found?: number }>>(
      "SELECT 1 AS found FROM pg_database WHERE datname = 'education_test';",
    );
    if (existingRows.length > 0) {
      throw new Error("ABORT: Database 'education_test' already exists. Refusing to modify it.");
    }
  } finally {
    await adminPrisma.$disconnect();
  }

  // Execute literal CREATE DATABASE outside any Prisma transaction via psql
  execFileSync(
    "docker",
    [
      "exec",
      "emp-postgres",
      "psql",
      "-v",
      "ON_ERROR_STOP=1",
      "-U",
      "emp",
      "-d",
      "postgres",
      "-c",
      "CREATE DATABASE education_test;",
    ],
    { encoding: "utf8" },
  );
  console.log("SUCCESS: Created isolated database 'education_test'.");
}

const isMain =
  Boolean(process.argv[1]) && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  main().catch((err) => {
    console.error(err instanceof Error ? err.message : String(err));
    process.exit(1);
  });
}
