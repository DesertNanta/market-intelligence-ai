# CPI News Intelligence — pilot research (TikTok reference)

Reference reviewed via vidIQ: https://www.tiktok.com/@el.narendra15/video/7718650758643633409

Observed (not independently verified): on-screen forecast Core CPI m/m 0.2% vs 0.3% previous; PPI 1.4% -> 0.3%; Core PCE 0.3%; card claims "81% dovish", and "actual <= 0.2% BUY / > 0.2% SELL". Actual CPI release value was not visibly verified, and a BUY position was already held ahead of the release. Do not infer tested profitability from a single clip.

## Pilot
- Authenticated /workspace/gold/news; input manual previous, forecast, actual, PPI, Core PCE, release time and source.
- Forecast change and contextual indicator trends show a qualitative bias, **not** an estimated probability.
- Before actual release, missing/invalid data, or exact match to forecast: WAIT.
- Surprise below forecast indicates conditional BUY_CANDIDATE; above indicates conditional SELL_CANDIDATE, only if the user manually confirms post-release price behavior and broker spread.
- All outputs are **research-only**. No API feed, verified tick, automated execution, live countdown, or evidence of calibrated predictive accuracy.
- After release compare with verified source (e.g. US BLS) and USD/yield market response. Do not trade before the data is confirmed.
- Next phase: official-provider ingestion, release timestamps and vintage/revision storage, price/spread validation, event replay and out-of-sample calibration before any real-time signal classification.

## QA
From apps/web run `npm ci && npm run test:market && npm run typecheck && npm run build`.
Not yet run by the GitHub connector; review CI before merge.
