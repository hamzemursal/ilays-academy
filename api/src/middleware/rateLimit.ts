import { createHash } from "node:crypto";
import type { Request, Response, NextFunction } from "express";
import { HttpError } from "./error.js";

export type RateLimitOptions = {
  windowMs: number;
  max: number;
  message?: string;
  keyGenerator?: (req: Request) => string;
  skipTestBypass?: boolean;
};

export type IpVolumeRateLimitOptions = {
  windowMs?: number;
  max?: number;
  message?: string;
  skipTestBypass?: boolean;
};

export type AccountAuthRateLimitOptions = {
  endpointName?: string;
  authWindowMs?: number;
  authMax?: number;
  skipTestBypass?: boolean;
};

export type DualTierAuthRateLimitOptions = {
  endpointName?: string;
  ipWindowMs?: number;
  ipMax?: number;
  authWindowMs?: number;
  authMax?: number;
  skipTestBypass?: boolean;
};

export type ClientRecord = {
  count: number;
  resetAt: number;
  lastAccessedAt: number;
  pending?: number;
  lastSuccessAt?: number;
};

export const MAX_STORE_SIZE = 10000;

/**
 * Normalizes email input safely and computes a truncated SHA-256 hash.
 * 
 * Input validation:
 * - Requires string type, non-empty, max 254 characters (RFC 5321 path limit), and '@' present.
 * - Trims whitespace and lowercases.
 * - Malformed, oversized, or non-string inputs map to static key "invalid" to prevent unbounded memory growth.
 * 
 * Privacy & Security limitations:
 * - Produces a 16-character hex hash (64 bits of entropy).
 * - Avoids storing raw email strings in memory keys or logs.
 * - Note: Truncated plain SHA-256 without a server-side secret provides input sanitization and privacy
 *   against casual log inspection, not cryptographic anonymity against targeted offline dictionary attacks.
 *   HMAC with a server-side secret is recommended for distributed production architectures.
 */
export function sanitizeAndHashEmail(rawEmail: unknown): string {
  if (typeof rawEmail !== "string") return "invalid";
  const cleaned = rawEmail.trim().toLowerCase();
  if (cleaned.length === 0 || cleaned.length > 254 || !cleaned.includes("@")) {
    return "invalid";
  }
  return createHash("sha256").update(cleaned).digest("hex").slice(0, 16);
}

/**
 * Bounded in-memory store with strict eviction rules:
 * 1. Expired records are pruned periodically or during eviction passes.
 * 2. Unblocked records (count < maxLimit && pending === 0) are evicted in LRU order.
 * 3. Active penalty records (count >= maxLimit && now < resetAt) and records with
 *    pending in-flight attempts (pending > 0) are IMMUNE to eviction.
 * 4. Capacity exhaustion policy: If the store is saturated with protected records and
 *    no safe eviction candidates exist, insertion is refused and returns false.
 *    The store strictly NEVER exceeds maxCapacity.
 */
export class BoundedRateLimitStore {
  private readonly store = new Map<string, ClientRecord>();
  private readonly maxCapacity: number;

  constructor(maxCapacity = MAX_STORE_SIZE) {
    this.maxCapacity = Math.max(1, maxCapacity);
  }

  get(key: string): ClientRecord | undefined {
    const record = this.store.get(key);
    if (record) {
      record.lastAccessedAt = Date.now();
    }
    return record;
  }

  set(key: string, record: ClientRecord, maxLimit = Infinity): boolean {
    const now = Date.now();
    record.lastAccessedAt = now;

    if (this.store.has(key)) {
      this.store.set(key, record);
      return true;
    }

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
  }

  delete(key: string): boolean {
    return this.store.delete(key);
  }

  size(): number {
    return this.store.size;
  }

  clear(): void {
    this.store.clear();
  }

  pruneExpired(now = Date.now()): void {
    for (const [key, record] of this.store.entries()) {
      if (now >= record.resetAt && (record.pending ?? 0) === 0) {
        this.store.delete(key);
      }
    }
  }

  private evict(now: number, maxLimit: number): void {
    // Pass 1: Prune strictly expired records
    this.pruneExpired(now);
    if (this.store.size < this.maxCapacity) return;

    // Pass 2: Evict unblocked, non-pending records in LRU order.
    // Active penalties and in-flight pending records are strictly protected.
    const candidates: Array<{ key: string; lastAccessedAt: number }> = [];
    for (const [key, record] of this.store.entries()) {
      const isPenalty = record.count >= maxLimit && now < record.resetAt;
      const isPending = (record.pending ?? 0) > 0;
      if (!isPenalty && !isPending) {
        candidates.push({ key, lastAccessedAt: record.lastAccessedAt });
      }
    }

    candidates.sort((a, b) => a.lastAccessedAt - b.lastAccessedAt);
    const needed = this.store.size - this.maxCapacity + 1;
    const evictCount = Math.min(candidates.length, needed);
    for (let i = 0; i < evictCount; i++) {
      this.store.delete(candidates[i].key);
    }
  }
}

