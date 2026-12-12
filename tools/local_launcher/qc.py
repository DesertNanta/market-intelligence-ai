"""Read-only Windows self-test for the local Market Intelligence research workspace.

No secrets, no orders, no journal writes, no automatic changes.
Synthetic/offline-testable and safe during an OPEN paper position.
"""
from __future__ import annotations

from datetime import datetime, timezone
import json
import sys
import urllib.error
import urllib.request

from launcher import (
    get_config, read_json, STATUS_FILE, supervisor_is_fresh,
    is_local_port_open,
)

SERVICES = ("collector", "signal", "paper", "bridge", "intraday", "web")


def fetch_local_json(port: int, resource: str) -> dict:
    if port not in (8765, 8766):
        raise ValueError("Only fixed local HFM ports are supported")
    with urllib.request.urlopen(
        f"http://127.0.0.1:{port}{resource}", timeout=6,
    ) as response:
        if response.status != 200:
            raise ValueError("Endpoint did not return HTTP 200")
        raw = response.read(1024 * 1024 + 1)
    if len(raw) > 1024 * 1024:
        raise ValueError("Local response too large")
    data = json.loads(raw)
    if not isinstance(data, dict):
        raise ValueError("Local response is not an object")
    return data


def iso_age_seconds(value: str) -> float:
    at = datetime.fromisoformat(value.replace("Z", "+00:00"))
    if at.tzinfo is None:
        raise ValueError("Timestamp timezone missing")
    return (datetime.now(timezone.utc) - at.astimezone(timezone.utc)).total_seconds()


def examine(cfg: dict, status: dict | None,
            snapshot: dict | None, research: dict | None,
            observer: dict | None, web_listening: bool) -> list[tuple[str, str, str]]:
    findings: list[tuple[str, str, str]] = []

    def record(name: str, ok: bool, reason: str, level: str = "WAIT") -> None:
        findings.append((name, "PASS" if ok else level, reason))

    record("Folder riset/website", bool(cfg.get("researchDir") and cfg.get("webDir")),
           "Folder asli dikonfigurasi")
    current = supervisor_is_fresh(status)
    record("Supervisor", current,
           "Heartbeat lokal segar" if current else "Tidak ada heartbeat supervisor aktif.")
    services = status.get("services", {}) if isinstance(status, dict) else {}
    for service in SERVICES:
        row = services.get(service) if isinstance(services, dict) else None
        owned = isinstance(row, dict) and row.get("ownedByLauncher") is True
        running = owned and row.get("state") == "RUNNING" and row.get("exitCode") is None
        record(service, running, "Owned RUNNING" if running else
               "Belum RUNNING atau proses ini eksternal; periksa STATUS")
    quote = snapshot.get("quote") if isinstance(snapshot, dict) else None
    qvalid = isinstance(quote, dict) and all(
        isinstance(quote.get(v), (int, float)) and not isinstance(quote.get(v), bool)
        for v in ("bid", "ask", "tickAgeSeconds")
    ) and quote["bid"] > 0 and quote["ask"] > quote["bid"] and (
        -5 <= quote["tickAgeSeconds"] <= 15)
    snap_valid = bool(
        isinstance(snapshot, dict) and snapshot.get("status") == "LIVE" and
        snapshot.get("brokerVerified") is True and
        snapshot.get("symbol") == "XAUUSDc" and
        snapshot.get("mode") == "LOCAL_READ_ONLY" and qvalid
    )
    if snap_valid:
        try:
            snap_valid = -5 <= iso_age_seconds(snapshot["generatedAt"]) <= 15
        except (KeyError, ValueError, TypeError):
            snap_valid = False
    record("Harga HFM LIVE", snap_valid,
           "Quote, broker dan timestamp tervalidasi" if snap_valid else
           "Quote gagal validasi/STALE; jangan jadikan dasar entry")
    health = research.get("health") if isinstance(research, dict) else None
    collector = health.get("collector") if isinstance(health, dict) else None
    collector_ok = (isinstance(collector, dict) and
                    collector.get("status") == "PROCESS_MATCH" and
                    collector.get("heartbeatFresh") is True and
                    collector.get("heartbeatStatus") == "OK")
    record("Collector heartbeat", collector_ok,
           "PROCESS_MATCH + heartbeat OK" if collector_ok else "Heartbeat perlu diperiksa")
    observer_ok = bool(isinstance(observer, dict) and
        observer.get("version") == "HFM_INTRADAY_OBSERVER_V1" and
        observer.get("tradeReady") is False and
        observer.get("mode") == "LOCAL_READ_ONLY" and
        observer.get("symbol") == "XAUUSDc" and
        observer.get("journalIntegrity") == "SHA256_VERIFIED_ON_START_AND_APPEND")
    if observer_ok:
        try:
            observer_ok = (-5 <= iso_age_seconds(observer["checkedAtUTC"]) <= 45 and
                           observer.get("dataReady") is True)
        except (KeyError, TypeError, ValueError):
            observer_ok = False
    record("Intraday observer", observer_ok,
           "LOCAL_READ_ONLY + jurnal tervalidasi + sumber segar" if observer_ok else
           "Observer belum tersambung dengan data valid")
    record("Website localhost", web_listening,
           "Next.js port 3000 mendengar" if web_listening else
           "Next.js port 3000 tidak dapat diakses")
    # Explicitly keep strategy readiness separate from infrastructure.
    findings.append(("Kelayakan entry real", "NOT_READY_FOR_LIVE",
                     "Belum ada validasi expectancy/biaya/forward lengkap"))
    return findings


def run() -> int:
    print("=== MARKET INTELLIGENCE AI: OPERATIONAL QC (READ ONLY) ===")
    try:
        cfg = get_config()
    except (ValueError, OSError, KeyError, TypeError) as exc:
        print("FAIL konfigurasi:", str(exc)[:180])
        return 2
    status = read_json(STATUS_FILE)
    def safe(port: int, path: str) -> dict | None:
        try:
            return fetch_local_json(port, path)
        except (OSError, ValueError, KeyError, TypeError,
                TimeoutError, urllib.error.URLError):
            return None
    snapshot = safe(8765, "/v1/snapshot")
    research = safe(8765, "/v1/research")
    observer = safe(8766, "/v1/intraday")
    findings = examine(cfg,status,snapshot,research,observer,is_local_port_open(3000))
    for name, state, description in findings:
        print(f" {state:<18} {name:<23} {description}")
    failed = [row for row in findings if row[1] == "WAIT"]
    print("\nHasil infrastruktur:", "PERLU QC LANJUTAN" if failed else "PASS pada waktu pemeriksaan")
    print("Tidak ada order, perubahan jurnal, atau klaim profit.")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(run())
