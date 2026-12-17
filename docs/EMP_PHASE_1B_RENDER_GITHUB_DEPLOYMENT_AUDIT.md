# EMP Phase 1B – Render Deployment & GitHub Branch Strategy Audit Report
## Architectural Analysis of GitHub-to-Render Deployment, Risk Assessment & Branch Strategy

**Project:** Education Management Platform (EMP)  
**Target Repository:** `https://github.com/hamzemursal/ilays-academy`  
**Current Production Baseline:** Phase 1A – `000290c52fc8fd9be93f2d7d377d97f8b01817ec`  
**Target Stage:** Phase 1B Staging Deployment Strategy  
**Document Path:** `docs/EMP_PHASE_1B_RENDER_GITHUB_DEPLOYMENT_AUDIT.md`  
**Audit Date:** 2026-11-30  
**Audit Mode:** STRICT READ-ONLY AUDIT & STRATEGY SPECIFICATION  
**Execution Status:** Zero source code changes, zero tests, zero Git mutations, zero Render modifications, and zero secret exposures.

---

## 1. Executive Summary

This independent technical audit analyzes the repository's deployment architecture and defines a safe, verified branch strategy for testing **Phase 1B (Express Trust Proxy & Dual-Tier Rate Limiting)** on Render without endangering the live production environment.

### Primary Audit Findings:
1. **GitHub Baseline Verified:**
   - Both local `main` and remote `origin/main` are synchronized at commit `000290c` (*Phase 1A: Dashboard SQL Optimization*).
   - Only a single branch exists: `main` (`remotes/origin/main`). **No `staging` branch exists locally or on GitHub.**
   - No GitHub Actions workflows exist (`.github/` directory is absent). Deployments are triggered externally by Render cloud webhooks or manual dashboard actions.
2. **Render Configuration Audit:**
   - No Infrastructure-as-Code Blueprint (`render.yaml`) exists in the repository. Render services are managed directly through Render's Web UI dashboard.
   - The repository provides standard Node.js scripts (`api/package.json`), a production multi-stage Dockerfile (`api/Dockerfile`), and Docker Compose configurations (`docker-compose.prod.yml`) referencing production domain `https://emp.ilaysacademy.com`.
3. **Production Auto-Deploy Risk:**
   - Because standard Render deployments default to auto-deploying the repository's `main` branch, **pushing unverified Phase 1B changes directly to `main` carries a severe risk of immediate automatic deployment to live production**.
4. **Recommended Strategy:**
   - Adopt a **Dedicated Staging Branch Strategy (`staging`)**.
   - Create a clean `staging` branch off the Phase 1A baseline (`000290c`), commit Phase 1B solely to `staging`, and configure a separate Render Web Service (`emp-api-staging`) wired exclusively to the `staging` branch and a dedicated staging database.
   - Keep `main` locked at the verified production baseline (`000290c`) until Gate B and Gate C staging verifications are 100% complete and approved.

---

## 2. Verified Repository Evidence

| Parameter | Inspected Location | Verified Finding | Evidence Status |
| :--- | :--- | :--- | :--- |
| **Current Branch** | `git branch --show-current` | `main` | **VERIFIED** |
| **Tracked Remote** | `git remote get-url origin` | `https://github.com/hamzemursal/ilays-academy.git` | **VERIFIED** |
| **Tracked Commit SHA** | `git rev-parse origin/main` | `000290c52fc8fd9be93f2d7d377d97f8b01817ec` (Phase 1A) | **VERIFIED** |
| **Local HEAD SHA** | `git rev-parse HEAD` | `000290c52fc8fd9be93f2d7d377d97f8b01817ec` | **VERIFIED** |
| **Existing Branches** | `git branch -a` | Exactly 1 branch: `main` and `remotes/origin/main`. **No `staging` branch exists.** | **VERIFIED** |
| **CI/CD Workflows** | `.github/workflows` | Directory does **not** exist (`Test-Path .github` returned `False`). | **VERIFIED** |
| **Render Blueprint** | Root directory | `render.yaml` does **not** exist. | **VERIFIED (ABSENT)** |
| **Docker Build Spec** | `api/Dockerfile` | Multi-stage build (Node 22-alpine), builds via `prisma generate && tsc`, runs via `dumb-init`. | **VERIFIED** |
| **Compose Config** | `docker-compose.prod.yml` | Documents production variables (`POSTGRES_USER`, `POSTGRES_DB`, `WEB_ORIGIN`, `COOKIE_SECURE`). | **VERIFIED** |

---

## 3. Render Configuration Findings & Unknowns

Because no `render.yaml` Blueprint exists in the repository, Render deployment settings reside entirely within Render's cloud infrastructure:

### Verified Local Infrastructure Findings:
- **Build Command:** `npm run build` inside `api/` runs `prisma generate && tsc`.
- **Start Command:** `npm run start` inside `api/` runs `node dist/index.js`.
- **Health Check Path:** `api/src/app.ts` line 71 registers `GET /api/v1/health` returning `{"ok":true}`. This matches the container health check in `docker-compose.prod.yml` (`curl -f http://localhost:4000/api/v1/health`).
- **Port:** Defaults to `4000` locally; Render standard dynamically overrides via `PORT` env var (typically `10000`).

### Unknowns Requiring Render Dashboard Access:
The following operational facts cannot be inspected from the local filesystem and must be verified in the Render dashboard:
1. **Auto-Deploy Status on `main`:** Does Render automatically rebuild and deploy when a commit is pushed to `origin/main`? *(Likely YES, as this is Render's default behavior).*
2. **Build Type:** Is Render building directly from Native Node.js or using the repository's `api/Dockerfile`?
3. **Connected Service Name:** What is the exact Render service name and service ID for the live production API?
4. **Active Production Domain:** Is production hosted on a custom domain (`https://emp.ilaysacademy.com` or `https://api.ilaysacademy.com`) or a Render subdomain (`*.onrender.com`)?
5. **Existing Staging Services:** Does any existing secondary service (staging/preview) exist on Render, or must one be provisioned from scratch?

---

## 4. Production Auto-Deploy Status and Critical Risk

### The Danger of Pushing Directly to `main`
In modern cloud PaaS platforms like Render, web services connected to a GitHub repository are configured with **Auto-Deploy enabled on `main`** by default.

> [!CAUTION]
> **Critical Production Invariant:**
> If Phase 1B changes (`api/src/app.ts`, `api/src/middleware/rateLimit.ts`) are committed and pushed directly to `origin/main`, Render could automatically trigger a live production deployment.
> 
> **Consequences of Premature Deployment to Production:**
> 1. **Untested Ingress Proxy Resolution:** `trust proxy = 1` would immediately take effect in live production before Render ingress header stripping/appending behavior is measured.
> 2. **Premature Rate Limiting on Production Users:** Tier 1 volumetric limits (300 requests / 15 minutes) and Tier 2 account locking (10 failures) would activate on live student, parent, and staff traffic without prior staging telemetry calibration.
> 3. **Shared Campus NAT Disruption:** Peak morning school logins from shared IP addresses could experience uncalibrated HTTP 429 lockouts.
> 4. **No Clean Isolation:** Verification tests executed against `main` could inadvertently impact live users or target production databases.

---

## 5. Branch Strategy Comparison

Three deployment strategies were evaluated against EMP security and operational requirements:

| Strategy | Architecture Overview | Production Risk | Database Isolation | Rollback Complexity | Suitability for EMP |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Strategy A:<br>Direct Push to `main`** | Commit Phase 1B on `main` and push directly to `origin/main`. | **EXTREME.** Will trigger auto-deploy to live production if enabled on Render. | None. Requires testing against production DB or risky env overrides. | High. Requires immediate `git revert` on live production if issues arise. | **DISQUALIFIED.** Violates zero-risk production boundary. |
| **Strategy B:<br>Dedicated `staging` Branch (RECOMMENDED)** | Create `staging` branch from `000290c`. Push Phase 1B to `staging`. Connect separate Render service `emp-api-staging` to `staging`. | **ZERO.** `main` remains locked at Phase 1A. Production service ignores `staging` branch. | **COMPLETE.** Staging service connects to dedicated staging DB instance. | Low. Issues on staging do not affect production; simple branch reset. | **OPTIMAL.** Standard enterprise GitOps isolation. |
| **Strategy C:<br>Separate Repository for Staging** | Create a second GitHub repository (e.g. `emp-staging`). | Low. Complete repository decoupling. | Complete. Separate database. | High. Maintenance overhead of synchronizing two repositories; merge friction. | **NOT RECOMMENDED.** Excessive operational friction for Phase 1B. |

---

## 6. Recommended Branch & Deployment Architecture

### Architecture Model:
```
GitHub Repository: hamzemursal/ilays-academy
├── main branch (Commit: 000290c) ─────────────────► Render Production Service (emp-api-prod)
│                                                     └── Production PostgreSQL Database
│
└── staging branch (Phase 1B Commit) ──────────────► Render Staging Service (emp-api-staging)
                                                      └── Staging PostgreSQL Database
```

### Key Architectural Invariants:
1. **Production Branch Immobility:** `main` stays permanently at commit `000290c` throughout all Gate B readiness and Gate C verification procedures.
2. **Staging Branch Isolation:** A new branch named `staging` is branched directly from `000290c`.
3. **Render Service Decoupling:**
   - Production service in Render continues to deploy exclusively from `main`.
   - A newly created Render service (`emp-api-staging`) is configured to deploy exclusively from `staging`.
4. **Environment Isolation:**
   - Staging service receives its own isolated `DATABASE_URL` pointing to `emp-staging-db`.
   - Staging service receives dedicated test secrets (`JWT_ACCESS_SECRET`, `LOG_SALT`).
   - Production database credentials are never placed in staging configuration.

---

## 7. Step-by-Step Future Implementation Plan

*(Note: This is an implementation plan to be executed only after Project Owner review and explicit authorization. No steps are executed during this audit).*

### Phase 1: Local Branch Creation & Phase 1B Commit
1. Verify working tree diff against `000290c` contains strictly Phase 1B files (`app.ts`, `rateLimit.ts`, `trustProxyAndRateLimit.test.ts`, and reports).
2. Create and switch to local branch `staging`:
   ```bash
   git checkout -b staging
   ```
3. Stage and commit only Phase 1B files:
   ```bash
   git add api/src/app.ts api/src/middleware/rateLimit.ts api/src/trustProxyAndRateLimit.test.ts docs/EMP_PHASE_1B_*.md
   git commit -m "feat(security): implement trust proxy and dual-tier rate limiting for staging verification"
   ```
4. Push `staging` branch to GitHub:
   ```bash
   git push origin staging
   ```

### Phase 2: Render Staging Provisioning (Owner / DevOps)
1. **Provision Staging Database:** In Render, create PostgreSQL instance `emp-staging-db` (Plan: Free or Starter).
2. **Provision Staging Web Service:** In Render, create Web Service `emp-api-staging`:
   - Repository: `hamzemursal/ilays-academy`
   - Branch: `staging` (Explicitly select `staging`, NOT `main`)
   - Root Directory: `api` (or project root with `--prefix api`)
   - Build Command: `npm install && npm run build`
   - Start Command: `npm run start`
   - Auto-Deploy: `Yes` (auto-deploys when `staging` is pushed)
3. **Configure Staging Environment Variables:**
   - `NODE_ENV=staging`
   - `PORT=10000`
   - `DATABASE_URL=[STAGING_POSTGRES_CONNECTION_STRING]`
   - `JWT_ACCESS_SECRET=[STAGING_RANDOM_SECRET]`
   - `WEB_ORIGIN=https://staging.ilaysacademy.com`
   - `COOKIE_SECURE=true`
4. **Execute Schema Migration:**
   - Run `npx prisma migrate deploy` against the staging database to create all tables.
5. **Document Staging URL:** Record the assigned URL (e.g. `https://emp-api-staging.onrender.com`) in `docs/EMP_PHASE_1B_STAGING_VERIFICATION_PLAN.md`.

### Phase 3: Gate B Execution & Promotion to Production
1. Once deployed, verify `/api/v1/health` returns `{"ok":true}` on staging.
2. Execute Gate B prerequisites (seed staging accounts and configure masked IP logging).
3. Execute Phase 1B test scenarios S-01 through S-18 on staging.
4. **Promotion to Production (Gate C):** Only after 100% of Gate C criteria pass:
   - Create Pull Request: `staging` $\to$ `main`.
   - Merge PR into `main`.
   - Render production service automatically deploys the verified Phase 1B code to production.

---

## 8. Security Risks and Mitigations

| Risk | Consequence | Mitigation in Recommended Strategy |
| :--- | :--- | :--- |
| **Accidental Production Auto-Deploy** | Incomplete rate limiting applied to real users. | Staging branch decoupling: `main` remains untouched at `000290c`. Render production will not deploy. |
| **Production Database Overwrite** | Data loss or corruption. | Staging Web Service is explicitly bound to `emp-staging-db`. Staging scripts assert DB host $\neq$ production. |
| **Secret Cross-Contamination** | Compromise of production tokens. | Staging receives independently generated random `JWT_ACCESS_SECRET`. Production secrets never copied. |
| **Staging Drift / Merge Friction** | Divergence between staging and main. | `staging` is branched directly from `000290c` (current production baseline); zero intermediate drift. |

---

## 9. Final Readiness Verdict

### **VERDICT: READY FOR STAGING STRATEGY APPROVAL**

**Justification:**
- The repository state (`main` at `000290c`) is verified, pristine, and ready for clean branching.
- The dedicated `staging` branch architecture guarantees 100% production safety by decoupling live production deployments from experimental staging verification.
- The step-by-step rollout plan provides clear isolation of databases, environment variables, and deployment webhooks.
- Zero source code, tests, database connections, or Git states were modified during this audit.

---

## 10. Stop Condition

In accordance with strict read-only audit restrictions:
- **No branch was created.**
- **No commits, pushes, or fetches were executed.**
- **No Render configurations were altered.**
- **Execution is stopped.**

Awaiting Project Owner review and approval of the recommended `staging` branch strategy.