/**
 * Standard sliding-window rate limiter
 */
export function createRateLimiter(options: RateLimitOptions) {
  const {
    windowMs,
    max,
    message = "Too many requests, please try again later.",
    keyGenerator = (req) => req.ip || req.socket.remoteAddress || "global",
    skipTestBypass = false,
  } = options;

  const store = new BoundedRateLimitStore();

  const interval = setInterval(() => {
    store.pruneExpired();
  }, Math.max(windowMs, 60000));
  interval.unref?.();

  return (req: Request, res: Response, next: NextFunction) => {
    if (process.env.NODE_ENV === "test" && !skipTestBypass) {
      return next();
    }

    const key = keyGenerator(req);
    const now = Date.now();
    const record = store.get(key);

    if (!record || now >= record.resetAt) {
      const inserted = store.set(key, { count: 1, resetAt: now + windowMs, lastAccessedAt: now }, max);
      if (!inserted) {
        res.setHeader("Retry-After", Math.ceil(windowMs / 1000));
        return next(new HttpError(429, message));
      }
      res.setHeader("X-RateLimit-Limit", max);
      res.setHeader("X-RateLimit-Remaining", max - 1);
      return next();
    }

    if (record.count >= max) {
      const retryAfterSec = Math.ceil((record.resetAt - now) / 1000);
      res.setHeader("Retry-After", retryAfterSec);
      res.setHeader("X-RateLimit-Limit", max);
      res.setHeader("X-RateLimit-Remaining", 0);
      return next(new HttpError(429, message));
    }

    record.count++;
    res.setHeader("X-RateLimit-Limit", max);
    res.setHeader("X-RateLimit-Remaining", Math.max(0, max - record.count));
    return next();
  };
}

/**
 * Tier 1: Per-IP Volume Limiter (Pre-Body-Parser safe)
 * Protects JSON parsing and API runtime from volumetric request flooding.
 */
export function createIpVolumeLimiter(options: IpVolumeRateLimitOptions = {}) {
  const {
    windowMs = 15 * 60 * 1000,
    max = 300,
    message = "Too many requests from this IP address. Please try again later.",
    skipTestBypass = false,
  } = options;

  const store = new BoundedRateLimitStore();

  const interval = setInterval(() => {
    store.pruneExpired();
  }, 60000);
  interval.unref?.();

  return (req: Request, res: Response, next: NextFunction) => {
    if (process.env.NODE_ENV === "test" && !skipTestBypass) {
      return next();
    }

    const clientIp = req.ip || req.socket.remoteAddress || "global";
    const now = Date.now();
    const key = `ip:vol:${clientIp}`;
    const record = store.get(key);

    if (!record || now >= record.resetAt) {
      const inserted = store.set(key, { count: 1, resetAt: now + windowMs, lastAccessedAt: now }, max);
      if (!inserted) {
        res.setHeader("Retry-After", Math.ceil(windowMs / 1000));
        return next(new HttpError(429, message));
      }
    } else {
      if (record.count >= max) {
        const retryAfterSec = Math.ceil((record.resetAt - now) / 1000);
        res.setHeader("Retry-After", retryAfterSec);
        res.setHeader("X-RateLimit-Limit", max);
        res.setHeader("X-RateLimit-Remaining", 0);
        return next(new HttpError(429, message));
      }
      record.count++;
    }

    res.setHeader("X-RateLimit-Limit", max);
    res.setHeader("X-RateLimit-Remaining", Math.max(0, max - (record ? record.count : 1)));
    return next();
  };
}

/**
 * Tier 2: Targeted Failed Authentication Limiter (IP + Account Hash)
 * Must be mounted post-body-parser so req.body.email is available.
 * 
 * Invariants:
 * 1. Counts ONLY completed HTTP 401 authentication failures.
 * 2. Resets failure count on HTTP 200 success.
 * 3. Ignores HTTP 400 (malformed request) and HTTP 500 (internal error).
 * 4. Tracks in-flight pending attempts to prevent concurrent brute-force bypasses.
 * 5. Lifecycle events (finish/close) guarded to decrement pending exactly once.
 * 6. Namespace separation via endpointName isolates /login from /set-password.
 */
