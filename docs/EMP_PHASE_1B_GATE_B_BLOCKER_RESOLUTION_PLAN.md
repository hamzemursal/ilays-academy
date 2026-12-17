# EMP Phase 1B – Gate B Blocker Resolution Plan
## Technical Resolution Strategy for Staging Readiness and Verification

**Project:** Education Management Platform (EMP)  
**Phase:** 1B – Express Trust Proxy & Dual-Tier Authentication Rate Limiting  
**Target Gate:** Gate B – Staging Environment Readiness  
**Target Repository:** `https://github.com/hamzemursal/ilays-academy`  
**Document Path:** `docs/EMP_PHASE_1B_GATE_B_BLOCKER_RESOLUTION_PLAN.md`  
**Audit & Plan Date:** 2026-11-30  
**Audit Mode:** STRICT READ-ONLY AUDIT & PLANNING  
**Execution Status:** Zero code changes, zero test accounts created, zero database connections, zero deployments, and zero Git mutations performed.

---

## 1. Executive Summary

In `docs/EMP_PHASE_1B_GATE_B_READINESS_AUDIT.md`, the independent audit issued a verdict of **NOT READY** for Gate B due to five critical blockers spanning staging hosting, GitHub synchronization, database isolation, test-data provisioning, and proxy IP observability.

Following the successful commit and fast-forward push of **Phase 1A** (`000290c52fc8fd9be93f2d7d377d97f8b01817ec`), this document establishes a concrete, secure, dependency-ordered engineering plan to resolve all five blockers. Resolving these blockers will establish a fully isolated, observable, and safely testable staging environment, enabling the formal authorization of Gate B and the execution of the Phase 1B staging test suite (scenarios S-01 through S-18).

---

## 2. Five-Blocker Status Summary

| Blocker ID | Blocker Description | Current Repository Status | Target Resolution State | Dependency Order |
| :--- | :--- | :--- | :--- | :--- |
| **Blocker 1** | Render Staging Service | **BLOCKED:** No staging service or URL documented (`[STAGING DOMAIN REQUIRED]`). | Dedicated Render Web Service configured on isolated staging domain (e.g. `api-staging.ilaysacademy.com`). | Step 3 (requires Blocker 2 & 3) |
| **Blocker 2** | GitHub Synchronization | **PARTIALLY RESOLVED:** Phase 1A is pushed (`000290c`). Phase 1B code is uncommitted locally. | Phase 1B committed locally as atomic commit and pushed to GitHub `main` or `staging` branch. | Step 1 (Prerequisite for remote deployment) |
| **Blocker 3** | Isolated Staging Database | **NOT VERIFIED:** No staging database configuration exists. | Dedicated staging PostgreSQL instance provisioned, schema migrated via `prisma migrate deploy`, zero production data. | Step 2 (Prerequisite for service startup) |
| **Blocker 4** | Test Accounts & Seed Procedure | **NOT READY:** Only demo seed script (`api/prisma/seed.ts`) exists; no disposable accounts or tokens. | Dedicated staging seed script provisioning disposable test accounts (`SUPER_ADMIN`, `TEACHER`, `SCHOOL_ADMIN`) and invite tokens. | Step 4 (Executed against staging DB) |
| **Blocker 5** | Client IP Observability | **BLOCKED:** No HTTP request logging exists; `/api/v1/health` does not output `req.ip`. | Approved staging-only middleware logging masked client IP (`SHA256(ip + salt).slice(0, 8)`) to container stdout. | Step 5 (Prerequisite for S-01/S-02 verification) |

---

## 3. Detailed Resolution Steps for Each Blocker

### Blocker 1 – Render Staging Web Service
- **Current Finding:** The repository contains no Render Blueprint (`render.yaml`) or staging URL. Render configuration resides entirely in Render's cloud dashboard.
- **Required Technical Resolution:**
  1. *Service Provisioning:* In the Render dashboard, provision a separate Web Service named `emp-api-staging` (Runtime: `Node`, Environment: `Node 20+`).
  2. *Build & Start Commands:*
     - Build Command: `npm install --prefix api && npm run build --prefix api`
     - Start Command: `npm run start --prefix api` (executes `node dist/index.js`)
  3. *Environment Variable Matrix:*
     ```ini
     NODE_ENV=staging
     PORT=10000
     DATABASE_URL=postgresql://emp_staging_user:[PASSWORD]@emp-staging-db.render.com:5432/education_staging?sslmode=require
     JWT_ACCESS_SECRET=[DEDICATED_STAGING_RANDOM_HEX_64_CHARS]
     WEB_ORIGIN=https://staging.ilaysacademy.com
     COOKIE_SECURE=true
     ```
  4. *Staging Domain Documentation:* Once provisioned, document the exact HTTPS domain (e.g. `https://emp-api-staging.onrender.com`) in `docs/EMP_PHASE_1B_STAGING_VERIFICATION_PLAN.md`, replacing `[STAGING DOMAIN REQUIRED]`.
