# Market Intelligence AI — Cloud/mobile recovery & development (2026-12-14)

## Protected base
- Start from the **actual restored production commit** `9d3f97e665ef48fec302ece3c0b0e458c7aa5c73`, NOT `main` or `market-v4-preview`.
- Existing TikTok strategies, HFM research, daily desk, macro research, IDX screener and cloud gold watches remain intact. See `cloud-mobile-release-guard.test.mjs`.
- Only publish this branch after comparing against the production base and CI + Vercel preview succeed. Never merge the older PR #41/#42 into production as a shortcut.

## Phone experience (without a laptop)
- `/workspace/mobile`: authenticated, on-demand browser dashboard hosted by Vercel.
- Cloud XAU/USD price via unauthenticated **Gold-API spot** endpoint on the server. This is *not* HFM XAUUSDc and must never become a broker executable BUY/SELL automatically.
- Existing Supabase pg_cron/pg_net background functions collect Gold API reference snapshots and evaluate price watches every 5 minutes. Verify actual run history and latest received quote in Supabase; successful scheduling alone does not guarantee fresh market prices.
- News module reads official US schedule and shows blackout periods for CPI, PPI, NFP, FOMC and additional supported releases. Calendar **does not provide verified actual/forecast automatically**. The PPI/CPI lab selects the nearest supported inflation event from the official calendar, not a hard-coded December 2026 date.
- On demand **Gold H1 retest research** uses existing `/api/market/gold/retest` Forex EODHD provider, if the current account supports intraday + delayed quotes. If permission, OHLC freshness or macro guard fails, it displays unavailability/WAIT (not fake data).
- On demand **IDX stock discovery** uses `/api/market/discover` with per-user cache, server-side EODHD and hard fundamental-quality filters. This is end-of-day, not real-time BEI.
- Expensive provider requests are mounted only after opening the corresponding mobile tab. Data and execution are separate: manual MT5 Mobile / broker verification.
- No subscription purchase, no broker automation, no transfer of secret token to the phone.

## Open limitations
- Local Windows MetaTrader 5 and HFM read-only bridge cannot run after the owner switches the laptop off. Remote independent spot has no HFM Bid/Ask, M5/M15 broker OHLC, slippage, stop-level, or broker orderbook; true HFM live entry requires a reliable always-on broker-authorized cloud data source or an always-on terminal.
- Serverless on-demand pages continue working while the laptop is off, provided Vercel/Supabase/providers are online. The UI does not itself poll for new signals while the phone browser is closed.
- News pre-release scores are scenario rules, NOT a measured win probability. Never treat forecast as actual.
- No real-money trading or subscriptions without explicit approval.

## Test & deploy
From `apps/web`: `npm ci && npm run test:market && npm run typecheck && npm run build`.
CI must pass. Check Vercel preview commit + Auth mobile routes. Compare Git trees against `9d3f97e`: no deleted subsystem.
After approval, explicitly build/release the *same audited production-based commit*; never replace production with unrelated preview-based branch.
