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
import { buildSelfReferrerCondition } from "./self-referrer.ts";

export async function sha256Hex(input: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(input));
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");
}

export async function computeCompositeFingerprintHash(
  client: ClientFingerprintPayload | null
): Promise<string | null> {
  if (!client) return null;
  const randomized = isFingerprintRandomized(client);
  if (randomized) return null;
  const parts = [
    client.graphics.canvasHash ?? "",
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

/**
 * True when the browser randomizes its canvas/WebGL/audio/font fingerprints every load
 * (iOS Advanced Fingerprinting Protection, Brave farbling, anti-detect spoofing).
 *
 * For these browsers the render-based entropy cannot be used to tell devices apart, so the
 * stable device hash falls back to coarse hardware signals — which are shared by every
 * device of the same model (collisions!). Callers use this flag to know that the device
 * hash is NOT reliable for 24h repeat detection on this visit and must rely on IP instead.
 */
export function isFingerprintRandomized(client: ClientFingerprintPayload | null): boolean {
  if (!client) return false;
  const g = client.graphics;
  return Boolean(g.canvasNoiseDetected || g.canvasSeededNoise || g.webglNoiseDetected);
}

/**
 * Stable device hash for 24h repeat/cap detection.
 *
 * Uses coarse, stable navigator/screen/timezone signals PLUS per-device render entropy
 * (canvas/WebGL/audio/fonts) when the browser is NOT randomizing them. When the browser
 * randomizes (Safari/Brave), the render entropy is dropped so the same device stays stable
 * across reloads — but the resulting hash then only reflects the device *model*, so it is
 * not safe for cross-user repeat detection. Use {@link isFingerprintRandomized} to gate that.
 */
export async function computeStableDeviceHash(
  client: ClientFingerprintPayload | null
): Promise<string | null> {
  if (!client) return null;
  const nav = client.navigator;
  const ua = nav.userAgent ?? "";
  // Keep only the coarse UA pieces (browser family + OS + device class) — drop volatile build numbers.
  const uaFamily = [
    /(Edg|Edge|OPR|Opera|SamsungBrowser|Chrome|CriOS|Firefox|FxiOS|Safari)\/?([\d]+)?/i.exec(ua)?.[1] ?? "",
    /(Windows NT [\d.]+|Mac OS X [\d_.]+|Android [\d.]+|iPhone OS [\d_]+|iPad; CPU OS [\d_]+|Linux)/i.exec(ua)?.[1] ?? "",
    /Mobile|Tablet|iPad/i.test(ua) ? "mobileish" : "desktopish",
  ].join("~");

  // Per-device entropy: canvas/WebGL/audio/font fingerprints reliably differ BETWEEN
  // physical devices of the same model (different GPU, drivers, DAC, installed fonts).
  // They are ONLY included when the browser is not randomizing them, otherwise the same
  // device would hash differently on every load (the original reason they were excluded).
  //
  // - canvasNoiseDetected / webglNoiseDetected / canvasSeededNoise = browser randomizes
  //   the value each load (Brave farbling, iOS Advanced Fingerprinting Protection,
  //   anti-detect spoofing) -> exclude, fall back to coarse hardware signals.
  // - fonts.detected (the actual font list) is stable per install even when fonts.hash is
  //   noisy, so it is always usable for entropy.
  const g = client.graphics;
  // If the browser randomizes canvas (iOS AFP/Brave farbling/anti-detect), it randomizes
  // the other render fingerprints too, so fall back entirely to coarse hardware signals.
  const fpRandomized = Boolean(g.canvasNoiseDetected || g.canvasSeededNoise || g.webglNoiseDetected);
  const deviceEntropy = fpRandomized
    ? ""
    : [g.canvasHash ?? "", g.webglUnmaskedRenderer ?? g.webglRenderer ?? "", g.webglHash ?? "", client.audio?.audioHash ?? "", client.fonts?.hash ?? ""].join("~");

  const parts = [
    uaFamily,
    `${client.screen.width}x${client.screen.height}x${client.screen.colorDepth}`,
    `${client.screen.availWidth || ""}x${client.screen.availHeight || ""}`,
    String(Math.round(client.screen.devicePixelRatio * 100)),
    String(nav.hardwareConcurrency ?? ""),
    String(nav.deviceMemory ?? ""),
    String(nav.maxTouchPoints ?? ""),
    nav.platform ?? "",
    nav.vendor ?? "",
    String(nav.cookieEnabled ?? ""),
    String(nav.pdfViewerEnabled ?? ""),
    String(nav.pluginsCount ?? ""),
    String(nav.mimeTypesCount ?? ""),
    client.timezone.iana ?? "",
    String(client.timezone.offsetMinutes ?? ""),
    (nav.languages ?? []).slice(0, 2).join(","),
    deviceEntropy,
  ].join("|");
  return (await sha256Hex(parts)).slice(0, 24);
}

export async function countRepeatFingerprint(
  db: D1Database,
  fingerprintHash: string | null
): Promise<number> {
  if (!fingerprintHash) return 0;
  const row = await db
    .prepare(
      "SELECT COUNT(*) as cnt FROM visits WHERE fingerprint_hash = ? AND COALESCE(route_decision, '') != 'lander_entry'"
    )
    .bind(fingerprintHash)
    .first<{ cnt: number }>();
  return Number(row?.cnt ?? 0);
}

const REPEAT_24H_WINDOW_MS = 24 * 60 * 60 * 1000;

export async function checkRecent24hRepeat(
  db: D1Database,
  options: {
    ipAddress: string;
    /** Stable device hash (not the volatile fingerprint hash) for cross-IP device matching. */
    deviceHash: string | null;
    redirectSlug?: string | null;
    maxAllowedHits?: number;
    skipCrossIpDeviceMatch?: boolean;
    /**
     * Whether the device hash can be trusted to identify a physical device. Set false for
     * browsers that randomize fingerprints (Safari/Brave), where the device hash collapses
     * to the device *model* and would false-match every same-model visitor. When false,
     * repeat detection relies on IP only — the device hash is still stored for analytics.
     */
    deviceReliable?: boolean;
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
    deviceHash,
    redirectSlug,
    maxAllowedHits = 1,
    skipCrossIpDeviceMatch = false,
    deviceReliable = true,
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
             AND COALESCE(route_decision, '') NOT IN ('shortlink_disabled_blog', 'passive_blog', 'bot_fallback_rule', 'lander_entry')`
        )
        .bind(slug, ipAddress, cutoff)
    : db
        .prepare(
          `SELECT COUNT(*) AS cnt FROM visits
           WHERE redirect_slug IS NULL AND COALESCE(path, '/') = '/' AND ip_address = ? AND created_at >= ?
             AND COALESCE(route_decision, '') NOT IN ('passive_blog', 'bot_fallback_rule', 'lander_entry')`
        )
        .bind(ipAddress, cutoff);

  // Only trust the device hash when the browser is not randomizing fingerprints. Noisy
  // browsers (Safari/Brave) hash to the device model, so matching on it would flag every
  // same-model visitor as a repeat — there we rely on IP alone.
  const checkDevice = Boolean(deviceHash && deviceReliable && !skipCrossIpDeviceMatch);
  const fpQuery = checkDevice
    ? slug
      ? db
          .prepare(
            `SELECT COUNT(*) AS cnt FROM visits
             WHERE redirect_slug = ? AND device_hash = ? AND created_at >= ?
               AND COALESCE(route_decision, '') NOT IN ('shortlink_disabled_blog', 'passive_blog', 'bot_fallback_rule', 'lander_entry')`
          )
          .bind(slug, deviceHash, cutoff)
      : db
          .prepare(
            `SELECT COUNT(*) AS cnt FROM visits
             WHERE redirect_slug IS NULL AND COALESCE(path, '/') = '/' AND device_hash = ? AND created_at >= ?
               AND COALESCE(route_decision, '') NOT IN ('passive_blog', 'bot_fallback_rule', 'lander_entry')`
          )
          .bind(deviceHash, cutoff)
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

/**
 * Lightweight lander-entry record. Uses only free Cloudflare data (IP/country/ASN) plus
 * the local ASN classifier — no third-party IP API call. Stored as route_decision='lander_entry'
 * so lander views can be compared against actual clicks.
 */
export async function saveLanderEntry(
  db: D1Database,
  params: {
    id: string;
    cfMeta: CloudflareRequestMeta;
    ipIntel: IpIntelResult;
    tzAnalysis: TimezoneAnalysis;
    languageCountryMatch: boolean | null;
    assessment: TrustAssessment;
    client: ClientFingerprintPayload | null;
    queryParams: Record<string, string>;
    landingUrl: string;
    path: string;
    referrer: string;
    redirectSlug: string;
  }
): Promise<void> {
  const now = Date.now();
  const pop = extractPopAdsParams(params.queryParams);
  const client = params.client;
  const assessment = params.assessment;
  const tzAnalysis = params.tzAnalysis;
  const webrtcIps = client?.network?.webrtcIps ?? [];
  const fingerprintHash = client ? await computeCompositeFingerprintHash(client) : null;

  await db
    .prepare(
      `INSERT INTO visits (
        id, created_at, updated_at, landing_url, path, referrer,
        utm_source, utm_medium, utm_campaign, popads_website_id, popads_bid, popads_quality, popads_category,
        query_params_json, redirect_slug, route_decision,
        fingerprint_hash, device_hash, user_agent, device_type, os_name, browser_name,
        ip_address, ip_version, cf_country, cf_timezone, cf_asn, cf_as_org,
        ip_type, is_datacenter, is_residential, is_mobile_carrier, is_vpn, is_proxy, is_tor, is_crawler,
        ip_provider_name, ip_intel_source,
        browser_timezone, browser_tz_offset, ip_tz_offset, tz_match_status, tz_diff_minutes,
        language_country_match,
        trust_score, bot_risk_score, verdict, verdict_summary, spoof_flags_json,
        webrtc_ips_json, webrtc_ip_mismatch, js_executed,
        raw_fingerprint_json
      ) VALUES (
        ?, ?, ?, ?, ?, ?,
        ?, ?, ?, ?, ?, ?, ?,
        ?, ?, ?,
        ?, ?, ?, ?, ?, ?,
        ?, ?, ?, ?, ?, ?,
        ?, ?, ?, ?, ?, ?, ?, ?,
        ?, ?,
        ?, ?, ?, ?, ?,
        ?,
        ?, ?, ?, ?, ?,
        ?, ?, ?,
        ?
      )`
    )
    .bind(
      params.id,
      now,
      now,
      params.landingUrl || null,
      params.path || "/",
      params.referrer || null,
      pop.utmSource,
      pop.utmMedium,
      pop.utmCampaign,
      pop.websiteId,
      pop.bid,
      pop.quality,
      pop.category,
      JSON.stringify(params.queryParams),
      params.redirectSlug,
      "lander_entry",
      fingerprintHash,
      await computeStableDeviceHash(client),
      client?.navigator.userAgent || params.cfMeta.headers.userAgent || null,
      assessment.parsedUa.deviceType,
      assessment.parsedUa.osName,
      assessment.parsedUa.browserName,
      params.cfMeta.ipAddress,
      params.cfMeta.ipVersion,
      params.ipIntel.countryCode ?? params.cfMeta.country,
      params.ipIntel.timezone ?? params.cfMeta.timezone,
      params.ipIntel.asn ?? params.cfMeta.asn,
      params.ipIntel.asOrg ?? params.cfMeta.asOrganization,
      params.ipIntel.ipType,
      params.ipIntel.isDatacenter ? 1 : 0,
      params.ipIntel.isResidential ? 1 : 0,
      params.ipIntel.isMobileCarrier ? 1 : 0,
      params.ipIntel.isVpn ? 1 : 0,
      params.ipIntel.isProxy ? 1 : 0,
      params.ipIntel.isTor ? 1 : 0,
      params.ipIntel.isCrawler ? 1 : 0,
      params.ipIntel.providerName,
      params.ipIntel.source,
      tzAnalysis.browserTimezone,
      client?.timezone.offsetMinutes ?? null,
      tzAnalysis.ipOffsetMinutes,
      tzAnalysis.status,
      tzAnalysis.diffMinutes,
      params.languageCountryMatch === null ? null : params.languageCountryMatch ? 1 : 0,
      assessment.trustScore,
      assessment.botRiskScore,
      assessment.verdict,
      assessment.verdictSummary,
      JSON.stringify(assessment.flags),
      JSON.stringify(webrtcIps),
      0,
      1,
      JSON.stringify({ version: 1, landerEntry: true, collectedAt: now, assessment, tzAnalysis })
    )
    .run();
}

export async function saveVisitRecord(
  db: D1Database,
  params: {
    id: string;
    fingerprintHash: string | null;
    deviceHash?: string | null;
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
        fingerprint_hash, device_hash, canvas_hash, canvas_noise_detected, webgl_hash, webgl_vendor, webgl_renderer,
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
        ?, ?, ?, ?, ?, ?, ?,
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
      params.deviceHash ?? null,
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
      (() => {
        const hl = client?.automation.headlessIndicators ?? [];
        const strong = hl.some((s) => /webdriver|selenium|playwright|__pw|puppeteer|phantom|nightmare|callphantom|headlesschrome|cdc_|domautomation/i.test(String(s)));
        return strong || client?.navigator.webdriver || assessment.parsedUa.deviceType === "bot" ? 1 : 0;
      })(),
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
  dwellMs?: number,
  redirectStartedMs?: number
): Promise<void> {
  const now = Date.now();
  const safeDwell =
    typeof dwellMs === "number" && Number.isFinite(dwellMs) && dwellMs >= 0
      ? Math.min(Math.round(dwellMs), 3_600_000)
      : null;
  const safeRedirectStart =
    typeof redirectStartedMs === "number" &&
    Number.isFinite(redirectStartedMs) &&
    redirectStartedMs >= 0
      ? Math.min(Math.round(redirectStartedMs), 3_600_000)
      : null;
  // Preserve terminal confirmation statuses; only mark redirect_confirmed_at on a real confirmation
  // (not on the earlier "redirecting" start beacon).
  const isConfirmation = status === "navigated" || status === "clicked_fallback";
  await db
    .prepare(
      `UPDATE visits
       SET redirect_status = CASE
             WHEN COALESCE(redirect_status, '') IN ('navigated', 'clicked_fallback') THEN redirect_status
             ELSE ?
           END,
           redirect_confirmed_at = CASE
             WHEN COALESCE(redirect_status, '') IN ('navigated', 'clicked_fallback') THEN redirect_confirmed_at
             WHEN ? = 1 THEN ?
             ELSE redirect_confirmed_at
           END,
           dwell_ms = CASE
             WHEN ? IS NOT NULL AND ? > COALESCE(dwell_ms, 0) THEN ?
             ELSE dwell_ms
           END,
           redirect_started_ms = COALESCE(?, redirect_started_ms),
           updated_at = ?
       WHERE id = ?`
    )
    .bind(
      status,
      isConfirmation ? 1 : 0,
      now,
      safeDwell,
      safeDwell,
      safeDwell,
      safeRedirectStart,
      now,
      visitId
    )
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
type AggregateCacheValue = {
  expiresAt: number;
  statsRes: Record<string, number | null> | null;
  websitesRes: Record<string, unknown>[];
  countriesRes: Record<string, unknown>[];
  pathRes: Record<string, unknown>[];
  referrersRes: Record<string, unknown>[];
};
let cachedAggregates: AggregateCacheValue | null = null;

// Cross-isolate shared aggregate cache (D1-backed) so the 5 full-table scans are not
// re-run by every isolate / every admin refresh. Tolerates a missing table (falls back to memory).
// Returns a discriminated result so callers can tell "cache miss/deleted" (recompute) apart
// from "DB error" (safe to fall back to the in-memory cache).
type SharedCacheRead =
  | { status: "hit"; value: AggregateCacheValue }
  | { status: "miss" }
  | { status: "error" };

async function readSharedAggregateCache(db: D1Database, now: number): Promise<SharedCacheRead> {
  try {
    const row = await db
      .prepare("SELECT payload_json, expires_at FROM admin_stats_cache WHERE id = 1")
      .first<{ payload_json: string; expires_at: number }>();
    if (!row || row.expires_at <= now) return { status: "miss" };
    const parsed = JSON.parse(row.payload_json) as Omit<AggregateCacheValue, "expiresAt">;
    return {
      status: "hit",
      value: {
        expiresAt: row.expires_at,
        statsRes: parsed.statsRes ?? null,
        websitesRes: parsed.websitesRes ?? [],
        countriesRes: parsed.countriesRes ?? [],
        pathRes: parsed.pathRes ?? [],
        referrersRes: parsed.referrersRes ?? [],
      },
    };
  } catch {
    return { status: "error" };
  }
}

// Call after any visit deletion so KPI/aggregate cards refresh immediately instead of
// serving stale numbers until the 180s TTL expires (memory + D1 shared cache).
export async function invalidateAdminStatsCache(db: D1Database): Promise<void> {
  cachedAggregates = null;
  try {
    await db.prepare("DELETE FROM admin_stats_cache WHERE id = 1").run();
  } catch {
    // Table may not exist yet; memory cache is already cleared.
  }
}

async function writeSharedAggregateCache(db: D1Database, agg: AggregateCacheValue): Promise<void> {
  try {
    const { expiresAt, ...payload } = agg;
    await db
      .prepare(
        `INSERT INTO admin_stats_cache (id, expires_at, payload_json)
         VALUES (1, ?, ?)
         ON CONFLICT(id) DO UPDATE SET expires_at = excluded.expires_at, payload_json = excluded.payload_json`
      )
      .bind(expiresAt, JSON.stringify(payload))
      .run();
  } catch {
    // Table may not exist yet; memory cache still works.
  }
}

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
  /** Current request host, used to detect self-referrals without hardcoding a domain. */
  selfHost?: string | null;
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
      const selfRef = buildSelfReferrerCondition(filters.selfHost);
      whereClauses.push(selfRef.fragment);
      binds.push(...selfRef.binds);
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

  // Explicit column list instead of `v.*`: the visits table has ~99 columns and D1 caps a
  // result set at 100 columns. Adding the 2 repeat-count subqueries to `v.*` overflowed that
  // limit ("too many columns in result set"), returning HTTP 500 for the whole dashboard.
  // We list every column except device_hash (not shown in the list UI) so 98 + 2 subqueries = 100.
  const listQuery = `
    SELECT
      v.id, v.created_at, v.updated_at, v.landing_url, v.path, v.referrer,
      v.utm_source, v.utm_medium, v.utm_campaign,
      v.popads_website_id, v.popads_bid, v.popads_quality, v.popads_category, v.query_params_json,
      v.fingerprint_hash, v.canvas_hash, v.canvas_noise_detected, v.webgl_hash, v.webgl_vendor, v.webgl_renderer,
      v.audio_hash, v.fonts_hash, v.fonts_count,
      v.ip_address, v.ip_version, v.cf_country, v.cf_region, v.cf_city, v.cf_postal_code, v.cf_continent,
      v.cf_latitude, v.cf_longitude, v.cf_timezone, v.cf_asn, v.cf_as_org, v.cf_colo,
      v.cf_http_protocol, v.cf_tls_version, v.cf_tls_cipher, v.cf_client_tcp_rtt, v.cf_bot_score,
      v.cf_verified_bot, v.cf_corporate_proxy,
      v.ip_type, v.is_datacenter, v.is_residential, v.is_mobile_carrier, v.is_vpn, v.is_proxy, v.is_tor, v.is_crawler,
      v.ip_provider_name, v.ip_intel_source,
      v.browser_timezone, v.browser_tz_offset, v.ip_tz_offset, v.tz_match_status, v.tz_diff_minutes,
      v.browser_languages, v.accept_language, v.language_country_match,
      v.user_agent, v.browser_name, v.browser_version, v.os_name, v.os_version, v.device_type,
      v.is_webview, v.is_headless, v.is_webdriver, v.spoof_flags_json,
      v.screen_resolution, v.viewport_size, v.device_pixel_ratio,
      v.hardware_concurrency, v.device_memory, v.max_touch_points,
      v.webrtc_ips_json, v.webrtc_ip_mismatch,
      v.dwell_ms, v.mouse_moves, v.clicks, v.scroll_depth, v.touch_events, v.was_focused, v.visibility_state, v.js_executed,
      v.trust_score, v.bot_risk_score, v.verdict, v.verdict_summary, v.raw_fingerprint_json,
      v.redirect_slug, v.redirected_to, v.route_decision, v.redirect_status, v.redirect_confirmed_at, v.redirect_started_ms,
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
      SUM(CASE WHEN verdict != 'REAL_HUMAN' THEN 1 ELSE 0 END) AS bot,
      SUM(CASE WHEN is_datacenter = 1 OR is_vpn = 1 OR is_proxy = 1 THEN 1 ELSE 0 END) AS dc_vpn,
      ROUND(
        100.0 * SUM(CASE WHEN verdict = 'REAL_HUMAN' THEN 1 ELSE 0 END) / COUNT(*),
        0
      ) AS human_pct,
      ROUND(AVG(trust_score), 1) AS avg_score
    FROM visits
    GROUP BY website_id
    ORDER BY total DESC
    LIMIT 20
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

  const selfRef = buildSelfReferrerCondition(filters.selfHost);
  const topReferrersQuery = `
    SELECT
      CASE
        WHEN ${selfRef.fragment}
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

  // Resolve the aggregate cache BEFORE the count/list queries so we know whether the
  // count can be skipped. Always consult the shared D1 row (a single tiny read) so a
  // delete/update performed by another PM2 worker invalidates this worker's memory cache.
  const shared = await readSharedAggregateCache(db, now);
  let agg: AggregateCacheValue | null = null;
  if (shared.status === "hit") {
    agg = shared.value;
    cachedAggregates = agg;
  } else if (shared.status === "error") {
    // DB hiccup: prefer a still-valid in-memory cache rather than recomputing.
    if (cachedAggregates && cachedAggregates.expiresAt > now) agg = cachedAggregates;
  } else {
    // Cache miss / row was deleted by a Clear Logs action: drop stale memory too.
    cachedAggregates = null;
  }

  const skipCountQuery = whereSql === "" && agg !== null && agg.statsRes !== null;

  const [countRes, listRes] = await Promise.all([
    skipCountQuery
      ? Promise.resolve(null)
      : db.prepare(countQuery).bind(...binds).first<{ cnt: number }>(),
    db.prepare(listQuery).bind(...binds, limit, offset).all<VisitRecord>(),
  ]);

  if (!agg) {
    const [statsRes, websitesRes, countriesRes, pathRes, referrersRes] = await Promise.all([
      db.prepare(statsQuery).first<Record<string, number | null>>(),
      db.prepare(topWebsitesQuery).all<Record<string, unknown>>(),
      db.prepare(topCountriesQuery).all<Record<string, unknown>>(),
      db.prepare(pathBreakdownQuery).all<Record<string, unknown>>(),
      db.prepare(topReferrersQuery).bind(...selfRef.binds).all<Record<string, unknown>>(),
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
    await writeSharedAggregateCache(db, agg);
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
