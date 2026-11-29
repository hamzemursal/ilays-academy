# EMP – Phase 1B Security Design Final Review
**Document ID:** `EMP-PHASE-1B-DESIGN-REVIEW-02`  
**System:** Education Management Platform (EMP) API  
**Scope:** In-Depth Technical Review of Phase 1B Trust Proxy, Ingress Topology, and Rate-Limiter Architecture  
**Review Date:** 2026-11-29  
**Status:** Read-Only Technical Audit Completed  
**Author:** Principal Enterprise Architecture Team  

---

## 1. Executive Summary & Review Scope

This second technical review investigates the remaining architectural and operational concerns of the proposed **Phase 1B (Trust Proxy & Authentication Rate Limiting)** design.

### Strict Governance Compliance:
* **Read-Only Inspection:** No edits to application source code.
* **No packages installed:** `package.json` untouched.
* **No configuration or database modifications:** `.env`, cloud configs, and PostgreSQL untouched.
* **No deployment executed.**
* **Phase 1B has NOT been started.**

---

## 2. Deep-Dive Investigation of the 7 Technical Concerns

### 2.1. Distributed Rate Limiting & Multi-Instance Behavior
* **Current Hosting State:**
  * Render's web service currently runs as a **single instance** (`ilays-api.onrender.com`).
  * However, Render Standard/Pro tiers allow manual scaling or auto-scaling to $N > 1$ instances.
