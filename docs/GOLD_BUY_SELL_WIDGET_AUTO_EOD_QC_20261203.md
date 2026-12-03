# PR #19 — Visible XAUUSD BUY / SELL ratings without CSV or EODHD Forex entitlement

**Date:** 2026-12-03  
**Base:** Draft PR #18 (`feat/entry-readiness-idx-gold`) stacked on #17→...→#2  
**Release:** No `main` merge and no Production deployment pending user QC

## Root cause

Previously the Gold workspace displayed an interactive TradingView **chart**, but its **BUY/SELL trade-plan panel appeared only after** the user clicked “Analisis XAUUSD EOD” **and** EODHD successfully returned a valid historical daily candle series from `XAUUSD.FOREX`. If the EODHD subscription lacks Forex entitlement, the chart may still render but the internal recommendation and Entry/SL/TP do not. This is an intentional refusal to synthesize a plan from unavailable prices, but the UX made recommendations appear absent.

## Delivered

1. Immediately above the Gold chart and EOD analysis, render a separate official **TradingView Technical Analysis widget** for `OANDA:XAUUSD`. The provider's widget can display its own technical ratings **Strong Buy / Buy / Neutral / Sell / Strong Sell**, selectable for 15-minute, 1-hour, 4-hour and daily timeframes, **without CSV or EODHD API access**. Its visual result belongs to TradingView; the app **cannot read or forge iframe contents**, infer a numeric entry, capture bid/ask or silently convert it into its own trade verdict. Link to TradingView Technicals remains visible if the widget is blocked by a browser, network or provider.
2. Gold workspace now **automatically requests** its authenticated `/api/market/gold` and official `/api/market/macro` endpoints after opening the page. The existing “Periksa ulang sinyal XAUUSD” button permits an explicit new check, without CSV and without continuous polling.
3. If real EODHD history is available, show a clearly labeled **Market Intelligence AI EOD direction card** with computed **BUY / SELL / WAIT**, reference close/date, and the already-valid Entry, SL, TP1 and TP2 for BUY/SELL. Show separate macro status **EXECUTION BLOCKED** whenever official CPI/NFP/PPI/FOMC verification is incomplete or in blackout, even when technical bias is BUY/SELL.
4. On EODHD rejection, clearly state that the app **cannot publish numeric entry/SL/TP from that provider**, while TradingView's independent third-party technical rating remains accessible. No CSV, PAXG/futures substitution, fake quotes or guessed level. Errors and vendor permission failures are never described as profitable signals.
5. Keep the existing chart `OANDA:XAUUSD` and historical EOD Gold chart, audit, signal journal and manual broker-risks form unchanged; add no secret or database migration.
6. Unit tests for fixed official TradingView widget endpoint, trusted XAUUSD symbol, timeframe allowlist, no exposure of EODHD credentials and no invented trading levels.

## Provider references

- TradingView Technical Analysis widget: https://www.tradingview.com/widget-docs/widgets/symbol-details/technical-analysis/
- TradingView dynamic symbol support: https://www.tradingview.com/widget-docs/tutorials/iframe/build-page/dynamic-symbols/
- EODHD XAUUSD.FOREX documented instrument: https://eodhd.com/financial-summary/XAUUSD.FOREX

## QC steps

- [ ] GitHub Actions: API tests, Next.js lint, TS, full Node market tests, production build, private runtime smoke PASS on **exact final HEAD**.
- [ ] Vercel Preview READY on exact HEAD (earlier PR18 had build-rate-limit).
- [ ] Unauthenticated Gold, macro and stock APIs still return 401 with private no-store. The public TradingView embed does **not** expose Supabase or EODHD secrets.
- [ ] Signed-in browser: Gold page shows TradingView BUY/SELL panel and chart **before** independent EODHD result. Check all four interval selections and match the OANDA:XAUUSD provider technical rating on TradingView.
- [ ] If EODHD Forex is licensed: confirm exact EODHD close, date, BUY/SELL/WAIT direction, actual Entry SL TP and macro blackout. If not licensed: clearly display error, TradingView rating still accessible, **no numeric recommendation invented**.
- [ ] Test browser ad blockers, iframe restrictions and network failures: link to TradingView still accessible.
- [ ] Ensure Production unchanged and upstream Draft PRs #2→#18 are independently QC-approved before any release.

**Not solved:** automated broker-linked real-time XAUUSD price/short execution, tick-level indicator ratings, TradingView iframe rating extraction into our server, actual broker order fill, guaranteed profitable entry, verified provider Forex entitlement. A third-party Technical Analysis widget **is not** a machine-readable API and cannot supply validated Entry/SL/TP to the EODHD strategy. Do not claim the entire PRD has been delivered.
