# HFM XAUUSDc — MTF read-only technical research QC

> **Draft PR #23, dependent on PR #22.** No Production promotion or trading automation.

## Input contract

- A locally verified HFM MetaTrader5 `XAUUSDc` snapshot with same-PC loopback,
  `brokerVerified: true`, `status: LIVE`, valid broker Bid/Ask, spread,
  contract specification, and 240 closed OHLCV-tick bars across H4/H1/M15/M5.
- The JavaScript engine revalidates each snapshot against **current browser UTC**,
  regardless of whether the prior snapshot was marked `LIVE`.
- HFM Cent account's observed raw tick timestamp was +2h; local bridge
  uses an **explicit, operator-verified +2h correction** and retains raw and
  normalized tick timestamps. The user confirmed Bid/Ask match Market Watch.
- Market Watch equality is a terminal-level check; a browser Preview/local
  secure-context permissions end-to-end QC is still outstanding.

## Deterministic technical criteria (initial conservative prototype)

1. H4 and H1 require aligned EMA20/EMA50/EMA200 trend, last closed candle
   in trend direction, EMA20 slope consistent across six closed candles.
2. M15 requires RSI14 in [50,72] for BUY or [28,50] for SELL, MACD
   histogram agreeing with direction, and close vs EMA50 agreeing.
3. M5 requires a completed confirmation candle in the trend direction,
   stronger close than the prior closed candle, and close vs EMA20.
4. Latest broker quote must remain fresh; spread <= max(0.05,
   8% of M15 ATR14), and recent M15 close must be within 1.6 ATR of quote.
5. Proposed price is the M5 EMA20 rounded to broker tickSize;
   `BUY_LIMIT` **below current Ask** or `SELL_LIMIT` **above current Bid**,
   at least the relevant broker minimum distance + spread away, but no more
   than 0.75 ATR14 M15 from quote.
6. SL uses recent eight *closed* M5 highs/lows + ATR5 buffer and obeys
   broker minimum distance. TP must have >=3:1 gross RR **before nearest
   verified H1 swing pivot**, with 5:1 only when there is room. No H1
   pivot or insufficient room means `WAIT`, not invented levels.

### What the system does not claim

- A `TECHNICAL_SETUP` is **not an executable order**, financial advice,
  a win-probability estimate, or the result of backtesting. Users must not
  assume any profit rate or confidence percentage.
- `RR=3` / `RR=5` is *gross theoretical distance ratio*; spread,
  fees, slippage, news gaps, and stop fill risks may materially change
  realized RR. Stop level 0 does not mean no broker restrictions.
- **CPI/NFP/PPI/FOMC calendar is NOT connected**, and SMC features (BOS,
  CHoCH, OB, liquidity sweeps, FVG) are NOT yet part of this prototype.
  There is no news veto and users must independently verify macro events.
- There is no auto-entry, no position data, no trade size, and no cloud
  forwarding of HFM broker data. Closing the local terminal removes the
  source. Original delayed EODHD retest is intentionally separate.
- No claim of visual Preview QC until Vercel Free build quota recovers.

## Mandatory before any release

- GitHub CI: eslint, TS typecheck, indicator and API tests, Next build,
  runtime smoke; fake-server tests must include fresh/stale/wrong broker/
  incomplete timeframe/wide spread/invalid stops/no pivot and both sides.
- Manual screenshot: browser Gold pane on same laptop as HFM MT5,
  exact Bid/Ask vs terminal and WAIT behavior after disconnect.
- Future: historical no-look-ahead walk-forward audit, broker holidays/news
  calendar integration, simulated pending fill and spread-aware risk accounting,
  SELL fixture and SMC validation, and explicit owner release QC.
