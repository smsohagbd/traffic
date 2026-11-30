import type {
  AnomalyFlag,
  ClientFingerprintPayload,
  CloudflareRequestMeta,
  IpIntelResult,
  TimezoneAnalysis,
  TrustAssessment,
  VisitRecord,
} from "./types";
import { analyzeWebRtcLeak, evaluateTrafficTrust } from "./scorer.ts";
import { analyzeTimezoneConsistency, checkLanguageCountryMatch } from "./timezone-scoring.ts";

export async function sha256Hex(input: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(input));
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");
}

export async function computeCompositeFingerprintHash(
  client: ClientFingerprintPayload | null
): Promise<string | null> {
  if (!client) return null;
  const parts = [
    client.graphics.canvasNoiseDetected ? "noisy-canvas" : client.graphics.canvasHash ?? "",
    client.graphics.webglHash ?? "",
    client.graphics.webglUnmaskedVendor ?? "",
    client.graphics.webglUnmaskedRenderer ?? "",
    client.audio.audioHash ?? "",
    client.fonts.hash ?? "",
    `${client.screen.width}x${client.screen.height}x${client.screen.colorDepth}@${client.screen.devicePixelRatio}`,
    String(client.navigator.hardwareConcurrency ?? ""),
    String(client.navigator.deviceMemory ?? ""),
    String(client.navigator.maxTouchPoints ?? ""),
    client.navigator.platform ?? "",
    client.capabilities.mathHash ?? "",
  ].join("|");
  return (await sha256Hex(parts)).slice(0, 24);
}

export async function countRepeatFingerprint(
  db: D1Database,
  fingerprintHash: string | null
): Promise<number> {
  if (!fingerprintHash) return 0;
  const row = await db
    .prepare("SELECT COUNT(*) as cnt FROM visits WHERE fingerprint_hash = ?")
    .bind(fingerprintHash)
    .first<{ cnt: number }>();
  return Number(row?.cnt ?? 0);
}

const REPEAT_24H_WINDOW_MS = 24 * 60 * 60 * 1000;

export async function checkRecent24hRepeat(
  db: D1Database,
  options: {
    ipAddress: string;
    fingerprintHash: string | null;
    redirectSlug?: string | null;
    maxAllowedHits?: number;
    skipCrossIpDeviceMatch?: boolean;
    nowMs?: number;
  }
): Promise<{
  seenIp24h: boolean;
  seenDevice24h: boolean;
  ipHits24h: number;
  deviceHits24h: number;
  isRepeat24h: boolean;
}> {
  const {
    ipAddress,
    fingerprintHash,
    redirectSlug,
    maxAllowedHits = 1,
    skipCrossIpDeviceMatch = false,
    nowMs = Date.now(),
  } = options;
  const cutoff = nowMs - REPEAT_24H_WINDOW_MS;
  const limit = Math.max(1, Math.min(100, Math.round(maxAllowedHits)));
  const slug = redirectSlug ? redirectSlug.trim() : null;

  const ipQuery = slug
    ? db
        .prepare(
          `SELECT COUNT(*) AS cnt FROM visits
           WHERE redirect_slug = ? AND ip_address = ? AND created_at >= ?
             AND COALESCE(route_decision, '') NOT IN ('shortlink_disabled_blog', 'passive_blog', 'bot_fallback_rule')`
        )
        .bind(slug, ipAddress, cutoff)
    : db
        .prepare(
          `SELECT COUNT(*) AS cnt FROM visits
           WHERE redirect_slug IS NULL AND COALESCE(path, '/') = '/' AND ip_address = ? AND created_at >= ?
             AND COALESCE(route_decision, '') NOT IN ('passive_blog', 'bot_fallback_rule')`
        )
        .bind(ipAddress, cutoff);

  const checkDevice = Boolean(fingerprintHash && !skipCrossIpDeviceMatch);
  const fpQuery = checkDevice
    ? slug
      ? db
          .prepare(
            `SELECT COUNT(*) AS cnt FROM visits
             WHERE redirect_slug = ? AND fingerprint_hash = ? AND created_at >= ?
               AND COALESCE(route_decision, '') NOT IN ('shortlink_disabled_blog', 'passive_blog', 'bot_fallback_rule')`
          )
          .bind(slug, fingerprintHash, cutoff)
      : db
          .prepare(
            `SELECT COUNT(*) AS cnt FROM visits
             WHERE redirect_slug IS NULL AND COALESCE(path, '/') = '/' AND fingerprint_hash = ? AND created_at >= ?
               AND COALESCE(route_decision, '') NOT IN ('passive_blog', 'bot_fallback_rule')`
          )
          .bind(fingerprintHash, cutoff)
    : null;

  const [ipRow, fpRow] = await Promise.all([
    ipAddress && ipAddress !== "0.0.0.0"
      ? ipQuery.first<{ cnt: number }>()
      : Promise.resolve(null),
    fpQuery ? fpQuery.first<{ cnt: number }>() : Promise.resolve(null),
  ]);

  const ipHits24h = Number(ipRow?.cnt ?? 0);
  const deviceHits24h = Number(fpRow?.cnt ?? 0);
  const seenIp24h = ipHits24h >= limit;
  const seenDevice24h = deviceHits24h >= limit;
  return {
    seenIp24h,
    seenDevice24h,
    ipHits24h,
    deviceHits24h,
    isRepeat24h: seenIp24h || seenDevice24h,
  };
}

