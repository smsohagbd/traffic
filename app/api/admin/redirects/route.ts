import { env } from "@/lib/env";
import { isAdminAuthenticated } from "@/lib/auth";
import {
  createRedirectLink,
  deleteRedirectLink,
  getRedirectLinkStats,
  getRedirectSettings,
  listRedirectLinks,
  updateRedirectLink,
  updateRedirectSettings,
} from "@/lib/redirects-db";

export async function GET(request: Request) {
  const workerEnv = env as unknown as Env & Record<string, any>;
  if (!(await isAdminAuthenticated(workerEnv))) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const reqUrl = new URL(request.url);
  const slugStats = reqUrl.searchParams.get("slugStats");
  if (slugStats) {
    const detail = await getRedirectLinkStats(workerEnv.DB, slugStats, reqUrl.hostname);
    return Response.json(detail, { headers: { "Cache-Control": "no-store" } });
  }

  const [settings, links] = await Promise.all([
    getRedirectSettings(workerEnv.DB),
    listRedirectLinks(workerEnv.DB),
  ]);

  return Response.json({ settings, links }, { headers: { "Cache-Control": "no-store" } });
}

export async function PUT(request: Request) {
  const workerEnv = env as unknown as Env & Record<string, any>;
  if (!(await isAdminAuthenticated(workerEnv))) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = (await request.json()) as Record<string, unknown>;
    const settings = await updateRedirectSettings(workerEnv.DB, {
      globalEnabled: typeof body.globalEnabled === "boolean" ? body.globalEnabled : undefined,
      mainRedirectEnabled:
        typeof body.mainRedirectEnabled === "boolean" ? body.mainRedirectEnabled : undefined,
      mainTargetUrl: typeof body.mainTargetUrl === "string" ? body.mainTargetUrl : undefined,
      minTrustScore: typeof body.minTrustScore === "number" ? body.minTrustScore : undefined,
      requireRealHuman:
        typeof body.requireRealHuman === "boolean" ? body.requireRealHuman : undefined,
      preserveQueryParams:
        typeof body.preserveQueryParams === "boolean" ? body.preserveQueryParams : undefined,
      rootGateMode:
        body.rootGateMode === "always" || body.rootGateMode === "params_only"
          ? body.rootGateMode
          : undefined,
      botFallbackUrl: typeof body.botFallbackUrl === "string" ? body.botFallbackUrl : undefined,
      repeat24hEnabled:
        typeof body.repeat24hEnabled === "boolean" ? body.repeat24hEnabled : undefined,
      repeat24hLimit: typeof body.repeat24hLimit === "number" ? body.repeat24hLimit : undefined,
      repeat24hUrl: typeof body.repeat24hUrl === "string" ? body.repeat24hUrl : undefined,
      stripIncomingParams:
        typeof body.stripIncomingParams === "boolean" ? body.stripIncomingParams : undefined,
      customTagParams: typeof body.customTagParams === "string" ? body.customTagParams : undefined,
      customHeadCode: typeof body.customHeadCode === "string" ? body.customHeadCode : undefined,
      cfOnlyMode: typeof body.cfOnlyMode === "boolean" ? body.cfOnlyMode : undefined,
      portalConfig:
        body.portalConfig && typeof body.portalConfig === "object"
          ? (body.portalConfig as Parameters<typeof updateRedirectSettings>[1]["portalConfig"])
          : undefined,
    });

    return Response.json({ ok: true, settings });
  } catch (err) {
    return Response.json(
      { ok: false, error: err instanceof Error ? err.message : "Invalid settings" },
      { status: 400 }
    );
  }
}

