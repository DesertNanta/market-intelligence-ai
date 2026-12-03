# Phase 2C.6 — Trusted Read-Only Collector Isolated PostgreSQL 17 QC Report

**Date:** 2026-12-03  
**Repository:** DesertNanta/market-intelligence-ai  
**Supabase project:** `jsgpyklgsjdejziruszv` (reference for project inventory **only**; collector NEVER connects)  
**Decision:** **PASS FOR ISOLATED COLLECTOR DESIGN/TESTS; PRODUCTION CONNECTION NOT AUTHORIZED.**

## User authorization and strict boundary

The user authorized a design and test of a Trusted Read-Only Collector using disposable PostgreSQL and test credentials only. The user explicitly prohibited:
- connecting the collector to hosted Supabase;
- changing hosted Supabase;
- activating a scheduler, monitoring notifier or automatic email/Telegram;
- BEI/XAUUSD market ingestion, historical backfill or generated trade signals;
- Phase 2D or other scope expansion before further QC.

All database setup and mutation tests below occurred **only** inside an ephemeral GitHub Actions PostgreSQL 17 service container. The Python collector was hard-limited to `127.0.0.1`, database `market_ai_collector_ci`, and role `market_monitor_ro`. Neither a hosted Supabase database connection string nor a real Supabase service key was used.

## Deliverables

1. `apps/api/app/monitoring/trusted_collector.py`: manual-only, fixed-localhost PostgreSQL collector using Python standard library, a controlled `psql` subprocess, PostgreSQL identity/privilege probe and the **unchanged, already-reviewed** Phase 2C.3 read-only partition SQL. Emits sanitized JSON status and `send_enabled=false`.
2. `apps/api/tests/test_trusted_collector.py`: 36 Python cases covering correct/wrong role and DB, privilege escalation flags, invalid versions, missing/malformed/stale report, port guards, credential isolation, timeout, simulated critical/warning conditions, no-send and no raw secret disclosure.
3. `infra/db-tests/phase2c6_readonly_role.sql`: **CI-only fixture**, creates a disposable login using a randomized injected password. This is **not a Supabase migration**.
4. `.github/workflows/phase2c6-collector-tests.yml`: disposable PostgreSQL 17 workflow, role authentication, denied DML, rejection of bad credentials, actual restricted-role read-only report and a deliberately damaged partition **inside the disposable test container only**.
5. `docs/PHASE2C6_COLLECTOR_DESIGN.md`: threat model, exact trust boundary and future production-collector requirements.

## Implemented security controls

| Control | Verified behavior |
|---|---|
| Fixed test target | `127.0.0.1`, `market_ai_collector_ci`, `market_monitor_ro`, PostgreSQL major version 17 |
| Role privileges | `NOSUPERUSER`, `NOCREATEDB`, `NOCREATEROLE`, `NOINHERIT`, `NOREPLICATION`, `NOBYPASSRLS` |
| SQL privilege boundary | Role has **USAGE** on private `market_data` schema for resolving object names, but no SELECT/INSERT/UPDATE/DELETE on app tables or EXECUTE on partition maintenance procedure |
| Transaction defaults | Role `default_transaction_read_only=on`; client repeats via PGOPTIONS; reviewed preflight SQL begins `BEGIN READ ONLY` |
| Credentials | Role password generated for CI only, never written in Git; wrong password rejected |
| Subprocess | `psql -X -w`, fixed reviewed SQL file, no shell string interpolation, local PGHOSTADDR and strict allowed env keys, connect/statement timeout |
| Identity | Same PostgreSQL session reports DB name, role, read-only state, superuser/creation/bypass/replication flags and server major |
| Result handling | Unexpected output, unrecognized identity or stale data fails closed `UNKNOWN`; no raw SQL error, secret or private candle data in final output |
| Messaging | `PREVIEW_ONLY`, `send_enabled=false`, `recipient=NOT_CONFIGURED`; no send transport |
| Production labeling | Output always includes `source_class=EPHEMERAL_LOOPBACK_POSTGRES_TEST` and `supabase_production_connected=false` |

**Important security nuance:** PostgreSQL `USAGE` on the `market_data` schema allows name resolution; it is not SELECT on tables. The first CI run failed because this USAGE permission was missing; the test fixture was corrected to grant USAGE **only**, and then role write-denial and data-read boundaries were retested successfully. An earlier unit test also exposed Python's `bool` subclass-of-`int` behavior; port validation was hardened.

