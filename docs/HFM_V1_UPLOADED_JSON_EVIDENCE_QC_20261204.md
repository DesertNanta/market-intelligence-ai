# MARKET INTELLIGENCE AI — HFM XAUUSDc V1 EVIDENCE REVIEW AND V2 GATE

**QC date:** 2026-12-04 | **research state:** `BASELINE_V1_REJECTED` / `V2_EXPLORATORY_ONLY`

## Provenance and integrity

Read directly from two user-uploaded local outputs:
- `HFM_XAUUSDc_diagnosis.json` (`DIAGNOSTIC_ONLY`)
- `HFM_XAUUSDc_cost_sensitivity.json` (`RESEARCH_ONLY`, `modelFrozen: true`)

The full compressed five-year candle file and the per-trade execution log from the raw backtest were **not supplied**. These uploaded summaries are sufficient for aggregated failure-mode analysis but **not** independent price/strategy reproduction, tick-by-tick broker execution verification, real cost verification, or developing a new simulated strategy inside GitHub without new local runs.

The source metadata identifies HFM `XAUUSDc`, not generic `XAUUSD`, reference point `0.01` and chronological split 2021-12-04→2024-12-04 (train), 2024-12-04→2025-12-04 (validation), 2025-12-04→2026-12-04 (holdout). All data and results are broker-specific. These source metadata / dates are not proof that all missing intraday bars have been independently ruled out.

## Verified reported measures from the JSON summaries

At reference assumptions (additional slippage **10 points per side**, extra spread **10 points**, on top of recorded bar spread):

| Measure | Whole 5y | 3y train | 1y validation | 1y holdout |
|---|---:|---:|---:|---:|
| Trades | 1,151 | 709 | 219 | 223 |
| Win rate | 33.97% | 33.43% | 33.79% | 35.87% |
| Net R | -130.872 | -92.076 | -23.382 | -15.414 |
| Expectancy R/trade | -0.1137 | -0.1299 | -0.1068 | -0.0691 |
| Profit factor | 0.818 | 0.794 | 0.830 | 0.886 |
| Max drawdown R | 143.469 | 94.646 | 25.337 | 36.652 |
| Longest loss streak | 16 | 12 | 10 | 16 |

One should not add drawdowns across independently summarized partitions to reconstruct total drawdown.

### Directional returns (reference 10/10)

| Period | BUY trades | BUY net R | BUY PF | SELL trades | SELL net R | SELL PF |
|---|---:|---:|---:|---:|---:|---:|
| Train | 373 | -27.977 | 0.879 | 336 | -64.100 | 0.704 |
| Validation | 128 | -12.410 | 0.843 | 91 | -10.972 | 0.811 |
| Holdout | 110 | -9.244 | 0.859 | 113 | -6.170 | 0.911 |

Neither a BUY-only nor a SELL-only V2 should be inferred to be good: both sides lose in each slice.

### Exit classification (reference 10/10)

| Exit reason | Count across all periods | Net R across all periods |
|---|---:|---:|
| STOP | 662 | -678.230 |
| TARGET | 261 | +515.317 |
| GAP_OPEN | 151 | +6.433 |
| TIME_EXIT | 74 | +28.717 |
| BOTH_STOP_FIRST | 3 | -3.108 |

Rounded category totals can differ by 0.001R from total. These are **post-outcome categories**, not tradable pre-entry predictors. No claim that modifying stop width or avoiding STOP trades is beneficial follows from this table.

### Cost stress, model unchanged

| Scenario | Slippage points per side | Extra spread points | Trades | Net R | Holdout net R | Holdout PF |
|---|---:|---:|---:|---:|---:|---:|
| 0/0 | 0 | 0 | 1,149 | -50.414 | -9.098 | 0.931 |
| 10/10 | 10 | 10 | 1,151 | -130.872 | -15.414 | 0.886 |
| 25/25 | 25 | 25 | 1,155 | -265.625 | -19.624 | 0.857 |

All scenarios include approximated **recorded M15 spread**; 0/0 is *not* a zero-cost trading system. Transaction counts vary as fill/eligibility and stop ordering change, so differences in total R are not paired cost estimates. All scenarios are net negative even before commission, swap, and verified tick-level fills.

### Temporal instability, WITA (UTC+8, not DST-adjusted market session labels)

| Local entry-hour bucket | Train net R | Validation net R | Holdout net R |
|---|---:|---:|---:|
| 02:00 WITA | +6.947 | -3.808 | +6.735 |
| 18:00 WITA | +5.770 | -6.160 | +8.385 |
| 23:00 WITA | -24.263 | +9.840 | -3.110 |

4 local-hour buckets positive in train, 10 positive in validation, **zero overlap**. Small per-hour sample sizes and multiple comparisons make hour-based cherry-picking especially dangerous.

Potentially interesting but **already-inspected holdout**: May 2026 had 19 trades, 1 win, 18 losses, -14.495R; June 2026 had 18 trades, +10.970R. Do not optimize around these months and then treat 2026 as unseen.

## Mandatory QC decisions

1. **No V1 live or paper entry-ready approval**: net R negative in all 3 cost scenarios, holdout PF < 1. Keep `NOT_READY_FOR_LIVE`.
2. **No fabricated profit probabilities, guaranteed BUY/SELL, or historical prices.** A snapshot quote may be live while strategy-readiness remains WAIT.
3. **Holdout is consumed** by V1 diagnosis and cost stress. No V2 candidate evaluated on 2025-12→2026-12 may claim an independent untouched holdout, including if the code omits that period but humans used its diagnostics for model choices.
4. **Execution realism needs work:** 1,295 M15 long gaps were reported in the audit; investigate weekend vs data outage, spread sample semantics, clock/DST and stop/target ordering. Original model lacks tick Bid/Ask, commission, swap, actual slippage, partial fills, and account-level risk.
5. **Train-only exploratory hypothesis registration first:** do not fit filters to the reviewed outcomes. Any later positive result in the existing five years remains exploratory.
6. **Prospective test required for candidate:** collect fresh, broker-verified M15/H1 forward data after 2026-12-04; freeze parameters before prospective paper results; evaluate sufficient sample size, statistically unstable P&L, cost sensitivity and drawdown as pre-specified.
7. **No automatic order execution**, no broker credentials in GitHub, and no silent Production promotion.

**Next implementation stage:** a separate V2 offline regime/pullback research candidate in a dedicated branch, with deterministic tests, parameter freeze and hard `EXPLORATORY_ONLY` gate. This document is evidence and design; **it does not claim a V2 backtest has run or that V2 is profitable**.
