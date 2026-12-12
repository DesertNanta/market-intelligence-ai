# HFM XAUUSDc — Historical Backtest V1 (local, 120-day replay)

## Product goal

The owner can click **Jalankan backtest 120 hari** on the Gold Preview using
historical `XAUUSDc` candle records read directly from the *same Windows
HFM MetaTrader 5 terminal*. **No CSV upload, EODHD fallback, account/password
transfer, cloud history storage or broker trade execution.**

This feature depends on Draft PR #24 (Gold chart + MTF structure), #23
(technical screening) and #22 (HFM MT5 read-only bridge). It is still
read-only experimental research and must not be promoted to Production
without QC.

## Browser/UI setup

1. Keep Windows desktop HFM MT5 open, logged in, with `XAUUSDc` visible.
2. Download updated `tools/mt5_bridge/bridge.py` from this feature branch.
   Replace the bridge file **in the existing mt5_bridge directory**
   after stopping the bridge with Ctrl+C. The original `requirements.txt`
   and Python venv do not need reinstalling.
3. Start bridge from PowerShell:

```powershell
$env:HFM_MT5_TERMINAL_PATH="C:\Program Files\MetaTrader 5\terminal64.exe"
$env:HFM_MT5_TICK_CLOCK_OFFSET_HOURS="2"
.\.venv\Scripts\python.exe bridge.py
```

Verify `http://127.0.0.1:8765/v1/health` first. **The offset +2 is
the operator's previously confirmed winter tick offset**; check it against
MT5/Windows on each broker server clock/DST change. It applies ONLY to
current tick freshness, not historical bar timestamps.
4. On an immutable matching Preview on **the same computer**, sign in,
   visit Gold, click *Hubungkan MT5 lokal*, and then
   *Jalankan backtest 120 hari*. A **STALE current quote does not prevent
   loading historical data** if the HFM broker terminal remains connected.
5. If history fails, check MT5 `Tools > Options > Charts >
   Max. bars in chart`, open HFM charts to load additional history, and
   confirm the broker server actually provides 120 days on all four TFs.
   The bridge will **not** fabricate missing bars or fill market holidays.
6. The backtest report is visible in-browser; optionally download
   `HFM_XAUUSDc_backtest_120d.json` to the same PC.

## History record contract and safety

Bridge GET `/v1/history` reads exactly the last 120 calendar days using
MetaTrader5 Python `copy_rates_range(SYMBOL, timeframe, utc_start, utc_end)`
with aware UTC datetimes; only completed OHLC candles with tick_volume and
bar-level `spread` (in points) are returned. There are no account fields.
This endpoint is bound to `127.0.0.1:8765` with explicit approved Vercel
Preview Origins, and never accepts POST or an arbitrary remote market.

Bridge validates positive OHLC, monotonic timestamps, nonnegative integer
spread, no forming bars, max row limits and minimum H4/H1/M15/M5 history.

Per MetaQuotes documentation, available data are limited by the history
present in MT5 and the "Max. bars in chart" setting; UTC datetime inputs
are required. Reference:
https://www.mql5.com/en/docs/python_metatrader5/mt5copyratesrange_py

## Strategy uses the same live engine — avoids parameter divergence

At the close of each completed historical M5 candle, reconstruct
**historical-only** as-of state (240 *already closed* candles each of
M5/M15/H1/H4) and use the unmodified
`evaluateHfmTechnicalSetup()` function from the live read-only panel.

- Trend H4/H1 EMA20/50/200 aligned; M15 closed BOS/CHoCH in direction
  within 16 bars and M5 no recent opposing liquidity sweep.
- RSI14, MACD12/26/9, ATR14 and M5 momentum agree with direction.
- Entry is `BUY_LIMIT` below reconstructed Ask, or `SELL_LIMIT` above
  reconstructed Bid, at EMA20 M5 near as-of last close, with broker
  tick size / minimum stops / spread limits.
- Swing M5 stop; H1 pivot target must leave at least 3R gross room;
  5R only when H1 pivot allows it; otherwise WAIT.
- No optimization or winner-selection: the same fixed rules and
  120-day period are replayed; weekends/gaps are not invented.

