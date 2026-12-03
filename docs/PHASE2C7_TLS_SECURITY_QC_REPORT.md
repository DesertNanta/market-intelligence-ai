# Phase 2C.7 — Secure Connection / TLS / Least-Privilege / Audit Offline QC

**Audit date:** 2026-12-03  
**Repository:** DesertNanta/market-intelligence-ai  
**Project reference (inventory only):** Supabase `jsgpyklgsjdejziruszv` / `ap-southeast-1`  
**QC decision:** **PASS — OFFLINE DESIGN & ISOLATED POSTGRESQL 17 TLS SECURITY TESTS**. No permission to connect to hosted Supabase or activate monitoring automation.

## User authorization and limits

The user expressly approved designing and testing production connection controls **offline**, covering read-only DB role, TLS, credential management and access audit. All tests use temporary PostgreSQL 17 and synthetic test credentials. User explicitly prohibited any live Supabase collector connection or migration, automatic scheduler/notification, BEI/XAUUSD ingestion or backfill, trading signals, and Phase 2D without a separate QC.

Those boundaries were followed. No application collector connection to Supabase was attempted.

## Implemented code, CI and design

- `apps/api/app/monitoring/tls_collector_rehearsal.py`: a **new independent loopback-only** collector prototype. Uses the fixed name `localhost` + `127.0.0.1`, fixed test DB `market_ai_collector_ci`, fixed restricted role `market_monitor_ro`, and `PGSSLMODE=verify-full` with `PGSSLROOTCERT` from a throwaway local file. Executes only the previously reviewed read-only partition report in the same PostgreSQL session as identity and TLS checks.
- `apps/api/tests/test_tls_collector_rehearsal.py`: 25 tests, including malformed/unhashable TLS protocol claims, wrong role/SSL protocol, timestamp freshness, missing trusted CA, sanitized environment, no secrets in audit and generic error results.
- `.github/workflows/phase2c7-tls-offline-tests.yml`: test-only ephemeral PostgreSQL 17 service, role creation, random password/CA/cert generation, TLS activation inside disposable container, certificate mismatch tests, DB least-privilege tests and collector integration.
- `docs/PHASE2C7_SECURE_CONNECTION_DESIGN.md`: production-intent security controls, threat model, test/prod separation and outstanding requirements.
- Prior approved SQL baseline and the **CI-only** `infra/db-tests/phase2c6_readonly_role.sql` are reused inside the temporary database only. **No new Supabase migration exists**.

### Security properties and limitations

| Property | Offline verified |
|---|---|
| Transport encryption and server name | Correct test CA + localhost SAN certificate succeeds with libpq `verify-full` |
| Wrong CA | Connection fails; collector returns `UNKNOWN` |
| Mismatched host | Connection fails even when reaching the same loopback IP |
| Protocol assertion | Same PostgreSQL session reports encrypted TLS v1.2 or 1.3; malformed TLS metadata rejected |
| Database principal | Non-superuser, non-createdb/createrole, non-inherit, non-bypassrls and no replication; identity probe validates same session |
| SQL privileges | Test role may resolve names via schema USAGE but cannot SELECT candles or INSERT public market tables |
| Read-only enforcement | Role default + client option read-only, original `BEGIN READ ONLY` SQL; independent GRANT boundary tested |
| Credential lifecycle in CI | Ephemeral random password and CA private key generated per job, not stored in GitHub source |
| Environment and command | No remote DB option; `PGHOSTADDR=127.0.0.1`; inherited Supabase, `PGSERVICE`, `PGSSLMODE` overrides discarded; no shell interpolation |
| Error handling | Failure returns controlled `UNKNOWN` reasons, never raw stderr or saved report contents |
| Access audit preview | JSON `event/outcome/reason_code/database_class`; no raw SQL, DSN, credential, CA private key or market data |
| Notifications | `PREVIEW_ONLY`, `send_enabled=false` always |
| Hosted Supabase | Never connected by collector; output says `supabase_production_connected=false` |

**Audit caveat:** The JSON audit event is a structured *ephemeral preview* returned by the collector. No durable central audit log, immutable retention, secret manager, rotation, network egress control, monitoring schedule or message delivery was implemented. The label `tls_verified` refers only to the current disposable test session; it is **not Supabase production TLS verification**.

## Test evidence

**Dedicated Phase 2C.7 final workflow — SUCCESS:**  
https://github.com/DesertNanta/market-intelligence-ai/actions/runs/47012406118

