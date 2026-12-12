"""HFM V2-A prospective PAPER QUOTE SAMPLING (not broker trading).

Consumes only signals actually recorded by the prospective signal monitor.
Creates a NEW, separately frozen paper cohort. May open simulated positions
only from NEW, recently observed BUY/SELL research candidates with a
simultaneously fresh HFM quote. Exit observations are sampled live quotes,
NOT actual fills, and can miss intrapoll stop/target touches.

Never touches old Dec 4 data-forward manifest or old strategy code. Never
connects to order APIs, account positions or market order placement.
"""
from __future__ import annotations

import argparse
import json
import math
import os
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any

from bridge import SYMBOL, read_snapshot
from forward_v2_journal import (
    DEFAULT_MANIFEST as DATA_MANIFEST, PREVIOUS_HASH, canonical,
    ensure_broker, lock_source_hashes, parse, sha256, utc,
)
from forward_v2_signal_monitor import (
    MANIFEST_NAME as SIGNAL_MANIFEST, JOURNAL_NAME as SIGNAL_JOURNAL,
    read_decisions,
)

VERSION = "HFM_V2A_PAPER_QUOTES_V1"
MANIFEST_NAME = "HFM_XAUUSDc_V2A_paper_manifest.json"
LEDGER_NAME = "HFM_XAUUSDc_V2A_paper_events.jsonl"
LOCK_NAME = ".HFM_XAUUSDc_V2A_paper.lock"
REFERENCE_SLIPPAGE_POINTS = 10
STOP_ATR = 1.75
TARGET_R = 2.0
MAX_M15_BARS_OPEN = 32
SIGNAL_MAX_DELAY_SECONDS = 45
QUOTE_MAX_AGE_SECONDS = 15
MAX_QUOTE_DRIFT_ATR = 0.25


def exact_quote(snapshot: dict) -> tuple[float, float] | None:
    if snapshot.get("status") != "LIVE":
        return None
    quote = snapshot.get("quote")
    if not isinstance(quote, dict):
        return None
    try:
        bid = float(quote["bid"])
        ask = float(quote["ask"])
        age = float(quote["tickAgeSeconds"])
    except (ValueError, TypeError, KeyError):
        return None
    if (not all(math.isfinite(x) for x in (bid, ask, age))
            or not 0 < bid < ask or age < -5 or age > QUOTE_MAX_AGE_SECONDS):
        return None
    return (bid, ask)


def load_ledger(path: Path) -> tuple[list[dict], str, dict | None, set[str]]:
    records, digest, active, seen = [], PREVIOUS_HASH, None, set()
    if not path.is_file():
        return records, digest, active, seen
    for line_number, line in enumerate(path.read_text(encoding="utf-8").splitlines(), 1):
        try:
            item = json.loads(line)
            bare = dict(item)
            stored_hash = bare.pop("hash")
            if (bare["prevHash"] != digest or
                    stored_hash != sha256(canonical(bare).encode("utf-8")) or
                    bare["version"] != VERSION or bare["symbol"] != SYMBOL or
                    bare["tradeReady"] is not False):
                raise ValueError("Hash atau identitas tidak cocok.")
            action = bare["event"]
            if action == "OPEN":
                if active is not None or bare["signalHash"] in seen:
                    raise ValueError("Posisi ganda atau sinyal diulang.")
                if bare["side"] not in ("BUY", "SELL"):
                    raise ValueError("Arah posisi tidak valid.")
                seen.add(bare["signalHash"])
                active = item
            elif action == "CLOSE":
                if active is None or bare["tradeId"] != active["tradeId"]:
                    raise ValueError("CLOSE tanpa OPEN yang cocok.")
                active = None
            elif action == "SKIP":
                if bare["signalHash"] in seen:
                    raise ValueError("Sinyal terproses berulang.")
                seen.add(bare["signalHash"])
            else:
                raise ValueError("Tipe event tidak dikenal.")
            records.append(item)
            digest = stored_hash
        except (TypeError, KeyError, ValueError, json.JSONDecodeError) as exc:
            raise ValueError(f"Paper ledger rusak pada baris {line_number}: {exc}") from exc
    return records, digest, active, seen


def append_event(path: Path, event: dict, previous: str) -> str:
    entry = {
        "version": VERSION, "broker": "HFM", "symbol": SYMBOL,
        "tradeReady": False, "brokerOrderSent": False, "mode": "QUOTE_SAMPLED_RESEARCH",
        **event, "prevHash": previous,
    }
    final = {**entry, "hash": sha256(canonical(entry).encode("utf-8"))}
    with path.open("a", encoding="utf-8") as handle:
        handle.write(canonical(final) + "\n")
        handle.flush()
        os.fsync(handle.fileno())
    return final["hash"]


