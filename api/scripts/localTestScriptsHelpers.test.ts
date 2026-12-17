import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { assertLocalEducationTestDb } from "../src/lib/localTestDbGuard.js";
import { deriveAdminPostgresUrl } from "./provision-local-test-db.js";
import {
  countMigrationDirectories,
  getPrismaJsEntrypoint,
} from "./migrate-local-test-db.js";
import { buildIsolatedApiEnv } from "./start-local-test-api.js";
import { getTsxCliEntrypoint } from "./run-local-gate-b.js";
import { SYNTHETIC_TEST_EMAILS } from "./seed-local-test-db.js";

test("Checkpoint A2: DB-Free Operational Script Helper Unit Tests", async (t) => {
  const apiDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

  await t.test("1. deriveAdminPostgresUrl derives /postgres only from validated /education_test URL", () => {
    const validated = assertLocalEducationTestDb({
      ALLOW_LOCAL_TEST_DB_MUTATIONS: "true",
      DATABASE_URL: "postgresql://emp:ephemeral_pass@localhost:5435/education_test",
    });
    const adminUrl = deriveAdminPostgresUrl(validated);
    assert.equal(adminUrl.pathname, "/postgres");
    assert.equal(adminUrl.hostname, "localhost");
    assert.equal(adminUrl.port, "5435");
    assert.equal(validated.pathname, "/education_test", "Original validated URL must remain unchanged");
  });

  await t.test("2. deriveAdminPostgresUrl rejects non-/education_test URLs", () => {
    assert.throws(
      () => deriveAdminPostgresUrl(new URL("postgresql://emp:pass@localhost:5435/education")),
      /Expected pre-validated/,
    );
  });

  await t.test("3. Verified Prisma and TSX JS entrypoints exist on disk", () => {
    const prismaJs = getPrismaJsEntrypoint(apiDir);
    const tsxCli = getTsxCliEntrypoint(apiDir);
    assert.equal(fs.existsSync(prismaJs), true, `Expected Prisma JS at ${prismaJs}`);
    assert.equal(fs.existsSync(tsxCli), true, `Expected TSX CLI at ${tsxCli}`);
  });

  await t.test("4. countMigrationDirectories accurately counts migration directories", () => {
    const count = countMigrationDirectories(path.join(apiDir, "prisma", "migrations"));
    assert.equal(count, 37);
  });

  await t.test("5. buildIsolatedApiEnv enforces PORT=4010, NODE_ENV=production, and ephemeral secret", () => {
    const validated = assertLocalEducationTestDb({
      ALLOW_LOCAL_TEST_DB_MUTATIONS: "true",
      DATABASE_URL: "postgresql://emp:ephemeral_pass@127.0.0.1:5435/education_test",
    });
    const env = buildIsolatedApiEnv(validated);
    assert.equal(env.PORT, "4010");
    assert.equal(env.NODE_ENV, "production");
    assert.equal(env.COOKIE_SECURE, "false");
    assert.equal(env.SUPER_ADMIN_EMAIL, "");
    assert.equal(env.SUPER_ADMIN_PASSWORD, "");
    assert.equal(env.CLOUDINARY_CLOUD_NAME, "");
    assert.equal(env.CLOUDINARY_API_KEY, "");
    assert.equal(env.CLOUDINARY_API_SECRET, "");
    assert.ok(env.JWT_ACCESS_SECRET.length >= 32);
    assert.equal(new URL(env.DATABASE_URL).pathname, "/education_test");

    assert.throws(() => buildIsolatedApiEnv(validated, "too-short"), /at least 32 characters/);
  });

  await t.test("6. Synthetic test emails strictly use @test.local domain", () => {
    for (const email of Object.values(SYNTHETIC_TEST_EMAILS)) {
      assert.ok(email.endsWith("@test.local"), `Expected @test.local suffix on ${email}`);
    }
  });
});
