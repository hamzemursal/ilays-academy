# EMP Phase 1B – F-02 Remediation Design Audit
## Investigation of `POST /api/v1/auth/set-password/check` Rate-Limit Coverage

**Project:** Education Management Platform (EMP)  
**Phase:** 1B – Express Trust Proxy & Dual-Tier Authentication Rate Limiting  
**Branch:** `staging`  
**HEAD Commit:** `ff35ca7fb0d76489bd1d968e24c388b07b2c3ec0`  
**Finding:** F-02 – Unthrottled Set-Password Check Endpoint  
**Document Path:** `docs/EMP_PHASE_1B_F02_REMEDIATION_DESIGN_AUDIT.md`  
**Audit Date:** 2026-12-01  
**Mode:** STRICT READ-ONLY AUDIT  
**Execution Status:** Zero source files modified, zero tests executed, zero database commands run, and zero Git state changes.

---

## 1. Finding Summary & Empirical Correction

In `docs/EMP_PHASE_1B_INDEPENDENT_SECURITY_CODE_REVIEW.md`, Finding **F-02** flagged `POST /api/v1/auth/set-password/check` as unthrottled because `api/src/app.ts` only explicitly names `/api/v1/auth/login` and `/api/v1/auth/set-password` when mounting `authIpLimiter` and `setPasswordAccountLimiter`.

**Empirical Code Verification Finding:**  
Inspection of Express 5's router (`api/node_modules/router/index.js:401`) confirms that `app.use(path, fn)` compiles routes with **`end: false` (prefix matching)**. Consequently:
- `app.use("/api/v1/auth/set-password", authIpLimiter)` (`api/src/app.ts:67`) **already intercepts** `POST /api/v1/auth/set-password/check`.
- `app.use("/api/v1/auth/set-password", setPasswordAccountLimiter)` (`api/src/app.ts:89`) **also intercepts** `POST /api/v1/auth/set-password/check`.

**Updated Root Finding:**  
`POST /api/v1/auth/set-password/check` is **not unthrottled**; however, its protection is **implicit (relying on `app.use` prefix matching), undocumented, and completely untested** in `api/src/trustProxyAndRateLimit.test.ts`. Simply adding another `app.use("/api/v1/auth/set-password/check", authIpLimiter)` call without changing the existing `app.use` mount would cause **double-counting** (executing the limiter twice per request).

---

## 2. Exact Code Paths and Line Numbers

| Component | File Path & Lines | Verified Behavior |
| :--- | :--- | :--- |
| **Tier 1 IP Limiter Mount** | `api/src/app.ts:62–67` | `app.use("/api/v1/auth/set-password", authIpLimiter)` mounted pre-`express.json()`. |
| **Body Parser** | `api/src/app.ts:69–70` | `express.json({ limit: "1mb" })` and `cookieParser()`. |
| **Tier 2 Limiter Mount** | `api/src/app.ts:83–89` | `app.use("/api/v1/auth/set-password", setPasswordAccountLimiter)` mounted post-`express.json()`. |
| **Auth Router Mount** | `api/src/app.ts:91` | `app.use("/api/v1/auth", authRouter)`. |
| **Express 5 `use` Matching** | `api/node_modules/router/index.js:399–402` | `Router.prototype.use` sets `end: false`, matching `/set-password/check` as a subpath of `/set-password`. |
| **Check Route Handler** | `api/src/routes/auth.ts:41–58` | `authRouter.post("/set-password/check", ...)` validates `token` ($\ge 20$ chars), calls `openInvite()` (`prisma.inviteToken.findUnique`), returns HTTP 200 `{ ok: true, role }` or throws HTTP 400. Never emits HTTP 401. |
| **Frontend Caller** | `web/src/pages/TeacherPages.tsx:1702–1716` | Calls `POST /api/v1/auth/set-password/check` once on page load before `POST /api/v1/auth/set-password`. |

---

## 3. Root Cause

1. **Implicit Prefix Coupling:** Mounting `authIpLimiter` with `app.use("/api/v1/auth/set-password", ...)` implicitly covers `/set-password/check`, making coverage non-obvious during code review and fragile if `app.use` is ever refactored to `app.post`.
2. **Missing Test Coverage:** `api/src/trustProxyAndRateLimit.test.ts` does not exercise `POST /api/v1/auth/set-password/check` through `createApp()`.

---

## 4. Recommended Remediation Design

