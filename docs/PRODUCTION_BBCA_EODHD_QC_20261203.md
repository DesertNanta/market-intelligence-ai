# Production BBCA EODHD integration — screenshot-based QC

**Date:** 2026-12-03 (Asia/Makassar)  
**Environment:** Production Vercel, Supabase-authenticated Next.js stock-analysis route  
**Status:** **PASS — real user-observed authenticated BBCA.JK EOD query and indicator rendering.** Full-feed validation, market-wide provider reliability, and trading-grade data-quality QC remain OPEN.

## User evidence

The user shared two screenshots showing the authenticated production application rendered these values without CSV:

| Field | Observed screenshot |
|---|---|
| Instrument | `BBCA.JK` |
| Source | EODHD · JK · EOD, historical daily data (not live) |
| Last trading date | 2026-12-02 |
| Most recent close | IDR 6,175 |
| Return vs previous candle | +1.65% |
| History count | 239 historical candles |
| SMA20 / EMA20 / EMA50 / EMA200 | 5,635 / 5,721.43 / 5,705.71 / 6,313.10 |
| RSI14 / ATR14 / ATR% | 67.64 / IDR 194.72 / 3.15% |
| 20-session low / high | 4,990 / 6,200 |
| Quality warnings | 9 gaps above 3× median elapsed calendar interval |

The screenshot verifies working end-to-end UI data rendering for **BBCA only** under the user's authenticated session; it does not independently verify all raw provider OHLC bars, indicator arithmetic, corporate-action adjustments, ticker-name resolution, provider terms or overall real-time freshness.

## Independent plausibility crosschecks

- Other independent dated market pages also quote **BBCA close IDR 6,175 on 2026-12-02, +1.65%**:
  - https://journalarta.com/saham/bbca/
  - https://idxbubbles.com/saham/BBCA
- An abrupt decline in the user's late-October chart should not automatically be called fabricated: independent October histories include **October 14 around IDR 6,125** and **October 30 around IDR 4,980**. Reporting documents notable broad-market pressure and sharp bank-stock losses in October 2026:
  - https://finance.yahoo.com/quote/BBCA.JK/history/
  - https://keuangan.kontan.co.id/news/ihsg-anjlok-349-saham-bbca-bbri-bmri-dan-bbni-kompak-merah
- EODHD explains that the standard EOD `open/high/low/close` are **unadjusted**, while `adjusted_close` uses corporate actions. Mixing raw OHLC with adjusted close is not valid:
  - https://eodhd.com/help/methodology
  - https://eodhd.com/financial-apis/api-for-historical-data-and-volumes

**Caveat:** Independent observations support the screenshot's most recent close, but do not constitute a full exchange-certified audit of all 239 candles. The chart's large price move may reflect real market conditions or other data issues; do not silently “correct”/fill historical prices without dated evidence.

## Operational verification

- `EODHD_API_TOKEN` exists as a **sensitive** environment variable targeting Production, verified by Vercel **variable metadata only**. No token value was retrieved or logged.
- After adding the key, the user redeployed. The newer Vercel Production deployment `dpl_HadTWHot8S4G8mBp4muRW7BNiWXc` is **READY** (same tested source SHA as previous production snapshot), and postdates the secret's creation.
- Prior anonymous endpoint check returned HTTP 401; no unauthenticated provider call should run.
- No runtime errors were listed for `/api/market/analyze` in the latest checked window. No filtered request-path logs were available in that window, so do not claim a provider-request log proves a 200. The user's authenticated screenshot is the actual positive-result evidence.
- No database migration, scheduled ingestion, notifications, brokerage orders or AI-generated price targets were enabled by this review.

## Grounded technical interpretation (descriptive, not advice)

- Close 6,175 > EMA20 5,721.43 > EMA50 5,705.71: **short/medium EMA structure positive** under the app's stated rule.
- Close remains **below EMA200 6,313.10** by about **2.19%**, so the long-horizon interpretation is not uniformly positive.
- RSI14 67.64 is high within the app's stated **30–70 neutral band**, relatively near 70.
- Close is 25 IDR (approximately **0.40%**) below the displayed 20-session high 6,200. This level is descriptive, not a guaranteed resistance or execution signal.
- Nine calendar-time gaps >3× median need exchange-session/holiday context; treating them as confirmed missing data is unjustified.

## QC closure and remaining actions

**PASS:** Secure token configured without chat exposure; deployed authenticated BBCA lookup retrieved actual market EOD data; provider/date/price and calculated metric cards populated; latest close agrees with selected independent dated references.

**OPEN:** Fetch-and-compare independent daily OHLC history for the same dates; test `BBRI` and `TLKM`; test full company-name resolution and ambiguous matches; verify quota, rate limits, data timestamps/time zones, dates around market holidays and corporate actions; establish data-quality anomaly classifications. Trading-signal validation, risk veto, AI natural-language inference, XAUUSD provider, real-time streams and provider licensing checks are separate later stages.

**Do not describe this as a live trading signal service.** The observed state is a functional on-demand **historical EOD** stock analyst. 
