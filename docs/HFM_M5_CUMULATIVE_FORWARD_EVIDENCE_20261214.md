# HFM M5 lifetime forward evidence — 14 Dec 2026

## Problem and scope
Windows QC showed valid HFM XAUUSDc LIVE quotes and verified M5 observer, but the daily funnel resets every WITA midnight. This makes the number of observations and quote-side resolutions across days difficult to assess. Most importantly, **no quote observation or candidate is an executable trade or established strategy edge**.

## Changes
- Read-only `cumulativeEvidence` derives all recorded local decisions from the independently SHA-256 verified append-only M5 decision journal and first observed sampled-quote outcomes from the separate SHA-256 verified quote outcome journal.
- Explicit categories: `TP_OBSERVED`, `SL_OBSERVED`, `TIME_LIMIT`, `DATA_GAP`, `OBSERVING`, `NOT_MONITORED`. No approximate fills, simulated PnL, success probabilities, or implied win rate.
- The local observer's `/v1/intraday` response adds versioned, conservative `evidence` and retains `tradeReady:false` / `realizedPnlAvailable:false`. The existing per-day legacy API fields remain unchanged.
- The TypeScript parser requires internally consistent integer counts and refuses malformed/forged readiness status. It permits an **absent** evidence field to support an already-running old observer without spoofing a lifetime history.
- Gold UI displays cumulative lifetime-of-LOCAL-LEDGER counts only when the new observer actually supplies them; no change to M5 scanner signal gating, CPI/news gate, paper/forward V2-A freeze, or HFM MT5 clock correction.
- Evidence only covers periods that were actually recorded while the computer and observer were running. Rejected M5 decisions remain WAIT; the ten daily candidate target is not a fill quota or claim of accuracy.

## Safe rollout
GitHub CI validates synthetic multi-day summaries, source parser errors, old-observer compatibility, and zero order execution. Do not restart or replace the running supervisor while paper positions are open. To display the new cumulative panel, wait for a safe stopped research session, update the working-tree branch, and start the supervisor once. No real broker order, subscription, or Production merge.

## Further work before live suitability
Collect adequate out-of-sample candidate observations, assess news regime, measure slippage and observed execution costs, run truly independent M5 strategy backtests with conservative fill assumptions, and maintain a manually approved demo-first gate. Lifetime raw counts **are not** an out-of-sample profitability test.
