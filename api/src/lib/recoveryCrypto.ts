import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { config } from "../config.js";

/**
 * Generates a cryptographically secure 6-digit OTP using Node's CSPRNG.
 */
export function generateOtpCode(): string {
  return String(randomInt(100000, 1000000));
}

/**
 * Generates a 128-bit random per-challenge salt.
 */
export function generateOtpSalt(): string {
  return randomBytes(16).toString("hex");
}

/**
 * Hashes an OTP with HMAC-SHA256 keyed by the server secret and per-challenge salt.
 * Plaintext OTPs are never stored in the database or audit logs.
 */
export function hashOtp(otp: string, salt: string): string {
  return createHmac("sha256", config.jwtAccessSecret)
    .update(`${salt}:${otp.trim()}`)
    .digest("hex");
}

/**
 * Constant-time verification of a user-submitted OTP against a stored HMAC-SHA256 hash.
 */
export function verifyOtpHash(otp: string, salt: string, expectedHash: string): boolean {
  if (!otp || !salt || !expectedHash) return false;
  const computed = hashOtp(otp, salt);
  const a = Buffer.from(computed, "hex");
  const b = Buffer.from(expectedHash, "hex");
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

/**
 * Generates a single-use, cryptographically random reset token and its SHA-256 hash.
 */
export function generateResetToken(): { token: string; tokenHash: string } {
  const token = randomBytes(32).toString("base64url");
  const tokenHash = hashResetToken(token);
  return { token, tokenHash };
}

/**
 * Hashes a reset token with SHA-256 for database lookup and storage.
 */
export function hashResetToken(token: string): string {
  return createHash("sha256").update(token.trim()).digest("hex");
}
