"""Offline tests for HFM baseline diagnosis on synthetic, non-broker data."""
import unittest
from datetime import datetime, timedelta, timezone

from diagnose_backtest import analyze

BEGIN = datetime(2021, 12, 4, tzinfo=timezone.utc)
B1 = datetime(2024, 12, 4, tzinfo=timezone.utc)
B2 = datetime(2025, 12, 4, tzinfo=timezone.utc)
END = datetime(2026, 12, 4, tzinfo=timezone.utc)


def fixture():
    def trade(t, side, result, reason):
        return {
            "entryTime": t.isoformat(), "exitTime": (t + timedelta(minutes=15)).isoformat(),
            "direction": side, "r": result, "exitReason": reason,
        }
    trades = [
        trade(BEGIN + timedelta(days=10), "BUY", -1, "STOP"),
        trade(BEGIN + timedelta(days=15), "SELL", 2, "TARGET"),
        trade(B1 + timedelta(days=10), "BUY", -1, "STOP"),
        trade(B2 + timedelta(days=10), "SELL", -1.5, "GAP_OPEN"),
    ]
    return {
        "status": "RESEARCH_ONLY",
        "strategy": "UNIT_TEST_ONLY",
        "source": {"symbol": "XAUUSDc", "broker": "HFM", "audit": "PASS"},
        "statistics": {"train_3y": {"trades": 2},
                       "validation_1y": {"trades": 1}, "holdout_1y": {"trades": 1}},
        "overall": {"trades": 4, "netR": -1.5},
        "periods": {
            "train_3y": {"from": BEGIN.isoformat(), "toExclusive": B1.isoformat()},
            "validation_1y": {"from": B1.isoformat(), "toExclusive": B2.isoformat()},
            "holdout_1y": {"from": B2.isoformat(), "toExclusive": END.isoformat()},
        },
        "tradeLog": trades,
    }


class DiagnosticsTests(unittest.TestCase):
    def test_groups_and_holdout(self):
        result = analyze(fixture())
        self.assertEqual(result["status"], "DIAGNOSTIC_ONLY")
        self.assertEqual(result["periodSummary"]["train_3y"]["netR"], 1)
        self.assertEqual(result["periodSummary"]["holdout_1y"]["netR"], -1.5)
        self.assertEqual(result["holdoutStatus"], "NEGATIVE")
        self.assertEqual(result["byDirection"]["holdout_1y"]["SELL"]["trades"], 1)

    def test_reject_missing_trade_log(self):
        d = fixture()
        del d["tradeLog"]
        with self.assertRaisesRegex(ValueError, "tradeLog"):
            analyze(d)

    def test_reject_changed_total(self):
        d = fixture()
        d["overall"]["netR"] = 100
        with self.assertRaisesRegex(ValueError, "Net R"):
            analyze(d)

    def test_reject_unaudited_source(self):
        d = fixture()
        d["source"]["audit"] = "FAIL"
        with self.assertRaisesRegex(ValueError, "Audit"):
            analyze(d)

    def test_reject_bad_period_counts(self):
        d = fixture()
        d["statistics"]["holdout_1y"]["trades"] = 999
        with self.assertRaisesRegex(ValueError, "Jumlah holdout_1y"):
            analyze(d)

    def test_longest_losing_streak(self):
        d = fixture()
        d["tradeLog"][1]["r"] = -1
        d["overall"]["netR"] = -4.5
        result = analyze(d)
        self.assertEqual(result["periodSummary"]["train_3y"]["longestLosingStreak"], 2)


if __name__ == "__main__":
    unittest.main()
