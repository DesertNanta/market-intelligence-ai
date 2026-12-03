# PR #17 — Automatic IDX BUY Discovery + TradingView Interactive Charts

**Date:** 2026-12-03 (Asia/Makassar)  
**Stack:** branch `feat/automatic-buy-discovery-livecharts` from Draft PR #16, on #15–#2.  
**Release gate:** Do NOT merge to main or deploy Production without explicit owner QC and dependency approvals.

## User request

1. Application automatically suggests suitable IDX stock BUY candidates **without manually looking up or typing any ticker**.
2. Application displays a **live / dynamically updating chart** for IDX stocks and XAUUSD.

## Implementation — Discovery

- On opening `/workspace/stock` or `/workspace/scanner`, client fetches authenticated `GET /api/market/discover` automatically after sign-in. No CSV and no prerequisite saved watchlist.
- Server obtains Supabase user via `auth.getUser()`; returns private/no-store data. Caches latest results **in that user's own RLS-protected `app_settings` row** for 30 minutes to reduce API quotas on refresh. No new tables or migrations.
- **First choice:** EODHD official Screener API `/api/screener` filtered `exchange=jk`, `market_capitalization > 150m USD`, `avgvol_200d > 1m`, sorted by market cap descending and request limit 20. Validates actual response exchange, code, name, volume and market cap. Screener request costs **5 EODHD calls** and may require a higher paid plan. Does not claim to enumerate the full exchange.
- **Fallback only if Screener API is not licensed, unavailable, or network-fails:** an **explicitly labeled curated sample** of up to 8 Indonesian large listed companies: BBCA, BBRI, BMRI, BBNI, TLKM, ASII, ICBP, INDF. These are only ticker **candidates**, not automatic BUY recommendations and may change independently of exchange listings. Their BUY eligibility is calculated only after **genuine historical EODHD candles** are successfully downloaded. There are **no synthetic prices**. An invalid API token or 429 provider quota does **not** silently trigger fallback.
- At most **8 per-ticker candle queries** in batches of 2. This is a bounded research sample, **not** a full IDX universe scan or background scheduler. API may use 5+8 nominal calls on a cache miss; independent usage rates for EODHD should be monitored.
- The engine reuses the vetted IDX conditional plan: EMA20>EMA50, RSI14, ATR14, recent 30-session OHLC QC, stale EOD vetoes, and tick-aligned next-session breakout Entry/SL/TP. Additional filter: average 20-session share volume >=500k, indicative turnover close × volume >=Rp1bn/day, close >=Rp100, RSI14 <=72. Thresholds are *initial product heuristics*, not empirically optimized or guaranteed investability.
- Candidates with valid BUY conditional plan are sorted by a descriptive **0–100 priority SCORE**, computed from RVOL, EMA separation, RSI and indicative trading value; **this is NOT a predicted win probability**. Results show up to five names, ticker, date, Entry, SL, TP1/TP2, risk-veto summary and reason. If none qualifies, show a clear **no BUY candidate / WAIT** message. Rejected ticker statuses are transparent.
- Each recommended candidate can be selected to update the corresponding chart, or opened in full authenticated stock analysis. Scanner watchlist and optional CSV remain available.

## Implementation — Charts

- Standalone `MarketStreamingChart` component embeds the **official TradingView Advanced Chart widget** from fixed script `https://s3.tradingview.com/external-embedding/embed-widget-advanced-chart.js`.
- Validated symbol mapping: IDX stock is `IDX:BBCA`; OTC gold chart is `OANDA:XAUUSD`. XAUUSD chart renders **without EODHD.FOREX entitlement**; it is *third-party* data, not a substitute for the EODHD daily candle analysis or same-source entry/SL/TP.
- Chart appears in automatic BUY results (one selected symbol at a time), in detailed stock analysis, and in XAUUSD overview even before EODHD history analysis runs.
- Official TradingView widgets use exchange/provider **real-time or DELAYED quotes depending on exchange data license / availability**. The term "live chart" here means dynamically updated interactive chart, **not a guaranteed zero-delay/live tick feed**. TradingView documentation explicitly states exchange restrictions; EODHD EOD prices are non-real-time. Label this clearly beside the widget.
- Third-party chart may be blocked by browser network, ad-blocker, regional access, or provider rights. Provide deep link to TradingView and never infer a market condition from missing chart data. No TradingView token and no client exposure of EODHD_API_TOKEN.

### Sources (public provider docs)

- EODHD Screener API: https://eodhd.com/financial-apis/stock-market-screener-api
- TradingView Advanced Chart widget: https://www.tradingview.com/widget-docs/widgets/charts/advanced-chart/
- TradingView data licensing FAQ: https://www.tradingview.com/widget-docs/faq/data/
- TradingView dynamic symbol docs: https://www.tradingview.com/widget-docs/tutorials/iframe/build-page/dynamic-symbols/

## Technical QC

- [ ] GitHub API/web lint, TS, Node EOD tests, production build, private runtime smoke PASS.
- [ ] Screener fake-response tests validate correct JK ticker, exchange whitelist, dedupe, subscription 403 fallback, failed auth and 429 fail-closed. Do not expose token in response.
- [ ] Candidate ranking tests validate bullish signals, bearish WAIT, stale/recent-quality WAIT, volume/turnover filters, negative cases and top-five sorting.
- [ ] TradingView symbol mapping tests reject arbitrary symbols/scripts and use correct IDX and OANDA prefixes.
- [ ] Vercel Preview READY **at exact commit**; unauthenticated discovery API 401/private no-store, no public recommendations from private account.
- [ ] Owner logs into Preview, checks **source mode** (Screener vs curated sample), real BBCA/BBRI/TLKM EOD close/date, visual chart load of IDX and OANDA Gold, no mismatch hidden.
- [ ] Owner tests first load and 30-minute cache reuse, refresh, and that API daily credit budget does not exceed provider plan.
- [ ] Check TradingView widget exchange delay indicator for BEI and OTC XAUUSD: no guarantee it is live.

## Outstanding PRD / release limitations

Not done: all-listed-IDX full universe screening, independent fundamental/news/sector valuation, broker-linked real-time bid/ask, reliable licensed intraday IDX bars, broker order/position P/L, actual historical strategy calibration, account-level distributed rate limiter (RLS TTL reduces repeated calls but not simultaneous race), full automated monitoring/alerts, and deployment approved into main.

The user receives **automatic research candidates** rather than personalized financial suitability determinations; their budget, investment horizon, risk tolerance and position size are not inferred. No claim of guaranteed BUY profit.
