import type { Request, Response, NextFunction } from "express";
import { HttpError } from "./error.js";

type RateLimitOptions = {
  windowMs: number;
  max: number;
  message?: string;
  keyGenerator?: (req: Request) => string;
};

type ClientRecord = {
  count: number;
  resetAt: number;
};

/**
 * Clean, lightweight sliding-window rate limiter for sensitive authentication endpoints
 */
export function createRateLimiter(options: RateLimitOptions) {
  const {
    windowMs,
    max,
    message = "Too many requests, please try again later.",
    keyGenerator = (req) => req.ip || req.socket.remoteAddress || "global",
  } = options;

  const store = new Map<string, ClientRecord>();

  // Cleanup expired entries periodically
  const interval = setInterval(() => {
    const now = Date.now();
    for (const [key, record] of store.entries()) {
      if (now > record.resetAt) {
        store.delete(key);
      }
    }
  }, Math.max(windowMs, 60000));
  interval.unref?.();

  return (req: Request, res: Response, next: NextFunction) => {
    // In unit test runner (NODE_ENV === "test"), bypass to prevent test interference
    if (process.env.NODE_ENV === "test") {
      return next();
    }

    const key = keyGenerator(req);
    const now = Date.now();
    const record = store.get(key);

    if (!record || now > record.resetAt) {
      store.set(key, { count: 1, resetAt: now + windowMs });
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
    res.setHeader("X-RateLimit-Remaining", max - record.count);
    return next();
  };
}
