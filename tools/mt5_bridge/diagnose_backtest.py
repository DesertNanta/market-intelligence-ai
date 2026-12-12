"""Offline diagnostic summary of a local HFM baseline backtest JSON report.

Run on the already-generated report, not the large compressed MT5 export.
Does not change signals or retroactively optimize the holdout year.
No internet, MT5, orders, cloud, or credentials.
"""
from __future__ import annotations

import argparse
import json
import math
from collections import defaultdict
from datetime import datetime, timedelta, timezone
from pathlib import Path

WITA = timezone(timedelta(hours=8))
PERIODS = ("train_3y", "validation_1y", "holdout_1y")


def summary(records: list[dict]) -> dict:
    numbers = [float(t["r"]) for t in records]
    wins = sum(x > 0 for x in numbers)
    losses = sum(x < 0 for x in numbers)
    gross_win = sum(x for x in numbers if x > 0)
    gross_loss = -sum(x for x in numbers if x < 0)
    equity = peak = drawdown = 0.0
    losing_streak = longest_streak = 0
    for r in numbers:
        equity += r
        peak = max(peak, equity)
        drawdown = max(drawdown, peak - equity)
        losing_streak = losing_streak + 1 if r < 0 else 0
        longest_streak = max(longest_streak, losing_streak)
    return {
        "trades": len(records),
        "winRatePct": round(wins / len(records) * 100, 2) if records else None,
        "netR": round(sum(numbers), 3),
        "expectancyR": round(sum(numbers) / len(records), 4) if records else None,
        "profitFactor": round(gross_win / gross_loss, 3) if gross_loss > 0 else None,
        "maxDrawdownR": round(drawdown, 3),
        "longestLosingStreak": longest_streak,
        "wins": wins,
        "losses": losses,
        "breakevenTrades": len(records) - wins - losses,
    }


def validate(payload: dict) -> list[dict]:
    if not isinstance(payload, dict) or payload.get("status") != "RESEARCH_ONLY":
        raise ValueError("File bukan laporan backtest RESEARCH_ONLY.")
    source = payload.get("source")
    if not isinstance(source, dict) or source.get("symbol") != "XAUUSDc" or source.get("broker") != "HFM":
        raise ValueError("Laporan bukan HFM XAUUSDc.")
    if source.get("audit") != "PASS":
        raise ValueError("Audit sumber histori belum PASS.")
    if not isinstance(payload.get("statistics"), dict):
        raise ValueError("Statistik asli tidak ditemukan.")
    trades = payload.get("tradeLog")
    if not isinstance(trades, list):
        raise ValueError("tradeLog tidak ditemukan.")
    parsed = []
    for i, trade in enumerate(trades):
        if not isinstance(trade, dict):
            raise ValueError(f"Trade {i} bukan objek.")
        if trade.get("direction") not in {"BUY", "SELL"}:
            raise ValueError(f"Trade {i} direction tidak valid.")
        amount = trade.get("r")
        if type(amount) not in (int, float) or not math.isfinite(amount):
            raise ValueError(f"Trade {i} R tidak valid.")
        try:
            entered = datetime.fromisoformat(trade["entryTime"].replace("Z", "+00:00"))
            exited = datetime.fromisoformat(trade["exitTime"].replace("Z", "+00:00"))
        except (KeyError, TypeError, ValueError) as e:
            raise ValueError(f"Trade {i} timestamp tidak valid: {e}") from e
        if entered.tzinfo is None or exited.tzinfo is None or exited < entered:
            raise ValueError(f"Trade {i} timestamps tidak berurutan.")
        parsed.append({**trade, "_entry": entered.astimezone(timezone.utc),
                       "_exit": exited.astimezone(timezone.utc)})
    parsed.sort(key=lambda t: (t["_entry"], t["_exit"]))
    # Compare logged total against printed overall, to avoid reporting wrong file.
    original = payload.get("overall", {})
    if original.get("trades") != len(parsed):
        raise ValueError("Jumlah trade tidak cocok dengan laporan.")
    if abs(summary(parsed)["netR"] - float(original.get("netR", float("nan")))) > 0.02:
        raise ValueError("Net R tidak cocok dengan laporan.")
    return parsed


