-- EPHEMERAL POSTGRESQL 17 SMOKE TEST ONLY. Synthetic fixture prices are
-- invented strictly for this isolated CI test database, NEVER for live display
-- or for the hosted Supabase database.
-- Apply after bootstrap.sql, both Phase 2B migrations, and Phase 2C draft.

DO $$
DECLARE
  n INT;
BEGIN
  SELECT COUNT(*) INTO n FROM pg_class c
  JOIN pg_namespace ns ON ns.oid=c.relnamespace
  WHERE ns.nspname='market_data'
    AND c.relname IN (
      'market_candles','market_candles_2026_11',
      'market_candles_2026_12','market_candles_2027_01'
    ) AND c.relrowsecurity;
  IF n <> 4 THEN
    RAISE EXCEPTION 'RLS must be enabled on all 4 market_data relations, found %', n;
  END IF;

  SELECT COUNT(*) INTO n FROM pg_inherits i
    WHERE i.inhparent = 'market_data.market_candles'::regclass;
  IF n <> 3 THEN
    RAISE EXCEPTION 'Expected exactly 3 bounded partitions, found %', n;
  END IF;

  IF (SELECT pg_get_partkeydef('market_data.market_candles'::regclass))
       <> 'RANGE (candle_time)' THEN
    RAISE EXCEPTION 'Partitioning key must be RANGE(candle_time)';
  END IF;

  IF has_schema_privilege('anon','market_data','USAGE')
     OR has_schema_privilege('authenticated','market_data','USAGE')
     OR has_table_privilege('anon','market_data.market_candles','SELECT')
     OR has_table_privilege('authenticated','market_data.market_candles','SELECT')
     OR has_table_privilege('authenticated','market_data.market_candles_2026_12','SELECT')
  THEN
    RAISE EXCEPTION 'Market data unexpectedly accessible to browser roles';
  END IF;

  SELECT COUNT(*) INTO n FROM pg_constraint
    WHERE conrelid='market_data.market_candles'::regclass
    AND contype='p';
  IF n <> 1 THEN
    RAISE EXCEPTION 'Expected a partition-compatible composite primary key';
  END IF;
END $$;

-- These fixtures exist ONLY in the disposable CI database.
INSERT INTO public.exchanges(code,name,country_code,timezone)
VALUES('CI-EX','CI Synthetic Exchange','ID','Asia/Jakarta');

INSERT INTO public.data_providers(code,name,provider_type)
VALUES
  ('CI-A','Synthetic Fixture Provider A','MARKET_DATA'),
  ('CI-B','Synthetic Fixture Provider B','MARKET_DATA');

INSERT INTO public.instruments(symbol,name,asset_type,exchange_id,currency)
VALUES ('CI-TEST','Synthetic test instrument','STOCK',
  (SELECT id FROM public.exchanges WHERE code='CI-EX'),'IDR');

-- 520 synthetic closed 15-minute bars during December 2026.
-- No live market data or chart signal should be inferred from these values.
INSERT INTO market_data.market_candles
  (instrument_id,provider_id,timeframe,candle_time,
   open,high,low,close,volume,source_reference)
SELECT
  (SELECT id FROM public.instruments WHERE symbol='CI-TEST'),
  (SELECT id FROM public.data_providers WHERE code='CI-A'),
  'M15',
  TIMESTAMPTZ '2026-12-01 00:00:00+00' + (gs.n*INTERVAL '15 minutes'),
  100,105,95,101,1000,'CI_FIXTURE_ONLY'
FROM generate_series(0,519) AS gs(n);

-- Test boundary routing at Nov->Dec and Dec->Jan.
INSERT INTO market_data.market_candles
  (instrument_id,provider_id,timeframe,candle_time,open,high,low,close)
VALUES
  ((SELECT id FROM public.instruments WHERE symbol='CI-TEST'),
   (SELECT id FROM public.data_providers WHERE code='CI-A'),
   'D1','2026-11-30 23:59:59+00',200,210,190,205),
  ((SELECT id FROM public.instruments WHERE symbol='CI-TEST'),
   (SELECT id FROM public.data_providers WHERE code='CI-A'),
   'D1','2027-01-01 00:00:00+00',200,210,190,205);

DO $$
DECLARE
  n INT;
  routed TEXT;
BEGIN
  SELECT COUNT(*) INTO n FROM (
    SELECT candle_time
    FROM market_data.market_candles
    WHERE instrument_id=(SELECT id FROM public.instruments WHERE symbol='CI-TEST')
      AND provider_id=(SELECT id FROM public.data_providers WHERE code='CI-A')
      AND timeframe='M15'
      AND candle_time >= '2026-12-01 00:00:00+00'
      AND candle_time < '2027-01-01 00:00:00+00'
    ORDER BY candle_time DESC
    LIMIT 500
  ) q;
  IF n <> 500 THEN
    RAISE EXCEPTION '500-bar candle query returned % rows',n;
  END IF;

  SELECT tableoid::regclass::text INTO routed
  FROM market_data.market_candles
  WHERE timeframe='D1' AND candle_time='2026-11-30 23:59:59+00';
  IF routed <> 'market_data.market_candles_2026_11' THEN
    RAISE EXCEPTION 'November boundary incorrectly routed to %',routed;
  END IF;

  SELECT tableoid::regclass::text INTO routed
  FROM market_data.market_candles
  WHERE timeframe='D1' AND candle_time='2027-01-01 00:00:00+00';
  IF routed <> 'market_data.market_candles_2027_01' THEN
    RAISE EXCEPTION 'January boundary incorrectly routed to %',routed;
  END IF;
