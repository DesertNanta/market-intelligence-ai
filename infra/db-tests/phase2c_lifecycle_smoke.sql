-- PHASE 2C.2: disposable PostgreSQL 17 tests ONLY.
-- Run after initial 2C candle smoke and lifecycle draft migration.
-- No real quotes or writes to hosted Supabase.

DO $$
DECLARE
  child_count INT;
  rls_count INT;
  max_m DATE;
  p_bounds TEXT;
BEGIN
  SELECT COUNT(*) INTO child_count
  FROM pg_inherits
  WHERE inhparent = 'market_data.market_candles'::regclass;
  IF child_count <> 6 THEN
    RAISE EXCEPTION 'Expected 6 partitions (Nov 2026-Apr 2027), found %', child_count;
  END IF;

  SELECT COUNT(*) INTO rls_count
  FROM pg_class c
  JOIN pg_inherits i ON i.inhrelid = c.oid
  WHERE i.inhparent = 'market_data.market_candles'::regclass
  AND c.relrowsecurity;
  IF rls_count <> 6 THEN
    RAISE EXCEPTION 'Expected RLS on all 6 partitions, found %', rls_count;
  END IF;

  SELECT pg_get_expr(c.relpartbound,c.oid) INTO p_bounds
  FROM pg_class c
  WHERE c.oid='market_data.market_candles_2027_04'::regclass;
  IF p_bounds <> 'FOR VALUES FROM (''2027-04-01 00:00:00+00'') TO (''2027-05-01 00:00:00+00'')' THEN
    RAISE EXCEPTION 'April partition bounds unexpected: %',p_bounds;
  END IF;

  IF has_function_privilege('anon',
      'market_data.ensure_candle_months(date,integer)', 'EXECUTE')
     OR has_function_privilege('authenticated',
      'market_data.ensure_candle_months(date,integer)', 'EXECUTE') THEN
    RAISE EXCEPTION 'Admin procedure is executable by untrusted roles';
  END IF;

  IF has_schema_privilege('anon','market_data','USAGE')
     OR has_schema_privilege('authenticated','market_data','USAGE')
     OR has_table_privilege('anon','market_data.market_candles_2027_02','SELECT')
     OR has_table_privilege('authenticated','market_data.market_candles_2027_04','INSERT')
  THEN
    RAISE EXCEPTION 'New partitions expose data privileges to browser roles';
  END IF;

  IF (SELECT count(*) FROM market_data.market_candles) <> 524 THEN
    RAISE EXCEPTION 'Existing isolated candle test rows were lost or overwritten';
  END IF;
END $$;

-- Existing January and new February-April partitions can be provisioned
-- repeatedly without creating extra partitions or changing old records.
CALL market_data.ensure_candle_months(DATE '2027-01-01', 4);
CALL market_data.ensure_candle_months(DATE '2027-02-01', 3);

DO $$
BEGIN
  IF (SELECT count(*) FROM pg_inherits
       WHERE inhparent='market_data.market_candles'::regclass) <> 6 THEN
    RAISE EXCEPTION 'Idempotent procedure unexpectedly created partitions';
  END IF;
END $$;

-- Missing future coverage must fail closed (May partition is not yet present).
DO $$
BEGIN
  IF to_regclass('market_data.market_candles_2027_05') IS NOT NULL THEN
    RAISE EXCEPTION 'May 2027 partition was created without authorization';
  END IF;
END $$;

-- Refuse unaligned dates, unreasonable horizons and NULL arguments.
DO $$
DECLARE
  refused BOOLEAN;
BEGIN
  refused := FALSE;
  BEGIN CALL market_data.ensure_candle_months(DATE '2027-02-15', 1);
  EXCEPTION WHEN raise_exception THEN refused := TRUE; END;
  IF NOT refused THEN RAISE EXCEPTION 'Allowed mid-month start'; END IF;

  refused := FALSE;
  BEGIN CALL market_data.ensure_candle_months(DATE '2027-02-01', 0);
  EXCEPTION WHEN raise_exception THEN refused := TRUE; END;
  IF NOT refused THEN RAISE EXCEPTION 'Allowed 0 months'; END IF;

  refused := FALSE;
  BEGIN CALL market_data.ensure_candle_months(DATE '2027-02-01', 13);
  EXCEPTION WHEN raise_exception THEN refused := TRUE; END;
  IF NOT refused THEN RAISE EXCEPTION 'Allowed more than 12 months'; END IF;

  refused := FALSE;
  BEGIN CALL market_data.ensure_candle_months(NULL, 1);
  EXCEPTION WHEN raise_exception THEN refused := TRUE; END;
  IF NOT refused THEN RAISE EXCEPTION 'Allowed NULL start'; END IF;

  refused := FALSE;
  BEGIN CALL market_data.ensure_candle_months(DATE '2025-12-01', 1);
  EXCEPTION WHEN raise_exception THEN refused := TRUE; END;
  IF NOT refused THEN RAISE EXCEPTION 'Allowed unsupported historical date'; END IF;
END $$;

-- An unexpected table colliding with expected partition name is rejected,
-- instead of silently being treated as a valid monthly partition.
CREATE TABLE market_data.market_candles_2027_05 (colliding_id INTEGER);

DO $$
DECLARE refused BOOLEAN := FALSE;
BEGIN
  BEGIN CALL market_data.ensure_candle_months(DATE '2027-05-01', 1);
  EXCEPTION WHEN raise_exception THEN refused := TRUE; END;
  IF NOT refused THEN RAISE EXCEPTION 'Accepted a colliding non-partition table'; END IF;
END $$;

DROP TABLE market_data.market_candles_2027_05; -- CI-only cleanup fixture

-- A browser-authenticated session cannot run maintenance or read the raw
-- internal candle partitions, even when they exist.
SET ROLE authenticated;
DO $$
DECLARE refused BOOLEAN := FALSE;
BEGIN
  BEGIN CALL market_data.ensure_candle_months(DATE '2027-05-01', 1);
  EXCEPTION WHEN insufficient_privilege THEN refused := TRUE; END;
  IF NOT refused THEN RAISE EXCEPTION 'Authenticated role executed maintenance'; END IF;
END $$;

DO $$
DECLARE refused BOOLEAN := FALSE;
BEGIN
  BEGIN
    PERFORM 1 FROM market_data.market_candles_2027_02 LIMIT 1;
  EXCEPTION WHEN insufficient_privilege THEN refused := TRUE; END;
  IF NOT refused THEN RAISE EXCEPTION 'Authenticated role read raw candles'; END IF;
END $$;
RESET ROLE;

DO $$
BEGIN
  IF (SELECT count(*) FROM pg_inherits
      WHERE inhparent='market_data.market_candles'::regclass) <> 6 THEN
    RAISE EXCEPTION 'Failed role calls changed partition topology';
  END IF;
  RAISE NOTICE 'Phase 2C.2 partition lifecycle tests PASS: coverage, idempotency, security, guards';
END $$;