export function createAccountAuthLimiter(options: AccountAuthRateLimitOptions = {}) {
  const {
    endpointName = "login",
    authWindowMs = 15 * 60 * 1000,
    authMax = 10,
    skipTestBypass = false,
  } = options;

  const authStore = new BoundedRateLimitStore();

  const interval = setInterval(() => {
    authStore.pruneExpired();
  }, 60000);
  interval.unref?.();

  return (req: Request, res: Response, next: NextFunction) => {
    if (process.env.NODE_ENV === "test" && !skipTestBypass) {
      return next();
    }

    const clientIp = req.ip || req.socket.remoteAddress || "global";
    const now = Date.now();
    const requestStartTime = now;
    const emailHash = sanitizeAndHashEmail(req.body?.email);
    const authKey = `auth:fail:${endpointName}:${clientIp}:${emailHash}`;
    let authRecord = authStore.get(authKey);

    if (!authRecord || now >= authRecord.resetAt) {
      authRecord = { count: 0, resetAt: now + authWindowMs, lastAccessedAt: now, pending: 0 };
      const inserted = authStore.set(authKey, authRecord, authMax);
      if (!inserted) {
        res.setHeader("Retry-After", Math.ceil(authWindowMs / 1000));
        return next(
          new HttpError(
            429,
            "Too many authentication attempts in progress. Please try again later.",
          ),
        );
      }
    }

    // Check 1: Active penalty check
    const isPenalized = authRecord.count >= authMax && now < authRecord.resetAt;
    if (isPenalized) {
      const retryAfterSec = Math.ceil((authRecord.resetAt - now) / 1000);
      res.setHeader("Retry-After", retryAfterSec);
      res.setHeader("X-RateLimit-Limit", authMax);
      res.setHeader("X-RateLimit-Remaining", 0);
      return next(
        new HttpError(
          429,
          "Too many failed login attempts for this account from your IP. Please try again in 15 minutes.",
        ),
      );
    }

    // Check 2: Concurrency check: in-flight pending + failed >= authMax
    const effectiveInFlight = authRecord.count + (authRecord.pending ?? 0);
    if (effectiveInFlight >= authMax) {
      const retryAfterSec = Math.ceil((authRecord.resetAt - now) / 1000);
      res.setHeader("Retry-After", retryAfterSec);
      res.setHeader("X-RateLimit-Limit", authMax);
      res.setHeader("X-RateLimit-Remaining", 0);
      return next(
        new HttpError(
          429,
          "Too many authentication attempts in progress. Please try again later.",
        ),
      );
    }

    // Increment in-flight pending attempts
    authRecord.pending = (authRecord.pending ?? 0) + 1;

    // Hook response completion with strict one-time execution guard
    let cleanupHandled = false;
    const handleCleanup = (isFinish: boolean) => {
      if (cleanupHandled) return;
      cleanupHandled = true;

      const current = authStore.get(authKey);
      if (!current) return;

      // Decrement pending count exactly once
      current.pending = Math.max(0, (current.pending ?? 1) - 1);

      if (isFinish) {
        if (res.statusCode === 200) {
          // Successful login: reset failure counter for this (IP, account) pair
          current.count = 0;
          current.lastSuccessAt = Date.now();
        } else if (res.statusCode === 401) {
          // Completed authentication failure: increment failed attempts
          // If request started before the most recent successful login, discard
          if (!current.lastSuccessAt || requestStartTime >= current.lastSuccessAt) {
            current.count++;
            if (current.count >= authMax) {
              current.resetAt = Date.now() + authWindowMs;
            }
          }
        }
        // Status codes 400 and 500 do NOT increment failed count
      }
    };

    res.once("finish", () => handleCleanup(true));
    res.once("close", () => handleCleanup(false));

    res.setHeader("X-RateLimit-Limit", authMax);
    res.setHeader("X-RateLimit-Remaining", Math.max(0, authMax - authRecord.count));
    return next();
  };
}

/**
 * Combined Dual-Tier Authentication Limiter
 * Chains Tier 1 (IP volume) and Tier 2 (Targeted account failure)
 */
export function createDualTierAuthLimiter(options: DualTierAuthRateLimitOptions = {}) {
  const {
    endpointName = "login",
    ipWindowMs = 15 * 60 * 1000,
    ipMax = 300,
    authWindowMs = 15 * 60 * 1000,
    authMax = 10,
    skipTestBypass = false,
  } = options;

  const ipLimiter = createIpVolumeLimiter({
    windowMs: ipWindowMs,
    max: ipMax,
    skipTestBypass,
  });

  const authLimiter = createAccountAuthLimiter({
    endpointName,
    authWindowMs,
    authMax,
    skipTestBypass,
  });

  return (req: Request, res: Response, next: NextFunction) => {
    ipLimiter(req, res, (err) => {
      if (err) return next(err);
      authLimiter(req, res, next);
    });
  };
}
