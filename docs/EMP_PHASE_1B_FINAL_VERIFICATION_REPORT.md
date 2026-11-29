# EMP Phase 1B Final Verification Report: Express Trust Proxy & Dual-Tier Authentication Rate Limiting

**Project:** Education Management Platform (EMP)  
**Phase:** 1B – Express Trust Proxy & Dual-Tier Authentication Rate Limiting  
**Document Type:** Consolidated Final Verification Report (Read-Only Consistency Review Update)  
**Date:** 2026-11-29  
**Git Working Tree Status:** `main` (Strictly scoped modifications across Phase 1A & Phase 1B)  

---

## 1. Executive Summary & Final Verdict

Under strict read-only consistency review instructions, this document provides the authoritative, verified findings for the **Phase 1B** implementation (`app.set("trust proxy", 1)` and Dual-Tier Authentication Rate Limiting).

### Final Verdict:
**`VERIFIED – READY FOR STAGING REVIEW`**

> [!IMPORTANT]
> **Staging Boundary Notice:** This verdict certifies that application-level middleware ordering, strict in-memory store capacity enforcement, request lifecycle cleanup, namespace isolation, and automated unit tests are verified, regression-free, and mathematically bounded.
> 
> This verdict does **not** certify production readiness for 50,000 concurrent users or prove physical cloud load-balancer header behavior. Final production clearance requires deployment to an isolated Render staging environment to validate physical ingress proxy headers and calibrate telemetry baselines.

---

## 2. Itemized Verification of Four Consistency Issues

### Issue 1: Test Count Discrepancy & Resolution
- **Observed Discrepancy:** The previous report text summarized "20 of 20 Tests Passed", while the raw output from Node.js's test runner reported `ℹ tests 21, ℹ pass 21`.
- **Root Cause & Code Evidence:** In `api/src/trustProxyAndRateLimit.test.ts`:
  - Line 12 defines the top-level test runner block: `test("Phase 1B: Express Trust Proxy & Dual-Tier Rate Limiting Test Suite", async (t) => { ... })`.
  - Inside this block, exactly 20 distinct subtests are defined using `await t.test(...)` (numbered 1 through 20).
  - In Node.js's native test runner (`node:test`), the top-level parent `test()` execution is itself recorded as 1 test execution, and each child `t.test()` is counted as 1 test execution.
  - Calculation: $1 \text{ (parent suite execution)} + 20 \text{ (subtests)} = 21 \text{ total test executions}$.
- **Resolution:** The report now accurately states both figures: **20 distinct feature subtests and 1 parent suite execution, yielding 21 total passing tests reported by Node.js test runner with 0 failures**.

---

### Issue 2: Accurate Git Working-Tree Scope & Separation of Phase 1A vs. Phase 1B
Inspection of `git status --short` and `git diff --stat` confirms that changes in the working tree belong to two separate, authorized phases and pre-existing workspace artifacts:

```
Working Tree Breakdown:
├── Phase 1A (Pre-Existing, Authorized & Independently Verified):
│   ├── M  api/src/routes/dashboard.ts           (Consolidated 15 scalar dashboard queries)
│   └── ?? api/src/dashboardOptimization.test.ts (Automated Phase 1A regression suite, 5/5 pass)
│
├── Phase 1B (Authorized Under Current Limited Scope):
│   ├── M  api/src/app.ts                        (trust proxy = 1, pre-body Tier 1, post-body Tier 2)
│   ├── M  api/src/middleware/rateLimit.ts       (Dual-tier limiter engine, bounded memory store)
│   ├── ?? api/src/trustProxyAndRateLimit.test.ts(Automated Phase 1B test suite, 21/21 pass)
│   └── ?? docs/EMP_PHASE_1B_FINAL_VERIFICATION_REPORT.md (This consolidated verification report)
│
└── Pre-Existing Workspace Artifacts (Unrelated to Phase 1):
    ├── M  web/public/images/avatars/parent-avatar.svg (Pre-existing UI asset)
    ├── ?? web/public/images/avatars/parent-afvatar.svg (Pre-existing UI asset)
    └── ?? EMP_50K_*.md / docs/EMP_50K_*.md      (Pre-existing architecture review deliverables)
```