def read_cohorts(root: Path, spec: dict, now: datetime) -> tuple[dict, dict]:
    data_path = root / DATA_MANIFEST
    signal_path = root / SIGNAL_MANIFEST
    if not data_path.is_file() or not signal_path.is_file():
        raise ValueError("Manifest forward data dan signal monitor keduanya harus ada.")
    data = json.loads(data_path.read_text(encoding="utf-8"))
    signal = json.loads(signal_path.read_text(encoding="utf-8"))
    locked = lock_source_hashes(root)
    if (data.get("sourceFilesSHA256") != locked
            or data.get("instrument") != spec
            or data.get("tradeReady") is not False
            or data.get("symbol") != SYMBOL or data.get("broker") != "HFM"):
        raise ValueError("Manifest data forward/strategi berubah; berhenti demi QC.")
    source = root / "forward_v2_signal_monitor.py"
    if (signal.get("strategySHA256") != locked
            or signal.get("signalEngineSHA256") != sha256(source.read_bytes())
            or signal.get("instrument") != spec
            or signal.get("tradeReady") is not False
            or signal.get("originalDataFrozenAtUTC") != data.get("frozenAtUTC")
            or signal.get("symbol") != SYMBOL or signal.get("broker") != "HFM"):
        raise ValueError("Manifest monitor sinyal berubah; hentikan.")
    if parse(signal["startedAtUTC"]) > now:
        raise ValueError("Waktu komputer mundur sebelum monitor sinyal dimulai.")
    return data, signal


def round_tick(value: float, tick: float, digits: int) -> float:
    return round(round(value / tick) * tick, digits)


def opening_event(signal: dict, bid: float, ask: float, spec: dict,
                  snapshot: dict, at: datetime) -> dict | None:
    side = signal["direction"]
    if side not in ("BUY", "SELL") or signal.get("reason") != "V2A_CANDIDATE_RESEARCH_ONLY":
        return None
    atr = signal.get("m15Atr14AtClose")
    if not isinstance(atr, (int, float)) or not math.isfinite(atr) or atr <= 0:
        return None
    point, tick, digits = spec["point"], spec["tickSize"], spec["digits"]
    entry = ask + REFERENCE_SLIPPAGE_POINTS * point if side == "BUY" else bid - REFERENCE_SLIPPAGE_POINTS * point
    entry = round_tick(entry, tick, digits)
    risk = STOP_ATR * atr
    stop = round_tick(entry - risk if side == "BUY" else entry + risk, tick, digits)
    risk = abs(entry - stop)
    target = round_tick(entry + TARGET_R * risk if side == "BUY" else entry - TARGET_R * risk, tick, digits)
    stop_distance = snapshot.get("specification", {}).get("minimumStopDistancePrice", 0)
    if (not all(math.isfinite(x) for x in (entry, risk, stop, target))
            or min(entry, risk, stop, target) <= 0
            or risk <= 0 or risk < float(stop_distance)):
        return None
    reference_mid = (float(signal["bidObserved"]) + float(signal["askObserved"])) / 2
    now_mid = (bid + ask) / 2
    if abs(reference_mid - now_mid) > MAX_QUOTE_DRIFT_ATR * atr:
        return None
    return {
        "event": "OPEN", "tradeId": signal["hash"][:24], "signalHash": signal["hash"],
        "side": side, "atUTC": utc(at),
        "signalCandleClosedAtUTC": signal["candleClosedAtUTC"],
        "entryReference": entry, "stop": stop, "target": target,
        "initialRiskPrice": risk, "bidAtEntry": bid, "askAtEntry": ask,
        "entrySlippagePointsAssumed": REFERENCE_SLIPPAGE_POINTS,
        "timeoutAtUTC": utc(parse(signal["candleClosedAtUTC"]) +
                            timedelta(seconds=MAX_M15_BARS_OPEN * 900)),
        "caveat": "Hypothetical immediate quote fill. No broker order; no execution verification.",
    }


