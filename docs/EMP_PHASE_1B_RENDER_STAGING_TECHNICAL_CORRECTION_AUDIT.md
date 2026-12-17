# EMP Phase 1B – Render Staging Technical Correction Audit Report
## Deep Codebase Audit of Staging Provisioning Assumptions, Port Mappings & Configuration Contracts

**Project:** Education Management Platform (EMP)  
**Target Repository:** `hamzemursal/ilays-academy`  
**Target Staging Branch:** `staging` (Commit `ff35ca7fb0d76489bd1d968e24c388b07b2c3ec0`)  
**Document Path:** `docs/EMP_PHASE_1B_RENDER_STAGING_TECHNICAL_CORRECTION_AUDIT.md`  
**Audit Date:** 2026-11-30  
**Audit Mode:** STRICT READ-ONLY AUDIT & TECHNICAL CORRECTION  
**Execution Status:** Zero file modifications, zero migrations executed, zero database access, zero deployments, and zero Git mutations.

---

## 1. Executive Summary

This independent technical audit conducts a line-by-line verification of the staging deployment blueprint in `docs/EMP_PHASE_1B_RENDER_STAGING_PROVISIONING_AUDIT.md` against the actual repository source code, Dockerfiles, and runtime configurations.

### Critical Findings Summary:
1. **`NODE_ENV=staging` Configuration Failure:** In `api/src/config.ts` line 3 and `api/src/middleware/error.ts` line 26, `isProduction` is strictly evaluated as `process.env.NODE_ENV === "production"`. Setting `NODE_ENV=staging` disables production JWT secret validation checks and leaks internal error stack traces in API responses. **Correction:** Staging must run with `NODE_ENV=production` (standard container practice) or require a code modification to recognize `staging`.
2. **Docker HEALTHCHECK Port Conflict:** `api/Dockerfile` line 60 hardcodes `curl -f http://localhost:4000/api/v1/health`. In `api/src/config.ts` line 19, the Express server binds to `Number(process.env.PORT ?? 4000)`. If Render overrides `PORT=10000`, Express listens on `10000` while internal Docker `HEALTHCHECK` queries `4000`, causing Docker container healthcheck failures. **Correction:** Do not set `PORT=10000` in Render environment variables, or keep `PORT=4000` so internal health checks match.
3. **CORS and Origin Alignment:** In `api/src/app.ts` line 54, `cors({ origin: config.webOrigin, credentials: true })` uses exact string comparison. Testing via curl from external tools or web clients requires `WEB_ORIGIN` to match the exact test origin or use a dedicated staging test domain.
4. **`LOG_SALT` Not Implemented:** `LOG_SALT` does not exist anywhere in the application codebase. It was proposed as a future observability mechanism. The current application does not fail if `LOG_SALT` is absent.
5. **Database Protection Vulnerability:** Substring checking (`DATABASE_URL.includes("staging")`) is fundamentally fragile. A strict, fail-closed validation mechanism (verifying database name, hostname, and explicit `ALLOW_STAGING_SCRIPTS=true` flag) is required.

---

## 2. Ten In-Depth Technical Verification Findings

---

### Finding 1: `NODE_ENV=staging` Runtime Evaluation
- **Exact File & Lines:** `api/src/config.ts` lines 3–16, `api/src/middleware/error.ts` line 26, `api/src/middleware/rateLimit.ts` lines 185, 239, 299.
- **Verified Current Behavior:**
  - `config.ts`: `const isProduction = process.env.NODE_ENV === "production";`. The guard enforcing strong `JWT_ACCESS_SECRET` ($\ge 32$ chars, non-demo) runs **only** `if (isProduction)`.
  - `error.ts`: `if (!isProduction) { console.error(error); }` and returns error stacks/internal details if not `"production"`.
  - `rateLimit.ts`: Rate limiters bypass execution `if (process.env.NODE_ENV === "test" && !skipTestBypass)`. Setting `NODE_ENV=staging` does **not** bypass rate limiting (which is desired).