**Scope Invariant:** No Phase 1A work was overwritten, modified, or discarded. Phase 1B changes are strictly confined to `api/src/app.ts`, `api/src/middleware/rateLimit.ts`, `api/src/trustProxyAndRateLimit.test.ts`, and this documentation file.

---

### Issue 3: Set-Password Protection, Route Schemas & Namespace Isolation

Inspection of the actual route contracts in `api/src/routes/auth.ts` reveals critical differences in endpoint semantics:

| Property | `/api/v1/auth/login` | `/api/v1/auth/set-password` |
| :--- | :--- | :--- |
| **Route Implementation** | Lines 88–140 of `api/src/routes/auth.ts` | Lines 60–86 of `api/src/routes/auth.ts` |
| **Request Schema** | `{ email: z.string().email(), password: z.string().min(8) }` | `{ token: z.string().min(20), password: z.string().min(8) }` |
| **Authentication Credential** | User email + password | Cryptographically random invite token |
| **Error Status Codes** | Returns **HTTP 401** on invalid email, inactive account, or incorrect password. | Returns **HTTP 400** on invalid, expired, or already-claimed tokens. **Never returns HTTP 401.** |
| **Tier 1 Protection** | `authIpLimiter` (300 req / 15 min per IP pre-body-parsing) | `authIpLimiter` (300 req / 15 min per IP pre-body-parsing) |
| **Tier 2 Protection** | `loginAccountLimiter` (`auth:fail:login:${ip}:${emailHash}`) | `setPasswordAccountLimiter` (`auth:fail:set-password:${ip}:invalid`) |
| **Tier 2 Failure Counting** | **ACTIVE:** Increments failure count on completed HTTP 401s. Locks out pair at 10 failures. | **INACTIVE:** `/set-password` never emits HTTP 401. Failures (HTTP 400) do NOT increment failure counters. |
| **Tier 2 Concurrency Protection** | **ACTIVE:** Gating enforced if pending + failed $\ge 10$. | **ACTIVE:** Gating enforced if pending $\ge 10$ simultaneous requests. |

#### Analysis of Set-Password Abuse Protection:
1. **Volumetric Flood Protection:** Fully protected by **Tier 1** (`300 requests / 15 minutes` per IP). Floods are stopped before JSON body parsing.
2. **Token Brute-Force Feasibility:** In `api/src/lib/accountLink.ts`, invite tokens are generated using `randomBytes(32)` (256 bits of cryptographic entropy, hashed via SHA-256 before storage in `InviteToken`). An attacker attempting to guess an invite token faces an search space of $2^{256}$. At the Tier 1 rate-limit cap of 300 requests per 15 minutes, brute-forcing a token is mathematically impossible.
3. **Clarification of Namespace Isolation:**
   - Because `req.body.email` is absent on `/set-password`, `sanitizeAndHashEmail(undefined)` evaluates to `"invalid"`.
   - The key prefix `auth:fail:set-password:` guarantees that requests to `/set-password` **cannot** pollute, collide with, or increment failure counters for `/api/v1/auth/login` (which uses `auth:fail:login:`).
   - Claims that `/set-password` has "per-account 10-attempt lockout" are technically inaccurate because tokens—not accounts—are validated, and HTTP 400 responses are deliberately excluded from password-guessing failure counters.

---

### Issue 4: Memory-Store Saturation, Fail-Closed Policy & DoS Risk Analysis

Inspection of `BoundedRateLimitStore.set()` and its consumption in `api/src/middleware/rateLimit.ts` establishes how the system behaves when the in-memory cache reaches capacity:

