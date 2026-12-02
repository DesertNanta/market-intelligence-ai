# Phase 1 Status

## Objective
Create a safe, testable application foundation, connect Supabase Auth, and prepare the source repository. Live market ingestion, quantitative signals, broker execution, and public deployment remain outside the completed scope.

## Completed foundation
- [x] GitHub repository access verified and scaffold pushed to main
- [x] Next.js 16.4.6 + React 19.3.1 + TypeScript + Tailwind frontend
- [x] Supabase SSR client utilities, session refresh proxy, email/password sign-in and sign-up flow
- [x] Email confirmation callback and protected workspace route
- [x] FastAPI health/status endpoints and basic pytest coverage
- [x] Local PostgreSQL 17 and Redis 7 Compose services
- [x] Safe environment templates and secret ignore rules
- [x] CI workflow for API tests, web lint, typecheck, and build
- [x] Architecture, technical decisions, Supabase and authentication setup notes

## Remaining gates
- [ ] Run the manual GitHub Actions workflow 'Refresh web dependency lockfile' once to generate and commit apps/web/package-lock.json; CI uses npm ci automatically once the lockfile exists
- [ ] Add Supabase publishable key to local/deployment environment; do not commit it
- [ ] Configure Supabase Auth Site URL and allowed redirect URL
- [ ] Verify real signup, email confirmation, login, logout and session refresh end-to-end
- [ ] Choose and approve time-series database strategy
- [ ] Design user/profile and application schema with RLS policies
- [ ] Frontend/backend authenticated integration test
- [ ] Deployment target and environment secrets configured
- [ ] Verify CI workflow result in GitHub Actions

## Supabase project
- Project ref: jsgpyklgsjdejziruszv
- Region: Singapore (ap-southeast-1)
- PostgreSQL 17; status verified ACTIVE_HEALTHY
- Public schema contains no application tables
- No application migrations have been applied
- Security and performance advisors returned no lints during the latest check
- TimescaleDB was not present in the available extension inventory; see SUPABASE_AUDIT.md

## Safety constraints
- Do not apply the legacy 47-table SQL unchanged.
- Do not expose Supabase secret/service-role credentials to the browser.
- Enable RLS on every table exposed through Supabase APIs.
- No invented/production-mock market prices or signals.
- Quantitative engine owns numeric trade levels; LLM may explain but not invent levels.
- Stock SELL is exit/reduce/close a long; short-selling is out of scope.
