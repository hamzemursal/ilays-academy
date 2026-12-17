# EMP Phase 1B – Local Test Database Safety Design
## Isolated `education_test` Architecture, Fail-Closed Guards & Execution Plan

**Project:** Education Management Platform (EMP)  
**Phase:** 1B – Express Trust Proxy & Dual-Tier Authentication Rate Limiting  
**Branch:** `staging`  
**HEAD Commit:** `ff35ca7fb0d76489bd1d968e24c388b07b2c3ec0`  
**Document Path:** `docs/EMP_PHASE_1B_LOCAL_TEST_DATABASE_SAFETY_DESIGN.md`  
**Audit Date:** 2026-11-30  
**Mode:** STRICT READ-ONLY DESIGN AUDIT  
**Execution Status:** Zero databases created, zero SQL executed, zero migrations/seeds run, zero `.env` or source files modified, and zero Docker containers altered.

---

## 1. Executive Summary

This document defines a safe, isolated local PostgreSQL test database architecture (**`education_test`**) inside the existing `emp-postgres` container (`postgres:16-alpine`, host port `5435`) so that Phase 1B Gate B HTTP authentication tests can be executed locally without touching the active **`education`** development database or any Render cloud environment.

### Core Design Conclusions:
1. **Safe Co-Existence:** PostgreSQL supports multiple logical databases within one cluster. `education_test` can safely reside inside `emp-postgres` alongside `education` with complete schema, table, and row isolation.
2. **Fail-Closed Target Guard:** Every migration, seed, API launch, and cleanup step must pass a strict fail-closed validation checking exact host (`localhost` / `127.0.0.1`), exact port (`5435`), exact database name (`education_test`), and explicit local test authorization (`ALLOW_LOCAL_TEST_DB_MUTATIONS=true`).
3. **Isolated API Process:** A dedicated test API process must bind to a separate port (e.g., `PORT=4010`) with process-scoped environment overrides so it does not collide with the normal local development API on port `4000` or its `education` database.
4. **Cloud Boundary Reminder:** Local `education_test` testing validates live `authRouter` + rate-limiter HTTP behavior, but **cannot** verify Render's physical reverse-proxy headers (S-01, S-02), which still require Render staging.

---

## 2. Repository & Infrastructure Inspection Findings

| Component | File / Source | Verified Behavior | Design Implication |
| :--- | :--- | :--- | :--- |
| **Prisma Schema** | `api/prisma/schema.prisma` (lines 1–9) | `provider = "postgresql"`, `url = env("DATABASE_URL")`. | Database target is controlled entirely by `DATABASE_URL` in process environment. |
| **Migration History** | `api/prisma/migrations/` | 37 migration directories + `migration_lock.toml`. | `prisma migrate deploy` applies all 37 migrations non-interactively to an empty `education_test`. |
| **Prisma Client** | `api/src/lib/prisma.ts` (lines 1–3) | `export const prisma = new PrismaClient();`. | Reads `DATABASE_URL` directly from `process.env`. |
| **Env Loading** | `api/src/config.ts` (line 1) | `import "dotenv/config";` (does not overwrite pre-set `process.env` vars). | Explicit shell env vars (`DATABASE_URL`, `PORT`, `JWT_ACCESS_SECRET`) override `api/.env` safely without editing `.env`. |
| **Startup Bootstrap** | `api/src/index.ts` (line 7), `api/src/lib/bootstrapSuperAdmin.ts` | Calls `await bootstrapSuperAdmin()` before `.listen()`; skips if `SUPER_ADMIN_EMAIL` / `SUPER_ADMIN_PASSWORD` are empty. | Explicitly set `SUPER_ADMIN_EMAIL=""` and `SUPER_ADMIN_PASSWORD=""` on the isolated test API unless intentionally testing bootstrap. |
| **Docker Postgres** | `docker ps` & `docker-compose.yml` | Container `emp-postgres` (`postgres:16-alpine`), Up 4 days, `127.0.0.1:5435->5432/tcp`. (`docker-compose.yml` lists `5434`, active container uses `5435`). | All local test connections must target `127.0.0.1:5435` / `localhost:5435`. |
| **Rate Limiter Env Gate** | `api/src/middleware/rateLimit.ts` (lines 185, 239, 299) | Bypasses only when `process.env.NODE_ENV === "test" && !skipTestBypass`. | Isolated test API must run with `NODE_ENV=production` so Tier 1 & Tier 2 rate limiters are active. |

---

## 3. Proposed Database Creation & Verification Commands (DO NOT EXECUTE YET)

