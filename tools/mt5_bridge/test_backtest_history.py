"""Backtest history endpoint tests: fake MT5 broker only, no real orders."""
from __future__ import annotations

import json
import unittest
from datetime import datetime, timezone
from types import SimpleNamespace

from bridge import Mt5Service, read_historical_research_bars, SYMBOL
from test_bridge import FakeMt5


NOW = datetime(2026, 12, 3, 15, 0, tzinfo=timezone.utc).timestamp()
SPEC = {
    "digits": 2, "point": .01, "tickSize": .01, "stopsLevelPoints": 0,
    "minimumStopDistancePrice": 0,
    "contractSizePerLot": 1, "volumeMin": .01, "volumeStep": .01,
}


class HistoricalFakeMt5(FakeMt5):
    lengths = {5: 4000, 15: 1100, 60: 350, 240: 240}
    missing_spread = False
    short = False

    def copy_rates_range(self, symbol, timeframe, date_from, date_to):
        self.calls.append(("copy_rates_range", symbol, timeframe))
        assert symbol == SYMBOL
        assert date_from.tzinfo == timezone.utc
        assert date_to.tzinfo == timezone.utc
        total = 10 if self.short else self.lengths[timeframe]
        seconds = timeframe * 60
        end = int(date_to.timestamp()) // seconds * seconds - seconds
        output = []
        for i in range(total):
            epoch = end - (total-i-1)*seconds
            p = 3750 + .02*i
            output.append({
                "time": epoch, "open": p, "high": p+1,
                "low": p-1, "close": p+.2,
                "tick_volume": 100+i,
                "spread": -1 if self.missing_spread and i == 5 else 34,
            })
        return output


class HfmHistoryTests(unittest.TestCase):
    def test_history_is_read_only_and_120_days_utc(self):
        mt5 = HistoricalFakeMt5()
        hist = read_historical_research_bars(mt5, SPEC, NOW)
        self.assertEqual(hist["version"], "HFM_MT5_HISTORY_V1")
        self.assertEqual(hist["status"], "HISTORICAL_ONLY")
        self.assertEqual(hist["symbol"], "XAUUSDc")
        self.assertTrue(hist["brokerVerified"])
        self.assertEqual(hist["daysRequested"], 120)
        self.assertEqual(set(hist["timeframes"]), {"M5", "M15", "H1", "H4"})
        for tf, rows in hist["timeframes"].items():
            self.assertGreaterEqual(len(rows), 230)
            self.assertEqual(rows[0]["spreadPoints"], 34)
            self.assertLessEqual(
                datetime.fromisoformat(rows[-1]["time"].replace(
                    "Z", "+00:00")).timestamp()+{"M5":300,"M15":900,
                                                "H1":3600,"H4":14400}[tf],NOW)
        self.assertEqual(len(hist["timeframes"]["M5"]),4000)
        self.assertFalse(any(name=="order_send" for name,*_ in mt5.calls))
        data = json.dumps(hist).lower()
        # Financial numeric strings can naturally occur in OHLC, volume,
        # timestamps or spreads; assert sensitive JSON FIELD names instead.
        for secret in ("account", "password", "balance", "equity",
                       "order_send", "position", '"login"'):
            self.assertNotIn(secret, data)

    def test_fails_closed_on_short_history_or_invalid_spread(self):
        mt5 = HistoricalFakeMt5()
        mt5.short = True
        with self.assertRaisesRegex(ValueError, "hanya 10 candle"):
            read_historical_research_bars(mt5,SPEC,NOW)
        mt5.short = False
        mt5.missing_spread = True
        with self.assertRaisesRegex(ValueError, "tidak valid"):
            read_historical_research_bars(mt5,SPEC,NOW)

    def test_requires_hfm_broker_and_no_account_leak(self):
        class OtherBroker(HistoricalFakeMt5):
            def account_info(self):
                return SimpleNamespace(server="AnotherBroker",
                                       company="Other",login=991234)
        mt5 = OtherBroker()
        service = Mt5Service(mt5)
        with self.assertRaisesRegex(ValueError, "belum terverifikasi"):
            service.get_history()
        self.assertFalse(any(name=="copy_rates_range" for name,*_ in mt5.calls))

    def test_only_fixed_historical_window_allowed(self):
        mt5 = HistoricalFakeMt5()
        with self.assertRaisesRegex(ValueError, "120 hari"):
            read_historical_research_bars(mt5,SPEC,NOW,days=999)


if __name__ == "__main__":
    unittest.main()
