# EMP Phase 1B – Final Staging Provisioning Safety Review
## Fail-Closed Database Validation, Prisma Migration Paths, Port Alignment & Provisioning Checklist

**Project:** Education Management Platform (EMP)  
**Phase:** 1B – Express Trust Proxy & Dual-Tier Authentication Rate Limiting  
**Repository:** `https://github.com/hamzemursal/ilays-academy`  
**Production Baseline:** `main` at `000290c52fc8fd9be93f2d7d377d97f8b01817ec` (`ilays-api`)  
**Staging Branch:** `staging` at `ff35ca7fb0d76489bd1d968e24c388b07b2c3ec0` (`emp-api-staging`)  
**Document Path:** `docs/EMP_PHASE_1B_FINAL_STAGING_PROVISIONING_SAFETY_REVIEW.md`  
**Review Date:** 2026-11-30  
**Mode:** STRICT READ-ONLY SAFETY REVIEW  
**Execution Status:** Zero code changes, zero database access, zero Render modifications, zero deployments, and zero Git mutations.

---

## 1. Executive Summary

This final safety review reconciles `docs/EMP_PHASE_1B_RENDER_STAGING_PROVISIONING_AUDIT.md` and `docs/EMP_PHASE_1B_RENDER_STAGING_TECHNICAL_CORRECTION_AUDIT.md` against the actual repository source code (`api/Dockerfile`, `api/package.json`, `api/src/config.ts`, `api/src/index.ts`, and `api/prisma/schema.prisma`).

It resolves six remaining safety and operational details before Project Owner provisioning approval:
1. Replaces fragile URL substring matching with a **strict, fail-closed staging database validation design** that refuses to assume unconfirmed Render hostnames or database names.
2. Corrects the **Prisma migration command** for Render's `api/` Root Directory and `WORKDIR /app` container layout (`npx prisma migrate deploy`, not `--schema=api/prisma/schema.prisma`).
3. Removes `ALLOW_STAGING_MUTATIONS=true` from permanent Web Service environment variables, restricting it to **ephemeral, operator-invoked migration or seed commands only**.
4. Clarifies **Docker `HEALTHCHECK` vs. Render external health check** behavior on port `4000` without making unsupported claims about Render restart triggers.
5. Enumerates the exact **Render dashboard settings and database identifiers** that must be manually confirmed before and during provisioning.
6. Establishes a **final non-destructive deployment checklist** that keeps production `main`, the production database, and production secrets isolated.

---

## 2. Fail-Closed Staging Database Validation Design

Previous guidance in `docs/EMP_PHASE_1B_RENDER_STAGING_TECHNICAL_CORRECTION_AUDIT.md` referenced an assumed database name (`education_staging`) and placeholder hostname (`dpg-[ID]-a...`). Under strict safety rules, **a hostname or database identifier must never be assumed before Render provisions the database**.

Any future staging migration wrapper or staging seed script (`seed-staging.ts`) must implement the following **fail-closed validation contract** before importing or instantiating `PrismaClient`:

### Required Validation Rules
1. **Explicit Authorization Flag (`ALLOW_STAGING_MUTATIONS`):**
   - `process.env.ALLOW_STAGING_MUTATIONS` must strictly equal `"true"`.
   - Missing, empty, or any other value must terminate immediately.
2. **Exact Approved Staging Hostname (`EXPECTED_STAGING_DB_HOST`):**
   - Must be supplied explicitly by the operator from the provisioned Render `emp-staging-db` dashboard (e.g., exact Render internal or external hostname).
   - Must be non-empty and must match `parsedUrl.hostname` using exact case-insensitive equality (`===`).
3. **Exact Approved Database Name (`EXPECTED_STAGING_DB_NAME`):**
   - Must be supplied explicitly by the operator from the provisioned Render `emp-staging-db` dashboard.
   - Must be non-empty and must match `parsedUrl.pathname.replace(/^\/+/, "")` using exact equality (`===`).
4. **Protocol & URL Parsing Validation:**
   - `DATABASE_URL` must parse cleanly with `new URL(databaseUrl)`.
   - `parsedUrl.protocol` must be `postgresql:` or `postgres:`.
5. **No Substring Matching:**
   - Do **not** rely on `databaseUrl.includes("staging")` or similar substring heuristics, which can be tricked by passwords, query parameters, or non-descriptive Render-generated identifiers.
6. **Immediate Fail-Closed Termination:**
   - If any check fails, log a non-secret error reason (never print `DATABASE_URL` or credentials) and exit immediately with `process.exit(1)` before any database connection is opened.

