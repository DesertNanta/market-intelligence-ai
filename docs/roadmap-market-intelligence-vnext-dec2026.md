# Market Intelligence AI — Roadmap vNext (user-approved 20 Dec 2026)

## Product decisions (binding)
D integrate all streams; B show *conditional* entry/SL/TP at neutral-stock
support; A classical support/resistance + price action + EMA/RSI/volume;
A stock swing timeframe **Weekly + Daily**; B prefer official/no-extra-cost
fresh verified data, EOD fallback; C **PANTAU BUY** / **BUY TERKONFIRMASI**;
B structure/ATR stop with position sizing from user-entered capital risk;
C comprehensive scanner (IDX price >Rp50, fundamental, trend, volume, support
confluence); B fundamental growth, cash flow, dividends and sector valuation;
A minimal BUY/WAIT, entry, SL, TP; C stock Telegram on support touch,
confirmed BUY, invalidation, SL/TP; B Gold high-impact news forecast/actual
scenarios with market confirmation.

## Zero-cost and execution invariants
- **No paid subscription or live order without explicit user approval.**
- EODHD EOD candles remain the existing actual data feed and must be labelled
  by trading date, provider and non-real-time status. Prefer a future legally
  permissible official/free quote only if freshness, IDX licensing, symbol
  and provenance are demonstrably verified. No scraping, quote fabrication,
  or silent claim of exchange/broker real-time data.
- EODHD free tier can have 20 calls/day and limited entitlement. Scanner
  and fundamentals must remain bounded and quota-aware; partial/failed
  coverage does not turn into a BUY signal.
- All EOD confirmation is *historical completed-candle confirmation*.
  The next-session broker bid/ask, spread, price limits, fills and slippage
  are unknown; manual review is ALWAYS needed. No broker order API.
- No auto-delivery claim for Telegram unless a deduplicated delivery log and
  actual provider response exist. A mere "level crossed in EOD" cannot be
  described as a real-time touch.
- A value-labelled "RISK_MULTIPLE_PROJECTION" must never be misrepresented
  as a verified price resistance.

## Sequence and QC gates

### P0 — Stage 1: consistent swing decision foundation (PR #68)
- [x] New daily/weekly decision module reuses exactly the same provider EOD
  history and excludes the current incomplete week.
- [x] A neutral (MIXED EMA) stock with independently observed support can
  expose a conditional long-only price ladder if liquidity, RSI and
  risk checks pass. Missing support or bad data -> WAIT.
- [x] Two states: **PANTAU BUY** and **BUY TERKONFIRMASI EOD**; the latter
  requires an actual Daily OHLCV reclaim plus supportive Weekly and UP EMA
  trend. Neutral cannot be upgraded solely on a single bullish candle.
- [x] Same decision reaches per-ticker API, stock card and watchlist/screener.
- [x] Optional nonpersisted lot calculator uses existing risk, fees,
  slippage and 100-share lot math. Main dashboard remains minimal.
- [ ] Merge/deploy after all CI tests, typecheck and runtime smoke pass.
- [ ] Validate distinct BBRI, TLKM, BBCA against real user-authorized EOD
  provider responses (and check no false broker-live claim).
- [ ] Out-of-sample validation/transaction-cost sensitivity on real history.
  Passing unit tests alone does **not** establish profitable alpha.

### P1 — Data coverage and fundamental evidence
- [ ] Investigate verified, permitted official no-cost EOD/quote endpoints
  and legal display terms. Use priority-with-fallback and timestamp badges;
  do not silently switch the pricing source or use paid plans.
- [ ] Enrich existing bounded EODHD fundamentals with revenue/net income
  growth, **operating cash flow, free cash flow, dividend yield/payout**;
  null/UNAVAILABLE on gaps. Sector valuation requires independently
  sourced sector peer cohorts and comparable metrics, otherwise NOT_VERIFIED.
- [ ] Rank >Rp50 stocks by liquidity, daily/weekly confluence and
  fundamental **coverage** separately. Preserve strict provider-call quota
  limits, no speculative data for unavailable financial statements.
- [ ] Compare real-historical selected symbols vs manually annotated support
  and record calibration diagnostics/false positives/false negatives.

### P2 — Telegram stock lifecycle (after data/time source validation)
- [ ] Add RLS-scoped per-user stock watch preferences and immutable scenario
  snapshots with dedup event keys. Alert transitions: support touched,
  EOD BUY confirmation, support invalidation, EOD crossing stop/TP.
- [ ] Send only verified EOD/delayed messages with timestamps and clear
  "not broker live" labels, or upgrade event cadence only with licensed
  live quotes later. Keep user opt-in, rate limits, bot token in server secrets,
  bounded retries, delivery response/audit, and account isolation.
- [ ] Do not call a signal confirmed because an intraday quote was unavailable.

### P3 — Gold high-impact news (only Gold surface retained)
- [ ] Reuse the existing high-impact news hub (CPI, PPI, NFP, FOMC, PCE,
  GDP, jobs, other material releases) rather than a second Gold analyzer.
- [ ] Verify official actual/forecast/revisions and timestamps. Keep
  conditional qualitative BUY/SELL **bias** separate from executable orders.
- [ ] Require market price-response confirmation from an entitled reliable
  source before describing a bias as a trade-ready scenario; if not
  accessible, WAIT for market confirmation. Preserve official event source
  and keep manual broker confirmation.

### P4 — End-to-end operational acceptance
- [ ] Real authenticated smoke on mobile/desktop, varied tickers and
  market closures; verify one compact decision card and no old breakout.
- [ ] Walk-forward and held-out evaluation of swing methods,
  after realistic fees, slippage, spreads and price limits. Report
  expectancy, drawdown, profit factor and failure coverage.
- [ ] Monitor API quota, stale EOD, missing financial data, Telegram
  failures, and unconfirmed market events. Feature-disable on errors.
- [ ] Never infer profitable strategies or a high win rate from unit tests.
