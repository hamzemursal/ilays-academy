import assert from "node:assert/strict";
import test from "node:test";
import { createApp } from "./app.js";
import { absoluteStoragePath } from "./lib/files.js";
import { createRateLimiter } from "./middleware/rateLimit.js";
import { errorHandler, HttpError } from "./middleware/error.js";
import { hashPassword, verifyPassword } from "./lib/passwords.js";

test("Production Security & Hardening Audit Suite", async (t) => {
  const app = createApp();
  const server = app.listen(0);
  const port = (server.address() as any).port;
  const base = `http://localhost:${port}`;

  try {
    // ------------------------------------------------------------------------
    // 1. Security Headers & Server Signature Masking
    // ------------------------------------------------------------------------
    await t.test("1. Security headers are present and X-Powered-By is hidden", async () => {
      const res = await fetch(`${base}/api/v1/health`);
      assert.equal(res.status, 200);

      // Masked signature
      assert.equal(res.headers.get("x-powered-by"), null, "X-Powered-By header must be suppressed");

      // Critical protection headers
      assert.equal(res.headers.get("x-content-type-options"), "nosniff", "MIME-sniffing prevention header must be present");
      assert.equal(res.headers.get("x-frame-options"), "SAMEORIGIN", "Clickjacking protection header must be present");
      assert.equal(res.headers.get("referrer-policy"), "strict-origin-when-cross-origin", "Referrer policy must be strict");
    });

    // ------------------------------------------------------------------------
    // 2. Directory Traversal Protection in File Storage
    // ------------------------------------------------------------------------
    await t.test("2. File storage rejects directory traversal attacks", () => {
      // Valid path inside storage
      const safe = absoluteStoragePath("documents/school-1/student-1/file.pdf");
      assert.ok(safe.includes("storage"));

      // Malicious traversal attempts
      assert.throws(
        () => absoluteStoragePath("../../etc/passwd"),
        /directory traversal detected/i,
        "Must throw error on directory traversal escape attempt"
      );

      assert.throws(
        () => absoluteStoragePath("../../../.env"),
        /directory traversal detected/i,
        "Must prevent reading root .env"
      );

      assert.throws(
        () => absoluteStoragePath("documents/../../package.json"),
        /directory traversal detected/i,
        "Must prevent escape via relative folder manipulation"
      );
    });

    // ------------------------------------------------------------------------
    // 3. Password Hashing & Robust Verification
    // ------------------------------------------------------------------------
    await t.test("3. Password hashing with Argon2 / cryptographic hash", async () => {
      const plain = "StrongP@ssw0rd2026!";
      const hash = await hashPassword(plain);
      assert.notEqual(plain, hash, "Hash must not equal plain text");
      assert.ok(hash.length > 20, "Hash must have sufficient entropy");

      const isValid = await verifyPassword(hash, plain);
      assert.equal(isValid, true, "Valid password verification must succeed");

      const isInvalid = await verifyPassword(hash, "WrongPassword123!");
      assert.equal(isInvalid, false, "Invalid password verification must fail");
    });

    // ------------------------------------------------------------------------
    // 4. Production Error Sanitization
    // ------------------------------------------------------------------------
    await t.test("4. Production error handler sanitizes internal exception messages", () => {
      const prevEnv = process.env.NODE_ENV;
      process.env.NODE_ENV = "production";

      let capturedStatus = 0;
      let capturedBody: any = null;

      const mockRes: any = {
        status(code: number) {
          capturedStatus = code;
          return this;
        },
        json(data: any) {
          capturedBody = data;
          return this;
        },
      };

      try {
        // Internal database connection error
        const internalErr = new Error("Connection lost to postgresql://secret_user:secret_pw@10.0.0.5:5432");
        errorHandler(internalErr, {} as any, mockRes, (() => {}) as any);

        assert.equal(capturedStatus, 500);
        assert.equal(capturedBody.message, "Internal server error.", "Production must never leak internal stack or DB connection strings");
      } finally {
        process.env.NODE_ENV = prevEnv;
      }
    });

    // ------------------------------------------------------------------------
    // 5. Rate Limiter Middleware Verification
    // ------------------------------------------------------------------------
    await t.test("5. Sliding-window rate limiter blocks excessive requests", () => {
      const prevEnv = process.env.NODE_ENV;
      process.env.NODE_ENV = "production"; // enable rate limiter

      try {
        const limiter = createRateLimiter({
          windowMs: 60000,
          max: 3,
          message: "Rate limit reached.",
          keyGenerator: () => "test-client-ip",
        });

        const req: any = { ip: "127.0.0.1", socket: {} };
        const res: any = {
          headers: {} as Record<string, any>,
          setHeader(name: string, val: any) {
            this.headers[name] = val;
          },
        };

        let lastError: any = null;
        const next = (err?: any) => {
          lastError = err || null;
        };

        // Reset and attempt 1: OK
        lastError = null;
        limiter(req, res, next);
        assert.equal(lastError, null);

        // Reset and attempt 2: OK
        lastError = null;
        limiter(req, res, next);
        assert.equal(lastError, null);

        // Reset and attempt 3: OK
        lastError = null;
        limiter(req, res, next);
        assert.equal(lastError, null);

        // Reset and attempt 4: Blocked with HTTP 429
        lastError = null;
        limiter(req, res, next);
        const errObj = lastError as any;
        assert.ok(errObj instanceof HttpError);
        assert.equal(errObj.status, 429);
        assert.equal(errObj.message, "Rate limit reached.");
        assert.ok(res.headers["Retry-After"] > 0);
      } finally {
        process.env.NODE_ENV = prevEnv;
      }
    });

  } finally {
    server.close();
  }
});
