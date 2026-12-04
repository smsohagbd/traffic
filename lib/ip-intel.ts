import type { CloudflareRequestMeta, IpIntelResult, IpType } from "./types";
import { KNOWN_DATACENTER_ASNS } from "./asn-dataset.ts";

// Dedicated commercial VPN / exit-node ASNs (commonly seen in paid VPNs & proxy pools)
const KNOWN_VPN_ASNS: Record<number, string> = {
  9009: "M247 Europe (VPN / Hosting)",
  60068: "Datacamp Limited (CDN77 / NordVPN / Surfshark)",
  212238: "Datacamp / PacketHub S.A. (NordVPN)",
  198093: "Mullvad VPN (31173 Services AB)",
  39351: "31173 Services AB (Mullvad VPN)",
  209103: "Proton AG (ProtonVPN)",
  62371: "ProtonVPN / Secure Core",
  209160: "Proton AG",
  51852: "Private Layer Inc",
  49981: "WorldStream B.V.",
  204957: "Proton / Datacamp VPN",
  49434: "Surfshark / Strong Technology",
  394711: "Limenet / VPN Infrastructure",
  210644: "AEZA Group (Hosting / VPN)",
  208091: "Stark Industries Solutions (Hosting / Proxy)",
  44477: "Stark Industries Solutions",
  136787: "TEFINCOM S.A. (NordVPN)",
  206092: "IPVanish / NetProtect",
  33438: "Highwinds / NetProtect VPN",
  46562: "Total Server Solutions",
  202425: "Private Internet Access / Kape",
  62044: "ZSCALER / Cloud Proxy",
  22616: "Zscaler Inc.",
  32934: "Meta / Facebook Crawler",
};

const DATACENTER_ORG_PATTERNS = [
  /\b(amazon|aws|ec2|google\s*cloud|google\s*llc|microsoft|azure|oracle\s*cloud|digitalocean|linode|akamai\s*connected|vultr|choopa|hetzner|ovh|contabo|scaleway|leaseweb|upcloud|kamatera|hostinger|godaddy|namecheap|ionos|1&1|rackspace|alibaba|tencent|huawei\s*cloud|cloudflare|fastly|g-?core|bunny|zenlayer|cogent|hurricane\s*electric|m247|datacamp|packethub|voxility|quadranet|psychz|frantech|buyvm|colocrossing|hostwinds|racknerd|clouvider|worldstream|privatelayer|stark\s*industries|aeza|serverius|reliablesite|sharktech|phoenixnap|equinix|coresite|tierpoint|cyxtera|xtom|anexia|netcup|strato|aruba\s*s\.?p\.?a|softlayer|ibm\s*cloud|joyent)\b/i,
  /\b(hosting|cloud\s*computing|datacenter|data\s*center|colocation|colo|vps|virtual\s*private|dedicated\s*server|server\s*solutions|web\s*host|cdn|infrastructure)\b/i,
];

const VPN_PROXY_ORG_PATTERNS = [
  /\b(nordvpn|mullvad|proton\s*vpn|surfshark|expressvpn|private\s*internet\s*access|cyberghost|windscribe|ipvanish|vyprvpn|tunnelbear|hidemyass|tefincom|31173\s*services|zscaler|bright\s*data|luminati|oxylabs|smartproxy|geosurf|soax|iproyal|packetstream|proxy|vpn|tor\s*exit|anonymizer)\b/i,
  // More commercial VPN / proxy / residential-proxy brands & generic tunnel words
  /\b(hotspot\s*shield|hide\.me|perfect\s*privacy|airvpn|ivpn|purevpn|kaspersky\s*secure|avast\s*secureline|norton\s*vpn|torguard|azirevpn|ovpn|privatevpn|fastestvpn|slickvpn|ivacy|zenmate|hola\s*vpn|betternet|touchvpn|speedify|psiphon|warp|cloudflare\s*warp|1\.1\.1\.1\s*warp|getflix|smart\s*dns|dns4me|unlocator|residential\s*proxy|datacenter\s*proxy|rotating\s*proxy|proxy\s*pool|socks5|http\s*proxy|socks\s*proxy|openvpn|wireguard|shadowsocks|vmess|vless|trojan\s*proxy|exit\s*node|relay\s*node|anonymi[sz]er|unblocker|vpn\s*service|vpn\s*provider)\b/i,
];