> [!CAUTION]
> **Read-Only Audit:** The commands below are proposed for future authorized execution only. None have been executed.

### Step 3.1: Verify Existing Databases (Read-Only Check)
```powershell
docker exec emp-postgres psql -U emp -d postgres -lqt
```
*Expected:* Confirms `education` exists and `education_test` does not yet exist (or identifies if `education_test` already exists).

### Step 3.2: Create Isolated `education_test` Database
```powershell
docker exec emp-postgres createdb -U emp education_test
```
*Safety Note:* `createdb` creates an empty logical database named `education_test` without reading, altering, or locking `education`.

### Step 3.3: Verify Connection & Database Identity
```powershell
docker exec emp-postgres psql -U emp -d education_test -c "SELECT current_database(), current_user, inet_server_port();"
```
*Expected:* `current_database = education_test`.

---

## 4. Fail-Closed Database Target Verification Procedure

Before **any** migration, seed, API startup, or cleanup command targets `education_test`, the operator/script must execute a fail-closed check verifying:
1. `ALLOW_LOCAL_TEST_DB_MUTATIONS === "true"` (ephemeral, never stored in `.env`).
2. `DATABASE_URL` parses via `new URL(...)` with protocol `postgresql:` or `postgres:`.
3. `parsed.hostname` is strictly `"localhost"` or `"127.0.0.1"` (rejects any remote or Render host).
4. `parsed.port` is strictly `"5435"` (matches `emp-postgres`).
5. `parsed.pathname.replace(/^\/+/, "")` is strictly `"education_test"` (explicitly rejects `"education"` or any other name).
6. Immediate termination (`exit 1`) on any mismatch, without printing credentials or the full `DATABASE_URL`.

### Proposed PowerShell Pre-Flight Guard (For Authorized Session Use)
```powershell
function Assert-LocalTestDatabase {
  if ($env:ALLOW_LOCAL_TEST_DB_MUTATIONS -ne "true") {
    throw "ABORT: ALLOW_LOCAL_TEST_DB_MUTATIONS must be 'true'."
  }
  if (-not $env:DATABASE_URL) {
    throw "ABORT: DATABASE_URL is not set."
  }
  $u = [System.Uri]($env:DATABASE_URL -replace '^postgresql://|^postgres://', 'http://')
  $db = $u.AbsolutePath.TrimStart('/')
  if (($u.Host -notin @('localhost', '127.0.0.1')) -or ($u.Port -ne 5435) -or ($db -ne 'education_test')) {
    throw "ABORT: Target ($($u.Host):$($u.Port)/$db) is not localhost:5435/education_test."
  }
  Write-Output "VERIFIED: Fail-closed target is $($u.Host):$($u.Port)/$db"
}
```

---

## 5. Safe Migration Commands for `education_test` Only

1. **Never** run `npm run db:migrate` (`prisma migrate dev`), which is interactive and may check/reset shadow databases.
2. Run `prisma migrate deploy` only in an isolated shell session where `Assert-LocalTestDatabase` has passed:
   ```powershell
   # Executed after setting process-scoped $env:DATABASE_URL for education_test and passing Assert-LocalTestDatabase
   npx --prefix api prisma migrate deploy --schema=api/prisma/schema.prisma
   ```
3. Verify migration status against `education_test`:
   ```powershell
   npx --prefix api prisma migrate status --schema=api/prisma/schema.prisma
   ```

---

## 6. Disposable Test Users & Invitation-Token Fixtures

**Prohibition:** Do not run `api/prisma/seed.ts` (`npm run db:seed`), and do not copy users, password hashes, or tokens from `education` or production.

Instead, an authorized inline/ephemeral fixture script targeting **only `education_test`** (guarded by the fail-closed check) should create strictly synthetic `@test.local` records using the application's exact cryptographic primitives:
- **Password Hashing:** `hashPassword()` from `api/src/lib/passwords.ts` (Argon2id: `memoryCost: 19456`, `timeCost: 2`, `parallelism: 1`).
- **Token Hashing:** `newRefreshToken()` / `hashRefreshToken()` from `api/src/lib/tokens.ts` (`randomBytes(32).toString("base64url")` + SHA-256 hex digest).

| Fixture Purpose | Email | Role & Status | Auth / Token Artifact | Scenarios Covered |
| :--- | :--- | :--- | :--- | :--- |
| **Primary Lockout & Reset User** | `test-user-a@test.local` | `TEACHER`, `ACTIVE` | Disposable password (`>=8` chars) hashed with Argon2id | S-06, S-07, S-11, S-15 |
| **Shared-IP Isolation User** | `test-user-b@test.local` | `TEACHER`, `ACTIVE` | Disposable password (`>=8` chars) hashed with Argon2id | S-10 |
| **Invitation Token User** | `test-invited@test.local` | `TEACHER`, `INVITED`, `passwordHash: null` | `InviteToken` row (`tokenHash`, `expiresAt: +24h`, `usedAt: null`); plaintext token held in memory/session only | S-13, S-15 |

