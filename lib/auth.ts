import { cookies } from "next/headers";

export const ADMIN_COOKIE_NAME = "ptg_admin_session";
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

async function hmacSign(payload: string, secret: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(payload));
  return Array.from(new Uint8Array(sig), (b) => b.toString(16).padStart(2, "0")).join("");
}

export async function createAdminSessionToken(secret: string): Promise<string> {
  const expiresAt = Date.now() + SESSION_TTL_MS;
  const nonce = crypto.randomUUID().replaceAll("-", "").slice(0, 12);
  const payload = `${expiresAt}.${nonce}`;
  const sig = await hmacSign(payload, secret);
  return `${payload}.${sig}`;
}

export async function verifyAdminSessionToken(token: string | undefined, secret: string): Promise<boolean> {
  if (!token || !secret) return false;
  const parts = token.split(".");
  if (parts.length !== 3) return false;
  const [expStr, nonce, sig] = parts;
  const exp = Number(expStr);
  if (!Number.isFinite(exp) || exp < Date.now() || !nonce || !sig) return false;
  const expected = await hmacSign(`${expStr}.${nonce}`, secret);
  return timingSafeEqual(sig, expected);
}

export function verifyAdminPassword(input: string, configuredPassword: string | undefined): boolean {
  if (!configuredPassword) return false;
  return timingSafeEqual(input, configuredPassword);
}

export async function isAdminAuthenticated(env: Record<string, any>): Promise<boolean> {
  const secret = String(env.SESSION_SECRET || env.ADMIN_PASSWORD || "");
  if (!secret) return false;
  const cookieStore = await cookies();
  const token = cookieStore.get(ADMIN_COOKIE_NAME)?.value;
  return verifyAdminSessionToken(token, secret);
}
