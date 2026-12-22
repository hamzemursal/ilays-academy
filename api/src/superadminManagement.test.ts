import assert from "node:assert/strict";
import test from "node:test";
import type { AddressInfo } from "node:net";
import { createApp } from "./app.js";
import { setMailTransportForTest, type MailMessage } from "./lib/mailer.js";
import { hashPassword } from "./lib/passwords.js";
import { prisma } from "./lib/prisma.js";
import { hashRefreshToken, signAccessToken } from "./lib/tokens.js";

function extractSetPasswordToken(text: string): string {
  const match = text.match(/\/set-password\/([A-Za-z0-9_-]+)/i);
  assert.ok(match && match[1], `Expected /set-password/:token link in email, got:\n${text}`);
  return match[1];
}

test("Stage B: Super Admin Account Management, Secure Invitation & Safeguards", { timeout: 30000 }, async () => {
  const app = createApp();
  const server = app.listen(0);
  const port = (server.address() as AddressInfo).port;
  const baseUrl = `http://127.0.0.1:${port}`;

  const runId = `${Date.now()}_${Math.floor(Math.random() * 10000)}`;
  const sentEmails: Array<MailMessage & { from: string }> = [];
  let failNextEmail = false;

  setMailTransportForTest({
    sendMail: async (msg) => {
      if (failNextEmail) {
        failNextEmail = false;
        throw new Error("Simulated SMTP failure");
      }
      sentEmails.push(msg);
      return { messageId: `test-${sentEmails.length}` };
    },
  });

  const createdUserIds: string[] = [];

  try {
    const primaryPassword = "PrimarySuperPass#123";
    const primaryAdmin = await prisma.user.create({
      data: {
        email: `sa-primary-${runId}@test.emp`,
        passwordHash: await hashPassword(primaryPassword),
        role: "SUPER_ADMIN",
        status: "ACTIVE",
        firstName: "Primary",
        lastName: "Admin",
        schoolId: null,
        isDemo: false,
      },
    });
    createdUserIds.push(primaryAdmin.id);

    const nonSuperAdmin = await prisma.user.create({
      data: {
        email: `teacher-actor-${runId}@test.emp`,
        passwordHash: await hashPassword("TeacherPass#123"),
        role: "TEACHER",
        status: "ACTIVE",
        firstName: "Test",
        lastName: "Teacher",
        schoolId: null,
        isDemo: false,
      },
    });
    createdUserIds.push(nonSuperAdmin.id);

    const primaryCookie = `emp_access=${signAccessToken({
      sub: primaryAdmin.id,
      role: "SUPER_ADMIN",
      schoolId: null,
    })}`;
    const teacherCookie = `emp_access=${signAccessToken({
      sub: nonSuperAdmin.id,
      role: "TEACHER",
      schoolId: null,
    })}`;

    // 1. Unauthorized invitation rejection (non-SUPER_ADMIN)
    const unauthRes = await fetch(`${baseUrl}/api/v1/superadmin/super-admins/invite`, {
      method: "POST",
      headers: { "content-type": "application/json", cookie: teacherCookie },
      body: JSON.stringify({
        firstName: "Blocked",
        lastName: "User",
        email: `blocked-${runId}@test.emp`,
      }),
    });
    assert.equal(unauthRes.status, 403);

    // 2. Authorized Super Admin invitation (email delivery success)
    const invitedEmail = `sa-invited-${runId}@test.emp`;
    const inviteRes = await fetch(`${baseUrl}/api/v1/superadmin/super-admins/invite`, {
      method: "POST",
      headers: { "content-type": "application/json", cookie: primaryCookie },
      body: JSON.stringify({
        firstName: "Amina",
        lastName: "Warsame",
        email: invitedEmail,
        phone: "+252611000111",
      }),
    });
    assert.equal(inviteRes.status, 201);
    const inviteBody = (await inviteRes.json()) as {
      ok: boolean;
      emailSent: boolean;
      user: { id: string; email: string; status: string };
    };
    assert.equal(inviteBody.ok, true);
    assert.equal(inviteBody.emailSent, true);
    assert.equal(inviteBody.user.status, "INVITED");
    createdUserIds.push(inviteBody.user.id);

    // Verify token is stored hashed (never raw) & email never contains password
    assert.equal(sentEmails.length, 1);
    const firstRawToken = extractSetPasswordToken(sentEmails[0].text);
    assert.ok(!sentEmails[0].text.toLowerCase().includes("password:"));
    const storedToken = await prisma.inviteToken.findFirst({
      where: { userId: inviteBody.user.id, usedAt: null },
    });
    assert.ok(storedToken);
    assert.notEqual(storedToken.tokenHash, firstRawToken);
    assert.equal(storedToken.tokenHash, hashRefreshToken(firstRawToken));

    // 3. Duplicate email rejection
    const dupRes = await fetch(`${baseUrl}/api/v1/superadmin/super-admins/invite`, {
      method: "POST",
      headers: { "content-type": "application/json", cookie: primaryCookie },
      body: JSON.stringify({
        firstName: "Dup",
        lastName: "User",
        email: invitedEmail,
      }),
    });
    assert.equal(dupRes.status, 409);

    // 4. Invited account cannot bypass activation through Forgot Password (no OTP sent)
    const forgotInvitedRes = await fetch(`${baseUrl}/api/v1/auth/superadmin/recovery/request-otp`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: invitedEmail }),
    });
    assert.equal(forgotInvitedRes.status, 200);
    assert.equal(sentEmails.length, 1); // No OTP email sent!

    // 5. Self-service resend cooldown & resend invalidates old token
    const selfResendEarly = await fetch(`${baseUrl}/api/v1/auth/superadmin/invitation/resend`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: invitedEmail }),
    });
    assert.equal(selfResendEarly.status, 200);
    assert.equal(sentEmails.length, 1); // Blocked by 60s cooldown

    // Backdate token createdAt > 60s so resend succeeds
    await prisma.inviteToken.update({
      where: { id: storedToken.id },
      data: { createdAt: new Date(Date.now() - 120 * 1000) },
    });

    const adminResendRes = await fetch(`${baseUrl}/api/v1/superadmin/super-admins/${inviteBody.user.id}/resend-invite`, {
      method: "POST",
      headers: { cookie: primaryCookie },
    });
    assert.equal(adminResendRes.status, 200);
    assert.equal(sentEmails.length, 2);
    const secondRawToken = extractSetPasswordToken(sentEmails[1].text);
    assert.notEqual(secondRawToken, firstRawToken);

    // Old token is invalidated and rejected
    const oldCheck = await fetch(`${baseUrl}/api/v1/auth/set-password/check`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ token: firstRawToken }),
    });
    assert.equal(oldCheck.status, 400);

    // 6. Expired token rejection
    const secondStored = await prisma.inviteToken.findUnique({
      where: { tokenHash: hashRefreshToken(secondRawToken) },
    });
    assert.ok(secondStored);
    await prisma.inviteToken.update({
      where: { id: secondStored.id },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    const expiredActivate = await fetch(`${baseUrl}/api/v1/auth/set-password`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ token: secondRawToken, password: "NewSuperPass#999" }),
    });
    assert.equal(expiredActivate.status, 400);

    // Restore expiry and activate account
    await prisma.inviteToken.update({
      where: { id: secondStored.id },
      data: { expiresAt: new Date(Date.now() + 3600 * 1000) },
    });
    const activateRes = await fetch(`${baseUrl}/api/v1/auth/set-password`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ token: secondRawToken, password: "NewSuperPass#999" }),
    });
    assert.equal(activateRes.status, 200);

    // 7. Reused token rejection
    const reuseRes = await fetch(`${baseUrl}/api/v1/auth/set-password`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ token: secondRawToken, password: "AnotherPass#999" }),
    });
    assert.equal(reuseRes.status, 400);

    // 8. Newly activated Super Admin can log in & self-service resend ignores ACTIVE account
    const loginNewRes = await fetch(`${baseUrl}/api/v1/auth/login`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: invitedEmail, password: "NewSuperPass#999" }),
    });
    assert.equal(loginNewRes.status, 200);
    const activeResendIgnore = await fetch(`${baseUrl}/api/v1/auth/superadmin/invitation/resend`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: invitedEmail }),
    });
    assert.equal(activeResendIgnore.status, 200);
    assert.equal(sentEmails.length, 2); // No email sent for ACTIVE account

    // 9. Active Super Admin can use Forgot Password OTP
    const otpReq = await fetch(`${baseUrl}/api/v1/auth/superadmin/recovery/request-otp`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: invitedEmail }),
    });
    assert.equal(otpReq.status, 200);
    assert.equal(sentEmails.length, 3);

    // 10. Cross-admin silent password overwrite is blocked (403) + audited
    const crossResetRes = await fetch(`${baseUrl}/api/v1/auth/superadmin/reset-password`, {
      method: "POST",
      headers: { "content-type": "application/json", cookie: primaryCookie },
      body: JSON.stringify({ targetUserId: inviteBody.user.id, newPassword: "HijackedPass#123" }),
    });
    assert.equal(crossResetRes.status, 403);

    // 11. Sensitive profile change requires currentPassword
    const profileNoPw = await fetch(`${baseUrl}/api/v1/auth/profile`, {
      method: "PATCH",
      headers: { "content-type": "application/json", cookie: primaryCookie },
      body: JSON.stringify({ email: `changed-${runId}@test.emp` }),
    });
    assert.equal(profileNoPw.status, 400);

    // 12. Self-deactivation is blocked
    const selfDisable = await fetch(`${baseUrl}/api/v1/superadmin/super-admins/${primaryAdmin.id}/status`, {
      method: "PATCH",
      headers: { "content-type": "application/json", cookie: primaryCookie },
      body: JSON.stringify({ status: "DISABLED", reason: "Testing self disable" }),
    });
    assert.equal(selfDisable.status, 400);

    // 13. Disabling invited/activated account revokes refresh tokens & blocks login
    const disableRes = await fetch(`${baseUrl}/api/v1/superadmin/super-admins/${inviteBody.user.id}/status`, {
      method: "PATCH",
      headers: { "content-type": "application/json", cookie: primaryCookie },
      body: JSON.stringify({ status: "DISABLED", reason: "Left organization" }),
    });
    assert.equal(disableRes.status, 200);

    const activeRefreshTokens = await prisma.refreshToken.count({
      where: { userId: inviteBody.user.id, revokedAt: null },
    });
    assert.equal(activeRefreshTokens, 0);

    const disabledLogin = await fetch(`${baseUrl}/api/v1/auth/login`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: invitedEmail, password: "NewSuperPass#999" }),
    });
    assert.equal(disabledLogin.status, 401);

    // Disabled account cannot reactivate via password reset or OTP
    const otpDisabled = await fetch(`${baseUrl}/api/v1/auth/superadmin/recovery/request-otp`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: invitedEmail }),
    });
    assert.equal(otpDisabled.status, 200);
    assert.equal(sentEmails.length, 3); // Still 3

    // 14. Reactivation works & is audited
    const reactivateRes = await fetch(`${baseUrl}/api/v1/superadmin/super-admins/${inviteBody.user.id}/status`, {
      method: "PATCH",
      headers: { "content-type": "application/json", cookie: primaryCookie },
      body: JSON.stringify({ status: "ACTIVE", reason: "Returned to duty" }),
    });
    assert.equal(reactivateRes.status, 200);
    const reactivatedBody = (await reactivateRes.json()) as { status: string };
    assert.equal(reactivatedBody.status, "ACTIVE");

    // 15. Email delivery failure keeps account in INVITED status
    failNextEmail = true;
    const failedMailEmail = `sa-mailfail-${runId}@test.emp`;
    const mailFailInvite = await fetch(`${baseUrl}/api/v1/superadmin/super-admins/invite`, {
      method: "POST",
      headers: { "content-type": "application/json", cookie: primaryCookie },
      body: JSON.stringify({
        firstName: "Mail",
        lastName: "Fail",
        email: failedMailEmail,
      }),
    });
    assert.equal(mailFailInvite.status, 201);
    const mailFailBody = (await mailFailInvite.json()) as {
      emailSent: boolean;
      user: { id: string; status: string };
    };
    assert.equal(mailFailBody.emailSent, false);
    assert.equal(mailFailBody.user.status, "INVITED");
    createdUserIds.push(mailFailBody.user.id);

    // 16. Listing & audit attribution
    const listRes = await fetch(`${baseUrl}/api/v1/superadmin/super-admins`, {
      headers: { cookie: primaryCookie },
    });
    assert.equal(listRes.status, 200);
    const listBody = (await listRes.json()) as {
      superAdmins: Array<{ email: string; invitedBy: string }>;
      auditEvents: Array<{ action: string; actor: { id: string; email: string } }>;
    };
    const foundInvited = listBody.superAdmins.find((a) => a.email === invitedEmail);
    assert.ok(foundInvited);
    assert.equal(foundInvited.invitedBy, "Primary Admin");
    assert.ok(listBody.auditEvents.some((e) => e.action === "SUPERADMIN_ACCOUNT_DISABLED" && e.actor.id === primaryAdmin.id));
    assert.ok(listBody.auditEvents.some((e) => e.action === "SUPERADMIN_UNAUTHORIZED_PASSWORD_RESET_ATTEMPT"));
  } finally {
    setMailTransportForTest(null);
    await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
    await prisma.$disconnect();
    server.closeAllConnections?.();
    server.close();
  }
});