const MOBILE_CARRIER_PATTERNS = [
  /\b(t-mobile|verizon\s*wireless|at&t\s*mobility|vodafone|grameenphone|robi\s*axiata|banglalink|teletalk|jio|reliance\s*jio|bharti\s*airtel|airtel|bsnl|idea\s*cellular|three\s*uk|ee\s*limited|o2\s*uk|sprint|softbank\s*mobile|kddi|ntt\s*docomo|sk\s*telecom|kt\s*corp|lg\s*uplus|telcel|claro|movistar|tim\s*brasil|vivo\s*celular|turkcell|etisalat|du\s*telecom|stc\s*mobile|zain|ooredoo|mtn\s*group|safaricom|smart\s*communications|globe\s*telecom|singtel\s*mobile|maxis|celcom|digi|ais\s*mobile|true\s*move|viettel|mobifone|vinaphone|telstra\s*mobile|optus\s*mobile|rogers\s*wireless|bell\s*mobility|telus\s*mobility|mobile|cellular|wireless|4g|5g|lte|gprs)\b/i,
];

const RESIDENTIAL_ISP_PATTERNS = [
  /\b(comcast|xfinity|charter|spectrum|cox\s*communications|verizon\s*fios|at&t\s*internet|centurylink|frontier|optimum|altice|mediacom|windstream|bt\s*group|british\s*telecom|virgin\s*media|sky\s*broadband|talktalk|plusnet|deutsche\s*telekom|telekom\s*deutschland|telefonica|orange|free\s*sas|bouygues|sfr|swisscom|kpn|ziggo|telenet|proximus|telia|telenor|elisa|dna\s*oyj|rogers|bell\s*canada|telus|shaw|videotron|telstra|optus|tpg|nbn|spark\s*nz|link3|carnival|amber\s*it|dot\s*internet|bracnet|bdcom|act\s*fibernet|hathway|you\s*broadband|tata\s*tele|ntt\s*communications|ocn|au\s*one|chinanet|china\s*unicom|china\s*mobile|chunghwa|pldt|converge|singtel|starhub|myrepublic|tm\s*net|unifi|indihome|biznet|true\s*internet|3bb|vnpt|fpt\s*telecom|rostelecom|beeline|megafon|turk\s*telekom|superonline|telmex|totalplay|izzi|megacable|telefonica\s*brasil|oi\s*s\.a\.|net\s*virtua|broadband|fiber|fibre|ftth|cable|dsl|adsl|telecom|telecommunications|isp|subscriber|residential)\b/i,
];

const EDUCATION_BUSINESS_PATTERNS = [
  /\b(university|college|institute\s*of\s*technology|school\s*district|academy|research\s*network|ministry|government|municipal|hospital|bank|financial)\b/i,
];

export function isPrivateOrLoopbackIp(ip: string): boolean {
  if (!ip) return true;
  const clean = ip.trim().toLowerCase();
  if (clean === "::1" || clean === "localhost" || clean === "127.0.0.1" || clean === "0.0.0.0") {
    return true;
  }
  if (clean.startsWith("fc") || clean.startsWith("fd") || clean.startsWith("fe80:")) return true;
  if (clean.startsWith("10.") || clean.startsWith("192.168.") || clean.startsWith("169.254.")) return true;
  const m = clean.match(/^172\.(\d+)\./);
  if (m) {
    const second = Number(m[1]);
    if (second >= 16 && second <= 31) return true;
  }
  return false;
}

