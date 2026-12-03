# Market Intelligence AI — Phase 2C.7 Secure Connection Architecture (OFFLINE ONLY)

**Date:** 2026-12-03  
**Scope:** Design and test role isolation, TLS certificate/hostname verification, short-lived credentials and sanitized access audit in an **ephemeral PostgreSQL 17 container**.  
**Status:** Offline prototype only. No permission to connect to the live Supabase instance.

## 1. Authorization boundary

The user authorized only Phase 2C.7 **offline design and testing**. This work does not create or change any hosted Supabase users, schemas, tables, grants, policies, migration history, server settings, SSL certificates, or credentials.

The following remain OFF and OUT OF SCOPE: background scheduler, notification dispatch, live BEI/XAUUSD ingestion, historical backfill, trade signals, production collector connection, and Phase 2D.

## 2. Security model

| Layer | Offline implementation | Production requirement — NOT implemented |
|---|---|---|
| Database identity | Fixed `localhost`, `127.0.0.1`, `market_ai_collector_ci`, `market_monitor_ro` | Approved canonical Supabase hostname plus authenticated project/server identity; no user-supplied DSN |
| Transport | `PGSSLMODE=verify-full` with a **new throwaway CA and server certificate** (SAN `DNS:localhost`) created solely inside GitHub CI | TLS with full chain and hostname validation using verified Supabase-supported connection option; certificate rotation and CA distribution |
| Least-privilege role | `NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS`; USAGE on internal schema only, NO app data SELECT/INSERT/UPDATE/DELETE, no admin-procedure EXECUTE | Separate production monitoring principal requiring only catalog visibility; approved and independently audited `GRANT`/role script |
| Read-only enforcement | Role default read-only; libpq `PGOPTIONS` sets read-only; reviewed preflight executes `BEGIN READ ONLY`; role grants independently deny DML | End-to-end verified, account-specific limits and query allowlist with auditable access |
| Credentials | Random throwaway role password per CI run, masked by GitHub; ephemeral CA private key never committed; only public CA path given to client | Secrets manager, short TTL/rotation, privileged provisioning, incident revocation, zero `NEXT_PUBLIC_*` |
| Process isolation | Hard-coded loopback `PGHOSTADDR`, fixed DB/role, psql `-X -w`, bounded timeouts; inherited PG/DSN/Supabase environment filtered | Restricted outbound network/IP allowlists, TLS session metadata, monitored identity/egress |
| Report integrity | Same-session `pg_stat_ssl`, `current_user`, `current_database`, and server clock evidence with Phase 2C.3 read-only query | Trusted project proof beyond PostgreSQL self-report, signing/attestation from a controlled source, replay prevention |
| Access audit | One sanitized JSON event with fixed reason code and outcome; no raw SQL, error stderr, passwords, CA keys or DSN | Access logs with protected retention, tamper resistance, alert escalation and audited access review |

**Security note:** `PGSSLMODE=require` encrypts traffic but does **not** guarantee that the server hostname matches its certificate. `verify-full` verifies the certificate chain and the expected server name. The test deliberately uses a private throwaway CA, not a trusted production CA.

## 3. Code and infrastructure

- `apps/api/app/monitoring/tls_collector_rehearsal.py` implements a separate *loopback-only* test collector with fixed host and DB. The original Phase 2C.6 prototype remains unchanged.
- `apps/api/tests/test_tls_collector_rehearsal.py` tests fail-closed behavior, TLS version/session proof, test identity, environment sanitization, timeouts, invalid CA/configuration and audit redaction.
- `.github/workflows/phase2c7-tls-offline-tests.yml` instantiates PostgreSQL 17, recreates **previously approved migrations in that temporary database only**, provisions the disposable monitor role using the existing **CI-only fixture**, generates a CA and a localhost server certificate at runtime, reloads SSL settings on the **disposable** server, tests positive/negative TLS cases and permission denial.
- `infra/db-tests/phase2c6_readonly_role.sql`: still test fixture only, never an authorized production migration.
- `infra/db-tests/phase2c_partition_preflight.sql`: same existing reviewed read-only coverage query; unchanged.