def analyze(payload: dict) -> dict:
    trades = validate(payload)
    bounds = payload.get("periods", {})
    if not isinstance(bounds, dict) or set(PERIODS) - set(bounds):
        raise ValueError("Definisi train/validation/holdout tidak lengkap.")
    partitions = {}
    for name in PERIODS:
        row = bounds[name]
        left = datetime.fromisoformat(row["from"].replace("Z", "+00:00"))
        right = datetime.fromisoformat(row["toExclusive"].replace("Z", "+00:00"))
        if left.tzinfo is None or right.tzinfo is None or left >= right:
            raise ValueError("Batas periode tidak valid.")
        partitions[name] = (left.astimezone(timezone.utc), right.astimezone(timezone.utc))
    classified = defaultdict(list)
    by_side = defaultdict(list)
    by_reason = defaultdict(list)
    by_year = defaultdict(list)
    by_utc_hour = defaultdict(list)
    by_wita_hour = defaultdict(list)
    by_month = defaultdict(list)
    out_of_range = 0
    for trade in trades:
        start = trade["_entry"]
        period = next((p for p, (lo, hi) in partitions.items() if lo <= start < hi), None)
        if period is None:
            out_of_range += 1
            continue
        classified[period].append(trade)
        by_side[(period, trade["direction"])].append(trade)
        by_reason[(period, trade["exitReason"])].append(trade)
        by_year[(period, str(start.year))].append(trade)
        by_utc_hour[(period, f"{start.hour:02d}:00 UTC")].append(trade)
        wita = start.astimezone(WITA)
        by_wita_hour[(period, f"{wita.hour:02d}:00 WITA")].append(trade)
        by_month[(period, wita.strftime("%Y-%m"))].append(trade)
    if out_of_range:
        raise ValueError(f"{out_of_range} trade di luar split yang didefinisikan.")
    for p in PERIODS:
        expected = payload["statistics"][p].get("trades")
        if expected != len(classified[p]):
            raise ValueError(f"Jumlah {p} berbeda dengan laporan awal.")

    def grouped(data):
        return {p: {str(k): summary(v) for (period, k), v in
                    sorted(data.items()) if period == p} for p in PERIODS}

    holdout = summary(classified["holdout_1y"])
    return {
        "status": "DIAGNOSTIC_ONLY",
        "source": {
            "strategy": payload.get("strategy"),
            "broker": "HFM",
            "symbol": "XAUUSDc",
            "assumptions": payload.get("assumptions"),
        },
        "overall": summary(trades),
        "periodSummary": {p: summary(classified[p]) for p in PERIODS},
        "byDirection": grouped(by_side),
        "byExitReason": grouped(by_reason),
        "byCalendarYearUTC": grouped(by_year),
        "byEntryHourUTC": grouped(by_utc_hour),
        "byEntryHourWITA": grouped(by_wita_hour),
        "byEntryMonthWITA": grouped(by_month),
        "holdoutStatus": "NEGATIVE" if holdout["netR"] < 0 else
                         ("INCONCLUSIVE" if holdout["trades"] < 100 else "UNVERIFIED_POSITIVE"),
        "interpretation": [
            "Diagnostics are exploratory; selecting filters from holdout creates data snooping.",
            "Session hour buckets are not broker session labels or DST-adjusted US/EU sessions.",
            "Breakdowns are not independent evidence of profitability.",
            "Spread is estimated from M15 bars; commission/swap/tick execution are not modeled.",
            "This script reads only the JSON report, not the MT5 terminal or any live quote.",
        ],
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="Diagnose HFM baseline results, locally.")
    parser.add_argument("--input", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    try:
        data = json.loads(args.input.read_text(encoding="utf-8"))
        result = analyze(data)
    except (OSError, ValueError, TypeError, KeyError, json.JSONDecodeError) as exc:
        raise SystemExit(f"DIAGNOSIS GAGAL: {exc}")
    print("DIAGNOSIS:", result["status"])
    for name in PERIODS:
        s = result["periodSummary"][name]
        print(f"{name}: {s['trades']} trade | net {s['netR']}R | PF {s['profitFactor']} "
              f"| longest loss streak {s['longestLosingStreak']}")
        for direction, stats in result["byDirection"][name].items():
            print(f"  {direction}: {stats['trades']} trade | {stats['netR']}R "
                  f"| PF {stats['profitFactor']}")
    print("HOLDOUT:", result["holdoutStatus"])
    print("CATATAN: Jangan memilih jam/arah menguntungkan dari holdout tanpa uji baru.")
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(result, ensure_ascii=False, indent=2, allow_nan=False), encoding="utf-8")
    print("REPORT:", args.output)


if __name__ == "__main__":
    main()
