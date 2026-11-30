import type { TimezoneAnalysis } from "./types";

const TZ_ALIASES: Record<string, string> = {
  "asia/calcutta": "Asia/Kolkata",
  "asia/dacca": "Asia/Dhaka",
  "asia/katmandu": "Asia/Kathmandu",
  "asia/rangoon": "Asia/Yangon",
  "asia/saigon": "Asia/Ho_Chi_Minh",
  "asia/chongqing": "Asia/Shanghai",
  "asia/chungking": "Asia/Shanghai",
  "asia/harbin": "Asia/Shanghai",
  "asia/macao": "Asia/Macau",
  "asia/thimbu": "Asia/Thimphu",
  "asia/ujung_pandang": "Asia/Makassar",
  "asia/ashkhabad": "Asia/Ashgabat",
  "europe/kiev": "Europe/Kyiv",
  "europe/uzhgorod": "Europe/Kyiv",
  "europe/zaporozhye": "Europe/Kyiv",
  "america/buenos_aires": "America/Argentina/Buenos_Aires",
  "america/catamarca": "America/Argentina/Catamarca",
  "america/cordoba": "America/Argentina/Cordoba",
  "america/jujuy": "America/Argentina/Jujuy",
  "america/mendoza": "America/Argentina/Mendoza",
  "america/indianapolis": "America/Indiana/Indianapolis",
  "america/louisville": "America/Kentucky/Louisville",
  "us/eastern": "America/New_York",
  "us/central": "America/Chicago",
  "us/mountain": "America/Denver",
  "us/pacific": "America/Los_Angeles",
  "us/alaska": "America/Anchorage",
  "us/hawaii": "Pacific/Honolulu",
  "pacific/samoa": "Pacific/Pago_Pago",
  "africa/asmera": "Africa/Asmara",
  "atlantic/faeroe": "Atlantic/Faroe",
  "australia/act": "Australia/Sydney",
  "australia/canberra": "Australia/Sydney",
  "australia/nsw": "Australia/Sydney",
  "australia/victoria": "Australia/Melbourne",
  "australia/queensland": "Australia/Brisbane",
  "australia/tasmania": "Australia/Hobart",
  "australia/south": "Australia/Adelaide",
  "australia/west": "Australia/Perth",
  "etc/utc": "UTC",
  "etc/gmt": "UTC",
  "gmt": "UTC",
  "utc": "UTC",
};

export function normalizeTimezoneName(tz: string | null | undefined): string | null {
  if (!tz || typeof tz !== "string") return null;
  const trimmed = tz.trim();
  if (!trimmed) return null;
  const alias = TZ_ALIASES[trimmed.toLowerCase()];
  return alias ?? trimmed;
}

/**
 * Returns UTC offset in minutes (e.g., Asia/Dhaka => +360, America/New_York => -300/-240).
 */
export function getIanaUtcOffsetMinutes(tz: string | null | undefined, now = new Date()): number | null {
  const normalized = normalizeTimezoneName(tz);
  if (!normalized) return null;

  try {
    const formatter = new Intl.DateTimeFormat("en-CA", {
      timeZone: normalized,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false,
    });

    const parts = formatter.formatToParts(now);
    const map: Record<string, number> = {};
    for (const part of parts) {
      if (part.type !== "literal") {
        map[part.type] = Number(part.value);
      }
    }
    const hour = map.hour === 24 ? 0 : map.hour;
    const tzUtcMs = Date.UTC(map.year, map.month - 1, map.day, hour, map.minute, map.second);
    const utcNowMs = Date.UTC(
      now.getUTCFullYear(),
      now.getUTCMonth(),
      now.getUTCDate(),
      now.getUTCHours(),
      now.getUTCMinutes(),
      now.getUTCSeconds()
    );
    return Math.round((tzUtcMs - utcNowMs) / 60000);
  } catch {
    return null;
  }
}

export function formatUtcOffset(offsetMinutes: number | null): string {
  if (offsetMinutes === null || Number.isNaN(offsetMinutes)) return "Unknown";
  const sign = offsetMinutes >= 0 ? "+" : "-";
  const abs = Math.abs(offsetMinutes);
  const h = Math.floor(abs / 60);
  const m = abs % 60;
  return m === 0 ? `UTC${sign}${h}` : `UTC${sign}${h}:${String(m).padStart(2, "0")}`;
}

