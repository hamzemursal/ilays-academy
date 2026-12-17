# EMP Phase 1B – Independent Security Code Review
## Express Trust Proxy & Dual-Tier Authentication Rate Limiting

**Project:** Education Management Platform (EMP)  
**Phase:** 1B – Express Trust Proxy & Dual-Tier Authentication Rate Limiting  
**Review Type:** STRICT READ-ONLY SECURITY AUDIT  
**Branch Inspected:** `staging`  
**Commit Inspected:** `ff35ca7fb0d76489bd1d968e24c388b07b2c3ec0`  
**Document Path:** `docs/EMP_PHASE_1B_INDEPENDENT_SECURITY_CODE_REVIEW.md`  
**Audit Date:** 2026-11-30  
**Execution Status:** Read-only code inspection + isolated DB-free test run (`npx tsx --test src/trustProxyAndRateLimit.test.ts`). Zero files, configs, databases, or Git state modified.

---

## 1. Executive Summary

An independent, read-only security code review was conducted on the Phase 1B implementation on branch `staging` (`ff35ca7fb0d76489bd1d968e24c388b07b2c3ec0`).

The core dual-tier rate-limiting architecture in `api/src/app.ts` and `api/src/middleware/rateLimit.ts` is **well-structured, race-condition resistant for single-instance Node.js execution, and memory-bounded**. Pre-body-parser IP volume limiting protects JSON parsing from volumetric floods, Tier 2 accurately tracks completed HTTP 401 failures while ignoring 400/500 responses and resetting on 200, and in-flight concurrency tracking prevents parallel brute-force bypasses.

However, the audit identified **no CRITICAL** vulnerabilities, **one HIGH** architectural limitation (process-local memory / multi-instance fragmentation), and **four MEDIUM** findings—including an unthrottled database-backed token-check endpoint (`/api/v1/auth/set-password/check`), unverified physical Render proxy hop count, provisional campus NAT threshold risk, and fail-closed store saturation DoS tradeoff.

**Final Verdict:** **APPROVED WITH CONDITIONS** *(suitable to proceed to isolated local DB-backed testing and Render staging verification; not yet verified for multi-instance or 50,000-user production capacity).*

---

## 2. Exact Branch, Commit & Files Inspected

- **Git Branch:** `staging`
- **Commit SHA:** `ff35ca7fb0d76489bd1d968e24c388b07b2c3ec0`

### Files Inspected:
1. `api/src/app.ts` (lines 1–120)
2. `api/src/middleware/rateLimit.ts` (lines 1–430)
3. `api/src/trustProxyAndRateLimit.test.ts` (lines 1–694)
4. `api/src/middleware/error.ts` (lines 1–35)
5. `api/src/routes/auth.ts` (lines 1–160)
6. `docs/EMP_PHASE_1B_FINAL_CORRECTED_ARCHITECTURE.md`
7. `docs/EMP_PHASE_1B_FINAL_SECURITY_DESIGN_REVIEW.md`
8. `docs/EMP_PHASE_1B_FINAL_VERIFICATION_REPORT.md`
9. `docs/EMP_PHASE_1B_STAGING_VERIFICATION_PLAN.md`

---

## 3. Security Findings

