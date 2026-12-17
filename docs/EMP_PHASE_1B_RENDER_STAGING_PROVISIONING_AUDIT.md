# EMP Phase 1B – Render Staging Environment Provisioning Audit Report
## Cloud Staging Architecture, Database Isolation, Docker Specs & Deployment Plan

**Project:** Education Management Platform (EMP)  
**Target Repository:** `hamzemursal/ilays-academy`  
**Target Staging Branch:** `staging` (Commit `ff35ca7fb0d76489bd1d968e24c388b07b2c3ec0`)  
**Production Reference:** `ilays-api` (`main` branch, Commit `000290c52fc8fd9be93f2d7d377d97f8b01817ec`)  
**Document Path:** `docs/EMP_PHASE_1B_RENDER_STAGING_PROVISIONING_AUDIT.md`  
**Audit Date:** 2026-11-30  
**Audit Mode:** STRICT READ-ONLY AUDIT & PROVISIONING SPECIFICATION  
**Execution Status:** Zero cloud services created, zero deployments, zero database modifications, zero code changes, and zero Git mutations.

---

## 1. Executive Summary

Following the successful creation and GitHub push of the dedicated **`staging`** branch carrying Phase 1B (`ff35ca7`), this audit establishes the complete, production-safe cloud provisioning blueprint for an isolated staging environment on Render.

### Core Architecture Highlights:
1. **Zero Production Risk:** The live production service (`ilays-api`) and its database remain 100% untouched on `main` at Phase 1A commit `000290c`.
2. **Dedicated Staging Web Service (`emp-api-staging`):** Deployed from GitHub repository `hamzemursal/ilays-academy` wired exclusively to branch `staging`, utilizing the repository's root directory `api/` and multi-stage `api/Dockerfile`.
3. **Dedicated Staging PostgreSQL Database (`emp-staging-db`):** Fully isolated PostgreSQL instance residing in the same cloud region as the staging web service, utilizing Render internal networking and independent credentials.
4. **Independent Cryptographic Secrets:** Complete cryptographic decoupling; staging uses independently generated random secrets for `JWT_ACCESS_SECRET` and logging salts. Production credentials will never be placed in staging.
5. **Verified Container Health Check:** Uses the audited endpoint `GET /api/v1/health` returning `{"ok":true}`, aligned with Docker and Render container monitors.

---

## 2. Verified Facts vs. Owner Dashboard Confirmations

| Item | Verified Local & Git Evidence | Items Requiring Owner Render Dashboard Confirmation |
| :--- | :--- | :--- |
| **Repository Identity** | Remote URL: `https://github.com/hamzemursal/ilays-academy.git`. Both `main` and `staging` branches live on GitHub. | Confirm Render account has administrative permissions on `hamzemursal/ilays-academy`. |
| **Production Baseline** | `main` is at `000290c` (*Phase 1A: Dashboard SQL Optimization*). | Confirm production service `ilays-api` in Render dashboard is set to Auto-Deploy **only** on `main`. |
| **Staging Commit** | `staging` is at `ff35ca7` (*Phase 1B: Trust proxy & rate limiting*). | Selected branch in Render staging setup must be explicitly set to `staging`. |
| **Container Spec** | `api/Dockerfile` uses multi-stage Node 22-alpine, `dumb-init`, port 4000, and curl health check. | Select **Docker** environment in Render service settings. |
| **Production Region** | Documented production URL: `https://ilays-api.onrender.com`. | **Owner must identify the exact Render region of `ilays-api`** (e.g., Oregon `us-west`, Frankfurt `eu-central`, Ohio `us-east`) so staging services can be co-located for lowest latency. |
| **Render Plan Level** | No Blueprint exists in repo; default tiers apply. | Owner must decide between Render Free Tier (with spin-down latency) and Starter Plan ($7/mo per service). |

---

## 3. Render Staging Web Service Specification

The Project Owner / DevOps operator must provision the staging Web Service in Render using the following exact specifications:

