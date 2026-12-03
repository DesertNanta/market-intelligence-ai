# Automatic IDX Stock Analysis — Provider Setup & QC Gate

**Created:** 2026-12-03  
**Production app:** https://market-intelligence-ai-ashnelmuhammad-5508.vercel.app/workspace/stock  
**Scope:** Automatically retrieve **historical daily BEI stock prices** by user-entered company name or symbol, without CSV. **Not** real-time Level 2, news interpretation, AI model signals, investment advice or broker execution.

## What has been implemented

- Authenticated Next.js endpoint: `GET /api/market/analyze?q=BBCA` (server-only EODHD data access, returns JSON with source, trading date, price indicators and warnings).
- A search input that accepts `BBCA`, `BBCA.JK` and company names such as `Bank Central Asia`. Direct four-character IDX symbols map to `SYMBOL.JK`. Longer company names use EODHD's official Search API restricted to `exchange=JK&type=stock`. If multiple candidates exist, the UI asks the user to choose rather than silently guessing.
- EODHD API EOD OHLCV download after authentication, using server-side key `EODHD_API_TOKEN`.
- Validation of the exchange format, calendar dates, numeric OHLC consistency, duplicate candles, volume and provider errors, bounded response sizes, HTTPS-only hard-coded origin and request timeout.
- Deterministic indicators: SMA20, EMA20/50/200, RSI14, ATR14/ATR percent, 20-session low/high, volume, previous-close change, and qualitative historical trend/momentum descriptions.
- Provenance: `EODHD`, `IDX`, `1day`, `IDR`, `UNADJUSTED_OHLC`, last exchange trading date, time retrieved and warning when the latest candle is over seven calendar days old.
- **Fail closed:** missing token, subscription denial, quota exhaustion or malformed responses produce a descriptive error, never synthetic prices or stale cached fake results.
- The existing CSV tool remains as an **optional fallback** and does not replace the automatic stock lookup.

## Critical activation: EODHD API key

As of this report, **EODHD_API_TOKEN is NOT set** in the Vercel project environment. Therefore the API code is deployed/buildable but cannot return actual BEI prices on production yet. The secret belongs to the owner of the EODHD account; do not paste it into a chat or commit it to GitHub.

1. Create an EODHD account via https://eodhd.com/ and obtain a personal API token **inside the provider's own dashboard**. Check the subscription supports historical BEI/JK stock data. EODHD lists `BBCA.JK` on its JK exchange catalog.
2. Open Vercel **Project Settings → Environment Variables** directly: https://vercel.com/ashnelmuhammad-5508/market-intelligence-ai/settings/environment-variables
3. Click **Add Environment Variable**.
4. **Key:** `EODHD_API_TOKEN` (exact spelling, no `NEXT_PUBLIC_` prefix). **Value:** the token, entered **in Vercel UI only**. **Type:** `Secret` (use the secret/encrypted option where available). **Environment:** `Production`.
5. Save, then open Vercel **Deployments** and **Redeploy** the latest successfully tested `main` deployment to apply the secret to running Functions. Adding a variable does not retroactively update already-built deployments.
6. After redeployment, open the authenticated app at `/workspace/stock` and query **BBCA**. Verify the last trading date, price currency IDR, historical EOD label, and compare with an authorized source. Try `Bank Central Asia` and confirm correct company identification.

**Do not share the token in chat, screenshots, frontend code, source-control files, PRs or tickets.** The user should report only that `EODHD_API_TOKEN` has been added and the project redeployed, plus any non-sensitive error code.

## Vendor and product limitations

- Historical **end-of-day** prices, not streaming quotes. EODHD itself warns prices can be delayed or revised; always show the exchange trading date.
- The free plan is published as **20 API calls/day with up to 1 year of EOD history**. Its exact IDX market entitlements must be tested with the account owner's key; some features/markets may need a paid plan. No costs have been authorized and no paid subscription should be purchased automatically.
- Provider OHLC is **unadjusted** for splits and dividends. Values around corporate actions may not be comparable; adjusted_close has a different definition and is not mixed into raw OHLC computations.
- Search may consume API quota; the server caches vendor GET responses with a 15-minute revalidation interval to avoid needless repeated requests, but this is **not a production-grade distributed rate limiter**.
- `EODHD_API_TOKEN` is only read on the server after Supabase `auth.getUser()`. No user account identifiers are sent to EODHD.
- A server-side LLM response and complex stock-rating/backtesting engine are not implemented. Indonesian narrative is deterministic and reflects only computed indicators. It is **not a BUY/SELL or price-target prediction**.
- Gold XAUUSD is separate, and remains on the existing manual CSV path pending an explicitly scoped provider and correct forex/spot price contract.
- Browser charting is only the last 70 actual daily close observations, not invented candlestick data.
- No database DDL, production Supabase migration, ingestion schedule, trading signals, auto alerts, provider credential logging or broker actions are introduced.

## Documentation and terms

- Official EODHD daily bars: https://eodhd.com/financial-apis/api-for-historical-data-and-volumes
- Official EODHD company search: https://eodhd.com/financial-apis/search-api-for-stocks-etfs-mutual-funds
- EODHD JK exchange listing: https://eodhd.com/exchange/JK
- EODHD current plan limitations: https://eodhd.com/help/plans
- Vercel environment variable redeployment: https://vercel.com/docs/environment-variables/managing-environment-variables

## QC Gate

Only after the owner configures the secret and production redeploy reaches READY should the assistant claim stock lookups function end-to-end on actual BEI data. Testing should verify BBCA, BBRI, wrong/ambiguous names, stale response, provider quota and real data accuracy. Until then the correct state is **implementation and mocked-API CI tested; live data provider NOT CONFIGURED**.
