# EMP Phase 1B – F-02 Regression Test Implementation Plan
## Verification Plan for `POST /api/v1/auth/set-password/check` Rate-Limit Coverage

**Project:** Education Management Platform (EMP)  
**Phase:** 1B – Express Trust Proxy & Dual-Tier Authentication Rate Limiting  
**Branch:** `staging`  
**HEAD Commit:** `ff35ca7fb0d76489bd1d968e24c388b07b2c3ec0`  
**Document Path:** `docs/EMP_PHASE_1B_F02_REGRESSION_TEST_PLAN.md`  
**Date:** 2026-12-01  
**Mode:** READ-ONLY TEST DESIGN  
**Execution Status:** Zero source files or tests modified, zero databases created, zero tests executed, and zero Git state changes.

---

## 1. Exact Branch, Commit & Scope

- **Git Branch:** `staging`
- **Commit SHA:** `ff35ca7fb0d76489bd1d968e24c388b07b2c3ec0`
- **Objective:** Design regression tests in `api/src/trustProxyAndRateLimit.test.ts` proving that `POST /api/v1/auth/set-password/check` is protected by `authIpLimiter` **exactly once per request** via the existing `app.use("/api/v1/auth/set-password", authIpLimiter)` mount—without adding a second limiter mount or modifying application code.

---

## 2. Existing Middleware Behavior (Verified from Source)

Inspection of `api/src/app.ts`, `api/src/middleware/rateLimit.ts`, and `api/src/routes/auth.ts` establishes:

1. **Prefix Matching (`api/src/app.ts:67, 89` & `api/node_modules/router/index.js:401`):**
   - `app.use("/api/v1/auth/set-password", authIpLimiter)` (line 67) and `app.use("/api/v1/auth/set-password", setPasswordAccountLimiter)` (line 89) compile with `end: false`.
   - Requests to `POST /api/v1/auth/set-password/check` execute in this exact order:
     1. `authIpLimiter` (pre-JSON, `max: 300`, `windowMs: 15 * 60 * 1000`)
     2. `express.json({ limit: "1mb" })` (line 69)
     3. `cookieParser()` (line 70)
     4. `setPasswordAccountLimiter` (post-JSON, `authMax: 10`, `authWindowMs: 15 * 60 * 1000`)
     5. `authRouter.post("/set-password/check", ...)` (`api/src/routes/auth.ts:41–58`)
2. **Header Overwrite on Allowed Requests (`rateLimit.ts:265–266, 391–392`):**
   - On allowed requests, `authIpLimiter` sets `X-RateLimit-Limit: 300` and `X-RateLimit-Remaining: 300 - count`, **but `setPasswordAccountLimiter` immediately overwrites both headers** with `X-RateLimit-Limit: 10` and `X-RateLimit-Remaining: 10`.
   - Therefore, exact single-decrement (`1` per request, not `2`) in an end-to-end `createApp()` HTTP test is proven by verifying that **requests 1–300 are admitted** and **request 301 is blocked with HTTP 429** (`X-RateLimit-Limit: 300`, `X-RateLimit-Remaining: 0`), rather than blocking at request 151.
3. **Test-Environment Bypass (`rateLimit.ts:239, 299`):**
   - `authIpLimiter` and `setPasswordAccountLimiter` bypass when `process.env.NODE_ENV === "test"` (since `app.ts` does not pass `skipTestBypass: true`).
   - Because `rateLimit.ts` checks `process.env.NODE_ENV` dynamically per request while `config.ts` evaluates `isProduction` at module load, temporarily setting `process.env.NODE_ENV = "production"` inside a `try/finally` block (matching `api/src/productionSecurity.test.ts:80–161`) activates the real `createApp()` limiters cleanly.

---

## 3. Proposed Test Scenarios & Expected Results

All DB-free scenarios below use an isolated synthetic client IP via `X-Forwarded-For` (e.g., `198.51.100.77`) so they do not collide with any other test in `trustProxyAndRateLimit.test.ts`.

