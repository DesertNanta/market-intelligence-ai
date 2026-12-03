-- EPHEMERAL TEST: run only after bootstrap.sql and BOTH Phase 2B drafts,
-- against a fresh local/container PostgreSQL 17 instance.
-- Fixed UUIDs and test instruments are fixtures, NOT production market data.

DO $$
DECLARE enabled_count INTEGER;
BEGIN
  SELECT COUNT(*) INTO enabled_count
  FROM pg_class c
  JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public'
    AND c.relname IN (
      'exchanges','data_providers','instruments','provider_instruments',
      'instrument_aliases','timeframes','profiles','watchlists',
      'watchlist_items','app_settings'
    )
    AND c.relrowsecurity;
  IF enabled_count <> 10 THEN
    RAISE EXCEPTION 'All 10 public tables must have RLS; got %', enabled_count;
  END IF;
  IF has_table_privilege('anon', 'public.instruments', 'SELECT')
    OR has_table_privilege('anon', 'public.watchlists', 'SELECT')
    OR has_table_privilege('authenticated', 'public.data_providers', 'SELECT')
    OR has_table_privilege('authenticated', 'public.instruments', 'INSERT')
  THEN
    RAISE EXCEPTION 'Privilege boundary incorrectly grants access';
  END IF;
  IF NOT has_table_privilege('authenticated', 'public.instruments', 'SELECT') THEN
    RAISE EXCEPTION 'Authenticated reference data read must be granted';
  END IF;
  IF (SELECT COUNT(*) FROM public.timeframes) <> 9 THEN
    RAISE EXCEPTION 'Expected 9 canonical timeframes';
  END IF;
  IF (SELECT COUNT(*) FROM public.timeframes WHERE bucket_kind = 'CALENDAR') <> 3 THEN
    RAISE EXCEPTION 'D1, W1, MN1 must use calendar-based buckets';
  END IF;
END
$$;

INSERT INTO public.exchanges(code, name, country_code, timezone)
VALUES ('IDX','Bursa Efek Indonesia','ID','Asia/Jakarta');

INSERT INTO public.data_providers(code, name, provider_type)
VALUES ('FIXTURE','CI provider fixture','MARKET_DATA');

INSERT INTO public.instruments(symbol, name, asset_type, exchange_id, currency)
VALUES
  ('BBCA', 'Fixture equity', 'STOCK', (SELECT id FROM public.exchanges WHERE code='IDX'), 'IDR'),
  ('XAUUSD', 'Fixture gold spot', 'COMMODITY', NULL, 'USD');

-- Duplicate OTC symbol with NULL exchange must be rejected.
DO $$
DECLARE rejected BOOLEAN := FALSE;
BEGIN
  BEGIN
    INSERT INTO public.instruments(symbol, name, asset_type, exchange_id)
    VALUES ('XAUUSD', 'Should be rejected', 'COMMODITY', NULL);
  EXCEPTION WHEN unique_violation THEN
    rejected := TRUE;
  END;
  IF NOT rejected THEN RAISE EXCEPTION 'Duplicate OTC instrument was accepted'; END IF;
END
$$;

INSERT INTO auth.users(id, email) VALUES
  ('11111111-1111-4111-8111-111111111111', 'owner1@example.invalid'),
  ('22222222-2222-4222-8222-222222222222', 'owner2@example.invalid');

-- Authenticated owner 1 can create/read their own private resources.
SET ROLE authenticated;
SET request.jwt.claim.sub = '11111111-1111-4111-8111-111111111111';

INSERT INTO public.profiles(id, display_name)
VALUES ('11111111-1111-4111-8111-111111111111','User One');

INSERT INTO public.watchlists(user_id, name)
VALUES ('11111111-1111-4111-8111-111111111111','UserOne');

INSERT INTO public.watchlist_items(watchlist_id, instrument_id)
SELECT w.id, i.id
FROM public.watchlists w CROSS JOIN public.instruments i
WHERE w.name = 'UserOne' AND i.symbol = 'BBCA';

INSERT INTO public.app_settings(user_id, setting_key, setting_value)
VALUES ('11111111-1111-4111-8111-111111111111','theme','"dark"'::jsonb);

DO $$
BEGIN
  IF (SELECT COUNT(*) FROM public.profiles) <> 1
    OR (SELECT COUNT(*) FROM public.watchlists) <> 1
    OR (SELECT COUNT(*) FROM public.watchlist_items) <> 1
    OR (SELECT COUNT(*) FROM public.app_settings) <> 1
  THEN
    RAISE EXCEPTION 'Owner 1 could not read their own records';
  END IF;
END
$$;

