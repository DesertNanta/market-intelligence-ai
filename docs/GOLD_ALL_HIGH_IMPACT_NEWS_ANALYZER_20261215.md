# Gold High-Impact News Analyzer — multi-event upgrade, 2026-12-15

## Goal
The former `NEWS ANALYZER · CORE CPI m/m` no longer dominates the Gold
dashboard. The primary panel is now a **multi-event** Gold news research
hub, while the owner's previous Core CPI video pilot remains accessible as
an optional, lazy-mounted deeper analysis. All previous Gold, HFM, TikTok,
manual entry, IDX, Telegram and news calendar modules are retained.

## Coverage (18 event/risk categories)
- **Inflation:** CPI (core/headline m/m/y/y), PPI, PCE/core PCE.
- **Employment:** NFP/Employment Situation, unemployment rate,
  jobless claims, JOLTS, ADP, Employment Cost Index.
- **Fed:** FOMC date/decision/dot plot/press conference, Fed speeches.
- **Activity:** GDP, Retail Sales, ISM Manufacturing/Services, durable orders.
- **Yield/global risk:** Treasury auction shocks, geopolitical/tariff events.

Coverage is a **watchlist of categories**, NOT a claim that 18 real-time
source feeds are active. Official scheduled automatic sources currently
are BLS (CPI, NFP, PPI, JOLTS, ECI), Fed FOMC *meeting dates*,
BEA (PCE/GDP), and Census Retail Sales, conditional on upstream access.
Other categories can be classified from the optional EODHD Economic Events
feed when entitled, but do NOT acquire an official verified release clock
without separately matching a source. Fed speeches, Treasury surprises and
unscheduled geopolitical risk remain category-only context.

## Source handling
- Server-only authenticated `/api/macro/gold-high-impact` combines
  `fetchOfficialUsCalendar` and **optional** `fetchUsMacroCalendar` with
  bounded cache (5–10 minutes), errors degrade to UNAVAILABLE/WAIT.
- Official schedule alone **never** supplies previous/forecast/actual.
  EODHD numbers are provider-reported, **not** crosschecked against the
  actual government releases or guaranteed live during the release.
- Numeric fields merge **only on exact metric category** and official
  clock within 30 minutes. In particular **Unemployment Rate is never
  merged into NFP payroll figures** even though the same BLS report
  publishes both.
- A provider-only event may appear with numbers, clearly marked
  `SCHEDULE_UNVERIFIED`, but it cannot create directional pressure.
  If official sources are blocked, there is no fabricated schedule.
- Blackout: 30 minutes before to 45 minutes after a verified timed
  release. Official FOMC has only a **meeting DATE**; no fake statement
  or press-conference clock. Its New York meeting day remains blocked.
- After a verified event and the blackout has ended, provider
  actual/forecast can yield **qualitative GOLD_UP_PRESSURE /
  GOLD_DOWN_PRESSURE**, subject to USD/yield/spread validation.
  CPI and payroll surprise signs differ from **unemployment/claims**:
  unemployment/claims higher generally suggest weaker labor and can be
  gold-supportive. ISM, GDP, retail, FOMC and ECI remain MULTI_FACTOR.
- No win probability, signal BUY NOW/SELL NOW, automatic order, entry,
  SL/TP or changed execution mode.

## UI
The new Gold analyzer and /workspace/gold/news show family filters,
validated upcoming schedules in WITA, event selector, source availability,
previous/forecast/actual if reported, explanation, and safe manual scenario
for any selected category. Core CPI pilot is optional and not fetched
unless opened. Mobile tab updated from `Studi CPI Lanjutan` to
`News Analyzer Lengkap`. A separate `News High Impact` calendar remains.

## Source references
- https://www.bls.gov/schedule/news_release/bls.ics
- https://www.bls.gov/schedule/news_release/jolts.htm
- https://www.federalreserve.gov/monetarypolicy/fomccalendars.htm
- https://www.bea.gov/news/schedule/full
- https://www.census.gov/retail/release_schedule.html
- https://www.ismworld.org/supply-management-news-and-reports/reports/rob-report-calendar/

## QC and release
Run TypeScript typecheck, market regression suite, production build,
runtime smoke, Vercel Preview, and compare with full production ancestor
`02866fc`. Do not discard earlier PR #51 staged IDX work.
At the time this work began, automatic production redeploy was previously
blocked by Vercel free daily deployment quota; do not buy an upgrade.
Confirm **production aliases** separately, and describe a new feature as
production LIVE only if deployment and alias checks actually succeed.
