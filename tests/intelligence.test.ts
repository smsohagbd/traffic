import assert from "node:assert/strict";
import test from "node:test";
import { classifyFromAsnAndOrg, classifyIpApiIsPayload, mergeRemoteIntelResults } from "../lib/ip-intel.ts";
import { lookupLocalGeoIp } from "../lib/geoip-mmdb.ts";
import { analyzeTimezoneConsistency, checkLanguageCountryMatch } from "../lib/timezone-scoring.ts";
import { analyzeWebRtcLeak, evaluateTrafficTrust } from "../lib/scorer.ts";
import {
  buildCleanRedirectDestination,
  buildRedirectDestination,
  hasCampaignTrackingParams,
  isSafeDestination,
  isSafeHttpUrl,
  isVisitorAllowedToRedirect,
  isVisitorAllowedWithRules,
  resolveGeoTargetUrl,
  sanitizeSlug,
} from "../lib/redirects-db.ts";
import { isReservedPostSlug, normalizeCtaButtonsInput } from "../lib/blog-db.ts";
import {
  computeCompositeFingerprintHash,
  computeStableDeviceHash,
  isFingerprintRandomized,
} from "../lib/visits-db.ts";
import { parseCustomHeadTags } from "../lib/head-tags.ts";
import { buildFastGateHtml } from "../lib/fast-gate-html.ts";
import { buildLanderHtml } from "../lib/lander-html.ts";
import type { ClientFingerprintPayload, CloudflareRequestMeta } from "../lib/types.ts";

function makeCfMeta(overrides: Partial<CloudflareRequestMeta> = {}): CloudflareRequestMeta {
  return {
    ipAddress: "103.112.55.10",
    ipVersion: "IPv4",
    country: "BD",
    region: "Dhaka",
    regionCode: "C",
    city: "Dhaka",
    postalCode: "1207",
    continent: "AS",
    latitude: 23.7104,
    longitude: 90.4074,
    timezone: "Asia/Dhaka",
    asn: 24389,
    asOrganization: "Grameenphone Ltd.",
    colo: "DAC",
    httpProtocol: "HTTP/3",
    tlsVersion: "TLSv1.3",
    tlsCipher: "AEAD-AES128-GCM-SHA256",
    clientTcpRtt: 18,
    botScore: null,
    verifiedBot: false,
    corporateProxy: false,
    isEUCountry: false,
    headers: {
      userAgent:
        "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1",
      acceptLanguage: "en-US,en;q=0.9,bn;q=0.8",
      acceptEncoding: "gzip, deflate, br",
      referer: null,
      secChUa: null,
      secChUaPlatform: null,
      secChUaMobile: null,
      secChUaModel: null,
      secFetchSite: "same-origin",
      secFetchMode: "cors",
      secFetchDest: "empty",
      xRequestedWith: null,
      dnt: null,
    },
    ...overrides,
  };
}

function makeClient(overrides: Partial<ClientFingerprintPayload> = {}): ClientFingerprintPayload {
  return {
    visitId: "test-visit-id-1234",
    landingUrl: "https://example.workers.dev/?utm_source=popads&website_id=5521",
    path: "/",
    referrer: "",
    queryParams: { utm_source: "popads", website_id: "5521" },
    navigator: {
      userAgent:
        "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1",
      platform: "iPhone",
      vendor: "Apple Computer, Inc.",
      language: "en-US",
      languages: ["en-US", "bn-BD"],
      hardwareConcurrency: 6,
      deviceMemory: null,
      maxTouchPoints: 5,
      cookieEnabled: true,
      pdfViewerEnabled: true,
      doNotTrack: null,
      webdriver: false,
      pluginsCount: 0,
      pluginsSample: [],
      mimeTypesCount: 0,
      braveDetected: false,
      userAgentData: null,
    },
    timezone: {
      iana: "Asia/Dhaka",
      offsetMinutes: -360,
      locale: "en-US",
      calendar: "gregory",
      numberingSystem: "latn",
      localTimeIso: "2026-11-27T13:00:00",
    },
    screen: {
      width: 393,
      height: 852,
      availWidth: 393,
      availHeight: 852,
      colorDepth: 24,
      pixelDepth: 24,
      innerWidth: 393,
      innerHeight: 660,
      outerWidth: 393,
      outerHeight: 852,
      devicePixelRatio: 3,
      orientation: "portrait-primary",
      pointerCoarse: true,
      hoverNone: true,
      prefersColorScheme: "dark",
      prefersReducedMotion: false,
      hdrSupported: true,
    },
    graphics: {
      canvasHash: "abc123canvas",
      canvasNoiseDetected: false,
      webglVendor: "Apple Inc.",
      webglRenderer: "Apple GPU",
      webglUnmaskedVendor: "Apple Inc.",
      webglUnmaskedRenderer: "Apple GPU",
      webglHash: "abc123webgl",
      webglExtensionsCount: 28,
    },
    audio: {
      audioHash: "abc123audio",
      sampleRate: 44100,
      maxChannelCount: 2,
    },
    fonts: {
      detected: ["San Francisco", "Helvetica Neue"],
      count: 2,
      hash: "abc123fonts",
    },
    automation: {
      headlessIndicators: [],
      tamperedFunctions: [],
      notificationPermission: null,
      permissionsQueryState: null,
      speechVoicesCount: 12,
      evalLength: 37,
      iframeContentWindowMismatch: false,
      isWebView: false,
      webViewHints: [],
    },
    capabilities: {
      connectionType: null,
      effectiveType: null,
      downlink: null,
      rtt: null,
      saveData: null,
      batteryCharging: null,
      batteryLevel: null,
      batteryChargingTime: null,
      mediaDevices: { audioinput: 0, videoinput: 0, audiooutput: 0 },
      storageQuotaMb: null,
      mathHash: "math123",
    },
    network: {
      webrtcIps: [],
      webrtcLocalCandidates: [],
      navigationTiming: null,
    },
    behavior: {
      dwellMs: 1200,
      mouseMoves: 0,
      clicks: 0,
      scrollDepth: 15,
      touchEvents: 2,
      wasFocused: true,
      visibilityState: "visible",
      historyLength: 3,
    },
    ...overrides,
  };
}

test("ASN classifier identifies datacenter, VPN, and mobile residential networks", () => {
  const aws = classifyFromAsnAndOrg(16509, "Amazon.com, Inc.", "US", "America/New_York");
  assert.equal(aws.isDatacenter, true);
  assert.equal(aws.ipType, "datacenter");

  const nord = classifyFromAsnAndOrg(212238, "Datacamp Limited", "FR", "Europe/Paris");
  assert.equal(nord.isVpn, true);
  assert.equal(nord.ipType, "vpn");

  const gp = classifyFromAsnAndOrg(24389, "Grameenphone Ltd.", "BD", "Asia/Dhaka");
  assert.equal(gp.isDatacenter, false);
  assert.equal(gp.isResidential, true);
  assert.equal(gp.isMobileCarrier, true);
  assert.equal(gp.ipType, "mobile");

  // Known patterns are flagged so cf-only mode skips the ip-api hybrid check.
  assert.equal(aws.isKnownAsn, true);
  assert.equal(nord.isKnownAsn, true);
  assert.equal(gp.isKnownAsn, true);
});

