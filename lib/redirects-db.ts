import type {
  LinkFunnelMode,
  PortalConfig,
  PortalLink,
  RedirectLink,
  RedirectLinkDetailStats,
  RedirectSettings,
  RootGateMode,
  TrustAssessment,
} from "./types";
import { buildSelfReferrerCondition } from "./self-referrer.ts";

const SLUG_CHARS = "abcdefghjkmnpqrstuvwxyz23456789";

export const CAMPAIGN_TRACKING_PARAM_KEYS = new Set([
  "utm_source",
  "utm_medium",
  "utm_campaign",
  "utm_content",
  "utm_term",
  "website_id",
  "websiteid",
  "siteid",
  "site_id",
  "wid",
  "zoneid",
  "zone_id",
  "bid",
  "quality",
  "campaign",
  "campaignid",
  "cid",
  "clickid",
  "click_id",
  "aff",
  "aff_id",
  "subid",
  "src",
  "source",
  "category",
  "cat",
  "cc",
  "os",
  "conn",
  "carrier",
  "go",
  "ref",
]);

export function hasCampaignTrackingParams(
  params: Record<string, string | string[] | undefined> | URLSearchParams
): boolean {
  if (params instanceof URLSearchParams) {
    for (const key of params.keys()) {
      if (CAMPAIGN_TRACKING_PARAM_KEYS.has(key.toLowerCase())) return true;
    }
    return false;
  }
  for (const [key, val] of Object.entries(params)) {
    if (val !== undefined && val !== "" && CAMPAIGN_TRACKING_PARAM_KEYS.has(key.toLowerCase())) {
      return true;
    }
  }
  return false;
}

export function isSafeHttpUrl(raw: string): boolean {
  try {
    const u = new URL(raw.trim());
    return u.protocol === "http:" || u.protocol === "https:";
  } catch {
    return false;
  }
}

export function isSafeDestination(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith("/") && !trimmed.startsWith("//")) {
    return !/[\r\n\0]/.test(trimmed);
  }
  return isSafeHttpUrl(trimmed);
}

export function parseCustomTagParams(raw: string | null | undefined): Array<[string, string]> {
  if (!raw) return [];
  const cleaned = raw.trim().replace(/^\?+/, "");
  if (!cleaned) return [];
  const search = new URLSearchParams(cleaned);
  const out: Array<[string, string]> = [];
  search.forEach((value, key) => {
    const k = key.trim();
    if (k && /^[a-zA-Z0-9_.-]{1,64}$/.test(k)) {
      out.push([k, value]);
    }
  });
  return out;
}

export function sanitizeSlug(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
}

export function generateShortSlug(length = 6): string {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  let out = "";
  for (let i = 0; i < length; i++) {
    out += SLUG_CHARS[bytes[i] % SLUG_CHARS.length];
  }
  return out;
}

export function resolveGeoTargetUrl(
  link: Pick<
    RedirectLink,
    "target_url" | "target_url_us" | "target_url_uk" | "target_url_ca" | "target_url_au"
  >,
  countryCode: string | null | undefined
): string {
  const cc = (countryCode ?? "").trim().toUpperCase();
  if (cc === "US" && link.target_url_us?.trim()) return link.target_url_us.trim();
  if ((cc === "GB" || cc === "UK") && link.target_url_uk?.trim()) return link.target_url_uk.trim();
  if (cc === "CA" && link.target_url_ca?.trim()) return link.target_url_ca.trim();
  if (cc === "AU" && link.target_url_au?.trim()) return link.target_url_au.trim();
  return (link.target_url ?? "").trim();
}

export function buildCleanRedirectDestination(options: {
  targetUrl: string;
  requestOrigin?: string;
  incomingQueryParams?: Record<string, string>;
  stripIncomingParams: boolean;
  customTagParams?: string;
  preserveQueryParams?: boolean;
  sourceSlug?: string;
}): string | null {
  const trimmed = options.targetUrl.trim();
  if (!isSafeDestination(trimmed)) return null;

  const isRelative = trimmed.startsWith("/");
  const baseOrigin =
    options.requestOrigin && /^https?:\/\//i.test(options.requestOrigin)
      ? options.requestOrigin
      : "https://local.invalid";

  let dest: URL;
  try {
    dest = isRelative ? new URL(trimmed, baseOrigin) : new URL(trimmed);
  } catch {
    return null;
  }

  // Only forward incoming upstream tags if explicitly allowed (disabled when stripping tags)
  if (!options.stripIncomingParams && options.preserveQueryParams && options.incomingQueryParams) {
    for (const [k, v] of Object.entries(options.incomingQueryParams)) {
      if (k && v !== undefined && v !== "" && !dest.searchParams.has(k)) {
        dest.searchParams.set(k, v);
      }
    }
  }

  // Append this website's own clean tracking tag(s)
  const slugToken = options.sourceSlug || "home";
  for (const [k, v] of parseCustomTagParams(options.customTagParams)) {
    dest.searchParams.set(k, v.replaceAll("{slug}", slugToken));
  }

  if (isRelative && !options.requestOrigin) {
    return `${dest.pathname}${dest.search}${dest.hash}`;
  }
  return dest.toString();
}

export function buildRedirectDestination(
  targetUrl: string,
  queryParams: Record<string, string>,
  preserveQueryParams: boolean
): string | null {
  return buildCleanRedirectDestination({
    targetUrl,
    incomingQueryParams: queryParams,
    stripIncomingParams: !preserveQueryParams,
    preserveQueryParams,
  });
}

export function isVisitorAllowedWithRules(
  assessment: TrustAssessment,
  rules: { minTrustScore: number; requireRealHuman: boolean }
): boolean {
  if (assessment.trustScore < rules.minTrustScore) return false;
  if (rules.requireRealHuman && assessment.verdict !== "REAL_HUMAN") return false;
  return true;
}