### Preferred Option: Explicit Method-Scoped Mounting (Zero Double-Counting)
Replace the prefix `app.use(...)` mounts for auth endpoints with explicit `app.post(...)` mounts (or a single explicit route list), so coverage is self-documenting and cannot accidentally double-count:

```typescript
// Tier 1: Pre-JSON IP Volume Limiter
app.post("/api/v1/auth/login", authIpLimiter);
app.post("/api/v1/auth/set-password", authIpLimiter);
app.post("/api/v1/auth/set-password/check", authIpLimiter);

// Tier 2: Post-JSON Account Limiter
app.post("/api/v1/auth/login", loginAccountLimiter);
app.post("/api/v1/auth/set-password", setPasswordAccountLimiter);
// Note: /set-password/check only emits 200/400 (never 401), so Tier 2 failure counting is a no-op;
// if concurrency gating on /check is desired, mount setPasswordAccountLimiter on it explicitly as well.
```

*(Alternative Minimal Option: Retain `app.use("/api/v1/auth/set-password", ...)` with an explicit comment documenting subpath coverage of `/set-password/check`, plus add the missing HTTP regression test. **Never** add `app.use("/api/v1/auth/set-password/check", authIpLimiter)` alongside `app.use("/api/v1/auth/set-password", authIpLimiter)`).*

---

## 5. Rate-Limit Threshold & Technical Justification

- **Recommended Threshold:** Retain the shared `authIpLimiter` baseline of **300 requests per 15 minutes per IP** (`windowMs: 15 * 60 * 1000`, `max: 300`).
- **Justification:**
  - A legitimate user onboarding flow (`web/src/pages/TeacherPages.tsx:1702–1730`) sends **1** `/set-password/check` request followed by **1** `/set-password` request (2 requests total).
  - Sharing the 300-request IP bucket protects `openInvite()` (`prisma.inviteToken.findUnique`) from automated high-volume probing before JSON parsing without introducing a new in-memory `BoundedRateLimitStore` instance.
  - 256-bit invite token entropy (`randomBytes(32).toString("base64url")`) prevents token guessing regardless of 10-attempt lockout.

---

## 6. Middleware Placement & Compatibility

- **Placement:** `authIpLimiter` remains mounted **before** `express.json({ limit: "1mb" })` (`api/src/app.ts:69`), blocking floods before JSON parsing or Prisma lookups.
- **Response & Token Behavior:** Token validation (`openInvite`), HTTP 200 `{ ok: true, role }`, and HTTP 400 error payloads remain 100% unchanged.
- **False-Positive Risk:** Low for individual users (2 requests per onboarding). Shared campus NATs remain subject to the provisional 300 req / 15 min IP budget already scheduled for staging telemetry calibration.
- **Other Auth Endpoints:** `POST /api/v1/auth/refresh` (`auth.ts:155`) and `POST /api/v1/auth/logout` are unaffected and remain outside Phase 1B scope.

---

## 7. Required Regression Tests

If the explicit `app.post(...)` remediation is authorized later, add tests in `api/src/trustProxyAndRateLimit.test.ts`:
1. Verify `POST /api/v1/auth/set-password/check` executes `authIpLimiter` **exactly once** per request (`X-RateLimit-Remaining` decrements by 1, not 2).
2. Verify `POST /api/v1/auth/set-password/check` returns HTTP 429 once the IP volume threshold is exceeded.

---

## 8. Implementation File Manifest & Rollback Considerations

- **Files to Modify (When Separately Authorized):**
  1. `api/src/app.ts` (explicit `app.post` mounts or clarifying comment)
  2. `api/src/trustProxyAndRateLimit.test.ts` (regression test for `/set-password/check`)
- **Rollback:** Single atomic commit revert (`git revert <sha>`); zero database migrations or schema changes required.

---

## 9. Final Verdict

### **VERDICT: DESIGN APPROVED WITH CONDITIONS**

**Conditions:**
1. Confirm that `/api/v1/auth/set-password/check` is **already implicitly protected** by `app.use("/api/v1/auth/set-password", ...)` (`end: false`), so any future change **must** avoid double-mounting `authIpLimiter`.
2. Any implementation change to `api/src/app.ts` and `api/src/trustProxyAndRateLimit.test.ts` requires separate Project Owner authorization and must be verified with `npx tsx --test src/trustProxyAndRateLimit.test.ts`.
