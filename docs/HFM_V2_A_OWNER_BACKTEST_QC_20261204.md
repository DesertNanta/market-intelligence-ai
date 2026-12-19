# HFM XAUUSDc V2-A — Owner backtest results and gate (2026-12-04)

## Provenance
The owner ran `JALANKAN_BACKTEST_V2_HFM.bat` in the existing Windows
`tools/mt5_bridge` folder and supplied the terminal output. The resulting
`HFM_XAUUSDc_v2_backtest_exploratory.json` is stored on their PC, not
committed to GitHub nor uploaded in this conversation. These numerical
results are **owner-reported**, not independently recomputed against the
original five-year broker history here.

V2-A uses a fixed H1 EMA50/200 trend regime, M15 EMA20 pullback reclaim and
RSI filter, 1.75 ATR stop, 2R target, <=32 M15 bars held, next open fills,
at most one position, 3 predeclared simulated cost scenarios. Existing
historical M15 spread samples are charged in **all** scenarios. It excludes
the already-investigated 2025-12 to 2026-12 holdout. Training and validation
are historical explorations; neither qualifies as independent forward testing.

## Results

| Cost (slippage/extra spread points) | Train trades | Train WR | Train net R | Train PF | Train DD R | Validation trades | Validation WR | Validation net R | Validation PF | Validation DD R |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 0/0 | 1,046 | 36.62% | -9.210 | 0.985 | 40.690 | 368 | 40.49% | +25.647 | 1.128 | 22.236 |
| 10/10 | 1,069 | 33.40% | -109.823 | 0.836 | 130.360 | 375 | 38.67% | +8.806 | 1.041 | 27.184 |
| 25/25 | 1,120 | 29.46% | -260.464 | 0.663 | 267.688 | 382 | 36.91% | -8.515 | 0.962 | 32.930 |

Candidate counts verified in program vs prior local scanner:
- Train 3y: 1,762 candidates (1,016 BUY, 746 SELL), and on reference 10/10,
  689 skipped because position active, 4 next-candle gap, 0 risk/cost guard.
- Validation 1y: 638 candidates (492 BUY, 146 SELL); reference 10/10,
  261 skipped because position active, 2 next-candle gap, 0 risk/cost guard.

Candidate counts are not executed trade counts. Additional cost can change the
position path and trade count; results across scenarios are NOT paired-per-trade
cost attribution.

## Comparison against Baseline V1 — reference cost 10/10

| Period | V1 net R | V2-A net R | Delta R V2 minus V1 | V1 PF | V2 PF |
|---|---:|---:|---:|---:|---:|
| Train 3y | -92.076 | -109.823 | -17.747 | 0.794 | 0.836 |
| Historical validation 1y | -23.382 | +8.806 | +32.188 | 0.830 | 1.041 |

**Not a matched comparison:** strategy candidate frequency, trades, duration
and execution path differ. V2's training profit factor improves but net R
is more negative: trade counts and payoff distribution differ.

## QC decision — NO LIVE ENTRY

- **Gate: `NOT_READY_FOR_LIVE`.** Training is negative at all three tested
  costs, and validation loses in stress 25/25.
- Reference validation PF 1.041 is marginal and does not offset 130.36R
  training DD or missing real execution fees.
- **Already-examined holdout remains excluded**, and cannot be rebranded as
  an unseen V2 holdout. Any post-hoc filter developed now must be tested
  prospectively in genuinely later broker observations.
- Do not tune EMA/RSI/ATR thresholds, direction, hours or stops using 2026
  holdout or choose attractive validation segments as if they were new data.
- Existing OHLC sample does not contain tick-specific Bid/Ask, commission,
  swap, latency, slippage realized at fill, liquidity impact, or complete
  gap classification. R is normalized return, not dollars, rupiah or
  account-level percentage.

## Diagnosis added (does not rerun backtest)

- `tools/mt5_bridge/diagnose_v2_backtest.py`: reads the already-generated
  `HFM_XAUUSDc_v2_backtest_exploratory.json`, checks report integrity,
  reports net/PF by BUY/SELL and scenario/period, reasons candidate signals
  did not turn into trades, and preserves `NOT_READY_FOR_LIVE`.
- `tools/mt5_bridge/JALANKAN_DIAGNOSIS_V2_HFM.bat`: Windows launcher
  using Python 3.12, with optional unpaired V1 comparison using the existing
  `HFM_XAUUSDc_cost_sensitivity.json`.
- `tools/mt5_bridge/test_diagnose_v2_backtest.py`: deterministic synthetic
  unit tests. These tests do not prove V2 profitability.
- Produces `HFM_XAUUSDc_v2_diagnosis.json`.

In the **existing** Windows `tools/mt5_bridge` folder:

```powershell
Invoke-WebRequest -Uri "https://raw.githubusercontent.com/DesertNanta/market-intelligence-ai/feat/hfm-v2-regime-pullback-research/tools/mt5_bridge/diagnose_v2_backtest.py" -OutFile ".\diagnose_v2_backtest.py"
Invoke-WebRequest -Uri "https://raw.githubusercontent.com/DesertNanta/market-intelligence-ai/feat/hfm-v2-regime-pullback-research/tools/mt5_bridge/JALANKAN_DIAGNOSIS_V2_HFM.bat" -OutFile ".\JALANKAN_DIAGNOSIS_V2_HFM.bat"
.\JALANKAN_DIAGNOSIS_V2_HFM.bat
```

Do not re-export the five-year history or rerun the V2 profit backtest for
this JSON-only diagnostics step.

This is repository QC documentation and cannot authorize order submission.
