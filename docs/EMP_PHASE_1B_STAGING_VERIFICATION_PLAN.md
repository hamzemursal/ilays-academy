# EMP Phase 1B Staging Verification Plan
## Express Trust Proxy & Dual-Tier Authentication Rate Limiting

**Project:** Education Management Platform (EMP)  
**Phase:** 1B – Express Trust Proxy & Dual-Tier Authentication Rate Limiting  
**Document Type:** Staging Verification Plan (Operational & Security Testing Specification)  
**Revision:** Final Gate A Sign-Off Corrections  
**Purpose:** Resolve remaining sign-off findings, verify staging test-data provisioning status, correct login reset semantics against active penalties, standardize API endpoint paths, and finalize Gate A documentation readiness.  
**Date:** 2026-11-30  
**Execution Status:** No staging or production tests executed.  
**Mode:** READ-ONLY CODE AUDIT AND DOCUMENTATION ONLY  
**Authorization Notice:** Strictly no deployment, no live testing, no package modification, and no source-code changes.

---

## 1. Executive Summary

This document establishes the finalized, code-audited Staging Verification Plan for **Phase 1B: Express Trust Proxy & Dual-Tier Authentication Rate Limiting**.

Local automated tests prove that Express application logic, memory bounds, and request lifecycles behave according to specification. However, local unit tests **cannot** prove how Render's proprietary cloud ingress reverse proxy rewrites, appends, or strips HTTP headers, or how physical multi-hop cloud routing impacts client IP detection.

This plan specifies safe, non-destructive, and reproducible verification procedures to be executed on an isolated Render staging deployment once formal authorization is granted. It incorporates direct source-code audit findings, corrects previous testing assumptions, documents exact response headers and dynamic `Retry-After` calculations, clarifies the fixed-window rate-limiting algorithm, defines strict staging test-data controls, standardizes all endpoint paths to full `/api/v1/...` routes, establishes a three-gate approval framework, classifies every staging test scenario, and defines strict operational boundaries.

---

## 2. Scope and Authorization Boundaries

### Authorized Scope
- Audit and documentation only.
- Updating `docs/EMP_PHASE_1B_STAGING_VERIFICATION_PLAN.md`.
- Verifying all statements against the actual repository source code.

### Strict Prohibitions
> [!CAUTION]
> Under strict authorization boundaries, the following actions are prohibited:
> - **NO TEST EXECUTION:** No test procedures in this plan may be executed during this phase.
> - **NO SOURCE CODE MODIFICATIONS:** No application code, route handlers, middleware, or test files may be modified.
> - **NO SEED SCRIPT MODIFICATIONS:** No seed scripts may be created, modified, or executed.
> - **NO TEMPORARY ENDPOINTS OR TEST HOOKS:** No temporary IP inspection endpoints or test-only environment variables may be introduced.
> - **NO PACKAGE INSTALLATIONS:** Zero packages may be added, upgraded, or removed.
> - **NO DEPLOYMENT OR SERVICE RESTARTS:** No staging or production services may be deployed, redeployed, or restarted.
> - **NO REDIS INFRASTRUCTURE:** Redis deployment remains deferred to Phase 2.
> - **NO PHASE 1C OR PHASE 2 INITIATION:** All subsequent phases remain locked.

---

## 3. Source-Code Audit Findings

A comprehensive read-only audit of the codebase was conducted to establish verified facts versus unverified staging assumptions:

