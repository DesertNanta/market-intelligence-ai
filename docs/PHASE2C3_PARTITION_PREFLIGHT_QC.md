# Phase 2C.3 — Read-Only Partition Coverage Preflight & QC

**Date:** 2026-12-03  
**Project:** Market Intelligence AI / Supabase `jsgpyklgsjdejziruszv` (`ap-southeast-1`, PostgreSQL 17.12)  
**Status:** **PARTITION PREFLIGHT TESTS PASS. NO NEW DATABASE MIGRATION, NO INGESTION AUTHORIZED.**

## Why Phase 2C.3 exists

Phase 2C.1 provided a private, native `RANGE(candle_time)` OHLCV parent and monthly partitions; Phase 2C.2 added an administrator-only provisioner and populated the Feb–Apr 2027 partitions. However, operational automation, alerts and data-provider ingestion are intentionally absent. A read-only, fail-closed preflight report is a sensible gate before approving any scheduler or market data ingest.

This QC slice is **not** Phase 2D. It introduces **no** new SQL migration, schema changes, privilege grants, market records, scheduler, monitoring automation or connector credentials.

## Deliverables

1. `infra/db-tests/phase2c_partition_preflight.sql` — **psql read-only operator query**, starts with `BEGIN READ ONLY`, accepts optional `-v as_of_utc=<UTC timestamp>` (defaults to current DB time). Checks the UTC calendar month containing the as-of time and next three months.
2. `.github/workflows/phase2c-preflight-tests.yml` — disposable PostgreSQL 17 CI test that installs the *existing* approved Phase 2B/2C schema **only within its own ephemeral container**, then executes the preflight SQL in two time scenarios. **No hosted Supabase credentials or access.**
3. This documentation, test evidence and next QC gate.

## Readiness contract

Each expected monthly partition must:
- Exist with a correct `market_candles_YYYY_MM` name, be attached to the known parent and have exact UTC [start,end) partition bounds.
- Have RLS enabled and at least two physical indexes (primary key and the reviewed instrument/timeframe/time read index).
- Have no direct `anon` or `authenticated` SELECT grant; `authenticated` must not have direct INSERT on a partition.

Global checks also require:
- Parent native `RANGE (candle_time)` and RLS.
- Private `market_data` schema not usable by browser roles.
- Administrative `market_data.ensure_candle_months(date,integer)` procedure exists, uses `SECURITY INVOKER`, and cannot be executed by browser roles.

The SQL returns an individual month status `PASS` or `MISSING_OR_UNSAFE` and a single summary `partition_preflight=PASS|FAIL,months_checked=4`. This status is a **database-structure-only** guardrail, **not** a guarantee that real-time market ingestion, provider licensing, stale-quote detection, or production database capacity meets requirements.

### Future execution example (manual, no scheduling)

```bash
psql -X -v ON_ERROR_STOP=1 -v as_of_utc='2026-12-03 00:00:00+00' \
  -f infra/db-tests/phase2c_partition_preflight.sql
```

Requires an authorized, privileged connection. Do not place a Supabase service role or database password in GitHub secrets, public frontend env, or pasted chat just to run this test. Use approved secret handling and production access gates separately.

## Test evidence

[Phase 2C.3 isolated preflight tests — SUCCESS](https://github.com/DesertNanta/market-intelligence-ai/actions/runs/47009164850)

The CI run confirmed:
- Baseline approved migrations apply successfully in disposable PostgreSQL 17.
- `as_of_utc = 2026-12-03`: four calendar months December 2026–March 2027 return `partition_preflight=PASS,months_checked=4`.
- `as_of_utc = 2027-03-10`: March–June coverage returns `partition_preflight=FAIL,months_checked=4`, correctly reporting May/June as `MISSING_OR_UNSAFE`.
- The preflight itself does not create additional partitions or write candle data. Six partitions remain in the isolated database and candle count stays zero.

## Live Supabase read-only observations

On 2026-12-03, a separate read-only catalog query directly against hosted Supabase reported:

| Month | Attached | RLS | Physical indexes | Correct range | Client SELECT | Structural result |
|---|---|---|---:|---|---|---|
| Dec 2026 | yes | enabled | 2 | yes | denied | PASS |
| Jan 2027 | yes | enabled | 2 | yes | denied | PASS |
| Feb 2027 | yes | enabled | 2 | yes | denied | PASS |
| Mar 2027 | yes | enabled | 2 | yes | denied | PASS |

The project remains `ACTIVE_HEALTHY`, health advisor shows no findings, and `market_data.market_candles` contains **0** rows. Applied migration history is unchanged (four versions):
`20261203003730`, `20261203003740`, `20261203004513`, `20261203005659`.

**Important:** The live observation uses the underlying catalog checks and supports the corresponding month results, not an authenticated production `psql` invocation of the new file. Do not overstate this as full end-to-end production runtime monitoring.

## Open issues and limitations

- No automated notification, scheduler or recurring monitoring is active. This is an on-demand, read-only preflight.
- Only the current month and three following months are tested. Historical backfill needs explicit coverage for its desired dates.
- Success is structural, not provider, market-data freshness, ingestion integrity, account authorization, strategy signal or performance readiness.
- Prior Supabase Leaked Password Protection advisory remains open. Index advisor recommendations require a separately approved tuning plan.
- Future automated monitor needs an approved runtime identity, secure connection method, schedule/alerts, failure handling and rate/cost limits. No blanket service-role access to the frontend.
- The preflight does not create missing partitions; a privileged operator must obtain separate authorization for new calls to `ensure_candle_months`.
- No test user, quote, OHLCV fixture, fake price or backfill has been inserted on the hosted project.

## QC decision

**PASS for the Phase 2C.3 read-only preflight design, CI tests, and the four-month live catalog spot check.**

**No further application scope is approved:** do not enable automation, ingestion, backfill, trading signals, new migrations or Phase 2D until separate QC authorization. The next decision could authorize designing a **monitoring/alerting** mechanism and provider-specific sandbox data contracts, but **not** importing live prices without a provider and security review.