export function isVisitorAllowedToRedirect(
  assessment: TrustAssessment,
  settings: RedirectSettings
): boolean {
  return isVisitorAllowedWithRules(assessment, settings);
}

interface RedirectSettingsRow {
  id: number;
  global_enabled: number;
  main_redirect_enabled: number;
  main_target_url: string;
  min_trust_score: number;
  require_real_human: number;
  preserve_query_params: number;
  root_gate_mode?: string | null;
  bot_fallback_url?: string | null;
  repeat_24h_enabled?: number | null;
  repeat_24h_limit?: number | null;
  repeat_24h_url?: string | null;
  strip_incoming_params?: number | null;
  custom_tag_params?: string | null;
  custom_head_code?: string | null;
  cf_only_mode?: number | null;
  portal_config_json?: string | null;
  updated_at: number;
}

export const DEFAULT_PORTAL_CONFIG: PortalConfig = {
  heading: "StreamHub",
  description: "Discover the latest stories and start watching instantly.",
  destinationUrl: "",
  links: [],
  adCode: "",
  showAgeNotice: true,
};

/** Normalize/sanitize an incoming portal config from the admin API. */
export function normalizePortalConfig(input: unknown): PortalConfig {
  const src = (input ?? {}) as Partial<PortalConfig>;
  const rawLinks = Array.isArray(src.links) ? src.links : [];
  const links: PortalLink[] = rawLinks
    .slice(0, 100)
    .map((l) => ({
      label: String((l as PortalLink)?.label ?? "").trim().slice(0, 80),
      url: String((l as PortalLink)?.url ?? "").trim().slice(0, 2000),
    }))
    // keep only rows that have a destination and a safe URL
    .filter((l) => l.url.length > 0 && isSafeDestination(l.url));
  return {
    heading: String(src.heading ?? "").trim().slice(0, 160) || DEFAULT_PORTAL_CONFIG.heading,
    description: String(src.description ?? "").trim().slice(0, 4000),
    destinationUrl: (() => {
      const value = String(src.destinationUrl ?? links[0]?.url ?? "").trim().slice(0, 2000);
      return value && isSafeDestination(value) ? value : "";
    })(),
    links,
    adCode: String(src.adCode ?? "").trim().slice(0, 32_000),
    showAgeNotice: typeof src.showAgeNotice === "boolean" ? src.showAgeNotice : true,
  };
}

export function parsePortalConfig(raw: string | null | undefined): PortalConfig {
  if (!raw || !raw.trim()) return { ...DEFAULT_PORTAL_CONFIG, links: DEFAULT_PORTAL_CONFIG.links.map((l) => ({ ...l })) };
  try {
    const parsed = JSON.parse(raw) as Partial<PortalConfig>;
    const links = Array.isArray(parsed.links)
      ? parsed.links
          .filter((l): l is PortalLink => Boolean(l) && typeof l === "object")
          .map((l) => ({ label: String((l as PortalLink).label ?? ""), url: String((l as PortalLink).url ?? "") }))
      : DEFAULT_PORTAL_CONFIG.links.map((l) => ({ ...l }));
    return {
      heading: typeof parsed.heading === "string" ? parsed.heading : DEFAULT_PORTAL_CONFIG.heading,
      description:
        typeof parsed.description === "string" ? parsed.description : DEFAULT_PORTAL_CONFIG.description,
      destinationUrl:
        typeof parsed.destinationUrl === "string" && isSafeDestination(parsed.destinationUrl)
          ? parsed.destinationUrl
          : links.find((l) => l.url && isSafeDestination(l.url))?.url ?? "",
      links,
      adCode: typeof parsed.adCode === "string" ? parsed.adCode : "",
      showAgeNotice: typeof parsed.showAgeNotice === "boolean" ? parsed.showAgeNotice : true,
    };
  } catch {
    return { ...DEFAULT_PORTAL_CONFIG, links: DEFAULT_PORTAL_CONFIG.links.map((l) => ({ ...l })) };
  }
}

// Short TTL: middleware and API routes are separate module instances, so an admin change
// (enable/disable, edit) in the API process may not invalidate the middleware's copy.
// A small TTL keeps the gate/redirect in sync within a few seconds without hammering D1.
const REDIRECT_CONFIG_CACHE_TTL_MS = 5_000;
let cachedSettings: { expiresAt: number; value: RedirectSettings } | null = null;
const cachedLinksBySlug = new Map<string, { expiresAt: number; value: RedirectLink | null }>();

