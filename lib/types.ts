export type IpType =
  | "residential"
  | "mobile"
  | "datacenter"
  | "vpn"
  | "proxy"
  | "tor"
  | "business"
  | "crawler"
  | "unknown";

export type TimezoneMatchStatus =
  | "exact_match"
  | "offset_match"
  | "mismatch"
  | "missing";

export type VerdictType =
  | "REAL_HUMAN"
  | "SUSPICIOUS"
  | "LIKELY_FAKE_BOT"
  | "DATACENTER_TRAFFIC";

export interface AnomalyFlag {
  code: string;
  category: "network" | "timezone" | "device" | "browser" | "fingerprint" | "behavior";
  severity: "high" | "medium" | "low" | "info";
  title: string;
  detail: string;
  penalty: number;
}

export interface CloudflareRequestMeta {
  ipAddress: string;
  ipVersion: "IPv4" | "IPv6" | "unknown";
  country: string | null;
  region: string | null;
  regionCode: string | null;
  city: string | null;
  postalCode: string | null;
  continent: string | null;
  latitude: number | null;
  longitude: number | null;
  timezone: string | null;
  asn: number | null;
  asOrganization: string | null;
  colo: string | null;
  httpProtocol: string | null;
  tlsVersion: string | null;
  tlsCipher: string | null;
  clientTcpRtt: number | null;
  botScore: number | null;
  verifiedBot: boolean;
  corporateProxy: boolean;
  isEUCountry: boolean;
  headers: {
    userAgent: string | null;
    acceptLanguage: string | null;
    acceptEncoding: string | null;
    referer: string | null;
    secChUa: string | null;
    secChUaPlatform: string | null;
    secChUaMobile: string | null;
    secChUaModel: string | null;
    secFetchSite: string | null;
    secFetchMode: string | null;
    secFetchDest: string | null;
    xRequestedWith: string | null;
    dnt: string | null;
  };
}

export interface IpIntelResult {
  ipType: IpType;
  isDatacenter: boolean;
  isResidential: boolean;
  isMobileCarrier: boolean;
  isVpn: boolean;
  isProxy: boolean;
  isTor: boolean;
  isCrawler: boolean;
  providerName: string | null;
  source: string;
  asn: number | null;
  asOrg: string | null;
  timezone: string | null;
  countryCode: string | null;
  /**
   * True when the ASN/org matched a known datacenter/VPN/mobile/residential/business pattern
   * in the local dataset. False = "unknown ASN" classified as residential by fallback, which
   * may hide a novel hosting/proxy network — candidates for an ip-api hybrid check.
   */
  isKnownAsn?: boolean;
  raw?: Record<string, unknown> | null;
}

export interface TimezoneAnalysis {
  browserTimezone: string | null;
  browserOffsetMinutes: number | null;
  ipTimezone: string | null;
  ipOffsetMinutes: number | null;
  status: TimezoneMatchStatus;
  diffMinutes: number | null;
  ianaOffsetValid: boolean | null;
  browserCalculatedOffsetMinutes: number | null;
  explanation: string;
}

export interface ClientFingerprintPayload {
  visitId?: string;
  redirectSlug?: string;
  passiveOnly?: boolean;
  /** True when the visitor clicked the Funnel Ad 1 pre-lander (fingerprint gathered on click). */
  landerClick?: boolean;
  landingUrl: string;
  path: string;
  referrer: string;
  queryParams: Record<string, string>;

  navigator: {
    userAgent: string;
    platform: string;
    vendor: string;
    language: string;
    languages: string[];
    hardwareConcurrency: number | null;
    deviceMemory: number | null;
    maxTouchPoints: number;
    cookieEnabled: boolean;
    pdfViewerEnabled: boolean | null;
    doNotTrack: string | null;
    webdriver: boolean;
    pluginsCount: number;
    pluginsSample: string[];
    mimeTypesCount: number;
    braveDetected: boolean;
    userAgentData?: {
      mobile: boolean | null;
      platform: string | null;
      platformVersion: string | null;
      architecture: string | null;
      model: string | null;
      bitness: string | null;
      brands: Array<{ brand: string; version: string }>;
    } | null;
  };

  timezone: {
    iana: string | null;
    offsetMinutes: number | null;
    locale: string | null;
    calendar: string | null;
    numberingSystem: string | null;
    localTimeIso: string | null;
  };

  screen: {
    width: number;
    height: number;
    availWidth: number;
    availHeight: number;
    colorDepth: number;
    pixelDepth: number;
    innerWidth: number;
    innerHeight: number;
    outerWidth: number;
    outerHeight: number;
    devicePixelRatio: number;
    orientation: string | null;
    pointerCoarse: boolean;
    hoverNone: boolean;
    prefersColorScheme: string | null;
    prefersReducedMotion: boolean;
    hdrSupported: boolean;
  };

  graphics: {
    canvasHash: string | null;
    canvasNoiseDetected: boolean;
    canvasSeededNoise?: boolean;
    webglVendor: string | null;
    webglRenderer: string | null;
    webglUnmaskedVendor: string | null;
    webglUnmaskedRenderer: string | null;
    webglHash: string | null;
    webglExtensionsCount: number;
    webglNoiseDetected?: boolean;
  };

