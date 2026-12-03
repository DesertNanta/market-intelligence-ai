# Saved BUY/SELL Signal Lifecycle — QC (PR #15)

**Date:** 2026-12-03  
**Base:** `feat/idx-tick-aligned-levels` (Draft PR #14; stacked on PR #2–#13).  
**Production:** Unchanged. No database migration, broker order, or scheduled worker.

## Motivation

Previously, a user could see automatic IDX/XAUUSD technical BUY/SELL entry–SL–TP levels but not preserve an issued plan for later comparison. Comparing prior recommendations using the latest recomputed signal is a source of **look-ahead bias** and can misrepresent an earlier trading decision.

## Delivery

- New authenticated, private/no-store `GET/POST/DELETE /api/market/signals` API for **user-owned saved EOD setup snapshots**, reused from existing `public.app_settings` table (RLS per owner and unique `(user_id, setting_key)` constraint verified via read-only Supabase catalog).
- `POST {action:"SAVE",market:"IDX"|"XAUUSD",symbol:"BBCA"|"XAUUSD"}` is **explicitly user-triggered**. For saving, the server fetches the real EODHD candles and **recomputes** the trade plan. No client-provided close, volume, entry, stop, target, P/L, or trade-plan payload is accepted.
- Only **BUY/SELL plans** with valid EOD provenance and no data-quality veto are saved. WAIT is not stored as a trade signal. IDX SELL remains **exit of already owned shares only**; XAUUSD SELL is hypothetical short research.
- Per-account record key `signalmonitorv1:IDX:BBCA:YYYY-MM-DD` or `signalmonitorv1:XAUUSD:XAUUSD:YYYY-MM-DD`; daily snapshot is **immutable** on duplicate save. Limit **40 snapshot records/account** with friendly explanation; no cross-account listing or write by user-provided `user_id`.
- `POST {action:"REVIEW",key}` fetches **only the saved symbol** once after explicit user action, and uses the first actual EOD candle *strictly later than* original issuance date. The **original plan and original prices remain unchanged**. If the next candle is not available, status remains pending with a last-checked timestamp.
- `inspectNextSessionOutcome` from PR #11 classifies next-candle range only: `NO_TRIGGER`, `ENTRY_RANGE_ONLY`, `TP1_RANGE_TOUCHED`, `TP2_RANGE_TOUCHED`, `STOP_RANGE_TOUCHED`, `AMBIGUOUS_INTRABAR`, `OPEN_GAP_UNPRICED`, `EXIT_ALERT_RANGE_TOUCHED`.
- A user-saved key is validated, then all reads/updates/deletes are also restricted with `eq("user_id", uid)`, where uid is sourced **only** from server-side `supabase.auth.getUser()`. Database RLS provides second protection.
- To limit accidental provider quota consumption, the server reuses a check performed within the previous 15 minutes. Data is **not** automatically refreshed, scheduled, or claimed to be live.
- UI: **Simpan sinyal** in the conditional plan section; **Riwayat rekomendasi** on /workspace/history with per-item status, prices, timestamps, refresh and confirmation before delete.
- The app never places actual stock/broker orders and does not assume that TP touched implies profit, order fill, or an automatic liquidation.

## No new database migration

Verified existing Supabase project `market-intelligence-ai` in `ap-southeast-1`, and `public.app_settings` has:
- RLS enabled;
- `app_settings_owner` policy scoped to `auth.uid() = user_id` for authenticated roles;
- unique `(user_id, setting_key)`;
- JSONB `setting_value`.

New records share the same table under a new key prefix, without overwriting the journal, watchlist or preferences keys. **No Production schema changes were performed.**

## Remaining limits and release QC

- [ ] GitHub Actions lint, TypeScript, Node market regression tests, Next build and private-runtime smoke PASS.
- [ ] Vercel Preview READY on **exact SHA**, unauthenticated signal endpoints return 401/private no-store.
- [ ] Owner logs in, creates BBCA/BBRI/TLKM snapshots on actual actionable EOD bias; check per-account isolation and duplicate save; XAUUSD only if EODHD entitlement exists.
- [ ] Owner tests that the same saved plan is kept intact after next-day quote; next EOD observation changes but no fabricated win rate.
- [ ] Review private-account snapshot cap and delete confirmation.
- [ ] Confirm independent corporate-action, broker fill and actual execution status before using data for financial decisions.

**Not implemented:** unattended monitoring/cron, broker bid/ask or order placement, authenticated live FX session feed, automatic notification, full-universe IDX scanner, portfolio P/L, ML performance forecast or real-time broker trade reconciliation. The application PRD is **not yet 100% complete**, even if CI passes.

The stacked PR remains Draft and **must not be merged/promoted to Production without the owner's review and acceptance of its dependencies**.
