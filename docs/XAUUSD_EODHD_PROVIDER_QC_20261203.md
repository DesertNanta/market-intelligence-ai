# XAUUSD Spot Reference — CSV-free EOD Provider QC

**Date:** 2026-12-03  
**Branch:** `feat/xauusd-eod-no-csv`  
**Base:** Draft PR #5 chain (#5→#4→#3→#2) · no Production deployment.

## Grounded provider support

EODHD explicitly lists **`XAUUSD.FOREX`** as "Gold Spot US Dollar" and documents EOD support for Forex instruments. This is a **vendor spot-gold reference** (an OTC series), **not** broker-executable spot XAUUSD, PAXG crypto, COMEX GC futures, or a consolidated all-venues price.

- Official vendor instrument catalog: https://eodhd.com/financial-summary/XAUUSD.FOREX
- Official forex symbols listing: https://eodhd.com/financial-apis/list-supported-forex-currencies
- Official EOD endpoint: https://eodhd.com/financial-apis/api-for-historical-data-and-volumes

No extra token is generated. The existing **server-only** `EODHD_API_TOKEN` is used from authenticated `/api/market/gold` when the account plan permits this symbol. The provider may return unavailable/permission responses if not entitled; the app must display that and never invent a fallback quote.

## Features

- `fetchXauusdDailyCandles()` calls only the fixed vetted `/api/eod/XAUUSD.FOREX` endpoint, requests up to 750 calendar days, validates original OHLC/date order, caps payload, enforces no future EOD bars.
- The **raw OTC volume is intentionally discarded** and always returned `null` since OTC spot does not have one consolidated global traded-share volume. No RVOL fabricated.
- `analyzeGoldEod()` computes close change, EMA20/50/200, RSI14, ATR14, and data freshness using genuine daily candles. USD per troy ounce is explicit; no Rupiah conversion.
- Authenticated route returns daily and derived weekly bars, existing anomaly flags, weekend-aware weekday-coverage candidate dates, confirmed fractal SMC research and EOD report; no data is stored.
- A new user-initiated **XAUUSD EOD** analysis panel renders a historical candlestick chart, indicators, quality status and caveats; existing *broker CSV* workbench remains available as an optional, separately labeled comparison.
- It deliberately **does not** include: real-time spot quotes, broker/MT5 bid-ask/spread, DXY, US10Y, economic-event veto for CPI/NFP/FOMC, news, FX volume signals, authorized trading, backtesting, or BUY/SELL predictions. State is always research-only WAIT.

## QC plan

- [ ] GitHub CI API, lint, typecheck, all market tests including XAUUSD mock provider failures, build and private-route smoke.
- [ ] Vercel Preview READY.
- [ ] Unauthorized `/api/market/gold` returns `401 AUTH_REQUIRED`, private no-store.
- [ ] Real authenticated Preview user clicks **Analisis XAUUSD EOD**; record provider permission/availability, EOD date and reference quote. If plan denies this market, mark `PROVIDER_ENTITLEMENT_REQUIRED`, **not** PASS.
- [ ] Confirm quote against independent authorized historical XAUUSD spot source at the same provider cut-off and unit before accepting it as validated.
- [ ] Review unique gold spot session calendar rather than reusing IDX calendars; verify broker spread and macro risk separately before any trading signal claim.

No data-migration, paid API plan upgrade, credential copying, broker order, Redis worker, or main merge.
