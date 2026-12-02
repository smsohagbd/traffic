-- Stable device hash for 24h repeat/cap detection.
-- Uses only stable signals (screen, hardware, platform, UA, timezone) and deliberately
-- excludes randomized canvas/WebGL/audio hashes, which change every load on Safari and
-- many mobile browsers and previously broke the 24h cap.
ALTER TABLE visits ADD COLUMN device_hash TEXT;
CREATE INDEX IF NOT EXISTS idx_visits_slug_devhash_created ON visits(redirect_slug, device_hash, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_visits_devhash_created ON visits(device_hash, created_at DESC);