PostgreSQL `READ ONLY` does not substitute for the database grant boundary. The disposable test deliberately disabled a session's read-only default then attempted an INSERT; PostgreSQL rejected it for lack of table/schema privileges.

## GitHub Actions evidence

**[Dedicated Phase 2C.6 isolated collector test — SUCCESS](https://github.com/DesertNanta/market-intelligence-ai/actions/runs/47011482104).**

Final green run verified:
- Ruff and **36 dedicated collector unit tests PASS**.
- An actual restricted role login succeeds; deliberately incorrect password fails.
- A write attempt fails even after trying to turn off the session's read-only default; no test table data inserted.
- Actual live read against the **disposable** PostgreSQL 17 catalog returns `HEALTHY` and `postgres_identity_checked=true`.
- **CI-only** DROP of next month's partition causes the actual collector to return `CRITICAL` with a nonzero exit code.
- Neither result sends a message or connects to Supabase.

**[Main repository CI for the corrected role fixture — SUCCESS](https://github.com/DesertNanta/market-intelligence-ai/actions/runs/47011482143)**:
- API: **150 passed, 1 warning**, Ruff PASS.
- Frontend: lint, typecheck and build PASS.

An earlier dedicated run failed when the role was denied schema name resolution. This is recorded as an engineering finding, not concealed or counted as PASS. The corrected final run is the linked green evidence.

## Isolated vs production trust boundary

The collector is an **actual authenticated database reader in a temporary PostgreSQL 17 container**, not a pure mocked JSON report. Its credentials, DB identity and privileges are checked at runtime.

However:
- It is **not** a live Supabase collector and has no production database credentials or network configuration.
- The test connection uses no TLS, because it is loopback-only. This is **never a supported production connection mode**.
- PostgreSQL self-reported session identity verifies the principal inside the test DB, **not cryptographic proof of a trusted remote server**.
- It does **not** sign the report using Phase 2C.5's Supabase-labeled HMAC signing key. Test results must never be represented as an attested report from the hosted Supabase project.
- No cron or recurring health monitoring, alert delivery, persistent incident ledger, durable replay protection, delivery acknowledgement, secret management or production readiness SLO is implemented.

## Hosted Supabase no-mutation verification (project management inventory only)

After the CI tests, **no application collector** was connected to Supabase. Read-only project management metadata remained:
- Project status `ACTIVE_HEALTHY`, PostgreSQL 17.12, region `ap-southeast-1`.
- Migration history unchanged at exactly the four approved migrations:
  - `20261203003730` — `phase2b_market_master`
  - `20261203003740` — `phase2b_user_workspace`
  - `20261203004513` — `phase2c_market_candles`
  - `20261203005659` — `phase2c_candle_partition_lifecycle`

No hosted SQL was executed in this phase. Prior hosted six-partition/zero-candle inventory was not altered by the test collector; **this Phase 2C.6 audit does not claim a fresh hosted candle count query**.

## Open risks before any live connection

1. Review a dedicated *production* monitoring identity and its exact catalog grants. CI's fixed role/schema fixture is not a production migration.
2. Design TLS full-certificate verification, restricted network egress, connection pooling/timeouts, audit logging, secret manager and key rotation.
3. Bind captured reports to verified database project identity and trusted database timestamps. Reconcile test-source vs production-source attestation labels; never sign a lab result as if from live Supabase.
4. Require separate QC for any production DB access, even read-only.
5. Require distinct opt-in QC for scheduling, notification delivery, database schema changes, provider ingestion or backfill.
6. Carry forward Phase 2B–2C concerns: leaked-password protection, index advisor findings and full live authenticated workspace API tests. None was modified here.

## QC decision

**Phase 2C.6 — isolated prototype and permission tests: PASS WITH DOCUMENTED LIMITATIONS.**

**Not approved/NOT started:** actual hosted Supabase connection, new migrations, scheduler, alert dispatch, BEI/XAUUSD ingestion, historical backfill, trading signals, Phase 2D. Stop here until user authorizes the next precisely scoped QC stage.

Reference: https://www.postgresql.org/docs/17/sql-set-transaction.html