export function extractPopAdsParams(queryParams: Record<string, string>) {
  const getAny = (keys: string[]): string | null => {
    for (const k of keys) {
      const val = queryParams[k] ?? queryParams[k.toLowerCase()] ?? queryParams[k.toUpperCase()];
      if (val !== undefined && val !== "") return val;
    }
    return null;
  };

  return {
    utmSource: getAny(["utm_source", "source", "src"]),
    utmMedium: getAny(["utm_medium", "medium"]),
    utmCampaign: getAny(["utm_campaign", "campaign", "campaignid", "campaign_id", "cid"]),
    websiteId: getAny(["website_id", "websiteid", "siteid", "site_id", "wid", "zoneid", "zone_id", "subid", "pubid"]),
    bid: getAny(["bid", "cpc", "cpm", "cost", "price"]),
    quality: getAny(["quality", "qual", "q"]),
    category: getAny(["category", "cat", "categoryid"]),
  };
}

export async function saveVisitRecord(
  db: D1Database,
  params: {
    id: string;
    fingerprintHash: string | null;
    cfMeta: CloudflareRequestMeta;
    ipIntel: IpIntelResult;
    tzAnalysis: TimezoneAnalysis;
    languageCountryMatch: boolean | null;
    assessment: TrustAssessment;
    client: ClientFingerprintPayload | null;
    jsExecuted: boolean;
    queryParams: Record<string, string>;
    landingUrl: string;
    path: string;
    referrer: string;
    serverProcessingMs?: number;
    redirectSlug?: string | null;
    redirectedTo?: string | null;
    routeDecision?: string | null;
    redirectStatus?: string | null;
  }
): Promise<void> {
  const now = Date.now();
  const {
    id,
    fingerprintHash,
    cfMeta,
    ipIntel,
    tzAnalysis,
    languageCountryMatch,
    assessment,
    client,
    jsExecuted,
    queryParams,
    landingUrl,
    path,
    referrer,
    serverProcessingMs,
    redirectSlug = null,
    redirectedTo = null,
    routeDecision = null,
    redirectStatus = null,
  } = params;

  const pop = extractPopAdsParams(queryParams);
  const webrtcIps = client?.network?.webrtcIps ?? [];
  const { mismatchedIps } = analyzeWebRtcLeak(cfMeta.ipAddress, webrtcIps);
  const webrtcMismatch = mismatchedIps.length > 0;

  const rawPayload = {
    version: 1,
    collectedAt: now,
    timing: {
      clientCollectMs: client?.behavior?.collectDurationMs ?? null,
      serverProcessingMs: serverProcessingMs ?? null,
    },
    cfMeta,
    ipIntel,
    tzAnalysis,
    languageCountryMatch,
    assessment,
    client,
  };

  await db
    .prepare(
      `INSERT INTO visits (
        id, created_at, updated_at,
        landing_url, path, referrer, utm_source, utm_medium, utm_campaign,
        popads_website_id, popads_bid, popads_quality, popads_category, query_params_json,
        redirect_slug, redirected_to, route_decision, redirect_status,
        fingerprint_hash, canvas_hash, canvas_noise_detected, webgl_hash, webgl_vendor, webgl_renderer,
        audio_hash, fonts_hash, fonts_count,
        ip_address, ip_version, cf_country, cf_region, cf_city, cf_postal_code, cf_continent,
        cf_latitude, cf_longitude, cf_timezone, cf_asn, cf_as_org, cf_colo,
        cf_http_protocol, cf_tls_version, cf_tls_cipher, cf_client_tcp_rtt, cf_bot_score,
        cf_verified_bot, cf_corporate_proxy,
        ip_type, is_datacenter, is_residential, is_mobile_carrier, is_vpn, is_proxy, is_tor, is_crawler,
        ip_provider_name, ip_intel_source,
        browser_timezone, browser_tz_offset, ip_tz_offset, tz_match_status, tz_diff_minutes,
        browser_languages, accept_language, language_country_match,
        user_agent, browser_name, browser_version, os_name, os_version, device_type,
        is_webview, is_headless, is_webdriver, spoof_flags_json,
        screen_resolution, viewport_size, device_pixel_ratio,
        hardware_concurrency, device_memory, max_touch_points,
        webrtc_ips_json, webrtc_ip_mismatch,
        dwell_ms, mouse_moves, clicks, scroll_depth, touch_events, was_focused, visibility_state, js_executed,
        trust_score, bot_risk_score, verdict, verdict_summary, raw_fingerprint_json
      ) VALUES (
        ?, ?, ?,
        ?, ?, ?, ?, ?, ?,
        ?, ?, ?, ?, ?,
        ?, ?, ?, ?,
        ?, ?, ?, ?, ?, ?,
        ?, ?, ?,
        ?, ?, ?, ?, ?, ?, ?,
        ?, ?, ?, ?, ?, ?,
        ?, ?, ?, ?, ?,
        ?, ?,
        ?, ?, ?, ?, ?, ?, ?, ?,
        ?, ?,
        ?, ?, ?, ?, ?,
        ?, ?, ?,
        ?, ?, ?, ?, ?, ?,
        ?, ?, ?, ?,
        ?, ?, ?,
        ?, ?, ?,
        ?, ?,
        ?, ?, ?, ?, ?, ?, ?, ?,
        ?, ?, ?, ?, ?
      )`
    )
    .bind(
      id,
      now,
      now,
      landingUrl || null,
      path || "/",
      (() => {
        if (referrer) return referrer;
        const hdrRef = cfMeta.headers.referer || "";
        if (!hdrRef) return null;
        try {
          if (landingUrl && new URL(hdrRef).origin === new URL(landingUrl).origin) {
            return null;
          }
        } catch {
          // ignore malformed URL
        }
        return hdrRef;
      })(),
      pop.utmSource,
      pop.utmMedium,
      pop.utmCampaign,
      pop.websiteId,
      pop.bid,
      pop.quality,
      pop.category,
      JSON.stringify(queryParams),
      redirectSlug,
      redirectedTo,
      routeDecision,
      redirectStatus,
      fingerprintHash,
      client?.graphics.canvasHash ?? null,
      client?.graphics.canvasNoiseDetected ? 1 : 0,
      client?.graphics.webglHash ?? null,
      client?.graphics.webglUnmaskedVendor || client?.graphics.webglVendor || null,
      client?.graphics.webglUnmaskedRenderer || client?.graphics.webglRenderer || null,
      client?.audio.audioHash ?? null,
      client?.fonts.hash ?? null,
      client?.fonts.count ?? 0,
      cfMeta.ipAddress,
      cfMeta.ipVersion,
      ipIntel.countryCode ?? cfMeta.country,
      cfMeta.region,
      cfMeta.city,
      cfMeta.postalCode,
      cfMeta.continent,
      cfMeta.latitude,
      cfMeta.longitude,
      ipIntel.timezone ?? cfMeta.timezone,
      ipIntel.asn ?? cfMeta.asn,
      ipIntel.asOrg ?? cfMeta.asOrganization,
      cfMeta.colo,
      cfMeta.httpProtocol,
      cfMeta.tlsVersion,
      cfMeta.tlsCipher,
      cfMeta.clientTcpRtt,
      cfMeta.botScore,
      cfMeta.verifiedBot ? 1 : 0,
      cfMeta.corporateProxy ? 1 : 0,
      ipIntel.ipType,
      ipIntel.isDatacenter ? 1 : 0,
      ipIntel.isResidential ? 1 : 0,
      ipIntel.isMobileCarrier ? 1 : 0,
      ipIntel.isVpn ? 1 : 0,
      ipIntel.isProxy ? 1 : 0,
      ipIntel.isTor ? 1 : 0,
      ipIntel.isCrawler ? 1 : 0,
      ipIntel.providerName,
      ipIntel.source,
      tzAnalysis.browserTimezone,
      client?.timezone.offsetMinutes ?? null,
      tzAnalysis.ipOffsetMinutes,
      tzAnalysis.status,
      tzAnalysis.diffMinutes,
      client ? JSON.stringify(client.navigator.languages) : null,
      cfMeta.headers.acceptLanguage,
      languageCountryMatch === null ? null : languageCountryMatch ? 1 : 0,
      client?.navigator.userAgent || cfMeta.headers.userAgent || null,
      assessment.parsedUa.browserName,
      assessment.parsedUa.browserVersion,
      assessment.parsedUa.osName,
      assessment.parsedUa.osVersion,
      assessment.parsedUa.deviceType,
      client?.automation.isWebView || cfMeta.headers.xRequestedWith ? 1 : 0,
      (client?.automation.headlessIndicators.length ?? 0) > 0 || assessment.parsedUa.deviceType === "bot" ? 1 : 0,
      client?.navigator.webdriver ? 1 : 0,
      JSON.stringify(assessment.flags),
      client ? `${client.screen.width}x${client.screen.height}` : null,
      client ? `${client.screen.innerWidth}x${client.screen.innerHeight}` : null,
      client?.screen.devicePixelRatio ?? null,
      client?.navigator.hardwareConcurrency ?? null,
      client?.navigator.deviceMemory ?? null,
      client?.navigator.maxTouchPoints ?? null,
      JSON.stringify(webrtcIps),
      webrtcMismatch ? 1 : 0,
      client?.behavior.dwellMs ?? 0,
      client?.behavior.mouseMoves ?? 0,
      client?.behavior.clicks ?? 0,
      client?.behavior.scrollDepth ?? 0,
      client?.behavior.touchEvents ?? 0,
      client?.behavior.wasFocused ? 1 : 0,
      client?.behavior.visibilityState ?? null,
      jsExecuted ? 1 : 0,
      assessment.trustScore,
      assessment.botRiskScore,
      assessment.verdict,
      assessment.verdictSummary,
      JSON.stringify(rawPayload)
    )
    .run();
}

