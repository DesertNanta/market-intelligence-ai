"""Local, read-only audit for HFM MT5 exported OHLC history.

No network, broker credentials, trade execution, or data uploads.
Usage:
  .\\.venv\\Scripts\\python.exe audit_5y_history.py --input "$env:USERPROFILE\\HFM_Backtest\\HFM_XAUUSDc_history_5years.json.gz"
"""
from __future__ import annotations

import argparse
import gzip
import json
import math
from datetime import datetime, timezone, timedelta
from pathlib import Path

INTERVALS = {"M5": 300, "M15": 900, "H1": 3600, "H4": 14400}
REQUIRED = ("time", "open", "high", "low", "close", "tickVolume", "spreadPoints")


def timestamp(value: str) -> datetime:
    dt = datetime.fromisoformat(value.replace("Z", "+00:00"))
    if dt.tzinfo is None:
        raise ValueError("Timestamp wajib memiliki timezone.")
    return dt.astimezone(timezone.utc)


def inspect(payload: dict) -> dict:
    issues: list[str] = []
    summary: dict = {"status": "FAIL", "timeframes": {}, "issues": issues}
    if not isinstance(payload, dict) or payload.get("version") != "HFM_MT5_HISTORY_V1":
        return {**summary, "issues": ["Format histori HFM_MT5_HISTORY_V1 tidak valid."]}
    if payload.get("broker") != "HFM" or payload.get("symbol") != "XAUUSDc":
        issues.append("Broker atau simbol bukan HFM XAUUSDc.")
    if payload.get("mode") != "LOCAL_READ_ONLY" or payload.get("brokerVerified") is not True:
        issues.append("Verifikasi sumber data broker tidak lengkap.")
    if payload.get("status") != "HISTORICAL_ONLY":
        issues.append("Status data tidak ditandai HISTORICAL_ONLY.")
    try:
        begin, end = timestamp(payload["from"]), timestamp(payload["to"])
        if begin >= end:
            raise ValueError("Rentang waktu terbalik.")
    except (KeyError, ValueError, TypeError) as exc:
        issues.append(f"Metadata waktu tidak valid: {exc}")
        return summary
    tf_data = payload.get("timeframes")
    if not isinstance(tf_data, dict):
        issues.append("Field timeframes tidak ada.")
        return summary
    coverage = payload.get("coverage", {})
    if not isinstance(coverage, dict):
        coverage = {}
    if payload.get("warnings"):
        issues.append("Exporter melaporkan warning; periksa windows histori yang gagal.")
    for tf, seconds in INTERVALS.items():
        bars = tf_data.get(tf)
        result = {"bars": 0, "first": None, "last": None,
                  "largestGapHours": 0.0, "gapsOver3Intervals": 0,
                  "errors": [], "coversRequestedStart": False}
        summary["timeframes"][tf] = result
        if not isinstance(bars, list):
            result["errors"].append("Candle array tidak tersedia.")
            continue
        previous = None
        for index, bar in enumerate(bars):
            result["bars"] += 1
            if not isinstance(bar, dict) or any(key not in bar for key in REQUIRED):
                result["errors"].append(f"Bar {index}: field wajib hilang.")
                continue
            try:
                dt = timestamp(bar["time"])
                op, hi, lo, cl = (float(bar[k]) for k in ("open", "high", "low", "close"))
                vol, spread = bar["tickVolume"], bar["spreadPoints"]
                if not all(math.isfinite(x) and x > 0 for x in (op, hi, lo, cl)):
                    raise ValueError("Harga tidak positif / bukan angka finite")
                if hi < max(op, cl, lo) or lo > min(op, cl, hi):
                    raise ValueError("OHLC tidak konsisten")
                if type(vol) is not int or vol < 0 or type(spread) is not int or spread < 0:
                    raise ValueError("Volume atau spread tidak valid")
                if not begin <= dt < end or dt + timedelta(seconds=seconds) > end:
                    raise ValueError("Candle di luar periode / belum tertutup")
                if previous is not None:
                    delta = (dt - previous).total_seconds()
                    if delta <= 0:
                        raise ValueError("Timestamp duplikat atau tidak berurutan")
                    if delta % seconds != 0:
                        raise ValueError("Jarak timestamp tidak sesuai timeframe")
                    if delta > seconds * 3:
                        result["gapsOver3Intervals"] += 1
                        result["largestGapHours"] = max(result["largestGapHours"], round(delta / 3600, 2))
                if result["first"] is None:
                    result["first"] = dt.isoformat()
                result["last"] = dt.isoformat()
                previous = dt
            except (ValueError, TypeError, KeyError) as exc:
                if len(result["errors"]) < 20:
                    result["errors"].append(f"Bar {index}: {exc}")
        first = timestamp(result["first"]) if result["first"] else None
        actual_coverage = bool(first and first <= begin + timedelta(days=14))
        result["coversRequestedStart"] = actual_coverage
        declared = coverage.get(tf, {}) if isinstance(coverage.get(tf), dict) else {}
        if declared.get("bars") != result["bars"] or declared.get("coversRequestedStart") != actual_coverage:
            result["errors"].append("Metadata coverage tidak cocok dengan candle aktual.")
        if declared.get("windowsUnavailable", 0) != 0:
            result["errors"].append("Satu atau lebih window MT5 tidak tersedia.")
        if result["bars"] < 300 or not actual_coverage:
            result["errors"].append("Histori tidak mencukupi untuk klaim periode penuh.")
        if result["errors"]:
            issues.append(f"{tf}: {len(result['errors'])} masalah kualitas/kelengkapan.")
    summary["status"] = "PASS" if not issues else "FAIL"
    summary["requestedFrom"] = begin.isoformat()
    summary["requestedTo"] = end.isoformat()
    summary["note"] = ("PASS adalah pemeriksaan integritas dasar, bukan bukti tidak ada missing intraday, "
                       "bukan validasi terhadap quote eksternal, dan bukan validasi strategi. "
                       "Gap akhir pekan/libur lazim sehingga dihitung, bukan otomatis FAIL.")
    return summary


def main() -> None:
    parser = argparse.ArgumentParser(description="Audit lokal data ekspor HFM XAUUSDc")
    parser.add_argument("--input", type=Path, required=True)
    parser.add_argument("--report", type=Path, help="Lokasi laporan JSON opsional")
    args = parser.parse_args()
    try:
        with gzip.open(args.input, "rt", encoding="utf-8") as handle:
            data = json.load(handle)
        report = inspect(data)
    except (OSError, EOFError, ValueError, json.JSONDecodeError) as exc:
        raise SystemExit(f"FAIL: Tidak dapat membaca berkas histori: {exc}")
    print("AUDIT:", report["status"])
    for name, result in report["timeframes"].items():
        print(f"{name}: {result['bars']:,} bars | {result['first']} s/d {result['last']} "
              f"| gap >3 interval: {result['gapsOver3Intervals']} "
              f"| cakupan awal: {result['coversRequestedStart']}")
        for err in result["errors"][:5]:
            print("  -", err)
    for issue in report["issues"]:
        print("PERINGATAN:", issue)
    print(report["note"])
    if args.report:
        args.report.parent.mkdir(parents=True, exist_ok=True)
        args.report.write_text(json.dumps(report, indent=2, ensure_ascii=False), encoding="utf-8")
        print("Laporan:", args.report)
    if report["status"] != "PASS":
        raise SystemExit(2)


if __name__ == "__main__":
    main()