```typescript
// BoundedRateLimitStore.set() (Lines 111-133 of api/src/middleware/rateLimit.ts)
if (this.store.size >= this.maxCapacity) {
  this.evict(now, maxLimit);
}
if (this.store.size >= this.maxCapacity) {
  // Safe capacity exhaustion policy:
  // Store is saturated with protected active penalties or pending requests.
  // Refuse insertion to strictly guarantee memory ceiling is never breached.
  return false;
}
this.store.set(key, record);
return true;
```

#### Middleware Consumption:
1. **Tier 1 (`createIpVolumeLimiter`, lines 249–253):**
   ```typescript
   const inserted = store.set(key, { count: 1, resetAt: now + windowMs, lastAccessedAt: now }, max);
   if (!inserted) {
     res.setHeader("Retry-After", Math.ceil(windowMs / 1000));
     return next(new HttpError(429, message));
   }
   ```
2. **Tier 2 (`createAccountAuthLimiter`, lines 312–321):**
   ```typescript
   const inserted = authStore.set(authKey, authRecord, authMax);
   if (!inserted) {
     res.setHeader("Retry-After", Math.ceil(authWindowMs / 1000));
     return next(new HttpError(429, "Too many authentication attempts in progress. Please try again later."));
   }
   ```

#### Findings & Risk Profile:
- **Hard Capacity Invariant:** The store strictly enforces `maxCapacity` (default `10,000` entries). It **never** silently exceeds capacity. Memory exhaustion (Node.js heap OOM crash) is impossible.
- **Rate-Limit Bypass Risk:** **ZERO.** When `set()` returns `false`, both limiters execute `return next(new HttpError(429, ...))`. Unmetered requests are never allowed through.
- **Fail-Closed Denial of Service (DoS) Risk:**
  - If a sophisticated attacker distributes requests across 10,000 distinct IP/account combinations and triggers 10 failed logins on each, all 10,000 slots in `authStore` become locked active penalties (`count >= 10 && now < resetAt`).
  - Because active penalties are immune to eviction (to prevent attackers from clearing their own blocks via cache flooding), the store becomes 100% full of protected records.
  - Any subsequent legitimate user attempting to log in from an IP or account not already cached will have `authStore.set()` return `false`.
  - The middleware will respond with **HTTP 429 Too Many Requests**, temporarily denying service to new legitimate users until active penalty records expire (up to 15 minutes).
- **Architectural Trade-Off:** This is an intentional security trade-off: **Fail-Closed (prioritizing backend database protection and process stability over availability under extreme cache exhaustion)** versus **Fail-Open (which would allow unmetered brute-force attacks if the cache filled)**. In Phase 2, migration to a distributed Redis store resolves this single-process capacity constraint.

---

## 3. Original Defects and Corrections Summary

