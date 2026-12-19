# HFM XAUUSDc 5-Year Baseline Backtest — local research

**Branch:** `feat/hfm-5y-history-quality-audit`. Code in branch, **not merged to Production**. The owner reports an `AUDIT: PASS` on 2026-12-04 for XAUUSDc historical export (M5 354,079; M15 118,054; H1 29,565; H4 7,741). These numbers are user-reported. **No backtest result has been produced or verified using that owner's source file.**

## What is new

- `tools/mt5_bridge/backtest_baseline_5y.py`: fully offline, chronological, baseline strategy research. Does not call MT5 or any broker or cloud API.
- `tools/mt5_bridge/JALANKAN_BACKTEST_HFM.bat`: Windows double-click launch.
- `tools/mt5_bridge/test_backtest_baseline_5y.py`: deterministic synthetic unit tests (these tests are code; do not claim they have passed until executed).
- The local `HFM_XAUUSDc_history_5years.json.gz` file is not committed. Do not publish it or secrets.

## How to run

From the new ZIP, put a copy of the **completed .json.gz (NOT .partial)** into `tools\\mt5_bridge` alongside the scripts. Do **not** re-export from MT5 if your .json.gz already exists and audit PASS. Then double-click `JALANKAN_BACKTEST_HFM.bat`. Alternatively from PowerShell in that directory:

```powershell
.\.venv\Scripts\python.exe .\backtest_baseline_5y.py --input ".\HFM_XAUUSDc_history_5years.json.gz" --report ".\HFM_XAUUSDc_backtest_baseline.json" --slippage-points 10 --extra-spread-points 10
```

If no .venv exists and Python 3.12 is installed, replace the Python executable prefix with `py -3.12`. The script requires only Python's standard library.

The research-only baseline reports **train 3 years**, **validation 1 year**, **holdout 1 year**, with periods derived from export metadata. This is a **fixed-parameter chronological split, not a rolling walk-forward optimizer**. Time split is by the *entry time* of each simulated trade. No optimization is performed on the holdout period.

## Fixed baseline strategy (NOT a verified trading recommendation)

- M15 EMA20 crossing EMA50 on the just closed M15 candle. Cross up for candidate BUY, cross down for candidate SELL.
- Confirm with latest **fully closed H1** close above/below H1 EMA50. If H1 is stale after a gap, no entry.
- Entry uses next contiguous M15 candle **open**. No signal is filled on the same candle that generated it.
- M15 ATR14 stop = 1.5 x ATR from signal candle; target = 2 x initial price risk; maximum hold = 24 M15 bars; one position at a time.
- Broker prices are modeled as **Bid OHLC** and M15 `spreadPoints * specification.point` used as an **approximation** of historical Ask. Long entries pay spread at entry; short exits pay spread at exit. Historical per-candle spread is not guaranteed to equal real spread at the exact fill.
- User-specified assumed adverse slippage per side is charged at entry and exit, with an optional extra spread stress.
- If SL/TP are both touched in one candle, use conservative SL-first. Gap exits use next available observed bar open, but actual path and fills in a gap are unknown. All potentially optimistic assumptions must be examined.
- Report trade counts, win rate, net R, expected R per trade, profit factor (null when not estimable), R-max-drawdown, gap incidents and trade list. **Not** an account-level balance backtest: no lots, account currency, equity compounding, swap, commissions, financing, margin, spread-at-tick, partial fills, liquidity, or latency. Do not interpret R as USD or IDR.

## Sample-cost stress test

After the first run, launch two different stress scenarios by command line and **compare holdout**, not just training:

```powershell
py -3.12 .\backtest_baseline_5y.py --input ".\HFM_XAUUSDc_history_5years.json.gz" --report ".\HFM_backtest_stress_25_25.json" --slippage-points 25 --extra-spread-points 25
```

**10 or 25 points are research assumptions, not a verified HFM trade cost.** Determine the correct point value and realized spreads and validate independently. Pay close attention to 1,295 M15 gap windows longer than 45 minutes reported by the owner; weekends, broker breaks, and potential missing intraday bars need classification. Never claim a reliable five-year execution simulation from OHLC data alone.

## Safety and acceptance

- Read-only, no automated order sending, no passwords, and no data uploads.
- Stop on failed audit or invalid symbol point. `AUDIT: PASS` confirms basic structural checks only.
- Run `py -3.12 -m unittest -v test_backtest_baseline_5y.py` locally. Additional real-data QC, performance tests and independent signal review are required before any Production release.
- If holdout sample is thin, fees unmodeled, gaps unexplained, or sensitivity is severe, classify the result **INCONCLUSIVE**, not profitable or deployable.
