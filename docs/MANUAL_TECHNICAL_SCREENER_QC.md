# Market Intelligence AI — Manual Multi-CSV Technical Screener QC

**Date:** 2026-12-03 (Asia/Makassar)  
**Environment:** Next.js frontend, Vercel production, private Supabase-backed workspace  
**Scope:** Offline-in-browser, user-uploaded OHLCV technical comparison. **No market data ingestion, signal engine, broker order execution or new Supabase migration.**

## Why the new feature was built

The initial `/workspace/scanner` page was a nonfunctional readiness placeholder. The user completed bidirectional workspace isolation tests and authorized continued development. This development changes the scanner into a functional **technical regime screener** without pretending live or AI data services exist.

## What is implemented

- `apps/web/src/lib/manual-screener.ts` — deterministic indicator interpretation on top of already validated `market-csv.ts`; returns classifications and quality observations.
- `apps/web/src/components/manual-technical-screener.tsx` — client-only upload for **1–8 .csv files**, each **max 3 MB/10,000 candles**, with per-file validation, a comparison table, status filters and quality notes. Files are read by `File.text()` **in the browser** and are not posted to an API or saved to Supabase.
- `apps/web/src/app/workspace/scanner/page.tsx` — authenticated server-rendered workspace page now shows the new local screener plus an explicit badge that live feeds and AI-generated signals are unavailable.
- `apps/web/tests/manual-screener.test.mjs` — additional cases for upward/downward/flat trend, RSI, gap detection, missing volume, insufficient data, timestamp ordering and no BUY/SELL output.
- `apps/web/package.json` — existing `npm run test:market` now runs both the original OHLCV parsing/math suite and the screener suite; CI already invokes this command.

## Classification contract (technical observations only)

- `UP`: `last close > EMA20 > EMA50`.
- `DOWN`: `last close < EMA20 < EMA50`.
- `MIXED`: at least 50 candles, but neither ordering condition holds.
- `INSUFFICIENT`: fewer than 50 candles; EMA50 not available.
- RSI14: `HIGH` at or above 70, `LOW` at or below 30, `MID` otherwise; insufficient if not calculable.
- ATR14%: calculated `ATR14 / last close × 100`; the **instrument's own** percent volatility measure, **not a cross-currency ranking**.
- Large-gap observation: positive consecutive UTC candle intervals above 3× their median. Gaps may reflect weekend, holiday, closed exchange session or missing rows. Neither gap detection nor file format validation proves provider authenticity.

**No trade directions, confluence score, entry, exit, stop loss, profit target, model forecast or historical win rate are generated.** Analysis is descriptive and not a recommendation to buy or sell. File names become **unverified instrument labels**; the user must independently verify ticker, timestamp/timeframe, currency, completeness, source provider and usage rights. Spot XAUUSD is never substituted with PAXG.

## Test evidence

**[GitHub Actions CI — SUCCESS](https://github.com/DesertNanta/market-intelligence-ai/actions/runs/47020224101)** on commit `c9d4ddd9196d6a47084d557c581765563b9caea5`:

- **27 frontend quantitative tests PASS**, zero failed, covering both the OHLCV parsing/math suite and the screener interpretation.
- Web eslint, TypeScript typecheck, Next.js production build and runtime smoke PASS.
- Runtime smoke continues to verify that anonymous users cannot open any of seven protected workspace routes.
- Backend API tests PASS.

**Vercel production**: GitHub→Vercel automatic deployments now work. Exact commit `c9d4ddd9196d6a47084d557c581765563b9caea5` produced deployment `dpl_DHMeWqMjzNMLJwWFdft5ry6UGps4` in **READY** state. This is the tested implementation with the new scanner and its 27-test package script.

Production base URL: https://market-intelligence-ai-ashnelmuhammad-5508.vercel.app  
Scanner route: https://market-intelligence-ai-ashnelmuhammad-5508.vercel.app/workspace/scanner

**Important test limitation:** CI used synthetic fixtures to verify math only. This does not mean synthetic prices were added to app UI/DB. The scanner has not yet undergone a *signed-in, real-file* user acceptance test on the protected Vercel domain.

## Workspace QC closure and live DB safety

Earlier signed-in user testing confirmed two-way account visibility isolation: A's data did not appear in B and B's own watchlist input did not appear in A. Database aggregation independently observed two distinct `public.app_settings` data owners and an unchanged `auth.uid() = user_id` RLS policy. See `docs/WEB_WORKSPACE_PERSISTENCE_QC_20261203.md`.

No application-owned Supabase SQL or migrations were added for this screener. Ingestion, cron jobs, webhook sends, trading signals and brokerage connections remain **not active**. Existing four migration records remain unchanged.

## Next milestones (not claimed as delivered)

1. Signed-in user acceptance: import 2–3 **legitimately sourced historical CSV** files from BEI and/or XAUUSD; confirm correct timeframe, values, file validation, filters and performance on mobile.
2. Data-provider feasibility and licensing analysis (BEI and XAUUSD separate), with written API contracts and security tests; avoid turning on provider ingestion without authorization.
3. Harden downstream historical data versioning, provider audit, unit/timezone/corporate-action correctness, data gaps, source freshness and caching.
4. Only then build and backtest properly validated strategy modules and risk veto. Risk flags and descriptive classification must not be mislabeled as AI advice.
5. Production release controls: consider CI-gated deployment rather than automatically deploying main before tests finish. Review Supabase leaked-password-protection warning separately.

**QC verdict:** PASS for offline local screener code, mathematical and build tests, and READY production deployment. **Real CSV user acceptance test pending.**
