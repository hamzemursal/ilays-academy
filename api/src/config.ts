import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// Load api/.env first, then fall back to repo-root .env without overriding existing env vars
dotenv.config({ path: path.resolve(__dirname, "../.env"), override: false });
dotenv.config({ path: path.resolve(__dirname, "../../.env"), override: false });

const isProduction = process.env.NODE_ENV === "production";
const rawSecret = process.env.JWT_ACCESS_SECRET?.trim();
const knownInsecureSecrets = new Set([
  "dev-only-access-secret",
  "replace-with-a-long-random-string",
  "dev-only-access-secret-change-before-production",
  "local-dev-secret-change-me-0123456789abcdef",
]);

if (isProduction && (!rawSecret || knownInsecureSecrets.has(rawSecret) || rawSecret.length < 32)) {
  throw new Error(
    "FATAL: JWT_ACCESS_SECRET must be set to a strong secret (at least 32 characters) in production.",
  );
}

const smtpHost = process.env.SMTP_HOST?.trim() || "";
const smtpPort = Number(process.env.SMTP_PORT ?? 587);
const smtpUser = process.env.SMTP_USER?.trim() || "";
const smtpPass = (process.env.SMTP_PASS ?? "").replace(/\s+/g, "").trim();
const mailFrom = process.env.MAIL_FROM?.trim() || smtpUser || "no-reply@ilays-emp.local";

export const config = {
  port: Number(process.env.PORT ?? 4000),
  databaseUrl: process.env.DATABASE_URL ?? "",
  jwtAccessSecret: rawSecret || "dev-only-access-secret",
  webOrigin: process.env.WEB_ORIGIN ?? "http://localhost:5173",
  cookieSecure: process.env.COOKIE_SECURE === "true",
  smtp: {
    host: smtpHost,
    port: Number.isFinite(smtpPort) && smtpPort > 0 ? smtpPort : 587,
    user: smtpUser,
    pass: smtpPass,
    from: mailFrom,
  },
};
