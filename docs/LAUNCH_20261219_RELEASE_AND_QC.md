# Market Intelligence AI — Launch Release 19 Desember 2026

## Release boundary
This release consolidates prior user-facing features into a stable, explicit
research-only launch candidate. **This is not a live-trading authorization.**

## Changes in launch finalization
- Public landing page now describes the actual News + Gold + BEI workspace,
  automatic on-open research Market Pulse and its WATCH/WAIT distinction.
  No outdated CSV-only or live-feed-off copy.
- A single root Windows launcher `HUBUNGKAN_MT5_LOKAL.bat` verifies an
  existing loopback HFM read-only bridge before starting another process,
  checks that port 8765 speaks the expected bridge protocol, and opens
  the production Gold page. The user still logs in and chooses the
  local connection in the browser; browser loopback permission may be required.
- The **actual primary production domain** `market-intelligence-ai-black.vercel.app`
  is now explicitly authorized by the local HFM bridge; no CORS wildcard,
  private account fields, network binding or broker order capability changes.
- Public `GET /api/health` reports only that the Next.js process responds.
  It deliberately does not check or attest feed accuracy, Auth, Supabase,
  MT5 broker connectivity or entry readiness.
- Expanded runtime smoke checks all main private routes, launch liveness,
  login and anonymous API protections. Dedicated synthetic Python MT5
  contract checks in PR CI.
- UI links into one combined high-impact analyzer rather than
  falsely emphasizing only CPI/PPI.

## Mandatory release acceptance criteria
1. PR CI Next.js typecheck, tests, build, production runtime smoke PASS.
2. MT5 Python fake-terminal contract PASS (no real account required).
3. Vercel production deployment of exact merged commit READY, primary
   alias and alternate alias pointing to that deployment.
4. Production `/api/health` HTTP 200 accessible without Vercel SSO
   once production access is enabled, while `/workspace/mobile`,
   `/workspace/desk` and `/workspace/gold` require Supabase auth.
5. Manual launch owner QC on Windows: HFM terminal, broker symbol XAUUSDc,
   bridge health, actual snapshot freshness and browser permission.
   Cloud phone is not direct MT5 HFM, and won't claim so.
6. Login and Telegram delivery and provider quota must be verified using
   an actual authorized session; platform build does not prove those.

## Provider constraints that remain by design
- Cloud Gold Forex reference may be delayed and different from broker HFM.
- EODHD IDX snapshot is EOD, not live orderbook. Missing entitlement,
  insufficient fundamental evidence or bad quote => WAIT.
- Calendar covers connected official categories, not every possible
  unscheduled Fed speech, geopolitical shock or provider-only event.
- No automatic orders, subscriptions, broker credentials or password transfer.
- The Windows bridge runs only on 127.0.0.1 while the laptop is awake.

## Operator minimum after code release
1. Windows (same laptop as MT5): update repository clone to the release
   branch and double-click `HUBUNGKAN_MT5_LOKAL.bat`. Python 3.12
   and HFM MetaTrader 5 must be installed; show XAUUSDc.
2. Sign in to the website, click `Hubungkan MT5 lokal` once, and
   confirm the actual Bid/Ask and timestamp match broker quotes.
3. Use `/workspace/mobile` for automatic Gold/IDX on-open research
   and unified news; do not treat WATCH as an order.
4. If any data is stale, unavailable or unverifiable, remain WAIT.

Release is a stable feature freeze, not a promise that financial
data, broker APIs, dependency security or future provider policies
will never require updates.
