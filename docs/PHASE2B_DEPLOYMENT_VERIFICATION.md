# Phase 2B — Hosted Supabase Migration Verification

**Audit date:** 2026-12-03  
**Project:** `market-intelligence-ai` / `jsgpyklgsjdejziruszv` (`ap-southeast-1`)  
**Decision:** Both user-approved Phase 2B migrations applied. **Stage 2C NOT authorized.**

## Approval and execution

User expressly approved deployment of the **two already-reviewed/tested SQL files** and verification of tables, RLS and grants, without beginning Phase 2C.

Executed in order via the Supabase database migration operation (no extra SQL migrations):

| Supabase version | Migration name | File in GitHub | Result |
|---|---|---|---|
| `20261203003730` | `phase2b_market_master` | `supabase/migrations/20261203003730_phase2b_market_master.sql` | Success |
| `20261203003740` | `phase2b_user_workspace` | `supabase/migrations/20261203003740_phase2b_user_workspace.sql` | Success |

The Supabase migration API assigned server-side version timestamps different from the original Supabase-CLI-created stub filenames. Repository migration filenames were then **renamed to exactly match the applied version history**, retaining **byte-identical SQL text**; this prevents future migration tooling from attempting to reapply already deployed DDL. Superseded original filename paths were removed from GitHub.

## Live post-deployment evidence

Project status: `ACTIVE_HEALTHY`, PostgreSQL 17.12, region `ap-southeast-1`.

Exactly 10 app tables in `public`, with RLS enabled on all:

| Table | Live rows | RLS | Authenticated privileges |
|---|---:|---|---|
| `exchanges` | 0 | Enabled | SELECT |
| `data_providers` | 0 | Enabled | None |
| `instruments` | 0 | Enabled | SELECT |
| `provider_instruments` | 0 | Enabled | None |
| `instrument_aliases` | 0 | Enabled | None |
| `timeframes` | 9 | Enabled | SELECT |
| `profiles` | 0 | Enabled | SELECT, INSERT, UPDATE, DELETE (owner policy) |
| `watchlists` | 0 | Enabled | SELECT, INSERT, UPDATE, DELETE (owner policy) |
| `watchlist_items` | 0 | Enabled | SELECT, INSERT, UPDATE, DELETE (parent watchlist owner policy) |
| `app_settings` | 0 | Enabled | SELECT, INSERT, UPDATE, DELETE (owner policy) |

**Effective table permissions:** `anon` SELECT denied for all 10 tables. `authenticated` has SELECT-only for three safe reference tables, no privileges on three internal provider tables, and owner-policy-gated CRUD on four personal tables.

**RLS policies:** seven policies: three authenticated-read policies, four owner policies. All four owner policies include both `USING` and `WITH CHECK`. The three provider-internal tables intentionally have RLS enabled **without** an authenticated/anon policy; combined with revoked grants, they are intentionally inaccessible to those roles.

**Foreign keys:** live catalog confirms `profiles.id`, `watchlists.user_id`, and `app_settings.user_id` reference `auth.users(id)`, no shadow password hash. `watchlist_items.watchlist_id` references `watchlists.id` and `watchlist_items.instrument_id` references `instruments.id`. Nine timeframe seed rows exist (six fixed, three calendar).

No sample market prices, provider records or test users were inserted into the hosted database. The only inserted rows were the nine declared `timeframes` seed entries.

## Security and performance advisor notes

Security advisor returned:

- **INFO** `rls_enabled_no_policy` on internal `data_providers`, `provider_instruments`, and `instrument_aliases`. This is intentional **deny-only** design: no SELECT or write grant for `anon` or `authenticated`. Do not add blanket policies merely to silence the lint.
- **WARN** `auth_leaked_password_protection` disabled. This predates Phase 2B; review Supabase plan/security configuration before public deployment. https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection

Performance advisor returned:

- **INFO** foreign key `watchlist_items.instrument_id` has no covering index. Consider a reviewed additive index in a *future* approved migration; **not deployed now**.
- **INFO** five unused indexes, expected before real application data and queries exist. Do not remove solely based on zero workload.

## Prior test evidence

- [PostgreSQL 17 disposable database test: PASS](https://github.com/DesertNanta/market-intelligence-ai/actions/runs/47004451807)
- [Main repository CI from migration test commit: PASS](https://github.com/DesertNanta/market-intelligence-ai/actions/runs/47004451892)
- The disposable test used two fixture users and verified cross-account RLS, no real user data.

## Remaining QC gates

- [x] User approved the two reviewed migrations.
- [x] Both migrations applied successfully to the correct project.
- [x] Migration history and repo filenames reconciled.
- [x] Exactly ten application tables with RLS; verified grants and policy definitions.
- [x] Referential integrity metadata and seed count verified.
- [x] Security/performance advisors checked and findings recorded.
- [ ] Live, end-to-end two-account read/write isolation via Supabase Auth/Data API (not demonstrated by catalog SQL alone).
- [ ] Authenticated FastAPI/Next.js workspace integration with these tables (not built yet).
- [ ] Remaining advisor warnings remediated or formally risk-accepted before production.
- [ ] Benchmark, data providers, partitioned market data (Phase 2C+, not started).
- [ ] Independent QC authorization for Phase 2C.

**Gate status:** Phase 2B schema deployment + read-only catalog security audit **PASS with documented limitations**; Phase 2C remains **BLOCKED pending QC**.

## Safe rollback note

No automatic destructive rollback was executed. If a future rollback is required, design a separately reviewed plan; deleting these tables would destroy potentially valuable user data after product use. Avoid `DROP TABLE`, `TRUNCATE`, or reset operations on the hosted project.
