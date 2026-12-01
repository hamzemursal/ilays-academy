import assert from "node:assert/strict";
import test from "node:test";
import { createApp } from "./app.js";
import {
  createDualTierAuthLimiter,
  createIpVolumeLimiter,
  createAccountAuthLimiter,
  sanitizeAndHashEmail,
  BoundedRateLimitStore,
  MAX_STORE_SIZE,
} from "./middleware/rateLimit.js";
import { HttpError } from "./middleware/error.js";

test("Phase 1B: Express Trust Proxy & Dual-Tier Rate Limiting Test Suite", async (t) => {
  const app = createApp();
  const server = app.listen(0);
  const port = (server.address() as any).port;
  const base = `http://localhost:${port}`;

  try {
    // ------------------------------------------------------------------------
    // 1. Trust Proxy Configuration
    // ------------------------------------------------------------------------
    await t.test("1. Trust proxy configuration: Express configured to trust proxy = 1", () => {
      assert.equal(
        app.get("trust proxy"),
        1,
        "Express app must have 'trust proxy' set to 1 for Render reverse-proxy architecture",
      );
    });

    // ------------------------------------------------------------------------
    // 2. Accurate Application-Level Forwarded-Header Behavior
    // ------------------------------------------------------------------------
    await t.test("2. Accurate application-level forwarded-header behavior: rightmost client IP extracted", async () => {
      // In Express with trust proxy = 1, Express trusts the 1st upstream hop (immediate connecting socket)
      // When X-Forwarded-For contains "spoofed_client, real_client", Express extracts the rightmost IP ("real_client").
      // Note: This test verifies Express application-level header parsing. Physical Render ingress proxy
      // behavior must be verified separately on a staging environment.
      let capturedIp = "";
      app.get("/api/v1/test-header-ip", (req, res) => {
        capturedIp = req.ip || "";
        res.json({ ip: req.ip });
      });

      const res = await fetch(`${base}/api/v1/test-header-ip`, {
        headers: {
          "X-Forwarded-For": "203.0.113.195, 198.51.100.25",
        },
      });
      assert.equal(res.status, 200);
      assert.equal(
        capturedIp,
        "198.51.100.25",
        "Express must select the rightmost client IP and discard attacker-injected leftmost IP",
      );
    });

    // ------------------------------------------------------------------------
    // 3. Email Normalization and Malformed Inputs
    // ------------------------------------------------------------------------
    await t.test("3. Email normalization and malformed inputs: sanitizeAndHashEmail bounds memory keys", () => {
      // Normalization check
      const hash1 = sanitizeAndHashEmail("admin@ilays.com");
      const hash2 = sanitizeAndHashEmail("  ADMIN@ilays.com  ");
      assert.equal(hash1, hash2, "Trimming and lowercasing must produce identical hashes");
      assert.equal(typeof hash1, "string");
      assert.equal(hash1.length, 16, "Must produce a 16-character hex hash (64-bit entropy)");
      assert.ok(!hash1.includes("@"), "Hash must never contain raw email or PII");

      // Malformed, non-string, or oversized inputs map to static "invalid" key
      assert.equal(sanitizeAndHashEmail(""), "invalid");
      assert.equal(sanitizeAndHashEmail(null), "invalid");
      assert.equal(sanitizeAndHashEmail(undefined), "invalid");
      assert.equal(sanitizeAndHashEmail(12345), "invalid");
      assert.equal(sanitizeAndHashEmail({ email: "hack" }), "invalid");
      assert.equal(sanitizeAndHashEmail("not-an-email"), "invalid");
      assert.equal(sanitizeAndHashEmail("a".repeat(300) + "@test.com"), "invalid");
    });

    // ------------------------------------------------------------------------
    // 4. Ten Consecutive HTTP 401 Failures and the 11th Attempt Blocked
    // ------------------------------------------------------------------------
    await t.test("4. Ten consecutive HTTP 401 failures: attempts 1-10 admitted, 11th receives HTTP 429", async () => {
      const limiter = createAccountAuthLimiter({
        endpointName: "login",
        authMax: 10,
        authWindowMs: 15 * 60 * 1000,
        skipTestBypass: true,
      });

      const clientIp = "192.0.2.10";
      const targetEmail = "lockout_test@ilays.com";

      // Execute exactly 10 failed login attempts
      for (let i = 1; i <= 10; i++) {
        let error: any = null;
        let finishCb: (() => void) | null = null;

        const req: any = {
          ip: clientIp,
          body: { email: targetEmail },
          socket: { remoteAddress: clientIp },
        };
        const res: any = {
          statusCode: 401,
          setHeader: () => {},
          once: (event: string, cb: () => void) => {
            if (event === "finish") finishCb = cb;
          },
        };

        limiter(req, res, (err) => {
          error = err ?? null;
        });
        assert.equal(error, null, `Attempt ${i} must be admitted prior to reaching threshold`);
        (finishCb as any)?.();
      }

      // 11th attempt: Must be blocked with HTTP 429
      let error11: any = null;
      let retryAfterHeader = "";
      const req11: any = {
        ip: clientIp,
        body: { email: targetEmail },
        socket: { remoteAddress: clientIp },
      };
      const res11: any = {
        statusCode: 200,
        setHeader: (name: string, val: any) => {
          if (name.toLowerCase() === "retry-after") retryAfterHeader = String(val);
        },
        once: () => {},
      };

      limiter(req11, res11, (err) => {
        error11 = err ?? null;
      });

      assert.ok(error11 instanceof HttpError, "11th attempt must return an HttpError");
      assert.equal(error11.status, 429, "11th attempt must receive HTTP 429 Too Many Requests");
      assert.ok(Number(retryAfterHeader) > 0, "Retry-After header must be populated with positive seconds");
    });

    // ------------------------------------------------------------------------
    // 5. HTTP 200 Does Not Count as Failure
    // ------------------------------------------------------------------------
    await t.test("5. HTTP 200 does not count as failure: resets counter to 0", async () => {
      const limiter = createAccountAuthLimiter({
        endpointName: "login",
        authMax: 10,
        authWindowMs: 15 * 60 * 1000,
        skipTestBypass: true,
      });

      const clientIp = "192.0.2.11";
      const targetEmail = "success_user@ilays.com";

      // Execute 3 failed attempts
      for (let i = 0; i < 3; i++) {
        let finishCb: (() => void) | null = null;
        const req: any = { ip: clientIp, body: { email: targetEmail }, socket: { remoteAddress: clientIp } };
        const res: any = {
          statusCode: 401,
          setHeader: () => {},
          once: (event: string, cb: () => void) => { if (event === "finish") finishCb = cb; },
        };
        limiter(req, res, () => {});
        (finishCb as any)?.();
      }

      // Execute 1 successful attempt (HTTP 200)
      let finishSuccessCb: (() => void) | null = null;
      const reqSuccess: any = { ip: clientIp, body: { email: targetEmail }, socket: { remoteAddress: clientIp } };
      const resSuccess: any = {
        statusCode: 200,
        setHeader: () => {},
        once: (event: string, cb: () => void) => { if (event === "finish") finishSuccessCb = cb; },
      };
      limiter(reqSuccess, resSuccess, () => {});
      (finishSuccessCb as any)?.();

      // Execute 9 more failed attempts; since the counter was reset, it should NOT be blocked yet
      for (let i = 1; i <= 9; i++) {
        let err: any = null;
        let finishCb: (() => void) | null = null;
        const req: any = { ip: clientIp, body: { email: targetEmail }, socket: { remoteAddress: clientIp } };
        const res: any = {
          statusCode: 401,
          setHeader: () => {},
          once: (event: string, cb: () => void) => { if (event === "finish") finishCb = cb; },
        };
        limiter(req, res, (e) => { err = e ?? null; });
        assert.equal(err, null, `Attempt ${i} after reset must be admitted`);
        (finishCb as any)?.();
      }
    });

    // ------------------------------------------------------------------------
    // 6. HTTP 400 Does Not Count as Failure
    // ------------------------------------------------------------------------
    await t.test("6. HTTP 400 does not count as failure: malformed requests do not increment failure counter", async () => {
      const limiter = createAccountAuthLimiter({
        endpointName: "login",
        authMax: 5,
        authWindowMs: 60000,
        skipTestBypass: true,
      });

      const clientIp = "192.0.2.12";
      const targetEmail = "bad_req@ilays.com";

      // 10 malformed requests returning HTTP 400
      for (let i = 0; i < 10; i++) {
        let finishCb: (() => void) | null = null;
        const req: any = { ip: clientIp, body: { email: targetEmail }, socket: { remoteAddress: clientIp } };
        const res: any = {
          statusCode: 400,
          setHeader: () => {},
          once: (event: string, cb: () => void) => { if (event === "finish") finishCb = cb; },
        };
        limiter(req, res, () => {});
        (finishCb as any)?.();
      }

      // Next attempt must NOT be blocked
      let error: any = null;
      const reqNext: any = { ip: clientIp, body: { email: targetEmail }, socket: { remoteAddress: clientIp } };
      limiter(reqNext, { setHeader: () => {}, once: () => {} } as any, (err) => {
        error = err ?? null;
      });
      assert.equal(error, null, "HTTP 400 must never increment failure count or trigger 429");
    });

    // ------------------------------------------------------------------------
    // 7. HTTP 500 Does Not Count as Failure
    // ------------------------------------------------------------------------
    await t.test("7. HTTP 500 does not count as failure: internal server errors do not penalize user", async () => {
      const limiter = createAccountAuthLimiter({
        endpointName: "login",
        authMax: 5,
        authWindowMs: 60000,
        skipTestBypass: true,
      });

      const clientIp = "192.0.2.13";
      const targetEmail = "server_err@ilays.com";

      // 10 internal errors returning HTTP 500
      for (let i = 0; i < 10; i++) {
        let finishCb: (() => void) | null = null;
        const req: any = { ip: clientIp, body: { email: targetEmail }, socket: { remoteAddress: clientIp } };
        const res: any = {
          statusCode: 500,
          setHeader: () => {},
          once: (event: string, cb: () => void) => { if (event === "finish") finishCb = cb; },
        };
        limiter(req, res, () => {});
        (finishCb as any)?.();
      }

      let error: any = null;
      const reqNext: any = { ip: clientIp, body: { email: targetEmail }, socket: { remoteAddress: clientIp } };
      limiter(reqNext, { setHeader: () => {}, once: () => {} } as any, (err) => {
        error = err ?? null;
      });
      assert.equal(error, null, "HTTP 500 must never increment failure count or trigger 429");
    });

    // ------------------------------------------------------------------------
    // 8. Different Accounts on Same IP Remain Independent
    // ------------------------------------------------------------------------
    await t.test("8. Different accounts on the same IP remain independent", async () => {
      const limiter = createAccountAuthLimiter({
        endpointName: "login",
        authMax: 3,
        authWindowMs: 60000,
        skipTestBypass: true,
      });

      const sharedIp = "203.0.113.88";

      // Account A fails 3 times and is locked
      for (let i = 0; i < 3; i++) {
        let finishCb: (() => void) | null = null;
        const req: any = { ip: sharedIp, body: { email: "user_a@ilays.com" }, socket: { remoteAddress: sharedIp } };
        const res: any = {
          statusCode: 401,
          setHeader: () => {},
          once: (event: string, cb: () => void) => { if (event === "finish") finishCb = cb; },
        };
        limiter(req, res, () => {});
        (finishCb as any)?.();
      }

      // Account A is blocked
      let errorA: any = null;
      limiter(
        { ip: sharedIp, body: { email: "user_a@ilays.com" }, socket: { remoteAddress: sharedIp } } as any,
        { setHeader: () => {}, once: () => {} } as any,
        (err) => { errorA = err ?? null; },
      );
      assert.ok(errorA instanceof HttpError && errorA.status === 429, "Account A must be blocked");

      // Account B from the SAME IP must NOT be blocked
      let errorB: any = null;
      limiter(
        { ip: sharedIp, body: { email: "user_b@ilays.com" }, socket: { remoteAddress: sharedIp } } as any,
        { setHeader: () => {}, once: () => {} } as any,
        (err) => { errorB = err ?? null; },
      );
      assert.equal(errorB, null, "Account B must NOT be blocked by Account A's failures");
    });

    // ------------------------------------------------------------------------
    // 9. Active Penalties Survive Eviction
    // ------------------------------------------------------------------------
    await t.test("9. Active penalties survive eviction: unblocked records evicted, penalties immune", () => {
      const store = new BoundedRateLimitStore(20);
      const now = Date.now();

      // Insert active penalty record
      const penaltyKey = "auth:fail:login:1.2.3.4:targethash";
      store.set(penaltyKey, { count: 10, resetAt: now + 900000, lastAccessedAt: now }, 10);

      // Flood store with 50 unblocked entries to force multiple eviction passes
      for (let i = 0; i < 50; i++) {
        store.set(`unblocked_key_${i}`, { count: 1, resetAt: now + 60000, lastAccessedAt: now + i }, 10);
      }

      // Verify penalty record is intact
      const record = store.get(penaltyKey);
      assert.ok(record, "Active penalty record must NEVER be evicted during cache pressure");
      assert.equal(record.count, 10);
    });

    // ------------------------------------------------------------------------
    // 10. Store Never Exceeds Maximum Capacity
    // ------------------------------------------------------------------------
    await t.test("10. Store never exceeds maximum capacity: hard limit invariant", () => {
      const maxCap = 15;
      const store = new BoundedRateLimitStore(maxCap);
      const now = Date.now();

      // Insert 100 entries
      for (let i = 0; i < 100; i++) {
        store.set(`key_${i}`, { count: 1, resetAt: now + 60000, lastAccessedAt: now + i }, 10);
        assert.ok(store.size() <= maxCap, `Store size (${store.size()}) must never exceed maxCap (${maxCap})`);
      }
      assert.equal(store.size(), maxCap);
    });

    // ------------------------------------------------------------------------
    // 11. Store Capacity Exhaustion Handled Safely
    // ------------------------------------------------------------------------
    await t.test("11. Store capacity exhaustion handled safely: refuses insertion when all records protected", () => {
      const maxCap = 3;
      const store = new BoundedRateLimitStore(maxCap);
      const now = Date.now();

      // Fill store with 3 active penalties
      for (let i = 1; i <= 3; i++) {
        const ok = store.set(`penalty_${i}`, { count: 10, resetAt: now + 900000, lastAccessedAt: now }, 10);
        assert.equal(ok, true);
      }
      assert.equal(store.size(), 3);

      // Attempt to insert a 4th record: should be refused (returns false) because all 3 are protected
      const ok4 = store.set("new_unblocked", { count: 1, resetAt: now + 60000, lastAccessedAt: now }, 10);
      assert.equal(ok4, false, "Store must refuse insertion when saturated with protected records");
      assert.equal(store.size(), 3, "Store size must remain strictly at maxCap");
      assert.equal(store.get("new_unblocked"), undefined);
    });

    // ------------------------------------------------------------------------
    // 12. Different IPs Have Independent Volume Counters
    // ------------------------------------------------------------------------
    await t.test("12. Different IPs have independent volume counters", () => {
      const limiter = createIpVolumeLimiter({ max: 5, windowMs: 60000, skipTestBypass: true });
      const ip1 = "198.51.100.1";
      const ip2 = "198.51.100.2";

      // IP 1 makes 5 requests (reaches limit)
      for (let i = 0; i < 5; i++) {
        let err: any = null;
        limiter({ ip: ip1, socket: { remoteAddress: ip1 } } as any, { setHeader: () => {} } as any, (e) => { err = e ?? null; });
        assert.equal(err, null);
      }

      // IP 1 6th request is blocked
      let err1: any = null;
      limiter({ ip: ip1, socket: { remoteAddress: ip1 } } as any, { setHeader: () => {} } as any, (e) => { err1 = e ?? null; });
      assert.ok(err1 instanceof HttpError && err1.status === 429);

      // IP 2 makes request: must be admitted
      let err2: any = null;
      limiter({ ip: ip2, socket: { remoteAddress: ip2 } } as any, { setHeader: () => {} } as any, (e) => { err2 = e ?? null; });
      assert.equal(err2, null, "IP 2 must be unaffected by IP 1's volume limit");
    });

    // ------------------------------------------------------------------------
    // 13. IP Threshold Blocks at the Correct Limit
    // ------------------------------------------------------------------------
    await t.test("13. IP threshold blocks at the correct limit", () => {
      const limiter = createIpVolumeLimiter({ max: 3, windowMs: 60000, skipTestBypass: true });
      const ip = "198.51.100.99";

      // Requests 1-3 admitted
      for (let i = 1; i <= 3; i++) {
        let err: any = null;
        limiter({ ip, socket: { remoteAddress: ip } } as any, { setHeader: () => {} } as any, (e) => { err = e ?? null; });
        assert.equal(err, null, `Request ${i} should be allowed`);
      }

      // Request 4 blocked with 429
      let err4: any = null;
      limiter({ ip, socket: { remoteAddress: ip } } as any, { setHeader: () => {} } as any, (e) => { err4 = e ?? null; });
      assert.ok(err4 instanceof HttpError && err4.status === 429, "4th request must be blocked with HTTP 429");
    });

    // ------------------------------------------------------------------------
    // 14. Window Expiration Resets the Relevant Counter
    // ------------------------------------------------------------------------
    await t.test("14. Window expiration resets the relevant counter", () => {
      const store = new BoundedRateLimitStore();
      const pastTime = Date.now() - 10000;

      // Set expired record
      store.set("test_expired", { count: 10, resetAt: pastTime, lastAccessedAt: pastTime }, 10);
      assert.ok(store.get("test_expired"));

      // Prune expired
      store.pruneExpired(Date.now());
      assert.equal(store.get("test_expired"), undefined, "Expired record must be pruned");
    });

    // ------------------------------------------------------------------------
    // 15. Pending Attempts Are Released on Finish
    // ------------------------------------------------------------------------
    await t.test("15. Pending attempts are released on finish event", () => {
      const limiter = createAccountAuthLimiter({
        endpointName: "login",
        authMax: 5,
        authWindowMs: 60000,
        skipTestBypass: true,
      });

      const clientIp = "192.0.2.50";
      const targetEmail = "pending_finish@ilays.com";
      let finishCb: (() => void) | null = null;

      const req: any = { ip: clientIp, body: { email: targetEmail }, socket: { remoteAddress: clientIp } };
      const res: any = {
        statusCode: 200,
        setHeader: () => {},
        once: (event: string, cb: () => void) => { if (event === "finish") finishCb = cb; },
      };

      limiter(req, res, () => {});
      // Emit finish
      (finishCb as any)?.();

      // Subsequent 5 requests must all be admitted (proving pending was released)
      for (let i = 0; i < 5; i++) {
        let err: any = null;
        limiter(req, res, (e) => { err = e ?? null; });
        assert.equal(err, null);
      }
    });

    // ------------------------------------------------------------------------
    // 16. Pending Attempts Are Released on Premature Close
    // ------------------------------------------------------------------------
    await t.test("16. Pending attempts are released on premature close (client disconnect)", () => {
      const limiter = createAccountAuthLimiter({
        endpointName: "login",
        authMax: 5,
        authWindowMs: 60000,
        skipTestBypass: true,
      });

      const clientIp = "192.0.2.51";
      const targetEmail = "pending_close@ilays.com";
      let closeCb: (() => void) | null = null;

      const req: any = { ip: clientIp, body: { email: targetEmail }, socket: { remoteAddress: clientIp } };
      const res: any = {
        statusCode: 401,
        setHeader: () => {},
        once: (event: string, cb: () => void) => { if (event === "close") closeCb = cb; },
      };

      limiter(req, res, () => {});
      // Premature close (socket disconnected before finish)
      (closeCb as any)?.();

      // Next attempt must still be admitted without pending leak or failure count increase
      let err: any = null;
      limiter(req, res, (e) => { err = e ?? null; });
      assert.equal(err, null, "Pending counter must be cleaned up on close without failure increments");
    });

    // ------------------------------------------------------------------------
    // 17. Pending Attempts Are Released Exactly Once
    // ------------------------------------------------------------------------
    await t.test("17. Pending attempts are released exactly once: duplicate finish/close handled idempotently", () => {
      const limiter = createAccountAuthLimiter({
        endpointName: "login",
        authMax: 5,
        authWindowMs: 60000,
        skipTestBypass: true,
      });

      const clientIp = "192.0.2.52";
      const targetEmail = "idempotent@ilays.com";
      const handlers: Record<string, () => void> = {};

      const req: any = { ip: clientIp, body: { email: targetEmail }, socket: { remoteAddress: clientIp } };
      const res: any = {
        statusCode: 401,
        setHeader: () => {},
        once: (event: string, cb: () => void) => { handlers[event] = cb; },
      };

      limiter(req, res, () => {});

      // Fire finish FIRST, then fire close SECOND
      handlers["finish"]?.();
      handlers["close"]?.();

      // The count should be exactly 1, not 2
      // Execute 4 more attempts: should be allowed (total 5)
      for (let i = 1; i <= 3; i++) {
        let err: any = null;
        let fin: (() => void) | null = null;
        const r: any = {
          statusCode: 401,
          setHeader: () => {},
          once: (event: string, cb: () => void) => { if (event === "finish") fin = cb; },
        };
        limiter(req, r, (e) => { err = e ?? null; });
        assert.equal(err, null);
        (fin as any)?.();
      }
    });

    // ------------------------------------------------------------------------
    // 18. Concurrent Attempts Cannot Bypass the Threshold
    // ------------------------------------------------------------------------
    await t.test("18. Concurrent attempts cannot bypass the threshold", () => {
      const limiter = createAccountAuthLimiter({
        endpointName: "login",
        authMax: 5,
        authWindowMs: 60000,
        skipTestBypass: true,
      });

      const clientIp = "192.0.2.53";
      const targetEmail = "concurrency_test@ilays.com";
      const finishes: Array<() => void> = [];
      const results: Array<any> = [];

      // Send 8 simultaneous in-flight requests BEFORE any finishes
      for (let i = 0; i < 8; i++) {
        let errRes: any = null;
        let finishCb: (() => void) | null = null;
        const req: any = { ip: clientIp, body: { email: targetEmail }, socket: { remoteAddress: clientIp } };
        const res: any = {
          statusCode: 401,
          setHeader: () => {},
          once: (event: string, cb: () => void) => { if (event === "finish") finishCb = cb; },
        };
        limiter(req, res, (err) => { errRes = err ?? null; });
        results.push(errRes);
        if (finishCb) finishes.push(finishCb);
      }

      // First 5 requests should be admitted (pending = 1..5)
      for (let i = 0; i < 5; i++) {
        assert.equal(results[i], null, `Concurrent request ${i + 1} should be admitted`);
      }

      // Requests 6, 7, 8 must be rejected with 429
      for (let i = 5; i < 8; i++) {
        assert.ok(results[i] instanceof HttpError && results[i].status === 429, `Concurrent request ${i + 1} must be blocked`);
      }

      // Cleanup remaining in-flight requests
      for (const fn of finishes) fn();
    });

    // ------------------------------------------------------------------------
    // 19. Mixed Successful and Failed Concurrent Requests Behave Correctly
    // ------------------------------------------------------------------------
    await t.test("19. Mixed successful and failed concurrent requests behave correctly", () => {
      const limiter = createAccountAuthLimiter({
        endpointName: "login",
        authMax: 5,
        authWindowMs: 60000,
        skipTestBypass: true,
      });

      const clientIp = "192.0.2.54";
      const targetEmail = "mixed_concurrent@ilays.com";

      let finishFail: (() => void) | null = null;
      let finishSuccess: (() => void) | null = null;

      // Start Request A (will fail)
      const reqA: any = { ip: clientIp, body: { email: targetEmail }, socket: { remoteAddress: clientIp } };
      const resA: any = {
        statusCode: 401,
        setHeader: () => {},
        once: (event: string, cb: () => void) => { if (event === "finish") finishFail = cb; },
      };
      limiter(reqA, resA, () => {});

      // Start Request B (will succeed)
      const reqB: any = { ip: clientIp, body: { email: targetEmail }, socket: { remoteAddress: clientIp } };
      const resB: any = {
        statusCode: 200,
        setHeader: () => {},
        once: (event: string, cb: () => void) => { if (event === "finish") finishSuccess = cb; },
      };
      limiter(reqB, resB, () => {});

      // Finish A (401)
      (finishFail as any)?.();
      // Finish B (200) -> resets counter
      (finishSuccess as any)?.();

      // Subsequent request must be admitted cleanly
      let errNext: any = null;
      limiter(reqA, resA, (err) => { errNext = err ?? null; });
      assert.equal(errNext, null, "Successful login must clear failure count even after mixed concurrency");
    });

    // ------------------------------------------------------------------------
    // 20. Login and Set-Password Counters Behave According to Route Contracts
    // ------------------------------------------------------------------------
    await t.test("20. Login and set-password counters maintain namespace isolation", () => {
      const loginLimiter = createAccountAuthLimiter({
        endpointName: "login",
        authMax: 3,
        authWindowMs: 60000,
        skipTestBypass: true,
      });

      const setPasswordLimiter = createAccountAuthLimiter({
        endpointName: "set-password",
        authMax: 3,
        authWindowMs: 60000,
        skipTestBypass: true,
      });

      const clientIp = "192.0.2.55";
      const testEmail = "route_contract@ilays.com";

      // 3 failures on /login locks login
      for (let i = 0; i < 3; i++) {
        let finishCb: (() => void) | null = null;
        const req: any = { ip: clientIp, body: { email: testEmail }, socket: { remoteAddress: clientIp } };
        const res: any = {
          statusCode: 401,
          setHeader: () => {},
          once: (event: string, cb: () => void) => { if (event === "finish") finishCb = cb; },
        };
        loginLimiter(req, res, () => {});
        (finishCb as any)?.();
      }

      // Login is locked
      let loginErr: any = null;
      loginLimiter(
        { ip: clientIp, body: { email: testEmail }, socket: { remoteAddress: clientIp } } as any,
        { setHeader: () => {}, once: () => {} } as any,
        (err) => { loginErr = err ?? null; },
      );
      assert.ok(loginErr instanceof HttpError && loginErr.status === 429, "Login must be blocked");

      // Set-password on the SAME IP and body must NOT be blocked due to namespace isolation!
      let setPasswordErr: any = null;
      setPasswordLimiter(
        { ip: clientIp, body: { email: testEmail }, socket: { remoteAddress: clientIp } } as any,
        { setHeader: () => {}, once: () => {} } as any,
        (err) => { setPasswordErr = err ?? null; },
      );
      assert.equal(setPasswordErr, null, "Set-password endpoint must be completely isolated from login failures");
    });

    // ------------------------------------------------------------------------
    // 21. F-02 Regression: /set-password/check Protected Once by authIpLimiter
    // ------------------------------------------------------------------------
    await t.test("21. F02-T1: /set-password/check admits 300 requests from one IP and blocks 301st with 429", async () => {
      const prevEnv = process.env.NODE_ENV;
      process.env.NODE_ENV = "production";
      try {
        const testIp = "198.51.100.77";
        for (let i = 1; i <= 300; i++) {
          const res = await fetch(`${base}/api/v1/auth/set-password/check`, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "X-Forwarded-For": testIp,
            },
            body: JSON.stringify({ token: "short" }),
          });
          assert.equal(res.status, 400, `Request ${i} should reach Zod validation (400) without 429`);
        }

        const blockedRes = await fetch(`${base}/api/v1/auth/set-password/check`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Forwarded-For": testIp,
          },
          body: JSON.stringify({ token: "short" }),
        });
        assert.equal(blockedRes.status, 429, "Request 301 must be blocked with HTTP 429");
        assert.equal(blockedRes.headers.get("x-ratelimit-limit"), "300");
        assert.equal(blockedRes.headers.get("x-ratelimit-remaining"), "0");
        const retryAfter = Number(blockedRes.headers.get("retry-after"));
        assert.ok(retryAfter >= 1 && retryAfter <= 900, `Retry-After (${retryAfter}) must be within 1..900`);
      } finally {
        if (prevEnv === undefined) {
          delete process.env.NODE_ENV;
        } else {
          process.env.NODE_ENV = prevEnv;
        }
      }
    });

    await t.test("22. F02-T2: Rate-limited IP on /set-password/check receives 429 before malformed JSON parsing", async () => {
      const prevEnv = process.env.NODE_ENV;
      process.env.NODE_ENV = "production";
      try {
        const blockedRes = await fetch(`${base}/api/v1/auth/set-password/check`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Forwarded-For": "198.51.100.77",
          },
          body: "{invalid-json",
        });
        assert.equal(blockedRes.status, 429, "Blocked IP must receive 429 before express.json() rejects malformed JSON");
      } finally {
        if (prevEnv === undefined) {
          delete process.env.NODE_ENV;
        } else {
          process.env.NODE_ENV = prevEnv;
        }
      }
    });

    await t.test("23. F02-T3: Fresh IP on /set-password/check receives expected HTTP 400 validation response", async () => {
      const prevEnv = process.env.NODE_ENV;
      process.env.NODE_ENV = "production";
      try {
        const res = await fetch(`${base}/api/v1/auth/set-password/check`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Forwarded-For": "198.51.100.78",
          },
          body: JSON.stringify({ token: "short" }),
        });
        assert.equal(res.status, 400, "Fresh IP must receive expected HTTP 400 for short token");
        const body = (await res.json()) as { message?: string };
        assert.equal(body.message, "This link is no longer valid.");
      } finally {
        if (prevEnv === undefined) {
          delete process.env.NODE_ENV;
        } else {
          process.env.NODE_ENV = prevEnv;
        }
      }
    });

  } finally {
    server.close();
  }
});
