"""Tests for predeclared execution-cost sensitivity scenarios, with fake history only."""
import unittest

from run_cost_sensitivity_5y import CASES, analyze_costs, check_reference
from backtest_baseline_5y import run_backtest
from test_audit_5y_history import valid_payload


class CostSensitivityTests(unittest.TestCase):
    def payload(self):
        p = valid_payload()
        p["specification"] = {"point": 0.01}
        return p

    def test_scenarios_are_fixed_and_have_structured_outputs(self):
        self.assertEqual(CASES, (("no_extra_costs", 0.0, 0.0),
                                 ("reference_10_10", 10.0, 10.0),
                                 ("stress_25_25", 25.0, 25.0)))
        result = analyze_costs(self.payload())
        self.assertEqual(result["status"], "RESEARCH_ONLY")
        self.assertEqual(result["qcGate"], "NOT_READY_FOR_LIVE")
        self.assertEqual(set(result["scenarios"]), {x[0] for x in CASES})
        self.assertNotIn("tradeLog", result)

    def test_compare_valid_reference(self):
        p = self.payload()
        reference = run_backtest(p, 10, 10)
        result = analyze_costs(p, reference)
        self.assertEqual(result["scenarios"]["reference_10_10"]["overall"]["netR"],
                         reference["overall"]["netR"])

    def test_reference_mismatch_fails_closed(self):
        p = self.payload()
        reference = run_backtest(p, 10, 10)
        reference["strategy"] = "CHANGED_STRATEGY"
        with self.assertRaisesRegex(ValueError, "strategy"):
            analyze_costs(p, reference)

    def test_wrong_reference_costs_fail(self):
        p = self.payload()
        reference = run_backtest(p, 0, 0)
        with self.assertRaisesRegex(ValueError, "10"):
            check_reference(run_backtest(p, 10, 10), reference)

    def test_fails_on_bad_historical_prices(self):
        p = self.payload()
        p["timeframes"]["M15"][1]["low"] = 9000
        with self.assertRaisesRegex(ValueError, "AUDIT FAIL"):
            analyze_costs(p)


if __name__ == "__main__":
    unittest.main()
