# Phase 1 Status

## Objective
Create a safe, testable application foundation and connect the source repository. This phase does not implement live market feeds, quant signals, broker execution, or production deployment.

## Completed foundation
- [x] GitHub repository access verified and initial scaffold pushed to main
- [x] Next.js + TypeScript + Tailwind application shell
- [x] FastAPI health/status endpoints and basic pytest coverage
- [x] Local PostgreSQL 17 and Redis 7 Compose services
- [x] Safe environment template and secret ignore rules
- [x] Initial CI workflow for API tests and web lint/build
- [x] Architecture, technical decisions, and Supabase audit notes

## Remaining gates
- [ ] Generate and commit package lockfile; run CI and resolve any failures
- [ ] Supabase schema and migration strategy approved
- [ ] Authentication design and RLS policies approved
- [ ] Frontend/backend integration test
- [ ] Deployment target and environment secrets configured

## Supabase project
- Project ref: jsgpyklgsjdejziruszv
- Region: Singapore (ap-southeast-1)
- PostgreSQL 17; status verified ACTIVE_HEALTHY
- Public schema contains no application tables
- No application migrations have been applied
- TimescaleDB was not present in the available extension inventory; see SUPABASE_AUDIT.md

## Safety constraints
- Do not apply the legacy 47-table SQL unchanged.
- Do not expose Supabase secret/service-role credentials to the browser.
- Enable RLS on every table exposed through Supabase APIs.
- No invented/production-mock market prices or signals.
- Quantitative engine owns numeric trade levels; LLM may explain but not invent levels.
- Stock SELL is exit/reduce/close a long; short-selling is out of scope.
