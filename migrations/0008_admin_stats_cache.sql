-- Cross-isolate shared cache for admin aggregate scans (stats + top lists).
-- Prevents every Cloudflare isolate / admin auto-refresh from re-scanning the whole visits table.
CREATE TABLE IF NOT EXISTS admin_stats_cache (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  expires_at INTEGER NOT NULL,
  payload_json TEXT NOT NULL
);
