# Phase 2C.2 — Partition Lifecycle QC Report

**Date:** 2026-12-03  
**Scope:** Future monthly OHLCV partition provisioning in PostgreSQL 17.  
**ORIGINAL QC STATUS (before deployment):** **DESIGN & ISOLATED TESTS PASS**. **POST-APPROVAL STATUS:** migration applied; see the deployment verification report linked below.  
**Change authority:** The user requested continuation after Phase 2C's table-only deployment. This authorizes development/testing but not new database DDL, ingestion, schedule activation or Phase 2D.

## Why this stage is needed

The hosted `market_data.market_candles` table currently has only three explicit monthly partitions: Nov 2026, Dec 2026 and Jan 2027. With no DEFAULT partition, inserts for February 2027 or unprovisioned backfill dates will fail until the corresponding month is provisioned. This is deliberate fail-closed behavior, not a bug. A controlled maintenance mechanism is required before real ingestion.

## Deliverables

- Draft migration: `supabase/migrations/20261203005659_phase2c_candle_partition_lifecycle.sql` (filename generated with Supabase CLI).
- Isolated test: `infra/db-tests/phase2c_lifecycle_smoke.sql`.
- CI workflow: `.github/workflows/phase2c-lifecycle-tests.yml`.
- Operator runbook: `docs/PHASE2C_PARTITION_LIFECYCLE_RUNBOOK.md`.
- Bootstrap workflow: `.github/workflows/phase2c-lifecycle-bootstrap.yml`.

### Migration behavior if separately approved

1. Creates a **private admin-only** `SECURITY INVOKER` procedure `market_data.ensure_candle_months(date, integer)`.
2. Limits invocations to first-of-month starts and 1–12 months, with bounded allowed years.
3. Validates native range partition parent and existing child attachment/bounds, quotes generated identifiers and values correctly, uses an advisory lock and short lock timeout.
4. Sets RLS on all affected child partitions and REVOKEs untrusted browser-role permissions. Grants no new direct browser access.
5. Creates only **February, March, April 2027** in its one-time seed `CALL ... (DATE '2027-02-01', 3)`; existing Nov-Jan partitions are untouched.
6. Does **NOT** create a cron schedule, enable automatic partition retention, delete data, expose RPC calls, create mock/live market prices, or activate providers.

## Verified isolated test results

- [Lifecycle test run (PostgreSQL 17) — PASS](https://github.com/DesertNanta/market-intelligence-ai/actions/runs/47006666477)
- The test run log ends with: `Phase 2C.2 partition lifecycle tests PASS: coverage, idempotency, security, guards`.
- The workflow starts a disposable PostgreSQL 17 database and applies the existing Phase 2B and baseline Phase 2C migrations **within CI only**, reproducing baseline tests before applying draft lifecycle SQL.

| Test | Result |
|---|---|
| Six monthly partitions total (Nov 2026–Apr 2027) in disposable DB | PASS |
| New partitions attached with exact UTC bounds and RLS | PASS |
| Existing 524 synthetic fixture candle rows preserved | PASS |
| Repeat admin `CALL` does not duplicate/change topology | PASS |
| Missing May 2027 partition remains missing | PASS |
| Midmonth, 0-month, >12-month, NULL and out-of-range requests rejected | PASS |
| Existing-name non-partition collision refused | PASS |
| `anon` / `authenticated` cannot execute admin procedure | PASS |
| `authenticated` cannot read raw child candles | PASS |
| SQL guard disallows TimescaleDB/destructive operations in draft | PASS |

**Note:** 524 test rows and candle prices are synthetic and exist **only in the disposable CI environment**. No real market data is sourced, inferred or inserted.

Initial CI checks needed repair because an old base migration test selected all Phase 2C files, and the lifecycle guard misidentified a harmless comment as forbidden SQL. Both workflow-only issues were corrected. The original 2C test subsequently passed, and the lifecycle test run linked above passed.

## Hosted Supabase read-only verification AFTER tests

- Project ref `jsgpyklgsjdejziruszv` and region `ap-southeast-1`: `ACTIVE_HEALTHY` on PostgreSQL 17.12.
- Ten existing `public` app tables remain, with nine timeframe seed rows.
- The private candle parent and **three** original child partitions remain. All three physical children have RLS enabled.
- No additional lifecycle procedure/Feb-Apr partitions were applied.
- Hosted migration history still lists **only**:
  1. `20261203003730` `phase2b_market_master`
  2. `20261203003740` `phase2b_user_workspace`
  3. `20261203004513` `phase2c_market_candles`
- No live/synthetic market-price ingestion. Existing market candle count remains zero, according to preceding hosted verification.

## Open risks and next gates

1. **Manual provisioner is not automatic.** Scheduling and operational alerting are intentionally absent; approve and test those separately before turning on ingestion.
2. **Historical backfill coverage:** provision all requested past months explicitly before writing backfill candles; 2026–2027 window is not historical depth.
3. **RLS and server identity:** tests validate permissions on temporary Postgres roles, but production FastAPI access, least-privilege DB credentials and end-to-end JWT validation remain separate gates.
4. **Retention and deletion:** NOT included; partition drops would destroy historical evidence and require separate replay/retention approval.
5. **Query/volume performance:** no production latency or storage benchmarks. Adding more partitions does not by itself prove low latency.
6. **Carried security/performance findings:** leaked-password protection disabled; supporting FK indexes to be evaluated; no blanket policies for internal tables.
7. **Code is not production automatic maintenance:** an authorized operator must explicitly call the routine or enable a separately approved scheduler.

## Proposed QC disposition

**PASS for Phase 2C.2 design and isolated database tests.** **Deployment to Supabase is BLOCKED** until the user explicitly approves the exact reviewed SQL file.

If subsequently approved, apply **only** `supabase/migrations/20261203005659_phase2c_candle_partition_lifecycle.sql`, verify procedure EXECUTE ACL, six child partitions and UTC bounds, parent/child RLS, role privileges, indexes, migration history and that no candles were inserted. Reconcile file version with actual migration version without modifying SQL. Continue to block ingestion, signals, scheduler and Stage 2D until a separate QC.

## Documentation links

- https://www.postgresql.org/docs/17/ddl-partitioning.html
- https://supabase.com/docs/guides/database/partitions
- https://supabase.com/docs/guides/database/extensions/pg_partman
- https://supabase.com/docs/guides/database/functions

## Post-approval addendum — 2026-12-03

The user subsequently approved applying the exact tested lifecycle SQL to Supabase. It was applied successfully as version `20261203005659`, with six partitions and restricted administrative routine privileges verified. GitHub filename was aligned with the remote migration version without changing SQL text. The earlier statements in this report about no hosted deployment describe the **pre-approval state**, not the current state. Full evidence: [Phase 2C.2 Deployment Verification](PHASE2C_LIFECYCLE_DEPLOYMENT_VERIFICATION.md). Scheduler, ingestion, backfill, signals and Phase 2D remain blocked.