def closing_event(active: dict, bid: float, ask: float, spec: dict,
                  at: datetime) -> dict | None:
    if at <= parse(active["atUTC"]):
        return None
    side = active["side"]
    stop, target = float(active["stop"]), float(active["target"])
    exit_quote = bid if side == "BUY" else ask
    reason = ("SAMPLED_STOP_TOUCH" if ((exit_quote <= stop) if side == "BUY" else (exit_quote >= stop))
              else "SAMPLED_TARGET_TOUCH" if ((exit_quote >= target) if side == "BUY" else (exit_quote <= target))
              else "MAX_32_M15_ELAPSED" if at >= parse(active["timeoutAtUTC"]) else None)
    if reason is None:
        return None
    point, tick, digits = spec["point"], spec["tickSize"], spec["digits"]
    estimated_exit = round_tick(
        exit_quote - REFERENCE_SLIPPAGE_POINTS * point if side == "BUY"
        else exit_quote + REFERENCE_SLIPPAGE_POINTS * point, tick, digits
    )
    reward = (estimated_exit - float(active["entryReference"])
              if side == "BUY" else float(active["entryReference"]) - estimated_exit)
    r_multiple = reward / float(active["initialRiskPrice"])
    if not math.isfinite(r_multiple):
        raise ValueError("Simulated R result invalid.")
    return {
        "event": "CLOSE", "tradeId": active["tradeId"], "atUTC": utc(at),
        "reason": reason, "exitQuoteObserved": exit_quote,
        "exitPriceAssumed": estimated_exit,
        "exitSlippagePointsAssumed": REFERENCE_SLIPPAGE_POINTS,
        "simulatedGrossRBeforeFeesSwaps": round(r_multiple, 6),
        "caveat": "Sampled quotes can miss intrapoll stop/target touches. Not verified fill or net PnL.",
    }


def cycle(mt5: Any, root: Path, now: datetime | None = None) -> dict:
    current = (now or datetime.now(timezone.utc)).astimezone(timezone.utc)
    spec = ensure_broker(mt5)
    data, signals = read_cohorts(root, spec, current)
    paper_path = root / MANIFEST_NAME
    ledger_path = root / LEDGER_NAME
    engine_hash = sha256(Path(__file__).read_bytes())
    if not paper_path.exists():
        if ledger_path.exists():
            raise ValueError("Ledger paper tanpa manifest; hentikan, jangan timpa.")
        cohort = {
            "version": VERSION, "broker": "HFM", "symbol": SYMBOL,
            "tradeReady": False, "noOrders": True, "startedAtUTC": utc(current),
            "dataFrozenAtUTC": data["frozenAtUTC"],
            "signalMonitorStartedAtUTC": signals["startedAtUTC"],
            "strategySHA256": lock_source_hashes(root),
            "signalEngineSHA256": signals["signalEngineSHA256"],
            "paperEngineSHA256": engine_hash, "instrument": spec,
            "ledgerName": LEDGER_NAME,
            "referenceSlippagePointsPerSide": REFERENCE_SLIPPAGE_POINTS,
            "stopATR": STOP_ATR, "targetR": TARGET_R,
            "maximumPositionM15Bars": MAX_M15_BARS_OPEN,
            "notes": [
                "No retroactive paper positions from earlier observed signals.",
                "Hypothetical entries on observed Bid/Ask plus assumed slippage.",
                "Exit only on fresh sampled quotes; intrapoll excursions may be missed.",
                "Commission, swap, partial fills, order rejection and true realized PnL not available.",
            ],
        }
        with paper_path.open("x", encoding="utf-8") as handle:
            handle.write(json.dumps(cohort, ensure_ascii=False, indent=2) + "\n")
        return {"status": "PAPER_MONITOR_INITIALIZED", "tradeReady": False,
                "paperPosition": "NONE", "eventWritten": False}
    cohort = json.loads(paper_path.read_text(encoding="utf-8"))
    if (cohort.get("version") != VERSION or cohort.get("tradeReady") is not False
            or cohort.get("broker") != "HFM" or cohort.get("symbol") != SYMBOL
            or cohort.get("strategySHA256") != lock_source_hashes(root)
            or cohort.get("signalEngineSHA256") != signals["signalEngineSHA256"]
            or cohort.get("paperEngineSHA256") != engine_hash
            or cohort.get("dataFrozenAtUTC") != data["frozenAtUTC"]
            or cohort.get("signalMonitorStartedAtUTC") != signals["startedAtUTC"]
            or cohort.get("instrument") != spec
            or cohort.get("ledgerName") != LEDGER_NAME):
        raise ValueError("Manifest paper/strategi berbeda; hentikan, jangan overwrite.")
    if current < parse(cohort["startedAtUTC"]):
        raise ValueError("Jam komputer mundur sebelum paper monitor dimulai.")
    ledger, digest, active, consumed = load_ledger(ledger_path)
    decisions, _ = read_decisions(root / SIGNAL_JOURNAL)
    snapshot = read_snapshot(mt5, now=current.timestamp())
    quote = exact_quote(snapshot)
    if quote is None:
        return {"status": "WAIT", "reason": "QUOTE_NOT_FRESH_" + str(snapshot.get("status")),
                "paperPosition": "OPEN" if active else "NONE", "eventWritten": False,
                "tradeReady": False}
    bid, ask = quote
    if active is not None:
        event = closing_event(active, bid, ask, spec, current)
        if event is None:
            return {"status": "PAPER_POSITION_OBSERVING", "paperPosition": "OPEN",
                    "tradeId": active["tradeId"], "eventWritten": False,
                    "tradeReady": False}
        append_event(ledger_path, event, digest)
        return {"status": "SIMULATED_EXIT_RECORDED", "paperPosition": "NONE",
                "tradeId": active["tradeId"], "reason": event["reason"],
                "grossRBeforeFeesSwaps": event["simulatedGrossRBeforeFeesSwaps"],
                "eventWritten": True, "tradeReady": False}
    start = parse(cohort["startedAtUTC"])
    for signal in decisions:
        if signal.get("direction") not in ("BUY", "SELL"):
            continue
        if signal["hash"] in consumed or parse(signal["observedAtUTC"]) < start:
            continue
        lag = (current - parse(signal["observedAtUTC"])).total_seconds()
        if lag < 0:
            raise ValueError("Waktu signal monitor berada di masa depan.")
        if lag > SIGNAL_MAX_DELAY_SECONDS:
            event = {"event": "SKIP", "signalHash": signal["hash"],
                     "atUTC": utc(current), "reason": "MISSED_PROSPECTIVE_WINDOW"}
        else:
            planned = opening_event(signal, bid, ask, spec, snapshot, current)
            event = (planned if planned is not None else
                     {"event": "SKIP", "signalHash": signal["hash"],
                      "atUTC": utc(current), "reason": "INVALID_OR_DRIFTED_ENTRY"})
        digest = append_event(ledger_path, event, digest)
        consumed.add(signal["hash"])
        if event["event"] == "OPEN":
            return {"status": "PAPER_OPEN_RESEARCH_ONLY", "paperPosition": "OPEN",
                    "direction": event["side"], "tradeId": event["tradeId"],
                    "eventWritten": True, "tradeReady": False}
        # One position at a time; old missed candidates are skipped.
    return {"status": "PAPER_IDLE", "paperPosition": "NONE",
            "eventWritten": False, "tradeReady": False}


