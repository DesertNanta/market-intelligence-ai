# Phase 2C.5 — Secure Monitoring Integration: Attested Offline Report & Channel Preview

**Date:** 2026-12-03  
**Scope:** REPORT SOURCE CONTRACT + INTEGRITY/AUTHENTICATION PROTOTYPE + EMAIL/TELEGRAM PREVIEWS  
**Status:** IMPLEMENTED AS OFFLINE DESIGN/TEST ARTIFACT. **NOT CONNECTED TO LIVE DATABASE OR NOTIFICATIONS.**

## Approval and non-negotiable boundaries

The user approved Phase 2C.5 design/testing but explicitly prohibited:
- enabling any scheduler or automatic reporting;
- sending email, Telegram or other automatic notifications;
- BEI/XAUUSD provider ingestion, historical backfill, market signals;
- changing hosted Supabase, credentials/roles, grants, tables or migrations;
- progressing to Phase 2D without another QC approval.

The new Python code, tests, and GitHub Actions operate **offline**. The runner gets a random *throwaway test-only* key. It is unrelated to Supabase API keys. No real secrets are committed.

## Trust boundary and source authenticity — precise claims

**Existing Phase 2C.3:** an operator with approved DB access can run the read-only SQL `infra/db-tests/phase2c_partition_preflight.sql` and capture its output. Phase 2C.4 parses that saved output.

**New Phase 2C.5:** a separate offline signer reads the saved text and creates a JSON attestation sidecar with:
- `version=1`;
- fixed trusted source *label* `supabase:jsgpyklgsjdejziruszv:phase2c3-partition-preflight`;
- fixed key ID `phase2c5-manual-v1`;
- `as_of_utc` and `observed_at_utc` timestamps supplied by the operator;
- `report_sha256` of the exact UTF-8 saved report;
- HMAC-SHA256 over the canonical serialized manifest fields.

A verifier uses an independently configured HMAC key and compares tags in constant time, validates project/source and key IDs against locally trusted constants, verifies exact report bytes and checks timestamps before evaluating Phase 2C.4 health semantics.

**HMAC attests to the holder of the signing key, not to Supabase itself.** A person with the key could sign an invented report or lie about the database time. There is **no** live read-only service identity, direct DB connection, signed PostgreSQL result, key-management service, persistent anti-replay state or proof of origin in this stage. These are future security gates. It would be inaccurate to call these results a real-time/production-authenticated Supabase monitoring system.

Authenticated but stale reports are classified `UNKNOWN` by existing Phase 2C.4 freshness checks. Tampered or unsigned reports, wrong project/source, wrong key, malformed JSON, duplicate JSON keys, oversized input and incorrect key ID fail closed as `UNKNOWN` with `source_verified=false`.

HMAC keys are read only from the private server/operator environment variable `P2C5_REPORT_HMAC_KEY_B64`, decoded as Base64 and required to be at least 32 random bytes. Never store this key in a GitHub repository, `NEXT_PUBLIC_*` variable, browser, message/chat, database row, notification text, or fixture. The CI test generates an ephemeral key for its own single run; **there is no deployment or real key provisioning here**.

## Implementation and code paths

- `apps/api/app/monitoring/attested_preview.py`: offline sidecar signing, strict attestation verification, `HEALTHY/WARNING/CRITICAL/UNKNOWN` integration, and channel-specific previews.
- `apps/api/tests/test_attested_preview.py`: positive and adversarial tests including tampering, source spoofing, invalid HMACs, stale output, unauthorized channels, no outbound clients and CLI flow.
- `.github/workflows/phase2c5-attestation-tests.yml`: GitHub Actions *push/PR/manual* offline workflow. No schedule trigger, no Supabase access, no email/Telegram send steps.
- Earlier Phase 2C.3/2C.4 files, migrations and Supabase security policies are unchanged.

### Channel contracts: previews, NOT transmission

