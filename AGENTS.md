# AGENTS.md — PopAds Traffic Guard

## Token-Saving Workflow Rules
- **Targeted reads only:** Never read whole files or perform full codebase reviews unless explicitly asked. Use `Select-String` (PowerShell; `rg` is not installed) to find the exact symbol, then read only the relevant 40–120 lines.
- **Skip large generated/data files:** Never read `lib/asn-dataset.ts` (~963 lines), `worker-configuration.d.ts`, `package-lock.json`, `.next/`, `.vinext/`, `.wrangler/`, or `.cloudflare/` unless specifically modifying them.
- **Never read or print secrets:** `.dev.vars` contains `ADMIN_PASSWORD` and `IPAPI_IS_KEY`; never output its contents.
- **PowerShell 5.1:** Do not use `&&`; chain with `; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE };`.

---

## Section Map (Jump Directly to the Right File)

### 1. Fast Redirect Gate & Popunder Delivery
- `middleware.ts` — Intercepts `GET` on `/`, `/r/:slug`, `/:postSlug/r/:shortSlug`; serves fast HTML gate when active, or `NextResponse.next()` when paused.
- `lib/fast-gate-html.ts` — Standalone HTML + inline vanilla JS gate (`strict-origin-when-cross-origin`, canvas/WebGL/fonts probes, `/api/collect`, `/api/collect/redirect-status`, fallback button). Always validate inline JS syntax in `tests/intelligence.test.ts` (`new Function`).
- `components/RedirectScreen.tsx` & `components/TelemetryCollector.tsx` — React fallback gate & passive blog telemetry (`/`).

### 2. Trust Scoring & Bot Detection
- `lib/scorer.ts` — `evaluateTrafficTrust`, `parseUserAgent`, 5-category weights, hard caps, iOS Safari privacy canvas exemption, mobile/popunder `outerWidth=0` & landscape geometry handling.
- `lib/timezone-scoring.ts` — `analyzeTimezoneConsistency`, `checkLanguageCountryMatch`.

### 3. IP Intelligence (`ipapi.is` + `ip-api.com` + D1 Cache)
- `lib/ip-intel.ts` — `resolveFastIpIntelligence` (7-day `ip_intel_cache` + `KNOWN_DATACENTER_ASNS`), `fetchFastKeyedIpIntel`, `enrichIpAndCacheInBackground` (parallel `ipapi.is` + `ip-api.com`), `mergeRemoteIntelResults`.
- `lib/cf-request.ts` — `extractCloudflareRequestMeta`.

### 4. Routing, Geo Overrides (`US`/`UK`/`CA`/`AU`/`All`) & 24h Cap
- `app/api/collect/route.ts` — Main evaluation endpoint (180ms keyed inline IP check, geo URL resolution, 24h cap, `waitUntil` dual IP cache).
- `app/api/collect/redirect-status/route.ts` — Confirms browser `navigated`, `waiting_visible`, `closed_before_visible`, `blocked_or_stalled`, `clicked_fallback`.
- `lib/redirects-db.ts` — `resolveGeoTargetUrl`, `buildCleanRedirectDestination`, `getRedirectSettings`, `createRedirectLink`, `updateRedirectLink`, `getRedirectLinkStats`.
- `lib/visits-db.ts` — `saveVisitRecord`, `checkRecent24hRepeat` (per-slug 24h cap), `updateVisitRedirectStatus`.

### 5. Public Single-Page Blog, Header Scripts & Static Assets
- `components/SinglePageServer.tsx` & `components/SinglePageBlog.tsx` — Single-page site & `<head>` tag injection.
- `lib/head-tags.ts` — `parseCustomHeadTags` (parses `<meta>`, `<link>`, `<script>` for PopAds/Adsterra/Monetag).
- `public/sw.js` & `public/favicon.ico` — Served directly from Cloudflare Assets via `run_worker_first` exclusions in `wrangler.deploy.jsonc` & `cloudflare.config.ts`.

### 6. Admin Dashboard & Popunder Test Simulator
- `components/AdminDashboard.tsx` — KPI cards, visit log table, `redirect_status` badges, filters.
- `components/RedirectManager.tsx` — Per-link rules (`US`/`UK`/`CA`/`AU`/`All`, `24h Cap`, `Min Score`, tag stripping).
- `components/HeaderScriptsManager.tsx` — Admin UI box for `<head>` verification/ad scripts.
- `components/LinkStatsModal.tsx` & `components/VisitDetailModal.tsx` — Per-link & per-visit inspection modals.
- `app/popunder-test/page.tsx` & `components/PopunderTestClient.tsx` — Mobile/PC Popunder & Popup test simulator.

### 7. Database & Commands
- `schema.sql` & `migrations/0002_*.sql` .. `0007_*.sql` — Remote D1 DB: `popads-traffic-guard-db`.
- **Unit tests:** `npm test` (`node --test tests/intelligence.test.ts`)
- **Typecheck:** `npx tsc --noEmit`
- **Deploy:** `npm run deploy` (`node scripts/deploy.mjs` -> `wrangler.deploy.jsonc`)
- **Remote D1 query:** `npx wrangler d1 execute popads-traffic-guard-db --config wrangler.deploy.jsonc --remote --command "..."`