  audio: {
    audioHash: string | null;
    sampleRate: number | null;
    maxChannelCount: number | null;
  };

  fonts: {
    detected: string[];
    count: number;
    hash: string | null;
  };

  automation: {
    headlessIndicators: string[];
    tamperedFunctions: string[];
    notificationPermission: string | null;
    permissionsQueryState: string | null;
    speechVoicesCount: number | null;
    evalLength: number;
    iframeContentWindowMismatch: boolean;
    isWebView: boolean;
    webViewHints: string[];
    cdpAttached?: boolean;
  };

  capabilities: {
    connectionType: string | null;
    effectiveType: string | null;
    downlink: number | null;
    rtt: number | null;
    saveData: boolean | null;
    batteryCharging: boolean | null;
    batteryLevel: number | null;
    batteryChargingTime: number | null;
    mediaDevices: {
      audioinput: number;
      videoinput: number;
      audiooutput: number;
    } | null;
    storageQuotaMb: number | null;
    mathHash: string;
  };

  network: {
    webrtcIps: string[];
    webrtcLocalCandidates: string[];
    navigationTiming: {
      dnsMs: number | null;
      tcpMs: number | null;
      tlsMs: number | null;
      ttfbMs: number | null;
      domInteractiveMs: number | null;
      loadEventMs: number | null;
    } | null;
  };

  behavior: {
    dwellMs: number;
    mouseMoves: number;
    clicks: number;
    scrollDepth: number;
    touchEvents: number;
    wasFocused: boolean;
    visibilityState: string;
    historyLength: number;
    collectDurationMs?: number;
  };
}

export interface TrustAssessment {
  trustScore: number;
  botRiskScore: number;
  verdict: VerdictType;
  verdictSummary: string;
  breakdown: {
    networkScore: number;
    timezoneScore: number;
    deviceScore: number;
    fingerprintScore: number;
    behaviorScore: number;
  };
  flags: AnomalyFlag[];
  parsedUa: {
    browserName: string;
    browserVersion: string;
    osName: string;
    osVersion: string;
    deviceType: "mobile" | "tablet" | "desktop" | "bot" | "unknown";
  };
}

export interface VisitRecord {
  id: string;
  created_at: number;
  updated_at: number;
  landing_url: string | null;
  path: string | null;
  referrer: string | null;
  utm_source: string | null;
  utm_medium: string | null;
  utm_campaign: string | null;
  popads_website_id: string | null;
  popads_bid: string | null;
  popads_quality: string | null;
  popads_category: string | null;
  query_params_json: string | null;
  redirect_slug: string | null;
  redirected_to: string | null;
  route_decision?: string | null;
  redirect_status?: string | null;
  redirect_started_ms?: number | null;
  redirect_confirmed_at?: number | null;
  fingerprint_hash: string | null;
  canvas_hash: string | null;
  canvas_noise_detected: number;
  webgl_hash: string | null;
  webgl_vendor: string | null;
  webgl_renderer: string | null;
  audio_hash: string | null;
  fonts_hash: string | null;
  fonts_count: number;
  ip_address: string;
  ip_version: string | null;
  cf_country: string | null;
  cf_region: string | null;
  cf_city: string | null;
  cf_postal_code: string | null;
  cf_continent: string | null;
  cf_latitude: number | null;
  cf_longitude: number | null;
  cf_timezone: string | null;
  cf_asn: number | null;
  cf_as_org: string | null;
  cf_colo: string | null;
  cf_http_protocol: string | null;
  cf_tls_version: string | null;
  cf_tls_cipher: string | null;
  cf_client_tcp_rtt: number | null;
  cf_bot_score: number | null;
  cf_verified_bot: number;
  cf_corporate_proxy: number;
  ip_type: IpType;
  is_datacenter: number;
  is_residential: number;
  is_mobile_carrier: number;
  is_vpn: number;
  is_proxy: number;
  is_tor: number;
  is_crawler: number;
  ip_provider_name: string | null;
  ip_intel_source: string | null;
  browser_timezone: string | null;
  browser_tz_offset: number | null;
  ip_tz_offset: number | null;
  tz_match_status: TimezoneMatchStatus | null;
  tz_diff_minutes: number | null;
  browser_languages: string | null;
  accept_language: string | null;
  language_country_match: number | null;
  user_agent: string | null;
  browser_name: string | null;
  browser_version: string | null;
  os_name: string | null;
  os_version: string | null;
  device_type: string | null;
  is_webview: number;
  is_headless: number;
  is_webdriver: number;
  spoof_flags_json: string | null;
  screen_resolution: string | null;
  viewport_size: string | null;
  device_pixel_ratio: number | null;
  hardware_concurrency: number | null;
  device_memory: number | null;
  max_touch_points: number | null;
  webrtc_ips_json: string | null;
  webrtc_ip_mismatch: number;
  dwell_ms: number;
  mouse_moves: number;
  clicks: number;
  scroll_depth: number;
  touch_events: number;
  was_focused: number;
  visibility_state: string | null;
  js_executed: number;
  trust_score: number;
  bot_risk_score: number;
  verdict: VerdictType;
  verdict_summary: string | null;
  raw_fingerprint_json: string;
  repeat_fingerprint_count?: number;
  repeat_ip_count?: number;
}