export function classifyFromAsnAndOrg(
  asn: number | null,
  asOrg: string | null,
  countryCode: string | null,
  timezone: string | null
): IpIntelResult {
  const org = (asOrg ?? "").trim();
  const knownVpn = asn ? KNOWN_VPN_ASNS[asn] : undefined;
  const knownDc = asn ? KNOWN_DATACENTER_ASNS[asn] : undefined;

  const isVpnOrg = VPN_PROXY_ORG_PATTERNS.some((re) => re.test(org));
  const isDcOrg = DATACENTER_ORG_PATTERNS.some((re) => re.test(org));
  const isMobileOrg = MOBILE_CARRIER_PATTERNS.some((re) => re.test(org));
  const isResOrg = RESIDENTIAL_ISP_PATTERNS.some((re) => re.test(org));
  const isEduBiz = EDUCATION_BUSINESS_PATTERNS.some((re) => re.test(org));

  const isVpn = Boolean(knownVpn) || isVpnOrg;
  const isDatacenter = Boolean(knownDc) || isDcOrg || isVpn;
  const isMobileCarrier = !isDatacenter && isMobileOrg;
  const isResidential = !isDatacenter && !isMobileCarrier && isResOrg;

  // "known" = matched a concrete local pattern (datacenter/VPN/mobile/residential/business)
  // rather than falling back to "any org -> residential".
  const isKnownAsn =
    Boolean(knownVpn) ||
    Boolean(knownDc) ||
    isVpnOrg ||
    isDcOrg ||
    isMobileOrg ||
    isResOrg ||
    isEduBiz;

  let ipType: IpType = "unknown";
  if (isVpn) ipType = "vpn";
  else if (isDatacenter) ipType = "datacenter";
  else if (isMobileCarrier) ipType = "mobile";
  else if (isResidential) ipType = "residential";
  else if (isEduBiz) ipType = "business";
  else if (org.length > 0) ipType = "residential";

  return {
    ipType,
    isDatacenter,
    isResidential: ipType === "residential" || ipType === "mobile",
    isMobileCarrier,
    isVpn,
    isProxy: false,
    isTor: false,
    isCrawler: false,
    providerName: knownVpn ?? knownDc ?? (org || null),
    source: "local_asn",
    asn,
    asOrg: org || null,
    timezone,
    countryCode,
    isKnownAsn,
  };
}

interface CacheRow {
  ip: string;
  fetched_at: number;
  source: string;
  ip_type: IpType;
  is_datacenter: number;
  is_residential: number;
  is_mobile: number;
  is_vpn: number;
  is_proxy: number;
  is_tor: number;
  is_crawler: number;
  provider_name: string | null;
  asn: number | null;
  as_org: string | null;
  timezone: string | null;
  country_code: string | null;
}

const CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export interface FastIpResolution {
  intel: IpIntelResult;
  cacheHit: boolean;
}

/**
 * Instant edge IP intelligence using local ASN dataset + D1 cache ONLY.
 * Never blocks on external third-party HTTP calls.
 */
const MEM_IP_CACHE_TTL_MS = 5 * 60 * 1000;
const memIpCache = new Map<string, { expiresAt: number; intel: IpIntelResult }>();

// In-flight dedupe: if the same unknown IP is looked up by several requests at once,
// share ONE upstream API call instead of firing N (protects the 45 req/min limit and
// cuts tail latency). Keyed by IP.
const inflightHybridLookups = new Map<string, Promise<FastIpResolution>>();

// Prewarm dedupe: the gate page can kick off a background resolve for its own IP while
// the browser is still collecting the fingerprint; /api/collect then finds it ready.
const inflightPrewarms = new Map<string, Promise<void>>();

function rememberMemCache(ip: string, intel: IpIntelResult): void {
  if (memIpCache.size >= 800) memIpCache.clear();
  memIpCache.set(ip, { expiresAt: Date.now() + MEM_IP_CACHE_TTL_MS, intel });
}

export async function resolveFastIpIntelligence(
  cfMeta: CloudflareRequestMeta,
  db?: D1Database
): Promise<FastIpResolution> {
  const ip = cfMeta.ipAddress;
  const local = classifyFromAsnAndOrg(cfMeta.asn, cfMeta.asOrganization, cfMeta.country, cfMeta.timezone);

  if (isPrivateOrLoopbackIp(ip)) {
    return {
      intel: {
        ...local,
        ipType: "unknown",
        isDatacenter: false,
        isResidential: false,
        providerName: "Local / Loopback Network",
        source: "local_private_ip",
      },
      cacheHit: true,
    };
  }

  const memCached = memIpCache.get(ip);
  if (memCached && memCached.expiresAt > Date.now()) {
    return { intel: mergeWithLocal(memCached.intel, local), cacheHit: true };
  }

  if (db) {
    try {
      const cached = await db
        .prepare("SELECT * FROM ip_intel_cache WHERE ip = ? AND fetched_at > ?")
        .bind(ip, Date.now() - CACHE_TTL_MS)
        .first<CacheRow>();

      if (cached) {
        const merged = mergeWithLocal(
          {
            ipType: cached.ip_type,
            isDatacenter: Boolean(cached.is_datacenter),
            isResidential: Boolean(cached.is_residential),
            isMobileCarrier: Boolean(cached.is_mobile),
            isVpn: Boolean(cached.is_vpn),
            isProxy: Boolean(cached.is_proxy),
            isTor: Boolean(cached.is_tor),
            isCrawler: Boolean(cached.is_crawler),
            providerName: cached.provider_name,
            source: `cache:${cached.source}`,
            asn: cached.asn ?? cfMeta.asn,
            asOrg: cached.as_org ?? cfMeta.asOrganization,
            timezone: cached.timezone ?? cfMeta.timezone,
            countryCode: cached.country_code ?? cfMeta.country,
          },
          local
        );
        rememberMemCache(ip, merged);
        return {
          intel: merged,
          cacheHit: true,
        };
      }
    } catch {
      // Fall back to instant local ASN classification
    }
  }

  return { intel: local, cacheHit: false };
}

