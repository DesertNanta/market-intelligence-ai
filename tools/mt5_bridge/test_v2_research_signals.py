"""V2-A research signal scanner unit tests using synthetic history only."""
import unittest

from test_audit_5y_history import valid_payload
from v2_research_signals import Indicators, Wilder14, next_ema, scan


class V2ResearchTests(unittest.TestCase):
    def fixture(self):
        payload = valid_payload()
        payload["specification"] = {"point": 0.01}
        return payload

    def test_no_live_or_holdout_signals(self):
        result = scan(self.fixture())
        self.assertEqual(result["status"], "EXPLORATORY_SIGNAL_FREQUENCY_ONLY")
        self.assertIs(result["tradeReady"], False)
        self.assertTrue(result["bounds"]["inspectedHoldoutExcluded"])
        self.assertEqual(set(result["periods"]), {"train_3y", "validation_1y"})
        self.assertNotIn("profitFactor", str(result))
        self.assertNotIn("netR", str(result))

    def test_audit_failure_prevents_scanning(self):
        payload = self.fixture()
        payload["timeframes"]["M15"][5]["high"] = 100
        with self.assertRaisesRegex(ValueError, "Audit"):
            scan(payload)

    def test_invalid_broker_point_prevents_scanning(self):
        payload = self.fixture()
        payload["specification"]["point"] = 0
        with self.assertRaisesRegex(ValueError, "point"):
            scan(payload)

    def test_ema_formula(self):
        self.assertEqual(next_ema(None, 100.0, 20), 100.0)
        self.assertAlmostEqual(next_ema(100.0, 110.0, 20), 100 + 20 / 21)

    def test_wilder_seed_and_smooth(self):
        tracker = Wilder14()
        for _ in range(13):
            self.assertIsNone(tracker.update(14))
        self.assertAlmostEqual(tracker.update(14), 14.0)
        self.assertAlmostEqual(tracker.update(0), 13.0)

    def test_indicator_rsi_for_flat_close_is_50(self):
        ind = Indicators()
        for i in range(45):
            obj = ind.update({"open": 100, "high": 101, "low": 99, "close": 100})
        self.assertEqual(obj["rsi"], 50.0)


if __name__ == "__main__":
    unittest.main()
