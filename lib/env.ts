import fs from "node:fs";
import path from "node:path";
import { getDatabase } from "./local-db.ts";

let loadedDotEnv = false;

/**
 * Parse a .env file without the "unquoted # = comment" trap.
 *
 * Node's built-in process.loadEnvFile() follows strict dotenv rules: in
 * `ADMIN_PASSWORD=SOhag999@#` the `#` starts a comment, so the value silently
 * becomes `SOhag999@`. That makes special-character passwords "just not work"
 * with no error. Here `#` only starts a comment at the beginning of a line or
 * when preceded by whitespace, so `SOhag999@#` is kept intact. Quoted values
 * (single/double) are also supported and are always taken literally.
 *
 * Like dotenv/loadEnvFile, existing process.env entries are NOT overridden.
 */
function parseEnvFile(contents: string): Record<string, string> {
  const result: Record<string, string> = {};
  const lines = contents.split(/\r?\n/);

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;

    const eq = line.indexOf("=");
    if (eq === -1) continue;

    const key = line.slice(0, eq).trim();
    if (!key) continue;

    let value = line.slice(eq + 1).trim();
    if (!value) {
      result[key] = "";
      continue;
    }

    const first = value[0];
    if (first === '"' || first === "'") {
      // Quoted: take everything up to the matching closing quote.
      const quote = first;
      let end = -1;
      for (let i = 1; i < value.length; i++) {
        if (value[i] === quote) {
          end = i;
          break;
        }
      }
      if (end !== -1) {
        value = value.slice(1, end);
      } else {
        value = value.slice(1);
      }
      if (quote === '"') {
        value = value
          .replace(/\\n/g, "\n")
          .replace(/\\r/g, "\r")
          .replace(/\\t/g, "\t")
          .replace(/\\"/g, '"')
          .replace(/\\\\/g, "\\");
      }
      result[key] = value;
      continue;
    }

    // Unquoted: strip an inline comment only when "#" is at the start of the
    // value or preceded by whitespace. A "#" glued to the value (e.g. `@#`) is
    // part of the password and kept.
    let inline = -1;
    for (let i = 0; i < value.length; i++) {
      if (value[i] === "#" && (i === 0 || /\s/.test(value[i - 1]))) {
        inline = i;
        break;
      }
    }
    if (inline !== -1) value = value.slice(0, inline).trimEnd();
    result[key] = value;
  }

  return result;
}

function candidateEnvPaths(): string[] {
  const paths = [path.join(process.cwd(), ".env")];
  // Also look next to the running entry (helps standalone/server.js layouts).
  try {
    paths.push(path.join(path.dirname(process.argv[1] ?? ""), ".env"));
  } catch {
    // ignore
  }
  return [...new Set(paths)];
}

function loadDotEnvOnce(): void {
  if (loadedDotEnv) return;
  loadedDotEnv = true;

  for (const envPath of candidateEnvPaths()) {
    try {
      if (!fs.existsSync(envPath)) continue;
      const parsed = parseEnvFile(fs.readFileSync(envPath, "utf-8"));
      for (const [key, value] of Object.entries(parsed)) {
        if (process.env[key] === undefined) process.env[key] = value;
      }
      break;
    } catch {
      // Ignore unreadable files; keep going.
    }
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
  CONTACT_EMAIL?: string;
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