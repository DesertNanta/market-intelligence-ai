# Market Intelligence AI

Personal-use market research workspace for Indonesian equities (IDX/BEI) and gold XAUUSD. The application includes Supabase-authenticated private watchlists, an analysis journal, configurable preferences, a client-only CSV workbench, and a **new automatic stock-by-name historical analysis feature**. It does **not** fabricate prices, generate verified BUY/SELL signals, or execute broker orders.

## Current release candidate status — 2026-12-12

The active feature branch adds a **single [Decision Desk](http://localhost:3000/workspace/desk)** that combines authenticated IDX analysis, local HFM XAUUSDc read-only research, and official no-subscription US high-impact release schedules (BLS/Federal Reserve, plus verified BEA/Census supplements).

On Windows with the preconfigured local supervisor already running, simply double-click **`BUKA_MARKET_INTELLIGENCE.bat`**. This opener never starts/restarts the MT5 paper engine. If the website is not running, use the existing supervised START launcher once.

- **IDX:** genuine EODHD price history, technical screening above Rp50, volume/RVOL filters, signed Supabase account cache, strict fundamental confirmation for conditional BUY; WATCH-only near misses are labeled WAIT. The current EODHD subscription rejected the Fundamental API for UNTR; every WATCH candidate now links to the free official IDX annual financial report portal as a manual evidence source. The portal is not auto-parsed, so it is never treated as a verified Fundamental PASS.
- **Gold:** locally validated HFM MT5 bid/ask, completed M5/M15/H1/H4 bars, experimental M5 research signals, append-only outcome audits and paper simulation (no live MT5 orders).
- **US high-impact calendar (free official sources):** CPI/NFP/PPI dates and Eastern release times from BLS official iCalendar or monthly list, FOMC meeting dates from Federal Reserve. Conversion to WITA respects New York DST. A FOMC meeting date conservatively blocks the full New York day because exact statement time is not verified. No forecast or actual economic number is invented. Government BEA schedules optionally add PCE and national GDP, while US Census optionally adds Advance Retail Sales. When any of these sources is missing or unverified, the news gate must not claim complete coverage; unexpected events remain out of scope. If official feeds are blocked/stale or coverage is insufficient, entry suggestions are suppressed.
- **Research guardrails:** no auto order, no credible after-cost forward profitability yet, no live broker execution/settlement or real-time macro release guarantee. The app is **decision-support RC, not live-trading-ready**.
- **Changes remain in Draft PR #39** until Windows browser QC and provider entitlements are checked. No Production merge or live trade permission.

See [Decision Desk RC acceptance notes](docs/MARKET_DECISION_DESK_RC_20261212.md) and [free official-source manual-execution RC](docs/FINAL_MANUAL_DECISION_RC_OFFICIAL_SOURCES_20261212.md).

## Historical project status — 2026-12-03

- ✅ Supabase Auth login and private workspace routes; manual user-tested two-account read isolation, persistence and deletion.
- ✅ Responsive dashboard, watchlist, journal, settings, stock/gold CSV analysis, and manual multi-CSV screener.
- ✅ Deterministic candle/indicator calculations: SMA, EMA20/50/200, RSI14, ATR14, 20-session high/low.
- ✅ New `/workspace/stock` query interface: enter `BBCA`, `BBCA.JK`, `Bank Central Asia` or `Analisa saham BBCA`. Name search uses EODHD's JK equities API. Ambiguous results require the user to select the exact ticker.
- ✅ New authenticated server endpoint `/api/market/analyze`; EODHD historical prices fetched **only on the server** after authentication, validated before analytics and labeled with source, last trading date and staleness. No CSV is required for this path.
- ✅ The owner has configured the server-only `EODHD_API_TOKEN` in **Production** and reported a successful authenticated real-history lookup for BBCA. Provider coverage and accuracy for other tickers still require manual validation. **Preview does not have this secret configured** (read-only environment metadata check on 2026-12-03), so a production key must never be presumed active there.
- ✅ GitHub Actions tests for offline parser, technical interpretation and mocked provider data; Next.js production build and private-route smoke. Vercel deploys automatically from GitHub `main`.
- 🧪 **PR #2, not production:** RVOL20, preceding 20-session high/low context, and browser-only response consistency audit (no extra API calls); fixture tests cover BBCA, BBRI and TLKM. Preview's authenticated real-provider QC remains gated by its separate EODHD secret and independent quote validation.
- ⏳ No streaming real-time market feed, auto-updating cron, predictive LLM, validated trading signals, macro-news risk veto, backtest, risk sizing or broker connectivity yet. The full PRD is not implemented.
- ⏳ XAUUSD remains available in CSV mode; this EOD provider integration is **IDX stocks only**.

**[EODHD provider setup and QC](docs/AUTO_STOCK_PROVIDER_SETUP.md)** · **[Response consistency QC](docs/EODHD_RESPONSE_CONSISTENCY_QC_20261203.md)**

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
- `NEXT_PUBLIC_SITE_URL` and Supabase public variables are configured. The EODHD token has been configured by the owner for **Production** and is intentionally server-only; it is **not configured for Preview**. Never commit or display the token.
- [Production setup and testing](docs/AUTO_STOCK_PROVIDER_SETUP.md)
- [Workspace data isolation QC](docs/WEB_WORKSPACE_PERSISTENCE_QC_20261203.md)
- [Manual screener QC](docs/MANUAL_TECHNICAL_SCREENER_QC.md)

## Data integrity and security

- EODHD returns **end-of-day historical price bars**. These are not real-time BEI quote streams and may be corrected by the provider.
- Technical interpretations are deterministic descriptions of historical data; they are **not** trade-entry signals, forecasts, profit probabilities, or investment recommendations.
- EOD charts display actual provider OHLC candles for daily history and derived weekly bars. PR #2 adds mathematical response consistency checks; passing those checks does **not** independently confirm the vendor's prices.
- Original OHLC is unadjusted for corporate actions; compare across splits/dividends with caution. Use the last trading date to assess freshness.
- Only an authenticated user may call the on-demand market endpoint. EODHD API token stays server-side and is never sent to the browser.
- Financial-data redistribution, licensing and API quota restrictions depend on the EODHD plan.
- Never commit password, private key, token, Supabase `service_role`, broker credential, or HMAC secret.
- Gold XAUUSD spot is not equivalent to the PAXG crypto token.
- No scheduled market ingestion, automatic alerts or broker order execution has been enabled.
