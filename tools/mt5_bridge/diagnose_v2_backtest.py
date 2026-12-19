"""Read-only QC analysis of a completed V2-A exploratory backtest JSON report.

No MT5 connection, re-export, trading, optimization, or market data download.
Summarizes original scenario/period/direction statistics, validates internal
consistency and blocks live readiness. Previously inspected holdout remains
excluded. Optional comparison against Baseline V1 is UNPAIRED research only.
"""
from __future__ import annotations

import argparse
import json
import math
from pathlib import Path
from typing import Any

SCENARIOS = ("no_extra_costs", "reference_10_10", "stress_25_25")
PERIODS = ("train_3y", "validation_1y")
SIDES = ("BUY", "SELL")


def finite_number(value: Any, field: str) -> float:
    if type(value) not in (int, float) or not math.isfinite(value):
        raise ValueError(f"Angka tidak valid: {field}")
    return float(value)


def metric(row: dict, prefix: str) -> dict:
    if not isinstance(row, dict):
        raise ValueError(f"Statistik {prefix} hilang.")
    count = row.get("trades")
    if type(count) is not int or count < 0:
        raise ValueError(f"Jumlah trades tidak valid: {prefix}")
    net = finite_number(row.get("netR"), f"{prefix}.netR")
    pf = row.get("profitFactor")
    if pf is not None and (type(pf) not in (float, int) or
                           not math.isfinite(pf) or pf < 0):
        raise ValueError(f"Profit factor tidak valid: {prefix}")
    wr = row.get("winRatePct")
    if wr is not None and not 0 <= finite_number(wr, f"{prefix}.winRatePct") <= 100:
        raise ValueError(f"Win rate tidak valid: {prefix}")
    dd = finite_number(row.get("maxDrawdownR"), f"{prefix}.maxDrawdownR")
    if dd < 0:
        raise ValueError(f"Drawdown tidak valid: {prefix}")
    return {"trades": count, "netR": net, "profitFactor": pf,
            "winRatePct": wr, "maxDrawdownR": dd}