### Reference Validation Logic (Design Specification Only — Not Implemented)
```typescript
function assertApprovedStagingDatabase(): void {
  if (process.env.ALLOW_STAGING_MUTATIONS !== "true") {
    console.error("ABORT: ALLOW_STAGING_MUTATIONS must be explicitly set to 'true'.");
    process.exit(1);
  }

  const rawUrl = process.env.DATABASE_URL;
  const expectedHost = process.env.EXPECTED_STAGING_DB_HOST?.trim().toLowerCase();
  const expectedDb = process.env.EXPECTED_STAGING_DB_NAME?.trim();

  if (!rawUrl || !expectedHost || !expectedDb) {
    console.error("ABORT: DATABASE_URL, EXPECTED_STAGING_DB_HOST, and EXPECTED_STAGING_DB_NAME are required.");
    process.exit(1);
  }

  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    console.error("ABORT: DATABASE_URL is not a valid URL.");
    process.exit(1);
  }

  const actualProtocol = parsed.protocol;
  const actualHost = parsed.hostname.toLowerCase();
  const actualDb = parsed.pathname.replace(/^\/+/, "");

  if (actualProtocol !== "postgresql:" && actualProtocol !== "postgres:") {
    console.error("ABORT: Invalid database protocol.");
    process.exit(1);
  }

  if (actualHost !== expectedHost || actualDb !== expectedDb) {
    console.error("ABORT: Target database host or name does not match approved staging identifiers.");
    process.exit(1);
  }
}
```

---

## 3. Exact Prisma Migration Command Verification

Inspection of `api/Dockerfile` (lines 34, 52), `api/package.json` (line 10), and `api/prisma/schema.prisma` confirms the exact directory layout:

- **Repository layout:** `api/prisma/schema.prisma` and `api/prisma/migrations/` (37 migrations + `migration_lock.toml`).
- **Render Root Directory:** `api/`
- **Docker Container `WORKDIR`:** `/app` (with `COPY --from=builder ... /app/prisma ./prisma` on line 52 of `api/Dockerfile`).

### Corrected Migration Commands by Execution Context

| Execution Context | Working Directory | Exact Migration Command | Notes |
| :--- | :--- | :--- | :--- |
| **Render Staging Shell / Container** | `/app` (mirrors `api/`) | `npx prisma migrate deploy` *(or `npx prisma migrate deploy --schema=prisma/schema.prisma`)* | Prisma automatically reads `./prisma/schema.prisma`. Passing `--schema=api/prisma/schema.prisma` inside `/app` would fail (`file not found`). |
| **Local / CI from Repository Root** | Repo root (`education-platform emp/`) | `npx prisma migrate deploy --schema=api/prisma/schema.prisma` | Required when running from repo root outside `api/`. |

- **Prohibited in Staging:** Never use `npm run db:migrate` (`prisma migrate dev` in `api/package.json` line 10), as it is interactive and intended only for local development.

---

## 4. Ephemeral Scope of `ALLOW_STAGING_MUTATIONS`

Correction to `docs/EMP_PHASE_1B_RENDER_STAGING_TECHNICAL_CORRECTION_AUDIT.md`:

- **`ALLOW_STAGING_MUTATIONS=true` MUST NOT be permanently set in the `emp-api-staging` Render Web Service environment variables.**
- Leaving a mutation flag permanently enabled on a running web service increases blast radius if a script or shell session is accidentally invoked later.
- **Required Operational Pattern:**
  - Keep `ALLOW_STAGING_MUTATIONS` **unset** in the Render Web Service dashboard environment configuration.
  - Supply `ALLOW_STAGING_MUTATIONS=true` **only inline** for an explicitly authorized one-off migration or seed command (e.g., inside an authorized Render Shell session):
    ```bash
    ALLOW_STAGING_MUTATIONS=true \
    EXPECTED_STAGING_DB_HOST="<confirmed-render-host>" \
    EXPECTED_STAGING_DB_NAME="<confirmed-render-db-name>" \
    npx tsx prisma/seed-staging.ts
    ```
  - Once the command exits, the variable no longer exists in the environment.

---

## 5. Docker Port Configuration & Health Check Distinction

Inspection of `api/Dockerfile` (lines 39–40, 57, 60–61), `api/src/config.ts` (line 19), and `api/src/index.ts` (line 8) establishes:

- `api/Dockerfile` sets `ENV PORT=4000`, `EXPOSE 4000`, and:
  ```dockerfile
  HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
    CMD curl -f http://localhost:4000/api/v1/health || exit 1
  ```
- `api/src/config.ts` reads `port: Number(process.env.PORT ?? 4000)`.
- `api/src/index.ts` binds Express to `config.port`.

### Distinguishing the Two Health Check Mechanisms
1. **Container-Internal Docker `HEALTHCHECK`:**
   - Hardcoded to probe `http://localhost:4000/api/v1/health`.
   - If `PORT` is overridden to `10000`, Express listens on `10000` while Docker's `HEALTHCHECK` still probes `4000` and receives connection refused (`unhealthy`).
2. **Render External Platform Health Check:**
   - Render's platform router/health monitor probes the configured **Health Check Path** (`/api/v1/health`) over HTTP on the port Render routes traffic to.
   - **Evidence Boundary:** We do **not** claim that an unhealthy Docker `HEALTHCHECK` instruction automatically triggers Render container restarts, because Render's container orchestrator manages readiness via its own platform HTTP health check rather than Docker Swarm/Compose `HEALTHCHECK` restart policies.
