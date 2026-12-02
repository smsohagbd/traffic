import { env } from "@/lib/env";
import { getRequestExecutionContext } from "vinext/shims/request-context";
import { extractCloudflareRequestMeta } from "@/lib/cf-request";
import {
  enrichIpAndCacheInBackground,
  fetchFastKeyedIpIntel,
  resolveFastIpIntelligence,
  resolveHybridIpIntelligence,
} from "@/lib/ip-intel";
import { analyzeTimezoneConsistency, checkLanguageCountryMatch } from "@/lib/timezone-scoring";
import { evaluateTrafficTrust } from "@/lib/scorer";
import {
  buildCleanRedirectDestination,
  getRedirectLinkBySlug,
  getRedirectSettings,
  isVisitorAllowedWithRules,
  recordRedirectLinkHit,
  resolveGeoTargetUrl,
  sanitizeSlug,
} from "@/lib/redirects-db";
import {
  checkRecent24hRepeat,
  computeCompositeFingerprintHash,
  computeStableDeviceHash,
  countRepeatFingerprint,
  isFingerprintRandomized,
  saveVisitRecord,
  updateVisitWithRemoteIpIntel,
} from "@/lib/visits-db";
import type { ClientFingerprintPayload } from "@/lib/types";

function avoidsSelfLoop(destUrl: string | null, currentPath: string, requestOrigin: string): string | null {
  if (!destUrl) return null;
  try {
    const parsed = new URL(destUrl, requestOrigin);
    if (parsed.origin === requestOrigin && parsed.pathname === currentPath) {
      return null;
    }
    return destUrl;
  } catch {
    return null;
  }
}

