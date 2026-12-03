# Phase 2C — OHLCV Partitioned Storage: Design & Isolated QC

**Date:** 2026-12-03  
**Scope:** FIRST 2C SLICE — `market_candles` only, without live data ingestion or deployment.  
**Decision:** **ISOLATED POSTGRESQL 17 TESTS PASSED; HOSTED MIGRATION STILL REQUIRES EXPLICIT QC.**

## Authority and baseline

- The user approved continued work after Phase 2B. This authorized design and isolated testing; it did **not** grant permission to apply new SQL to the hosted Supabase database or start real market ingestion.
- Phase 2B master tables and owner-only workspace tables have already been approved and migrated to Supabase PostgreSQL 17.12, region `ap-southeast-1`.
- Existing Phase 0 47-table blueprint is not applied wholesale; it used four TimescaleDB hypertables, which are unsupported on this hosted PostgreSQL 17 project. Stage 2C focuses on the first equivalent using PostgreSQL native range partitioning.
- Prior architecture: `docs/PHASE2_STAGE_A_AUDIT.md`, `docs/PHASE2B_DEPLOYMENT_VERIFICATION.md`.

## Files committed

1. `supabase/migrations/20261203004146_phase2c_market_candles.sql`: versioned filename created using Supabase CLI, then edited as a DRAFT; **never applied to the hosted project**.
2. `infra/db-tests/phase2c_candles_smoke.sql`: isolated synthetic-fixture DDL/RLS/partition/validation/replay tests.
3. `.github/workflows/phase2c-schema-tests.yml`: disposable PostgreSQL 17 GitHub Actions CI. Reapplies existing Phase 2B migrations to an empty disposable container and applies the draft Phase 2C SQL there only. Does not connect to production Supabase.
4. `.github/workflows/phase2c-migration-bootstrap.yml`: filename generator via Supabase CLI, no DB changes.

## Storage contract

- Dedicated internal schema `market_data`, not the exposed `public` schema. `anon` and `authenticated` have no schema usage and no direct SELECT/INSERT/UPDATE/DELETE grants. RLS is enabled on parent **and** each partition, without browser-access policies.
- Parent: `market_data.market_candles PARTITION BY RANGE (candle_time)`.
- Composite PK: `(instrument_id, provider_id, timeframe, candle_time)`; time column is part of every unique constraint.
- FK to Phase 2B `public.instruments`, `public.data_providers`, and `public.timeframes`.
- Required positive OHLC; logical `high/low` bounds; nonnegative optional volume, tick volume, spread; `is_closed` and `is_valid` flags.
- Source provenance: `candle_time` (interval start as UTC instant), `source_updated_at` (optional provider revision timestamp), `received_at` (ingestion timestamp), and `source_reference` (no credentials). The exchange/provider's market session and calendar alignment must be retained during normalization; D1/W1/MN1 are not fixed-second bars.
- Index: `idx_market_candles_instrument_tf_time` on instrument, timeframe, descending time; parent PK supports instrument+provider+timeframe+time scoped access.
- Initial explicit partitions:
  - `market_candles_2026_11` [2026-11-01, 2026-12-01) UTC
  - `market_candles_2026_12` [2026-12-01, 2027-01-01) UTC
  - `market_candles_2027_01` [2027-01-01, 2027-02-01) UTC
- **No default partition**; an unprovisioned month fails visibly rather than swallowing data. Historical backfill requires the correct partitions be deliberately created **before ingestion**.
- Not built yet: provider adapters, numeric analysis, FastAPI market-reading endpoints, data cleaning pipeline, replay versioning beyond key/idempotency demonstrations, live chart data, tick/orderbook/signal observations, partition lifecycle automation, retention or compression.

## Evidence and tests