def diagnose(report: dict, v1_reference: dict | None = None) -> dict:
    if not isinstance(report, dict) or report.get("status") != "EXPLORATORY_BACKTEST_ONLY":
        raise ValueError("File bukan laporan backtest V2-A.")
    if report.get("tradeReady") is not False or report.get("holdoutNotReadForPnl") is not True:
        raise ValueError("Pengaman live/holdout V2 tidak lengkap.")
    source = report.get("source", {})
    if not isinstance(source, dict) or source.get("broker") != "HFM" or source.get("symbol") != "XAUUSDc":
        raise ValueError("Sumber harus HFM XAUUSDc.")
    bounds = report.get("bounds", {})
    if not isinstance(bounds, dict) or bounds.get("inspectedHoldoutExcluded") is not True:
        raise ValueError("Holdout historis lama tidak ditandai dikecualikan.")
    scenarios = report.get("scenarios")
    if not isinstance(scenarios, dict) or set(scenarios) != set(SCENARIOS):
        raise ValueError("Skenario biaya tidak lengkap.")
    candidate_counts = report.get("candidateSetupCountsCrossChecked")
    if not isinstance(candidate_counts, dict):
        raise ValueError("Cross-check jumlah kandidat tidak ditemukan.")
    rows = {}
    for name in SCENARIOS:
        item = scenarios[name]
        if not isinstance(item, dict):
            raise ValueError(f"Skenario {name} bukan objek.")
        overall = metric(item.get("overall"), f"{name}.overall")
        by_period = item.get("byPeriod")
        if not isinstance(by_period, dict) or set(by_period) != set(PERIODS):
            raise ValueError(f"Periode {name} tidak valid; holdout harus dikecualikan.")
        periods = {}
        for part in PERIODS:
            source_row = by_period[part]
            if not isinstance(source_row, dict):
                raise ValueError(f"{name}.{part} tidak valid.")
            stats = metric(source_row.get("statistics"), f"{name}.{part}")
            directions = source_row.get("byDirection")
            if not isinstance(directions, dict) or set(directions) != set(SIDES):
                raise ValueError(f"Breakdown BUY/SELL hilang: {name}.{part}")
            sides = {s: metric(directions[s], f"{name}.{part}.{s}") for s in SIDES}
            if sum(d["trades"] for d in sides.values()) != stats["trades"]:
                raise ValueError(f"Jumlah BUY/SELL berbeda: {name}.{part}")
            if abs(sum(d["netR"] for d in sides.values()) - stats["netR"]) > 0.006:
                raise ValueError(f"Net R BUY/SELL berbeda: {name}.{part}")
            candidate = source_row.get("entryCandidates")
            busy = source_row.get("skippedBusy")
            gap = source_row.get("skippedGap")
            boundary = source_row.get("skippedPeriodBoundary")
            risk = source_row.get("skippedRiskVsCost")
            nums = (candidate, busy, gap, boundary, risk)
            if any(type(x) is not int or x < 0 for x in nums):
                raise ValueError(f"Hitungan seleksi kandidat rusak: {name}.{part}")
            if candidate != candidate_counts.get(part):
                raise ValueError(f"Candidate count tidak cocok dengan scanner: {name}.{part}")
            # One candidate can create at most one trade; positions can end by segment.
            if stats["trades"] + busy + gap + boundary + risk != candidate:
                raise ValueError(f"Funnel kandidat tidak cocok: {name}.{part}")
            periods[part] = {
                "summary": stats, "byDirection": sides,
                "candidates": candidate,
                "skippedBecauseActive": busy,
                "skippedBecauseGap": gap,
                "skippedBecauseBoundary": boundary,
                "skippedRiskVsCost": risk,
                "busyPct": round(100 * busy / candidate, 2) if candidate else None,
            }
        if overall["trades"] != sum(periods[p]["summary"]["trades"] for p in PERIODS):
            raise ValueError(f"Total trade berbeda: {name}")
        if abs(overall["netR"] - sum(periods[p]["summary"]["netR"] for p in PERIODS)) > 0.006:
            raise ValueError(f"Total net R berbeda: {name}")
        rows[name] = {"overall": overall, "byPeriod": periods}

    baseline_comparison = None
    if v1_reference is not None:
        if not isinstance(v1_reference, dict) or v1_reference.get("status") != "RESEARCH_ONLY":
            raise ValueError("Laporan V1 sensitivity tidak valid.")
        bsource = v1_reference.get("source", {})
        if bsource.get("broker") != "HFM" or bsource.get("symbol") != "XAUUSDc":
            raise ValueError("Sumber V1 tidak cocok.")
        old_scenarios = v1_reference.get("scenarios")
        if not isinstance(old_scenarios, dict):
            raise ValueError("Skenario V1 tidak ada.")
        baseline_comparison = {}
        for name in SCENARIOS:
            older = old_scenarios.get(name, {}).get("byPeriod", {})
            if any(part not in older for part in PERIODS):
                raise ValueError(f"V1 {name} period tidak lengkap.")
            baseline_comparison[name] = {
                part: {
                    "v1": metric(older[part], f"v1.{name}.{part}"),
                    "v2": rows[name]["byPeriod"][part]["summary"],
                    "deltaNetRUnpaired": round(
                        rows[name]["byPeriod"][part]["summary"]["netR"] -
                        finite_number(older[part].get("netR"), f"v1.{name}.{part}.netR"), 3),
                }
                for part in PERIODS
            }

    train = rows["reference_10_10"]["byPeriod"]["train_3y"]["summary"]
    validation = rows["reference_10_10"]["byPeriod"]["validation_1y"]["summary"]
    stress_validation = rows["stress_25_25"]["byPeriod"]["validation_1y"]["summary"]
    flags = {
        "referenceTrainingNegative": train["netR"] <= 0 or
                                     train["profitFactor"] is None or train["profitFactor"] <= 1,
        "referenceValidationWeakOrNegative": validation["netR"] <= 0 or
                                             validation["profitFactor"] is None or
                                             validation["profitFactor"] <= 1,
        "stressedValidationNegative": stress_validation["netR"] <= 0 or
                                      stress_validation["profitFactor"] is None or
                                      stress_validation["profitFactor"] <= 1,
        "previousHoldoutAlreadyInspected": True,
        "tickBidAskAndRealCommissionsNotModeled": True,
    }
    return {
        "status": "DIAGNOSTIC_ONLY",
        "tradeReady": False,
        "qcGate": "NOT_READY_FOR_LIVE",
        "source": source,
        "strategy": report.get("strategy"),
        "flags": flags,
        "scenarios": rows,
        "baselineV1Comparison": baseline_comparison,
        "interpretation": [
            "V2 training and validation are exploratory; original holdout was previously inspected.",
            "BUY/SELL breakdown is retrospective: do not select a profitable side from this report.",
            "Busy-candidate percentages describe the signal funnel, not missed tradable profits.",
            "V1 vs V2 comparison uses different trades, so delta net R is NOT a paired cost estimate.",
            "All scenarios model sampled spread, not verified historical tick Bid/Ask.",
            "Do not send orders or generate ENTRY_READY from this report.",
        ],
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="Read-only HFM V2 QC diagnosis from JSON")
    parser.add_argument("--input", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--compare-v1", type=Path)
    args = parser.parse_args()
    try:
        data = json.loads(args.input.read_text(encoding="utf-8"))
        previous = (json.loads(args.compare_v1.read_text(encoding="utf-8"))
                    if args.compare_v1 else None)
        report = diagnose(data, previous)
    except (OSError, ValueError, TypeError, KeyError, json.JSONDecodeError) as exc:
        raise SystemExit(f"DIAGNOSIS V2 GAGAL: {exc}")
    print("STATUS:", report["status"], "| QC:", report["qcGate"])
    for scenario in SCENARIOS:
        print("SCENARIO:", scenario)
        for part in PERIODS:
            row = report["scenarios"][scenario]["byPeriod"][part]
            summary = row["summary"]
            print(f"  {part}: {summary['trades']} trade | net {summary['netR']}R | "
                  f"PF {summary['profitFactor']} | busy {row['busyPct']}%")
            for side in SIDES:
                stats = row["byDirection"][side]
                print(f"    {side}: {stats['trades']} trade | net {stats['netR']}R | "
                      f"PF {stats['profitFactor']}")
    print("QC flags:", json.dumps(report["flags"], ensure_ascii=False))
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(report, indent=2, ensure_ascii=False,
                                      allow_nan=False), encoding="utf-8")
    print("REPORT:", args.output)
    print("Tidak ada perubahan strategi, backtest ulang, atau rekomendasi entry live.")


if __name__ == "__main__":
    main()
