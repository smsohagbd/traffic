import { getDatabase } from "./local-db.ts";

let loadedDotEnv = false;

function loadDotEnvOnce(): void {
  if (loadedDotEnv) return;
  loadedDotEnv = true;
  try {
    // Node >= 20.12 / 21.7: loads .env without adding a dependency.
    process.loadEnvFile?.();
  } catch {
    // Missing .env is fine; real environments are usually injected by the process manager.
  }
}

type AppEnv = {
  DB: D1Database;
  ADMIN_PASSWORD?: string;
  SESSION_SECRET?: string;
  IPAPI_IS_KEY?: string;
  CLOUDFLARE_RADAR_API_TOKEN?: string;
  DATABASE_PATH?: string;
  TRUST_PROXY_HEADERS?: string;
  [key: string]: unknown;
};

const envSingleton = new Proxy({} as AppEnv, {
  get(_target, property: string | symbol) {
    loadDotEnvOnce();
    if (property === "DB") return getDatabase();
    if (typeof property !== "string") return undefined;
    return process.env[property];
  },
  has(_target, property: string | symbol) {
    if (property === "DB") return true;
    return typeof property === "string" && property in process.env;
  },
});

export const env: AppEnv = envSingleton;
