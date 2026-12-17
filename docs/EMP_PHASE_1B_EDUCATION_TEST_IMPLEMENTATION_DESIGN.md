# EMP Phase 1B – `education_test` Implementation Design (Revision 2)
## Hardened Fail-Closed Safeguards, Model Contracts & Gated Execution Plan

**Project:** Education Management Platform (EMP)  
**Phase:** 1B – Express Trust Proxy, Dual-Tier Auth Rate Limiting & F-02 Coverage  
**Branch:** `staging`  
**HEAD Commit:** `e708caf` (`e708cafe221ad2a56147af85087fef1f58b4f9f3`)  
**Docker Container:** `emp-postgres` (`postgres:16-alpine`, `127.0.0.1:5435->5432/tcp`)  
**Protected Databases:** `education` (active dev) and `emp_test_restore_verify` (13 MB restore-verification artifact)  
**Target Test Database:** `education_test` (new, empty, isolated)  
**Document Path:** `docs/EMP_PHASE_1B_EDUCATION_TEST_IMPLEMENTATION_DESIGN.md`  
**Revision:** 2.0 (Addresses Mandatory Security & Safety Review Findings)  
**Audit Date:** 2026-12-01  
**Mode:** DESIGN AND DOCUMENTATION ONLY *(Strict Read-Only — Zero Execution)*  

---

## 1. Executive Summary & Revision 2 Corrections

This Revision 2 design document corrects `EMP_PHASE_1B_EDUCATION_TEST_IMPLEMENTATION_DESIGN.md` to enforce strict fail-closed protections across every phase of `education_test` lifecycle management.

### Summary of Revision 2 Hardening:
1. **Fail-Closed Database Creation:** `createdb` is prohibited unless exact target validation (`Assert-LocalEducationTestDb`) passes first.
2. **Single-Process `DATABASE_URL` Binding:** Target validation, Prisma CLI resolution (`api/node_modules/.bin/prisma.cmd`), migrations, and fixture seeding are bound to the exact same process-scoped `DATABASE_URL` without cross-shell drift.
3. **Mandatory Guard Across All 5 Operations:** Database creation, migrations, fixture seeding, isolated API startup, and any future cleanup must each pass the fail-closed guard.
4. **Destructive Teardown Separated:** `DROP DATABASE` is **removed** from the normal Gate B execution sequence and isolated as a separate future operation requiring explicit Project Owner authorization.
5. **Strict URL Parsing:** Rejects malformed URLs, encoded/ambiguous paths (`%`, `..`), unexpected query parameters, missing/unexpected credentials, non-local hosts, and port/database mismatches.
6. **Verified Prisma CLI & Model Contracts:** Resolves Prisma strictly via `api/node_modules/.bin/prisma.cmd` in `api/` (`prisma/schema.prisma`) and documents exact required fields for `User` and `InviteToken` from `api/prisma/schema.prisma`.

---

## 2. Verified Repository, Prisma CLI & Model Contracts

### A. Exact Package & Prisma CLI Resolution
Inspection of root `package.json`, `api/package.json`, and `api/node_modules/.bin/` establishes:
- **Root `package.json`:** Contains only `"dev"`, `"dev:api"`, `"dev:web"` scripts; **no `prisma` dependency exists at repo root**.
- **`api/package.json`:** Declares `"prisma": "^6.16.2"` and `"@prisma/client": "^6.16.2"`.
- **Exact Prisma CLI Binary:** `api/node_modules/.bin/prisma.cmd` (or `./node_modules/.bin/prisma` on POSIX). Using bare `npx prisma` from repo root is **prohibited** because it may resolve a global or incompatible Prisma version.
- **Exact Working Directory & Schema Path:**
  - Working Directory: `api/`
  - Schema Path: `prisma/schema.prisma` (37 migrations in `prisma/migrations/` + `migration_lock.toml`).

### B. Exact Prisma Model Requirements (`api/prisma/schema.prisma`)
- **`User` Model (`api/prisma/schema.prisma:819–833`):**
  - Required fields: `email` (`String @unique`), `role` (`UserRole`: `SUPER_ADMIN | SCHOOL_ADMIN | TEACHER | ACCOUNTANT | STAFF | PARENT | STUDENT`), `firstName` (`String`), `lastName` (`String`).
  - Defaults / Nullable fields: `id` (`@default(cuid())`), `status` (`AccountStatus @default(INVITED)` — `INVITED | ACTIVE | DISABLED`), `passwordHash` (`String?`), `phone` (`String?`), `schoolId` (`String?`), `isDemo` (`Boolean @default(true)`).
  - Note (`api/src/routes/auth.ts:110–121`): `SCHOOL_ADMIN` login additionally requires `schoolId`, a `SchoolAdmin` row, and an `ACTIVE` `AdminSchool` branch assignment. Using `role: "TEACHER"` avoids unneeded school/branch coupling for rate-limit testing.
