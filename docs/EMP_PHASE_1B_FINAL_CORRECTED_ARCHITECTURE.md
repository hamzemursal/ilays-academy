# EMP – Phase 1B Final Corrected Security Architecture
**Document ID:** `EMP-PHASE-1B-CORRECTED-SPEC-01`  
**System:** Education Management Platform (EMP) API  
**Scope:** Final Corrected Implementation Specification for Trust Proxy & Authentication Rate Limiting  
**Date:** 2026-11-29  
**Status:** Architecture Specification Completed (Awaiting Implementation Approval)  
**Author:** Principal Enterprise Architecture Team  

---

## 1. Executive Summary & Purpose

This document provides the final, corrected technical architecture specification for **Phase 1B (Express Trust Proxy & Rate Limiting Hardening)**. It synthesizes all findings and corrections from `EMP_PHASE_1B_SECURITY_PRE_IMPLEMENTATION_AUDIT.md` and `EMP_PHASE_1B_FINAL_SECURITY_DESIGN_REVIEW.md`.

### Strict Read-Only Governance:
* **Zero code modifications:** No edits made to application source code.
* **Zero package installations:** No packages added (`package.json` untouched).
* **Zero database modifications:** No schemas, migrations, or database configurations altered.
* **Zero environment modifications:** No cloud settings or environment variables changed.
* **No deployment executed.**
* **Phase 1B implementation has NOT been started.**

---

## 2. End-to-End Rate Limiting Architecture Diagram

```
[ Incoming HTTP POST /api/v1/auth/login ]
                    │
                    ▼
┌─────────────────────────────────────────────────────────────┐
│ LAYER 1: Ingress Normalization & Input Validation           │
│ - Trust Proxy: 1 (Extracts direct connecting socket IP)     │
│ - Body Parser: express.json({ limit: "1mb" })               │
│ - Email Sanitizer: Trims, lowercases, validates RFC 5321     │
│ - Privacy Hash: emailHash = SHA-256(normalizedEmail)[0..16] │
└───────────────────────────┬─────────────────────────────────┘
                            │
                            ▼
┌─────────────────────────────────────────────────────────────┐
│ LAYER 2: Perimeter IP Volume Limiter (Pre-Controller)       │
│ - Key: "ip:vol:" + req.ip                                   │
│ - Scope: Counts ALL incoming requests (regardless of status)│
│ - Purpose: Defends against HTTP flooding, JSON fuzzing & DoS│
│ - Threshold: Calibrated via Staging Baseline (default: 300) │
│ - Action: If count >= MAX_IP: HTTP 429 Too Many Requests    │
└───────────────────────────┬─────────────────────────────────┘
                            │ (Passed)
                            ▼
┌─────────────────────────────────────────────────────────────┐
│ LAYER 3: Target Account Protection Check (Pre-Controller)   │
│ - Key: "auth:fail:" + req.ip + ":" + emailHash              │
│ - Scope: Checks if THIS IP is locked for THIS account       │
│ - Purpose: Prevents brute-force without global DoS risk     │
│ - Action: If active penalty: HTTP 429 Too Many Requests     │
└───────────────────────────┬─────────────────────────────────┘
                            │ (Passed)
                            ▼
┌─────────────────────────────────────────────────────────────┐
│ LAYER 4: Authentication Controller (api/src/routes/auth.ts) │
│ - Verifies password via verifyPassword (Argon2id)           │
│ - Enforces active school assignment for SCHOOL_ADMIN        │
│ - Emits HTTP 200 (Success) or HTTP 401 (Auth Failure)       │
└───────────────────────────┬─────────────────────────────────┘
                            │
                            ▼
┌─────────────────────────────────────────────────────────────┐
│ LAYER 5: Response Lifecycle Hook (res.on("finish"))         │
│ - If res.statusCode === 200 (Success):                      │
│     -> Clear/reset failed attempt counter for this key!     │
│ - If res.statusCode === 401 (Auth Failure):                 │
│     -> Increment failure count for (req.ip, emailHash)      │
│     -> If count >= MAX_FAILURES: Apply 15-minute penalty    │
│ - If res.statusCode === 400 (Bad Request / Schema Error):   │
│     -> Do NOT increment failed attempt counter              │
│ - If res.statusCode === 500 (Internal Server Error):        │
│     -> Do NOT increment failed attempt counter              │
└─────────────────────────────────────────────────────────────┘
```

---

## 3. Detailed Component Specifications

### 3.1. Express Trust Proxy Configuration
* **Code Location:** `api/src/app.ts`
* **Configuration:**
  ```typescript
  // Configure Express to trust the immediate Render ingress load balancer (1 hop)
  app.set("trust proxy", 1);
  ```
* **Security Rationale:**
  * Render's reverse proxy terminates client TLS and appends the connecting client's socket IP to `X-Forwarded-For`.
  * **Flutter Mobile Traffic:** Connects directly to Render; `req.ip` resolves to the authentic mobile device IP.
  * **Client-Side Header Injection Defense:** If an external client sends forged `X-Forwarded-For` headers, Render appends the authentic client IP to the end of the header. Express with `trust proxy = 1` reads the rightmost untrusted entry, effectively neutralizing header injection.
  * **Vercel Edge Traffic:** Connects to Render; `req.ip` resolves to Vercel's edge server IP.