-- Owner 2 cannot see owner 1 resources; both can see safe instrument references.
SET request.jwt.claim.sub = '22222222-2222-4222-8222-222222222222';
DO $$
BEGIN
  IF (SELECT COUNT(*) FROM public.profiles) <> 0
    OR (SELECT COUNT(*) FROM public.watchlists) <> 0
    OR (SELECT COUNT(*) FROM public.watchlist_items) <> 0
    OR (SELECT COUNT(*) FROM public.app_settings) <> 0
  THEN
    RAISE EXCEPTION 'Cross-user RLS isolation failed for SELECT';
  END IF;
  IF (SELECT COUNT(*) FROM public.instruments) <> 2 THEN
    RAISE EXCEPTION 'Reference instruments not readable to authenticated users';
  END IF;
END
$$;

INSERT INTO public.profiles(id, display_name)
VALUES ('22222222-2222-4222-8222-222222222222','User Two');
INSERT INTO public.watchlists(user_id, name)
VALUES ('22222222-2222-4222-8222-222222222222','UserTwo');

-- Owner 2 cannot claim owner 1's identity on insert.
DO $$
DECLARE rejected BOOLEAN := FALSE;
BEGIN
  BEGIN
    INSERT INTO public.watchlists(user_id, name)
    VALUES ('11111111-1111-4111-8111-111111111111','Injected');
  EXCEPTION WHEN insufficient_privilege THEN
    rejected := TRUE;
  END;
  IF NOT rejected THEN RAISE EXCEPTION 'Cross-user watchlist INSERT permitted'; END IF;
END
$$;

-- Owner 2 cannot insert an item into owner 1's watchlist.
DO $$
DECLARE rejected BOOLEAN := FALSE;
BEGIN
  BEGIN
    INSERT INTO public.watchlist_items(watchlist_id, instrument_id)
    VALUES (
      (SELECT MIN(id) FROM public.watchlists), -- Visible owner 2? No; use known id 1 below.
      2
    );
  EXCEPTION WHEN insufficient_privilege THEN
    rejected := TRUE;
  WHEN not_null_violation THEN
    rejected := TRUE;
  END;
  -- This query may only see owner 2's row and is not the cross-owner test.
  -- Explicit ID assertion below checks the inaccessible owner-1 row.
END
$$;

DO $$
DECLARE rejected BOOLEAN := FALSE;
BEGIN
  BEGIN
    INSERT INTO public.watchlist_items(watchlist_id, instrument_id) VALUES (1, 2);
  EXCEPTION WHEN insufficient_privilege THEN
    rejected := TRUE;
  END;
  IF NOT rejected THEN RAISE EXCEPTION 'Cross-user watchlist item INSERT permitted'; END IF;
END
$$;

DO $$
DECLARE rejected BOOLEAN := FALSE;
BEGIN
  BEGIN
    UPDATE public.watchlists
    SET user_id = '11111111-1111-4111-8111-111111111111'
    WHERE name = 'UserTwo';
  EXCEPTION WHEN insufficient_privilege THEN
    rejected := TRUE;
  END;
  IF NOT rejected THEN RAISE EXCEPTION 'Ownership transfer UPDATE permitted'; END IF;
END
$$;

-- Anonymous access to a protected table is denied by SQL privileges.
RESET ROLE;
SET ROLE anon;
DO $$
DECLARE rejected BOOLEAN := FALSE;
BEGIN
  BEGIN
    PERFORM 1 FROM public.watchlists;
  EXCEPTION WHEN insufficient_privilege THEN
    rejected := TRUE;
  END;
  IF NOT rejected THEN RAISE EXCEPTION 'Anonymous private data SELECT permitted'; END IF;
END
$$;

-- Verify original row was not modified and no forbidden insert was retained.
RESET ROLE;
RESET request.jwt.claim.sub;
DO $$
BEGIN
  IF (SELECT COUNT(*) FROM public.watchlists) <> 2 THEN
    RAISE EXCEPTION 'Expected only two valid watchlists';
  END IF;
  IF (SELECT COUNT(*) FROM public.watchlist_items) <> 1 THEN
    RAISE EXCEPTION 'Expected only the owner 1 watchlist item';
  END IF;
  IF (SELECT COUNT(*) FROM public.watchlists
      WHERE name='UserTwo' AND user_id='22222222-2222-4222-8222-222222222222') <> 1 THEN
    RAISE EXCEPTION 'UserTwo ownership changed unexpectedly';
  END IF;
  RAISE NOTICE 'Phase 2B: 10-table RLS/privilege, identity, cross-owner and constraints checks PASSED';
END
$$;
