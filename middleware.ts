import { NextResponse, type NextRequest } from "next/server";
import { env } from "@/lib/env";
import { buildFastGateHtml } from "@/lib/fast-gate-html";
import { buildLanderHtml } from "@/lib/lander-html";
import { extractCloudflareRequestMeta } from "@/lib/cf-request";
import { prewarmIpIntelligence } from "@/lib/ip-intel";
import {
  getRedirectLinkBySlug,
  getRedirectSettings,
  hasCampaignTrackingParams,
  sanitizeSlug,
} from "@/lib/redirects-db";

export const config = {
  matcher: ["/", "/r/:slug", "/:postSlug/r/:shortSlug", "/lander/:slug"],
};

const LANDER_CACHE_CONTROL = "public, max-age=120, s-maxage=600, stale-while-revalidate=86400";

// Kick off a background IP resolve the moment the gate is served, so the unknown-IP
// lookup overlaps with the browser fingerprint collection and /api/collect gets a cache
// hit. Never awaited — it cannot delay the gate response.
function prewarmForRequest(request: NextRequest, db: D1Database): void {
  try {
    void extractCloudflareRequestMeta(request).then((meta) => {
      prewarmIpIntelligence(meta, db, { ipapiIsKey: process.env.IPAPI_IS_KEY });
    }).catch(() => {});
  } catch {
    // ignore
  }
}

function fastGateResponse(slug?: string, request?: NextRequest): NextResponse {
  if (request) prewarmForRequest(request, (env as unknown as Env).DB);
  return new NextResponse(buildFastGateHtml(slug), {
    status: 200,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Referrer-Policy": "strict-origin-when-cross-origin",
      "Cache-Control": "no-store",
    },
  });
}

function getCache(): Cache | null {
  try {
    if (typeof caches !== "undefined" && "default" in caches) {
      return (caches as unknown as { default: Cache }).default;
    }
  } catch {
    // ignore
  }
  return null;
}

function landerCacheKey(request: NextRequest): string {
  const key = new URL(request.url);
  key.search = "";
  return key.toString();
}

// Serve a cached pre-lander instantly (no D1 round-trip) when available.
async function serveCachedLander(request: NextRequest): Promise<NextResponse | null> {
  const cache = getCache();
  if (!cache) return null;
  try {
    const hit = await cache.match(landerCacheKey(request));
    if (!hit) return null;
    return new NextResponse(hit.body, {
      status: 200,
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Referrer-Policy": "strict-origin-when-cross-origin",
        "Cache-Control": hit.headers.get("Cache-Control") || LANDER_CACHE_CONTROL,
        "X-Lander-Cache": "HIT",
      },
    });
  } catch {
    return null;
  }
}

// Build the static pre-lander, store it in the edge cache, and return it.
async function landerResponse(
  request: NextRequest,
  slug: string,
  fallbackUrl: string
): Promise<NextResponse> {
  const body = buildLanderHtml(slug, fallbackUrl);
  const cache = getCache();
  if (cache) {
    try {
      await cache.put(
        landerCacheKey(request),
        new Response(body, {
          status: 200,
          headers: {
            "Content-Type": "text/html; charset=utf-8",
            "Cache-Control": LANDER_CACHE_CONTROL,
          },
        })
      );
    } catch {
      // Cache write failed; still serve the fresh page.
    }
  }
  return new NextResponse(body, {
    status: 200,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Referrer-Policy": "strict-origin-when-cross-origin",
      "Cache-Control": LANDER_CACHE_CONTROL,
      "X-Lander-Cache": "MISS",
    },
  });
}

export async function middleware(request: NextRequest) {
  if (request.method !== "GET" && request.method !== "HEAD") {
    return NextResponse.next();
  }

  const url = request.nextUrl;
  const pathname = url.pathname;
  const workerEnv = env as unknown as Env;

  const isLanderPath =
    /^\/lander\/[^/]+\/?$/.test(pathname) || /^(?:\/[^/]+)?\/r\/[^/]+\/?$/.test(pathname);

  // Fast path: return a cached pre-lander without any DB access.
  if (isLanderPath) {
    const cached = await serveCachedLander(request);
    if (cached) return cached;
  }

  // Funnel Ad 1 lander: /lander/<slug> (direct hit) and /r/<slug> (ad1_lander)
  const landerMatch = pathname.match(/^\/lander\/([^/]+)\/?$/);
  if (landerMatch) {
    const slug = sanitizeSlug(landerMatch[1] || "");
    if (!slug) return NextResponse.next();

    const [link, settings] = await Promise.all([
      getRedirectLinkBySlug(workerEnv.DB, slug),
      getRedirectSettings(workerEnv.DB),
    ]);

    if (
      !link ||
      link.funnel_mode !== "ad1_lander" ||
      !settings.globalEnabled ||
      link.is_active !== 1 ||
      link.redirect_enabled !== 1
    ) {
      return NextResponse.next();
    }

    return landerResponse(request, link.slug, link.bot_fallback_url || "/blog");
  }

  // Match /r/<slug> or /<postSlug>/r/<shortSlug>
  const rMatch = pathname.match(/^(?:\/[^/]+)?\/r\/([^/]+)\/?$/);
  if (rMatch) {
    const slug = sanitizeSlug(rMatch[1] || "");
    if (!slug) return NextResponse.next();

    const [link, settings] = await Promise.all([
      getRedirectLinkBySlug(workerEnv.DB, slug),
      getRedirectSettings(workerEnv.DB),
    ]);

    if (link && (!settings.globalEnabled || link.is_active !== 1 || link.redirect_enabled !== 1)) {
      return NextResponse.next();
    }

    // Unknown slug: don't serve a gate that can never resolve to a destination
    // (collect treats any slug without a link as canEvaluate=false). Let the page/404 handle it.
    if (!link) {
      return NextResponse.next();
    }

    // Funnel Ad 1: serve a static, cacheable pre-lander instantly (no traffic checks yet).
    // All human/bot checking happens on click inside /api/collect (landerClick).
    if (link.funnel_mode === "ad1_lander") {
      return landerResponse(request, link.slug, link.bot_fallback_url || "/blog");
    }

    return fastGateResponse(slug, request);
  }

  // Root / gate check
  if (pathname === "/") {
    const settings = await getRedirectSettings(workerEnv.DB);
    if (
      settings.globalEnabled &&
      settings.mainRedirectEnabled &&
      (settings.rootGateMode === "always" || hasCampaignTrackingParams(url.searchParams))
    ) {
      return fastGateResponse(undefined, request);
    }
  }

  return NextResponse.next();
}
