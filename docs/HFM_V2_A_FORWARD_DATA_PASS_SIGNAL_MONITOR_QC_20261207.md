# HFM XAUUSDc — Forward M15/H1 collection PASS and prospective signal monitor

**2026-12-07 — Owner reported successful run of `JALANKAN_FORWARD_V2_HFM.bat`**:

```text
STATUS: FORWARD_DATA_ONLY | TRADE READY: False
Freeze: 2026-12-04T12:09:19.767837+00:00
Bar baru: 118 | {'M15': 95, 'H1': 23}
```

The prior successful run added 2 M15 bars. This output demonstrates that local
HFM terminal access is restored, data can be appended to the existing journal
and the **original 2026-12-04 freeze timestamp is unchanged**. It does not
show any profit, validated live signal, or order fill. The actual local
JSONL has not been uploaded and was not independently read here.

## Next implementation — prospective observations, NOT retroactive signals

Branch: `feat/hfm-v2-regime-pullback-research`.

Files added:
- `tools/mt5_bridge/forward_v2_signal_monitor.py`
- `tools/mt5_bridge/JALANKAN_MONITOR_SINYAL_V2_HFM.bat`
- `tools/mt5_bridge/test_forward_v2_signal_monitor.py`

This is **F1 signal logging**, not a paper position simulator and not a
live order-entry recommendation. All decisions are research-only, gated
`tradeReady:false`. Python code has **no `order_send`**.

### Safety and evidence rules

1. Preserve original `HFM_XAUUSDc_V2A_forward_manifest.json`,
   `HFM_XAUUSDc_V2A_forward_bars.jsonl`, and all frozen source files
   (`v2_research_signals.py`, `backtest_v2_research.py`,
   `audit_5y_history.py`). Never rewrite the original freeze.
2. The monitor creates a **separate start timestamp** and output files:
   `HFM_XAUUSDc_V2A_signal_manifest.json`,
   `HFM_XAUUSDc_V2A_signal_decisions.jsonl`.
3. **Historical candle data including the Dec 4–7 forward candles can warm
   up EMA, ATR and RSI only. No past signal is counted as a prospective
   decision.** The first eligible M15 must have opened after the new
   monitor start and closed while the monitor runs, with <=120 seconds
   delay between candle close and decision capture.
4. Closed H1 (>=210 warmup bars) and closed M15 (>=60 warmup bars), latest
   fully closed bar only; no future candles, previous M15 must be
   contiguous. Reuses frozen V2-A candidate conditions exactly:
   H1 EMA50/EMA200 slope/separation, M15 EMA20/EMA50 pullback reclaim,
   RSI14 BUY 45–65/SELL 35–55, spread <0.2 M15 ATR14.
5. Confirm HFM terminal, XAUUSDc spec and original frozen model hashes.
   Calls existing `bridge.read_snapshot`: if quote is `CLOCK_MISMATCH`,
   `STALE`, `OFFLINE`, `PARTIAL`, or invalid, record research `WAIT`
   for a fresh candle rather than BUY/SELL.
6. Time-stamp `candleClosedAtUTC` and `observedAtUTC`, broker observed
   Bid/Ask where fresh, decision reason, and hash-chain entries. No
   terminal account ID, credentials, positions or balance.
7. If monitor is started after a candle closed, DO NOT retroactively
   count it as a fresh decision. A laptop or MT5 outage yields
   `MISSED_DECISION_WINDOW`; those missed observations are NOT backfilled.
8. This journal has **no simulated fills or PnL**, and a research
   BUY/SELL candidate is NOT an instruction to enter any market position.
   Even successful signal monitoring doesn't overturn V2-A backtest
   `NOT_READY_FOR_LIVE`.

### Exact Windows instructions

Open **HFM MT5** connected to the right HFM account and exact symbol
`XAUUSDc`. Open PowerShell **in the existing V2 research**
`tools\mt5_bridge` directory (where the original data manifest lives).
`MetaTrader5` is already installed in that directory's `.venv`.

```powershell
Invoke-WebRequest -Uri "https://raw.githubusercontent.com/DesertNanta/market-intelligence-ai/feat/hfm-v2-regime-pullback-research/tools/mt5_bridge/forward_v2_signal_monitor.py" -OutFile ".\forward_v2_signal_monitor.py"
Invoke-WebRequest -Uri "https://raw.githubusercontent.com/DesertNanta/market-intelligence-ai/feat/hfm-v2-regime-pullback-research/tools/mt5_bridge/JALANKAN_MONITOR_SINYAL_V2_HFM.bat" -OutFile ".\JALANKAN_MONITOR_SINYAL_V2_HFM.bat"
.\JALANKAN_MONITOR_SINYAL_V2_HFM.bat
```

Monitor runs in the foreground until **Ctrl+C**. First successful response:
`MONITOR_INITIALIZED`; it is expected **not to record old signals**.
Once new M15 candles finish while monitor remains active and the HFM
quote is fresh, each can yield prospective research `WAIT` / `BUY` /
`SELL`, with explicit reason. If clock mismatch occurs, inspect HFM
server time vs Windows UTC; existing bridge supports an **explicit verified**
`HFM_MT5_TICK_CLOCK_OFFSET_HOURS`; do not guess or circumvent the freshness
gate.

Continue original OHLC journal collection separately on occasion:
`JALANKAN_FORWARD_V2_HFM.bat`. The signal monitor does not update the
original OHLC journal. Running it cannot replace the existing data source.

### Next stage, NOT implemented in this deliverable

A separately QC'd **paper position simulation** must record
decision-time spread/cost assumptions, predeclare entry/exits, and use
only new subsequently observed candles; evaluate attrition, PnL and
gap behavior. Historical V2-A findings are weak:
at 10/10 costs train `-109.823R`, validation `+8.806R`; at 25/25
train `-260.464R`, validation `-8.515R`.
No parameters can be selected retrospectively from the inspected
2025-2026 holdout or latest research observations and then promoted
as if independently validated.
