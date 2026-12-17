import assert from "node:assert/strict";
import test from "node:test";
import {
  assertConnectedDatabaseIsEducationTest,
  assertLocalEducationTestDb,
  type QueryCapableClient,
} from "./lib/localTestDbGuard.js";

test("Checkpoint A1: Fail-Closed Local Test Database Guard Unit Tests", async (t) => {
  await t.test("1. Accepts valid localhost:5435/education_test URL", () => {
    const parsed = assertLocalEducationTestDb({
      ALLOW_LOCAL_TEST_DB_MUTATIONS: "true",
      DATABASE_URL: "postgresql://emp:ephemeral_pass@localhost:5435/education_test",
    });
    assert.equal(parsed.hostname, "localhost");
    assert.equal(parsed.port, "5435");
    assert.equal(parsed.pathname, "/education_test");
  });

  await t.test("2. Accepts valid 127.0.0.1:5435/education_test?schema=public with postgres://", () => {
    const parsed = assertLocalEducationTestDb({
      ALLOW_LOCAL_TEST_DB_MUTATIONS: "true",
      DATABASE_URL: "postgres://emp:ephemeral_pass@127.0.0.1:5435/education_test?schema=public",
    });
    assert.equal(parsed.hostname, "127.0.0.1");
    assert.equal(parsed.search, "?schema=public");
  });

  await t.test("3. Rejects missing or non-'true' ALLOW_LOCAL_TEST_DB_MUTATIONS flag", () => {
    const validUrl = "postgresql://emp:ephemeral_pass@localhost:5435/education_test";
    for (const flag of [undefined, "", "false", "1", "TRUE", "yes"]) {
      assert.throws(
        () => assertLocalEducationTestDb({ ALLOW_LOCAL_TEST_DB_MUTATIONS: flag, DATABASE_URL: validUrl }),
        /ALLOW_LOCAL_TEST_DB_MUTATIONS/,
      );
    }
  });

  await t.test("4. Rejects missing or empty DATABASE_URL", () => {
    for (const url of [undefined, ""]) {
      assert.throws(
        () => assertLocalEducationTestDb({ ALLOW_LOCAL_TEST_DB_MUTATIONS: "true", DATABASE_URL: url }),
        /DATABASE_URL/,
      );
    }
  });

  await t.test("5. Rejects protected and wrong database names (education, emp_test_restore_verify, postgres)", () => {
    for (const badDb of [
      "education",
      "emp_test_restore_verify",
      "postgres",
      "education_test/",
      "education_test/extra",
      "Education_Test",
    ]) {
      assert.throws(
        () =>
          assertLocalEducationTestDb({
            ALLOW_LOCAL_TEST_DB_MUTATIONS: "true",
            DATABASE_URL: `postgresql://emp:ephemeral_pass@localhost:5435/${badDb}`,
          }),
        /Database path/,
      );
    }
  });

  await t.test("6. Rejects non-local hosts and IPv6 literals", () => {
    for (const badHost of ["postgres", "emp-staging.render.com", "192.168.1.10", "[::1]"]) {
      assert.throws(
        () =>
          assertLocalEducationTestDb({
            ALLOW_LOCAL_TEST_DB_MUTATIONS: "true",
            DATABASE_URL: `postgresql://emp:ephemeral_pass@${badHost}:5435/education_test`,
          }),
        /not an approved local test host/,
      );
    }
  });

  await t.test("7. Rejects wrong or omitted ports", () => {
    for (const hostPort of ["localhost:5432", "localhost:5434", "localhost"]) {
      assert.throws(
        () =>
          assertLocalEducationTestDb({
            ALLOW_LOCAL_TEST_DB_MUTATIONS: "true",
            DATABASE_URL: `postgresql://emp:ephemeral_pass@${hostPort}/education_test`,
          }),
        /Port/,
      );
    }
  });

  await t.test("8. Rejects missing credentials, wrong user, and empty password", () => {
    for (const auth of ["", "emp@", "emp:@", "admin:pass@", "other:pass@"]) {
      assert.throws(
        () =>
          assertLocalEducationTestDb({
            ALLOW_LOCAL_TEST_DB_MUTATIONS: "true",
            DATABASE_URL: `postgresql://${auth}localhost:5435/education_test`,
          }),
        /credentials/,
      );
    }
  });

  await t.test("9. Rejects URL fragments (#...)", () => {
    assert.throws(
      () =>
        assertLocalEducationTestDb({
          ALLOW_LOCAL_TEST_DB_MUTATIONS: "true",
          DATABASE_URL: "postgresql://emp:ephemeral_pass@localhost:5435/education_test#frag",
        }),
      /fragments/,
    );
  });

  await t.test("10. Rejects percent-encoding, traversal, backslashes, ASCII/Unicode whitespace, and control chars", () => {
    const badInputs = [
      "postgresql://emp:pass@localhost:5435/education%5ftest",
      "postgresql://emp:pass@localhost:5435/education_test/../education",
      "postgresql://emp:pass@localhost:5435\\education_test",
      " postgresql://emp:pass@localhost:5435/education_test",
      "postgresql://emp:pass@localhost:5435/education_test\n",
      "postgresql://emp:pass@localhost:5435/education_test\x00",
      "postgresql://emp:pass@localhost:5435/education_test\u00A0",
      "\uFEFFpostgresql://emp:pass@localhost:5435/education_test",
      "postgresql://emp:pass@localhost:5435/education_test\u3000",
    ];
    for (const badUrl of badInputs) {
      assert.throws(
        () =>
          assertLocalEducationTestDb({
            ALLOW_LOCAL_TEST_DB_MUTATIONS: "true",
            DATABASE_URL: badUrl,
          }),
        /whitespace, control characters, percent-encoding, backslashes, or traversal/,
      );
    }
  });

  await t.test("11. Rejects non-PostgreSQL schemes and unexpected query parameters", () => {
    assert.throws(
      () =>
        assertLocalEducationTestDb({
          ALLOW_LOCAL_TEST_DB_MUTATIONS: "true",
          DATABASE_URL: "mysql://emp:pass@localhost:5435/education_test",
        }),
      /scheme/,
    );
    for (const badQuery of ["?schema=other", "?sslmode=require", "?schema=public&extra=1"]) {
      assert.throws(
        () =>
          assertLocalEducationTestDb({
            ALLOW_LOCAL_TEST_DB_MUTATIONS: "true",
            DATABASE_URL: `postgresql://emp:pass@localhost:5435/education_test${badQuery}`,
          }),
        /unexpected query parameters/,
      );
    }
  });

  await t.test("12. assertConnectedDatabaseIsEducationTest accepts 'education_test' and rejects invalid/protected/failed results", async () => {
    const mockClient = (result: unknown): QueryCapableClient => ({
      $queryRawUnsafe: async <T = unknown>(_query: string) => result as T,
    });

    await assertConnectedDatabaseIsEducationTest(mockClient([{ db: "education_test" }]));

    for (const wrongDb of ["education", "emp_test_restore_verify", "postgres"]) {
      await assert.rejects(
        () => assertConnectedDatabaseIsEducationTest(mockClient([{ db: wrongDb }])),
        /is not 'education_test'/,
      );
    }

    // Empty query result
    await assert.rejects(
      () => assertConnectedDatabaseIsEducationTest(mockClient([])),
      /is not 'education_test'/,
    );

    // Non-array query results
    for (const nonArray of [null, undefined, { db: "education_test" }, "education_test"]) {
      await assert.rejects(
        () => assertConnectedDatabaseIsEducationTest(mockClient(nonArray)),
        /is not 'education_test'/,
      );
    }

    // Rejected database query promise
    const failingClient: QueryCapableClient = {
      $queryRawUnsafe: async () => {
        throw new Error("connection failed");
      },
    };
    await assert.rejects(
      () => assertConnectedDatabaseIsEducationTest(failingClient),
      /connection failed/,
    );
  });
});
