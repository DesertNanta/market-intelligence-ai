"""Best-effort OS process evidence for local HFM research monitors.

Does NOT modify or signal existing signal/paper processes. Windows process
command lines are inspected locally, and only safe booleans are returned.
A name match does NOT prove the process uses the correct data folder or
that MT5 market access is healthy; the UI must say so explicitly.

Collector heartbeat gives independent evidence of a recently completed cycle.
All scanner failures fail to UNKNOWN rather than falsely claiming RUNNING.
"""
from __future__ import annotations

import json
import os
import re
import subprocess
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

HEALTH_FILE = "HFM_XAUUSDc_V2A_collector_health.json"
HEALTH_VERSION = "HFM_V2A_CONTINUOUS_COLLECTOR_HEALTH_V1"
LOCKS = {
    "collector": ".HFM_XAUUSDc_V2A_forward.lock",
    "signal": ".HFM_XAUUSDc_V2A_signal.lock",
    "paper": ".HFM_XAUUSDc_V2A_paper.lock",
}
SCRIPTS = {
    "collector": "auto_forward_v2_collector.py",
    "signal": "forward_v2_signal_monitor.py",
    "paper": "paper_v2_quote_simulator.py",
}

_SCAN_AT = 0.0
_SCAN_CACHE: dict[str, bool] | None = None


def scan_windows_processes() -> dict[str, bool] | None:
    """Observe Python script command lines via built-in Windows CIM (no psutil).

    No command-line details, process IDs, usernames or account data are returned.
    Failures/timeouts are UNKNOWN and are not treated as process absence.
    """
    global _SCAN_AT, _SCAN_CACHE
    if os.name != "nt":
        return None
    moment = time.monotonic()
    if moment - _SCAN_AT < 10.0:
        return _SCAN_CACHE
    script = (
        "$ErrorActionPreference='Stop';"
        "$items=@(Get-CimInstance Win32_Process -Filter "
        '\"Name=\'python.exe\' OR Name=\'pythonw.exe\'\" '
        "| ForEach-Object { $_.CommandLine });"
        "ConvertTo-Json -InputObject $items -Compress"
    )
    try:
        completed = subprocess.run(
            ["powershell.exe", "-NoProfile", "-NonInteractive", "-Command", script],
            capture_output=True, text=True, check=True, timeout=3,
            creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
        )
        lines = json.loads(completed.stdout)
        if not isinstance(lines, list):
            raise ValueError("CIM output unexpected.")
        if len(lines) > 5000:
            raise ValueError("CIM process result too large.")
        commands = [s for s in lines if isinstance(s, str) and len(s) < 8192]
        observed = {
            kind: any(
                re.search(r"(^|[/\\\s\"'])" + re.escape(filename) + r"(?=$|[\s\"'])",
                          command, flags=re.I)
                and (kind == "collector" or "--watch" in command)
                for command in commands
            )
            for kind, filename in SCRIPTS.items()
        }
    except (OSError, subprocess.SubprocessError, json.JSONDecodeError, ValueError):
        observed = None
    _SCAN_AT, _SCAN_CACHE = moment, observed
    return observed


def read_collector_heartbeat(root: Path, now: datetime) -> dict | None:
    path = root / HEALTH_FILE
    if not path.is_file():
        return None
    try:
        if path.stat().st_size > 8192:
            return None
        row = json.loads(path.read_text(encoding="utf-8"))
        stamp = row.get("observedAtUTC")
        if not isinstance(stamp, str):
            return None
        dt = datetime.fromisoformat(stamp.replace("Z", "+00:00"))
        if (dt.tzinfo is None or dt.astimezone(timezone.utc) > now
                or row.get("version") != HEALTH_VERSION
                or row.get("broker") != "HFM"
                or row.get("symbol") != "XAUUSDc"
                or row.get("process") != "AUTO_FORWARD_COLLECTOR"
                or row.get("tradeReady") is not False
                or row.get("status") not in ("STARTING", "OK", "ERROR")
                or not isinstance(row.get("lastCycleAddedRows"), int)
                or row["lastCycleAddedRows"] < 0):
            return None
        return {
            "lastHeartbeatAtUTC": dt.astimezone(timezone.utc).isoformat(),
            "heartbeatStatus": row["status"],
            "heartbeatFresh": (now - dt.astimezone(timezone.utc)).total_seconds() <= 120,
        }
    except (OSError, ValueError, TypeError, json.JSONDecodeError):
        return None


def build_monitor_health(
    root: Path, forward: dict, signal: dict, paper: dict,
    observed: dict[str, bool] | None = None,
    *, injected_scan: bool = False, now: datetime | None = None,
) -> dict[str, Any]:
    """'observed' is injected ONLY for deterministic offline unit tests."""
    current = (now or datetime.now(timezone.utc)).astimezone(timezone.utc)
    if not injected_scan:
        observed = scan_windows_processes()
    beat = read_collector_heartbeat(root, current)

    def one(name: str, last_record: str | None) -> dict:
        seen = None if observed is None else bool(observed.get(name, False))
        lock = (root / LOCKS[name]).is_file()
        status = ("UNKNOWN" if seen is None else
                  "PROCESS_MATCH" if seen and lock else
                  "UNVERIFIED" if seen else "NOT_OBSERVED")
        return {
            "status": status,
            "processMatched": seen,
            "lockPresent": lock,
            "lastRecordedAtUTC": last_record,
        }

    records = {
        "collector": one("collector", forward.get("lastCapturedAtUTC")),
        "signal": one("signal",
                      (signal.get("lastDecision") or {}).get("observedAtUTC")),
        "paper": one("paper", (paper.get("lastEvent") or {}).get("atUTC")),
    }
    records["collector"]["lastHeartbeatAtUTC"] = (
        beat["lastHeartbeatAtUTC"] if beat else None)
    records["collector"]["heartbeatFresh"] = (
        beat["heartbeatFresh"] if beat else False)
    records["collector"]["heartbeatStatus"] = (
        beat["heartbeatStatus"] if beat else None)
    return {
        "mode": "WINDOWS_PROCESS_EVIDENCE_READ_ONLY",
        "bridge": {"status": "RESPONDING"},
        **records,
        "disclaimer": (
            "PROCESS_MATCH hanya mendeteksi nama proses dan file lock di PC ini; "
            "tidak membuktikan loop MT5 sehat atau kecocokan folder data. "
            "UNKNOWN berarti pemeriksaan proses tidak tersedia."
        ),
    }
