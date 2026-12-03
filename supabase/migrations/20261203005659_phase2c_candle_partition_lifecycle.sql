-- Phase 2C.2 DRAFT: controlled monthly partition provisioning for market candles.
-- Generated filename by Supabase CLI, intended for isolated PostgreSQL 17 CI.
-- DO NOT APPLY TO HOSTED SUPABASE WITHOUT A NEW QC APPROVAL.
-- No market prices, no ingestion, no cron/scheduler, no retention deletion.

BEGIN;

-- This procedure is an administrative DDL helper, NOT a public RPC endpoint.
-- It is SECURITY INVOKER, in the private market_data schema, and requires
-- underlying CREATE TABLE privileges. It deliberately cannot be called by
-- anon/authenticated/browser roles.
CREATE PROCEDURE market_data.ensure_candle_months(
  IN p_first_month DATE,
  IN p_count INTEGER
)
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog
AS $procedure$
DECLARE
  v_month DATE;
  v_next DATE;
  v_suffix TEXT;
  v_child_name TEXT;
  v_qualified_name TEXT;
  v_found OID;
  v_parent_ok BOOLEAN;
  v_is_attached BOOLEAN;
  v_existing_bound TEXT;
  v_expected_bound TEXT;
  v_from_utc TEXT;
  v_until_utc TEXT;
BEGIN
  IF p_first_month IS NULL OR p_count IS NULL
    OR p_count < 1 OR p_count > 12 THEN
    RAISE EXCEPTION 'A first-of-month date and 1..12 months are required';
  END IF;
  IF p_first_month <> date_trunc('month', p_first_month)::DATE
    OR p_first_month < DATE '2026-01-01'
    OR p_first_month >= DATE '2100-01-01' THEN
    RAISE EXCEPTION 'Invalid or non-aligned first month: %', p_first_month;
  END IF;

  -- Hard-fail if the table has drifted to an incompatible topology.
  SELECT c.relkind = 'p'
     AND pg_get_partkeydef(c.oid) = 'RANGE (candle_time)'
    INTO v_parent_ok
  FROM pg_class c
  WHERE c.oid = to_regclass('market_data.market_candles');
  IF v_parent_ok IS DISTINCT FROM TRUE THEN
    RAISE EXCEPTION 'market_data.market_candles is not expected RANGE-partitioned parent';
  END IF;

  -- Serialize calls through this procedure to avoid a create/create race.
  PERFORM pg_advisory_xact_lock(22026, 2);
  -- Render/validate TIMESTAMPTZ partition boundaries consistently in UTC.
  PERFORM set_config('TimeZone', 'UTC', TRUE);
  PERFORM set_config('lock_timeout', '5s', TRUE);

  FOR i IN 0..(p_count - 1) LOOP
    v_month := (p_first_month + (i * INTERVAL '1 month'))::DATE;
    v_next := (v_month + INTERVAL '1 month')::DATE;
    IF v_next > DATE '2100-01-01' THEN
      RAISE EXCEPTION 'Partition request exceeds 2099';
    END IF;

    v_suffix := to_char(v_month, 'YYYY_MM');
    v_child_name := 'market_candles_' || v_suffix;
    v_qualified_name := format('market_data.%I', v_child_name);
    v_from_utc := to_char(v_month, 'YYYY-MM-DD') || ' 00:00:00+00';
    v_until_utc := to_char(v_next, 'YYYY-MM-DD') || ' 00:00:00+00';
    v_expected_bound := format(
      'FOR VALUES FROM (%L) TO (%L)', v_from_utc, v_until_utc
    );

    v_found := to_regclass(v_qualified_name);
    IF v_found IS NULL THEN
      EXECUTE format(
        'CREATE TABLE %s PARTITION OF market_data.market_candles FOR VALUES FROM (%L) TO (%L)',
        v_qualified_name, v_from_utc, v_until_utc
      );
      v_found := to_regclass(v_qualified_name);
    END IF;

    SELECT EXISTS (
      SELECT 1 FROM pg_inherits i
      WHERE i.inhrelid = v_found
        AND i.inhparent = 'market_data.market_candles'::regclass
    ) INTO v_is_attached;
    IF NOT v_is_attached THEN
      RAISE EXCEPTION 'Expected child % is not attached to market_candles', v_child_name;
    END IF;

    SELECT pg_get_expr(c.relpartbound, c.oid)
      INTO v_existing_bound
    FROM pg_class c
    WHERE c.oid = v_found;

    IF v_existing_bound IS DISTINCT FROM v_expected_bound THEN
      RAISE EXCEPTION 'Unexpected bounds for %, found %, expected %',
        v_child_name, v_existing_bound, v_expected_bound;
    END IF;

    -- Parent RLS does not make direct child privileges safe by itself.
    EXECUTE format('ALTER TABLE %s ENABLE ROW LEVEL SECURITY', v_qualified_name);
    EXECUTE format(
      'REVOKE ALL ON TABLE %s FROM PUBLIC, anon, authenticated',
      v_qualified_name
    );
  END LOOP;
END;
$procedure$;

REVOKE ALL ON PROCEDURE market_data.ensure_candle_months(DATE, INTEGER)
  FROM PUBLIC, anon, authenticated;

COMMENT ON PROCEDURE market_data.ensure_candle_months(DATE, INTEGER) IS
  'Administrative-only; no automatic scheduling or retention. Privileged operator must approve runs.';

-- Pilot: create three upcoming months, February–April 2027 only.
-- This action is part of the draft; it has NOT been approved on Supabase.
CALL market_data.ensure_candle_months(DATE '2027-02-01', 3);

COMMIT;