export async function getRedirectSettings(db: D1Database): Promise<RedirectSettings> {
  const now = Date.now();
  if (cachedSettings && cachedSettings.expiresAt > now) {
    return cachedSettings.value;
  }

  const row = await db
    .prepare("SELECT * FROM redirect_settings WHERE id = 1")
    .first<RedirectSettingsRow>();

  if (!row) {
    const fallback: RedirectSettings = {
      globalEnabled: false,
      mainRedirectEnabled: false,
      mainTargetUrl: "",
      minTrustScore: 70,
      requireRealHuman: true,
      preserveQueryParams: false,
      rootGateMode: "params_only",
      botFallbackUrl: "/blog",
      repeat24hEnabled: true,
      repeat24hLimit: 1,
      repeat24hUrl: "/blog",
      stripIncomingParams: true,
      customTagParams: "",
      customHeadCode: "",
      cfOnlyMode: true,
      portalConfig: parsePortalConfig(""),
      updatedAt: 0,
    };
    cachedSettings = { expiresAt: now + REDIRECT_CONFIG_CACHE_TTL_MS, value: fallback };
    return fallback;
  }

  const stripIncoming =
    row.strip_incoming_params !== undefined && row.strip_incoming_params !== null
      ? Boolean(row.strip_incoming_params)
      : true;

  const parsed: RedirectSettings = {
    globalEnabled: Boolean(row.global_enabled),
    mainRedirectEnabled: Boolean(row.main_redirect_enabled),
    mainTargetUrl: row.main_target_url || "",
    minTrustScore: Number(row.min_trust_score ?? 70),
    requireRealHuman: Boolean(row.require_real_human),
    preserveQueryParams: Boolean(row.preserve_query_params),
    rootGateMode: row.root_gate_mode === "always" ? "always" : "params_only",
    botFallbackUrl: row.bot_fallback_url ?? "/blog",
    repeat24hEnabled:
      row.repeat_24h_enabled !== undefined && row.repeat_24h_enabled !== null
        ? Boolean(row.repeat_24h_enabled)
        : true,
    repeat24hLimit: Math.max(1, Math.min(100, Number(row.repeat_24h_limit ?? 1))),
    repeat24hUrl: row.repeat_24h_url ?? "/blog",
    stripIncomingParams: stripIncoming,
    customTagParams: row.custom_tag_params ?? "",
    customHeadCode: row.custom_head_code ?? "",
    cfOnlyMode:
      row.cf_only_mode !== undefined && row.cf_only_mode !== null
        ? Boolean(row.cf_only_mode)
        : true,
    portalConfig: parsePortalConfig(row.portal_config_json),
    updatedAt: Number(row.updated_at ?? 0),
  };
  cachedSettings = { expiresAt: now + REDIRECT_CONFIG_CACHE_TTL_MS, value: parsed };
  return parsed;
}

export async function updateRedirectSettings(
  db: D1Database,
  patch: Partial<RedirectSettings>
): Promise<RedirectSettings> {
  cachedSettings = null;
  const current = await getRedirectSettings(db);
  const nextGlobal =
    typeof patch.globalEnabled === "boolean" ? patch.globalEnabled : current.globalEnabled;
  const nextMainEnabled =
    typeof patch.mainRedirectEnabled === "boolean"
      ? patch.mainRedirectEnabled
      : current.mainRedirectEnabled;

  let nextMainUrl = current.mainTargetUrl;
  if (typeof patch.mainTargetUrl === "string") {
    const trimmed = patch.mainTargetUrl.trim();
    if (trimmed !== "" && !isSafeDestination(trimmed)) {
      throw new Error("Main destination must be a valid https:// URL or relative path (/top-ai)");
    }
    nextMainUrl = trimmed;
  }

  let nextBotFallback = current.botFallbackUrl;
  if (typeof patch.botFallbackUrl === "string") {
    const trimmed = patch.botFallbackUrl.trim();
    if (trimmed !== "" && !isSafeDestination(trimmed)) {
      throw new Error("Bot fallback must be a valid https:// URL or relative path (/blog)");
    }
    nextBotFallback = trimmed;
  }

  let nextRepeatUrl = current.repeat24hUrl;
  if (typeof patch.repeat24hUrl === "string") {
    const trimmed = patch.repeat24hUrl.trim();
    if (trimmed !== "" && !isSafeDestination(trimmed)) {
      throw new Error("24h Repeat URL must be a valid https:// URL or relative path (/blog)");
    }
    nextRepeatUrl = trimmed;
  }

  const nextMinScore =
    typeof patch.minTrustScore === "number" && Number.isFinite(patch.minTrustScore)
      ? Math.max(0, Math.min(100, Math.round(patch.minTrustScore)))
      : current.minTrustScore;

  const nextRequireHuman =
    typeof patch.requireRealHuman === "boolean"
      ? patch.requireRealHuman
      : current.requireRealHuman;

  const nextStripIncoming =
    typeof patch.stripIncomingParams === "boolean"
      ? patch.stripIncomingParams
      : current.stripIncomingParams;

  const nextPreserve =
    typeof patch.preserveQueryParams === "boolean"
      ? patch.preserveQueryParams
      : !nextStripIncoming;

  const nextRootMode: RootGateMode =
    patch.rootGateMode === "always" || patch.rootGateMode === "params_only"
      ? patch.rootGateMode
      : current.rootGateMode;

  const nextRepeatEnabled =
    typeof patch.repeat24hEnabled === "boolean"
      ? patch.repeat24hEnabled
      : current.repeat24hEnabled;

  const nextRepeatLimit =
    typeof patch.repeat24hLimit === "number" && Number.isFinite(patch.repeat24hLimit)
      ? Math.max(1, Math.min(100, Math.round(patch.repeat24hLimit)))
      : current.repeat24hLimit;

  const nextCustomTags =
    typeof patch.customTagParams === "string"
      ? patch.customTagParams.trim().replace(/^\?+/, "")
      : current.customTagParams;

  const nextCustomHeadCode =
    typeof patch.customHeadCode === "string"
      ? patch.customHeadCode.trim().slice(0, 32_000)
      : (current.customHeadCode ?? "");

  const nextCfOnlyMode =
    typeof patch.cfOnlyMode === "boolean" ? patch.cfOnlyMode : current.cfOnlyMode;

  const nextPortalConfig =
    patch.portalConfig !== undefined ? normalizePortalConfig(patch.portalConfig) : current.portalConfig;

  const now = Date.now();
  await db
    .prepare(
      `INSERT INTO redirect_settings (
        id, global_enabled, main_redirect_enabled, main_target_url,
        min_trust_score, require_real_human, preserve_query_params,
        root_gate_mode, bot_fallback_url, repeat_24h_enabled, repeat_24h_limit, repeat_24h_url,
        strip_incoming_params, custom_tag_params, custom_head_code, cf_only_mode,
        portal_config_json, updated_at
      ) VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        global_enabled = excluded.global_enabled,
        main_redirect_enabled = excluded.main_redirect_enabled,
        main_target_url = excluded.main_target_url,
        min_trust_score = excluded.min_trust_score,
        require_real_human = excluded.require_real_human,
        preserve_query_params = excluded.preserve_query_params,
        root_gate_mode = excluded.root_gate_mode,
        bot_fallback_url = excluded.bot_fallback_url,
        repeat_24h_enabled = excluded.repeat_24h_enabled,
        repeat_24h_limit = excluded.repeat_24h_limit,
        repeat_24h_url = excluded.repeat_24h_url,
        strip_incoming_params = excluded.strip_incoming_params,
        custom_tag_params = excluded.custom_tag_params,
        custom_head_code = excluded.custom_head_code,
        cf_only_mode = excluded.cf_only_mode,
        portal_config_json = excluded.portal_config_json,
        updated_at = excluded.updated_at`
    )
    .bind(
      nextGlobal ? 1 : 0,
      nextMainEnabled ? 1 : 0,
      nextMainUrl,
      nextMinScore,
      nextRequireHuman ? 1 : 0,
      nextPreserve ? 1 : 0,
      nextRootMode,
      nextBotFallback,
      nextRepeatEnabled ? 1 : 0,
      nextRepeatLimit,
      nextRepeatUrl,
      nextStripIncoming ? 1 : 0,
      nextCustomTags,
      nextCustomHeadCode,
      nextCfOnlyMode ? 1 : 0,
      JSON.stringify(nextPortalConfig),
      now
    )
    .run();

  return {
    globalEnabled: nextGlobal,
    mainRedirectEnabled: nextMainEnabled,
    mainTargetUrl: nextMainUrl,
    minTrustScore: nextMinScore,
    requireRealHuman: nextRequireHuman,
    preserveQueryParams: nextPreserve,
    rootGateMode: nextRootMode,
    botFallbackUrl: nextBotFallback,
    repeat24hEnabled: nextRepeatEnabled,
    repeat24hLimit: nextRepeatLimit,
    repeat24hUrl: nextRepeatUrl,
    stripIncomingParams: nextStripIncoming,
    customTagParams: nextCustomTags,
    customHeadCode: nextCustomHeadCode,
    cfOnlyMode: nextCfOnlyMode,
    portalConfig: nextPortalConfig,
    updatedAt: now,
  };
}

