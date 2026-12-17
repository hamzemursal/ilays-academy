# EMP Phase 1B – Local Gate B Implementation Plan (Revision 6)
## Split A1/A2 Checkpoints, Migration SQL Audit Gate & Windows Runtime Verification

**Project:** Education Management Platform (EMP)  
**Phase:** 1B – Local Gate B Authentication Verification  
**Design Reference:** `docs/EMP_PHASE_1B_EDUCATION_TEST_IMPLEMENTATION_DESIGN.md` (Revision 2)  
**Repository Baseline:** `staging` at `e708caf` (`e708cafe221ad2a56147af85087fef1f58b4f9f3`)  
**Docker Container:** `emp-postgres` (`postgres:16-alpine`, `127.0.0.1:5435->5432/tcp`, cluster `system_identifier = 7704728215933517859`)  
**Protected Databases:** `education` and `emp_test_restore_verify`  
**Planned Test Database:** `education_test`  
**Isolated API Port:** `4010`  
**Document Path:** `docs/EMP_PHASE_1B_LOCAL_GATE_B_IMPLEMENTATION_PLAN.md`  
**Revision:** 6.0  
**Date:** 2026-12-01  
**Status:** `PLANNING ONLY – IMPLEMENTATION AND DATABASE OPERATIONS UNAUTHORIZED`

---

## Revision History

| Revision | Date | Summary of Corrections Applied |
| :--- | :--- | :--- |
| **1.0** | 2026-12-01 | Initial implementation plan draft. |
| **2.0** | 2026-12-01 | Added `system_identifier` cluster check, ESM dynamic-import rule (`api/src/index.ts:1–4`, `api/src/lib/prisma.ts:1–3`), `newRefreshToken()` contract (`api/src/lib/tokens.ts:20–24`), CSPRNG password generation, `pg_stat_database` checks, `Error`-throwing guard, and verified `api/node_modules/.bin/` binaries. |
| **3.0** | 2026-12-01 | Removed undefined PowerShell functions; added `provision-local-test-db.ts` and `migrate-local-test-db.ts`; added `url.hash === ""` fragment check; qualified `pg_stat_database` as supporting evidence; specified in-memory `LOCAL_TEST_USER_PASSWORD` handoff. |
| **4.0** | 2026-12-01 | Added unified password handoff orchestrator; verified `emp` `pg_roles` privileges; specified direct `process.execPath` invocation of `api/node_modules/prisma/build/index.js`; specified `adminUrl.pathname = "/postgres"` cloning; added failure matrix. |
| **5.0** | 2026-12-01 | Resolved Checkpoint D/E password-handoff lifetime constraint; added `rolsuper=true` SQL prohibitions; verified `tsx` entrypoint (`api/node_modules/tsx/dist/cli.mjs`) and `37` migration directories on disk. |
| **6.0** | 2026-12-01 | 1. **Split Checkpoint A into A1 and A2:** A1 creates only `localTestDbGuard.ts` and `localTestDbGuard.test.ts` and runs DB-free tests; A2 creates the 5 operational scripts only after A1 passes independent review.<br>2. **Pre-Checkpoint C Migration SQL Audit:** Mandated a read-only audit of all 37 `migration.sql` files under `api/prisma/migrations/` for `DROP`, `ALTER DATABASE`, `TRUNCATE`, `GRANT`, `REVOKE`, or role-management SQL before Checkpoint C.<br>3. **Verified `TEACHER` Auth Prerequisites:** Confirmed from `api/src/routes/auth.ts:88–153` that `TEACHER` login requires only a `User` row (no `Teacher`, `School`, or `AdminSchool` rows), whereas `SCHOOL_ADMIN` requires `SchoolAdmin` + `AdminSchool`.<br>4. **Clarified Checkpoint E Mutations:** Explicitly classified Checkpoint E's in-memory password rotation and `InviteToken` refresh as database mutations requiring explicit Checkpoint E authorization.<br>5. **Windows `tsx` & Signal Nuances:** Documented `process.execPath` + `api/node_modules/tsx/dist/cli.mjs` behavior and Windows `TerminateProcess` signal limitation (`child.kill` terminates abruptly on Windows without running child `finally` blocks). |