test("ipapi.is: mobile ISP with hosting-registered ASN is NOT datacenter (AS29447 Iliad)", () => {
  // Real payload shape for AS29447: ASN registered to Scaleway (asn.type=hosting) but the
  // actual customers are Iliad Italia mobile users (is_datacenter:false, is_mobile:true).
  const r = classifyIpApiIsPayload({
    is_datacenter: false,
    is_mobile: true,
    is_vpn: false,
    is_proxy: false,
    is_crawler: false,
    asn: { asn: 29447, type: "hosting", org: "Scaleway SAS" },
    company: { type: "isp", name: "Iliad Italia S.p.A" },
    location: { city: "Milan", country_code: "IT", timezone: "Europe/Rome" },
  });
  assert.equal(r.isDatacenter, false, "mobile ISP must not be datacenter");
  assert.equal(r.isMobileCarrier, true);
  assert.equal(r.ipType, "mobile");

  // A genuine datacenter (explicit is_datacenter:true) must still be datacenter.
  const dc = classifyIpApiIsPayload({
    is_datacenter: true,
    is_mobile: false,
    asn: { asn: 16509, type: "hosting", org: "Amazon" },
    company: { type: "hosting", name: "AWS" },
    location: { country_code: "US", timezone: "America/New_York" },
  });
  assert.equal(dc.isDatacenter, true);
  assert.equal(dc.ipType, "datacenter");
});

test("Hybrid classifier flags unknown ASNs (ip-api candidates) vs known ISPs", () => {
  // Random unknown org matching no local pattern -> residential fallback but NOT known,
  // so the collect route will do a cached ip-api.com check for it.
  const unknown = classifyFromAsnAndOrg(999999, "Some Opaque Network Operator", "US", "America/New_York");
  assert.equal(unknown.ipType, "residential");
  assert.equal(unknown.isKnownAsn, false);

  // A recognised residential ISP is known -> no API call needed.
  const known = classifyFromAsnAndOrg(7922, "Comcast Cable Communications, LLC", "US", "America/New_York");
  assert.equal(known.isKnownAsn, true);
});

test("Timezone analyzer checks exact match, aliases, mismatches, and JS API spoofing", () => {
  const exact = analyzeTimezoneConsistency("Asia/Dhaka", -360, "Asia/Dhaka");
  assert.equal(exact.status, "exact_match");
  assert.equal(exact.ianaOffsetValid, true);
  assert.equal(exact.diffMinutes, 0);

  const alias = analyzeTimezoneConsistency("Asia/Calcutta", -330, "Asia/Kolkata");
  assert.equal(alias.status, "exact_match");
  assert.equal(alias.ianaOffsetValid, true);

  // 1-hour difference (e.g. adjacent zone / DST / regional ISP routing) should be treated as normal offset_match
  const oneHourDiff = analyzeTimezoneConsistency("America/New_York", 300, "America/Chicago");
  assert.equal(oneHourDiff.status, "offset_match");
  assert.equal(oneHourDiff.diffMinutes, 60);

  const mismatch = analyzeTimezoneConsistency("Asia/Dhaka", -360, "America/New_York");
  assert.equal(mismatch.status, "mismatch");
  assert.ok((mismatch.diffMinutes ?? 0) >= 600);

  // Spoofer changed Intl timezone to America/New_York but forgot Date.getTimezoneOffset() (-360 = UTC+6)
  const spoofed = analyzeTimezoneConsistency("America/New_York", -360, "America/New_York");
  assert.equal(spoofed.ianaOffsetValid, false);
});

test("Scorer gives real iPhone on mobile network a high REAL_HUMAN score", () => {
  const cfMeta = makeCfMeta();
  const ipIntel = classifyFromAsnAndOrg(cfMeta.asn, cfMeta.asOrganization, cfMeta.country, cfMeta.timezone);
  const client = makeClient();
  const tzAnalysis = analyzeTimezoneConsistency(client.timezone.iana, client.timezone.offsetMinutes, cfMeta.timezone);
  const langMatch = checkLanguageCountryMatch(client.navigator.languages, cfMeta.country);

  const res = evaluateTrafficTrust({
    cfMeta,
    ipIntel,
    tzAnalysis,
    languageCountryMatch: langMatch,
    client,
    jsExecuted: true,
    repeatFingerprintCount: 1,
  });

  assert.equal(res.verdict, "REAL_HUMAN");
  assert.ok(res.trustScore >= 90, `Expected >=90, got ${res.trustScore}`);
});

test("Iframe webdriver mismatch alone must NOT hard-cap a clean mobile visitor to bot verdict", () => {
  // Regression: real iOS/Android users on residential IPs with exact timezone were capped to
  // LIKELY_FAKE_BOT (24) purely by a bare iframe/parent webdriver mismatch with zero other
  // evidence. Mismatch is now a visible medium flag that corroborates weak indicators only.
  const cfMeta = makeCfMeta();
  const ipIntel = classifyFromAsnAndOrg(cfMeta.asn, cfMeta.asOrganization, cfMeta.country, cfMeta.timezone);
  const client = makeClient({
    automation: {
      ...makeClient().automation,
      iframeContentWindowMismatch: true,
    },
  });

  const tzAnalysis = analyzeTimezoneConsistency(client.timezone.iana, client.timezone.offsetMinutes, cfMeta.timezone);
  const langMatch = checkLanguageCountryMatch(client.navigator.languages, cfMeta.country);

  const res = evaluateTrafficTrust({
    cfMeta,
    ipIntel,
    tzAnalysis,
    languageCountryMatch: langMatch,
    client,
    jsExecuted: true,
    repeatFingerprintCount: 1,
  });

  assert.notEqual(res.verdict, "LIKELY_FAKE_BOT");
  assert.equal(res.verdict, "REAL_HUMAN");
  assert.ok(res.trustScore >= 85, `Expected >=85, got ${res.trustScore}`);
  const mismatchFlag = res.flags.find((f) => f.code === "IFRAME_WEBDRIVER_MISMATCH");
  assert.ok(mismatchFlag, "Expected a visible IFRAME_WEBDRIVER_MISMATCH flag on the dashboard");
});

test("Iframe mismatch still corroborates weak headless indicators into a definitive bot verdict", () => {
  // Weak (non-strong) headless artifacts + iframe mismatch together = incomplete automation
  // spoofing; that corroborated combination must remain a definitive bot verdict.
  const cfMeta = makeCfMeta();
  const ipIntel = classifyFromAsnAndOrg(cfMeta.asn, cfMeta.asOrganization, cfMeta.country, cfMeta.timezone);
  const client = makeClient({
    automation: {
      ...makeClient().automation,
      headlessIndicators: ["someWeakMarker"],
      iframeContentWindowMismatch: true,
    },
  });

  const tzAnalysis = analyzeTimezoneConsistency(client.timezone.iana, client.timezone.offsetMinutes, cfMeta.timezone);
  const langMatch = checkLanguageCountryMatch(client.navigator.languages, cfMeta.country);

  const res = evaluateTrafficTrust({
    cfMeta,
    ipIntel,
    tzAnalysis,
    languageCountryMatch: langMatch,
    client,
    jsExecuted: true,
    repeatFingerprintCount: 1,
  });

  assert.equal(res.verdict, "LIKELY_FAKE_BOT");
  assert.ok(res.trustScore <= 24, `Expected hard cap 24, got ${res.trustScore}`);
});

