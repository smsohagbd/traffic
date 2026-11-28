-- Add per-link routing, assigned blog post, funnel mode, bot/24h fallbacks, tag controls, and enable/disable switch
ALTER TABLE redirect_links ADD COLUMN blog_post_slug TEXT NOT NULL DEFAULT 'top-ai';
ALTER TABLE redirect_links ADD COLUMN funnel_mode TEXT NOT NULL DEFAULT 'blog_prelander';
ALTER TABLE redirect_links ADD COLUMN bot_fallback_url TEXT NOT NULL DEFAULT '/blog';
ALTER TABLE redirect_links ADD COLUMN repeat_24h_enabled INTEGER NOT NULL DEFAULT 1;
ALTER TABLE redirect_links ADD COLUMN repeat_24h_url TEXT NOT NULL DEFAULT '/blog';
ALTER TABLE redirect_links ADD COLUMN min_trust_score INTEGER NOT NULL DEFAULT 70;
ALTER TABLE redirect_links ADD COLUMN require_real_human INTEGER NOT NULL DEFAULT 1;
ALTER TABLE redirect_links ADD COLUMN strip_incoming_params INTEGER NOT NULL DEFAULT 1;
ALTER TABLE redirect_links ADD COLUMN custom_tag_params TEXT NOT NULL DEFAULT '';
ALTER TABLE redirect_links ADD COLUMN redirect_enabled INTEGER NOT NULL DEFAULT 1;

-- Preserve direct target behavior on links created prior to per-link funnel modes
UPDATE redirect_links
SET funnel_mode = 'direct_clean'
WHERE target_url LIKE 'http%' AND created_at < 1795800000000;
