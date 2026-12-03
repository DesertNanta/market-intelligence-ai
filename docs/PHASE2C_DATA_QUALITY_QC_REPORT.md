# Phase 2C.3 — OHLCV Data Quality Contract and QC

**Date:** 2026-12-03  
**Project:** Market Intelligence AI  
**State:** IMPLEMENTED IN BACKEND REPOSITORY / ISOLATED TESTS PASSED / NO MARKET INGESTION  
**QC scope:** Pure Python data-contract validation only. No hosted database migration, provider authorization, job activation, backfill, signals, or Phase 2D.

## Baseline and rationale

Phase 2C.1 deployed `market_data.market_candles` using native PostgreSQL 17 time partitioning. Phase 2C.2 deployed a private, operator-only partition procedure. On hosted Supabase, six monthly partitions (Nov 2026–Apr 2027) are present and secured, but no market price data has been written. A validation boundary is necessary before enabling *any future* market data adapter.

The approved architecture requires:
- Real provider provenance and correct symbol mapping (XAUUSD spot is distinct from PAXG).
- Rejection of impossible OHLC/volume values, unrecognized timeframes, naive timestamps, future/clock-skewed events.
- Distinction between provisional and finalized candles and between an idempotent retransmission and conflicting OHLC for the same key.
- No fabricated market prices, no accidental inference of current prices from synthetic CI fixtures.
- No automatic ingestion or trading decisions.

## Code deliverables

- `apps/api/app/candle_quality.py`: Pydantic v2 normalized `CandleCandidate`, immutable input contract, `review_candles()` pure function and machine-readable `CandleBatchReview` / `QualityIssue`.
- `apps/api/tests/test_candle_quality.py`: deterministic synthetic fixture tests.
- `.github/workflows/ci.yml`: adds `ruff check app tests` to Python CI and retains `pytest`, frontend lint, typecheck and build.

### Accepted fields and mappings

`CandleCandidate` matches `market_data.market_candles` input fields: `instrument_id`, `provider_id`, `timeframe`, `candle_time`, `open`, `high`, `low`, `close`, `volume`, `tick_volume`, `spread`, `is_closed`, `source_updated_at`, `received_at`, `source_reference`. The database's `is_valid` and any future quality/lineage metadata are *not* trusted from a raw provider payload; mapping and persistence logic is not yet implemented.

Schema constraints are mirrored using decimal-precision fields (NUMERIC 24,10 for OHLC; 28,8 volume; 20,10 spread), nullable nonnegative optional volume/ticks/spread, positive BIGINT IDs, finite positive prices, high/low logical bounds and nine allowed timeframe codes. `received_at` is required rather than silently defaulting to the wall clock.

All timestamps must have explicit offsets and are converted to UTC. Calendar-derived D1/W1/MN1 session alignment is deliberately NOT guessed: this belongs to a verified provider/exchange-calendar adapter later.

### Fail-closed batch gate

- Returns `UNAVAILABLE` for empty payloads, not synthetic prices.
- Returns `READY` only if at least one normalized row exists and there are no reported issues.
- Returns `REJECTED` if any row is invalid or suspicious; **the entire batch must be withheld from persistence**, even if some rows were individually valid.
- Rejects future candle start, future receipt, receipt before candle start (outside configured skew), provider update after receipt (outside skew), and optionally old delivery receipts if a policy supplies a maximum age.
- Does not automatically reject historical candle timestamps simply because they are old: historical backfill can be legitimate, subject to separate approval.
- Defaults to rejecting provisional/unclosed candles. A caller may explicitly allow them for a future carefully reviewed use case; this is not connected to any runtime API or DB writer now.
- Deduplicates exact economic candle content (ignores repeated arrival timestamp); distinguishes same-timestamp different provider data; flags conflicting same-key OHLC as `DUPLICATE_CONFLICT` with no silent overwrite.
- Emits only stable issue codes/indexes, not provider payload values or credentials.

These checks are **preliminary validation**, not a claim of provider-market correctness, authenticity, licensing, corporate-actions adjustment, session completeness, exchange calendars, liquidity screening, or latency guarantees.

## Test evidence

- [Phase 2C.3 first CI test run — SUCCESS](https://github.com/DesertNanta/market-intelligence-ai/actions/runs/47008639072): **46 tests passed** on GitHub CI Python 3.12 (44 new tests, two existing base tests).
- [Phase 2C.3 Ruff-enabled CI run](https://github.com/DesertNanta/market-intelligence-ai/actions/runs/47008725095): Python static lint and all 46 unit tests; record final run conclusion after completion.
- Test fixture data are purposefully synthetic, isolated, and never inserted in hosted Supabase or shown as live prices.

Coverage includes numeric overflows/NaN/Infinity/zero/negative volume, OHLC relationships, unknown timeframe and unknown fields, timezone-awareness and UTC normalization, exact replay, conflicting replay, multi-provider separation, full-batch rejection, suspicious clocks, explicit stale-delivery policy, historical candle acceptance, provisional policy, and privacy-safe error codes.

## Remaining issues and QC restrictions

1. **No provider adapter or real market ingestion yet.** Runtime source licensing, data freshness and provider normalization are unverified.
2. **No FastAPI endpoint/UI integration.** The code is pure and cannot be called from the browser as a market data service.
3. **No writes to Supabase.** No new SQL or migration is required for this stage, so no schema changes are approved or performed.
4. **No scheduled background jobs or automated retention.** The manual lifecycle procedure from Phase 2C.2 remains the only provisioner.
5. **No trading signal or quantitative strategy computations.** Decimal values are validated, not used to advise trading.
6. **No application-level service-role credentials.** Never put Supabase secret/service-role keys in the frontend or GitHub.
7. **Open security advisories:** Supabase leaked-password protection was disabled at prior audit. Prior FK index/advisor notes remain open; do not claim production-ready.
8. **PRD traceability:** the approved full PRD and 55-item matrix were not yet incorporated into the repository. This stage tracks architectural requirements identified in the Phase 2A audit, but does not claim full formal PRD sign-off.

## QC decision

**Proposed QC 2C.3: PASS for provider-neutral data quality contracts and isolated CI, with integration limitations documented.**  
The next gate may approve the **design-only** exploration of provider adapters, independent licence reviews, or separately bounded integration work. No actual ingestion or scheduler/Phase 2D runtime activation should be considered approved by this report alone.