- **Risk & Severity:** **HIGH.** Setting `NODE_ENV=staging` causes the API to operate in development mode: it disables JWT secret complexity checks and exposes internal server stack traces to API clients on uncaught 500 errors.
- **Recommended Correction:** 
  - *Option A (Zero-Code Change):* Set `NODE_ENV=production` on Render staging. This activates all production security guards, error masking, and rate limiting.
  - *Option B (Code Change):* Update `config.ts` to `const isProduction = ["production", "staging"].includes(process.env.NODE_ENV ?? "");`.
- **Source-Code Change Required?** **NO** if Option A is adopted (set `NODE_ENV=production` in Render staging env).

---

### Finding 2: `PORT=10000` vs. Express Server Binding
- **Exact File & Lines:** `api/src/config.ts` line 19, `api/src/index.ts` line 8, `api/Dockerfile` line 40.
- **Verified Current Behavior:**
  - `config.ts`: `port: Number(process.env.PORT ?? 4000)`.
  - `index.ts`: `createApp().listen(config.port, ...)`.
  - Express dynamically respects `process.env.PORT`. If Render sets `PORT=10000`, the Node.js server successfully binds to port 10000.
- **Risk & Severity:** **LOW** for Express itself, but triggers a **CRITICAL** conflict with internal Docker `HEALTHCHECK` (see Finding 3).
- **Recommended Correction:** Keep port consistent across Dockerfile and environment variables (standardize on port 4000).
- **Source-Code Change Required?** **NO.**

---

### Finding 3: Docker HEALTHCHECK Port 4000 Conflict
- **Exact File & Lines:** `api/Dockerfile` lines 40, 57, 60–61:
  ```dockerfile
  ENV PORT=4000
  EXPOSE 4000
  HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
    CMD curl -f http://localhost:4000/api/v1/health || exit 1
  ```
- **Verified Current Behavior:**
  - The container's built-in `HEALTHCHECK` specifically executes `curl -f http://localhost:4000/api/v1/health`.
  - If Render sets environment variable `PORT=10000`, Express listens on `10000`. The container health check continues to curl port `4000`, which refuses connections (`Connection refused`), marking the container as **UNHEALTHY** and causing Docker to kill or restart the task.
- **Risk & Severity:** **CRITICAL.** Staging container deployment will enter a crash-loop or restart cycle if `PORT=10000` is injected into a container running this Dockerfile.
- **Recommended Correction:** 
  - On Render staging Web Service, **explicitly set `PORT=4000`** in the environment variables, OR allow `api/Dockerfile` healthcheck to use `$PORT` dynamically: `CMD curl -f http://localhost:${PORT:-4000}/api/v1/health || exit 1`.
  - To avoid code changes, setting `PORT=4000` in Render dashboard resolves the conflict immediately.
- **Source-Code Change Required?** **NO** if Render environment variable `PORT=4000` is explicitly configured.

---

### Finding 4: Render Dockerfile Path & Root Directory
- **Exact File & Lines:** Repository root vs. `api/Dockerfile`.
- **Verified Current Behavior:**
  - Production service `ilays-api` is configured with Root Directory `api/` and Dockerfile path `Dockerfile`.
  - When Render Root Directory is set to `api/`, Render changes its execution context into `api/`. The Dockerfile path relative to `api/` is simply `Dockerfile`.
- **Risk & Severity:** **LOW.** Specifying `api/Dockerfile` while Root Directory is already `api/` causes Render build failure: `Dockerfile not found at api/api/Dockerfile`.
- **Recommended Correction:** In Render dashboard staging settings, specify:
  - Root Directory: `api`
  - Dockerfile Path: `Dockerfile`
- **Source-Code Change Required?** **NO.**

---

### Finding 5: Cloudinary Environment Variables
- **Exact File & Lines:** `api/src/lib/photos.ts` lines 9–15:
  ```typescript
  export function cloudinaryEnabled() {
    return Boolean(
      process.env.CLOUDINARY_CLOUD_NAME
      && process.env.CLOUDINARY_API_KEY
      && process.env.CLOUDINARY_API_SECRET,
    );
  }
  ```
