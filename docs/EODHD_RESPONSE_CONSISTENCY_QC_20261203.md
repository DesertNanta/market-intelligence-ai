# IDX EOD response consistency — QC record

**Date:** 2026-12-03 (Asia/Makassar)  
**Change:** PR #2 `feat/relative-volume-eod-qc`  
**Scope:** Read-only browser consistency checks of authenticated EODHD API analysis responses.

## What this verifies

`auditStockResponse(report, dailyBars)` independently recomputes from the 85 most recent displayed daily candles (or fewer when less history is present):

1. EOD/IDX/IDR/unadjusted-source metadata and candle validity/ordering.
2. Latest date, close, volume, previous close and close-to-close change.
3. Average volume of the **last** 20 sessions, including the most recent session.
4. RVOL20 using the **20 preceding** sessions (excluding the latest) as the volume denominator.
5. Previous 20-session high and low (excluding the latest), and whether the last close is ABOVE, BELOW or WITHIN that prior range.

Missing or zero reference volume never creates a synthetic RVOL figure. Short histories produce partial/incomplete results. A mismatched field produces REVIEW, not corrected data.

The feature makes **zero extra network requests** and has **no write access** to Supabase. It does not expose the EODHD token, provide stock recommendations, determine volume accumulation/distribution, or alter OHLC candles.

**Critical scope limit:** A PASS means the server's reported numbers and its displayed candles are mathematically consistent. Both originate from the same EODHD response, so PASS does **not** prove vendor accuracy, exchange correctness, or up-to-date live quotes.

## Security / deployment observations

- On 2026-12-03, a request to the protected Vercel preview `/api/market/analyze?q=BBCA` **without a Supabase user session** returned `401 AUTH_REQUIRED`, `Cache-Control: private, no-store`. This is expected; no EODHD price or valid authenticated test result was returned.
- Read-only Vercel environment **metadata** inspection showed `EODHD_API_TOKEN` targeted at **Production only**. Preview does not have that configured target; therefore do not claim that preview EODHD integration was live-tested.
- The GitHub tests include mocked, deterministic BBCA/BBRI/TLKM response contracts and deliberate data-corruption scenarios. These fixture prices **are not real market quotes**.
- Branch preview and CI statuses must be independently checked at the final PR head before moving out of draft.

## Manual provider acceptance gate (owner's authenticated browser)

1. Enable `EODHD_API_TOKEN` in Vercel **Preview** safely through Vercel's Secret UI if preview provider calls are desired. Do not reveal the token in chat, GitHub, client files, logs, or screenshots. Confirm the plan permits JK history; preview lookups count against provider quota.
2. After a preview redeploy, sign into the preview app through Supabase and visit `/workspace/stock`. Analyze `BBCA`, `BBRI`, and `TLKM` individually. Inspect `Audit internal data yang ditampilkan` and ensure no REVIEW flags.
3. Check the last trading **date**, unadjusted OHLC, volume units, and corporate-action context against an **independent authorized market source** for all three tickers. A mathematical internal PASS is insufficient.
4. Verify the preview's prior-20-session high/low and RVOL20 manually for at least one asset, using 21 consecutive **trading session** candles, excluding the most recent from the comparison range.
5. Do not merge/ship while the preview entitlement gate or independent source validation remains pending.

No database migrations, broker connections, automatic scheduling, paid subscriptions, or production config changes were performed.
