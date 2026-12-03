# Phase 2C.2 — Candle Partition Lifecycle Runbook

**Status:** The lifecycle SQL has since been approved and applied (2026-12-03). This is an operational reference only; additional CALL invocations, automation, ingestion, retention, or further phases remain subject to separate QC.
Project: Market Intelligence AI, `ap-southeast-1`, PostgreSQL 17.

## Objective

Avoid candle-ingestion failures at UTC month boundaries while keeping direct access to `market_data` restricted. This is a controlled **partition-provisioning** mechanism, **not** an ingestion pipeline and **not** an automatic scheduled job.

The Phase 2C parent table has only these partitions on hosted Supabase:
- 2026-11 [2026-11-01, 2026-12-01) UTC
- 2026-12 [2026-12-01, 2027-01-01) UTC
- 2027-01 [2027-01-01, 2027-02-01) UTC

The **unapproved** Phase 2C.2 migration `20261203005659_phase2c_candle_partition_lifecycle.sql` would add:
- A private `SECURITY INVOKER` admin procedure with bounded parameters (1–12 calendar months).
- A **one-time** `CALL ... (DATE '2027-02-01', 3)` to create February, March, April 2027 monthly partitions.
- Explicit RLS on every new child and REVOKE of direct `PUBLIC`/`anon`/`authenticated` table access.
- No `pg_partman`, scheduler, cron, retention deletion, market prices, fake data or paid service.

## Read-only health and coverage inspection

Once deployed and separately approved, run this query **read-only** via a privileged database operator (not via browser):

```sql
WITH month_series AS (
  SELECT (date_trunc('month', now() AT TIME ZONE 'UTC')::date
          + (n * interval '1 month'))::date AS first_day
  FROM generate_series(0, 3) AS n
)
SELECT
  first_day,
  format('market_candles_%s', to_char(first_day, 'YYYY_MM')) AS expected_name,
  EXISTS (
    SELECT 1
    FROM pg_inherits inh
    WHERE inh.inhparent = 'market_data.market_candles'::regclass
      AND inh.inhrelid = to_regclass(
        format('market_data.%I',
          format('market_candles_%s', to_char(first_day,'YYYY_MM')))
      )
  ) AS attached
FROM month_series
ORDER BY first_day;
```

This is a *name/attachment* check; the privileged provisioning procedure additionally checks expected UTC range bounds. Schedule external monitoring of future coverage only **after separate approval**. The minimal operational policy recommendation is 3 months of future provisioned coverage, refreshed sufficiently ahead of each UTC month boundary (e.g., during a reviewed monthly maintenance window). Actual run frequency and scheduler are **not yet selected or activated**.

## Admin-only maintenance example — NOT authorized to execute yet

```sql
-- Only a privileged PostgreSQL operator after explicit deployment and QC.
-- Creates the three calendar months from May to July 2027 IF they are needed:
CALL market_data.ensure_candle_months(DATE '2027-05-01', 3);
```

Do not use `anon`, `authenticated`, a public RPC or a frontend Supabase key. Do not expose the private schema or add `SECURITY DEFINER` to bypass permission errors. Manual calls should be wrapped in change review with an expected partition list, low-traffic window and immediate verification of RLS, privileges, bounds and index coverage.

The procedure:
- Is `SECURITY INVOKER`, uses fixed fully-qualified table paths, and accepts only a first-of-month date and 1–12 months.
- Serializes concurrent invocations using a transaction-scoped advisory lock.
- Rejects missing parent table, mismatched partition bounds, or colliding table names.
- Sets a short lock timeout so contention fails visibly; batch creation is transactional.
- Re-enables RLS and revokes untrusted access on both newly created and preexisting requested child partitions.
- Does **not** schedule or execute itself. On a failed call, inspect the error and fix underlying issues, not blanket privileges.

## Tests and pre-ingestion gate

- [Phase 2C.2 isolated CI](https://github.com/DesertNanta/market-intelligence-ai/actions/runs/47006666477) passed: 6 child partitions in a disposable database, old 524 synthetic fixture rows preserved, repeat calls idempotent, invalid arguments rejected, existing-name collision rejected, browser roles denied.
- These synthetic fixture candles **never** enter Supabase.
- Before real ingestion or backfill: deploy approved maintenance DDL, ensure all required historical months exist, add coverage monitoring/alerting, independently validate provider licenses/symbol mapping/timestamps, review ingestion and retry/backoff, and benchmark representative workloads.
- A **read-only** health check cannot prove a future data load is production-ready.
- Retention is **not** enabled. Never drop old partitions without separate retention and audit/replay approval.

## QC boundary

Nothing in this runbook grants authorization to apply migration `20261203005659_phase2c_candle_partition_lifecycle.sql` to the hosted project, create a scheduled job, populate prices, or advance Phase 2D. Approval must name the exact reviewed migration and permitted follow-up checks.

## Post-deployment verification

Lifecycle migration `20261203005659` has been applied once, creating Feb–Apr 2027 partitions. All six partitions have RLS and two indexes, and the procedure's EXECUTE privileges deny `anon`, `authenticated` and `PUBLIC`. No job scheduler or ingestion has been activated. See [Phase 2C.2 Deployment Verification](PHASE2C_LIFECYCLE_DEPLOYMENT_VERIFICATION.md). The example administrative calls in this runbook are **not permission** to run additional DDL without approval.
