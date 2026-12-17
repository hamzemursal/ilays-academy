import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import { randomBytes } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  assertConnectedDatabaseIsEducationTest,
  assertLocalEducationTestDb,
} from "../src/lib/localTestDbGuard.js";
import { verifyEmpPostgresClusterIdentity } from "./provision-local-test-db.js";
import { SYNTHETIC_TEST_EMAILS } from "./seed-local-test-db.js";
import { buildIsolatedApiEnv } from "./start-local-test-api.js";

export function getTsxCliEntrypoint(apiDir: string): string {
  return path.join(apiDir, "node_modules", "tsx", "dist", "cli.mjs");
}

async function waitForHealth(
  baseUrl: string,
  childState: { exited: boolean; error: Error | null; exitCode: number | null; logs: string },
  timeoutMs = 15000,
): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (childState.error) {
      throw new Error(`ABORT: Isolated test API spawn error: ${childState.error.message}`);
    }
    if (childState.exited) {
      throw new Error(
        `ABORT: Isolated test API exited early (code=${childState.exitCode}). Tail:\n${childState.logs}`,
      );
    }
    try {
      const res = await fetch(`${baseUrl}/api/v1/health`);
      if (res.status === 200) return;
    } catch {
      // Server still starting
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error("ABORT: Isolated test API did not become healthy on port 4010.");
}

async function stopChildProcess(child: ChildProcess, timeoutMs = 5000): Promise<void> {
  if (child.exitCode !== null || child.signalCode !== null) return;
  await new Promise<void>((resolve) => {
    const timer = setTimeout(() => resolve(), timeoutMs);
    child.once("exit", () => {
      clearTimeout(timer);
      resolve();
    });
    child.kill();
  });
}