- **Verified Current Behavior:**
  - Photo upload routes check `cloudinaryEnabled()`. If Cloudinary environment variables are missing, `cloudinaryEnabled()` evaluates to `false` and falls back gracefully to local disk storage (`api/src/lib/photos.ts` lines 52–154) in `/app/storage`.
  - Application startup (`api/src/index.ts`, `api/src/config.ts`) does not require Cloudinary variables.
- **Risk & Severity:** **NEGLIGIBLE.** Server starts and runs cleanly without Cloudinary keys.
- **Recommended Correction:** Leave Cloudinary variables unset for staging.
- **Source-Code Change Required?** **NO.**

---

### Finding 6: `WEB_ORIGIN` and CORS Configuration
- **Exact File & Lines:** `api/src/config.ts` line 22, `api/src/app.ts` lines 52–58:
  ```typescript
  app.use(
    cors({
      origin: config.webOrigin,
      credentials: true,
      allowedHeaders: ["Content-Type", "X-Session-Key"],
    }),
  );
  ```
- **Verified Current Behavior:**
  - `cors` uses exact string comparison against `config.webOrigin`.
  - If a browser client connects from `https://staging.ilaysacademy.com`, `WEB_ORIGIN` must match `https://staging.ilaysacademy.com` exactly (no trailing slash).
  - For curl commands (which omit the `Origin` header), CORS middleware allows requests through unconditionally.
- **Risk & Severity:** **MEDIUM** for future web browser testing; **LOW** for curl verification.
- **Recommended Correction:** Set `WEB_ORIGIN` to the exact staging web frontend origin (e.g. `https://staging.ilaysacademy.com`), or if testing directly against the API domain, set it to the assigned Render domain.
- **Source-Code Change Required?** **NO.**

---

### Finding 7: `LOG_SALT` Implementation Status
- **Exact File & Lines:** `api/src/middleware/rateLimit.ts` lines 47–83.
- **Verified Current Behavior:**
  - Code search confirms `LOG_SALT` does **not** exist in the repository.
  - The email hashing function `sanitizeAndHashEmail()` uses plain unsalted SHA-256 (`createHash("sha256").update(email).digest("hex").slice(0, 16)`).
  - `LOG_SALT` was proposed in the Gate B Blocker Resolution Plan as a future privacy feature for IP request logging.
- **Risk & Severity:** **LOW.** Passing `LOG_SALT` into staging environment variables does not break the application, but it is currently ignored because request logging middleware is not yet implemented.
- **Recommended Correction:** Clarify in staging documentation that `LOG_SALT` is an optional prerequisite for the future logging middleware and is not required for the current container to boot.
- **Source-Code Change Required?** **NO** for initial boot; **YES** when implementing the masked IP logging middleware.

---

### Finding 8: Database Protection & Anti-Pollution Validation
- **Exact File & Lines:** `api/prisma/seed.ts` lines 1–10; proposed staging seed scripts.
- **Verified Current Behavior:**
  - The existing seed script `api/prisma/seed.ts` contains **zero database host validation**; it connects blindly to whatever `DATABASE_URL` is set in the environment.
  - Relying on simple substring checks (`DATABASE_URL.includes("staging")`) is unsafe because a production URL could accidentally contain the word "staging" in a password, parameter, or pool name, or a staging URL might not contain the word "staging" (e.g. Render default database names like `dpg-c12345-a`).
- **Risk & Severity:** **CRITICAL.** If a developer or CI job runs a migration or seed script with a misconfigured environment file, production data could be wiped or corrupted.
- **Recommended Correction (Robust Fail-Closed Approach):**
  Staging migration and seed scripts must enforce three strict independent assertions:
  1. **Strict Production Blacklist:** Parse `DATABASE_URL` with `new URL(url)` and assert `url.hostname !== "postgres"` (production container host) and hostname does not match production domain.
  2. **Database Name Whitelist:** Assert `url.pathname.replace("/", "") === "education_staging"`.
  3. **Explicit Operational Flag:** Require environment variable `ALLOW_STAGING_MUTATIONS=true`. If the flag is absent, the script immediately aborts with an exit code of `1` before loading Prisma Client.
