-- Upgrade redirect_settings with smart root gate, bot fallback, 24h repeat rule, and tag rewriting
ALTER TABLE redirect_settings ADD COLUMN root_gate_mode TEXT NOT NULL DEFAULT 'params_only';
ALTER TABLE redirect_settings ADD COLUMN bot_fallback_url TEXT NOT NULL DEFAULT '/blog';
ALTER TABLE redirect_settings ADD COLUMN repeat_24h_enabled INTEGER NOT NULL DEFAULT 1;
ALTER TABLE redirect_settings ADD COLUMN repeat_24h_url TEXT NOT NULL DEFAULT '/blog';
ALTER TABLE redirect_settings ADD COLUMN strip_incoming_params INTEGER NOT NULL DEFAULT 1;
ALTER TABLE redirect_settings ADD COLUMN custom_tag_params TEXT NOT NULL DEFAULT '';

-- Track routing decision and path analytics on visits
ALTER TABLE visits ADD COLUMN route_decision TEXT;
CREATE INDEX IF NOT EXISTS idx_visits_path ON visits(path);
CREATE INDEX IF NOT EXISTS idx_visits_ip_created ON visits(ip_address, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_visits_fp_created ON visits(fingerprint_hash, created_at DESC);

-- Editorial blog categories
CREATE TABLE IF NOT EXISTS blog_categories (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  accent_color TEXT NOT NULL DEFAULT 'sky',
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);

-- Editorial blog posts (accessible directly at /{slug}, e.g. /top-ai)
CREATE TABLE IF NOT EXISTS blog_posts (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  category_id TEXT NOT NULL,
  title TEXT NOT NULL,
  excerpt TEXT NOT NULL,
  content TEXT NOT NULL,
  author_name TEXT NOT NULL DEFAULT 'Editorial Team',
  read_minutes INTEGER NOT NULL DEFAULT 4,
  cover_badge TEXT NOT NULL DEFAULT 'Featured Review',
  cta_buttons_json TEXT NOT NULL DEFAULT '[]',
  is_published INTEGER NOT NULL DEFAULT 1,
  is_featured INTEGER NOT NULL DEFAULT 0,
  views_count INTEGER NOT NULL DEFAULT 0,
  cta_clicks_count INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_blog_posts_slug ON blog_posts(slug);
CREATE INDEX IF NOT EXISTS idx_blog_posts_cat ON blog_posts(category_id, is_published, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_blog_categories_slug ON blog_categories(slug);

-- Starter categories (AI Tools & Digital Tech niche)
INSERT OR IGNORE INTO blog_categories (id, slug, name, description, accent_color, sort_order, created_at) VALUES
  ('cat-ai-tools', 'ai-tools', 'AI Tools & Automation', 'Hands-on comparisons of AI writing assistants, coding copilots, and workflow automation suites.', 'sky', 1, 1795780000000),
  ('cat-productivity', 'productivity', 'Productivity & SaaS', 'Practical reviews of lightweight SaaS apps, knowledge bases, and solo operator toolkits.', 'emerald', 2, 1795780000000),
  ('cat-cloud-security', 'cloud-security', 'Cloud & Security', 'Practical cloud hosting benchmarks, zero-trust checklists, and edge performance engineering.', 'amber', 3, 1795780000000),
  ('cat-digital-growth', 'digital-growth', 'Digital Growth', 'Evidence-based research on web analytics, conversion ergonomics, and privacy-first attribution.', 'violet', 4, 1795780000000);

-- Starter blog posts (editable/deletable from Admin -> Blog CMS)
INSERT OR IGNORE INTO blog_posts (
  id, slug, category_id, title, excerpt, content, author_name, read_minutes, cover_badge, cta_buttons_json, is_published, is_featured, views_count, cta_clicks_count, created_at, updated_at
) VALUES
(
  'post-top-ai',
  'top-ai',
  'cat-ai-tools',
  'Top AI Assistants & Workflow Tools Worth Using in 2026',
  'An independent look at the fastest AI workspaces for research, document drafting, and everyday task automation—without bloated subscriptions.',
  '## Why Most Teams Overpay for AI Tools

Over the past year, general-purpose chat interfaces have turned into crowded dashboards full of features most people rarely touch. When evaluating AI workspaces for daily research and content workflows, three practical criteria matter far more than model hype:

- **Latency under real workloads:** Waiting 12 seconds per prompt breaks concentration during editing or analysis.
- **Predictable context handling:** Tools that summarize long PDFs and structured spreadsheets cleanly without dropping source citations save hours every week.
- **Transparent pricing:** Flat monthly tiers beat opaque credit systems where one complex export drains half your balance.

## 1. Lightweight Writing & Editing Copilots

Modern editorial teams increasingly pair a fast reasoning assistant with dedicated outlining templates. Instead of generating whole articles from scratch, using structured prompts for counter-arguments, fact checks, and readability edits cuts drafting time roughly in half while keeping an authentic voice.

## 2. Browser-Native Research Companions

Side-panel research helpers shine when comparing technical specifications across tabs. Look for tools that export clean Markdown tables, preserve citation links, and work smoothly on standard 8 GB laptops without freezing browser tabs.

## 3. Simple No-Code Automations

You do not need an enterprise orchestration cluster to route form submissions, summarize weekly inbox digests, or categorize support requests. Focused single-purpose automations tend to stay reliable month after month with minimal maintenance.

## Final Verdict

Before committing to an annual plan, benchmark two tools side-by-side on your actual weekly tasks—summarizing a long report, rewriting a landing page section, and organizing structured notes. The right workspace should feel noticeably faster on day one.',
  'Maya Rahman',
  5,
  'Editor''s Pick • 2026 Guide',
  '[{"label":"Explore Recommended AI Toolkit →","url":"https://example.com/offer/ai-toolkit","style":"primary","subtext":"Featured partner link (update URL in Admin)","appendSiteTag":true,"referrerMode":"post"},{"label":"Compare Top Cloud Plans","url":"https://example.com/offer/cloud-deals","style":"emerald","subtext":"Verified benchmark picks","appendSiteTag":true,"referrerMode":"post"}]',
  1,
  1,
  0,
  0,
  1795780400000,
  1795780400000
),
(
  'post-remote-stack',
  'remote-productivity-stack',
  'cat-productivity',
  'Minimalist SaaS Stack: Cutting Subscription Bloat by 40%',
  'How small remote teams consolidate notes, async video updates, and project tracking into three dependable tools.',
  '## The Hidden Cost of Tool Sprawl

Average SaaS spending per seat climbs steadily when every department buys separate apps for docs, chat, whiteboards, and screen recordings. Beyond the monthly invoice, scattered links mean people spend Friday afternoons hunting for decisions buried in old threads.

## Audit Every Seat Before Renewing

Start with a 30-day usage check. Any tool opened fewer than four times a month by active team members can usually be replaced by a shared folder or an existing workspace feature.

## Core Three-App Pattern

- **One single source of truth** for long-form specs and SOPs.
- **One async issue tracker** where status changes replace status meetings.
- **One clean password & SSO vault** so onboarding or offboarding takes two minutes.',
  'Daniel Brooks',
  4,
  'Productivity Blueprint',
  '[{"label":"View Curated SaaS Offers →","url":"https://example.com/offer/saas-bundle","style":"primary","subtext":"Updated monthly editorial picks","appendSiteTag":true,"referrerMode":"post"}]',
  1,
  0,
  0,
  0,
  1795780300000,
  1795780300000
),
(
  'post-cloud-backup',
  'cloud-backup-guide',
  'cat-cloud-security',
  'Zero-Trust Cloud Backup Checklist for Edge Applications',
  'Practical safeguards for protecting SQLite/D1 databases, object storage buckets, and admin credentials against accidental deletion.',
  '## Backups Fail Quietly Unless Tested

Most outages happen not from sophisticated attacks, but from routine schema changes, misconfigured tokens, or expired replication jobs nobody noticed until recovery day.

## Five Non-Negotiable Checks

1. **Automated point-in-time exports** stored in an isolated bucket with separate credentials.
2. **Scoped API tokens** limited to the single project or database they manage.
3. **Immutable retention windows** of at least 14 to 30 days.
4. **Quarterly restore drills** measured by how fast a clean staging clone boots.
5. **Audit alerts** whenever public access policies or redirect targets change.',
  'Sadia Karim',
  4,
  'Cloud Security',
  '[{"label":"Check Cloud Hosting Deals →","url":"https://example.com/offer/cloud-security","style":"dark","subtext":"Independent performance overview","appendSiteTag":true,"referrerMode":"post"}]',
  1,
  0,
  0,
  0,
  1795780200000,
  1795780200000
),
(
  'post-privacy-analytics',
  'privacy-first-analytics',
  'cat-digital-growth',
  'How Clean Traffic Filtering Improves Content Attribution',
  'Why filtering automated crawlers and duplicate clicks before analytics reporting gives publishers cleaner engagement metrics.',
  '## Automated Traffic Skews Every Metric

Raw hit counters often mix real readers with cloud scrapers, headless scripts, and repeated health checks. Without network-level ASN and behavioral verification, conversion rates look artificially low and bounce charts lose all diagnostic value.

## Better Signal Hygiene

Separating human sessions from datacenter proxies and keeping outbound partner links clear of noisy campaign macros produces cleaner referrer attribution and more reliable long-term partner relationships.',
  'Tariq Hasan',
  3,
  'Digital Growth',
  '[]',
  1,
  0,
  0,
  0,
  1795780100000,
  1795780100000
);