- **`InviteToken` Model (`api/prisma/schema.prisma:1009–1017`):**
  - Required fields: `userId` (`String`, FK to `User.id`), `tokenHash` (`String @unique`), `expiresAt` (`DateTime`).
  - Nullable / Default fields: `id` (`@default(cuid())`), `usedAt` (`DateTime?`), `createdAt` (`DateTime @default(now())`).

---

## 3. Strengthened Fail-Closed Database Guard Specification

The fail-closed guard (`Assert-LocalEducationTestDb`) is **mandatory before all five operations**: (1) `createdb`, (2) `prisma migrate deploy`, (3) fixture seeding, (4) isolated API startup on `PORT=4010`, and (5) any future cleanup accessing the database.

### Strict Validation Rules (Zero Substring Matching):
1. **Explicit Authorization Flag:** `ALLOW_LOCAL_TEST_DB_MUTATIONS` must strictly equal `"true"` in the current process environment (never stored in `.env`).
2. **Strict Raw URL Inspection:** Reject any whitespace, control characters, percent-encoded sequences (`%`), or path traversal (`..`) in `DATABASE_URL` before parsing.
3. **Strict URI Parsing:** Must parse cleanly via `[System.Uri]` (or Node `new URL(...)`) with scheme strictly `postgresql` or `postgres`.
4. **Credential Presence Check:** Must include explicit `emp` username and non-empty password (`UserInfo` must match `^emp:.+$`), without ever logging or printing the password.
5. **Exact Host & Port:** `Host` must be strictly `localhost` or `127.0.0.1`; `Port` must be strictly `5435`.
6. **Exact Unambiguous Database Path:** `AbsolutePath` must match `^/education_test$` strictly (rejects `education`, `emp_test_restore_verify`, `postgres`, trailing slashes, or multi-segment paths).
7. **Strict Query Parameter Allowlist:** `Query` must be either empty (`""`) or strictly `?schema=public`. Any unexpected query parameter aborts immediately.
8. **Single-Process Binding:** Validation and execution **must** run in the same process/script block so `DATABASE_URL` cannot change between check and execution.

```powershell
function Assert-LocalEducationTestDb {
  if ($env:ALLOW_LOCAL_TEST_DB_MUTATIONS -ne "true") {
    throw "ABORT: ALLOW_LOCAL_TEST_DB_MUTATIONS must strictly equal 'true'."
  }
  $raw = $env:DATABASE_URL
  if ([string]::IsNullOrWhiteSpace($raw) -or ($raw -match '[\s%]') -or ($raw -match '\.\.')) {
    throw "ABORT: DATABASE_URL is missing, contains whitespace/encoding, or has ambiguous path tokens."
  }
  if ($raw -notmatch '^(postgresql|postgres)://') {
    throw "ABORT: DATABASE_URL must use postgresql:// or postgres:// scheme."
  }
  $u = [System.Uri]($raw -replace '^(postgresql|postgres)://', 'http://')
  if ($u.UserInfo -notmatch '^emp:[^:]+$') {
    throw "ABORT: DATABASE_URL credentials do not match expected local 'emp' user."
  }
  if (($u.Host -notin @('localhost', '127.0.0.1')) -or ($u.Port -ne 5435)) {
    throw "ABORT: Host/Port ($($u.Host):$($u.Port)) is not localhost/127.0.0.1:5435."
  }
  if ($u.AbsolutePath -cne '/education_test') {
    throw "ABORT: Database path '$($u.AbsolutePath)' is not strictly '/education_test'."
  }
  if ($u.Query -notin @('', '?schema=public')) {
    throw "ABORT: Unexpected query parameters in DATABASE_URL."
  }
  Write-Output "VERIFIED FAIL-CLOSED TARGET: $($u.Host):$($u.Port)$($u.AbsolutePath)"
}
```

*(Note: Any Node.js seed/API wrapper must perform the identical `new URL(process.env.DATABASE_URL)` validation AND assert `SELECT current_database()` equals `'education_test'` before running queries).*

---

## 4. Separation of Read-Only vs. Destructive / Mutating Commands

### A. Read-Only Verification Commands (Safe Inspection Only)
```powershell
# Verify Docker container and port 5435
docker ps --filter "name=emp-postgres" --format "table {{.Names}}\t{{.Status}}\t{{.Ports}}"
docker exec emp-postgres pg_isready

# List existing databases without modifying state
docker exec emp-postgres psql -U emp -d postgres -c "\l"

# Verify Prisma migration status (after education_test exists and is validated)
# Run inside api/ in the same validated process:
.\node_modules\.bin\prisma.cmd migrate status --schema=prisma/schema.prisma
```

