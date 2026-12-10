import { env } from "@/lib/env";
import { isAdminAuthenticated } from "@/lib/auth";
import { invalidateAdminStatsCache, listVisitsAndStats } from "@/lib/visits-db";

function escapeCsv(val: unknown): string {
  const s = val === null || val === undefined ? "" : String(val);
  if (/[",\n\r]/.test(s)) return `"${s.replaceAll('"', '""')}"`;
  return s;
}

export async function GET(request: Request) {
  const workerEnv = env as unknown as Env & Record<string, any>;
  if (!(await isAdminAuthenticated(workerEnv))) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const url = new URL(request.url);
  const verdict = url.searchParams.get("verdict") || "ALL";
  const ipType = url.searchParams.get("ipType") || "ALL";
  const tzStatus = url.searchParams.get("tzStatus") || "ALL";
  const country = url.searchParams.get("country") || "ALL";
  const pathFilter = url.searchParams.get("pathFilter") || "ALL";
  const routeDecision = url.searchParams.get("routeDecision") || "ALL";
  const visibility = url.searchParams.get("visibility") || "ALL";
  const redirectStatus = url.searchParams.get("redirectStatus") || "ALL";
  const referrerFilter = url.searchParams.get("referrerFilter") || "ALL";
  const search = url.searchParams.get("search") || "";
  const exportFormat = url.searchParams.get("export");

  const defaultLimit = exportFormat ? 500 : 50;
  const rawLimit = Number(url.searchParams.get("limit") || defaultLimit);
  const limit = Number.isFinite(rawLimit) && rawLimit > 0 ? rawLimit : defaultLimit;
  const pageParam = Number(url.searchParams.get("page") || "0");
  const rawOffset = Number(url.searchParams.get("offset") || "0");
  const offset =
    Number.isFinite(pageParam) && pageParam >= 1
      ? (Math.floor(pageParam) - 1) * limit
      : Number.isFinite(rawOffset) && rawOffset >= 0
        ? rawOffset
        : 0;

  const data = await listVisitsAndStats(workerEnv.DB, {
    verdict,
    ipType,
    tzStatus,
    country,
    pathFilter,
    routeDecision,
    visibility,
    redirectStatus,
    referrerFilter,
    search,
    limit,
    offset,
    selfHost: url.hostname,
  });

  if (exportFormat === "csv") {
    const cols = [
      "id",
      "created_at",
      "trust_score",
      "bot_risk_score",
      "verdict",
      "redirect_slug",
      "redirected_to",
      "ip_address",
      "ip_type",
      "is_datacenter",
      "is_residential",
      "is_vpn",
      "is_proxy",
      "is_tor",
      "cf_country",
      "cf_city",
      "cf_asn",
      "cf_as_org",
      "ip_provider_name",
      "cf_timezone",
      "browser_timezone",
      "tz_match_status",
      "tz_diff_minutes",
      "fingerprint_hash",
      "device_type",
      "os_name",
      "browser_name",
      "screen_resolution",
      "webgl_renderer",
      "is_webdriver",
      "is_headless",
      "is_webview",
      "canvas_noise_detected",
      "webrtc_ip_mismatch",
      "popads_website_id",
      "popads_bid",
      "popads_quality",
      "utm_source",
      "utm_campaign",
      "dwell_ms",
      "mouse_moves",
      "clicks",
      "scroll_depth",
      "verdict_summary",
    ] as const;

    const lines = [cols.join(",")];
    for (const row of data.visits) {
      lines.push(
        cols
          .map((col) => {
            const v = row[col as keyof typeof row];
            return escapeCsv(col === "created_at" ? new Date(Number(v)).toISOString() : v);
          })
          .join(",")
      );
    }

    return new Response(lines.join("\n"), {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="popads-traffic-${Date.now()}.csv"`,
        "Cache-Control": "no-store",
      },
    });
  }

  return Response.json(data, {
    headers: { "Cache-Control": "no-store" },
  });
}

export async function DELETE(request: Request) {
  const workerEnv = env as unknown as Env & Record<string, any>;
  if (!(await isAdminAuthenticated(workerEnv))) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const url = new URL(request.url);
  const id = url.searchParams.get("id");
  const ip = url.searchParams.get("ip")?.trim();
  const clear = url.searchParams.get("clear");

  if (clear === "all") {
    const res = await workerEnv.DB.prepare("DELETE FROM visits").run();
    await invalidateAdminStatsCache(workerEnv.DB);
    try {
      await workerEnv.DB.exec("PRAGMA wal_checkpoint(TRUNCATE); VACUUM;");
    } catch {
      // ignore maintenance errors
    }
    return Response.json({ ok: true, cleared: true, deletedCount: res.meta?.changes ?? 0 });
  }

  if (ip) {
    const res = await workerEnv.DB.prepare("DELETE FROM visits WHERE ip_address = ?").bind(ip).run();
    await invalidateAdminStatsCache(workerEnv.DB);
    return Response.json({
      ok: true,
      deletedIp: ip,
      deletedCount: res.meta?.changes ?? 0,
    });
  }

  if (id) {
    const res = await workerEnv.DB.prepare("DELETE FROM visits WHERE id = ?").bind(id).run();
    await invalidateAdminStatsCache(workerEnv.DB);
    return Response.json({
      ok: true,
      deletedId: id,
      deletedCount: res.meta?.changes ?? 0,
    });
  }

  return Response.json({ error: "Specify id, ip, or clear=all" }, { status: 400 });
}
