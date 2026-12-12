# IDX WAIT technical watchlist — 12 Dec 2026

## User-derived evidence
Eight valid EODHD IDX stock histories from limited curated sample. No final conditional BUY: 7 show RVOL20 below 0.70 or unavailable, 5 have no independent BUY setup, 1 fails RSI14. BBCA, ICBP and UNTR each have only the RVOL veto in the latest user screenshot. No fundamental API calls, so no verified fundamental qualification can be inferred.

## Change (research-only, no extra API requests)
- `selectIdxTechnicalWatch()` derives up to 3 candidates from **existing authenticated discovery response**, for rows currently marked `eligibleBuy=false`, `fundamentals=null`, and with **exactly one blocker**, the RVOL20 veto.
- The existing conditional BUY plan must be present with finite close/entry/stop/target, fresh/clean EOD candles, reference close >Rp50, and estimated average turnover >=Rp1bn/day. No other failed gate is ignored.
- Candidates are ordered first by measured RVOL20 closest to 0.70 (unknown last), next by turnover, then alphabetically. This is a monitoring order, **not win-rate, predicted profit or trading priority**.
- `/workspace/stock` now displays **Saham untuk dipantau · belum memenuhi syarat BUY** when the BUY shortlist is empty. It shows EOD close, RVOL20, RSI14, turnover, EOD date, unverified fundamental status, and link to existing stock chart/analysis.
- No new API endpoint, fundamental query, settings migration or provider requests. No change to production, XAUUSD observer, paper journals, or original strict `topBuys`.
- If no technical near misses are present, the panel clearly says none qualify; it does not construct fake BUY suggestions.

## QC
Run CI synthetic-only and web tests plus build, Windows launcher offline. Synthetic tests verify sorting, unique near misses, no mutation, strict no-BUY/multiple-veto/stale/low-liquidity/fundamental-fail exclusion.

Windows:
```powershell
cd "$env:USERPROFILE\market-intelligence-ai-v2-web"
git pull --ff-only origin feat/hfm-v2-regime-pullback-research
```
Refresh `http://localhost:3000/workspace/stock` using Ctrl+Shift+R. With the recent no-BUY sample, the new WATCH panel may display BBCA/ICBP/UNTR if those rows continue to satisfy the above conditions. They **are not fundamentally verified or approved for entry**. No restart of the HFM research processes is necessary.