function normalizeLinkRow(row: Partial<RedirectLink> & { id: string; slug: string }): RedirectLink {
  return {
    id: row.id,
    slug: row.slug,
    label: row.label ?? null,
    target_url: row.target_url ?? "",
    target_url_us: row.target_url_us ?? "",
    target_url_uk: row.target_url_uk ?? "",
    target_url_ca: row.target_url_ca ?? "",
    target_url_au: row.target_url_au ?? "",
    blog_post_slug: row.blog_post_slug || "top-ai",
    funnel_mode:
      row.funnel_mode === "direct_clean" || row.funnel_mode === "ad1_lander"
        ? row.funnel_mode
        : "blog_prelander",
    bot_fallback_url: row.bot_fallback_url ?? "/blog",
    repeat_24h_enabled:
      row.repeat_24h_enabled !== undefined && row.repeat_24h_enabled !== null
        ? Number(row.repeat_24h_enabled)
        : 1,
    repeat_24h_limit: Math.max(1, Math.min(100, Number(row.repeat_24h_limit ?? 1))),
    repeat_24h_url: row.repeat_24h_url ?? "/blog",
    min_trust_score: Number(row.min_trust_score ?? 70),
    require_real_human:
      row.require_real_human !== undefined && row.require_real_human !== null
        ? Number(row.require_real_human)
        : 1,
    strip_incoming_params:
      row.strip_incoming_params !== undefined && row.strip_incoming_params !== null
        ? Number(row.strip_incoming_params)
        : 1,
    custom_tag_params: row.custom_tag_params ?? "",
    redirect_enabled:
      row.redirect_enabled !== undefined && row.redirect_enabled !== null
        ? Number(row.redirect_enabled)
        : 1,
    is_active: Number(row.is_active ?? 1),
    total_hits: Number(row.total_hits ?? 0),
    human_redirects: Number(row.human_redirects ?? 0),
    blocked_hits: Number(row.blocked_hits ?? 0),
    created_at: Number(row.created_at ?? 0),
    updated_at: Number(row.updated_at ?? 0),
  };
}

export async function listRedirectLinks(db: D1Database): Promise<RedirectLink[]> {
  const res = await db
    .prepare("SELECT * FROM redirect_links ORDER BY created_at DESC")
    .all<RedirectLink>();
  return (res.results ?? []).map((r) => normalizeLinkRow(r));
}

export async function getRedirectLinkBySlug(
  db: D1Database,
  slug: string
): Promise<RedirectLink | null> {
  const clean = sanitizeSlug(slug);
  if (!clean) return null;
  const now = Date.now();
  const cached = cachedLinksBySlug.get(clean);
  if (cached && cached.expiresAt > now) {
    return cached.value;
  }
  const row = await db
    .prepare("SELECT * FROM redirect_links WHERE slug = ?")
    .bind(clean)
    .first<RedirectLink>();
  const normalized = row ? normalizeLinkRow(row) : null;
  // Only cache POSITIVE lookups. Middleware runs in a separate module instance and cannot
  // see the API route's cache invalidation, so negative-caching a missing link here would
  // make a freshly created link 404 on the gate (and "gate_disabled" in collect) for up to
  // the TTL. A miss is cheap (one indexed query), so always re-check misses.
  if (normalized) {
    if (cachedLinksBySlug.size >= 100) cachedLinksBySlug.clear();
    cachedLinksBySlug.set(clean, {
      expiresAt: now + REDIRECT_CONFIG_CACHE_TTL_MS,
      value: normalized,
    });
  }
  return normalized;
}