| Setting Parameter | Recommended Staging Value | Technical Justification |
| :--- | :--- | :--- |
| **Service Type** | **Web Service** | Standard HTTP API backend. |
| **Name** | `emp-api-staging` | Clear semantic naming distinguishing staging from production (`ilays-api`). |
| **Source Repository** | `hamzemursal/ilays-academy` | Connected GitHub repository. |
| **Branch** | `staging` | **CRITICAL:** Must be set to `staging`. Never set to `main`. |
| **Root Directory** | `api` | Matches production setup; points to backend source root. |
| **Environment / Runtime** | **Docker** | Uses repository's audited `api/Dockerfile`. |
| **Dockerfile Path** | `Dockerfile` (or `api/Dockerfile` if relative to root) | Uses production-grade multi-stage container build. |
| **Region** | *Same region as production* (e.g. Oregon / Frankfurt) | Minimizes latency between staging API and staging DB. |
| **Instance Type** | Free or Starter ($7/mo) | Starter is recommended during Gate B verification to prevent container sleeping. |
| **Health Check Path** | `/api/v1/health` | Audited route returning HTTP 200 `{"ok":true}` without rate limits. |
| **Auto-Deploy** | **Yes** | Automatically rebuilds and deploys when new commits are pushed to `origin/staging`. |

---

## 4. Dedicated Staging PostgreSQL Database Specification

Under strict security boundaries, **staging MUST NEVER share a database cluster or schema with production**.

| Database Parameter | Recommended Staging Value | Technical Justification |
| :--- | :--- | :--- |
| **Service Type** | **PostgreSQL (Render Managed)** | Fully managed cloud database instance. |
| **Database Name** | `emp-staging-db` | Explicit separation from production database. |
| **Database User** | `emp_staging_user` | Distinct unprivileged database role. |
| **Database Schema** | `education_staging` (or `public`) | Isolated schema namespace. |
| **Region** | *Same region as `emp-api-staging`* | Enables zero-egress internal networking. |
| **PostgreSQL Version** | **16** | Matches `docker-compose.prod.yml` (`postgres:16-alpine`). |
| **Access Control** | Internal Network Only (Render Private Network) | Restricts database exposure exclusively to Render internal VPC. |
| **Connection URL** | Internal Connection String (`postgres://...`) | Uses Render's high-performance internal domain name. |
| **Data Policy** | **100% Synthetic / Zero Production PII** | Strict prohibition: No production dumps or real user data. |
| **Migration Method** | `npx prisma migrate deploy` | Clean schema initialization from repository migrations. |

---

## 5. Environment Variables and Secrets Checklist

The staging Web Service (`emp-api-staging`) requires the following environment variables.

> [!CAUTION]
> **Secret Generation Rule:** All secrets must be generated independently for staging using a cryptographically secure random generator (e.g. `openssl rand -hex 32`). **NEVER copy production secrets into staging.**

| Variable Name | Staging Value / Generation Rule | Required? | Purpose & Constraints |
| :--- | :--- | :--- | :--- |
| `NODE_ENV` | `staging` | **YES** | Activates staging logging and ensures strict error handling. |
| `PORT` | `10000` (or leave default for Render) | **YES** | Render dynamically maps port via `PORT`. Code binds `config.port`. |
| `DATABASE_URL` | Staging Internal PostgreSQL Connection String | **YES** | Must point to `emp-staging-db` with SSL enabled (`?sslmode=require`). |
| `JWT_ACCESS_SECRET` | *Generate new random 64-character hex string* (`openssl rand -hex 32`) | **YES** | Application crashes on startup if `< 32` characters. |
| `WEB_ORIGIN` | `https://staging.ilaysacademy.com` (or staging URL) | **YES** | Configures CORS headers for staging front-end / curl testing. |
| `COOKIE_SECURE` | `true` | **YES** | Enforces HTTPS-only cookies on Render cloud domain. |
| `LOG_SALT` | *Generate random 32-character hex string* | **YES** | Salts client IP hashes (`SHA256(ip + salt).slice(0, 8)`) in staging logs. |
| `CLOUDINARY_*` | Leave empty / unset for Phase 1B | Optional | Student photos fall back to local disk storage; not needed for 1B. |
| `SUPER_ADMIN_EMAIL` | `staging-superadmin@staging.local` | Optional | Used if running admin bootstrap script. |
| `SUPER_ADMIN_PASSWORD`| Staging test password ($\ge 12$ characters) | Optional | Disposable test password for staging superadmin. |