### Current offline data flow

```text
GitHub Actions runner, manual / push / PR only
   |
   +--> Temporary PostgreSQL 17 container on 127.0.0.1
   |      TLS leaf certificate signed by throwaway CA (SAN localhost)
   |      market_monitor_ro (catalog-only test role, random password)
   |
   +--> tls_collector_rehearsal.py
          - hard-coded PGHOST=localhost and PGHOSTADDR=127.0.0.1
          - libpq sslmode=verify-full with temporary public CA
          - same session verifies TLS via pg_stat_ssl
          - checks PostgreSQL 17 read-only user/role and UTC clock
          - invokes original Phase 2C.3 BEGIN READ ONLY preflight
          - classifies HEALTHY/WARNING/CRITICAL/UNKNOWN
          - emits sanitized preview + audit event
          - NO notifications or external sends
```

No remote database host, service-role key or Supabase project access is configurable in this implementation. A failure returns `UNKNOWN` and a reason code; it does not log raw stderr or the credential string.

## 4. Test acceptance contract

1. A random CA and signed localhost leaf cert are generated per test run, **never committed**; PostgreSQL TLS enabled in ephemeral container only.
2. `verify-full` succeeds with correct CA/hostname; mismatched hostname and unrelated CA each fail authentication.
3. A real, restricted-role TLS connection reports an encrypted `TLSv1.2` or `TLSv1.3` session and read-only PostgreSQL identity.
4. The collector reads all four required month partitions, returns a safe HEALTHY preview, never delivers notifications and labels source as a disposable TLS test (not Supabase).
5. The role is blocked from reading `market_data.market_candles` or inserting into public tables even when a session attempts to disable the read-only default.
6. Invalid input, missing credentials/CA, timeout, incorrect certificate, tampered or unrecognized metadata always fail closed to UNKNOWN.
7. Audit output contains only allowlisted event/outcome/reason; no raw query output, hostname/DSN, password, private key or user information.
8. Repo CI remains green. No migration/changes on hosted Supabase. No scheduled workflows or notification delivery.

## 5. Key caveats and future QC

- **This is not a production SSL integration.** Using `PGSSLROOTCERT` against a throwaway CA in CI does not confirm how a future Supabase direct/pooler connection will present its certificate. Explicitly verify supported hostname, certificate chain, TLS policy and failover/routing with official Supabase guidance before deployment.
- **Direct vs pooler TLS:** Supabase documents TLS and certificate options for each connection type. In particular, `pg_stat_ssl` from a pooled backend can reflect the pooler-to-Postgres leg rather than the client-to-pooler leg. Do not treat `pg_stat_ssl = false` alone as proof that a verified client-to-pooler TLS connection failed; validate each hop against the actual chosen topology under a new QC. https://supabase.com/kb/troubleshooting/pg_stat_ssl-shows-ssl-false-when-connecting-via-the-connection-pooler-59edc3
- Trusting PostgreSQL's self-reported `pg_stat_ssl` and role metadata is not an independent cryptographic proof of a production project. TLS verify-full improves endpoint authentication relative to Phase 2C.6 in a confined lab, but production trust chain and custody remain unresolved.
- The test does not persist audit logs or access histories. The JSON event is an ephemeral **preview**; durable, tamper-evident access logging requires a separately approved design.
- Role grants alone do not prevent catalog enumeration; that is acceptable for this restricted **partition-structure** use case, not a mandate to expose app or user data.
- Manual passphrases and CA keys are temporary in GitHub Actions; a secure backend secrets manager and rotation mechanism are not deployed. Do not reuse GitHub fixtures as production credentials.
- No production collector deployment, migration, Supabase access, scheduler, notifier, ingestion, backfill, signal engine, or Phase 2D may follow without a separate QC.

References:
- https://www.postgresql.org/docs/17/libpq-ssl.html
- https://www.postgresql.org/docs/17/sql-set-transaction.html
- https://supabase.com/docs/guides/database/connecting-to-postgres
