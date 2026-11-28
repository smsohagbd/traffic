import { env } from "cloudflare:workers";
import { getRequestExecutionContext } from "vinext/shims/request-context";
import { recordPostCtaClick, sanitizePostSlug } from "@/lib/blog-db";

export async function POST(request: Request) {
  try {
    const raw = await request.text();
    if (!raw || raw.length > 4096) {
      return Response.json({ ok: false }, { status: 400 });
    }
    const body = JSON.parse(raw) as { slug?: string };
    const slug = typeof body.slug === "string" ? sanitizePostSlug(body.slug) : "";
    if (!slug) {
      return Response.json({ ok: false }, { status: 400 });
    }

    const workerEnv = env as unknown as Env;
    const ctx = getRequestExecutionContext();
    const task = recordPostCtaClick(workerEnv.DB, slug);
    if (ctx) ctx.waitUntil(task);
    else await task;

    return Response.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return Response.json({ ok: false }, { status: 400 });
  }
}
