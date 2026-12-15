# Market Intelligence AI — Cloud Alert Health Dashboard

## Incident motivation
User previously found Gold level crosses not notifying. Direct Telegram
test succeeded but asynchronous Gold API cloud snapshots were ~10 minutes old.
Minute cron was fixed and an actual level alarm was subsequently received.
Since then the private alert outbox has recorded a legitimate `SENT` receipt,
while momentum research is `WAIT` for insufficient 0.20% move, not a stuck task.

## Implemented
- Read-only health endpoint `/api/cloud/health` behind Supabase Auth.
- Independently evaluate the latest *source observed* timestamp and compare
  with server time. Spot status is FRESH <=3m, DELAYED <=6m, STALE >6m,
  UNAVAILABLE for invalid/future/missing data. These are reference observations,
  **not** HFM XAUUSDc broker Bid/Ask/candlesticks.
- Per-account: active Gold level watches, triggered watches, Telegram opt-in,
  optional momentum opt-in, current research WAIT/WATCH and source age,
  scheduled official news reminder count, and recent delivery receipt states.
- In private outbox, PostgreSQL trigger copies only `source`,
  `source_id`, owner `user_id`, `state`, `queued_at`, `sent_at`
  into an RLS-protected public receipt table. It copies no message text,
  token, chat ID, provider credentials or broker positions.
- Backfill existing real receipts without transmitting any new messages.
- Latest 12 owner receipts are read by an authenticated route; the phone
  dashboard shows Telegram `SENT` / `PENDING` / `RETRY` / `FAILED`.
  SENT denotes Telegram API ACK, not human read/delivery guarantee.

## Constraints and safety
- Every data query scopes account-specific rows with `user_id` in the
  authenticated API; owner RLS applies to receipt table.
- No price fabrication, artificial watch crossing, signal BUY/SELL, order
  execution, subscription, or new bot key. Existing minute jobs are unchanged.
- If one diagnostic query fails, the entire health endpoint fails closed
  rather than displaying stale green indicator.
- Health is about source and notification transport, **not** profitability.

## Verification gates
1. CI: TypeScript typecheck, market/release regression test suite, build,
   runtime smoke. Preview Vercel on full HFM production branch descendant.
2. Migrate owner receipts using migration tool; inspect public RLS policy
   and anonymous grants. Existing legitimate `SENT` must appear with
   timestamp, without exposing token/Telegram chat ID.
3. Read cron history and verify existing Gold/News/Momentum jobs still run.
4. Compare PR with full production: no deleted HFM/TikTok/IDX/news files.
5. Merge approved PR and release only the audited head commit to Vercel
   production, verify both custom aliases.

## Next genuine research blockers
- Broker-level HFM tick/M15/H1 price feed on cloud, with legal permission
  and actual venue/spread validation.
- Official macro actual/estimate ingestion cannot be inferred from release
  schedule; BLS direct Supabase fetch returned HTTP 403 during audit.
- IDX automated fundamental discovery must respect EODHD data entitlement
  and market-hours/price freshness. Missing inputs should remain WAIT.
