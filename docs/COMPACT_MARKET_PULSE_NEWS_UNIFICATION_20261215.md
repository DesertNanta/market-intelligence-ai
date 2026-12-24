# Market Intelligence AI — Compact News and Auto-on-Open Market Pulse

## User request, 2026-12-15
Unify redundant CPI + all-high-impact news pages; avoid oversized
mobile dashboard; on opening, show automatic XAUUSD and BEI research
with conditional direction, entry/SL/TP when current source validation
actually permits it. Do not fabricate buy/sell on unavailable feeds.

## UI changes
- The previous phone tabs `News High Impact` / `Gold` / `IDX` /
  `News Analyzer Lengkap` collapse to **3 tabs**:
  News & Dampak Gold, XAUUSD, Saham BEI.
- One **GoldHighImpactNewsAnalyzerPanel** is the primary News UI.
  The video-inspired Core CPI m/m surprise reasoning appears **inline
  as a collapsed detail only when a CPI event is selected**, not an
  independent dashboard or second Economic Events API request.
  Previous Core CPI module remains in code for research compatibility,
  but its legacy component is now a backwards-compatible alias.
- Detailed BLS/Fed/BEA/Census calendar and Telegram news reminder
  options are an optional, lazy-mounted section *inside* the News tab,
  not another always-open card or navigation link.
- `/workspace/gold/news` also mounts just the unified analyzer.
- Top of mobile workspace shows **Market Pulse** Gold/IDX previews.
  Cloud alert monitoring, price watches, momentum controls, Telegram
  preferences are grouped under a collapsed optional section.
  Closing monitoring UI has NO effect on backend Cron notifications.

## Auto-on-open research
- Client requests three existing authenticated endpoints on first
  visible mount: H1 Gold retest, unified official news risk, cached IDX
  daily research. If the authenticated daily snapshot is NOT READY,
  it falls back to the existing account-specific `/api/market/discover`
  EODHD scanner (up to 8 histories + fundamentals; cached and
  HMAC-signed server-side up to 30 minutes). User is warned that it
  may consume included provider API credits. There is no added
  subscription or recurring background provider usage.
- The top summary is informational and must not be mistaken for
  verified live broker trade readiness. No price fabricated or order
  placed; `entryReady:false` and `automaticOrders:false`.
- Conditional Gold `WATCH_BUY` / `WATCH_SELL` requires:
  EODHD-delayed H1 plan with timestamp/expiry <= 2 min and quote
  age <= 3min, confirmed H1, consistent LIMIT semantics, valid
  price/stop/target ratios, official macro calendar monitor,
  a separate fresh high-impact news hub with BLS/Fed/BEA/Census
  full primary+supplementary coverage and **no nearby official
  or provider-only high-impact event**. Any invalid/partial/missing
  feed or blackout -> **WAIT**, hide all previous entry/SL/TP.
- Conditional BEI `WATCH_BUY · EOD` requires verified source,
  last 5 calendar days, safe EOD breakout SL/TP, >Rp50, and
  technical+fundamental PASS with >=Rp1bn estimated turnover if
  discovery source. Partial provider or expired report -> WAIT.
  An authenticated daily READY snapshot is preferred to avoid
  redundant provider requests if Cron is later enabled.
- Watching a setup does not imply live broker Bid/Ask, order-book,
  stop-level, ARA/ARB, corporate events, completed candle, win rate,
  or actual high-impact release data validation. These must all be
  checked manually.
- The UI checks TTL every 15 seconds while it stays open, so
  even a valid conditional WATCH turns WAIT once it expires.

## Hard limitations
- Provider financial events entitlement may be missing. The catalog
  includes 18 economic/risk categories but not all have verified
  automated release feeds; geopol crises and Fedspeak can occur
  without prepublished schedules. The user must not infer that
  all possible news are monitored or that a zero-event list is safe.
- Cloud Gold EODHD quote is NOT the HFM XAUUSDc executable price.
  Previous HFM local research was exploratory and is not validated
  for automatic execution. Orders always manual, demo first.
- BEI daily Cron remains gated by absent `CRON_SECRET` and
  `IDX_CLOUD_PUBLISH_SECRET` environment settings, so the
  auto-on-open fallback uses the authenticated bounded discovery
  API without claiming unattended daily scanning.
- No new purchases, paid providers, subscriptions, or real trades.

## QC and release
CI TypeScript, market regression tests, Next.js production build,
smoke test and preview; PR must be descendant of production commit
`1e7433c`. Verify full feature preservation; then merge to
`feat/hfm-v2-regime-pullback-research` and deploy that exact SHA.
Confirm both previous production domains point to READY deployment.
