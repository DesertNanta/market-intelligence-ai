# IDX On-demand Comparison — QC & limitations

**Date:** 2026-12-03  
**Branch:** `feat/limited-idx-auto-scanner` branched from PR #4, which depends on PR #3 and PR #2.

## Purpose
Add a narrow, safe step towards the 800+ IDX scanner PRD requirement. Existing authenticated `/api/market/analyze?q=...` works for a single ticker. This UI permits **2–5 user-chosen unique 4-character IDX tickers** on each button click and displays EOD close, last trading date, daily change, EMA regime, RSI14, RVOL20 and the explicitly non-actionable `WAIT` status.

## Data source and safety
- No CSV, no new market vendor, no invented price and **no new backend endpoint**. Each symbol is queried through the *same authenticated* single-stock endpoint, sequentially. Calls use `cache: no-store`; the existing provider's server fetch cache may still apply.
- Client rejects duplicates, invalid tickers, under 2 or over 5 entries and inputs longer than 200 characters **before** contacting the endpoint.
- Network/provider error is shown for that symbol; zero fallbacks to mock prices. On 429, quota-related errors or 401, stop iterating remaining symbols. No retries and no background polling.
- Auth/session protections remain the existing Supabase controls; comparisons are not stored or shared between users.
- No "best stock" ranking or BUY/SELL label: the research confluence remains `WAIT`, reflecting absent required fundamental and macro sources.
- This is **not the PRD's full-universe 800+ exchange scanner**; bulk data licensing, a job queue, cost limits, ingestion cache, scheduling, model validation and per-account rate limits remain unimplemented.

## QC criteria
- [ ] CI Node tests enforce bounded inputs/duplicates; all existing market analysis tests pass.
- [ ] CI lint, TypeScript typecheck, Next production build and private login smoke pass.
- [ ] Vercel Preview ready at final SHA and unauthenticated API still returns 401.
- [ ] Authenticated user compares BBCA/BBRI/TLKM, checks date, source and price against single-stock page; provider response errors do not produce fabricated data.
- [ ] Release approval follows PR #2 → PR #3 → PR #4 → this PR, in that order. No merge to `main` now.

No database migrations, secrets updates, market-data subscriptions or brokerage actions.
