import type { CloudflareRequestMeta } from "./types";
import { lookupLocalGeoIp } from "./geoip-mmdb";

const DEFAULT_GEO_ENDPOINT = "http://ip-api.com/json";

type GeoLookup = {
  country?: string;
  regionName?: string;
  region?: string;
  city?: string;
  zip?: string;
  timezone?: string;
  lat?: number;
  lon?: number;
  as?: string;
  asname?: string;
  isp?: string;
  org?: string;
  mobile?: boolean;
  proxy?: boolean;
  hosting?: boolean;
};

function trustProxyHeaders(): boolean {
  const value = process.env.TRUST_PROXY_HEADERS?.trim().toLowerCase();
  return value === "1" || value === "true" || value === "yes";
}

function looksLikePublicIp(ip: string): boolean {
  if (!ip) return false;
  const clean = ip.trim().toLowerCase();
  if (clean === "::1" || clean === "localhost" || clean === "127.0.0.1" || clean === "0.0.0.0") {
    return false;
  }
  if (clean.startsWith("10.") || clean.startsWith("192.168.") || clean.startsWith("169.254.")) {
    return false;
  }
  const m = clean.match(/^172\.(\d+)\./);
  if (m && Number(m[1]) >= 16 && Number(m[1]) <= 31) return false;
  if (clean.startsWith("fc") || clean.startsWith("fd") || clean.startsWith("fe80:")) return false;
  return true;
}

function parseAsn(raw: string | null | undefined): number | null {
  if (!raw) return null;
  const match = raw.match(/^AS(\d+)/i) ?? raw.match(/(\d+)/);
  return match ? Number(match[1]) : null;
}

function ipVersionOf(ip: string): "IPv4" | "IPv6" | "unknown" {
  if (ip.includes(":")) return "IPv6";
  if (ip.includes(".")) return "IPv4";
  return "unknown";
}

function pickIp(request: Request, headers: Headers): string {
  const trusted = trustProxyHeaders();
  const candidate =
    headers.get("cf-connecting-ip") ||
    headers.get("true-client-ip") ||
    (trusted ? headers.get("x-real-ip") : null) ||
    (trusted ? headers.get("x-forwarded-for")?.split(",")[0]?.trim() : null) ||
    headers.get("x-real-ip") ||
    headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    "";

  if (candidate) return candidate;
  try {
    const hostname = new URL(request.url).hostname;
    if (hostname.startsWith("127.") || hostname === "::1" || hostname === "localhost") {
      return "127.0.0.1";
    }
    return hostname;
  } catch {
    return "127.0.0.1";
  }
}

const geoCache = new Map<string, { expiresAt: number; value: GeoLookup }>();
const GEO_CACHE_TTL_MS = 6 * 60 * 60 * 1000;

async function lookupGeo(ip: string): Promise<GeoLookup | null> {
  const now = Date.now();
  const cached = geoCache.get(ip);
  if (cached && cached.expiresAt > now) return cached.value;

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 700);
    const response = await fetch(
      `${DEFAULT_GEO_ENDPOINT}/${encodeURIComponent(ip)}?fields=status,country,countryCode,regionName,region,city,zip,timezone,lat,lon,as,asname,isp,org,mobile,proxy,hosting`,
      { signal: controller.signal, headers: { Accept: "application/json" } }
    ).finally(() => clearTimeout(timer));

    if (!response.ok) return null;
    const data = (await response.json()) as GeoLookup & { status?: string };
    if (data.status && data.status !== "success") return null;
    if (geoCache.size >= 2000) geoCache.clear();
    geoCache.set(ip, { expiresAt: now + GEO_CACHE_TTL_MS, value: data });
    return data;
  } catch {
    return null;
  }
}

