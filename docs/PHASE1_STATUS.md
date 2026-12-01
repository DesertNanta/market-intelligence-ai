# Phase 1 Status

## Objective
Create a safe, testable application foundation and connect the source repository. This phase does not implement live market feeds, quant signals, broker execution, or production deployment.

## Infrastructure
- [x] GitHub repository access verified
- [x] Initial application scaffold committed
- [ ] Supabase schema and migration strategy approved
- [ ] Authentication design and RLS policies approved
- [ ] CI workflow and automated checks
- [ ] Frontend/backend integration test
- [ ] Deployment target and environment secrets configured

## Safety constraints
- Do not apply the legacy 47-table SQL unchanged.
- Do not expose Supabase secret/service-role credentials to the browser.
- Enable RLS on every table exposed through Supabase APIs.
- No invented/production-mock market prices or signals.
- Quantitative engine owns numeric trade levels; LLM may explain but not invent levels.
- Stock SELL is exit/reduce/close a long; short-selling is out of scope.

## Supabase project
- Project ref: `jsgpyklgsjdejziruszv`
- Region: Singapore (`ap-southeast-1`)
- Status verified ACTIVE_HEALTHY during Phase 1 setup.
- No schema migrations have been applied.