export interface CreateRedirectLinkInput {
  label?: string;
  targetUrl?: string;
  targetUrlUs?: string;
  targetUrlUk?: string;
  targetUrlCa?: string;
  targetUrlAu?: string;
  customSlug?: string;
  blogPostSlug?: string;
  funnelMode?: LinkFunnelMode;
  botFallbackUrl?: string;
  repeat24hEnabled?: boolean;
  repeat24hLimit?: number;
  repeat24hUrl?: string;
  minTrustScore?: number;
  requireRealHuman?: boolean;
  stripIncomingParams?: boolean;
  customTagParams?: string;
  redirectEnabled?: boolean;
}

export async function createRedirectLink(
  db: D1Database,
  input: CreateRedirectLinkInput
): Promise<RedirectLink> {
  cachedLinksBySlug.clear();
  const funnelMode: LinkFunnelMode =
    input.funnelMode === "blog_prelander"
      ? "blog_prelander"
      : input.funnelMode === "ad1_lander"
        ? "ad1_lander"
        : "direct_clean";
  const blogPostSlug = sanitizeSlug(input.blogPostSlug || "top-ai") || "top-ai";
  const target = (input.targetUrl ?? "").trim();
  const targetUrlUs = (input.targetUrlUs ?? "").trim();
  const targetUrlUk = (input.targetUrlUk ?? "").trim();
  const targetUrlCa = (input.targetUrlCa ?? "").trim();
  const targetUrlAu = (input.targetUrlAu ?? "").trim();

  if (funnelMode === "direct_clean" || funnelMode === "ad1_lander") {
    if (!isSafeDestination(target)) {
      throw new Error("Target URL must start with http://, https://, or /path");
    }
  } else if (target && !isSafeDestination(target)) {
    throw new Error("Target URL must start with http://, https://, or /path");
  }

  for (const [labelGeo, urlGeo] of [
    ["US Target URL", targetUrlUs],
    ["UK Target URL", targetUrlUk],
    ["CA Target URL", targetUrlCa],
    ["AU Target URL", targetUrlAu],
  ] as const) {
    if (urlGeo && !isSafeDestination(urlGeo)) {
      throw new Error(`${labelGeo} must start with http://, https://, or /path`);
    }
  }

  const botFallbackUrl = (input.botFallbackUrl ?? "/blog").trim();
  if (botFallbackUrl && !isSafeDestination(botFallbackUrl)) {
    throw new Error("Bot fallback URL must start with http://, https://, or /path");
  }

  const repeat24hUrl = (input.repeat24hUrl ?? "/blog").trim();
  if (repeat24hUrl && !isSafeDestination(repeat24hUrl)) {
    throw new Error("24h Repeat URL must start with http://, https://, or /path");
  }

  let slug = input.customSlug ? sanitizeSlug(input.customSlug) : "";
  if (input.customSlug && !slug) {
    throw new Error("Custom short slug must contain letters or numbers");
  }

  if (slug) {
    const exists = await getRedirectLinkBySlug(db, slug);
    if (exists) {
      throw new Error(`Short link "/r/${slug}" already exists`);
    }
  } else {
    for (let attempt = 0; attempt < 5; attempt++) {
      const candidate = generateShortSlug(6);
      const exists = await getRedirectLinkBySlug(db, candidate);
      if (!exists) {
        slug = candidate;
        break;
      }
    }
    if (!slug) slug = generateShortSlug(8);
  }

  const now = Date.now();
  const id = crypto.randomUUID();
  const label = (input.label ?? "").trim() || null;
  const repeat24hEnabled = input.repeat24hEnabled !== false ? 1 : 0;
  const repeat24hLimit =
    typeof input.repeat24hLimit === "number" && Number.isFinite(input.repeat24hLimit)
      ? Math.max(1, Math.min(100, Math.round(input.repeat24hLimit)))
      : 1;
  const minTrustScore =
    typeof input.minTrustScore === "number" && Number.isFinite(input.minTrustScore)
      ? Math.max(0, Math.min(100, Math.round(input.minTrustScore)))
      : 70;
  const requireRealHuman = input.requireRealHuman !== false ? 1 : 0;
  const stripIncomingParams = input.stripIncomingParams !== false ? 1 : 0;
  const customTagParams = (input.customTagParams ?? "").trim().replace(/^\?+/, "");
  const redirectEnabled = input.redirectEnabled !== false ? 1 : 0;
  const storedTarget = target || `/${blogPostSlug}`;

  await db
    .prepare(
      `INSERT INTO redirect_links (
        id, slug, label, target_url,
        target_url_us, target_url_uk, target_url_ca, target_url_au,
        blog_post_slug, funnel_mode, bot_fallback_url,
        repeat_24h_enabled, repeat_24h_limit, repeat_24h_url, min_trust_score, require_real_human,
        strip_incoming_params, custom_tag_params, redirect_enabled,
        is_active, total_hits, human_redirects, blocked_hits, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 0, 0, 0, ?, ?)`
    )
    .bind(
      id,
      slug,
      label,
      storedTarget,
      targetUrlUs,
      targetUrlUk,
      targetUrlCa,
      targetUrlAu,
      blogPostSlug,
      funnelMode,
      botFallbackUrl,
      repeat24hEnabled,
      repeat24hLimit,
      repeat24hUrl,
      minTrustScore,
      requireRealHuman,
      stripIncomingParams,
      customTagParams,
      redirectEnabled,
      now,
      now
    )
    .run();

  return normalizeLinkRow({
    id,
    slug,
    label,
    target_url: storedTarget,
    target_url_us: targetUrlUs,
    target_url_uk: targetUrlUk,
    target_url_ca: targetUrlCa,
    target_url_au: targetUrlAu,
    blog_post_slug: blogPostSlug,
    funnel_mode: funnelMode,
    bot_fallback_url: botFallbackUrl,
    repeat_24h_enabled: repeat24hEnabled,
    repeat_24h_limit: repeat24hLimit,
    repeat_24h_url: repeat24hUrl,
    min_trust_score: minTrustScore,
    require_real_human: requireRealHuman,
    strip_incoming_params: stripIncomingParams,
    custom_tag_params: customTagParams,
    redirect_enabled: redirectEnabled,
    is_active: 1,
    total_hits: 0,
    human_redirects: 0,
    blocked_hits: 0,
    created_at: now,
    updated_at: now,
  });
}