export type RootGateMode = "params_only" | "always";

export interface PortalLink {
  label: string;
  url: string;
}

/**
 * Home portal (adult-friendly link directory). No explicit content — just a heading,
 * short description, a configurable list of "smart link" buttons, and an optional body
 * ad snippet (e.g. Adsterra popunder). Rendered on `/` when the gate is not active.
 */
export interface PortalConfig {
  heading: string;
  description: string;
  /** One destination used by every homepage CTA, card and image. */
  destinationUrl?: string;
  links: PortalLink[];
  /** Raw HTML/JS snippet rendered in the portal body (Adsterra popunder etc.). */
  adCode: string;
  /** Show an "18+ only" notice. */
  showAgeNotice: boolean;
}

export interface RedirectSettings {
  globalEnabled: boolean;
  mainRedirectEnabled: boolean;
  mainTargetUrl: string;
  minTrustScore: number;
  requireRealHuman: boolean;
  preserveQueryParams: boolean;
  rootGateMode: RootGateMode;
  botFallbackUrl: string;
  repeat24hEnabled: boolean;
  repeat24hLimit: number;
  repeat24hUrl: string;
  stripIncomingParams: boolean;
  customTagParams: string;
  customHeadCode?: string;
  /** When true, skip all third-party IP API calls and use free Cloudflare signals only. */
  cfOnlyMode: boolean;
  portalConfig: PortalConfig;
  updatedAt: number;
}

export type LinkFunnelMode = "blog_prelander" | "direct_clean" | "ad1_lander";

export interface RedirectLink {
  id: string;
  slug: string;
  label: string | null;
  target_url: string;
  target_url_us: string;
  target_url_uk: string;
  target_url_ca: string;
  target_url_au: string;
  blog_post_slug: string;
  funnel_mode: LinkFunnelMode;
  bot_fallback_url: string;
  repeat_24h_enabled: number;
  repeat_24h_limit: number;
  repeat_24h_url: string;
  min_trust_score: number;
  require_real_human: number;
  strip_incoming_params: number;
  custom_tag_params: string;
  redirect_enabled: number;
  is_active: number;
  total_hits: number;
  human_redirects: number;
  blocked_hits: number;
  created_at: number;
  updated_at: number;
}

export interface RedirectLinkDetailStats {
  slug: string;
  summary: {
    totalHits: number;
    realHuman: number;
    botsOrDc: number;
    repeat24h: number;
    humanRedirected: number;
    botFallbackRedirected: number;
    blogPassiveHits: number;
    avgTrustScore: number;
    uniqueIps: number;
    uniqueDevices: number;
    visibleNavigated: number;
    hiddenNavigated: number;
    sentUnconfirmed: number;
    closedOrStalled: number;
    avgRedirectMs: number;
  };
  websiteBreakdown: Array<{
    website_id: string;
    total: number;
    real_human: number;
    bots_or_dc: number;
    avg_score: number;
  }>;
  referrerBreakdown: Array<{
    referrer: string;
    total: number;
    real_human: number;
    bots_or_dc: number;
    avg_score: number;
  }>;
  parameterBreakdown: Array<{
    param_key: string;
    param_value: string;
    hits: number;
  }>;
  routeDecisions: Array<{
    decision: string;
    count: number;
  }>;
  countries: Array<{
    country: string;
    total: number;
    avg_score: number;
  }>;
  recentHits: Array<{
    id: string;
    created_at: number;
    ip_address: string;
    cf_country: string | null;
    ip_type: string;
    trust_score: number;
    verdict: string;
    route_decision: string | null;
    redirect_status?: string | null;
    redirected_to: string | null;
    popads_website_id: string | null;
    popads_bid: string | null;
    popads_quality: string | null;
    utm_source: string | null;
    query_params_json: string | null;
  }>;
}

export type CtaReferrerMode = "post" | "origin" | "none";

export interface BlogCtaButton {
  label: string;
  url: string;
  style: "primary" | "emerald" | "dark";
  subtext?: string;
  appendSiteTag?: boolean;
  referrerMode?: CtaReferrerMode;
}

export interface BlogCategory {
  id: string;
  slug: string;
  name: string;
  description: string;
  accent_color: string;
  sort_order: number;
  created_at: number;
  post_count?: number;
}

export interface BlogPost {
  id: string;
  slug: string;
  category_id: string;
  title: string;
  excerpt: string;
  content: string;
  author_name: string;
  read_minutes: number;
  cover_badge: string;
  cta_buttons_json: string;
  is_published: number;
  is_featured: number;
  views_count: number;
  cta_clicks_count: number;
  created_at: number;
  updated_at: number;
  category_name?: string | null;
  category_slug?: string | null;
}

export interface PathAnalyticsRow {
  path: string;
  total: number;
  real_human: number;
  bots_or_dc: number;
  repeat_24h: number;
  redirected: number;
  avg_score: number;
}