---

## 6. Docker and Build Compatibility Analysis

Inspection of `api/Dockerfile` confirms:
1. **Multi-Stage Build:**
   - Builder stage runs `npm ci`, `npx prisma generate`, and `npm run build` (`tsc`).
   - Runner stage copies only compiled `dist/`, production `node_modules`, and generated `@prisma/client`.
2. **Security Hardening:**
   - Runs as unprivileged user `empuser` (UID 1001).
   - Uses `dumb-init` as PID 1 to handle POSIX signals (`SIGTERM`, `SIGINT`) gracefully.
3. **Health Check Compatibility:**
   - Built-in `HEALTHCHECK` runs `curl -f http://localhost:4000/api/v1/health`.
   - Render's cloud health monitor directly queries `/api/v1/health` over HTTP. Both are 100% compatible.
4. **No Build Pitfalls:**
   - `prisma generate` is explicitly executed in the builder stage before `tsc`, guaranteeing all Prisma types are resolved during TypeScript compilation.

---

## 7. Security Isolation Matrix

The proposed architecture establishes five strict isolation boundaries:

```
┌────────────────────────────────────────────────────────┐      ┌────────────────────────────────────────────────────────┐
│                   PRODUCTION TIER                      │      │                     STAGING TIER                       │
├────────────────────────────────────────────────────────┤      ├────────────────────────────────────────────────────────┤
│ GitHub Branch: main (Commit 000290c)                   │      │ GitHub Branch: staging (Commit ff35ca7)                │
│ Render Web Service: ilays-api                          │      │ Render Web Service: emp-api-staging                    │
│ Render Domain: https://ilays-api.onrender.com          │      │ Render Domain: https://emp-api-staging.onrender.com    │
│ Production PostgreSQL: emp-postgres-prod               │      │ Staging PostgreSQL: emp-staging-db (ISOLATED)          │
│ Production Secrets: Secret_Prod_Key (32+ chars)        │      │ Staging Secrets: Secret_Staging_Key (INDEPENDENT)      │
│ Traffic: Real Students, Teachers, Staff                │      │ Traffic: Controlled Verification Tests (S-01 to S-18)  │
└────────────────────────────────────────────────────────┘      └────────────────────────────────────────────────────────┘
```

### Accidental Cross-Connection Prevention:
1. **Network Boundary:** Staging Web Service connects to `emp-staging-db` using Render's internal private networking (`*.render.internal`), which is completely unreachable from external networks.
2. **Configuration Check:** Database seed and migration commands must verify `DATABASE_URL` contains `staging` or `emp-staging` before executing.
3. **No Credential Reuse:** Staging uses separate database users, passwords, and JWT secrets.

---

## 8. Render Free Plan vs. Starter Plan Analysis

| Evaluation Aspect | Render Free Tier | Render Starter Tier ($7/mo per service) | Recommendation for EMP |
| :--- | :--- | :--- | :--- |
| **Web Service Cost** | $0.00 / month | $7.00 / month | **Starter Tier Recommended for Active Testing:** |
| **PostgreSQL Cost** | $0.00 / month (Expires after 30 days) | $7.00 / month | Free databases are automatically deleted after 30 days. |
| **Sleep / Spin-Down** | Spins down after 15 min of inactivity (50s cold start). | Always on (zero spin-down). | Free tier cold starts will distort rate-limiting window timing in S-03 and S-04. |
| **Outbound Bandwidth** | 100 GB / month included. | 100 GB / month included. | More than sufficient for verification testing. |
| **Owner Action Required** | Confirm whether Project Owner approves Free Tier or Starter Plan. | |

---

## 9. Safe Step-by-Step Provisioning & Rollback Sequence

