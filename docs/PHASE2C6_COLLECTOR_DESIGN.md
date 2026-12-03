# Phase 2C.6 — Trusted Read-Only Collector: Isolated Prototype Design

**Project:** Market Intelligence AI  
**Scope:** PostgreSQL 17 disposable CI test + least-privilege authentication + fixed Phase 2C.3 read-only catalog SQL.  
**Approval:** Phase 2C.6 **development and testing only**. Production Supabase access, migrations, schedulers, notifications, BEI/XAUUSD ingestion/backfill, signals, Phase 2D are **NOT AUTHORIZED**.

## System boundary and actual trust claim

```text
GitHub Actions one-time job (push / PR / manual trigger ONLY)
  -> PostgreSQL 17 service container on 127.0.0.1:5432
     - disposable DB: market_ai_collector_ci
     - disposable login: market_monitor_ro
     - random secret generated within CI, discarded on completion
     - default_transaction_read_only=on
     - NO app-table SELECT or writing privileges
     - schema market_data USAGE ONLY for name resolution
  -> Python apps/api/app/monitoring/trusted_collector.py
     - fixed server address and fixed database/role names
     - psql -X -w, ON_ERROR_STOP, no shell interpolation
     - fixed reviewed infra/db-tests/phase2c_partition_preflight.sql
     - in-session PostgreSQL identity + server UTC clock probe
     - Phase 2C.4 strict preflight parser and severity classification
  -> sanitized local JSON, NOT emailed/posted/stored
```

**What the prototype proves:** an actually authenticated temporary, restricted Postgres account can collect partition metadata using the existing read-only SQL, without permission to read private candle data or write app tables. Identity and privilege mode are checked against values reported from the PostgreSQL session.

**What it does not prove:** that an attacker could not spoof a database on the loopback address, that an HMAC proves Supabase origin, or that the live Supabase project is reachable/healthy. This prototype has **no TLS** because it connects only to the isolated local CI container and has no production connection option; TLS server identity, trusted connection, certificate verification, secret manager, audit logs and a scoped production DB principal require future QC.

Do not treat `SOURCE_CLASS=EPHEMERAL_LOOPBACK_POSTGRES_TEST` or `postgres_identity_checked=true` as `source_verified` for Supabase itself.

## Security controls in source

- Hard-coded `127.0.0.1`, database `market_ai_collector_ci`, role `market_monitor_ro`, PostgreSQL major `17`. No configurable remote host/DSN, no Supabase URL/ref/secret or network endpoint. A CLI option can change **only the numeric local port**, for disposable tests.
- Role: `NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS NOINHERIT`. May CONNECT to ephemeral test database, and has **USAGE** on private `market_data` schema only to resolve table and routine names. NO SELECT / INSERT / UPDATE / DELETE grants on app tables, no ability to EXECUTE maintenance routine.
- Default transaction mode read-only, reinforced via libpq `PGOPTIONS`; the existing Phase 2C.3 SQL is itself `BEGIN READ ONLY`. PostgreSQL 17 disallows writes in a read-only transaction; **DB grants are the primary access boundary**, not client session settings alone.
- Passphrase generated randomly for the role in GitHub Actions and transmitted only in the CI runner process environment; not committed or printed to the log. Admin credential is a hardcoded **disposable CI fixture**, never used outside GitHub's temporary PostgreSQL service.
- Python subprocess invocation uses an argument vector (not `shell=True`), `-X` to skip psqlrc, `-w` to avoid interactive prompts, forced loopback PGHOSTADDR, fixed DB name, fixed role, fixed SQL file path, conservative timeouts. It whitelists subprocess environment keys and does not forward inherited `PGHOST`, `PGDATABASE`, `PGUSER`, or Supabase secrets.
- PostgreSQL identity probe in the **same psql connection** checks DB, role, transaction-read-only state, superuser/CREATEDB/CREATEROLE/BYPASSRLS/replication flags and server major 17. If any mismatch, final status `UNKNOWN` and no raw DB output.
- PostgreSQL server UTC timestamp provided in the same session. Phase 2C.4 parser rejects incomplete or contradictory four-month coverage, stale reports or wrong month.
- All outputs retain `supabase_production_connected=false` and `notification_preview.send_enabled=false`. No outbound notifier, scheduler, FastAPI public route, market-data ingestion pipeline, or actual HMAC signing from the older Supabase-labeled Phase 2C.5 module is invoked.

## Code and CI resources

- `apps/api/app/monitoring/trusted_collector.py`: fixed localhost collector prototype with one manual CLI entry point and JSON output.
- `apps/api/tests/test_trusted_collector.py`: isolated Python tests for valid/invalid database identity, wrong roles/superuser/bypass RLS, stale/unsafe/corrupt reports, credential non-leak, timeouts and failure-as-UNKNOWN.
- `infra/db-tests/phase2c6_readonly_role.sql`: creates a throwaway role **in CI only** with an injected random password; **not** a migration and **never deploy** to Supabase.
- `.github/workflows/phase2c6-collector-tests.yml`: disposable PostgreSQL 17 service, staged existing approved SQL migrations in the test container, role password generation, write-denial checks, bad-login rejection, authenticated collector smoke and simulated missing partition check.
- `infra/db-tests/phase2c_partition_preflight.sql`: unchanged Phase 2C.3 SQL; used read-only.

### Future authenticated integration design — not implemented

A production collector would need a different environment-limited implementation with pinned production DNS/identity, TLS `verify-full`, a restricted monitoring database role or a reviewed server-side catalog-query facade, secure credential storage/rotation, signed and durable evidence of query time and DB identity, replay prevention, monitoring schedule/alerts and key separation. These must be individually tested and explicitly approved. Do not repurpose the CI collector by changing its localhost constants or placing Supabase credentials in `P2C6_TEST_PG_PASSWORD`.

## CI acceptance gates

1. Repository lint and unit tests pass.
2. Disposable role authenticates with randomized password; wrong password fails.
3. Role cannot `INSERT` even if session read-only default is intentionally turned off; no test table rows remain.
4. Collector authenticates and identifies database/role, reads reviewed SQL using an actual PostgreSQL session, returns `HEALTHY` with no send.
5. A deliberate **temporary test-container-only** removal of next month's partition returns `CRITICAL`, not false healthy.
6. Any error, unknown identity, timeout, malformed report or unauthorized principal must fail closed with `UNKNOWN` and no raw secrets.
7. Hosted Supabase migration history and data remain unchanged, checked separately with read-only tools.

**QC is limited to the offline/test-only prototype.** Passing does not authorize production integration or Phase 2D.

## Reference

PostgreSQL 17 read-only transaction semantics: https://www.postgresql.org/docs/17/sql-set-transaction.html
