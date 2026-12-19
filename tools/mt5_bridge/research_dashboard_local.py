"""Read-only local HFM V2-A research summaries for the personal web dashboard.

Fixed filenames under the existing MT5 bridge directory only. Validates SHA256
journal chains, source locks, and event consistency before returning a small,
whitelisted summary. NO historical source data or account identifiers are sent.
"""
from __future__ import annotations

import hashlib
import json
import math
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from research_monitor_health import build_monitor_health
from research_paper_analytics import calculate_paper_analytics
from research_signal_paper_lifecycle import audit_lifecycle
from research_paper_reliability import paper_reliability
from research_paper_exit_audit import audit_paper_exit

SYMBOL = "XAUUSDc"
FIRST_HASH = "0" * 64
MAX_JSONL_BYTES = 64 * 1024 * 1024
MAX_RECORDS = 120_000
MANIFESTS = {
    "forward": "HFM_XAUUSDc_V2A_forward_manifest.json",
    "signal": "HFM_XAUUSDc_V2A_signal_manifest.json",
    "paper": "HFM_XAUUSDc_V2A_paper_manifest.json",
}
JOURNALS = {
    "forward": "HFM_XAUUSDc_V2A_forward_bars.jsonl",
    "signal": "HFM_XAUUSDc_V2A_signal_decisions.jsonl",
    "paper": "HFM_XAUUSDc_V2A_paper_events.jsonl",
}
VERSIONS = {
    "forward": "HFM_V2A_FORWARD_JOURNAL_V1",
    "signal": "HFM_V2A_PROSPECTIVE_SIGNALS_V1",
    "paper": "HFM_V2A_PAPER_QUOTES_V1",
}
LOCKED = ("v2_research_signals.py", "backtest_v2_research.py",
          "audit_5y_history.py")


def _canonical(value: dict) -> bytes:
    return json.dumps(value, ensure_ascii=False, sort_keys=True,
                      separators=(",", ":"), allow_nan=False).encode("utf-8")


def _hash(value: bytes) -> str:
    return hashlib.sha256(value).hexdigest()


def _utc(value: Any) -> str:
    if not isinstance(value, str):
        raise ValueError("Timestamp jurnal bukan string.")
    dt = datetime.fromisoformat(value.replace("Z", "+00:00"))
    if dt.tzinfo is None:
        raise ValueError("Timestamp jurnal tanpa zona waktu.")
    return dt.astimezone(timezone.utc).isoformat()


def _safe_number(value: Any) -> float:
    if not isinstance(value, (int, float)) or isinstance(value, bool) or not math.isfinite(value):
        raise ValueError("Angka paper bukan finite.")
    return float(value)


def _manifest(root: Path, kind: str) -> dict | None:
    path = root / MANIFESTS[kind]
    if not path.is_file():
        return None
    if path.stat().st_size > 65536:
        raise ValueError("Ukuran manifest tidak wajar.")
    data = json.loads(path.read_text(encoding="utf-8"))
    if (not isinstance(data, dict) or data.get("version") != VERSIONS[kind]
            or data.get("symbol") != SYMBOL or data.get("broker") != "HFM"
            or data.get("tradeReady") is not False):
        raise ValueError(f"Identitas manifest {kind} tidak cocok.")
    return data


def _verify_source_lock(root: Path, manifest: dict) -> None:
    hashes = manifest.get("sourceFilesSHA256")
    if not isinstance(hashes, dict) or set(hashes) != set(LOCKED):
        raise ValueError("Daftar SHA strategi V2-A tidak valid.")
    for filename in LOCKED:
        path = root / filename
        if not path.is_file() or _hash(path.read_bytes()) != hashes[filename]:
            raise ValueError("File strategi V2-A berbeda dengan freeze. Jangan mengubah freeze.")


