"""HFM XAUUSDc V2-A forward market-data journal (LOCAL, READ ONLY).

Run manually on Windows with the owner's installed MetaTrader5 package and
an already logged-in HFM terminal. First invocation freezes the local
strategy-file hashes, records a UTC start time and DOES NOT backfill earlier
candles. Later invocations record only subsequently CLOSED M15/H1 bars.
Records are hash-chained in a local JSONL file and never uploaded.

Research only: no positions, orders, authentication secrets, trading signal,
or executable entry recommendation. The journal does not calculate PnL.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import math
import os
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any

from bridge import is_hfm_broker, SYMBOL

VERSION = "HFM_V2A_FORWARD_JOURNAL_V1"
TIMEFRAMES = {"M15": (900, "TIMEFRAME_M15"), "H1": (3600, "TIMEFRAME_H1")}
LOCKED_FILES = ("v2_research_signals.py", "backtest_v2_research.py",
                "audit_5y_history.py")
DEFAULT_MANIFEST = "HFM_XAUUSDc_V2A_forward_manifest.json"
DEFAULT_JOURNAL = "HFM_XAUUSDc_V2A_forward_bars.jsonl"
PREVIOUS_HASH = "0" * 64
MAX_GAP_DAYS = 30


def utc(dt: datetime) -> str:
    if dt.tzinfo is None:
        raise ValueError("Timezone required.")
    return dt.astimezone(timezone.utc).isoformat()


def parse(value: str) -> datetime:
    parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
    if parsed.tzinfo is None:
        raise ValueError("Timezone missing.")
    return parsed.astimezone(timezone.utc)


def canonical(value: dict) -> str:
    return json.dumps(value, ensure_ascii=False, sort_keys=True,
                      separators=(",", ":"), allow_nan=False)


def sha256(raw: bytes) -> str:
    return hashlib.sha256(raw).hexdigest()


def lock_source_hashes(root: Path) -> dict[str, str]:
    result = {}
    for name in LOCKED_FILES:
        filename = root / name
        if not filename.is_file():
            raise ValueError(f"File wajib belum ada: {name}.")
        result[name] = sha256(filename.read_bytes())
    return result


def ensure_broker(mt5: Any) -> dict:
    terminal = mt5.terminal_info()
    account = mt5.account_info()
    if terminal is None or not getattr(terminal, "connected", False) or account is None:
        raise ValueError("Terminal MT5 belum terhubung.")
    if not is_hfm_broker(account):
        raise ValueError("Akun/server bukan HFM yang terverifikasi.")
    info = mt5.symbol_info(SYMBOL)
    if info is None or not getattr(info, "visible", False):
        raise ValueError("Tampilkan simbol persis XAUUSDc pada MT5.")
    point = float(getattr(info, "point", 0) or 0)
    tick = float(getattr(info, "trade_tick_size", 0) or 0)
    digits = int(getattr(info, "digits", -1))
    if not (math.isfinite(point) and point > 0 and math.isfinite(tick)
            and tick > 0 and 0 <= digits <= 10):
        raise ValueError("Spesifikasi XAUUSDc invalid.")
    # Never persist account.login, server, balance, equity or broker credentials.
    return {"point": point, "tickSize": tick, "digits": digits}


def load_journal(path: Path) -> tuple[list[dict], dict[str, datetime], str]:
    last_by_tf: dict[str, datetime] = {}
    previous = PREVIOUS_HASH
    rows = []
    if not path.exists():
        return rows, last_by_tf, previous
    with path.open("rt", encoding="utf-8") as fh:
        for index, line in enumerate(fh, 1):
            try:
                row = json.loads(line)
                raw = dict(row)
                h = raw.pop("hash")
                if raw.get("prevHash") != previous or sha256(canonical(raw).encode("utf-8")) != h:
                    raise ValueError("Hash-chain journal tidak cocok.")
                if raw.get("timeframe") not in TIMEFRAMES:
                    raise ValueError("Timeframe journal tidak valid.")
                start = parse(raw["time"])
                prior = last_by_tf.get(raw["timeframe"])
                if prior is not None and start <= prior:
                    raise ValueError("Timestamp duplikat atau mundur.")
                if parse(raw["capturedAtUTC"]) < start + timedelta(seconds=TIMEFRAMES[raw["timeframe"]][0]):
                    raise ValueError("CapturedAt sebelum candle tertutup.")
                last_by_tf[raw["timeframe"]] = start
                previous = h
                rows.append(row)
            except (ValueError, KeyError, TypeError, json.JSONDecodeError) as exc:
                raise ValueError(f"Journal rusak pada baris {index}: {exc}") from exc
    return rows, last_by_tf, previous


def make_record(row: Any, tf: str, captured: datetime, previous_hash: str,
                earliest_close: datetime) -> dict | None:
    seconds = TIMEFRAMES[tf][0]
    opened = datetime.fromtimestamp(int(row["time"]), tz=timezone.utc)
    closed = opened + timedelta(seconds=seconds)
    # Never include a partially pre-freeze bar: its OPEN must also follow the freeze.
    if opened < earliest_close or closed > captured:
        return None
    o, h, low, c = (float(row[k]) for k in ("open", "high", "low", "close"))
    vol, spread = int(row["tick_volume"]), int(row["spread"])
    if (not all(math.isfinite(x) and x > 0 for x in (o, h, low, c))
            or h < max(o, c, low) or low > min(o, c, h)
            or vol < 0 or spread < 0):
        raise ValueError("Bar MT5 OHLC/spread/volume invalid.")
    rec = {
        "version": VERSION, "symbol": SYMBOL, "broker": "HFM",
        "timeframe": tf, "time": utc(opened),
        "closeAtUTC": utc(closed), "capturedAtUTC": utc(captured),
        "open": o, "high": h, "low": low, "close": c,
        "tickVolume": vol, "spreadPoints": spread, "prevHash": previous_hash,
    }
    return {**rec, "hash": sha256(canonical(rec).encode("utf-8"))}


def collect(mt5: Any, root: Path, manifest_path: Path, journal_path: Path,
            at: datetime | None = None) -> dict:
    supplied = at or datetime.now(timezone.utc)
    if supplied.tzinfo is None:
        raise ValueError("Waktu UTC harus timezone-aware.")
    now = supplied.astimezone(timezone.utc)
    spec = ensure_broker(mt5)
    hashes = lock_source_hashes(root)

    is_new = not manifest_path.exists()
    if is_new:
        if journal_path.exists():
            raise ValueError("Journal lama tanpa manifest: hentikan, jangan timpa.")
        manifest = {
            "version": VERSION, "strategy": "FROZEN_V2_A_H1_REGIME_M15_PULLBACK_RSI14_ATR14",
            "broker": "HFM", "symbol": SYMBOL, "purpose": "FORWARD_RESEARCH_ONLY",
            "tradeReady": False, "noOrderExecution": True,
            "frozenAtUTC": utc(now), "forwardFromUTC": utc(now),
            "sourceFilesSHA256": hashes, "instrument": spec,
            "timeframes": ["M15", "H1"], "journalName": journal_path.name,
            "notes": ["No historical backfill before freeze. Read-only closed bars.",
                      "Hash chain detects journal edits, but it is not a trusted remote timestamp.",
                      "No automatic scheduler; rerun collector while MT5 is connected.",
                      "No PnL or order-ready signals produced."],
        }
    else:
        manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
        if (manifest.get("version") != VERSION or
                manifest.get("symbol") != SYMBOL or
                manifest.get("broker") != "HFM" or
                manifest.get("sourceFilesSHA256") != hashes or
                manifest.get("instrument") != spec or
                manifest.get("journalName") != journal_path.name or
                manifest.get("tradeReady") is not False):
            raise ValueError("Manifest/strategi/spesifikasi berubah: hentikan; jangan gabungkan versi.")
        if parse(manifest["frozenAtUTC"]) > now:
            raise ValueError("Jam komputer mundur dari waktu freeze.")

    prior_rows, last, chain = load_journal(journal_path)
    freeze = parse(manifest["forwardFromUTC"])
    new = []
    for tf, (seconds, field) in TIMEFRAMES.items():
        # Start 1 interval before the latest last-closed timestamp so broker
        # inclusive boundary semantics can't skip the next candle.
        earliest = max(freeze, last[tf] + timedelta(seconds=seconds)) if tf in last else freeze
        if now - earliest > timedelta(days=MAX_GAP_DAYS):
            raise ValueError(f"{tf}: jeda >{MAX_GAP_DAYS} hari; hentikan dan audit sebelum lanjut.")
        begin = earliest - timedelta(seconds=seconds * 2)
        rates = mt5.copy_rates_range(SYMBOL, getattr(mt5, field), begin, now)
        if rates is None:
            raise ValueError(f"MT5 gagal mengembalikan candle {tf}.")
        recent_open = last.get(tf)
        for bar in sorted(rates, key=lambda x: int(x["time"])):
            opened = datetime.fromtimestamp(int(bar["time"]), tz=timezone.utc)
            if recent_open is not None and opened <= recent_open:
                continue
            record = make_record(bar, tf, now, chain, freeze)
            if record is None:
                continue
            if recent_open is not None and opened <= recent_open:
                raise ValueError(f"{tf}: urutan candle tidak konsisten.")
            new.append(record)
            chain = record["hash"]
            recent_open = opened

    # File lock is intentionally omitted; concurrent collectors are forbidden.
    # Write validated, immutable report before append. These records are data,
    # not orders. When writing fails, re-run, never manually edit JSONL.
    if is_new:
        with manifest_path.open("x", encoding="utf-8") as fh:
            fh.write(json.dumps(manifest, indent=2, ensure_ascii=False) + "\n")
            fh.flush()
            os.fsync(fh.fileno())
    if new:
        with journal_path.open("a", encoding="utf-8") as fh:
            for row in new:
                fh.write(canonical(row) + "\n")
            fh.flush()
            os.fsync(fh.fileno())
    return {
        "status": "FORWARD_DATA_ONLY",
        "tradeReady": False,
        "frozenAtUTC": manifest["frozenAtUTC"],
        "capturedAtUTC": utc(now),
        "existingRows": len(prior_rows),
        "addedRows": len(new),
        "addedByTimeframe": {tf: sum(x["timeframe"] == tf for x in new) for tf in TIMEFRAMES},
        "journal": str(journal_path),
        "manifest": str(manifest_path),
        "noHistoryBackfilledBeforeFreeze": True,
        "warning": "Data forward OHLC saja. Belum ada strategi/paper PnL yang terverifikasi.",
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="HFM V2-A forward closed-bar market journal, read-only")
    parser.add_argument("--directory", type=Path, default=Path(__file__).resolve().parent)
    args = parser.parse_args()
    root = Path(__file__).resolve().parent
    destination = args.directory.resolve()
    destination.mkdir(parents=True, exist_ok=True)
    manifest = destination / DEFAULT_MANIFEST
    journal = destination / DEFAULT_JOURNAL

    try:
        import MetaTrader5 as mt5
    except ImportError as exc:
        raise SystemExit("MetaTrader5 belum terpasang di venv Python. Baca requirements.txt.") from exc
    # Exclusive local lock prevents two double-clicked collectors from
    # simultaneously appending duplicate journal entries.
    lock_path = destination / ".HFM_XAUUSDc_V2A_forward.lock"
    try:
        lock_fd = os.open(lock_path, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600)
    except FileExistsError as exc:
        raise SystemExit(
            "Proses forward collector lain atau lock lama masih ada. "
            "Periksa dahulu sebelum menghapus .HFM_XAUUSDc_V2A_forward.lock."
        ) from exc
    try:
        os.write(lock_fd, b"HFM forward reader - no orders\\n")
        terminal_path = os.environ.get("HFM_MT5_TERMINAL_PATH", "").strip()
        connected = mt5.initialize(path=terminal_path) if terminal_path else mt5.initialize()
        if not connected:
            raise SystemExit("Tidak dapat terhubung ke MT5. Buka HFM MT5 dan login.")
        try:
            result = collect(mt5, root, manifest, journal)
        except (OSError, ValueError, TypeError, KeyError, json.JSONDecodeError) as exc:
            raise SystemExit(f"FORWARD JOURNAL GAGAL: {exc}") from exc
        finally:
            mt5.shutdown()
    finally:
        os.close(lock_fd)
        lock_path.unlink(missing_ok=True)
    print("STATUS:", result["status"], "| TRADE READY:", result["tradeReady"])
    print("Freeze:", result["frozenAtUTC"])
    print("Bar baru:", result["addedRows"], "|", result["addedByTimeframe"])
    print("Manifest:", result["manifest"])
    print("Journal:", result["journal"])
    print("Tidak mengeksekusi atau merekomendasikan order.")


if __name__ == "__main__":
    main()
