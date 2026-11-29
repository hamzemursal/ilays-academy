# EMP – Phase 1B Security Pre-Implementation Audit
**Document ID:** `EMP-PHASE-1B-AUDIT-01`  
**System:** Education Management Platform (EMP) API  
**Scope:** Express Trust Proxy, Request Routing Paths, IP Detection, and Rate Limiting Architecture  
**Audit Date:** 2026-11-29  
**Status:** Read-Only Pre-Implementation Audit Completed  
**Author:** Principal Enterprise Architecture Team  

---

## 1. Executive Summary & Audit Mandate

This document presents a comprehensive, read-only security audit of the proposed **Phase 1B** enhancements for the Education Management Platform (EMP) backend. Phase 1B focuses on:
1. Configuring Express `trust proxy` to handle dual-ingress client topologies (Vercel Edge SPA vs. Flutter Mobile).
2. Hardening authentication rate-limiting (`/api/v1/auth/login` and `/api/v1/auth/set-password`) against IP spoofing, credential stuffing, and proxy lockout collisions.
3. Preserving existing multi-school authorization boundaries and session security.

### Strict Governance Compliance Maintained:
* **Zero code modifications:** No edits made to source code.
* **Zero package installations:** No packages added.
* **Zero environment modifications:** No `.env` or cloud settings altered.
* **Zero database modifications:** No schemas, tables, or connections touched.
* **No Phase 1B implementation initiated.**

---

## 2. Ingress Architecture & Request Path Analysis

