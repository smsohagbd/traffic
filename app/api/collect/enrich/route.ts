import { env } from "cloudflare:workers";
import { getRequestExecutionContext } from "vinext/shims/request-context";
import { updateVisitEnrichment } from "@/lib/visits-db";

export async function POST(request: Request) {
  try {
    const raw = await request.text();
    if (!raw || raw.length > 64_000) {
      return Response.json({ ok: false }, { status: 400 });
    }
    const body = JSON.parse(raw) as Record<string, any>;
    const visitId = typeof body.visitId === "string" ? body.visitId : "";
    if (!/^[a-zA-Z0-9_-]{8,64}$/.test(visitId)) {
      return Response.json({ ok: false }, { status: 400 });
    }

    const workerEnv = env as unknown as Env;
    const ctx = getRequestExecutionContext();

    const task = updateVisitEnrichment(workerEnv.DB, visitId, {
      dwellMs: typeof body.dwellMs === "number" ? body.dwellMs : undefined,
      mouseMoves: typeof body.mouseMoves === "number" ? body.mouseMoves : undefined,
      clicks: typeof body.clicks === "number" ? body.clicks : undefined,
      scrollDepth: typeof body.scrollDepth === "number" ? body.scrollDepth : undefined,
      touchEvents: typeof body.touchEvents === "number" ? body.touchEvents : undefined,
      wasFocused: typeof body.wasFocused === "boolean" ? body.wasFocused : undefined,
      visibilityState: typeof body.visibilityState === "string" ? body.visibilityState : undefined,
      webrtcIps: Array.isArray(body.webrtcIps) ? body.webrtcIps : undefined,
      webrtcLocalCandidates: Array.isArray(body.webrtcLocalCandidates) ? body.webrtcLocalCandidates : undefined,
      audioHash: typeof body.audioHash === "string" ? body.audioHash : undefined,
      mediaDevices: body.mediaDevices ?? undefined,
      batteryCharging: typeof body.batteryCharging === "boolean" ? body.batteryCharging : undefined,
      batteryLevel: typeof body.batteryLevel === "number" ? body.batteryLevel : undefined,
      batteryChargingTime: typeof body.batteryChargingTime === "number" ? body.batteryChargingTime : undefined,
      navigationTiming: body.navigationTiming ?? undefined,
    });

    if (ctx) ctx.waitUntil(task);
    else await task;

    return Response.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return Response.json({ ok: false }, { status: 400 });
  }
}