| Feature / Mechanism | Codebase Location | Implementation Reality (Verified from Source Code) | Staging Verification Status |
| :--- | :--- | :--- | :--- |
| **Rate-Limit Window Algorithm** | `api/src/middleware/rateLimit.ts` lines 248–263, 310–371 | **Fixed Window with Dynamic Penalty Extension:** Evaluates `now >= record.resetAt`. Counters accumulate within a fixed duration `windowMs`. Tier 2 extends `resetAt = now + authWindowMs` upon 10 failures. **No sliding-window weighting or logs.** | **VERIFIED IN SOURCE:** Fixed window with window-reset semantics. |
| **Trust Proxy Configuration** | `api/src/app.ts` line 37 | `app.set("trust proxy", 1)` is explicitly configured immediately after `const app = express()`. | **UNVERIFIED IN CLOUD:** Local tests prove Express logic; Render proxy ingress behavior must be measured on staging. |
| **Tier 1 IP Volume Limiter Placement** | `api/src/app.ts` lines 59–67 | Mounted on `/api/v1/auth/login` and `/api/v1/auth/set-password` **before** `express.json({ limit: "1mb" })`. | **VERIFIED IN SOURCE:** Blocks volumetric request floods before JSON parsing occurs. |
| **Tier 1 IP Volume Threshold** | `api/src/app.ts` lines 62–65 | Configured as `windowMs = 15 * 60 * 1000` (15 min) and `max = 300` requests. | **PROVISIONAL:** Staging telemetry required to assess shared NAT/campus network false-positive rates. |
| **Tier 2 Account Limiter Placement** | `api/src/app.ts` lines 75–89 | Mounted on `/api/v1/auth/login` and `/api/v1/auth/set-password` **after** `express.json()` and `cookieParser()`. | **VERIFIED IN SOURCE:** Safely accesses parsed `req.body.email`. |
| **Tier 2 Lockout Threshold** | `api/src/app.ts` lines 79–86 | Configured as `authWindowMs = 15 * 60 * 1000` (15 min) and `authMax = 10` failed attempts. | **VERIFIED IN TESTS:** Automated Test 4 confirms attempts 1–10 admitted, 11th blocked with 429. |
| **Retry-After Header Calculation** | `api/src/middleware/rateLimit.ts` lines 257, 327 | Calculated as `Math.ceil((record.resetAt - now) / 1000)`. Reports **dynamic remaining time** until reset. **Not a constant 900 seconds.** | **VERIFIED IN SOURCE:** Value is dynamic ($1 \le \text{Retry-After} \le 900$). |
| **Set-Password Failure Behavior** | `api/src/routes/auth.ts` lines 60–86 | Schema requires `{ token, password }`. Route throws HTTP 400 for invalid/expired tokens. **Never throws HTTP 401.** | **VERIFIED IN SOURCE:** Tier 2 failure counting is inactive on `/api/v1/auth/set-password` because it only increments on HTTP 401. |
| **Pending Concurrency Tracking** | `api/src/middleware/rateLimit.ts` lines 340–378 | Tracks in-flight `pending`. Decremented via guarded `handleCleanup` on `res.once("finish")` and `res.once("close")`. | **VERIFIED IN TESTS:** Automated Tests 15, 16, 17, and 18 confirm idempotent one-time cleanup and flood gating. |
| **Store Hard Capacity & Saturation** | `api/src/middleware/rateLimit.ts` lines 111–133 | Store capped at `MAX_STORE_SIZE = 10000`. Returns `false` when saturated with protected records. Middleware fails closed with HTTP 429. | **VERIFIED IN TESTS:** Automated Tests 10 & 11 prove size $\le \text{maxCap}$ and insertion refusal. |
| **Automatic Memory Cleanup** | `api/src/middleware/rateLimit.ts` lines 233, 294 | `setInterval(() => store.pruneExpired(), 60000).unref()` runs every 60s to prune expired records. | **VERIFIED IN SOURCE:** Background interval removes expired records whose `pending === 0`. |
| **Health Check Endpoint** | `api/src/app.ts` lines 71–73 | `app.get("/api/v1/health", (_req, res) => res.json({ ok: true }))`. | **VERIFIED IN SOURCE:** Exists, returns `{ ok: true }`, but does **not** output client IP. |
| **Existing Observability / IP Logging** | `api/src/app.ts` | No HTTP request logging middleware exists. `req.ip` is not logged. | **AUDIT FACT:** Direct IP inspection requires additional observability. |
| **Staging Seed Script Existence** | Repository root & `api/` | Inspected `api/prisma/seed.ts` and `api/src/scripts/`. Only generic demo data exists (`DemoAdmin#2026`). **No dedicated staging test-data seed script exists.** | **AUDIT FACT:** Staging test-data provisioning is not implemented; marked as Gate B prerequisite. |

---

## 4. Render Proxy Verification & Ingress Topology

### A. Clarification of the Render Proxy Chain
To avoid unsubstantiated architectural assumptions, the following concepts must be strictly distinguished:
1. **Express Configuration:** `app.set("trust proxy", 1)` configures Express to trust exactly **one** upstream proxy hop. Express inspects `X-Forwarded-For` and selects the IP address immediately preceding the connecting socket peer.
2. **Actual Deployed Ingress Topology:** The physical request path in Render's production network is not documented in application code and must be measured empirically. It could consist of a single cloud reverse proxy, a multi-tier ingress routing layer, or an intermediate proxy tier.
3. **External CDN or Edge Proxies:** If clients connect through an external CDN or edge service (e.g., Cloudflare or Vercel edge), additional proxy hops may exist upstream of Render. Without direct staging telemetry, we do not assume an external edge proxy is in the API path.
4. **Actual Client IP Selected by Express:** Express resolves `req.ip` based on its 1-hop rule. If there is exactly 1 upstream proxy (Render ingress), `req.ip` correctly resolves to the external client. If there are multiple unconfigured proxy hops upstream, `req.ip` could resolve to an intermediate proxy IP.
5. **Staging Verification Goal:** Staging testing must establish whether trusting **one hop (`trust proxy = 1`)** is correct for the actual deployed topology. Under no circumstances should the proxy configuration be changed without empirical evidence.

### B. Corrected Anti-Spoofing Staging Test (Single Forged Leftmost Header)
> [!IMPORTANT]
> **Anti-Spoofing Test Specification:** The test client must send **only** a single forged leftmost IP in the injected header. It must **NOT** manually include the real client IP.
>
> Example header:
> `X-Forwarded-For: 203.0.113.195`

#### Staging Procedure:
1. The test operator connects from an independently known external test IP address ($IP_{client}$).
2. The operator sends a curl request injecting **only** the single forged leftmost IP:
   ```bash
   curl -i -H "X-Forwarded-For: 203.0.113.195" https://[STAGING_DOMAIN_REQUIRED]/api/v1/health
   ```
3. **What Render Ingress Actually Does (To Be Measured, Not Assumed):**
   - *Behavior 1 (Standard Append):* Render appends the connecting client IP: `X-Forwarded-For: 203.0.113.195, <IP_client>`. Under `trust proxy = 1`, Express evaluates right-to-left, trusts Render (1 hop), and selects `<IP_client>`. The injected `203.0.113.195` is safely discarded.
   - *Behavior 2 (Strict Overwrite):* Render strips the incoming header and replaces it entirely: `X-Forwarded-For: <IP_client>`. Express resolves `req.ip = <IP_client>`.
   - *Behavior 3 (Pass-Through - VULNERABLE):* Render passes the header untouched without appending the client IP. Express would evaluate `req.ip = 203.0.113.195`.