/**
 * Hybrid IP resolution used in "cf-only" mode.
 *
 * - Known ASN (local datacenter/VPN/mobile/residential/business pattern): return instantly,
 *   NO third-party API call (the vast majority of traffic).
 * - Unknown ASN (the risky "any org -> residential" fallback that can hide novel hosting/proxy
 *   networks): consult ip-api.com ONCE (bounded + cached in ip_intel_cache for 7 days) to catch
 *   what the local dataset would otherwise misclassify as residential.
 *
 * Callers must treat this as best-effort and keep it off the redirect critical path where possible.
 */
/**
 * When paid/unlimited IP API is enabled, resolve geo for EVERY request (even known ASNs)
 * so IP-country/timezone is always available for the browser-vs-IP geo check.
 * Default off: use the 7-day cache and only call the API on cache miss / unknown ASN.
 */
function ipGeoAlways(): boolean {
  const v = process.env.IP_GEO_ALWAYS?.trim().toLowerCase();
  return v === "1" || v === "true" || v === "yes";
}

/** True when geo data (country/timezone) is still missing for this IP. */
function geoMissing(intel: IpIntelResult): boolean {
  return !intel.countryCode || !intel.timezone;
}

export async function resolveHybridIpIntelligence(
  cfMeta: CloudflareRequestMeta,
  db?: D1Database,
  options?: { timeoutMs?: number; force?: boolean }
): Promise<FastIpResolution> {
  const ip = cfMeta.ipAddress;
  const base = await resolveFastIpIntelligence(cfMeta, db);
  if (isPrivateOrLoopbackIp(ip)) return base;

  // Resolve geo via the API when:
  //  - forced (IP_GEO_ALWAYS / paid unlimited), or
  //  - the ASN is unknown (local dataset can't classify it), or
  //  - geo (country/timezone) is missing, which is the normal case on a VPS with no
  //    request.cf. Without this, the browser-vs-IP timezone check never runs.
  const needApi =
    Boolean(options?.force) ||
    ipGeoAlways() ||
    base.intel.isKnownAsn === false ||
    geoMissing(base.intel);

  // Cache hit with full geo and no forçage = instant.
  if (!needApi) return base;

  // A cheap cache hit that already has geo is enough unless we truly force a refresh.
  if (base.cacheHit && !geoMissing(base.intel) && !options?.force && !ipGeoAlways()) {
    return base;
  }

  // If a prewarm or another concurrent request already started resolving this IP,
  // reuse that single in-flight lookup instead of firing a second API call.
  const existing = inflightHybridLookups.get(ip);
  if (existing) {
    const shared = await Promise.race([
      existing.catch(() => base),
      new Promise<FastIpResolution>((resolve) =>
        setTimeout(() => resolve(base), options?.timeoutMs ?? 250)
      ),
    ]);
    return shared;
  }

  const lookup = (async (): Promise<FastIpResolution> => {
    const remote = await fetchIpApiCom(ip);
    if (!remote) return base;
    const merged = mergeWithLocal(remote, base.intel);
    rememberMemCache(ip, merged);
    if (db) {
      // Persist so the same unknown IP is not re-checked for 7 days.
      await upsertIpIntelCache(db, ip, merged, remote.raw).catch(() => {});
    }
    return { intel: merged, cacheHit: false };
  })();

  inflightHybridLookups.set(ip, lookup);
  try {
    return await Promise.race([
      lookup,
      new Promise<FastIpResolution>((resolve) =>
        setTimeout(() => resolve(base), options?.timeoutMs ?? 250)
      ),
    ]);
  } catch {
    return base;
  } finally {
    // Clear the entry only after the real lookup settles (the race above may return early).
    lookup.finally(() => inflightHybridLookups.delete(ip));
  }
}