- **Source-Code Change Required?** **YES** (must be incorporated when authoring `seed-staging.ts`).

---

### Finding 9: PostgreSQL Internal Connection & SSL Configuration
- **Exact File & Lines:** `api/prisma/schema.prisma` lines 6–9, `docker-compose.prod.yml` line 46.
- **Verified Current Behavior:**
  - Prisma connects via `DATABASE_URL`.
  - Render internal database URLs use private networking: `postgresql://user:pass@dpg-xxxx-a.oregon-postgres.render.internal/dbname`.
  - Render internal connections within the same region do not require SSL certificates, but Prisma supports `?sslmode=require` or internal unencrypted connections depending on Render DB settings.
- **Risk & Severity:** **LOW.** If SSL is enforced by Render PostgreSQL and `?sslmode=require` is missing, Prisma will throw `PrismaClientInitializationError`.
- **Recommended Correction:** Append `?sslmode=require` to the internal connection string if Render's database configuration mandates SSL.
- **Source-Code Change Required?** **NO.**

---

### Finding 10: Prisma Schema & Migration Commands
- **Exact File & Lines:** `api/prisma/schema.prisma`, `api/package.json` line 10 (`"db:migrate": "prisma migrate dev"`).
- **Verified Current Behavior:**
  - `api/prisma/migrations/` contains 37 applied migrations.
  - The script in `package.json` uses `prisma migrate dev`, which is **interactive and designed for local development only**.
  - Running `prisma migrate dev` on a cloud container will fail or prompt to reset the database if it detects shadow database requirements.
- **Risk & Severity:** **HIGH.** Running `npm run db:migrate` in staging cloud environments will fail.
- **Recommended Correction:** Staging schema deployment must use the non-interactive production command:
  ```bash
  npx prisma migrate deploy --schema=api/prisma/schema.prisma
  ```
  This applies pending migrations without requiring shadow databases or prompting for user input.
- **Source-Code Change Required?** **NO** (operational command change only).

---

## 3. Corrected Staging Environment Variable Blueprint

Applying all technical audit corrections, the exact environment variable blueprint for `emp-api-staging` is:

```ini
# Runtime Environment (Use "production" to enforce security guards & error masking)
NODE_ENV=production

# Server Port (Set to 4000 to match Dockerfile HEALTHCHECK and avoid container death)
PORT=4000

# Database Connection (Dedicated Render Internal Staging PostgreSQL URL)
DATABASE_URL=postgresql://emp_staging_user:[PASSWORD]@dpg-[ID]-a.[REGION]-postgres.render.internal:5432/education_staging?sslmode=require

# Application Secrets (Must be independently generated 64-hex string; NEVER copy production)
JWT_ACCESS_SECRET=[GENERATE_NEW_RANDOM_HEX_64_CHARS]

# CORS & Cookie Security
WEB_ORIGIN=https://staging.ilaysacademy.com
COOKIE_SECURE=true

# Operational Safety Flag (Required for staging seed script execution)
ALLOW_STAGING_MUTATIONS=true
```

---

## 4. Final Verdict

### **VERDICT: READY FOR PROVISIONING REVIEW**

**Justification:**
- All 10 technical assumptions have been audited against actual codebase contracts.
- Critical configuration conflicts (Docker HEALTHCHECK port 4000 vs. Render PORT 10000, and `NODE_ENV=staging` security bypass) have been identified with concrete zero-code configuration corrections.
- A robust, fail-closed database validation mechanism has been defined to replace fragile substring matching.
- Zero files, source code, database schemas, or Git references were modified during this audit.

---

## 5. Stop Condition

In accordance with strict read-only audit restrictions:
- **No files were modified.**
- **No migrations or seed scripts were executed.**
- **No Render services or databases were created.**
- **Execution is stopped.**

Awaiting Project Owner review of this technical correction report before proceeding.
