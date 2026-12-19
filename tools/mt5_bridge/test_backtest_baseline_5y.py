"""Offline verification of HFM chronological backtest research engine."""
import unittest
from datetime import datetime, timedelta, timezone

from audit_5y_history import inspect
from backtest_baseline_5y import run_backtest, summarize
from test_audit_5y_history import valid_payload


class BacktestBaselineTests(unittest.TestCase):
    def test_valid_fixture_runs_without_broker_or_orders(self):
        data = valid_payload()
        data["specification"] = {"point": 0.01}
        result = run_backtest(data, slippage_points=10)
        self.assertEqual(result["status"], "RESEARCH_ONLY")
        self.assertEqual(result["source"]["audit"], "PASS")
        self.assertEqual(set(result["statistics"]),
                         {"train_3y", "validation_1y", "holdout_1y"})
        self.assertEqual(result["assumptions"]["slippagePointsPerSide"], 10)

    def test_invalid_history_fails_closed(self):
        data = valid_payload()
        data["specification"] = {"point": 0.01}
        data["timeframes"]["M15"][4]["high"] = 3000
        self.assertEqual(inspect(data)["status"], "FAIL")
        with self.assertRaisesRegex(ValueError, "Audit integrity FAIL"):
            run_backtest(data, 10)

    def test_missing_price_point_fails_closed(self):
        data = valid_payload()
        with self.assertRaisesRegex(ValueError, "specification.point"):
            run_backtest(data, 10)

    def test_invalid_slippage_fails_closed(self):
        data = valid_payload()
        data["specification"] = {"point": 0.01}
        for number in (-1, float("nan"), float("inf")):
            with self.assertRaises(ValueError):
                run_backtest(data, number)

    def test_empty_summary_is_not_fabricated(self):
        result = summarize([])
        self.assertEqual(result["trades"], 0)
        self.assertIsNone(result["winRatePct"])
        self.assertIsNone(result["profitFactor"])
        self.assertEqual(result["netR"], 0)

    def test_both_stop_first_is_counted(self):
        result = summarize([
            {"r": -1.2, "exitReason": "BOTH_STOP_FIRST"},
            {"r": 2, "exitReason": "TARGET"},
        ])
        self.assertEqual(result["bothTouchedStopFirst"], 1)
        self.assertAlmostEqual(result["profitFactor"], 2 / 1.2, places=3)

    def test_deterministic_repeated_run(self):
        data = valid_payload()
        data["specification"] = {"point": 0.01}
        first = run_backtest(data, 8, 4)
        second = run_backtest(data, 8, 4)
        self.assertEqual(first, second)


if __name__ == "__main__":
    unittest.main()
