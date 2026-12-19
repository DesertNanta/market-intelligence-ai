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

## Authenticated three-ticker Preview screenshots — 2026-12-03 (latest)

**Scope:** Three owner-provided screenshots, explicitly identified by the owner as image 1 BBCA, image 2 BBRI, image 3 TLKM, showing the *lower technical-summary and internal-audit sections* of the Preview app. Unlike the earlier BBCA screenshot, these screenshots do **not** show the top-level ticker/date/closing-price panels or the displayed raw latest volume and previous-20-session average volume cards.

| Field shown in screenshot | BBCA (image 1) | BBRI (image 2) | TLKM (image 3) |
| --- | --- | --- | --- |
| EMA structure | UP (close > EMA20 > EMA50) | UP (close > EMA20 > EMA50) | DOWN (close < EMA20 < EMA50) |
| RSI14 interpretation | Neutral (30-70) | Neutral (30-70) | Neutral (30-70) |
| ATR as percentage of close | 3.15% | 2.88% | 4.10% |
| RVOL20 | 0.96× | 0.97× | 1.41× |
| Close vs 20 preceding sessions | ABOVE preceding high | WITHIN preceding range | WITHIN preceding range |
| Client audit | KONSISTEN: **8/8 PASS** | KONSISTEN: **8/8 PASS** | KONSISTEN: **8/8 PASS** |
| Automatic sharp-move anomaly flag | None displayed | None displayed | None displayed |
| Historical time gaps | Note: **9 gaps >3× median interval** | Same note | Same note |

**Conclusion:** Authenticated real-provider rendering and the *new 8-check mathematical audit* pass for all three ticker responses, as evidenced by screenshots. The previous manual QC sentence saying BBRI/TLKM preview screenshot tests were pending is now superseded. These PASS badges compare the report with its own downloaded EODHD candles and **do not independently validate market prices or volume**.

**Remaining review flags:**
- The 9 detected time gaps per ticker require calendar/provider review. They may be nontrading holidays or absent data; the screenshots cannot determine which. No sharp-move anomaly flag does not resolve this separate data-coverage note.
- The owner did **not** capture the top-level last trading date, closing price, latest OHLC candle, raw latest volume or previous-20-session reference-volume cards for BBRI and TLKM in these three screenshots. Consequently there is **no direct comparison of those values** with another provider.
- External *reference* values to compare against a subsequent capture of **2026-12-02** EOD bars: Investing.com's search result listed BBRI close IDR 3,100, volume ~233.61M; TLKM close IDR 2,070, volume ~245.00M. These are external sources, **not values visible in these screenshots**. The reference date must match the app's latest trading date before treating comparisons as valid:
  - https://www.investing.com/equities/bank-rakyat-in-historical-data
  - https://id.investing.com/equities/telkom-indones-historical-data
- Manual spot-check of the latest EODHD raw volume, preceding-20-session denominator, corporate-action context and independent 21-session price/volume history remains open.

**Release decision:** The authenticated three-ticker UI + *internal-consistency* gate is now **PASS**. The *independent data/coverage* gate is still **OPEN**; do not merge PR #2 to production on the screenshots alone.

## Final three-ticker close/volume benchmark (supersedes earlier partial gates)

**2026-12-03, owner-provided screenshots 1–3 BBCA, 4–6 BBRI, 7–9 TLKM.** All three show last exchange session 2026-12-02; authenticated EODHD response, chart, indicators and the complete eight-check internal consistency audit.

| Input/output | BBCA | BBRI | TLKM |
| --- | ---: | ---: | ---: |
| EOD date | 2026-12-02 | 2026-12-02 | 2026-12-02 |
| EOD close (IDR) | 6,175 | 3,100 | 2,070 |
| Close change | +1.65% | -0.64% | -4.17% |
| Latest traded shares | 188,730,100 | 233,606,100 | 244,996,100 |
| Previous 20-session average traded shares | 197,033,675.75 | 239,951,065 | 173,922,615 |
| Recomputed RVOL20 | 0.957857 (display 0.96×) | 0.973557 (display 0.97×) | 1.408650 (display 1.41×) |
| Close vs **preceding** 20-session range | ABOVE, high 6,150 / low 4,830 | WITHIN, high 3,200 / low 2,650 | WITHIN, high 2,250 / low 1,860 |
| Historical candles used | 239 | 238 | 239 |
| Audit result | 8/8 PASS | 8/8 PASS | 8/8 PASS |

**Independent authoritative verification — PASS for exact latest close and traded-share volume across all three.**

