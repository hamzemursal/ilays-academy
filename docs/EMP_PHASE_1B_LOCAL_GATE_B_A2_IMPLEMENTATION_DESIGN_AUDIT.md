# EMP Phase 1B – Checkpoint A2 Implementation Design Audit
## Independent Read-Only Security & Implementation Review of Operational Scripts

**Project:** Education Management Platform (EMP)  
**Phase:** 1B – Local Gate B Authentication Verification  
**Branch:** `staging`  
**HEAD Commit:** `e708caf` (`e708cafe221ad2a56147af85087fef1f58b4f9f3`)  
**Checkpoint A1 Status:** `APPROVED` (`api/src/lib/localTestDbGuard.ts`, `api/src/localTestDbGuard.test.ts` — 13/13 passing)  
**Document Path:** `docs/EMP_PHASE_1B_LOCAL_GATE_B_A2_IMPLEMENTATION_DESIGN_AUDIT.md`  
**Audit Date:** 2026-12-01  
**Mode:** STRICT READ-ONLY – NO IMPLEMENTATION  

---

## 1. Executive Summary & Repository State

This independent read-only audit evaluates the proposed **Checkpoint A2** operational scripts defined in `docs/EMP_PHASE_1B_LOCAL_GATE_B_IMPLEMENTATION_PLAN.md` (Revision 6) before any script creation is authorized.

### Verified Repository State:
- **Git Branch & HEAD:** `staging` at `e708caf` (with Checkpoint A1 untracked files `api/src/lib/localTestDbGuard.ts` and `api/src/localTestDbGuard.test.ts`).
- **Referenced Docs:** `docs/EMP_PHASE_1B_LOCAL_GATE_B_IMPLEMENTATION_PLAN.md` (Revision 6) and `docs/EMP_PHASE_1B_EDUCATION_TEST_IMPLEMENTATION_DESIGN.md` (Revision 2) exist. Note: `docs/EMP_PHASE_1B_LOCAL_GATE_B_DESIGN.md` does **not** exist (`Test-Path` = `False`).
- **PostgreSQL Driver Discovery:** `pg` is **NOT** installed in `api/package.json` or `api/node_modules/pg` (`Test-Path` = `False`). Only `@prisma/client` (`^6.16.2`) is installed. Therefore, A2 scripts cannot `import pg` and must use `PrismaClient` with explicit `datasources: { db: { url } }`.
- **Migration SQL Safety:** All **37** `migration.sql` files under `api/prisma/migrations/` were scanned; zero `DROP DATABASE`, `DROP SCHEMA`, `DROP TABLE`, `TRUNCATE`, `ALTER DATABASE`, `GRANT`, `REVOKE`, or role-management statements exist.

**Final Verdict:** **APPROVED WITH CONDITIONS** *(A2 script creation is safe to authorize once the `@prisma/client` driver constraint, `::text` BigInt cast for `system_identifier`, and Windows child-process cleanup conditions below are enforced).*

---

## 2. File-by-File Design Findings

| Inspected File | Verified Evidence | Audit Finding |
| :--- | :--- | :--- |
| `api/src/lib/localTestDbGuard.ts` | Lines 1–100: zero `prisma`/`dotenv` imports, strict URI + `\uFEFF`/Unicode whitespace + fragment + `..` checks, throws `Error`, structural `QueryCapableClient`. | **VERIFIED:** Ready for A2 scripts to import directly. |
| `api/src/localTestDbGuard.test.ts` | Lines 1–202: 13 DB-free tests passing (`13/13`, exit code `0`). | **VERIFIED.** |
| `api/package.json` | Lines 1–39: `"type": "module"`, `@prisma/client: ^6.16.2`, `prisma: ^6.16.2`, `tsx: ^4.20.5`; **no `pg` package**. | **CRITICAL FINDING:** A2 scripts must use `PrismaClient` (not `pg`). |
| `api/prisma/schema.prisma` | Lines 819–833 (`User`), 1009–1017 (`InviteToken`). | **VERIFIED:** `TEACHER` fixtures require only `User` (+ `InviteToken` for invited user). |
| `api/prisma/migrations/` | 37 migration folders + `migration_lock.toml`. | **VERIFIED:** Safe to apply to `education_test` only. |

