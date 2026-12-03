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
- Multi-CSV technical screener processes up to 8 client-local OHLCV files, classifying descriptive EMA20/EMA50 trends, RSI, ATR% and data-quality gaps. Live AI signals remain unavailable; no BUY/SELL trade instructions are produced.
- UTC candle timestamp preservation and configurable journal display timezone. Gold spot label XAUUSD is not treated as PAXG.

The web MVP can be useful for **personal manual historical CSV analysis and journaling**, but is NOT a live professional-grade market scanner and does not connect to any broker. The original 55 PRD items are NOT all implemented.

## Testing

- Node 22 CI performs Next lint, typecheck, **27 deterministic OHLCV, indicators and technical-screener tests**, Next production build and a protected-route runtime smoke.
- Python 3.12 FastAPI CI runs Ruff and 175 backend/monitoring tests (current baseline).
- Existing PostgreSQL 17 disposable tests validate database RLS, partitioning, status preflights, and TLS labs.
- Signed-in user testing confirmed login, journal/watchlist save+refresh, deletion, preferences and reciprocal read isolation of two accounts. Next gaps: deliberate adversarial cross-account REST mutation tests, signup email confirmation, mobile usability, genuine CSV screener acceptance, provider licensing/contracts, historical candle persistence, feed freshness, validated strategies/backtesting and automated signal tests.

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
- **Current deployment status:** Vercel production READY at https://market-intelligence-ai-ashnelmuhammad-5508.vercel.app. Deployment Protection remains on. GitHub Login Connection is now configured, and pushes to `main` successfully trigger Vercel production builds. `NEXT_PUBLIC_SITE_URL` is configured. User-confirmed login and two-account manual workspace isolation passed; signup email confirmation and direct API authorization-negative tests remain pending. The tested scanner build is documented in [MANUAL_TECHNICAL_SCREENER_QC.md](MANUAL_TECHNICAL_SCREENER_QC.md).

### Account and integration configuration — completed versus pending

1. **DONE:** The owner connected Vercel with GitHub repository `DesertNanta/market-intelligence-ai`, branch `main`, root directory `apps/web`; Vercel received production deployments from commits automatically.
2. **DONE:** The user reported saving Supabase Auth Site URL and production confirmation redirect; production login succeeded.
4. In Project → Settings → Environment Variables, confirm `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` are present. `NEXT_PUBLIC_SITE_URL` is already set for production. Do not reveal key values.
4. **NEXT:** Verify signup email confirmation with a second newly created test mailbox if appropriate; test the scanner with authorized historical CSV and confirm chart/math on a mobile device.
5. **SECURITY:** Verify auth password-breach protection availability and enable if supported; continue adversarial RLS/API checks and CI-gated deployment planning.

The owner already completed the one-time GitHub/Vercel OAuth connection. Do not disconnect the repo or use production Supabase secret keys in frontend code.

## Go-live gates

**MVP internal/private manual analytics**: code + repository CI PASS; Vercel production build READY; production login, create/delete and reciprocal two-account read-isolation tests completed by the user. **Genuine CSV screener acceptance and deeper API-security tests remain pending**. Deployment Protection remains on.

**Full original Market Intelligence AI PRD**: NOT DONE; still requires validated/licensed BEI/XAUUSD providers, secure ingestion, calendars/macros, technical+SMC+fundamental strategies, risk veto, signal state machine, scanner, backtest, alerts, performance benchmarks, secured production pipeline and auditing. No live market prices, automated signals or orders should be implied.

## Prior project reports

- `docs/PHASE2C7_TLS_SECURITY_QC_REPORT.md`: offline TLS collector QC.
- `docs/PHASE2C5_QC_REPORT.md`: signed report / notification preview QC.
- `docs/PHASE2C_DEPLOYMENT_VERIFICATION.md`: native PostgreSQL OHLCV schema.
