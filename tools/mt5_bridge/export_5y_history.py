"""Export up to 5 calendar years of HFM XAUUSDc MT5 *closed* OHLC candles.

Designed to run locally on the owner's Windows PC, never on a cloud service.
No trading, login, password, balance, positions, or account identifiers.
Data are streamed to a gzipped JSON file in Downloads, not sent to a server.

Usage: .\\.venv\\Scripts\\python.exe export_5y_history.py --years 5
"""
from __future__ import annotations

import argparse
import gzip
import json
import math
import os
import sys
import time
from datetime import datetime, timezone, timedelta
from pathlib import Path
from typing import Any

from bridge import Mt5Service, SYMBOL, TIMEFRAMES, timestamp_iso


def years_before(dt: datetime, years: int) -> datetime:
    try:
        return dt.replace(year=dt.year - years)
    except ValueError:
        # February 29 in a leap year -> February 28.
        return dt.replace(year=dt.year - years, day=28)


def years_coverage(earliest: str | None, requested_start: datetime) -> bool:
    """Reject claims of full-window coverage when the start is missing."""
    if earliest is None:
        return False
    return datetime.fromisoformat(earliest.replace("Z", "+00:00")) <= (
        requested_start + timedelta(days=14)
    )


def export_history(
    mt5: Any,
    specification: dict[str, Any],
    begin: datetime,
    end: datetime,
    output: Path,
    years: int,
    chunk_days: int = 45,
) -> dict[str, Any]:
    """Stream verified local market data; all candle times and ranges are UTC."""
    if begin.tzinfo != timezone.utc or end.tzinfo != timezone.utc:
        raise ValueError("Begin dan end wajib datetime UTC.")
    if begin >= end or chunk_days < 7 or chunk_days > 90:
        raise ValueError("Rentang atau ukuran potongan histori tidak valid.")
    if years not in {1, 3, 5}:
        raise ValueError("Pilihan tahun hanya 1, 3 atau 5.")
    count_info: dict[str, dict[str, Any]] = {}
    warnings: list[str] = []
    output.parent.mkdir(parents=True, exist_ok=True)
    tmp = output.with_name(output.name + ".partial")
    try:
        with gzip.open(tmp, "wt", encoding="utf-8", compresslevel=6) as writer:
            writer.write("{")
            def field(name: str, value: Any) -> None:
                writer.write(json.dumps(name) + ":" +
                             json.dumps(value, ensure_ascii=False,
                                        separators=(",", ":"), allow_nan=False) + ",")
            field("version", "HFM_MT5_HISTORY_V1")
            field("broker", "HFM")
            field("platform", "MT5")
            field("symbol", SYMBOL)
            field("mode", "LOCAL_READ_ONLY")
            field("status", "HISTORICAL_ONLY")
            field("brokerVerified", True)
            field("generatedAt", timestamp_iso(time.time()))
            field("daysRequested", int(math.ceil((end - begin).total_seconds() / 86400)))
            field("periodYears", years)
            field("from", timestamp_iso(begin.timestamp()))
            field("to", timestamp_iso(end.timestamp()))
            field("specification", specification)
            writer.write('"timeframes":{')
            for idx, (name, (seconds, constant)) in enumerate(TIMEFRAMES.items()):
                if idx:
                    writer.write(",")
                writer.write(json.dumps(name) + ":[")
                total = 0
                last_epoch = 0
                first_timestamp: str | None = None
                last_timestamp: str | None = None
                missing_windows = 0
                cursor = begin
                first_row = True
                while cursor < end:
                    stop = min(cursor + timedelta(days=chunk_days), end)
                    rates = mt5.copy_rates_range(
                        SYMBOL, getattr(mt5, constant), cursor, stop
                    )
                    if rates is None:
                        missing_windows += 1
                        warnings.append(
                            f"{name}: MT5 tidak menyediakan window "
                            f"{cursor.date()}–{stop.date()}."
                        )
                        cursor = stop
                        continue
                    if len(rates) > chunk_days * 288 + 100:
                        raise ValueError(name + ": jumlah candle melewati batas window.")
                    for item in sorted(rates, key=lambda r: int(r["time"])):
                        t = int(item["time"])
                        # Range includes boundary candles: deduplicate by open time.
                        if t <= last_epoch or t < begin.timestamp():
                            continue
                        if t + seconds > end.timestamp():
                            continue  # Never use the currently forming bar.
                        op, hi, lo, cl = (float(item[k]) for k in
                                           ("open", "high", "low", "close"))
                        volume = int(item["tick_volume"])
                        spread = int(item["spread"])
                        if (not all(math.isfinite(x) and x > 0
                                    for x in (op, hi, lo, cl)) or
                            hi < max(op, lo, cl) or
                            lo > min(op, hi, cl) or
                            volume < 0 or spread < 0):
                            raise ValueError(name + ": OHLC, spread, atau volume rusak.")
                        record = {
                            "time": timestamp_iso(t),
                            "open": op, "high": hi, "low": lo,
                            "close": cl, "tickVolume": volume,
                            "spreadPoints": spread,
                        }
                        if not first_row:
                            writer.write(",")
                        writer.write(json.dumps(
                            record, separators=(",", ":"), allow_nan=False
                        ))
                        first_row = False
                        total += 1
                        last_epoch = t
                        if first_timestamp is None:
                            first_timestamp = record["time"]
                        last_timestamp = record["time"]
                    cursor = stop
                writer.write("]")
                count_info[name] = {
                    "bars": total,
                    "first": first_timestamp,
                    "last": last_timestamp,
                    "windowsUnavailable": missing_windows,
                    "coversRequestedStart": years_coverage(first_timestamp, begin),
                }
                print(f"{name}: {total:,} candle; "
                      f"pertama {first_timestamp or '-'}; "
                      f"terakhir {last_timestamp or '-'}; "
                      f"window gagal {missing_windows}", flush=True)
            writer.write("},")
            writer.write('"coverage":')
            writer.write(json.dumps(count_info, separators=(",", ":")) + ",")
            writer.write('"warnings":')
            writer.write(json.dumps(warnings[:120], ensure_ascii=False) + "}")
        tmp.replace(output)
    finally:
        if tmp.exists():
            tmp.unlink()
    return {"file": str(output), "timeframes": count_info, "warnings": warnings}


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--years", type=int, choices=[1, 3, 5], default=5)
    parser.add_argument("--output", type=Path, default=None)
    args = parser.parse_args()

    try:
        import MetaTrader5 as mt5
    except ImportError as exc:
        raise SystemExit("MetaTrader5 belum terpasang dalam Python venv.") from exc
    service = Mt5Service(mt5)
    try:
        snapshot = service.get()
        if not snapshot.get("brokerVerified") or not snapshot.get("specification"):
            raise SystemExit(
                "Terminal HFM XAUUSDc belum terverifikasi. Buka MT5 dan login."
            )
        now = datetime.now(timezone.utc)
        # Round down to completed 5-minute candle boundary.
        end = datetime.fromtimestamp(
            int(now.timestamp()) // 300 * 300, tz=timezone.utc
        )
        begin = years_before(end, args.years)
        output = args.output or (
            Path.home() / "Downloads" /
            f"HFM_XAUUSDc_history_{args.years}years.json.gz"
        )
        print(
            f"HFM {SYMBOL}: ekspor {begin.isoformat()} – {end.isoformat()}. "
            "Ini hanya histori harga, tidak berisi akun ataupun transaksi.",
            flush=True,
        )
        result = export_history(mt5, snapshot["specification"],
                                begin, end, output, args.years)
        complete = all(
            info["coversRequestedStart"] and info["bars"] > 300
            for info in result["timeframes"].values()
        )
        print("\nFILE:", result["file"], flush=True)
        print("KELENGKAPAN AWAL PERIODE:", "LULUS" if complete else "TIDAK LENGKAP",
              flush=True)
        if not complete:
            print(
                "JANGAN sebut hasil sebagai backtest penuh "
                f"{args.years} tahun. Histori broker MT5 kurang; "
                "lihat first bar tiap timeframe. "
                "Periksa Tools > Options > Charts > Max. bars in chart, "
                "restart MT5 dan muat ulang chart, atau gunakan "
                "--years 3 / --years 1 dengan data yang benar-benar tersedia.",
                flush=True,
            )
    finally:
        if service.initialized:
            mt5.shutdown()


if __name__ == "__main__":
    main()
