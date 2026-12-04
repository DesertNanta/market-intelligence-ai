# HFM XAUUSDc: 5-year V2 strategy research, no live promotion

**Data provenance:** owner-provided `HFM_XAUUSDc_history_5years.json.gz.partial` (actual complete JSON rather than gzip), SHA256 `61dcd3dd38e9122d7ec81e728d0378fdfa9840237240a2185cf1c444b25f8354`, from 2021-12-04 03:00 UTC to 2026-12-04 03:00 UTC. Real HFM `XAUUSDc` market data: 353,982 M5; 118,022 M15; 29,557 H1; 7,739 H4 closed bars. Uploaded 2026-12-04.

**This dataset has already been inspected** for the V1 baseline. Every V2 proposal in this document therefore constitutes *exploratory in-sample research*, not an independent validation. Even an apparent improvement must be rechecked prospectively on previously unseen HFM data, with real tick bid/ask and news suspensions.

## Failure diagnosis

Historical simulation with broker candle spreads (minimum floor **50 points**), order fill on next M5, conservative stop priority, assumed adverse exit slippage 0.05 and per-unit roundtrip fee 0.02:

| Strategy | Trades | Wins | Win % | Net R | 12-month Net R |
| --- | ---: | ---: | ---: | ---: | ---: |
| BASELINE: EMA H4/H1 + M15 structure/RSI/MACD + M5 EMA20 limit, 3–5R | 54 | 12 | 22.22% | +0.0468R | −4.6416R |
| TARGET_2R: exact same candidate screening, target reduced to 2R only when original H1 pivot clearance met | 56 | 16 | **28.57%** | **−8.8128R** | −6.6553R |
| BODY_CONFIRM_0_3: require M5 close-to-open candle body ≥ 0.3 * ATR14(M5) | 39 | 9 | 23.08% | +0.4320R | −1.4535R |

**The V2 2R win-rate increase is not a successful strategy improvement**: net expected outcome is substantially worse. Users must compare win %, net R, drawdown, sample size, profit factor and robustness, not optimize win rate alone.

### Spread stress — 70 points

| Strategy | Trades | Wins | Win % | Net R |
| --- | ---: | ---: | ---: | ---: |
| BASELINE | 24 | 3 | 12.50% | −12.2481R |
| TARGET_2R | 24 | 5 | 20.83% | −9.2481R |
| BODY_CONFIRM_0_3 | 17 | 2 | 11.76% | −9.1891R |

All three research strategies lose money in this stressed OHLC approximation.

## Why not automatically deploy either V2 candidate?

- Baseline 50pt shows **54** trades in five years; 2022–2024 generated no filled trades, and **44 of 54** occurred in the last twelve months. This prevents stable performance inference across multiple market regimes.
- Historical outcomes were visible *before* V2 candidates were selected. The last 12 months is **not a clean new OOS test**, however it is useful as a negative stress indicator.
- Raising win rate can decrease average winning size and overall expectancy; 2R proves this exact failure on the owner's data.
- 0.3 ATR body confirmation produces only **+0.39R** difference vs V1 over five years at 50pt, with 39 trades and no positive result at 70pt.
- Price-path uncertainty remains: HFM OHLC/recorded candle spread cannot prove true pending-order fills, intra-bar stop/target sequence, swap or slippage in real news releases.
- No CPI/NFP/PPI/FOMC calendar gate in live research. HFM MT5 quote freshness gate and `WAIT` must never be bypassed.

## Application behavior (Draft PR #27)

1. Live Gold `evaluateHfmTechnicalSetup(snapshot, now)` **still defaults to V1 `BASELINE`**. No auto-selection, no auto order, no high-confidence claim and no relaxation of stale quote veto.
2. Gold Backtest UI adds explicit research variant select `BASELINE`, `BODY_CONFIRM_0_3`, `TARGET_2R`. The same technical evaluator runs on closed historical HFM bars and records the selected variant in report metadata `releaseStatus: RESEARCH_ONLY`.
3. Research panel displays audited historic baseline/candidates from above, last-12-month comparison, and session-level side-by-side comparisons for chosen spread floors.
4. Offline Node22 5-year runner accepts `--variant BASELINE|BODY_CONFIRM_0_3|TARGET_2R`. Results are saved separately, preventing accidental overwrite between variants.
5. Actual local HFM market history is NEVER sent to Supabase, Vercel, or GitHub; browser import remains local.
6. This document and the frozen TS audit module label the results by SHA256 and dates, so historical percentages cannot be mistaken for live signals.

## Minimum next-phase QC before considering activation

- Pre-register risk/governance rules, then freeze all parameters *without* using next month's results for further tuning.
- Collect at least 100 completed forward demo trades over multiple distinct months and both BUY/SELL conditions, with comparable original V1 shadow decisions for fair A/B.
- Verify real historical tick Bid/Ask, spread widening at fills, swaps/fees, order expiration and broker sessions on HFM Cent account. Quantify slippage sensitivity and confidence intervals.
- Use actual economic calendar to suspend signal execution around CPI/NFP/PPI/FOMC rather than assuming it is safe.
- Evaluate profitability and drawdown at multiple realistic spreads (50 and 70 points), not just win rate.
- If net R and drawdown fail, default `WAIT`/research-only and do not promote. A positive in-sample number does not override this gate.

No merge/Production promotion without owner QC and explicit approval.
