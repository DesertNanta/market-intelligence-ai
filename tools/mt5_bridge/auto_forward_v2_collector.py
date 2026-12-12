"""Continuous, strictly post-freeze HFM XAUUSDc OHLC collector.

Reads and appends to the existing V2-A forward journal using the ORIGINAL
frozen strategy hashes and the SAME exclusive lock as the manual collector.
The ONLY additional file is a separate, replaceable health heartbeat.

Never initializes a new freeze, edits the signal/paper cohorts, or sends orders.
Run as a foreground process from the ORIGINAL local MT5 research directory.
"""
from __future__ import annotations

import argparse
import json
import os
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from forward_v2_journal import (
    DEFAULT_JOURNAL, DEFAULT_MANIFEST, collect, utc,
)

LOCK_NAME = ".HFM_XAUUSDc_V2A_forward.lock"
HEALTH_NAME = "HFM_XAUUSDc_V2A_collector_health.json"
VERSION = "HFM_V2A_CONTINUOUS_COLLECTOR_HEALTH_V1"


def require_original_cohort(root: Path) -> None:
    if not (root / DEFAULT_MANIFEST).is_file():
        raise ValueError("Manifest forward asli tidak ada. Dilarang membuat freeze baru.")
    if not (root / DEFAULT_JOURNAL).is_file():
        raise ValueError("Jurnal forward asli tidak ditemukan; periksa folder penelitian.")


def write_health(root: Path, status: str, added: int = 0) -> None:
    """Atomic, bounded, non-secret sidecar. Not a trading readiness signal."""
    if status not in ("STARTING", "OK", "ERROR"):
        raise ValueError("Status collector tidak valid.")
    payload = {
        "version": VERSION,
        "broker": "HFM", "symbol": "XAUUSDc",
        "tradeReady": False, "process": "AUTO_FORWARD_COLLECTOR",
        "observedAtUTC": utc(datetime.now(timezone.utc)),
        "status": status, "lastCycleAddedRows": max(0, int(added)),
    }
    destination = root / HEALTH_NAME
    temporary = root / (HEALTH_NAME + f".{os.getpid()}.tmp")
    try:
        with temporary.open("x", encoding="utf-8") as handle:
            json.dump(payload, handle, ensure_ascii=False, separators=(",", ":"))
            handle.write("\n")
            handle.flush()
            os.fsync(handle.fileno())
        os.replace(temporary, destination)
    finally:
        temporary.unlink(missing_ok=True)


def run_cycle(mt5: Any, root: Path) -> dict:
    """The pre-existing forward collector performs all SHA/MT5/closed-bar QC."""
    require_original_cohort(root)
    return collect(mt5, root, root / DEFAULT_MANIFEST, root / DEFAULT_JOURNAL)


def main() -> None:
    parser = argparse.ArgumentParser(description="HFM frozen V2-A continuous closed bars; NO ORDERS")
    parser.add_argument("--interval-seconds", type=int, default=30)
    parser.add_argument("--once", action="store_true", help="QC one cycle only")
    args = parser.parse_args()
    if not 15 <= args.interval_seconds <= 600:
        raise SystemExit("Interval harus antara 15 dan 600 detik.")

    root = Path(__file__).resolve().parent
    try:
        require_original_cohort(root)
    except ValueError as exc:
        raise SystemExit(str(exc)) from exc

    lock_path = root / LOCK_NAME
    try:
        fd = os.open(lock_path, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600)
    except FileExistsError as exc:
        raise SystemExit(
            "Collector manual/otomatis sudah memegang lock atau lock lama tertinggal. "
            "Periksa proses terlebih dahulu; jangan hapus lock saat masih aktif."
        ) from exc

    mt5 = None
    try:
        os.write(fd, b"HFM read-only automatic forward collector\n")
        write_health(root, "STARTING")
        try:
            import MetaTrader5 as mt5_module
            mt5 = mt5_module
            terminal_path = os.environ.get("HFM_MT5_TERMINAL_PATH", "").strip()
            connected = mt5.initialize(path=terminal_path) if terminal_path else mt5.initialize()
            if not connected:
                raise ValueError("Terminal MT5 HFM tidak dapat dihubungkan.")
            last_report = None
            while True:
                try:
                    result = run_cycle(mt5, root)
                    write_health(root, "OK", result["addedRows"])
                    report = ("FORWARD_COLLECTOR_OK", result["addedRows"],
                              result["addedByTimeframe"])
                    if result["addedRows"] > 0 or last_report is None or last_report[0] != report[0]:
                        print(json.dumps({
                            "status": report[0], "newBars": report[1],
                            "byTimeframe": report[2], "tradeReady": False,
                        }, ensure_ascii=False), flush=True)
                    last_report = report
                except (OSError, ValueError, TypeError, KeyError, json.JSONDecodeError) as exc:
                    write_health(root, "ERROR")
                    print("AUTO FORWARD WAIT / ERROR:", str(exc)[:240], flush=True)
                    last_report = ("ERROR", 0, {})
                    if args.once:
                        raise SystemExit(1) from exc
                if args.once:
                    break
                time.sleep(args.interval_seconds)
        except KeyboardInterrupt:
            print("Collector otomatis dihentikan; data freeze tetap utuh.", flush=True)
        except (OSError, ValueError, ImportError) as exc:
            write_health(root, "ERROR")
            raise SystemExit("AUTO FORWARD GAGAL: " + str(exc)[:200]) from exc
    finally:
        if mt5 is not None:
            mt5.shutdown()
        os.close(fd)
        lock_path.unlink(missing_ok=True)


if __name__ == "__main__":
    main()