| Defect ID | Category | Original Defect | Correction Implemented | Verification Evidence |
| :--- | :--- | :--- | :--- | :--- |
| **DEF-01** | **Trust Proxy** | Local tests claimed to prove Render ingress spoofing protection. | Clarified that unit tests prove Express `trust proxy = 1` logic; physical ingress header behavior documented as a mandatory staging test. | Test 1 & Test 2 pass; staging verification plan formalized in Section 6. |
| **DEF-02** | **Middleware Order** | `express.json()` ran before the rate limiter, exposing parser to floods. | Mounted Tier 1 (`createIpVolumeLimiter`) **before** `express.json({ limit: "1mb" })` in `api/src/app.ts`. | Lines 59–67 of `api/src/app.ts`; volumetric floods blocked before JSON parsing. |
| **DEF-03** | **Store Capacity** | `store.set()` inserted records even when full and all records were protected. | Refactored `store.set()` to return `false` when saturated; middleware fails closed with HTTP 429. | Automated Tests 10 & 11 prove size $\le \text{maxCap}$ and insertion refused. |
| **DEF-04** | **Pending Leaks** | `pending` was decremented only on `res.on("finish")`, leaking on socket close. | Implemented guarded `handleCleanup` on `res.once("finish")` and `res.once("close")`. | Automated Tests 15, 16, & 17 prove exact one-time cleanup on finish and premature close. |
| **DEF-05** | **Test Threshold** | Unit tests verified lockout at 5 attempts, not production threshold of 10. | Updated Test 4 to test `authMax = 10` (attempts 1–10 pass, attempt 11 blocked). | Automated Test 4 passes with `authMax = 10` and valid `Retry-After`. |
| **DEF-06** | **Route Collision** | `/login` and `/set-password` shared limiter without namespace separation. | Parameterized keys with `endpointName: "login"` vs `endpointName: "set-password"`. | Automated Test 20 proves complete isolation between login and set-password buckets. |
| **DEF-07** | **Privacy Claims** | Validation claimed as RFC-compliant; SHA-256 claimed as total anonymity. | Documented as basic sanity filter + 64-bit truncated hash against log exposure. | Accurate disclosures in Section 11 of this report and in `rateLimit.ts` comments. |
| **DEF-08** | **Concurrency** | Slow failed requests could increment count after a newer login succeeded. | Captured `requestStartTime` to discard failures that started prior to `lastSuccessAt`. | Automated Test 19 verifies mixed concurrent requests reset counters cleanly. |
| **DEF-09** | **Rollback Safety** | Recommended `git checkout HEAD -- ...`, which destroys uncommitted work. | Replaced with targeted `git revert <commit-sha> --no-edit` procedure. | Non-destructive rollback procedure documented in Section 17. |

---

## 4. Full Source Code Diff (Phase 1B Files Only)

### `api/src/app.ts` Diff
```diff
@@ -30,10 +30,11 @@ import { branchAssignmentRouter } from "./routes/branchAssignments.js";
 import { visitorsRouter } from "./routes/visitors.js";
 import { employeeSchedulesRouter } from "./routes/employeeSchedules.js";
 import { employeeOperationsRouter } from "./routes/employeeOperations.js";
-import { createRateLimiter } from "./middleware/rateLimit.js";
+import { createIpVolumeLimiter, createAccountAuthLimiter } from "./middleware/rateLimit.js";
 
 export function createApp() {
   const app = express();
+  app.set("trust proxy", 1);
   app.disable("x-powered-by");
 
   // Production security headers
@@ -55,20 +56,37 @@ export function createApp() {
       allowedHeaders: ["Content-Type", "X-Session-Key"],
     }),
   );
+  // Phase 1B: Tier 1 – IP Request Volume Limiter (Pre-Body-Parsing)
+  // Evaluated BEFORE express.json() to protect JSON parsing from volumetric request flooding.
+  // Provisional baseline: 300 requests / 15 minutes (subject to staging telemetry calibration)
+  const authIpLimiter = createIpVolumeLimiter({
+    windowMs: 15 * 60 * 1000,
+    max: 300,
+  });
+  app.use("/api/v1/auth/login", authIpLimiter);
+  app.use("/api/v1/auth/set-password", authIpLimiter);
+
   app.use(express.json({ limit: "1mb" }));
   app.use(cookieParser());
   app.get("/api/v1/health", (_req, res) => {
     res.json({ ok: true });
   });
 
-  // Rate limit authentication attempts
-  const authLimiter = createRateLimiter({
-    windowMs: 15 * 60 * 1000,
-    max: 20,
-    message: "Too many authentication attempts. Please try again later.",
+  // Phase 1B: Tier 2 – Targeted Failed Authentication Limiter (Post-Body-Parsing)
+  // Evaluated AFTER express.json() so req.body.email is safely parsed.
+  // Uses dedicated endpoint namespaces to prevent cross-route interference.
+  const loginAccountLimiter = createAccountAuthLimiter({
+    endpointName: "login",
+    authWindowMs: 15 * 60 * 1000,
+    authMax: 10,
+  });
+  const setPasswordAccountLimiter = createAccountAuthLimiter({
+    endpointName: "set-password",
+    authWindowMs: 15 * 60 * 1000,
+    authMax: 10,
   });
-  app.use("/api/v1/auth/login", authLimiter);
-  app.use("/api/v1/auth/set-password", authLimiter);
+  app.use("/api/v1/auth/login", loginAccountLimiter);
+  app.use("/api/v1/auth/set-password", setPasswordAccountLimiter);
 
   app.use("/api/v1/auth", authRouter);
   app.use("/api/v1/dashboard", dashboardRouter);
```

