import nodemailer, { type Transporter } from "nodemailer";
import { config } from "../config.js";
import { HttpError } from "../middleware/error.js";

export type MailMessage = {
  to: string;
  subject: string;
  text: string;
  html: string;
};

let customTransport: { sendMail: (msg: MailMessage & { from: string }) => Promise<unknown> } | null = null;
let cachedSmtpTransport: Transporter | null = null;

/**
 * Allows automated tests to intercept outgoing emails without an external SMTP server.
 */
export function setMailTransportForTest(
  transport: { sendMail: (msg: MailMessage & { from: string }) => Promise<unknown> } | null,
) {
  customTransport = transport;
}

function getSmtpTransporter(): Transporter | null {
  const { host, port, user, pass } = config.smtp;
  if (!host) return null;

  if (!cachedSmtpTransport) {
    cachedSmtpTransport = nodemailer.createTransport({
      host,
      port,
      secure: port === 465,
      requireTLS: port === 587,
      connectionTimeout: 8000,
      greetingTimeout: 8000,
      socketTimeout: 10000,
      auth: user && pass ? { user, pass } : undefined,
    });
  }
  return cachedSmtpTransport;
}

/**
 * Verifies SMTP connectivity and authentication using the loaded config.
 */
export async function verifySmtpConnection(): Promise<boolean> {
  const transporter = getSmtpTransporter();
  if (!transporter) return false;
  await transporter.verify();
  return true;
}

async function sendEmail(msg: MailMessage): Promise<void> {
  const { host, from } = config.smtp;

  if (customTransport) {
    await customTransport.sendMail({ ...msg, from });
    return;
  }

  const resendKey = process.env.RESEND_API_KEY?.trim();
  if (resendKey) {
    const resendFrom = process.env.RESEND_FROM?.trim() || from || "Ilays Academy <onboarding@resend.dev>";
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${resendKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: resendFrom,
        to: [msg.to],
        subject: msg.subject,
        text: msg.text,
        html: msg.html,
      }),
    });
    if (!response.ok) {
      const detail = await response.text().catch(() => "");
      throw new HttpError(502, `Email delivery failed (${response.status}): ${detail || "Resend API error"}`);
    }
    return;
  }

  const transporter = getSmtpTransporter();
  if (!transporter || !host) {
    if (process.env.NODE_ENV === "production") {
      throw new HttpError(503, "Email delivery service is not configured.");
    }
    console.warn(`[DEV MAILER] SMTP_HOST not set. Would send email "${msg.subject}" to ${msg.to}.`);
    return;
  }

  await transporter.sendMail({
    from,
    to: msg.to,
    subject: msg.subject,
    text: msg.text,
    html: msg.html,
  });
}

/**
 * Sends a time-limited, single-use OTP to the Super Admin's registered email address.
 */
export async function sendSuperAdminRecoveryOtpEmail(input: {
  to: string;
  firstName: string;
  otp: string;
  expiresMinutes: number;
}): Promise<void> {
  const subject = "Super Admin Account Recovery Verification Code";
  const text = [
    `Hello ${input.firstName},`,
    "",
    `Your Super Admin account recovery verification code is: ${input.otp}`,
    `This code expires in ${input.expiresMinutes} minutes and can only be used once.`,
    "",
    "If you did not request this recovery code, please ignore this email and check your account security immediately.",
  ].join("\n");
  const html = `
    <div style="font-family: sans-serif; max-width: 520px; margin: 0 auto; color: #0f172a;">
      <h2 style="margin-bottom: 8px;">Super Admin Account Recovery</h2>
      <p>Hello ${input.firstName},</p>
      <p>Use the verification code below to continue resetting your Super Admin password:</p>
      <div style="margin: 20px 0; padding: 14px 20px; background: #f1f5f9; border-radius: 10px; font-size: 28px; font-weight: 700; letter-spacing: 6px; text-align: center;">
        ${input.otp}
      </div>
      <p style="font-size: 13px; color: #475569;">
        This code expires in <strong>${input.expiresMinutes} minutes</strong> and can only be used once.
      </p>
      <p style="font-size: 12px; color: #64748b;">
        If you did not request this recovery code, ignore this message and review your Super Admin audit log.
      </p>
    </div>
  `;
  await sendEmail({ to: input.to, subject, text, html });
}

/**
 * Notifies the Super Admin's registered email after a successful password reset.
 */
export async function sendSuperAdminPasswordChangedEmail(input: {
  to: string;
  firstName: string;
  method: "Email + OTP" | "Authorized Alternative Recovery" | "Direct Admin Reset";
  changedAt: Date;
}): Promise<void> {
  const timestamp = input.changedAt.toISOString();
  const subject = "Security Alert: EMP Super Admin Password Changed";
  const text = [
    `Hello ${input.firstName},`,
    "",
    `Your EMP Super Admin password was changed at ${timestamp} via ${input.method}.`,
    "All previous active sessions have been revoked.",
    "",
    "If you did not authorize this change, contact your security administrator immediately.",
  ].join("\n");
  const html = `
    <div style="font-family: sans-serif; max-width: 520px; margin: 0 auto; color: #0f172a;">
      <h2 style="color: #b91c1c;">Security Alert: Super Admin Password Changed</h2>
      <p>Hello ${input.firstName},</p>
      <p>Your EMP Super Admin password was successfully changed on <strong>${timestamp}</strong> via <strong>${input.method}</strong>.</p>
      <p>All previous active sessions have been revoked for your protection.</p>
      <p style="font-size: 12px; color: #64748b;">
        If you did not authorize this change, escalate to your security administrator immediately.
      </p>
    </div>
  `;
  await sendEmail({ to: input.to, subject, text, html });
}

/**
 * Sends a secure single-use account activation link to a newly invited Super Admin.
 * Never includes a password.
 */
export async function sendSuperAdminInvitationEmail(input: {
  to: string;
  firstName: string;
  invitedByName: string;
  inviteUrl: string;
  expiresHours: number;
}): Promise<void> {
  const subject = "Invitation: Activate Your EMP Super Admin Account";
  const text = [
    `Hello ${input.firstName},`,
    "",
    `${input.invitedByName} has invited you to join the EMP platform as a Super Admin.`,
    "",
    `Activate your account and create your own password using this single-use link (valid for ${input.expiresHours} hours):`,
    input.inviteUrl,
    "",
    "If you were not expecting this invitation, you can safely ignore this email.",
  ].join("\n");
  const html = `
    <div style="font-family: sans-serif; max-width: 540px; margin: 0 auto; color: #0f172a;">
      <h2 style="margin-bottom: 8px;">EMP Super Admin Invitation</h2>
      <p>Hello ${input.firstName},</p>
      <p><strong>${input.invitedByName}</strong> has invited you to join the EMP platform as a <strong>Super Admin</strong>.</p>
      <p>Click the button below to activate your account and create your own password:</p>
      <div style="margin: 22px 0;">
        <a href="${input.inviteUrl}" style="display: inline-block; background: #1d4ed8; color: #ffffff; text-decoration: none; padding: 12px 22px; border-radius: 10px; font-weight: 700;">
          Activate Super Admin Account
        </a>
      </div>
      <p style="font-size: 13px; color: #475569;">
        This invitation link is single-use and expires in <strong>${input.expiresHours} hours</strong>.
      </p>
      <p style="font-size: 12px; color: #64748b;">
        If you were not expecting this invitation, you can safely ignore this email.
      </p>
    </div>
  `;
  await sendEmail({ to: input.to, subject, text, html });
}