---

## 3. Proposed A2 Script Inventory

| # | Exact Path | Responsibility | Required Inputs | Required Guard Checks | DB Privileges | Failure Behavior | Protected DB Impact | Auth Gate |
| :- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | `api/scripts/provision-local-test-db.ts` | Verify cluster parity (`emp-postgres` vs TCP) & execute literal `CREATE DATABASE education_test;` | `ALLOW_LOCAL_TEST_DB_MUTATIONS=true`, `DATABASE_URL` | `assertLocalEducationTestDb()`, `docker port`, `system_identifier::text` parity, `pg_roles` check, `pg_database` absent check | `CREATEDB` + `pg_control_system()` (`emp` has `rolsuper=t`, `rolcreatedb=t`) | Throws `Error`; zero retries; zero `DROP` | **None** (never connects to `education` / `emp_test_restore_verify`) | **Checkpoint B** to run |
| 2 | `api/scripts/migrate-local-test-db.ts` | Spawn Prisma JS CLI (`migrate deploy` + `status`) & verify applied count == `api/prisma/migrations/` dir count | Same as #1 | `assertLocalEducationTestDb()`, `system_identifier::text` parity, `assertConnectedDatabaseIsEducationTest()`, `status === 0` | Schema DDL in `education_test` only | Throws on non-zero exit / signal; zero `migrate reset` | **None** | **Pre-C + Checkpoint C** to run |
| 3 | `api/scripts/seed-local-test-db.ts` | Insert synthetic `@test.local` `User` & `InviteToken` rows with throwaway CSPRNG hashes | Same as #1 | `assertLocalEducationTestDb()` before dynamic `import("../src/lib/prisma.js")`, `assertConnectedDatabaseIsEducationTest()` | `INSERT`/`UPDATE` in `education_test` only | Throws `Error`; zero writes to protected DBs | **None** | **Checkpoint D** to run |
| 4 | `api/scripts/start-local-test-api.ts` | Guarded launcher for isolated API on `PORT=4010` | Same as #1 + `PORT=4010`, `NODE_ENV=production`, ephemeral `JWT_ACCESS_SECRET` | `assertLocalEducationTestDb()` before dynamic `import("../src/index.js")` | Read/write auth tables in `education_test` | Throws before server binds if guard fails | **None** | **Checkpoint E** to run |
| 5 | `api/scripts/run-local-gate-b.ts` | Generate in-memory CSPRNG password, rotate `@test.local` hashes & `InviteToken` in `education_test`, spawn `start-local-test-api.ts`, run HTTP tests, stop child | Same as #1 | `assertLocalEducationTestDb()`, `assertConnectedDatabaseIsEducationTest()`, `pg_stat_activity` check | `UPDATE` `@test.local` rows in `education_test` | Terminates `PORT=4010` child in `finally`; never drops DB | **None** | **Checkpoint E** to run |

---

## 4. Database Isolation & Safety Analysis

- **Protected Databases (`education`, `emp_test_restore_verify`):** Neither database is ever targeted by `DATABASE_URL` (rejected by `assertLocalEducationTestDb()`), SQL queries, or cleanup.
- **Provisioning Safeguards:**
  - `docker port emp-postgres 5432` must return `127.0.0.1:5435`.
  - `SELECT system_identifier::text AS id FROM pg_control_system();` via `docker exec emp-postgres` must equal TCP `adminUrl` (`/postgres`, cloned from validated `URL`). *(Casting `::text` is required because `PrismaClient` returns `int8` as `BigInt`).*
  - `CREATE DATABASE education_test;` is a hardcoded unparameterized literal executed only if `pg_database` shows `education_test` does not exist.
  - Zero `DROP`, `ALTER DATABASE`, `TRUNCATE`, `GRANT`, `REVOKE`, or `migrate reset` statements appear in any A2 script.

---

## 5. Migration Safety Findings (`api/prisma/migrations/`)

