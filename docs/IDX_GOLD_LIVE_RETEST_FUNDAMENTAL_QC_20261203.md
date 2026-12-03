# PR #20 — IDX Fundamental + Transaction-Volume Gate and XAUUSD Near-Quote H1 Limit Retest

**Date:** 2026-12-03  
**Parent:** Draft PR #19 (all Draft PR #2–#19 unmerged).  
**Release:** Development Preview only. Do not merge to main or deploy Production before owner QC approval.

## User requirement

- Automatically discover IDX **BUY candidates priced strictly >Rp50** with verified chart-volume/trading activity **and good actual company fundamentals**; do not search tickers one by one.
- Gold XAUUSD should use a **fresh market reference and confirmed intraday price-action**, not output yesterday's EOD SELL entry far away from current market.
- For a bearish retest, show a **SELL LIMIT ABOVE** current Ask and for bullish pullback a **BUY LIMIT BELOW** current Bid, never invent an offset.
- Start analysis automatically when Gold page opens, without CSV.

### IDX BUY source and gates

EODHD Screener, according to its documented supported fields, uses:
`exchange=JK`, `market_capitalization > USD25m`, `avgvol_200d > 1m shares`, `adjusted_close > Rp50`, sort by 200-day volume descending, 25 screened, **at most 8** candidates forwarded to real EODHD EOD candles. The final model also strictly rejects `last close <= Rp50` and checks 20-session trade value (approx. close × shares), RVOL20, EMA20/50, RSI14, ATR14, technical breakout and data-quality gates.

The pre-existing curated fallback now uses a sector-diversified **explicit sample**, not fictitious full-market screening. No source-less prices.

An additional **EODHD Fundamental API**, only requested for technical BUY-eligible candidates and bounded by that cap, retrieves issuer financials server-side. The following initial heuristic tests are **all mandatory** before showing a stock in BUY shortlist:
- At least two annual financial statements with positive net income.
- Most recent annual report from no earlier than two calendar years ago, and no annual net-income drop greater than 25%.
- ROE trailing 12 months >= 8%; positive EPS and positive net-profit margin.
- Positive trailing P/E <= 40×.
- If **any required statement/metric is missing**, or fundamental entitlement fails, candidate becomes WAIT/UNAVAILABLE. No data means **not verified**, never upgraded to "fundamental good".
- Displays actual metrics, financial year, source status and reasons. Heuristics do not prove intrinsic value or future earnings.

**Vendor documentation:** https://eodhd.com/financial-apis/stock-market-screener-api, https://eodhd.com/financial-apis/stock-etfs-fundamental-data-feeds

EODHD fundamentals can require a paid plan and may have incomplete coverage for some Indonesian issuers. Combined per-user Supabase cache key is now V2 (30-minute TTL) to prevent older ungated V1 BUY recommendations from being displayed.

### Gold data and technical rules

Server-side, authenticated **GET /api/market/gold/retest**:
- Fixed EODHD delayed reference `/api/real-time/XAUUSD.FOREX` (documented Forex latency ~1 min) and 1-hour candles `/api/intraday/XAUUSD.FOREX?interval=1h`. **No API token is sent to browser**.
- Validates provider code, quote timestamp **<=3 minutes**, H1 bars complete (no current forming bar), last H1 within 3h, no duplicates/corrupt OHLC/large 6% gaps, at least 55 H1 candles for indicators, quote-versus-H1 close difference **<=0.8%**.
- Uses **EMA20/50 price ordering + RSI14** to determine bullish/bearish directional eligibility; ATR14 governs volatility and stop distance. Uses **confirmed H1 pivot support/resistance** (two historical bars on each side) for candidate retest entries.
- If bearish, only `SELL_LIMIT` on *nearest qualified resistance strictly above latest Ask*; if bullish, only `BUY_LIMIT` on qualified support strictly below Bid. Pending entry within both **1% of reference price** and **1.5× H1 ATR**, otherwise **WAIT**.
- Derives Stop Loss as technical offset from pivot (ATR/spread); TP1 from a separate confirmed opposite pivot with >=1.2 modeled reward/risk. TP2 from a further swing where present, otherwise explicitly labeled ATR projection. If any geometry or confirmation fails, the app returns **WAIT without entry prices**.
- User's examples (spot around $3,772; Sell Limit near $3,781 or Buy Limit near $3,766) are **illustrative**, not guaranteed/reproduced. Those prices appear only if verified actual recent H1 support/resistance lies there. A quote around $3,772 compared to H1 candles around $3,418 **fails closed** and cannot produce the old SELL $3,418.
- Results include quote source/time, distances, H1 evidence, macro calendar risk, notes and **`entryReady:false`**. Even if a valid technical retest exists, neither indicative quote nor user-entered bid/ask is independently verified broker execution data.
- Optional authenticated **POST /api/market/gold/retest** accepts only broker `bid`, `ask`, `observedAt` (<=2min old, positive, max spread 0.2%), never user-supplied levels or provider URL. It recomputes actual H1 support/resistance on the server and returns MANUAL_REVIEW_REQUIRED, not AUTO-ORDER. No broker credentials stored, no orders placed.
- On Forex entitlement/quote/intraday gap, preserve provider error rather than returning fake levels. The independent TradingView Gold chart remains accessible, but its iframe ratings are not machine-readable entry data.

**Vendor docs:** https://eodhd.com/financial-apis/live-ohlcv-stocks-api and https://eodhd.com/financial-apis/intraday-historical-data-api. **MetaTrader 5 order types:** https://www.metatrader5.com/en/terminal/help/trading/performing_deals

### QC
- [ ] GitHub CI: API tests, lint, TypeScript, Node market tests, Next production build, private workspace smoke all PASS on exact SHA.
- [ ] Preview READY on exact SHA, no Production promotion.
- [ ] Unauthenticated `/api/market/discover`, `/api/market/gold/retest`, `/api/market/gold`, macro routes 401 private/no-store.
- [ ] Unit checks: EODHD fundamental payload + missing/negative/old statements, >Rp50 threshold and screener filters.
- [ ] Unit checks: quote timestamp staleness, H1 incompleteness, wrong provider code, 3418 vs 3772 mismatch no entry, broker bid/ask validation, LIMIT side and stop/TP geometry.
- [ ] Owner checks authenticated actual provider quote timestamp, H1 bars, IDX fundamental entitlement, matching EOD date, real candidate fundamentals vs public annual report and source attribution.
- [ ] Owner verifies actual MT5 stop-levels, contract ounces/lot, broker bid/ask, spread, digits, swap, margin, pending-order acceptance, macro blackout and local risk budget **immediately before any trade**.

### What is still required for actual execution

This does not provide independent streaming broker data or automatic trade execution; it **cannot truthfully offer 'entry now' with guaranteed quote or fill**. EODHD quote is delayed/indicative. For the closest matching trade preparation, owner should supply the **broker name and symbol specification for their XAUUSD**, a current screenshot or manual bid/ask timestamp from MT5, lot contract size, minimum stop distance, and (if desired) their technical trading-journal rules. Do not share passwords, private broker tokens, login sessions or secret keys in chat.

Company fundamentals may require an EODHD Fundamentals entitlement upgrade in Vercel. Gold H1 and delayed Forex reference may also require EODHD intraday/live permissions. The application will show a truthful source error if these are absent.

No data provider purchase, new secrets, DB migration, scheduler, or Production deployment in this PR. No guarantee of profit or suitability is claimed.