export async function extractCloudflareRequestMeta(request: Request): Promise<CloudflareRequestMeta> {
  const headers = request.headers;
  const cf = ((request as unknown as { cf?: Record<string, any> }).cf ?? {}) as Record<string, any>;
  const ipAddress = pickIp(request, headers);

  const headerCountry = headers.get("cf-ipcountry") || headers.get("x-country-code") || null;
  const headerAsn = parseAsn(headers.get("x-asn"));

  // On a plain VPS there is no request.cf, so geolocation/ASN normally arrives from the
  // IP-intelligence layer (ipapi.is / ip-api.com) which is already cached in D1. An inline
  // lookup is opt-in only, to avoid adding latency and burning the free API quota on every
  // single request. Enable with GEO_LOOKUP_ON_REQUEST=1 when you have no other geo source.
  const localGeo =
    !cf.country && looksLikePublicIp(ipAddress) ? lookupLocalGeoIp(ipAddress) : null;

  const inlineGeoEnabled = process.env.GEO_LOOKUP_ON_REQUEST === "1";
  let geo: GeoLookup | null = null;
  if (
    inlineGeoEnabled &&
    !cf.country &&
    !headerCountry &&
    !localGeo?.country &&
    looksLikePublicIp(ipAddress)
  ) {
    geo = await lookupGeo(ipAddress);
  }

  const lat =
    cf.latitude !== undefined
      ? Number(cf.latitude)
      : localGeo?.latitude ?? geo?.lat ?? null;
  const lon =
    cf.longitude !== undefined
      ? Number(cf.longitude)
      : localGeo?.longitude ?? geo?.lon ?? null;
  const asn =
    cf.asn !== undefined
      ? Number(cf.asn)
      : headerAsn ?? localGeo?.asn ?? parseAsn(geo?.as) ?? null;
  const rtt = cf.clientTcpRtt !== undefined ? Number(cf.clientTcpRtt) : null;
  const botScore =
    cf.botManagement && typeof cf.botManagement.score === "number" ? cf.botManagement.score : null;

  return {
    ipAddress,
    ipVersion: ipVersionOf(ipAddress),
    country:
      typeof cf.country === "string"
        ? cf.country
        : headerCountry ?? localGeo?.country ?? geo?.country ?? null,
    region:
      typeof cf.region === "string"
        ? cf.region
        : localGeo?.region ?? geo?.regionName ?? geo?.region ?? null,
    regionCode:
      typeof cf.regionCode === "string"
        ? cf.regionCode
        : localGeo?.regionCode ?? geo?.region ?? null,
    city: typeof cf.city === "string" ? cf.city : localGeo?.city ?? geo?.city ?? null,
    postalCode:
      typeof cf.postalCode === "string"
        ? cf.postalCode
        : localGeo?.postalCode ?? geo?.zip ?? null,
    continent:
      typeof cf.continent === "string" ? cf.continent : localGeo?.continent ?? null,
    latitude: lat !== null && Number.isFinite(lat) ? lat : null,
    longitude: lon !== null && Number.isFinite(lon) ? lon : null,
    timezone:
      typeof cf.timezone === "string"
        ? cf.timezone
        : localGeo?.timezone ?? geo?.timezone ?? null,
    asn: asn !== null && Number.isFinite(asn) ? asn : null,
    asOrganization:
      typeof cf.asOrganization === "string"
        ? cf.asOrganization
        : localGeo?.asOrganization ?? geo?.asname ?? geo?.isp ?? geo?.org ?? null,
    colo: typeof cf.colo === "string" ? cf.colo : null,
    httpProtocol: typeof cf.httpProtocol === "string" ? cf.httpProtocol : null,
    tlsVersion: typeof cf.tlsVersion === "string" ? cf.tlsVersion : null,
    tlsCipher: typeof cf.tlsCipher === "string" ? cf.tlsCipher : null,
    clientTcpRtt: rtt !== null && Number.isFinite(rtt) ? rtt : null,
    botScore,
    verifiedBot: Boolean(cf.botManagement?.verifiedBot),
    corporateProxy: Boolean(cf.botManagement?.corporateProxy) || Boolean(geo?.proxy),
    isEUCountry: cf.isEUCountry === "1" || cf.isEUCountry === true,
    headers: {
      userAgent: headers.get("user-agent"),
      acceptLanguage: headers.get("accept-language"),
      acceptEncoding: headers.get("accept-encoding"),
      referer: headers.get("referer"),
      secChUa: headers.get("sec-ch-ua"),
      secChUaPlatform: headers.get("sec-ch-ua-platform"),
      secChUaMobile: headers.get("sec-ch-ua-mobile"),
      secChUaModel: headers.get("sec-ch-ua-model"),
      secFetchSite: headers.get("sec-fetch-site"),
      secFetchMode: headers.get("sec-fetch-mode"),
      secFetchDest: headers.get("sec-fetch-dest"),
      xRequestedWith: headers.get("x-requested-with"),
      dnt: headers.get("dnt"),
    },
  };
}