/**
 * Fire-and-forget IP resolve started when the gate page is served (middleware).
 *
 * The browser then spends ~100-200ms collecting the fingerprint before it POSTs to
 * /api/collect, which is exactly enough time for the unknown-IP lookup to finish and be
 * cached. /api/collect then gets a cache hit and redirects almost instantly. This does
 * NOT block the gate response and never delays the user.
 */
export function prewarmIpIntelligence(
  cfMeta: CloudflareRequestMeta,
  db?: D1Database,
  options?: { ipapiIsKey?: string }
): void {
  const ip = cfMeta.ipAddress;
  if (!ip || isPrivateOrLoopbackIp(ip) || inflightPrewarms.has(ip)) return;

  const local = classifyFromAsnAndOrg(cfMeta.asn, cfMeta.asOrganization, cfMeta.country, cfMeta.timezone);

  const task = (async () => {
    // Cheap path: already known/cached? Nothing to do.
    const fast = await resolveFastIpIntelligence(cfMeta, db);
    if (fast.cacheHit || fast.intel.isKnownAsn !== false) return;

    // Unknown ASN: resolve via the same deduped hybrid path so /api/collect shares it.
    await resolveHybridIpIntelligence(cfMeta, db, { timeoutMs: 1200 }).catch(() => undefined);
    void local;
  })().catch(() => undefined);

  inflightPrewarms.set(ip, task);
  task.finally(() => inflightPrewarms.delete(ip));
}

/**
 * Background third-party IP enrichment (ipapi.is + ip-api.com in parallel, optional Radar API fallback)
 * designed to run inside ctx.waitUntil() after the HTTP response or bounded inline race.
 */
export async function enrichIpAndCacheInBackground(
  cfMeta: CloudflareRequestMeta,
  db?: D1Database,
  options?: {
    ipapiIsKey?: string;
    radarToken?: string;
    /** Result already resolved inline; skip the redundant (paid) ipapi.is call. */
    preResolvedIpApiIs?: IpIntelResult | null;
  }
): Promise<IpIntelResult | null> {
  const ip = cfMeta.ipAddress;
  if (isPrivateOrLoopbackIp(ip)) return null;

  const local = classifyFromAsnAndOrg(cfMeta.asn, cfMeta.asOrganization, cfMeta.country, cfMeta.timezone);
  const ipApiIsPromise = options?.preResolvedIpApiIs
    ? Promise.resolve(options.preResolvedIpApiIs)
    : fetchIpApiIs(ip, options?.ipapiIsKey);
  const [ipApiIsSettled, ipApiComSettled] = await Promise.allSettled([
    ipApiIsPromise,
    fetchIpApiCom(ip),
  ]);

  const ipApiIsRes = ipApiIsSettled.status === "fulfilled" ? ipApiIsSettled.value : null;
  const ipApiComRes = ipApiComSettled.status === "fulfilled" ? ipApiComSettled.value : null;

  let remote = mergeRemoteIntelResults(ipApiIsRes, ipApiComRes);

  if (!remote && options?.radarToken && cfMeta.asn) {
    remote = await fetchCloudflareRadarAsn(cfMeta.asn, options.radarToken, cfMeta);
  }

  if (!remote) return null;

  const merged = mergeWithLocal(remote, local);

  if (db) {
    await upsertIpIntelCache(db, ip, merged, remote.raw).catch(() => {});
  }

  return merged;
}

