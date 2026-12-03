# Phase 2C.4 — Partition Health Monitoring & Notification Preview QC

**Date:** 2026-12-03  
**Project:** Market Intelligence AI; Supabase project `jsgpyklgsjdejziruszv` (`ap-southeast-1`)  
**Decision:** **DRY-RUN MONITORING DESIGN & ISOLATED TESTS PASS. NO LIVE ALERTING / SCHEDULING DEPLOYMENT.**

## User-approved limits

The user approved Phase 2C.4 **design and testing only**, explicitly prohibiting activation of a scheduler, automatic notifications, BEI/XAUUSD ingestion, historical backfill, trading signals, Phase 2D or any hosted Supabase changes prior to an additional QC gate.

This stage adds only GitHub repository code/tests/docs. No SQL migration or DB change was made.

## Architecture and file inventory

- `infra/db-tests/phase2c_partition_preflight.sql` — existing Phase 2C.3 read-only psql source. **Unmodified**.
- `apps/api/app/monitoring/__init__.py` — Python monitoring package.
- `apps/api/app/monitoring/partition_health.py` — pure report parser, four-level classification, dry-run notification preview and manual CLI.
- `apps/api/tests/test_partition_health.py` — 24 pytest cases.
- `infra/db-tests/fixtures/phase2c4_healthy_dec2026.txt` and `phase2c4_warning_mar2027.txt` — synthetic *partition-status* examples, no market prices.
- `.github/workflows/phase2c-monitor-preview-tests.yml` — offline Python validation with no schedule, notifications or Supabase credentials; read-only workflow token.
- `docs/PHASE2C4_MONITORING_DESIGN.md` — candidate monitoring policy, file usage instructions and activation restrictions.

### Boundary

```text
Existing manually collected read-only psql output
      -> locally supplied UTF-8 text file
      -> Python parser & freshness verifier
      -> HEALTHY / WARNING / CRITICAL / UNKNOWN
      -> JSON notification_preview (never transmitted)
      -> human review / separate QC before any integration
```

No database driver, HTTP/webhook client, email/Telegram sender, FastAPI public endpoint, scheduled task, queue, background process, retention job or provider ingest has been added.

## QC assertions and recorded evidence

**[Phase 2C.4 dedicated dry-run monitoring CI — SUCCESS](https://github.com/DesertNanta/market-intelligence-ai/actions/runs/47009796972)**

GitHub Actions validated:
- Ruff static analysis of monitor and tests: PASS.
- **24 dedicated pytest tests: PASS**.
- Healthy December 2026 example returned `HEALTHY` / exit 0, `send_enabled=false`.
- March 2027 forward-gap example marked May and June 2027 `MISSING_OR_UNSAFE`, returned `WARNING` / exit 2, `send_enabled=false`.
- No notification destination, sender or scheduling configured.

**[Main backend CI on first monitoring/test commit — SUCCESS](https://github.com/DesertNanta/market-intelligence-ai/actions/runs/47009666873)**

The main API CI ran **75 tests passed** including the new partition-health tests; both the Python lint and all other backend tests passed.

Other important tests include current/next-month CRITICAL, distant-month WARNING, malformed/missing/duplicated/contradictory status UNKNOWN, stale/forward-dated report UNKNOWN, deterministic dedup fingerprint, raw untrusted text not echoed, invalid timezone handling, and manual CLI exit codes.

## Freshness, priority, and limitations

| Classification | Initial rule |
|---|---|
| HEALTHY | Exactly four ordered months PASS, summary consistent, report fresh |
| CRITICAL | Current month or next month missing/unsafe |
| WARNING | Month +2/+3 missing/unsafe only |
| UNKNOWN | Report absent, invalid/contradictory/incomplete, too old or date mismatch |

Candidates: `MAX_REPORT_AGE=24h`, `CLOCK_SKEW=5m`. Each report is tagged using manually supplied, timezone-aware timestamps; **metadata authenticity is not cryptographically guaranteed**. Operators must not misrepresent a test fixture as current live monitoring. The dedup hash is stateless and does **not** suppress alerts itself.

Every preview explicitly has `send_enabled=false`, `mode=PREVIEW_ONLY`, and `destination=NOT_CONFIGURED`. This is a manually executable component, **not live monitoring or active alert delivery**.

## Hosted Supabase verification (read-only)

Post-test checks against hosted Supabase show:
- Project `ACTIVE_HEALTHY`; database PostgreSQL 17.12.
- Existing OHLCV parent and six monthly partitions for Nov 2026 through Apr 2027; all table RLS flags enabled.
- `market_data.market_candles` still has **0 records**.
- Existing migration history unchanged with exactly four versions: `20261203003730`, `20261203003740`, `20261203004513`, `20261203005659`.
- Health Advisor no findings.

These checks did not modify Supabase or execute stored procedures. The automated preview test uses synthetic fixture statuses only, not a production database connection.

## Outstanding QC gates before real monitoring or provider work

1. Choose alert delivery destination and explicit receiver permissions. No channel selected.
2. Design and approve read-only service identity, secure secret management, source attestation and authenticated reporting. No service-role key in frontend/repository.
3. Define allowable schedule, budgets/rate limits, persistent deduplication, retries, alert escalation and acknowledgements. Nothing is scheduled now.
4. Approve bounded live monitor tests with realistic operational failure scenarios and documented rollback/disable controls. A parser test alone is not an uptime SLO.
5. Maintain partition coverage before any backfill/ingestion authorization. No data-provider licensing or source freshness has been validated at this stage.
6. Carry over Supabase `auth_leaked_password_protection` warning and index advisor findings for separate review.

**QC result for scope:** Phase 2C.4 design, preview implementation, unit tests and isolated CI **PASS**. Live monitoring/notification activation **BLOCKED pending specific user QC**; Phase 2D remains **NOT STARTED**.
