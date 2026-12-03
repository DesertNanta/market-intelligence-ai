# Market Intelligence AI — Phase 2C.2 Hosted Deployment Verification

**Date:** 2026-12-03  
**Project:** `market-intelligence-ai` / `jsgpyklgsjdejziruszv`, `ap-southeast-1`, PostgreSQL 17.12  
**Result:** **PASS for the explicitly approved lifecycle migration and post-deployment catalog checks, with existing advisor notes.**  
**Boundary:** No scheduler, live ingestion/backfill, generated signals, or Phase 2D work authorized or performed.

## Approval and exact applied migration

The user explicitly approved **only** `20261203004904_phase2c_candle_partition_lifecycle.sql`, previously tested on disposable PostgreSQL 17. The user requested verification of six partitions, RLS, admin procedure permissions, indexes and migration history, while prohibiting scheduler, BEI/XAUUSD ingestion, backfill, signals and Phase 2D.

Before applying SQL, the original GitHub file was re-fetched and verified with Git blob SHA `197df9d8d51e1eaf80430d82acd9533740223b5d`. Preflight established: one transactional BEGIN/COMMIT, `SECURITY INVOKER` procedure, expected `CALL market_data.ensure_candle_months(DATE '2027-02-01', 3)`, and no scheduler/ingestion/destructive SQL.

The authorized SQL was executed via Supabase migration action **once** under migration name `phase2c_candle_partition_lifecycle`; the action returned `success: true`.

Supabase assigned migration version **`20261203005659`**, so the repository file was renamed to `supabase/migrations/20261203005659_phase2c_candle_partition_lifecycle.sql` and the earlier CLI-generated filename removed. GitHub blob SHA was independently checked to be **identical** before removing the original filename; **SQL contents were not modified**. The migration was **not** re-applied during reconciliation.

## Live catalog and security audit

The project status is `ACTIVE_HEALTHY` and migration history now contains four records.

| Partition name | UTC range (inclusive start, exclusive end) | RLS | Indexes | anon/authenticated direct table privileges |
|---|---|---|---:|---|
| `market_candles_2026_11` | [2026-11-01, 2026-12-01) | ON | 2 | Denied |
| `market_candles_2026_12` | [2026-12-01, 2027-01-01) | ON | 2 | Denied |
| `market_candles_2027_01` | [2027-01-01, 2027-02-01) | ON | 2 | Denied |
| `market_candles_2027_02` | [2027-02-01, 2027-03-01) | ON | 2 | Denied |
| `market_candles_2027_03` | [2027-03-01, 2027-04-01) | ON | 2 | Denied |
| `market_candles_2027_04` | [2027-04-01, 2027-05-01) | ON | 2 | Denied |

- `market_data.market_candles` parent uses native PostgreSQL `RANGE (candle_time)` with RLS enabled.
- All six children are attached and have RLS enabled. All six physical partitions have two B-tree indexes each: an instrument/timeframe/time index and a unique composite primary-key index. **12 physical partition indexes verified**.
- `anon` and `authenticated` have neither schema USAGE/CREATE privileges nor direct SELECT privileges. `authenticated` also lacks direct INSERT/UPDATE/DELETE on all six partitions.
- Administrative routine exists: `market_data.ensure_candle_months(date,integer)` with `prokind='p'` (procedure), `prosecdef=false` (**SECURITY INVOKER**), and `search_path=pg_catalog`.
- `anon`, `authenticated` and PUBLIC cannot EXECUTE the procedure; the privileged `postgres` role can.
- Existing parent and children contain **zero candle rows**. No fixtures, synthetic prices or provider data were inserted.
- No job/scheduler was created or activated by the approved SQL. The one-time `CALL` created only Feb–Apr 2027 partitions; any later extension requires explicitly authorized administrative execution.

## Live applied migration history

| Supabase-assigned version | Name |
|---|---|
| `20261203003730` | `phase2b_market_master` |
| `20261203003740` | `phase2b_user_workspace` |
| `20261203004513` | `phase2c_market_candles` |
| `20261203005659` | `phase2c_candle_partition_lifecycle` |

## Separate prior test evidence

- [Phase 2C.2 lifecycle isolated PostgreSQL 17 tests — PASS](https://github.com/DesertNanta/market-intelligence-ai/actions/runs/47006666477): lifecycle coverage, repeatability, date validation, privilege denial and collision guards.
- [Phase 2C original candle test after workflow scope fix — PASS](https://github.com/DesertNanta/market-intelligence-ai/actions/runs/47006580520).
- The isolated test used synthetic market prices in **a disposable CI database only**, never Supabase.

## Supabase advisors after deployment

- **Health:** no warnings.
- **Security INFO:** `rls_enabled_no_policy` on nine internal deny-only tables/partitions. This is intentional: client access has no GRANT and no policy, and RLS stays enabled. [RLS advisor](https://supabase.com/docs/guides/database/database-linter?lint=0008_rls_enabled_no_policy)
- **Security WARN:** `auth_leaked_password_protection` disabled; inherited open item, not modified by this migration. [Password protection guidance](https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection)
- **Performance INFO:** 15 `unindexed_foreign_keys` findings (some duplicates from partitioned relations), and 11 `unused_index` findings on unused/new tables. Index tuning requires workload measurements and separate QC; not modified here.

## Boundaries, limitations and proposed QC status

**PASS:** Approved SQL applied exactly once, six correct monthly partitions, RLS, private procedure EXECUTE ACL, two indexes per child, zero market candle data, healthy project and consistent recorded migrations.

**Not tested against hosted data:** actual BEI/XAUUSD provider ingestion, backfill, retention, query latency with representative volumes, data licensing, backend market API, cross-user end-to-end access. The successful lifecycle *isolated* test does not imply production ingestion readiness.

**Still blocked pending separate explicit QC:** automatic scheduler, ingestion BEI/XAUUSD, historical backfill, generated trading signals, extra migrations, Phase 2D.

**Final decision for approved Phase 2C.2 migration scope:** **PASS WITH CARRYOVER ADVISORIES.** No permission to expand the scope is implied.