* **Process-Local Limitation of In-Memory Maps:**
  * In [api/src/middleware/rateLimit.ts](file:///c:/Users/hamze/Downloads/education-platform%20emp/api/src/middleware/rateLimit.ts#L27), rate limiting relies on `const store = new Map<string, ClientRecord>()`.
  * In-memory Maps are strictly local to the Node.js V8 process memory.
  * If the API scales to 3 instances behind Render's load balancer, incoming requests from an attacker are distributed across Pod A, Pod B, and Pod C.
  * **Resulting Vulnerability:** An attacker can execute $3 \times \text{limit}$ requests before triggering a lockout on any single pod.
  * **Ephemeral Lifecycle:** Every deployment, container restart, or crash-reboot instantly wipes all active rate-limit counters to zero.
* **Is Redis Required Now?**
  * For a strictly single-instance deployment, an in-memory limiter acts as an interim guardrail.
  * **Architectural Reality:** As soon as horizontal scaling ($N \ge 2$) or zero-downtime rolling deploys are enabled, **Redis (or a distributed key-value store) is mandatory**. Relying on in-memory counters in a multi-instance production environment is fundamentally insecure.

---

### 2.2. Failed Login Tracking vs. Request Volume Tracking
Inspection of [api/src/routes/auth.ts](file:///c:/Users/hamze/Downloads/education-platform%20emp/api/src/routes/auth.ts#L88-L105) reveals the exact controller execution flow:
```typescript
authRouter.post("/login", async (req, res, next) => {
  const body = loginSchema.safeParse(req.body);
  if (!body.success) throw new HttpError(400, "Email and password are required.");
  const user = await prisma.user.findUnique({ where: { email } });
  if (!user || user.status !== "ACTIVE") throw new HttpError(401, "Incorrect email or password.");
  const valid = await verifyPassword(user.passwordHash, body.data.password);
  if (!valid) throw new HttpError(401, "Incorrect email or password.");
  // ... issuance of session cookies and tokens (200 OK)
});
```

* **The Middleware Timing Defect:**
  * Express middleware (`authLimiter`) executes **before** the request reaches `authRouter.post("/login")`.
  * The current implementation in `api/src/middleware/rateLimit.ts` line 65 increments the counter immediately upon request arrival:
    ```typescript
    record.count++;
    ```
  * **Critical Flaw:** It increments the counter on **ALL requests (successful logins, malformed requests, and failed logins alike)**.
  * A legitimate teacher logging in successfully will consume an attempt slot. A classroom of 20 teachers logging in at 8:00 AM from a shared school IP will trigger an immediate lockout, even though zero invalid passwords were submitted.
* **Separation of Concerns Required:**
  1. **Volume Limiter (Per-IP):** Must count **all incoming requests** immediately in middleware to protect the server from HTTP flood attacks and malformed JSON payloads.
  2. **Failed-Attempt Limiter (Per-Account):** Must increment **ONLY on authentication failures (`HTTP 401`)**. This requires listening to the Express response lifecycle:
     ```typescript
     res.on("finish", () => {
       if (res.statusCode === 401) {
         incrementFailedAccountAttempt(targetEmail, req.ip);
       }
     });
     ```
     Successful logins (`HTTP 200`) must **never** increment the failed-attempt counter and should clear existing penalty tallies for that user.

---

### 2.3. Account Lockout & Denial of Service (DoS) Vulnerability
* **The Vulnerability in Global Account Limiting:**
  * If the system enforces a strict global rule: *"Lock account after 10 failed attempts across all IPs"*, any malicious actor on the public internet can intentionally deny service to legitimate administrators.
  * **Attack Scenario:** An attacker writes a 5-line script sending 10 failed login requests targeting `principal@ilays.com` from a residential connection or mobile VPN.
  * **Impact:** The system locks `principal@ilays.com`. When the actual Principal attempts to log in from their school office with the correct password, they are rejected with `HTTP 429 Too Many Requests`.
  * **The attacker has converted a security defense into an unauthenticated remote Denial of Service tool.**
* **Safe Countermeasure (Composite IP + Account Scoping):**
  * The account-based limiter must be scoped to the specific originating client IP:
    $$\text{Rate Limit Key} = \text{Hash}(\text{Client\_IP} + \text{":"} + \text{Target\_Email})$$
  * **Result:** If an attacker at IP `198.51.100.5` fails 10 times attempting to guess the Principal's password, **only IP `198.51.100.5` is blocked** from attempting `principal@ilays.com`. The real Principal connecting from campus IP `203.0.113.50` can log in immediately with zero disruption.

---

### 2.4. Shared Proxy IP & Threshold Realistic Sizing
* **Evaluation of the Proposed "100 requests per 15 minutes":**
  * Under `trust proxy = 1`, all web traffic originating from the Vercel React SPA arrives at Render carrying the outbound IP of Vercel's edge server.
  * Furthermore, physical school branches (e.g., Sayid Campus, City Campus) connect hundreds of faculty and administrative devices behind a single campus NAT gateway (sharing one public IP).
  * **Monday Morning Peak Scenario:**
    * 60 teachers and staff members arrive on campus between 7:45 AM and 8:00 AM.
    * Each staff member logs into the portal. Some mistype passwords; others refresh sessions.
    * Total attempts from the campus IP: $60 \text{ users} \times 2 \approx 120 \text{ requests}$.
  * With an arbitrary limit of 100 requests per 15 minutes, **legitimate teachers arriving after 7:55 AM will receive HTTP 429 lockouts**.
* **Evidence-Based Threshold Calibration:**
  * A blind threshold of 100 requests per IP per 15 minutes is **insufficient for shared campus NATs and Vercel edge reverse-proxies**.
  * The perimeter IP threshold on `/api/v1/auth/login` must be set to at least **300 to 500 requests per 15 minutes per IP**, while the granular per-target lockout (`IP + Email`) is set tightly to **5 to 10 failed attempts per 15 minutes**.
  * This protects against high-speed bot flooding while granting sufficient headroom for shared networks.

---

### 2.5. In-Memory Store Eviction: The 20% Purge Bypass Flaw
* **The Flaw in Indiscriminate Bulk Eviction:**
  * The previous proposal suggested: *"When the Map reaches 10,000 entries, purge the oldest 20% of entries to protect memory."*
  * **Active Rate-Limit Bypass Exploit:**
    1. Attacker at IP `203.0.113.10` fails 10 login attempts and is blocked for 15 minutes (`count = 10`, `resetAt = now + 900s`).
    2. Attacker immediately sends 10,000 garbage requests with random generated emails (`fake1@test.com`, `fake2@test.com`, ...).
    3. The in-memory Map reaches 10,000 entries.
    4. The eviction algorithm blindly deletes the oldest 2,000 entries—**which includes the record blocking IP `203.0.113.10`**.
    5. The attacker's lockout is erased! The attacker resumes brute-forcing immediately.
* **Safer Memory Protection Strategy:**
  1. **Strict Expired-Only Pruning:** Never delete an entry whose penalty is still active (`now < record.resetAt`). Prune *only* expired records.
  2. **Bounded Key Normalization:** If a request contains an invalid, non-string, or malformed email, map it to a single static bucket (`"malformed_payload"`) rather than creating a new Map entry for every arbitrary string.
  3. **Fallback LRU Guardrail:** If memory reaches a critical ceiling despite pruning expired records, evict *only* unblocked entries (`count < max`) with the oldest access timestamps; **active blocks (`count >= max`) must remain locked**.

---

### 2.6. Trust Proxy Behavior & Verification Distinctions
* **Render Ingress Header Mechanics:**
  * Render's reverse proxy terminates client TLS and appends the connecting client's socket IP to `X-Forwarded-For`.
  * **Flutter Mobile Traffic:** Connects directly to Render $\implies$ `req.ip` resolves to the authentic mobile client IP.
  * **Vercel Traffic:** Connects from Vercel edge servers to Render $\implies$ `req.ip` resolves to Vercel's edge IP.
* **Elimination of Hubristic Terminology:**
  * Describing IP detection as *"mathematically impossible to spoof"* is formally retracted.
  * In distributed systems, IP spoofing defenses rely on the integrity of intermediate proxy headers. While `trust proxy = 1` prevents spoofing via forged `X-Forwarded-For` injection against Render's public edge, network-level spoofing (BGP routing hijacking, upstream CDN misconfiguration) can still occur. The configuration should be described as **hardened against client-side header injection**.
* **Simulated vs. Staging Verification:**
  * Local unit tests (`npx tsx --test`) mock HTTP headers in a local loopback environment. They verify that Express parses headers according to configured rules.
  * **They do NOT verify how Render's proprietary proxy layers format headers in production.** True verification requires inspecting live headers on an isolated Render staging deployment.

---

### 2.7. Rollback Safety Review
* **The Flaw in `git checkout HEAD`:**
  * The previous review suggested: `git checkout HEAD -- api/src/app.ts api/src/middleware/rateLimit.ts`.
  * **Danger:** If an engineer or subagent has unrelated, uncommitted edits in those files or adjacent directories, running a blanket checkout destroys uncommitted working-tree state without recovery.
* **Safe, Targeted Rollback Protocol:**
  1. Inspect status first: `git status --short`.
  2. Revert only the specific git commit created for Phase 1B using `git revert <commit-sha> --no-edit`.
  3. Validate TypeScript type-checking: `.\api\node_modules\.bin\tsc.cmd -p api/tsconfig.json --noEmit`.
  4. Run automated test suite to confirm operational restoration.

---

## 3. Summary of Unresolved Risks in Proposed Phase 1B

| Technical Area | Identified Risk / Design Flaw | Severity | Status |
| :--- | :--- | :--- | :--- |
| **Account Lockout** | Global email lockout allows unauthenticated attackers to remotely DoS legitimate administrators. | **CRITICAL** | **Unresolved in current spec** (Must be scoped to `IP + Email`). |
| **Store Eviction** | Purging the oldest 20% of entries allows attackers to wipe active blocks by flooding random keys. | **HIGH** | **Unresolved in current spec** (Must preserve active blocks). |
| **Middleware Timing** | Limiter runs before auth controller; increments on successful logins, locking out legitimate users. | **HIGH** | **Unresolved in current spec** (Must use `res.on('finish')` for 401s). |
| **Shared IP Ceiling** | 100 req / 15 min causes false lockouts on Vercel edge traffic and campus Wi-Fi networks. | **MEDIUM** | **Unresolved in current spec** (Must raise IP ceiling to 300–500). |
| **Multi-Instance Scale** | In-memory counters are process-local; bypassed if Render instances $> 1$. | **MEDIUM** | **Known architectural limitation** (Requires Redis in Phase 2). |

---

## 4. Final Technical Verdict

# **NOT READY FOR IMPLEMENTATION**

### Required Revisions Before Implementation Can Proceed:
1. **Redesign the Rate Limiter Middleware:** Refactor `createRateLimiter` to separate IP volume tracking from failed-attempt tracking, capturing `HTTP 401` failures via `res.on("finish")`.
2. **Eliminate the Denial of Service Vector:** Scope target account throttling to the composite pair `(Client_IP, Target_Email)` so attackers cannot lock out other users.
3. **Calibrate Shared Proxy Thresholds:** Raise the perimeter IP threshold to at least 300–500 requests per 15 minutes to accommodate Vercel reverse-proxy traffic and shared campus networks.
4. **Harden Memory Eviction:** Ensure the in-memory Map never purges actively blocked entries during cache maintenance.

---

### Status Notice

**Phase 1B technical review complete. Execution has STOPPED.**  
No implementation has occurred. Awaiting your instructions on resolving these design specifications.
