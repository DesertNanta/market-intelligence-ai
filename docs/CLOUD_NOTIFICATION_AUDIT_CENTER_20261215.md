# Cloud Notification Audit Center — 2026-12-15

## Goal
Report the actual cloud notification pipeline end-to-end, including
Gold spot price levels, Gold momentum research and scheduled official
US macro reminders. Users should not mistake a triggered watch or
successful cron invocation for a delivered Telegram message.

## Implementation
- Read-only `public.cloud_notification_history(p_limit)` Postgres RPC,
  authenticated EXECUTE only, SECURITY DEFINER, explicit `auth.uid()`
  scoping in each query of both public and private user data.
- Request accepts **no user ID, chat ID, token or other account selector**.
  Max 50 history items, last 30 days. Report contains only public-safe
  status labels, times, category, event title and sanitized diagnostics.
- Data sources:
  - `public.cloud_gold_price_watches` left joined to private Telegram outbox:
    distinguish `ACTIVE`, `TRIGGERED_NOT_QUEUED`, `PENDING`,
    `INFLIGHT`, `RETRY`, `SENT`, `FAILED`, `CANCELLED`.
    An unqueued triggered watch may reflect notifications disabled at the
    trigger time or an expired/cleaned historical outbox; no retro-send.
  - private Gold momentum research outbox, *only* if emitted.
  - per-user official US event reminder states, including `EXPIRED`.
  - latest observed and received independent Gold spot timestamps,
    plus sanitized state/timestamps for 3 cloud pg_cron jobs.
- No `vault.decrypted_secrets`, Telegram URL/token, full message body,
  raw HTTP response, Chat ID, external network call or broker execution
  in the audit surface.
- `SENT` means Telegram HTTP API returned 200 and `ok:true`,
  not a claim that a person read the message.
- UI polls at most once per minute while visible, has manual Refresh
  and filters, and fails closed on loss of authentication/network/data.

## Scope boundaries
- This release does not change existing Gold level evaluation, spot
  collection, macro alert scheduling, momentum signal thresholds, outbox
  retries, Telegram secrets or HFM/IDX research code.
- Historical outgoing Telegram messages are only observable while their
  corresponding outbox record remains stored; no reconstruction or
  invented delivery claims.
- A cron marked `succeeded` does not prove that an upstream price feed
  is fresh; separate source freshness indicator is shown.
- Timestamp display uses Asia/Makassar/WITA; the underlying records
  are stored with timezone and never overwritten.

## Release QA
1. CI typecheck, static security tests, market regression tests and build.
2. Supabase migration applied. `select public.cloud_notification_history()`
   as database owner with no user claim must return `authenticated:false`.
3. Verify only authenticated role may EXECUTE, policies for each underlying
   table are unchanged, and a synthetic unauthorized JWT cannot see data.
4. Verify report for the actual logged-in account by opening the mobile
   audit panel and comparing counts with database (do not expose chat IDs).
5. Confirm existing three cloud cron jobs remain enabled and successful.
6. Merge only full production descendent; deploy audited commit to both
   existing production aliases.

## Known limitations
- This surface is read-only historical evidence and not a trading
  recommendation, BUY/SELL/entry or financial advisor.
- Calendar reminders remain opt-in; if official scheduled data is
  unavailable, they cannot be registered accurately.