export interface UpdateRedirectLinkPatch {
  label?: string;
  targetUrl?: string;
  targetUrlUs?: string;
  targetUrlUk?: string;
  targetUrlCa?: string;
  targetUrlAu?: string;
  isActive?: boolean;
  slug?: string;
  blogPostSlug?: string;
  funnelMode?: LinkFunnelMode;
  botFallbackUrl?: string;
  repeat24hEnabled?: boolean;
  repeat24hLimit?: number;
  repeat24hUrl?: string;
  minTrustScore?: number;
  requireRealHuman?: boolean;
  stripIncomingParams?: boolean;
  customTagParams?: string;
  redirectEnabled?: boolean;
}

export async function updateRedirectLink(
  db: D1Database,
  id: string,
  patch: UpdateRedirectLinkPatch
): Promise<RedirectLink | null> {
  cachedLinksBySlug.clear();
  const row = await db
    .prepare("SELECT * FROM redirect_links WHERE id = ?")
    .bind(id)
    .first<RedirectLink>();
  if (!row) return null;
  const existing = normalizeLinkRow(row);

  let nextSlug = existing.slug;
  if (typeof patch.slug === "string" && patch.slug.trim()) {
    const clean = sanitizeSlug(patch.slug);
    if (!clean) throw new Error("Invalid short slug");
    if (clean !== existing.slug) {
      const collision = await getRedirectLinkBySlug(db, clean);
      if (collision) throw new Error(`Short link "/r/${clean}" already exists`);
      nextSlug = clean;
    }
  }

  let nextTarget = existing.target_url;
  if (typeof patch.targetUrl === "string") {
    const t = patch.targetUrl.trim();
    if (t && !isSafeDestination(t)) {
      throw new Error("Target URL must start with http://, https://, or /path");
    }
    if (t) nextTarget = t;
  }

  const resolveOptionalGeoPatch = (val: string | undefined, fallback: string, labelGeo: string) => {
    if (typeof val !== "string") return fallback;
    const t = val.trim();
    if (t && !isSafeDestination(t)) {
      throw new Error(`${labelGeo} must start with http://, https://, or /path`);
    }
    return t;
  };
  const nextTargetUs = resolveOptionalGeoPatch(patch.targetUrlUs, existing.target_url_us, "US Target URL");
  const nextTargetUk = resolveOptionalGeoPatch(patch.targetUrlUk, existing.target_url_uk, "UK Target URL");
  const nextTargetCa = resolveOptionalGeoPatch(patch.targetUrlCa, existing.target_url_ca, "CA Target URL");
  const nextTargetAu = resolveOptionalGeoPatch(patch.targetUrlAu, existing.target_url_au, "AU Target URL");

  let nextBotFallback = existing.bot_fallback_url;
  if (typeof patch.botFallbackUrl === "string") {
    const t = patch.botFallbackUrl.trim();
    if (t && !isSafeDestination(t)) {
      throw new Error("Bot fallback URL must start with http://, https://, or /path");
    }
    nextBotFallback = t;
  }

  let nextRepeatUrl = existing.repeat_24h_url;
  if (typeof patch.repeat24hUrl === "string") {
    const t = patch.repeat24hUrl.trim();
    if (t && !isSafeDestination(t)) {
      throw new Error("24h Repeat URL must start with http://, https://, or /path");
    }
    nextRepeatUrl = t;
  }

  const nextBlogPostSlug =
    typeof patch.blogPostSlug === "string" && patch.blogPostSlug.trim()
      ? sanitizeSlug(patch.blogPostSlug) || existing.blog_post_slug
      : existing.blog_post_slug;
  const nextFunnelMode: LinkFunnelMode =
    patch.funnelMode === "direct_clean" ||
    patch.funnelMode === "blog_prelander" ||
    patch.funnelMode === "ad1_lander"
      ? patch.funnelMode
      : existing.funnel_mode;
  const nextLabel =
    patch.label !== undefined ? (patch.label.trim() || null) : existing.label;
  const nextActive =
    typeof patch.isActive === "boolean" ? (patch.isActive ? 1 : 0) : existing.is_active;
  const nextRedirectEnabled =
    typeof patch.redirectEnabled === "boolean"
      ? patch.redirectEnabled
        ? 1
        : 0
      : existing.redirect_enabled;
  const nextRepeat24hEnabled =
    typeof patch.repeat24hEnabled === "boolean"
      ? patch.repeat24hEnabled
        ? 1
        : 0
      : existing.repeat_24h_enabled;
  const nextRepeat24hLimit =
    typeof patch.repeat24hLimit === "number" && Number.isFinite(patch.repeat24hLimit)
      ? Math.max(1, Math.min(100, Math.round(patch.repeat24hLimit)))
      : existing.repeat_24h_limit;
  const nextMinScore =
    typeof patch.minTrustScore === "number" && Number.isFinite(patch.minTrustScore)
      ? Math.max(0, Math.min(100, Math.round(patch.minTrustScore)))
      : existing.min_trust_score;
  const nextRequireHuman =
    typeof patch.requireRealHuman === "boolean"
      ? patch.requireRealHuman
        ? 1
        : 0
      : existing.require_real_human;
  const nextStripIncoming =
    typeof patch.stripIncomingParams === "boolean"
      ? patch.stripIncomingParams
        ? 1
        : 0
      : existing.strip_incoming_params;
  const nextCustomTags =
    typeof patch.customTagParams === "string"
      ? patch.customTagParams.trim().replace(/^\?+/, "")
      : existing.custom_tag_params;
  const now = Date.now();

  await db
    .prepare(
      `UPDATE redirect_links SET
        slug = ?, label = ?, target_url = ?,
        target_url_us = ?, target_url_uk = ?, target_url_ca = ?, target_url_au = ?,
        blog_post_slug = ?, funnel_mode = ?, bot_fallback_url = ?,
        repeat_24h_enabled = ?, repeat_24h_limit = ?, repeat_24h_url = ?,
        min_trust_score = ?, require_real_human = ?,
        strip_incoming_params = ?, custom_tag_params = ?,
        redirect_enabled = ?, is_active = ?, updated_at = ?
       WHERE id = ?`
    )
    .bind(
      nextSlug,
      nextLabel,
      nextTarget,
      nextTargetUs,
      nextTargetUk,
      nextTargetCa,
      nextTargetAu,
      nextBlogPostSlug,
      nextFunnelMode,
      nextBotFallback,
      nextRepeat24hEnabled,
      nextRepeat24hLimit,
      nextRepeatUrl,
      nextMinScore,
      nextRequireHuman,
      nextStripIncoming,
      nextCustomTags,
      nextRedirectEnabled,
      nextActive,
      now,
      id
    )
    .run();

  return normalizeLinkRow({
    ...existing,
    slug: nextSlug,
    label: nextLabel,
    target_url: nextTarget,
    target_url_us: nextTargetUs,
    target_url_uk: nextTargetUk,
    target_url_ca: nextTargetCa,
    target_url_au: nextTargetAu,
    blog_post_slug: nextBlogPostSlug,
    funnel_mode: nextFunnelMode,
    bot_fallback_url: nextBotFallback,
    repeat_24h_enabled: nextRepeat24hEnabled,
    repeat_24h_limit: nextRepeat24hLimit,
    repeat_24h_url: nextRepeatUrl,
    min_trust_score: nextMinScore,
    require_real_human: nextRequireHuman,
    strip_incoming_params: nextStripIncoming,
    custom_tag_params: nextCustomTags,
    redirect_enabled: nextRedirectEnabled,
    is_active: nextActive,
    updated_at: now,
  });
}