---

## 1. Split Checkpoints: A1 (Guard Only) & A2 (Operational Scripts)

- **Checkpoint A1 (Guard & Unit Tests Only):**
  - Create **only**:
    1. `api/src/lib/localTestDbGuard.ts`
    2. `api/src/localTestDbGuard.test.ts`
  - Run DB-free guard unit tests only (`node ./node_modules/tsx/dist/cli.mjs --test src/localTestDbGuard.test.ts` from `api/`).
  - **Gate:** Must pass independent code review before Checkpoint A2 is authorized.
- **Checkpoint A2 (Operational Scripts — After A1 Review Passes):**
  - Create `api/scripts/provision-local-test-db.ts`, `api/scripts/migrate-local-test-db.ts`, `api/scripts/seed-local-test-db.ts`, `api/scripts/start-local-test-api.ts`, and `api/scripts/run-local-gate-b.ts`.

---

## 2. Pre-Checkpoint C Read-Only Migration SQL Audit

Before **Checkpoint C** (`migrate deploy`) can be authorized, perform a **strict read-only scan** of every `migration.sql` file across all 37 directories under `api/prisma/migrations/` (without executing migrations):
- Scan for `DROP`, `ALTER DATABASE`, `TRUNCATE`, `GRANT`, `REVOKE`, `CREATE ROLE`, `ALTER ROLE`, or cross-database/cluster-level statements.
- Report any occurrences with exact migration folder, file path, and line numbers so the Project Owner can confirm all migrations are safe to apply to `education_test` under `rolsuper=true`.

---

## 3. Verified Model Constraints & `TEACHER` Auth Prerequisites

Inspection of `api/prisma/schema.prisma:819–833, 1009–1017` and `api/src/routes/auth.ts:32–153` confirms:

1. **`TEACHER` Login Prerequisites (`api/src/routes/auth.ts:88–153`):**
   - `POST /api/v1/auth/login` queries `prisma.user.findUnique({ where: { email } })` (line 95), checks `user.status === "ACTIVE"` (line 96), checks `user.passwordHash` (line 99), and calls `verifyPassword()` (line 102).
   - Branch/admin checks (`lines 110–121`) execute **only** when `user.role === "SCHOOL_ADMIN"`.
   - On success, it creates a `RefreshToken` row (`lines 132–138`).
   - **Verified Conclusion:** Synthetic `TEACHER` users (`test-user-a@test.local`, `test-user-b@test.local`) authenticate with **only** a `User` row (`email`, `firstName`, `lastName`, `role: "TEACHER"`, `status: "ACTIVE"`, `passwordHash`, `isDemo: true`) and **no** `Teacher`, `School`, or `AdminSchool` records.
2. **Set-Password Prerequisites (`api/src/routes/auth.ts:32–86`):**
   - `test-invited@test.local` requires a `User` row (`email`, `firstName`, `lastName`, `role: "TEACHER"`, `status: "INVITED"`, `passwordHash: null`) and an `InviteToken` row (`userId`, `tokenHash` from `newRefreshToken()` in `api/src/lib/tokens.ts:20–24`, `expiresAt`, `usedAt: null`).

---

## 4. Checkpoint D & Checkpoint E Mutation Boundary

- **Checkpoint D (`seed-local-test-db.ts`):** Database mutation inserting synthetic `@test.local` `User` and `InviteToken` rows into `education_test` with a throwaway CSPRNG hash.
- **Checkpoint E (`run-local-gate-b.ts`):**
  - Generates a fresh in-memory `ephemeralPassword` (`randomBytes(18).toString("base64url")`), **mutates `education_test`** by updating `passwordHash` on `test-user-a@test.local` / `test-user-b@test.local` and refreshing `InviteToken` on `test-invited@test.local`, then starts `start-local-test-api.ts` on `PORT=4010` and runs the HTTP auth tests.
  - Because password rotation and `InviteToken` refresh are **database mutations** on `education_test`, they require **explicit Checkpoint E authorization** (they are not read-only).