- **Render Ingress & Trust Proxy Rule:** Because Render utilizes an ingress routing proxy, `app.set("trust proxy", 1)` will evaluate the single upstream hop. Staging testing will empirically verify this ingress layer.

---

### Blocker 2 – GitHub Synchronization of Phase 1B
- **Current Finding:**
  - `origin/main` and local `main` are synchronized at Phase 1A commit `000290c52fc8fd9be93f2d7d377d97f8b01817ec`.
  - Phase 1B implementation (`api/src/app.ts`, `api/src/middleware/rateLimit.ts`) and test (`api/src/trustProxyAndRateLimit.test.ts`) exist as uncommitted working-tree changes.
- **Required Technical Resolution:**
  1. *Pre-Commit Verification:* Confirm working-tree diff against `000290c` strictly contains only authorized Phase 1B files.
  2. *Atomic Local Commit:* Stage and commit only Phase 1B files:
     ```bash
     git add api/src/app.ts api/src/middleware/rateLimit.ts api/src/trustProxyAndRateLimit.test.ts docs/EMP_PHASE_1B_*.md
     git commit -m "feat(security): implement trust proxy and dual-tier authentication rate limiting"
     ```
  3. *Branch & Push Decision:*
     - Option A (Direct Main): Push directly to `origin/main` if Render staging auto-deploys from `main`.
     - Option B (Staging Branch): Create branch `staging` at the Phase 1B commit and push `origin staging` if Render staging is wired to a dedicated branch.
  4. *Exclusion Invariant:* Maintain exclusion of `parent-avatar.svg`, `parent-afvatar.svg`, EMP 50K architecture files, and root duplicate markdown files.

---

### Blocker 3 – Dedicated Isolated Staging Database
- **Current Finding:** The repository references local Docker PostgreSQL (`localhost:5434`) and production containerized PostgreSQL (`postgres:5432`). There is no documented staging database configuration.
- **Required Technical Resolution:**
  1. *Database Provisioning:* Provision a dedicated Render PostgreSQL instance named `emp-staging-db` (or standalone cloud PostgreSQL 16 instance).
  2. *Strict Production Isolation Rules:*
     - Network Isolation: The staging database must reside in a separate VPC or cloud project with no network peering to production.
     - Credential Isolation: Staging database credentials must be completely distinct from production credentials.
     - Zero Production Data: Under no circumstances may production database backups or student/parent/staff PII be restored into staging.
  3. *Schema Initialization Procedure:*
     - Deploy schema cleanly using Prisma CLI:
       ```bash
       npx prisma migrate deploy --schema=api/prisma/schema.prisma
       ```
     - Validates that all PostgreSQL tables, enums (`UserRole`, `AccountStatus`), and foreign key constraints are generated without manual SQL editing.
  4. *Backup & Reset Strategy:* Configure staging automated daily backups and define a one-line reset command (`npx prisma migrate reset --force`) to allow resetting staging state if rate-limiting tests saturate database connections.

---

### Blocker 4 – Test Accounts and Staging Provisioning Procedure
- **Current Finding:** The existing seed script (`api/prisma/seed.ts`) generates only generic demo data (`DemoAdmin#2026`). It does not create isolated test fixtures for multi-role verification or disposable invite tokens.
- **Required Technical Resolution:**
  1. *Dedicated Staging Seed Script:* Author a non-destructive staging provisioning script at `api/prisma/seed-staging.ts` (invoked via `npm run db:seed:staging`).
  2. *Minimum Required Test Accounts:*
     - **SUPER_ADMIN Account:** `staging-superadmin@staging.local` (Status: `ACTIVE`, known test password) — For administrative verification.
     - **SCHOOL_ADMIN Account:** `staging-schooladmin@staging.local` (Status: `ACTIVE`, linked to `SchoolAdmin` record) — For role isolation testing.
     - **TEACHER Account:** `staging-teacher@staging.local` (Status: `ACTIVE`, linked to `Teacher` record) — For role isolation testing.
     - **Disposable Test User A:** `test-user-a@staging.local` (Status: `ACTIVE`) — Target for 10-attempt lockout test (S-06) and success reset test (S-07).
     - **Disposable Test User B:** `test-user-b@staging.local` (Status: `ACTIVE`) — Target for shared-IP account independence test (S-10).
  3. *Dedicated Staging Invite Token Provisioning:*
     - Generate a cryptographically secure token using `randomBytes(32).toString("base64url")`.
     - Hash token using SHA-256 (`createHash("sha256").update(token).digest("hex")`).
     - Create an `INVITED` user record (`staging-invited-user@staging.local`) and associate an `InviteToken` record in Prisma (`tokenHash`, `expiresAt: now + 7 days`, `usedAt: null`).
     - Print the plaintext token to stdout once during provisioning for use in S-13 (valid set-password test) and S-15 (namespace isolation test).
  4. *Role Authorization:* Test data provisioning must be run only by the authorized staging operator. It must verify that `DATABASE_URL` contains `staging` or `localhost` before running to prevent accidental execution against production.

