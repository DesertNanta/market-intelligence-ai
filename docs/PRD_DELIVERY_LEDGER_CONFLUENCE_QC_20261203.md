# Market Intelligence AI — Implementation Ledger & Confluence QC

**Date:** 2026-12-03  
**Change:** `feat/deterministic-confluence-smc`  
**Parent:** `feat/eod-session-coverage-qc` (PR #3) which depends on `feat/relative-volume-eod-qc` (PR #2). No main/Production merge.

## PRD Scope & traceability: no false completion claim

The original audit recognized **36 FR**, **7 UI**, **12 NFR** (55 requirements) for IDX and XAUUSD. The prototype's currently verified features do **not** fulfill them all. Production has authenticated watchlist, journal, settings, IDX EOD lookup, and manual CSV analysis; the pending PR chain extends EOD indicators, session coverage, SMC primitives and provisional research scores.

| Workstream | Implemented or proposed now | Remaining to satisfy PRD |
| --- | --- | --- |
| IDX EOD and indicators | Actual authenticated EODHD server-only historical OHLCV; EMA/RSI/ATR; RVOL and prior-session ranges in PR #2 | Licensed intraday feed, provider reliability, complete corporate actions, 800+ ticker discovery and API quota planning |
| Market data coverage | Weekday gap report in PR #3, no new vendor calls | Official IDX holiday calendar/suspensions, verified full-session history |
| Deterministic SMC/ICT | Fractals N=2/3; close-confirmed BOS/CHoCH; wick sweeps; FVG >=0.5×ATR in this PR | Order blocks, premium/discount, active zone lifecycle, validated multi-timeframe SMC, liquidity feed |
| Seven-pillar research | Reports exactly seven domains; numerical exploratory evidence only where available; never fabricates fundamental/macro | Verified financial statements, valuations, real-time events, calibrated weights, complete risk veto and historical outcome validation |
| Trading signals | `WAIT` enforced while incomplete; source/dates preserved | Auditable 11-state signal lifecycle, explicit BUY/SELL/HOLD/WAIT rules, scenario generator, price observer, outcomes |
| Risk sizing | User-entered cash/stop/target/risk%; long-only floor to 100-share lots; cash and risk caps | Exchange tick ladder, commission, tax, slippage, split adjustment, realized fills, portfolio exposure |
| XAUUSD | Existing manual CSV research | Validated **spot XAUUSD** provider, real tick/intraday streaming, MT5 Windows dependency, DXY/US10Y/economic calendar (do not substitute crypto PAXG) |
| Operational platform | Supabase Auth, RLS, Vercel, GitHub CI | Redis/worker pipeline, Timescale benchmarks, telemetry/alerts, fully automated ingestion, retention, security test/review |
| UX | Responsive workspace, stock search, historical chart, watchlist, journal, settings | AI scanner, gold full page, independent score/model explanation, in-app notifications, backtests and performance dashboard |

## Mechanics introduced in this PR

### SMC
- Each swing high/low requires strict fractal `N=2` (switchable to 3) with `N` candles on both sides; a pivot is **not available until the confirming right-hand candles close**.
- Crossing an *already confirmed* pivot is determined by the **close** and previous close. Same-direction breaks are BOS; opposite-direction breaks are CHOCH after a direction has been set. Wick-only penetration that closes inside is a historical liquidity-sweep observation, not a BOS.
- Three-bar FVG is shown only if gap >= 0.5 × **latest 14-period simple true-range ATR**, using only already seen bars. Gaps are `HISTORICAL_UNVALIDATED`, not live orderable zones. Full order-block/zone mitigation algorithms are **not** implemented.
- Swing/event/FVG lists are capped to recent histories, with historical date/timeframe and `DETERMINISTIC_EOD_UNADJUSTED` provenance.

### Seven-pillar research
The inventory is: trend (EMA), momentum (RSI), volume participation (RVOL), volatility (ATR%), market structure (fractal SMC), fundamental (unavailable), macro/news (unavailable). Numerical values `0–100` are **experiment-only descriptive scales**, not calibrated probabilities. Average score is over only observed technical items and is always labeled **partial**; absence is null, never neutral 50 or a positive score. Hard data-quality veto triggers on stale EOD and reviewed OHLC anomalies. Weekday-candidate gaps are a warning, not confirmed missing sessions. **Action is always WAIT** and `forbiddenAsSignal=true` at this stage. The stock-only exposure is explicitly `IDX_LONG_ONLY`.

### Risk calculator
- This calculator **only** uses user-provided equity IDR, risk percent (0 < risk ≤ 5), hypothetical stop/target, and latest **historical close** as an explicitly non-executable reference.
- Mathematically `risk/share = close - stop`; `reward/share = target - close`; `risk budget = equity * risk% / 100`; quantity is floored to full 100-share lots under both the risk **and available cash** caps.
- Valid LONG-only ordering requires `0 < stop < reference close < target`. Missing/invalid input produces no quantity. Stop gaps can exceed theoretical risk; fees, ticks, liquidity and tax are **not** estimated. Never issue orders or auto-save entries.
- Exact out-of-sample performance, success rate, AI-calibrated confidence, BUY/SELL and predicted P/L are **not** claimed.

## QC

- [ ] GitHub Actions API tests
- [ ] GitHub Actions web lint, TS typecheck, Node test suite, build and runtime smoke
- [ ] Vercel Preview READY, unauthorized endpoint returns 401
- [ ] Authenticated owner tests BBCA, BBRI, TLKM: correct EOD date; SMC panel populated appropriately; missing fundamentals/macro clearly noted; `WAIT` not a trading signal; manually entered risk budgets produce full lots only
- [ ] Review PR dependency and approve any main/Production release in order

## Remaining completion gates

Full PRD delivery still requires licensed data/provider configurations, external service credentials, Timescale/Redis-worker deployment plans, separately tested fundamental/macro and XAUUSD providers, performance/backtest evidence, security checks, and validated trading lifecycle requirements. Each must be implemented in a traceable PR with automated tests and evidence; never fill gaps with mock live prices.

No Supabase schema changes, no external purchases, no broker integration, no AI-provider secret changes, no autonomous order execution, and no production merge are introduced by this PR.
