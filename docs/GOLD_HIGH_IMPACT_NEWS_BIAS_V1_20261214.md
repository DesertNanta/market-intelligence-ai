# Gold High-Impact News Bias V1 (14 December 2026)

## Scope and evidence
The user wants concise XAUUSD **BUY / SELL / WAIT bias** resembling a human fundamental-news analysis, with CPI/NFP/PPI/FOMC/PCE/GDP/Retail Sales scenarios. The existing free BLS, Fed, BEA and US Census feeds deliver official **release schedules**, but NOT independently sourced consensus forecasts or minute-by-minute actual releases. This release must not fabricate actual/estimate or pass `actual:null` as zero.

## Decision engine (pure; no external AI/LLM call or paid subscription)
- **Pre-news, before the 30-minute blackout:** shows tentative `BIAS BUY` or `BIAS SELL` only when HFM MT5 broker quote fully validates and H4 and H1 EMA trend agree; this is explicitly labeled a **technical pre-news tilt**, **not** a fundamental prediction or validated trading setup.
- **Known news blackout (from -30 to +45 minutes), or entire Eastern date of a date-only FOMC meeting:** always `WAIT`, despite pre-news trend or apparent price movement. Suppression of Gold technical entry remains enforced in `assessHfmGoldDisplayGate`; this UI cannot override it.
- **45–180 minutes post-release:** if HFM quote valid, aligned H4/H1 trend, stable pre-event M5 ATR baseline and at least two consecutively closed M5 bars after the known release move in that direction by >=max(0.65 ATR, 3x spread), show a **LOW-confidence observed price-reaction bias**. This is NOT a verified economic surprise; absent bars, wrong MTF trend or insufficient move => WAIT.
- **Official calendar unknown, insufficient BEA/Census coverage, no upcoming high-impact event, invalid/no broker quote:** `WAIT`.
- **Always** shows separate conditional BUY (cooler/weaker/dovish) and SELL (hotter/stronger/hawkish) news branches with CPI core, NFP jobs/wages/unemployment and FOMC statement/dot-plot/press-conference caveats. FOMC has NO fabricated statement minute. Does NOT claim forecast/actual figures, odds, live surprise, executable entry or real orders.
- `GoldNewsBiasPanel` is visible immediately under the compact Gold primary decision on Desk and Gold pages; advanced rationale is opt-in, preserving low-text preference.
- Reuses one authenticated official calendar snapshot and existing HFM bridge validation, with no extra requests or subscriptions. No frozen HFM V2-A, worker, journal or broker execution changes.

## Safety and QC
Tests cover CPI pre-news BUY/SELL, no-data WAIT, calendar age/source, blackout boundaries, FOMC date-only, closed-bar post-release behavior, and UI wiring. GitHub CI and local Windows visual QC are required. Do not claim strong predictive accuracy or profitable win rate without independent out-of-sample, live actual-vs-consensus source, yield/USD confirmation, and fee/slippage audit. Do not restart launcher while paper positions open. PR stays draft / no production deploy.