def main() -> None:
    parser = argparse.ArgumentParser(description="HFM XAUUSDc V2-A sampled-quote paper research, NO TRADES")
    parser.add_argument("--watch", action="store_true")
    parser.add_argument("--interval-seconds", type=int, default=5)
    args = parser.parse_args()
    if not 2 <= args.interval_seconds <= 60:
        raise SystemExit("Interval sampling harus 2-60 detik.")
    root = Path(__file__).resolve().parent
    lock_path = root / LOCK_NAME
    try:
        fd = os.open(lock_path, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600)
    except FileExistsError as exc:
        raise SystemExit("Paper monitor lain atau lock lama masih ada. Periksa dulu.") from exc
    try:
        try:
            import MetaTrader5 as mt5
        except ImportError as exc:
            raise SystemExit("Paket MetaTrader5 belum tersedia.") from exc
        terminal_path = os.environ.get("HFM_MT5_TERMINAL_PATH", "").strip()
        connected = mt5.initialize(path=terminal_path) if terminal_path else mt5.initialize()
        if not connected:
            raise SystemExit(f"MT5 tidak terhubung: {mt5.last_error()[0]}")
        try:
            prior = None
            while True:
                try:
                    result = cycle(mt5, root)
                    concise = (result["status"], result.get("reason"),
                               result.get("tradeId"))
                    if concise != prior or result.get("eventWritten"):
                        print(json.dumps(result, ensure_ascii=False), flush=True)
                        prior = concise
                except (OSError, ValueError, KeyError, TypeError) as exc:
                    print("PAPER MONITOR WAIT / ERROR:", str(exc)[:240], flush=True)
                    if not args.watch:
                        raise SystemExit(1) from exc
                if not args.watch:
                    break
                time.sleep(args.interval_seconds)
        except KeyboardInterrupt:
            print("Paper monitor dihentikan. Tidak ada order broker.")
        finally:
            mt5.shutdown()
    finally:
        os.close(fd)
        lock_path.unlink(missing_ok=True)


if __name__ == "__main__":
    main()