- **25 dedicated Python security tests passed**; Ruff static analysis passed.
- A real PostgreSQL 17 server configured with a **new throwaway CA/server certificate**, and a restricted login authenticated with `PGSSLMODE=verify-full`.
- Correct certificate/hostname accepted. Wrong CA and wrong hostname rejected.
- Querying private `market_data.market_candles` and inserting into public market tables both denied as the restricted test account.
- Same-session SSL/role check and four-month structure report returned `HEALTHY` against the temporary database; JSON `audit` contained only controlled metadata.
- Replacing the CA with the wrong one caused collector status `UNKNOWN`, failed-closed audit outcome and no notification.
- No scheduled triggers or outbound notification steps used.

**Main repository CI after source/design updates — SUCCESS:**  
https://github.com/DesertNanta/market-intelligence-ai/actions/runs/47012427046

- **175 backend tests passed, 1 warning**; Ruff lint PASS.
- Frontend lint, typecheck and build PASS.
- Initial isolated suite had 24 passing tests; after a security hardening change to reject list-valued/unhashable TLS metadata, final suite had **25 passed** and a fresh green CI run.

## Read-only hosted project metadata verification

Management metadata (NOT application collector connection) confirmed:
- Supabase project `market-intelligence-ai` remains `ACTIVE_HEALTHY`, PostgreSQL 17.12.
- Exactly four previously approved migration records remain, unchanged:
  - `20261203003730`: `phase2b_market_master`
  - `20261203003740`: `phase2b_user_workspace`
  - `20261203004513`: `phase2c_market_candles`
  - `20261203005659`: `phase2c_candle_partition_lifecycle`.

No hosted SQL operations, role creation, certificate changes, scheduled jobs, schema deployment or ingestion were carried out in Phase 2C.7. No fresh hosted candle count query was performed; the prior zero-candle baseline is not presented as a fresh measurement.

## Security model still requiring future authorization

1. Determine actual supported Supabase **direct versus pooled PostgreSQL** access and its verified certificate/hostname behavior. Do not infer production topology from localhost. Supabase documents client `verify-full` and CA configuration; `pg_stat_ssl` at the database backend may observe the *pooler-to-Postgres* connection rather than the client-to-pooler connection. Validate the chosen hop and project identity independently.
2. Approve a narrowly scoped production monitoring role/credential creation and grants through a separate reviewed SQL migration, plus immediate privilege inspection. This stage created **no production role**.
3. Design a secure secret manager, rotation/revocation and key access controls; never commit DB passwords or service-role keys, or place them into `NEXT_PUBLIC_*` variables or public GitHub CI.
4. Approve TLS hostname/certificate trust distribution, certificate rotation, network egress restrictions, timeout/failover behavior and server identity attestation in a production-like staging environment before any hosted DB access.
5. Add protected, durable and tamper-evident audit storage and minimum necessary retention. The existing preview JSON is **not** a compliance audit trail.
6. Create replay-safe and authorized source attestations only once the trusted real collector is approved. Phase 2C.5's manual HMAC proves possession of a signing key, not the authenticity of a database query.
7. Carry forward existing Supabase security advisor (Leaked Password Protection) and FK index findings; no changes to either were authorized.
8. Require separate QC for any production connection, scheduler, email/Telegram sending, ingestion/backfill, market signals, or Phase 2D.

## QC Gate and stop condition

**Phase 2C.7 design, ephemeral TLS test, restricted role and test-only credential handling, sanitized audit preview: PASS WITH DOCUMENTED LIMITATIONS.**

**Not approved/not started:** hosted Supabase collector connection, live DB migrations/grants, TLS config changes on Supabase, scheduler, auto-notifications, BEI/XAUUSD ingestion, historical backfill, trading signals, or Phase 2D.

Next possible work **only after user approval**: production-like non-hosted staging threat model and credentials/role review, or a carefully scoped, independently reviewed proposal for a Supabase catalog-only monitoring identity. No direct hosted connection is implied.

## Current references

- PostgreSQL 17 TLS hostname and chain verification: https://www.postgresql.org/docs/17/libpq-ssl.html
- Supabase connecting to Postgres, certificates and drivers: https://supabase.com/docs/guides/database/connecting-to-postgres
- Supabase `pg_stat_ssl` and pooler behavior: https://supabase.com/kb/troubleshooting/pg_stat_ssl-shows-ssl-false-when-connecting-via-the-connection-pooler-59edc3
