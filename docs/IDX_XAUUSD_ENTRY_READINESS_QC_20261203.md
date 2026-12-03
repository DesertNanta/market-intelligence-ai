# PR #18 — IDX & XAUUSD Entry-Readiness, Risk Sizing and Better BUY Filters

**Date:** 2026-12-03  
**Base:** Draft PR #17 (`feat/automatic-buy-discovery-livecharts`) stacked on PRs #16→#2.  
**Release:** Development only. Do not update main or Production without explicit owner QC approval.

## Outcome

The app can already find a bounded list of IDX BUY candidates without a ticker/CSV, show TradingView charts, issue conditional EOD Entry/SL/TP for IDX and XAUUSD, and read the official macro schedule. **This does NOT independently validate a real-time execution price.** This PR makes these boundaries clearer and adds optional, explicit entry-preparation checks.

### A. IDX automatic recommendation quality

- Reuses actual EODHD daily candles. Adds hard eligibility rules for last-session QC and date freshness, EMA/RSI conditional BUY, RSI14 **45–72**, RVOL20 **>=0.7**, latest-20-session average share volume **>=500k**, indicative turnover **>=Rp1bn/day**, price **>=Rp100**, entry distance from EOD close **0–7%**, STOP distance **0–8%**, ATR14 relative to close **<=8%**.
- Numeric limits are **conservative product heuristics, not statistically calibrated or proven to improve outcomes**.
- Adds optional `sector` from the EODHD Screener response and a **maximum of two stocks per known sector** among the top five; unknown sector remains unclassified and is not falsely assigned one.
- Updates score to penalize entry farther from closing price. Score **0–100 remains a prioritization index**, never a win probability or guaranteed ROI.
- Returns explicit rejection reasons, entry/stop distances and sector disclosure to the UI.
- If none qualifies, show WAIT/empty selection without inventing a BUY.

### B. IDX manual entry gate

- A new `IdxEntryReadinessPanel` appears for conditional BUY candidates and full single-stock BUY analysis. User enters **actual broker snapshot** (bid/ask, observed time), personally acceptable spread and chase, capital, risk percentage, per-position allocation limit, estimated buy/sell fees and slippage.
- Requires manual confirmation of market session/suspension/board type and issuer news/corporate actions.
- Fails closed for invalid/stale (>2 min) quote, inverted bid-ask, off-tick broker price, untriggered breakout, chasing beyond user limit (0–2%), ask already at/above TP1, excessive spread, stale EOD plan (>5 calendar days), WAIT/vetoed EOD, no market/issuer checks, or insufficient lot budget.
- Computes `calculateIdxBuySizing` from **user-entered BROKER ASK** rather than assuming EOD entry was fillable. It enforces 100-share lots; cash, per-position allocation and max-risk budgets; modeled 2-sided fee/slippage. Entry/SL/TP are not real broker orders.
- Even after all checks, the highest allowed result is `MANUAL_REVIEW_REQUIRED`; there is no `GO`, no order/auto-trading permission, and the user-supplied broker snapshot is not independently authenticated.
- All input remains in the browser; no new database table, no broker token, no additional provider requests.

### C. Gold EOD manual readiness

- Conservative valid reference plan age shortened from seven to **four** calendar days; the plan must still be refreshed when a new daily EOD candle is published.
- Adds **hypothetical** TP1 and TP2 payoffs in USD and ratio-to-modeled-risk, considering the user-supplied spread and slippage under the engine's assumed formula. These are not forecasts, broker-fill evidence, or actual P/L.
- A target that cannot exceed modeled broker spread/slippage is blocked. For XAUUSD BUY/SELL when entered quote is already past the trigger, the modeled entry/stop/TP risk uses the **user-entered ask/bid snapshot**, NOT the old EOD entry. Chasing beyond 25% of the initial EOD stop distance or reaching TP1 before verified entry is vetoed. These are conservative uncalibrated limits, not broker-fill evidence. Existing BLS/FOMC automatic blackout override remains, and partial/unavailable calendar data still blocks manual readiness.
- Clarifies that the official macro feed is separate from user-entered calendar confirmation.
- Gold remains conditional **BUY/SELL/WAIT** based on EODHD, not broker-streaming XAUUSD or MetaTrader orders.

## Tests added/updated

- [ ] `idx-entry-readiness.test.mjs`: manual check never creates an order; lot/cash/risk, stale/off-tick quote and EOD, chase, spread, issuer news/session, low capital, invalid risk and immutability.
- [ ] `idx-market-discovery.test.mjs`: sector from provider versus unknown curated fallback, RVOL20 veto, entry/stop distance metadata and top-five two-per-sector cap.
- [ ] `gold-manual-readiness.test.mjs`: hypothetical TP payoff arithmetic, spread/target veto, short EOD freshness.
- [ ] GitHub Actions API/web lint, TypeScript, regression tests, production build, protected workspace runtime smoke PASS on exact HEAD.
- [ ] Vercel Preview READY on exact HEAD, unauthenticated APIs still 401.
- [ ] Authenticated browser UI validates stock and gold forms on genuine EODHD candles and actual licensed broker quote, with calendar/source/freshness check.
- [ ] User confirms broker product contract, time zone, fees, min lot, board/ARA/ARB and independent quote quality.

## Remaining hard blockers before actual entry

**Code completion is not a broker-integrated, independently audited trading recommendation.** A genuinely informed entry requires:
1. Correct, licensed live/near-live **bid/ask/orderbook data** at the actual moment of entry and matching broker account specifications; currently manual and unverified.
2. Official/exchange **session, ARA/ARB, suspension and corporate-action** status for IDX; presently manually checked.
3. Data vendor entitlement and externally confirmed **XAUUSD.FOREX candle / price timestamp**; TradingView's OANDA chart is from a different provider and may be delayed.
4. Independent performance evaluation across representative out-of-sample datasets, trading fees, gap risk and unfavorable news regimes; no guaranteed win rate.
5. Explicit assessment of portfolio allocation, available cash, open positions and individual risk tolerance. The app must not fill these from old user information or make a buy decision for the user.

Do not describe a status of `MANUAL_REVIEW_REQUIRED` as “safe to enter now” or recommend a real trade based solely on EOD/TradingView chart.

## Privacy / release

No background jobs, new API secrets, database migrations, brokerage logins, external placement orders or changes to Production. The stacked PR remains Draft pending the existing QC and owner release gates.
