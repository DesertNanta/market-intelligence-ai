"""Deterministic offline QC tests for HFM V2-A experimental backtest.

No broker, no network, no order_send. These synthetic fixtures are not evidence
of trading profitability and do not replace owner's local-history test.
"""
from __future__ import annotations

import unittest
from datetime import datetime, timezone

from audit_5y_history import inspect
from test_audit_5y_history import valid_payload
from backtest_v2_research import (analyze, exit_bar, exit_quote, find_candidate_events,
                                  simulate, SCENARIOS)
from v2_research_signals import scan


class V2BacktestTests(unittest.TestCase):
    def fixture(self):
        d = valid_payload()
        d["specification"] = {"point": 0.01}
        return d

    def test_scanner_crosscheck_and_no_old_holdout(self):
        d = self.fixture()
        events, counts = find_candidate_events(d)
        s = scan(d)
        for name in ("train_3y", "validation_1y"):
            self.assertEqual(counts[name], s["periods"][name]["candidates"])
        result = analyze(d)
        self.assertTrue(result["holdoutNotReadForPnl"])
        self.assertFalse(result["tradeReady"])
        self.assertEqual(set(result["scenarios"]), {x[0] for x in SCENARIOS})
        self.assertNotIn("holdout_1y", result["scenarios"]["reference_10_10"]["byPeriod"])

    def test_reject_corrupt_prices_or_point(self):
        d = self.fixture()
        d["timeframes"]["M15"][8]["high"] = 100
        with self.assertRaisesRegex(ValueError, "Audit"):
            analyze(d)
        d = self.fixture()
        d["specification"]["point"] = 0
        with self.assertRaisesRegex(ValueError, "point"):
            analyze(d)

    def test_sell_exit_pays_ask_and_slippage(self):
        bar = {"open": 3500, "high": 3502, "low": 3498,
               "close": 3501, "spreadPoints": 20}
        self.assertAlmostEqual(exit_quote(bar, -1, .01, 10, "close"), 3501.30)
        self.assertAlmostEqual(exit_quote(bar, 1, .01, 10, "close"), 3501)

    def test_stop_first_if_stop_and_target_both_touched(self):
        bar = {"open": 3500, "high": 3505, "low": 3495,
               "close": 3500, "spreadPoints": 20}
        pos = {"direction": 1, "stop": 3497.0, "target": 3503.0}
        price, reason = exit_bar(pos, bar, .01, 10, .1, False, 1)
        self.assertEqual(reason, "BOTH_STOP_FIRST")
        self.assertAlmostEqual(price, 3496.90)

    def test_gap_exit_before_target_or_stop(self):
        b = {"open": 3510, "high": 3515, "low": 3505, "close": 3512, "spreadPoints": 20}
        pos = {"direction": 1, "stop": 3490, "target": 3505}
        price, reason = exit_bar(pos, b, .01, 10, .1, True, 2)
        self.assertEqual(reason, "GAP_OPEN")
        self.assertAlmostEqual(price, 3509.9)

    def test_target_gap_is_not_a_favorable_windfall(self):
        b = {"open": 3510, "high": 3514, "low": 3508, "close": 3512, "spreadPoints": 20}
        pos = {"direction": 1, "stop": 3490, "target": 3505}
        price, reason = exit_bar(pos, b, .01, 10, .1, False, 2)
        self.assertEqual(reason, "TARGET_AT_OPEN")
        self.assertAlmostEqual(price, 3504.9)

    def test_hold_timeout(self):
        bar = {"open": 3500, "high": 3502, "low": 3498,
               "close": 3501, "spreadPoints": 20}
        pos = {"direction": 1, "stop": 3495, "target": 3505}
        self.assertIsNone(exit_bar(pos, bar, .01, 10, .1, False, 31))
        self.assertEqual(exit_bar(pos, bar, .01, 10, .1, False, 32)[1], "TIME_EXIT")

    def test_next_open_entry_never_same_signal_bar(self):
        data = self.fixture()
        bars = data["timeframes"]["M15"]
        event = {
            2: {
                "side": 1, "atr": 2.0,
                "signalClosedEpoch": datetime.fromisoformat(bars[2]["time"]).timestamp(),
                "segment": "train_3y",
            }
        }
        result = simulate(data, event, 10, 10)
        self.assertEqual(result["byPeriod"]["train_3y"]["statistics"]["trades"], 1)
        t = result["tradeLog"][0]
        self.assertEqual(t["entryTime"], bars[2]["time"])
        self.assertNotEqual(t["entryTime"], bars[1]["time"])

    def test_bad_spread_assumption_fails_closed(self):
        with self.assertRaises(ValueError):
            simulate(self.fixture(), {}, float("nan"), 0)


if __name__ == "__main__":
    unittest.main()
