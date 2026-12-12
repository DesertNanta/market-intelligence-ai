# HFM XAUUSDc V2-A — Historical execution RESEARCH QC

**As of 2026-12-04.** V2-A candidate scanner owner-reported local output:

| Metric | Train 3y | Validation 1y |
|---|---:|---:|
| Raw M15 EMA20 reclaim | 4,157 | 1,369 |
| Candidate qualifying setups | 1,762 | 638 |
| BUY | 1,016 | 492 |
| SELL | 746 | 146 |
| Filtered regime | 1,996 | 686 |
| Filtered RSI | 27 | 3 |
| Filtered spread | 188 | 1 |
| Filtered prior M15 gap | 41 | 21 |
| Filtered insufficient/stale H1 | 143 | 20 |

Total **2,400 signal candidates**, **not 2,400 executed trades** or a 2,400-trade proven win rate. Trading simulations must enforce one position at a time and can exclude setups after a discontinuity or with too-high costs.

### Files added

- `tools/mt5_bridge/backtest_v2_research.py` — research-only chronological fixed V2-A fill simulation on train and validation *only*.
- `tools/mt5_bridge/JALANKAN_BACKTEST_V2_HFM.bat` — Windows double-click runner.
- `tools/mt5_bridge/test_backtest_v2_research.py` — synthetic offline unit tests. **No real broker outcome has been independently executed here.**

### Rules, nonoptimized

Keep frozen V2-A candidate signals from `v2_research_signals.py`, cross-check the exact number of eligible signal candidates against scanner.

- Entry **next contiguous M15 open** after last closed M15/H1 signal; require no active position and remain in same train/validation segment. No order submission.
- Stop = 1.75 M15 ATR14 at signal close, TP = 2.0 initial risk, expire after 32 M15 candles, exit on first observed gap-open, force flat between research segments. If candle touches both SL and TP, **assume Stop Loss first**.
- M15 `open/high/low/close` is treated as Bid; Ask is approximated from candle's `spreadPoints * point`. BUY enters Ask; SELL closes at Ask; adverse slippage per side.
- Compare three **predeclared** scenarios `0/0` (includes recorded bar spread), `10/10`, `25/25` slippage/extra spread points. No cost optimization.
- Commission, swap, tick-level Bid/Ask, actual fills, latency, liquidity, queue and financing omitted. No account equity modeling.
- **Never use previously inspected holdout Dec 2025–Dec 2026 for V2 PnL validation.** The code stops before this period and cannot claim a new independent holdout.
- Local file output `HFM_XAUUSDc_v2_backtest_exploratory.json`; report statuses `EXPLORATORY_BACKTEST_ONLY` and `tradeReady: false`. Even positive historical metrics do not prove forward profitability and cannot trigger automated orders or `ENTRY_READY`.

### Run on existing user's Windows folder, no re-export

Open PowerShell in their current `tools\\mt5_bridge` directory containing `HFM_XAUUSDc_history_5years.json.gz` and the prior `v2_research_signals.py`:

```powershell
Invoke-WebRequest -Uri "https://raw.githubusercontent.com/DesertNanta/market-intelligence-ai/feat/hfm-v2-regime-pullback-research/tools/mt5_bridge/backtest_v2_research.py" -OutFile ".\backtest_v2_research.py"
Invoke-WebRequest -Uri "https://raw.githubusercontent.com/DesertNanta/market-intelligence-ai/feat/hfm-v2-regime-pullback-research/tools/mt5_bridge/JALANKAN_BACKTEST_V2_HFM.bat" -OutFile ".\JALANKAN_BACKTEST_V2_HFM.bat"
.\JALANKAN_BACKTEST_V2_HFM.bat
```

Optional synthetic offline tests, requiring two new test modules along with original `test_audit_5y_history.py`:
```powershell
py -3.12 -m unittest -v test_backtest_v2_research.py
```

### Additional QC required

The original `AUDIT: PASS` checks structural integrity but cannot prove no missing intraday bars. Confirm weekends/holidays, timezone/DST, exact broker points/tick size, spread measurement and fill assumptions before interpreting net R. **No Production deploy; no live execution.** Historical V2 performance will only be known after the user runs this on the original export; do not invent a result.