test("Scorer blocks automation on a REAL residential ISP IP (known ISP is not a free pass)", () => {
  // Grameenphone cellular ASN -> classified residential/mobile (known ISP, no ip-api needed),
  // but the browser is clearly automated -> must NOT be treated as REAL_HUMAN.
  const cfMeta = makeCfMeta({
    ipAddress: "103.108.50.10",
    asn: 24389,
    asOrganization: "Grameenphone Ltd.",
    country: "BD",
    timezone: "Asia/Dhaka",
  });
  const ipIntel = classifyFromAsnAndOrg(cfMeta.asn, cfMeta.asOrganization, cfMeta.country, cfMeta.timezone);
  assert.equal(ipIntel.isResidential, true);
  assert.equal(ipIntel.isKnownAsn, true);

  const client = makeClient({
    navigator: { ...makeClient().navigator, webdriver: true },
    automation: { ...makeClient().automation, headlessIndicators: ["__playwright__binding__"] },
  });
  const tzAnalysis = analyzeTimezoneConsistency(client.timezone.iana, client.timezone.offsetMinutes, cfMeta.timezone);
  const langMatch = checkLanguageCountryMatch(client.navigator.languages, cfMeta.country);

  const res = evaluateTrafficTrust({
    cfMeta,
    ipIntel,
    tzAnalysis,
    languageCountryMatch: langMatch,
    client,
    jsExecuted: true,
    repeatFingerprintCount: 1,
  });

  assert.notEqual(res.verdict, "REAL_HUMAN");
  assert.equal(res.verdict, "LIKELY_FAKE_BOT");
  assert.ok(res.trustScore <= 24, `Expected bot cap <=24, got ${res.trustScore}`);
});

test("Scorer catches headless bot on datacenter IP with timezone mismatch and canvas noise", () => {
  const cfMeta = makeCfMeta({
    ipAddress: "54.12.33.44",
    country: "US",
    timezone: "America/New_York",
    asn: 16509,
    asOrganization: "Amazon.com, Inc.",
    headers: {
      ...makeCfMeta().headers,
      userAgent: "Mozilla/5.0 (X11; Linux x86_64) HeadlessChrome/128.0.0.0 Safari/537.36",
    },
  });
  const ipIntel = classifyFromAsnAndOrg(cfMeta.asn, cfMeta.asOrganization, cfMeta.country, cfMeta.timezone);
  const client = makeClient({
    navigator: {
      ...makeClient().navigator,
      userAgent: "Mozilla/5.0 (X11; Linux x86_64) HeadlessChrome/128.0.0.0 Safari/537.36",
      platform: "Linux x86_64",
      webdriver: true,
      maxTouchPoints: 0,
    },
    timezone: {
      ...makeClient().timezone,
      iana: "Asia/Dhaka",
      offsetMinutes: -360,
    },
    screen: {
      ...makeClient().screen,
      outerWidth: 0,
      outerHeight: 0,
    },
    graphics: {
      ...makeClient().graphics,
      canvasNoiseDetected: true,
      webglUnmaskedRenderer: "Google SwiftShader",
    },
    automation: {
      ...makeClient().automation,
      headlessIndicators: ["navigator.webdriver", "HeadlessChrome_UA"],
    },
  });
  const tzAnalysis = analyzeTimezoneConsistency(client.timezone.iana, client.timezone.offsetMinutes, cfMeta.timezone);
  const res = evaluateTrafficTrust({
    cfMeta,
    ipIntel,
    tzAnalysis,
    languageCountryMatch: false,
    client,
    jsExecuted: true,
  });

  assert.equal(res.verdict, "LIKELY_FAKE_BOT");
  assert.ok(res.trustScore <= 25, `Expected <=25, got ${res.trustScore}`);
  assert.ok(res.flags.some((f) => f.code === "DATACENTER_IP"));
  assert.ok(res.flags.some((f) => f.code === "IP_BROWSER_TZ_MISMATCH"));
  assert.ok(res.flags.some((f) => f.code === "SOFTWARE_VM_GPU"));
  assert.ok(res.flags.some((f) => f.code === "CANVAS_NOISE_INJECTION"));
});

test("Mobile IP/browser timezone difference is soft and does not reject a clean phone", () => {
  const cfMeta = makeCfMeta({
    country: "BG",
    timezone: "Europe/Sofia",
    asn: 12716,
    asOrganization: "A1 Bulgaria EAD",
    headers: {
      ...makeCfMeta().headers,
      userAgent:
        "Mozilla/5.0 (Linux; Android 10; V2116) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/148.0.7778.178 Mobile Safari/537.36",
    },
  });
  const client = makeClient({
    navigator: {
      ...makeClient().navigator,
      userAgent: cfMeta.headers.userAgent!,
      platform: "Linux armv6l",
      userAgentData: null,
    },
    timezone: { ...makeClient().timezone, iana: "UTC", offsetMinutes: 0 },
    screen: { ...makeClient().screen, width: 412, height: 732, devicePixelRatio: 2 },
    graphics: {
      ...makeClient().graphics,
      webglVendor: "WebKit",
      webglRenderer: "WebKit WebGL",
      webglUnmaskedVendor: "ARM",
      webglUnmaskedRenderer: "Mali-T830",
    },
    fonts: { detected: [], count: 0, hash: "empty_fonts" },
  });
  const ipIntel = classifyFromAsnAndOrg(cfMeta.asn, cfMeta.asOrganization, cfMeta.country, cfMeta.timezone);
  const tzAnalysis = analyzeTimezoneConsistency(client.timezone.iana, client.timezone.offsetMinutes, cfMeta.timezone);
  const res = evaluateTrafficTrust({
    cfMeta,
    ipIntel,
    tzAnalysis,
    languageCountryMatch: null,
    client,
    jsExecuted: true,
  });
  const flag = res.flags.find((f) => f.code === "IP_BROWSER_TZ_MISMATCH");
  assert.equal(flag?.severity, "low");
  assert.equal(flag?.penalty, 8);
  assert.equal(res.verdict, "REAL_HUMAN");
  assert.ok(res.trustScore >= 90, `Expected clean mobile score >=90, got ${res.trustScore}`);
});

test("WebRTC leak helper ignores invalid SDP tokens and same-/24 CGNAT IPs", () => {
  const cgnat = analyzeWebRtcLeak("202.181.6.120", [":2015640466", "202.181.6.124"]);
  assert.deepEqual(cgnat.mismatchedIps, []);
  assert.deepEqual(cgnat.sameSubnetIps, ["202.181.6.124"]);

  const realLeak = analyzeWebRtcLeak("202.181.6.120", ["103.50.10.20"]);
  assert.deepEqual(realLeak.mismatchedIps, ["103.50.10.20"]);
});

