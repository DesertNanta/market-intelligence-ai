# Autonomous cloud market alerts — research phase A (Gold spot momentum)

## Baseline and scope
- Branch is based on full production commit `b704d2460` with existing HFM, IDX, news,
  Gold spot watch and verified Telegram delivery preserved. No files removed.
- Existing cloud job `market_gold_alert_cycle_1min` remains unchanged.
- A **separate** Supabase `market_gold_momentum_1min` job reads the existing stored
  **Gold API independent XAU/USD spot** snapshots, analyzes short-term momentum and
  optionally sends research-only `WATCH_UP` / `WATCH_DOWN` notifications.
- No MT5 execution, brokerage authentication, VPS, subscription, BUY/SELL broker
  signal, stop loss, take profit or claim that snapshots are genuine M1/M15 bars.

## Signals and guardrails
- Requires 21 most recent strictly ordered observed spot samples with no gap >150 seconds,
  latest source observation no older than 3 minutes, no >1.5% jump between adjacent samples.
- Compute SMA of latest 5 and latest 20 independent spot prices.
- `WATCH_UP`: last-vs-21st price change >= 0.20%, SMA5 > SMA20 by >=0.05%, last > SMA5.
- `WATCH_DOWN`: opposite. Otherwise `WAIT`.
- Spot snapshots at roughly 1-minute cadence are **not** candlesticks. Signals cannot
  identify a profitable entry and can reverse or miss brief excursions.
- Signal transitions only; no repeated message unless direction transitions.
- Per-user opt-in default OFF (`cloud_telegram_alert_prefs.momentum_enabled`),
  existing Telegram enabled must also be true. 75-minute cooldown and <=3 messages
  per UTC day/user. No retrospective notifications for signals before opt-in.
- Sends only the research label, price reference and WITA timestamp, plus a required
  disclosure to verify news, broker prices, spread, and risk.
- Private Telegram outbox has unique event keys, max two attempts, response
  acknowledgment checking, isolated task, and no frontend secrets.
- Authenticated dashboard reads a *shared market-status row* via read-only RLS;
  stale or inaccessible data renders WAIT, not a frozen BUY/SELL.

## One-time opt-in after release
Open `/workspace/mobile` -> Notifikasi Telegram ->
**Tambahan: momentum Gold WATCH (penelitian)**, check it, save. Existing
chat ID / token need no reconfiguration. No notification is sent merely for
enabling, nor if no new qualified transition occurs.

## Verification
1. GitHub CI `test:market`, typecheck, build, runtime smoke and Vercel preview.
2. Compare PR against `b704d2460`: no removed modules or replaced Gold workspace.
3. Apply the migration once through Supabase; check new public RLS, cron and existing
   `market_gold_alert_cycle_1min` active.
4. Confirm research table starts `WAIT` and user opt-in defaults false;
   avoid fake market observations or synthetic Telegram BUY/SELL signals.
5. Confirm saved signal status and (after a real transition/opt-in) Telegram
   sendMessage 200 response + `ok:true` in private outbox.
6. Deploy the audited merged commit to production; verify both original aliases.

## Not yet implemented
- Genuine HFM XAUUSDc M5/M15/H1 feed with laptop off and verified broker spread.
- High-impact news *actual and forecast* automatically verified; existing calendar
  is not a release-results feed.
- Server-run IDX fundamental scanner/notification with actual EODHD entitlement,
  cost controls, deduplicated historical outcomes and market-hours scheduling.
- Automated trade entry; all execution remains manual.

This is research-only and not investment advice or a claim of trading accuracy.
