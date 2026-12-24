# IDX daily cloud EOD research — 2026-12-15

## Goal and status
- Build on full mainline `4e992395`, preserving all live Gold/HFM/TikTok/news,
  Telegram and IDX account features.
- Automatically run a bounded EODHD study once per day at **13:00 UTC
  (21:00 WITA)**, after IDX close. Weekend executions explicitly skip.
- Daily scheduled task uses Vercel Cron with `CRON_SECRET` auth. No stock
  purchases, order creation, live broker access or extra subscriptions.
- Results are a **shared, read-only** Supabase research snapshot, exposed
  only to logged-in accounts. No private watchlists or user data in it.

## Provider cost and eligibility
- Use existing `EODHD_API_TOKEN`; search up to 6 tickers from the same
  EODHD Screener (where entitled) or its clearly labeled curated fallback.
- Max 6 daily history requests + 3 real fundamental requests + 1 optional
  screener request. 3 concurrent history calls, max; no refresh on user
  browser loads. Existing manual deeper screener remains available only
  when manually opened (consumes credits).
- Existing `rankIdxCandidate` enforces > Rp50, volume/turnover, RSI, RVOL,
  EMA, ATR, stale data veto, and valid breakout/stop levels.
- Existing `evaluateIdxFundamentals` validates issuer name/currency,
  two annual profitable reports, ROE, margin, P/E and EPS.
- If any data request fails or quota is exhausted, **PARTIAL** and 0
  BUY candidates. 0 candidate / no setup -> WAIT; supplier not available ->
  UNAVAILABLE. Never fabricate a BUY, win rate or market coverage.
- Output contains as-of EOD date, source mode and actual scope (six tickers
  max). A daily scan is not live trading data.

## Security architecture
- One shared table `public.cloud_idx_daily_research_scan` with authenticated
  select-only RLS. A distinct 64-hex secret, securely generated in Postgres,
  stored in Supabase Vault as `market_idx_cloud_publish_key`, and copied to
  server-only Vercel env `IDX_CLOUD_PUBLISH_SECRET`. Never displayed to users
  or added to GitHub.
- Supabase callable functions `claim_idx_daily_research_scan` and
  `publish_idx_daily_research_scan` available to anon only with that secret.
  A job must claim the calendar date before any EODHD calls; duplicate cron
  invocations cannot trigger repeated paid reads. Publish replaces a prior
  RUNNING snapshot with a validated bounded research payload.
- Another server-only Vercel env `CRON_SECRET` authenticates the scheduled
  HTTP GET. No anonymous browser can trigger the paid provider calls.
- The independent authenticated dashboard endpoint
  `/api/cloud/idx/daily` vetoes stale (>96 hour), unverified, malformed,
  PARTIAL, and RUNNING BUY lists and returns WAIT/STALE instead.
- Database reports are not customer-specific, do not include credentials,
  and cannot produce real orders.

## Verification and release gate
1. GitHub checks full TypeScript, market/release tests, build, runtime smoke.
2. Deploy preview; compare full ancestry to mainline, no deleted modules.
3. Apply `20261215143000_idx_daily_cloud_research.sql`; verify RLS.
4. Generate random secrets server-side and install Vault plus Vercel
   **production** environment variables without logging their values.
5. Deploy production commit; verify both main URL aliases and configured Cron.
6. Validate a real authorized scheduled run only after production has
   installed new environment variables. If EODHD responds with
   quota/entitlement error, publish WAIT/PARTIAL/UNAVAILABLE and preserve
   existing analysis, with no real trades.

## Non-goals and limitations
- EODHD vendor entitlement cannot be inferred from Vercel env presence.
- Six selected candidates do NOT cover the entire IDX market.
- Actual trading decisions require fresh broker quotes, orderbook, session,
  corporate action/news review, and risk sizing. The automated result is
  for research and manually confirmed execution only.
- The scheduled time runs daily, but Vercel platform timing may not be
  exact. No guarantee provider has published all same-day EOD candles.
- If Vercel project is not configured to load `apps/web/vercel.json`,
  the schedule may not activate; verify job in project settings and do not
  claim automation until confirmed.

## Deployment activation — credentials deliberately NOT provisioned yet

A server-side security check blocked automated cross-service secret
provisioning in this session. No keys were written to Supabase Vault or
Vercel, and no attempt was made to evade the control. The scheduled route
returns HTTP 401 until these two **new private** 64-character hex keys
are added by the account owner:

1. Generate separate random 32-byte hexadecimal values on Windows
   PowerShell using `[Convert]::ToHexString([System.Security.Cryptography.RandomNumberGenerator]::GetBytes(32)).ToLowerInvariant()`
   twice (do not send either value in chat).
2. Add first value as **Production** `CRON_SECRET` to Vercel.
3. Add second value as **Production** `IDX_CLOUD_PUBLISH_SECRET` to Vercel.
4. Add the same second value to **Supabase Vault** using the exact secret
   name `market_idx_cloud_publish_key` (not to GitHub).
5. Redeploy production after the variables are saved; verify one actual
   scheduled run and non-UNAVAILABLE database result. Never treat
   `NOT_RUN` or an unauthorized cron as successful activation.

Until credentials are installed the new dashboard safely displays
`NOT_RUN`, existing manual discovery remains available on the explicit
button, and previously working Gold/Telegram/news jobs continue.
