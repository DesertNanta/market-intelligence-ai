"""Read-only Phase 4.3 paper reliability heuristics from verified journals.

No MT5 calls, no broker orders, no file writes, no process signalling.
PROCESS_MATCH is only weak OS evidence; absence of a new ledger event is
not proof of a hung simulator while a paper position is being observed.
"""
from __future__ import annotations

from datetime import datetime, timezone
from typing import Any

VERSION = "HFM_V2A_PAPER_RELIABILITY_V1"


def _instant(value: str) -> datetime:
    when = datetime.fromisoformat(value.replace("Z", "+00:00"))
    if when.tzinfo is None:
        raise ValueError("Waktu reliabilitas harus berzona.")
    return when.astimezone(timezone.utc)


def paper_reliability(
    paper: dict[str, Any],
    lifecycle: dict[str, Any],
    paper_process: dict[str, Any],
    pending_signal_times: list[str],
    now: datetime | None = None,
) -> dict[str, Any]:
    """Inputs must already be SHA-validated + cross-journal reconciled.

    pending_signal_times are prospective, unconsumed BUY/SELL observations
    derived from all validated signal rows, not the truncated UI recent list.
    """
    current = (now or datetime.now(timezone.utc)).astimezone(timezone.utc)
    initialised = paper.get("initialized") is True
    process = paper_process.get("status")
    if process not in ("PROCESS_MATCH", "UNVERIFIED", "NOT_OBSERVED", "UNKNOWN"):
        raise ValueError("Status proses paper tidak terverifikasi.")
    active = paper.get("openPosition")
    if active is not None and not initialised:
        raise ValueError("Posisi paper tanpa cohort.")
    if len(pending_signal_times) != lifecycle.get("unprocessed"):
        raise ValueError("Jumlah kandidat yang belum diproses tidak cocok.")

    oldest = min((_instant(s) for s in pending_signal_times), default=None)
    if oldest is not None and oldest > current:
        raise ValueError("Kandidat paper tercatat di masa depan.")
    pending_age = max(0, int((current - oldest).total_seconds())) if oldest else None
    deadline = None
    past_deadline = None
    if active is not None and active.get("timeoutAtUTC") is not None:
        deadline = _instant(active["timeoutAtUTC"])
        if deadline <= _instant(active["openedAtUTC"]):
            raise ValueError("Deadline paper tidak logis.")
        if current >= deadline:
            past_deadline = int((current - deadline).total_seconds())

    flags: list[str] = []
    if not initialised:
        state = "UNINITIALIZED"
    else:
        if process == "NOT_OBSERVED":
            flags.append("PAPER_PROCESS_NOT_OBSERVED")
        elif process in ("UNKNOWN", "UNVERIFIED"):
            flags.append("PAPER_PROCESS_UNVERIFIED")
        if active is not None:
            if past_deadline is not None:
                flags.append("OPEN_PAST_DEADLINE")
            if pending_signal_times:
                flags.append("CANDIDATES_WAITING_DURING_OPEN")
        elif pending_signal_times and pending_age is not None and pending_age >= 60:
            flags.append("UNPROCESSED_WITHOUT_OPEN")
        elif pending_signal_times:
            flags.append("NEW_CANDIDATES_PENDING")
        if "OPEN_PAST_DEADLINE" in flags or "PAPER_PROCESS_NOT_OBSERVED" in flags or "UNPROCESSED_WITHOUT_OPEN" in flags:
            state = "ATTENTION"
        elif "PAPER_PROCESS_UNVERIFIED" in flags:
            state = "UNVERIFIED"
        else:
            state = "OBSERVING"

    return {
        "version": VERSION,
        "mode": "READ_ONLY_JOURNAL_AND_PROCESS_EVIDENCE",
        "status": state,
        "paperProcessStatus": process,
        "openPositionPresent": active is not None,
        "openDeadlineAtUTC": deadline.isoformat() if deadline else None,
        "openDeadlineOverdueSeconds": past_deadline,
        "unprocessedCandidates": len(pending_signal_times),
        "oldestUnprocessedAtUTC": oldest.isoformat() if oldest else None,
        "oldestUnprocessedAgeSeconds": pending_age,
        "blockedByOpenPosition": active is not None and bool(pending_signal_times),
        "flags": flags,
        "disclaimer": (
            "Read-only heuristics: PROCESS_MATCH does not prove MT5 loop health. "
            "WAIT/OPEN may persist on stale quotes; no broker orders or forced paper CLOSE."
        ),
    }
