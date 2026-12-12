# HFM XAUUSDc — Baseline V1 execution-cost robustness QC (2026-12-04)

**Source:** Owner-provided local Windows PowerShell output from `JALANKAN_UJI_BIAYA_HFM.bat` on 2026-12-04. The original 5-year .json.gz data and generated JSON report remain on the owner's PC; therefore these numeric results are **owner-reported**, not independently recomputed or verified here.

## Integrity and setup
- Source instrument: `HFM / XAUUSDc`; owner previously reported `AUDIT: PASS`, 354,079 M5 / 118,054 M15 / 29,565 H1 / 7,741 H4 bars.
- Strategy: FROZEN Baseline V1 M15 EMA20/50 cross, last fully closed H1 EMA50 trend, ATR14 risk.
- Method: fixed chronological 3y/1y/1y; **not rolling walk-forward optimization**; holdout is already examined.
- Existing historical recorded M15 `spreadPoints` is charged in all scenarios. '0/0' does **NOT** mean zero broker transaction cost.
- Reports use units of R, not account currency or compounding P&L.
- Historical tick-level Bid/Ask, actual slippage, commission, swaps, financing, and exact queue/fill are not modeled.

## Owner-reported output

| Scenario | Additional slippage points/side | Extra spread points | Total trades | Net R total | Holdout trades | Holdout net R | Holdout PF | Total delta R vs 10/10 |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| no_extra_costs | 0 | 0 | 1149 | -50.414 | 222 | -9.098 | 0.931 | +80.458 |
| reference_10_10 | 10 | 10 | 1151 | -130.872 | 223 | -15.414 | 0.886 | 0 |
| stress_25_25 | 25 | 25 | 1155 | -265.625 | 223 | -19.624 | 0.857 | -134.753 |

Reference 10/10 matched the previously reported Baseline V1 run: 1,151 trades and -130.872R total. This is an internal consistency check rather than independent replication.

## QC decision

**FAIL / NOT_READY_FOR_LIVE.** Negative overall Net R in *all* tested scenarios; holdout Net R negative and holdout PF < 1 in *all* scenarios. The 0/0 case retains historical spread, so even the tested optimistic scenario fails to demonstrate net positive expectancy. The 25/25 case further degrades net returns.

Transaction counts vary across scenarios (1,149 to 1,155), because entry eligibility and position outcomes are path-dependent. Therefore **do not** interpret net-R differences as simple paired per-trade trading costs.

Earlier owner-reported directional diagnosis for reference 10/10:
- Train BUY -27.977R, SELL -64.100R; validation BUY -12.410R, SELL -10.972R; holdout BUY -9.244R, SELL -6.170R.
- Holdout longest losing streak 16.
- Both sides negative in all three segments; simply suppressing SELL is not validated as an improvement.

## Next steps

1. Keep this Baseline V1 frozen and explicitly **ineligible** for any live/paper `ENTRY_READY` status. Do not silently activate.
2. Verify gap calendar (1,295 M15 >45-minute gaps reported), broker quote timezone/DST interpretation, historical spread semantics, broker instrument point/tick size and unmodeled execution costs.
3. Pre-register candidate strategy hypotheses before evaluation. Any hypothesis inspired by these inspected results is exploratory; train only using research/train periods and transparently mark all previous holdout statistics as already inspected.
4. For unbiased deployment evidence of a revised candidate, collect genuinely later market data (after 2026-12-04) in forward paper monitoring or establish another untouched independent dataset. Do not recycle 2025-2026 holdout as unseen validation.
5. Establish sample-size, drawdown, expectancy, profit factor, cost-stress, and operational freshness QC thresholds *before* evaluating a revised model. Require paper observations and out-of-sample evidence to pass before discussing any live use.

**Data security:** no personal credentials, positions, account information, historical data upload or broker orders required for this QC note.
