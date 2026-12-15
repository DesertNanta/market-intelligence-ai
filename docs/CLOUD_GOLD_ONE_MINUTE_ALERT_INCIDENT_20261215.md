# Cloud Gold minute alert cycle — latency mitigation (2026-12-15)

## Verified incident
- Telegram direct sendMessage connectivity: **confirmed by a prior HTTP 200 + Telegram `ok:true` test**, and owner confirmed receiving it.
- User set multiple crosses; latest ACTIVE levels included ABOVE 3684 and BELOW 3684 created around 02:26 UTC.
- At 02:29 UTC the most recent stored gold-api.com spot sample was `02:19:32Z` (received `02:25Z`), price `3673.31`; outbox was empty; cron returned success. The two-direction thresholds require opposite sampled crossings, and cannot be inferred from brief HFM broker-chart touches.
- Previous pipeline: a 5-minute cron harvests the preceding asynchronous response, schedules another GET, a separate watch job evaluates a minute later, and a third job sends later. That delay is **structural**; browser refresh cannot accelerate it.
- Official Gold API FAQ: [gold-api.com/faqs](https://gold-api.com/faqs) says spot price refreshes every ~30 seconds, free price endpoint is limited to 6 requests/sec, and `updatedAt` is a timestamp of their last upstream fetch. A single API request/minute is below that published limit.

## Safe correction
- A *single* `market_gold_alert_cycle_1min` private pg_cron task runs once a minute and sequentially calls existing functions for **harvest/request**, **evaluate**, and **Telegram outbox send**.
- Replaces three distinct five-minute jobs without changing account data, private RLS, bot secrets, provider, or trading execution.
- Old functions retain the provider timestamp and freshness validation. Missing, old or malformed samples remain WAIT. The watch evaluator tightens acceptable latest observation to 4 minutes, previous to 7 minutes, and gaps to 5 minutes; it still won't trigger on a sample older than the watch's creation.
- The mobile app shows provider observation time, not an invented live timestamp. Both charts and feeds may differ from HFM XAUUSDc Bid/Ask and market microstructure.
- Free tier sample persistence grows from ~288 to up to ~1440 daily unique snapshots. A `received_at` index helps existing 45-day cleanup. Continue monitoring limits, database growth, source errors, and job durations.
- No synthetic alerts, fabricated prices, broker auto orders, or paid subscriptions.

## Verification
1. GitHub Actions `npm run typecheck`, `npm run test:market`, `npm run build`, `npm run test:runtime`, Vercel preview.
2. Apply migrations `20261215104000_cloud_gold_alert_cycle_1min.sql` and `20261215104100_cloud_gold_watch_freshness_1min.sql` through Supabase migration tool.
3. Verify only `market_gold_alert_cycle_1min` is active, and its cron jobs actually succeed. Verify latest `observed_at` minus `now()` is typically a few minutes, not 10+.
4. **Do not** set a fake crossed watch or insert fake quotes to manufacture a BUY/SELL or Telegram success. A real watch triggers only when persisted observed spot samples cross its level.
5. Promote only full-mainline descendant, after tests pass and comparison shows no deleted strategy modules.

## Remaining known limitations
- One-minute sampling **still can miss a sub-minute price spike**.
- Cloud Gold API independent spot is not HFM and cannot infer broker-specific touches, executable entry prices, or M5/M15 true OHLC.
- Success of the scheduled cloud task proves code execution, **not** a delivered Telegram message; check private outbox `SENT` and Telegram API acknowledgement after a real watch crosses.
- If provider upstream quote is stale or absent, no position and no watch trigger is safer than fictitious alerts.