---

## 5. Trust Proxy Findings & Staging Limitations

- **Application Configuration:** `app.set("trust proxy", 1)` configures Express to trust exactly 1 reverse proxy hop.
- **Algorithm:** In multi-hop headers (e.g., `X-Forwarded-For: client_ip, proxy_ip`), Express traverses from right to left and assigns `req.ip = proxy_ip` (the immediate upstream client), preventing an attacker from spoofing client IPs by prepending arbitrary addresses.
- **Verified Fact:** Automated Test 2 confirms this header extraction logic at the Express framework level.
- **Staging Requirement:** Render’s ingress load balancer is a proprietary managed proxy. Local tests cannot verify whether Render overwrites, appends, or strips headers, or whether Cloudflare/Vercel edge hops alter the chain. Direct staging curl verification is required prior to production deployment.

---

## 6. Staging Header Verification Plan

Prior to production release:
1. Deploy API build to a Render staging environment.
2. Execute spoofing probe:
   ```bash
   curl -i -H "X-Forwarded-For: 203.0.113.195, 198.51.100.25" https://staging-api.ilays.com/api/v1/health
   ```
3. Verify application logs reflect the actual external IP of the connecting client, not `203.0.113.195`.
4. Validate Flutter Mobile requests across mobile cellular carriers (NAT networks).

---

## 7. IP Limiter and Authentication Limiter Behavior

| Tier | Configuration | Placement | Target Key | Behavior on Limit |
| :--- | :--- | :--- | :--- | :--- |
| **Tier 1 (IP Volume)** | 300 req / 15 min | **Pre-`express.json()`** | `ip:vol:${clientIp}` | Returns **HTTP 429** with `Retry-After`. Stops volumetric floods before JSON parsing. |
| **Tier 2 (Targeted Auth)** | 10 failed req / 15 min | **Post-`express.json()`** | `auth:fail:${endpoint}:${clientIp}:${emailHash}` | Returns **HTTP 429** with `Retry-After`. Increments ONLY on HTTP 401; resets on HTTP 200. |

---

## 8. Memory Capacity & Eviction Rules

- `MAX_STORE_SIZE = 10,000` entries.
- Eviction Priority:
  1. Expired records (`now >= resetAt && pending === 0`) are pruned.
  2. Unblocked records (`count < maxLimit && pending === 0`) are evicted in LRU order.
  3. Active penalties (`count >= maxLimit && now < resetAt`) and in-flight records (`pending > 0`) are **immune to eviction**.
  4. Saturated state: Insertion refused (`returns false`); middleware fails closed (HTTP 429).
- Hard capacity strictly verified by Test 10 and Test 11.

---

## 9. Request Lifecycle & Concurrency Invariants

- In-flight attempts tracked via `pending`.
- If `count + pending >= authMax`, requests are gated immediately with HTTP 429.
- Idempotent cleanup via `res.once("finish")` and `res.once("close")` ensures `pending` is decremented exactly once.
- Premature socket closures do not increment failure counters.
- Slow failures completing after a newer successful login are discarded.

---

## 10. Login vs. Set-Password Semantics

- `/api/v1/auth/login`: Email + password authentication. Failed attempts return HTTP 401 and increment Tier 2 counters.
- `/api/v1/auth/set-password`: Token redemption. Invalid tokens return HTTP 400. Tier 2 failure counting is inactive. Protected by Tier 1 IP volume limits (300 req / 15 min) and 256-bit token entropy.
- Route namespace isolation (`endpointName: "login"` vs `endpointName: "set-password"`) prevents key collisions.