test("Windows user with Basic Render Driver and clean residential IP still passes as REAL_HUMAN", () => {
  const cfMeta = makeCfMeta({
    ipAddress: "202.181.6.120",
    asn: 58717,
    asOrganization: "Link3 Technologies Ltd",
    headers: {
      ...makeCfMeta().headers,
      userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36",
    },
  });
  const ipIntel = classifyFromAsnAndOrg(cfMeta.asn, cfMeta.asOrganization, cfMeta.country, cfMeta.timezone);
  const client = makeClient({
    navigator: {
      ...makeClient().navigator,
      userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36",
      platform: "Win32",
      maxTouchPoints: 0,
    },
    graphics: {
      ...makeClient().graphics,
      webglUnmaskedRenderer: "ANGLE (Microsoft, Microsoft Basic Render Driver (0x0000008C) Direct3D11 vs_5_0 ps_5_0, D3D11)",
    },
    fonts: {
      detected: ["Segoe UI", "Arial", "Consolas"],
      count: 3,
      hash: "win11fonts",
    },
    screen: {
      ...makeClient().screen,
      width: 1920,
      height: 1080,
      availWidth: 1920,
      availHeight: 1040,
      innerWidth: 1280,
      innerHeight: 720,
      outerWidth: 1296,
      outerHeight: 790,
      devicePixelRatio: 1,
    },
    network: {
      webrtcIps: ["202.181.6.124"],
      webrtcLocalCandidates: [],
      navigationTiming: null,
    },
  });
  const tzAnalysis = analyzeTimezoneConsistency(client.timezone.iana, client.timezone.offsetMinutes, cfMeta.timezone);
  const res = evaluateTrafficTrust({
    cfMeta,
    ipIntel,
    tzAnalysis,
    languageCountryMatch: true,
    client,
    jsExecuted: true,
  });

  assert.equal(res.verdict, "REAL_HUMAN");
  assert.ok(res.trustScore >= 90, `Expected >=90, got ${res.trustScore}`);
});

test("Real Chrome + AMD PC with Basic Render Driver and a soft behavior flag is NOT a bot", () => {
  const cfMeta = makeCfMeta({
    ipAddress: "202.181.6.120",
    asn: 58717,
    asOrganization: "Link3 Technologies Ltd",
    headers: {
      ...makeCfMeta().headers,
      userAgent:
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
    },
  });
  const ipIntel = classifyFromAsnAndOrg(cfMeta.asn, cfMeta.asOrganization, cfMeta.country, cfMeta.timezone);
  const client = makeClient({
    navigator: {
      ...makeClient().navigator,
      userAgent:
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
      platform: "Win32",
      maxTouchPoints: 0,
      hardwareConcurrency: 12,
      deviceMemory: 16,
    },
    graphics: {
      ...makeClient().graphics,
      webglUnmaskedVendor: "Google Inc. (Microsoft)",
      webglUnmaskedRenderer:
        "ANGLE (Microsoft, Microsoft Basic Render Driver (0x0000008C) Direct3D11 vs_5_0 ps_5_0, D3D11)",
    },
    fonts: { detected: ["Segoe UI", "Arial", "Consolas", "Calibri"], count: 4, hash: "win11fonts" },
    screen: {
      ...makeClient().screen,
      width: 1920,
      height: 1080,
      availWidth: 1920,
      availHeight: 1040,
      innerWidth: 1280,
      innerHeight: 720,
      outerWidth: 1296,
      outerHeight: 790,
    },
    behavior: {
      ...makeClient().behavior,
      visibilityState: "hidden",
      wasFocused: false,
    },
  });
  const tzAnalysis = analyzeTimezoneConsistency(client.timezone.iana, client.timezone.offsetMinutes, cfMeta.timezone);
  const res = evaluateTrafficTrust({
    cfMeta,
    ipIntel,
    tzAnalysis,
    languageCountryMatch: true,
    client,
    jsExecuted: true,
  });

  // The Basic Render Driver flag must be info-level and must not, together with a soft
  // behavior flag, turn a clean residential Windows PC into a bot.
  const gpuFlag = res.flags.find((f) => f.code === "BASIC_RENDER_DRIVER_GPU");
  assert.ok(gpuFlag, "expected BASIC_RENDER_DRIVER_GPU flag");
  assert.equal(gpuFlag.severity, "info");
  assert.notEqual(res.verdict, "LIKELY_FAKE_BOT");
  assert.ok(res.trustScore >= 60, `Expected >=60, got ${res.trustScore}`);
});

test("Anti-detect profile hiding webdriver is still caught via seeded canvas noise, OS/font/GPU mismatch, and UA version mismatch", () => {
  const cfMeta = makeCfMeta({
    ipAddress: "95.142.10.20",
    country: "US",
    timezone: "America/New_York",
    asn: 7922,
    asOrganization: "Comcast Cable Communications",
  });
  const ipIntel = classifyFromAsnAndOrg(cfMeta.asn, cfMeta.asOrganization, cfMeta.country, cfMeta.timezone);
  const client = makeClient({
    navigator: {
      ...makeClient().navigator,
      // Pretends to be macOS Chrome 131 with webdriver=false (like AdsPower cross-OS profile)
      userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
      platform: "MacIntel",
      webdriver: false,
      deviceMemory: 12, // invalid non-power-of-two bucket
      maxTouchPoints: 0,
      userAgentData: {
        mobile: false,
        platform: "macOS",
        platformVersion: "14.0",
        architecture: "x86",
        model: "",
        bitness: "64",
        brands: [{ brand: "Google Chrome", version: "140" }], // mismatch with UA v131
      },
    },
    timezone: {
      ...makeClient().timezone,
      iana: "America/New_York",
      offsetMinutes: 300,
    },
    graphics: {
      ...makeClient().graphics,
      canvasNoiseDetected: true,
      canvasSeededNoise: true,
      webglUnmaskedRenderer: "ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 Direct3D11 vs_5_0 ps_5_0, D3D11)", // Windows Direct3D!
    },
    fonts: {
      detected: ["Arial", "Segoe UI", "Bahnschrift", "Segoe UI Emoji"],
      count: 4,
      hash: "winfonts",
    },
  });
  const tzAnalysis = analyzeTimezoneConsistency(client.timezone.iana, client.timezone.offsetMinutes, cfMeta.timezone);
  const res = evaluateTrafficTrust({
    cfMeta,
    ipIntel,
    tzAnalysis,
    languageCountryMatch: true,
    client,
    jsExecuted: true,
  });

  assert.equal(res.verdict, "LIKELY_FAKE_BOT");
  assert.ok(res.trustScore <= 30, `Expected <=30, got ${res.trustScore}`);
  assert.ok(res.flags.some((f) => f.code === "UA_CH_VERSION_MISMATCH"));
  assert.ok(res.flags.some((f) => f.code === "INVALID_DEVICE_MEMORY"));
  assert.ok(res.flags.some((f) => f.code === "OS_GPU_API_MISMATCH"));
  assert.ok(res.flags.some((f) => f.code === "OS_FONTS_MISMATCH"));
  assert.ok(res.flags.some((f) => f.code === "CANVAS_NOISE_INJECTION"));
});

