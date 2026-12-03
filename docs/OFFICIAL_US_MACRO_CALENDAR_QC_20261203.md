# Market Intelligence AI — Official US Macro Calendar Integration & Release QC

**Date:** 2026-12-03  
**Change:** `feat/official-us-macro-calendar`, stacked from PR #12 (and PRs #11→#2).  
**Status:** Draft development only; main/Production unchanged.

## Current grounded sources

- Official BLS iCalendar subscription, documented on BLS release pages: https://www.bls.gov/schedule/news_release/bls.ics
- Official US Bureau of Labor Statistics release schedule and explanation that times use **US Eastern Time**: https://www.bls.gov/schedule/2026/12_sched_list.htm
- Official Federal Reserve FOMC meeting calendars for 2026–2027: https://www.federalreserve.gov/monetarypolicy/fomccalendars.htm

On December 3, 2026, the BLS schedule lists the **Employment Situation (NFP) on December 4, 2026 at 08:30 Eastern**, and the **CPI on December 10, 2026 at 08:30 Eastern**. The Federal Reserve lists an **FOMC meeting December 8–9, 2026**. These examples are reference checks from official public pages, **not hardcoded events** and **not a promise that future schedules cannot change**.

## Implemented

- `official-macro-calendar.ts` fetches only two **fixed official government URLs** via server-side HTTPS, 8 s timeout, no redirects, payload size cap, and a 60-minute Next.js fetch revalidation policy. No API key and no arbitrary user URL.
- BLS iCalendar parser handles folded lines, `DTSTART` UTC and supported Eastern TZIDs, validates dates/times, and identifies CPI, NFP (Employment Situation) and PPI. Eastern-to-UTC conversion uses IANA `America/New_York` with DST awareness, never fixed WITA/EST offsets.
- Federal Reserve HTML parser reads **meeting dates only** for the current and next year. It does **not** invent the 2:00 pm policy statement hour or imply the meeting day equals an executable event timestamp.
- Typed data result with `AVAILABLE`, `PARTIAL`, `UNAVAILABLE` source completeness and `BLACKOUT`, `UNKNOWN`, `MONITOR` risk. **No GREEN/SAFE/GO state** exists.
- App-defined conservative blackout: for BLS event timestamps, 90 min before through 30 min after; for a Fed meeting date, the **entire Eastern calendar date**. This is a platform precaution, **not an official BLS/Fed trading rule**.
- If either source cannot be loaded/parsed, or has no relevant events within the checked freshness horizon, the combined result remains **UNKNOWN**, except when a known event independently triggers **BLACKOUT**. Missing events never imply an empty or safe macro calendar.
- Authenticated, no-store `GET /api/market/macro` supplies source statuses and only matched events. No raw provider HTML or cookies are returned, no extra EODHD or Supabase writes.
- Clicking the automatic Gold EOD analysis button now fetches the macro calendar **in parallel**, renders official next events and blackout states, and injects the calendar into the existing manual broker/lot-risk worksheet.
- `applyOfficialMacroSafety` blocks any manual readiness result if calendar is missing, older than 75 min, ahead of the client clock, incomplete, or in a known blackout. A completed manual checklist **cannot override** official feed gaps or events. Even with all data, maximum status remains `MANUAL_REVIEW_REQUIRED` and `NO_AUTOMATED_ORDER`.
- The authenticated Gold result continues to use real `XAUUSD.FOREX` EODHD data **only when entitled**; existing BUY/SELL Entry–SL–TP is still a conditional daily plan, not a live broker quote.

## Explicit limitations

- BLS and Fed live fetches have **not yet been observed from an authenticated Vercel Preview session**. The server may receive 403 or markup changes; if so, source status must show `UNKNOWN` and block manual clearance.
- The official meeting calendar does not give an exact FOMC statement or press conference time; a full-day blackout is conservative. BLS schedules can be revised, postponed, or cancelled.
- This provides event *schedule* risk only, not release **actual-versus-consensus surprises**, volatility, DXY/US10Y movements, market reaction or macro interpretation.
- Broker bid/ask, spread, swap, margin, fill and slippage still depend on user input; no MT5 bridge, streaming feed, order placement or broker login is introduced.
- A complete source status does not prove the calendar lists **every event** that could move XAUUSD; it reports only BLS CPI/NFP/PPI and official FOMC meeting dates. High-impact announcements outside this scope remain unmodeled.
- Calendar GET still requires Supabase Auth and inherits project RLS; no new secrets, purchase, database migration or cron scheduling.
- Do not claim the application PRD is fully delivered; full IDX scanner, regulated real-time feeds, fundamentals, risk aggregation, signal lifecycle, performance/outcome validation, monitoring and security review remain outstanding.

## QC gate

- [ ] GitHub Actions `api-tests` and `web-check`: lint, TypeScript, market regression tests, Next production build and private workspace smoke.
- [ ] Unit tests: BLS UTC/Eastern date parsing with daylight saving, FOMC date-only, blackout boundary, partial feed UNKNOWN, fixed URL fetch, source failure, manual override blocked, stale snapshot and no sensitive credentials.
- [ ] Vercel Preview READY on the **exact** head SHA; check unauthenticated `/api/market/macro` returns `401 AUTH_REQUIRED`, private/no-store.
- [ ] Owner logs into Preview and verifies official BLS/Fed feed statuses, December 4 NFP and December 8–9 FOMC dates, blackout and time zone.
- [ ] Confirm EODHD account can actually fetch XAUUSD.FOREX and compare EOD data against an independent licensed source at the same cut-off.
- [ ] Owner reviews release dependencies #2→#12 and this PR individually before any `main` merge or Production deployment.

**Release strategy:** this stacked PR targets `main` to run GitHub CI only. No Production promotion, automatic trading, or data-vendor subscription is authorized.
