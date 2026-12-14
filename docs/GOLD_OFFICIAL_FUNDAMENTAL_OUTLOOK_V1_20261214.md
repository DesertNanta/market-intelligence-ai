# On-demand official-source Fundamental XAUUSD Analyst — V1
Date: 14 Dec 2026. Scope: frontend + authenticated Next.js endpoint, **no additional subscriptions**.

## Why this exists
Owner requests ChatGPT-like immediate high-impact CPI/PPI/FOMC/NFP BUY/SELL fundamental outlook independent of H4/H1 EMA. Prior implementation only represented official calendars and M5/H4 technical tilt; copying a prior assistant's SELL BIAS into a dashboard without real data would be misleading.

## What is actually implemented
- New server-only public official feeds (bounded, fixed URL allowlist, no user URLs): US Treasury nominal 2Y/10Y daily yield curve and TIPS real 10Y, ECB daily EURUSD reference 90d, optional Fed monetary-policy RSS headlines. Source references verified against official publisher pages; no RSS headline classifier claims that it has read entire FOMC statements. Monetary-policy RSS is **context only** until full article text/corroboration exists.
- Authenticated GET `/api/macro/gold-fundamental`: checks Supabase user; 8.5s source timeouts, strict size caps, HTTPS, cache 10min for good sources / 2min partial, private no-store. All returned data contains `tradeReady:false`, `liveMarketFeed:false`, `forecastActualAvailable:false`.
- Read-only independent fundamental bias engine uses *two observed daily reporting sessions*: 2Y and 10Y nominal yield change (>=2bp) AND ECB EURUSD change (>=0.12%) as an indirect USD-strength proxy. If EURUSD declines and yields rise (no contradictory yields/real yields), `SELL BIAS`; if inverse, `BUY BIAS`. Conflicting, absent or stale sources -> `WAIT`. TIPS real yields can veto contradictions; high levels still LOW/LOW_MODERATE qualitative, **not win probabilities**.
- Requires a valid 72h official upcoming high-impact macro event from existing BLS/Fed/BEA/Census calendar; source dates <=5 calendar days (weekends), checked within 20min, calendar within 35min. During official -30min/+45min or entire known date-only FOMC day, fundamental macro tilt may remain visible but **ENTRY ALWAYS WAIT**.
- UI: primary visible `FINAL FUNDAMENTAL BIAS PRA-NEWS` card is separate from existing `Bias teknikal dan skenario news` (which can remain WAIT when H4/H1 conflict). Displays daily Treasury yield movement, EURUSD direction, short evidence statement, confidence and source links, user-triggered `Analisis news sekarang`. Detailed Fed headlines + provenance are opt-in. Macroeconomic interpretation of forecast-vs-actual is intentionally unavailable, not fabricated. No automatic order, new paid AI token or trading signal.
- Official calendar subscription now loads even when local MT5 bridge is disconnected; MT5 closed-candle technical trade plans continue requiring explicit local consent and existing data/news gates.

## Known limitations / next research
- Even with free official evidence, this is a **transparent deterministic fundamental macro proxy**, NOT ChatGPT's real-time broad web research, NOT actual consensus, live DXY/yields, policy expectation curves, or forecast-vs-actual data. The news effect could reverse within minutes and gold may diverge from USD/yields.
- Source readers must be validated against live official XML on Windows/Vercel; CI only uses representative bounded mock XML with actual Treasury/ECB field names and exercises fallback. Failure must remain WAIT (fail closed).
- For truly ChatGPT-like synthesis, add a vetted live news/search + model provider and economic-surprise source only after checking no new subscription charges and obtaining explicit consent if fees are necessary.
- No Production merge, browser-enduser QC remains pending. Do not stop HFM local supervisor while paper position open; no changes to immutable HFM V2-A research or market bridge.
