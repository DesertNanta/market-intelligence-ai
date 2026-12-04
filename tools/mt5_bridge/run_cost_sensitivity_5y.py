"""Local cost-sensitivity test of a FROZEN HFM XAUUSDc historical baseline.

Three predeclared additive-cost scenarios (points, per side where applicable):
  no_extra_costs: 0 slippage / 0 extra spread (historical spread still modeled)
  reference_10_10: 10 slippage / 10 extra spread
  stress_25_25: 25 slippage / 25 extra spread

No optimization, market API, MT5 login, network, automated trading or orders.
Reports in risk units (R), NOT account equity, dollars or guaranteed results.
"""
from __future__ import annotations

import argparse
import gzip
import json
import math
from pathlib import Path
from typing import Any

from audit_5y_history import inspect
from backtest_baseline_5y import run_backtest

CASES = (
    ("no_extra_costs", 0.0, 0.0),
    ("reference_10_10", 10.0, 10.0),
    ("stress_25_25", 25.0, 25.0),
)
PARTITIONS = ("train_3y", "validation_1y", "holdout_1y")


def check_reference(report: dict[str, Any], baseline: dict[str, Any]) -> None:
    """Reject accidentally comparing different data or versions of baseline."""
    if not isinstance(baseline, dict) or baseline.get("status") != "RESEARCH_ONLY":
        raise ValueError("Laporan reference baseline tidak valid.")
    for key in ("strategy", "source", "periods"):
        if baseline.get(key) != report.get(key):
            raise ValueError(f"Reference tidak cocok untuk {key}.")
    assumptions = baseline.get("assumptions", {})
    if assumptions.get("slippagePointsPerSide") != 10 or assumptions.get("extraSpreadPointsPerSide") != 10:
        raise ValueError("Reference harus memakai slippage 10 dan extra spread 10 points.")
    for part in ("overall", *PARTITIONS):
        old = baseline.get("overall") if part == "overall" else baseline.get("statistics", {}).get(part)
        new = report.get("overall") if part == "overall" else report.get("statistics", {}).get(part)
        if not isinstance(old, dict) or not isinstance(new, dict):
            raise ValueError(f"Statistik {part} tidak lengkap.")
        if old.get("trades") != new.get("trades"):
            raise ValueError(f"Jumlah trade berbeda pada {part}.")
        for item in ("netR", "profitFactor", "winRatePct", "maxDrawdownR"):
            a, b = old.get(item), new.get(item)
            if a is None or b is None:
                if a is not None or b is not None:
                    raise ValueError(f"{part}.{item} berbeda.")
            elif abs(float(a) - float(b)) > 0.002:
                raise ValueError(f"Reference berbeda: {part}.{item}.")


def analyze_costs(payload: dict[str, Any], reference: dict[str, Any] | None = None) -> dict[str, Any]:
    audit = inspect(payload)
    if audit["status"] != "PASS":
        raise ValueError("AUDIT FAIL, hentikan uji sensitivitas.")
    scenarios: dict[str, dict[str, Any]] = {}
    baseline_full = None
    for name, slippage, extra_spread in CASES:
        result = run_backtest(payload, slippage_points=slippage,
                              extra_spread_points=extra_spread)
        if result.get("status") != "RESEARCH_ONLY":
            raise ValueError("Strategi mengembalikan status tidak valid.")
        if name == "reference_10_10":
            baseline_full = result
            if reference is not None:
                check_reference(result, reference)
        scenarios[name] = {
            "slippagePointsPerSide": slippage,
            "extraSpreadPoints": extra_spread,
            "overall": result["overall"],
            "byPeriod": {p: result["statistics"][p] for p in PARTITIONS},
            "dataGapsM15Over45m": result["dataGapsM15Over45m"],
            "signalsSkippedDueToGaps": result["signalsSkippedDueToGaps"],
        }
    assert baseline_full is not None
    reference_net = scenarios["reference_10_10"]["overall"]["netR"]
    for row in scenarios.values():
        row["differenceNetRVsReference"] = round(row["overall"]["netR"] - reference_net, 3)
    holdout = [scenarios[name]["byPeriod"]["holdout_1y"] for name, _, _ in CASES]
    all_holdout_positive = all(s["netR"] > 0 and s["profitFactor"] is not None
                               and s["profitFactor"] > 1 and s["trades"] >= 100
                               for s in holdout)
    return {
        "status": "RESEARCH_ONLY",
        "modelFrozen": True,
        "method": "Same fixed strategy and chronological splits for 3 predeclared cost assumptions.",
        "source": baseline_full["source"],
        "strategy": baseline_full["strategy"],
        "periods": baseline_full["periods"],
        "scenarios": scenarios,
        "qcGate": "FURTHER_INDEPENDENT_TESTING_REQUIRED" if all_holdout_positive
                   else "NOT_READY_FOR_LIVE",
        "warnings": [
            "Even a positive result would not authorize live trading.",
            "Historical spreadPoints remains present in ALL scenarios, including no_extra_costs.",
            "Added costs can change entry filtering and stop/target outcomes, so metrics need not be monotonic.",
            "Model omits commission, swap, tick-level bid/ask, verified slippage and realistic broker execution.",
            "Holdout is already examined and MUST NOT be re-used as an independent test for a revised model.",
            "Compare these scenarios, but do not tune rules or costs to maximize holdout performance.",
            "Statistics are in R, not USD, IDR or percentage equity.",
        ],
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="Offline HFM backtest sensitivity")
    parser.add_argument("--input", type=Path, required=True, help="Local completed .json.gz history")
    parser.add_argument("--output", type=Path, required=True, help="Summary-only JSON output")
    parser.add_argument("--compare-reference", type=Path, default=None,
                        help="Optional prior baseline 10/10 JSON; fail on unexpected mismatch")
    args = parser.parse_args()
    try:
        with gzip.open(args.input, "rt", encoding="utf-8") as fh:
            payload = json.load(fh)
        reference = (json.loads(args.compare_reference.read_text(encoding="utf-8"))
                     if args.compare_reference else None)
        summary = analyze_costs(payload, reference)
    except (OSError, ValueError, TypeError, KeyError, json.JSONDecodeError) as exc:
        raise SystemExit(f"STRESS TEST GAGAL: {exc}")
    print("STATUS:", summary["status"], "| QC:", summary["qcGate"])
    for name, row in summary["scenarios"].items():
        overall, holdout = row["overall"], row["byPeriod"]["holdout_1y"]
        print(f"{name}: TOTAL {overall['trades']} trade | {overall['netR']}R "
              f"| HOLDOUT {holdout['trades']} trade, {holdout['netR']}R, "
              f"PF {holdout['profitFactor']} | delta total vs ref "
              f"{row['differenceNetRVsReference']}R")
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(summary, ensure_ascii=False, indent=2, allow_nan=False),
                           encoding="utf-8")
    print("LAPORAN:", args.output)
    print("PERHATIAN: Tidak ada simulasi komisi, swap maupun spread tick-level. Jangan entry live.")


if __name__ == "__main__":
    main()
