import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const srcDir = path.join(root, ".cloudflare", "output", "v1", "workers", "default");
const destDir = path.join(root, ".wrangler", "build");
const cfOutputDir = path.join(root, ".cloudflare", "output");

execSync("npx vite build", { stdio: "inherit" });

if (!fs.existsSync(srcDir)) {
  throw new Error(`Expected build output at ${srcDir}`);
}

fs.rmSync(destDir, { recursive: true, force: true });
fs.mkdirSync(destDir, { recursive: true });
fs.cpSync(srcDir, destDir, { recursive: true });

// Remove .cloudflare/output so wrangler deploy uses wrangler.deploy.jsonc without conflict
fs.rmSync(cfOutputDir, { recursive: true, force: true });

execSync("npx wrangler deploy --config wrangler.deploy.jsonc", { stdio: "inherit" });
