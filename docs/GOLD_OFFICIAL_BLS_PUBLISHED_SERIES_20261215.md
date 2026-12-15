# Gold High-Impact — verified BLS published-series inspector

## Added after all-high-impact analyzer PR #52
Use the free **BLS Public Data API v1** (no registration, no new provider
subscription) to inspect published **headline/Core CPI m/m, PPI final-demand m/m, NFP monthly
employment change, and unemployment rate** after a matching official release.

Source documentation:
- https://www.bls.gov/developers/
- https://www.bls.gov/developers/api_signature.htm
- https://www.bls.gov/cpi/factsheets/cpi-series-ids.htm
- https://www.bls.gov/schedule/

## Data provenance and non-equivalences
- BLS provides a monthly **index or count/rate**, not a consensus forecast.
- The application's core/headline CPI month-on-month percentages are computed
  from consecutive seasonally adjusted index values:
  `(index_t/index_t-1 - 1)*100`, rounded to three decimal places.
- Monthly NFP change is computed from two revised total nonfarm payroll
  employment level observations (thousands), not from a real-time first
  release feed. Unemployment U-3 is the published seasonally adjusted rate.
- Published BLS series may undergo seasonal revisions, benchmark changes
  and methodological changes. **These numbers cannot be asserted to be the
  market-moving first actual or verified forecast surprise.**
- Never derive a BUY/SELL signal, win rate or specific broker entry from
  these numbers. All entry requests remain manual with fresh HFM quotes,
  USD/yield and post-release candle confirmation.

## Matching safeguards
1. User must be authenticated.
2. Exact official BLS calendar event ID and agency, CPI, PPI or NFP only.
3. 45 minutes to 23 hours after officially scheduled release.
4. Label must **explicitly state the reference month**, e.g. "for November
   2026". The application must not infer it from release date (especially
   near holidays and postponed releases).
5. BLS series data must exist for that month. No prior month substitution.
6. BLS API failure, 403/429, malformed payload or quota yields unavailable.
7. User must explicitly click "Periksa angka BLS": no automatic requests
   on every page view. One bounded, cached 4-series request per 4h per
   process minimizes impact on BLS API v1 rate limits.

## Test, release
- Tests are fixture-based and do **not** claim to have received actual
  2026 CPI/NFP figures from a live production environment.
- GitHub QC: typecheck, tests, build, runtime smoke.
- No Supabase migration, secrets or paid vendor is needed.
- Merge only descendant of full mainline commit `71f0d7b`.
- Vercel production deployment must match audited merged SHA. As of prior
  release, Vercel free plan's daily deployment limit blocked production.
  If still blocked, preserve existing production and report feature as
  GitHub-ready, **not live**.

## Telegram coverage for JOLTS / Employment Cost Index
With the expanded official BLS calendar introduced in the preceding news
analyzer release, owners may create a **manual opt-in** H-30 minute reminder
for **JOLTS** and **ECI** too. Migration
`20261215151000_macro_telegram_jolts_eci.sql` extends the existing kind
constraint; it does not change any Gold crossing alert, bot secret,
message delivery task, RLS policy, default opt-in or notification frequency.
An event is eligible only with a BLS source-verified exact release timestamp.
The reminder remains schedule-only; it does not claim live actual results
or generate a buy/sell signal.

As before, some official schedule websites may block cloud traffic.
When the calendar is unavailable, the reminder API fails closed.
