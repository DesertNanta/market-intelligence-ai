# Phase 2 — Stage A: Database & Market Data Architecture Audit

**Status:** IMPLEMENTED AS DESIGN / AWAITING QC GATE FOR DDL.  
**Audit date:** 2026-12-03.  
**Scope:** Non-destructive inventory, compatibility assessment, requirements mapping, and migration sequencing. No production schema changes or market-data ingestion in this stage.

## Source-of-truth and scope

- Original Phase 0 blueprint: `market_intelligence_ai_database_v1.sql` (717 lines, 47 tables, four TimescaleDB hypertables), reviewed as design input, **not** approved as an executable Supabase migration.
- Phase 0 QC revision report inventories 36 functional requirements, seven UI views, and 12 non-functional requirements (55 tracked items). The complete original PRD and its traceability matrix are **not currently committed in this repository**; import the approved, sanitized copies before claiming full PRD traceability.
- Phase 1 tested local Next.js, Supabase Auth, FastAPI, basic CORS/health, and GitHub CI. This does **not** establish end-to-end, production-grade data ingestion, market analysis, or deployment readiness.
- Repository baseline: `docs/TECHNICAL_DECISIONS.md`, `docs/SUPABASE_AUDIT.md`, `infra/docker-compose.yml`.

## Live inventory (Supabase project jsgpyklgsjdejziruszv)

- Region: `ap-southeast-1`; PostgreSQL 17.12; project status `ACTIVE_HEALTHY`.
- Application tables in exposed `public` schema: **0**.
- The live extension inventory **does not include** `timescaledb`. `pg_partman` is available (not installed). `pgcrypto` is installed.
- Supabase Auth is used for email/password account identity; its schema already exists, independent of application tables.
- Security Advisor warns `auth_leaked_password_protection` disabled. Track as open risk; do not claim a production security clearance.

Supabase explicitly documents TimescaleDB unavailability on Postgres 17:
https://supabase.com/docs/guides/database/migrating-to-pg-partman

## Recommended architecture (decision candidate ADR-P2-001)

**Use Supabase PostgreSQL 17 as the single application and time-series store initially.**
Convert legacy hypertables to PostgreSQL declarative `PARTITION BY RANGE` tables, with `pg_partman` considered for later partition maintenance after a separate extension/operations review.

Why:
1. Retains existing Supabase project, Postgres 17, Auth, and application infrastructure; minimizes MVP complexity.
2. Four legacy hypertables cannot be created from `create_hypertable(...)` on this project.
3. Native partitioning supports partition pruning and batch retention; however it does **not** automatically replicate TimescaleDB compression, continuous aggregates, or hypertable maintenance.
4. A separate TimescaleDB instance can remain a future option if measured volume/latency/cost demonstrates a need; no premature infrastructure purchase.

References:
- https://supabase.com/docs/guides/database/partitions
- https://www.postgresql.org/docs/17/ddl-partitioning.html
- https://supabase.com/docs/guides/database/extensions/pg_partman

### Four legacy time-series tables — conversion outline

| Table | Range key (UTC TIMESTAMPTZ) | Proposed initial interval* | Required parent PK |
|---|---|---|---|
| `market_candles` | `candle_time` | monthly | `(instrument_id, provider_id, timeframe, candle_time)` |
| `market_ticks` | `tick_time` | daily | `(instrument_id, provider_id, tick_time)` |
| `orderbook_snapshots` | `captured_at` | weekly | `(id, captured_at)` |
| `signal_price_observations` | `observed_at` | monthly | `(signal_id, observed_at)` |

*Intervals are **design hypotheses**, not production-calibrated settings. Validate expected daily volume and retention before DDL. All unique/PK constraints on a partitioned parent must include its partition key. Check application queries for explicit time bounds. Pre-create the needed date partitions and define a monitoring/retention job before writing rows; avoid relying on an unbounded default partition.

## Legacy blueprint remediation before migrations

