-- Non-destructive redirect schema alignment
CREATE TABLE IF NOT EXISTS redirect_settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  global_enabled INTEGER NOT NULL DEFAULT 0,
  main_redirect_enabled INTEGER NOT NULL DEFAULT 0,
  main_target_url TEXT NOT NULL DEFAULT '',
  min_trust_score INTEGER NOT NULL DEFAULT 70,
  require_real_human INTEGER NOT NULL DEFAULT 1,
  preserve_query_params INTEGER NOT NULL DEFAULT 1,
  updated_at INTEGER NOT NULL
);

INSERT OR IGNORE INTO redirect_settings (
  id, global_enabled, main_redirect_enabled, main_target_url, min_trust_score, require_real_human, preserve_query_params, updated_at
) VALUES (1, 0, 0, '', 70, 1, 1, 0);

CREATE TABLE IF NOT EXISTS redirect_links (
  id TEXT PRIMARY KEY,
  slug TEXT UNIQUE NOT NULL,
  label TEXT,
  target_url TEXT NOT NULL,
  is_active INTEGER NOT NULL DEFAULT 1,
  total_hits INTEGER NOT NULL DEFAULT 0,
  human_redirects INTEGER NOT NULL DEFAULT 0,
  blocked_hits INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_redirect_links_slug ON redirect_links(slug);
CREATE INDEX IF NOT EXISTS idx_visits_redirect_slug ON visits(redirect_slug);
