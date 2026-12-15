# Free Cloud Telegram alerts — personal Gold spot watch pilot

## Scope / true runtime status

This release extends existing active Supabase `market_gold_spot_5min` and `market_gold_watches_5min` jobs with a third `market_gold_telegram_5min` outbox. It runs even when the browser and the user's Windows laptop are off. This pilot alerts **only on a user-configured Gold API spot level crossing** using two observed price samples. It does **not** provide broker HFM XAUUSDc fills, fresh M15/H1 HFM OHLC, news-release surprises, IDX signal alerts, or any order automation.

The new `cloud_telegram_alert_prefs` table is owner-scoped under RLS. A scheduled private SQL function:
1. Enqueues each triggered watch once with a unique `watch_id`.
2. Reads the **Telegram bot token from Supabase Vault**, never from the browser or Git.
3. Dispatches up to 4 messages every 5 minutes to opted-in numeric personal chat IDs.
4. Verifies asynchronous Telegram API responses; it does NOT count a submitted HTTP request as successful delivery.
5. Stops after 3 attempts and never claims a broker order. A lost ack may rarely cause a duplicate Telegram message.

The worker is intentionally **disabled for delivery** if the Vault token is absent. It can be deployed without any new paid service.

## One-time setup, when ready

1. Create a free private Telegram bot using [BotFather](https://t.me/BotFather) and send `/start` to the bot from the intended personal chat.
2. Identify your numeric chat ID from your own Telegram bot's trusted update information. Check carefully that it belongs to your private chat, not an unrelated group.
3. In Supabase Dashboard > Database > Vault, create a secret whose name is exactly `market_telegram_bot_token` and whose value is the bot token. **Never put the token in ChatGPT, public GitHub, a browser form, or client-side environment variables.**
4. In the authenticated `/workspace/mobile` page, set that chat ID and check the opt-in option. Save it. The panel says `NOT_VERIFIED` until an actual level crossing is received. Delivery requires correct setup and ongoing Supabase health.
5. Create a nearby Gold reference level in the existing "Pantau level spot" panel. Allow a real pair of 5-minute sampled prices to cross it; do not fabricate quotes or send a financial order. Check Telegram and Supabase cron job logs. A crossing may not occur, so a missing alert without a crossed level does not prove a broken worker.

Data minimization: Chat ID is stored in a user-owned RLS row; Bot token is in Vault; messages contain only reference price, watched threshold, and UTC-to-WITA time. If misconfigured, stop notifications by disabling the opt-in. Enable no bot until you control the private chat.

## Twelve Data research staging — **not active**

`apps/web/src/lib/twelve-gold-research.ts` provides strict, tested standalone M15 OHLC parsing and a **WATCH_UP / WATCH_DOWN / WAIT** research classifier. It does not fetch any data or make orders; no Twelve Data credential or subscription exists yet in this project. Twelve Data Basic lists 8 credits/minute and 800/day and forex access, but the current pricing also calls Basic **internal non-display usage**; XAU/USD is listed as a metal/commodity instrument and subscription access is plan-dependent. Before building continuous ingestion, verify personal entitlement and license on a real Basic account. Do not treat `XAU/USD` as interchangeable with broker `XAUUSDc`. Do not subscribe or upgrade without the owner's approval.

Relevant official references:
- https://twelvedata.com/pricing
- https://support.twelvedata.com/en/articles/5332349-commercial-and-personal-usage
- https://support.twelvedata.com/en/articles/12520817-forex-api-v2
- https://core.telegram.org/bots/api
- https://supabase.com/docs/guides/database/vault

## Tests and release safety

- `cd apps/web && npm ci && npm run typecheck && npm run test:market && npm run build && npm run test:runtime`.
- The GitHub PR must start from the current full production commit `4e18af2`; verify **no deleted features** against this base.
- Apply `supabase/migrations/20261215094500_cloud_telegram_alerts.sql` once using Supabase migrations. Confirm existing schedules still active and the new schedule is active.
- Any unconfigured Telegram bot should fail closed: no network message, no false READY status.
- Verify Vercel preview and only promote a successful production deployment from the tested full branch.