test("Desktop-window telemetry stays soft and does not reject normal mobile profiles", () => {
  const cfMeta = makeCfMeta();
  const ipIntel = classifyFromAsnAndOrg(cfMeta.asn, cfMeta.asOrganization, cfMeta.country, cfMeta.timezone);

  // Spoofed Android from a desktop window: dpr=1 + full desktop Windows font set.
  const emulator = makeClient({
    navigator: {
      ...makeClient().navigator,
      userAgent:
        "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/157.0.0.0 Mobile Safari/537.36",
      platform: "Linux armv81",
    },
    screen: { ...makeClient().screen, devicePixelRatio: 1 },
    graphics: {
      ...makeClient().graphics,
      webglVendor: "WebKit",
      webglRenderer: "WebKit WebGL",
      webglUnmaskedVendor: "Google Inc. (ARM)",
      webglUnmaskedRenderer: "ANGLE (ARM, Mali-G57 MC2, OpenGL ES 3.2)",
    },
    fonts: {
      detected: ["Arial", "Helvetica", "Times New Roman", "Calibri", "Cambria", "Consolas", "Segoe UI", "Segoe UI Emoji", "Bahnschrift", "Tahoma"],
      count: 10,
      hash: "desktopfonts",
    },
  });
  const tz1 = analyzeTimezoneConsistency(emulator.timezone.iana, emulator.timezone.offsetMinutes, cfMeta.timezone);
  const res1 = evaluateTrafficTrust({
    cfMeta,
    ipIntel,
    tzAnalysis: tz1,
    languageCountryMatch: true,
    client: emulator,
    jsExecuted: true,
    repeatFingerprintCount: 1,
  });
  assert.ok(
    res1.flags.some((f) => f.code === "MOBILE_DPR_DESKTOP_WINDOW"),
    "Expected MOBILE_DPR_DESKTOP_WINDOW flag on dpr=1 + desktop font set mobile UA"
  );
  const dprFlag = res1.flags.find((f) => f.code === "MOBILE_DPR_DESKTOP_WINDOW");
  assert.equal(dprFlag?.severity, "medium");
  assert.ok(res1.trustScore >= 70, `Expected soft signal to remain >=70, got ${res1.trustScore}`);

  // Real Android phone with realistic dpr must stay clean (no dpr flag, high score).
  const realPhone = makeClient({
    navigator: {
      ...makeClient().navigator,
      userAgent:
        "Mozilla/5.0 (Linux; Android 16; Pixel 9a) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/157.0.0.0 Mobile Safari/537.36",
      platform: "Linux armv81",
    },
    screen: { ...makeClient().screen, devicePixelRatio: 2.625 },
    graphics: {
      ...makeClient().graphics,
      webglVendor: "Qualcomm",
      webglRenderer: "ANGLE (Qualcomm, Adreno (TM), OpenGL ES 3.2)",
      webglUnmaskedVendor: "Qualcomm",
      webglUnmaskedRenderer: "Adreno (TM) 740",
    },
    fonts: { detected: ["Tahoma"], count: 1, hash: "onefont" },
  });
  const tz2 = analyzeTimezoneConsistency(realPhone.timezone.iana, realPhone.timezone.offsetMinutes, cfMeta.timezone);
  const res2 = evaluateTrafficTrust({
    cfMeta,
    ipIntel,
    tzAnalysis: tz2,
    languageCountryMatch: true,
    client: realPhone,
    jsExecuted: true,
    repeatFingerprintCount: 1,
  });
  assert.equal(res2.flags.some((f) => f.code === "MOBILE_DPR_DESKTOP_WINDOW"), false);
  assert.equal(res2.verdict, "REAL_HUMAN");
  assert.ok(res2.trustScore >= 90, `Expected >=90, got ${res2.trustScore}`);

  // Budget Android phone reporting dpr=1 + only fallback Tahoma (no Windows-exclusive fonts)
  // must stay clean too.
  const budgetPhone = makeClient({
    ...realPhone,
    screen: { ...realPhone.screen, devicePixelRatio: 1 },
    fonts: { detected: ["Arial", "Helvetica", "Tahoma"], count: 3, hash: "tahoma_only" },
  });
  const resBudget = evaluateTrafficTrust({
    cfMeta,
    ipIntel,
    tzAnalysis: tz2,
    languageCountryMatch: true,
    client: budgetPhone,
    jsExecuted: true,
    repeatFingerprintCount: 1,
  });
  assert.equal(resBudget.flags.some((f) => f.code === "MOBILE_DPR_DESKTOP_WINDOW"), false);
  assert.equal(resBudget.flags.some((f) => f.code === "OS_FONTS_MISMATCH"), false);
  assert.equal(resBudget.verdict, "REAL_HUMAN");

  // A non-standard WebAudio rate remains informational and cannot classify a visitor alone.
  const farmBot = makeClient({
    ...emulator,
    audio: { ...emulator.audio, sampleRate: 48000 },
  });
  const resFarm = evaluateTrafficTrust({
    cfMeta,
    ipIntel,
    tzAnalysis: tz1,
    languageCountryMatch: true,
    client: farmBot,
    jsExecuted: true,
    repeatFingerprintCount: 1,
  });
  const audioFlag = resFarm.flags.find((f) => f.code === "AUDIO_SAMPLE_RATE_SPOOFED");
  assert.equal(audioFlag?.severity, "info");
  assert.equal(audioFlag?.penalty, 0);
  assert.equal(resFarm.verdict, "REAL_HUMAN");
  assert.ok(resFarm.trustScore >= 70, `Expected soft signals to remain >=70, got ${resFarm.trustScore}`);
});

test("Redirect helpers validate URLs, sanitize slugs, preserve params, and block non-human traffic", () => {
  assert.equal(isSafeHttpUrl("https://example.com/offer?a=1"), true);
  assert.equal(isSafeHttpUrl("javascript:alert(1)"), false);
  assert.equal(sanitizeSlug("  US PopAds Offer #1! "), "us-popads-offer-1");

  const dest = buildRedirectDestination(
    "https://offer.example.com/lp?aff=99",
    { website_id: "1234", bid: "0.002", aff: "override_ignored" },
    true
  );
  assert.equal(dest, "https://offer.example.com/lp?aff=99&website_id=1234&bid=0.002");

  const settings = {
    globalEnabled: true,
    mainRedirectEnabled: true,
    mainTargetUrl: "https://offer.example.com",
    minTrustScore: 70,
    requireRealHuman: true,
    preserveQueryParams: true,
    rootGateMode: "params_only" as const,
    botFallbackUrl: "/blog",
    repeat24hEnabled: true,
    repeat24hLimit: 1,
    repeat24hUrl: "/blog",
    stripIncomingParams: true,
    customTagParams: "",
    cfOnlyMode: true,
    portalConfig: { heading: "", description: "", links: [], adCode: "", showAgeNotice: true },
    updatedAt: 0,
  };
  assert.equal(
    isVisitorAllowedToRedirect(
      {
        trustScore: 95,
        botRiskScore: 5,
        verdict: "REAL_HUMAN",
        verdictSummary: "",
        breakdown: { networkScore: 100, timezoneScore: 100, deviceScore: 100, fingerprintScore: 100, behaviorScore: 100 },
        flags: [],
        parsedUa: { browserName: "Chrome", browserVersion: "131", osName: "Windows", osVersion: "10", deviceType: "desktop" },
      },
      settings
    ),
    true
  );
  assert.equal(
    isVisitorAllowedToRedirect(
      {
        trustScore: 24,
        botRiskScore: 76,
        verdict: "LIKELY_FAKE_BOT",
        verdictSummary: "",
        breakdown: { networkScore: 100, timezoneScore: 100, deviceScore: 0, fingerprintScore: 0, behaviorScore: 100 },
        flags: [],
        parsedUa: { browserName: "Headless Chrome", browserVersion: "158", osName: "Windows", osVersion: "10", deviceType: "bot" },
      },
      settings
    ),
    false
  );
});