4. **Evidence Demonstrating Spoofing Resistance:**
   - Express resolves `req.ip` as $IP_{client}$ and **NEVER** `203.0.113.195`.
   - A rate-limit counter incremented while sending `X-Forwarded-For: 203.0.113.195` must attribute to the $IP_{client}$ bucket and not `203.0.113.195`.

### C. Safe Client IP Verification & Observability Limitation
The final plan distinguishes three separate concepts:
1. **Safe Endpoint to Call:** `/api/v1/health` is safe and idempotent, returning `{ ok: true }`.
2. **Method for Observing Resolved IP:** Currently, **no endpoint or logging middleware outputs `req.ip`**.
3. **Method for Proving Limiter Key:** While a 429 response proves a rate limit triggered, **a 429 response alone does NOT prove that Express resolved the correct client IP** (it could have keyed on a single shared proxy IP or `"global"` fallback if trust proxy failed).
- **Classification:** Because no safe observation mechanism currently exists in the codebase without code modification, direct client IP inspection is classified as:
  **`BLOCKED – ADDITIONAL OBSERVABILITY REQUIRED`**.
- **Evidence Needed After Separate Approval:** To verify Render proxy behavior on staging, an authorized operational logging mechanism (e.g., structured logging of masked client IP `SHA256(ip + salt).slice(0, 8)` in staging container stdout) must be approved and provisioned.

---

## 5. Response Header and Health Endpoint Verification

### A. Rate Limiter Response Headers (Codebase Inspection)
Inspection of `api/src/middleware/rateLimit.ts` establishes the exact headers emitted:

| Header Name | Emitted on Allowed Request? | Emitted on Rate-Limit Block? | Source Code Location | Exact Emitted Value |
| :--- | :--- | :--- | :--- | :--- |
| `Retry-After` | **No** | **Yes** | Lines 251, 257, 314, 327, 345 | Positive integer representing dynamic remaining seconds until reset (`Math.ceil((resetAt - now) / 1000)`). **Dynamic: $1 \le \text{Retry-After} \le 900$.** |
| `X-RateLimit-Limit` | **Yes** | **Yes** | Lines 258, 265, 328, 346, 380 | Configured maximum (`300` for Tier 1; `10` for Tier 2). |
| `X-RateLimit-Remaining` | **Yes** | **Yes** (set to `0`) | Lines 259, 266, 329, 347, 381 | Remaining permitted attempts before lockout. Set to `0` when blocked. |

#### Dynamic `Retry-After` Behavior:
- In `api/src/middleware/rateLimit.ts`, `retryAfterSec` is computed as `Math.ceil((record.resetAt - now) / 1000)`.
- If an IP sends 300 requests over 2 minutes and is blocked at $T + 120\text{s}$, the emitted `Retry-After` header will be $900 - 120 = 780\text{ seconds}$, **not 900 seconds**.
- The `Retry-After` header decreases linearly until the fixed window expires and resets.

#### Header Overwriting in Dual-Tier Pipeline:
- In `api/src/app.ts`, `authIpLimiter` (Tier 1) executes before `express.json()`, and `loginAccountLimiter` (Tier 2) executes after `express.json()`.
- On an allowed request to `/api/v1/auth/login`:
  1. Tier 1 sets `X-RateLimit-Limit: 300` and `X-RateLimit-Remaining: 299`.
  2. Tier 2 then executes and sets `X-RateLimit-Limit: 10` and `X-RateLimit-Remaining: 10`.
  3. **Verified Reality:** Because Tier 2 executes last, its headers **overwrite** Tier 1's headers on HTTP 200 responses. The client receives `X-RateLimit-Limit: 10`.
  4. If Tier 1 blocks (at 300 requests), it aborts execution before Tier 2 runs; the client receives `X-RateLimit-Limit: 300` and `X-RateLimit-Remaining: 0`.

### B. HTTP 429 Response Payload Structure
Inspection of `api/src/middleware/error.ts` (lines 14–17) reveals the exact error formatting:
```typescript
if (error instanceof HttpError) {
  res.status(error.status).json({ message: error.message });
  return;
}
```
**Verified JSON Body:**
- For Tier 1 IP volume block:
  ```json
  { "message": "Too many requests from this IP address. Please try again later." }
  ```
- For Tier 2 account lockout:
  ```json
  { "message": "Too many failed login attempts for this account from your IP. Please try again in 15 minutes." }
  ```
- For concurrency gating / store saturation:
  ```json
  { "message": "Too many authentication attempts in progress. Please try again later." }
  ```
*(Note: There is no `"status": 429` field inside the JSON payload; the HTTP status code is set exclusively in the HTTP response status line).*

### C. Health Endpoint Verification (`/api/v1/health`)
- **Route Registration:** Confirmed in `api/src/app.ts` lines 71–73:
  ```typescript
  app.get("/api/v1/health", (_req, res) => {
    res.json({ ok: true });
  });
  ```
- **Middleware Flow:** `/api/v1/health` passes through `cors()`, `express.json()`, and `cookieParser()`. It does **not** pass through `authIpLimiter` or `loginAccountLimiter` (which are mounted specifically on `/api/v1/auth/login` and `/api/v1/auth/set-password`).
- **Response:** HTTP 200 OK with body `{"ok":true}`.
- **Client IP Observation Limitation:** `/api/v1/health` does **not** return `req.ip` in the response body. Therefore, observing `req.ip` requires either checking server application logs or observing which client IP counter increments when querying an authenticated route.