export async function main(): Promise<void> {
  const validatedUrl = assertLocalEducationTestDb(process.env);
  const apiDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  const tsxEntrypoint = getTsxCliEntrypoint(apiDir);
  if (!fs.existsSync(tsxEntrypoint)) {
    throw new Error(`ABORT: TSX CLI entrypoint not found at '${tsxEntrypoint}'.`);
  }

  const ephemeralPassword = randomBytes(18).toString("base64url");
  const { PrismaClient } = await import("@prisma/client");
  const { hashPassword } = await import("../src/lib/passwords.js");
  const { newRefreshToken } = await import("../src/lib/tokens.js");

  const prisma = new PrismaClient({
    datasources: { db: { url: validatedUrl.toString() } },
  });

  let invitePlainToken = "";
  try {
    await assertConnectedDatabaseIsEducationTest(prisma);
    await verifyEmpPostgresClusterIdentity(prisma);
    const passwordHash = await hashPassword(ephemeralPassword);

    await prisma.user.update({
      where: { email: SYNTHETIC_TEST_EMAILS.userA },
      data: { passwordHash, status: "ACTIVE" },
    });
    await prisma.user.update({
      where: { email: SYNTHETIC_TEST_EMAILS.userB },
      data: { passwordHash, status: "ACTIVE" },
    });
    const invitedUser = await prisma.user.update({
      where: { email: SYNTHETIC_TEST_EMAILS.invited },
      data: { passwordHash: null, status: "INVITED" },
    });

    await prisma.inviteToken.updateMany({
      where: { userId: invitedUser.id, usedAt: null },
      data: { usedAt: new Date() },
    });

    const invitePair = newRefreshToken();
    invitePlainToken = invitePair.token;
    await prisma.inviteToken.create({
      data: {
        userId: invitedUser.id,
        tokenHash: invitePair.tokenHash,
        expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
        usedAt: null,
      },
    });
  } finally {
    await prisma.$disconnect();
  }

  const childEnv = {
    ...process.env,
    ...buildIsolatedApiEnv(validatedUrl),
  };

  let child: ChildProcess | null = null;
  const childState = {
    exited: false,
    error: null as Error | null,
    exitCode: null as number | null,
    logs: "",
  };
  const appendLog = (chunk: Buffer) => {
    childState.logs = (childState.logs + chunk.toString("utf8")).slice(-4096);
  };

  try {
    child = spawn(process.execPath, [tsxEntrypoint, "scripts/start-local-test-api.ts"], {
      cwd: apiDir,
      env: childEnv,
      stdio: ["ignore", "pipe", "pipe"],
      shell: false,
    });
    child.stdout?.on("data", appendLog);
    child.stderr?.on("data", appendLog);
    child.once("error", (err) => {
      childState.error = err;
    });
    child.once("exit", (code) => {
      childState.exited = true;
      childState.exitCode = code;
    });

    const baseUrl = "http://127.0.0.1:4010";
    await waitForHealth(baseUrl, childState);

    // 1. Valid login (HTTP 200) on isolated education_test
    const okLogin = await fetch(`${baseUrl}/api/v1/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Forwarded-For": "198.51.100.201" },
      body: JSON.stringify({ email: SYNTHETIC_TEST_EMAILS.userA, password: ephemeralPassword }),
    });
    assert.equal(okLogin.status, 200, "Valid synthetic login must return 200");

    // Verify active connection targets education_test
    const activityPrisma = new PrismaClient({
      datasources: { db: { url: validatedUrl.toString() } },
    });
    try {
      const rows = await activityPrisma.$queryRawUnsafe<Array<{ cnt?: number }>>(
        "SELECT count(*)::int AS cnt FROM pg_stat_activity WHERE datname = 'education_test';",
      );
      assert.ok((rows[0]?.cnt ?? 0) >= 1, "Expected active PostgreSQL connection on education_test");
    } finally {
      await activityPrisma.$disconnect();
    }

    // 2. Tier 2 lockout on 11th failed attempt + shared-IP userB independence (S-10)
    for (let i = 1; i <= 10; i++) {
      const failRes = await fetch(`${baseUrl}/api/v1/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Forwarded-For": "198.51.100.202" },
        body: JSON.stringify({ email: SYNTHETIC_TEST_EMAILS.userA, password: "WrongPassword123!" }),
      });
      assert.equal(failRes.status, 401, `Attempt ${i} should return 401`);
    }
    const lockedRes = await fetch(`${baseUrl}/api/v1/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Forwarded-For": "198.51.100.202" },
      body: JSON.stringify({ email: SYNTHETIC_TEST_EMAILS.userA, password: ephemeralPassword }),
    });
    assert.equal(lockedRes.status, 429, "11th attempt must return 429 even with valid password");

    const userBRes = await fetch(`${baseUrl}/api/v1/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Forwarded-For": "198.51.100.202" },
      body: JSON.stringify({ email: SYNTHETIC_TEST_EMAILS.userB, password: ephemeralPassword }),
    });
    assert.equal(userBRes.status, 200, "User B on same IP must remain unaffected by User A lockout");

    // 3. /set-password/check -> /set-password -> post-consume /set-password/check (400)
    const checkRes = await fetch(`${baseUrl}/api/v1/auth/set-password/check`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Forwarded-For": "198.51.100.203" },
      body: JSON.stringify({ token: invitePlainToken }),
    });
    assert.equal(checkRes.status, 200, "Valid invite token check must return 200");

    const setRes = await fetch(`${baseUrl}/api/v1/auth/set-password`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Forwarded-For": "198.51.100.203" },
      body: JSON.stringify({ token: invitePlainToken, password: ephemeralPassword }),
    });
    assert.equal(setRes.status, 200, "Valid set-password must return 200");

    const postConsumeCheck = await fetch(`${baseUrl}/api/v1/auth/set-password/check`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Forwarded-For": "198.51.100.203" },
      body: JSON.stringify({ token: invitePlainToken }),
    });
    assert.equal(postConsumeCheck.status, 400, "Consumed invite token must return 400");

    console.log("SUCCESS: Local Gate B HTTP verification checks passed on PORT=4010.");
  } finally {
    if (child) {
      await stopChildProcess(child);
    }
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
