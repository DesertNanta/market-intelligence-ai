# Development QC — Weekday-aware EOD coverage (stacked PR)

**Date:** 2026-12-03 · **Base:** `feat/relative-volume-eod-qc` (PR #2, not `main`)  
**Change branch:** `feat/eod-session-coverage-qc`

## Problem reproduced in the authenticated Preview

BBCA, BBRI and TLKM each displayed "9 jeda waktu >3× interval median", inherited from the generic CSV technical screener. That heuristic compares **calendar elapsed times**, not a verified IDX trading-session calendar. Consequently it should **not** be interpreted as nine genuinely missing sessions.

## Proposed solution

New pure `inspectEodSessionCoverage(candles)` analyzes original EODHD candle timestamps in UTC and returns:

- `NO_WEEKDAY_CANDIDATES`: no weekday dates fall strictly between adjacent EOD candles, after excluding **Saturday and Sunday**;
- `REVIEW_MARKET_CALENDAR`: some Monday–Friday dates have no intervening candle. Those dates may be **official IDX holidays, suspension, data limitations**, or actual missing provider records; the detector does **not** distinguish these cases automatically;
- `INSUFFICIENT`: fewer than two candles.

For each candidate gap, record the previous and next observed EOD date, the number of Monday–Friday dates strictly between them, and the first/last candidate date. Display the last 12 intervals and retain aggregate totals for all intervals. The API only returns these **derived dates**, without additional vendor calls or storage; it does not replace, synthesize, or delete candles.

The existing `inspectCandleQuality` anomaly flags remain unchanged. The generic calendar-gap observation is still visible but now directly explained next to a separate, more informative **Pemeriksaan cakupan hari kerja** panel.

## Acceptance criteria

1. Friday-to-Monday is expected **zero candidate weekdays**.
2. Thursday-to-Monday and Friday-to-Tuesday flag one weekday candidate, **not** every calendar day.
3. New-year long weekends are not called a provider error merely because a holiday may occur.
4. Across longer intervals, total candidate counts remain accurate; the visible list is capped, not the total.
5. Empty/short input, invalid order, duplicate EOD dates and inconsistent UTC timestamps cannot fabricate a pass.
6. Three ticker lookups still require Supabase login. No credentials, broker trades, scheduled polling, external holiday or license-cost assumptions.
7. GitHub Actions `web-check` (lint, typecheck, tests, build, private runtime smoke), `api-tests`, and Vercel Preview must pass before owner UI QC.
8. Run a real authenticated BBCA/BBRI/TLKM Preview lookup to inspect the new panel. Verify candidate dates against an **authorized official IDX exchange calendar** before declaring missing trading sessions.

## Important limitations

This is **weekend-aware**, **not fully exchange-calendar-aware**. Do not claim that the feature verifies official 2026 IDX holidays or resolves all 9 original heuristic intervals. The new numbers may differ from the old "9" because the two algorithms answer different questions. Do not imply past source data were changed.

## Release process

This PR should target PR #2's branch, not production `main`, because it depends on types/components introduced in #2. Neither PR is authorized for production deployment until approved under its corresponding QC gate. After PR #2 is merged, the new branch can be retargeted to `main` and the live-preview acceptance repeated.
