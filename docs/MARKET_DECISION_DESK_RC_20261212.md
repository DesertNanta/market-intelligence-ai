# Market Intelligence AI — Decision Desk RC, 12 Dec 2026

## Scope
Single daily destination at `/workspace/desk`: real EODHD IDX stock screener, verified WATCH-only fundamental check, HFM read-only broker bridge (M5/M15/H1/H4), research M5 scanner, and optional US high-impact economic calendar/news guard. This is a **decision-support release candidate**, **not an execution or profitable-strategy release**.

## Done
- Reuses existing authenticated Supabase account isolation, EODHD stock history, HFM local quote/observer and research journals without modifying frozen V2-A strategy.
- Stock BUY is always conditional on historical technical filters **and provider-verified fundamental PASS**. Account currently receives `Izin paket Fundamental EODHD tidak tersedia`; WAIT is preserved. No data fabricated or override of publisher status.
- US economic events: verified EODHD `GET /api/economic-events`, fixed country `US`, bounded date range, maximum 500 items, server-only token. Filter local high-impact *categories* CPI/NFP/FOMC/PCE/PPI/GDP/Retail Sales. EODHD fields: `type`, `date` UTC, `actual`, `estimate`, `previous`. Provider does not report an explicit impact grade in this endpoint; category weighting is local heuristics. Interpret WITA on client.
- Fail-closed `/api/macro/us-high-impact` requires Supabase login. In-memory provider cache (~10 minutes on success; 20 on failure) bounds paid API calls per Node process, but does NOT provide a guaranteed globally enforced quota. No credentials returned to browser. No ungrounded scheduled release if API unavailable or truncated.
- NEWS GATE: 30 minutes before / 45 minutes after tracked high-impact US events is a **research blackout**; unknown or stale calendar remains `CALENDAR_UNVERIFIED` and cannot be interpreted as no news. Source freshness <=35 minutes. Local HFM M5 candidate UI repeats news status; even when there is no detected blackout, strategy stays `EXPERIMENTAL_NOT_BACKTESTED`.
- On validated actual+estimate (after release), inflation/PCE/PPI/NFP show conditional directional **pressure** heuristics based on surprise sign, explicitly not BUY/SELL or actual broker outcome. FOMC needs statement/dot-plot/conference/yields; actual interest rate alone cannot create a signal.
- One-click Windows opener: `BUKA_MARKET_INTELLIGENCE.bat` opens the unified web desk when server port 3000 already responds; it **never auto-restarts** MT5/forward paper research. If website is down, it safely prints a startup instruction instead of risking journal disruption.
- The normal dashboard /workspace/gold also includes the news panel. Existing original screener and journal remain untouched.

## Sources
- EODHD official economic events API: https://eodhd.com/financial-apis/economic-events-data-api
- EODHD Academy on UTC macro timestamps: https://course.eodhd.com/lessons/scheduled-events
- BLS release calendar: https://www.bls.gov/schedule/
- Federal Reserve FOMC meeting calendar: https://www.federalreserve.gov/monetarypolicy/fomccalendars.htm

## CI gates
- Node strict parser tests: UTC timestamp, category classification, safe window boundaries, stale/no-entitlement handling, surprise **not an order signal**, provider fixed hostname and secret isolation.
- Existing market/IDX/HFM regression tests, Next.js lint, typecheck, build, Windows launcher-offline checks, synthetic research checks.

## Unresolved LIVE blockers — mandatory before claiming real-trading readiness
1. Stock broker quote and authenticated order confirmation are NOT connected. EOD prices are NOT executable bids/asks. Stock fundamental provider denied by plan; no valid fundamental PASS for the tested sample.
2. Gold execution remains read-only. HFM XAUUSDc research forward validation is not sufficient evidence of a positive after-cost edge; historical baseline was negative and M5 sampled quote outcome does not verify broker fill/slippage. Contract and stop levels need broker/demo validation.
3. Economic events endpoint entitlement is NOT verified on the user's live token; no provider can guarantee real-time delivery during CPI/NFP/FOMC. BLS/Fed official links are displayed when provider is denied. News release strategy must be forward-tested including spread gaps, revisions and latency.
4. No consented or tested live brokerage trade API, risk limits, order reconciliation, portfolio accounting, kill-switch, recovery procedure or audit of live fills is present. Adding BUY/SELL recommendations is not license to auto-submit orders.

## User acceptance — only ONE routine action
Keep the local launcher/MT5 running. Pull the feature branch once and open `http://localhost:3000/workspace/desk` (or double-click `BUKA_MARKET_INTELLIGENCE.bat` on Windows). The page loads existing widgets and refreshes relevant sources in the foreground automatically. The application may show `NEWS UNVERIFIED` if the subscription lacks Economic Events; that is intentional and blocks actionable claims.

Final release remains a **preview / research RC**, Draft PR #39. No merge/production deploy/no automated orders without all live readiness gates.
