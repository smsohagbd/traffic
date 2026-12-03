import fs from "node:fs";
import path from "node:path";

const DEFAULT_DIR = path.join(process.cwd(), "data");
const TARGET_DIR = process.env.GEOIP_DIR?.trim()
  ? path.resolve(process.env.GEOIP_DIR.trim())
  : DEFAULT_DIR;

const DATABASES = [
  {
    name: "GeoLite2-City.mmdb",
    url: "https://github.com/P3TERX/GeoLite.mmdb/releases/latest/download/GeoLite2-City.mmdb",
  },
  {
    name: "GeoLite2-ASN.mmdb",
    url: "https://github.com/P3TERX/GeoLite.mmdb/releases/latest/download/GeoLite2-ASN.mmdb",
  },
];

async function downloadFile(url, destPath) {
  const res = await fetch(url, {
    redirect: "follow",
    headers: { "User-Agent": "popads-traffic-guard-geoip-updater/1.0" },
  });
  if (!res.ok) {
    throw new Error(`Failed to download ${url}: HTTP ${res.status}`);
  }
  const arrayBuf = await res.arrayBuffer();
  const buf = Buffer.from(arrayBuf);
  if (buf.byteLength < 100_000) {
    throw new Error(`Downloaded file ${destPath} looks too small (${buf.byteLength} bytes)`);
  }
  const tmpPath = `${destPath}.tmp`;
  fs.writeFileSync(tmpPath, buf);
  fs.renameSync(tmpPath, destPath);
  return buf.byteLength;
}

async function main() {
  fs.mkdirSync(TARGET_DIR, { recursive: true });
  for (const db of DATABASES) {
    const dest = path.join(TARGET_DIR, db.name);
    console.log(`Downloading ${db.name} -> ${dest} ...`);
    const bytes = await downloadFile(db.url, dest);
    console.log(`Saved ${db.name} (${(bytes / (1024 * 1024)).toFixed(2)} MB)`);
  }
  console.log("GeoLite2 databases ready.");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