---

## 6. Tier 1 IP Limiter Verification (Volumetric Flood Protection)

### Configuration and Rules
- Target: `/api/v1/auth/login` and `/api/v1/auth/set-password`.
- Algorithm: **Fixed Window** (`windowMs = 15 * 60 * 1000`, 15 minutes).
- Threshold: `300` requests per fixed window.
- Counter Key: `ip:vol:${clientIp}`.
- Storage: Dedicated `BoundedRateLimitStore` instance.

### Staging Verification Procedure:
1. **Preconditions:** Staging deployment operational; single testing client IP ($IP_{test}$).
2. **Execution:** Send 300 rapid HTTP POST requests to `/api/v1/auth/login` with an invalid payload within 2 minutes. Send request 301.
3. **Expected Behavior:**
   - Requests 1 to 300: HTTP 400 (Bad Request).
   - Request 301: **HTTP 429 Too Many Requests**.
   - Headers on 301:
     - `Retry-After`: Dynamic integer $\le 900$ (e.g. $\sim 780$ if executed in 2 minutes), matching $\lceil (\text{resetAt} - \text{now}) / 1000 \rceil$.
     - `X-RateLimit-Limit`: `300`.
     - `X-RateLimit-Remaining`: `0`.
   - Body: `{"message":"Too many requests from this IP address. Please try again later."}`.
4. **Window Expiration Check:** After the dynamic `Retry-After` duration elapses, send request 302. Confirm HTTP 400 is returned, proving automatic fixed-window counter reset.
5. **IP Independence Check:** While $IP_{test}$ is blocked, send 1 request from a second IP ($IP_{test2}$). Confirm request is admitted.

---

## 7. Login Tier 2 Verification (Failed Password Lockout)

### Configuration and Rules
- Target: `/api/v1/auth/login`.
- Algorithm: **Fixed Window with Dynamic Penalty Extension** (`authWindowMs = 15 * 60 * 1000`, 15 minutes).
- Threshold: `10` failed attempts.
- Counter Key: `auth:fail:login:${clientIp}:${emailHash}`.
- Hash Algorithm: Truncated 16-hex SHA-256 of lowercase trimmed email (`sanitizeAndHashEmail`).

### Status-Code-Based Counter Updates & Middleware Execution Order:
- **HTTP 401 (Authentication Failure):** Increments counter by $+1$. If count reaches 10, penalty lock is set: `current.resetAt = Date.now() + authWindowMs` (locking the account/IP pair for a full 15 minutes from the 10th failure).
- **HTTP 200 (Authentication Success):** Resets counter to `0`.
- **HTTP 400 (Malformed Request / Validation Error):** Does **not** increment counter.
- **HTTP 500 (Internal Server Error):** Does **not** increment counter.
- **Concurrency Check:** If `count + pending >= 10`, incoming in-flight attempts receive HTTP 429 immediately.

> [!CRITICAL]
> **Fundamental Execution Order Distinction on Active Penalties:**
> 1. **Before Lockout Threshold ($count < 10$):** Requests pass through Tier 2 middleware and reach the login route handler in `api/src/routes/auth.ts`. If the user submits correct credentials, the route handler returns HTTP 200. On response completion (`res.on("finish")`), the accumulated failure counter is reset from $N$ back to $0$.
> 2. **During Active Lockout Penalty ($count \ge 10$ and $now < resetAt$):** Tier 2 middleware executes **pre-controller** and evaluates `isPenalized`. Because the penalty is active, the middleware immediately rejects the request with **HTTP 429 Too Many Requests**. The request **never reaches the login controller**.
> 3. **Impossibility of Penalty Bypass via Valid Login:** A user or attacker submitting valid credentials **CANNOT bypass an active lockout penalty**. Once locked, all requests for that account/IP pair are blocked at the middleware layer until the 15-minute window expires naturally.

### Staging Verification Procedure & Test-Data Controls:
> [!IMPORTANT]
> **Staging Test-Data Controls & Repository Audit Finding:**
> - **Audit Fact:** A dedicated staging test-data seed script does **not** currently exist in the repository (the only existing seed script, `api/prisma/seed.ts`, provisions generic demo entities and does not generate rate-limiting test users or staging invitation tokens).
> - **Gate B Prerequisite:** Staging test-data provisioning has **not yet been implemented or verified** in the repository. Safe provisioning of disposable staging test accounts is classified as a **Gate B prerequisite** requiring a separately approved operational procedure before staging test execution.
> - **Strict Prohibitions:**
>   - **NEVER** use real student, parent, teacher, or staff accounts.
>   - **NEVER** use production credentials or invitation tokens.
>   - **NEVER** perform destructive database cleanups or record deletions without separate authorization.
> - **Test Account Requirements:** Testing MUST use disposable staging-only accounts (e.g. `test-staging-user-a@staging.local`).

1. **Sequential 10-Attempt Lockout:** Send 10 consecutive requests for staging test account with an incorrect password to `/api/v1/auth/login`.
   - Requests 1 to 10: HTTP 401 Unauthorized (`{"message":"Incorrect email or password."}`).
   - Request 11: **HTTP 429 Too Many Requests** (`{"message":"Too many failed login attempts for this account from your IP. Please try again in 15 minutes."}`).
   - `Retry-After` Header on 11: Reports dynamic remaining seconds until reset ($\le 900$).