| ID | Severity | Finding | Evidence (File & Lines) | Status / Action |
| :--- | :--- | :--- | :--- | :--- |
| **F-01** | **HIGH** | **Process-Local Memory & Multi-Instance Bypass:** Rate-limit counters reside in local Node.js `Map` instances. Process restarts wipe active penalties, and scaling to $N > 1$ instances allows up to $10 \times N$ failed logins and $300 \times N$ IP requests. | `api/src/middleware/rateLimit.ts:80–82, 231, 291` | Documented single-instance Phase 1B constraint; Redis atomic store required in Phase 2 before horizontal scaling. |
| **F-02** | **MEDIUM** | **Unthrottled `/api/v1/auth/set-password/check` Endpoint:** `authIpLimiter` is mounted on `/api/v1/auth/login` and `/api/v1/auth/set-password`, leaving `POST /api/v1/auth/set-password/check` (which queries `prisma.inviteToken.findUnique`) without rate limiting. | `api/src/app.ts:66–67, 88–91`; `api/src/routes/auth.ts:41–58` | Mount `authIpLimiter` on `/api/v1/auth/set-password/check` (or `/api/v1/auth/refresh` as appropriate) in a future authorized hardening patch. |
| **F-03** | **MEDIUM** | **Unverified Render Ingress Proxy Hop Count:** `app.set("trust proxy", 1)` assumes exactly 1 trusted upstream hop. If Render or an upstream CDN introduces $>1$ hop, `req.ip` could resolve to an intermediate proxy IP, collapsing all users into one bucket. | `api/src/app.ts:37` | Must be empirically verified on Render staging via S-01 and S-02 before production cutover. |
| **F-04** | **MEDIUM** | **Fail-Closed Cache Saturation DoS Tradeoff:** `BoundedRateLimitStore` caps at `MAX_STORE_SIZE = 10000` and protects active penalties from eviction. If 10,000 distinct keys are locked simultaneously, legitimate new users receive HTTP 429. | `api/src/middleware/rateLimit.ts:44, 109–114, 149–151, 250–253, 313–321` | Accepted memory-safety tradeoff for Phase 1B; monitor saturation metrics and migrate to Redis in Phase 2. |
| **F-05** | **MEDIUM** | **Provisional Campus/NAT Threshold:** Tier 1 limits all auth traffic to 300 requests / 15 min per IP. Large schools behind a single NAT gateway could experience false-positive 429 lockouts during peak hours. | `api/src/app.ts:62–65` | Calibrate via staging telemetry before production rollout. |
| **F-06** | **LOW** | **Unsalted Truncated Email Hash:** `sanitizeAndHashEmail` uses unsalted SHA-256 truncated to 16 hex chars (64 bits), which prevents raw PII in keys/logs but is reversible via offline dictionary attack if memory is dumped. | `api/src/middleware/rateLimit.ts:61–68` | Acceptable for process-local Phase 1B; use server-secret HMAC in distributed Redis Phase 2. |
| **F-07** | **LOW** | **Inconsistent Headers on Capacity Exhaustion 429s:** Store saturation 429 responses set `Retry-After` to `windowMs / 1000` (900s) but omit `X-RateLimit-Limit` and `X-RateLimit-Remaining`, unlike penalty 429s. | `api/src/middleware/rateLimit.ts:196–198, 251–253, 314–320` vs `327–336` | Minor header consistency improvement recommended in future cleanup. |
| **F-08** | **LOW** | **Window Expiry During In-Flight Request:** If a record expires (`now >= resetAt`) while an earlier request is still in-flight, a new request replaces the record with `pending: 0`; `Math.max(0, ...)` prevents negative `pending`, though the old 401 could count toward the new window. | `api/src/middleware/rateLimit.ts:310–312, 367` | Low-probability edge case; `Math.max(0, ...)` prevents underflow. |
| **F-09** | **INFO** | **Redundant Tier 2 Failure Counter on `/set-password`:** `/api/v1/auth/set-password` has no `email` field (`emailHash = "invalid"`) and never emits HTTP 401 (`auth.ts:60–86` emits 400). Only Tier 2's concurrency cap (`pending < 10`) and Tier 1 (300/15m) + 256-bit token entropy protect it. | `api/src/app.ts:83–89`; `api/src/routes/auth.ts:60–86` | Behavior matches documented contract; no security defect. |
| **F-10** | **INFO** | **Dual-Tier Header Overwrite & Stale Comment:** On allowed `/login` requests, Tier 2 overwrites Tier 1's `X-RateLimit-Limit: 300` with `10`. Also `rateLimit.ts:166` says `"sliding-window"` in a comment on `createRateLimiter`, though the implementation is fixed-window. | `api/src/app.ts:66, 88`; `api/src/middleware/rateLimit.ts:166` | Documentation/comment clarity only. |

---

## 4. Detailed Check Verification (Checks 1–15)

