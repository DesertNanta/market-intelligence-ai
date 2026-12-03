# Phase 2C.5 — Secure Monitoring Attestation & Channel Preview QC

**Audit date:** 2026-12-03  
**Project:** Market Intelligence AI — Supabase project `jsgpyklgsjdejziruszv`, `ap-southeast-1`  
**Decision:** **PASS WITH LIMITATIONS — OFFLINE MONITORING SOURCE ATTESTATION AND NOTIFICATION PREVIEWS ONLY.**

## Authorization and scope

The user approved Phase 2C.5 **design and testing** for secure monitoring integration (report source, authentication, notification channel previews), while expressly prohibiting scheduling, automatic notification dispatch, BEI/XAUUSD ingestion, backfill, generated trading signals, live Supabase changes, and Phase 2D before further QC.

**No new database migrations, runtime services, credentials, Supabase grants/policies, network connections or notification providers were activated.**

## Code and design artifacts in GitHub

| Resource | Purpose |
|---|---|
| `apps/api/app/monitoring/attested_preview.py` | Offline HMAC-SHA256 signing of saved report text, verification against fixed expected source/key ID, and email/Telegram preview formatting |
| `apps/api/tests/test_attested_preview.py` | 39 dedicated cases covering authenticated text, tampering, type/key/source rejection, freshness, unsupported channels and CLI |
| `.github/workflows/phase2c5-attestation-tests.yml` | No-schedule and read-only GitHub Actions test workflow with ephemeral random HMAC key; no Supabase credentials or outbound notification tools |
| `docs/PHASE2C5_SECURE_MONITORING_DESIGN.md` | Trust model, boundaries, CLI examples, deployment blockers and proposed future production plan |
| Existing Phase 2C.3 preflight and Phase 2C.4 health evaluator | Retained unchanged; output remains four-month read-only partition status |

### Trust model and precise limitations

The signer creates a sidecar manifest containing the trusted project/source **label**, trusted key ID, UTC observation/as-of timestamps, the report's SHA-256 hash, and HMAC-SHA256 of canonical manifest metadata. The HMAC key must be at least 32 bytes and is read via private environment variable `P2C5_REPORT_HMAC_KEY_B64`, **not committed to Git**. The test workflow generates a fresh disposable key and discards it when finished. Fixed expected source label:

`supabase:jsgpyklgsjdejziruszv:phase2c3-partition-preflight`

The verifier checks exact source/key ID, strict manifest fields, typed version, length bounds, hexadecimal digest format and constant-time signature comparison before invoking Phase 2C.4 freshness/severity logic. Failed verification yields `UNKNOWN` and `source_verified=false`. Signed yet stale reports are `UNKNOWN` despite valid HMAC. Alerts contain controlled reason/status messages rather than verbatim untrusted text.

**Crucial distinction:** This is a **manually attested saved report**, NOT a database-authenticated collector. Possession of an HMAC key proves only which trust domain signed the content; the signer could still sign fabricated data or inaccurate timestamps. There is no key management service, trusted database principal, verified live collection process, durable replay protection or scheduler at this stage. A signed historical test fixture cannot be represented as a fresh live Supabase health check.

## Channel-specific preview contracts

| Channel | Preview fields | Destination | Sending enabled |
|---|---|---|---|
| Email | `email_to`, `email_subject`, `email_body` | `NOT_CONFIGURED` | **False** |
| Telegram | `telegram_chat_id`, `telegram_text`, `telegram_parse_mode=plain` | `NOT_CONFIGURED` | **False** |

Both include `mode=PREVIEW_ONLY`, `would_notify_if_approved`, generic `subject/body` and `send_enabled=false`. No SMTP/Telegram SDK, provider URL, bot token, webhook, chat ID, user email address, relay, queue or background worker was added. No notification was sent.

A `dedup_key` inherited from Phase 2C.4 is only a deterministic incident fingerprint; it is **not** a persistent anti-duplicate delivery mechanism or alert ledger.

## Test evidence

**Dedicated Phase 2C.5 workflow:** [SUCCESS, 39 tests passed](https://github.com/DesertNanta/market-intelligence-ai/actions/runs/47010527528).

Verified in GitHub Actions:
- Ruff: **all checks passed**.
- `pytest -q tests/test_attested_preview.py`: **39 passed**.
- Ephemeral-key signing plus verified `HEALTHY` email preview: PASS; send flag false.
- Ephemeral-key signing plus verified `WARNING` Telegram preview: PASS; send flag false.
- Tampering with saved report after signing yields `UNKNOWN` / source not verified: PASS.
- Wrong project/source, wrong key ID, wrong/missing signing key, wrong tag/digest, invalid schema/timestamp, duplicate JSON fields, expired (but signed) report and unsupported channels: tested.
- Previous Phase 2C.4 source remains in main API tests; no modifications to the Python monitoring endpoint surface or existing FastAPI routes.

**Main repository CI:** [SUCCESS on updated monitoring test commit](https://github.com/DesertNanta/market-intelligence-ai/actions/runs/47010527610).

The dedicated workflow has `push`, `pull_request`, `workflow_dispatch` triggers only; no `schedule` event. The workflow token is `contents: read`. No Supabase API key/database credential, signing key or notification provider credential is stored in committed source. Tests do not touch Supabase or send external messages.

## Read-only hosted Supabase verification

After repository changes, the hosted Supabase project was independently checked **without mutation**:

| Check | Result |
|---|---|
| Project state / PostgreSQL version | `ACTIVE_HEALTHY` / 17.12 |
| `market_data.market_candles` | 0 rows |
| Monthly child partitions | 6 (Nov 2026–Apr 2027) |
| Existing RLS flags | Enabled |
| Applied migrations | Exactly 4, unchanged |
| Supabase Health Advisor | No findings |

Recorded migration versions still:
1. `20261203003730` — `phase2b_market_master`
2. `20261203003740` — `phase2b_user_workspace`
3. `20261203004513` — `phase2c_market_candles`
4. `20261203005659` — `phase2c_candle_partition_lifecycle`

Phase 2C.5 executed read-only Supabase catalog/status queries only; no extra partitions or SQL procedures were invoked.

## Open risks and future QC stages

- **Live source authentication unavailable.** Design and independently QC a tightly restricted *read-only* collector with an approved principal, trusted timestamps, proper project/source identity and secure transport before claiming production monitoring. Do **not** put full-privilege Supabase keys into frontend or CI.
- **Manual signing is not database proof.** A production-grade scheme must cryptographically bind a trusted collector to captured DB data, rotate keys, manage secrets and prevent/report replayed results.
- **No notification recipients or channels configured.** Any eventual email or Telegram dispatch requires explicit permission, recipient verification, opt-out/privacy controls, failure retries, budget/cost limits and escalation policy.
- **No scheduling or monitoring automation.** The current code runs solely when explicitly executed with local files. This does not establish monitoring availability.
- **No market-data provider contracts, ingestion, backfill, quantitative signals or Phase 2D.**
- Supabase leaked-password protection warning and index advisor observations remain separate unresolved carryovers, with no remediation in this stage.

## QC decision

**Phase 2C.5 offline design, signed saved-report integrity checks, source-label verification, channel-specific notification previews and automated isolated tests: PASS.**

**Not approved:** direct Supabase collection, deployed monitoring service, scheduler, automatic message dispatch, ingestion, backfill, trading signals, or Phase 2D.

A subsequent QC may authorize building a **read-only collector design/prototype in disposable infrastructure**. That approval would not automatically authorize connecting it to production Supabase or sending messages. Maintain explicit scope-by-scope approvals.