2. **Success Reset Verification (Before Lockout):** Send 5 failed attempts ($count = 5 < 10$). Send 1 valid login request with staging test credentials to `/api/v1/auth/login`. Because $count < 10$, the request reaches the controller and returns HTTP 200. The counter resets from 5 back to 0. Send 9 subsequent failed attempts; all 9 are admitted without lockout, proving count was reset to 0.
3. **Cross-Account Shared-IP Isolation:** Lock Staging User A on Test IP with 10 failures. Immediately attempt login for Staging User B from the same Test IP using `/api/v1/auth/login`. Confirm User B is admitted, proving locks are isolated per account hash.

---

## 8. Set-Password Verification (Token-Based Route Analysis)

### Codebase Route Verification (`api/src/routes/auth.ts` lines 60–86):
```typescript
const setPasswordSchema = z.object({
  token: z.string().min(20),
  password: z.string().min(8),
});
```
- **No Email Input:** The schema accepts only `token` and `password`. `req.body.email` is `undefined`.
- **Key Generated:** `sanitizeAndHashEmail(undefined)` returns `"invalid"`. The key is `auth:fail:set-password:${clientIp}:invalid`.
- **Response Contract:**
  - Token valid + password valid $\to$ **HTTP 200 OK**.
  - Token invalid, expired, or already used $\to$ `throw new HttpError(400, "This link is no longer valid.")`.
  - Token short (<20) or password short (<8) $\to$ `throw new HttpError(400, "A valid link and a password of at least 8 characters are required.")`.
  - **The route NEVER throws HTTP 401.**

### Critical Clarification on Set-Password Abuse Protection:
> [!IMPORTANT]
> **No Sequential 10-Attempt Lockout for Invalid Tokens:** Because `/api/v1/auth/set-password` returns HTTP 400 on failure, and Tier 2 only increments counters on HTTP 401, **invalid token attempts do not increment Tier 2 failure counters**. An attacker submitting 20 invalid tokens will receive 20 HTTP 400 responses without triggering a Tier 2 lockout.
> 
> **Why the Endpoint is Secure Despite This:**
> 1. **Token Entropy:** In `api/src/lib/tokens.ts` (lines 20–24), invite tokens are generated via `randomBytes(32).toString("base64url")`. This provides **256 bits of cryptographic entropy**. The search space ($2^{256} \approx 1.15 \times 10^{77}$) is computationally infeasible to brute-force.
> 2. **Tier 1 IP Volume Gating:** If an attacker attempts to flood token guesses, the **Tier 1 IP Volume Limiter** caps total requests at 300 per 15 minutes per IP.
> 3. **Concurrency Gating:** If an attacker sends $>10$ simultaneous requests in flight, Tier 2 blocks excess concurrent attempts with HTTP 429.
> 4. **Namespace Isolation:** Because `/api/v1/auth/set-password` uses `endpointName: "set-password"`, attempts with invalid tokens cannot collide with or lock out `/api/v1/auth/login`.

### Staging Test-Data Controls for Set-Password:
- **Audit Fact:** Dedicated staging invitation tokens are not currently provisioned in the repository.
- Generating disposable staging tokens is classified as a **Gate B prerequisite**.
- **NEVER** use real user invitation links or production tokens.
- Staging tokens must be re-provisionable via a documented, non-destructive staging procedure without manual production intervention.

---

## 9. In-Memory Store Verification & Saturation Behavior

### A. Store Architecture and API (`BoundedRateLimitStore`)
- **Configurability:** `constructor(maxCapacity = MAX_STORE_SIZE)` accepts a capacity parameter, but in `rateLimit.ts` lines 231 and 291, `const store = new BoundedRateLimitStore()` is called **without arguments**, hardcoding capacity to `MAX_STORE_SIZE = 10000`.
- **No Test-Specific Environment Hook:** There is **no environment variable** (e.g. `RATE_LIMIT_CAPACITY`) in the application code.
- **Eviction Mechanics:**
  1. *Pass 1 (Expiration):* `pruneExpired()` removes records where `now >= resetAt && pending === 0`.
  2. *Pass 2 (LRU Eviction):* If size $\ge$ maxCapacity, sorts unblocked records (`count < maxLimit && pending === 0`) by `lastAccessedAt` ascending and deletes needed slots.
  3. *Protected Records:* Records with active penalties (`count >= maxLimit && now < resetAt`) or in-flight attempts (`pending > 0`) are **immune to eviction**.
  4. *Saturation Policy:* If all entries are protected, `evict()` deletes 0 entries. `set()` detects `store.size >= maxCapacity` and **refuses insertion** (`returns false`).
- **Middleware Handling:** When `set()` returns `false`, both Tier 1 and Tier 2 respond with **HTTP 429 Too Many Requests** (`fail-closed`).

### B. Memory Safety Wording & Limitations
> [!WARNING]
> **Correction on Memory Safety Claims:** Bounded store capacity ensures that the JavaScript `Map` holding rate-limit records cannot exceed 10,000 entries.
> 
> **This does NOT prove that the entire Node.js process cannot experience heap exhaustion or an Out-Of-Memory (OOM) crash.**
> Other memory consumers—such as large Prisma database query result buffers, file uploads, concurrent V8 heap allocations, and active socket buffers—operate outside this store. Memory safety claims must strictly apply only to this specific cache store.

