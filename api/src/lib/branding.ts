import { access, readFile } from "node:fs/promises";
import path from "node:path";

export type BrandingAssetKey = "logo" | "watermark" | "stamp" | "signature";

const ASSET_FILENAMES: Record<BrandingAssetKey, string> = {
  logo: "ilays-academy-logo.png",
  watermark: "ilays-academy-watermark.png",
  stamp: "ilays-academy-stamp.png",
  signature: "principal-signature.png",
};

const bufferCache = new Map<BrandingAssetKey, Buffer | null>();

async function resolveAssetPath(filename: string): Promise<string | null> {
  const candidates = [
    path.join(process.cwd(), "assets", "branding", filename),
    path.resolve(process.cwd(), "..", "web", "public", "assets", "branding", filename),
  ];

  for (const candidate of candidates) {
    try {
      await access(candidate);
      return candidate;
    } catch {
      // try next candidate
    }
  }
  return null;
}

export async function getBrandingAssetBuffer(key: BrandingAssetKey): Promise<Buffer | null> {
  if (bufferCache.has(key)) {
    return bufferCache.get(key) ?? null;
  }
  const filename = ASSET_FILENAMES[key];
  const resolved = await resolveAssetPath(filename);
  if (!resolved) {
    bufferCache.set(key, null);
    return null;
  }
  try {
    const buf = await readFile(resolved);
    bufferCache.set(key, buf);
    return buf;
  } catch {
    bufferCache.set(key, null);
    return null;
  }
}

export async function getBrandingAvailability(): Promise<Record<BrandingAssetKey, boolean>> {
  const [logo, watermark, stamp, signature] = await Promise.all([
    getBrandingAssetBuffer("logo"),
    getBrandingAssetBuffer("watermark"),
    getBrandingAssetBuffer("stamp"),
    getBrandingAssetBuffer("signature"),
  ]);
  return {
    logo: Boolean(logo),
    watermark: Boolean(watermark),
    stamp: Boolean(stamp),
    signature: Boolean(signature),
  };
}

export function clearBrandingCache() {
  bufferCache.clear();
}
