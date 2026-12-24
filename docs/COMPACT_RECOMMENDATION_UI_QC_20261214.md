# Compact Gold and IDX recommendation UI — 14 Dec 2026

## User-facing behavior
Decision Desk and both dedicated asset pages prioritize BUY/SELL/WAIT or eligible stock tickers with Entry, SL and TP. Everything else is collapsed by default under native *details* controls. Stock `?q=` deep links expand individual-symbol analysis.

## Safety and provenance
- Gold direction and Entry/SL/TP reuse the existing HFM MT5 four-timeframe validity plus official-news `displayGate`. The main summary never displays stale prices or numeric entry plans while WAIT. All potential BUY/SELL labels are RESEARCH ONLY; no automatic order, balance, password or user account is transmitted to MT5.
- IDX recommendations come exclusively from the existing `report.topBuys` eligibility path (technical, fundamental, liquidity and EOD quality), with clear BUY BERSYARAT · EOD. No promotion of WATCH or missing-fundamental candidates to BUY. Date of the source EOD is visible, without invented current trade prices.
- Extended technical indicators, company financial ratios, source audit, reject funnel, watch-only candidates, Gold observer & M5 diagnostics, calendar of macro events, Gold V2-A paper and research logs remain accessible in closed `details` for auditing.
- The TradingView third-party iframe still mounts only after explicit *Tampilkan chart* interaction. The market-data workers and immutable HFM V2-A journals are untouched by this frontend-only change.

## QA
Run tests for simple default overview, entry gate and EOD provenance, build, and Windows smoke. Keep Draft PR #39 unmerged and do not interrupt an open paper session. No new paid data subscription and no real trade.