| Channel | Human-readable fields | Credentials / recipients | Transport implementation |
|---|---|---|---|
| Email | `email_subject`, `email_body`, common `body` | `email_to=NOT_CONFIGURED` | **None** |
| Telegram | `telegram_text`, `telegram_parse_mode=plain`, common `body` | `telegram_chat_id=NOT_CONFIGURED` | **None** |

Both preview objects include `mode=PREVIEW_ONLY`, `send_enabled=false` and `would_notify_if_approved`. A preview's `dedup_key` describes a potential incident; **no persistent dedup or actual notification history exists**. No SMTP account, bot token, email address, chat ID, API URL, webhook, HTTP client or sender has been configured.

### Manual offline test usage

From `apps/api`, after securely supplying a **test-only** 32-byte HMAC key via a private environment variable (do **not** paste any key into chat or commit it):

```powershell
# Example with the historical 2026-12-03 fixture (NOT live DB data).
.\.venv\Scripts\python.exe -m app.monitoring.attested_preview attest `
  --report ..\..\infra\db-tests\fixtures\phase2c4_healthy_dec2026.txt `
  --as-of 2026-12-03T00:00:00Z `
  --observed-at 2026-12-03T01:00:00Z `
  --output signed_report.json

.\.venv\Scripts\python.exe -m app.monitoring.attested_preview preview `
  --report ..\..\infra\db-tests\fixtures\phase2c4_healthy_dec2026.txt `
  --attestation signed_report.json `
  --channel email --checked-at 2026-12-03T01:04:00Z
```

This illustrative CLI will **refuse to run without the configured key**. The output file contains a signature but **not** the signing secret. The report input and attestation must be captured/protected appropriately. The simulated clock values are for tests; do not represent them as a live reading. A fresh report should be collected only through a separately approved trusted DB read process.

The `attest` subcommand creates the sidecar; the `preview` subcommand checks it before interpreting the report. The checker exits 0 for verified HEALTHY, 2 for all other states, and reports generic auth failures rather than copying untrusted raw input into alerts.

## QC evidence

Dedicated GitHub Actions: [Phase 2C.5 offline attestation and preview tests](https://github.com/DesertNanta/market-intelligence-ai/actions/workflows/phase2c5-attestation-tests.yml).

The isolated suite tests integrity, source identity checks, wrong/absent keys, deterministic HMAC for identical input, JSON tampering/duplicate fields, malformed preflight, stale health reports, email and Telegram preview formats, non-send guarantees and CLI flows. The workflow additionally checks a temporary-key signed healthy email preview, signed warning Telegram preview and rejection of a tampered report. **No outbound message is sent**.

## Future production trust architecture (proposal only; NOT implemented)

1. Choose an isolated **read-only database principal** scoped to approved catalog queries. Enforce DB network restrictions / SSL and credential rotation. Do not casually use full Supabase service-role/bypass-RLS credentials.
2. Run the already-approved read-only SQL in a separately authorized, audited process. Capture DB time and project identity from that authenticated session; do not trust end-user text metadata alone.
3. Sign the resulting immutable report inside a trusted controlled signer using a server-side secret manager (not frontend or PR workflows). Consider asymmetric signatures or separate per-source keys if crossing trust domains.
4. Verify signed reports at a separately privileged service boundary, with freshness, version, key rotation, persistent replay detection, and rate limits.
5. Approve recipients and destination controls; test channel previews against sanitized notification schemas. Only under **another QC** consider actual dispatch, scheduler, escalation, retries and durable acknowledgements.
6. Preserve failure-as-UNKNOWN semantics and auditing. Production monitoring must have alert delivery reliability/latency measurements, not just unit tests.
7. Carry forward the Leaked Password Protection warning, role-based API/RLS testing, and FK index performance advisor items.

Sources:
- https://supabase.com/docs/guides/getting-started/api-keys
- https://supabase.com/docs/guides/database/postgres/row-level-security

## QC decision boundary

**Ready for Phase 2C.5 offline design/testing QC.** Approval of the preview source and HMAC trust model would **not** activate notifications or allow Supabase configuration, provider ingestion, backfill, signals, scheduled jobs or Phase 2D. Those changes need their own explicit design and approval.
