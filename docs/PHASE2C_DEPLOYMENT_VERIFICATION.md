# Phase 2C — Hosted market_candles Deployment Verification

**Date:** 2026-12-03  
**Project:** `market-intelligence-ai` / Supabase `jsgpyklgsjdejziruszv`  
**Region:** `ap-southeast-1` (Singapore), PostgreSQL 17.12  
**Decision:** **APPROVED SINGLE MIGRATION APPLIED — STRUCTURE AND ACCESS AUDIT PASS WITH OPEN ADVISORIES.**  
**Strict boundary:** no production market data ingestion, no price backfill, no trading signals, no Phase 2C follow-on tasks.

## Authorization and exact change

The user expressly approved applying only the previously reviewed file `20261203004146_phase2c_market_candles.sql` to the active Supabase project, followed by verification of partitioning, RLS, permissions and migration history.

Before execution, the GitHub file was re-fetched and matched the approved content SHA `f7125ac5967b6a15bd7a887423ebd5c02f3b69a5`. Safety checks confirmed one `BEGIN`/`COMMIT` transaction, one parent table, three partition declarations, no TimescaleDB, no destructive operations or inserts.

The approved SQL was applied exactly once via the Supabase migration action using name `phase2c_market_candles`. The action returned **success: true**.

Supabase assigned migration version **`20261203004513`**. The previously CLI-generated filename version (`20261203004146`) did not match the live recorded version. Consequently, the GitHub file was renamed to:

`supabase/migrations/20261203004513_phase2c_market_candles.sql`

The original draft filename was removed and the canonical filename's Git blob SHA was verified **identical** to the approved SQL; the SQL contents were not changed. Previous two Phase 2B migration files/history remain unchanged.

## Live verified topology

Supabase `list_tables` and read-only PostgreSQL catalog queries confirm:

- Exactly ten preexisting Phase 2B application tables under `public` remained available, with `public.timeframes` retaining nine seed rows.
- New private schema `market_data`, with partitioned parent `market_data.market_candles` and three child partitions.
- Parent partition key: `RANGE (candle_time)` (PostgreSQL declarative partitioning, **not** a TimescaleDB hypertable).
- Child partition boundaries in UTC:
  - `market_candles_2026_11`: [2026-11-01, 2026-12-01)
  - `market_candles_2026_12`: [2026-12-01, 2027-01-01)
  - `market_candles_2027_01`: [2027-01-01, 2027-02-01)
- Parent composite primary key: `(instrument_id, provider_id, timeframe, candle_time)`.
- Required foreign keys referencing Phase 2B `public.instruments`, `public.data_providers`, `public.timeframes`, and OHLC/volume/spread check constraints present.
- Parent `idx_market_candles_instrument_tf_time` and per-partition primary and read indexes present (six per-partition indexes verified).
- Parent and all three children: `relrowsecurity = true`.
- No direct `anon` / `authenticated` grants or RLS policies on these internal objects (deliberately deny-only). Both roles lack `USAGE` and `CREATE` on schema `market_data`; both lack `SELECT` permissions for candles, while `authenticated` also lacks `INSERT`, `UPDATE`, `DELETE` on parent and children.
- **Live candle row count: 0.** No real, sample, simulated, synthetic, or backfilled prices inserted into the hosted Supabase database during this migration.

## Migration history after execution

| Version | Name |
|---|---|
| `20261203003730` | `phase2b_market_master` |
| `20261203003740` | `phase2b_user_workspace` |
| `20261203004513` | `phase2c_market_candles` |

Project remained `ACTIVE_HEALTHY`. Health Advisor returned no findings.

## Isolated testing precedent

Before user-approved deployment, ephemeral PostgreSQL 17 CI completed successfully:

- [Partition and candle test run — PASS](https://github.com/DesertNanta/market-intelligence-ai/actions/runs/47005540666)
- [Main CI on test commit — PASS](https://github.com/DesertNanta/market-intelligence-ai/actions/runs/47005540722)

That environment tested 500-bar reads, month boundary routing, conditional candle finalization, idempotent replay, invalid OHLC/volume rejection, out-of-range inserts and partition pruning. These tests were **not re-run by writing test fixtures to Supabase production**, as user only authorized the SQL migration and read-only verification.

## Open Security Advisor findings

- `rls_enabled_no_policy` (INFO): the three new physical candle partitions, plus three prior Phase 2B provider-internal tables, have RLS enabled without a client policy. This is intentional, as no `anon`/`authenticated` access is approved. No blanket policies added to silence the lint. https://supabase.com/docs/guides/database/database-linter?lint=0008_rls_enabled_no_policy
- `auth_leaked_password_protection` (WARN): remains disabled, predating Phase 2C. Review account plan/security before any public production usage. https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection

## Open Performance Advisor findings

- `unindexed_foreign_keys` (INFO): two parent candle FKs (`provider_id` and `timeframe`) and corresponding physical partitions are flagged (8 candle-related findings); prior `watchlist_items.instrument_id` warning also remains. Although composite indexes exist for common candle queries, they do not begin with those single FK columns. Evaluate with real workloads and add reviewed targeted indexes only by separate migration/QC.
- `unused_index` (INFO): expected for new, empty tables and for the existing database without market data; do not remove them solely to silence this warning. https://supabase.com/docs/guides/database/database-linter?lint=0005_unused_index

## Scope/limitations and next QC gate

**PASS:** Exact approved migration applied, checked no unexpected data inserted, partitions and bounds verified, RLS and effective privilege boundaries verified, foreign-key/PK/index metadata verified, and history reconciled.

**NOT PROVEN BY THESE READ-ONLY CHECKS:** live ingestion correctness, live candle modifications, real-time session/calendar normalization, production query latency, authenticated FastAPI access, actual provider data quality/licensing, partition lifecycle automation, or live end-to-end two-user authorization.

**Strict remaining block:** No BEI/XAUUSD ingestion, analysis/scoring, generated trade signals, other time-series tables, retention jobs, new migrations, or Phase 2D work until separately approved. New ingestion must not be enabled before a future QC approves the missing partition lifecycle/coverage strategy.

Any failure needing destructive rollback should be reviewed separately; **no rollback** was executed.

**Phase 2C approved-scope deployment QC:** PASS WITH DOCUMENTED OPEN ITEMS. This does not grant blanket QC approval to the remainder of Phase 2C.