3. **Recommended Port Configuration (Zero Code Change):**
   - Explicitly set `PORT=4000` in the `emp-api-staging` Render environment variables (or leave Render's `PORT` aligned to `4000`), ensuring Express, `EXPOSE 4000`, Docker `HEALTHCHECK`, and Render HTTP health monitoring all use port `4000` consistently.

---

## 6. Manual Confirmations Required Before Provisioning

Before creating or configuring Render staging resources, the Project Owner must manually confirm the following items from the Render dashboard:

1. **Production Service Region (`ilays-api`):** Confirm the exact Render region (e.g., Oregon, Ohio, Frankfurt, Singapore) so `emp-api-staging` and `emp-staging-db` are provisioned in the same region.
2. **Production Auto-Deploy Branch (`ilays-api`):** Confirm `ilays-api` deploys exclusively from `main` and that Pull Request previews or auto-deploy on `staging` are not enabled on the production service.
3. **Render Plan Selection:** Confirm whether `emp-api-staging` and `emp-staging-db` will use Render **Free** tier (noting 15-minute inactivity spin-down on web service and 30-day expiration on Free PostgreSQL) or **Starter** tier.
4. **Confirmed Staging Database Identifiers (Post-DB Creation):** Record the exact Render-generated internal hostname, port, database name, and SSL requirement from `emp-staging-db` before running migrations or configuring `emp-api-staging`.
5. **Confirmed Staging Service URL & `WEB_ORIGIN`:** Record the assigned `emp-api-staging` HTTPS URL (e.g., `https://emp-api-staging.onrender.com`) and confirm the exact `WEB_ORIGIN` string (with no trailing slash).

---

## 7. Final Safe Deployment Checklist (Preserving Production)

### Pre-Provisioning & Production Protection
- [ ] Confirm `main` remains at Phase 1A commit `000290c52fc8fd9be93f2d7d377d97f8b01817ec` (local and `origin/main`).
- [ ] Confirm `ilays-api` (production) tracks only `main`.
- [ ] Confirm `staging` branch on GitHub is at Phase 1B commit `ff35ca7fb0d76489bd1d968e24c388b07b2c3ec0`.
- [ ] Confirm production `DATABASE_URL` and production `JWT_ACCESS_SECRET` will **never** be copied or referenced.

### Staging Database Provisioning (`emp-staging-db`)
- [ ] Create dedicated Render PostgreSQL 16 instance `emp-staging-db` in the same region as `ilays-api`.
- [ ] Record exact Render internal hostname and database name from the `emp-staging-db` dashboard.
- [ ] Confirm zero production dumps or real user PII are loaded.

### Staging Web Service Provisioning (`emp-api-staging`)
- [ ] Create Web Service `emp-api-staging` connected to `hamzemursal/ilays-academy`.
- [ ] Set **Branch** to `staging` (never `main`).
- [ ] Set **Root Directory** to `api`.
- [ ] Set **Runtime** to **Docker** and **Dockerfile Path** to `Dockerfile`.
- [ ] Set **Health Check Path** to `/api/v1/health`.
- [ ] Configure environment variables:
  - `NODE_ENV=production` (activates JWT length check & error masking)
  - `PORT=4000` (aligns Express with `Dockerfile` `EXPOSE 4000` & `HEALTHCHECK`)
  - `DATABASE_URL=<emp-staging-db internal URL>` (with `?sslmode=require` if required by Render DB)
  - `JWT_ACCESS_SECRET=<newly generated 64-char hex secret via openssl rand -hex 32>`
  - `WEB_ORIGIN=<confirmed staging origin without trailing slash>`
  - `COOKIE_SECURE=true`
  - **Do NOT set `ALLOW_STAGING_MUTATIONS` permanently on the Web Service.**

### Post-Deploy Verification & Gate B Readiness
- [ ] Verify initial deploy of commit `ff35ca7` succeeds and `GET https://<staging-domain>/api/v1/health` returns HTTP 200 `{"ok":true}`.
- [ ] Run `npx prisma migrate deploy` from Render Shell (`WORKDIR /app`, where `prisma/schema.prisma` resides).
- [ ] Document the confirmed staging domain in `docs/EMP_PHASE_1B_STAGING_VERIFICATION_PLAN.md`.
- [ ] Separately authorize staging seed script / IP observability work before Gate B test execution.

---

## 8. Final Verdict

### **VERDICT: READY FOR OWNER PROVISIONING APPROVAL**

**Justification:**
- All technical discrepancies between the provisioning plan and repository code (`NODE_ENV`, `PORT`, `Dockerfile` path, `prisma migrate deploy` path, `ALLOW_STAGING_MUTATIONS` scoping, and fail-closed DB validation) are resolved.
- Production `main` (`000290c`), production database, and production secrets remain strictly isolated.
- No files, services, databases, environment variables, or Git branches were modified during this review.

---

## 9. Stop Condition

Strict read-only review complete. No Render services, databases, files, branches, or environment variables were created or modified. Awaiting Project Owner approval to proceed with Render staging provisioning.