/** Upserts a resolved IP intel row into the 7-day D1 cache. */
async function upsertIpIntelCache(
  db: D1Database,
  ip: string,
  merged: IpIntelResult,
  raw: Record<string, unknown> | null | undefined
): Promise<void> {
  await db
    .prepare(
      `INSERT INTO ip_intel_cache (
        ip, fetched_at, source, ip_type, is_datacenter, is_residential,
        is_mobile, is_vpn, is_proxy, is_tor, is_crawler, provider_name,
        asn, as_org, timezone, country_code, raw_json
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(ip) DO UPDATE SET
        fetched_at = excluded.fetched_at,
        source = excluded.source,
        ip_type = excluded.ip_type,
        is_datacenter = excluded.is_datacenter,
        is_residential = excluded.is_residential,
        is_mobile = excluded.is_mobile,
        is_vpn = excluded.is_vpn,
        is_proxy = excluded.is_proxy,
        is_tor = excluded.is_tor,
        is_crawler = excluded.is_crawler,
        provider_name = excluded.provider_name,
        asn = excluded.asn,
        as_org = excluded.as_org,
        timezone = excluded.timezone,
        country_code = excluded.country_code,
        raw_json = excluded.raw_json`
    )
    .bind(
      ip,
      Date.now(),
      merged.source,
      merged.ipType,
      merged.isDatacenter ? 1 : 0,
      merged.isResidential ? 1 : 0,
      merged.isMobileCarrier ? 1 : 0,
      merged.isVpn ? 1 : 0,
      merged.isProxy ? 1 : 0,
      merged.isTor ? 1 : 0,
      merged.isCrawler ? 1 : 0,
      merged.providerName,
      merged.asn,
      merged.asOrg,
      merged.timezone,
      merged.countryCode,
      raw ? JSON.stringify(raw) : null
    )
    .run();
}

export async function resolveIpIntelligence(
  cfMeta: CloudflareRequestMeta,
  db?: D1Database,
  ipapiIsKey?: string,
  waitUntil?: (p: Promise<unknown>) => void
): Promise<IpIntelResult> {
  const fast = await resolveFastIpIntelligence(cfMeta, db);
  if (fast.cacheHit) return fast.intel;

  const enrichedPromise = enrichIpAndCacheInBackground(cfMeta, db, { ipapiIsKey });
  if (waitUntil) {
    waitUntil(enrichedPromise);
    return fast.intel;
  }
  return (await enrichedPromise) ?? fast.intel;
}

export function mergeRemoteIntelResults(
  primary: IpIntelResult | null,
  secondary: IpIntelResult | null
): IpIntelResult | null {
  if (!primary && !secondary) return null;
  if (!primary) return secondary;
  if (!secondary) return primary;

  const isTor = primary.isTor || secondary.isTor;
  const isVpn = primary.isVpn || secondary.isVpn;
  const isProxy = primary.isProxy || secondary.isProxy;
  const isCrawler = primary.isCrawler || secondary.isCrawler;
  const isDatacenter = primary.isDatacenter || secondary.isDatacenter;
  const isMobileCarrier = !isDatacenter && (primary.isMobileCarrier || secondary.isMobileCarrier);
  const isResidential =
    !isDatacenter && !isVpn && !isProxy && !isTor && (primary.isResidential || secondary.isResidential || isMobileCarrier);

  let ipType: IpType = primary.ipType !== "unknown" ? primary.ipType : secondary.ipType;
  if (isTor) ipType = "tor";
  else if (isVpn) ipType = "vpn";
  else if (isProxy) ipType = "proxy";
  else if (isCrawler) ipType = "crawler";
  else if (isDatacenter) ipType = "datacenter";
  else if (isMobileCarrier) ipType = "mobile";
  else if (isResidential) ipType = "residential";

  return {
    ipType,
    isDatacenter,
    isResidential,
    isMobileCarrier,
    isVpn,
    isProxy,
    isTor,
    isCrawler,
    providerName: primary.providerName ?? secondary.providerName,
    source: `${primary.source}+${secondary.source}`,
    asn: primary.asn ?? secondary.asn,
    asOrg: primary.asOrg ?? secondary.asOrg,
    timezone: primary.timezone ?? secondary.timezone,
    countryCode: primary.countryCode ?? secondary.countryCode,
    raw: primary.raw ?? secondary.raw,
  };
}

