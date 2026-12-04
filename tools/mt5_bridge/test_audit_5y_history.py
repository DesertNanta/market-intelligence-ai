"""Offline tests for historical integrity gate. No MT5 installation required."""
import unittest
from datetime import datetime, timedelta, timezone

from audit_5y_history import inspect

START = datetime(2021, 12, 4, tzinfo=timezone.utc)
END = datetime(2026, 12, 4, tzinfo=timezone.utc)


def valid_payload():
    data = {
        "version": "HFM_MT5_HISTORY_V1", "broker": "HFM", "symbol": "XAUUSDc",
        "mode": "LOCAL_READ_ONLY", "status": "HISTORICAL_ONLY",
        "brokerVerified": True, "from": START.isoformat(), "to": END.isoformat(),
        "timeframes": {}, "coverage": {}, "warnings": [],
    }
    for tf, seconds in {"M5": 300, "M15": 900, "H1": 3600, "H4": 14400}.items():
        bars = []
        for i in range(301):
            dt = START + timedelta(seconds=seconds * i)
            bars.append({"time": dt.isoformat(), "open": 3500.0, "high": 3502.0,
                         "low": 3498.0, "close": 3501.0,
                         "tickVolume": 100, "spreadPoints": 20})
        data["timeframes"][tf] = bars
        data["coverage"][tf] = {"bars": len(bars), "coversRequestedStart": True,
                                "windowsUnavailable": 0}
    return data


class HistoryAuditTests(unittest.TestCase):
    def test_valid_fixture(self):
        self.assertEqual(inspect(valid_payload())["status"], "PASS")

    def test_missing_early_history(self):
        data = valid_payload()
        for tf in data["timeframes"]:
            for bar in data["timeframes"][tf]:
                bar["time"] = (datetime.fromisoformat(bar["time"]) + timedelta(days=90)).isoformat()
            data["coverage"][tf]["coversRequestedStart"] = False
        self.assertEqual(inspect(data)["status"], "FAIL")

    def test_corrupt_ohlc(self):
        data = valid_payload()
        data["timeframes"]["M5"][5]["high"] = 3499.0
        self.assertEqual(inspect(data)["status"], "FAIL")

    def test_duplicate_timestamp(self):
        data = valid_payload()
        data["timeframes"]["H1"][6]["time"] = data["timeframes"]["H1"][5]["time"]
        self.assertEqual(inspect(data)["status"], "FAIL")

    def test_missing_window(self):
        data = valid_payload()
        data["coverage"]["H4"]["windowsUnavailable"] = 1
        self.assertEqual(inspect(data)["status"], "FAIL")

    def test_wrong_broker(self):
        data = valid_payload()
        data["broker"] = "OTHER"
        self.assertEqual(inspect(data)["status"], "FAIL")

    def test_weekend_gap_not_automatic_failure(self):
        data = valid_payload()
        for tf, seconds in {"M5": 300, "M15": 900, "H1": 3600, "H4": 14400}.items():
            for i in range(1, len(data["timeframes"][tf])):
                dt = START + timedelta(days=3, seconds=i * seconds)
                data["timeframes"][tf][i]["time"] = dt.isoformat()
        result = inspect(data)
        self.assertEqual(result["status"], "PASS")
        self.assertGreater(result["timeframes"]["M5"]["gapsOver3Intervals"], 0)


if __name__ == "__main__":
    unittest.main()
