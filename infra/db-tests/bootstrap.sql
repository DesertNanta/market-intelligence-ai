-- EPHEMERAL CI FIXTURE ONLY: standalone PostgreSQL 17.
-- Not a Supabase migration; never execute against the hosted project.
-- Supabase itself supplies anon/authenticated roles, auth.users and auth.uid().

CREATE ROLE anon NOLOGIN;
CREATE ROLE authenticated NOLOGIN;

CREATE SCHEMA auth;
CREATE TABLE auth.users (
  id UUID PRIMARY KEY,
  email TEXT UNIQUE
);

CREATE FUNCTION auth.uid() RETURNS UUID
  LANGUAGE SQL STABLE
  AS $$
    SELECT NULLIF(current_setting('request.jwt.claim.sub', true), '')::UUID
  $$;

GRANT USAGE ON SCHEMA auth TO anon, authenticated;
GRANT EXECUTE ON FUNCTION auth.uid() TO anon, authenticated;
GRANT USAGE ON SCHEMA public TO anon, authenticated;
