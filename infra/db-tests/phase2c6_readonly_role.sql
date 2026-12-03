-- PHASE 2C.6: FIXTURE FOR DISPOSABLE POSTGRESQL 17 CI ONLY.
-- This file is NOT a Supabase migration. NEVER run it on hosted Supabase.
-- A random test role password is injected using psql -v monitor_password=...
-- No username, key or password from the actual Supabase project is used.

CREATE ROLE market_monitor_ro
  LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION
  NOBYPASSRLS NOINHERIT
  PASSWORD :'monitor_password';

ALTER ROLE market_monitor_ro SET default_transaction_read_only = on;

-- Restrict entry to an explicit ephemeral CI database only.
REVOKE CONNECT, TEMPORARY, CREATE ON DATABASE market_ai_collector_ci FROM PUBLIC;
GRANT CONNECT ON DATABASE market_ai_collector_ci TO market_monitor_ro;

-- Avoid inherited public-schema access. Catalogue introspection is available
-- through PostgreSQL's pg_catalog without any market_data SELECT grant.
REVOKE ALL ON SCHEMA public FROM PUBLIC;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_roles
    WHERE rolname='market_monitor_ro' AND (
      NOT rolcanlogin OR rolsuper OR rolcreatedb OR rolcreaterole
      OR rolreplication OR rolbypassrls OR rolinherit
    )
  ) THEN
    RAISE EXCEPTION 'Collector test role has excessive privileges';
  END IF;
  IF has_schema_privilege('market_monitor_ro', 'market_data', 'USAGE')
     OR has_table_privilege('market_monitor_ro', 'market_data.market_candles', 'SELECT')
     OR has_table_privilege('market_monitor_ro', 'market_data.market_candles', 'INSERT')
     OR has_table_privilege('market_monitor_ro', 'public.exchanges', 'INSERT')
  THEN
    RAISE EXCEPTION 'Collector gained forbidden application privileges';
  END IF;
END $$;