END $$;

-- Idempotent re-ingestion: exact key from the original 520 rows.
INSERT INTO market_data.market_candles
  (instrument_id,provider_id,timeframe,candle_time,open,high,low,close)
VALUES
  ((SELECT id FROM public.instruments WHERE symbol='CI-TEST'),
   (SELECT id FROM public.data_providers WHERE code='CI-A'),
   'M15','2026-12-01 00:00:00+00',100,105,95,101)
ON CONFLICT (instrument_id,provider_id,timeframe,candle_time) DO NOTHING;

DO $$
BEGIN
  IF (SELECT COUNT(*) FROM market_data.market_candles
      WHERE timeframe='M15'
      AND provider_id=(SELECT id FROM public.data_providers WHERE code='CI-A')) <> 520
  THEN
    RAISE EXCEPTION 'Idempotent replay inserted an extra candle';
  END IF;
END $$;

-- Same candle key and time from a *different provider* must be kept separately.
INSERT INTO market_data.market_candles
  (instrument_id,provider_id,timeframe,candle_time,open,high,low,close)
VALUES
  ((SELECT id FROM public.instruments WHERE symbol='CI-TEST'),
   (SELECT id FROM public.data_providers WHERE code='CI-B'),
   'M15','2026-12-01 00:00:00+00',100,106,94,102);

-- Open candle can be finalized via explicit, conditional conflict update.
INSERT INTO market_data.market_candles
  (instrument_id,provider_id,timeframe,candle_time,open,high,low,close,is_closed)
VALUES
  ((SELECT id FROM public.instruments WHERE symbol='CI-TEST'),
   (SELECT id FROM public.data_providers WHERE code='CI-A'),
   'M5','2026-12-20 10:00:00+00',100,103,97,101,FALSE);

INSERT INTO market_data.market_candles
  (instrument_id,provider_id,timeframe,candle_time,open,high,low,close,is_closed)
VALUES
  ((SELECT id FROM public.instruments WHERE symbol='CI-TEST'),
   (SELECT id FROM public.data_providers WHERE code='CI-A'),
   'M5','2026-12-20 10:00:00+00',100,106,97,104,TRUE)
ON CONFLICT (instrument_id,provider_id,timeframe,candle_time)
DO UPDATE SET high=EXCLUDED.high, close=EXCLUDED.close, is_closed=EXCLUDED.is_closed
WHERE market_candles.is_closed=FALSE AND EXCLUDED.is_closed=TRUE;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM market_data.market_candles
    WHERE timeframe='M5'
      AND candle_time='2026-12-20 10:00:00+00'
      AND is_closed=TRUE AND close=104
  ) THEN
    RAISE EXCEPTION 'Provisional candle did not finalize';
  END IF;
END $$;

-- Bad OHLC relationship must be rejected.
DO $$
DECLARE rejected BOOLEAN := FALSE;
BEGIN
  BEGIN
    INSERT INTO market_data.market_candles
      (instrument_id,provider_id,timeframe,candle_time,open,high,low,close)
    VALUES
      ((SELECT id FROM public.instruments WHERE symbol='CI-TEST'),
       (SELECT id FROM public.data_providers WHERE code='CI-A'),
       'M5','2026-12-21 10:00:00+00',100,90,80,98);
  EXCEPTION WHEN check_violation THEN rejected := TRUE;
  END;
  IF NOT rejected THEN RAISE EXCEPTION 'Invalid OHLC accepted'; END IF;
END $$;

-- Negative volume must be rejected.
DO $$
DECLARE rejected BOOLEAN := FALSE;
BEGIN
  BEGIN
    INSERT INTO market_data.market_candles
      (instrument_id,provider_id,timeframe,candle_time,open,high,low,close,volume)
    VALUES
      ((SELECT id FROM public.instruments WHERE symbol='CI-TEST'),
       (SELECT id FROM public.data_providers WHERE code='CI-A'),
       'M5','2026-12-22 10:00:00+00',100,102,98,101,-1);
  EXCEPTION WHEN check_violation THEN rejected := TRUE;
  END;
  IF NOT rejected THEN RAISE EXCEPTION 'Negative volume accepted'; END IF;
END $$;

-- Deliberately no DEFAULT partition: an unprovisioned February 2027 write
-- must fail and never disappear into an unbounded unreviewed partition.
DO $$
DECLARE rejected BOOLEAN := FALSE;
BEGIN
  BEGIN
    INSERT INTO market_data.market_candles
      (instrument_id,provider_id,timeframe,candle_time,open,high,low,close)
    VALUES
      ((SELECT id FROM public.instruments WHERE symbol='CI-TEST'),
       (SELECT id FROM public.data_providers WHERE code='CI-A'),
       'M5','2027-02-01 00:00:00+00',100,102,98,101);
  EXCEPTION WHEN check_violation THEN rejected := TRUE;
  END;
  IF NOT rejected THEN RAISE EXCEPTION 'Out-of-range candle accepted'; END IF;
END $$;

DO $$
BEGIN
  IF (SELECT COUNT(*) FROM market_data.market_candles) <> 524 THEN
    -- 520 initial + 2 boundary + 1 other provider + 1 finalized
    RAISE EXCEPTION 'Expected 524 valid fixture rows after tests, found %',
      (SELECT COUNT(*) FROM market_data.market_candles);
  END IF;
  RAISE NOTICE 'Phase 2C candle tests PASS: 500-bar query, boundaries, replay, OHLC, private roles';
END $$;