| Scenario ID | Target Requirement | Request Setup | Expected Result |
| :--- | :--- | :--- | :--- |
| **F02-T1** | Passes through `authIpLimiter` & decrements **exactly once** (not twice) | With `NODE_ENV = "production"` in `try/finally`, send 300 `POST /api/v1/auth/set-password/check` requests with `X-Forwarded-For: 198.51.100.77` and body `{"token":"short"}` (`<20` chars, Zod fails before Prisma). Send request 301. | Requests **1–300** return **HTTP 400** (`{"message":"This link is no longer valid."}`). Request **301** returns **HTTP 429** with `X-RateLimit-Limit: 300`, `X-RateLimit-Remaining: 0`, and `Retry-After` $\le 900$. *(If double-mounted, request 151 would have returned 429).* |
| **F02-T2** | Limiter executes **before** JSON body parsing | From the now-blocked IP (`198.51.100.77`), send `POST /api/v1/auth/set-password/check` with malformed JSON body `"{invalid-json"` and `Content-Type: application/json`. | Returns **HTTP 429** (blocked by `authIpLimiter`), **not** HTTP 400 SyntaxError from `express.json()`. |
| **F02-T3** | Existing `/login` and `/set-password` isolation & unaffected behavior | Send `POST /api/v1/auth/set-password/check` from a fresh IP (`198.51.100.78`) and confirm normal `auth.ts` 400 validation response; confirm existing Tests 1–20 continue to pass unchanged. | HTTP 400 returned for invalid short token; Tests 1–20 pass with 0 regressions. |
| **F02-T4** *(DB-Backed Only)* | Normal HTTP 200 `{ ok: true, role }` & unknown `>=20` char token HTTP 400 | Against isolated `education_test` DB (or Render staging) with a provisioned `InviteToken`: send 1 valid token and 1 unknown `>=20`-char token to `POST /api/v1/auth/set-password/check`. | Valid token returns **HTTP 200** `{"ok":true,"role":"..."}`; unknown `>=20`-char token returns **HTTP 400** without triggering Tier 2 lockout. |

---

## 4. Exact Proposed Test File Changes

- **Files Modified:** **ONLY** `api/src/trustProxyAndRateLimit.test.ts` (append subtests `21` and `22` inside the existing `test("Phase 1B: Express Trust Proxy & Dual-Tier Rate Limiting Test Suite", ...)` block before `finally { server.close(); }`).
- **Application Files Modified:** **NONE.** (`api/src/app.ts`, `api/src/middleware/rateLimit.ts`, and `api/src/routes/auth.ts` remain untouched; no second limiter mount is added).

---

## 5. Test Helper Changes

- **None required.** Existing `base` (`http://localhost:${port}`), `fetch()`, and `assert` in `api/src/trustProxyAndRateLimit.test.ts` are sufficient.
- Note: Use unique `X-Forwarded-For` test IPs (RFC 5737 `198.51.100.77` / `198.51.100.78`) and restore `process.env.NODE_ENV` in a `finally` block so subsequent tests are unaffected.

---

## 6. Database-Free vs. Database-Backed Test Separation

| Category | Why Separated | Execution Target |
| :--- | :--- | :--- |
| **Database-Free (`F02-T1`, `F02-T2`, `F02-T3`)** | Body `{"token":"short"}` (`<20` chars) fails `z.string().min(20).safeParse(req.body?.token)` at `api/src/routes/auth.ts:43–44` **before** `openInvite()` (`prisma.inviteToken.findUnique`) is called. Zero PostgreSQL queries occur. | `api/src/trustProxyAndRateLimit.test.ts` (offline, zero DB). |
| **Database-Backed (`F02-T4`)** | Any token $\ge 20$ chars passes Zod and calls `openInvite()` (`api/src/routes/auth.ts:32–39`), querying `prisma.inviteToken.findUnique`. Testing HTTP 200 `{ ok: true, role }` requires a real `InviteToken` + `User` row. | **Only** an isolated `education_test` database (per `EMP_PHASE_1B_LOCAL_TEST_DATABASE_SAFETY_DESIGN.md`) or Render staging—**never** production or the `education` dev database. |

---

## 7. Exact Command to Run the Isolated Test

From the `api` directory (once authorized and implemented):
```powershell
npx tsx --test src/trustProxyAndRateLimit.test.ts
```
*(Do not run `npm test`, which executes database-dependent E2E suites).*

---

## 8. Risks & Rollback Plan

- **Risk 1 (`NODE_ENV` leakage between subtests):** Mitigated by wrapping the `NODE_ENV = "production"` override in `try { ... } finally { process.env.NODE_ENV = prevEnv; }` and placing the new subtests at the end of the suite.
- **Risk 2 (Shared IP counter pollution):** Mitigated by using dedicated RFC 5737 test IPs (`198.51.100.77`, `198.51.100.78`) unused by Tests 1–20.
- **Rollback Plan:** Because no application code or limiter mounts are modified, rolling back the test additions is a trivial single-file revert of `api/src/trustProxyAndRateLimit.test.ts` with zero runtime or database impact.

---

## 9. Final Verdict

### **VERDICT: READY FOR OWNER IMPLEMENTATION APPROVAL**

**Justification:**
- Existing `app.use("/api/v1/auth/set-password", authIpLimiter)` coverage of `/set-password/check` is verified without needing a second limiter mount.
- The 301-request `createApp()` HTTP test cleanly proves single-pass decrement (`300` admitted, `301` blocked) and pre-JSON-parser execution without touching Prisma or the `education` database.
- Zero files, tests, databases, or Git state were modified during this design audit.
