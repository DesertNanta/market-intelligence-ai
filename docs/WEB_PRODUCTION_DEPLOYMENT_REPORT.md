# Market Intelligence AI — Production Web Deployment Record

**Date:** 2026-12-03
**Source repository:** https://github.com/DesertNanta/market-intelligence-ai
**Deployment source commit:** `df5a8dc86bf4fb1be2dfb8e8af8d3fa2e05690bc` (web source in branch `main`, exported to `preview-export` for an inline build)
**Vercel team:** `ashnelmuhammad-5508`, project `market-intelligence-ai`, ID `prj_0HCCzmrrDZuOek9IorSHmiGP87aJ`
**Production deployment:** `dpl_HTpdw7bRNiGBypwtsrpmB5Bexto5` — **READY**
**Production domain:** https://market-intelligence-ai-ashnelmuhammad-5508.vercel.app
**Preview deployment:** `dpl_A6FzY3jgnr2bt9BynVsYarBhzRMC` — READY
**Framework:** Next.js 16 / Node 22; Vercel Functions Singapore `sin1`.

## What is confirmed

- The code source was exported from the repository by GitHub Actions into a UTF-8 file bundle with 30 reviewed web source/dependency files. The bundle excluded `.env` files and did not contain private keys.
- Vercel built the inline code bundle successfully. Preview and production deployments reached Vercel `READY`.
- The project has `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (publishable browser key; marked encrypted in Vercel), and production `NEXT_PUBLIC_SITE_URL` set to the stable HTTPS production hostname.
- The repository previously passed GitHub Actions lint, typecheck, 13 CSV parser/indicator tests, Next.js build, and FastAPI backend tests.
- Existing Supabase schema, auth tables and RLS were not modified by web deployment. No secret/service-role key was placed in public browser source.
- The production site is **still subject to Vercel Deployment Protection**. Project settings show SSO protection enabled for `all_except_custom_domains`. Do not represent the URL as freely publicly accessible.

## Important: deployment is READY, application E2E remains pending

A successful Vercel deployment does **not** prove signup email confirmation, login, persisted watchlist/journal, or cross-account authorization on the production origin.

**Critical user action: Supabase Auth URL Configuration** — only the account owner can configure with the current connected tools:

- Open https://supabase.com/dashboard/project/jsgpyklgsjdejziruszv/auth/url-configuration
- Set **Site URL** to `https://market-intelligence-ai-ashnelmuhammad-5508.vercel.app`.
- Add **Additional Redirect URL** `https://market-intelligence-ai-ashnelmuhammad-5508.vercel.app/auth/confirm`.
- Retain local URL `http://localhost:3000/auth/confirm` if local auth testing will continue.
- Avoid overly broad production redirect wildcards.
- Verify the email confirmation template's `{{ .RedirectTo }}` handling, if customized, and use a real test mailbox/account for signup confirmation.

**GitHub/Vercel automatic deployment remains unconnected.** The Git-source Vercel deployment failed with error `git_info_fail`, and the Vercel create-project Git-link attempt returned that the account **must add a GitHub Login Connection first**. A one-time inline source deployment was used as an explicit workaround. This deployed an exact repository snapshot but **does not provide automatic deployment on subsequent GitHub pushes**.

The account owner must:
1. In Vercel, go to **Account Settings → Authentication / Login Connections** and connect their GitHub account.
2. Authorize the repository `DesertNanta/market-intelligence-ai` for the Vercel Git integration.
3. Open Vercel project `market-intelligence-ai` → Settings → Git and connect the repository, root directory `apps/web`. Confirm the branch `main`.
4. Verify a future GitHub push triggers a preview build and that production promotion/deployments are gated by CI.

## Functional MVP acceptance steps — require authenticated browser access

After configuring the auth URLs:
- [ ] Open deployed homepage through permitted Vercel authentication.
- [ ] Test existing verified account login and logout, session persistence, redirect to `/workspace`, and deep links.
- [ ] Test signup confirmation arriving and returning to `/auth/confirm`.
- [ ] Add and remove a personal stock ticker and XAUUSD in `/workspace/watchlist`; verify persisted data after refresh.
- [ ] Create and delete a note in `/workspace/history`; refresh, test UTF-8 and timestamp display.
- [ ] Update timezone/preferences and verify after refresh.
- [ ] Upload *real, authorized historical OHLCV data* in `/workspace/stock` and `/workspace/gold`; verify chart and SMA/EMA/RSI/ATR consistency.
- [ ] Verify invalid CSV (duplicate dates, negative volume, bad bounds) is refused.
- [ ] Verify the `/workspace/scanner` clearly says live AI signals are not yet available.
- [ ] Test access from a **second separate user account**, confirming that watchlists, journals and settings cannot be read/modified across users.
- [ ] Check production browser console, mobile view, and Vercel runtime logs for any errors.
- [ ] Decide whether Vercel protection stays account-owner-only or should be scoped to previews after the product is fully tested.

These checks are **not marked PASS** without real browser evidence.

## Scope clarity

Current source ships a useful **manual historical analysis MVP**. It does not meet the full PRD for live BEI/XAUUSD ingestion, validated brokers/providers, economic calendars, smart money concepts, AI confluence, risk veto, trade plans, automatic signals, outcome evaluation or backtesting. No live quote or mock price is shown.

This report documents deployment and remaining gates; it is **not** a claim of full production readiness.

## Build evidence

- Production deployment URL: https://vercel.com/ashnelmuhammad-5508/market-intelligence-ai/HTpdw7bRNiGBypwtsrpmB5Bexto5
- CI test suite example: https://github.com/DesertNanta/market-intelligence-ai/actions/runs/47013596506
- Supabase auth redirect documentation: https://supabase.com/docs/guides/auth/redirect-urls

## GitHub CI production-runtime smoke addendum — 2026-12-03

A new test file `apps/web/tests/workspace-runtime-smoke.mjs` launches the **actual compiled Next.js production server** in isolated GitHub Actions with intentionally fake nonworking Supabase public settings and no real credentials. It verifies HTTP 200 for the landing and login pages and HTTP redirect to `/login` for all seven private workspace routes when no session exists.

**CI [SUCCESS](https://github.com/DesertNanta/market-intelligence-ai/actions/runs/47015146817)**: Web Next lint/typecheck/build PASS; 13 client-local CSV parsing and indicator mathematical tests PASS; runtime smoke reports `PASS: homepage, login, and all 7 private workspace routes deny anonymous access.` Backend CI also PASS. The production code in Vercel was deployed before this additional *test-only* GitHub commit, so this test confirms source behavior, **not** externally authenticated browsing of Vercel's SSO-protected deployment. This does not prove signed-in Auth flows, email confirmation, two-account RLS, or user-data persistence in production.