### C. Staging Testability Limitations for Saturation & Eviction
- **Active Penalty Eviction Immunity (Test S-16):** Live staging cannot safely prove eviction immunity by generating unblocked requests, because eviction is **only triggered when the store reaches 10,000 records**. Generating 10,000 entries on staging to trigger LRU eviction is unsafe and risks overwhelming test services. Automated unit test Test 9 (`BoundedRateLimitStore(20)`) conclusively proves this invariant. S-16 is classified as **`B – Unit-Test Evidence Acceptable`**.
- **Complete Saturation Test (Test S-17):** Testing the fail-closed policy at 10,000 records on live staging requires locking 10,000 distinct IP/account failure keys, which cannot be executed safely without a dedicated testability harness. S-17 is classified as **`D – Separate Testability Review Required`**.

---

## 10. Shared-Network Risk Assessment

### A. Campus NAT and Multi-User Egress
In educational institutions (schools, universities) and shared corporate offices:
- Hundreds or thousands of students and teachers browse through a single public IPv4 NAT gateway.
- During peak arrival hours (e.g., 8:00 AM – 8:30 AM), simultaneous logins from the same public IP could exceed 300 requests in 15 minutes.
- **Risk:** Legitimate users at a large school campus could trigger a Tier 1 IP volume block (HTTP 429), locking out the entire school.

### B. Telemetry Collection Plan (Zero PII Exposure)
To calibrate the provisional 300-request threshold before production cutover, staging telemetry must collect:
1. Hourly peak request distribution per egress IP.
2. Ratio of unique accounts authenticated per IP within a 15-minute fixed window.
3. Frequency of Tier 1 429 responses under simulated school-wide login loads.
4. Privacy: IP addresses must be truncated/salted in metrics (`SHA256(ip + salt).slice(0, 8)`).

---

## 11. Single-Instance and Multi-Instance Limitations

### Process-Local Volatility
- Counter records reside in local Node.js process memory.
- **Process Restarts:** Any deployment, container restart, or crash clears all in-memory counters. Blocked attackers are instantly unblocked upon restart.

### Horizontal Scaling Multi-Instance Consequence
- If Render runs multiple instances ($N > 1$) behind round-robin load balancing:
  - Requests from the same IP/account are distributed across instances.
  - An attacker could attempt up to $10 \times N$ failed logins before being locked out on any single instance.
  - A user locked out on Instance 1 may still connect successfully on Instance 2 until routed back to Instance 1.
- **Architectural Prerequisite:** Process-local rate limiting is strictly a **Phase 1 single-instance stabilization control**. Before horizontal scaling or 50,000-user production load, rate limiting must transition to an external Redis store using atomic Lua scripts (Phase 2).

---

## 12. Corrected Staging Test Matrix

Every test scenario is classified according to the five required review categories:
- **A – Required for Gate C:** Must have real staging evidence before production consideration.
- **B – Unit-Test Evidence Acceptable:** Existing automated unit tests satisfy this requirement, subject to evidence review.
- **C – Additional Observability Required:** Cannot be verified with current instrumentation without code modification.
- **D – Separate Testability Review Required:** Unsafe or impossible to execute safely without a future approved change.
- **E – Conditional Operational Test:** Requires a specific operational condition and separate approval.

