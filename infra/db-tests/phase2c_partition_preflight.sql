-- Phase 2C.3 — READ-ONLY partition preflight for privileged psql operator / CI.
-- This is NOT a migration. No DDL, no DML, no scheduled execution.
-- Optional psql argument: -v as_of_utc='2026-12-03 00:00:00+00'
-- Defaults to the actual PostgreSQL time if not provided.
-- Requires access to pg_catalog and the private market_data schema.

\if :{?as_of_utc}
\else
\set as_of_utc now
\endif

\pset tuples_only on
\pset format unaligned

BEGIN READ ONLY;
SET LOCAL TIME ZONE 'UTC';

WITH params AS (
  SELECT date_trunc('month', :'as_of_utc'::timestamptz AT TIME ZONE 'UTC')::date AS anchor
),
wanted AS (
  SELECT (anchor + (m * interval '1 month'))::date AS month_start
  FROM params CROSS JOIN generate_series(0,3) AS m
),
partition_state AS (
  SELECT
    w.month_start,
    c.oid AS child_oid,
    c.relrowsecurity AS child_rls,
    COALESCE((
      SELECT count(*) FROM pg_index x WHERE x.indrelid=c.oid
    ),0)::int AS index_count,
    (i.inhparent = to_regclass('market_data.market_candles')) AS attached,
    (pg_get_expr(c.relpartbound,c.oid) =
      format('FOR VALUES FROM (%L) TO (%L)',
        to_char(w.month_start,'YYYY-MM-DD') || ' 00:00:00+00',
        to_char((w.month_start + interval '1 month')::date,'YYYY-MM-DD') || ' 00:00:00+00')
    ) AS correct_bounds
  FROM wanted w
  LEFT JOIN pg_class c ON c.oid=to_regclass(format('market_data.%I',
    'market_candles_' || to_char(w.month_start,'YYYY_MM')))
  LEFT JOIN pg_inherits i ON i.inhrelid=c.oid
    AND i.inhparent=to_regclass('market_data.market_candles')
),
assessed AS (
  SELECT month_start,
    (child_oid IS NOT NULL AND coalesce(attached,false)
      AND coalesce(child_rls,false)
      AND coalesce(correct_bounds,false)
      AND index_count>=2
      AND NOT coalesce(has_table_privilege('anon',child_oid,'SELECT'),false)
      AND NOT coalesce(has_table_privilege('authenticated',child_oid,'SELECT'),false)
      AND NOT coalesce(has_table_privilege('authenticated',child_oid,'INSERT'),false)
    ) AS safe
  FROM partition_state
)
SELECT 'month=' || month_start::text ||
       ',state=' || CASE WHEN safe THEN 'PASS' ELSE 'MISSING_OR_UNSAFE' END
FROM assessed ORDER BY month_start;

WITH params AS (
  SELECT date_trunc('month', :'as_of_utc'::timestamptz AT TIME ZONE 'UTC')::date AS anchor
),
wanted AS (
  SELECT (anchor + (m * interval '1 month'))::date AS month_start
  FROM params CROSS JOIN generate_series(0,3) AS m
),
assessed AS (
  SELECT w.month_start, c.oid AS child_oid,
    (c.oid IS NOT NULL AND i.inhparent IS NOT NULL
      AND coalesce(c.relrowsecurity,false)
      AND pg_get_expr(c.relpartbound,c.oid) =
        format('FOR VALUES FROM (%L) TO (%L)',
          to_char(w.month_start,'YYYY-MM-DD') || ' 00:00:00+00',
          to_char((w.month_start + interval '1 month')::date,'YYYY-MM-DD') || ' 00:00:00+00')
      AND (SELECT count(*) FROM pg_index x WHERE x.indrelid=c.oid)>=2
      AND NOT coalesce(has_table_privilege('anon',c.oid,'SELECT'),false)
      AND NOT coalesce(has_table_privilege('authenticated',c.oid,'SELECT'),false)
      AND NOT coalesce(has_table_privilege('authenticated',c.oid,'INSERT'),false)
    ) AS ok
  FROM wanted w
  LEFT JOIN pg_class c ON c.oid=to_regclass(format('market_data.%I',
    'market_candles_' || to_char(w.month_start,'YYYY_MM')))
  LEFT JOIN pg_inherits i ON i.inhrelid=c.oid
    AND i.inhparent=to_regclass('market_data.market_candles')
),
routine AS (
  SELECT count(*)=1 AND coalesce(bool_and(
      p.prokind='p' AND p.prosecdef=false
      AND NOT coalesce(has_function_privilege('anon',p.oid,'EXECUTE'),false)
      AND NOT coalesce(has_function_privilege('authenticated',p.oid,'EXECUTE'),false)
    ),false) AS ok
  FROM pg_proc p
  WHERE p.oid=to_regprocedure('market_data.ensure_candle_months(date,integer)')
),
parent AS (
  SELECT coalesce((SELECT c.relkind='p' AND c.relrowsecurity
    AND pg_get_partkeydef(c.oid)='RANGE (candle_time)'
    FROM pg_class c WHERE c.oid=to_regclass('market_data.market_candles')),false)
    AS ok
),
roles AS (
  SELECT NOT coalesce(has_schema_privilege('anon','market_data','USAGE'),true)
    AND NOT coalesce(has_schema_privilege('authenticated','market_data','USAGE'),true)
    AS ok
)
SELECT 'partition_preflight=' ||
  CASE WHEN (SELECT bool_and(coalesce(ok,false)) FROM assessed)
       AND (SELECT ok FROM routine)
       AND (SELECT ok FROM parent)
       AND (SELECT ok FROM roles)
  THEN 'PASS' ELSE 'FAIL' END ||
  ',months_checked=' || (SELECT count(*) FROM assessed)::text
FROM params;

COMMIT;
