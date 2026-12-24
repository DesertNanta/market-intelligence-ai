# Diagnosis hasil XAUUSDc baseline V1 setelah pengujian nyata

Owner-reported run (2026-12-04), assumptions 10 points slippage per side + extra spread 10 points, all values in **R** rather than dollars or account equity:

| Period | Trades | Win rate | Profit factor | Net R | Max DD R |
|---|---:|---:|---:|---:|---:|
| Train 3y | 709 | 33.43% | 0.794 | -92.076 | 94.646 |
| Validation 1y | 219 | 33.79% | 0.830 | -23.382 | 25.337 |
| Holdout 1y | 223 | 35.87% | 0.886 | -15.414 | 36.652 |
| Total | 1151 | n/a | n/a | -130.872 | n/a |

These figures are provided by the owner from local PowerShell. Not independently reproduced in this repository.

**Interpretation:** all three partitions are net-negative and profit factor below 1, so this baseline must not generate entry-ready alerts or be promoted to Production. The fact that holdout PF improved is insufficient to call it profitable.

## Offline diagnostic additions

- `tools/mt5_bridge/diagnose_backtest.py` reads the completed backtest JSON report and calculates diagnostic breakdowns by BUY vs SELL, exit reason, calendar year UTC, entry hour UTC/WITA, entry month WITA, per period; includes losing streak.
- `tools/mt5_bridge/JALANKAN_DIAGNOSIS_BACKTEST.bat` reads the local `HFM_XAUUSDc_backtest_baseline_10slip_10extra.json`. This is much smaller than the multi-year candle history; **the original .json.gz is not required for diagnostics**.
- `tools/mt5_bridge/test_diagnose_backtest.py` contains offline synthetic test cases. Tests have not been executed against the owner's file here.

Windows: download ZIP of branch `feat/hfm-5y-history-quality-audit`, extract, copy only `HFM_XAUUSDc_backtest_baseline_10slip_10extra.json` from the old `tools\\mt5_bridge` to the new `tools\\mt5_bridge`, then double-click `JALANKAN_DIAGNOSIS_BACKTEST.bat`. It writes `HFM_XAUUSDc_diagnosis.json`. Python 3.12 is sufficient, no MT5 needed.

**Cautions**:
- Do not choose a favorite session or direction based on the holdout period and then claim the same holdout independently validates it. That would be data snooping.
- WITA hours are fixed UTC+8 and not equal to DST-adjusted trading sessions.
- Original backtest omits commissions, swap, true tick ask/bid and slippage at actual execution.
- A negative baseline is a research finding; a model change requires a pre-registered hypothesis and a fresh out-of-sample test, not a guaranteed win rate.

## Next QC

First inspect the diagnostic output, then run spread/slippage sensitivity in **separate new experiments** and improve data gap classification. Only after an explicitly frozen model passes out-of-sample criteria should paper monitoring be considered.