---

## 7. Isolated Local API Instance Launch Plan

To avoid interfering with the normal development API (port `4000` connected to `education`):
1. Bind the test API instance to a dedicated port: **`PORT=4010`**.
2. Set process-scoped environment variables (without modifying `.env` or `api/.env`):
   - `DATABASE_URL` $\to$ `education_test` on `localhost:5435`
   - `PORT=4010`
   - `NODE_ENV=production` (ensures rate limiting and error masking are active)
   - `JWT_ACCESS_SECRET` $\to$ ephemeral $\ge 32$-char random hex secret (never a production secret)
   - `WEB_ORIGIN=http://localhost:5173`
   - `COOKIE_SECURE=false` (allows local HTTP cookie testing)
   - `SUPER_ADMIN_EMAIL=""` and `SUPER_ADMIN_PASSWORD=""`
3. Start via `npx --prefix api tsx src/index.ts` (or compiled `node api/dist/index.js`) in a dedicated background/test session, verify `GET http://localhost:4010/api/v1/health` returns `{"ok":true}`, execute S-03–S-08, S-10–S-11, S-13–S-15, and terminate the port `4010` process immediately after testing.

---

## 8. Cleanup Procedures (Strictly Scoped to `education_test`)

After local testing completes (or if a reset is needed between test runs):
1. Stop the isolated API process on port `4010` so no pooled connections remain open.
2. Terminate any remaining PostgreSQL sessions bound **strictly** to `education_test`:
   ```sql
   SELECT pg_terminate_backend(pid)
   FROM pg_stat_activity
   WHERE datname = 'education_test' AND pid <> pg_backend_pid();
   ```
3. Drop only `education_test` (never `education`):
   ```powershell
   docker exec emp-postgres psql -U emp -d postgres -c "DROP DATABASE IF EXISTS education_test;"
   ```
4. Verify `education` remains intact and `education_test` is removed:
   ```powershell
   docker exec emp-postgres psql -U emp -d postgres -lqt
   ```

---

## 9. Risks, Rollback Boundaries & Execution Sequence

| Risk | Severity | Mitigation |
| :--- | :--- | :--- |
| **Accidental targeting of `education`** | High | Mandatory `Assert-LocalTestDatabase` check before every migration, seed, API launch, and cleanup; never edit `.env` or `api/.env`. |
| **Port `4000` collision with dev API** | Medium | Isolated test API strictly uses `PORT=4010`. |
| **Rate-limiter bypassed in `NODE_ENV=test`** | Medium | Isolated test API runs with `NODE_ENV=production` and an ephemeral $\ge 32$-char `JWT_ACCESS_SECRET`. |
| **Cloud proxy mismatch** | Info | Local loopback testing does not prove Render ingress behavior; S-01 and S-02 remain Render staging prerequisites for Gate C. |

### Step-by-Step Authorized Execution Sequence (Future)
1. Run read-only `psql -lqt` check on `emp-postgres`.
2. Create `education_test` database and verify `current_database()`.
3. Set process-scoped `DATABASE_URL` + `ALLOW_LOCAL_TEST_DB_MUTATIONS=true` and run `Assert-LocalTestDatabase`.
4. Run `prisma migrate deploy` on `education_test`.
5. Seed disposable `@test.local` users and invite token into `education_test`.
6. Start isolated API on `PORT=4010` (`NODE_ENV=production`) and run S-03–S-08, S-10–S-11, S-13–S-15.
7. Stop `PORT=4010` API and execute `education_test` cleanup.

---

## 10. Final Verdict

### **VERDICT: READY FOR OWNER AUTHORIZATION**

**Justification:**
- All repository behaviors (`config.ts`, `index.ts`, `bootstrapSuperAdmin.ts`, `prisma.ts`, `rateLimit.ts`, `passwords.ts`, `tokens.ts`, `emp-postgres` port `5435`) are verified.
- The `education_test` design provides complete logical isolation from `education`, fail-closed target validation, port isolation (`4010` vs `4000`), and non-destructive cleanup.
- Zero databases, containers, `.env` files, or source files were modified during this audit.

*Stop condition reached. Awaiting explicit Project Owner authorization before creating `education_test` or executing any local DB-backed tests.*
