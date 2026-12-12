# HFM baseline V1 — biaya eksekusi dan QC setelah diagnosis negatif

Owner-reported diagnostics on 2026-12-04 (risk units R; not dollars):
- Training (709): BUY -27.977R (PF .879), SELL -64.100R (PF .704); longest loss streak 12
- Validation (219): BUY -12.410R (PF .843), SELL -10.972R (PF .811); streak 10
- Holdout (223): BUY -9.244R (PF .859), SELL -6.170R (PF .911); streak 16
- Holdout remains NEGATIVE. Rounding can produce 0.001R difference in subtotal.

No live recommendation. Both sides are negative in all periods. Do not make post-hoc strategy selection from already-inspected holdout.

## New local sensitivity runner

Files:
- `tools/mt5_bridge/run_cost_sensitivity_5y.py`
- `tools/mt5_bridge/JALANKAN_UJI_BIAYA_HFM.bat`
- `tools/mt5_bridge/test_cost_sensitivity_5y.py`

Keep the completed owner data `HFM_XAUUSDc_history_5years.json.gz` in the same Windows `tools\\mt5_bridge` folder as the scripts. The optional previous report `HFM_XAUUSDc_backtest_baseline_10slip_10extra.json` allows the new run to cross-check the 10/10 scenario exactly with the old baseline. Without that report, the script still runs three scenarios but cannot independently establish comparison consistency with the previous invocation.

Run by double-clicking `JALANKAN_UJI_BIAYA_HFM.bat` (no MT5 necessary), or in PowerShell:

```powershell
py -3.12 .\run_cost_sensitivity_5y.py --input ".\HFM_XAUUSDc_history_5years.json.gz" --output ".\HFM_XAUUSDc_cost_sensitivity.json" --compare-reference ".\HFM_XAUUSDc_backtest_baseline_10slip_10extra.json"
```

If user wants to update the existing directory with minimal files, while inside `tools\\mt5_bridge`:

```powershell
Invoke-WebRequest -Uri "https://raw.githubusercontent.com/DesertNanta/market-intelligence-ai/feat/hfm-5y-history-quality-audit/tools/mt5_bridge/run_cost_sensitivity_5y.py" -OutFile ".\run_cost_sensitivity_5y.py"
Invoke-WebRequest -Uri "https://raw.githubusercontent.com/DesertNanta/market-intelligence-ai/feat/hfm-5y-history-quality-audit/tools/mt5_bridge/JALANKAN_UJI_BIAYA_HFM.bat" -OutFile ".\JALANKAN_UJI_BIAYA_HFM.bat"
```

Then double-click `JALANKAN_UJI_BIAYA_HFM.bat`, no need to recopy history. Script writes `HFM_XAUUSDc_cost_sensitivity.json`. It makes 3 local baseline runs on the same data; output does NOT include full per-trade logs.

Pre-registered scenarios (all include historical per-bar recorded spread): 0 slippage / 0 *extra* spread, 10/10 reference, and 25/25 stressed. Points are arbitrary assumptions, not verified broker costs; slippage per side. Stop/target fill ordering and liquidity are approximations. **No execution quality conclusion** is available without real ticks, bid/ask at fill, commission, swap, spread handling and timing checks. Differences may be non-monotonic due to path-dependent trade outcomes.

The system never labels sensitivity outputs READY for live. It only says `NOT_READY_FOR_LIVE` or `FURTHER_INDEPENDENT_TESTING_REQUIRED`. Avoid data snooping; the holdout 2025-2026 is already observed and must not be used to independently validate revised strategies. Future candidate changes need a genuinely later forward holdout period.
