import { NextResponse, type NextRequest } from "next/server";
import { env } from "cloudflare:workers";
import { buildFastGateHtml } from "@/lib/fast-gate-html";
import {
  getRedirectLinkBySlug,
  getRedirectSettings,
  hasCampaignTrackingParams,
  sanitizeSlug,
} from "@/lib/redirects-db";

export const config = {
  matcher: ["/", "/r/:slug", "/:postSlug/r/:shortSlug"],
};

function fastGateResponse(slug?: string): NextResponse {
  return new NextResponse(buildFastGateHtml(slug), {
    status: 200,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Referrer-Policy": "strict-origin-when-cross-origin",
      "Cache-Control": "no-store",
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

    return fastGateResponse(slug);
  }

  // Root / gate check
  if (pathname === "/") {
    const settings = await getRedirectSettings(workerEnv.DB);
    if (
      settings.globalEnabled &&
      settings.mainRedirectEnabled &&
      (settings.rootGateMode === "always" || hasCampaignTrackingParams(url.searchParams))
    ) {
      return fastGateResponse(undefined);
    }
  }

  return NextResponse.next();
}