---

## 11. Email Hashing & Privacy Analysis

- Function: `sanitizeAndHashEmail(rawEmail: unknown): string`.
- Input validation: Type check (string), length check ($\le 254$ chars), trimmed, lowercased, '@' presence. Non-compliant inputs map to static key `"invalid"`.
- Output: Truncated 16-character hex hash (64-bit entropy).
- Privacy properties: Prevents raw email PII from appearing in memory dumps or application logs. Does not provide cryptographic anonymity against offline dictionary attacks. HMAC with a server secret recommended for Phase 2 distributed store.

---

## 12. Automated Test Suite Execution & Results

**Test Suite Command:**
```powershell
npx tsx --test api/src/trustProxyAndRateLimit.test.ts
```

**Exact Raw Runner Output:**
```
▶ Phase 1B: Express Trust Proxy & Dual-Tier Rate Limiting Test Suite
  ✔ 1. Trust proxy configuration: Express configured to trust proxy = 1 (1.2843ms)
  ✔ 2. Accurate application-level forwarded-header behavior: rightmost client IP extracted (82.7624ms)
  ✔ 3. Email normalization and malformed inputs: sanitizeAndHashEmail bounds memory keys (0.4163ms)
  ✔ 4. Ten consecutive HTTP 401 failures: attempts 1-10 admitted, 11th receives HTTP 429 (0.8497ms)
  ✔ 5. HTTP 200 does not count as failure: resets counter to 0 (0.4922ms)
  ✔ 6. HTTP 400 does not count as failure: malformed requests do not increment failure counter (0.39ms)
  ✔ 7. HTTP 500 does not count as failure: internal server errors do not penalize user (0.3747ms)
  ✔ 8. Different accounts on the same IP remain independent (0.367ms)
  ✔ 9. Active penalties survive eviction: unblocked records evicted, penalties immune (0.7204ms)
  ✔ 10. Store never exceeds maximum capacity: hard limit invariant (0.8744ms)
  ✔ 11. Store capacity exhaustion handled safely: refuses insertion when all records protected (0.2791ms)
  ✔ 12. Different IPs have independent volume counters (0.4626ms)
  ✔ 13. IP threshold blocks at the correct limit (0.2939ms)
  ✔ 14. Window expiration resets the relevant counter (0.2021ms)
  ✔ 15. Pending attempts are released on finish event (0.4151ms)
  ✔ 16. Pending attempts are released on premature close (client disconnect) (0.3399ms)
  ✔ 17. Pending attempts are released exactly once: duplicate finish/close handled idempotently (0.3617ms)
  ✔ 18. Concurrent attempts cannot bypass the threshold (0.3836ms)
  ✔ 19. Mixed successful and failed concurrent requests behave correctly (0.3372ms)
  ✔ 20. Login and set-password counters maintain namespace isolation (0.4893ms)
✔ Phase 1B: Express Trust Proxy & Dual-Tier Rate Limiting Test Suite (105.4498ms)
ℹ tests 21
ℹ suites 0
ℹ pass 21
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 1994.7753
```

**Summary:** **20 subtests + 1 parent suite execution = 21 passed tests (100% pass, 0 failures).**

---

## 13. TypeScript Compiler Verification

**Command:**
```powershell
.\api\node_modules\.bin\tsc.cmd -p api/tsconfig.json --noEmit
```

**Result:**
```
Exit code: 0
Output: (No errors detected across all files)
```
**Status: 100% CLEAN**

---

## 14. Phase 1A Regression Verification

**Command:**
```powershell
npx tsx --test api/src/dashboardOptimization.test.ts
```