export async function getRedirectLinkStats(
  db: D1Database,
  rawSlug: string,
  selfHost?: string | null
): Promise<RedirectLinkDetailStats> {
  const slug = sanitizeSlug(rawSlug);
  const selfRef = buildSelfReferrerCondition(selfHost);
  const [summaryRow, websiteRes, referrerRes, routeRes, countryRes, recentRes] = await Promise.all([
    db
      .prepare(
        `SELECT
          COUNT(*) AS total_hits,
          SUM(CASE WHEN verdict = 'REAL_HUMAN' THEN 1 ELSE 0 END) AS real_human,
          SUM(CASE WHEN verdict != 'REAL_HUMAN' THEN 1 ELSE 0 END) AS bots_or_dc,
          SUM(CASE WHEN route_decision IN ('repeat_24h_rule', 'repeat_24h_stay') THEN 1 ELSE 0 END) AS repeat_24h,
          SUM(CASE WHEN route_decision IN ('shortlink_human', 'human_primary') THEN 1 ELSE 0 END) AS human_redirected,
          SUM(CASE WHEN route_decision = 'bot_fallback_rule' THEN 1 ELSE 0 END) AS bot_fallback_redirected,
          SUM(CASE WHEN route_decision IN ('passive_blog', 'shortlink_disabled_blog') THEN 1 ELSE 0 END) AS blog_passive,
          ROUND(AVG(trust_score), 1) AS avg_score,
          COUNT(DISTINCT ip_address) AS unique_ips,
          COUNT(DISTINCT fingerprint_hash) AS unique_devices,
          SUM(CASE WHEN route_decision IN ('shortlink_human', 'human_primary') AND visibility_state = 'visible' AND redirect_status IN ('navigated', 'clicked_fallback') THEN 1 ELSE 0 END) AS visible_navigated,
          SUM(CASE WHEN route_decision IN ('shortlink_human', 'human_primary') AND visibility_state = 'hidden' AND redirect_status IN ('navigated', 'clicked_fallback') THEN 1 ELSE 0 END) AS hidden_navigated,
          SUM(CASE WHEN route_decision IN ('shortlink_human', 'human_primary') AND COALESCE(redirect_status, 'sent') = 'sent' THEN 1 ELSE 0 END) AS sent_unconfirmed,
          SUM(CASE WHEN route_decision IN ('shortlink_human', 'human_primary') AND redirect_status IN ('closed_before_visible', 'blocked_or_stalled', 'waiting_visible') THEN 1 ELSE 0 END) AS closed_or_stalled,
          ROUND(AVG(CASE WHEN route_decision IN ('shortlink_human', 'human_primary') AND redirect_status IN ('navigated', 'clicked_fallback') AND redirect_confirmed_at > created_at THEN (redirect_confirmed_at - created_at) END), 0) AS avg_redirect_ms
         FROM visits
         WHERE redirect_slug = ?`
      )
      .bind(slug)
      .first<Record<string, number | null>>(),
    db
      .prepare(
        `SELECT
          COALESCE(NULLIF(popads_website_id, ''), '(none)') AS website_id,
          COUNT(*) AS total,
          SUM(CASE WHEN verdict = 'REAL_HUMAN' THEN 1 ELSE 0 END) AS real_human,
          SUM(CASE WHEN verdict != 'REAL_HUMAN' THEN 1 ELSE 0 END) AS bots_or_dc,
          ROUND(AVG(trust_score), 1) AS avg_score
         FROM visits
         WHERE redirect_slug = ?
         GROUP BY website_id
         ORDER BY total DESC
         LIMIT 20`
      )
      .bind(slug)
      .all<{
        website_id: string;
        total: number;
        real_human: number;
        bots_or_dc: number;
        avg_score: number;
      }>(),
    db
      .prepare(
        `SELECT
          CASE
            WHEN ${selfRef.fragment}
            THEN '(direct / no referrer)'
            ELSE referrer
          END AS referrer,
          COUNT(*) AS total,
          SUM(CASE WHEN verdict = 'REAL_HUMAN' THEN 1 ELSE 0 END) AS real_human,
          SUM(CASE WHEN verdict != 'REAL_HUMAN' THEN 1 ELSE 0 END) AS bots_or_dc,
          ROUND(AVG(trust_score), 1) AS avg_score
         FROM visits
         WHERE redirect_slug = ?
         GROUP BY 1
         ORDER BY total DESC
         LIMIT 25`
      )
      .bind(...selfRef.binds, slug)
      .all<{
        referrer: string;
        total: number;
        real_human: number;
        bots_or_dc: number;
        avg_score: number;
      }>(),
    db
      .prepare(
        `SELECT COALESCE(route_decision, 'unknown') AS decision, COUNT(*) AS count
         FROM visits
         WHERE redirect_slug = ?
         GROUP BY decision
         ORDER BY count DESC`
      )
      .bind(slug)
      .all<{ decision: string; count: number }>(),
    db
      .prepare(
        `SELECT COALESCE(cf_country, '??') AS country, COUNT(*) AS total, ROUND(AVG(trust_score), 1) AS avg_score
         FROM visits
         WHERE redirect_slug = ?
         GROUP BY country
         ORDER BY total DESC
         LIMIT 15`
      )
      .bind(slug)
      .all<{ country: string; total: number; avg_score: number }>(),
    db
      .prepare(
        `SELECT
          id, created_at, ip_address, cf_country, ip_type, trust_score, verdict,
          route_decision, redirect_status, redirected_to, popads_website_id, popads_bid, popads_quality,
          utm_source, query_params_json
         FROM visits
         WHERE redirect_slug = ?
         ORDER BY created_at DESC
         LIMIT 150`
      )
      .bind(slug)
      .all<{
        id: string;
        created_at: number;
        ip_address: string;
        cf_country: string | null;
        ip_type: string;
        trust_score: number;
        verdict: string;
        route_decision: string | null;
        redirect_status: string | null;
        redirected_to: string | null;
        popads_website_id: string | null;
        popads_bid: string | null;
        popads_quality: string | null;
        utm_source: string | null;
        query_params_json: string | null;
      }>(),
  ]);

  const recentAll = recentRes.results ?? [];
  const paramCounts = new Map<string, { param_key: string; param_value: string; hits: number }>();
  for (const hit of recentAll) {
    if (!hit.query_params_json) continue;
    try {
      const parsed = JSON.parse(hit.query_params_json) as Record<string, unknown>;
      for (const [k, rawVal] of Object.entries(parsed)) {
        const val = String(rawVal ?? "").trim();
        if (!k || val === "") continue;
        const composite = `${k}=${val}`;
        const existing = paramCounts.get(composite);
        if (existing) existing.hits++;
        else paramCounts.set(composite, { param_key: k, param_value: val, hits: 1 });
      }
    } catch {
      // Ignore malformed JSON rows
    }
  }

  const parameterBreakdown = [...paramCounts.values()]
    .sort((a, b) => b.hits - a.hits)
    .slice(0, 40);

  return {
    slug,
    summary: {
      totalHits: Number(summaryRow?.total_hits ?? 0),
      realHuman: Number(summaryRow?.real_human ?? 0),
      botsOrDc: Number(summaryRow?.bots_or_dc ?? 0),
      repeat24h: Number(summaryRow?.repeat_24h ?? 0),
      humanRedirected: Number(summaryRow?.human_redirected ?? 0),
      botFallbackRedirected: Number(summaryRow?.bot_fallback_redirected ?? 0),
      blogPassiveHits: Number(summaryRow?.blog_passive ?? 0),
      avgTrustScore: Number(summaryRow?.avg_score ?? 0),
      uniqueIps: Number(summaryRow?.unique_ips ?? 0),
      uniqueDevices: Number(summaryRow?.unique_devices ?? 0),
      visibleNavigated: Number(summaryRow?.visible_navigated ?? 0),
      hiddenNavigated: Number(summaryRow?.hidden_navigated ?? 0),
      sentUnconfirmed: Number(summaryRow?.sent_unconfirmed ?? 0),
      closedOrStalled: Number(summaryRow?.closed_or_stalled ?? 0),
      avgRedirectMs: Number(summaryRow?.avg_redirect_ms ?? 0),
    },
    websiteBreakdown: websiteRes.results ?? [],
    referrerBreakdown: referrerRes.results ?? [],
    parameterBreakdown,
    routeDecisions: routeRes.results ?? [],
    countries: countryRes.results ?? [],
    recentHits: recentAll.slice(0, 30),
  };
}

export async function deleteRedirectLink(db: D1Database, id: string): Promise<void> {
  cachedLinksBySlug.clear();
  await db.prepare("DELETE FROM redirect_links WHERE id = ?").bind(id).run();
}

export async function recordRedirectLinkHit(
  db: D1Database,
  slug: string,
  redirected: boolean
): Promise<void> {
  await db
    .prepare(
      `UPDATE redirect_links
       SET total_hits = total_hits + 1,
           human_redirects = human_redirects + ?,
           blocked_hits = blocked_hits + ?,
           updated_at = ?
       WHERE slug = ?`
    )
    .bind(redirected ? 1 : 0, redirected ? 0 : 1, Date.now(), slug)
    .run();
}
