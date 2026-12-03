# Market Intelligence AI

Personal-use market research workspace for Indonesian equities (IDX/BEI) and gold XAUUSD. The application includes Supabase-authenticated private watchlists, an analysis journal, configurable preferences, a client-only CSV workbench, and a **new automatic stock-by-name historical analysis feature**. It does **not** fabricate prices, generate verified BUY/SELL signals, or execute broker orders.

## Current release status — 2026-12-03

- ✅ Supabase Auth login and private workspace routes; manual user-tested two-account read isolation, persistence and deletion.
- ✅ Responsive dashboard, watchlist, journal, settings, stock/gold CSV analysis, and manual multi-CSV screener.
- ✅ Deterministic candle/indicator calculations: SMA, EMA20/50/200, RSI14, ATR14, 20-session high/low.
- ✅ New `/workspace/stock` query interface: enter `BBCA`, `BBCA.JK`, `Bank Central Asia` or `Analisa saham BBCA`. Name search uses EODHD's JK equities API. Ambiguous results require the user to select the exact ticker.
- ✅ New authenticated server endpoint `/api/market/analyze`; EODHD historical prices fetched **only on the server** after authentication, validated before analytics and labeled with source, last trading date and staleness. No CSV is required for this path.
- ⏳ **Actual EODHD provider calls are NOT ACTIVE until the owner adds `EODHD_API_TOKEN` to Vercel Production Secret settings and redeploys.** Without it, the UI must say provider not configured and must not invent a price. Provider plan must permit JK data.
- ✅ GitHub Actions tests for offline parser, technical interpretation and mocked provider data; Next.js production build and private-route smoke. Vercel deploys automatically from GitHub `main`.
- ⏳ No streaming real-time market feed, auto-updating cron, predictive LLM, validated trading signals, macro-news risk veto, backtest, risk sizing or broker connectivity yet. The full PRD is not implemented.
- ⏳ XAUUSD remains available in CSV mode; this EOD provider integration is **IDX stocks only**.

**[Activate EODHD Automatic Stock Analysis](docs/AUTO_STOCK_PROVIDER_SETUP.md)**

## Repository layout

```text
apps/web/                 Next.js 16, Supabase Auth, personal dashboard and stock UI
apps/api/                 FastAPI research and monitoring prototype modules
supabase/migrations/      Four approved native PostgreSQL 17 migrations
infra/db-tests/           Disposable PostgreSQL schema/security checks
docs/                     Architecture, QC reports, provider setup and deployment records
```

## Run locally

1. Install Node.js 22+, clone the repository.
2. Copy `apps/web/.env.example` to `apps/web/.env.local` (do not commit).
3. Configure the Supabase **publishable** key for login. For actual EODHD stock history lookups, set `EODHD_API_TOKEN` in `.env.local` **server-only**. Do not use `NEXT_PUBLIC_` or expose secrets in client code.
4. Run:

```bash
cd apps/web
npm ci
npm run test:market
npm run dev
```

5. Sign in at http://localhost:3000/workspace; search `BBCA` under `/workspace/stock`.
6. Manual CSV workbenches continue to accept genuine user-sourced OHLCV as an optional fallback.

## Deployed application

- App: https://market-intelligence-ai-ashnelmuhammad-5508.vercel.app
- Automatic stock lookup: https://market-intelligence-ai-ashnelmuhammad-5508.vercel.app/workspace/stock
- Vercel GitHub integration is connected to `DesertNanta/market-intelligence-ai`. Deployment Protection remains enabled.
- `NEXT_PUBLIC_SITE_URL` and Supabase public variables are configured. The private EODHD API token is **not configured** until the owner adds it.
- [Production setup and testing](docs/AUTO_STOCK_PROVIDER_SETUP.md)
- [Workspace data isolation QC](docs/WEB_WORKSPACE_PERSISTENCE_QC_20261203.md)
- [Manual screener QC](docs/MANUAL_TECHNICAL_SCREENER_QC.md)

## Data integrity and security

- EODHD returns **end-of-day historical price bars**. These are not real-time BEI quote streams and may be corrected by the provider.
- Technical interpretations are deterministic descriptions of historical data; they are **not** trade-entry signals, forecasts, profit probabilities, or investment recommendations.
- Original OHLC is unadjusted for corporate actions; compare across splits/dividends with caution. Use the last trading date to assess freshness.
- Only an authenticated user may call the on-demand market endpoint. EODHD API token stays server-side and is never sent to the browser.
- Financial-data redistribution, licensing and API quota restrictions depend on the EODHD plan.
- Never commit password, private key, token, Supabase `service_role`, broker credential, or HMAC secret.
- Gold XAUUSD spot is not equivalent to the PAXG crypto token.
- No scheduled market ingestion, automatic alerts or broker order execution has been enabled.
