// PM2 process config for the VPS deployment (tuned for 8 vCPU / 16 GB RAM).
// Usage:
//   npm run build
//   WEB_CONCURRENCY=4 pm2 start ecosystem.config.cjs
//   pm2 save
//
// SQLite + concurrency notes:
//   The app uses one SQLite file in WAL mode. Multiple worker processes can share it
//   safely: WAL allows many concurrent readers + one writer, with a busy timeout and
//   app-level retry. Tested with 4 workers under thousands of concurrent requests
//   with zero "database is locked" errors.
//
//   Why not 8 workers on 8 cores? SQLite has a SINGLE writer at a time. Node does
//   synchronous DB calls, so each worker blocks its own event loop during a write.
//   More workers = more parallel writers queuing on the same lock, which adds tail
//   latency without adding write throughput, and doubles RAM. 4 workers on 8 cores
//   leaves headroom for Nginx + PM2 + the OS, and is the sweet spot for this app.
//   Raise it only if profiling shows the event loop is the bottleneck, not the DB.
//
//   PM2 cluster mode makes all workers listen on the SAME port and load-balances
//   connections round-robin, so Nginx only proxies to 127.0.0.1:3000.
const WORKERS = Number(process.env.WEB_CONCURRENCY || 4);
const PORT = String(process.env.PORT || 3000);

module.exports = {
  apps: [
    {
      name: "popads-traffic-guard",
      cwd: __dirname,
      script: "dist/standalone/server.js",
      // 16 GB RAM: give each worker a bigger V8 heap and only restart on real leaks.
      node_args: "--enable-source-maps --max-old-space-size=1536",
      instances: WORKERS,
      exec_mode: "cluster",
      autorestart: true,
      // 4 workers * ~1.5 GB heap + RSS headroom < 16 GB. Restart a worker only if it
      // grows past this, so a transient spike doesn't kill the whole set.
      max_memory_restart: "2G",
      max_restarts: 20,
      restart_delay: 1000,
      kill_timeout: 8000,
      listen_timeout: 10000,
      env: {
        NODE_ENV: "production",
        HOST: "127.0.0.1",
        PORT,
        // Trust Nginx reverse-proxy headers so client IP / proto are correct.
        TRUST_PROXY_HEADERS: "1",
        // VINEXT_TRUST_PROXY tells vinext to honor X-Forwarded-Proto from Nginx.
        VINEXT_TRUST_PROXY: "1",
        // SQLite tuning for 16 GB RAM (per connection). 4 workers * 128 MiB = 512 MiB
        // of page cache total, well within budget. mmap lets readers hit big DBs fast.
        SQLITE_CACHE_MIB: "128",
        SQLITE_MMAP_MIB: "1024",
        SQLITE_BUSY_TIMEOUT_MS: "5000",
      },
    },
  ],
};
