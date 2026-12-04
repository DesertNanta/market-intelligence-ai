"""Synthetic offline QC tests for diagnosis of HFM V2 backtest JSON only."""
from __future__ import annotations

import copy
import unittest

from diagnose_v2_backtest import diagnose, SCENARIOS, PERIODS


def stats(n: int, net: float) -> dict:
    return {"trades": n, "netR": net, "profitFactor": 0.8 if net < 0 else 1.2,
            "winRatePct": 40.0, "maxDrawdownR": 2.0}


def fixture() -> dict:
    scenarios = {}
    for name in SCENARIOS:
        periods = {}
        for period in PERIODS:
            periods[period] = {
                "entryCandidates": 4, "skippedBusy": 2, "skippedGap": 0,
                "skippedPeriodBoundary": 0, "skippedRiskVsCost": 0,
                "statistics": stats(2, -1.0),
                "byDirection": {"BUY": stats(1, -0.6),
                                "SELL": stats(1, -0.4)},
            }
        scenarios[name] = {"overall": stats(4, -2.0), "byPeriod": periods}
    return {
        "status": "EXPLORATORY_BACKTEST_ONLY", "tradeReady": False,
        "holdoutNotReadForPnl": True, "notAForwardTest": True,
        "source": {"broker": "HFM", "symbol": "XAUUSDc"},
        "bounds": {"inspectedHoldoutExcluded": True},
        "scenarios": scenarios,
        "candidateSetupCountsCrossChecked":
            {"train_3y": 4, "validation_1y": 4},
    }


class V2DiagnosisTests(unittest.TestCase):
    def test_frozen_all_scenarios_never_trade_ready(self):
        result = diagnose(fixture())
        self.assertEqual(result["status"], "DIAGNOSTIC_ONLY")
        self.assertFalse(result["tradeReady"])
        self.assertEqual(result["qcGate"], "NOT_READY_FOR_LIVE")
        self.assertEqual(result["scenarios"]["reference_10_10"]
                         ["byPeriod"]["train_3y"]["busyPct"], 50.0)

    def test_reject_holdout_included(self):
        report = fixture()
        report["scenarios"]["reference_10_10"]["byPeriod"]["holdout_1y"] = {}
        with self.assertRaisesRegex(ValueError, "holdout"):
            diagnose(report)

    def test_reject_trade_ready_true(self):
        report = fixture()
        report["tradeReady"] = True
        with self.assertRaisesRegex(ValueError, "Pengaman"):
            diagnose(report)

    def test_reject_direction_mismatch(self):
        report = fixture()
        report["scenarios"]["reference_10_10"]["byPeriod"]["train_3y"]
        report["scenarios"]["reference_10_10"]["byPeriod"]["train_3y"]["byDirection"]["BUY"]["netR"] = 2
        with self.assertRaisesRegex(ValueError, "BUY/SELL"):
            diagnose(report)

    def test_reject_bad_candidate_funnel(self):
        report = fixture()
        report["scenarios"]["no_extra_costs"]["byPeriod"]["validation_1y"]["skippedBusy"] = 1
        with self.assertRaisesRegex(ValueError, "Funnel"):
            diagnose(report)

    def test_v1_unpaired_reference_deltas(self):
        report = fixture()
        v1 = {
            "status": "RESEARCH_ONLY",
            "source": {"broker": "HFM", "symbol": "XAUUSDc"},
            "scenarios": {
                scenario: {"byPeriod": {
                    part: stats(7, -4.0) for part in PERIODS
                }} for scenario in SCENARIOS
            },
        }
        result = diagnose(report, v1)
        self.assertEqual(
            result["baselineV1Comparison"]["reference_10_10"]
                  ["train_3y"]["deltaNetRUnpaired"], 3.0
        )
        self.assertEqual(result["qcGate"], "NOT_READY_FOR_LIVE")


if __name__ == "__main__":
    unittest.main()
