# HFM XAUUSDc V2-A — directional diagnosis and forward-only research handoff

**Date 2026-12-04.** The owner ran `JALANKAN_DIAGNOSIS_V2_HFM.bat` locally and pasted the terminal output. The source `HFM_XAUUSDc_v2_diagnosis.json` itself was not uploaded; the numbers below are **owner-reported**.

## V2 direction / cost diagnosis

| Cost (slippage/extra spread points) | Train BUY net R / PF | Train SELL net R / PF | Validation BUY net R / PF | Validation SELL net R / PF |
|---|---|---|---|---|
| 0/0 | +9.223 / 1.027 | -18.432 / 0.929 | +30.756 / 1.206 | -5.109 / 0.901 |
| 10/10 | -45.775 / 0.880 | -64.049 / 0.777 | +16.159 / 1.101 | -7.353 / 0.862 |
| 25/25 | -143.475 / 0.680 | -116.989 / 0.640 | +1.109 / 1.006 | -9.624 / 0.824 |

At reference costs 10/10:
- Training: 1,069 trades, -109.823R, PF 0.836, approx 39.1% signal candidates skipped because active position.
- Validation: 375 trades, +8.806R, PF 1.041, approx 40.91% candidates skipped because active position.
- At stress 25/25, training -260.464R and validation -8.515R.
- The reviewed 2025-2026 holdout was excluded from V2 and is **not fresh independent validation**.

**Decision: `NOT_READY_FOR_LIVE`; retain original V2-A model hash without changing BUY/SELL, hours, or ATR/RSI thresholds.** BUY-only is not validated; training BUY at cost 10/10 and 25/25 is negative. Busy signals are not opportunity-cost profits. No performance edge under realistic actual commissions/swaps/tick fills has been established.

## Forward research recorder implementation

Files on branch `feat/hfm-v2-regime-pullback-research`:

- `tools/mt5_bridge/forward_v2_journal.py`
- `tools/mt5_bridge/JALANKAN_FORWARD_V2_HFM.bat`
- `tools/mt5_bridge/test_forward_v2_journal.py`

**First run** with connected HFM MT5, exact symbol `XAUUSDc`, and Python MetaTrader5 installed:
1. Verify locally terminal and broker match HFM, symbol visible, instrument point/tick size/digits plausible.
2. Create a local manifest `HFM_XAUUSDc_V2A_forward_manifest.json` containing **UTC freeze timestamp**, model source SHA256 hashes (`v2_research_signals.py`, `backtest_v2_research.py`, `audit_5y_history.py`), symbol specs, and `tradeReady:false`. Do **not** store account ID, balance, positions, credentials or secrets.
3. **No pre-freeze candle is captured**, so first invocation normally reports **0 new bars**.
4. When re-run later (manually) while HFM MT5 is connected, append only subsequently closed M15/H1 candles with `capturedAtUTC` to `HFM_XAUUSDc_V2A_forward_bars.jsonl`. Each entry includes a SHA256 hash link to the preceding entry; loader rejects manual corruption/duplicates and model-file mutation.
5. Reject broker mismatch, invalid OHLC/spread/point, missing window, and a data collection hiatus beyond 30 days pending manual audit. Candles are based on MT5 broker data but *not verified against independent tick quotes*.
6. Source hash changes invalidate further collection into the existing manifest. If strategy code changes, create a **separately labeled new forward cohort**, never mix histories or overwrite the old manifest.

**Important distinctions:** This is **market-data journaling only**; it does not start an autonomous scheduler, does not create an MT5 order, does not calculate trade results, and cannot prove paper forward outcomes from candles alone. Running a collector late and reading several days of bars later is **not** the same as recording real-time historical signals or execution; a true paper-trading evaluator will need timestamped decisions captured when each decision occurred. The hash chain is tamper-evidence against accidental edits, **not independently trusted timestamping**.

The user's original 5y `.json.gz` and baseline or V2 backtest reports do not need to be copied to GitHub or re-exported. Model source files must be present on the local disk, and HFM terminal is needed when collecting.

### Update only two new files in the *existing* local `tools\\mt5_bridge` folder

```powershell
Invoke-WebRequest -Uri "https://raw.githubusercontent.com/DesertNanta/market-intelligence-ai/feat/hfm-v2-regime-pullback-research/tools/mt5_bridge/forward_v2_journal.py" -OutFile ".\forward_v2_journal.py"
Invoke-WebRequest -Uri "https://raw.githubusercontent.com/DesertNanta/market-intelligence-ai/feat/hfm-v2-regime-pullback-research/tools/mt5_bridge/JALANKAN_FORWARD_V2_HFM.bat" -OutFile ".\JALANKAN_FORWARD_V2_HFM.bat"
.\JALANKAN_FORWARD_V2_HFM.bat
```

Run the .bat again when fresh candles have closed **while MT5 is connected**; this is manual, not background monitoring.

### QC before claiming live benefit

- Investigate 1,295 M15 gaps, holiday/weekend events and broker DST/clock alignment; structural audit PASS does not imply no missing bars.
- Capture true Bid/Ask at decision/execution time for forward paper evaluation, and account for actual commission, swap, slippage, liquidity.
- Prospective strategy must freeze code/parameters **before** prospective signal decisions are recorded.
- Keep BUY/SELL live recommendations `WAIT` / `RESEARCH_ONLY` until future, genuinely independent, sufficient forward evidence supports a separate QC decision.
- Do not label the newly collected candles a verified paper trading performance track record.
