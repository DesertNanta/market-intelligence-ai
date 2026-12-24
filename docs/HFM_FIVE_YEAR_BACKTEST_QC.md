# HFM XAUUSDc — research horizon 1 / 3 / 5 calendar years

## Fixed methodological choice before inspecting future performance

**Default:** request **5 calendar years** of verified HFM Cent XAUUSDc
market data, with M5/M15/H1/H4 closed OHLC candles, broker M5 bar spreads,
and the **unchanged** MTF read-only setup engine from the Gold app.

- 5 years is preferred when coverage is sufficiently complete because
  it spans more market regimes and reduces the chance of choosing
  a conveniently profitable short period. There is **no objectively
  best lookback length** for every strategy.
- If HFM Cent MT5 has insufficient 5-year history, use **3 years**;
  failing that **1 year**. Choose by **data coverage**, NOT by which
  window yields the highest profits.
- Regardless of calendar period, first 240 H4 candles are strategy
  warm-up only; history prior to the first full multi-TF
  evaluation does not count as tested trade eligibility.
- The app/CLI reports first 70% and final 30% of eligible time,
  **last 365 days** separately, and five successive 365-day blocks
  (when present). Do not tune on the last-year results and then claim
  that same last year is independent out-of-sample validation.
- Do not optimize EMA, RSI, RR, stop, entry, or time-of-day
  parameters using the out-of-sample period. No profitable
  return can be claimed without real downloaded bars and
  adequate transaction counts.

## No-CSV local 5-year export: user Windows laptop

Requires the user's existing working HFM MT5 terminal with `XAUUSDc`
on Market Watch, previously working local bridge `bridge.py`,
Python 3.12 venv with `MetaTrader5`, and Windows PowerShell.
Current quote can be STALE due to Gold rollover: this exporter
only needs verified historical data and a connected terminal.

1. Open current Windows `tools\mt5_bridge` directory (the one with
   `.venv` and `bridge.py`) in File Explorer.
2. Stop any Python bridge process via Ctrl+C if running, and launch
   PowerShell by typing `powershell` in File Explorer's address bar.
3. Download the **new exporter only** to the existing folder:

```powershell
Invoke-WebRequest -Uri "https://raw.githubusercontent.com/DesertNanta/market-intelligence-ai/feat/hfm-five-year-walkforward-backtest/tools/mt5_bridge/export_5y_history.py" -OutFile ".\export_5y_history.py"
.\.venv\Scripts\python.exe .\export_5y_history.py --years 5
```

Default result:
`%USERPROFILE%\Downloads\HFM_XAUUSDc_history_5years.json.gz`
(only market OHLC, tick volume and spread; no account identifiers).

The export pulls **45-day fixed UTC windows** to avoid requesting
~400,000 M5 bars at once. If MT5 returns fewer years, the file states
first/last candle per timeframe and `coversRequestedStart`; it does
not invent missing candles or call it a full five-year test.

**Important terminal limitation:** The number of available bars
is restricted by data accessible in MetaTrader 5 and
**Tools > Options > Charts > Max. bars in chart**. For five years of
5-minute bars, use at least **500,000 bars**, restart MT5 as necessary
and load historical HFM charts. The **broker** may not provide five
years of XAUUSDc on a Cent account. No synthetic data substitution.

MetaQuotes reference:
https://www.mql5.com/en/docs/python_metatrader5/mt5copyratesrange_py

## Run exact application engine locally; no Vercel required

1. Download ZIP of branch
   `feat/hfm-five-year-walkforward-backtest` from the owner's repo
   and extract to Downloads:

`https://github.com/DesertNanta/market-intelligence-ai/archive/refs/heads/feat/hfm-five-year-walkforward-backtest.zip`

2. Open extracted repository **root** in File Explorer and type
   `powershell` into its address bar.
3. Check Node major version >=22 (`node --version`) then:

```powershell
node --experimental-strip-types --max-old-space-size=4096 .\apps\web\scripts\run-hfm-five-year-backtest.mjs
```

4. Node reads only the local compressed file from Downloads,
   imports the **same TypeScript HFM MTF strategy** as the app,
   and writes:

`Downloads\HFM_XAUUSDc_Backtest_5y_spread_50.md`

`Downloads\HFM_XAUUSDc_Backtest_5y_spread_50.json`

The backtest is OHLC-based, never tick-accurate. Pending limit
fills use bid/ask approximations from MT5 bar spreads, no
same-candle signal+fill, SL-first if SL and TP simultaneously
touched, 50-point default minimum spread, assumed 0.05 USD/unit
exit slippage plus 0.02/unit round-trip fee. No financing,
broker tick queue, true bid/ask tick path, or news-calendar veto.

Optionally rerun with `--spread 34`, `--spread 70` or `--spread 100`
to test robustness, **not** to choose the most profitable spread.

If 5y history is unavailable, the script prints
`CAKUPAN PENUH: false`. Reduce the export length to
`--years 3` or `--years 1` **based only on broker coverage**.
Run Node with matching `--file`:
```powershell
node --experimental-strip-types --max-old-space-size=4096 .\apps\web\scripts\run-hfm-five-year-backtest.mjs --file "$env:USERPROFILE\Downloads\HFM_XAUUSDc_history_3years.json.gz"
```

## Optional browser workflow once code deployed to immutable Preview

Gold > Backtest > choose local `*.json.gz` input; the browser
decompresses without upload and uses the same evaluator,
but large files can be slow and memory-intensive. The Node
CLI path is preferred for 5 years. Browser is an optional
secondary UI and does not bypass QC/Preview build limits.

## Safety and QC requirements

- Current uploaded 120-day file (2026-08-05 to 2026-12-03)
  **cannot establish five-year profitability**. Prior 9 completed
  trades with 50-point floor are too few and last window was negative.
- Use only real XAUUSDc broker history; record first/last for each
  timeframe. Never backfill with EODHD XAUUSD.FOREX.
- Report whether 1/3/5-year coverage is complete for **every** TF.
- Evaluate last 12 months separately, report sample sizes, years
  without trades, and whole-history drawdown. No accuracy
  or profitability guarantee.
- Python fake-source tests cover compression, UTC ranges,
  leap years, data integrity, field privacy; Node tests cover
  accepted 1/3/5-year schema, incomplete coverage and 70/30.
- Cloud CI cannot access the owner's desktop terminal, so **no
  real five-year HFM backtest exists until local export+runner
  completes**. Draft PR; no production merge without user QC.
