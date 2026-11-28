import { env } from "cloudflare:workers";
import {
  ADMIN_COOKIE_NAME,
  createAdminSessionToken,
  isAdminAuthenticated,
  verifyAdminPassword,
} from "@/lib/auth";

export async function GET() {
  const workerEnv = env as unknown as Record<string, any>;
  const authenticated = await isAdminAuthenticated(workerEnv);
  return Response.json({ authenticated }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request) {
  try {
    const workerEnv = env as unknown as Record<string, any>;
    const body = (await request.json()) as { password?: string };
    const password = typeof body?.password === "string" ? body.password : "";

    if (!verifyAdminPassword(password, workerEnv.ADMIN_PASSWORD)) {
      return Response.json({ ok: false, error: "Invalid password" }, { status: 401 });
    }

    const secret = String(workerEnv.SESSION_SECRET || workerEnv.ADMIN_PASSWORD);
    const token = await createAdminSessionToken(secret);
    const isHttps = request.url.startsWith("https://");

    const cookieParts = [
      `${ADMIN_COOKIE_NAME}=${token}`,
      "Path=/",
      "HttpOnly",
      "SameSite=Lax",
      `Max-Age=${7 * 24 * 60 * 60}`,
    ];
    if (isHttps) cookieParts.push("Secure");

    return Response.json(
      { ok: true },
      {
        status: 200,
        headers: {
          "Set-Cookie": cookieParts.join("; "),
          "Cache-Control": "no-store",
        },
      }
    );
  } catch {
    return Response.json({ ok: false, error: "Bad request" }, { status: 400 });
  }
}

export async function DELETE() {
  return Response.json(
    { ok: true },
    {
      headers: {
        "Set-Cookie": `${ADMIN_COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`,
        "Cache-Control": "no-store",
      },
    }
  );
}
