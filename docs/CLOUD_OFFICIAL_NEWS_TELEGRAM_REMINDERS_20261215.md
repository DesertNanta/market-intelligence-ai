# Official US macro event Telegram reminders — 2026-12-15

## Scope
- Add a private per-user, **opt-in** reminder for verified and precisely timed
  BLS CPI/PPI/NFP, BEA PCE/GDP, US Census Retail Sales release schedules.
- Registration happens in authenticated Vercel app by selecting an event in
  existing News High Impact page. Server independently fetches the official
  calendar, validates the exact event identifier, source and UTC timestamp,
  and refuses anything missing or more than 14 days away.
- The **FOMC meeting day is excluded** from exact-time reminder buttons,
  since the Fed meeting calendar does not establish statement time.
- Reminder message is scheduled about **30 minutes before** the stored event
  and names WITA and original calendar agency. It is an event reminder only:
  there is no forecast, actual, live news or direction BUY/SELL.
- The schedule was verified when the user added it; official agencies may
  reschedule it afterwards. Users must reconfirm on the government sites.
- Existing level-cross Telegram notifications and opt-in momentum research
  remain completely unchanged. Cron is independent and is not permitted
  to publish non-owner reminders.

## Explicit limitations
- In a live network diagnostic on 2026-12-15, direct Supabase pg_net access
  to the official BLS ICS returned HTTP 403. It is therefore **unsafe** to
  assume a background worker can independently refresh official BLS schedules.
- Existing Vercel calendar loader uses official BLS ICS or monthly HTML,
  Fed meeting calendar, BEA and Census. Failure to verify authoritative
  sources returns UNAVAILABLE. Users cannot create an alert for unverified
  events. The Telegram scheduled reminder does not re-verify changed dates.
- The app cannot promise a reminder if upstream sources are unavailable,
  Telegram opt-in is off, schedule is revised, or a network outage occurs.
- Reminder doesn't carry actual CPI/PPI/NFP values. No US news result
  ingestion, gold reaction, backtest, or broker-signal validation is implied.
- All trading is manual and require broker bid/ask, news confirmation and
  risk review.

## Mechanics and safety
- Supabase RLS ownership with insert-time bounds, cancel-only update and
  10 active reminders per account enforced in authenticated API; no public
  anonymous writes. Message capped to five SENT reminders per user/24h.
- Separate pg_cron `market_official_macro_reminders_1min` posts with the
  Telegram token only from Supabase Vault. Asynchronous acknowledgment
  checks HTTP 200 and Telegram `ok:true`; bounded retries, deduplication,
  EXPIRED status if time window missed.
- Direct external DB REST writes by an authenticated user are not equivalent
  to API-level official-source validation; server-authoritative verification
  applies only to the app's endpoint. RLS prevents cross-owner access.
- No charges, no trade orders, no new credentials required.

## Release checks
GitHub typecheck, market tests, build, runtime smoke, Vercel preview,
Supabase SQL migration, verify its isolated cron runs and RLS rules;
merge only descendant of full production commit `5a2f64d`. Verify
both original production aliases still reference the new full release.