1. **`trust proxy` (`app.ts:37`):** `app.set("trust proxy", 1)` is placed immediately after `express()`, before CORS and rate limiters. Express logic is verified; Render ingress hops remain unverified until staging.
2. **Tier 1 IP Limiter (`app.ts:62–67`, `rateLimit.ts:223–269`):** Fixed-window 300 req / 15 min per `req.ip` (`ip:vol:${clientIp}`). Mounted before `express.json()`.
3. **Tier 2 Failed-Auth Limiter (`app.ts:78–89`, `rateLimit.ts:283–395`):** Fixed-window with dynamic penalty extension (`authWindowMs = 900000`, `authMax = 10`), counting only completed HTTP 401 responses.
4. **HTTP 200 Reset (`rateLimit.ts:370–373`):** Resets `current.count = 0` and records `lastSuccessAt` on HTTP 200 (only reachable when `count < 10`, as active penalties abort pre-controller at lines 325–337).
5. **HTTP 400 / 500 Ignored (`rateLimit.ts:370–385`):** Only `200` and `401` mutate `current.count`.
6. **Email Normalization & Key Construction (`rateLimit.ts:61–68, 307`):** Trims, lowercases, enforces string type, length `1..254`, presence of `@`, and hashes to 16 hex chars; invalid inputs map to `"invalid"`.
7. **Concurrency & Race Conditions (`rateLimit.ts:305, 340–390`):** `count + pending >= authMax` blocks concurrent brute-force bursts; `cleanupHandled` guards `finish`/`close` idempotency; `requestStartTime >= current.lastSuccessAt` prevents stale in-flight 401s from tainting post-200 resets.
8. **Bounded Store (`rateLimit.ts:80–163`):** `MAX_STORE_SIZE = 10000` strictly enforced; refuses insertion (`false`) and fails closed with HTTP 429 when saturated.
9. **Active Penalty Immunity (`rateLimit.ts:149–151`):** Both `count >= maxLimit && now < resetAt` and `pending > 0` are excluded from LRU eviction.
10. **Retry-After & Penalty Extension (`rateLimit.ts:256, 327, 379–381`):** Dynamic `Math.ceil((resetAt - now) / 1000)`; on 10th 401, `resetAt` extends to `Date.now() + authWindowMs`.
11. **Route Coverage (`app.ts:66–67, 88–91`):** `/api/v1/auth/login` and `/api/v1/auth/set-password` are covered; `/api/v1/auth/set-password/check` is **not** covered (see F-02).
12. **Body Parsing Order (`app.ts:66–70, 88–89`):** Tier 1 runs pre-`express.json()`, protecting JSON parsing from floods; Tier 2 runs post-`express.json()`, safely reading `req.body?.email`.
13. **Error Responses & Leakage (`error.ts:13–35`):** `HttpError` returns `{ message }` without stack traces; 500 masking relies on `NODE_ENV === "production"`.
14. **Test Coverage (`trustProxyAndRateLimit.test.ts`):** Executed `npx tsx --test src/trustProxyAndRateLimit.test.ts` from `api/`: **21 passed, 0 failed** (duration `8238.2133 ms`, exit code `0`). Tests 1–2 verify real HTTP `express` `trust proxy = 1`; Tests 3–20 test middleware/store units with mocked `req`/`res`. Database-backed `authRouter` HTTP flow and physical Render proxy behavior are **not** covered by this suite.
15. **Process-Local & Multi-Instance Limitations:** Single-process only (see F-01); 50,000-user capacity is **not** verified.

---

## 5. Prioritized Remediation Actions

1. **Pre-Production Mandatory (Gate B / Gate C):** Verify Render ingress proxy hops (`S-01`, `S-02`) and calibrate Tier 1 campus NAT threshold on staging.
2. **Pre-Production Recommended (Hardening):** Mount `authIpLimiter` on `POST /api/v1/auth/set-password/check` (and evaluate `/api/v1/auth/refresh`) under a separate authorized patch.
3. **Phase 2 Mandatory (Scaling):** Replace process-local `BoundedRateLimitStore` with atomic Redis Lua-script rate limiting and HMAC-keyed email hashes before enabling $>1$ API instances.
4. **Low-Priority Cleanup:** Add `X-RateLimit-Limit` / `X-RateLimit-Remaining` headers to saturation 429s and fix the stale `"sliding-window"` comment in `rateLimit.ts:166`.

---

## 6. Final Verdict

### **VERDICT: APPROVED WITH CONDITIONS**

Phase 1B is **approved to proceed to isolated local database-backed HTTP testing and Render staging verification**, subject to:
1. Staging verification of Render `trust proxy = 1` behavior (S-01, S-02).
2. Deploying with `NODE_ENV=production` so `errorHandler` masks 500s.
3. Operating strictly as a single API instance until Phase 2 Redis rate limiting is implemented.
4. Addressing `/api/v1/auth/set-password/check` rate limiting prior to production scale-up.
