# VPS deployment (Ubuntu/Debian)

This app now runs on Node.js + local SQLite instead of Cloudflare Workers + D1.
The SQLite file replaces D1, and `request.cf` is derived from proxied headers /
IP intelligence.

## 1. Install Node.js 24+

```bash
curl -fsSL https://deb.nodesource.com/setup_24.x | sudo -E bash -
sudo apt-get install -y nodejs git nginx sqlite3
node -v   # must be >= 24 (uses the built-in node:sqlite without a flag)
```

> On Node 22.5–22.x, `node:sqlite` needs `--experimental-sqlite`; Node 24 has it stable.

## 2. Get the code and build

```bash
sudo mkdir -p /var/www && cd /var/www
git clone <your-repo-url> popads-traffic-guard
cd popads-traffic-guard
npm ci
cp .env.example .env
# edit .env: ADMIN_PASSWORD, SESSION_SECRET, DATABASE_PATH
mkdir -p data
npm run build
```

The build emits `dist/standalone/` (server.js + dist/ + node_modules + public).

## 3. First run (creates the SQLite DB)

The DB and tables are created automatically on first request/start. To pre-create:

```bash
DATABASE_PATH=/var/www/popads-traffic-guard/data/app.db node -e "import('./lib/local-db.ts').then(m=>{m.getDatabase();console.log('db ready')})"
```

If you have an existing D1 export (`.sql`), import it once instead:

```bash
sqlite3 data/app.db < d1-export.sql
```

## 4. Run with PM2

```bash
sudo npm i -g pm2
# Default is 4 workers (tuned for 8 vCPU / 16 GB). Override only if needed.
WEB_CONCURRENCY=4 pm2 start ecosystem.config.cjs
pm2 save
pm2 startup systemd   # run the printed command
pm2 logs popads-traffic-guard
```

All workers listen on the same port (3000) via PM2 cluster mode and share one
SQLite file — this is safe and tested (see the concurrency section below).

## 5. Reverse proxy + TLS (Nginx OR Apache)

The app is **domain-agnostic**: it reads the request Host, so you can use any domain
(or several domains) without editing code. It also builds absolute URLs from the
request origin, so no domain is hardcoded.

### Option A — Nginx

```bash
sudo cp deploy/nginx.conf.example /etc/nginx/sites-available/popads-traffic-guard
sudo nano /etc/nginx/sites-available/popads-traffic-guard   # set server_name
sudo ln -s /etc/nginx/sites-available/popads-traffic-guard /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl reload nginx
sudo apt-get install -y certbot python3-certbot-nginx
sudo certbot --nginx -d your-domain.com -d www.your-domain.com
```

### Option B — Apache

```bash
sudo a2enmod proxy proxy_http proxy_wstunnel headers rewrite ssl
sudo cp deploy/apache-vhost.conf.example /etc/apache2/sites-available/popads.conf
sudo nano /etc/apache2/sites-available/popads.conf   # set ServerName / ServerAlias
sudo a2ensite popads && sudo apache2ctl configtest && sudo systemctl reload apache2
sudo apt-get install -y certbot python3-certbot-apache
sudo certbot --apache -d your-domain.com -d www.your-domain.com
```

`ProxyPreserveHost On` (Apache) / `proxy_set_header Host $host` (Nginx) is what lets
the app see the real public host. Under Cloudflare or any other proxy in front, keep
those headers so IP/geo stays correct.

> Multiple domains: add extra `server_name` (Nginx) or `ServerAlias` (Apache) entries.
> Every domain pointing here will work with the same database and settings.

## Updating

```bash
git pull
npm ci
npm run build
pm2 restart popads-traffic-guard
```

## SQLite concurrency (400-500 req/s)

The DB runs in **WAL mode** with `busy_timeout=5000`, `synchronous=NORMAL`, and an
in-process prepared-statement cache. This is what makes it safe under load:

- **Many readers run in parallel with one writer.** WAL means analytics/admin reads
  never block the hot-path writes (visits INSERT, hit counter UPDATE).
