# Backtest Historis IDX — QC

**Date:** 2026-12-03  
**Branch:** `feat/idx-ema-backtest-research` (stacked on PR #6→#5→#4→#3→#2).  
**Scope:** deterministic research backtest, **not** the PRD's full strategy optimizer or validated trading system.

## Strategy / execution assumptions

- Historical IDX EODHD `UNADJUSTED_OHLC`, up to 500 previously returned bars, **no extra provider request**.
- Signal only after closing candle t: `EMA20` crosses `EMA50`. Both EMAs seed from their **own prior-period simple average**. `ENTER` LONG when EMA20 crosses above EMA50, `EXIT` on crossing below. No short or leverage.
- The simulated buy/sell is filled **only at the following session's opening price** (t+1). A last-candle signal without a following session is **not filled**.
- Position sizing buys full lots of **100 shares** using cash on hand, no borrowing. Invests up to available cash on crossover; this is **not** risk-optimized per trade.
- User must enter **starting capital**, **buy commission**, **sell commission**, and **slippage** percentages. Fee and slippage values must be finite in the range 0–2% each; zeros must be explicitly entered. No invented broker defaults.
- Buy fill = next open×(1+slippage); cash cost = price×shares×(1+buy fee). Sell fill = next open×(1−slippage); cash proceeds = price×shares×(1−sell fee).
- Equity drawdown is marked at closing price; any open final position is **marked** to last close but not booked as a closed sale. No fake win rate if no closed trades.
- Transactions include signal date and execution date to make look-ahead violations visible.
- This is in-browser, read-only. No Supabase writes, no order placement, no scheduled run, no provider requests beyond the existing single-stock EOD lookup.

## Limitations and risk

- Corporate actions, raw OHLC unadjusted history, survivorship/delisting, liquidity, variable spread, price limits, partial fills, tick sizes, taxes, funding, dividends and portfolio exposure are **not modeled**. Do not interpret results as realistic live execution.
- No out-of-sample holdout, Monte Carlo, walk-forward optimization, multiple benchmark universe or validated forecast. Historical return/win rate is **not** a probability of future profit.
- Historical fees, slippage and broker fill assumptions must be reviewed by the user. The app does not recommend particular assumptions.
- This is a **single strategy example** for testing the infrastructure, not calibrated BUY/SELL advice.
- Requires at least 60 original daily bars; invalid OHLC, duplicates and non-chronological data must fail closed.

## QC gate

- [ ] Unit tests: next-open fills, no future leakage, cash cap/100-share lots, nonnegative commission/slippage validation, no fake win-rate, last-bar unfilled signals, no data mutation.
- [ ] CI web-check & api-tests including production build + private runtime smoke.
- [ ] Vercel Preview READY and market endpoint protected by login.
- [ ] Owner inputs realistic assumptions on BBCA/BBRI/TLKM Preview and checks trade chronology; raw split/dividend cautions visible.
- [ ] Production release blocked pending upstream PR sequence and owner QC acceptance.

This PR is a step toward FR backtesting and performance analytics, **not full PRD completion**.
