# Automatic IDX Stock Lookup — Implementation & QC

**Date:** 2026-12-03  
**Repository:** https://github.com/DesertNanta/market-intelligence-ai  
**Production:** https://market-intelligence-ai-ashnelmuhammad-5508.vercel.app/workspace/stock  
**Decision:** Code and mocked-provider tests **PASS**; live EODHD data **NOT CONFIGURED**.

## User request

Make the Market Intelligence AI application analyze Indonesian stocks automatically without manually uploading CSV. Users should be able to enter ticker or company name, e.g. `BBCA`, `Bank Central Asia`, `Analisa saham BBCA`.

## Implemented scope

- EODHD `/api/eod/SYMBOL.JK` server-only adapter; fixed HTTPS provider origin, stock code allowlist, bounded results, response type guards, 9-second timeout and 15-minute fetch revalidation.
- EODHD Search API restricted to `exchange=JK` + `type=stock` for company names; ambiguous results require explicit ticker selection.
- Authenticated Next.js `/api/market/analyze?q=...` route. Anonymous users receive HTTP 401 *before* any provider call.
- Automatic historical technical analysis: previous-close change, SMA20, EMA20, EMA50, EMA200, RSI14, ATR14 and ATR%, 20-day low/high, source provenance, stale-data (>7 calendar days) flag and non-predictive Indonesian narrative.
- `/workspace/stock` search UI with enter-to-analyze, suggestions, candidate selection, source/last trading date, 70-bar genuine-provider closing-price chart and indicator results. The old CSV analysis remains **optional**, not required for stock lookup.
- Dashboard stock link and provider activation status.
- `apps/web/.env.example` includes `EODHD_API_TOKEN=` as a blank **server-only** variable. Real secrets are never stored in the repo.

## Security, correctness and scope constraints

- Live price numbers **never fall back** to demo, mock, unofficial Yahoo scraping, or LLM-generated values. All data must come from a validated actual EODHD response, or a clear error is shown.
- No arbitrary URL/proxy requests. Parsed company input rejects slash/path syntax; only `*.JK` exchange data and valid positive OHLC can pass.
- Invalid dates, duplicate bars, negative values, bad volume, future bars, unexpected response format, non-JSON errors, quota/permission problems and missing token are rejected.
- Provider API token is server-side only. No `NEXT_PUBLIC_EODHD...`, no token in output, browser code, error body or GitHub sources.
- Results are **historical EOD**, not live quotes or 1-minute scalping candles. Price/date and delayed-data limitations are explicit.
- Corporate-action adjustments are *not* mixed with raw OHLC. Splits/dividends may distort cross-period comparisons.
- No AI-LLM, automated BUY/SELL or risk/entry/SL/TP engine is claimed. This is **deterministic market data analysis**.
- No new Supabase migration, scheduler, live-data bulk backfill, notification, provider integration for XAUUSD or broker execution was introduced.

## Test evidence

GitHub Actions:
- **[CI for automatic price feed and auth guards — SUCCESS](https://github.com/DesertNanta/market-intelligence-ai/actions/runs/47022012475)**
- Frontend tests: **41 PASS / 0 FAIL**, including 14 EODHD provider tests and 27 existing CSV/screener tests. All provider fixtures are synthetic *in tests only*.
- Next.js lint, typecheck, production build and runtime smoke PASS. Runtime smoke verifies unauthenticated `/api/market/analyze?q=BBCA` returns HTTP 401 and does not reach EODHD.
- Python API tests PASS (unchanged backend baseline).
- Follow-up commits refined the UI, improved output summaries, and broadened Indonesian query prefixes. Check the latest CI before claiming final release.

**Important acceptance limit:** there is currently **no `EODHD_API_TOKEN` in Vercel Production** (verified by inspecting **variable names only**, not values). No live vendor API call was made from the production application in this phase. Do not claim that BBCA historical prices are already returned end-to-end. The code correctly reports `PROVIDER_NOT_CONFIGURED` (503) in that state.

## Required user action (safe)

Follow [AUTO_STOCK_PROVIDER_SETUP.md](AUTO_STOCK_PROVIDER_SETUP.md):

1. Register/get personal EODHD token in vendor dashboard (do not reveal to assistant).
2. Add **EODHD_API_TOKEN** as `Secret` in Vercel `market-intelligence-ai` → Settings → Environment Variables → **Production**.
3. Redeploy latest successfully tested `main` build.
4. From an authenticated session, query `BBCA` or `Bank Central Asia` and check actual data and last trading date. Free tier might limit dates/calls or JK entitlements; a paid plan must not be purchased without an explicit user decision.

## Future QC / operational safeguards

- Signed-in real-provider successful request and negative quota/plan tests (required after token activation).
- Check vendor coverage/licensing and company identity, data type, corporate actions and market holidays.
- Consider a distributed per-user API quota/rate limiter before opening account access widely; server-side response revalidation reduces repetition but isn't a security rate limit.
- CI-gated production deployment/promotion (current Vercel Git integration auto-builds from every main push).
- Extend independently to licensed XAUUSD spot data and intraday feeds if/when correctly authorized.
- LLM-generated explanation should be added only after price evidence, retrieval safeguards, response grounding and risk-control testing are complete.

**QC verdict:** Implementation PASS with source-specific integration gate; **no claim of live market readiness until the owner securely supplies a working production data-provider token and tests successful retrieval**.

## Vendor reference

- https://eodhd.com/financial-apis/api-for-historical-data-and-volumes
- https://eodhd.com/financial-apis/search-api-for-stocks-etfs-mutual-funds
- https://eodhd.com/exchange/JK
