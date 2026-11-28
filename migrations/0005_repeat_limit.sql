-- Add configurable per-campaign 24h max hits per IP/device (default 1 = redirect on 2nd hit)
ALTER TABLE redirect_settings ADD COLUMN repeat_24h_limit INTEGER NOT NULL DEFAULT 1;
ALTER TABLE redirect_links ADD COLUMN repeat_24h_limit INTEGER NOT NULL DEFAULT 1;

CREATE INDEX IF NOT EXISTS idx_visits_slug_ip_created ON visits(redirect_slug, ip_address, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_visits_slug_fp_created ON visits(redirect_slug, fingerprint_hash, created_at DESC);
