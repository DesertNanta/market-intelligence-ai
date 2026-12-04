# Market Intelligence AI — HFM V2 Regime + Pullback Research Specification

**Status:** `DESIGN_ONLY` · **strategy is NOT implemented and has NOT been backtested** · **no live BUY/SELL**.

This is a pre-specified exploratory candidate family, to be implemented independently from Baseline V1. The 2021–2026 dataset has already been investigated by V1. V2's historical estimates will therefore be **exploratory**, including any reused calendar 2025/2026 data. Genuinely prospective results after 2026-12-04 are required for an independent deployment review.

## Hypothesis (not an established market truth)

The baseline EMA20/50 M15 cross is too permissive in non-trending/choppy conditions, and the 2R target with short holding time cannot overcome repeated stop-outs after realistic costs. Test whether *trend-regime alignment plus a confirmed M15 pullback* increases signal quality while lowering overtrading, instead of mining the baseline's unusually profitable historical hours or reversing SELL bias.

## Candidate V2-A (frozen initial specification)

1. **Market data:** HFM broker-verified `XAUUSDc` closed OHLCV M15/H1 only. No price inferred from TradingView, generic XAUUSD or synthetic source. Tick Bid/Ask and actual fills are not present in this export.
2. **H1 trend regime:** EMA50 above EMA200 with H1 close above EMA50, and EMA50 slope positive over 5 fully closed H1 candles for BUY. Reverse for SELL. Require EMA separation >= 0.3 × H1 ATR14; else `WAIT / RANGE`. Indicators computed from **prior closed** H1 candles at M15 signal close.
3. **M15 setup:** EMA20 > EMA50 for BUY (reverse for SELL). Prior closed M15 close at/below its EMA20; current closed M15 close recovers above its EMA20, with bullish candle (close > open). Reverse for SELL. RSI14 filter: BUY 45–65, SELL 35–55; ranges are **a-priori research defaults**, not optimized parameters or evidence of alpha.
4. **Liquidity/cost guard:** If the most recently observed M15 spread >= 0.2 × ATR14, `WAIT`. If quotes stale, H1 data stale or there is a discontinuity >1 closed M15 interval, `WAIT`. Do not model execution from M15 spread as true tick Ask.
5. **Candidate entry simulation:** next contiguous M15 bar *open* only. Spread and slippage adverse per side. Conservative stop/target ordering within a candle, gap-open handling and timeout. `SL = 1.75 × M15 ATR14`, `TP = 2 × price risk`, max 32 M15 bars; fixed before reading results. No same-candle lookahead. No re-entry while position active.
6. **Cost sensitivity:** predeclared `slippage / extra spread` points: `0/0`, `10/10`, `25/25` with historical recorded spread always present. Commission/swap still unmodeled; visible limitations.
7. **Chronological research:** train = 2021-12-04 to 2024-12-04 UTC; validation = 2024-12-04 to 2025-12-04 UTC. The 2025-12 to 2026-12 segment is **not admissible as fresh V2 holdout** since already viewed. Do not return promising historical optimization of that segment.
8. **Outputs:** total setups, triggered candidates, skipped by regime/spread/gap, trades, win rate, profit factor, expectancy in R, peak-to-trough DD in R, buy vs sell; breakdown by year, but no optimizing on period/clock groups.
9. **Research gating:** if training or validation negative at 10/10, cannot promote. If positive on both, still `EXPLORATORY_ONLY`; no authenticated real-broker order, paper `ENTRY_READY` or Production release.
10. **Future fresh QC:** freeze code SHA, strategy parameters, costs, data checks and alert cadence BEFORE collecting future forward observations. Require a sufficient forward sample and robustness to adverse costs, and separately scrutinize session-aware spread/clock issues. Pre-specified sample acceptance guidance: at least 100 completed forward trades across at least 3 calendar months for preliminary screening, with positive realized expectancy, profit factor > 1 at stressed costs, and independently acceptable drawdown; these thresholds do **not** create guarantees, and larger samples may be necessary.

## Quality gates before coding V2 PnL

- **Q0:** original five-year audit PASS, daylight-saving/clock alignment and lengthy gap classification reviewed.
- **Q1:** closed-bar indicator fixtures, H1 not leaking, no same-bar entry, monotonic timestamp checks, exact instrument point/tick size.
- **Q2:** frozen first candidate parameters and no hyperparameter search on 2025/2026 examined holdout.
- **Q3:** fill model tests for gap open, spread/Ask approximation, same-bar SL/TP conflict, and delayed-entry behavior.
- **Q4:** train and validation PnL in 0/0 10/10 25/25; report each even if negative, do not silently discard failures.
- **Q5:** prospective paper evidence using new broker observations, separate from the already-inspected history.

## UX constraints

The chart widget can display a historical candidate `RESEARCH SIGNAL` but must not label it `ENTRY READY` and must not present an unverified order price as an immediately executable market recommendation. For a real-time signal, check live HFM Bid/Ask and freshness with broker-specific symbol `XAUUSDc`; if live data unavailable or inconsistent, return WAIT. No auto order execution at this stage.

## Current deliverable boundary

The supplied uploads contain results and diagnostic aggregates, not raw five-year OHLCV or per-candle tick execution. They are sufficient to reject Baseline V1 and specify V2 research but **cannot demonstrate V2 performance**. A separate local implementation will be required to calculate real V2 outcomes. Avoid claims that V2 is implemented, passed tests, or is profitable at this stage.
