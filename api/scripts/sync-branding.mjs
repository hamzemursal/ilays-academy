import { cpSync, existsSync, mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const apiRoot = path.resolve(__dirname, "..");
const webBrandingDir = path.resolve(apiRoot, "..", "web", "public", "assets", "branding");
const apiBrandingDir = path.join(apiRoot, "assets", "branding");

if (existsSync(webBrandingDir)) {
  mkdirSync(apiBrandingDir, { recursive: true });
  cpSync(webBrandingDir, apiBrandingDir, { recursive: true, force: true });
  console.log(`Synced branding assets from ${webBrandingDir} -> ${apiBrandingDir}`);
} else {
  console.log("web/public/assets/branding not found; skipping branding sync.");
}
