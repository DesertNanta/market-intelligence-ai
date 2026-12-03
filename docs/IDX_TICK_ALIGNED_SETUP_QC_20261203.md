# IDX 2026 Tick-aligned Conditional Entry / SL / TP — QC

**Date:** 2026-12-03  
**Branch:** `feat/idx-tick-aligned-levels` stacked on Draft PR #13 and PR #2–#12.  
**Release:** development only; no Production merge/deploy.

## Regulatory source

Indonesia Stock Exchange's public trading mechanisms refer to Regulation II-A **Kep-00158/BEI/10-2026**, effective **20 October 2026**. The Regular and Cash Market trade price fractions are:

| Previous closing price IDR | Tick IDR |
| --- | --- |
| Below Rp200 | Rp1 |
| Rp200 to below Rp500 | Rp2 |
| Rp500 to below Rp2,000 | Rp5 |
| Rp2,000 to below Rp5,000 | Rp10 |
| Rp5,000 and above | Rp25 |

The tick price group applies for a full exchange session and switches on the **following session** if the prior close changes bands.

Primary public source: https://www.idx.co.id/id/produk-layanan/jam-dan-mekanisme-perdagangan

The source also specifies **1 round lot = 100 shares** for Regular/Cash Market; the existing risk module already rounds lot size accordingly.

## Implementation

- `idx-tick-size.ts` encodes only the official tick bands and returns a transparent policy object: `IDX_REG_II_A_KEP_00158_2026`, `PREVIOUS_CLOSE_NEXT_SESSION_FIXED`.
- IDX daily EOD `ConditionalTradePlan.mainSetup` now aligns its reference Entry, Stop Loss, TP1, TP2 to whole tick multiples. For BUY, breakouts and targets round **up**, and stop rounds **down**, which does not understate the theoretical stop distance. The hypothetical bearish breakdown/exit alert rounds **down**. The comparison is with **previous close's** tick band, not the price band's current intraday crossing.
- For each tick-aligned plan, `riskPerUnit` and actual resulting `rewardRisk1`, `rewardRisk2` are recomputed from aligned levels. These can be **greater than** the nominal 1.5R and 2.5R; the UI displays actual ratios instead of blindly showing fixed 1.5R/2.5R labels.
- XAUUSD remains USD/troy ounce floating EOD reference, **not** rounded to Indonesian share tick units.
- Stock SELL still means **exit an owned position**, never opens an unauthorized short.
- No additional vendor, API key, database migration or order route is introduced.

## Explicit limitations

- Fractional IDX closing values from provider may indicate corporate action/inconsistent candles. Existing quality vetoes remain and require further vendor scrutiny.
- Aligning a theoretical price to a valid fraksi **does not prove** that it is accepted by JATS or broker. **ARA/ARB, intraday maximum price changes, tick-collar rejection, suspended trading, special monitoring/acceleration boards, liquidity and fill conditions remain unmodeled.**
- Certain regulatory ARA/ARB thresholds were adjusted again in October 2026 and may have end-of-year review. This change **does not** attempt to apply the temporary ARA/ARB limits to all issuers or future years.
- The XAUUSD/IDX BUY/SELL signals remain EOD conditionals and are **not guaranteed profitable or real-time**.

## QC checks

- [ ] GitHub Actions API and web lint/TS/unit tests/build/runtime smoke PASS.
- [ ] Unit test tick band boundaries: 1/199/200/498/500/1995/2000/4990/5000/20,000.
- [ ] Unit test conservative tick directions, positive prices and unsupported tick vetoes.
- [ ] Unit test IDX BUY Entry/SL/TP 100% tick-aligned, actual R math and bearish exit-only.
- [ ] Unit test XAUUSD unaffected and older conditional plans/backtests remain valid.
- [ ] Preview deploy READY on exact branch HEAD; unauthorized endpoint returns 401.
- [ ] Authenticated BBCA/BBRI/TLKM spot-check against their last EOD close, valid tick band, and broker order-book rules.

**No Production merge until parent PRs receive explicit QC and release approval.** Passing CI does not replace independent data verification.
