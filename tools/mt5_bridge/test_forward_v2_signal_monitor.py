"""Offline fake-MT5 tests for future-only HFM V2-A signal monitor."""
from __future__ import annotations

import json
import tempfile
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

from forward_v2_journal import DEFAULT_MANIFEST as DATA_MANIFEST
from forward_v2_journal import lock_source_hashes
from forward_v2_signal_monitor import (
    JOURNAL_NAME, MANIFEST_NAME, compute_candidate, cycle, read_decisions,
    rows_from_mt5,
)

START = datetime(2026, 12, 7, 12, 0, tzinfo=timezone.utc)
DECISION = START + timedelta(minutes=30, seconds=30)


def bar(opened: datetime) -> dict:
    return {"time": opened.isoformat(), "open": 3500.0,
            "high": 3502.0, "low": 3498.0, "close": 3501.0,
            "spreadPoints": 20}


def raw(tf: str) -> list[dict]:
    if tf == "M15":
        end = START + timedelta(minutes=15)
        return [bar(end - timedelta(minutes=15 * i)) for i in range(79, -1, -1)]
    end = START - timedelta(hours=1)
    return [bar(end - timedelta(hours=i)) for i in range(249, -1, -1)]


class FakeMT5:
    def __init__(self):
        self.calls = []

    def terminal_info(self):
        return SimpleNamespace(connected=True)

    def account_info(self):
        return SimpleNamespace(server="HFMarketsGlobal-Live4", company="HFM",
                               login=123456789)

    def symbol_info(self, symbol):
        self.calls.append(("symbol_info", symbol))
        return SimpleNamespace(visible=True, point=0.01,
                               trade_tick_size=0.01, digits=2)

    def order_send(self, *args, **kwargs):
        raise AssertionError("Never call broker trading!")


class MonitorTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.root = Path(self.tmp.name)
        for name in ("v2_research_signals.py", "backtest_v2_research.py",
                     "audit_5y_history.py"):
            (self.root / name).write_text("frozen test code", encoding="utf-8")
        self.spec = {"point": 0.01, "tickSize": 0.01, "digits": 2}
        (self.root / DATA_MANIFEST).write_text(json.dumps({
            "broker": "HFM", "symbol": "XAUUSDc",
            "tradeReady": False, "instrument": self.spec,
            "sourceFilesSHA256": lock_source_hashes(self.root),
            "frozenAtUTC": "2026-12-04T12:09:19.767837+00:00",
        }), encoding="utf-8")
        self.mt5 = FakeMT5()
        self.fixture = patch("forward_v2_signal_monitor.rows_from_mt5",
                             side_effect=lambda _mt5, tf, _now: [
                                 b for b in raw(tf)
                                 if datetime.fromisoformat(b["time"]) + timedelta(
                                     seconds=900 if tf == "M15" else 3600) <= _now
                             ])
        self.snapshot = patch("forward_v2_signal_monitor.read_snapshot",
                              return_value={"status": "LIVE",
                                            "quote": {"bid": 3501.0, "ask": 3501.2}})
        self.fixture.start()
        self.snapshot.start()

    def tearDown(self):
        self.fixture.stop()
        self.snapshot.stop()
        self.tmp.cleanup()

    def test_new_start_does_not_replay_existing_candles(self):
        first = cycle(self.mt5, self.root, START)
        self.assertEqual(first["status"], "MONITOR_INITIALIZED")
        self.assertFalse((self.root / JOURNAL_NAME).exists())
        self.assertTrue((self.root / MANIFEST_NAME).exists())
        self.assertFalse(first["tradeReady"])
        result = cycle(self.mt5, self.root, START + timedelta(minutes=10))
        self.assertFalse(result["written"])
        self.assertEqual(result["reason"], "BEFORE_MONITOR_START")

    def test_fresh_observation_recorded_once(self):
        cycle(self.mt5, self.root, START)
        result = cycle(self.mt5, self.root, DECISION)
        self.assertTrue(result["written"])
        self.assertEqual(result["status"], "PROSPECTIVE_RESEARCH_ONLY")
        self.assertFalse(result["tradeReady"])
        rows, digest = read_decisions(self.root / JOURNAL_NAME)
        self.assertEqual(len(rows), 1)
        self.assertEqual(rows[0]["direction"], "WAIT")
        self.assertEqual(rows[0]["candleClosedAtUTC"],
                         (START + timedelta(minutes=30)).isoformat())
        self.assertTrue(digest)
        again = cycle(self.mt5, self.root, DECISION)
        self.assertFalse(again["written"])
        self.assertEqual(again["reason"], "ALREADY_RECORDED")
        self.assertFalse(any(x[0] == "order_send" for x in self.mt5.calls))
        doc = (self.root / JOURNAL_NAME).read_text(encoding="utf-8").lower()
        for secret in ("123456789", "login", "password", "balance", "equity"):
            self.assertNotIn(secret, doc)

    def test_late_bar_not_recorded_as_forward_signal(self):
        cycle(self.mt5, self.root, START)
        result = cycle(self.mt5, self.root, START + timedelta(minutes=34))
        self.assertFalse(result["written"])
        self.assertEqual(result["reason"], "MISSED_DECISION_WINDOW")
        self.assertFalse((self.root / JOURNAL_NAME).exists())

    def test_quote_clock_mismatch_forces_wait(self):
        cycle(self.mt5, self.root, START)
        with patch("forward_v2_signal_monitor.read_snapshot",
                   return_value={"status": "CLOCK_MISMATCH", "quote": None}):
            result = cycle(self.mt5, self.root, DECISION)
        self.assertTrue(result["written"])
        row, _ = read_decisions(self.root / JOURNAL_NAME)
        self.assertEqual(row[0]["direction"], "WAIT")
        self.assertEqual(row[0]["reason"], "QUOTE_NOT_LIVE_CLOCK_MISMATCH")
        self.assertIsNone(row[0]["bidObserved"])

    def test_strategy_code_sha_mutation_fails_closed(self):
        cycle(self.mt5, self.root, START)
        (self.root / "v2_research_signals.py").write_text("changed", encoding="utf-8")
        with self.assertRaisesRegex(ValueError, "Manifest forward"):
            cycle(self.mt5, self.root, DECISION)

    def test_tampered_signal_journal_rejected(self):
        cycle(self.mt5, self.root, START)
        cycle(self.mt5, self.root, DECISION)
        path = self.root / JOURNAL_NAME
        contents = path.read_text(encoding="utf-8")
        path.write_text(contents.replace('"direction":"WAIT"',
                                         '"direction":"BUY"', 1), encoding="utf-8")
        with self.assertRaisesRegex(ValueError, "Journal sinyal rusak"):
            read_decisions(path)

    def test_h1_history_gate(self):
        got = compute_candidate(raw("M15"), raw("H1")[:5], .01)
        self.assertEqual(got["direction"], "WAIT")
        self.assertEqual(got["reason"], "INSUFFICIENT_CLOSED_HISTORY")

    def test_realistic_mt5_rate_parser_discards_forming_candle(self):
        class RateAPI:
            TIMEFRAME_M15 = 15
            def copy_rates_from_pos(self, symbol, tf, start, count):
                def rate(dt):
                    return {"time": int(dt.timestamp()), "open": 3500.,
                            "high": 3502., "low": 3498., "close": 3501.,
                            "spread": 20}
                return [rate(START + timedelta(minutes=15)),
                        rate(START + timedelta(minutes=30))]
        result = rows_from_mt5(RateAPI(), "M15",
                               START + timedelta(minutes=30))
        self.assertEqual(len(result), 1)
        self.assertEqual(result[0]["time"],
                         (START + timedelta(minutes=15)).isoformat())


if __name__ == "__main__":
    unittest.main()