### B. Mutating Commands (Gated by Mandatory Fail-Closed Guard + Owner Approval)
1. **Database Creation (`createdb`):**
   - Must execute **only** after `Assert-LocalEducationTestDb` succeeds AND read-only `\l` confirms `education_test` does not exist:
   ```powershell
   Assert-LocalEducationTestDb
   docker exec emp-postgres createdb -U emp education_test
   ```
2. **Schema Migration (`prisma migrate deploy`):**
   - Executed from `api/` in the **same process** that passed `Assert-LocalEducationTestDb`:
   ```powershell
   Set-Location api
   Assert-LocalEducationTestDb
   .\node_modules\.bin\prisma.cmd migrate deploy --schema=prisma/schema.prisma
   ```
3. **Synthetic Fixture Seeding (`@test.local` only):**
   - Executed in the same validated process; Node script re-validates `DATABASE_URL` and `SELECT current_database() === 'education_test'` before inserting `test-user-a@test.local`, `test-user-b@test.local` (`TEACHER`, `ACTIVE`, `firstName`, `lastName`, Argon2id `hashPassword`), and `test-invited@test.local` (`TEACHER`, `INVITED`, `InviteToken` with `tokenHash`, `expiresAt`, `usedAt: null`).
4. **Isolated API Startup (`PORT=4010`):**
   - Guarded by `Assert-LocalEducationTestDb`; runs with `PORT=4010`, `NODE_ENV=production`, ephemeral `JWT_ACCESS_SECRET` ($\ge 32$ chars), `COOKIE_SECURE=false`, `WEB_ORIGIN=http://localhost:5173`, `SUPER_ADMIN_EMAIL=""`, `SUPER_ADMIN_PASSWORD=""`.

### C. Separate Future Cleanup Operation (Excluded from Normal Execution Sequence)
`DROP DATABASE` is **NOT** part of the normal Gate B test sequence. It may only be executed later under a **separate, explicit Project Owner authorization** after passing `Assert-LocalEducationTestDb` and verifying `education` and `emp_test_restore_verify` remain intact:
```powershell
# SEPARATE FUTURE OPERATION ONLY — DO NOT INCLUDE IN NORMAL TEST RUN
Assert-LocalEducationTestDb
docker exec emp-postgres psql -U emp -d postgres -c "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = 'education_test' AND pid <> pg_backend_pid();"
docker exec emp-postgres psql -U emp -d postgres -c "DROP DATABASE IF EXISTS education_test;"
```

---

## 5. Gated Step-by-Step Execution Plan (Future Authorization Required)

| Step | Action | Mandatory Precondition / Guard | Owner Checkpoint |
| :--- | :--- | :--- | :--- |
| **Step 0** | Implement & review executable fail-closed guard + synthetic fixture script | Read-only design approved; zero DB access | **Checkpoint 0 (Script Review)** |
| **Step 1** | Create empty `education_test` via `createdb` | `Assert-LocalEducationTestDb` passes + `\l` confirms absent | **Checkpoint 1 (Approve DB Creation)** |
| **Step 2** | Run `.\node_modules\.bin\prisma.cmd migrate deploy --schema=prisma/schema.prisma` from `api/` | Same-process `DATABASE_URL` validated by guard | **Checkpoint 2 (Approve Migrations)** |
| **Step 3** | Seed synthetic `@test.local` `User` & `InviteToken` fixtures | Same-process guard + SQL `current_database() = 'education_test'` | **Checkpoint 3 (Approve Seeding)** |
| **Step 4** | Start isolated API on `PORT=4010` & run Local Gate B HTTP tests | Same-process guard + `PORT=4010` free + `NODE_ENV=production` | **Checkpoint 4 (Approve API & Tests)** |
| **Step 5** | *(Separate Future Task)* Terminate `education_test` sessions & `DROP DATABASE` | Separate explicit Owner authorization + guard | **Checkpoint 5 (Separate Cleanup Approval)** |

---

## 6. Remaining Risks & Final Verdict

| Risk | Status / Mitigation |
| :--- | :--- |
| **Guard scripts not yet implemented as executable code** | `Assert-LocalEducationTestDb` and the synthetic `@test.local` seed script exist only as design specifications; they must be authored and verified before any DB step runs. |
| **Accidental targeting of `education` or `emp_test_restore_verify`** | Mitigated by strict URI/path/credential parsing, same-process `DATABASE_URL` binding, and SQL `current_database()` verification. |
| **Cloud proxy gap (`S-01`, `S-02`)** | Local `PORT=4010` testing cannot prove Render's reverse-proxy header behavior; Render staging remains required for Gate C. |

### **FINAL VERDICT: NOT APPROVED – REVISION REQUIRED**

*(Revision 2 is documented, and execution remains **NOT APPROVED** until the executable fail-closed guard and synthetic fixture scripts are implemented, independently verified, and demonstrated under explicit owner checkpoints without touching `education` or `emp_test_restore_verify`.)*