Read-only `Select-String` scan across all **37** `migration.sql` files found **zero** `DROP DATABASE`, `DROP SCHEMA`, `DROP TABLE`, `TRUNCATE`, `ALTER DATABASE`, `CREATE DATABASE`, `GRANT`, `REVOKE`, `CREATE ROLE`, or `ALTER ROLE` statements.

The only `DROP` matches across all 37 files are benign schema evolutions within `public`:
- `20261011194500_transfer_workflow/migration.sql:4–5`: `ALTER COLUMN ... DROP NOT NULL`
- `20261019090000_sync_missing_dashboard_tables/migration.sql:23`: `DROP INDEX "Guardian_registeredSchoolId_idx"`
- `20261028160000_student_reenrollment_and_return/migration.sql:5`: `DROP INDEX IF EXISTS "Enrollment_studentId_academicYearId_key"`
- `20261111191529_add_global_identity_and_staff_management/migration.sql:8, 22–23`: `DROP CONSTRAINT "StaffMember_userId_fkey"`, `ALTER COLUMN ... DROP NOT NULL`

---

## 6. Windows / Node.js Execution Risks

1. **Direct `process.execPath` Invocation (`shell: false`):**
   - `api/node_modules/tsx/dist/cli.mjs` (`tsx 4.23.15`) and `api/node_modules/prisma/build/index.js` (`prisma 6.19.3`) are both verified present on disk.
   - Spawning `process.execPath` (`node.exe`) with `shell: false` avoids Windows `.cmd` quoting vulnerabilities and reliably propagates numeric exit codes.
2. **Windows `TerminateProcess` Signal Behavior:**
   - Calling `child.kill()` on Windows terminates the child process immediately without running child `finally` blocks (e.g., `prisma.$disconnect()` inside `start-local-test-api.ts`). `run-local-gate-b.ts` must cleanly close HTTP clients and wait for child exit before returning.
3. **ESM Static Import Hoisting:**
   - `seed-local-test-db.ts` and `start-local-test-api.ts` must **only** import `localTestDbGuard.js` statically and load `prisma.js` / `index.js` via `await import(...)` after `assertLocalEducationTestDb()` passes.

---

## 7. Failure Scenarios & Mitigations

- **Docker down / Port `5435` closed:** `docker port` or `adminUrl` connection fails before `CREATE DATABASE`; abort with non-zero exit.
- **Cluster `system_identifier` mismatch:** Abort immediately before `CREATE DATABASE` or `migrate deploy`.
- **`education_test` already exists:** `provision-local-test-db.ts` aborts without dropping or resetting.
- **Migration / seed / HTTP failure:** Propagate non-zero exit code; stop `PORT=4010` child in `finally`; **never** auto-retry and **never** execute `DROP DATABASE`.

---

## 8. Remaining Blockers (For Subsequent Checkpoints)

- **A2 Implementation Not Yet Authorized:** The 5 scripts in Section 3 have not been created.
- **Database Operations Unauthorized:** Checkpoints B (`createdb`), C (`migrate deploy`), D (`seed`), E (`PORT=4010` + HTTP tests), and F (separate cleanup) remain unauthorized.
- **Cloud Proxy Gap (`S-01`, `S-02`):** Local `PORT=4010` testing cannot verify Render ingress behavior.

---

## 9. Final Verdict

### **VERDICT: APPROVED WITH CONDITIONS**

Checkpoint A2 script creation is **approved for owner authorization**, subject to these mandatory implementation conditions:
1. Use `PrismaClient` (`@prisma/client`) with `datasources: { db: { url } }` instead of `pg` (since `pg` is not installed).
2. Cast `system_identifier::text` in `pg_control_system()` queries to avoid `BigInt` comparison/serialization issues.
3. Use `process.execPath` with `shell: false` against `node_modules/prisma/build/index.js` and `node_modules/tsx/dist/cli.mjs`.
4. Enforce dynamic `await import(...)` after `assertLocalEducationTestDb()` in `seed-local-test-db.ts` and `start-local-test-api.ts`.
5. Creating A2 scripts does **not** authorize executing Checkpoints B, C, D, E, or F.