The provisioning procedure must be executed in this exact sequence:

```
Step 1: Provision Isolated Staging Database (emp-staging-db)
        ├── In Render Dashboard: New -> PostgreSQL -> Name: emp-staging-db
        ├── Select Region (matching production) -> Create Database
        └── Copy "Internal Database URL" (for Render private networking)

Step 2: Provision Staging Web Service (emp-api-staging)
        ├── In Render Dashboard: New -> Web Service -> Connect hamzemursal/ilays-academy
        ├── Set Name: emp-api-staging | Branch: staging | Root Dir: api
        ├── Set Runtime: Docker | Dockerfile Path: Dockerfile
        └── Bind Environment Variables (DATABASE_URL, JWT_ACCESS_SECRET, etc.)

Step 3: Initial Deploy & Health Verification
        ├── Render builds and deploys commit ff35ca7
        ├── Verify build completes successfully (TypeScript clean, Docker built)
        └── Test HTTP endpoint: curl -i https://emp-api-staging.onrender.com/api/v1/health

Step 4: Execute Staging Schema Migrations
        ├── In Render Shell or via authorized CLI using staging DATABASE_URL:
        └── npx prisma migrate deploy --schema=api/prisma/schema.prisma

Step 5: Provision Disposable Test Data (Gate B Prerequisite)
        ├── Run staging seed script to create test-user-a, test-user-b, and tokens
        └── Document verified HTTPS domain in EMP_PHASE_1B_STAGING_VERIFICATION_PLAN.md

Step 6: Gate B Sign-Off & Test Authorization
        └── Project Owner reviews environment, verifies isolation, and authorizes S-01–S-18
```

### Rollback & Disaster Recovery Procedures:
- **Web Service Rollback:** If staging exhibits unexpected runtime crashes, Render allows 1-click redeploy of previous builds or changing branch back to a known commit.
- **Database Reset:** Staging database can be completely wiped and re-migrated at any time without affecting production:
  ```bash
  npx prisma migrate reset --force
  ```
- **Service Deletion:** Staging service and database can be suspended or deleted instantly via Render dashboard with zero impact on production `ilays-api`.

---

## 10. Risk Register & Mitigations

| Risk ID | Identified Risk | Severity | Mitigation Strategy |
| :--- | :--- | :--- | :--- |
| **R-01** | Operator mistakenly selects `main` branch for staging service. | High | Document strict requirement: Web Service branch must be explicitly set to `staging`. |
| **R-02** | Operator accidentally pastes production `DATABASE_URL` into staging. | Critical | Operator must copy `DATABASE_URL` directly from newly provisioned `emp-staging-db` internal connection string. |
| **R-03** | Free Tier spin-down resets in-memory rate-limit store during tests. | Medium | Use Starter plan during test window, or execute keep-alive pings every 5 minutes during test execution. |
| **R-04** | Cloudflare / Edge CDN sitting in front of Render alters XFF headers. | Medium | Verification scenarios S-01 and S-02 will empirically measure incoming headers before rate-limit assertions. |

---

## 11. Final Readiness Verdict

### **VERDICT: READY FOR OWNER APPROVAL**

**Justification:**
- GitHub `staging` branch is live at commit `ff35ca7`, containing all Phase 1B implementation and test files.
- The Render Dockerfile and build requirements match repository specifications 100%.
- Complete physical, network, database, and cryptographic isolation from production is fully defined.
- Zero source code, test, database, or Git mutations were executed during this audit.

---

## 12. Stop Condition

In accordance with strict restrictions:
- **No Render services were created.**
- **No databases were created or connected.**
- **No deployments were initiated.**
- **Execution is stopped.**

*The full provisioning plan is available at [docs/EMP_PHASE_1B_RENDER_STAGING_PROVISIONING_AUDIT.md](file:///c:/Users/hamze/Downloads/education-platform%20emp/docs/EMP_PHASE_1B_RENDER_STAGING_PROVISIONING_AUDIT.md). Awaiting Project Owner review and approval to provision the Render staging environment.*