**[Phase 2C isolated OHLCV tests — SUCCESS](https://github.com/DesertNanta/market-intelligence-ai/actions/runs/47005540666)**  
**[Main CI on Phase 2C test commit — SUCCESS](https://github.com/DesertNanta/market-intelligence-ai/actions/runs/47005540722)**

The GitHub CI run against an ephemeral PostgreSQL 17 container verifies:

| Assertion | Result |
|---|---|
| Draft parent table and 3 partitions created | PASS |
| RLS enabled on parent + 3 physical child partitions | PASS |
| Browser roles lack schema usage/direct table permissions | PASS |
| Composite PK and native range partition key | PASS |
| 520 synthetic bars, 500-bar ordered read | PASS |
| Nov/Jan boundary routing | PASS |
| Upsert replay with same provider key does not duplicate | PASS |
| Same-time different-provider candle remains a separate row | PASS |
| Conditional open-to-closed candle update works in test | PASS |
| Invalid OHLC and negative volume rejected | PASS |
| Missing February partition causes visible failure | PASS |
| EXPLAIN plan prunes unrelated months in a December query | PASS |

Note: CI inserted **synthetic prices into the disposable test database ONLY**, never into Supabase, and never as application market data. The 500-bar result and EXPLAIN plan verify correctness, **not measured production latency**. The CI log contains `Phase 2C candle tests PASS` and a plan accessing only `market_candles_2026_12`.

## Live hosted-project verification (read-only)

After the test, Supabase project `jsgpyklgsjdejziruszv` remained `ACTIVE_HEALTHY`, PostgreSQL 17.12, with the **same 10 Phase 2B application tables**, nine timeframe rows, and only two migrations recorded:

- `20261203003730` `phase2b_market_master`
- `20261203003740` `phase2b_user_workspace`

No `market_data` / Phase 2C table or migration was applied to the hosted Supabase database.

## Open risks and restrictions

1. **Partition lifecycle:** the draft only pre-creates Nov 2026–Jan 2027. Before real ingestion, approve and test a monthly partition creation/monitoring strategy; backfill months must exist. A retention plan must safeguard signal replay and audit provenance.
2. **Access model:** current parent table is internal-only. Authenticated read via FastAPI requires separate server-side verification, least-privilege DB credentials, and integration tests; do not expose `market_data` directly through a public Supabase Data API without new policies and QC.
3. **Provider provenance:** real BEI and XAUUSD provider symbols, licensing, availability, stale quotes, revisions, timestamps, and market calendars must be validated independently. A provisional candle must not become an unexplained overwrite of a finalized candle.
4. **Performance:** production query SLO, partition sizes, ingestion throughput and monthly retention are not benchmarked. The index/interval choices are starting hypotheses.
5. **Carryover from 2B:** Supabase leaked-password protection advisory, lack of live two-account Data API verification, and missing `watchlist_items.instrument_id` supporting index remain tracked and **unmodified** in this stage.
6. **Scope boundary:** market ticks, orderbook snapshots, signal price observations and Phase 2D market provider adapters are not approved as part of this migration.
7. **Migration lifecycle:** should the user approve hosted deployment later, the Supabase migration API may assign a different timestamp/version. Reconcile the GitHub migration filename with the recorded applied version **without editing the SQL**, following the Phase 2B procedure.

## QC proposal

- Stage 2C draft storage schema, synthetic correctness and isolated Postgres testing: **PASS**.
- Deployment of this draft to hosted Supabase: **NOT APPROVED / NOT RUN**.
- Production ingestion, historical backfill and time partition maintenance: **NOT APPROVED / NOT RUN**.
- Next QC action: review the exact file `20261203004146_phase2c_market_candles.sql` and decide whether to authorize this scoped table-only migration to Supabase, with immediate post-deployment catalog/RLS/privilege checks. Alternatively require partition lifecycle plan before allowing database deployment.
- Until the user explicitly authorizes SQL deployment, no Stage 2C DDL may be applied to the hosted project.

## References

- https://www.postgresql.org/docs/17/ddl-partitioning.html
- https://supabase.com/docs/guides/database/partitions
- https://supabase.com/docs/guides/api/securing-your-api