| ID | Test Area | Scenario | Preconditions & Test-Data Controls | Safe Execution Procedure | Expected Result | Evidence Required | Risk | Staging Classification |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **S-01** | Proxy | Standard client IP resolution | Staging API running; known test client IP | Send curl request to `/api/v1/health` from known test IP. | HTTP 200 OK | Staging server log showing masked client IP | Low | **C – Additional Observability Required** (and Required for Gate C once observability exists) |
| **S-02** | Proxy | Forged single leftmost IP | Staging API running; single forged header | Send curl with `X-Forwarded-For: 203.0.113.195` (do not include client IP). | HTTP 200 OK | Server log confirms `req.ip` is test-client IP and NOT `203.0.113.195` | Low | **C – Additional Observability Required** (and Required for Gate C once observability exists) |
| **S-03** | Tier 1 | IP volume threshold (300 req) | Clean test IP | Send 300 rapid invalid POSTs to `/api/v1/auth/login` within 2m. Send 301st request. | 1–300: 400<br>301: **429** | Headers: `Retry-After: dynamic (<=900)`, `Limit: 300`, `Remaining: 0`. Body: `{"message":"Too many..."}` | Med | **A – Required for Gate C** |
| **S-04** | Tier 1 | IP volume counter recovery | Blocked under S-03 | Wait for dynamic `Retry-After` seconds. Send request 302 to `/api/v1/auth/login`. | HTTP 400 (not 429) | Counter reset; `Remaining: 299` | Low | **A – Required for Gate C** |
| **S-05** | Tier 1 | Independent IP isolation | IP 1 blocked under S-03 | Send 1 request from IP 2 to `/api/v1/auth/login`. | HTTP 400 | IP 2 admitted with `Remaining: 299` | Low | **A – Required for Gate C** |
| **S-06** | Tier 2 | 10 failed login attempts | Disposable staging test account: `test-user-a@staging.local` | Send 10 POSTs with wrong password to `/api/v1/auth/login`. Send 11th request. | 1–10: 401<br>11: **429** | 11th response returns HTTP 429, `Limit: 10`, `Remaining: 0`, `Retry-After: dynamic (<=900)` | Low | **A – Required for Gate C** |
| **S-07** | Tier 2 | Login success resets counter (before lockout) | Staging account `test-user-a@staging.local` with known valid staging password | 5 failed attempts ($count = 5$), then 1 valid login with staging credentials to `/api/v1/auth/login`. | HTTP 200 OK | Counter resets to 0. Subsequent 9 failed attempts admitted without lockout | Low | **A – Required for Gate C** |
| **S-08** | Tier 2 | Malformed request handling | Staging account | Send 5 POSTs with invalid JSON / non-email strings to `/api/v1/auth/login`. | HTTP 400 Bad Request | Tier 2 count remains 0; no 429 lockout triggered | Low | **A – Required for Gate C** |
| **S-09** | Tier 2 | Internal server error handling | No safe 500 endpoint exists | Requires uncaught DB error; unsafe to force DB crash on staging. | N/A | Automated unit test Test 7 verifies 500 does not increment counter | High | **D – Separate Testability Review Required** (Covered by Unit Test 7) |
| **S-10** | Tier 2 | Shared-IP account independence | Shared test IP; disposable staging accounts `user-a` and `user-b` | Lock User A with 10 failures on `/api/v1/auth/login`. Attempt login for User B with valid staging password on `/api/v1/auth/login`. | User A: 429<br>User B: 200 | User A blocked; User B authenticates cleanly | Low | **A – Required for Gate C** |
| **S-11** | Concurrency| In-flight simultaneous requests | Clean staging account & IP | Dispatch 15 asynchronous POST requests concurrently to `/api/v1/auth/login`. | 10: 401<br>5: **429** | In-flight concurrency gating rejects requests $>10$ | Med | **A – Required for Gate C** |
| **S-12** | Lifecycle | Premature client disconnect | In-flight request to `/api/v1/auth/login` | Abort curl connection before response headers complete. | Socket close | Pending counter is internal; verified by unit test Test 16 | Med | **B – Unit-Test Evidence Acceptable** (and **C** for live inspection) |
| **S-13** | Set-Password| Valid invitation token | Dedicated staging invitation token provisioned for staging | POST valid staging token + password $\ge 8$ chars to `/api/v1/auth/set-password`. | HTTP 200 OK | Token marked used; staging user status set to `ACTIVE` | Low | **A – Required for Gate C** |
| **S-14** | Set-Password| Invalid token sequential test | Clean IP; random token string | POST invalid token 25 times consecutively to `/api/v1/auth/set-password`. | HTTP 400 Bad Request | Returns 400 on all 25 requests; no 429 lockout | Low | **A – Required for Gate C** |
| **S-15** | Set-Password| Namespace isolation check | Clean IP; staging accounts | Lock User A on `/api/v1/auth/login`. Send valid staging token to `/api/v1/auth/set-password`. | Login: 429<br>Set-Pass: 200 | Namespace separation prevents cross-route lockout | Low | **A – Required for Gate C** |
| **S-16** | Store | Active penalty cache flood | 1 locked account | Unsafe to flood 10,000 keys to trigger LRU eviction on staging. | Locked account: **429** | Verified conclusively by automated unit test Test 9 | High | **B – Unit-Test Evidence Acceptable** (Live staging not recommended without review) |
| **S-17** | Store | Store saturation test (10,000) | Isolated staging | Generating 10,000 locked penalty keys on staging is unsafe. | New key: **429** | Verified conclusively by automated unit test Tests 10 & 11 | High | **D – Separate Testability Review Required** (Covered by Unit Tests 10 & 11) |
| **S-18** | Architecture| Process restart counter loss | 1 locked staging account | Restart staging container after separate operational approval. | Account: 401 (admitted) | Restart clears in-memory state; lock is lost | High | **E – Conditional Operational Test** (Requires explicit operational approval) |

---

## 13. Stop Conditions and Operational Boundaries

### A. Distinct Operational Concepts
To prevent conflating routine testing with emergency response, operational actions are partitioned into four strict categories:
1. **Test Halt:** Immediately stop test scripts or curl loops upon detecting any unexpected behavior (e.g., unexpected 500 errors or collateral 429s).
2. **Rate-Limit Recovery:** Allow the configured 15-minute fixed window and background cleanup interval (`pruneExpired()`) to expire and clear rate-limit records naturally.
3. **Service Recovery:** Follow established operational incident response procedures if the application runtime becomes unresponsive.
4. **Process Restart:**
   - **Crucial Clarification:** Restarting a Node.js process wipes its in-memory counters, clearing active penalties and removing protection against currently blocked malicious clients.
   - Restarting may also terminate in-flight sessions of legitimate users.
   - **A process restart must NEVER be performed merely to reset test counters.**
   - Restarts require explicit operational justification and separate authorization.

### B. Safe Rollback Boundaries (Non-Destructive)
> [!IMPORTANT]
> Never execute destructive commands like `git checkout HEAD -- .` which destroy uncommitted repository work.

If Phase 1B must be rolled back:
1. **Prerequisite:** Confirm that an isolated, dedicated Phase 1B commit exists in the Git history. (Phase 1B changes currently exist in the working tree and have not yet been committed).
2. **Procedure (To Be Executed Only Under Authorization):**
   ```bash
   git revert <phase-1b-commit-sha> --no-edit
   ```
3. **Verification:** Re-run TypeScript compilation and regression tests.
4. **Boundary:** No Git mutation or rollback commands may be executed during this audit task.

---

## 14. Three-Gate Approval Framework

Approval is partitioned into three distinct gates. **Passing Gate A does not authorize Gate B, and passing Gate B does not authorize Gate C:**

