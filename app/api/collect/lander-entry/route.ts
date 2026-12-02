import { env } from "@/lib/env";
import { getRequestExecutionContext } from "vinext/shims/request-context";
import { extractCloudflareRequestMeta } from "@/lib/cf-request";
import { resolveHybridIpIntelligence } from "@/lib/ip-intel";
import { getRedirectLinkBySlug, getRedirectSettings, sanitizeSlug } from "@/lib/redirects-db";
import { analyzeTimezoneConsistency, checkLanguageCountryMatch } from "@/lib/timezone-scoring";
import { evaluateTrafficTrust } from "@/lib/scorer";
import { saveLanderEntry } from "@/lib/visits-db";
import type { ClientFingerprintPayload } from "@/lib/types";

// Records a lander view (pre-click) WITH a full client fingerprint, so traffic quality
// (human vs bot) is known before any click. Uses only free Cloudflare IP/country/ASN data
// and the local ASN classifier — NO third-party IP API call (protects the 45 req/min limit).
export async function POST(request: Request) {
  try {
    const raw = await request.text();
    if (!raw || raw.length > 250_000) {
      return Response.json({ ok: false }, { status: 400 });
    }
    const body = JSON.parse(raw) as ClientFingerprintPayload & {
      landerEntry?: unknown;
      entryMs?: unknown;
    };
    if (body.landerEntry !== true) {
      return Response.json({ ok: false }, { status: 400 });
    }

    const slug = typeof body.redirectSlug === "string" ? sanitizeSlug(body.redirectSlug) : "";
    if (!slug) {
      return Response.json({ ok: false }, { status: 400 });
    }

    const workerEnv = env as unknown as Env;
    const ctx = getRequestExecutionContext();
    const cfMeta = await extractCloudflareRequestMeta(request);

    const visitId =
      typeof body.visitId === "string" && /^[a-zA-Z0-9_-]{8,64}$/.test(body.visitId)
        ? body.visitId
        : crypto.randomUUID();

    const task = (async () => {
      // Only record entries for real, active ad1_lander links.
      const [link, settings] = await Promise.all([
        getRedirectLinkBySlug(workerEnv.DB, slug),
        getRedirectSettings(workerEnv.DB),
      ]);
      if (!link || link.funnel_mode !== "ad1_lander" || link.is_active !== 1) return;

      // Hybrid: known ASNs stay local; unknown ASNs get one cached ip-api.com check so the
      // pre-click quality verdict isn't fooled by unlisted hosting/proxy networks.
      const { intel } = await resolveHybridIpIntelligence(cfMeta, workerEnv.DB, { timeoutMs: 400 });
      const tzAnalysis = analyzeTimezoneConsistency(
        body.timezone?.iana,
        body.timezone?.offsetMinutes,
        intel.timezone ?? cfMeta.timezone
      );
      const languageCountryMatch = checkLanguageCountryMatch(
        body.navigator?.languages,
        intel.countryCode ?? cfMeta.country
      );
      const assessment = evaluateTrafficTrust({
        cfMeta,
        ipIntel: intel,
        tzAnalysis,
        languageCountryMatch,
        client: body,
        jsExecuted: true,
      });

      await saveLanderEntry(workerEnv.DB, {
        id: visitId,
        cfMeta,
        ipIntel: intel,
        tzAnalysis,
        languageCountryMatch,
        assessment,
        client: body,
        queryParams: body.queryParams ?? {},
        landingUrl: typeof body.landingUrl === "string" ? body.landingUrl : request.url,
        path: typeof body.path === "string" ? body.path : `/r/${slug}`,
        referrer: typeof body.referrer === "string" ? body.referrer : cfMeta.headers.referer || "",
        redirectSlug: slug,
      });
    })().catch(() => {});

    if (ctx) ctx.waitUntil(task);
    else await task;

    return Response.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return Response.json({ ok: false }, { status: 400 });
  }
}