export async function POST(request: Request) {
  const workerEnv = env as unknown as Env & Record<string, any>;
  if (!(await isAdminAuthenticated(workerEnv))) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = (await request.json()) as Record<string, any>;
    const link = await createRedirectLink(workerEnv.DB, {
      label: typeof body.label === "string" ? body.label : undefined,
      targetUrl: typeof body.targetUrl === "string" ? body.targetUrl : "",
      targetUrlUs: typeof body.targetUrlUs === "string" ? body.targetUrlUs : undefined,
      targetUrlUk: typeof body.targetUrlUk === "string" ? body.targetUrlUk : undefined,
      targetUrlCa: typeof body.targetUrlCa === "string" ? body.targetUrlCa : undefined,
      targetUrlAu: typeof body.targetUrlAu === "string" ? body.targetUrlAu : undefined,
      customSlug: typeof body.customSlug === "string" ? body.customSlug : undefined,
      blogPostSlug: typeof body.blogPostSlug === "string" ? body.blogPostSlug : undefined,
      funnelMode:
        body.funnelMode === "direct_clean" ||
        body.funnelMode === "blog_prelander" ||
        body.funnelMode === "ad1_lander"
          ? body.funnelMode
          : undefined,
      botFallbackUrl: typeof body.botFallbackUrl === "string" ? body.botFallbackUrl : undefined,
      repeat24hEnabled:
        typeof body.repeat24hEnabled === "boolean" ? body.repeat24hEnabled : undefined,
      repeat24hLimit: typeof body.repeat24hLimit === "number" ? body.repeat24hLimit : undefined,
      repeat24hUrl: typeof body.repeat24hUrl === "string" ? body.repeat24hUrl : undefined,
      minTrustScore: typeof body.minTrustScore === "number" ? body.minTrustScore : undefined,
      requireRealHuman:
        typeof body.requireRealHuman === "boolean" ? body.requireRealHuman : undefined,
      stripIncomingParams:
        typeof body.stripIncomingParams === "boolean" ? body.stripIncomingParams : undefined,
      customTagParams: typeof body.customTagParams === "string" ? body.customTagParams : undefined,
      redirectEnabled:
        typeof body.redirectEnabled === "boolean" ? body.redirectEnabled : undefined,
    });
    return Response.json({ ok: true, link }, { status: 201 });
  } catch (err) {
    return Response.json(
      { ok: false, error: err instanceof Error ? err.message : "Failed to create short link" },
      { status: 400 }
    );
  }
}

export async function PATCH(request: Request) {
  const workerEnv = env as unknown as Env & Record<string, any>;
  if (!(await isAdminAuthenticated(workerEnv))) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = (await request.json()) as Record<string, any>;
    if (typeof body.id !== "string" || !body.id) {
      return Response.json({ ok: false, error: "Link id is required" }, { status: 400 });
    }
    const link = await updateRedirectLink(workerEnv.DB, body.id, {
      label: typeof body.label === "string" ? body.label : undefined,
      targetUrl: typeof body.targetUrl === "string" ? body.targetUrl : undefined,
      targetUrlUs: typeof body.targetUrlUs === "string" ? body.targetUrlUs : undefined,
      targetUrlUk: typeof body.targetUrlUk === "string" ? body.targetUrlUk : undefined,
      targetUrlCa: typeof body.targetUrlCa === "string" ? body.targetUrlCa : undefined,
      targetUrlAu: typeof body.targetUrlAu === "string" ? body.targetUrlAu : undefined,
      isActive: typeof body.isActive === "boolean" ? body.isActive : undefined,
      slug: typeof body.slug === "string" ? body.slug : undefined,
      blogPostSlug: typeof body.blogPostSlug === "string" ? body.blogPostSlug : undefined,
      funnelMode:
        body.funnelMode === "direct_clean" ||
        body.funnelMode === "blog_prelander" ||
        body.funnelMode === "ad1_lander"
          ? body.funnelMode
          : undefined,
      botFallbackUrl: typeof body.botFallbackUrl === "string" ? body.botFallbackUrl : undefined,
      repeat24hEnabled:
        typeof body.repeat24hEnabled === "boolean" ? body.repeat24hEnabled : undefined,
      repeat24hLimit: typeof body.repeat24hLimit === "number" ? body.repeat24hLimit : undefined,
      repeat24hUrl: typeof body.repeat24hUrl === "string" ? body.repeat24hUrl : undefined,
      minTrustScore: typeof body.minTrustScore === "number" ? body.minTrustScore : undefined,
      requireRealHuman:
        typeof body.requireRealHuman === "boolean" ? body.requireRealHuman : undefined,
      stripIncomingParams:
        typeof body.stripIncomingParams === "boolean" ? body.stripIncomingParams : undefined,
      customTagParams: typeof body.customTagParams === "string" ? body.customTagParams : undefined,
      redirectEnabled:
        typeof body.redirectEnabled === "boolean" ? body.redirectEnabled : undefined,
    });
    if (!link) {
      return Response.json({ ok: false, error: "Link not found" }, { status: 404 });
    }
    return Response.json({ ok: true, link });
  } catch (err) {
    return Response.json(
      { ok: false, error: err instanceof Error ? err.message : "Failed to update link" },
      { status: 400 }
    );
  }
}

export async function DELETE(request: Request) {
  const workerEnv = env as unknown as Env & Record<string, any>;
  if (!(await isAdminAuthenticated(workerEnv))) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const url = new URL(request.url);
  const id = url.searchParams.get("id");
  if (!id) {
    return Response.json({ ok: false, error: "Link id is required" }, { status: 400 });
  }
  await deleteRedirectLink(workerEnv.DB, id);
  return Response.json({ ok: true, deletedId: id });
}
