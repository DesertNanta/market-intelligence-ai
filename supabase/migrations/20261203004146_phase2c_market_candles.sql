-- Market Intelligence AI Phase 2C: OHLCV storage foundation (DRAFT).
-- Generated filename by Supabase CLI on 2026-12-03.
-- For independent PostgreSQL 17 container tests ONLY until a new explicit deployment QC.
-- No market provider integrations, seed prices, compression, or retention jobs.

BEGIN;

-- Keep provider market data out of exposed public Data API.
-- FastAPI may read it later through an explicitly reviewed trusted server connection.
CREATE SCHEMA market_data;
REVOKE ALL ON SCHEMA market_data FROM PUBLIC, anon, authenticated;

-- candle_time identifies the *start* of the provider's candle interval as a UTC
-- instant. Daily/weekly/monthly buckets remain aligned to the exchange/provider
-- calendar; they are not always fixed-second intervals.
CREATE TABLE market_data.market_candles (
  instrument_id BIGINT NOT NULL REFERENCES public.instruments(id),
  provider_id BIGINT NOT NULL REFERENCES public.data_providers(id),
  timeframe VARCHAR(12) NOT NULL REFERENCES public.timeframes(code),
  candle_time TIMESTAMPTZ NOT NULL,

  open NUMERIC(24,10) NOT NULL CHECK (open > 0),
  high NUMERIC(24,10) NOT NULL CHECK (high > 0),
  low NUMERIC(24,10) NOT NULL CHECK (low > 0),
  close NUMERIC(24,10) NOT NULL CHECK (close > 0),
  volume NUMERIC(28,8) CHECK (volume IS NULL OR volume >= 0),
  tick_volume BIGINT CHECK (tick_volume IS NULL OR tick_volume >= 0),
  spread NUMERIC(20,10) CHECK (spread IS NULL OR spread >= 0),

  is_closed BOOLEAN NOT NULL DEFAULT TRUE,
  is_valid BOOLEAN NOT NULL DEFAULT TRUE,
  source_updated_at TIMESTAMPTZ,
  received_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  source_reference TEXT,

  CONSTRAINT market_candles_pkey
    PRIMARY KEY (instrument_id, provider_id, timeframe, candle_time),
  CONSTRAINT market_candles_ohlc_check
    CHECK (high >= low AND high >= open AND high >= close
       AND low <= open AND low <= close)
) PARTITION BY RANGE (candle_time);

-- A provider-independent instrument/timeframe scan can use the same time index.
-- The parent primary key already supports provider-scoped access.
CREATE INDEX idx_market_candles_instrument_tf_time
  ON market_data.market_candles (instrument_id, timeframe, candle_time DESC);

-- Initial partitions are deliberately bounded: November 2026–January 2027.
-- Backfill dates and ongoing monthly partitions must be explicitly provisioned
-- and verified BEFORE any provider data ingestion is enabled.
-- No DEFAULT partition: out-of-coverage writes fail visibly.
CREATE TABLE market_data.market_candles_2026_11
  PARTITION OF market_data.market_candles
  FOR VALUES FROM ('2026-11-01 00:00:00+00') TO ('2026-12-01 00:00:00+00');

CREATE TABLE market_data.market_candles_2026_12
  PARTITION OF market_data.market_candles
  FOR VALUES FROM ('2026-12-01 00:00:00+00') TO ('2027-01-01 00:00:00+00');

CREATE TABLE market_data.market_candles_2027_01
  PARTITION OF market_data.market_candles
  FOR VALUES FROM ('2027-01-01 00:00:00+00') TO ('2027-02-01 00:00:00+00');

-- Enable defense-in-depth RLS on parent AND physical partitions. A direct
-- query against a partition must never be a client-facing bypass.
ALTER TABLE market_data.market_candles ENABLE ROW LEVEL SECURITY;
ALTER TABLE market_data.market_candles_2026_11 ENABLE ROW LEVEL SECURITY;
ALTER TABLE market_data.market_candles_2026_12 ENABLE ROW LEVEL SECURITY;
ALTER TABLE market_data.market_candles_2027_01 ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE
  market_data.market_candles,
  market_data.market_candles_2026_11,
  market_data.market_candles_2026_12,
  market_data.market_candles_2027_01
FROM PUBLIC, anon, authenticated;

-- No anon/authenticated policy or grant. Trusted backend authorization and
-- the data-read API contract require a separate review/approval.

COMMIT;