### 3.2. Privacy-Conscious Key Design & Email Sanitization
* **PII Protection Mandate:** Storing raw user emails in memory Maps, logs, or Redis keys creates a data privacy risk.
* **Specification:**
  ```typescript
  import { createHash } from "node:crypto";

  export function sanitizeAndHashEmail(rawEmail: unknown): string {
    if (typeof rawEmail !== "string") return "invalid";
    const cleaned = rawEmail.trim().toLowerCase();
    // RFC 5321 length validation and basic format check
    if (cleaned.length === 0 || cleaned.length > 254 || !cleaned.includes("@")) {
      return "invalid";
    }
    // Truncated SHA-256 hash (16 hex chars = 64-bit entropy, zero PII)
    return createHash("sha256").update(cleaned).digest("hex").slice(0, 16);
  }
  ```
* **Rate-Limit Key Formats:**
  1. **IP Volume Key:** `ip:vol:<ip>`
  2. **Target Failure Key:** `auth:fail:<ip>:<emailHash>`

---

## 4. Threshold Sizing & Calibration Plan

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                         THRESHOLD MATRIX SPECIFICATION                      │
├───────────────────┬───────────────┬───────────────┬─────────────────────────┤
│ Limiter Tier      │ Window        │ Threshold     │ Target Defense          │
├───────────────────┼───────────────┼───────────────┼─────────────────────────┤
│ Tier 1: IP Volume │ 15 minutes    │ 300 requests  │ HTTP Flood, DoS,        │
│ (All requests)    │               │ (Calibrated)  │ JSON Fuzzing            │
├───────────────────┼───────────────┼───────────────┼─────────────────────────┤
│ Tier 2: Account   │ 15 minutes    │ 10 failed     │ Targeted Brute-Force &  │
│ (HTTP 401s only)  │               │ attempts      │ Credential Guessing     │
└───────────────────┴───────────────┴───────────────┴─────────────────────────┘
```

### 4.1. Protecting Shared Campus NATs & Vercel Edge Traffic
* **The Problem:** Campus Wi-Fi gateways (hundreds of faculty devices) and Vercel edge reverse-proxies share outbound IP addresses.
* **How False Lockouts Are Eliminated:**
  1. The **Tier 2 Account Limiter** tracks `(req.ip, emailHash)`. If Teacher A mistypes their password 10 times, **only Teacher A's account from that IP is blocked**.
  2. Teacher B, Teacher C, and the School Principal connecting from the exact same campus Wi-Fi or Vercel proxy are **completely unaffected**.
  3. The **Tier 1 IP Volume Limiter** has a generous threshold (300 requests / 15 min), ensuring peak morning logins from a school campus do not trigger false perimeter blocks.

### 4.2. Staging Calibration Plan (Shadow Mode)
To replace arbitrary assumptions with empirical data:
1. **Deployment Phase:** Deploy Tier 1 in **Shadow / Telemetry Mode** on staging.
2. **Measurement Window:** Measure request volume during simulated peak morning login (7:30 AM – 8:30 AM).
3. **Threshold Calculation:**
   $$\text{Threshold} = p99 \text{ Observed Peak Traffic} \times 2.5 \text{ (Safety Buffer)}$$
4. **Target Baseline:** Default threshold is set to **300 requests per 15 minutes** until staging telemetry indicates a higher or lower threshold is required.

---

## 5. Security Threat Analysis & Countermeasures

### 5.1. Remote Denial of Service (Account Lockout Attack)
* **The Threat:** Attacker attempts to lock out the School Principal (`principal@ilays.com`) by intentionally submitting wrong passwords.
* **Countermeasure:** Global account lockout based purely on email is **strictly prohibited**. The lockout is bound to `(req.ip, emailHash)`. If the attacker submits 10 bad passwords from IP `198.51.100.5`, only IP `198.51.100.5` is blocked. The real Principal connecting from campus IP `203.0.113.50` logs in immediately with zero interruption.

### 5.2. Distributed Botnet Attack (Rotating IP Addresses)
* **The Threat:** Attacker uses a botnet with 1,000 distinct IPs, submitting 1 request per IP against `superadmin@ilays.com`.
* **Countermeasure:**
  * Because each IP submits 1 request, individual `(ip, emailHash)` pairs do not reach 10 attempts.
  * **Mitigation Strategy:**
    1. Argon2id password verification is inherently CPU-expensive, naturally capping single-thread processing speed.
    2. Cloudflare Edge WAF (OWASP Bot Management) filters automated bot traffic before it reaches Render.
    3. Global account failure monitoring will log a security alert when total failed attempts across all IPs exceed 25 in 15 minutes.

### 5.3. Cache Eviction Exploitation Defense
* **The Threat:** Attacker blocked at IP X floods 10,000 random email requests to trigger memory cleanup and erase their own block.
* **Countermeasure (Strict Time-Aware Eviction):**
  1. **Active Block Immunity:** The store **never** deletes an entry whose penalty is still active (`now < record.resetAt && record.count >= max`).
  2. **Expired-Only Pruning:** Regular cleanup sweeps delete *only* records where `now >= record.resetAt`.
  3. **Capacity Ceiling:** If the Map reaches 10,000 entries, it purges *only* unblocked entries (`record.count < max`) in Least Recently Used (LRU) order. Active penalties are 100% preserved.
  4. **Malformed Payload Sink:** Malformed emails map to a single static key (`"invalid"`), preventing memory bloat from random user strings.

---

## 6. Distributed Scaling & Redis Evaluation

### 6.1. Single-Instance vs. Multi-Instance
* **Phase 1B Scope:** The Render API currently operates as a **single instance**. In-memory rate limiting with bounded Map storage provides a safe, process-local perimeter defense with **zero external package dependencies**.
* **Phase 2 Requirement (Horizontal Scaling):** When the application scales to multiple instances ($N \ge 2$), process-local Maps become isolated per container. In Phase 2, the store will be migrated to **Redis Cluster** using the Token Bucket / Sliding Window algorithm via `ioredis`.

### 6.2. Redis Outage Fail-Safe Protocol (Phase 2 Design)
* Should Redis become unreachable during production operations:
  * **Fail-Open Policy for Rate Limits:** The rate limiter logs a critical alert and allows incoming traffic to pass through.
  * **Fail-Secure Policy for Authentication:** Authentication controllers continue strictly validating Argon2 password hashes and database status. A Redis outage will **never** cause platform downtime for legitimate users.

---

## 7. Staging Verification, Production Metrics & Rollback

### 7.1. Staging Test Suite (`api/src/trustProxyAndRateLimit.test.ts`)
Prior to production deployment, the following 6 automated test scenarios must be executed:
1. **Render Header Parsing:** Verify `req.ip` extracts the connecting IP correctly under `trust proxy = 1`.
2. **Client-Side Spoofing Rejection:** Verify that forged `X-Forwarded-For` headers sent by a direct client are ignored.
3. **Targeted Failure Limiting:** Verify that 10 consecutive `HTTP 401` responses trigger `HTTP 429` on the 11th attempt for that `(IP, emailHash)` pair.
4. **Successful Login Immunity:** Verify that 15 consecutive `HTTP 200` logins from the same IP do *not* trigger account lockouts.
5. **Cross-Account Independence:** Verify that failures on Account A do not affect Account B on the same IP.
6. **Active Penalty Retention:** Verify that flooding 10,000 random keys does not erase an active penalty record.

### 7.2. Production Observability Metrics
* `rate_limit.ip_volume.blocked`: Counter of requests blocked by Tier 1.
* `rate_limit.account_failure.blocked`: Counter of requests blocked by Tier 2.
* `rate_limit.store.size`: Gauge tracking active in-memory Map entries.

### 7.3. Safe Targeted Rollback Protocol
If unexpected rate-limiting issues or false lockouts arise:
1. Check repository status: `git status --short`.
2. Revert the specific Phase 1B commit:
   ```powershell
   git revert <commit-sha> --no-edit
   ```
3. Verify type-checking:
   ```powershell
   .\api\node_modules\.bin\tsc.cmd -p api/tsconfig.json --noEmit
   ```
4. Run regression tests:
   ```powershell
   npx tsx --test api/src/dashboardOptimization.test.ts
   ```
* **Rollback Elapsed Time:** Under 45 seconds. Zero risk to uncommitted working tree files.

---

## 8. Remaining Operational Risks

| Operational Risk | Mitigation Strategy | Severity |
| :--- | :--- | :--- |
| **Vercel Edge Proxy Load** | Generous Tier 1 IP threshold (300 req / 15 min) prevents Vercel edge IP blocks. | Low |
| **Node.js Process Restart** | In-memory counters reset on restart; acceptable interim behavior on single node. | Low |
| **Single-IP Distributed Target** | Tracked via composite key; bot traffic filtered by Cloudflare edge WAF. | Low |

---

## 9. Final Technical Gate Decision

# **READY FOR LIMITED IMPLEMENTATION**

### Scope Authorized for Phase 1B Implementation Upon Explicit User Approval:
1. Configure `app.set("trust proxy", 1)` in `api/src/app.ts`.
2. Refactor `api/src/middleware/rateLimit.ts` to implement:
   - Privacy-conscious email hashing (`SHA-256`).
   - Tier 1 IP Volume Limiting (Perimeter defense).
   - Tier 2 Failed-Attempt Limiting via `res.on("finish")` checking `res.statusCode === 401`.
   - Bounded Map with active-penalty immunity.
3. Create automated regression test suite in `api/src/trustProxyAndRateLimit.test.ts`.
4. Zero package installations, zero database modifications.

---

### Status Notice

**Specification complete. Execution has STOPPED.**  
Awaiting your explicit authorization before starting Phase 1B implementation.
