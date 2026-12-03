# Phase 2C.4 — Partition Health Monitor (Preview-Only)

**Date:** 2026-12-03  
**Status:** DESIGN / DRY-RUN IMPLEMENTATION; ONLY manual preview and isolated tests are approved.  
**Target:** Market Intelligence AI; Supabase PostgreSQL 17 in `ap-southeast-1`.  
**Safety boundary:** No scheduler, outbound email/Telegram/webhook, real-data ingestion, backfill, signal engine, new SQL migration, or hosted Supabase changes.

## Why this exists

Stage 2C.3 introduced a read-only preflight SQL report for the **current UTC month and the following three months**. This stage interprets a *saved* report, checks its freshness and completeness, assigns an operator-facing severity, and constructs a **notification preview object**. It does not query Supabase or communicate with external services.

Flow:

```text
Approved manual psql preflight (existing 2C.3 query, privileged operator)
    -> saved psql output file
    -> local Python evaluator (no credentials / network)
    -> status + dedup key + notification_preview JSON
    -> human QC gate (NOT SENT)
```

The source preflight SQL remains `infra/db-tests/phase2c_partition_preflight.sql`. This Phase 2C.4 stage **does not edit that SQL** or introduce any new schema objects.

## Implemented files

- `apps/api/app/monitoring/partition_health.py`: deterministic parser + severity rules + CLI.
- `apps/api/app/monitoring/__init__.py`: monitoring package initialization.
- `apps/api/tests/test_partition_health.py`: unit tests for status, stale/malformed/conflicting output, no-send behavior, dedup fingerprint, CLI exit codes and isolation.
- `infra/db-tests/fixtures/phase2c4_healthy_dec2026.txt`: synthetic partition *status* report, **not** sample market prices.
- `infra/db-tests/fixtures/phase2c4_warning_mar2027.txt`: simulated future gap (May/June 2027 missing).
- `.github/workflows/phase2c-monitor-preview-tests.yml`: tests the isolated parser and CLI with Python 3.12, Ruff, pytest. GitHub Actions workflow has only `push`, `pull_request`, `workflow_dispatch`, and `contents: read`. No `schedule`, Supabase keys, DB connections, or notification transports.

## Health policy (initial candidate, requires QC review)

| Status | Rule | Preview behavior |
|---|---|---|
| `HEALTHY` | Four ordered monthly results PASS, consistent summary, current snapshot | No alert suggested |
| `WARNING` | Month +2 or +3 is missing/unsafe, while current and next month are safe | Preview operator warning |
| `CRITICAL` | Current or next month is missing/unsafe | Preview urgent operator alert |
| `UNKNOWN` | Report missing, oversized, malformed, contradictory, incomplete, wrong months, stale, or future-dated | Fail closed; never show HEALTHY |

Freshness rules: report observation must be timezone-aware and **no older than 24 hours** at evaluation time, with up to **5 minutes of positive clock skew**. `as_of` must belong to the observation's UTC calendar month. The operator must provide the `as_of` timestamp used by the SQL query and its actual observation timestamp; the program **cannot cryptographically prove** this metadata came from Supabase, so these checks are guardrails, not authenticated proof of freshness.

Notification preview properties:

- `mode: PREVIEW_ONLY`
- `send_enabled: false` **always**
- `would_notify_if_approved: true` for non-healthy reports
- `destination: NOT_CONFIGURED`
- `subject`, `body` with status and reason codes, not raw untrusted report contents
- `dedup_key` is a deterministic hash of status, month and issues. It is **not** a persistent notification history or a working deduplication service.

The JSON is printed to **stdout only**. The CLI returns exit status 0 for HEALTHY, 2 for all other evaluated outcomes. This enables manual QC/script assertions without sending anything. Invalid arguments/file access may exit through argparse, and no database writes occur.

## How to reproduce the preview manually

Run from `apps/api` using Python 3.12+ (for Windows, use the local virtual environment python executable):

```powershell
# From the repository's apps/api folder:
.\.venv\Scripts\python.exe -m app.monitoring.partition_health `
  --report ..\..\infra\db-tests\fixtures\phase2c4_healthy_dec2026.txt `
  --as-of 2026-12-03T00:00:00Z `
  --observed-at 2026-12-03T01:00:00Z `
  --checked-at 2026-12-03T01:05:00Z
```

This is a **historical test scenario**, not a current live reading. Use the archived fixture with the provided test timestamps only. To evaluate a real authorized preflight report later, supply its actual captured output and true observation time, but **do not connect a new scheduler or API key without approval**.

## Security and failure model

1. The evaluator has **no database connector, email, webhook, social notification, timer or background worker**.
2. The upstream SQL remains `BEGIN READ ONLY`; this stage reads only the already-exported text.
3. Missing/inconsistent monthly rows or summary, stale data and unexpectedly formatted input result in `UNKNOWN` rather than a misleading green status.
4. Browser `anon`/`authenticated` privileges, the private `market_data` schema, and the admin `ensure_candle_months` procedure are unchanged.
5. Malformed untrusted report content is **not copied verbatim** into human-readable alerts. Notification previews include controlled reason codes.
6. There is no retry loop, no autoscaling, no 24/7 monitoring and no alert delivery.
7. Do **not** interpret a successful test against a synthetic status fixture as permission to deploy a provider or trust its market prices.

## Evidence and next QC

- Phase 2C.3 preflight isolated test: https://github.com/DesertNanta/market-intelligence-ai/actions/runs/47009164850
- Phase 2C.4 preview CI: https://github.com/DesertNanta/market-intelligence-ai/actions/workflows/phase2c-monitor-preview-tests.yml
- Main API tests also exercise the Phase 2C.4 module through `.github/workflows/ci.yml`.

**Phase 2C.4 proposed scope QC:** accept only the *dry-run design and tested preview module*. Future delivery options (email/Telegram/etc.), persistent dedup state, operator authentication, hosting, least-privilege database connection, schedule frequency, alert escalation and notification retention each need separate design/approval. No such features have been activated.

## Live Supabase change boundary

No Phase 2C.4 Supabase SQL is created or applied. Hosted migration history must remain unchanged:
`20261203003730`, `20261203003740`, `20261203004513`, `20261203005659`.

Market candles remain empty. Backend `/health` and Phase 1 Auth are not modified by the monitoring preview module.
