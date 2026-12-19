"""Research-only audit linking hash-validated signal decisions to paper events.

This is a projection of immutable local journals, not a signal generator.
It never writes journal files, invents fills, or reveals full signal hashes.
"""
from __future__ import annotations

from datetime import datetime, timezone
from typing import Any

VERSION = "HFM_V2A_SIGNAL_PAPER_LIFECYCLE_V1"
CANDIDATE = "V2A_CANDIDATE_RESEARCH_ONLY"


def timestamp(value: str) -> datetime:
    dt = datetime.fromisoformat(value.replace("Z", "+00:00"))
    if dt.tzinfo is None:
        raise ValueError("Lifecycle timestamp harus timezone-aware.")
    return dt.astimezone(timezone.utc)


def audit_lifecycle(
    signals: list[dict[str, Any]],
    events: list[dict[str, Any]],
    paper_started_at_utc: str | None,
) -> dict[str, Any]:
    """Events/signals MUST already pass hash-chain + cohort validation."""
    candidates: dict[str, dict] = {}
    ignored_before_start = 0
    started = timestamp(paper_started_at_utc) if paper_started_at_utc else None
    for row in signals:
        if row.get("direction") not in ("BUY", "SELL"):
            continue
        if row.get("reason") != CANDIDATE:
            raise ValueError("Kandidat BUY/SELL tanpa alasan V2-A valid.")
        digest = row.get("hash")
        if not isinstance(digest, str) or len(digest) != 64:
            raise ValueError("Hash kandidat riset tidak valid.")
        if digest in candidates:
            raise ValueError("Hash kandidat riset berulang.")
        observed = timestamp(row["observedAtUTC"])
        closed = timestamp(row["candleClosedAtUTC"])
        if closed > observed:
            raise ValueError("Kandidat tercatat sebelum candle ditutup.")
        if started is None or observed < started:
            ignored_before_start += 1
            continue
        candidates[digest] = {
            "direction": row["direction"],
            "candleClosedAtUTC": closed.isoformat(),
            "observedAtUTC": observed.isoformat(),
            "state": "UNPROCESSED",
            "actionAtUTC": None,
            "latencySeconds": None,
            "paperExitAtUTC": None,
            "paperExitReason": None,
            "simulatedGrossRBeforeFeesSwaps": None,
            "_tradeId": None,
        }

    active_hash: str | None = None
    for row in events:
        kind = row.get("event")
        at = timestamp(row["atUTC"])
        if started is None or at < started:
            raise ValueError("Peristiwa paper sebelum cohort dimulai.")
        if kind in ("OPEN", "SKIP"):
            signal_hash = row.get("signalHash")
            if not isinstance(signal_hash, str) or signal_hash not in candidates:
                raise ValueError("Peristiwa paper tidak punya kandidat prospektif yang sah.")
            state = candidates[signal_hash]
            if state["state"] != "UNPROCESSED":
                raise ValueError("Satu kandidat diproses berulang.")
            observed = timestamp(state["observedAtUTC"])
            if at < observed:
                raise ValueError("Paper event mendahului observasi sinyal.")
            if kind == "OPEN":
                if active_hash is not None or state["direction"] != row.get("side"):
                    raise ValueError("Arah paper atau status posisi tidak konsisten.")
                state["_tradeId"] = row.get("tradeId")
                active_hash = signal_hash
            state["state"] = "OPEN" if kind == "OPEN" else "SKIPPED"
            state["actionAtUTC"] = at.isoformat()
            state["latencySeconds"] = round((at - observed).total_seconds(), 3)
            if kind == "SKIP":
                skip_reason = row.get("reason")
                if skip_reason not in ("MISSED_PROSPECTIVE_WINDOW", "INVALID_OR_DRIFTED_ENTRY"):
                    raise ValueError("Alasan SKIP paper tidak valid.")
                state["paperExitReason"] = skip_reason
        elif kind == "CLOSE":
            if active_hash is None:
                raise ValueError("CLOSE tidak memiliki OPEN yang cocok.")
            state = candidates[active_hash]
            if state["_tradeId"] != row.get("tradeId") or at <= timestamp(state["actionAtUTC"]):
                raise ValueError("CLOSE tidak cocok dengan posisi paper.")
            reason = row.get("reason")
            if reason not in ("SAMPLED_STOP_TOUCH", "SAMPLED_TARGET_TOUCH", "MAX_32_M15_ELAPSED"):
                raise ValueError("Penyebab CLOSE tidak valid.")
            gross = row.get("simulatedGrossRBeforeFeesSwaps")
            if not isinstance(gross, (int, float)) or isinstance(gross, bool):
                raise ValueError("R paper tidak valid.")
            state["state"] = "CLOSED"
            state["paperExitAtUTC"] = at.isoformat()
            state["paperExitReason"] = reason
            state["simulatedGrossRBeforeFeesSwaps"] = float(gross)
            active_hash = None
        else:
            raise ValueError("Event paper tidak dikenal.")

    all_rows = list(candidates.values())
    open_count = sum(c["state"] == "OPEN" for c in all_rows)
    closed_count = sum(c["state"] == "CLOSED" for c in all_rows)
    skipped_count = sum(c["state"] == "SKIPPED" for c in all_rows)
    waiting_count = sum(c["state"] == "UNPROCESSED" for c in all_rows)
    if open_count > 1 or open_count != int(active_hash is not None):
        raise ValueError("Rekonsiliasi posisi paper gagal.")
    sanitised = [
        {key: value for key, value in row.items() if not key.startswith("_")}
        for row in all_rows[-15:]
    ]
    return {
        "version": VERSION,
        "paperInitialized": started is not None,
        "prospectiveCandidates": len(candidates),
        "excludedBeforePaperStart": ignored_before_start,
        "open": open_count,
        "closed": closed_count,
        "skipped": skipped_count,
        "unprocessed": waiting_count,
        "recent": sanitised,
        "disclaimer": "Projection of post-start prospective research signals only; "
                      "OPEN/CLOSE are hypothetical sampled-quote events, not broker orders.",
    }