export async function updateVisitRedirectStatus(
  db: D1Database,
  visitId: string,
  status: string,
  dwellMs?: number
): Promise<void> {
  const now = Date.now();
  const safeDwell =
    typeof dwellMs === "number" && Number.isFinite(dwellMs) && dwellMs >= 0
      ? Math.min(Math.round(dwellMs), 3_600_000)
      : null;
  // Preserve terminal confirmation statuses and original visibility_state
  await db
    .prepare(
      `UPDATE visits
       SET redirect_status = CASE
             WHEN COALESCE(redirect_status, '') IN ('navigated', 'clicked_fallback') THEN redirect_status
             ELSE ?
           END,
           redirect_confirmed_at = CASE
             WHEN COALESCE(redirect_status, '') IN ('navigated', 'clicked_fallback') THEN redirect_confirmed_at
             ELSE ?
           END,
           dwell_ms = CASE
             WHEN ? IS NOT NULL AND ? > COALESCE(dwell_ms, 0) THEN ?
             ELSE dwell_ms
           END,
           updated_at = ?
       WHERE id = ?`
    )
    .bind(status, now, safeDwell, safeDwell, safeDwell, now, visitId)
    .run();
}

export async function updateVisitEnrichment(
  db: D1Database,
  visitId: string,
  patch: {
    dwellMs?: number;
    mouseMoves?: number;
    clicks?: number;
    scrollDepth?: number;
    touchEvents?: number;
    wasFocused?: boolean;
    visibilityState?: string;
    webrtcIps?: string[];
    webrtcLocalCandidates?: string[];
    audioHash?: string | null;
    mediaDevices?: { audioinput: number; videoinput: number; audiooutput: number } | null;
    batteryCharging?: boolean | null;
    batteryLevel?: number | null;
    batteryChargingTime?: number | null;
    navigationTiming?: Record<string, number | null> | null;
  }
): Promise<void> {
  const existing = await db
    .prepare("SELECT * FROM visits WHERE id = ?")
    .bind(visitId)
    .first<VisitRecord>();
  if (!existing) return;

  const now = Date.now();
  const webrtcIps = patch.webrtcIps && patch.webrtcIps.length > 0 ? patch.webrtcIps : JSON.parse(existing.webrtc_ips_json || "[]") as string[];
  const { mismatchedIps, sameSubnetIps } = analyzeWebRtcLeak(existing.ip_address, webrtcIps);
  const webrtcMismatch = mismatchedIps.length > 0;

  let flags: AnomalyFlag[] = [];
  let raw: Record<string, any> = {};
  try {
    flags = JSON.parse(existing.spoof_flags_json || "[]");
  } catch {}
  try {
    raw = JSON.parse(existing.raw_fingerprint_json || "{}");
  } catch {}

  let trustScore = existing.trust_score;
  let verdict = existing.verdict;
  let verdictSummary = existing.verdict_summary;

  if (webrtcMismatch && existing.webrtc_ip_mismatch === 0) {
    flags.push({
      code: "WEBRTC_IP_MISMATCH",
      category: "network",
      severity: "high",
      title: "WebRTC IP Leak Mismatch",
      detail: `HTTP IP is ${existing.ip_address} while WebRTC STUN exposed ${mismatchedIps.join(", ")}.`,
      penalty: 35,
    });
    if (raw.assessment?.breakdown) {
      raw.assessment.breakdown.networkScore = Math.max(
        0,
        Number(raw.assessment.breakdown.networkScore ?? 100) - 35
      );
      const b = raw.assessment.breakdown;
      trustScore = Math.round(
        Math.max(
          0,
          Math.min(
            100,
            b.networkScore * 0.30 +
              b.timezoneScore * 0.20 +
              b.deviceScore * 0.28 +
              b.fingerprintScore * 0.14 +
              b.behaviorScore * 0.08
          )
        )
      );
    } else {
      trustScore = Math.max(0, trustScore - 11);
    }
    if (verdict === "REAL_HUMAN" && trustScore < 70) verdict = "SUSPICIOUS";
    verdictSummary = `WebRTC IP Leak (${mismatchedIps[0]}) • ${verdictSummary || ""}`;
  } else if (
    !webrtcMismatch &&
    sameSubnetIps.length > 0 &&
    !flags.some((f) => f.code === "WEBRTC_CGNAT_SAMESUBNET")
  ) {
    flags.push({
      code: "WEBRTC_CGNAT_SAMESUBNET",
      category: "network",
      severity: "info",
      title: "WebRTC Same-Subnet ISP NAT",
      detail: `HTTP IP ${existing.ip_address} and WebRTC IP ${sameSubnetIps.join(", ")} share the same /24 ISP block (normal residential CGNAT).`,
      penalty: 0,
    });
  }

  // Update raw payload with async telemetry
  if (raw.client) {
    raw.client.behavior = {
      ...(raw.client.behavior || {}),
      dwellMs: Math.max(existing.dwell_ms, patch.dwellMs ?? 0),
      mouseMoves: Math.max(existing.mouse_moves, patch.mouseMoves ?? 0),
      clicks: Math.max(existing.clicks, patch.clicks ?? 0),
      scrollDepth: Math.max(existing.scroll_depth, patch.scrollDepth ?? 0),
      touchEvents: Math.max(existing.touch_events, patch.touchEvents ?? 0),
      wasFocused: Boolean(existing.was_focused) || Boolean(patch.wasFocused),
      visibilityState: patch.visibilityState ?? existing.visibility_state,
    };
    if (patch.webrtcIps) raw.client.network = { ...(raw.client.network || {}), webrtcIps: patch.webrtcIps, webrtcLocalCandidates: patch.webrtcLocalCandidates ?? [] };
    if (patch.navigationTiming) raw.client.network = { ...(raw.client.network || {}), navigationTiming: patch.navigationTiming };
    if (patch.audioHash) raw.client.audio = { ...(raw.client.audio || {}), audioHash: patch.audioHash };
    if (patch.mediaDevices) raw.client.capabilities = { ...(raw.client.capabilities || {}), mediaDevices: patch.mediaDevices };
    if (patch.batteryLevel !== undefined) {
      raw.client.capabilities = {
        ...(raw.client.capabilities || {}),
        batteryCharging: patch.batteryCharging,
        batteryLevel: patch.batteryLevel,
        batteryChargingTime: patch.batteryChargingTime,
      };
    }
  }

  await db
    .prepare(
      `UPDATE visits SET
        updated_at = ?,
        dwell_ms = ?,
        mouse_moves = ?,
        clicks = ?,
        scroll_depth = ?,
        touch_events = ?,
        was_focused = ?,
        visibility_state = ?,
        webrtc_ips_json = ?,
        webrtc_ip_mismatch = ?,
        audio_hash = COALESCE(?, audio_hash),
        spoof_flags_json = ?,
        trust_score = ?,
        bot_risk_score = ?,
        verdict = ?,
        verdict_summary = ?,
        raw_fingerprint_json = ?
      WHERE id = ?`
    )
    .bind(
      now,
      Math.max(existing.dwell_ms, Math.round(patch.dwellMs ?? 0)),
      Math.max(existing.mouse_moves, Math.round(patch.mouseMoves ?? 0)),
      Math.max(existing.clicks, Math.round(patch.clicks ?? 0)),
      Math.max(existing.scroll_depth, Number(patch.scrollDepth ?? 0)),
      Math.max(existing.touch_events, Math.round(patch.touchEvents ?? 0)),
      existing.was_focused || patch.wasFocused ? 1 : 0,
      patch.visibilityState ?? existing.visibility_state,
      JSON.stringify(webrtcIps),
      webrtcMismatch ? 1 : existing.webrtc_ip_mismatch,
      patch.audioHash ?? null,
      JSON.stringify(flags),
      trustScore,
      100 - trustScore,
      verdict,
      verdictSummary,
      JSON.stringify(raw),
      visitId
    )
    .run();
}