The **Bursa Efek Indonesia (BEI/IDX)** home page's Saham Teraktif (active equities) table, accessed 3 December 2026, lists exactly these closing prices and volumes for BBCA, BBRI and TLKM:
- BEI: https://block.idx.id/id
- BBRI issuer investor relations, updated **2 December 2026 16:14 WIB**: IDR 3,100, -0.64%, **233,606,100** shares; https://www.ir-bri.com/investment_calculator.html
- Twelve Data independent market listings display exact BBCA **188,730,100**, BBRI **233,606,100**, TLKM **244,996,100** on 2 December 2026, though some displayed OHLC prices are abbreviated: https://twelvedata.com/markets/655306/stock/idx/bbca/historical-data ; https://twelvedata.com/markets/109422/stock/idx/bbri/historical-data ; https://twelvedata.com/markets/218239/stock/idx/tlkm/historical-data
- **Vendor reconciliation footnote:** stockanalysis.com quotes different traded-share volumes for BBRI (**233,621,900**) and TLKM (**245,150,600**) on the same date. The app matches **BEI + issuer + Twelve Data**, not these alternative values. Do not describe all providers as agreeing.

**Internal mathematics checked by separate arithmetic**: last volume / prior 20 average matches the displayed rounded RVOL20 on each screenshot. The original 8/8 browser PASS means the same downloaded EODHD candles agree with server-calculated values; this is distinct from external validation.

**Calendar note (not an automatic failure)**: all screenshots show nine date intervals **greater than 3× the median day-to-day interval**. Source inspection of `apps/web/src/lib/manual-screener.ts` confirms this check is on **calendar timestamps**, without excluding weekends/official exchange holidays, so the count **cannot** be interpreted as nine missing trading sessions. Official IDX trading calendar 2026 lists numerous non-trading holidays (see announcement Peng-00171/BEI.POP/09-2025, https://www.idxcarbon.co.id/document/share/158/0a901391-a0ad-4ca5-930e-2788cb7eb27f). Without the list of individual gap dates and a full provider-session reconciliation, don't conclude they are all accounted for.

**Remaining non-blocking descriptive limitations to keep visible:** provider EOD values are not intraday live quotes; 20-session high/low and 20 individual historical volumes have **not** been independently recalculated from another licensed session-by-session data feed; latest daily open/high/low is not fully shown numerically in the screenshots (daily close and volume are proven); unadjusted data can be affected by corporate actions, including dividends. No trade-entry signals or broker actions were validated.

**QC verdict by category:**
- Authenticated real-provider retrieval, last EOD date, three ticker identities and client rendering: **PASS**.
- Server/browser maths for 8 checks and external latest close + volume (exact matched IDX): **PASS**.
- External full OHLC/20-session-series reconciliation and holiday-by-holiday gap inspection: **NOT COMPLETE**, documented limits; not evidence of a confirmed price error.
- Production release: **not authorized by this QC report**; PR #2 remains Draft pending explicit owner release approval.

## Updated secret/deployment observation

- Following the owner's change on 2026-12-03, Vercel environment **metadata only** confirms `EODHD_API_TOKEN` targets both **Production and Preview**. The owner redeployed commit `a0835fd` successfully; Vercel Preview was READY. No secret values were inspected or logged.

## Security / deployment observations

- On 2026-12-03, a request to the protected Vercel preview `/api/market/analyze?q=BBCA` **without a Supabase user session** returned `401 AUTH_REQUIRED`, `Cache-Control: private, no-store`. This is expected; no EODHD price or valid authenticated test result was returned.
- Earlier (before activation), Preview did not have the EODHD token. **This is now superseded by the updated observation above**: the owner added Preview and authenticated BBCA EOD retrieval has been demonstrated.
- The GitHub tests include mocked, deterministic BBCA/BBRI/TLKM response contracts and deliberate data-corruption scenarios. These fixture prices **are not real market quotes**.
- Branch preview and CI statuses must be independently checked at the final PR head before moving out of draft.

## Manual provider acceptance gate (owner's authenticated browser)

1. **DONE**: Owner enabled `EODHD_API_TOKEN` for Vercel **Preview** safely through its Secret UI and redeployed. Never reveal the token in chat, GitHub, client files, logs, or screenshots. Preview lookups count against provider quota.
2. **DONE for all three tickers:** BBCA, BBRI and TLKM authenticated preview screenshots each show `KONSISTEN`, with all **8** current internal checks PASS. They verify integrated rendering and mathematical consistency, not independent provider accuracy.
3. **DONE for latest close and volume on all three:** Owner provided full panels and BEI displayed exact matching latest price/volume for 2026-12-02. **PARTIAL for full OHLC and previous 20 individual trading sessions**; keep caution for unadjusted corporate actions.
4. **PARTIAL:** All three RVOL20 ratios are manually recomputed from the displayed numerator and 20-session denominator and match rounding. The 20 *individual* previous sessions and high/low have not been independently cross-checked; nine calendar-gap notices cannot on their own prove missing trading days.
5. Do not merge/ship while the preview entitlement gate or independent source validation remains pending.

No database migrations, broker connections, automatic scheduling, or paid subscriptions were performed. The only Vercel environment change was the owner's explicit addition of Preview to the existing production EODHD secret; the production token value was not changed.