---

### Blocker 5 – Client IP Observability Behind Render Proxy
- **Current Finding:** `api/src/app.ts` does not include HTTP request logging, and `/api/v1/health` returns `{ ok: true }` without logging or displaying `req.ip`. Direct IP inspection for S-01 and S-02 is blocked.
- **Required Technical Resolution:**
  1. *Why Public Health Exposure is Prohibited:* Returning `req.ip` directly in the HTTP response of `/api/v1/health` creates a public IP reflection endpoint that exposes internal proxy headers and leaks network metadata.
  2. *Proposed Privacy-Conscious Server-Side Solution:*
     - Add a staging-only logging middleware or structured logger that writes to container stdout (`process.stdout`).
     - To ensure zero PII exposure, the logged IP is pseudonymized using a salted hash:
       ```typescript
       // Staging-only request logger (enabled only when NODE_ENV === "staging")
       if (process.env.NODE_ENV === "staging") {
         app.use((req, res, next) => {
           const rawIp = req.ip || req.socket.remoteAddress || "unknown";
           const maskedIp = createHash("sha256")
             .update(rawIp + (process.env.LOG_SALT || "staging-salt"))
             .digest("hex")
             .slice(0, 8);
           const spoofedHeader = req.headers["x-forwarded-for"];
           
           res.on("finish", () => {
             console.log(JSON.stringify({
               timestamp: new Date().toISOString(),
               method: req.method,
               path: req.path,
               status: res.statusCode,
               clientIpMask: maskedIp,
               hasXff: Boolean(spoofedHeader),
               xffRaw: process.env.DEBUG_PROXY ? spoofedHeader : undefined,
             }));
           });
           next();
         });
       }
       ```
  3. *Verification Correlation:*
     - The test operator sends a request with an arbitrary custom tracing header: `X-Test-Trace-Id: trace-s01-001`.
     - The operator checks Render's live container log stream to verify:
       1. The request was received.
       2. Express resolved `req.ip` to the test client's egress IP (masked hash matches expected client IP hash).
       3. In S-02 (forged `X-Forwarded-For: 203.0.113.195`), the resolved IP matches the operator's actual egress IP and **not** `203.0.113.195`.

---

## 4. Dependencies and Safe Execution Order

To prevent circular dependencies and protect production, the resolution steps must be executed strictly in the following sequence:

```
┌────────────────────────────────────────────────────────┐
│ Step 1: Commit and Push Phase 1B Implementation       │
│ - Commit Phase 1B locally                              │
│ - Push to GitHub main (or staging branch)              │
└──────────────────────────┬─────────────────────────────┘
                           │
                           ▼
┌────────────────────────────────────────────────────────┐
│ Step 2: Provision Isolated Staging Database           │
│ - Create Render PostgreSQL instance                     │
│ - Run `prisma migrate deploy` cleanly                  │
└──────────────────────────┬─────────────────────────────┘
                           │
                           ▼
┌────────────────────────────────────────────────────────┐
│ Step 3: Configure Render Staging Web Service          │
│ - Create Render Web Service linked to GitHub repo      │
│ - Bind staging DATABASE_URL and environment variables  │
│ - Document verified staging HTTPS domain               │
└──────────────────────────┬─────────────────────────────┘
                           │
                           ▼
┌────────────────────────────────────────────────────────┐
│ Step 4: Implement & Execute Staging Seed Script       │
│ - Add `api/prisma/seed-staging.ts`                     │
│ - Provision disposable accounts and invite tokens      │
└──────────────────────────┬─────────────────────────────┘
                           │
                           ▼
┌────────────────────────────────────────────────────────┐
│ Step 5: Implement Staging Observability & Review      │
│ - Enable structured masked IP logging in staging       │
│ - Perform preliminary smoke test of /api/v1/health     │
└──────────────────────────┬─────────────────────────────┘
                           │
                           ▼
┌────────────────────────────────────────────────────────┐
│ Gate B Sign-Off: Issue Staging Test Authorization      │
│ - Authorize execution of S-01 through S-18             │
└────────────────────────────────────────────────────────┘
```

---

## 5. Security Risks and Mitigations