## Backtest fills and risk assumptions — critical limitations

This is **bar OHLC replay, not tick-by-tick MT5 Strategy Tester**.
The MT5 OHLC typically describes broker Bid prices; historical Ask high/
low are **approximated** by adding bar spread. The spread field is not
a complete tick history. Default effective spread at signal/fill/exit
is `max(M5 historical spreadPoints, 50 points)`; the 50-point floor
is **an explicit assumption**, not a proven HFM fixed spread. Actual
costs, spread expansions and swaps may be higher. The UI now also lets
users run separate scenarios with assumed floors **34, 50, 70, 100 points**
without adjusting signal parameters; use these as robustness checks, not a
search for the most flattering win rate.

- Signal generated only after M5 bar **completes**.
- Pending limit can be filled beginning on **next** M5 bar, valid at
  most 6 future bars, and only if the correct side of broker quotes
  touches entry: BUY at reconstructed Ask low, SELL at reconstructed
  Bid high. Pending orders cannot fill on their signal candle.
- No overlapping positions or pending limit orders.
- A filled order's same-bar TP is **never credited** because tick
  sequence is unknown; same-bar SL is conservatively counted.
- When a bar reaches both SL and TP, **assume SL first**.
- Gaps across stop are filled at adverse opening price, plus default
  0.05 per-unit Gold price slippage. Default simulated round-trip
  fee is 0.02 price units per Gold unit; these are assumptions,
  not extracted from HFM Cent account.
- Target can be credited only if bar reaches target in a later bar;
  favorable price improvement is never credited. Positions older
  than 96 M5 bars are closed at the bid/ask close as a TIME_STOP.
- An open position at history end is **unresolved** (excluded from
  finished-trade statistics) and reported separately.
- Return is **R-multiple** per trade based on planned entry-to-SL
  distance, after default slippage and assumed fees. Price-to-IDR
  conversion, equity/leverage, swaps/financing, volume and account size
  are not modeled.

`profitFactor: null` means no meaningful denominator, **not**
infinite guaranteed profitability. No signals means 0 completed trades,
**not** a 100% win rate.

## Results reported

- Trades, wins, losses, win rate, net R, expectancy R/trade,
  profit factor, worst peak-to-trough max drawdown in R.
- Counts of technical setups, filled/expired limits, unresolved
  positions/pending orders, and sampled completed M5 decision points.
- Up to 120 days of raw OHLC. The first ~240 H4 closed candles are
  **indicator warm-up only** and not a valid trade-evaluation window.
  First 70% / last 30% **starts at the first multi-TF eligible candle**,
  not the initial download date. This is a **chronological description,
  not an independently optimized walk-forward** test because parameters
  are never fitted.
- Less than 20 trades in a split or 30 total is flagged as insufficient
  evidence. No estimated probability or confidence is invented.

## QC and release gate

- Python fake MT5 tests: no login/password/positions/orders, HFM
  server verification, 120-day UTC datetime range, no forming candles,
  no invalid OHLC/spread, insufficient history -> error.
- TypeScript tests: parser rejects rogue broker, untrusted future,
  duplicate, bad spread; correct BUY Ask vs SELL Bid fills;
  simultaneous TP+SL assumes stop; gap stop worsens fill; a
  flat synthetic market produces **zero trades** and no fabricated
  win rate; invalid simulation assumptions are rejected.
- GitHub Actions: Python bridge/API tests, lint/typecheck, Node tests,
  Next.js build and runtime smoke.
- **Real HFM historical backtest is not run by cloud CI** because the
  owner's private MetaTrader5 terminal is not accessible from GitHub.
  Run the button on the same Windows laptop and record broker-derived
  report; only then may an actual HFM 120-day performance result be stated.
- Manual QC: test during HFM Gold market rollover while source tick
  STALE. The backtest button may still run, but MUST NOT convert current
  quote to LIVE or emit an executable order.
- Before trade use: true tick-level bid/ask simulator, full news
  calendar veto, variable spread/slippage stress cases,
  sufficient out-of-sample trade count and session-specific risks.

No production release or Vercel paid upgrade without owner approval.