test("Clean tag rewriter strips PopAds params, resolves internal post paths, and detects tracking params", () => {
  assert.equal(isSafeDestination("/top-ai"), true);
  assert.equal(isSafeDestination("//evil.example.com"), false);
  assert.equal(hasCampaignTrackingParams({ utm_source: "popads", website_id: "99" }), true);
  assert.equal(hasCampaignTrackingParams({}), false);

  const cleanInternal = buildCleanRedirectDestination({
    targetUrl: "/top-ai",
    requestOrigin: "https://apextech.example",
    incomingQueryParams: { utm_source: "popads", website_id: "5521", bid: "0.002" },
    stripIncomingParams: true,
    customTagParams: "",
    sourceSlug: "home",
  });
  assert.equal(cleanInternal, "https://apextech.example/top-ai");

  const taggedExternal = buildCleanRedirectDestination({
    targetUrl: "https://partner.example/go?offer=1",
    requestOrigin: "https://apextech.example",
    incomingQueryParams: { utm_source: "popads", website_id: "5521" },
    stripIncomingParams: true,
    customTagParams: "utm_source=apextech&ref={slug}",
    sourceSlug: "top-ai",
  });
  assert.equal(
    taggedExternal,
    "https://partner.example/go?offer=1&utm_source=apextech&ref=top-ai"
  );

  assert.equal(isReservedPostSlug("admin"), true);
  assert.equal(isReservedPostSlug("top-ai"), false);

  const buttons = normalizeCtaButtonsInput([
    { label: "Try Now", url: "https://offer.example/start", style: "emerald", referrerMode: "post" },
  ]);
  assert.equal(buttons.length, 1);
  assert.equal(buttons[0].referrerMode, "post");

  // Per-link minTrustScore threshold override
  const borderVisitor = {
    trustScore: 80,
    botRiskScore: 20,
    verdict: "REAL_HUMAN" as const,
    verdictSummary: "",
    breakdown: { networkScore: 90, timezoneScore: 90, deviceScore: 90, fingerprintScore: 90, behaviorScore: 90 },
    flags: [],
    parsedUa: { browserName: "Chrome", browserVersion: "131", osName: "Windows", osVersion: "10", deviceType: "desktop" as const },
  };
  assert.equal(isVisitorAllowedWithRules(borderVisitor, { minTrustScore: 70, requireRealHuman: true }), true);
  assert.equal(isVisitorAllowedWithRules(borderVisitor, { minTrustScore: 88, requireRealHuman: true }), false);

  // Clean iOS user retains REAL_HUMAN even if 15 unrelated iPhones share Apple GPU/screen fingerprint
  const iosCfMeta = makeCfMeta();
  const iosIpIntel = classifyFromAsnAndOrg(iosCfMeta.asn, iosCfMeta.asOrganization, iosCfMeta.country, iosCfMeta.timezone);
  const iosClient = makeClient();
  const iosTz = analyzeTimezoneConsistency(iosClient.timezone.iana, iosClient.timezone.offsetMinutes, iosCfMeta.timezone);
  const iosRes = evaluateTrafficTrust({
    cfMeta: iosCfMeta,
    ipIntel: iosIpIntel,
    tzAnalysis: iosTz,
    languageCountryMatch: true,
    client: iosClient,
    jsExecuted: true,
    repeatFingerprintCount: 15,
  });
  assert.equal(iosRes.verdict, "REAL_HUMAN");
  assert.ok(!iosRes.flags.some((f) => f.code === "HIGH_REPEAT_FINGERPRINT"));
});

test("Country-wise redirect resolver picks US, UK (GB), CA, AU, or falls back to All", () => {
  const link = {
    target_url: "https://all-countries.example/offer",
    target_url_us: "https://us.example/offer",
    target_url_uk: "https://uk.example/offer",
    target_url_ca: "",
    target_url_au: "https://au.example/offer",
  };

  assert.equal(resolveGeoTargetUrl(link, "US"), "https://us.example/offer");
  assert.equal(resolveGeoTargetUrl(link, "GB"), "https://uk.example/offer");
  assert.equal(resolveGeoTargetUrl(link, "UK"), "https://uk.example/offer");
  assert.equal(resolveGeoTargetUrl(link, "CA"), "https://all-countries.example/offer");
  assert.equal(resolveGeoTargetUrl(link, "AU"), "https://au.example/offer");
  assert.equal(resolveGeoTargetUrl(link, "BD"), "https://all-countries.example/offer");
  assert.equal(resolveGeoTargetUrl(link, null), "https://all-countries.example/offer");
});

test("Custom head tag parser extracts meta, link, and PopAds scripts cleanly", () => {
  const sample = `
    <!-- PopAds.net Verification -->
    <meta name="popads-verification-123" content="abcxyz" />
    <link rel="preconnect" href="https://c1.popads.net" />
    <script type="text/javascript" data-cfasync="false">
      var _pop = _pop || [];
      _pop.push(['siteId', 123456]);
    </script>
    <script async src="https://example.com/ad.js"></script>
  `;
  const parsed = parseCustomHeadTags(sample);
  assert.equal(parsed.metas.length, 1);
  assert.equal(parsed.metas[0].name, "popads-verification-123");
  assert.equal(parsed.metas[0].content, "abcxyz");
  assert.equal(parsed.links.length, 1);
  assert.equal(parsed.links[0].rel, "preconnect");
  assert.equal(parsed.scripts.length, 2);
  assert.equal(parsed.scripts[0].attrs["data-cfasync"], "false");
  assert.ok(parsed.scripts[0].inline.includes("_pop.push"));
  assert.equal(parsed.scripts[1].attrs.src, "https://example.com/ad.js");
  assert.equal(parsed.scripts[1].attrs.async, true);
});

test("Real iOS Safari user in Private Browsing (canvas noise) and Landscape mode still passes as REAL_HUMAN", () => {
  const cfMeta = makeCfMeta({
    country: "US",
    timezone: "America/Chicago",
    asn: 7922,
    asOrganization: "COMCAST-7922",
  });
  const ipIntel = classifyFromAsnAndOrg(cfMeta.asn, cfMeta.asOrganization, cfMeta.country, cfMeta.timezone);
  const client = makeClient({
    navigator: {
      ...makeClient().navigator,
      languages: ["en-US", "en"],
    },
    timezone: {
      ...makeClient().timezone,
      iana: "America/Chicago",
      offsetMinutes: 360,
    },
    screen: {
      ...makeClient().screen,
      width: 428,
      height: 926,
      availWidth: 926,
      availHeight: 428,
    },
    graphics: {
      ...makeClient().graphics,
      canvasNoiseDetected: true,
      canvasSeededNoise: false,
    },
  });
  const tzAnalysis = analyzeTimezoneConsistency("America/Chicago", 360, "America/Chicago");
  const res = evaluateTrafficTrust({
    cfMeta,
    ipIntel,
    tzAnalysis,
    languageCountryMatch: true,
    client,
    jsExecuted: true,
    repeatFingerprintCount: 1,
  });

  assert.equal(res.verdict, "REAL_HUMAN");
  assert.ok(res.trustScore >= 85, `Expected >=85, got ${res.trustScore}`);
  assert.ok(!res.flags.some((f) => f.code === "INVALID_SCREEN_GEOMETRY"));
  assert.ok(!res.flags.some((f) => f.code === "CANVAS_NOISE_INJECTION"));
});