| Identified Risk | Impact | Architectural Mitigation Strategy |
| :--- | :--- | :--- |
| **Accidental Production Database Access** | Critical: Data corruption or leakage of student/staff PII. | Enforce distinct database cluster; ensure staging `.env` contains no production credentials; add runtime assertion in seed scripts disallowing production hostnames. |
| **Public IP Reflection / Leakage** | Medium: Leakage of internal reverse proxy IP architecture. | Reject public IP reflection in `/api/v1/health`. Log masked client IP hashes exclusively to private container stdout accessible only via Render dashboard. |
| **Campus / NAT Shared-IP Lockout** | High: Legitimate users at a large school campus locked out by Tier 1. | Tier 1 threshold is 300 requests / 15 minutes. Staging telemetry (S-03 to S-05) will calibrate request distribution before Phase 2 production cutover. |
| **Process-Local Rate-Limit Volatility** | Low: Counters reset on container restart or auto-scaling. | Expected Phase 1B single-instance behavior. Documented as architectural limitation; external Redis store with atomic Lua scripts planned for Phase 2. |
| **Store Heap Saturation (Fail-Closed DoS)** | Medium: 10,000 active penalty records refuse new cache entries with 429. | Hard-capped `BoundedRateLimitStore` with background 60s pruning; automated unit tests 10 & 11 prove bounded memory usage. |

---

## 6. Required Owner Decisions and External Access

The Project Owner must decide and provide the following external administrative actions:

1. **GitHub Phase 1B Push Approval:**
   - Authorize staging and committing Phase 1B changes (`app.ts`, `rateLimit.ts`, `trustProxyAndRateLimit.test.ts`, and reports) to `main` (or dedicated `staging` branch).
2. **Render Dashboard Staging Service Creation:**
   - Create the staging Web Service and staging PostgreSQL database instance in Render.
   - Provide the assigned staging domain URL (e.g. `https://emp-api-staging.onrender.com`).
3. **Database Environment Approval:**
   - Confirm that the Render staging database is completely isolated from production.
4. **Staging Seed Approval:**
   - Authorize adding `seed-staging.ts` to provision disposable test accounts (`test-user-a@staging.local`, etc.).
5. **Observability Middleware Approval:**
   - Authorize adding the staging-only masked IP logger in `api/src/app.ts` (or container logging configuration).

---

## 7. Acceptance Criteria for Gate B Sign-Off

Gate B readiness will be formally achieved when all of the following conditions are met:
- [ ] Phase 1B commit is deployed to the Render staging environment.
- [ ] Staging Web Service returns HTTP 200 OK on `/api/v1/health`.
- [ ] Staging database is confirmed connected, migrated, and isolated from production.
- [ ] Disposable staging accounts (`test-user-a`, `test-user-b`, `superadmin`, `schooladmin`, `teacher`) and at least 1 disposable invitation token are provisioned.
- [ ] Masked IP logging is confirmed operational in Render staging logs.
- [ ] Staging domain is documented in `docs/EMP_PHASE_1B_STAGING_VERIFICATION_PLAN.md`.
- [ ] Project Owner issues formal written authorization to begin executing tests S-01 through S-18.

---

## 8. Estimated Effort

*(Note: All durations are engineering estimates and depend on external cloud provisioning turnaround).*

| Task Component | Estimated Duration | Primary Responsibility |
| :--- | :--- | :--- |
| **Phase 1B Commit & Push** | 10 – 15 minutes | Antigravity / Engineering (upon approval) |
| **Render Staging Service & DB Setup** | 20 – 30 minutes | Project Owner / DevOps |
| **Prisma Schema Migration on Staging** | 5 – 10 minutes | Engineering |
| **Staging Seed Script Creation & Seeding** | 20 – 30 minutes | Engineering |
| **Staging Masked IP Logger Implementation** | 15 – 20 minutes | Engineering |
| **Gate B Final Verification & Hand-off** | 10 – 15 minutes | Engineering & Project Owner |
| **Total Estimated Effort:** | **~1.5 to 2.0 hours** | |

---

## 9. Final Readiness Verdict

### **VERDICT: READY FOR BLOCKER RESOLUTION EXECUTION**

**Justification:**
- The root causes for all five Gate B blockers are fully analyzed and bounded.
- The proposed resolution sequence preserves 100% production isolation and zero PII exposure.
- Phase 1A is safely deployed on GitHub `origin/main`, ensuring a clean foundation for Phase 1B deployment.
- No source code, tests, database connections, or Git states were altered during this audit.

---

## 10. Stop Condition

In accordance with strict read-only audit rules:
- **Zero code or configuration changes were executed.**
- **Zero test accounts or database records were created.**
- **Zero Render services were deployed or modified.**
- **Execution is stopped.**

Awaiting Project Owner review and authorization to proceed with Step 1 (Phase 1B Commit and Push).