export async function updateVisitWithRemoteIpIntel(
  db: D1Database,
  visitId: string,
  ipIntel: IpIntelResult
): Promise<void> {
  const existing = await db
    .prepare("SELECT * FROM visits WHERE id = ?")
    .bind(visitId)
    .first<VisitRecord>();
  if (!existing) return;

  let raw: Record<string, any> = {};
  try {
    raw = JSON.parse(existing.raw_fingerprint_json || "{}");
  } catch {
    return;
  }

  const cfMeta = raw.cfMeta as CloudflareRequestMeta | undefined;
  const client = (raw.client ?? null) as ClientFingerprintPayload | null;
  if (!cfMeta) return;

  const tzAnalysis = analyzeTimezoneConsistency(
    client?.timezone?.iana,
    client?.timezone?.offsetMinutes,
    ipIntel.timezone ?? cfMeta.timezone
  );
  const languageCountryMatch = checkLanguageCountryMatch(
    client?.navigator?.languages,
    ipIntel.countryCode ?? cfMeta.country
  );
  const repeatCount = await countRepeatFingerprint(db, existing.fingerprint_hash);

  const assessment = evaluateTrafficTrust({
    cfMeta,
    ipIntel,
    tzAnalysis,
    languageCountryMatch,
    client,
    jsExecuted: Boolean(existing.js_executed),
    repeatFingerprintCount: repeatCount,
  });

  raw.ipIntel = ipIntel;
  raw.tzAnalysis = tzAnalysis;
  raw.languageCountryMatch = languageCountryMatch;
  raw.assessment = assessment;

  await db
    .prepare(
      `UPDATE visits SET
        updated_at = ?,
        cf_country = ?,
        cf_timezone = ?,
        cf_asn = ?,
        cf_as_org = ?,
        ip_type = ?,
        is_datacenter = ?,
        is_residential = ?,
        is_mobile_carrier = ?,
        is_vpn = ?,
        is_proxy = ?,
        is_tor = ?,
        is_crawler = ?,
        ip_provider_name = ?,
        ip_intel_source = ?,
        ip_tz_offset = ?,
        tz_match_status = ?,
        tz_diff_minutes = ?,
        language_country_match = ?,
        spoof_flags_json = ?,
        trust_score = ?,
        bot_risk_score = ?,
        verdict = ?,
        verdict_summary = ?,
        raw_fingerprint_json = ?
      WHERE id = ?`
    )
    .bind(
      Date.now(),
      ipIntel.countryCode ?? cfMeta.country,
      ipIntel.timezone ?? cfMeta.timezone,
      ipIntel.asn ?? cfMeta.asn,
      ipIntel.asOrg ?? cfMeta.asOrganization,
      ipIntel.ipType,
      ipIntel.isDatacenter ? 1 : 0,
      ipIntel.isResidential ? 1 : 0,
      ipIntel.isMobileCarrier ? 1 : 0,
      ipIntel.isVpn ? 1 : 0,
      ipIntel.isProxy ? 1 : 0,
      ipIntel.isTor ? 1 : 0,
      ipIntel.isCrawler ? 1 : 0,
      ipIntel.providerName,
      ipIntel.source,
      tzAnalysis.ipOffsetMinutes,
      tzAnalysis.status,
      tzAnalysis.diffMinutes,
      languageCountryMatch === null ? null : languageCountryMatch ? 1 : 0,
      JSON.stringify(assessment.flags),
      assessment.trustScore,
      assessment.botRiskScore,
      assessment.verdict,
      assessment.verdictSummary,
      JSON.stringify(raw),
      visitId
    )
    .run();
}

