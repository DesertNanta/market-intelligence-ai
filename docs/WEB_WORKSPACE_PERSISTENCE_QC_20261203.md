# Market Intelligence AI — Web Workspace Persistence & RLS QC

**Date:** 2026-12-03 (Asia/Makassar)  
**Production:** https://market-intelligence-ai-ashnelmuhammad-5508.vercel.app  
**Supabase project:** `jsgpyklgsjdejziruszv`  
**Scope:** user-initiated successful post-refresh UI checks; aggregate, read-only database audit; no user private content extracted.

## User-observed end-to-end results

The signed-in user manually tested the currently deployed app, then refreshed each page:
- **Watchlist: PASS**. A manually added stock symbol persisted after refresh.
- **Analysis Journal: PASS**. A manually created journal entry persisted after refresh.
- **Workspace settings: PASS**. Timezone preference persisted after refresh.
- User reported no application error.

These are self-reported signed-in functional checks. No credentials were requested or copied.

## Independently verified Supabase database observations

Read-only queries against `public.app_settings` returned the following *aggregate counts*, without reading symbol values, journal bodies, IDs, emails or preference values:

| setting_key | rows | distinct owners | valid JSON shape | number of list items |
|---|---:|---:|---|---:|
| `personal_symbols_v1` | 1 | 1 | array | 1 |
| `personal_journal_v1` | 1 | 1 | array | 1 |
| `workspace_prefs_v1` | 1 | 1 | object | n/a |

Across those three keys: **3 rows, 3 distinct keys, 1 distinct owner**, with zero null payloads. This matches the user's observed successful saves.

### RLS and grants

- `public.app_settings` has RLS **enabled**.
- Postgres permissions: `anon` cannot SELECT or INSERT; `authenticated` may SELECT/INSERT/UPDATE/DELETE, subject to RLS.
- Policy `app_settings_owner` applies to `authenticated` for `ALL` commands, with **both** `USING` and `WITH CHECK` requiring `auth.uid() = user_id`.
- A read-only database impersonation of the `authenticated` Postgres role with an **unrelated synthetic JWT subject** (`00000000-0000-0000-0000-000000000000`) returned **zero visible rows**.
- Simulation was transaction-local, `BEGIN READ ONLY`; it did not change or delete any user records.
- **Limitation:** This is not a completed two-real-account end-to-end test. Cross-account isolation should still be verified through two real test logins before calling the authentication release fully audited.

### Operational checks

- Supabase migration history unchanged: exactly four previously approved versions `20261203003730`, `20261203003740`, `20261203004513`, `20261203005659`.
- Supabase health advisor: no findings.
- Vercel production error/fatal runtime logs: **no logs found in the last 15-minute window examined**. A wider 60-minute request failed because of the Hobby plan retention/query window; do not claim wider-period absence of errors.

## Carryover security advisories, not new workspace bugs

1. Supabase Auth security advisor reports **`auth_leaked_password_protection` disabled (WARN)**. This is an existing open configuration warning; no changes were authorized or performed in this check. See https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection.
2. The advisor reports nine **`rls_enabled_no_policy` INFO** findings on previously configured deny-only market data/provider tables. They are not `app_settings` findings and are intentionally private pending an approved data pipeline.

## QC conclusion

**PASS — user-observed save/refresh and aggregate database persistence**, with correct private-workspace RLS grant/policy posture and a zero-visible-rows synthetic foreign identity test.

**Pending real-account E2E:** add/remove watchlist and journal entries, verify that deletions persist after reload, explicitly test a second independent test account and confirm user A's records are invisible to B, reconfirm logout/session expiration, and review Supabase Auth leaked-password protection setting.

No hosted database DDL/DML, fresh migration, collector activation, market ingestion, signal generation, secret rotation, or production application redeployment was executed for this QC report.
