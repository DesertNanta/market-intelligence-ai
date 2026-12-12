# Unified HFM Gold news gate / MT5 technical-plan display — 12 Dec 2026

## Observed gap
The preexisting independent M5 opportunity component correctly suppressed **current** indicative entry levels during official-news BLACKOUT and CALENDAR_UNVERIFIED. But the older H4/H1/M15/M5 `HfmMt5ReadOnlyPanel` displayed a technically valid BUY_LIMIT/SELL_LIMIT entry/stop/target and chart overlays even without checking the current official calendar. A broker LIVE status alone was insufficient for news-risk clearance.

## Implemented on Draft PR #39
- A single authenticated official BLS/Fed plus optional BEA/Census calendar pull is owned by the HFM parent while local bridge consent is enabled. The same snapshot is passed to the M5 research child, keeping both Gold panels consistent without duplicate fetches. A separate top-level news event panel continues its independently refreshed display via the existing server cache.
- Pure `assessHfmGoldDisplayGate` yields **WAIT DATA**, **WAIT TEKNIKAL**, **WAIT NEWS**, or **RISET**. It only allows indicative levels on a technically valid setup when broker quote passes validation and the official news guard is NO_BLACKOUT_DETECTED.
- Entry LIMIT, Stop Loss, Take Profit cards **and HFM chart plan overlays** are hidden when data or news gate fails. Research indicator values and historic evidence remain visible. No signal/order generation algorithm, broker positioning, frozen HFM V2-A journal or SHA locks are modified.
- `assessUsNewsGuard` now treats a missing BEA/Census coverage declaration from the official-source payload as UNVERIFIED (previously its optional absence could erroneously clear the gate). Known blackout takes precedence over partial coverage.
- No false live readiness: even with fresh data, clear covered calendar, and technical setup, the result is **RESEARCH_ONLY**, not confirmed profitability or permission to trade.

## Tests and acceptance
Synthetic tests exercise stale/unavailable coverage, confirmed blackout, missing data, WAIT technical, shared prop wiring and hidden entry/chart overlays. GitHub CI must pass before acceptance. On Windows, preserve MT5, supervisor and V2-A while updating the branch. Reload Decision Desk and verify both the HFM technical panel and the M5 panel display WAIT NEWS together whenever source unavailable. Only user-initiated manual broker/MT5 orders are allowed; no orders are placed by this change.
