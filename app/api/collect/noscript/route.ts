import { env } from "cloudflare:workers";
import { getRequestExecutionContext } from "vinext/shims/request-context";
import { extractCloudflareRequestMeta } from "@/lib/cf-request";
import { enrichIpAndCacheInBackground, resolveFastIpIntelligence } from "@/lib/ip-intel";
import { analyzeTimezoneConsistency } from "@/lib/timezone-scoring";
import { evaluateTrafficTrust } from "@/lib/scorer";
import { saveVisitRecord, updateVisitWithRemoteIpIntel } from "@/lib/visits-db";

// 1x1 transparent GIF
const TRANSPARENT_GIF = Uint8Array.from([
  71, 73, 70, 56, 57, 97, 1, 0, 1, 0, 128, 0, 0, 0, 0, 0, 255, 255, 255, 33,
  249, 4, 1, 0, 0, 0, 0, 44, 0, 0, 0, 0, 1, 0, 1, 0, 0, 2, 2, 68, 1, 0, 59,
]);

export async function GET(request: Request) {
  const ctx = getRequestExecutionContext();
  const waitUntil = ctx ? (p: Promise<unknown>) => ctx.waitUntil(p) : undefined;
  const workerEnv = env as unknown as Env & {
    IPAPI_IS_KEY?: string;
    CLOUDFLARE_RADAR_API_TOKEN?: string;
  };

  const recordNoScriptHit = async () => {
    try {
      const cfMeta = extractCloudflareRequestMeta(request);
      const { intel: ipIntel, cacheHit } = await resolveFastIpIntelligence(cfMeta, workerEnv.DB);
      const tzAnalysis = analyzeTimezoneConsistency(null, null, ipIntel.timezone ?? cfMeta.timezone);
      const assessment = evaluateTrafficTrust({
        cfMeta,
        ipIntel,
        tzAnalysis,
        languageCountryMatch: null,
        client: null,
        jsExecuted: false,
      });

      const url = new URL(request.url);
      const queryParams: Record<string, string> = {};
      url.searchParams.forEach((v, k) => {
        if (k !== "slug") queryParams[k] = v;
      });
      const slug = url.searchParams.get("slug") || null;

      const visitId = crypto.randomUUID();
      await saveVisitRecord(workerEnv.DB, {
        id: visitId,
        fingerprintHash: null,
        cfMeta,
        ipIntel,
        tzAnalysis,
        languageCountryMatch: null,
        assessment,
        client: null,
        jsExecuted: false,
        queryParams,
        landingUrl: cfMeta.headers.referer || request.url,
        path: slug ? `/r/${slug}` : "/",
        referrer: cfMeta.headers.referer || "",
        redirectSlug: slug,
      });

      if (!cacheHit) {
        const remoteIntel = await enrichIpAndCacheInBackground(cfMeta, workerEnv.DB, {
          ipapiIsKey: workerEnv.IPAPI_IS_KEY,
          radarToken: workerEnv.CLOUDFLARE_RADAR_API_TOKEN,
        });
        if (remoteIntel) {
          await updateVisitWithRemoteIpIntel(workerEnv.DB, visitId, remoteIntel);
        }
      }
    } catch (e) {
      console.error("Noscript track error:", e);
    }
  };

  if (waitUntil) waitUntil(recordNoScriptHit());
  else await recordNoScriptHit();

  return new Response(TRANSPARENT_GIF, {
    status: 200,
    headers: {
      "Content-Type": "image/gif",
      "Cache-Control": "no-store, no-cache, must-revalidate",
    },
  });
}
