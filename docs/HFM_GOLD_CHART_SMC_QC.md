# HFM Gold: chart + closed-candle market structure, phase QC

**Scope:** an isolated dependent Draft PR on top of PR #23. **No merge, no
Production deployment, and no broker trade execution** until owner QC.

## Chart

- Source **only** the local `HFM_MT5_BRIDGE_V1` XAUUSDc payload from the
  owner's own Windows terminal. Never use EODHD delayed XAUUSD.FOREX as a
  silent fallback.
- Offer M5 / M15 / H1 / H4 tabs, 72 most recent **completed** candles,
  broker tick volume and EMA20/EMA50. Chart labels use WITA, even on a
  differently configured browser.
- When the snapshot is no longer fresh, historical OHLC may be examined,
  but label the chart **WAIT / HISTORY**, hide stale **Bid/Ask** and
  entry/SL/TP overlays, and hide read-only trade plan values.
- Browser re-validates broker timestamps every second and on
  tab visibility/focus; refreshes local payload approximately every 5 s
  when visible. No quote may stay `LIVE` simply because React did not poll.
- Reject conflicting `tickAt` and `tickAgeSeconds` and suspect
  `rawTickAt` versus `rawTickAgeSeconds`; reject future browser
  quote beyond 5 seconds, without weakening +2h explicitly corrected
  broker tick detection.

## Conservative structure definitions — research only

- Confirmed swing high/low requires **two closed candles to the left and
  two to the right**. A structural break is confirmed only by a
  subsequent *close*, not a wick, crossing that pivot by more than
  one broker tick.
- Initial/continuation break is labeled **BOS** and an opposite break
  after a prior trend break is **CHoCH**. This is a deterministic
  simplified operational definition, not a universal SMC standard.
- A liquidity sweep is a wick outside the previous ten **closed** candles,
  closing back within the range. `BULLISH` means sweep below a prior low,
  `BEARISH` means sweep above a prior high.
- An FVG is a three-closed-bar gap separated by at least two broker ticks,
  excluded if any later completed candle touches its near edge;
  only the last 24 closed bars are considered for reporting.
- The HFM 3R/5R technical research gate now requires a recent (<=16
  completed bars) M15 BOS or CHoCH **aligned with H4/H1 EMA trend**.
  An opposite M5 liquidity sweep in the last 3 closed bars blocks the
  technical plan. FVG is shown for context, not presented as a validated
  order block and is **not** a required setup criterion.
- This engine does **not** yet implement or verify OB, session liquidity
  pools, news calendar CPI/NFP/PPI/FOMC, or a real-order fill simulator.
  Inference about trade profitability is prohibited; quote freshness
  means only data readiness, **not** entry approval.

## Tests / release gate

- Fake fixtures: BOS cannot appear before the confirming right-side
  candle, CHoCH direction changes, wick sweep closes inside range, FVG
  must be unmitigated, malformed bars cannot fabricate structure.
- Browser fixture: future (+8s) quote or contradictory tick-age metadata
  veto a supposedly LIVE snapshot.
- Prior API and MT5 tests, BUY/SELL LIMIT synthetic technical screening,
  lint/typecheck, Next build and runtime smoke must all pass.
- Browser/owner manual QC still needed once Preview deployment is
  available: compare the actual price/candles, inspect each timeframe,
  confirm instant WAIT when bridge stops / tab resumes.
- Deploy at no extra monthly cost; do not upgrade the Vercel plan without
  user consent.

## Pull request stacking

1. #22 HFM MT5 local read-only bridge (broker owner QC PASS).
2. #23 HFM closed-candle multi-timeframe technical research (CI PASS).
3. Current Draft: chart + conservative structural context + data freshness.

Do not merge child branches before their parent and explicit owner QC.

## Owner's exact browser QC sequence (Preview only)

1. Run HFM MT5 and Windows local bridge (manual +2h offset only while
   verified). Keep PowerShell open and confirm the browser's
   `http://127.0.0.1:8765/v1/snapshot` reads `LIVE`.
2. Open the **Preview corresponding to this exact commit**, log in, navigate
   Gold, click *Hubungkan MT5 lokal*, and grant localhost permission to the
   trusted Preview domain if prompted.
3. Verify Bid/Ask against the **same-time** Market Watch, then click
   M5/M15/H1/H4; note the WITA axes and EMA20/50 lines. No CSV upload.
4. Confirm WAIT is the default when any H4/H1/M15/M5 validation fails, and
   that BOS/CHoCH/FVG describe closed bars only (not incoming ticks).
5. With page still open, stop Python bridge via Ctrl+C. Quote and any old
   trade plan must stop appearing as current; after restoring bridge,
   the data must pass fresh validation before levels can reappear.
6. Switch tabs / suspend for over 15 seconds and return. Any retained
   stale quote must be WAIT until a fresh snapshot is checked.
7. Confirm there is no auto-entry button or account credentials, and no
   private MT5 data are posted to a cloud endpoint.

**Do not substitute an older READY Preview**: it may not contain the latest
source/chart/safety changes. Where Vercel Free build quota prevents an exact
Preview, UI QC is pending, not PASS.