function mergeWithLocal(remote: IpIntelResult, local: IpIntelResult): IpIntelResult {
  const isTor = remote.isTor || local.isTor;
  const isVpn = remote.isVpn || local.isVpn;
  const isProxy = remote.isProxy || local.isProxy;
  const isCrawler = remote.isCrawler || local.isCrawler;
  const isDatacenter = remote.isDatacenter || local.isDatacenter;
  const isMobileCarrier = !isDatacenter && (remote.isMobileCarrier || local.isMobileCarrier);
  const isResidential = !isDatacenter && !isVpn && !isProxy && !isTor && (remote.isResidential || local.isResidential || isMobileCarrier);

  let ipType: IpType = remote.ipType;
  if (isTor) ipType = "tor";
  else if (isVpn) ipType = "vpn";
  else if (isProxy) ipType = "proxy";
  else if (isCrawler) ipType = "crawler";
  else if (isDatacenter) ipType = "datacenter";
  else if (isMobileCarrier) ipType = "mobile";
  else if (isResidential) ipType = "residential";
  else if (local.ipType !== "unknown") ipType = local.ipType;

  return {
    ipType,
    isDatacenter,
    isResidential,
    isMobileCarrier,
    isVpn,
    isProxy,
    isTor,
    isCrawler,
    providerName: remote.providerName ?? local.providerName,
    source: remote.source.includes("local_asn") ? remote.source : `local_asn+${remote.source}`,
    asn: remote.asn ?? local.asn,
    asOrg: remote.asOrg ?? local.asOrg,
    timezone: remote.timezone ?? local.timezone,
    countryCode: remote.countryCode ?? local.countryCode,
    // Once a remote/API result is merged, the ASN is effectively resolved, so treat it as
    // "known" to avoid re-querying the API on every subsequent visit.
    isKnownAsn: true,
    raw: remote.raw,
  };
}

async function fetchIpApiIs(ip: string, key?: string): Promise<IpIntelResult | null> {
  try {
    const url = key
      ? `https://api.ipapi.is/?q=${encodeURIComponent(ip)}&key=${encodeURIComponent(key)}`
      : `https://api.ipapi.is/?q=${encodeURIComponent(ip)}`;
    const res = await fetch(url, {
      signal: AbortSignal.timeout(800),
      headers: { Accept: "application/json" },
    });
    if (!res.ok) return null;
    const data = (await res.json()) as Record<string, any>;
    if (!data || data.error) return null;

    const c = classifyIpApiIsPayload(data);
    return { ...c, source: key ? "ipapi.is" : "ipapi.is_anon", raw: data };
  } catch {
    return null;
  }
}

/**
 * Classify an ipapi.is response payload into an IpIntelResult (pure, no raw/source fields).
 *
 * Key rule: ipapi.is's `asn.type` describes the ASN's registered holder, which can be a
 * hosting/reseller even when the actual customers are a mobile ISP. Example: AS29447 is
 * registered to "Scaleway SAS" (asn.type=hosting) but serves Iliad Italia mobile users
 * (is_datacenter:false, is_mobile:true, company.type=isp). Trusting asn.type here flagged
 * real mobile traffic as DATACENTER -> BOT FALLBACK -> traffic loss. So explicit flags win.
 */
export function classifyIpApiIsPayload(
  data: Record<string, any>
): Omit<IpIntelResult, "source" | "raw"> {
  const asnType = String(data.company?.type || data.asn?.type || "").toLowerCase();
  const isTor = Boolean(data.is_tor);
  const isVpn = Boolean(data.is_vpn);
  const isProxy = Boolean(data.is_proxy);
  const isCrawler = Boolean(data.is_crawler);
  const explicitDc = typeof data.is_datacenter === "boolean" ? data.is_datacenter : null;
  const explicitMobile = typeof data.is_mobile === "boolean" ? data.is_mobile : null;
  const isDatacenter =
    explicitDc === true ? true : explicitMobile === true ? false : asnType === "hosting";
  const isMobile = explicitMobile === true;
  const isResidential = !isDatacenter && !isVpn && !isProxy && !isTor && (asnType === "isp" || isMobile);

  let ipType: IpType = "unknown";
  if (isTor) ipType = "tor";
  else if (isVpn) ipType = "vpn";
  else if (isProxy) ipType = "proxy";
  else if (isCrawler) ipType = "crawler";
  else if (isDatacenter) ipType = "datacenter";
  else if (isMobile) ipType = "mobile";
  else if (isResidential) ipType = "residential";
  else if (asnType === "business" || asnType === "education" || asnType === "government") ipType = "business";

  const providerName =
    data.vpn?.service || data.datacenter?.datacenter || data.company?.name || data.asn?.org || null;

  return {
    ipType,
    isDatacenter,
    isResidential,
    isMobileCarrier: isMobile,
    isVpn,
    isProxy,
    isTor,
    isCrawler,
    providerName,
    asn: typeof data.asn?.asn === "number" ? data.asn.asn : null,
    asOrg: data.asn?.org ?? data.company?.name ?? null,
    timezone: data.location?.timezone ?? null,
    countryCode: data.location?.country_code ?? null,
  };
}

