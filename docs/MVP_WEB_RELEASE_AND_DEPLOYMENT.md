# Market Intelligence AI — MVP Web Release & Deployment Gate

**Updated:** 2026-12-03  
**Repository:** https://github.com/DesertNanta/market-intelligence-ai  
**Frontend:** Next.js 16 (apps/web)  
**Backend:** FastAPI (apps/api), health/validation/monitoring prototypes; not required for the CSV-only web workspace.

## Implemented web MVP

- Supabase email/password sign-up, confirmation and login; all /workspace routes protected by server-validated authentication.
- Responsive market dashboard, with true counts of personal symbols and journal entries.
- Stock and XAUUSD analytical workbenches: **client-local CSV OHLCV** with candle chart, SMA(20), EMA(20), EMA(50), RSI(14), ATR(14), and prior-close change. Data from a user-selected file; **no fictional sample prices**.
- User-owned watchlist, journal and preferences stored in `public.app_settings`, secured by existing RLS policies. No fresh database migrations are needed.
- Scanner page explicitly reports UNAVAILABLE until validated live market sources, signal logic, risk veto and provenance are implemented; no BUY/SELL signal fabrication.
- UTC candle timestamp preservation and configurable journal display timezone. Gold spot label XAUUSD is not treated as PAXG.

The web MVP can be useful for **personal manual historical CSV analysis and journaling**, but is NOT a live professional-grade market scanner and does not connect to any broker. The original 55 PRD items are NOT all implemented.

## Testing

- Node 22 CI performs Next lint, typecheck, 13 deterministic OHLCV/indicators tests, Next production build.
- Python 3.12 FastAPI CI runs Ruff and 175 backend/monitoring tests (current baseline).
- Existing PostgreSQL 17 disposable tests validate database RLS, partitioning, status preflights, and TLS labs.
- Current gap: full live two-user Supabase Auth/Data API read-write test, deployed login/logout redirect E2E, mobile usability smoke, real provider contract/licensing, historical candle persistence, live data freshness, data-engine benchmark and scanner/signal tests.

## Operator CSV format

A genuine source file must have headers:

```csv
Date,Open,High,Low,Close,Volume
```

The format above is **only the header**, not sample prices. Each subsequent row must contain actual values and a trustworthy timestamp. Daily timestamps may use `YYYY-MM-DD`; intraday timestamps require ISO 8601 time with explicit timezone. Semicolon-delimited files with comma decimals are supported. Maximum 3 MB / 10,000 candles per file. The browser validates time uniqueness, positive prices, OHLC bounds and nonnegative volume; it does **not** confirm that the file provider is licensed/accurate or that a market session is complete. **Files are not stored or uploaded by the web UI.**

## Local setup

1. Install Node.js 22+, clone or download the GitHub repo.
2. In `apps/web`, create `.env.local` (never commit) with:
   - `NEXT_PUBLIC_SUPABASE_URL=https://jsgpyklgsjdejziruszv.supabase.co`
   - `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=<get from Supabase dashboard, do not paste into chat>`
   - `NEXT_PUBLIC_SITE_URL=http://localhost:3000`
3. Run `cd apps/web`, `npm ci`, `npm run test:market`, `npm run dev`.
4. Visit http://localhost:3000 and sign in using your existing verified account. Supabase Auth must allow `http://localhost:3000/auth/confirm` for email confirmation.

Do not put a Supabase secret/service-role key, private DB password, MT5 password or HMAC key into `NEXT_PUBLIC_*` variables. A publishable key is intended for browser use; user data still depends on correct RLS.

## Vercel deployment work done

- Vercel team: `ashnelmuhammad-5508` (`team_04gKKfw76Mp8Ztm4BIk8vvCJ`).
- Vercel project was created: `market-intelligence-ai` (`prj_0HCCzmrrDZuOek9IorSHmiGP87aJ`), Next.js, root directory `apps/web`, function region Singapore `sin1`.
- Public Supabase project URL and the **publishable** key have been configured in Vercel environment variables (not private service-role secrets).
- **Current deployment status:** Vercel **production READY**, deployed from a reviewed 30-file GitHub Actions bundle (without secrets), at https://market-intelligence-ai-ashnelmuhammad-5508.vercel.app. Deployment Protection remains on. **Automatic Git-based updates still blocked:** Vercel owner lacks GitHub Login Connection (Git-source attempt failed with `git_info_fail`). The production `NEXT_PUBLIC_SITE_URL` was configured. The site has not yet passed real production login/signup/two-account E2E tests. Details: [WEB_PRODUCTION_DEPLOYMENT_REPORT.md](WEB_PRODUCTION_DEPLOYMENT_REPORT.md).

### Required account-owner action (one-time)

1. Sign into https://vercel.com in the same account that owns the Vercel project.
2. Open Account Settings → Authentication / Login Connections and connect the GitHub account that has access to `DesertNanta/market-intelligence-ai`; authorize the Vercel GitHub integration on that repository.
3. Visit Vercel project `market-intelligence-ai` → Settings → Git and connect that same repository. Set root directory to `apps/web`.
4. In Project → Settings → Environment Variables, confirm `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` are present. `NEXT_PUBLIC_SITE_URL` is already set for production. Do not reveal key values.
5. In Supabase Authentication → URL Configuration, configure Site URL = `https://market-intelligence-ai-ashnelmuhammad-5508.vercel.app` and Additional Redirect URL = `https://market-intelligence-ai-ashnelmuhammad-5508.vercel.app/auth/confirm`, retaining local test redirects as needed. Avoid wildcard production redirects.
6. Deploy the **tested main commit**, check that the deployment is `READY`, then test: login, signup email confirmation, watchlist add/remove, journal add/remove, settings save, CSV analysis stock/gold, scanner unavailable state, logout and cross-account isolation.

The assistant may assist with GitHub and Vercel API configuration *after* the owner completes the one-time OAuth connection. There is no way to authorize that GitHub/Vercel login identity without the account holder's action.

## Go-live gates

**MVP internal/private manual analytics**: functional code + repository CI PASS, Vercel production build READY; **real production Auth and two-account E2E still pending**, and Deployment Protection remains on.

**Full original Market Intelligence AI PRD**: NOT DONE; still requires validated/licensed BEI/XAUUSD providers, secure ingestion, calendars/macros, technical+SMC+fundamental strategies, risk veto, signal state machine, scanner, backtest, alerts, performance benchmarks, secured production pipeline and auditing. No live market prices, automated signals or orders should be implied.

## Prior project reports

- `docs/PHASE2C7_TLS_SECURITY_QC_REPORT.md`: offline TLS collector QC.
- `docs/PHASE2C5_QC_REPORT.md`: signed report / notification preview QC.
- `docs/PHASE2C_DEPLOYMENT_VERIFICATION.md`: native PostgreSQL OHLCV schema.
