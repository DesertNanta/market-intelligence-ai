# IDX EOD response consistency — QC record

**Date:** 2026-12-03 (Asia/Makassar)  
**Change:** PR #2 `feat/relative-volume-eod-qc`  
**Scope:** Read-only browser consistency checks of authenticated EODHD API analysis responses.

## What this verifies

`auditStockResponse(report, dailyBars)` independently recomputes from the 85 most recent displayed daily candles (or fewer when less history is present):

1. EOD/IDX/IDR/unadjusted-source metadata and candle validity/ordering.
2. Latest date, close, volume, previous close and close-to-close change.
3. Average volume of the **last** 20 sessions, including the most recent session.
4. The displayed RVOL20 reference volume: arithmetic mean of the **20 preceding** sessions (excluding latest).
5. RVOL20 = latest session volume / that preceding-20-session average, when the denominator is positive and volumes are known.
6. Previous 20-session high and low (excluding the latest), and whether the last close is ABOVE, BELOW or WITHIN that prior range.

Missing or zero reference volume never creates a synthetic RVOL figure. Short histories produce partial/incomplete results. A mismatched field produces REVIEW, not corrected data.

The feature makes **zero extra network requests** and has **no write access** to Supabase. It does not expose the EODHD token, provide stock recommendations, determine volume accumulation/distribution, or alter OHLC candles.

**Critical scope limit:** A PASS means the server's reported numbers and its displayed candles are mathematically consistent. Both originate from the same EODHD response, so PASS does **not** prove vendor accuracy, exchange correctness, or up-to-date live quotes.

## Authenticated BBCA Preview acceptance — 2026-12-03

**Status:** PASS for live-provider integration, authenticated browser rendering and internal consistency; **PARTIAL** for independent market-source comparison; BBRI and TLKM still pending.

Two screenshots supplied by the owner in the app conversation showed a successful **authenticated EODHD Preview** `BBCA.JK` response:

- EOD date `2026-12-02`; close **IDR 6,175**; daily change **+1.65%**; **220** historical bars used for analysis.
- RVOL20 **0.96×**, previous 20-session high **IDR 6,150**, low **IDR 4,830**; summary classified latest close ABOVE prior high.
- The client audit banner **KONSISTEN** and all **7** original consistency checks **PASS**. No automatic anomaly flags were displayed. This confirms agreement only between the returned report and its own OHLC bars, not vendor accuracy.
- Independent historical close and daily change *match* Investing.com (2 Dec 2026: close 6,175; prior close 6,075; +1.65%) and IDNFinancials (+100; +1.65%):
  - https://id.investing.com/equities/bnk-central-as-historical-data
  - https://www.idnfinancials.com/id/BBCA/PT-Bank-Central-Asia-Tbk
- Investing.com separately reported 2 Dec 2026 OHLC **open 6,075 / high 6,200 / low 6,025 / close 6,175**, volume **188.73M**. The owner's screenshots do not show raw EODHD volume or latest OHLC tooltip, so independent **volume** and full OHLC match are **not yet proven**.
- The preceding-20-session high/low and RVOL reference-volume baseline have not been externally compared session by session. The source's 188.73M volume alone does not establish the 20-session denominator.
- Follow-up code on this branch adds display of raw latest EODHD volume and reference prior-20 volume plus a new internal audit check. **These additions require fresh CI and a new Preview redeploy**, so the screenshots apply to the previous tested Preview version.

This manual evidence closes only the BBCA authenticated lookup/rendering gate, not the full 3-ticker independent-source gate.

## Updated secret/deployment observation

- Following the owner's change on 2026-12-03, Vercel environment **metadata only** confirms `EODHD_API_TOKEN` targets both **Production and Preview**. The owner redeployed commit `a0835fd` successfully; Vercel Preview was READY. No secret values were inspected or logged.

## Security / deployment observations

- On 2026-12-03, a request to the protected Vercel preview `/api/market/analyze?q=BBCA` **without a Supabase user session** returned `401 AUTH_REQUIRED`, `Cache-Control: private, no-store`. This is expected; no EODHD price or valid authenticated test result was returned.
- Earlier (before activation), Preview did not have the EODHD token. **This is now superseded by the updated observation above**: the owner added Preview and authenticated BBCA EOD retrieval has been demonstrated.
- The GitHub tests include mocked, deterministic BBCA/BBRI/TLKM response contracts and deliberate data-corruption scenarios. These fixture prices **are not real market quotes**.
- Branch preview and CI statuses must be independently checked at the final PR head before moving out of draft.

## Manual provider acceptance gate (owner's authenticated browser)

1. **DONE**: Owner enabled `EODHD_API_TOKEN` for Vercel **Preview** safely through its Secret UI and redeployed. Never reveal the token in chat, GitHub, client files, logs, or screenshots. Preview lookups count against provider quota.
2. **BBCA DONE** on tested earlier preview commit. **BBRI and TLKM pending**: sign in, analyze individually, and inspect `Audit internal data yang ditampilkan`; ensure there are no unexpected REVIEW flags. Repeat BBCA after new volume-visibility code redeploy.
3. Check the last trading **date**, unadjusted OHLC, volume units, and corporate-action context against an **independent authorized market source** for all three tickers. A mathematical internal PASS is insufficient.
4. Verify the preview's prior-20-session high/low and RVOL20 manually for at least one asset, using 21 consecutive **trading session** candles, excluding the most recent from the comparison range.
5. Do not merge/ship while the preview entitlement gate or independent source validation remains pending.

No database migrations, broker connections, automatic scheduling, or paid subscriptions were performed. The only Vercel environment change was the owner's explicit addition of Preview to the existing production EODHD secret; the production token value was not changed.
