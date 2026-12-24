"""Offline fake-MT5 tests for HFM post-freeze forward market journal."""
from __future__ import annotations

import json
import tempfile
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path
from types import SimpleNamespace

from forward_v2_journal import (
    DEFAULT_JOURNAL, DEFAULT_MANIFEST, collect, load_journal,
    lock_source_hashes, make_record, ensure_broker, LOCKED_FILES,
)

NOW = datetime(2026, 12, 4, 12, 0, tzinfo=timezone.utc)


class FakeMT5:
    TIMEFRAME_M15 = 15
    TIMEFRAME_H1 = 60

    def __init__(self):
        self.connected = True
        self.account = SimpleNamespace(server="HFMarkets-Demo", company="HFM", login=999123456)
        self.rows = {
            self.TIMEFRAME_M15: [self.rate(NOW + timedelta(minutes=15*i)) for i in range(-2, 7)],
            self.TIMEFRAME_H1: [self.rate(NOW + timedelta(hours=i)) for i in range(-1, 3)],
        }
        self.calls = []

    @staticmethod
    def rate(when):
        return {"time": int(when.timestamp()), "open": 3500.0,
                "high": 3502.0, "low": 3498.0, "close": 3501.0,
                "tick_volume": 100, "spread": 20}

    def terminal_info(self):
        return SimpleNamespace(connected=self.connected)

    def account_info(self):
        return self.account

    def symbol_info(self, symbol):
        self.calls.append(("symbol_info", symbol))
        if symbol != "XAUUSDc":
            return None
        return SimpleNamespace(visible=True, point=0.01,
                               trade_tick_size=0.01, digits=2)

    def copy_rates_range(self, symbol, tf, left, right):
        self.calls.append(("copy_rates_range", symbol, tf))
        return [x for x in self.rows[tf] if left.timestamp() <= x["time"] <= right.timestamp()]

    def order_send(self, *args, **kwargs):
        raise AssertionError("Forward recorder must not trade!")


class JournalTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.path = Path(self.tmp.name)
        for filename in LOCKED_FILES:
            (self.path / filename).write_text("# immutable research code\n", encoding="utf-8")
        self.manifest = self.path / DEFAULT_MANIFEST
        self.journal = self.path / DEFAULT_JOURNAL
        self.mt5 = FakeMT5()

    def tearDown(self):
        self.tmp.cleanup()

    def test_freeze_then_only_future_closed_candles_and_idempotence(self):
        first = collect(self.mt5, self.path, self.manifest, self.journal, at=NOW)
        self.assertEqual(first["addedRows"], 0)
        self.assertTrue(self.manifest.is_file())
        next_time = NOW + timedelta(hours=1, minutes=31)
        after = collect(self.mt5, self.path, self.manifest, self.journal, at=next_time)
        self.assertEqual(after["addedByTimeframe"]["M15"], 6)
        self.assertEqual(after["addedByTimeframe"]["H1"], 1)
        rows, last, digest = load_journal(self.journal)
        self.assertEqual(len(rows), 7)
        self.assertEqual(after["existingRows"], 0)
        self.assertNotEqual(digest, "0" * 64)
        self.assertTrue(all(datetime.fromisoformat(x["closeAtUTC"]) > NOW for x in rows))
        self.assertTrue(all(datetime.fromisoformat(x["capturedAtUTC"]) == next_time for x in rows))
        self.assertEqual(collect(self.mt5, self.path, self.manifest,
                                 self.journal, at=next_time)["addedRows"], 0)
        content = (self.manifest.read_text() + self.journal.read_text()).lower()
        for secret in ("999123456", "login", "balance", "password", "equity"):
            self.assertNotIn(secret, content)
        self.assertFalse(any(x[0] == "order_send" for x in self.mt5.calls))

    def test_reject_model_changed_after_freeze(self):
        collect(self.mt5, self.path, self.manifest, self.journal, at=NOW)
        (self.path / LOCKED_FILES[0]).write_text("changed", encoding="utf-8")
        with self.assertRaisesRegex(ValueError, "Manifest"):
            collect(self.mt5, self.path, self.manifest, self.journal,
                    at=NOW + timedelta(minutes=30))

    def test_reject_broker_mismatch(self):
        self.mt5.account = SimpleNamespace(server="Unknown", company="OtherBroker")
        with self.assertRaisesRegex(ValueError, "HFM"):
            collect(self.mt5, self.path, self.manifest, self.journal, at=NOW)
        self.assertFalse(self.manifest.exists())

    def test_reject_hash_chain_edit(self):
        collect(self.mt5, self.path, self.manifest, self.journal, at=NOW)
        collect(self.mt5, self.path, self.manifest, self.journal,
                at=NOW + timedelta(hours=1, minutes=31))
        content = self.journal.read_text(encoding="utf-8")
        self.journal.write_text(content.replace('"close":3501.0', '"close":3601.0', 1),
                                encoding="utf-8")
        with self.assertRaisesRegex(ValueError, "Hash-chain"):
            collect(self.mt5, self.path, self.manifest, self.journal,
                    at=NOW + timedelta(hours=1, minutes=32))

    def test_no_partially_formed_or_before_freeze(self):
        rate = self.mt5.rate(NOW - timedelta(minutes=15))
        self.assertIsNone(make_record(rate, "M15", NOW, "0" * 64, NOW))
        rate = self.mt5.rate(NOW)
        self.assertIsNone(make_record(rate, "M15", NOW + timedelta(minutes=10),
                                      "0" * 64, NOW))
        row = make_record(rate, "M15", NOW + timedelta(minutes=15),
                          "0" * 64, NOW)
        self.assertIsNotNone(row)
        self.assertEqual(row["symbol"], "XAUUSDc")


if __name__ == "__main__":
    unittest.main()
