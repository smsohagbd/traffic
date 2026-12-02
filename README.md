# PopAds Traffic Guard

Popunder traffic-quality gate + blog, running on **Node.js + local SQLite** (self-hosted VPS).

## Scripts

- `npm run dev` — start the vinext dev server.
- `npm run build` — production build (Node standalone output in `dist/standalone/`).
- `npm start` — run the built server (`node dist/standalone/server.js`).
- `npm test` — run unit tests.
- `npm run db:schema` — regenerate `lib/local-schema.ts` after editing `schema.sql`/`migrations`.

## Deployment

See [deploy/vps-setup.md](deploy/vps-setup.md) for the full VPS guide (Node, PM2, Nginx, TLS).
Runtime config lives in `.env` (copy from `.env.example`).

- Database: local SQLite file (`DATABASE_PATH`, default `./data/app.db`).
- Env vars: `ADMIN_PASSWORD`, `SESSION_SECRET`, optional `IPAPI_IS_KEY`.
- Reverse proxy: set `TRUST_PROXY_HEADERS=1` and `VINEXT_TRUST_PROXY=1` behind Nginx.

The original Cloudflare configs are archived under `cloudflare/` and are not used by the Node build.