export async function POST(request: Request) {
  const reqStart = performance.now();
  try {
    const ctx = getRequestExecutionContext();
    const waitUntil = ctx ? (p: Promise<unknown>) => ctx.waitUntil(p) : undefined;

    const rawText = await request.text();
    if (!rawText || rawText.length > 250_000) {
      return Response.json({ ok: false, error: "Invalid payload size" }, { status: 400 });
    }

    const client = JSON.parse(rawText) as ClientFingerprintPayload;
    const passiveOnly = Boolean(client.passiveOnly);
    const isLanderClick = Boolean(client.landerClick);
    const cfMeta = await extractCloudflareRequestMeta(request);
    const requestOrigin = new URL(request.url).origin;
    const workerEnv = env as unknown as Env & {
      IPAPI_IS_KEY?: string;
      CLOUDFLARE_RADAR_API_TOKEN?: string;
    };

    const rawSlug = typeof client.redirectSlug === "string" ? sanitizeSlug(client.redirectSlug) : "";

    // Compute the (network-free) fingerprint hash first so its repeat-count query can join
    // the very first D1 wave instead of costing a separate sequential round trip.
    const [fingerprintHash, deviceHash] = await Promise.all([
      computeCompositeFingerprintHash(client),
      computeStableDeviceHash(client),
    ]);

    // Wave 1 (parallel): fast local IP intel, settings, link, repeat count AND the geo
    // resolve. The geo resolve is bounded and usually a cache hit thanks to the gate
    // prewarm, so on a VPS (no request.cf) IP country/timezone is available in time for
    // the browser-vs-IP geo check. Everything below runs on the resolved intel.
    const [fastIp, settings, link, repeatCount, geoIp] = await Promise.all([
      resolveFastIpIntelligence(cfMeta, workerEnv.DB),
      getRedirectSettings(workerEnv.DB),
      rawSlug ? getRedirectLinkBySlug(workerEnv.DB, rawSlug) : Promise.resolve(null),
      countRepeatFingerprint(workerEnv.DB, fingerprintHash),
      resolveHybridIpIntelligence(cfMeta, workerEnv.DB, { timeoutMs: 350 }).catch(() => null),
    ]);

    let ipIntel = geoIp?.intel ?? fastIp.intel;
    let cacheHit = geoIp ? geoIp.cacheHit : fastIp.cacheHit;

    const evaluateCurrent = (intel: typeof ipIntel) => {
      const tzAnalysis = analyzeTimezoneConsistency(
        client.timezone?.iana,
        client.timezone?.offsetMinutes,
        intel.timezone ?? cfMeta.timezone
      );
      const languageCountryMatch = checkLanguageCountryMatch(
        client.navigator?.languages,
        intel.countryCode ?? cfMeta.country
      );
      const assessment = evaluateTrafficTrust({
        cfMeta,
        ipIntel: intel,
        tzAnalysis,
        languageCountryMatch,
        client,
        jsExecuted: true,
        repeatFingerprintCount: repeatCount,
      });
      return { tzAnalysis, languageCountryMatch, assessment };
    };

    let { tzAnalysis, languageCountryMatch, assessment } = evaluateCurrent(ipIntel);

    // Build effective per-link or global routing configuration
    const activeRules = link
      ? {
          canEvaluate:
            !passiveOnly &&
            settings.globalEnabled &&
            link.is_active === 1 &&
            link.redirect_enabled === 1,
          minTrustScore: link.min_trust_score,
          requireRealHuman: link.require_real_human === 1,
          botFallbackUrl: link.bot_fallback_url,
          repeat24hEnabled: link.repeat_24h_enabled === 1,
          repeat24hLimit: link.repeat_24h_limit ?? 1,
          repeat24hUrl: link.repeat_24h_url,
          stripIncomingParams: link.strip_incoming_params === 1,
          preserveQueryParams: link.strip_incoming_params !== 1,
          customTagParams: link.custom_tag_params,
          primaryTargetUrl:
            link.funnel_mode === "blog_prelander"
              ? `/#${link.blog_post_slug || "top-ai"}`
              : link.funnel_mode === "ad1_lander"
                ? isLanderClick
                  ? // Human who clicked the pre-lander -> the real offer URL (geo-resolved).
                    resolveGeoTargetUrl(link, ipIntel.countryCode ?? cfMeta.country)
                  : // Pre-lander itself (first entry) -> the cacheable lander page.
                    `/lander/${link.slug}`
                : resolveGeoTargetUrl(link, ipIntel.countryCode ?? cfMeta.country),
        }
      : {
          canEvaluate:
            !passiveOnly && settings.globalEnabled && settings.mainRedirectEnabled && !rawSlug,
          minTrustScore: settings.minTrustScore,
          requireRealHuman: settings.requireRealHuman,
          botFallbackUrl: settings.botFallbackUrl,
          repeat24hEnabled: settings.repeat24hEnabled,
          repeat24hLimit: settings.repeat24hLimit ?? 1,
          repeat24hUrl: settings.repeat24hUrl,
          stripIncomingParams: settings.stripIncomingParams,
          preserveQueryParams: settings.preserveQueryParams,
          customTagParams: settings.customTagParams,
          primaryTargetUrl: settings.mainTargetUrl,
        };

    const repeat24h =
      activeRules.canEvaluate && activeRules.repeat24hEnabled
        ? await checkRecent24hRepeat(workerEnv.DB, {
            ipAddress: cfMeta.ipAddress,
            deviceHash,
            redirectSlug: link ? link.slug : null,
            maxAllowedHits: activeRules.repeat24hLimit,
            // Cross-IP device matching only helps when the device hash is trustworthy.
            skipCrossIpDeviceMatch: false,
            // Safari/Brave randomize fingerprints -> device hash collapses to the model, so
            // only match on IP for them (avoids false repeat for same-model new users).
            deviceReliable: !isFingerprintRandomized(client),
          })
        : {
            seenIp24h: false,
            seenDevice24h: false,
            ipHits24h: 0,
            deviceHits24h: 0,
            isRepeat24h: false,
          };

    // Fast 180ms bounded inline check with keyed ipapi.is only; full dual ipapi.is + ip-api.com enrichment
    // always runs asynchronously in ctx.waitUntil so human redirects are never stalled by slower secondary APIs.
    let remoteResolvedInline = false;
    const cfOnlyMode = settings.cfOnlyMode;
    if (
      activeRules.canEvaluate &&
      !cacheHit &&
      !cfOnlyMode &&
      workerEnv.IPAPI_IS_KEY &&
      isVisitorAllowedWithRules(assessment, activeRules) &&
      !(activeRules.repeat24hEnabled && repeat24h.isRepeat24h)
    ) {
      const fastPromise = fetchFastKeyedIpIntel(cfMeta, workerEnv.IPAPI_IS_KEY);
      const fastRemote = await Promise.race([
        fastPromise,
        new Promise<null>((resolve) => setTimeout(() => resolve(null), 180)),
      ]);

      if (fastRemote) {
        ipIntel = fastRemote;
        remoteResolvedInline = true;
        ({ tzAnalysis, languageCountryMatch, assessment } = evaluateCurrent(ipIntel));
        // Keep cacheHit=false so waitUntil still runs ip-api.com merge and persists cache,
        // but skip the redundant second ipapi.is paid call (already resolved inline above).
      }
    }

    // NOTE: IP geo was already resolved in wave 1 (parallel), so the browser-vs-IP
    // timezone/language check has data even on a VPS with no request.cf. No second
    // sequential lookup here keeps the redirect path fast.

    const currentPath = client.path || "/";
    let redirectUrl: string | null = null;
    let routeDecision: string = passiveOnly
      ? rawSlug
        ? "shortlink_disabled_blog"
        : "passive_blog"
      : "gate_disabled";

    if (activeRules.canEvaluate) {
      if (!isVisitorAllowedWithRules(assessment, activeRules)) {
        const botDest = activeRules.botFallbackUrl
          ? buildCleanRedirectDestination({
              targetUrl: activeRules.botFallbackUrl,
              requestOrigin,
              stripIncomingParams: true,
            })
          : null;
        redirectUrl = avoidsSelfLoop(botDest, currentPath, requestOrigin);
        routeDecision = redirectUrl ? "bot_fallback_rule" : "blocked_stay";
      } else if (activeRules.repeat24hEnabled && repeat24h.isRepeat24h) {
        const repeatReasonParts: string[] = [];
        if (repeat24h.seenIp24h) repeatReasonParts.push(`same IP (${repeat24h.ipHits24h}x)`);
        if (repeat24h.seenDevice24h) repeatReasonParts.push(`same device (${repeat24h.deviceHits24h}x)`);
        assessment.flags.push({
          code: "REPEAT_24H_IP_OR_DEVICE",
          category: "behavior",
          severity: "info",
          title: `24h Repeat Cap Reached (${activeRules.repeat24hLimit} max)`,
          detail: `Matched ${repeatReasonParts.join(" & ")} within last 24h (limit=${activeRules.repeat24hLimit}); routed to 24h fallback.`,
          penalty: 0,
        });
        const repeatDest = activeRules.repeat24hUrl
          ? buildCleanRedirectDestination({
              targetUrl: activeRules.repeat24hUrl,
              requestOrigin,
              stripIncomingParams: true,
            })
          : null;
        redirectUrl = avoidsSelfLoop(repeatDest, currentPath, requestOrigin);
        routeDecision = redirectUrl ? "repeat_24h_rule" : "repeat_24h_stay";
      } else if (activeRules.primaryTargetUrl) {
        const primaryDest = buildCleanRedirectDestination({
          targetUrl: activeRules.primaryTargetUrl,
          requestOrigin,
          incomingQueryParams: client.queryParams ?? {},
          stripIncomingParams: activeRules.stripIncomingParams,
          preserveQueryParams: activeRules.preserveQueryParams,
          customTagParams: activeRules.customTagParams,
          sourceSlug: rawSlug || "home",
        });
        redirectUrl = avoidsSelfLoop(primaryDest, currentPath, requestOrigin);
        routeDecision = redirectUrl
          ? rawSlug
            ? "shortlink_human"
            : "human_primary"
          : "no_target_stay";
      } else {
        routeDecision = "no_target_stay";
      }
    }

    const visitId =
      client.visitId && /^[a-zA-Z0-9_-]{8,64}$/.test(client.visitId)
        ? client.visitId
        : crypto.randomUUID();

    await saveVisitRecord(workerEnv.DB, {
      id: visitId,
      fingerprintHash,
      deviceHash,
      cfMeta,
      ipIntel,
      tzAnalysis,
      languageCountryMatch,
      assessment,
      client,
      jsExecuted: true,
      queryParams: client.queryParams ?? {},
      landingUrl: client.landingUrl ?? "",
      path: currentPath,
      referrer: client.referrer ?? "",
      serverProcessingMs: Math.round(performance.now() - reqStart),
      redirectSlug: rawSlug || null,
      redirectedTo: redirectUrl,
      routeDecision,
      redirectStatus: redirectUrl ? "sent" : null,
    });

    if (link && (activeRules.canEvaluate || routeDecision === "shortlink_disabled_blog")) {
      const sentPrimary = routeDecision === "shortlink_human" && Boolean(redirectUrl);
      const hitPromise = recordRedirectLinkHit(workerEnv.DB, link.slug, sentPrimary);
      if (waitUntil) waitUntil(hitPromise);
      else await hitPromise;
    }

    // CF-only mode: skip all third-party IP API calls (ip-api / ipapi.is) to protect the
    // 45 req/min limit under high-volume traffic. Detection uses free Cloudflare signals only.
    if (!cacheHit && !cfOnlyMode && waitUntil) {
      waitUntil(
        (async () => {
          try {
            const remoteIntel = await enrichIpAndCacheInBackground(cfMeta, workerEnv.DB, {
              ipapiIsKey: workerEnv.IPAPI_IS_KEY,
              radarToken: workerEnv.CLOUDFLARE_RADAR_API_TOKEN,
              // Reuse the inline ipapi.is result so the paid API isn't called twice,
              // while still merging ip-api.com + persisting the shared D1 cache.
              preResolvedIpApiIs: remoteResolvedInline ? ipIntel : null,
            });
            // When the inline ipapi.is result was already resolved, saveVisitRecord persisted that
            // rich intel on the row. Re-writing the full ~6KB raw JSON row would only duplicate it
            // (a full row + index rewrite per visit). The background task still persists the shared
            // IP cache above, so the next visit stays fast — we just skip the redundant visit UPDATE.
            if (remoteIntel && !remoteResolvedInline) {
              await updateVisitWithRemoteIpIntel(workerEnv.DB, visitId, remoteIntel);
            }
          } catch {
            // Keep fast local classification
          }
        })()
      );
    }

    return Response.json(
      { ok: true, visitId, redirectUrl, routeDecision },
      {
        status: 200,
        headers: { "Cache-Control": "no-store" },
      }
    );
  } catch (err) {
    console.error("Collect error:", err);
    return Response.json({ ok: false, redirectUrl: null }, { status: 500 });
  }
}
