ALTER TABLE redirect_links ADD COLUMN target_url_us TEXT NOT NULL DEFAULT '';
ALTER TABLE redirect_links ADD COLUMN target_url_uk TEXT NOT NULL DEFAULT '';
ALTER TABLE redirect_links ADD COLUMN target_url_ca TEXT NOT NULL DEFAULT '';
ALTER TABLE redirect_links ADD COLUMN target_url_au TEXT NOT NULL DEFAULT '';

ALTER TABLE visits ADD COLUMN redirect_status TEXT;
ALTER TABLE visits ADD COLUMN redirect_confirmed_at INTEGER;

CREATE INDEX IF NOT EXISTS idx_visits_redirect_status ON visits(redirect_status);
