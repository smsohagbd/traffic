import { env } from "cloudflare:workers";
import { getRequestExecutionContext } from "vinext/shims/request-context";
import { updateVisitRedirectStatus } from "@/lib/visits-db";

const ALLOWED_STATUSES = new Set([
  "waiting_visible",
  "navigated",
  "clicked_fallback",
  "closed_before_visible",
  "blocked_or_stalled",
]);

export async function POST(request: Request) {
  try {
    const raw = await request.text();
    if (!raw || raw.length > 2048) {
      return Response.json({ ok: false }, { status: 400 });
    }

    const body = JSON.parse(raw) as {
      visitId?: unknown;
      status?: unknown;
      dwellMs?: unknown;
    };
    const visitId = typeof body.visitId === "string" ? body.visitId : "";
    const status = typeof body.status === "string" ? body.status : "";
    const dwellMs =
      typeof body.dwellMs === "number" && Number.isFinite(body.dwellMs)
        ? body.dwellMs
        : undefined;

    if (!/^[a-zA-Z0-9_-]{8,64}$/.test(visitId) || !ALLOWED_STATUSES.has(status)) {
      return Response.json({ ok: false }, { status: 400 });
    }

    const workerEnv = env as unknown as Env;
    const ctx = getRequestExecutionContext();
    const task = updateVisitRedirectStatus(workerEnv.DB, visitId, status, dwellMs);

    if (ctx) ctx.waitUntil(task);
    else await task;

    return Response.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return Response.json({ ok: false }, { status: 400 });
  }
}