---

## 5. Windows `tsx` Invocation & Signal / Exit Handling

- **Verified Entrypoint:** `api/node_modules/tsx/package.json:2, 24–25` (`version: 4.23.15`, `type: module`, `bin: "./dist/cli.mjs"`), and `api/node_modules/tsx/dist/cli.mjs` exists on disk.
- **Exact Invocation (`shell: false`):**
  ```ts
  spawn(process.execPath, [tsxEntrypoint, scriptRelativePath], {
    cwd: apiDir,
    env: sanitizedEnv,
    stdio: ["ignore", "pipe", "pipe"],
    shell: false,
  });
  ```
- **Windows Signal & Exit Nuance:**
  - Direct invocation of `node.exe` (`process.execPath`) with `shell: false` avoids `.cmd` wrapper issues and propagates exact numeric exit codes (`code !== 0`).
  - **Windows Signal Limitation:** On Windows, `child.kill("SIGTERM")` / `SIGINT` invokes Win32 `TerminateProcess` rather than POSIX signal delivery, so child `finally` blocks do not execute when killed externally. Therefore, `run-local-gate-b.ts` tracks the child PID, terminates `PORT=4010` cleanly in its own `finally` block (and may send an explicit shutdown or `child.kill()`), and treats `code !== 0 || signal !== null` as a hard failure. *(Exact `tsx` `--test` flag forwarding behavior when spawned programmatically via `dist/cli.mjs` on Windows is **UNVERIFIED** until Checkpoint A1 execution; `npx tsx --test` from `api/` was previously verified).*

---

## 6. Superuser Controls & Protected Databases (`education`, `emp_test_restore_verify`)

- `emp` has `rolsuper = true` (`pg_roles`). All scripts are prohibited from running `DROP`, `ALTER DATABASE`, `TRUNCATE`, `GRANT`, `REVOKE`, or `prisma migrate reset`.
- `provision-local-test-db.ts` executes only literal `CREATE DATABASE education_test;` after `assertLocalEducationTestDb()`, `docker port emp-postgres 5432` (`127.0.0.1:5435`), `system_identifier` parity (`7704728215933517859`), and `pg_database` non-existence checks pass.
- `education` and `emp_test_restore_verify` remain strictly protected; `pg_stat_database` (`stats_reset`, `tup_inserted`/`updated`/`deleted`) and `pg_database_size` provide supporting evidence alongside `pg_stat_activity`.

---

## 7. Complete Gated Checkpoint Sequence (A1, A2, B, C, D, E, F)

| Checkpoint | Authorized Scope |
| :--- | :--- |
| **A1** | Create `api/src/lib/localTestDbGuard.ts` and `api/src/localTestDbGuard.test.ts`; run DB-free guard unit tests only; independent review. |
| **A2** | Create `provision-local-test-db.ts`, `migrate-local-test-db.ts`, `seed-local-test-db.ts`, `start-local-test-api.ts`, and `run-local-gate-b.ts`. |
| **Pre-C Audit** | Read-only SQL scan of all 37 `api/prisma/migrations/*/migration.sql` files for unexpected DDL/DCL. |
| **B** | Run `provision-local-test-db.ts` (`CREATE DATABASE education_test;`). |
| **C** | Run `migrate-local-test-db.ts` (`migrate deploy`, `migrate status`, dynamic migration count check). |
| **D** | Run `seed-local-test-db.ts` (initial synthetic `@test.local` `User` & `InviteToken` inserts in `education_test`). |
| **E** | Run `run-local-gate-b.ts` (authorized password rotation + `InviteToken` refresh in `education_test`, `PORT=4010` API startup, HTTP tests, child cleanup). |
| **F** | Separate future cleanup authorization (`DROP DATABASE education_test;`). |

---

## Final Status

`PLANNING ONLY – IMPLEMENTATION AND DATABASE OPERATIONS UNAUTHORIZED`
