# Market Intelligence AI

Personal-use market research workspace for Indonesian equities (BEI) and Gold XAUUSD. The web MVP now supports **private watchlists, an analysis journal, preferences, and client-local OHLCV CSV analysis**; it does **not** trade or fabricate market prices or AI signals.

## Current release status (2026-12-03)

- ✅ Supabase Auth login/signup/email confirmation, private workspace routes.
- ✅ Responsive landing page, market dashboard, watchlist, journal, stock/gold CSV analytical workbenches, settings, manual multi-CSV technical screener.
- ✅ Candlestick viewer and deterministic SMA20, EMA20, EMA50, RSI14, ATR14.\n- ✅ Local multi-CSV screener: compares EMA trend, RSI regime, ATR%, missing volumes and irregular candle gaps (descriptive, NOT live AI signals).
- ✅ User-owned Supabase `app_settings` with RLS; no production migrations needed for these MVP features.
- ✅ Frontend build, typecheck, lint and 27 market-data parsing/math and screener tests; API and isolated database security tests in GitHub Actions.
- ✅ Vercel production deployment built with status **READY** at https://market-intelligence-ai-ashnelmuhammad-5508.vercel.app. **Deployment Protection still active**. The user manually verified login, save/refresh, delete and two-way workspace account isolation; signup email confirmation and direct adversarial API tests still need separate checks.
- ✅ GitHub Login Connection now works and commits to `main` trigger Vercel production deployment (verify CI success before accepting a new release).
- ⏳ Live BEI/XAUUSD feeds, engine-based signals, predictive AI scanner, macro events, order flow, risk veto, backtesting and full original PRD are **not yet implemented**.

**Do not treat the existing manual CSV workbench as a live trading signal service.**

## Project

```text
apps/web/                 Next.js + Supabase Auth + user workspaces
apps/api/                 FastAPI validation/monitoring research modules
supabase/migrations/      Reviewed and applied PostgreSQL 17 schema migrations
infra/db-tests/           Disposable PostgreSQL schema/security tests
docs/                     Design, evidence, release and QC reports
```

## Use locally

1. Install Node.js **22+**, clone the repo, and open `apps/web`.
2. Copy `apps/web/.env.example` to `apps/web/.env.local`. Fill **only** the Supabase *publishable key* from your project's dashboard; never put the service-role or database password into browser variables.
3. Run:

```bash
cd apps/web
npm ci
npm run test:market
npm run dev
```

4. Open http://localhost:3000, log in to your verified Supabase account, visit `/workspace`.
5. For stock or gold analysis, upload a genuine CSV with columns `Date,Open,High,Low,Close,Volume`. Date may be `YYYY-MM-DD`, and intraday rows must have an explicit ISO timezone. The file is processed in the browser and is **not** automatically uploaded or saved.
6. Watchlist and journal are persisted to Supabase per user; bidirectional isolation for two real test accounts passed on the deployed app. Adversarial API-level testing remains separate.

For the optional FastAPI foundation, follow [apps/api/README.md](apps/api/README.md).

## Deployment and production gates

**[Manual technical screener QC](docs/MANUAL_TECHNICAL_SCREENER_QC.md)** · [Workspace isolation QC](docs/WEB_WORKSPACE_PERSISTENCE_QC_20261203.md) · [MVP release instructions](docs/MVP_WEB_RELEASE_AND_DEPLOYMENT.md)

The Vercel project now has a **READY** production build and a stable HTTPS URL, but remains behind Deployment Protection. Git auto-deploy is connected and working, and the production `NEXT_PUBLIC_SITE_URL` is configured. The user confirmed Supabase Auth URL Configuration was saved and the deployed login and two-way workspace isolation tests passed. Signup email-confirmation and direct negative API tests still need explicit verification. See [production deployment verification](docs/WEB_PRODUCTION_DEPLOYMENT_REPORT.md).

## Security and integrity

- Browser uses only Supabase publishable key and RLS; never commit `.env`, service keys, private CA keys, broker credentials or HMAC secrets.
- User CSV must pass timestamp/price bounds checks. No synthetic candles, price proxies or false market freshness claims.
- Spot XAUUSD is **not** interchangeable with Binance PAXG.
- Stock SELL means closing/reducing an existing position; stock short-selling is not supported.
- Backend monitoring research code does not connect to production Supabase, send notifications or schedule jobs without an explicit approved deployment.
- No direct broker order execution.

See `docs/PHASE2C7_TLS_SECURITY_QC_REPORT.md` for security research tests and `docs/MVP_WEB_RELEASE_AND_DEPLOYMENT.md` for accurate shipping scope.