test("Dual IP API merger combines ipapi.is and ip-api.com detection flags accurately", () => {
  const ipApiIs = {
    ipType: "vpn" as const,
    isDatacenter: true,
    isResidential: false,
    isMobileCarrier: false,
    isVpn: true,
    isProxy: false,
    isTor: false,
    isCrawler: false,
    providerName: "Mullvad VPN",
    source: "ipapi.is",
    asn: 39351,
    asOrg: "31173 Services AB",
    timezone: "Europe/Stockholm",
    countryCode: "SE",
  };
  const ipApiCom = {
    ipType: "proxy" as const,
    isDatacenter: true,
    isResidential: false,
    isMobileCarrier: false,
    isVpn: false,
    isProxy: true,
    isTor: false,
    isCrawler: false,
    providerName: "31173 Services",
    source: "ip-api.com",
    asn: 39351,
    asOrg: "31173 Services AB",
    timezone: "Europe/Stockholm",
    countryCode: "SE",
  };

  const merged = mergeRemoteIntelResults(ipApiIs, ipApiCom);
  assert.ok(merged);
  assert.equal(merged.source, "ipapi.is+ip-api.com");
  assert.equal(merged.isVpn, true);
  assert.equal(merged.isProxy, true);
  assert.equal(merged.ipType, "vpn");
  assert.equal(merged.providerName, "Mullvad VPN");
  assert.equal(mergeRemoteIntelResults(null, ipApiCom)?.source, "ip-api.com");
});

test("Android Chrome background popunder with outerWidth=0 and innerWidth>0 passes as REAL_HUMAN", () => {
  const cfMeta = makeCfMeta({
    country: "US",
    timezone: "America/Chicago",
    asn: 7018,
    asOrganization: "ATT-INTERNET4",
    headers: {
      ...makeCfMeta().headers,
      userAgent:
        "Mozilla/5.0 (Linux; Android 14; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36",
    },
  });
  const ipIntel = classifyFromAsnAndOrg(cfMeta.asn, cfMeta.asOrganization, cfMeta.country, cfMeta.timezone);
  const client = makeClient({
    navigator: {
      ...makeClient().navigator,
      userAgent:
        "Mozilla/5.0 (Linux; Android 14; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36",
      platform: "Linux armv8l",
      languages: ["en-US", "en"],
    },
    timezone: {
      ...makeClient().timezone,
      iana: "America/Chicago",
      offsetMinutes: 360,
    },
    screen: {
      ...makeClient().screen,
      width: 412,
      height: 915,
      availWidth: 412,
      availHeight: 915,
      innerWidth: 412,
      innerHeight: 780,
      outerWidth: 0,
      outerHeight: 0,
    },
    graphics: {
      ...makeClient().graphics,
      webglUnmaskedVendor: "Qualcomm",
      webglUnmaskedRenderer: "Adreno (TM) 730",
      canvasNoiseDetected: false,
      canvasSeededNoise: false,
    },
    fonts: {
      detected: ["Roboto", "Arial"],
      count: 2,
      hash: "android_fonts",
    },
    behavior: {
      ...makeClient().behavior,
      visibilityState: "hidden",
      wasFocused: false,
    },
  });
  const tzAnalysis = analyzeTimezoneConsistency("America/Chicago", 360, "America/Chicago");
  const res = evaluateTrafficTrust({
    cfMeta,
    ipIntel,
    tzAnalysis,
    languageCountryMatch: true,
    client,
    jsExecuted: true,
    repeatFingerprintCount: 1,
  });

  assert.equal(res.verdict, "REAL_HUMAN");
  assert.ok(res.trustScore >= 85, `Expected >=85, got ${res.trustScore}`);
  assert.ok(!res.flags.some((f) => f.code === "ZERO_OUTER_WINDOW"));
});

test("Fast HTML gate renders lightweight standalone gate without Next.js chunks", () => {
  const html = buildFastGateHtml("xu528p");
  // Still tiny vs Next.js (~350KB); the extra room covers real audio + math fingerprint probes.
  assert.ok(html.length < 18_000, `Expected compact <18KB HTML, got ${html.length}`);
  assert.ok(html.includes('content="strict-origin-when-cross-origin"'));
  assert.ok(html.includes("/api/collect"));
  assert.ok(html.includes("/api/collect/redirect-status"));
  assert.ok(html.includes('"xu528p"'));
  assert.ok(!html.includes("/_next/static/"));
  const scriptMatch = html.match(/<script>([\s\S]*?)<\/script>/);
  assert.ok(scriptMatch && scriptMatch[1], "Expected inline script block");
  assert.doesNotThrow(() => new Function(scriptMatch[1]));
});

test("Funnel Ad 1 pre-lander is static, cacheable and checks on click", () => {
  const html = buildLanderHtml("xu528p", "/blog");
  assert.ok(html.length < 18_000, `Expected compact <18KB HTML, got ${html.length}`);
  assert.ok(html.includes('content="strict-origin-when-cross-origin"'));
  assert.ok(html.includes("Are You 18 or Older?"));
  assert.ok(html.includes('"xu528p"'));
  assert.ok(html.includes('"/blog"'));
  assert.ok(html.includes("landerClick:true"));
  assert.ok(html.includes("/api/collect"));
  assert.ok(!html.includes("/_next/static/"));
  const scriptMatch = html.match(/<script>([\s\S]*?)<\/script>/);
  assert.ok(scriptMatch && scriptMatch[1], "Expected inline script block");
  assert.doesNotThrow(() => new Function(scriptMatch[1]));
});