1. **Authentication:** Replace the old standalone `app_users(id, email, password_hash)` design. Supabase `auth.users` is authoritative for credentials. If profiles are needed, create `public.profiles(id uuid primary key references auth.users(id) on delete cascade, ...)` with no password fields. Do not copy or duplicate password hashes.
2. **Row security:** Every application table created in exposed `public` must enable RLS in the same migration. Use least-privilege grants. For user-owned data (`watchlists`, `watchlist_items`, `app_settings`, `notifications`, etc.), enforce ownership via `(select auth.uid()) = user_id` or membership joins; enforce both UPDATE `USING` and `WITH CHECK`. Do not treat `TO authenticated` alone as ownership checks. Never use user-editable metadata for authorization.
3. **Market data access:** Market/provider tables should initially be *backend-managed* and not directly writable by `anon` or `authenticated`. A future explicit read policy or vetted FastAPI route may provide authorized access; no blanket public read permission.
4. **Column bug:** Legacy `indicator_values.statement_data` was flagged in Phase 0 QC and must be renamed to `indicator_data` in the new baseline, not via a blind ALTER on an empty database.
5. **Instrument uniqueness:** Evaluate handling of instruments with `exchange_id IS NULL`, including XAUUSD; `UNIQUE(symbol, exchange_id)` does not by itself prevent duplicates where exchange_id is null. Define a stable normalized identity strategy.
6. **Partition integrity:** Preserve composite PK and FK direction; confirm unsupported FK patterns and index coverage. For orderbook snapshots, `id` alone is not globally constrained by the partitioned parent PK. Retention rules must account for signal/analysis provenance dependencies.
7. **Versioning:** Keep provider identifiers, source timestamp, ingestion timestamp, data-quality status, provider alias, analysis snapshots and algorithm/strategy/model/prompt versions. Never mix XAUUSD spot with PAXG crypto proxy under one instrument identity.
8. **Market-data validity:** Validate OHLC relationships, prices/spreads/volume, no stale timestamps; distinguish provisional/open candles from closed candles; support provider-specific symbol normalization, provenance, failure states, replay and duplicate upsert policies.
9. **Trading safety:** The deterministic quantitative engine — not the LLM — owns numeric entry/SL/TP. BEI `SELL` means close/reduce an existing long, never open a short.
10. **No unverified prices:** No active provider has passed a documented external runtime/terms/license validation in this Phase 2 audit. Do not fabricate quotes, trading signals, freshness or benchmarks.

## Staged implementation plan and QC boundaries

### Stage 2A — Architecture and data contract review (THIS STAGE)
- Verify target project, extensions, existing schema, auth and security findings.
- Record decision candidate, table conversion mapping, preliminary constraints, migration sequencing and acceptance gates.
- **QC gate A:** Approve target database strategy and review-only migration approach.
- **No DDL, provider credentials, network ingestion or paid services.**

### Stage 2B — Versioned relational baseline (after QC A)
- Create/verify baseline migrations in a disposable/local test database first.
- First batch: `exchanges`, `data_providers`, `instruments`, `provider_instruments`, `instrument_aliases`, `timeframes`; then user profile/workspace tables with ownership RLS.
- Include role-based RLS tests (`anon`, owner user, other user), constraints, failure/rollback strategy and smoke queries.
- Apply *approved* non-destructive migrations to Supabase only after local tests and QC.

### Stage 2C — Time-series data and quality contracts (after QC B)
- Implement `market_candles` via native partitioning; initial instrument/provider/timeframe indexes; prove 500-bar query and upsert key behavior.
- Only expand to `market_ticks`, `orderbook_snapshots`, and `signal_price_observations` after volume and latency testing.
- No Timescale-only compression SQL; partition lifecycle is a separate, tested service responsibility.

### Stage 2D — Provider adapters and sandbox ingestion (after QC C)
- Define adapter interface (`fetch_instruments`, `fetch_candles`, `health_check`, typed errors, timestamp/source/terms fields).
- Test candidate BEI EOD/delayed, XAUUSD MT5 Windows-local, and macro providers **one by one**, respecting licence/limits and never claiming live/verified status before empirical tests.
- Idempotent ingestion; retry/backoff, provider quality gates, and explicit `UNAVAILABLE` state.
- MT5 requires a local Windows terminal and broker credentials kept out of Git; never silently substitute PAXG for XAUUSD.

### Stage 2E — Integration and Phase 2 QC
- Authenticated API data retrieval, error/empty/stale displays; role/tenant isolation.
- PostgreSQL query and storage benchmarks reported as *measured* values (not estimated targets).
- Record dependency and security findings; final QC before advanced analysis/scanner development.

## Acceptance checklist — Stage 2A

- [x] Live Supabase region, version, status and public-table inventory verified.
- [x] Live extension availability verified: no TimescaleDB; `pg_partman` available but not enabled.
- [x] Review of original Phase 0 47-table source and known QC corrections.
- [x] Review of current repo architecture and Phase 1 status.
- [x] Proposed native-partition storage strategy and preliminary PK/partition mapping documented.
- [x] Auth/RLS and data provenance issues identified.
- [ ] Technical approval of ADR-P2-001, Stage 2B migration plan and scope.
- [ ] Complete approved PRD and 55-item traceability matrix imported into repository.
- [ ] Schema migrations created, local-tested, or applied (intentionally OUT OF SCOPE).
- [ ] Provider acquisition, runtime API test, ingestion or quantitative trading functions (intentionally OUT OF SCOPE).

**Stage 2A decision:** TECHNICAL DESIGN READY FOR QC; **NOT** permission to run the legacy 47-table SQL or apply any schema migration.
