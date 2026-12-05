import assert from "node:assert/strict";
import test from "node:test";
import { createApp } from "./app.js";
import { setMailTransportForTest, type MailMessage } from "./lib/mailer.js";
import { hashPassword } from "./lib/passwords.js";
import { prisma } from "./lib/prisma.js";
import { generateOtpCode, generateOtpSalt, hashOtp, hashResetToken, verifyOtpHash } from "./lib/recoveryCrypto.js";

test("recoveryCrypto generates 6-digit CSPRNG OTPs and verifies HMAC-SHA256 in constant time", () => {
  const otp = generateOtpCode();
  assert.match(otp, /^\d{6}$/);
  const salt = generateOtpSalt();
  const digest = hashOtp(otp, salt);
  assert.notEqual(digest, otp);
  assert.equal(verifyOtpHash(otp, salt, digest), true);
  assert.equal(verifyOtpHash("000000", salt, digest), otp === "000000");
});

test("Super Admin Email+OTP recovery, anti-enumeration, session revocation, and audit redaction", async (t) => {
  const app = createApp();
  const server = app.listen(0);
  const addr = server.address();
  const base = typeof addr === "object" && addr ? `http://127.0.0.1:${addr.port}` : "";

  const sentEmails: MailMessage[] = [];
  setMailTransportForTest({
    sendMail: async (msg) => {
      sentEmails.push(msg);
    },
  });

  const tag = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const superEmail = `sa-rec-${tag}@test.local`;
  const schoolAdminEmail = `admin-rec-${tag}@test.local`;
  const initialPass = "InitialSuper#2026";
  const nextPass = "RotatedSuper#2026";

  const superAdmin = await prisma.user.create({
    data: {
      email: superEmail,
      passwordHash: await hashPassword(initialPass),
      role: "SUPER_ADMIN",
      status: "ACTIVE",
      firstName: "Super",
      lastName: "Tester",
    },
  });

  const schoolAdmin = await prisma.user.create({
    data: {
      email: schoolAdminEmail,
      passwordHash: await hashPassword(initialPass),
      role: "SCHOOL_ADMIN",
      status: "ACTIVE",
      firstName: "Branch",
      lastName: "Admin",
    },
  });

  await prisma.refreshToken.create({
    data: {
      userId: superAdmin.id,
      tokenHash: hashResetToken(`refresh-${tag}`),
      expiresAt: new Date(Date.now() + 86400_000),
    },
  });

  t.after(async () => {
    setMailTransportForTest(null);
    server.close();
    await prisma.superAdminAlternativeRecoveryRequest.deleteMany({ where: { targetUserId: superAdmin.id } });
    await prisma.superAdminRecoveryChallenge.deleteMany({ where: { userId: superAdmin.id } });
    await prisma.refreshToken.deleteMany({ where: { userId: superAdmin.id } });
    await prisma.user.deleteMany({ where: { id: { in: [superAdmin.id, schoolAdmin.id] } } });
  });

  // 1. Anti-enumeration: non-existent & non-SuperAdmin emails return generic 200 without sending email
  const rUnknown = await fetch(`${base}/api/v1/auth/superadmin/recovery/request-otp`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: `nobody-${tag}@test.local` }),
  });
  assert.equal(rUnknown.status, 200);
  const rNonSuper = await fetch(`${base}/api/v1/auth/superadmin/recovery/request-otp`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: schoolAdminEmail }),
  });
  assert.equal(rNonSuper.status, 200);
  assert.equal(sentEmails.length, 0);

  // 2. Request OTP for real Super Admin
  const rReq = await fetch(`${base}/api/v1/auth/superadmin/recovery/request-otp`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: superEmail }),
  });
  assert.equal(rReq.status, 200);
  assert.equal(sentEmails.length, 1);

  const otpMatch = sentEmails[0].text.match(/\b(\d{6})\b/);
  assert.ok(otpMatch, "OTP email must contain 6-digit code");
  const otp = otpMatch[1];

  // Ensure DB does not store plaintext OTP
  const storedChallenge = await prisma.superAdminRecoveryChallenge.findFirst({
    where: { userId: superAdmin.id },
    orderBy: { createdAt: "desc" },
  });
  assert.ok(storedChallenge?.otpHash);
  assert.notEqual(storedChallenge.otpHash, otp);

  // 3. Wrong OTP increments attempts; valid OTP issues single-use reset token
  const rWrong = await fetch(`${base}/api/v1/auth/superadmin/recovery/verify-otp`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: superEmail, otp: otp === "111111" ? "222222" : "111111" }),
  });
  assert.equal(rWrong.status, 400);

  const rVerify = await fetch(`${base}/api/v1/auth/superadmin/recovery/verify-otp`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: superEmail, otp }),
  });
  assert.equal(rVerify.status, 200);
  const verifyBody = (await rVerify.json()) as { ok: boolean; resetToken: string };
  assert.ok(verifyBody.resetToken.length >= 20);

  // Reusing same OTP fails
  const rReuseOtp = await fetch(`${base}/api/v1/auth/superadmin/recovery/verify-otp`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: superEmail, otp }),
  });
  assert.equal(rReuseOtp.status, 400);

  // 4. Reusing previous password must be rejected without consuming resetToken
  const rSamePass = await fetch(`${base}/api/v1/auth/superadmin/recovery/reset-password`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ resetToken: verifyBody.resetToken, newPassword: initialPass }),
  });
  assert.equal(rSamePass.status, 400);

  // Complete password reset with a different password
  const rReset = await fetch(`${base}/api/v1/auth/superadmin/recovery/reset-password`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ resetToken: verifyBody.resetToken, newPassword: nextPass }),
  });
  assert.equal(rReset.status, 200);

  // Reusing resetToken fails
  const rReuseReset = await fetch(`${base}/api/v1/auth/superadmin/recovery/reset-password`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ resetToken: verifyBody.resetToken, newPassword: "AnotherPassword#1" }),
  });
  assert.equal(rReuseReset.status, 400);

  // Previous refresh tokens must be revoked
  const activeTokens = await prisma.refreshToken.count({
    where: { userId: superAdmin.id, revokedAt: null },
  });
  assert.equal(activeTokens, 0);

  // Security alert email must be sent
  assert.equal(sentEmails.length, 2);
  assert.match(sentEmails[1].subject, /Password Changed/i);

  // Audit events must exist and never contain OTP, resetToken, or passwords
  const auditEvents = await prisma.auditEvent.findMany({
    where: { actorUserId: superAdmin.id, action: { startsWith: "SUPERADMIN_RECOVERY_" } },
  });
  assert.ok(auditEvents.length >= 3);
  for (const ev of auditEvents) {
    assert.equal(ev.summary.includes(otp), false);
    assert.equal(ev.summary.includes(verifyBody.resetToken), false);
    assert.equal(ev.summary.includes(nextPass), false);
  }

  // 5. Role isolation: unauthenticated alternative recovery must fail with 401
  const rUnauthAlt = await fetch(`${base}/api/v1/auth/superadmin/recovery/alternative/request`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      targetEmail: superEmail,
      reason: "Unauthorized attempt test reason",
      verificationSummary: "Unauthorized verification summary",
    }),
  });
  assert.equal(rUnauthAlt.status, 401);
});