test("Stable device hash: noisy browser stays stable, different devices of same model differ", async () => {
  const base = makeClient();

  // A browser that randomizes fingerprints (iOS AFP / Brave farbling) must still produce a
  // STABLE device hash across reloads, even though canvas/webgl/audio bytes change each load.
  const noisyLoad1 = makeClient({
    graphics: { ...base.graphics, canvasHash: "random-canvas-load-1", canvasNoiseDetected: true, webglHash: "random-webgl-1" },
    audio: { ...base.audio, audioHash: "random-audio-1" },
    fonts: { ...base.fonts, hash: "random-fonts-1" },
  });
  const noisyLoad2 = makeClient({
    graphics: { ...base.graphics, canvasHash: "random-canvas-load-2", canvasNoiseDetected: true, webglHash: "random-webgl-2" },
    audio: { ...base.audio, audioHash: "random-audio-2" },
    fonts: { ...base.fonts, hash: "random-fonts-2" },
  });
  assert.equal(
    await computeStableDeviceHash(noisyLoad1),
    await computeStableDeviceHash(noisyLoad2),
    "noisy browser must hash stably across reloads"
  );
  // Noisy browsers must be flagged so repeat detection falls back to IP only
  // (their device hash collapses to the device model and would false-match).
  assert.equal(isFingerprintRandomized(noisyLoad1), true);
  assert.equal(isFingerprintRandomized(base), false);

  // Two DIFFERENT physical phones of the same model (same screen/UA/hw) but different
  // canvas/GPU/fonts must hash DIFFERENTLY. Previously they collided, which false-flagged
  // brand-new users as 24h repeats.
  const phoneA = makeClient({
    graphics: { ...base.graphics, canvasHash: "canvas-AAA", webglHash: "webgl-AAA", webglUnmaskedRenderer: "Adreno (TM) 610", canvasNoiseDetected: false },
    audio: { ...base.audio, audioHash: "audio-AAA" },
    fonts: { ...base.fonts, hash: "fonts-AAA" },
  });
  const phoneB = makeClient({
    graphics: { ...base.graphics, canvasHash: "canvas-BBB", webglHash: "webgl-BBB", webglUnmaskedRenderer: "Adreno (TM) 610", canvasNoiseDetected: false },
    audio: { ...base.audio, audioHash: "audio-BBB" },
    fonts: { ...base.fonts, hash: "fonts-BBB" },
  });
  assert.notEqual(
    await computeStableDeviceHash(phoneA),
    await computeStableDeviceHash(phoneB),
    "different devices of the same model must NOT collide on device hash"
  );

  // A genuinely different device (different screen/OS) must also differ.
  const otherDevice = makeClient({
    screen: { ...base.screen, width: 1280, height: 800, devicePixelRatio: 1 },
    navigator: { ...base.navigator, platform: "Win32", userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131 Safari/537.36" },
  });
  assert.notEqual(
    await computeStableDeviceHash(base),
    await computeStableDeviceHash(otherDevice),
    "different devices must hash differently"
  );
});

test("Windows Desktop Chrome background popunder with outerWidth=0 passes as REAL_HUMAN", () => {
  const cfMeta = makeCfMeta({
    country: "BD",
    timezone: "Asia/Dhaka",
    asn: 136385,
    asOrganization: "Expart Online",
    headers: {
      ...makeCfMeta().headers,
      userAgent:
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
    },
  });
  const ipIntel = classifyFromAsnAndOrg(cfMeta.asn, cfMeta.asOrganization, cfMeta.country, cfMeta.timezone);
  const client = makeClient({
    navigator: {
      ...makeClient().navigator,
      userAgent:
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
      platform: "Win32",
      vendor: "Google Inc.",
      languages: ["en-US", "en"],
      maxTouchPoints: 0,
    },
    screen: {
      ...makeClient().screen,
      width: 1920,
      height: 1080,
      availWidth: 1920,
      availHeight: 1040,
      innerWidth: 1366,
      innerHeight: 768,
      outerWidth: 0,
      outerHeight: 0,
      pointerCoarse: false,
      hoverNone: false,
    },
    graphics: {
      ...makeClient().graphics,
      webglUnmaskedVendor: "Google Inc. (Microsoft)",
      webglUnmaskedRenderer: "ANGLE (Microsoft, Microsoft Basic Render Driver (0x0000008C) Direct3D11 vs_5_0 ps_5_0, D3D11)",
      canvasNoiseDetected: false,
      canvasSeededNoise: false,
    },
    fonts: {
      detected: ["Arial", "Calibri", "Cambria", "Consolas", "Segoe UI", "Bahnschrift"],
      count: 6,
      hash: "win_fonts",
    },
    behavior: {
      ...makeClient().behavior,
      visibilityState: "hidden",
      wasFocused: false,
    },
  });
  const tzAnalysis = analyzeTimezoneConsistency("Asia/Dhaka", -360, "Asia/Dhaka");
  const res = evaluateTrafficTrust({
    cfMeta,
    ipIntel,
    tzAnalysis,
    languageCountryMatch: true,
    client,
    jsExecuted: true,
    repeatFingerprintCount: 1,
  });

  assert.equal(res.verdict, "REAL_HUMAN");
  assert.ok(res.trustScore >= 85, `Expected >=85, got ${res.trustScore}`);
  assert.ok(!res.flags.some((f) => f.code === "ZERO_OUTER_WINDOW"));
});

test("Real iOS mobile WebKit with pixel jitter and Samsung Internet hidden 0x0 popunder both pass as REAL_HUMAN", () => {
  // 1. iOS Safari Private / Lockdown adding pixel jitter to getImageData()
  const iosCf = makeCfMeta({ country: "SE", timezone: "Europe/Berlin", asn: 3301, asOrganization: "Telia Company AB" });
  const iosIntel = classifyFromAsnAndOrg(iosCf.asn, iosCf.asOrganization, iosCf.country, iosCf.timezone);
  const iosClient = makeClient({
    graphics: { ...makeClient().graphics, canvasNoiseDetected: true, canvasSeededNoise: true },
    timezone: { ...makeClient().timezone, iana: "Europe/Stockholm", offsetMinutes: -60 },
    behavior: { ...makeClient().behavior, visibilityState: "hidden", wasFocused: false },
  });
  const iosTz = analyzeTimezoneConsistency("Europe/Stockholm", -60, "Europe/Berlin");
  const iosRes = evaluateTrafficTrust({
    cfMeta: iosCf,
    ipIntel: iosIntel,
    tzAnalysis: iosTz,
    languageCountryMatch: true,
    client: iosClient,
    jsExecuted: true,
    repeatFingerprintCount: 1,
  });
  assert.equal(iosRes.verdict, "REAL_HUMAN");
  assert.ok(iosRes.trustScore >= 90, `Expected iOS >=90, got ${iosRes.trustScore}`);

  // 2. Samsung Internet hidden popunder reporting 0x0 viewport before first layout
  const samCf = makeCfMeta({
    country: "GB",
    timezone: "Europe/London",
    asn: 5089,
    asOrganization: "Virgin Media Limited",
    headers: {
      ...makeCfMeta().headers,
      userAgent: "Mozilla/5.0 (Linux; Android 13; SAMSUNG SM-A536B) AppleWebKit/537.36 SamsungBrowser/23.0 Chrome/115.0.0.0 Mobile Safari/537.36",
    },
  });
  const samIntel = classifyFromAsnAndOrg(samCf.asn, samCf.asOrganization, samCf.country, samCf.timezone);
  const samClient = makeClient({
    navigator: {
      ...makeClient().navigator,
      userAgent: samCf.headers.userAgent!,
      platform: "Linux armv8l",
      languages: ["en-GB", "en"],
    },
    timezone: { ...makeClient().timezone, iana: "Europe/London", offsetMinutes: 0 },
    screen: {
      ...makeClient().screen,
      width: 360,
      height: 800,
      availWidth: 360,
      availHeight: 800,
      innerWidth: 0,
      innerHeight: 0,
      outerWidth: 0,
      outerHeight: 0,
    },
    graphics: { ...makeClient().graphics, webglUnmaskedVendor: "ARM", webglUnmaskedRenderer: "Mali-G68" },
    fonts: { detected: ["Roboto", "Arial"], count: 2, hash: "sam_fonts" },
    behavior: { ...makeClient().behavior, visibilityState: "hidden", wasFocused: false },
  });
  const samTz = analyzeTimezoneConsistency("Europe/London", 0, "Europe/London");
  const samRes = evaluateTrafficTrust({
    cfMeta: samCf,
    ipIntel: samIntel,
    tzAnalysis: samTz,
    languageCountryMatch: true,
    client: samClient,
    jsExecuted: true,
    repeatFingerprintCount: 1,
  });
  assert.equal(samRes.verdict, "REAL_HUMAN");
  assert.ok(samRes.trustScore >= 90, `Expected Samsung >=90, got ${samRes.trustScore}`);
});

test("Local GeoLite2 MMDB reader handles missing/invalid IPs gracefully and resolves 8.8.8.8 when DB exists", () => {
  assert.equal(lookupLocalGeoIp(""), null);
  assert.equal(lookupLocalGeoIp("127.0.0.1"), null);
  const googleDns = lookupLocalGeoIp("8.8.8.8");
  if (googleDns) {
    assert.equal(googleDns.country, "US");
    assert.equal(googleDns.asn, 15169);
  }
});