Inspection of [api/src/app.ts](file:///c:/Users/hamze/Downloads/education-platform%20emp/api/src/app.ts), [web/vercel.json](file:///c:/Users/hamze/Downloads/education-platform%20emp/web/vercel.json), and [mobile/lib/api/api_client.dart](file:///c:/Users/hamze/Downloads/education-platform%20emp/mobile/lib/api/api_client.dart) confirms the coexistence of two divergent network pathways to the Express API:

```
Pathway A: Web Client (Vercel React SPA)
[ End-User Browser ]
         │ (HTTP/2 TLS)
         ▼
[ Vercel Anycast Edge CDN ] (ilays-academy-e.vercel.app)
         │ (Serverless reverse-proxy rewrite /api/*)
         ▼
[ Render Ingress / Envoy ] (ilays-api.onrender.com)
         │ (Terminates TLS, appends connecting IP to X-Forwarded-For)
         ▼
[ Node.js Container (Express 5) ] (emp-api on :4000)

─────────────────────────────────────────────────────────────────

Pathway B: Mobile Client (Flutter Dio) & Direct API Consumers
[ Mobile Device (iOS/Android) ]
         │ (Direct HTTP/2 TLS via Dio client)
         ▼
[ Render Ingress / Envoy ] (ilays-api.onrender.com)
         │ (Terminates TLS, appends connecting IP to X-Forwarded-For)
         ▼
[ Node.js Container (Express 5) ] (emp-api on :4000)
```

### 2.1. Middleware Execution Order in `api/src/app.ts`
Inspection of `api/src/app.ts` (lines 35–75) establishes the exact runtime middleware sequence:

1. **Security Headers (`res.setHeader`):** `nosniff`, `SAMEORIGIN`, `X-XSS-Protection: 0`, `HSTS`.
2. **CORS Middleware (`cors`):** Enforces `config.webOrigin`, credentials allowed, headers checked.
3. **Body Parser (`express.json({ limit: "1mb" })`):** **Mounted at line 58.** Parses incoming JSON payload into `req.body`.
4. **Cookie Parser (`cookieParser()`):** Parses session and token cookies into `req.cookies`.
5. **Healthcheck (`GET /api/v1/health`):** Bypasses rate limiting; returns `{ ok: true }`.
6. **Authentication Rate Limiter (`authLimiter`):** **Mounted at lines 70–71** on `/api/v1/auth/login` and `/api/v1/auth/set-password`.
7. **Route Handlers (`authRouter`, `dashboardRouter`, etc.):** Mounted after rate limiting.

> [!NOTE]
> **Key Finding on Middleware Ordering:** Because `express.json()` is mounted at line 58, `req.body` is **fully parsed and available** when `authLimiter` executes at line 70.

---

## 3. Client IP Detection & Spoofing Vulnerability Analysis

### 3.1. Current Configuration in Code
* In `api/src/app.ts`: **`app.set("trust proxy", ...)` is completely absent.**
* In `api/src/middleware/rateLimit.ts` line 24:
  ```typescript
  keyGenerator = (req) => req.ip || req.socket.remoteAddress || "global",
  ```
* **Current Production Failure Mode:** Without `trust proxy`, Express ignores all `X-Forwarded-For` headers and sets `req.ip = req.socket.remoteAddress`. In a containerized cloud environment (Render), `req.socket.remoteAddress` is the **internal private IP of Render's load balancer (e.g. `10.x.x.x`)**. All users share this single internal IP, causing false rate-limit triggers across the platform.

### 3.2. Evaluation of `app.set("trust proxy", 1)`
* **Render Ingress Guarantee:** Render's reverse proxy terminates external TLS and appends the connecting client's public IP to `X-Forwarded-For`.
* **Behavior with `trust proxy = 1`:**
  * Express trusts the 1st upstream hop (Render's load balancer).
  * Express extracts the IP that connected directly to Render.
  * **Flutter Mobile Clients:** Connect directly to Render $\implies$ `req.ip` resolves to the authentic mobile device IP.
  * **Direct Attackers:** Connect directly to Render with forged headers $\implies$ Render appends the attacker's real IP; Express selects the authentic connecting IP and ignores forged values. **IP spoofing is mathematically impossible.**
  * **Vercel Web Clients:** Vercel connects to Render $\implies$ `req.ip` resolves to Vercel's edge server IP.

### 3.3. Can Vercel's Original Client IP Be Securely Obtained Through Render?
* **Audit Finding:** **NO, NOT WITHOUT A CRYPTOGRAPHIC OR MUTUAL SECRET HEADER.**
* **The Technical Proof:**
  1. Render's API endpoint (`https://ilays-api.onrender.com`) is public to the entire internet.
  2. Vercel does **NOT** publish fixed, static IP ranges for outbound serverless rewrites (they originate from dynamic AWS/GCP IP pools).
  3. If Express were configured to trust 2 hops (`trust proxy = 2`):
     ```
     Incoming Header: X-Forwarded-For: 203.0.113.195, <Attacker_Real_IP>
     ```
     Express would trust `<Attacker_Real_IP>` as a proxy (falsely assuming it was Vercel) and assign `req.ip = 203.0.113.195`.
  4. Any script kid or credential-stuffing bot could bypass all IP-based rate limiting simply by rotating random values in `X-Forwarded-For`.
* **Architectural Verdict:** Trusting 2 hops without a shared proxy verification secret introduces a **critical IP spoofing vulnerability**. Therefore, `trust proxy = 1` is the **only mathematically secure proxy setting** under the current network topology.

---

## 4. Rate Limiting Evaluation & Key Generation Security

### 4.1. Analysis of the Composite Key Proposal: `${req.ip}_${email}`
The previous proposal suggested:
```typescript
keyGenerator: (req) => `${req.ip}_${req.body?.email}`
```

#### Identified Security Vulnerabilities & Edge Cases:

1. **Horizontal Credential-Stuffing Bypass (High Risk):**
   * If an attacker tests 10,000 compromised account emails with 1 common password from a single IP address:
     * Request 1: `key = 198.51.100.1_user1@ilays.com` (count = 1)
     * Request 2: `key = 198.51.100.1_user2@ilays.com` (count = 1)
     * ...
     * Request 10,000: `key = 198.51.100.1_user10000@ilays.com` (count = 1)
   * **Bypass Outcome:** Because the email changes on every request, the count for each key remains `1`. The attacker successfully submits 10,000 login attempts from a single IP without ever triggering the rate limit of 20!
2. **In-Memory Map Memory-Exhaustion DoS (Medium Risk):**
   * In [api/src/middleware/rateLimit.ts](file:///c:/Users/hamze/Downloads/education-platform%20emp/api/src/middleware/rateLimit.ts#L27), records are stored in a JavaScript `Map<string, ClientRecord>()`.
   * An attacker sending 200,000 requests with randomly generated emails (`attacker_ip_fake1@evil.com`, `attacker_ip_fake2@evil.com`) forces the `Map` to hold 200,000 objects in Node.js V8 heap memory until the 15-minute cleanup interval runs, threatening heap exhaustion.
3. **Payload Type Pollution:**
   * If `req.body.email` is an array (`["admin@ilays.com", "other@ilays.com"]`) or an object (`{}`), string concatenation yields `198.51.100.1_[object Object]`, creating key collisions across malformed requests.
   * If `email` contains whitespace or mixed casing (`"  Admin@ilays.com  "` vs `"admin@ilays.com"`), multiple separate rate-limit buckets are allocated for the same user.

---

## 5. Recommended Safe Architecture for Phase 1B

To provide **100% spoof-proof IP tracking**, **prevent proxy lockout collisions on Vercel**, and **close the horizontal credential-stuffing bypass**, Phase 1B must adopt a **Dual-Tier Guarded Rate Limiting Strategy**:

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                     DUAL-TIER RATE LIMITING DEFENSE                         │
├─────────────────────────────────────────────────────────────────────────────┤
│                                                                             │
│  [ Incoming POST /api/v1/auth/login ]                                       │
│                    │                                                        │
│                    ▼                                                        │
│  [ Tier 1: Global IP Limiter ]  ──> Key: req.ip                             │
│                                     Max: 100 req / 15 min                   │
│                                     Defends against: Volumetric DoS         │
│                                     and Horizontal Dictionary Scans         │
│                    │                                                        │
│                    ▼ (If passed)                                            │
│  [ Tier 2: Account/Target Limiter ] ──> Key: cleanEmail                     │
│                                         Max: 10 attempts / 15 min           │
│                                         Defends against: Targeted Brute     │
│                                         Force on any single student/admin   │
│                    │                                                        │
│                    ▼ (If passed)                                            │
│  [ Password Verification & Auth Controller ]                                │
│                                                                             │
└─────────────────────────────────────────────────────────────────────────────┘
```

### 5.1. Concrete Specifications for Safe Implementation

#### A. Express Trust Proxy Setting:
In `api/src/app.ts`:
```typescript
// Render runs behind 1 trusted reverse proxy layer
app.set("trust proxy", 1);
```

#### B. Robust Key Sanitization:
In `api/src/middleware/rateLimit.ts`, introduce strict email normalization:
```typescript
export function sanitizeRateLimitEmail(raw: unknown): string {
  if (typeof raw !== "string") return "";
  const cleaned = raw.trim().toLowerCase();
  // RFC 5321 email length limit & basic structure check
  if (cleaned.length === 0 || cleaned.length > 254 || !cleaned.includes("@")) {
    return "";
  }
  return cleaned;
}
```

#### C. Dual-Tier Authentication Throttling:
1. **Tier 1 (IP Perimeter):** Allows up to **100 attempts per 15 minutes per IP** (safely accommodates multi-user campus networks or Vercel edge instances while blocking automated flooding).
2. **Tier 2 (Account Target):** Allows up to **10 failed attempts per 15 minutes per target email account** (prevents brute-force password guessing against any administrator or student account).

#### D. In-Memory Map Safeguard:
Add an upper bound on `store.size` (e.g. `MAX_STORE_SIZE = 10,000`). If an attacker floods random emails, the oldest 20% of entries are purged, preventing V8 memory bloat.

---

## 6. Compatibility with Existing Auth & Multi-School Isolation

* **Session Token Issuance:** Unaffected. `authRouter.post("/login")` generates JWT access tokens and database refresh tokens exactly as before.
* **School Admin Assignment Check:** In `api/src/routes/auth.ts` lines 107–121, the strict requirement that `SCHOOL_ADMIN` must have an `ACTIVE` branch assignment in `AdminSchool` remains untouched.
* **Campus Isolation:** The rate limiter operates exclusively at the network perimeter before authentication; it has zero access or impact on database tenant queries, row-level filters, or school boundaries.

---

## 7. Required Regression Tests for Phase 1B

Before production rollout, Phase 1B must be validated with an automated test suite (`api/src/trustProxyAndRateLimit.test.ts`):

1. **Test 1: Render Header Parsing (`trust proxy = 1`):**
   * Send request with `X-Forwarded-For: 203.0.113.10`. Verify `req.ip === "203.0.113.10"`.
2. **Test 2: Spoofing Rejection:**
   * Send request with multi-hop `X-Forwarded-For: 8.8.8.8, 198.51.100.25`.
   * Verify Express identifies the authentic connecting client (`198.51.100.25`) and does not trust `8.8.8.8`.
3. **Test 3: Targeted Brute-Force Block:**
   * Issue 10 failed login requests targeting `admin@school.com`. Verify 11th request returns `HTTP 429 Too Many Requests`.
4. **Test 4: Cross-Account Independence (Vercel Proxy Simulation):**
   * From the same IP, issue 5 failed requests for `user1@school.com` and 5 for `user2@school.com`. Verify neither user is falsely blocked.
5. **Test 5: Memory Leak Protection:**
   * Issue 1,000 distinct malformed email requests. Confirm store size does not exceed bounded threshold.

---

## 8. Rollback Plan for Phase 1B

Should any unexpected rate-limiting issues or false lockouts occur:

1. **Revert `api/src/app.ts`:**
   * Remove `app.set("trust proxy", 1)`.
   * Revert rate-limiter attachment lines.
2. **Git Rollback Command:**
   ```powershell
   git checkout HEAD -- api/src/app.ts api/src/middleware/rateLimit.ts
   ```
3. **Type-Check Verification:**
   ```powershell
   .\api\node_modules\.bin\tsc.cmd -p api/tsconfig.json --noEmit
   ```
* **Rollback Elapsed Time:** Under 30 seconds.

---

## 9. Final Recommendation

# **READY FOR PHASE 1B IMPLEMENTATION**

### Approved Phase 1B Action Items (Pending Explicit Authorization):
1. Configure `app.set("trust proxy", 1)` in `api/src/app.ts`.
2. Implement email sanitization and dual-tier rate limiting (Per-IP + Per-Account) in `api/src/middleware/rateLimit.ts`.
3. Implement automated test suite in `api/src/trustProxyAndRateLimit.test.ts`.
4. Zero package installations, zero database modifications.

---

### Status Notice

**Security audit complete. Execution has STOPPED.**  
Awaiting your explicit authorization before starting Phase 1B implementation.