def _records(root: Path, kind: str):
    path = root / JOURNALS[kind]
    if not path.is_file():
        return
    if path.stat().st_size > MAX_JSONL_BYTES:
        raise ValueError(f"Jurnal {kind} terlalu besar untuk endpoint ini.")
    previous = FIRST_HASH
    with path.open("rt", encoding="utf-8") as source:
        for index, line in enumerate(source, 1):
            if index > MAX_RECORDS:
                raise ValueError("Batas jumlah catatan jurnal terlampaui.")
            try:
                row = json.loads(line)
                if not isinstance(row, dict):
                    raise ValueError("Objek JSONL wajib dictionary.")
                bare = dict(row)
                digest = bare.pop("hash")
                if (row.get("version") != VERSIONS[kind]
                        or row.get("symbol") != SYMBOL
                        or row.get("broker") != "HFM"
                        or row.get("prevHash") != previous
                        or digest != _hash(_canonical(bare))):
                    raise ValueError("Hash-chain/identitas tidak cocok.")
                previous = digest
                yield row
            except (KeyError, TypeError, ValueError, json.JSONDecodeError) as exc:
                raise ValueError(f"Jurnal {kind} gagal validasi pada baris {index}.") from exc


def read_dashboard(root: Path) -> dict:
    if not root.is_dir():
        raise ValueError("Folder penelitian HFM tidak tersedia.")
    source = _manifest(root, "forward")
    signal = _manifest(root, "signal")
    paper = _manifest(root, "paper")
    for kind, manifest in (("forward", source), ("signal", signal), ("paper", paper)):
        if manifest is None and (root / JOURNALS[kind]).exists():
            raise ValueError("Ada jurnal lokal tanpa manifest. Jangan menampilkan status palsu.")
    if source is None and (signal is not None or paper is not None):
        raise ValueError("Manifest forward tidak ada; sistem tidak boleh menebak data.")
    if paper is not None and signal is None:
        raise ValueError("Paper manifest tidak memiliki manifest sinyal.")

    forward_summary = {"initialized": source is not None, "freezeAtUTC": None,
                       "m15Bars": 0, "h1Bars": 0, "lastCapturedAtUTC": None}
    signal_summary = {"initialized": signal is not None, "startedAtUTC": None,
                      "total": 0, "BUY": 0, "SELL": 0, "WAIT": 0,
                      "lastDecision": None}
    paper_summary = {"initialized": paper is not None, "startedAtUTC": None,
                     "opens": 0, "closes": 0, "skipped": 0,
                     "openPosition": None, "lastEvent": None}
    if source is not None:
        _verify_source_lock(root, source)
        forward_summary["freezeAtUTC"] = _utc(source["frozenAtUTC"])
        if source.get("journalName") != JOURNALS["forward"]:
            raise ValueError("Nama jurnal forward tidak sesuai.")
        latest_by_tf = {}
        for row in _records(root, "forward"):
            tf = row.get("timeframe")
            if tf not in ("M15", "H1"):
                raise ValueError("Timeframe jurnal forward tidak dikenal.")
            opened = _utc(row["time"])
            if tf in latest_by_tf and opened <= latest_by_tf[tf]:
                raise ValueError("Urutan candle forward tidak valid.")
            latest_by_tf[tf] = opened
            forward_summary["m15Bars" if tf == "M15" else "h1Bars"] += 1
            captured = _utc(row["capturedAtUTC"])
            if forward_summary["lastCapturedAtUTC"] is None or captured > forward_summary["lastCapturedAtUTC"]:
                forward_summary["lastCapturedAtUTC"] = captured
    signal_rows: list[dict] = []
    if signal is not None:
        if (signal.get("journalName") != JOURNALS["signal"]
                or signal.get("strategySHA256") != source.get("sourceFilesSHA256")
                or signal.get("originalDataFrozenAtUTC") != source.get("frozenAtUTC")):
            raise ValueError("Manifest signal bukan satu cohort dengan data.")
        path = root / "forward_v2_signal_monitor.py"
        if not path.is_file() or signal.get("signalEngineSHA256") != _hash(path.read_bytes()):
            raise ValueError("Hash monitor sinyal berubah.")
        signal_summary["startedAtUTC"] = _utc(signal["startedAtUTC"])
        last_close = None
        for row in _records(root, "signal"):
            signal_rows.append(row)
            if row.get("tradeReady") is not False:
                raise ValueError("Keputusan sinyal bukan mode penelitian.")
            direction = row.get("direction")
            if direction not in ("BUY", "SELL", "WAIT"):
                raise ValueError("Arah keputusan tidak valid.")
            at_close = _utc(row["candleClosedAtUTC"])
            observed = _utc(row["observedAtUTC"])
            if (last_close is not None and at_close <= last_close) or observed < at_close:
                raise ValueError("Waktu keputusan forward tidak valid.")
            last_close = at_close
            reason = row.get("reason")
            if not isinstance(reason, str) or len(reason) > 90 or not reason.replace("_", "").isalnum():
                raise ValueError("Alasan sinyal tidak dikenal.")
            signal_summary[direction] += 1
            signal_summary["total"] += 1
            signal_summary["lastDecision"] = {
                "direction": direction, "reason": reason,
                "candleClosedAtUTC": at_close, "observedAtUTC": observed,
            }
    closed_trades: list[dict] = []
    paper_rows: list[dict] = []
    if paper is not None:
        if (paper.get("ledgerName") != JOURNALS["paper"]
                or paper.get("strategySHA256") != source.get("sourceFilesSHA256")
                or paper.get("signalEngineSHA256") != signal.get("signalEngineSHA256")
                or paper.get("signalMonitorStartedAtUTC") != signal.get("startedAtUTC")
                or paper.get("dataFrozenAtUTC") != source.get("frozenAtUTC")):
            raise ValueError("Paper cohort tidak sesuai dengan freeze/sinyal.")
        path = root / "paper_v2_quote_simulator.py"
        if not path.is_file() or paper.get("paperEngineSHA256") != _hash(path.read_bytes()):
            raise ValueError("Hash paper simulator berubah.")
        paper_summary["startedAtUTC"] = _utc(paper["startedAtUTC"])
        active: dict | None = None
        seen: set[str] = set()
        last_time = None
        for row in _records(root, "paper"):
            paper_rows.append(row)
            if row.get("tradeReady") is not False or row.get("brokerOrderSent") is not False:
                raise ValueError("Paper event tidak aman.")
            at = _utc(row["atUTC"])
            if last_time is not None and at < last_time:
                raise ValueError("Urutan peristiwa paper mundur.")
            last_time = at
            event = row.get("event")
            if event == "OPEN":
                side, signal_hash = row.get("side"), row.get("signalHash")
                if (active is not None or side not in ("BUY", "SELL")
                        or not isinstance(signal_hash, str)
                        or signal_hash in seen):
                    raise ValueError("Posisi paper ganda/duplikat.")
                entry = _safe_number(row["entryReference"])
                stop = _safe_number(row["stop"])
                target = _safe_number(row["target"])
                if not ((side == "BUY" and stop < entry < target)
                        or (side == "SELL" and target < entry < stop)):
                    raise ValueError("Level harga paper tidak konsisten.")
                if not isinstance(row.get("tradeId"), str):
                    raise ValueError("ID posisi paper tidak tersedia.")
                # The frozen paper engine persists timeoutAtUTC on OPEN.
                # Expose its exact deadline, never infer it from the last
                # signal decision (which may have changed since OPEN).
                timeout = row.get("timeoutAtUTC")
                if timeout is not None:
                    timeout = _utc(timeout)
                    if timeout <= at:
                        raise ValueError("Deadline paper sebelum OPEN.")
                risk = abs(entry - stop)
                recorded_risk = row.get("initialRiskPrice")
                if recorded_risk is not None:
                    recorded_risk = _safe_number(recorded_risk)
                    if recorded_risk <= 0 or abs(recorded_risk - risk) > 0.00001:
                        raise ValueError("Risiko awal paper tidak cocok dengan entry/stop.")
                seen.add(signal_hash)
                active = {"tradeId": row["tradeId"], "side": side,
                          "openedAtUTC": at, "entryReference": entry,
                          "stop": stop, "target": target,
                          "initialRiskPrice": risk, "timeoutAtUTC": timeout}
                paper_summary["opens"] += 1
                paper_summary["lastEvent"] = {"event": "OPEN", "atUTC": at,
                                              "side": side}
            elif event == "CLOSE":
                if active is None or row.get("tradeId") != active["tradeId"]:
                    raise ValueError("Penutupan paper tanpa posisi valid.")
                risk_result = _safe_number(row["simulatedGrossRBeforeFeesSwaps"])
                reason = str(row.get("reason", ""))[:80]
                if reason not in ("SAMPLED_STOP_TOUCH", "SAMPLED_TARGET_TOUCH",
                                  "MAX_32_M15_ELAPSED"):
                    raise ValueError("Alasan exit paper tidak valid.")
                paper_summary["closes"] += 1
                closed_trades.append({
                    "closedAtUTC": at, "side": active["side"],
                    "reason": reason, "grossRBeforeFeesSwaps": risk_result,
                })
                paper_summary["lastEvent"] = {
                    "event": "CLOSE", "atUTC": at, "reason": reason,
                    "grossRBeforeFeesSwaps": risk_result,
                }
                active = None
            elif event == "SKIP":
                s = row.get("signalHash")
                if not isinstance(s, str) or s in seen:
                    raise ValueError("SKIP signal duplikat.")
                seen.add(s)
                paper_summary["skipped"] += 1
                paper_summary["lastEvent"] = {"event": "SKIP", "atUTC": at}
            else:
                raise ValueError("Jenis peristiwa paper tidak dikenal.")
        paper_summary["openPosition"] = active

    paper_summary["analytics"] = calculate_paper_analytics(closed_trades)
    exit_audit = audit_paper_exit(paper_rows)
    if exit_audit["closedPositions"] != paper_summary["closes"]:
        raise ValueError("Jumlah audit keluar tidak sesuai paper ledger.")
    # Cross-journal lineage is derived only from already hash-validated rows.
    # No raw hash, account ID, or journal row is returned in the projection.
    lifecycle = audit_lifecycle(signal_rows, paper_rows, paper_summary["startedAtUTC"])
    if (lifecycle["open"] != paper_summary["opens"] - paper_summary["closes"]
            or lifecycle["closed"] != paper_summary["closes"]
            or lifecycle["skipped"] != paper_summary["skipped"]):
        raise ValueError("Jumlah lifecycle tidak cocok dengan paper ledger.")
    # Process evidence is best-effort, separate from immutable trade research.
    # It never authorizes a signal/order and never reports OS command lines.
    health = build_monitor_health(root, forward_summary, signal_summary, paper_summary)
    # Candidates waiting while one paper trade is OPEN are NOT implicitly
    # malfunctioning. Check the complete validated cohort, not recent[-15].
    consumed_hashes = {r["signalHash"] for r in paper_rows
                       if r["event"] in ("OPEN", "SKIP")}
    pending_times = [
        row["observedAtUTC"] for row in signal_rows
        if paper_summary["startedAtUTC"] is not None
        and row["direction"] in ("BUY", "SELL")
        and _utc(row["observedAtUTC"]) >= paper_summary["startedAtUTC"]
        and row["hash"] not in consumed_hashes
    ]
    reliability = paper_reliability(
        paper_summary, lifecycle, health["paper"], pending_times)
    return {
        "version": "HFM_V2_LOCAL_RESEARCH_DASHBOARD_V1",
        "source": "LOCAL_HFM_JSONL_ONLY",
        "broker": "HFM", "symbol": SYMBOL, "tradeReady": False,
        "generatedAtUTC": datetime.now(timezone.utc).isoformat(),
        "forward": forward_summary, "signal": signal_summary, "paper": paper_summary,
        "health": health, "lifecycle": lifecycle, "reliability": reliability,
        "exitAudit": exit_audit,
        "warnings": [
            "Data hanya dari file lokal; status monitor aktif tidak dapat dibuktikan dari file.",
            "BUY/SELL adalah hasil penelitian, bukan rekomendasi eksekusi.",
            "Paper R hanya gross simulasi quote tersampel, bukan laba rugi broker.",
        ],
    }
