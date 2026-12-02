-- CF-only detection mode: rely on free Cloudflare signals (ASN/country/timezone) +
-- client fingerprint only, skipping all third-party IP API calls (ip-api / ipapi.is).
-- Protects the 45 req/min ip-api limit under high-volume adult traffic.
ALTER TABLE redirect_settings ADD COLUMN cf_only_mode INTEGER NOT NULL DEFAULT 1;