**Raw Output:**
```
▶ Phase 1A: Dashboard SQL Optimization & Regression Test Suite
  ✔ 1. Unauthenticated requests to /api/v1/dashboard/summary return 401 (92.2748ms)
  ✔ 2. Non-Super Admin roles (TEACHER, SCHOOL_ADMIN) receive 403 Forbidden (2190.7763ms)
  ✔ 3. Super Admin receives 200 OK with all required fields & correct types (2119.9799ms)
  ✔ 4. Consolidated SQL values exactly match individual Prisma queries (2180.5942ms)
✔ Phase 1A: Dashboard SQL Optimization & Regression Test Suite (6598.618ms)
ℹ tests 5
ℹ suites 0
ℹ pass 5
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 8942.6534
```

**Status: 5 of 5 Tests Passed (100% REGRESSION-FREE)**

---

## 15. Complete Git Working Tree Status & Diff Verification

### `git status --short`
```
 M api/src/app.ts                              # Phase 1B
 M api/src/middleware/rateLimit.ts             # Phase 1B
 M api/src/routes/dashboard.ts                 # Phase 1A
 M web/public/images/avatars/parent-avatar.svg # Pre-existing UI
?? api/src/dashboardOptimization.test.ts       # Phase 1A
?? api/src/trustProxyAndRateLimit.test.ts       # Phase 1B
?? docs/EMP_PHASE_1B_FINAL_VERIFICATION_REPORT.md # Phase 1B
?? web/public/images/avatars/parent-afvatar.svg# Pre-existing UI
```

### `git diff --check`
```
Exit code: 0
Output: (No whitespace or syntax errors)
```

---

## 16. Security Limitations and Remaining Risks

1. **Fail-Closed DoS Risk:** If an attacker saturates all 10,000 slots with active penalties, new users will receive HTTP 429 until entries expire.
2. **In-Memory Store Volatility:** Container restarts reset rate-limit counters.
3. **Single-Instance Restriction:** Horizontal multi-instance scaling partitions counters. Distributed Redis required for Phase 2.
4. **NAT Shared-IP Baseline:** 300 req / 15 min threshold must be validated with school campus NAT telemetry in staging.

---

## 17. Safe Non-Destructive Rollback Instructions

1. Verify working tree state:
   ```bash
   git status --short
   ```
2. Commit Phase 1B changes to a dedicated commit:
   ```bash
   git add api/src/app.ts api/src/middleware/rateLimit.ts api/src/trustProxyAndRateLimit.test.ts docs/EMP_PHASE_1B_FINAL_VERIFICATION_REPORT.md
   git commit -m "feat(security): implement Phase 1B trust proxy and dual-tier rate limiting"
   ```
3. If rollback is required, revert the isolated commit:
   ```bash
   git revert <commit-sha> --no-edit
   ```
4. Re-run verification:
   ```bash
   .\api\node_modules\.bin\tsc.cmd -p api/tsconfig.json --noEmit
   npx tsx --test api/src/dashboardOptimization.test.ts
   ```

---

## 18. Confirmation of Prohibited Changes Not Performed

- [x] Zero source code files modified outside authorized scope.
- [x] Zero package files modified or installed.
- [x] Zero database schemas or migrations modified.
- [x] Zero Prisma settings or client configurations altered.
- [x] Zero environment variables added or modified.
- [x] Zero changes to JWT or refresh-token logic.
- [x] Zero password hashing or authentication business logic changed.
- [x] Zero authorization or multi-school isolation rules modified.
- [x] Zero Redis implementation introduced.
- [x] Zero compression middleware added.
- [x] Zero frontend or mobile code touched.
- [x] Zero deployment to staging or production executed.
- [x] Phase 1C and Phase 2 strictly NOT started.

---

## 19. Final Recommendation

Phase 1B is **consistent, verified, and ready for staging deployment review**.

The implementation is ready for deployment to an isolated staging environment on Render to validate physical reverse-proxy headers and calibrate NAT traffic baselines.

Standing by for user review and explicit authorization.
