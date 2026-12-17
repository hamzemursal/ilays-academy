/**
 * Fail-closed database target guard for isolated local Gate B testing.
 *
 * Design invariants:
 * - Zero Prisma, dotenv, or database-driver imports.
 * - Throws controlled Error instances instead of calling process.exit().
 * - Never logs or embeds credentials or full DATABASE_URL values in errors.
 */

export type GuardEnv = Record<string, string | undefined>;

export type QueryCapableClient = {
  $queryRawUnsafe<T = unknown>(query: string): Promise<T>;
};

const ALLOWED_HOSTS = new Set(["localhost", "127.0.0.1"]);
const ALLOWED_PORT = "5435";
const ALLOWED_DB_PATH = "/education_test";
const ALLOWED_USER = "emp";
const FORBIDDEN_RAW_CHARS = /[\x00-\x20\x7f\s\u200B-\u200D\uFEFF%\\]/;

/**
 * Validates that the process environment explicitly authorizes local test DB
 * mutations and targets strictly localhost/127.0.0.1:5435/education_test.
 */
export function assertLocalEducationTestDb(env: GuardEnv = process.env): URL {
  if (env.ALLOW_LOCAL_TEST_DB_MUTATIONS !== "true") {
    throw new Error("ABORT: ALLOW_LOCAL_TEST_DB_MUTATIONS must strictly equal 'true'.");
  }

  const rawUrl = env.DATABASE_URL;
  if (typeof rawUrl !== "string" || rawUrl.length === 0) {
    throw new Error("ABORT: DATABASE_URL is missing or empty.");
  }

  if (FORBIDDEN_RAW_CHARS.test(rawUrl) || rawUrl.includes("..")) {
    throw new Error(
      "ABORT: DATABASE_URL contains whitespace, control characters, percent-encoding, backslashes, or traversal tokens.",
    );
  }

  if (!rawUrl.startsWith("postgresql://") && !rawUrl.startsWith("postgres://")) {
    throw new Error("ABORT: DATABASE_URL must use postgresql:// or postgres:// scheme.");
  }

  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error("ABORT: DATABASE_URL is malformed and could not be parsed.");
  }

  if (parsed.protocol !== "postgresql:" && parsed.protocol !== "postgres:") {
    throw new Error("ABORT: Invalid database protocol.");
  }

  if (parsed.hash !== "") {
    throw new Error("ABORT: URL fragments are not permitted in DATABASE_URL.");
  }

  if (parsed.username !== ALLOWED_USER || parsed.password.length === 0) {
    throw new Error("ABORT: DATABASE_URL credentials do not match expected local 'emp' role.");
  }

  if (!ALLOWED_HOSTS.has(parsed.hostname)) {
    throw new Error(`ABORT: Host '${parsed.hostname}' is not an approved local test host.`);
  }

  if (parsed.port !== ALLOWED_PORT) {
    throw new Error(`ABORT: Port '${parsed.port || "(default)"}' is not '${ALLOWED_PORT}'.`);
  }

  if (parsed.pathname !== ALLOWED_DB_PATH) {
    throw new Error(`ABORT: Database path '${parsed.pathname}' is not '${ALLOWED_DB_PATH}'.`);
  }

  if (parsed.search !== "" && parsed.search !== "?schema=public") {
    throw new Error("ABORT: DATABASE_URL contains unexpected query parameters.");
  }

  return parsed;
}

/**
 * Verifies at runtime that a connected database client is bound strictly to
 * the isolated 'education_test' database before any test mutation runs.
 */
export async function assertConnectedDatabaseIsEducationTest(
  client: QueryCapableClient,
): Promise<void> {
  const rows = await client.$queryRawUnsafe<Array<{ db?: unknown }>>(
    "SELECT current_database() AS db",
  );
  const activeDb = Array.isArray(rows) && rows.length > 0 ? rows[0]?.db : undefined;
  if (activeDb !== "education_test") {
    throw new Error(
      `ABORT: Connected database '${String(activeDb ?? "unknown")}' is not 'education_test'.`,
    );
  }
}
