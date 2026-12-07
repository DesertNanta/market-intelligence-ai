"""Prospective XAUUSDc V2-A signal JOURNAL — research only, never live orders.

Runs on the user's Windows MT5 HFM terminal. Historical candles are used
ONLY to warm up indicators; decisions are stored ONLY for fresh M15 bars
that opened AFTER this monitor started and whose close was observed <=120s
ago. Thus previously collected Dec 4-7 forward bars are NOT retroactively
labeled real-time paper signals.

No strategy tuning, no paper fills/PnL, no broker order, no network upload.
The original Dec-4 forward manifest and frozen strategy files are READ ONLY.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import math
import os
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any

from bridge import SYMBOL, read_snapshot
from forward_v2_journal import (
    DEFAULT_MANIFEST as DATA_MANIFEST, canonical, ensure_broker,
    lock_source_hashes, parse, sha256, utc,
)
from v2_research_signals import Indicators

VERSION = "HFM_V2A_PROSPECTIVE_SIGNALS_V1"
MANIFEST_NAME = "HFM_XAUUSDc_V2A_signal_manifest.json"
JOURNAL_NAME = "HFM_XAUUSDc_V2A_signal_decisions.jsonl"
LOCK_NAME = ".HFM_XAUUSDc_V2A_signal.lock"
M15_SECONDS, H1_SECONDS = 900, 3600
MAX_DECISION_LAG_SECONDS = 120
FIRST_HASH = "0" * 64


def read_manifest(root: Path, spec: dict) -> dict:
    path = root / DATA_MANIFEST
    if not path.is_file():
        raise ValueError("Manifest forward V2-A Dec 4 belum ada; jangan buat freeze baru.")
    data = json.loads(path.read_text(encoding="utf-8"))
    if (data.get("broker") != "HFM" or data.get("symbol") != SYMBOL or
            data.get("tradeReady") is not False or
            data.get("sourceFilesSHA256") != lock_source_hashes(root) or
            data.get("instrument") != spec):
        raise ValueError("Manifest forward atau SHA strategi berubah. Jangan ubah freeze lama.")
    return data


def rows_from_mt5(mt5: Any, tf_name: str, now: datetime) -> list[dict]:
    seconds, attr, count = ((M15_SECONDS, "TIMEFRAME_M15", 300)
                            if tf_name == "M15" else
                            (H1_SECONDS, "TIMEFRAME_H1", 750))
    rows = mt5.copy_rates_from_pos(SYMBOL, getattr(mt5, attr), 0, count)
    if rows is None:
        raise ValueError(f"MT5 tidak mengembalikan candle {tf_name}.")
    cleaned = []
    last = None
    for item in sorted(rows, key=lambda x: int(x["time"])):
        epoch = int(item["time"])
        if epoch + seconds > now.timestamp():
            continue  # still-forming candle forbidden
        if last is not None and epoch <= last:
            raise ValueError(f"Duplikat atau urutan waktu salah: {tf_name}")
        o, h, l, c = (float(item[key]) for key in ("open", "high", "low", "close"))
        spread = int(item["spread"])
        if (not all(math.isfinite(x) and x > 0 for x in (o, h, l, c))
                or h < max(o, l, c) or l > min(o, h, c) or spread < 0):
            raise ValueError(f"OHLC/spread {tf_name} tidak valid.")
        cleaned.append({"time": utc(datetime.fromtimestamp(epoch, tz=timezone.utc)),
                        "open": o, "high": h, "low": l, "close": c,
                        "spreadPoints": spread})
        last = epoch
    return cleaned


def compute_candidate(m15: list[dict], h1: list[dict], point: float) -> dict:
    """Mirror frozen V2-A scanner rules at the latest completed M15 bar only."""
    if len(m15) < 60 or len(h1) < 210:
        return {"direction": "WAIT", "reason": "INSUFFICIENT_CLOSED_HISTORY"}
    m_ind = Indicators()
    features = None
    for bar in m15:
        features = m_ind.update(bar)
    assert features is not None
    closed_at = parse(m15[-1]["time"]) + timedelta(seconds=M15_SECONDS)
    prev_at = parse(m15[-2]["time"])
    if (parse(m15[-1]["time"]) - prev_at).total_seconds() != M15_SECONDS:
        return {"direction": "WAIT", "reason": "M15_DISCONTINUITY"}
    h_ind = Indicators()
    h_latest = None
    last_h1_close = None
    for bar in h1:
        dt_close = parse(bar["time"]) + timedelta(seconds=H1_SECONDS)
        if dt_close > closed_at:
            break
        h_latest = h_ind.update(bar)
        last_h1_close = dt_close
    if (h_ind.count < 210 or h_latest is None or last_h1_close is None or
            (closed_at - last_h1_close).total_seconds() > H1_SECONDS or
            h_latest["ema50Past5"] is None or h_latest["atr"] is None or
            h_latest["atr"] <= 0):
        return {"direction": "WAIT", "reason": "STALE_OR_INSUFFICIENT_H1"}
    f = features
    buy = (f["prevClose"] is not None and f["prevEma20"] is not None and
           f["prevClose"] <= f["prevEma20"] and
           f["close"] > f["ema20"] and f["close"] > f["open"] and
           f["ema20"] > f["ema50"])
    sell = (f["prevClose"] is not None and f["prevEma20"] is not None and
            f["prevClose"] >= f["prevEma20"] and
            f["close"] < f["ema20"] and f["close"] < f["open"] and
            f["ema20"] < f["ema50"])
    direction = "BUY" if buy else "SELL" if sell else "WAIT"
    if direction == "WAIT":
        return {"direction": "WAIT", "reason": "NO_M15_PULLBACK_RECLAIM"}
    h = h_latest
    strength = abs(h["ema50"] - h["ema200"]) / h["atr"]
    regime = ((h["ema50"] > h["ema200"] and h["close"] > h["ema50"] and
               h["ema50"] > h["ema50Past5"]) if direction == "BUY"
              else (h["ema50"] < h["ema200"] and h["close"] < h["ema50"] and
                    h["ema50"] < h["ema50Past5"]))
    if not regime or strength < 0.3:
        return {"direction": "WAIT", "reason": "H1_REGIME_REJECTED"}
    rsi = f["rsi"]
    rsi_ok = (rsi is not None and
              ((45 <= rsi <= 65) if direction == "BUY" else (35 <= rsi <= 55)))
    if not rsi_ok:
        return {"direction": "WAIT", "reason": "RSI14_REJECTED"}
    spread = float(m15[-1]["spreadPoints"]) * point
    atr = f["atr"]
    if atr is None or atr <= 0 or spread >= 0.2 * atr:
        return {"direction": "WAIT", "reason": "SPREAD_REJECTED"}
    return {
        "direction": direction, "reason": "V2A_CANDIDATE_RESEARCH_ONLY",
        "rsi14AtClose": round(rsi, 4),
        "m15Atr14AtClose": round(atr, 6),
        "h1TrendStrengthAtr": round(strength, 4),
    }


def read_decisions(path: Path) -> tuple[list[dict], str]:
    if not path.exists():
        return [], FIRST_HASH
    rows, prev = [], FIRST_HASH
    for number, line in enumerate(path.read_text(encoding="utf-8").splitlines(), 1):
        try:
            row = json.loads(line)
            bare = dict(row)
            digest = bare.pop("hash")
            if (bare.get("prevHash") != prev or
                    digest != sha256(canonical(bare).encode("utf-8"))):
                raise ValueError("Hash tidak cocok")
            if row.get("symbol") != SYMBOL or row.get("tradeReady") is not False:
                raise ValueError("Baris bukan riset HFM")
            if rows and parse(row["candleClosedAtUTC"]) <= parse(rows[-1]["candleClosedAtUTC"]):
                raise ValueError("Keputusan harus chronologically ordered")
            rows.append(row)
            prev = digest
        except (KeyError, TypeError, ValueError, json.JSONDecodeError) as exc:
            raise ValueError(f"Journal sinyal rusak pada baris {number}: {exc}") from exc
    return rows, prev


def cycle(mt5: Any, root: Path, now: datetime | None = None) -> dict:
    actual = now or datetime.now(timezone.utc)
    if actual.tzinfo is None:
        raise ValueError("Waktu tanpa timezone tidak diperbolehkan.")
    current = actual.astimezone(timezone.utc)
    spec = ensure_broker(mt5)
    data_manifest = read_manifest(root, spec)
    signal_manifest = root / MANIFEST_NAME
    journal_path = root / JOURNAL_NAME
    code_sha = sha256((Path(__file__)).read_bytes())
    if not signal_manifest.exists():
        if journal_path.exists():
            raise ValueError("Journal sinyal lama tanpa manifest; jangan overwrite.")
        manifest = {
            "version": VERSION, "broker": "HFM", "symbol": SYMBOL,
            "tradeReady": False, "noBrokerOrders": True,
            "startedAtUTC": utc(current), "originalDataFrozenAtUTC": data_manifest["frozenAtUTC"],
            "strategySHA256": lock_source_hashes(root), "signalEngineSHA256": code_sha,
            "instrument": spec, "journalName": JOURNAL_NAME,
            "purpose": "PROSPECTIVE_SIGNAL_OBSERVATION_ONLY",
            "maxDecisionLagSeconds": MAX_DECISION_LAG_SECONDS,
            "limitations": [
                "Historical pre-start candles serve indicator warmup only.",
                "Observations are not broker fills, PnL, market entry instructions or independent proof of strategy value.",
                "No decisions are created retroactively for previously collected forward candles.",
                "Clock-offset settings are checked via the existing bridge; LIVE quote status is required.",
            ],
        }
        with signal_manifest.open("x", encoding="utf-8") as fh:
            fh.write(json.dumps(manifest, indent=2, ensure_ascii=False) + "\n")
        return {"status": "MONITOR_INITIALIZED", "decision": "WAIT",
                "reason": "NEW_COHORT_START", "atUTC": utc(current),
                "written": False, "tradeReady": False}
    manifest = json.loads(signal_manifest.read_text(encoding="utf-8"))
    if (manifest.get("version") != VERSION or manifest.get("tradeReady") is not False
            or manifest.get("strategySHA256") != lock_source_hashes(root)
            or manifest.get("signalEngineSHA256") != code_sha
            or manifest.get("instrument") != spec
            or manifest.get("journalName") != JOURNAL_NAME):
        raise ValueError("Manifest sinyal/strategi tidak cocok; jangan campur versi.")
    started = parse(manifest["startedAtUTC"])
    if current < started:
        raise ValueError("Jam komputer lebih awal daripada awal monitor.")
    previous, chain = read_decisions(journal_path)
    m15 = rows_from_mt5(mt5, "M15", current)
    if not m15:
        return {"status": "WAIT", "reason": "NO_COMPLETED_M15",
                "written": False, "tradeReady": False}
    opened = parse(m15[-1]["time"])
    closed = opened + timedelta(seconds=M15_SECONDS)
    if opened < started:
        return {"status": "WAIT", "reason": "BEFORE_MONITOR_START",
                "written": False, "tradeReady": False}
    if previous and closed <= parse(previous[-1]["candleClosedAtUTC"]):
        return {"status": "WAIT", "reason": "ALREADY_RECORDED",
                "written": False, "tradeReady": False}
    lag = (current - closed).total_seconds()
    if lag < 0 or lag > MAX_DECISION_LAG_SECONDS:
        return {"status": "WAIT", "reason": "MISSED_DECISION_WINDOW",
                "candleClosedAtUTC": utc(closed),
                "written": False, "tradeReady": False}
    snapshot = read_snapshot(mt5, now=current.timestamp())
    h1 = rows_from_mt5(mt5, "H1", current)
    if snapshot.get("status") != "LIVE":
        candidate = {"direction": "WAIT", "reason": "QUOTE_NOT_LIVE_" +
                     str(snapshot.get("status", "UNKNOWN"))}
    else:
        candidate = compute_candidate(m15, h1, float(spec["point"]))
    quote = snapshot.get("quote") if snapshot.get("status") == "LIVE" else None
    row = {
        "version": VERSION, "symbol": SYMBOL, "broker": "HFM",
        "tradeReady": False, "orderSent": False,
        "candleClosedAtUTC": utc(closed), "observedAtUTC": utc(current),
        "observationLagSeconds": round(lag, 3),
        "direction": candidate["direction"], "reason": candidate["reason"],
        "marketDataStatus": snapshot.get("status", "UNKNOWN"),
        "bidObserved": quote["bid"] if quote else None,
        "askObserved": quote["ask"] if quote else None,
        "m15Atr14AtClose": candidate.get("m15Atr14AtClose"),
        "rsi14AtClose": candidate.get("rsi14AtClose"),
        "h1TrendStrengthAtr": candidate.get("h1TrendStrengthAtr"),
        "prevHash": chain,
    }
    final = {**row, "hash": sha256(canonical(row).encode("utf-8"))}
    with journal_path.open("a", encoding="utf-8") as fh:
        fh.write(canonical(final) + "\n")
        fh.flush()
        os.fsync(fh.fileno())
    return {
        "status": "PROSPECTIVE_RESEARCH_ONLY",
        "direction": final["direction"], "reason": final["reason"],
        "closedAtUTC": final["candleClosedAtUTC"],
        "observedAtUTC": final["observedAtUTC"],
        "written": True, "tradeReady": False,
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="HFM V2-A prospective read-only signal monitor")
    parser.add_argument("--watch", action="store_true", help="Keep running until Ctrl+C; requires MT5 & PC on.")
    parser.add_argument("--interval-seconds", type=int, default=15)
    args = parser.parse_args()
    if args.interval_seconds < 5 or args.interval_seconds > 300:
        raise SystemExit("Interval harus 5-300 detik.")
    root = Path(__file__).resolve().parent
    lock = root / LOCK_NAME
    try:
        fd = os.open(lock, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600)
    except FileExistsError as exc:
        raise SystemExit("Monitor sinyal lain sudah berjalan atau lock tertinggal; jangan menjalankan dua monitor.") from exc
    try:
        try:
            import MetaTrader5 as mt5
        except ImportError as exc:
            raise SystemExit("MetaTrader5 belum terpasang di .venv.") from exc
        terminal_path = os.environ.get("HFM_MT5_TERMINAL_PATH", "").strip()
        ok = mt5.initialize(path=terminal_path) if terminal_path else mt5.initialize()
        if not ok:
            raise SystemExit(f"MT5 gagal terkoneksi: kode {mt5.last_error()[0]}")
        try:
            while True:
                try:
                    result = cycle(mt5, root)
                    print(json.dumps(result, ensure_ascii=False), flush=True)
                except (OSError, ValueError, KeyError, TypeError, json.JSONDecodeError) as exc:
                    print("MONITOR WAIT / ERROR:", str(exc)[:200], flush=True)
                    if not args.watch:
                        raise SystemExit(1) from exc
                if not args.watch:
                    break
                time.sleep(args.interval_seconds)
        except KeyboardInterrupt:
            print("Monitor dihentikan. Data tersimpan, tidak ada order.")
        finally:
            mt5.shutdown()
    finally:
        os.close(fd)
        lock.unlink(missing_ok=True)


if __name__ == "__main__":
    main()