export function analyzeTimezoneConsistency(
  browserTimezone: string | null | undefined,
  browserTzOffsetMinutes: number | null | undefined, // Date.getTimezoneOffset() (+300 for UTC-5, -360 for UTC+6)
  ipTimezone: string | null | undefined
): TimezoneAnalysis {
  const normBrowser = normalizeTimezoneName(browserTimezone);
  const normIp = normalizeTimezoneName(ipTimezone);

  const now = new Date();
  const browserCalcOffset = getIanaUtcOffsetMinutes(normBrowser, now);
  const ipCalcOffset = getIanaUtcOffsetMinutes(normIp, now);

  // Date.getTimezoneOffset() is inverted relative to UTC+X
  const browserReportedUtcOffset =
    typeof browserTzOffsetMinutes === "number" && Number.isFinite(browserTzOffsetMinutes)
      ? -browserTzOffsetMinutes
      : null;

  const ianaOffsetValid =
    browserCalcOffset !== null && browserReportedUtcOffset !== null
      ? Math.abs(browserCalcOffset - browserReportedUtcOffset) <= 1
      : null;

  if (!normBrowser || !normIp) {
    return {
      browserTimezone: normBrowser,
      browserOffsetMinutes: browserReportedUtcOffset ?? browserCalcOffset,
      ipTimezone: normIp,
      ipOffsetMinutes: ipCalcOffset,
      status: "missing",
      diffMinutes: null,
      ianaOffsetValid,
      browserCalculatedOffsetMinutes: browserCalcOffset,
      explanation: !normIp
        ? "IP timezone unavailable (e.g., local loopback IP)."
        : "Browser timezone was not reported.",
    };
  }

  const effectiveBrowserOffset = browserCalcOffset ?? browserReportedUtcOffset;
  const diffMinutes =
    effectiveBrowserOffset !== null && ipCalcOffset !== null
      ? Math.abs(effectiveBrowserOffset - ipCalcOffset)
      : null;

  if (normBrowser.toLowerCase() === normIp.toLowerCase()) {
    return {
      browserTimezone: normBrowser,
      browserOffsetMinutes: effectiveBrowserOffset,
      ipTimezone: normIp,
      ipOffsetMinutes: ipCalcOffset,
      status: "exact_match",
      diffMinutes: 0,
      ianaOffsetValid,
      browserCalculatedOffsetMinutes: browserCalcOffset,
      explanation: `Exact IANA match (${normIp}, ${formatUtcOffset(ipCalcOffset)}).`,
    };
  }

  if (diffMinutes !== null && diffMinutes <= 60) {
    const hoursDiff = (diffMinutes / 60).toFixed(1).replace(/\.0$/, "");
    return {
      browserTimezone: normBrowser,
      browserOffsetMinutes: effectiveBrowserOffset,
      ipTimezone: normIp,
      ipOffsetMinutes: ipCalcOffset,
      status: "offset_match",
      diffMinutes,
      ianaOffsetValid,
      browserCalculatedOffsetMinutes: browserCalcOffset,
      explanation:
        diffMinutes === 0
          ? `Same UTC offset (${formatUtcOffset(ipCalcOffset)}), regional zone differs: IP ${normIp} vs Browser ${normBrowser}.`
          : `Within 1h UTC offset tolerance (${hoursDiff}h apart): IP ${normIp} vs Browser ${normBrowser}.`,
    };
  }

  const hoursDiff = diffMinutes !== null ? (diffMinutes / 60).toFixed(1).replace(/\.0$/, "") : "?";
  return {
    browserTimezone: normBrowser,
    browserOffsetMinutes: effectiveBrowserOffset,
    ipTimezone: normIp,
    ipOffsetMinutes: ipCalcOffset,
    status: "mismatch",
    diffMinutes,
    ianaOffsetValid,
    browserCalculatedOffsetMinutes: browserCalcOffset,
    explanation: `Mismatch: IP is ${normIp} (${formatUtcOffset(ipCalcOffset)}) vs Browser ${normBrowser} (${formatUtcOffset(effectiveBrowserOffset)}) — ${hoursDiff}h apart.`,
  };
}

// Common primary language codes per country for soft locale-geo sanity checks
const COUNTRY_PRIMARY_LANGUAGES: Record<string, string[]> = {
  US: ["en", "es"],
  GB: ["en"],
  CA: ["en", "fr"],
  AU: ["en"],
  NZ: ["en"],
  IE: ["en", "ga"],
  BD: ["bn", "en"],
  IN: ["en", "hi", "bn", "ta", "te", "mr", "gu", "kn", "ml", "pa"],
  PK: ["ur", "en"],
  DE: ["de", "en"],
  FR: ["fr", "en"],
  ES: ["es", "ca", "gl", "eu", "en"],
  IT: ["it", "en"],
  NL: ["nl", "en"],
  BR: ["pt", "en"],
  PT: ["pt", "en"],
  MX: ["es", "en"],
  AR: ["es", "en"],
  JP: ["ja", "en"],
  KR: ["ko", "en"],
  CN: ["zh", "en"],
  TW: ["zh", "en"],
  HK: ["zh", "en"],
  RU: ["ru", "en"],
  UA: ["uk", "ru", "en"],
  TR: ["tr", "en"],
  ID: ["id", "en"],
  PH: ["en", "tl", "fil"],
  VN: ["vi", "en"],
  TH: ["th", "en"],
  MY: ["ms", "en", "zh"],
  SG: ["en", "zh", "ms", "ta"],
  AE: ["ar", "en"],
  SA: ["ar", "en"],
  EG: ["ar", "en"],
  PL: ["pl", "en"],
  RO: ["ro", "en"],
  NG: ["en"],
  ZA: ["en", "af", "zu"],
};

export function checkLanguageCountryMatch(
  browserLanguages: string[] | undefined,
  countryCode: string | null | undefined
): boolean | null {
  if (!browserLanguages || browserLanguages.length === 0 || !countryCode) return null;
  const allowed = COUNTRY_PRIMARY_LANGUAGES[countryCode.toUpperCase()];
  if (!allowed) return null;
  const userLangBases = browserLanguages.map((l) => l.split("-")[0].toLowerCase());
  return userLangBases.some((l) => allowed.includes(l));
}