const AGGREGATE_CACHE_TTL_MS = 180_000;
let cachedAggregates: {
  expiresAt: number;
  statsRes: Record<string, number | null> | null;
  websitesRes: Record<string, unknown>[];
  countriesRes: Record<string, unknown>[];
  pathRes: Record<string, unknown>[];
  referrersRes: Record<string, unknown>[];
} | null = null;

export interface VisitQueryFilters {
  verdict?: string;
  ipType?: string;
  tzStatus?: string;
  country?: string;
  pathFilter?: string;
  routeDecision?: string;
  visibility?: string;
  redirectStatus?: string;
  referrerFilter?: string;
  search?: string;
  limit?: number;
  offset?: number;
}

export async function listVisitsAndStats(db: D1Database, filters: VisitQueryFilters = {}) {
  const limit = Math.min(200, Math.max(10, filters.limit ?? 50));
  const offset = Math.max(0, filters.offset ?? 0);

  const whereClauses: string[] = [];
  const binds: unknown[] = [];

  if (filters.verdict && filters.verdict !== "ALL") {
    whereClauses.push("verdict = ?");
    binds.push(filters.verdict);
  }
  if (filters.ipType && filters.ipType !== "ALL") {
    if (filters.ipType === "DATACENTER_OR_VPN") {
      whereClauses.push("(is_datacenter = 1 OR is_vpn = 1 OR is_proxy = 1 OR is_tor = 1)");
    } else if (filters.ipType === "RESIDENTIAL_OR_MOBILE") {
      whereClauses.push("(is_residential = 1 OR is_mobile_carrier = 1)");
    } else {
      whereClauses.push("ip_type = ?");
      binds.push(filters.ipType);
    }
  }
  if (filters.tzStatus && filters.tzStatus !== "ALL") {
    whereClauses.push("tz_match_status = ?");
    binds.push(filters.tzStatus);
  }
  if (filters.country && filters.country !== "ALL") {
    whereClauses.push("cf_country = ?");
    binds.push(filters.country.toUpperCase());
  }
  if (filters.pathFilter && filters.pathFilter !== "ALL") {
    whereClauses.push("COALESCE(NULLIF(path, ''), '/') = ?");
    binds.push(filters.pathFilter);
  }
  if (filters.routeDecision && filters.routeDecision !== "ALL") {
    whereClauses.push("route_decision = ?");
    binds.push(filters.routeDecision);
  }
  if (filters.visibility && filters.visibility !== "ALL") {
    whereClauses.push("visibility_state = ?");
    binds.push(filters.visibility);
  }
  if (filters.redirectStatus && filters.redirectStatus !== "ALL") {
    if (filters.redirectStatus === "sent") {
      whereClauses.push("COALESCE(redirect_status, 'sent') = 'sent'");
    } else {
      whereClauses.push("redirect_status = ?");
      binds.push(filters.redirectStatus);
    }
  }
  if (filters.referrerFilter && filters.referrerFilter !== "ALL") {
    if (filters.referrerFilter === "(direct / no referrer)") {
      whereClauses.push(
        "(referrer IS NULL OR referrer = '' OR referrer LIKE 'https://cashpilotshub.com/%' OR referrer LIKE 'https://popads-traffic-guard.%')"
      );
    } else {
      whereClauses.push("referrer = ?");
      binds.push(filters.referrerFilter);
    }
  }
  if (filters.search && filters.search.trim()) {
    const q = `%${filters.search.trim()}%`;
    whereClauses.push(
      "(ip_address LIKE ? OR cf_as_org LIKE ? OR ip_provider_name LIKE ? OR fingerprint_hash LIKE ? OR popads_website_id LIKE ? OR redirect_slug LIKE ? OR path LIKE ? OR referrer LIKE ? OR utm_source LIKE ? OR utm_campaign LIKE ? OR user_agent LIKE ?)"
    );
    binds.push(q, q, q, q, q, q, q, q, q, q, q);
  }

  const whereSql = whereClauses.length > 0 ? `WHERE ${whereClauses.join(" AND ")}` : "";

  const countQuery = `SELECT COUNT(*) AS cnt FROM visits v ${whereSql}`;

  const listQuery = `
    SELECT v.*,
      (SELECT COUNT(*) FROM visits v2 WHERE v2.fingerprint_hash = v.fingerprint_hash AND v.fingerprint_hash IS NOT NULL) AS repeat_fingerprint_count,
      (SELECT COUNT(*) FROM visits v3 WHERE v3.ip_address = v.ip_address) AS repeat_ip_count
    FROM visits v
    ${whereSql}
    ORDER BY v.created_at DESC
    LIMIT ? OFFSET ?
  `;

  const statsQuery = `
    SELECT
      COUNT(*) AS total,
      SUM(CASE WHEN verdict = 'REAL_HUMAN' THEN 1 ELSE 0 END) AS real_human,
      SUM(CASE WHEN verdict = 'SUSPICIOUS' THEN 1 ELSE 0 END) AS suspicious,
      SUM(CASE WHEN verdict = 'LIKELY_FAKE_BOT' THEN 1 ELSE 0 END) AS fake_bot,
      SUM(CASE WHEN verdict = 'DATACENTER_TRAFFIC' THEN 1 ELSE 0 END) AS datacenter_verdict,
      SUM(CASE WHEN is_datacenter = 1 THEN 1 ELSE 0 END) AS datacenter_ips,
      SUM(CASE WHEN is_residential = 1 OR is_mobile_carrier = 1 THEN 1 ELSE 0 END) AS residential_ips,
      SUM(CASE WHEN is_vpn = 1 OR is_proxy = 1 OR is_tor = 1 THEN 1 ELSE 0 END) AS vpn_proxy_ips,
      SUM(CASE WHEN tz_match_status = 'mismatch' THEN 1 ELSE 0 END) AS tz_mismatch,
      SUM(CASE WHEN tz_match_status IN ('exact_match', 'offset_match') THEN 1 ELSE 0 END) AS tz_match,
      ROUND(AVG(trust_score), 1) AS avg_trust_score,
      COUNT(DISTINCT fingerprint_hash) AS unique_fingerprints,
      COUNT(DISTINCT ip_address) AS unique_ips,
      SUM(CASE WHEN route_decision IN ('shortlink_human', 'human_primary') AND visibility_state = 'visible' AND redirect_status IN ('navigated', 'clicked_fallback') THEN 1 ELSE 0 END) AS visible_navigated,
      SUM(CASE WHEN route_decision IN ('shortlink_human', 'human_primary') AND visibility_state = 'hidden' AND redirect_status IN ('navigated', 'clicked_fallback') THEN 1 ELSE 0 END) AS hidden_navigated,
      SUM(CASE WHEN route_decision IN ('shortlink_human', 'human_primary') AND COALESCE(redirect_status, 'sent') = 'sent' THEN 1 ELSE 0 END) AS human_sent_unconfirmed,
      SUM(CASE WHEN route_decision IN ('shortlink_human', 'human_primary') AND redirect_status IN ('closed_before_visible', 'blocked_or_stalled', 'waiting_visible') THEN 1 ELSE 0 END) AS human_closed_or_stalled,
      ROUND(AVG(CASE WHEN route_decision IN ('shortlink_human', 'human_primary') AND redirect_status IN ('navigated', 'clicked_fallback') AND redirect_confirmed_at > created_at THEN (redirect_confirmed_at - created_at) END), 0) AS avg_redirect_ms
    FROM visits
  `;

  const topWebsitesQuery = `
    SELECT
      COALESCE(NULLIF(popads_website_id, ''), '(direct / no website_id)') AS website_id,
      COUNT(*) AS total,
      SUM(CASE WHEN verdict = 'REAL_HUMAN' THEN 1 ELSE 0 END) AS real_human,
      SUM(CASE WHEN is_datacenter = 1 OR is_vpn = 1 OR is_proxy = 1 THEN 1 ELSE 0 END) AS dc_vpn,
      ROUND(AVG(trust_score), 1) AS avg_score
    FROM visits
    GROUP BY website_id
    ORDER BY total DESC
    LIMIT 10
  `;

  const topCountriesQuery = `
    SELECT
      COALESCE(cf_country, '??') AS country,
      COUNT(*) AS total,
      ROUND(AVG(trust_score), 1) AS avg_score
    FROM visits
    GROUP BY country
    ORDER BY total DESC
    LIMIT 12
  `;

  const pathBreakdownQuery = `
    SELECT
      COALESCE(NULLIF(path, ''), '/') AS path,
      COUNT(*) AS total,
      SUM(CASE WHEN verdict = 'REAL_HUMAN' THEN 1 ELSE 0 END) AS real_human,
      SUM(CASE WHEN verdict != 'REAL_HUMAN' THEN 1 ELSE 0 END) AS bots_or_dc,
      SUM(CASE WHEN route_decision = 'repeat_24h_rule' THEN 1 ELSE 0 END) AS repeat_24h,
      SUM(CASE WHEN redirected_to IS NOT NULL AND redirected_to != '' THEN 1 ELSE 0 END) AS redirected,
      ROUND(AVG(trust_score), 1) AS avg_score
    FROM visits
    GROUP BY COALESCE(NULLIF(path, ''), '/')
    ORDER BY total DESC
    LIMIT 20
  `;

  const topReferrersQuery = `
    SELECT
      CASE
        WHEN referrer IS NULL OR referrer = ''
          OR referrer LIKE 'https://cashpilotshub.com/%'
          OR referrer LIKE 'https://popads-traffic-guard.%'
        THEN '(direct / no referrer)'
        ELSE referrer
      END AS referrer,
      COUNT(*) AS total,
      SUM(CASE WHEN verdict = 'REAL_HUMAN' THEN 1 ELSE 0 END) AS real_human,
      SUM(CASE WHEN is_datacenter = 1 OR is_vpn = 1 OR is_proxy = 1 THEN 1 ELSE 0 END) AS dc_vpn,
      SUM(CASE WHEN route_decision IN ('shortlink_human', 'human_primary') AND visibility_state = 'visible' AND redirect_status IN ('navigated', 'clicked_fallback') THEN 1 ELSE 0 END) AS visible_navigated,
      ROUND(AVG(trust_score), 1) AS avg_score
    FROM visits
    GROUP BY 1
    ORDER BY total DESC
    LIMIT 20
  `;

  const now = Date.now();
  const useAggCache = cachedAggregates !== null && cachedAggregates.expiresAt > now;
  const skipCountQuery = whereSql === "" && useAggCache && cachedAggregates?.statsRes !== null;

  const [countRes, listRes] = await Promise.all([
    skipCountQuery
      ? Promise.resolve(null)
      : db.prepare(countQuery).bind(...binds).first<{ cnt: number }>(),
    db.prepare(listQuery).bind(...binds, limit, offset).all<VisitRecord>(),
  ]);

  let agg = cachedAggregates;
  if (!useAggCache || !agg) {
    const [statsRes, websitesRes, countriesRes, pathRes, referrersRes] = await Promise.all([
      db.prepare(statsQuery).first<Record<string, number | null>>(),
      db.prepare(topWebsitesQuery).all<Record<string, unknown>>(),
      db.prepare(topCountriesQuery).all<Record<string, unknown>>(),
      db.prepare(pathBreakdownQuery).all<Record<string, unknown>>(),
      db.prepare(topReferrersQuery).all<Record<string, unknown>>(),
    ]);
    agg = {
      expiresAt: now + AGGREGATE_CACHE_TTL_MS,
      statsRes,
      websitesRes: websitesRes.results ?? [],
      countriesRes: countriesRes.results ?? [],
      pathRes: pathRes.results ?? [],
      referrersRes: referrersRes.results ?? [],
    };
    cachedAggregates = agg;
  }

  const statsRes = agg.statsRes;
  const totalFiltered = skipCountQuery
    ? Number(statsRes?.total ?? 0)
    : Number(countRes?.cnt ?? 0);

  return {
    visits: listRes.results ?? [],
    pagination: {
      totalFiltered,
      limit,
      offset,
      page: Math.floor(offset / limit) + 1,
      totalPages: Math.max(1, Math.ceil(totalFiltered / limit)),
    },
    stats: {
      total: Number(statsRes?.total ?? 0),
      realHuman: Number(statsRes?.real_human ?? 0),
      suspicious: Number(statsRes?.suspicious ?? 0),
      fakeBot: Number(statsRes?.fake_bot ?? 0),
      datacenterVerdict: Number(statsRes?.datacenter_verdict ?? 0),
      datacenterIps: Number(statsRes?.datacenter_ips ?? 0),
      residentialIps: Number(statsRes?.residential_ips ?? 0),
      vpnProxyIps: Number(statsRes?.vpn_proxy_ips ?? 0),
      tzMismatch: Number(statsRes?.tz_mismatch ?? 0),
      tzMatch: Number(statsRes?.tz_match ?? 0),
      avgTrustScore: Number(statsRes?.avg_trust_score ?? 0),
      uniqueFingerprints: Number(statsRes?.unique_fingerprints ?? 0),
      uniqueIps: Number(statsRes?.unique_ips ?? 0),
      visibleNavigated: Number(statsRes?.visible_navigated ?? 0),
      hiddenNavigated: Number(statsRes?.hidden_navigated ?? 0),
      humanSentUnconfirmed: Number(statsRes?.human_sent_unconfirmed ?? 0),
      humanClosedOrStalled: Number(statsRes?.human_closed_or_stalled ?? 0),
      avgRedirectMs: Number(statsRes?.avg_redirect_ms ?? 0),
    },
    topWebsites: agg.websitesRes,
    topCountries: agg.countriesRes,
    pathBreakdown: agg.pathRes,
    topReferrers: agg.referrersRes,
  };
}
