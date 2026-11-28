-- PopAds Traffic Guard & Full Fingerprint Analytics Schema
-- Cloudflare D1 (SQLite)

CREATE TABLE IF NOT EXISTS visits (
  id TEXT PRIMARY KEY,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,

  -- Traffic & PopAds Campaign Attribution
  landing_url TEXT,
  path TEXT,
  referrer TEXT,
  utm_source TEXT,
  utm_medium TEXT,
  utm_campaign TEXT,
  popads_website_id TEXT,
  popads_bid TEXT,
  popads_quality TEXT,
  popads_category TEXT,
  query_params_json TEXT,

  -- Redirect Attribution
  redirect_slug TEXT,
  redirected_to TEXT,

  -- Composite Fingerprint & Graphics/Audio Identity
  fingerprint_hash TEXT,
  canvas_hash TEXT,
  canvas_noise_detected INTEGER DEFAULT 0,
  webgl_hash TEXT,
  webgl_vendor TEXT,
  webgl_renderer TEXT,
  audio_hash TEXT,
  fonts_hash TEXT,
  fonts_count INTEGER DEFAULT 0,

  -- Server-Side Cloudflare Network & Edge Metadata
  ip_address TEXT NOT NULL,
  ip_version TEXT,
  cf_country TEXT,
  cf_region TEXT,
  cf_city TEXT,
  cf_postal_code TEXT,
  cf_continent TEXT,
  cf_latitude REAL,
  cf_longitude REAL,
  cf_timezone TEXT,
  cf_asn INTEGER,
  cf_as_org TEXT,
  cf_colo TEXT,
  cf_http_protocol TEXT,
  cf_tls_version TEXT,
  cf_tls_cipher TEXT,
  cf_client_tcp_rtt INTEGER,
  cf_bot_score INTEGER,
  cf_verified_bot INTEGER DEFAULT 0,
  cf_corporate_proxy INTEGER DEFAULT 0,

  -- IP Intelligence Classification
  ip_type TEXT NOT NULL,
  is_datacenter INTEGER DEFAULT 0,
  is_residential INTEGER DEFAULT 0,
  is_mobile_carrier INTEGER DEFAULT 0,
  is_vpn INTEGER DEFAULT 0,
  is_proxy INTEGER DEFAULT 0,
  is_tor INTEGER DEFAULT 0,
  is_crawler INTEGER DEFAULT 0,
  ip_provider_name TEXT,
  ip_intel_source TEXT,

  -- Timezone & Locale Consistency
  browser_timezone TEXT,
  browser_tz_offset INTEGER,
  ip_tz_offset INTEGER,
  tz_match_status TEXT,
  tz_diff_minutes INTEGER,
  browser_languages TEXT,
  accept_language TEXT,
  language_country_match INTEGER,

  -- Device, Browser & Spoofing Signals
  user_agent TEXT,
  browser_name TEXT,
  browser_version TEXT,
  os_name TEXT,
  os_version TEXT,
  device_type TEXT,
  is_webview INTEGER DEFAULT 0,
  is_headless INTEGER DEFAULT 0,
  is_webdriver INTEGER DEFAULT 0,
  spoof_flags_json TEXT,
  screen_resolution TEXT,
  viewport_size TEXT,
  device_pixel_ratio REAL,
  hardware_concurrency INTEGER,
  device_memory REAL,
  max_touch_points INTEGER,
  webrtc_ips_json TEXT,
  webrtc_ip_mismatch INTEGER DEFAULT 0,

  -- Behavior & Engagement Telemetry
  dwell_ms INTEGER DEFAULT 0,
  mouse_moves INTEGER DEFAULT 0,
  clicks INTEGER DEFAULT 0,
  scroll_depth REAL DEFAULT 0,
  touch_events INTEGER DEFAULT 0,
  was_focused INTEGER DEFAULT 0,
  visibility_state TEXT,
  js_executed INTEGER DEFAULT 1,

  -- Trust Score & Verdict
  trust_score INTEGER NOT NULL,
  bot_risk_score INTEGER NOT NULL,
  verdict TEXT NOT NULL,
  verdict_summary TEXT,

  -- Complete Raw Payload (All Collected Signals & Breakdown)
  raw_fingerprint_json TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_visits_created_at ON visits(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_visits_fingerprint ON visits(fingerprint_hash);
CREATE INDEX IF NOT EXISTS idx_visits_ip ON visits(ip_address);
CREATE INDEX IF NOT EXISTS idx_visits_verdict ON visits(verdict);
CREATE INDEX IF NOT EXISTS idx_visits_ip_type ON visits(ip_type);
CREATE INDEX IF NOT EXISTS idx_visits_country ON visits(cf_country);
CREATE INDEX IF NOT EXISTS idx_visits_popads_site ON visits(popads_website_id);
CREATE INDEX IF NOT EXISTS idx_visits_redirect_slug ON visits(redirect_slug);

CREATE TABLE IF NOT EXISTS ip_intel_cache (
  ip TEXT PRIMARY KEY,
  fetched_at INTEGER NOT NULL,
  source TEXT NOT NULL,
  ip_type TEXT,
  is_datacenter INTEGER DEFAULT 0,
  is_residential INTEGER DEFAULT 0,
  is_mobile INTEGER DEFAULT 0,
  is_vpn INTEGER DEFAULT 0,
  is_proxy INTEGER DEFAULT 0,
  is_tor INTEGER DEFAULT 0,
  is_crawler INTEGER DEFAULT 0,
  provider_name TEXT,
  asn INTEGER,
  as_org TEXT,
  timezone TEXT,
  country_code TEXT,
  raw_json TEXT
);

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
