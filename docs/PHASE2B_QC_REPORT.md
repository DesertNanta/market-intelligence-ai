# Phase 2B — Migration Preparation & Isolated PostgreSQL 17 QC

Date: **2026-12-03**  
Project: Market Intelligence AI  
State: **DRAFTS TESTED / PRE-DEPLOYMENT QC APPROVAL REQUIRED**  
**No SQL has been applied to the hosted Supabase project.**

## Scope and decisions

Stage 2A architectural QC approved Supabase PostgreSQL 17 with native range partitioning (in a later, separate Stage 2C migration). Stage 2B is intentionally limited to the first relational foundation and authenticated user workspace. The inherited 47-table TimescaleDB blueprint remains a **review input**, not an executable Supabase migration.

CLI generated **two versioned migration files** (not hand-invented timestamps):

1. `supabase/migrations/20261203003730_phase2b_market_master.sql`
   - `exchanges`, `data_providers`, `instruments`, `provider_instruments`, `instrument_aliases`, `timeframes`.
   - Partial unique indexes handle instruments with a NULL exchange (e.g., spot gold XAUUSD); distinguishes calendar-aligned D1/W1/MN1 timeframes from fixed-second M1–H4.
   - RLS on every table. Only `exchanges`, `instruments`, `timeframes` allow authenticated reads. Other reference/market-master tables are backend-restricted. None can be written through anonymous or authenticated roles.
2. `supabase/migrations/20261203003740_phase2b_user_workspace.sql`
   - `profiles`, `watchlists`, `watchlist_items`, `app_settings`.
   - Owner identity is `auth.users(id)` (no `app_users.password_hash` or duplicate password store).
   - Explicit SELECT/INSERT/UPDATE/DELETE grants only to `authenticated`, combined with RLS `USING` and `WITH CHECK` ownership predicates.
   - Item-level ownership follows the containing watchlist to prevent cross-user access or reassignment.

**Not included:** additional 37 legacy tables; candles/ticks/orderbook partition tables; financial/market ingestion; snapshots; AI reviews; signals; notifications; strategy/backtesting; realtime streaming; market prices; Supabase production deployment; pg_partman installation; paid data providers.

## Test harness

- `infra/db-tests/bootstrap.sql`: disposable standalone PostgreSQL auth schema stub + `anon`/`authenticated` roles. This **is not** a Supabase schema change and must never be executed against Supabase.
- `infra/db-tests/phase2b_smoke.sql`: checks:
  - Ten application tables created with RLS enabled.
  - Anonymous/private access denied; market provider catalogs not exposed to users.
  - Safe reference tables are read-only to authenticated users.
  - Nine timeframe seeds and calendar bucketing metadata.
  - Duplicate OTC market symbol rejected.
  - Owner 1 can insert/query own profile, watchlist/items and setting.
  - Owner 2 sees none of owner 1's data, while reference instruments remain readable.
  - Cross-user watchlist inserts, item inserts and ownership reassignment blocked.
  - Underlying admin-view row totals remain correct after denied writes.
- `.github/workflows/phase2b-schema-tests.yml`: launches an **ephemeral PostgreSQL 17 Docker service in GitHub Actions**, applies both draft migration files and runs the tests. Contains **no credentials, network target or tool call for the hosted Supabase database**. Enforces a no-destructive-DDL guard.

## Evidence

- [Phase 2B isolated schema run — SUCCESS](https://github.com/DesertNanta/market-intelligence-ai/actions/runs/47004451807)
- [Repository CI for the same commit — SUCCESS](https://github.com/DesertNanta/market-intelligence-ai/actions/runs/47004451892)
- CI job output confirms schema creation and smoke SQL completed with no errors on PostgreSQL 17.
- After execution, the *real* Supabase project `jsgpyklgsjdejziruszv` was separately rechecked: `ACTIVE_HEALTHY`, PostgreSQL 17.12, **zero application tables in `public`**. This proves the hosted project was not migrated.
- Open preexisting Supabase Security Advisor warning: `auth_leaked_password_protection` disabled. See: https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection

## Limits of this result

- Green tests validate basic DDL syntax, RLS conditions, SQL privileges and cross-owner behavior on a *standalone PostgreSQL 17 fixture*. They do **not** verify the real Supabase `auth.users` triggers, Data API grants, JWT validation, role defaults, session behavior or the live application after schema deployment.
- No production schema migration, benchmark, provider ingestion, candle data, partitioning or end-to-end watchlist UI has been performed.
- The old Phase 0 schema corrections and full 55-requirement traceability matrix still need conversion/verification as more domains are implemented.
- Supabase production RLS/security advisors must be rerun **after** approval and deployment, and tested with at least two non-privileged authenticated accounts.
- `FOR ALL` RLS policies have explicit `USING` and `WITH CHECK`; review SQL grants and possible sequence/default-privilege interactions in the actual hosted environment.
- Data providers and instrument metadata must never contain API secrets.
- Time series migration requires its own Stage 2C design and benchmark before execution.

## QC B gate — request for review

| Criterion | Result |
|---|---|
| Files created by Supabase CLI, SQL stored in GitHub | PASS |
| SQL runs on ephemeral PostgreSQL 17 | PASS |
| Unique/reference constraints + calendar metadata | PASS |
| RLS and anonymous-access checks | PASS |
| Cross-account ownership checks | PASS |
| No destructive operations / no hosted changes | PASS |
| Real Supabase deploy and integration tests | **NOT RUN (intentionally blocked)** |
| Partitioned market time-series tables | **OUT OF SCOPE (Phase 2C)** |
| Supabase leaked-password security advisory | OPEN (Phase 1 carryover) |

**Proposed QC decision:** `READY FOR MIGRATION APPROVAL REVIEW`.

Approval, if given, should permit a separately controlled application of these *specific two reviewed migrations* to the hosted Supabase project, followed immediately by schema, RLS, role-access and API integration verification. **No authorization is implied by the earlier Phase 2A approval or by this document itself.**

## Post-QC deployment note — 2026-12-03

The user separately approved applying only the two tested Phase 2B SQL drafts to the hosted project. Both migrations were applied successfully. Supabase recorded versions `20261203003730` and `20261203003740`; repository filenames were aligned to those versions **without changing any SQL content**, so future CLI migration checks do not mistake deployed SQL for unapplied work. See `docs/PHASE2B_DEPLOYMENT_VERIFICATION.md` for the live checks and open findings. Stage 2C remains blocked by QC.
