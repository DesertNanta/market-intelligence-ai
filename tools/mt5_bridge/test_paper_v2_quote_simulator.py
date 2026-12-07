"""Pure offline tests for paper research quote sampler, no MetaTrader5 needed."""
from __future__ import annotations

import json
import tempfile
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

from forward_v2_journal import (
    DEFAULT_MANIFEST as DATA_MANIFEST, PREVIOUS_HASH, canonical,
    lock_source_hashes, sha256,
)
from forward_v2_signal_monitor import (
    MANIFEST_NAME as SIGNAL_MANIFEST, JOURNAL_NAME as SIGNAL_JOURNAL,
)
from paper_v2_quote_simulator import (
    LEDGER_NAME, MANIFEST_NAME, cycle, load_ledger, exact_quote,
)

START = datetime(2026, 12, 7, 15, 0, tzinfo=timezone.utc)
STRATEGY_FILES = ("v2_research_signals.py", "backtest_v2_research.py",
                  "audit_5y_history.py")


class FakeMT5:
    def __init__(self):
        self.calls = []

    def terminal_info(self):
        return SimpleNamespace(connected=True)

    def account_info(self):
        return SimpleNamespace(server="HFMarketsGlobal-Live4", company="HFM", login=12345678)

    def symbol_info(self, symbol):
        self.calls.append(("symbol_info", symbol))
        return SimpleNamespace(visible=True, point=.01, trade_tick_size=.01, digits=2)

    def order_send(self, *args, **kwargs):
        raise AssertionError("Paper research may NEVER send an order!")


def snapshot(bid=3501.0, ask=3501.2, status="LIVE", age=1.0):
    return {"status": status, "quote": {"bid": bid, "ask": ask,
                                        "tickAgeSeconds": age},
            "specification": {"minimumStopDistancePrice": .5}}


def make_signal(opened: datetime, side="BUY", atr=10.) -> dict:
    base = {
        "version": "HFM_V2A_PROSPECTIVE_SIGNALS_V1",
        "symbol": "XAUUSDc", "broker": "HFM",
        "tradeReady": False, "orderSent": False,
        "candleClosedAtUTC": (opened - timedelta(seconds=9)).isoformat(),
        "observedAtUTC": opened.isoformat(),
        "observationLagSeconds": 9.,
        "direction": side, "reason": "V2A_CANDIDATE_RESEARCH_ONLY",
        "marketDataStatus": "LIVE", "bidObserved": 3501.0,
        "askObserved": 3501.2,
        "m15Atr14AtClose": atr, "rsi14AtClose": 52.,
        "h1TrendStrengthAtr": 1.0, "prevHash": PREVIOUS_HASH,
    }
    return {**base, "hash": sha256(canonical(base).encode("utf-8"))}


class PaperTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.root = Path(self.tmp.name)
        self.mt5 = FakeMT5()
        for name in STRATEGY_FILES:
            (self.root / name).write_text("# frozen code\n", encoding="utf-8")
        self.spec = {"point": .01, "tickSize": .01, "digits": 2}
        self.source_sha = lock_source_hashes(self.root)
        data = {"broker": "HFM", "symbol": "XAUUSDc", "tradeReady": False,
                "instrument": self.spec, "sourceFilesSHA256": self.source_sha,
                "frozenAtUTC": "2026-12-04T12:09:19.767837+00:00"}
        (self.root / DATA_MANIFEST).write_text(json.dumps(data), encoding="utf-8")
        monitor_sha = sha256((Path(__file__).parent / "forward_v2_signal_monitor.py").read_bytes())
        signal = {"broker": "HFM", "symbol": "XAUUSDc", "tradeReady": False,
                  "strategySHA256": self.source_sha,
                  "signalEngineSHA256": monitor_sha,
                  "instrument": self.spec,
                  "originalDataFrozenAtUTC": data["frozenAtUTC"],
                  "startedAtUTC": "2026-12-07T14:00:40.445251+00:00"}
        (self.root / SIGNAL_MANIFEST).write_text(json.dumps(signal), encoding="utf-8")
        (self.root / "forward_v2_signal_monitor.py").write_bytes(
            (Path(__file__).parent / "forward_v2_signal_monitor.py").read_bytes()
        )
        self.quote = snapshot()
        self.mock = patch("paper_v2_quote_simulator.read_snapshot",
                          side_effect=lambda _mt5, now: self.quote)
        self.mock.start()

    def tearDown(self):
        self.mock.stop()
        self.tmp.cleanup()

    def add_signal(self, at=START + timedelta(seconds=10), side="BUY", atr=10):
        record = make_signal(at, side, atr)
        (self.root / SIGNAL_JOURNAL).write_text(canonical(record)+"\n",
                                               encoding="utf-8")
        return record

    def test_start_excludes_old_signal_without_erasing_frozen_journal(self):
        self.add_signal(at=START - timedelta(seconds=3))
        result = cycle(self.mt5, self.root, START)
        self.assertEqual(result["status"], "PAPER_MONITOR_INITIALIZED")
        after = cycle(self.mt5, self.root, START + timedelta(seconds=2))
        self.assertEqual(after["status"], "PAPER_IDLE")
        self.assertFalse((self.root / LEDGER_NAME).exists())
        self.assertTrue((self.root / DATA_MANIFEST).is_file())
        self.assertFalse(any(x[0] == "order_send" for x in self.mt5.calls))

    def test_open_close_target_then_no_duplicate_entry(self):
        self.assertEqual(cycle(self.mt5, self.root, START)["status"],
                         "PAPER_MONITOR_INITIALIZED")
        signal = self.add_signal()
        entered = cycle(self.mt5, self.root, START + timedelta(seconds=20))
        self.assertEqual(entered["status"], "PAPER_OPEN_RESEARCH_ONLY")
        rows, _, position, seen = load_ledger(self.root / LEDGER_NAME)
        self.assertEqual(len(rows), 1)
        self.assertEqual(position["event"], "OPEN")
        self.assertEqual(position["side"], "BUY")
        self.assertAlmostEqual(position["entryReference"], 3501.3)
        self.assertAlmostEqual(position["stop"], 3483.8)
        self.assertAlmostEqual(position["target"], 3536.3)
        self.assertIn(signal["hash"], seen)
        self.quote = snapshot(3503., 3503.2)
        pending = cycle(self.mt5, self.root, START + timedelta(seconds=25))
        self.assertEqual(pending["status"], "PAPER_POSITION_OBSERVING")
        self.quote = snapshot(3550., 3550.2)
        exited = cycle(self.mt5, self.root, START + timedelta(seconds=30))
        self.assertEqual(exited["status"], "SIMULATED_EXIT_RECORDED")
        self.assertEqual(exited["reason"], "SAMPLED_TARGET_TOUCH")
        self.assertFalse(exited["tradeReady"])
        rows, digest, position, seen = load_ledger(self.root / LEDGER_NAME)
        self.assertEqual(len(rows), 2)
        self.assertIsNone(position)
        self.assertTrue(digest)
        self.assertGreater(rows[-1]["simulatedGrossRBeforeFeesSwaps"], 2)
        self.assertEqual(cycle(self.mt5, self.root,
                               START + timedelta(seconds=40))["status"],
                         "PAPER_IDLE")
        self.assertEqual(len(load_ledger(self.root / LEDGER_NAME)[0]), 2)

    def test_old_signal_marked_missed_never_opened(self):
        cycle(self.mt5, self.root, START)
        signal = self.add_signal()
        result = cycle(self.mt5, self.root, START + timedelta(minutes=2))
        self.assertEqual(result["status"], "PAPER_IDLE")
        rows, _, position, seen = load_ledger(self.root / LEDGER_NAME)
        self.assertEqual(rows[0]["event"], "SKIP")
        self.assertEqual(rows[0]["reason"], "MISSED_PROSPECTIVE_WINDOW")
        self.assertIsNone(position)
        self.assertIn(signal["hash"], seen)

    def test_stale_quote_blocks_new_entry(self):
        cycle(self.mt5, self.root, START)
        self.add_signal()
        self.quote = snapshot(status="CLOCK_MISMATCH")
        result = cycle(self.mt5, self.root, START + timedelta(seconds=20))
        self.assertEqual(result["status"], "WAIT")
        self.assertFalse(result["eventWritten"])
        self.assertFalse((self.root / LEDGER_NAME).exists())

    def test_reject_quote_stale_age_even_status_live(self):
        self.assertIsNone(exact_quote(snapshot(age=300)))
        self.assertIsNone(exact_quote(snapshot(bid=3502, ask=3501)))
        self.assertIsNone(exact_quote(snapshot(status="STALE")))

    def test_tampering_rejected(self):
        cycle(self.mt5, self.root, START)
        self.add_signal()
        cycle(self.mt5, self.root, START + timedelta(seconds=20))
        path = self.root / LEDGER_NAME
        path.write_text(path.read_text().replace('"side":"BUY"', '"side":"SELL"', 1))
        with self.assertRaisesRegex(ValueError, "Paper ledger rusak"):
            load_ledger(path)

    def test_changed_strategy_fails_closed(self):
        cycle(self.mt5, self.root, START)
        (self.root / "v2_research_signals.py").write_text("changed")
        with self.assertRaisesRegex(ValueError, "Manifest data forward"):
            cycle(self.mt5, self.root, START + timedelta(seconds=2))


if __name__ == "__main__":
    unittest.main()
