# Watchlist EODHD Auto Scanner — QC (PR #16)

**Date:** 2026-12-03  
**Base:** `feat/saved-eod-signal-lifecycle` (Draft PR #15), stacked behind Draft PR #2–#14.  
**Release:** No merge to main and no change to Production.

## Scope

The existing /workspace/scanner page previously only offered **manual CSV multi-instrument analysis**, even though the product owner requests no-CSV automatic stock research.

This delivery adds a separate authenticated **"Scanner otomatis watchlist · tanpa CSV"** mode without removing the optional manual CSV screener.

- Private `POST /api/market/scan-watchlist` is initiated by the user pressing a button; it is **not** an automatic recurring watcher or cron.
- Server verifies Supabase identity using `supabase.auth.getUser()`, then reads **only that user's** `app_settings` row `personal_symbols_v1`, using both explicit `user_id` filter and existing RLS.
- `pickIdxWatchlistTargets` accepts **STOCK** watchlist entries only, normalizes safe `.JK` suffixed ticker to base form, deduplicates, excludes XAUUSD/GOLD/invalid ticker and selects **at most 5** symbols from the first 100 user settings.
- The POST body is never trusted to provide a ticker or vendor URL. The server makes one narrow EODHD history call **per selected IDX ticker**, with a maximum of two requests running concurrently.
- Each result contains compact **close, last EOD date, price change, EMA20/EMA50, RSI14, RVOL20, data freshness, quality of latest 30 EOD sessions, BUY/SELL/WAIT, entry/SL/TP** when available. No full raw EOD history is returned through this scanner route.
- BUY/SELL reuses the same original `generateConditionalEodPlan` engine as the individual-stock page: IDX SELL is **exit-only**, not a short trade with a target.
- Unavailable or rejected provider symbols show an isolated error row, **no simulated prices**. Server reads the latest data when clicked; it does not automatically re-run the scanner and does not save EOD data into Supabase.
- `Cache-Control: private, no-store`, authenticated route; origin mismatch is blocked for browser POST.
- All existing manual CSV functionality remains optional, with copy updated to avoid incorrectly claiming that EODHD scanning is unavailable.

## Tests

- [ ] Limit exactly 5 and reject nonsensical caps.
- [ ] Read only STOCK entries, handle suffix `.JK`, dedupe and ignore GOLD/XAUUSD or malicious input.
- [ ] Positive EOD trend returns descriptive BUY and aligned entry/TP, no full provider candles or quote.
- [ ] Negative trend returns SELL/EXIT only and **no short TP**.
- [ ] Stale EOD or recent unusual price data vetoes live-looking level and shows WAIT.
- [ ] Invalid ticker or insufficient history fails closed.
- [ ] GitHub Actions API, lint, TypeScript, market tests, Next build, workspace runtime smoke.
- [ ] Exact-head Vercel Preview READY, `POST /api/market/scan-watchlist` without login returns 401, and existing stock/Gold/macro/signal endpoints remain private.
- [ ] Owner tests saved watchlist symbols **BBCA.JK, BBRI.JK, TLKM.JK**, compares sample EOD quote dates, and reviews per-account isolation.
- [ ] EODHD rate-limit or quota error should display per-row without fabricated data.

## Limitations

- This is **only a manual watchlist scanner**, **not** an unrestricted all-listed-BEI scanner, fully automatic background polling, quote streaming, portfolio recommendation optimizer or trading alert system.
- Each run consumes up to five EODHD provider ticker requests; no robust cross-instance distributed API quota limiter or shared provider-cache accounting yet. Rapid repeat requests could exhaust vendor quota; any existing provider cache applies only within its supported lifetime.
- No research of company fundamentals, corporate actions, active delisting, foreign funds flow, liquidity/real-time orderbook or economic risk is integrated into this compact scanner.
- Technical BUY/SELL/WAIT are **conditional EOD research** only. No win probability or executable broker quote is implied.

## Release gate

Keep this Draft PR stacked on its predecessors until their QC is approved. No main/Production merge and no claims of full PRD completion merely because CI succeeds.
