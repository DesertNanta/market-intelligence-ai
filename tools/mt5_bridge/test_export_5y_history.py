"""Offline tests of historical 1/3/5y exporter; does not touch a real MT5."""
from __future__ import annotations

import gzip
import json
import tempfile
import unittest
from datetime import datetime, timezone, timedelta
from pathlib import Path

from export_5y_history import export_history, years_before, years_coverage


BEGIN = datetime(2026, 1, 1, tzinfo=timezone.utc)
END = BEGIN + timedelta(days=16)
SPEC = {
    "digits": 2, "point": 0.01, "tickSize": 0.01,
    "stopsLevelPoints": 0, "minimumStopDistancePrice": 0.0,
    "contractSizePerLot": 1, "volumeMin": 0.01, "volumeStep": 0.01,
}


class FakeMt5:
    TIMEFRAME_M5 = 5
    TIMEFRAME_M15 = 15
    TIMEFRAME_H1 = 60
    TIMEFRAME_H4 = 240

    def __init__(self, corrupt: bool = False):
        self.corrupt = corrupt
        self.calls = []

    def copy_rates_range(self, symbol, tf, start, end):
        self.calls.append((symbol, tf, start, end))
        assert symbol == "XAUUSDc"
        assert start.tzinfo == timezone.utc
        assert end.tzinfo == timezone.utc
        # Boundary included again on next request: exporter must deduplicate.
        first = int(start.timestamp()) // (tf * 60) * (tf * 60)
        last = int(end.timestamp())
        rows = []
        for t in range(first, min(first + 4 * tf * 60, last + 1), tf * 60):
            if t + tf * 60 > last:
                continue
            bad = self.corrupt and t == first and tf == self.TIMEFRAME_M15
            rows.append({
                "time": t, "open": 3750.0, "high": 3751.0,
                "low": -1.0 if bad else 3749.0,
                "close": 3750.5, "tick_volume": 200,
                "spread": 34,
            })
        return rows


class ExporterTests(unittest.TestCase):
    def test_years_before_leap_day(self):
        t = datetime(2024, 2, 29, tzinfo=timezone.utc)
        self.assertEqual(years_before(t, 1).day, 28)
        self.assertEqual(years_before(t, 3).year, 2021)

    def test_five_year_window_is_never_claimed_when_older_candles_missing(self):
        self.assertFalse(years_coverage(None, BEGIN))
        self.assertTrue(years_coverage(
            (BEGIN + timedelta(days=7)).isoformat(), BEGIN))
        self.assertFalse(years_coverage(
            (BEGIN + timedelta(days=20)).isoformat(), BEGIN))

    def test_export_stream_is_compressed_and_has_no_account_fields(self):
        with tempfile.TemporaryDirectory() as folder:
            target = Path(folder) / "history_5years.json.gz"
            fake = FakeMt5()
            result = export_history(fake, SPEC, BEGIN, END, target,
                                    years=5, chunk_days=7)
            with gzip.open(target, "rt", encoding="utf-8") as reader:
                raw = reader.read()
            payload = json.loads(raw)
            self.assertEqual(payload["version"], "HFM_MT5_HISTORY_V1")
            self.assertEqual(payload["periodYears"], 5)
            self.assertEqual(payload["broker"], "HFM")
            self.assertEqual(payload["symbol"], "XAUUSDc")
            self.assertEqual(set(payload["timeframes"]), {
                "M5", "M15", "H1", "H4",
            })
            self.assertTrue(result["timeframes"]["M5"]["bars"] > 0)
            for tf, rows in payload["timeframes"].items():
                stamps = [r["time"] for r in rows]
                self.assertEqual(stamps, sorted(set(stamps)), tf)
            for forbidden in ('"password"', '"login"', '"balance"',
                              '"account"', '"order_send"', '"positions"',
                              '"equity"'):
                self.assertNotIn(forbidden, raw.lower())
            self.assertEqual(len(fake.calls), 12)  # 3 chunks x 4 TF

    def test_corrupt_market_ohlc_fails_without_partial_file(self):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "history.json.gz"
            with self.assertRaisesRegex(ValueError, "rusak"):
                export_history(FakeMt5(corrupt=True), SPEC, BEGIN, END,
                               path, 5, 7)
            self.assertFalse(path.exists())
            self.assertFalse(Path(str(path) + ".partial").exists())

    def test_year_options_are_restricted(self):
        with tempfile.TemporaryDirectory() as folder:
            with self.assertRaisesRegex(ValueError, "1, 3 atau 5"):
                export_history(FakeMt5(), SPEC, BEGIN, END,
                               Path(folder) / "x.gz", 6, 7)


if __name__ == "__main__":
    unittest.main()