```
┌─────────────────────────────────┐      ┌─────────────────────────────────┐      ┌─────────────────────────────────┐
│  Gate A: Documentation Ready    │ ───► │  Gate B: Staging Authorization  │ ───► │  Gate C: Production Ready       │
│  - Code audit reconciled        │      │  - Staging domain confirmed     │      │  - Applicable Gate C tests pass │
│  - Accurate header/status rules │      │  - Test-data provisioning ready │      │  - Proxy anti-spoofing proven   │
│  - Safe test matrix established │      │  - Explicit PO approval         │      │  - Untestable cases reviewed    │
└─────────────────────────────────┘      └─────────────────────────────────┘      └─────────────────────────────────┘
```

### Gate A – Documentation Readiness (CURRENT STATUS: READY FOR APPROVAL)
- [x] All technical statements reconciled against source code.
- [x] Staging test-data provisioning status verified as not yet implemented; marked as Gate B prerequisite.
- [x] Execution order distinction on active penalties vs success reset documented.
- [x] All endpoint references standardized to full `/api/v1/...` paths.
- [x] Fixed-window algorithm with dynamic penalty extension accurately documented.
- [x] Dynamic `Retry-After` calculation verified and accurately documented.
- [x] Unknown cloud behavior and unobservable IP states explicitly identified.
- [x] No invented endpoints, response fields, or test hooks.
- [x] Safe test matrix with realistic classifications established.
- [x] Operational boundaries (Test Halt vs Restart vs Revert) clearly defined.

### Gate B – Staging Execution Authorization (PREREQUISITE FOR TESTING)
- [ ] Confirmed isolated Render staging domain provided (`[STAGING DOMAIN REQUIRED]`).
- [ ] Observability mechanism approved for safe client IP inspection.
- [ ] Approved staging test-data provisioning procedure established (dedicated disposable accounts and tokens).
- [ ] Controlled test-client IP arrangements established.
- [ ] Explicit written authorization from project owner to execute staging tests.

### Gate C – Production Consideration (PREREQUISITE FOR MERGE/DEPLOY)
- [ ] All applicable Gate C tests (S-03 through S-08, S-10, S-11, S-13 through S-15) completed with recorded evidence.
- [ ] Render proxy behavior verified and anti-spoofing proven (S-01, S-02).
- [ ] Tests classified as B, D, or E (S-09, S-12, S-16, S-17, S-18) explicitly reviewed and accepted based on unit-test proof.
- [ ] Shared-network false-positive risk assessed via telemetry.
- [ ] Single-instance limitations acknowledged and accepted.
- [ ] Separate production-readiness review approved.

---

## 15. Evidence Collection Checklist

Before requesting Gate C approval, the execution team must archive:
- [ ] **Artifact 1 (Proxy Log):** Server log demonstrating `req.ip` matches client IP and ignores injected `X-Forwarded-For: 203.0.113.195`.
- [ ] **Artifact 2 (Tier 1 Enforce):** Output trace of 301 requests demonstrating HTTP 429 on request 301 with dynamic `Retry-After`.
- [ ] **Artifact 3 (Tier 2 Lockout):** Curl output of 11 sequential login attempts demonstrating HTTP 429 on attempt 11.
- [ ] **Artifact 4 (Success Reset):** Log trace demonstrating counter reset to 0 upon HTTP 200 before reaching lockout threshold.
- [ ] **Artifact 5 (Set-Password Status):** Trace of 25 invalid token attempts returning HTTP 400 without triggering HTTP 429.
- [ ] **Artifact 6 (Concurrency Trace):** Timestamped parallel request log demonstrating in-flight request gating at 10 concurrent connections.
- [ ] **Artifact 7 (Namespace Separation):** Proof that locked `/api/v1/auth/login` account does not block valid `/api/v1/auth/set-password` request.
- [ ] **Artifact 8 (NAT Telemetry Snapshot):** Telemetry report assessing peak requests per school IP.

---

## 16. Outstanding Risks and Missing Information

1. **Missing Staging Infrastructure:** No staging domain, staging deployment credentials, or test accounts exist in the repository (`[STAGING DOMAIN REQUIRED]`).
2. **Missing Staging Seed Provisioning:** No dedicated staging seed script exists in the repository. Safe provisioning of disposable staging test users and tokens must be defined in Gate B.
3. **Client IP Observability Gap:** Current application code does not output `req.ip`. Staging verification of proxy resolution requires an approved observability solution.
4. **Store Testability Limitation:** Live saturation (10,000 records) cannot be performed safely on staging without an implementation change. Hard capacity bounds are verified via unit tests (Tests 10 & 11).
5. **Fail-Closed DoS Risk:** Under extreme cache saturation (10,000 locked penalties), new legitimate users will receive HTTP 429.
6. **Multi-Instance Counter Fragmentation:** In-memory rate limiting does not synchronize across multiple containers. Redis is required before horizontal scaling in Phase 2.

---

## 17. Final Recommendation

1. **Gate A Recommendation:** The Staging Verification Plan is **fully reconciled with source code, mathematically bounded, and formally recommended for Gate A sign-off**.
2. **Do Not Execute Testing Yet:** Await provision of staging infrastructure, approved test-data provisioning, and explicit authorization for Gate B.
3. **Strict Gate Stop:** In accordance with instructions, **no tests have been executed, no source code has been altered, no seed scripts created, and no deployment or service restart has taken place**.
