"""Read-only audit of hypothetical paper CLOSE economics from SHA-validated journals.

This is arithmetic verification of the recorded sampled quote/assumed exit,
NOT verification of historical broker ticks, order fills, or net P&L.
The frozen simulator and append-only JSONL files are never modified.
"""
from __future__ import annotations

import math
from datetime import datetime, timezone
from typing import Any

VERSION = "HFM_V2A_PAPER_EXIT_AUDIT_V1"
REASONS = ("SAMPLED_STOP_TOUCH", "SAMPLED_TARGET_TOUCH", "MAX_32_M15_ELAPSED")


def stamp(raw: str) -> datetime:
    dt = datetime.fromisoformat(raw.replace("Z", "+00:00"))
    if dt.tzinfo is None:
        raise ValueError("Timestamp paper harus memiliki zona waktu.")
    return dt.astimezone(timezone.utc)


def number(raw: Any) -> float:
    if not isinstance(raw, (int, float)) or isinstance(raw, bool) or not math.isfinite(raw):
        raise ValueError("Harga/R audit CLOSE tidak valid.")
    return float(raw)


def audit_paper_exit(events: list[dict[str, Any]], max_recent: int = 15) -> dict:
    """Only use records already verified with paper manifest, SHA chain and lineage."""
    if not isinstance(max_recent, int) or max_recent < 1 or max_recent > 50:
        raise ValueError("Batas riwayat audit di luar rentang.")
    active: dict | None = None
    history: list[dict] = []
    from collections import Counter
    counts: Counter[str] = Counter()
    last_event_time: datetime | None = None
    for event in events:
        event_name = event.get("event")
        at = stamp(event["atUTC"])
        if last_event_time is not None and at < last_event_time:
            raise ValueError("Urutan event paper tidak valid.")
        last_event_time = at
        if event_name == "SKIP":
            if event.get("reason") not in ("MISSED_PROSPECTIVE_WINDOW", "INVALID_OR_DRIFTED_ENTRY"):
                raise ValueError("Alasan SKIP tidak sah.")
            continue
        if event_name == "OPEN":
            if active is not None:
                raise ValueError("Dua posisi OPEN bersamaan.")
            side = event.get("side")
            if side not in ("BUY", "SELL"):
                raise ValueError("Arah paper tidak valid.")
            entry = number(event["entryReference"])
            stop = number(event["stop"])
            target = number(event["target"])
            if not ((side == "BUY" and 0 < stop < entry < target) or
                    (side == "SELL" and 0 < target < entry < stop)):
                raise ValueError("Level OPEN tidak konsisten.")
            risk = abs(entry - stop)
            claimed_risk = event.get("initialRiskPrice")
            if claimed_risk is not None and abs(number(claimed_risk) - risk) > 0.00001:
                raise ValueError("Initial risk tidak cocok dengan entry/stop.")
            deadline = event.get("timeoutAtUTC")
            deadline_dt = stamp(deadline) if deadline is not None else None
            if deadline_dt is not None and deadline_dt <= at:
                raise ValueError("Deadline tidak boleh mendahului OPEN.")
            active = {
                "id": event.get("tradeId"), "side": side, "openedAtUTC": at,
                "entry": entry, "risk": risk, "stop": stop, "target": target,
                "deadline": deadline_dt,
            }
            if not isinstance(active["id"], str) or not active["id"]:
                raise ValueError("ID posisi tidak tersedia.")
            continue
        if event_name != "CLOSE" or active is None or event.get("tradeId") != active["id"]:
            raise ValueError("CLOSE tidak memiliki posisi OPEN yang cocok.")
        if at <= active["openedAtUTC"]:
            raise ValueError("CLOSE harus setelah OPEN.")
        reason = event.get("reason")
        if reason not in REASONS:
            raise ValueError("Alasan CLOSE tidak valid.")
        gross_r = number(event["simulatedGrossRBeforeFeesSwaps"])
        exit_quote = event.get("exitQuoteObserved")
        assumed = event.get("exitPriceAssumed")
        arith_verified = exit_quote is not None and assumed is not None
        if (exit_quote is None) != (assumed is None):
            raise ValueError("Bukti harga CLOSE hanya sebagian.")
        if arith_verified:
            exit_quote = number(exit_quote)
            assumed = number(assumed)
            if min(exit_quote, assumed) <= 0:
                raise ValueError("Harga keluar harus positif.")
            expected_r = ((assumed - active["entry"]) if active["side"] == "BUY"
                          else (active["entry"] - assumed)) / active["risk"]
            if not math.isclose(expected_r, gross_r, abs_tol=1.1e-6, rel_tol=0):
                raise ValueError("Hasil R CLOSE tidak sesuai entry/exit/risiko.")
            # Direction of the frozen simulator's assumed adverse slippage.
            if (active["side"] == "BUY" and assumed > exit_quote + 1e-8) or (
                active["side"] == "SELL" and assumed < exit_quote - 1e-8
            ):
                raise ValueError("Asumsi slippage exit menguntungkan secara keliru.")
            if reason == "SAMPLED_STOP_TOUCH":
                reached = exit_quote <= active["stop"] if active["side"] == "BUY" else exit_quote >= active["stop"]
                if not reached:
                    raise ValueError("Alasan stop tidak sesuai quote exit.")
            if reason == "SAMPLED_TARGET_TOUCH":
                reached = exit_quote >= active["target"] if active["side"] == "BUY" else exit_quote <= active["target"]
                if not reached:
                    raise ValueError("Alasan target tidak sesuai quote exit.")
        if reason == "MAX_32_M15_ELAPSED" and active["deadline"] is not None and at < active["deadline"]:
            raise ValueError("Timeout CLOSE sebelum deadline.")
        if reason == "MAX_32_M15_ELAPSED" and active["deadline"] is None:
            arith_verified = False

        elapsed = round((at - active["openedAtUTC"]).total_seconds(), 3)
        history.append({
            "side": active["side"],
            "openedAtUTC": active["openedAtUTC"].isoformat(),
            "closedAtUTC": at.isoformat(),
            "holdingSeconds": elapsed,
            "entryReference": active["entry"],
            "initialRiskPrice": active["risk"],
            "stop": active["stop"],
            "target": active["target"],
            "exitQuoteObserved": exit_quote,
            "exitPriceAssumed": assumed,
            "reason": reason,
            "grossRBeforeFeesSwaps": round(gross_r, 6),
            "arithmeticVerified": arith_verified,
        })
        counts[reason] += 1
        active = None
    verified = sum(row["arithmeticVerified"] for row in history)
    return {
        "version": VERSION,
        "mode": "LOCAL_HASH_CHAINED_PAPER_EVENTS_READ_ONLY",
        "closedPositions": len(history),
        "arithmeticVerifiedCloses": verified,
        "insufficientEvidenceCloses": len(history) - verified,
        "reasonCounts": {reason: counts[reason] for reason in REASONS},
        "recent": history[-max_recent:],
        "disclaimer": (
            "Arithmetic-check of sampled-quote hypothetical paper CLOSE only. "
            "No verified broker fills, intrapoll quote path, commissions, swaps or net PnL."
        ),
    }