- **Multiple processes share one file safely.** Tested with 4 workers under thousands
  of concurrent requests and **zero "database is locked" errors**. Writes queue on the
  5s busy timeout; the app also retries on `SQLITE_BUSY` (errcode 5/6).
- **Group-commit writer.** Writes that arrive in the same event-loop turn are batched
  into ONE transaction (one WAL append, one fsync, one lock). This is what keeps the
  hot-path tail latency low under 400-500 req/s. Reads force a flush first, so
  read-after-write is always correct.
- **Startup is race-safe.** Switching to WAL and applying migrations both take a write
  lock and retry on `SQLITE_BUSY`, so 4+ workers starting at the same instant is fine
  (this used to throw "database is locked"/"duplicate column" and is now fixed).
- **Write ceiling.** Measured on this hardware: ~30k inserts/s for a single process,
  and ~3.8k writes/s aggregate when 4 processes write concurrently (the single-writer
  lock dominates). 500 req/s uses ~13% of that write ceiling — comfortable.
- **More workers is NOT always faster.** Writing is single-writer, so 7 workers were
  *slower* than 4 (more lock contention) for write-heavy traffic. 4 workers on 8 cores
  is the sweet spot; keep the rest for Nginx/OS.

**Rules:**
- Keep all workers on ONE machine. Never put the SQLite file on NFS/SMB/network storage.
- Avoid Docker volume drivers that break POSIX file locking.
- Only one app deployment may write to a given `DATABASE_PATH`.
- Back up with a consistent copy (e.g. `sqlite3 data/app.db ".backup 'backup.db'"`),
  not a raw copy while writes are happening.

**8 vCPU / 16 GB settings (already in `ecosystem.config.cjs`):**
- `WEB_CONCURRENCY=4` (4 workers, cluster mode, shared port 3000).
- `--max-old-space-size=1536` per worker, `max_memory_restart: 2G` (4 x ~1.5 GB well
  under 16 GB).
- SQLite per connection: `SQLITE_CACHE_MIB=64` (page cache), `SQLITE_MMAP_MIB=512`
  (memory-mapped reads), `SQLITE_BUSY_TIMEOUT_MS=5000`.
- Nginx sits in front; only Nginx talks TLS, workers stay on 127.0.0.1.

**Tuning if you still see a latency tail:**
- Leave `cf_only_mode = 1` (Admin → Settings) to skip third-party IP-API calls on the
  hot path. IP-API enrichment is what adds most of the p95 latency; in tests, disabling
  it cut p95 from ~2.8s to ~0.4s at 50 concurrent.
- Keep `WEB_CONCURRENCY` at 4. Going higher hurts writes (measured). If you are
  read-heavy (mostly blog/admin), you can try 5-6 and compare.
- Tune SQLite memory with `SQLITE_CACHE_MIB` (e.g. 128-256) and `SQLITE_MMAP_MIB`
  (512-1024) if the DB grows large and admin/analytics scans slow down.
- Keep the VPS disk on SSD/NVMe; SQLite WAL writes are disk-bound under heavy load.

## Notes / behavior changes vs Cloudflare

- **No `request.cf`**: ASN/country/timezone come from the IP-intelligence layer
  (ipapi.is / ip-api.com, cached 7 days in `ip_intel_cache`). Set
  `GEO_LOOKUP_ON_REQUEST=1` only if you need inline geo with no cache.
- **Bot score / TCP RTT**: not available off Cloudflare, so those checks are skipped
  (values are `null`; the scorer handles that gracefully).
- **Edge cache is gone**: `caches.default` in `middleware.ts` silently no-ops on Node
  (the lander falls back to building the page each time, still correct).
- **cf_only_mode defaults to 0** on a fresh local DB so IP-API enrichment is enabled.
  For high traffic (400-500 req/s) set it to `1` in Admin → Settings to keep third-party
  IP-API calls off the latency-critical path.
- Back up `data/app.db` (plus `-wal`/`-shm` files) regularly.