export async function fetchFastKeyedIpIntel(
  cfMeta: CloudflareRequestMeta,
  ipapiIsKey: string
): Promise<IpIntelResult | null> {
  if (!ipapiIsKey || isPrivateOrLoopbackIp(cfMeta.ipAddress)) return null;
  const local = classifyFromAsnAndOrg(cfMeta.asn, cfMeta.asOrganization, cfMeta.country, cfMeta.timezone);
  const remote = await fetchIpApiIs(cfMeta.ipAddress, ipapiIsKey);
  return remote ? mergeWithLocal(remote, local) : null;
}

async function fetchIpApiCom(ip: string): Promise<IpIntelResult | null> {
  try {
    const url = `http://ip-api.com/json/${encodeURIComponent(ip)}?fields=status,message,countryCode,timezone,isp,org,as,asname,mobile,proxy,hosting`;
    const res = await fetch(url, {
      signal: AbortSignal.timeout(700),
      headers: { Accept: "application/json" },
    });
    if (!res.ok) return null;
    const data = (await res.json()) as Record<string, any>;
    if (!data || data.status !== "success") return null;

    const hosting = Boolean(data.hosting);
    const proxy = Boolean(data.proxy);
    const mobile = Boolean(data.mobile);
    const isResidential = !hosting && !proxy;

    let ipType: IpType = "residential";
    if (proxy) ipType = "proxy";
    else if (hosting) ipType = "datacenter";
    else if (mobile) ipType = "mobile";

    const asnMatch = typeof data.as === "string" ? data.as.match(/^AS(\d+)/i) : null;
    const asn = asnMatch ? Number(asnMatch[1]) : null;

    return {
      ipType,
      isDatacenter: hosting,
      isResidential,
      isMobileCarrier: mobile,
      isVpn: proxy && hosting,
      isProxy: proxy,
      isTor: false,
      isCrawler: false,
      providerName: data.isp || data.org || data.asname || null,
      source: "ip-api.com",
      asn,
      asOrg: data.asname || data.org || data.isp || null,
      timezone: typeof data.timezone === "string" ? data.timezone : null,
      countryCode: typeof data.countryCode === "string" ? data.countryCode : null,
      raw: data,
    };
  } catch {
    return null;
  }
}

async function fetchCloudflareRadarAsn(
  asn: number,
  radarToken: string,
  cfMeta: CloudflareRequestMeta
): Promise<IpIntelResult | null> {
  try {
    const res = await fetch(`https://api.cloudflare.com/client/v4/radar/entities/asns/${asn}`, {
      signal: AbortSignal.timeout(1200),
      headers: {
        Authorization: `Bearer ${radarToken}`,
        Accept: "application/json",
      },
    });
    if (!res.ok) return null;
    const json = (await res.json()) as { success?: boolean; result?: { asn?: Record<string, any> } };
    const info = json.result?.asn;
    if (!json.success || !info) return null;

    const kind = String(info.estimatedUsers?.type || info.aka || info.name || "").toUpperCase();
    const isHosting = kind.includes("HOSTING") || kind.includes("CLOUD") || kind.includes("CONTENT");
    const isIsp = kind.includes("ACCESS_ISP") || kind.includes("ISP");

    return {
      ipType: isHosting ? "datacenter" : isIsp ? "residential" : "unknown",
      isDatacenter: isHosting,
      isResidential: isIsp,
      isMobileCarrier: false,
      isVpn: false,
      isProxy: false,
      isTor: false,
      isCrawler: false,
      providerName: typeof info.name === "string" ? info.name : cfMeta.asOrganization,
      source: "cf_radar_asn",
      asn,
      asOrg: typeof info.name === "string" ? info.name : cfMeta.asOrganization,
      timezone: cfMeta.timezone,
      countryCode: typeof info.country === "string" ? info.country : cfMeta.country,
      raw: info,
    };
  } catch {
    return null;
  }
}
