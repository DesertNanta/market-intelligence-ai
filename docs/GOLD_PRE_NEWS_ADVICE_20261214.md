# Explicit pre-news Gold recommendations — 14 Dec 2026

## Goal
The owner wants recommendations **before** CPI/PPI/NFP/FOMC release. A BUY/SELL fundamental *research bias* can be generated from the existing source-verified Treasury and ECB evidence without waiting for HFM H4/H1 alignment, but must not be misrepresented as consensus-based release predictions or order permission.

## Implementation
- New pure `recommendGoldBeforeNews` computes upcoming event time, WITA display/countdown, independent **BUY BIAS / SELL BIAS / WAIT** headline, event-specific opposing scenarios (PPI/CPI/PCE core inflation, NFP jobs/wages/unemployment, FOMC dot plot/statement/press, GDP/retail growth), and a short conditional recommendation.
- Direction always matches the existing `assessOfficialGoldFundamental` source-verified result; no invented bias when sources disagree, are missing, unverified or stale. Confidence is low or low-moderate qualitative and not a win probability.
- No event = WAIT. Before release (>30m) = PRE_RELEASE and advice; within 30m = BLACKOUT, previous contextual direction may be shown but **orderAction WAIT**. After scheduled release = POST_RELEASE, **pre-news direction retired to WAIT** until verified actual/consensus plus price reaction exists. Date-only FOMC = no made-up statement time; all-day NY meeting remains blackout.
- For a timestamped event, identifies the earliest review opportunity as **release +45 minutes** under existing conservative blackout. Monitoring initial volatility 5–15m can still be done as observation, not entry.
- New compact `SARAN SEBELUM NEWS` box automatically appears at top of existing fundamental outlook, with countdown and two conditional scenario columns; no new broker, order API, subscription, background task, or frozen HFM V2-A changes.

## Validation
Synthetic tests cover BUY/SELL, contradictory sources, blackout and post-release retirement, Fed precision, event-specific language and UI wiring. Run CI and HFM offline; Windows view plus real Treasury/ECB upstream validation still required before user considers dashboard data operational. Not READY_FOR_LIVE.
