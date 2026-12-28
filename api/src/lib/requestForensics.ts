import type { Request } from "express";

function isPrivateOrLoopbackIp(ip: string): boolean {
  const clean = ip.trim().replace(/^::ffff:/i, "");
  if (!clean || clean === "::1" || clean === "127.0.0.1" || clean === "localhost") return true;
  if (/^10\./.test(clean)) return true;
  if (/^192\.168\./.test(clean)) return true;
  if (/^172\.(1[6-9]|2\d|3[0-1])\./.test(clean)) return true;
  if (/^fc00:|^fd00:|^fe80:/i.test(clean)) return true;
  return false;
}

function firstHeaderValue(req: Request, name: string): string {
  const raw = req.headers[name];
  if (Array.isArray(raw)) return (raw[0] || "").trim();
  return typeof raw === "string" ? raw.trim() : "";
}

export function extractRealClientIp(req: Request): string {
  for (const header of ["cf-connecting-ip", "true-client-ip", "x-real-ip"]) {
    const val = firstHeaderValue(req, header);
    if (val && !isPrivateOrLoopbackIp(val)) {
      return val.replace(/^::ffff:/i, "");
    }
  }

  const xff = firstHeaderValue(req, "x-forwarded-for");
  if (xff) {
    const parts = xff
      .split(",")
      .map((s) => s.trim().replace(/^::ffff:/i, ""))
      .filter(Boolean);
    for (let i = parts.length - 1; i >= 0; i--) {
      if (!isPrivateOrLoopbackIp(parts[i])) {
        return parts[i];
      }
    }
    if (parts[0]) return parts[0];
  }

  return (req.ip || req.socket?.remoteAddress || "unknown").replace(/^::ffff:/i, "");
}

export function summarizeUserAgent(uaRaw: string): string {
  if (!uaRaw) return "Unknown Device";
  let browser = "Browser";
  if (/Edg\//i.test(uaRaw)) browser = "Edge";
  else if (/OPR\/|Opera/i.test(uaRaw)) browser = "Opera";
  else if (/Chrome\//i.test(uaRaw) && !/Chromium/i.test(uaRaw)) browser = "Chrome";
  else if (/Firefox\//i.test(uaRaw)) browser = "Firefox";
  else if (/Safari\//i.test(uaRaw) && !/Chrome\//i.test(uaRaw)) browser = "Safari";
  else if (/curl|PostmanRuntime|Insomnia|python-requests/i.test(uaRaw)) browser = "API/CLI Client";

  let os = "Unknown OS";
  if (/iPhone|iPad|iPod/i.test(uaRaw)) os = "iOS";
  else if (/Android/i.test(uaRaw)) os = "Android";
  else if (/Windows NT/i.test(uaRaw)) os = "Windows";
  else if (/Mac OS X/i.test(uaRaw)) os = "macOS";
  else if (/Linux/i.test(uaRaw)) os = "Linux";

  return `${browser} on ${os}`;
}

export interface RequestForensics {
  ip: string;
  device: string;
  location: string | null;
  isp: string | null;
  isProxyOrVpn: boolean;
  summaryTag: string;
}

type GeoCacheEntry = {
  location: string | null;
  isp: string | null;
  isProxyOrVpn: boolean;
  expiresAt: number;
};

const geoCache = new Map<string, GeoCacheEntry>();
const GEO_CACHE_TTL_MS = 60 * 60 * 1000; // 1 hour

async function lookupIpGeo(ip: string): Promise<{ location: string | null; isp: string | null; isProxyOrVpn: boolean }> {
  if (!ip || ip === "unknown" || isPrivateOrLoopbackIp(ip)) {
    return { location: null, isp: null, isProxyOrVpn: false };
  }

  const cached = geoCache.get(ip);
  if (cached && cached.expiresAt > Date.now()) {
    return { location: cached.location, isp: cached.isp, isProxyOrVpn: cached.isProxyOrVpn };
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 1200);
    const res = await fetch(
      `http://ip-api.com/json/${encodeURIComponent(ip)}?fields=status,country,regionName,city,isp,org,proxy,hosting`,
      { signal: controller.signal },
    );
    clearTimeout(timer);

    if (!res.ok) {
      return { location: null, isp: null, isProxyOrVpn: false };
    }
    const data = (await res.json()) as {
      status?: string;
      country?: string;
      regionName?: string;
      city?: string;
      isp?: string;
      org?: string;
      proxy?: boolean;
      hosting?: boolean;
    };

    if (data.status !== "success") {
      return { location: null, isp: null, isProxyOrVpn: false };
    }

    const locParts = [data.city, data.regionName, data.country].filter(Boolean);
    const location = locParts.length ? locParts.join(", ") : null;
    const isp = (data.isp || data.org || "").trim() || null;
    const isProxyOrVpn = Boolean(data.proxy || data.hosting);

    if (geoCache.size > 500) {
      const firstKey = geoCache.keys().next().value;
      if (firstKey) geoCache.delete(firstKey);
    }
    geoCache.set(ip, { location, isp, isProxyOrVpn, expiresAt: Date.now() + GEO_CACHE_TTL_MS });
    return { location, isp, isProxyOrVpn };
  } catch {
    return { location: null, isp: null, isProxyOrVpn: false };
  }
}

export function getRequestForensics(req: Request): RequestForensics {
  const ip = extractRealClientIp(req);
  const ua = firstHeaderValue(req, "user-agent");
  const device = summarizeUserAgent(ua);

  const country =
    firstHeaderValue(req, "cf-ipcountry") ||
    firstHeaderValue(req, "x-vercel-ip-country") ||
    firstHeaderValue(req, "x-country-code");
  const city =
    firstHeaderValue(req, "x-vercel-ip-city") ||
    firstHeaderValue(req, "cf-ipcity");
  const region =
    firstHeaderValue(req, "x-vercel-ip-country-region") ||
    firstHeaderValue(req, "cf-region-code");

  const locParts = [city ? decodeURIComponent(city) : "", region, country].filter(Boolean);
  const location = locParts.length ? locParts.join(", ") : null;

  const parts = [`Public IP: ${ip}`];
  if (location) parts.push(`Location: ${location}`);
  parts.push(`Device: ${device}`);

  return { ip, device, location, isp: null, isProxyOrVpn: false, summaryTag: parts.join(" | ") };
}

export async function enrichRequestForensics(req: Request): Promise<RequestForensics> {
  const base = getRequestForensics(req);
  const geo = await lookupIpGeo(base.ip);

  const location = geo.location || base.location;
  const isp = geo.isp;
  const isProxyOrVpn = geo.isProxyOrVpn;

  const parts = [`Public IP: ${base.ip}`];
  if (location) parts.push(`Location: ${location}`);
  if (isp) parts.push(`ISP: ${isp}`);
  if (isProxyOrVpn) parts.push("Network: VPN/Proxy/Hosting");
  parts.push(`Device: ${base.device}`);

  return {
    ip: base.ip,
    device: base.device,
    location,
    isp,
    isProxyOrVpn,
    summaryTag: parts.join(" | "),
  };
}
